param(
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
    [string]$GreenAddress = '192.168.0.201'
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stage = Join-Path $projectRoot "backups/green-upgrade-$stamp"
$sshKey = Join-Path $env:USERPROFILE '.ssh/househub_green'
$sshArguments = @('-F', 'NUL', '-i', $sshKey, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', "root@$GreenAddress")
function invokeGreen([string]$command) {
    & ssh @sshArguments $command
    if ($LASTEXITCODE -ne 0) { throw "Green command failed: $command" }
}
& (Join-Path $PSScriptRoot 'Build-Package.ps1') -PackageDirectory $stage
$source = Join-Path $stage 'househub'
$manifest = Join-Path $source 'config.yaml'
(Get-Content $manifest -Raw) -replace 'version: "[^"]+"', "version: `"$Version`"" | Set-Content $manifest -Encoding utf8
$destination = "\\$GreenAddress\addons\househub"
# The mirror operation is restricted to app source, never household storage.
if ($GreenAddress -notmatch '^\d{1,3}(\.\d{1,3}){3}$' -or $destination -ne "\\$GreenAddress\addons\househub") {
    throw 'Expected an explicit Green IPv4 address and the addons/househub destination.'
}
invokeGreen 'ha apps stop local_househub'
try {
    Copy-Item -LiteralPath "\\$GreenAddress\addon_configs\local_househub" -Destination (Join-Path $stage 'household-backup') -Recurse
    Copy-Item -LiteralPath $destination -Destination (Join-Path $stage 'previous-source') -Recurse
    & robocopy $source $destination /MIR /R:2 /W:1 /NFL /NDL /NP
    if ($LASTEXITCODE -ge 8) { throw 'Source transfer failed; previous source and household data are backed up in staging.' }
    invokeGreen 'ha store reload'
    invokeGreen 'ha apps update local_househub'
    invokeGreen 'ha apps start local_househub'
    $healthy = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        try {
            $health = Invoke-RestMethod "http://${GreenAddress}:8099/api/health" -TimeoutSec 3
            if ($health.status -eq 'healthy') { $healthy = $true; break }
        } catch { }
        Start-Sleep -Seconds 2
    }
    if (!$healthy) { throw 'Updated app did not become healthy; inspect its logs before further updates.' }
    Write-Output "HouseHub $Version is healthy on the Green. Backup: $stage"
} catch {
    Write-Warning "Upgrade incomplete. Backup and previous source: $stage. Tailscale and household settings were not overwritten."
    throw
}

