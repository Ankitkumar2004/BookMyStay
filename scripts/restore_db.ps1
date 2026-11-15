# scripts/restore_db.ps1 - Cross-platform PowerShell database restoration
param(
    [Parameter(Mandatory=$true)]
    [string]$BackupFile
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupFile)) {
    Write-Error "Backup file not found: $BackupFile"
    exit 1
}

$DbContainer = (docker compose ps -q db).Trim()
if ([string]::IsNullOrWhiteSpace($DbContainer)) {
    Write-Error "Database container 'db' is not running. Please run 'docker compose up -d' first."
    exit 1
}

Write-Host "[$((Get-Date).ToString('o'))] Restoring database from $BackupFile ..."

Write-Host "Terminating active connections and dropping existing database..."
docker exec $DbContainer psql -U hotel -d postgres -c "DROP DATABASE IF EXISTS hotel_db WITH (FORCE);"

Write-Host "Creating fresh database..."
docker exec $DbContainer psql -U hotel -d postgres -c "CREATE DATABASE hotel_db;"

Write-Host "Restoring schema and data..."
Get-Content -Path $BackupFile -Raw | docker exec -i $DbContainer psql -U hotel -d hotel_db

Write-Host "[$((Get-Date).ToString('o'))] ✓ Database restore completed successfully."

