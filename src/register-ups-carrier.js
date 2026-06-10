require("dotenv").config();
const { createShopifyClient } = require("./clients");

async function run() {
  const shopifyClient = createShopifyClient();
  const callbackUrl = process.env.UPS_CALLBACK_URL;

  if (!callbackUrl) {
    console.error("❌ Error: Missing UPS_CALLBACK_URL in environment variables.");
    process.exit(1);
  }

  console.log("=================================================");
  console.log(`🤖 Shopify Carrier Service Registration Tool`);
  console.log(`🏠 Store:   ${shopifyClient.domain}`);
  console.log(`🔗 Callback: ${callbackUrl}`);
  console.log("=================================================");

  try {
    console.log("➕ Registering Carrier Service on Shopify...");
    const created = await shopifyClient.registerCarrierService({
      name: "UPS Shipping Rates Integration",
      callback_url: callbackUrl,
      service_discovery: true
    });
    
    console.log(`🎉 Carrier Service registered successfully! (ID: ${created.id})`);
  } catch (error) {
    console.error("❌ Failed to register Carrier Service:");
    if (error.response) {
      console.error(JSON.stringify(error.response.data, null, 2));
    } else {
      console.error(error.message);
    }
    process.exit(1);
  }
}

run();
