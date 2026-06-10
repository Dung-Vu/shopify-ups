const axios = require("axios");
const fs = require("fs");
const path = require("path");

const UPS_BASE_URL = process.env.UPS_SANDBOX === "true" 
  ? "https://www.testing.ups.com" 
  : "https://onlinetools.ups.com";

// Token caching in memory
let tokenCache = {
  accessToken: null,
  expiresAt: 0
};

/**
 * Retrieve UPS OAuth2 Access Token (with caching)
 */
async function getUPSAccessToken() {
  const now = Date.now();
  if (tokenCache.accessToken && tokenCache.expiresAt > now + 60000) {
    return tokenCache.accessToken;
  }

  const clientId = process.env.UPS_CLIENT_ID;
  const clientSecret = process.env.UPS_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Missing UPS_CLIENT_ID or UPS_CLIENT_SECRET in environment variables.");
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

  console.log(`[UPS OAuth] Requesting new token from ${UPS_BASE_URL}/security/v1/oauth/token`);

  const response = await axios.post(
    `${UPS_BASE_URL}/security/v1/oauth/token`,
    "grant_type=client_credentials",
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Authorization": `Basic ${auth}`
      }
    }
  );

  const data = response.data;
  if (!data.access_token) {
    throw new Error("Failed to retrieve UPS OAuth access token: no token in response.");
  }

  tokenCache.accessToken = data.access_token;
  // expires_in is usually in seconds (e.g. 14400 or 3600). Subtract 5 minutes (300000ms) for safety margin.
  const expiresInMs = parseInt(data.expires_in, 10) * 1000;
  tokenCache.expiresAt = now + expiresInMs - 300000;

  console.log(`[UPS OAuth] Access token obtained. Valid for ${data.expires_in}s.`);
  return tokenCache.accessToken;
}

/**
 * Map Shopify shipping title to UPS Service Code
 * Default is Standard ("11")
 */
function mapUPSStoreService(shippingTitle) {
  const title = (shippingTitle || "").toLowerCase();
  if (title.includes("express plus")) return "54";
  if (title.includes("express saver") || title.includes("saver")) return "65";
  if (title.includes("express")) return "07";
  if (title.includes("expedited")) return "08";
  if (title.includes("standard")) return "11";
  
  // Default fallback
  return "11";
}

/**
 * Create a UPS shipping label from Shopify order details
 * Saves PDF to labels/ and returns tracking details
 */
