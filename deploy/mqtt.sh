#!/usr/bin/env bash
# EMQX broker for the ESP32 boards. Runs on the production server, on the same
# Docker network as PostgreSQL, as its own Compose project: web releases never
# touch it. Guide: Docs/MQTT_SELF_HOST_PLAN_2026-12-24.md
set -euo pipefail

root_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
case "$(uname -s)" in
  # Docker Desktop from Git Bash (development only) needs Windows-style paths.
  MINGW* | MSYS*) root_dir="$(cygpath -m "$root_dir")"; export MSYS_NO_PATHCONV=1 ;;
esac
mqtt_dir="$root_dir/deploy/mqtt"
runtime="$mqtt_dir/runtime"
env_file="$mqtt_dir/.env"
certbot_image=certbot/dns-cloudflare:v5.12.1
client_image=eclipse-mosquitto:2

usage() {
  cat >&2 <<'EOF'
Usage: bash deploy/mqtt.sh COMMAND

  init          Create deploy/mqtt/.env and random passwords (keeps existing ones)
  db            Let EMQX read device accounts from the production PostgreSQL
  cert          Get the Let's Encrypt certificate through Cloudflare DNS
  up            Start or update the broker, then run check
  check         Log in the way the backend does; show the certificate expiry
  backend-env   Print the MQTT lines for fastapi-backend/.env (contains a password)
  renew         Renew the certificate when due and reload it (for cron)
  install-cert  Copy the current certificate into the broker and reload it

Anything else goes to Docker Compose, e.g. "ps", "logs --tail=50", "restart".
EOF
  exit 2
}

fail() {
  echo "mqtt.sh: $*" >&2
  exit 1
}

setting() {
  sed -n "s/^$1=//p" "$env_file" | tail -n 1 | tr -d '\r'
}

random_hex() {
  openssl rand -hex "$1" | tr -d '\r\n'
}

compose() {
  docker compose -p "${MQTT_PROJECT:-pscubesat-mqtt}" --project-directory "$mqtt_dir" \
    --env-file "$env_file" -f "$mqtt_dir/docker-compose.yml" "$@"
}

require_init() {
  [[ -f "$env_file" && -s "$runtime/secrets/users.csv" ]] || fail 'run "bash deploy/mqtt.sh init" first.'
}

require_network() {
  network="$(setting APP_NETWORK)"
  docker network inspect "$network" >/dev/null 2>&1 ||
    fail "Docker network '$network' not found. Set APP_NETWORK in deploy/mqtt/.env to the network of the production PostgreSQL container."
}

