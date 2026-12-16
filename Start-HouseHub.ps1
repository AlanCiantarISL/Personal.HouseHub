[CmdletBinding()]
param(
    [switch]$NoBuild
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

Push-Location $projectRoot
try {
    if (-not (Test-Path -LiteralPath '.env')) {
        throw 'The private .env file is missing. Copy .env.example to .env and configure it first.'
    }

    & docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        throw 'Docker Desktop is not running.'
    }

    $requiredVolumes = @(
        'househub-household-data',
        'househub-tailscale-state'
    )

    foreach ($requiredVolume in $requiredVolumes) {
        & docker volume inspect $requiredVolume *> $null
        if ($LASTEXITCODE -ne 0) {
            & docker volume create $requiredVolume | Out-Null
            if ($LASTEXITCODE -ne 0) {
                throw "Could not create the Docker volume '$requiredVolume'."
            }
        }
    }

    $composeArguments = @('compose', '-f', 'compose.yaml')
    if (Test-Path -LiteralPath 'src/HouseHub.Api/appsettings.Local.json') {
        $composeArguments += @('-f', 'compose.local.yaml')
    }

    $dockerArguments = $composeArguments + @('up', '-d')
    if (-not $NoBuild) {
        $dockerArguments += '--build'
    }

    & docker @dockerArguments
    if ($LASTEXITCODE -ne 0) {
        throw 'Docker could not start House Hub.'
    }

    $lanAddress = Get-NetIPConfiguration |
        Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
        ForEach-Object { $_.IPv4Address.IPAddress } |
        Select-Object -First 1

    Write-Host ''
    Write-Host 'House Hub is running:' -ForegroundColor Green
    Write-Host '  This PC: http://localhost:5173'
    if ($lanAddress) {
        Write-Host "  Home network: http://${lanAddress}:5173"
    }

    $tailscaleStatus = $null
    try {
        $tailscaleStatusText = & docker @composeArguments exec -T tailscale tailscale status --json 2>$null
        if ($LASTEXITCODE -eq 0 -and $tailscaleStatusText) {
            $tailscaleStatus = $tailscaleStatusText | ConvertFrom-Json
            if ($tailscaleStatus.BackendState -eq 'Running' -and $tailscaleStatus.Self.DNSName) {
                if ($tailscaleStatus.CertDomains.Count -gt 0) {
                    $tailscaleDnsName = $tailscaleStatus.Self.DNSName.TrimEnd('.')
                    Write-Host "  Away from home: https://${tailscaleDnsName}" -ForegroundColor Cyan
                }
                else {
                    Write-Host ''
                    Write-Host 'One-time HTTPS setup:' -ForegroundColor Yellow
                    Write-Host '  Open https://console.tailscale.com/admin/dns'
                    Write-Host '  Under HTTPS Certificates, choose Enable HTTPS.'
                }
            }
        }
    }
    catch {
        Write-Warning 'Tailscale is starting, but its status is not available yet.'
    }

    if (-not $tailscaleStatus -or $tailscaleStatus.BackendState -ne 'Running') {
        $tailscaleLogs = (& docker @composeArguments logs --no-color --tail 120 tailscale 2>$null) -join "`n"
        $authenticationMatch = [regex]::Match(
            $tailscaleLogs,
            'https://login\.tailscale\.com/a/[A-Za-z0-9]+'
        )

        if ($authenticationMatch.Success) {
            Write-Host ''
            Write-Host 'One-time remote access setup:' -ForegroundColor Yellow
            Write-Host "  Open $($authenticationMatch.Value)"
            Write-Host '  Sign in to Tailscale, then rerun .\Start-HouseHub.ps1 -NoBuild'
        }
    }
}
finally {
    Pop-Location
}
