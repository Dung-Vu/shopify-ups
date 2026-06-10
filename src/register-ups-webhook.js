require("dotenv").config();
const { createShopifyClient } = require("./clients");

async function run() {
  const shopifyClient = createShopifyClient();
  const callbackUrl = process.env.UPS_CALLBACK_URL;

  if (!callbackUrl) {
    console.error("❌ Error: Missing UPS_CALLBACK_URL in environment variables.");
    process.exit(1);
  }

  // Derive webhook URL from Carrier callback URL:
  // e.g. https://api.ordinairevietnam.com/api/ups-rates -> https://api.ordinairevietnam.com/webhooks/orders-paid
  let webhookAddress;
  try {
    const urlObj = new URL(callbackUrl);
    webhookAddress = `${urlObj.origin}/webhooks/orders-paid`;
  } catch (err) {
    console.error(`❌ Error: Invalid UPS_CALLBACK_URL format: ${callbackUrl}`);
    process.exit(1);
  }

  console.log("=================================================");
  console.log(`🤖 Shopify Webhook Registration Tool`);
  console.log(`🏠 Store:   ${shopifyClient.domain}`);
  console.log(`🔗 Address: ${webhookAddress}`);
  console.log("=================================================");

  try {
    console.log("🔍 Checking existing webhooks...");
    const existing = await shopifyClient.listWebhooks();
    
    const duplicate = existing.find(
      (wh) => wh.topic === "orders/paid" && wh.address.toLowerCase() === webhookAddress.toLowerCase()
    );

    if (duplicate) {
      console.log(`✅ Webhook is already registered! (ID: ${duplicate.id})`);
      process.exit(0);
    }

    console.log("➕ Registering webhook on Shopify...");
    const created = await shopifyClient.registerWebhook("orders/paid", webhookAddress);
    
    console.log(`🎉 Webhook registered successfully! (ID: ${created.id})`);
    console.log(`⚠️  Make sure to update your STORE1_WEBHOOK_SECRET in .env with the secret from Shopify Admin.`);
  } catch (error) {
    console.error("❌ Failed to register webhook:");
    if (error.response) {
      console.error(JSON.stringify(error.response.data, null, 2));
    } else {
      console.error(error.message);
    }
    process.exit(1);
  }
}

run();
