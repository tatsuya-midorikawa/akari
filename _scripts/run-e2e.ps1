$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot

function Find-Compiler {
    param([string] $RepoRoot)
    if ($env:TSUZURI_BIN) {
        if (Test-Path $env:TSUZURI_BIN -PathType Leaf) {
            return (Resolve-Path $env:TSUZURI_BIN).Path
        }
        if (Test-Path $env:TSUZURI_BIN -PathType Container) {
            foreach ($Name in @('tsuzuri.exe', 'tsuzuri')) {
                $Candidate = Join-Path $env:TSUZURI_BIN $Name
                if (Test-Path $Candidate -PathType Leaf) {
                    return (Resolve-Path $Candidate).Path
                }
            }
        }
    }
    foreach ($Name in @('tsuzuri', 'tsuzuri.exe')) {
        $Cmd = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue
        if ($Cmd) {
            return $Cmd.Source
        }
    }
    $LocalToolchain = Join-Path $RepoRoot 'target\toolchain\bin\tsuzuri.exe'
    if (Test-Path $LocalToolchain -PathType Leaf) {
        return $LocalToolchain
    }
    return $null
}

$Tsuzuri = Find-Compiler -RepoRoot $Root
if (-not $Tsuzuri) {
    throw 'tsuzuri compiler binary not found'
}
$env:TSUZURI_BIN = $Tsuzuri

function Invoke-Checked {
    param([string] $Command, [string[]] $Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Command exited with code $LASTEXITCODE"
    }
}

Push-Location $Root
try {
    Write-Host '[1/7] Formatting & API style check (all .tz files)'
    Invoke-Checked 'node' @((Join-Path $PSScriptRoot 'check-api-style.mjs'))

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
    for ($i = 0; $i -lt 60 -and (Test-Path $Exe); $i++) {
        try {
            Remove-Item -Force $Exe -ErrorAction Stop
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }
    if (Test-Path $Exe) {
        Remove-Item -Force $Exe -ErrorAction Stop
    }
    Invoke-Checked 'node' @((Join-Path $PSScriptRoot 'slot.mjs'), '--', 'node', (Join-Path $PSScriptRoot 'test-effect.mjs'))

    Write-Host '[7/7] Cross-target static checks and LLVM emission (macOS/Linux)'
    $CrossTargets = @(
        @{ Triple = 'aarch64-apple-darwin'; Os = 'macos' },
        @{ Triple = 'x86_64-unknown-linux-gnu'; Os = 'linux' }
    )
    foreach ($Entry in $CrossTargets) {
        $Ll = Join-Path $Target "counter_ime_$($Entry.Os).ll"
        Invoke-Checked $Tsuzuri @('check', 'Akari.tz', '--target', $Entry.Triple, '--deny-warnings')
        Invoke-Checked $Tsuzuri @('check', '_examples/counter_ime', '--target', $Entry.Triple, '--deny-warnings')
        Invoke-Checked $Tsuzuri @('build', '_examples/counter_ime', '--target', $Entry.Triple, '--emit', 'llvm', '-O0', '--no-kg', '-o', $Ll)
        if (-not (Test-Path $Ll) -or (Get-Item $Ll).Length -eq 0) {
            throw "cross-target LLVM IR output is missing or empty: $Ll"
        }
    }

    Write-Host 'All checks and E2E regression tests passed.'
} finally {
    Pop-Location
}