init() {
  # Only the owner can enter runtime/. Files below stay readable because the
  # container (UID 1000) gets the subfolders mounted directly.
  mkdir -p "$runtime"
  chmod 700 "$runtime"
  mkdir -p "$runtime/secrets" "$runtime/certs" "$runtime/letsencrypt"
  if [[ ! -f "$env_file" ]]; then
    (
      umask 077
      sed -e "s/^EMQX_COOKIE=.*/EMQX_COOKIE=$(random_hex 24)/" \
        -e "s/^EMQX_DASHBOARD_PASSWORD=.*/EMQX_DASHBOARD_PASSWORD=$(random_hex 16)/" \
        "$mqtt_dir/.env.example" >"$env_file"
    )
  fi
  local name
  for name in db_password backend_password; do
    [[ -s "$runtime/secrets/$name" ]] || random_hex 24 >"$runtime/secrets/$name"
  done
  # EMQX reads this file only while the account does not exist yet.
  [[ -s "$runtime/secrets/users.csv" ]] ||
    printf 'user_id,password,is_superuser\nbackend-service,%s,false\n' \
      "$(cat "$runtime/secrets/backend_password")" >"$runtime/secrets/users.csv"
  chmod 755 "$runtime/secrets" "$runtime/certs"
  chmod 644 "$runtime"/secrets/*
  echo 'Created deploy/mqtt/.env and deploy/mqtt/runtime. Check APP_NETWORK and CERT_EMAIL in .env, then run: db, cert, up.'
}

db() {
  require_init
  require_network
  local container
  container="$(setting DB_CONTAINER)"
  if [[ -z "$container" ]]; then
    container="$(docker ps -q --filter "network=$network" --filter label=com.docker.compose.service=postgres)"
    [[ "$(wc -w <<<"$container")" -eq 1 ]] ||
      fail "expected exactly one 'postgres' service on network '$network'. Set DB_CONTAINER in deploy/mqtt/.env."
  fi
  local admin='exec psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
  docker exec -i "$container" sh -c "$admin" <"$root_dir/fastapi-backend/emqx/grants.sql"
  printf "ALTER ROLE pscubesat_emqx_reader PASSWORD '%s';\n" "$(cat "$runtime/secrets/db_password")" |
    docker exec -i "$container" sh -c "$admin"
  # Same host, database, role and password as base.hocon.
  local accounts
  accounts="$(PGPASSWORD="$(cat "$runtime/secrets/db_password")" docker exec -e PGPASSWORD "$container" \
    psql -h postgres -U pscubesat_emqx_reader -d cubesat -Atc 'SELECT count(*) FROM public.emqx_mqtt_authn')" ||
    fail 'the broker role cannot log in at postgres:5432/cubesat. If your database uses another host or name, edit deploy/mqtt/base.hocon.'
  echo "Database ready: $accounts active device account(s) visible to EMQX."
}

certbot() {
  docker run --rm -v "$runtime/letsencrypt:/etc/letsencrypt" \
    -v "$runtime/cloudflare.ini:/cloudflare.ini:ro" "$certbot_image" "$@"
}

install_cert() {
  docker run --rm --entrypoint sh -v "$runtime/letsencrypt:/etc/letsencrypt:ro" \
    -v "$runtime/certs:/certs" "$certbot_image" -c '
      set -e
      for name in fullchain privkey; do
        cp -L "/etc/letsencrypt/live/$1/$name.pem" "/certs/$name.tmp"
        chmod 644 "/certs/$name.tmp"
        mv "/certs/$name.tmp" "/certs/$name.pem"
      done' sh "$(setting MQTT_DOMAIN)"
  if [[ -n "$(compose ps -q --status running emqx)" ]]; then
    # Without this EMQX keeps serving the old certificate from memory.
    compose exec -T emqx emqx ctl pem_cache clean all
  fi
}

cert() {
  require_init
  local email token
  email="$(setting CERT_EMAIL)"
  [[ -n "$email" ]] || fail 'set CERT_EMAIL in deploy/mqtt/.env.'
  if [[ ! -s "$runtime/cloudflare.ini" ]]; then
    read -rsp 'Cloudflare API token (Zone:DNS:Edit): ' token
    echo
    [[ -n "$token" ]] || fail 'empty token.'
    (umask 077; printf 'dns_cloudflare_api_token = %s\n' "$token" >"$runtime/cloudflare.ini")
  fi
  certbot certonly --non-interactive --agree-tos --keep-until-expiring -m "$email" \
    --dns-cloudflare --dns-cloudflare-credentials /cloudflare.ini \
    --dns-cloudflare-propagation-seconds 30 -d "$(setting MQTT_DOMAIN)"
  install_cert
}

renew() {
  require_init
  [[ -s "$runtime/cloudflare.ini" ]] || fail 'run "bash deploy/mqtt.sh cert" first.'
  certbot renew --quiet
  install_cert
}

publish() {
  # CHECK_CA_FILE is for a private test CA; production uses the public CAs.
  local ca=(--tls-use-os-certs) mount=()
  if [[ -n "${CHECK_CA_FILE:-}" ]]; then
    ca=(--cafile /ca.pem)
    mount=(-v "$CHECK_CA_FILE:/ca.pem:ro")
  fi
  BROKER_PASSWORD="$1" docker run --rm --network "$network" ${mount[@]+"${mount[@]}"} -e BROKER_PASSWORD \
    --entrypoint sh "$client_image" -c \
    'exec mosquitto_pub -u backend-service -P "$BROKER_PASSWORD" -q 1 -t sensors/broker-check/telemetry -m "{}" "$@"' \
    sh -h "$(setting MQTT_DOMAIN)" -p 8883 "${ca[@]}" 2>&1
}

check() {
  require_init
  require_network
  local domain output
  domain="$(setting MQTT_DOMAIN)"
  output="$(publish "$(cat "$runtime/secrets/backend_password")")" ||
    fail "backend login failed: $output"
  echo "OK    backend-service logs in at $domain:8883 with a trusted certificate"
  if output="$(publish wrong-password)" || ! grep -qiE 'bad user name|not authori' <<<"$output"; then
    fail "a wrong password was not rejected as expected: $output"
  fi
  echo 'OK    wrong password is rejected'
  compose exec -T emqx openssl x509 -noout -enddate -in /run/pscubesat/certs/fullchain.pem |
    sed 's/^notAfter=/OK    certificate valid until /'
  cat <<EOF

This ran inside the server. Now confirm the public address from another network (must print "0 (ok)"):
  openssl s_client -connect $domain:8883 -servername $domain </dev/null 2>/dev/null | grep 'Verify return code'
EOF
}

up() {
  require_init
  require_network
  [[ -s "$runtime/certs/fullchain.pem" && -s "$runtime/certs/privkey.pem" ]] ||
    fail 'no certificate yet. Run "bash deploy/mqtt.sh cert" first.'
  # A checkout made under a strict umask would be unreadable to the container.
  chmod a+r "$mqtt_dir/base.hocon" "$mqtt_dir/acl.conf"
  if ! compose up -d --wait --wait-timeout 180; then
    compose logs --tail=40 emqx >&2
    fail 'the broker did not become healthy.'
  fi
  check
}

backend_env() {
  require_init
  cat <<EOF
MQTT_HOST=$(setting MQTT_DOMAIN)
MQTT_PORT=8883
MQTT_USERNAME=backend-service
MQTT_PASSWORD=$(cat "$runtime/secrets/backend_password")
MQTT_TOPIC=sensors/#
MQTT_TLS=true
MQTT_TLS_VERIFY=true
MQTT_CA_FILE=
DEVICE_MQTT_AUTH=per_device
DEVICE_MQTT_USERNAME=
DEVICE_MQTT_PASSWORD=
EOF
}

[[ $# -gt 0 ]] || usage
case "$1" in
  init | db | cert | up | check | renew) "$1" ;;
  backend-env) backend_env ;;
  install-cert) require_init; install_cert ;;
  help | -h | --help) usage ;;
  *) require_init; compose "$@" ;;
esac
