# UPS + Shopify Integration — Docker Desktop Setup Guide

Hướng dẫn này giúp bạn triển khai ứng dụng tích hợp UPS & Shopify lên **Docker Desktop** trên Windows. Việc sử dụng Docker giúp đơn giản hóa quá trình chạy nền, tự khởi động lại, bảo mật thông tin và quản lý Cloudflare Tunnel mà không cần cài đặt Node.js hay Cloudflared trực tiếp trên hệ điều hành Windows.

```
+--------------------------------------------------------------------------+
| Windows Server / Host (Chạy Docker Desktop)                             |
|                                                                          |
|   +--------------------------+          +-----------------------------+  |
|   | Container: Node App      |  <---->  | Container: Cloudflared      |  |
|   | - Webhook Handler        |  (Net)   | - Kết nối an toàn           |  |
|   | - Tạo nhãn UPS (Port3002)|          | - Cloudflare Edge Tunnel     |  |
|   +--------------------------+          +-----------------------------+  |
|                 |                                      ↑                 |
|          [Volume Mount]                                |                 |
|                 ↓                                      ↓                 |
|        Thư mục ./labels trên Windows           Internet (Shopify webhook)|
+--------------------------------------------------------------------------+
```

---

## Yêu cầu hệ thống

1. **Windows 10/11** hoặc **Windows Server 2019+** (64-bit).
2. **Docker Desktop** đã được cài đặt và đang chạy (khuyên dùng chế độ WSL 2):
   - Tải tại: https://www.docker.com/products/docker-desktop
3. Tài khoản **Cloudflare** quản lý domain `ordinairevietnam.com`.

---

## Bước 1: Chuẩn bị thư mục dự án

1. Mở PowerShell hoặc File Explorer và tạo một thư mục làm việc, ví dụ: `C:\shopify-execute`.
2. Sao chép toàn bộ mã nguồn của dự án vào thư mục này. Cấu trúc cơ bản sẽ như sau:

```text
C:\shopify-execute\
├── src\
│   ├── ups-server.js
│   ├── ups-label.js
│   └── ...
├── package.json
└── .env
```

---

## Bước 2: Tạo Dockerfile (Đóng gói ứng dụng)

Tạo file `C:\shopify-execute\Dockerfile` với nội dung dưới đây. File này định nghĩa môi trường chạy ứng dụng Node.js:

```dockerfile
FROM node:22-alpine

# Cài đặt tzdata để đồng bộ múi giờ Việt Nam
RUN apk add --no-cache tzdata
ENV TZ=Asia/Ho_Chi_Minh

WORKDIR /app

# Sao chép file mô tả thư viện để cài đặt trước (tận dụng Docker cache)
COPY package*.json ./
RUN npm install --production

# Sao chép toàn bộ mã nguồn của ứng dụng
COPY . .

# Tạo thư mục chứa nhãn PDF
RUN mkdir -p labels

# Mở cổng chạy ứng dụng Express
EXPOSE 3001

CMD ["node", "src/ups-server.js"]
```

---

## Bước 3: Tạo docker-compose.yml (Quản lý các dịch vụ)

Tạo file `C:\shopify-execute\docker-compose.yml` với nội dung dưới đây. File này quản lý cả Node.js app và Cloudflared tunnel chạy song song trong một mạng nội bộ:

```yaml
services:
  app:
    build: .
    container_name: shopify-ups-app
    restart: unless-stopped
    env_file:
      - .env
    ports:
      - "3002:3001"
    volumes:
      - ./labels:/app/labels

  tunnel:
    image: cloudflare/cloudflared:latest
    container_name: shopify-ups-tunnel
    restart: unless-stopped
    depends_on:
      - app
    env_file:
      - .env
    command: tunnel --no-autoupdate run --token ${CLOUDFLARE_TUNNEL_TOKEN}
```

> [!NOTE]
> - Cổng chạy ứng dụng trên máy Host được map từ 3001 thành 3002 (`3002:3001`) để tránh xung đột với cổng `3001` đang được sử dụng bởi dịch vụ `content-evaluator` trên máy chủ.
> - Thư mục `./labels` trên máy Windows của bạn sẽ được đồng bộ (Volume Mount) với thư mục `/app/labels` trong container. Nhờ vậy, file PDF label khi được tải về sẽ xuất hiện ngay trên máy Windows để bạn dễ dàng in ấn và quản lý, đồng thời không bị mất khi rebuild container.
> - Cờ `restart: unless-stopped` giúp cả App và Tunnel tự khởi động lại khi Docker Desktop khởi động cùng Windows.

---

## Bước 4: Tạo cấu hình file `.env`

Tạo file `C:\shopify-execute\.env` với các cấu hình thực tế của bạn. Đảm bảo có dòng `CLOUDFLARE_TUNNEL_TOKEN` chứa token của Cloudflare Tunnel:

```env
# ============================================================
# Shopify Stores Access Tokens
# ============================================================
STORE1_SHOP_DOMAIN=your-store.myshopify.com
STORE1_ACCESS_TOKEN=shpat_your_store1_access_token_here

# Dành cho Store 2 (Nếu không dùng có thể điền thông tin dummy)
SHOPIFY_SHOP=your-second-store.myshopify.com
SHOPIFY_ACCESS_TOKEN=shpat_your_store2_access_token_here

# ============================================================
# UPS API Credentials
# ============================================================
UPS_CLIENT_ID=your_ups_client_id_here
UPS_CLIENT_SECRET=your_ups_client_secret_here
UPS_ACCOUNT_NUMBER=your_ups_account_number_here

# ============================================================
# Shipper Address (Origin — Kho gửi hàng)
# ============================================================
UPS_SHIPPER_NAME=Your Shop Name
UPS_SHIPPER_PHONE=+84xxxxxxxxx
UPS_SHIPPER_ADDRESS1=Your Warehouse Address
UPS_SHIPPER_CITY=Ho Chi Minh City
UPS_SHIPPER_POSTAL_CODE=700000
UPS_SHIPPER_COUNTRY=VN
UPS_SHIPPER_STATE_PROVINCE=VN-SG

# ============================================================
# Server Config
# ============================================================
UPS_CALLBACK_URL=https://your-domain.example.com/api/ups-rates
UPS_SERVER_PORT=3001

# Shopify webhook signing secret — điền sau khi đã đăng ký webhook
# Lấy tại: Shopify Admin → Settings → Notifications → Webhooks → ORDERS_PAID → Signing secret
STORE1_WEBHOOK_SECRET=whsec_your_store1_webhook_secret_here
STORE2_WEBHOOK_SECRET=whsec_your_store2_webhook_secret_here

# ============================================================
# Cloudflare Tunnel Token
# ============================================================
CLOUDFLARE_TUNNEL_TOKEN=ey...your_cloudflare_tunnel_token_here
```

---

## Bước 5: Cấu hình Cloudflare Tunnel trên Zero Trust Dashboard

Thay vì cấu hình bằng dòng lệnh phức tạp trên Windows, bạn làm theo các bước trực quan trên Cloudflare Zero Trust:

1. Truy cập **Cloudflare Zero Trust Dashboard** (https://one.dash.cloudflare.com).
2. Đi tới **Networks** → **Tunnels** → Click **Create a Tunnel**.
3. Chọn loại tunnel là **Cloudflared** (mặc định) → Đặt tên tunnel (ví dụ: `ups-integration-tunnel`).
4. Ở màn hình cài đặt, phần **Choose environment**, bạn nhìn xuống phía dưới sẽ thấy chuỗi **Tunnel Token** đi kèm sau tham số `--token` (một chuỗi dài bắt đầu bằng `ey...`).
   - Copy chuỗi này và điền vào dòng `CLOUDFLARE_TUNNEL_TOKEN` trong file `.env`.
5. Chuyển sang tab **Public Hostname Page** để cấu hình routing:
   - **Subdomain**: `api`
   - **Domain**: `ordinairevietnam.com`
   - **Path**: để trống
   - **Service**: Chọn `HTTP` và nhập địa chỉ `http://app:3001` (với `app` là tên service của ứng dụng Node được định nghĩa trong `docker-compose.yml`).
6. Bấm **Save tunnel**.

---

## Bước 6: Khởi chạy ứng dụng

Mở **PowerShell (Admin)**, di chuyển đến thư mục dự án và khởi động Docker Compose:

```powershell
cd C:\shopify-execute

# Khởi chạy các container dưới dạng chạy nền (detached mode)
docker compose up -d --build
```

Docker Desktop sẽ tự động tải các base image, cài đặt dependencies, tạo container và chạy ngầm.

---

## Bước 7: Đăng ký Webhook Shopify

Chạy lệnh đăng ký webhook trực tiếp từ container ứng dụng của bạn:

```powershell
# Thực thi script đăng ký webhook bên trong container
docker compose exec app npm run ups:webhook:register
```

Sau khi đăng ký thành công, hãy truy cập vào **Shopify Admin** → **Settings** → **Notifications** → **Webhooks**, tìm webhook `ORDERS_PAID` mới tạo, copy **Signing secret** và cập nhật vào biến `STORE1_WEBHOOK_SECRET` trong file `.env`.

Sau đó khởi động lại ứng dụng để cập nhật cấu hình mới:
```powershell
docker compose restart app
```

---

## Bước 8: Kiểm tra hoạt động

1. **Kiểm tra trạng thái container**:
   ```powershell
   docker compose ps
   # Phải thấy cả 2 container shopify-ups-app và shopify-ups-tunnel ở trạng thái Running/Up
   ```

2. **Kiểm tra log của ứng dụng**:
   ```powershell
   docker compose logs -f app
   ```

3. **Kiểm tra kết nối qua Tunnel**:
   Mở trình duyệt hoặc dùng lệnh curl để truy cập:
   ```powershell
   curl https://api.ordinairevietnam.com/health
   # Kết quả mong đợi: {"status":"ok"}
   ```

---

## Xử lý sự cố (Troubleshooting)

| Vấn đề | Kiểm tra & Khắc phục |
|--------|----------|
| **Không kết nối được Public URL** | Chạy lệnh `docker compose logs tunnel` để kiểm tra log của Cloudflared. Kiểm tra xem Token điền trong file `.env` đã chính xác chưa. |
| **Ứng dụng Node.js bị crash** | Chạy lệnh `docker compose logs app` để xem chi tiết thông tin lỗi runtime của Node.js. |
| **File nhãn dán PDF không xuất hiện trên máy Windows** | Kiểm tra xem Docker Desktop đã được cấp quyền đọc/ghi ổ đĩa chưa. Đường dẫn mount trong docker-compose.yml là `./labels:/app/labels` sẽ lấy đúng thư mục `labels` tại thư mục chứa file docker-compose.yml. |
| **Lỗi UPS API 400 hoặc 401** | Kiểm tra các thông số đăng nhập UPS trong `.env` và chắc chắn thông tin địa chỉ gửi hàng (`UPS_SHIPPER_COUNTRY`, `UPS_SHIPPER_STATE_PROVINCE`) trùng khớp với thông tin đăng ký trên UPS Account. |
