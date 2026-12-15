# Start MEMORA without OpenAI API key
# This ensures fallback mode is used

$env:OPENAI_API_KEY = $null
Write-Host "Starting MEMORA in fallback mode (no OpenAI)..." -ForegroundColor Green
Write-Host ""
npm run dev
