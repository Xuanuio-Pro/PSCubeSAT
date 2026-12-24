"""Exercise deploy/mqtt.sh and its EMQX settings with the real device accounts.

Run: node scripts/python.mjs scripts/test-mqtt-broker.py   (needs Docker, about a minute)
Works on a copy of deploy/ with a private test CA, a temporary PostgreSQL migrated by
Alembic, and random names and ports. No production credentials, database, domain or
running broker is used. Rerun it after changing the EMQX image or deploy/mqtt/*.
"""

import asyncio
import os
import shutil
import socket
import ssl
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "fastapi-backend"
DOMAIN = "mqtt.p-tech.xyz"
EMQX_IMAGE = "emqx/emqx:6.2.4"

# Test CA plus two certificates, so that a renewal can be told apart by its serial.
MAKE_CERTS = f"""
set -e; cd /ca
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=broker-test-ca \
  -addext keyUsage=critical,keyCertSign,cRLSign -keyout ca.key -out ca.pem
printf 'subjectAltName=DNS:{DOMAIN},DNS:localhost\\nauthorityKeyIdentifier=keyid\\nsubjectKeyIdentifier=hash\\nkeyUsage=critical,digitalSignature,keyEncipherment\\nextendedKeyUsage=serverAuth\\n' > ext
for serial in 1001 1002; do
  mkdir -p $serial
  openssl req -newkey rsa:2048 -nodes -subj /CN={DOMAIN} -keyout $serial/privkey.pem -out csr
  openssl x509 -req -in csr -CA ca.pem -CAkey ca.key -set_serial $serial -days 2 -extfile ext -out $serial/fullchain.pem
done
chmod -R a+rX .
"""

failures: list[str] = []


def report(name: str, passed: bool) -> None:
    print(("PASS  " if passed else "FAIL  ") + name, flush=True)
    if not passed:
        failures.append(name)


