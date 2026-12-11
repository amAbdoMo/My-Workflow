$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location -LiteralPath $ProjectRoot

$env:BUILD_PATH = "app-build"
& npm.cmd --prefix src run build
exit $LASTEXITCODE
