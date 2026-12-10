$ErrorActionPreference = 'Stop'
$sideviewScript = Join-Path $PSScriptRoot 'sideview-enet.py'
$pythonExecutable = Join-Path $PSScriptRoot 'runtime\python.exe'
$env:PYTHONUTF8 = '1'
$env:PYTHONIOENCODING = 'utf-8'

try {
    if (-not (Test-Path -LiteralPath $pythonExecutable -PathType Leaf)) {
        throw 'Missing runtime\python.exe. Copy the complete deploy folder.'
    }
    & $pythonExecutable $sideviewScript @args
    exit $LASTEXITCODE
} catch {
    Write-Host $_ -ForegroundColor Red
    exit 1
}
