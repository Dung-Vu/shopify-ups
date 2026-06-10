# Shopify ↔ UPS Integration

Containerized Node.js service that connects a Shopify store to the UPS Shipping API. When an order is paid, it auto-generates a UPS label, fulfils the order with the tracking number, and exposes a flat-rate carrier service at checkout.

## What it does

- **Auto label** — On Shopify `orders/paid`, calls UPS Shipping API, saves the PDF to a mounted `./labels` folder.
- **Auto fulfilment** — Pushes the UPS tracking number back to Shopify and notifies the customer.
- **Carrier rates** — Returns 2 flat-rate shipping options at checkout (no upstream call to UPS, so checkout never blocks on UPS latency).
- **Dual store** — Routes webhooks and orders by `X-Shopify-Shop-Domain`; each store keeps its own token and webhook secret.
- **Self-hosted** — Runs as a single Node container + a Cloudflare Tunnel container; restarts automatically with Docker.

## Stack

- Node.js 22 (Alpine)
- Express
- Axios
- UPS OAuth2 + Shipping API
- Shopify Admin REST API (2024-07)
- Cloudflare Tunnel
- Docker Compose

## Layout

```
src/
  ups-server.js           Express app (webhook + carrier endpoints)
  ups-label.js            UPS OAuth + ShipmentRequest builder + PDF save
  clients.js              Shopify REST client factory
  register-ups-webhook.js One-shot script to register the orders/paid webhook
  register-ups-carrier.js One-shot script to register the carrier service
docs/
  huong-dan-van-hanh.md   Vietnamese ops guide (no tech jargon)
  huong-dan-van-hanh.pdf  PDF version of the ops guide
  how-it-works.md         Sequence diagrams of the three flows
```

## Config

All secrets and endpoints live in `.env` (see `.env.example`). No credentials are hardcoded. Shopify tokens, UPS client credentials, and the Cloudflare tunnel token are required to run; webhook signing secrets are filled in after running the registration scripts.

## Docs

- **Ops / non-technical** — `docs/huong-dan-van-hanh.md` (or the PDF). Day-to-day workflow for warehouse staff.
- **Flows** — `docs/how-it-works.md`. Sequence diagrams of the three paths (paid → label, checkout rate, setup).
- **Local webhook test** — `test-webhook.ps1`. Mocks a signed Shopify POST so you can exercise the full pipeline without a real order.
