$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

Push-Location $projectRoot
try {
    $dockerArguments = @('compose', '-f', 'compose.yaml')
    if (Test-Path -LiteralPath 'src/HouseHub.Api/appsettings.Local.json') {
        $dockerArguments += @('-f', 'compose.local.yaml')
    }

    & docker @dockerArguments stop
    if ($LASTEXITCODE -ne 0) {
        throw 'Docker could not stop House Hub.'
    }
}
finally {
    Pop-Location
}
