const axios = require("axios");

function getShopCredentials(shopDomain) {
  // Normalize the shop domain to handle cases like raw input or different subdomains
  const cleanDomain = shopDomain ? shopDomain.trim().toLowerCase() : "";
  const store1 = process.env.STORE1_SHOP_DOMAIN ? process.env.STORE1_SHOP_DOMAIN.trim().toLowerCase() : "";
  const store2 = process.env.SHOPIFY_SHOP ? process.env.SHOPIFY_SHOP.trim().toLowerCase() : "";

  if (cleanDomain === store1) {
    return {
      domain: process.env.STORE1_SHOP_DOMAIN,
      token: process.env.STORE1_ACCESS_TOKEN
    };
  } else if (cleanDomain === store2) {
    return {
      domain: process.env.SHOPIFY_SHOP,
      token: process.env.SHOPIFY_ACCESS_TOKEN
    };
  }

  // Fallback to Store 1 if domain doesn't match
  return {
    domain: process.env.STORE1_SHOP_DOMAIN || "your-store.myshopify.com",
    token: process.env.STORE1_ACCESS_TOKEN
  };
}

function createShopifyClient(shopDomain) {
  const { domain, token } = getShopCredentials(shopDomain);
  const baseURL = `https://${domain}/admin/api/2024-07`;
  const headers = {
    "X-Shopify-Access-Token": token,
    "Content-Type": "application/json",
    "Accept": "application/json"
  };

  const client = axios.create({
    baseURL,
    headers,
    timeout: 15000
  });

  return {
    domain,
    getOrder: async (orderId) => {
      const resp = await client.get(`/orders/${orderId}.json`);
      return resp.data.order;
    },
    getFulfillmentOrders: async (orderId) => {
      const resp = await client.get(`/orders/${orderId}/fulfillment_orders.json`);
      return resp.data.fulfillment_orders;
    },
    createFulfillment: async (fulfillmentData) => {
      const resp = await client.post("/fulfillments.json", { fulfillment: fulfillmentData });
      return resp.data.fulfillment;
    },
    registerWebhook: async (topic, address) => {
      const resp = await client.post("/webhooks.json", {
        webhook: {
          topic,
          address,
          format: "json"
        }
      });
      return resp.data.webhook;
    },
    listWebhooks: async () => {
      const resp = await client.get("/webhooks.json");
      return resp.data.webhooks;
    },
    registerCarrierService: async (carrierServiceData) => {
      const resp = await client.post("/carrier_services.json", {
        carrier_service: carrierServiceData
      });
      return resp.data.carrier_service;
    }
  };
}

module.exports = { createShopifyClient };
