#requires -Version 7.0
# Smoke-test a locally built preview image, never the running household or tailnet.
param(
    [ValidatePattern('^househub-preview:[A-Za-z0-9._-]+$')]
    [string]$Image = 'househub-preview:local',
    [ValidateSet('arm64', 'amd64')][string]$Architecture = 'arm64'
)
$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:8080'
$name = 'househub-smoke-' + [guid]::NewGuid().ToString('N')

function runDocker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Preview check failed during docker $($args[0])." }
}
function getJson([string]$path) {
    runDocker exec $name curl --fail --silent --show-error --max-time 10 "$base$path" | ConvertFrom-Json
}
function ready {
    $health = runDocker exec $name curl -fsS --retry 40 --retry-connrefused --retry-delay 1 --max-time 5 "$base/api/health" 2>$null |
        ConvertFrom-Json
    if ($health.status -ne 'healthy') { throw 'Preview API did not start.' }
    runDocker exec $name sh -ec 'test -s /config/preview/househub.db && test ! -f /config/data/househub.db'
}

$metadata = runDocker image inspect $Image | ConvertFrom-Json | Select-Object -First 1
if ($metadata.Architecture -ne $Architecture -or $metadata.Os -ne 'linux' -or
    $metadata.Config.Env -notcontains 'HOUSEHUB_PREVIEW=1' -or $metadata.Config.Entrypoint[0] -ne '/run.sh') {
    throw "Expected a local Linux/$Architecture preview built from Build-Package.ps1 -Preview."
}

# No host files, published ports, external network or real credentials. The dummy
# settings file would break startup if the preview ever read production settings.
$start = 'mkdir -p /data /config; echo "{\"parent_pin\":\"654321\"}" > /data/options.json; echo invalid > /config/settings.json; exec /run.sh'
$id = runDocker run --pull never --platform "linux/$Architecture" -d --name $name --network none --entrypoint /bin/sh $Image -ec $start
try {
    ready
    $html = runDocker exec $name curl -fsS "$base/shopping"
    if (($html -join '') -notmatch 'id="root"') { throw 'The packaged frontend was not served.' }
    $before = getJson '/api/household-sync'
    $body = '{"expectedRevision":null,"data":[{"id":"test","name":"Synthetic","tasks":[]}]}'
    $saved = runDocker exec $name curl -fsS -X PUT -H 'Content-Type: application/json' --data $body "$base/api/household-data/lists" |
        ConvertFrom-Json
    $after = getJson '/api/household-sync'
    if ($saved.revision -ne 1 -or $after.changes.lists -ne 1 -or $before.epoch -ne $after.epoch) { throw 'Write not propagated.' }
    $lookup = getJson '/api/inventory/barcodes/0123456789012'
    if ($lookup.status -ne 'notFound' -or $lookup.providers.Count -ne 0) { throw 'Barcode lookup was not isolated.' }
    $status = runDocker exec $name curl -s -o /dev/null -w '%{http_code}' "$base/api/medicines"
    if ($status -ne '401') { throw 'Locked cabinet is not private.' }

    runDocker restart $name | Out-Null
    ready
    $reloaded = getJson '/api/household-data/lists'
    $cursor = getJson '/api/household-sync'
    if ($cursor.epoch -eq $before.epoch -or $reloaded.revision -ne 1 -or $reloaded.data[0].name -ne 'Synthetic') {
        throw 'Restart did not preserve data or signal a new server instance.'
    }
    Write-Output "Passed on linux/${Architecture}: packaged frontend, isolated DB, cursor, local-only barcode, locked cabinet, restart."
} finally {
    # Only the container created above. Nothing is mounted from the host.
    runDocker rm -f $id | Out-Null
}
