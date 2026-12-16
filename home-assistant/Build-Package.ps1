param([string]$PackageDirectory)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$packageRoot = if ($PackageDirectory) { [System.IO.Path]::GetFullPath($PackageDirectory) } else {
    Join-Path $projectRoot ('backups/ha-package-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
}
$addonRoot = Join-Path $packageRoot 'househub'
# Stage only an explicit allowlist; never copy local settings, databases or .env files.
if (Test-Path -LiteralPath $packageRoot) {
    throw "Package staging directory already exists: $packageRoot. Rename it before rebuilding."
}
New-Item -ItemType Directory -Path $addonRoot -Force | Out-Null
Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'househub') -File | Copy-Item -Destination $addonRoot
Copy-Item -LiteralPath (Join-Path $projectRoot 'global.json') -Destination $addonRoot
foreach ($project in @('HouseHub.Api', 'househub.client')) {
    $sourceRoot = Join-Path $projectRoot "src/$project"
    $destinationRoot = Join-Path $addonRoot "src/$project"
    Get-ChildItem -LiteralPath $sourceRoot -File -Recurse | ForEach-Object {
        $relativePath = [System.IO.Path]::GetRelativePath($sourceRoot, $_.FullName)
        if ($relativePath -match '(^|[\\/])(bin|obj|node_modules|dist|App_Data|wwwroot|backups)([\\/]|$)' -or
            $_.Name -match '^(appsettings\.Local.*\.json|\.env.*)$' -or
            $_.Name -match '\.(db|db-shm|db-wal|zip)$') { return }
        # Home Assistant Samba vetoes directories named icons.
        if ($project -eq 'househub.client') {
            $relativePath = $relativePath -replace '^public[\\/]icons[\\/]', 'public/pwa-icons/'
        }
        $destination = Join-Path $destinationRoot $relativePath
        New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
        Copy-Item -LiteralPath $_.FullName -Destination $destination
    }
}
$archive = Join-Path $projectRoot 'backups/househub-ha-install.zip'
Compress-Archive -Path $addonRoot -DestinationPath $archive -Force
Write-Output "Install package: $archive"
Write-Output "Docker build context: $addonRoot"
