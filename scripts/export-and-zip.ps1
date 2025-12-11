Param(
    [string]$MongoUri
)

# Export all collections to export/full and then compress to export/trialls-export.zip
Set-StrictMode -Version Latest

if (-not $MongoUri) {
    if ($env:MONGO_URI) { $MongoUri = $env:MONGO_URI }
}

if (-not $MongoUri) {
    Write-Host "MONGO_URI not provided. You can pass it as parameter or set the env var MONGO_URI." -ForegroundColor Yellow
    Write-Host "Usage: .\scripts\export-and-zip.ps1 -MongoUri 'mongodb://user:pass@host:27017/db'"
    exit 1
}

$root = (Resolve-Path -Path "$(Split-Path -Parent $MyInvocation.MyCommand.Definition)")
Push-Location $root

Write-Host "Installing dependencies (if necessary)..."
npm install mongodb | Out-Null

Write-Host "Running export script..."
$env:MONGO_URI = $MongoUri
node .\export-mongo-all.js

$outDir = Join-Path $root "..\export\full"
if (-not (Test-Path $outDir)) {
    Write-Host "Export folder not found: $outDir" -ForegroundColor Red
    Pop-Location
    exit 1
}

$zipPath = Join-Path $root "..\export\trialls-export-$(Get-Date -Format yyyyMMddHHmmss).zip"
Write-Host "Compressing export to $zipPath"
if (Test-Path $zipPath) { Remove-Item $zipPath }
Compress-Archive -Path (Join-Path $root "..\export\full\*") -DestinationPath $zipPath -Force

Write-Host "Export and compression complete. File: $zipPath" -ForegroundColor Green
Pop-Location