def run(*args, check=True, env=None, input=None):
    result = subprocess.run(
        [str(a) for a in args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
        input=input,
        timeout=240,
    )
    if check and result.returncode:
        raise RuntimeError(f"{args[:4]} failed:\n{result.stdout}\n{result.stderr}")
    return result


def bash() -> str:
    if sys.platform != "win32":
        return "bash"
    # System32\bash.exe is WSL; the script needs the one shipped with Git.
    return str(Path(run("git", "--exec-path").stdout.strip()).parents[2] / "bin/bash.exe")


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


async def broker_checks(port: int, ca: Path, service_password: str) -> None:
    import aiomqtt

    from app.db.database import get_engine, get_session_maker
    from app.models.tables import User
    from app.services import cloud_device, device_mqtt

    tls = ssl.create_default_context(cafile=str(ca))

    def client(username, password, identifier):
        return aiomqtt.Client(
            "localhost",
            port,
            username=username,
            password=password,
            identifier=identifier,
            tls_context=tls,
            timeout=8,
        )

    async def login(username, password) -> bool:
        try:
            async with client(username, password, "login-" + username):
                return True
        except aiomqtt.MqttError:
            return False

    def rejected(codes) -> bool:
        return getattr(codes[0], "value", codes[0]) >= 128

    report("unknown account is rejected", not await login("nobody", "wrong"))

    async with get_session_maker()() as db:
        owners = [
            User(email=f"broker-test-{i}@example.invalid", password_hash="x") for i in range(2)
        ]
        db.add_all(owners)
        await db.commit()
        first, second = [owner.id for owner in owners]
        # What the web app writes into a board over USB Serial.
        board = await cloud_device.provision(db, first, "wifi", "wifi-password")
        other = await cloud_device.provision(db, second, "wifi", "wifi-password")
        uid = board["uid"]
        report(
            "board gets its own account and the new broker",
            board["user"] == "dev_" + uid and (board["host"], board["port"]) == (DOMAIN, 8883),
        )

        photo = b"\xff\xd8" + os.urandom(2 * 1024 * 1024 - 4) + b"\xff\xd9"
        received: dict[str, bytes] = {}
        async with client("backend-service", service_password, "backend") as backend:
            await backend.subscribe("sensors/#", qos=1)

            async def collect():
                async for message in backend.messages:
                    received[str(message.topic)] = message.payload

            collector = asyncio.create_task(collect())
            async with client(board["user"], board["pass"], uid) as device:
                await device.publish(board["topic"], photo, qos=0)
                await device.publish(f"sensors/{other['uid']}/image", b"foreign", qos=1)
                report(
                    "board cannot read other boards",
                    rejected(await device.subscribe("sensors/#")),
                )
                report(
                    "board can receive its own commands",
                    not rejected(await device.subscribe(f"cmd/{uid}/#")),
                )
                # Last on the same connection: once it arrives, the rest was handled.
                await device.publish(f"sensors/{uid}/telemetry", b"{}", qos=1)
                for _ in range(100):
                    if f"sensors/{uid}/telemetry" in received:
                        break
                    await asyncio.sleep(0.1)
            collector.cancel()
        report("telemetry reaches the backend", f"sensors/{uid}/telemetry" in received)
        report("2 MiB photo reaches the backend intact", received.get(board["topic"]) == photo)
        report(
            "board cannot publish as another board",
            f"sensors/{other['uid']}/image" not in received,
        )

        again = await cloud_device.provision(db, first, "wifi", "wifi-password")
        report("new password works at once", await login(again["user"], again["pass"]))
        report("old password stops at once", not await login(board["user"], board["pass"]))
        await device_mqtt.revoke(db, uid, first)
        report("revoked board is rejected", not await login(again["user"], again["pass"]))
    await get_engine().dispose()


def served_serial(port: int, ca: Path) -> int:
    context = ssl.create_default_context(cafile=str(ca))
    with socket.create_connection(("127.0.0.1", port), timeout=8) as raw:
        with context.wrap_socket(raw, server_hostname=DOMAIN) as secure:
            return int(secure.getpeercert()["serialNumber"], 16)


def main() -> int:
    prefix = "pscubesat-mqtt-test-" + uuid4().hex[:8]
    folder = ROOT / "scratch" / prefix
    database = prefix + "-db"
    env = {**os.environ, "MQTT_PROJECT": prefix, "CHECK_CA_FILE": (folder / "ca/ca.pem").as_posix()}
    for key in ("MQTT_DOMAIN", "APP_NETWORK", "MQTT_PUBLISH", "DASHBOARD_PUBLISH", "COMPOSE_FILE"):
        env.pop(key, None)  # exported production values must never redirect the test
    shell = bash()

    def broker(*args, check=True):
        return run(shell, folder / "deploy/mqtt.sh", *args, check=check, env=env)

    started = time.monotonic()
    try:
        shutil.copytree(
            ROOT / "deploy", folder / "deploy", ignore=shutil.ignore_patterns("runtime", ".env")
        )
        shutil.copytree(BACKEND / "emqx", folder / "fastapi-backend/emqx")
        (folder / "ca").mkdir()
        run("docker", "network", "create", prefix)
        run(
            *("docker", "run", "-d", "--name", database, "--network", prefix),
            *("--network-alias", "postgres", "--label", "com.docker.compose.service=postgres"),
            *("-e", "POSTGRES_USER=cubesat", "-e", "POSTGRES_PASSWORD=test-only"),
            *("-e", "POSTGRES_DB=cubesat", "-p", "127.0.0.1::5432", "postgres:17-alpine"),
        )
        run(
            *("docker", "run", "--rm", "--entrypoint", "sh"),
            # Files must belong to the caller, or Linux cannot clean them up.
            *("--user", str(os.getuid()) if hasattr(os, "getuid") else "0"),
            *("-v", f"{(folder / 'ca').as_posix()}:/ca", EMQX_IMAGE, "-c", MAKE_CERTS),
        )

        broker("init")
        port = free_port()
        settings = folder / "deploy/mqtt/.env"
        text = settings.read_text(encoding="utf-8")
        for old, new in (
            ("APP_NETWORK=pscubesat_cubesat_net", f"APP_NETWORK={prefix}"),
            ("MQTT_PUBLISH=8883", f"MQTT_PUBLISH=127.0.0.1:{port}"),
            ("DASHBOARD_PUBLISH=127.0.0.1:18083", "DASHBOARD_PUBLISH=127.0.0.1:0"),
        ):
            assert old in text, old
            text = text.replace(old, new)
        settings.write_text(text, encoding="utf-8", newline="\n")
        secret = folder / "deploy/mqtt/runtime/secrets/backend_password"
        password = secret.read_text(encoding="utf-8")
        broker("init")
        report(
            "init keeps existing passwords",
            secret.read_text(encoding="utf-8") == password
            and settings.read_text(encoding="utf-8") == text,
        )
        report("secrets are random", len(password) == 48 and "EMQX_COOKIE=\n" not in text)
        early = broker("up", check=False)
        report("up refuses to start without a certificate", early.returncode == 1 and "cert" in early.stderr)

        for _ in range(60):
            if run("docker", "exec", database, "pg_isready", "-h", "127.0.0.1", check=False).returncode == 0:
                break
            time.sleep(0.5)
        db_port = run("docker", "port", database, "5432/tcp").stdout.strip().rsplit(":", 1)[1]
        # Real environment variables win over fastapi-backend/.env.
        os.environ.update(
            DATABASE_URL=f"postgresql://cubesat:test-only@127.0.0.1:{db_port}/cubesat",
            MQTT_HOST=DOMAIN,
            MQTT_PORT="8883",
            MQTT_TLS="true",
            DEVICE_MQTT_AUTH="per_device",
        )
        os.chdir(BACKEND)
        run(sys.executable, "-m", "alembic", "upgrade", "head")
        broker("db")
        report("db can be repeated", "Database ready" in broker("db").stdout)

        live = folder / "deploy/mqtt/runtime/letsencrypt/live" / DOMAIN
        shutil.copytree(folder / "ca/1001", live)
        broker("install-cert")
        up = broker("up")
        report("up starts the broker and its check passes", up.stdout.count("OK ") == 3)

        sys.path.insert(0, str(BACKEND))
        if sys.platform == "win32":
            asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
        ca = folder / "ca/ca.pem"
        asyncio.run(asyncio.wait_for(broker_checks(port, ca, password), 90))

        before = served_serial(port, ca)
        shutil.copytree(folder / "ca/1002", live, dirs_exist_ok=True)
        broker("install-cert")
        report("renewed certificate is served without a restart", (before, served_serial(port, ca)) == (1001, 1002))
        broker("down")
        report("accounts survive removing the container", broker("up").stdout.count("OK ") == 3)
        lines = dict(line.split("=", 1) for line in broker("backend-env").stdout.split())
        report(
            "backend-env matches the broker",
            lines["MQTT_PASSWORD"] == password and lines["DEVICE_MQTT_AUTH"] == "per_device",
        )
    finally:
        os.chdir(ROOT)
        if (folder / "deploy/mqtt/.env").exists():
            broker("down", "-v", check=False)
        run("docker", "rm", "-f", "-v", database, check=False)
        run("docker", "network", "rm", prefix, check=False)
        shutil.rmtree(folder, ignore_errors=True)
    print(f"{'FAILED: ' + ', '.join(failures) if failures else 'All checks passed'} ({time.monotonic() - started:.0f}s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
