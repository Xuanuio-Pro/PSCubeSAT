# MQTT server tự dựng (EMQX) — triển khai và chuyển khỏi HiveMQ

Lập ngày 24/12/2026. Production đang dùng HiveMQ Cloud Serverless; sau **31/12/2026** client không kết nối được nữa và cluster bị xóa vĩnh viễn ([thông báo](https://docs.hivemq.com/hivemq-cloud/serverless-end-of-life.html)). Nên chuyển xong trước **29/12** để còn thời gian quay lui.

## 1. Đặt ở đâu

EMQX chạy trên **server production**, cùng mạng Docker với PostgreSQL. Broker hỏi PostgreSQL mỗi lần bo đăng nhập, nên đặt cùng máy thì không phải mở DB ra ngoài. Broker là một project Compose riêng (`pscubesat-mqtt`): phát hành web không đụng tới nó.

```mermaid
flowchart LR
  ESP[ESP32] -->|MQTTS 8883| MQ
  WEB[Trình duyệt] -->|Cloudflare Tunnel| BE
  subgraph PROD[Server production]
    MQ[EMQX] -->|kiểm tra tài khoản| PG[(PostgreSQL)]
    BE[FastAPI] -->|nhận dữ liệu| MQ
    BE --> PG
  end
```

Trong repo:

| File | Việc |
|---|---|
| `deploy/mqtt.sh` | Mọi lệnh cài đặt và vận hành |
| `deploy/mqtt/docker-compose.yml` | Container EMQX 6.2.4 |
| `deploy/mqtt/base.hocon`, `acl.conf` | TLS, xác thực, phân quyền topic |
| `deploy/mqtt/.env.example` | Tên miền, email, tên mạng Docker |
| `scripts/test-mqtt-broker.py` | Test tự động, chạy lại khi đổi cấu hình hoặc phiên bản |

Mật khẩu, token và chứng chỉ nằm trong `deploy/mqtt/.env` và `deploy/mqtt/runtime/`, không vào Git.

## 2. Chuẩn bị

1. **Cloudflare DNS:** sửa bản ghi A `mqtt` (đang trỏ `14.224.143.43`) thành IP public của server production, chọn **DNS only** (mây xám). Cloudflare Tunnel không chuyển được MQTT cho ESP32.
2. **Cloudflare API token:** quyền `Zone:DNS:Edit`, chỉ cho `p-tech.xyz`. Dùng để xin và gia hạn chứng chỉ, không cần mở cổng 80.
3. **Firewall/router:** mở TCP **8883** vào server production. Không mở 1883, 8083, 8084, 18083.
4. Server còn trống khoảng 1 GB RAM (`free -h`). Broker dùng khoảng 340 MB khi chưa có tải.

## 3. Dựng broker (chưa ảnh hưởng ai)

Trong thư mục PSCubeSAT trên server, sau khi đã lấy code có các file trên. Không cần build lại web.

```bash
bash deploy/mqtt.sh init     # tạo mật khẩu ngẫu nhiên và deploy/mqtt/.env
nano deploy/mqtt/.env        # điền CERT_EMAIL, kiểm tra APP_NETWORK
bash deploy/mqtt.sh db       # cho EMQX đọc tài khoản thiết bị
bash deploy/mqtt.sh cert     # hỏi Cloudflare token rồi xin chứng chỉ
bash deploy/mqtt.sh up       # chạy broker và tự kiểm tra
```

`up` phải in ba dòng `OK`. Tên mạng thật, nếu khác mặc định `pscubesat_cubesat_net`:

```bash
docker ps --format 'table {{.Names}}\t{{.Networks}}' | grep postgres
```

Sau đó kiểm tra từ **một máy ở mạng khác** (ví dụ laptop dùng 4G):

```bash
openssl s_client -connect mqtt.p-tech.xyz:8883 -servername mqtt.p-tech.xyz </dev/null 2>/dev/null | grep 'Verify return code'
```

Phải ra `0 (ok)`. Không ra gì là do DNS, firewall hoặc NAT. Chưa đạt thì chưa sang bước 4.

## 4. Kết nối production sang broker mới

Làm ngoài giờ học.

```bash
cp -p fastapi-backend/.env fastapi-backend/.env.hivemq.bak
bash deploy/mqtt.sh backend-env     # in các dòng MQTT cần dùng
nano fastapi-backend/.env           # thay các dòng MQTT_* và DEVICE_MQTT_* bằng phần vừa in
bash deploy/server.sh managed --tunnel up -d --wait --wait-timeout 180
bash deploy/server.sh managed --tunnel logs --tail=100 fastapi | grep MQTT
```

- Log phải có `Connected and subscribed`.
- Nếu server không chạy chế độ `managed --tunnel` thì dùng chế độ đang chạy.
- Phải dùng `up -d`; `restart` không nạp env mới.

Thử với bo thật:

- [ ] Cắm USB, mở trang thực hành: Serial hiện `[CLOUD] CFG OK`. Không phải nạp lại firmware.
- [ ] Chụp ảnh: Serial hiện `PHOTO SENT`, ảnh hiện trên web.
- [ ] Hai bo của hai tài khoản chạy cùng lúc, trên Wi-Fi phòng lab.
- [ ] `bash deploy/mqtt.sh restart`: BE tự nối lại, bo gửi được ảnh tiếp theo.

Báo lớp: mỗi bo cắm USB và mở trang thực hành **một lần** để nhận broker mới.

**Quay lui** (chỉ được đến 31/12): `cp -p fastapi-backend/.env.hivemq.bak fastapi-backend/.env` rồi chạy lại `up -d --wait`.

## 5. Vận hành

Tự gia hạn chứng chỉ, thêm bằng `crontab -e` của user đã chạy các lệnh trên. **Bắt buộc**: chứng chỉ sống 90 ngày, hết hạn thì BE mất kết nối.

```cron
17 3 * * 1 cd /đường/dẫn/PSCubeSAT && bash deploy/mqtt.sh renew >> deploy/mqtt/runtime/renew.log 2>&1
```

| Việc | Lệnh |
|---|---|
| Xem trạng thái, log | `bash deploy/mqtt.sh ps`, `bash deploy/mqtt.sh logs --tail=50` |
| Kiểm tra đăng nhập và hạn chứng chỉ | `bash deploy/mqtt.sh check` |
| Mở dashboard | `ssh -L 18083:127.0.0.1:18083 <server>`, vào `http://127.0.0.1:18083`, tài khoản `admin`, mật khẩu `EMQX_DASHBOARD_PASSWORD` trong `deploy/mqtt/.env` |
| Áp dụng `base.hocon` hoặc `acl.conf` đã sửa | `bash deploy/mqtt.sh restart`, rồi `bash deploy/mqtt.sh check` |
| Test sau khi đổi cấu hình (máy dev, cần Docker) | `node scripts/python.mjs scripts/test-mqtt-broker.py` |

Lưu ý:

- Sửa `runtime/secrets/users.csv` không đổi mật khẩu `backend-service`, vì EMQX chỉ đọc file này khi tài khoản chưa có. Muốn đổi thì vào dashboard.
- Thu hồi thiết bị chỉ chặn lần đăng nhập sau, không ngắt phiên đang mở.
- Không chạy BE thứ hai trỏ vào broker này; hai BE sẽ cùng nhận dữ liệu.
- EMQX miễn phí khi chạy một node; ghép cluster cần giấy phép ([FAQ](https://www.emqx.com/en/content/license-faq)).

## 6. Đã kiểm tra

- `scripts/test-mqtt-broker.py`: 17/17, dùng migration và code cấp thiết bị thật. Gồm ảnh 2 MiB, chặn bo đọc/ghi topic của bo khác, đổi và thu hồi mật khẩu, thay chứng chỉ không cần khởi động lại, tạo lại container.
- Chạy trọn quy trình ở mục 3 trên Docker Linux riêng bằng user thường, `umask 077`. Bước xin chứng chỉ được giả lập.

**Chưa kiểm tra:** Let's Encrypt và Cloudflare token thật, cổng 8883 từ Internet, ESP32 thật, Wi-Fi phòng lab, tải nhiều bo cùng lúc.

Việc sau khi ổn định: firmware kiểm tra chứng chỉ thật thay cho `setInsecure()` (phải build lại compiler image và nạp lại bo).
