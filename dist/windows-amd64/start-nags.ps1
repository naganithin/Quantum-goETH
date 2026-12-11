$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path ".\my-wallet.json")) {
    Write-Host "Creating ML-DSA-44 wallet (password: nags-pass)..."
    .\nags-wallet.exe keygen --out .\my-wallet.json --password "nags-pass"
}

$addr = (.\nags-wallet.exe address --key .\my-wallet.json --password "nags-pass").Trim()
Write-Host "Using NAGS wallet address: $addr"

if (-not (Test-Path ".\genesis.json")) {
    .\nags-wallet.exe genesis --faucet $addr --chainid 141719 --out .\genesis.json
}

if (-not (Test-Path ".\nags-data")) {
    .\nags.exe --datadir .\nags-data init .\genesis.json
}

Write-Host "Starting NAGS node on http://127.0.0.1:8545 (chainId=141719)..."
.\nags.exe --dev --dev.period 1 --datadir .\nags-data --networkid 141719 `
  --http --http.addr 127.0.0.1 --http.port 8545 `
  --http.api eth,net,web3,admin --http.corsdomain "*"
