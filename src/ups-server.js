require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const { createShopifyClient } = require("./clients");
const { createUPSLabel } = require("./ups-label");

const app = express();
const PORT = process.env.UPS_SERVER_PORT || 3001;

// Capture the raw body buffer for Shopify webhook HMAC verification
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    }
  })
);

/**
 * Verify Shopify Webhook Signature
 */
function verifyWebhook(req, secret) {
  const hmacHeader = req.headers["x-shopify-hmac-sha256"];
  if (!hmacHeader || !secret) {
    return false;
  }
  const calculatedHmac = crypto
    .createHmac("sha256", secret)
    .update(req.rawBody)
    .digest("base64");

  return calculatedHmac === hmacHeader;
}

/**
 * Health Check Endpoint
 */
app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", service: "shopify-ups-integration" });
});

/**
 * Shopify Webhook Endpoint: orders/paid
 */
app.post("/webhooks/orders-paid", async (req, res) => {
  const shopDomain = req.headers["x-shopify-shop-domain"];
  const orderPayload = req.body;

  console.log(`[Webhook] Received orders/paid webhook for order ${orderPayload.name} from store ${shopDomain}`);

  // Retrieve correct webhook secret based on the store domain
  let secret = process.env.STORE1_WEBHOOK_SECRET;
  const store2Domain = process.env.SHOPIFY_SHOP ? process.env.SHOPIFY_SHOP.trim().toLowerCase() : "";
  const currentDomainClean = shopDomain ? shopDomain.trim().toLowerCase() : "";

  if (currentDomainClean === store2Domain && process.env.STORE2_WEBHOOK_SECRET) {
    secret = process.env.STORE2_WEBHOOK_SECRET;
  }

  // Verify HMAC signature
  if (!verifyWebhook(req, secret)) {
    console.warn(`[Webhook] [Unauthorized] Webhook signature verification failed for order ${orderPayload.name}`);
    return res.status(401).json({ error: "Invalid webhook signature" });
  }

  // Respond 200 OK immediately to Shopify to prevent timeout (Shopify expects response within 5 seconds)
  res.status(200).json({ status: "received" });

  // Process label generation and fulfillment asynchronously in the background
  processOrderFulfillment(orderPayload, shopDomain).catch((err) => {
    console.error(`[Background Process] Error handling order ${orderPayload.name}:`, err.message);
  });
});

/**
 * Async background worker to generate UPS label and fulfill order in Shopify
 */
async function processOrderFulfillment(order, shopDomain) {
  console.log(`[Worker] Starting label generation and fulfillment for Order #${order.name} (ID: ${order.id})`);

  // 1. Generate UPS label and save PDF
  let labelInfo;
  try {
    labelInfo = await createUPSLabel(order, shopDomain);
  } catch (error) {
    console.error(`[Worker] [UPS Error] Failed to generate label for Order #${order.name}:`, error.response ? JSON.stringify(error.response.data) : error.message);
    return;
  }

  // 2. Initialize Shopify client
  const shopifyClient = createShopifyClient(shopDomain);

  // 3. Fulfill the order on Shopify
  try {
    console.log(`[Worker] [Shopify] Fetching fulfillment orders for Order #${order.name}`);
    const fulfillmentOrders = await shopifyClient.getFulfillmentOrders(order.id);
    
    // Filter out only open or in-progress fulfillment orders
    const activeFulfillments = fulfillmentOrders.filter(
      (fo) => fo.status === "open" || fo.status === "in_progress"
    );

    if (activeFulfillments.length === 0) {
      console.log(`[Worker] [Shopify] Order #${order.name} has no open fulfillment orders. It may already be fulfilled.`);
      return;
    }

    for (const fo of activeFulfillments) {
      console.log(`[Worker] [Shopify] Fulfilling Fulfillment Order #${fo.id} for Order #${order.name}`);
      await shopifyClient.createFulfillment({
        message: "Fulfillment created automatically by UPS integration",
        notify_customer: true,
        tracking_info: {
          number: labelInfo.trackingNumber,
          url: labelInfo.trackingUrl,
          company: "UPS"
        },
        line_items_by_fulfillment_order: [
          {
            fulfillment_order_id: fo.id
          }
        ]
      });
      console.log(`[Worker] [Shopify] Successfully fulfilled Fulfillment Order #${fo.id}.`);
    }
    console.log(`[Worker] Complete for Order #${order.name}. Tracking Number: ${labelInfo.trackingNumber}`);
  } catch (error) {
    console.error(`[Worker] [Shopify Error] Failed to fulfill Order #${order.name}:`, error.response ? JSON.stringify(error.response.data) : error.message);
  }
}

