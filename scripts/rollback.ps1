# scripts/rollback.ps1 - Cross-platform PowerShell rollback script
param(
    [Parameter(Mandatory=$true)]
    [string]$TargetTag,
    [string]$Service = "backend",
    [string]$HealthUrl = "https://localhost/health",
    [int]$MaxWaitSeconds = 60
)

$ErrorActionPreference = "Stop"

Write-Host "[$((Get-Date).ToString('o'))] Initiating rollback for '$Service' to image tag: $TargetTag"

$OverrideContent = @"
services:
  $Service:
    image: ghcr.io/${env:GITHUB_REPOSITORY:-hotel/hotel-booking}/${Service}:${TargetTag}
"@

$OverrideFile = "docker-compose.override.yml"
Set-Content -Path $OverrideFile -Value $OverrideContent -Encoding utf8
Write-Host "Wrote temporary override file: $OverrideFile"

Write-Host "Redeploying service '$Service' with target image..."
docker compose up -d --no-build $Service

Write-Host "Verifying service health at $HealthUrl (timeout: ${MaxWaitSeconds}s) ..."
$Elapsed = 0
$Healthy = $false

while ($Elapsed -lt $MaxWaitSeconds) {
    try {
        # Using curl.exe with -k for self-signed certificates
        $res = & curl.exe -sk -o /dev/null -w "%{http_code}" $HealthUrl
        if ($res -eq "200") {
            $Healthy = $true
            break
        }
    } catch {
        # Ignore and retry
    }
    Start-Sleep -Seconds 2
    $Elapsed += 2
}

if ($Healthy) {
    Write-Host "[$((Get-Date).ToString('o'))] ✓ Health check PASSED: Service '$Service' successfully rolled back to $TargetTag."
} else {
    Write-Warning "Health check timed out after ${MaxWaitSeconds}s. Please check service logs with 'docker compose logs $Service'."
    exit 1
}

