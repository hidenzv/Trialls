Param(
    [string]$MongoUri
)

if (-not $MongoUri) { if ($env:MONGO_URI) { $MongoUri = $env:MONGO_URI } }
if (-not $MongoUri) { Write-Error "Mongo URI is required. Pass -MongoUri or set MONGO_URI env var."; exit 1 }

Set-StrictMode -Version Latest

$root = (Resolve-Path -Path "$(Split-Path -Parent $MyInvocation.MyCommand.Definition)")
Push-Location $root

$exportDir = Join-Path $root "..\export\full"
if (-not (Test-Path $exportDir)) { Write-Error "Export folder not found: $exportDir"; Pop-Location; exit 1 }

Write-Host "Importing JSON files from $exportDir to $MongoUri"

# Helper: map filename -> collection and upsert field
function Get-ImportOptions($file) {
    $name = [IO.Path]::GetFileNameWithoutExtension($file)
    switch ($name) {
        'guilds' { return @{ collection='guilds'; upsertFields='id' } }
        'kv' { return @{ collection='kv'; upsertFields='key' } }
        'tickets' { return @{ collection='tickets'; upsertFields='id' } }
        'members' { return @{ collection='members'; upsertFields='id' } }
        default { return @{ collection=$name; upsertFields=$null } }
    }
}

# Pause bot (manual step) reminder
Write-Host "IMPORTANT: Stop your bot or ensure no concurrent writes to the target DB before importing." -ForegroundColor Yellow

Get-ChildItem -Path $exportDir -Filter *.json | ForEach-Object {
    $file = $_.FullName
    $opts = Get-ImportOptions $file
    $collection = $opts.collection
    $upsertFields = $opts.upsertFields
    Write-Host "Importing $file -> $collection (upsertFields: $upsertFields)"
    $args = "--uri=`"$MongoUri`" --collection=$collection --file=`"$file`" --jsonArray --mode=upsert"
    if ($upsertFields) { $args += " --upsertFields=$upsertFields" }
    # run mongoimport
    Write-Host "mongoimport $args"
    & mongoimport $args
    if ($LASTEXITCODE -ne 0) { Write-Error "mongoimport failed for $file"; Pop-Location; exit 1 }
}

Write-Host "Import complete." -ForegroundColor Green
Pop-Location