// ─── UPS Service code → human-readable name ─────────────────────────────────
const UPS_SERVICE_NAMES = {
  "01": "UPS Next Day Air",
  "02": "UPS 2nd Day Air",
  "03": "UPS Ground",
  "07": "UPS Worldwide Express",
  "08": "UPS Worldwide Expedited",
  "11": "UPS Standard",
  "12": "UPS 3 Day Select",
  "13": "UPS Next Day Air Saver",
  "14": "UPS Next Day Air Early",
  "54": "UPS Worldwide Express Plus",
  "59": "UPS 2nd Day Air A.M.",
  "65": "UPS Worldwide Saver",
  "82": "UPS Today Standard",
  "96": "UPS Worldwide Express Freight",
};

// ─── Internal fallback rate table ──────────────────────────────────────────
function calculateFallbackRates(destination, totalWeightKg, currency) {
  const isDomestic = destination.country === "VN";
  const rates = [];

  if (isDomestic) {
    rates.push({
      service_name: "UPS Standard Domestic",
      service_code: "UPS-STD-DOM",
      total_price: Math.round((currency === "VND" ? 35000 : 1.5) + totalWeightKg * (currency === "VND" ? 5000 : 0.2)).toString(),
      description: "Standard domestic courier shipping (3-5 business days)",
      currency: currency,
      source: "fallback",
    });
    rates.push({
      service_name: "UPS Express Domestic",
      service_code: "UPS-EXP-DOM",
      total_price: Math.round((currency === "VND" ? 75000 : 3.2) + totalWeightKg * (currency === "VND" ? 10000 : 0.4)).toString(),
      description: "Fast domestic courier shipping (1-2 business days)",
      currency: currency,
      source: "fallback",
    });
  } else {
    rates.push({
      service_name: "UPS Standard International",
      service_code: "UPS-STD-INT",
      total_price: Math.round((currency === "VND" ? 600000 : 25.0) + totalWeightKg * (currency === "VND" ? 120000 : 5.0)).toString(),
      description: "UPS Standard international shipping (5-9 business days)",
      currency: currency,
      source: "fallback",
    });
    rates.push({
      service_name: "UPS Worldwide Express Saver",
      service_code: "UPS-SAV-INT",
      total_price: Math.round((currency === "VND" ? 1100000 : 45.0) + totalWeightKg * (currency === "VND" ? 120000 : 5.0) * 1.2).toString(),
      description: "UPS Worldwide Express Saver (3-5 business days)",
      currency: currency,
      source: "fallback",
    });
  }
  return rates;
}

// ─── UPS API OAuth token ──────────────────────────────────────────────────
async function getUpsAccessToken() {
  const auth = Buffer.from(`${process.env.UPS_CLIENT_ID}:${process.env.UPS_CLIENT_SECRET}`).toString("base64");
  const res = await fetch("https://onlinetools.ups.com/security/v1/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${auth}` },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`UPS token error: ${res.status} ${err}`);
  }
  const data = await res.json();
  return data.access_token;
}

// ─── Call UPS Rating API (with timeout) ───────────────────────────────────
async function fetchUpsRates(token, origin, destination, totalWeightKg, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = {
      RateRequest: {
        Request: { RequestOption: "Shop" },
        Shipment: {
          Shipper: {
            ShipperNumber: process.env.UPS_ACCOUNT_NUMBER,
            Address: {
              PostalCode: origin.postal_code || "",
              CountryCode: origin.country_code || origin.country || "VN",
            },
          },
          ShipTo: {
            Address: {
              PostalCode: destination.postal_code || "",
              CountryCode: destination.country_code || destination.country || "VN",
              ResidentialAddressIndicator: "",
            },
          },
          ShipFrom: {
            Address: {
              PostalCode: origin.postal_code || "",
              CountryCode: origin.country_code || origin.country || "VN",
            },
          },
          Service: { Code: "65" },
          Package: [{
            PackagingType: { Code: "02" },
            PackageWeight: { UnitOfMeasurement: { Code: "KGS" }, Weight: String(Math.max(totalWeightKg, 0.1).toFixed(2)) },
          }],
        },
      },
    };

    const res = await fetch("https://onlinetools.ups.com/api/rating/v2205/Shop", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        transId: `shopify-${Date.now()}`,
        transactionSrc: "shopify-ups-integration",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`UPS Rating error: ${res.status} ${err}`);
    }

    const data = await res.json();
    return data.RateResponse?.RatedShipment || [];
  } finally {
    clearTimeout(timer);
  }
}

