#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

chmod +x ./nags ./nags-wallet
xattr -d com.apple.quarantine ./nags ./nags-wallet 2>/dev/null || true

if [ ! -f ./my-wallet.json ]; then
  echo "Creating ML-DSA-44 wallet (password: nags-pass)..."
  ./nags-wallet keygen --out ./my-wallet.json --password "nags-pass"
fi

ADDR=$(./nags-wallet address --key ./my-wallet.json --password "nags-pass")
echo "Using NAGS wallet address: $ADDR"

if [ ! -f ./genesis.json ]; then
  ./nags-wallet genesis --faucet "$ADDR" --chainid 141719 --out ./genesis.json
fi

if [ ! -d ./nags-data ]; then
  ./nags --datadir ./nags-data init ./genesis.json
fi

echo "Starting NAGS node on http://127.0.0.1:8545 (chainId=141719)..."
exec ./nags --dev --dev.period 1 --datadir ./nags-data --networkid 141719 \
  --http --http.addr 127.0.0.1 --http.port 8545 \
  --http.api eth,net,web3,admin --http.corsdomain "*"
