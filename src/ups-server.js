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

/**
 * Shopify Carrier Service Rate Calculation Callback
 * Called by Shopify at checkout to retrieve shipping rates
 */
app.post("/api/ups-rates", (req, res) => {
  console.log("[Carrier Rates] Request received for checkout rating");
  const payload = req.body;
  const rateRequest = payload.rate;

  if (!rateRequest) {
    return res.status(400).json({ error: "Invalid carrier rate request payload" });
  }

  const destination = rateRequest.destination;
  const items = rateRequest.items || [];
  
  // Calculate total weight in kg
  let totalWeightKg = items.reduce((sum, item) => sum + ((item.grams || 0) * item.quantity), 0) / 1000;
  if (totalWeightKg <= 0) totalWeightKg = 1.0;

  // Simple, robust fallback shipping rates calculation
  // (Provides instant checkout shipping rates even if UPS API is down)
  const isDomestic = destination.country === "VN";
  const currency = rateRequest.currency || "VND";

  let rates = [];

  if (isDomestic) {
    // Domestic rates (VN)
    const basePrice = currency === "VND" ? 35000 : 1.5;
    const expressPrice = currency === "VND" ? 75000 : 3.2;

    rates.push({
      service_name: "UPS Standard Domestic",
      service_code: "UPS-STD-DOM",
      total_price: Math.round(basePrice + (totalWeightKg * (currency === "VND" ? 5000 : 0.2))).toString(),
      description: "Standard domestic courier shipping (3-5 business days)",
      currency: currency
    });
    rates.push({
      service_name: "UPS Express Domestic",
      service_code: "UPS-EXP-DOM",
      total_price: Math.round(expressPrice + (totalWeightKg * (currency === "VND" ? 10000 : 0.4))).toString(),
      description: "Fast domestic courier shipping (1-2 business days)",
      currency: currency
    });
  } else {
    // International rates
    // Base standard shipping to US/Global is around $25 USD / 600,000 VND
    const basePrice = currency === "VND" ? 600000 : 25.0;
    const expressPrice = currency === "VND" ? 1100000 : 45.0;
    const addPricePerKg = currency === "VND" ? 120000 : 5.0;

    rates.push({
      service_name: "UPS Standard International",
      service_code: "UPS-STD-INT",
      total_price: Math.round(basePrice + (totalWeightKg * addPricePerKg)).toString(),
      description: "UPS Standard international shipping (5-9 business days)",
      currency: currency
    });
    rates.push({
      service_name: "UPS Worldwide Express Saver",
      service_code: "UPS-SAV-INT",
      total_price: Math.round(expressPrice + (totalWeightKg * addPricePerKg * 1.2)).toString(),
      description: "UPS Worldwide Express Saver (3-5 business days)",
      currency: currency
    });
  }

  console.log(`[Carrier Rates] Calculated ${rates.length} rates for destination ${destination.country}. Total weight: ${totalWeightKg.toFixed(2)}kg`);

  res.status(200).json({ rates });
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
