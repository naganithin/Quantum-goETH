#!/usr/bin/env bash
set -euo pipefail

GO_BIN="${GO_BIN:-go}"
TARGETS=(
  "windows amd64 .exe"
  "linux amd64 "
  "linux arm64 "
  "darwin amd64 "
  "darwin arm64 "
)

cd go-ethereum
for entry in "${TARGETS[@]}"; do
  read -r GOOS GOARCH EXT <<< "$entry"
  OUT="../dist/${GOOS}-${GOARCH}"
  mkdir -p "$OUT"
  echo "Building NAGS for ${GOOS}/${GOARCH}..."
  CGO_ENABLED=0 GOOS="$GOOS" GOARCH="$GOARCH" "$GO_BIN" build -ldflags="-s -w" -o "${OUT}/nags${EXT}" ./cmd/geth
  CGO_ENABLED=0 GOOS="$GOOS" GOARCH="$GOARCH" "$GO_BIN" build -ldflags="-s -w" -o "${OUT}/nags-wallet${EXT}" ./cmd/qeth-wallet
done

echo "Building nags-pqc.wasm..."
CGO_ENABLED=0 GOOS=js GOARCH=wasm "$GO_BIN" build -ldflags="-s -w" -o ../nags-extension/nags-pqc.wasm ./cmd/nags-wasm
echo "All NAGS binaries built in ./dist/ and ./nags-extension/"
