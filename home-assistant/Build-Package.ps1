#requires -Version 7.0
param(
    [string]$PackageDirectory,
    [ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
    [switch]$Preview,
    [string]$PreviewGreenAddress
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$packageRoot = if ($PackageDirectory) { [IO.Path]::GetFullPath($PackageDirectory) } else {
    Join-Path $projectRoot ('backups/ha-package-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
}
if (Test-Path -LiteralPath $packageRoot) { throw 'Choose an empty, new staging path.' }
if ($PreviewGreenAddress) {
    $address = [Net.IPAddress]::Parse($PreviewGreenAddress)
    if (!$Preview -or $address.ToString() -ne $PreviewGreenAddress -or
        $PreviewGreenAddress -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)') {
        throw 'A preview proxy requires -Preview and the Green private LAN IPv4 address.'
    }
}

# This script only stages files. It does not contact the Green or join a tailnet.
$slug = if ($Preview) { 'househub_preview' } else { 'househub' }
$addonRoot = Join-Path $packageRoot $slug
$previewPort = 8109
function writeSource([string]$path, [string]$text) {
    [IO.File]::WriteAllText($path, $text.Replace([string][char]13, ''), [Text.UTF8Encoding]::new($false))
}
function sourceFile([string]$relativePath) {
    $file = Get-Item -LiteralPath (Join-Path $projectRoot $relativePath) -Force
    if ($file.LinkType) { throw "Do not package a linked file: $relativePath" }
    return $file.FullName
}

# Use a positive list instead of copying a development tree and trying to remove
# personal records, browser traces, local configuration or uploaded documents.
$paths = & git -C $projectRoot ls-files --cached --others --exclude-standard -- src/HouseHub.Api src/househub.client
if ($LASTEXITCODE -ne 0) { throw 'Run this script from a HouseHub Git checkout.' }
$publicAssets = & git -C $projectRoot ls-files --cached -- src/househub.client/public
if ($LASTEXITCODE -ne 0) { throw 'Could not identify the tracked web assets.' }
New-Item -ItemType Directory -Path $addonRoot -Force | Out-Null
foreach ($name in 'config.yaml', 'run.sh', 'Dockerfile', 'DOCS.md', '.dockerignore') {
    Copy-Item -LiteralPath (sourceFile "home-assistant/househub/$name") -Destination $addonRoot
}
Copy-Item -LiteralPath (sourceFile 'global.json') -Destination $addonRoot
foreach ($path in $paths) {
    if ($path -match '(^|/)(bin|obj|App_Data|backups|dist|uploads|node_modules|wwwroot)/' -or
        $path -match '\.test\.tsx?$') { continue }
    $include = $path -cmatch '^src/HouseHub\.Api/(HouseHub\.Api\.csproj|Program\.cs|appsettings\.json|(Configuration|Data|Endpoints|Features)/.+\.cs)$' -or
        $path -cmatch '^src/househub\.client/(index\.html|package(-lock)?\.json|tsconfig(\.(app|node))?\.json|vite\.config\.ts|src/.+\.(tsx?|css|svg))$' -or
        ($path -cin $publicAssets -and $path -cmatch '/public/(sw\.js|manifest\.webmanifest|.+\.(svg|png|jpe?g|webp|woff2))$')
    if (!$include) { continue }
    # The Samba app vetoes the directory name 'icons'. Docker restores it.
    $relative = $path -creplace '/public/icons/', '/public/pwa-icons/'
    $target = Join-Path $addonRoot $relative
    [IO.Directory]::CreateDirectory((Split-Path $target -Parent)) | Out-Null
    Copy-Item -LiteralPath (sourceFile $path) -Destination $target
}

$manifest = Get-Content (Join-Path $addonRoot 'config.yaml') -Raw
$docker = Get-Content (Join-Path $addonRoot 'Dockerfile') -Raw
if ($Version) {
    $manifest = $manifest -replace '(?m)^version: "[^"]+"', ('version: "' + $Version + '"')
    $docker = $docker -replace '(?m)^ARG BUILD_VERSION=[0-9.]+', "ARG BUILD_VERSION=$Version"
}
if ($Preview) {
    Copy-Item -LiteralPath (sourceFile 'home-assistant/PREVIEW.md') -Destination (Join-Path $addonRoot 'DOCS.md') -Force
    $manifest = $manifest.Replace('name: HouseHub', 'name: HouseHub Preview').Replace('slug: househub', "slug: $slug").
        Replace('8080/tcp: 8080', "8080/tcp: $previewPort").Replace('boot: auto', 'boot: manual')
    $docker = $docker.Replace('HOUSEHUB_PREVIEW=0', 'HOUSEHUB_PREVIEW=1')
    if (!$manifest.Contains("slug: $slug") -or !$manifest.Contains("8080/tcp: $previewPort") -or
        !$manifest.Contains('boot: manual') -or !$docker.Contains('HOUSEHUB_PREVIEW=1')) {
        throw 'The preview must have independent storage, startup mode and port.'
    }
}
writeSource (Join-Path $addonRoot 'config.yaml') $manifest
writeSource (Join-Path $addonRoot 'Dockerfile') $docker
writeSource (Join-Path $addonRoot 'run.sh') (Get-Content (Join-Path $addonRoot 'run.sh') -Raw)

if ($PreviewGreenAddress) {
    $proxyRoot = Join-Path $packageRoot 'househub_preview_tailscale'
    New-Item -ItemType Directory -Path $proxyRoot | Out-Null
    $base = Join-Path $PSScriptRoot 'househub-tailscale'
    $proxy = (Get-Content (Join-Path $base 'config.yaml') -Raw).
        Replace('name: HouseHub Tailscale', 'name: HouseHub Preview Tailscale').
        Replace('slug: househub_tailscale', 'slug: househub_preview_tailscale').Replace('boot: auto', 'boot: manual')
    $image = (Get-Content (Join-Path $base 'Dockerfile') -Raw).Replace('TS_HOSTNAME=househub ', 'TS_HOSTNAME=househub-preview ')
    $serve = Get-Content (Join-Path $base 'serve.json') -Raw | ConvertFrom-Json
    $route = '$' + '{TS_CERT_DOMAIN}:443'
    $serve.Web.$route.Handlers.'/'.Proxy = 'http://{0}:{1}' -f $PreviewGreenAddress, $previewPort
    if (!$proxy.Contains('slug: househub_preview_tailscale') -or !$image.Contains('TS_HOSTNAME=househub-preview ') -or
        $serve.AllowFunnel.$route -ne $false) { throw 'Preview needs a separate private proxy with Funnel disabled.' }
    writeSource (Join-Path $proxyRoot 'config.yaml') $proxy
    writeSource (Join-Path $proxyRoot 'Dockerfile') $image
    writeSource (Join-Path $proxyRoot 'serve.json') ($serve | ConvertTo-Json -Depth 10)
}

# Zip only the staged source. Keep each run's archive alongside that run, never
# overwriting another version or inadvertently including a later data backup.
$archive = Join-Path $packageRoot "$slug-install.zip"
$entries = Get-ChildItem -LiteralPath $packageRoot -File -Recurse -Force
$zip = [IO.Compression.ZipFile]::Open($archive, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $entries) {
        $name = [IO.Path]::GetRelativePath($packageRoot, $entry.FullName).Replace('\', '/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $entry.FullName, $name) | Out-Null
    }
} finally { $zip.Dispose() }
Write-Output "Install package: $archive"
Write-Output "Docker build context: $addonRoot"
