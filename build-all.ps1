$ErrorActionPreference = "Stop"

$go = (Resolve-Path ".tools\go\bin\go.exe").Path
$targets = @(
    @{ GOOS = "windows"; GOARCH = "amd64"; Ext = ".exe" },
    @{ GOOS = "linux";   GOARCH = "amd64"; Ext = "" },
    @{ GOOS = "linux";   GOARCH = "arm64"; Ext = "" },
    @{ GOOS = "darwin";  GOARCH = "amd64"; Ext = "" },
    @{ GOOS = "darwin";  GOARCH = "arm64"; Ext = "" }
)

Push-Location go-ethereum
try {
    foreach ($t in $targets) {
        $dir = "..\dist\$($t.GOOS)-$($t.GOARCH)"
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        $env:GOOS = $t.GOOS
        $env:GOARCH = $t.GOARCH
        $env:CGO_ENABLED = "0"

        Write-Host "Building NAGS for $($t.GOOS)/$($t.GOARCH)..."
        & $go build -ldflags="-s -w" -o "$dir\nags$($t.Ext)" ./cmd/geth
        & $go build -ldflags="-s -w" -o "$dir\nags-wallet$($t.Ext)" ./cmd/qeth-wallet
    }

    # Build WASM for Chrome Extension
    $env:GOOS = "js"
    $env:GOARCH = "wasm"
    $env:CGO_ENABLED = "0"
    Write-Host "Building nags-pqc.wasm..."
    & $go build -ldflags="-s -w" -o ..\nags-extension\nags-pqc.wasm ./cmd/nags-wasm
} finally {
    Remove-Item Env:GOOS -ErrorAction SilentlyContinue
    Remove-Item Env:GOARCH -ErrorAction SilentlyContinue
    Remove-Item Env:CGO_ENABLED -ErrorAction SilentlyContinue
    Pop-Location
}

Write-Host "All NAGS binaries built in .\dist\ and .\nags-extension\"
