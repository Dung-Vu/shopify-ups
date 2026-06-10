# Shopify + UPS Integration Service

An automated, containerized Node.js service that integrates Shopify with the UPS Shipping API.

## Features
- **Auto Label Generation**: Automatically generates a UPS PDF shipping label when a Shopify order is paid.
- **Auto Fulfillment**: Fulfills the Shopify order dynamically with the UPS tracking number and tracking URL.
- **Shopify Carrier Service**: Offers calculated UPS shipping rates dynamically at Shopify checkout.
- **Dual Store Support**: Can dynamically process webhooks and orders from multiple Shopify stores.
- **Dockerized & Self-Healing**: Includes an embedded Cloudflared tunnel client and runs continuously under Docker Desktop.

---

## 📁 Repository Structure
```text
shopify-ups/
├── src/
│   ├── clients.js              # Shopify REST API clients
│   ├── ups-label.js            # UPS OAuth2 & Shipping API wrappers
│   ├── ups-server.js           # Express App (webhook and rate endpoints)
│   ├── register-ups-webhook.js # Script to register the Shopify webhook
│   └── register-ups-carrier.js # Script to register the Carrier Service
├── labels/                     # Output directory where PDF labels are stored
├── Dockerfile                  # Node.js Alpine container configuration
├── docker-compose.yml          # App & Cloudflare tunnel orchestration
├── .env.example                # Config template file
├── test-webhook.ps1            # Local PowerShell script to test HMAC webhook
└── README.md                   # This documentation
```

---

## 🚀 Quick Start (Docker Deployment)

### 1. Configure Environment Variables
Copy the template configuration file:
```powershell
cp .env.example .env
```
Open `.env` and fill in your actual credentials:
- **Shopify tokens**: Admin API access tokens for Store 1 and Store 2.
- **UPS API credentials**: Client ID, Client Secret, and Account Number.
- **Cloudflare Tunnel Token**: Your Zero Trust Tunnel token.

### 2. Start the Application
Build and run the services in detached mode:
```powershell
docker compose up -d --build
```
This starts two services:
- **`app`**: The Node.js server running on port `3001` inside the container network, mapped to port **`3002`** on the host.
- **`tunnel`**: The Cloudflare Tunnel agent that routes `api.ordinairevietnam.com` to `http://app:3001` internally.

### 3. Register Shopify Webhook
Run the one-time registration script inside the running container:
```powershell
docker compose exec app npm run ups:webhook:register
```
*Note: Make sure to copy the webhook signing secret from Shopify Admin (`Settings -> Notifications -> Webhooks -> ORDERS_PAID`) and add it to `STORE1_WEBHOOK_SECRET` in your `.env` file, then restart the app:*
```powershell
docker compose restart app
```

### 4. Register Carrier Service (Optional)
If you wish to provide calculated shipping rates at checkout:
```powershell
docker compose exec app npm run ups:carrier:register
```

---

## 🧪 Verification & Testing

### Health Check
Verify the service is running locally:
```powershell
curl http://localhost:3002/health
# Response: {"status":"ok","service":"shopify-ups-integration"}
```

Verify the service is accessible publicly via the tunnel:
```powershell
curl https://api.ordinairevietnam.com/health
```

### Local Webhook Test
To test the full HMAC verification, token generation, and label download without making live Shopify changes:
```powershell
powershell -ExecutionPolicy Bypass -File .\test-webhook.ps1
```
Check the server logs to verify:
```powershell
docker compose logs -f app
```
You should see:
1. Webhook payload signature successfully verified.
2. UPS OAuth token successfully generated.
3. Label generated and saved to [labels/](file:///c:/Users/Admin/Desktop/Bonario/shopify-ups/labels) folder on the host Windows machine.

---

## 🪵 Maintenance & Troubleshooting

- **Check Logs**:
  ```powershell
  docker compose logs -f app       # Node.js Server logs
  docker compose logs -f tunnel    # Cloudflare Tunnel logs
  ```
- **Stop Services**:
  ```powershell
  docker compose down
  ```
- **Labels Volume Mount**:
  Generated PDF labels are stored inside `./labels` in the project root directory. You can access and print them directly from Windows.