async function createUPSLabel(order, shopifyShopDomain) {
  const accessToken = await getUPSAccessToken();
  const shippingAddress = order.shipping_address;

  if (!shippingAddress) {
    throw new Error(`Order ${order.name} does not have a shipping address.`);
  }

  // Calculate weight in KG (Shopify weight is in grams)
  const weightGrams = order.total_weight || 0;
  let weightKg = weightGrams / 1000;
  if (weightKg <= 0) {
    weightKg = 1.0; // Default weight to 1kg if missing
  }

  // Determine service code based on order's shipping lines
  const shippingLine = order.shipping_lines && order.shipping_lines[0];
  const serviceCode = mapUPSStoreService(shippingLine ? shippingLine.title : "Standard");

  // Construct UPS ShipmentRequest
  const payload = {
    ShipmentRequest: {
      Request: {
        RequestOption: "nonvalidate",
        TransactionReference: {
          CustomerContext: `Shopify Order #${order.name || order.id}`
        }
      },
      Shipment: {
        Description: `Shopify Order Fulfillment #${order.name || order.id}`,
        Shipper: {
          Name: process.env.UPS_SHIPPER_NAME || "Your Shop Name",
          AttentionName: process.env.UPS_SHIPPER_NAME || "Your Shop Name",
          Phone: {
            Number: process.env.UPS_SHIPPER_PHONE || ""
          },
          ShipperNumber: process.env.UPS_ACCOUNT_NUMBER || "",
          Address: {
            AddressLine: [
              process.env.UPS_SHIPPER_ADDRESS1 || "Your Warehouse Address"
            ],
            City: process.env.UPS_SHIPPER_CITY || "Ho Chi Minh City",
            StateProvinceCode: process.env.UPS_SHIPPER_STATE_PROVINCE || "VN-SG",
            PostalCode: process.env.UPS_SHIPPER_POSTAL_CODE || "700000",
            CountryCode: process.env.UPS_SHIPPER_COUNTRY || "VN"
          }
        },
        ShipTo: {
          Name: shippingAddress.name || `${shippingAddress.first_name} ${shippingAddress.last_name}`.trim(),
          AttentionName: shippingAddress.name || `${shippingAddress.first_name} ${shippingAddress.last_name}`.trim(),
          Phone: {
            Number: shippingAddress.phone || "0000000000" // Default phone if missing
          },
          Address: {
            AddressLine: [
              shippingAddress.address1,
              shippingAddress.address2 || ""
            ].filter(Boolean),
            City: shippingAddress.city,
            StateProvinceCode: shippingAddress.province_code || "",
            PostalCode: shippingAddress.zip || "000000",
            CountryCode: shippingAddress.country_code
          }
        },
        ShipFrom: {
          Name: process.env.UPS_SHIPPER_NAME || "Your Shop Name",
          AttentionName: process.env.UPS_SHIPPER_NAME || "Your Shop Name",
          Phone: {
            Number: process.env.UPS_SHIPPER_PHONE || ""
          },
          Address: {
            AddressLine: [
              process.env.UPS_SHIPPER_ADDRESS1 || "Your Warehouse Address"
            ],
            City: process.env.UPS_SHIPPER_CITY || "Ho Chi Minh City",
            StateProvinceCode: process.env.UPS_SHIPPER_STATE_PROVINCE || "VN-SG",
            PostalCode: process.env.UPS_SHIPPER_POSTAL_CODE || "700000",
            CountryCode: process.env.UPS_SHIPPER_COUNTRY || "VN"
          }
        },
        PaymentInformation: {
          ShipmentCharge: {
            Type: "01",
            BillShipper: {
              AccountNumber: process.env.UPS_ACCOUNT_NUMBER || ""
            }
          }
        },
        Service: {
          Code: serviceCode
        },
        Package: [
          {
            Description: "Shopify Package",
            Packaging: {
              Code: "02", // Customer Supplied Packaging
              Description: "Customer Supplied"
            },
            PackageWeight: {
              UnitOfMeasurement: {
                Code: "KGS",
                Description: "Kilograms"
              },
              Weight: weightKg.toFixed(2)
            }
          }
        ]
      },
      LabelSpecification: {
        LabelImageFormat: {
          Code: "PDF"
        },
        LabelStockSize: {
          Height: "6",
          Width: "4"
        }
      }
    }
  };

  console.log(`[UPS Ship] Creating shipment for Order ${order.name} via service code ${serviceCode}`);

  const response = await axios.post(
    `${UPS_BASE_URL}/api/shipments/v1/ship`,
    payload,
    {
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`,
        "transId": `shopify-${order.id}-${Date.now()}`,
        "transactionSrc": "shopify-ups"
      }
    }
  );

  const shipResult = response.data;
  if (!shipResult || !shipResult.ShipmentResponse || !shipResult.ShipmentResponse.ShipmentResults) {
    throw new Error(`UPS API response structure invalid: ${JSON.stringify(shipResult)}`);
  }

  const results = shipResult.ShipmentResponse.ShipmentResults;
  
  // Extract tracking details
  const trackingNumber = results.ShipmentIdentificationNumber;
  const trackingUrl = `https://www.ups.com/track?tracknum=${trackingNumber}`;

  // Extract base64 PDF and write to file
  let packageResults = results.PackageResults;
  if (!packageResults) {
    throw new Error("No PackageResults found in UPS response shipment results.");
  }
  
  if (!Array.isArray(packageResults)) {
    packageResults = [packageResults];
  }

  if (packageResults.length === 0 || !packageResults[0].ShippingLabel || !packageResults[0].ShippingLabel.GraphicImage) {
    throw new Error("No shipping label graphic image found in UPS response package results.");
  }

  const base64Label = packageResults[0].ShippingLabel.GraphicImage;
  const pdfBuffer = Buffer.from(base64Label, "base64");

  // Ensure labels directory exists
  const labelsDir = path.join(__dirname, "..", "labels");
  if (!fs.existsSync(labelsDir)) {
    fs.mkdirSync(labelsDir, { recursive: true });
  }

  // Sanitize order name for filename compatibility
  const cleanOrderName = (order.name || order.id).toString().replace(/[^a-zA-Z0-9_\-]/g, "_");
  const filename = `${cleanOrderName}_label.pdf`;
  const filepath = path.join(labelsDir, filename);

  fs.writeFileSync(filepath, pdfBuffer);
  console.log(`[UPS Ship] Label saved to ${filepath}. Tracking: ${trackingNumber}`);

  return {
    trackingNumber,
    trackingUrl,
    filename,
    filepath
  };
}

module.exports = { createUPSLabel };