// ─── Currencies that have no fractional units (no minor unit, no *100) ────
// Shopify expects amounts in the currency's minor unit (e.g. USD cents).
// Zero-decimal currencies (VND, JPY, KRW, ...) are already in their final form.
const ZERO_DECIMAL_CURRENCIES = new Set([
  "VND", "JPY", "KRW", "IDR", "CLP", "PYG", "UGX", "HUF", "TWD",
]);

// ─── UPS real rates → Shopify format ───────────────────────────────────────
function formatUpsRates(ratedShipments) {
  const MARKUP = 1.05; // 5% safety margin to avoid losing money on shipping
  return ratedShipments.map((shipment) => {
    const code = shipment.Service?.Code;
    const name = UPS_SERVICE_NAMES[code] || `UPS Service ${code}`;
    const charges = parseFloat(shipment.TotalCharges?.MonetaryValue || "0");
    const currency = shipment.TotalCharges?.CurrencyCode || "USD";
    // Convert to minor units. Zero-decimal currencies skip the ×100 step.
    const minorMultiplier = ZERO_DECIMAL_CURRENCIES.has(currency) ? 1 : 100;
    const totalInMinorUnits = Math.round(charges * MARKUP * minorMultiplier);
    return {
      service_name: name,
      service_code: `ups_${code}`,
      total_price: String(totalInMinorUnits),
      currency,
      description: name,
      source: "ups-live",
    };
  });
}

/**
 * Shopify Carrier Service Rate Calculation Callback
 * Strategy: Try UPS API first (2.5s timeout) → fallback to internal table
 */
app.post("/api/ups-rates", async (req, res) => {
  const startTime = Date.now();
  console.log("[Carrier Rates] Request received for checkout rating");

  const payload = req.body;
  const rateRequest = payload.rate;

  if (!rateRequest) {
    return res.status(400).json({ error: "Invalid carrier rate request payload" });
  }

  const { origin, destination } = rateRequest;
  const items = rateRequest.items || [];
  const currency = rateRequest.currency || "VND";

  let totalWeightKg = items.reduce((sum, item) => sum + ((item.grams || 0) * item.quantity), 0) / 1000;
  if (totalWeightKg <= 0) totalWeightKg = 1.0;

  // ═══ Try UPS API first (with timeout) ═══
  try {
    console.log(`[Carrier Rates] Trying UPS API: ${origin?.country_code || "VN"} → ${destination?.country_code || "?"}, ${totalWeightKg.toFixed(2)}kg`);
    const token = await getUpsAccessToken();
    const ratedShipments = await fetchUpsRates(token, origin, destination, totalWeightKg, 2500);

    if (ratedShipments.length > 0) {
      const rates = formatUpsRates(ratedShipments);
      const elapsed = Date.now() - startTime;
      console.log(`[Carrier Rates] ✓ UPS live rates: ${rates.length} options in ${elapsed}ms`);
      return res.json({ rates });
    }
  } catch (err) {
    console.warn(`[Carrier Rates] UPS API failed (${err.message}) — using fallback table`);
  }

  // ═══ Fallback: internal pricing table ═══
  const rates = calculateFallbackRates(destination, totalWeightKg, currency);
  const elapsed = Date.now() - startTime;
  console.log(`[Carrier Rates] ⚠ Fallback rates: ${rates.length} options in ${elapsed}ms`);
  return res.json({ rates });
});

// Start the Express server
app.listen(PORT, "0.0.0.0", () => {
  console.log("=================================================");
  console.log(`🚀 Shopify-UPS Webhook Server listening on port ${PORT}`);
  console.log(`📍 Webhook endpoint: http://localhost:${PORT}/webhooks/orders-paid`);
  console.log(`📍 Carrier rates:     http://localhost:${PORT}/api/ups-rates`);
  console.log(`📍 Health check:      http://localhost:${PORT}/health`);
  console.log("=================================================");
});
