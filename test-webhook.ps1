# test-webhook.ps1 — Local mock for HMAC verification
# Reads the webhook secret from .env (or uses a dummy for local testing only).
# DO NOT commit a real production secret here.

$envFile = Join-Path $PSScriptRoot ".env"
$secret = "whsec_dummy_local_test_secret_replace_with_real_one"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match "^\s*STORE1_WEBHOOK_SECRET\s*=\s*(.+)\s*$") {
            $secret = $matches[1].Trim('"').Trim("'")
        }
    }
}

# Mock order payload. Phone is a placeholder (0000000000) to avoid leaking real PII.
$body = '{"id":123456,"name":"#1001-TEST","total_weight":2500,"shipping_address":{"first_name":"John","last_name":"Doe","address1":"123 Main Street","city":"Los Angeles","province_code":"CA","zip":"90001","country_code":"US","phone":"0000000000"},"shipping_lines":[{"title":"UPS Express Saver"}]}'

$hmac = [System.Security.Cryptography.HMACSHA256]::new([System.Text.Encoding]::UTF8.GetBytes($secret))
$hash = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($body))
$signature = [Convert]::ToBase64String($hash)

$headers = @{
    "X-Shopify-Shop-Domain" = "your-store.myshopify.com"
    "X-Shopify-Hmac-Sha256" = $signature
    "Content-Type" = "application/json"
}

Write-Host "================================================="
Write-Host "Sending mock Shopify webhook to localhost:3002"
Write-Host "Expected signature: $signature"
Write-Host "================================================="
Write-Host ""

try {
    $response = Invoke-RestMethod -Uri "http://localhost:3002/webhooks/orders-paid" -Method Post -Body $body -Headers $headers
    Write-Host "Response:" -ForegroundColor Green
    $response | ConvertTo-Json
} catch {
    Write-Error $_
}
