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
    Write-Host '[1/7] Formatting (all .tz files)'
    Invoke-Checked $Tsuzuri @('fmt', '--check', '.')
    Invoke-Checked $Tsuzuri @('fmt', '--check', '_examples/counter_ime')

    Write-Host '[2/7] Static analysis & capability check (--deny-warnings)'
    Invoke-Checked $Tsuzuri @('check', 'Akari.tz', '--deny-warnings')
    Invoke-Checked $Tsuzuri @('check', '_examples/counter_ime', '--deny-warnings')

    Write-Host '[3/7] Unit & integration tests (-O0)'
    Invoke-Checked $Tsuzuri @('test', '.', '-O0')

    Write-Host '[4/7] Unit & integration tests (-O3)'
    Invoke-Checked $Tsuzuri @('test', '.', '-O3')

    Write-Host '[5/7] Consumer package tests (_examples/counter_ime -O3)'
    Invoke-Checked $Tsuzuri @('test', '_examples/counter_ime', '-O3')

    Write-Host '[6/7] End-to-end executable smoke run (_examples/counter_ime --e2e-smoke)'
    $Target = Join-Path $Root 'target'
    New-Item -ItemType Directory -Force -Path $Target | Out-Null
    $Exe = Join-Path $Target 'counter_ime_e2e.exe'
    Invoke-Checked $Tsuzuri @('build', '_examples/counter_ime', '-O3', '-o', $Exe)
    Invoke-Checked $Exe @('--e2e-smoke')
    for ($i = 0; $i -lt 20 -and (Test-Path $Exe); $i++) {
        try {
            Remove-Item -Force $Exe -ErrorAction Stop
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }
    if (Test-Path $Exe) {
        Remove-Item -Force $Exe -ErrorAction Stop
    }

    Write-Host '[7/7] Cross-target static check (macOS aarch64-apple-darwin)'
    Invoke-Checked $Tsuzuri @('check', 'Akari.tz', '--target', 'aarch64-apple-darwin', '--deny-warnings')
    Invoke-Checked $Tsuzuri @('check', '_examples/counter_ime', '--target', 'aarch64-apple-darwin', '--deny-warnings')

    Write-Host 'All checks and E2E regression tests passed.'
} finally {
    Pop-Location
}
