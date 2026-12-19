$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Compiler = Get-Command tsuzuri -CommandType Application -ErrorAction SilentlyContinue
if (-not $Compiler) {
    $Compiler = Get-Command tsuzuri.exe -CommandType Application -ErrorAction SilentlyContinue
}
if (-not $Compiler) {
    throw 'tsuzuri compiler binary not found'
}
$Tsuzuri = $Compiler.Source

function Invoke-Checked {
    param([string] $Command, [string[]] $Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Command exited with code $LASTEXITCODE"
    }
}

Push-Location $Root
try {
    Write-Host '[1/6] Formatting (all .tz files)'
    Invoke-Checked $Tsuzuri @('fmt', '--check', '.')
    Invoke-Checked $Tsuzuri @('fmt', '--check', '_examples/counter_ime')

    Write-Host '[2/6] Static analysis & capability check (--deny-warnings)'
    Invoke-Checked $Tsuzuri @('check', 'Akari.tz', '--deny-warnings')
    Invoke-Checked $Tsuzuri @('check', '_examples/counter_ime', '--deny-warnings')

    Write-Host '[3/6] Unit & integration tests (-O0)'
    Invoke-Checked $Tsuzuri @('test', '.', '-O0')

    Write-Host '[4/6] Unit & integration tests (-O3)'
    Invoke-Checked $Tsuzuri @('test', '.', '-O3')

    Write-Host '[5/6] Consumer package tests (_examples/counter_ime -O3)'
    Invoke-Checked $Tsuzuri @('test', '_examples/counter_ime', '-O3')

    Write-Host '[6/6] End-to-end executable smoke run (_examples/counter_ime --e2e-smoke)'
    $Target = Join-Path $Root 'target'
    New-Item -ItemType Directory -Force -Path $Target | Out-Null
    $Exe = Join-Path $Target 'counter_ime_e2e.exe'
    Invoke-Checked $Tsuzuri @('build', '_examples/counter_ime', '-O3', '-o', $Exe)
    Invoke-Checked $Exe @('--e2e-smoke')
    Remove-Item -Force $Exe

    Write-Host 'All checks and E2E regression tests passed.'
} finally {
    Pop-Location
}
