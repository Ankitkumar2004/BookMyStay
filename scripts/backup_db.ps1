# scripts/backup_db.ps1 - Cross-platform PowerShell database backup
param(
    [string]$BackupDir = "./backups"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupFile = Join-Path $BackupDir "hotel_db_${Timestamp}.sql"

Write-Host "[$((Get-Date).ToString('o'))] Starting database backup to $BackupFile ..."

$DbContainer = (docker compose ps -q db).Trim()
if ([string]::IsNullOrWhiteSpace($DbContainer)) {
    Write-Error "Database container 'db' is not running. Please run 'docker compose up -d' first."
    exit 1
}

# Run pg_dump from container and stream to file
docker exec $DbContainer pg_dump -U hotel -d hotel_db --no-password | Out-File -FilePath $BackupFile -Encoding utf8

if (Test-Path $BackupFile) {
    $Size = (Get-Item $BackupFile).Length
    Write-Host "[$((Get-Date).ToString('o'))] ✓ Backup complete: $BackupFile ($Size bytes)"
} else {
    Write-Error "Backup failed; output file was not created."
    exit 1
}

