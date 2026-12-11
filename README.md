# NAGS — Post-Quantum Layer-1 EVM Blockchain

**NAGS** is a custom, **100% Post-Quantum Cryptography (PQC)** Layer-1 blockchain with full Ethereum Virtual Machine (EVM) smart-contract support. Built on a modified `go-ethereum` core using pure-Go NIST PQC standards (`github.com/cloudflare/circl`), NAGS eliminates `secp256k1` ECDSA/ECDH across transactions, mempool validation, EVM precompiles, encrypted P2P transport, and peer discovery.

---

## 1. Cryptographic Architecture

| Layer | Standard / Algorithm | Details |
| :--- | :--- | :--- |
| **Account Signatures** | **ML-DSA-44** (NIST FIPS 204) | `1,312`-byte public key, `2,420`-byte signature. Legacy ECDSA tx types (`0x00`–`0x04`) are disabled. |
| **Address Derivation** | **Keccak-256** | `Keccak256(mlDsaPubKey)[12:]` (preserves standard 20-byte `0x...` EVM addresses). |
| **Transaction Format** | **EIP-2718 `PQCTx` (`0x05`)** | Carries `PubKey` + `Signature` (since ML-DSA has no `ecrecover`). Intrinsic gas surcharge: `10,000 + 4 * len(PubKey+Sig)` (`+24,928` gas). |
| **EVM Precompile** | **`MLDSAVERIFY` (`0x0101`)** | `10,000` gas. Input (`3,764` B): `digest (32 B) \|\| pubKey (1,312 B) \|\| signature (2,420 B)`. Quantum-vulnerable EC/pairing precompiles (`0x01`, `0x06`–`0x08`, `0x0a`–`0x11`, `0x0100`) are removed. |
| **P2P Transport** | **ML-KEM-768** (NIST FIPS 203) + **ML-DSA-44** | Custom RLPx handshake (`p2p/rlpx/pqc_handshake.go`) derives AES-256-CTR + Keccak-256 MAC session keys via HKDF-SHA256. |
| **Peer Discovery** | **`pqcdisc` (Custom TCP)** | Replaces UDP `discv4`/`discv5` (300-byte ENR limit). Exchanges ML-DSA-44 signed `PQCNodeRecord`s over TCP (`RLPxPort + 1000`). |
| **Keystore** | **`scrypt` + AES-256-GCM** | Encrypted JSON keystores for ML-DSA-44 keys (`crypto/pqc/keystore.go`). |
| **Network / Chain ID** | **`141719`** | Default NAGS chain ID and `--networkid`. |

---

## 1A. Why Each Component Was Replaced (Quantum Threat Analysis)

Standard Ethereum relies on elliptic-curve and pairing cryptography (`secp256k1`, `secp256r1`, `BN256`, `BLS12-381`, `KZG`) whose security rests on the **Elliptic Curve Discrete Logarithm Problem (ECDLP)**. A sufficiently large fault-tolerant quantum computer running **Shor's algorithm** breaks ECDLP in polynomial time—allowing an attacker to derive private keys directly from any exposed public key and forge signatures or decrypt P2P traffic.

Here is why every layer in NAGS was replaced or retained:

1. **ECDSA (`secp256k1`) Transactions → `PQCTx (0x05)` with ML-DSA-44 (FIPS 204)**
   - **Why replaced:** On Ethereum, once an account sends a single transaction, its `secp256k1` public key is exposed on-chain (via `ecrecover`), allowing Shor's algorithm to recover the private key and drain the account. Legacy tx types `0x00`–`0x04` are completely disabled in NAGS (`core/types/transaction_signing.go`, `core/txpool`).
   - **Why ML-DSA-44 over alternatives:** Lattice-based ML-DSA-44 matches Ethereum's 128-bit security target with sub-millisecond verification and constant-time integer arithmetic (`cloudflare/circl`). By contrast, SLH-DSA (SPHINCS+) has 8–50 KB signatures, XMSS/LMS are stateful (unsafe for wallet backups), and FN-DSA (Falcon) requires complex floating-point signing.
   - **Why `PQCTx (0x05)` embeds `PubKey`:** Unlike ECDSA, ML-DSA does not support public-key recovery (`ecrecover`). Each `PQCTx` therefore carries the `1,312`-byte `PubKey` alongside the `2,420`-byte `Signature`, and is charged `10,000 + 4 * len(PubKey+Sig)` (`+24,928`) intrinsic gas in `core/state_transition.go` and `core/txpool/validation.go` to prevent mempool/block bloat.

2. **`ecrecover` & Curve Precompiles → `MLDSAVERIFY` (`0x0101`)**
   - **Why replaced:** Precompiles `0x01` (`ecrecover`), `0x06`–`0x08` (`BN256`), `0x0a` (`KZG`), `0x0b`–`0x11` (`BLS12-381`), and `0x0100` (`P256VERIFY`) all rely on Shor-vulnerable elliptic curves/pairings and were removed from the EVM (`core/vm/contracts.go`).
   - **What replaced them:** `MLDSAVERIFY` at `0x0101` (`10,000` gas) enables smart contracts, multisigs, and Account Abstraction wallets to verify ML-DSA-44 signatures natively on-chain.

3. **RLPx `secp256k1` ECIES/ECDH → ML-KEM-768 + ML-DSA-44 (`p2p/rlpx/pqc_handshake.go`)**
   - **Why replaced:** Standard Ethereum `devp2p` uses `secp256k1` ECDH to negotiate session keys. An eavesdropper can record encrypted P2P traffic today and decrypt it later once quantum computers arrive ("Harvest Now, Decrypt Later").
   - **What replaced it:** Ephemeral **ML-KEM-768** (FIPS 203) key encapsulation authenticated by static **ML-DSA-44** node keys, deriving AES-256-CTR + Keccak-256 MAC keys via HKDF-SHA256.

4. **UDP `discv4`/`discv5` Discovery → Custom TCP `pqcdisc` (`p2p/pqcdisc`)**
   - **Why replaced:** Ethereum's UDP discovery is hard-capped by a **300-byte ENR limit** (EIP-778) and **~1,472-byte UDP MTU**, and `discv4` relies on `ecrecover`. An ML-DSA-44 public key + signature (`3,732` bytes) is over **12×** the ENR limit and **2.5×** the UDP MTU, which would cause UDP fragmentation and amplification risks.
   - **What replaced it:** `pqcdisc` exchanges ML-DSA-44 signed `PQCNodeRecord`s over TCP (`RLPxPort + 1000`), verified before feeding peers into `p2p.Server`'s dial scheduler.

5. **Keccak-256, AES-256-GCM, and `scrypt` (Retained)**
   - **Why retained:** Symmetric primitives are unaffected by Shor's algorithm. **Grover's algorithm** only provides a quadratic speedup, leaving `Keccak-256` and `AES-256` with **128-bit post-quantum security**—preserving 20-byte EVM addresses (`Keccak256(mlDsaPubKey)[12:]`), Merkle Patricia Tries, and encrypted keystores.

---

## 2. Repository & Binary Layout

```text
├── go-ethereum/               # Modified go-ethereum core (NAGS node, WASM, CLI)
│   ├── crypto/pqc/            # ML-DSA-44, ML-KEM-768, and encrypted keystore
│   ├── core/types/tx_pqc.go   # EIP-2718 PQCTx (0x05) & PQCSigner
│   ├── core/vm/contracts_pqc.go # 0x0101 MLDSAVERIFY precompile
│   ├── p2p/rlpx/pqc_handshake.go # ML-KEM-768 + ML-DSA-44 RLPx transport
│   ├── p2p/pqcdisc/           # Pure-PQC TCP peer discovery & gossip
│   ├── cmd/qeth-wallet/       # NAGS CLI wallet (nags-wallet)
│   └── cmd/nags-wasm/         # WebAssembly PQC signer for Chrome Extension
├── nags-extension/            # Manifest V3 Chrome Extension (NAGS Quantum Wallet)
├── nags-explorer/             # Multi-node NAGS Block Explorer (HTML/CSS/JS)
├── dist/                      # Prebuilt cross-platform binaries
│   ├── windows-amd64/         # nags.exe, nags-wallet.exe
│   ├── linux-amd64/           # nags, nags-wallet
│   ├── linux-arm64/           # nags, nags-wallet
│   ├── darwin-amd64/          # nags, nags-wallet (Intel Mac)
│   └── darwin-arm64/          # nags, nags-wallet (Apple Silicon Mac)
├── build-all.ps1              # Cross-compile script (Windows PowerShell)
└── build-all.sh               # Cross-compile script (macOS / Linux bash)
```

---

## 3. Installation & Running (Windows, macOS, Linux)

Prebuilt `CGO_ENABLED=0` binaries (no Go or C compiler required) are in `./dist/<os>-<arch>/`.

### Windows (`amd64`)
**Binaries:** `dist\windows-amd64\nags.exe`, `dist\windows-amd64\nags-wallet.exe`

**Option A — One-command launcher:**
```powershell
cd .\dist\windows-amd64
.\start-nags.ps1
```

**Option B — Manual steps:**
```powershell
cd .\dist\windows-amd64

# 1. Generate ML-DSA-44 wallet
.\nags-wallet.exe keygen --out .\my-wallet.json --password "nags-pass"

# 2. Generate genesis.json funding your 0x... address
.\nags-wallet.exe genesis --faucet 0xYOUR_ADDRESS --chainid 141719 --out .\genesis.json

# 3. Initialize chain data
.\nags.exe --datadir .\nags-data init .\genesis.json

# 4. Start NAGS node (auto-mining dev mode + HTTP RPC on :8545)
.\nags.exe --dev --dev.period 1 --datadir .\nags-data --networkid 141719 `
  --http --http.addr 127.0.0.1 --http.port 8545 `
  --http.api eth,net,web3,admin --http.corsdomain "*"
```

*(Optional)* Add `dist\windows-amd64` to your user `PATH`:
```powershell
$bin = (Resolve-Path .\dist\windows-amd64).Path
[Environment]::SetEnvironmentVariable("Path", $env:Path + ";$bin", "User")
```

---

### macOS (`darwin-arm64` Apple Silicon / `darwin-amd64` Intel)
**Binaries:** `dist/darwin-arm64/` (M1/M2/M3/M4) or `dist/darwin-amd64/` (Intel Mac)

**Option A — One-command launcher:**
```bash
cd dist/darwin-arm64   # or dist/darwin-amd64 for Intel Mac
chmod +x ./start-nags.sh
./start-nags.sh
```

**Option B — Manual steps:**
```bash
cd dist/darwin-arm64   # or dist/darwin-amd64
chmod +x ./nags ./nags-wallet
xattr -d com.apple.quarantine ./nags ./nags-wallet 2>/dev/null || true

# 1. Generate ML-DSA-44 wallet
./nags-wallet keygen --out ./my-wallet.json --password "nags-pass"

# 2. Generate genesis.json funding your 0x... address
./nags-wallet genesis --faucet 0xYOUR_ADDRESS --chainid 141719 --out ./genesis.json

# 3. Initialize chain data
./nags --datadir ./nags-data init ./genesis.json

# 4. Start NAGS node (auto-mining dev mode + HTTP RPC on :8545)
./nags --dev --dev.period 1 --datadir ./nags-data --networkid 141719 \
  --http --http.addr 127.0.0.1 --http.port 8545 \
  --http.api eth,net,web3,admin --http.corsdomain "*"
```

*(Optional)* Install globally: `sudo cp ./nags ./nags-wallet /usr/local/bin/`

---

### Linux (`linux-amd64` / `linux-arm64`)
**Binaries:** `dist/linux-amd64/` (x86_64) or `dist/linux-arm64/` (ARM64). Static `CGO_ENABLED=0` binaries—no extra shared libraries required.

**Option A — One-command launcher:**
```bash
cd dist/linux-amd64    # or dist/linux-arm64
chmod +x ./start-nags.sh
./start-nags.sh
```

**Option B — Manual steps:**
```bash
cd dist/linux-amd64    # or dist/linux-arm64
chmod +x ./nags ./nags-wallet

# 1. Generate ML-DSA-44 wallet
./nags-wallet keygen --out ./my-wallet.json --password "nags-pass"

# 2. Generate genesis.json funding your 0x... address
./nags-wallet genesis --faucet 0xYOUR_ADDRESS --chainid 141719 --out ./genesis.json

# 3. Initialize chain data
./nags --datadir ./nags-data init ./genesis.json

# 4. Start NAGS node (auto-mining dev mode + HTTP RPC on :8545)
./nags --dev --dev.period 1 --datadir ./nags-data --networkid 141719 \
  --http --http.addr 127.0.0.1 --http.port 8545 \
  --http.api eth,net,web3,admin --http.corsdomain "*"
```

*(Optional)* Install system-wide: `sudo install -m 755 ./nags ./nags-wallet /usr/local/bin/`

---

### Multi-Node Network (All Platforms)
Open TCP ports `30321` (RLPx) and `31321` (`pqcdisc` = `port + 1000`):
```bash
# Node 1 (Bootnode)
./nags --datadir ./node1 --networkid 141719 --port 30321 --http --http.port 8545 --http.api admin,eth,net

# Node 2 & Node 3 (replace <NODE1_ENODE> with Node 1's enode:// URL)
./nags --datadir ./node2 --networkid 141719 --port 30322 --bootnodes "<NODE1_ENODE>"
./nags --datadir ./node3 --networkid 141719 --port 30323 --bootnodes "<NODE1_ENODE>"
```
Nodes automatically exchange ML-DSA-44 signed `PQCNodeRecord`s over TCP (`pqcdisc`) and connect via **ML-KEM-768 + ML-DSA-44 RLPx**.

---

## 4. NAGS CLI Wallet (`nags-wallet`)

> Note: `my-wallet.json` is encrypted (`scrypt` + AES-256-GCM) and, if created by `start-nags.ps1` / `start-nags.sh`, lives inside `dist/<os>-<arch>/my-wallet.json` with default password `"nags-pass"`.

```bash
# macOS / Linux (from dist/<os>-<arch>/)
./nags-wallet address --key ./my-wallet.json --password "nags-pass"
./nags-wallet export-sk --key ./my-wallet.json --password "nags-pass"
./nags-wallet balance --rpc http://127.0.0.1:8545 --address 0xYOUR_ADDRESS
./nags-wallet send --key ./my-wallet.json --password "nags-pass" \
  --rpc http://127.0.0.1:8545 --to 0xRECIPIENT --value 1000000000000000000
```

```powershell
# Windows PowerShell (from repo root)
.\dist\windows-amd64\nags-wallet.exe address --key .\dist\windows-amd64\my-wallet.json --password "nags-pass"
.\dist\windows-amd64\nags-wallet.exe export-sk --key .\dist\windows-amd64\my-wallet.json --password "nags-pass" | Set-Clipboard
.\dist\windows-amd64\nags-wallet.exe balance --rpc http://127.0.0.1:8545 --address 0xYOUR_ADDRESS
.\dist\windows-amd64\nags-wallet.exe send --key .\dist\windows-amd64\my-wallet.json --password "nags-pass" `
  --rpc http://127.0.0.1:8545 --to 0xRECIPIENT --value 1000000000000000000
```

---

## 5. NAGS Chrome Extension (`nags-extension`)

The Chrome Extension runs the exact same Go **ML-DSA-44** + **`PQCTx (0x05)`** signer compiled to WebAssembly (`nags-pqc.wasm`).

### Installation
1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the **`nags-extension/`** folder (do not select `nags-explorer/`, which is a standalone web app).

### Features
- **Create / Import Wallet:** Generate a fresh ML-DSA-44 keypair, or paste the `5,120`-character `privateKeyHex` printed by `nags-wallet export-sk` (do not paste `"ciphertext"` from `my-wallet.json`).
- **Send `PQCTx (0x05)`:** Signs transactions locally in WASM and submits via `eth_sendRawTransaction`.
- **dApp Provider (`window.nags`):** Injects `window.nags` (`isNags: true`, `isPostQuantum: true`, `algorithm: "ML-DSA-44"`, `request({ method, params })`) into web pages for custom NAGS dApps and explorers.

---

## 6. NAGS Block Explorer (`nags-explorer`)

A multi-node Post-Quantum block explorer and cluster telemetry UI at `nags-explorer/` (`index.html`, `styles.css`, `app.js`).

### Multi-Node Capabilities
- **Cluster RPC Switcher & Failover:** Configure multiple NAGS RPC endpoints (`http://127.0.0.1:8545`, `:8546`, `:8547`, or remote nodes). Automatically detects offline nodes, computes sync lag relative to the highest block tip, and fails over to an online node.
- **P2P Topology (`Nodes & P2P`):** Inspects `admin_peers` (`ML-KEM-768` + `pqcdisc`) and `admin_nodeInfo` on the active node.
- **Txs & ML-DSA-44 Proof Inspector:** Search by block number/hash, tx hash, or `0x` address; decodes `pqcPubKey` (`1,312` B) and `pqcSignature` (`2,420` B) alongside block gas utilization, balances, and receipts.

### Running the Explorer
Open `nags-explorer/index.html` directly in your browser, or serve it locally on `http://127.0.0.1:8080`:

```bash
# macOS / Linux
python3 -m http.server 8080 --directory nags-explorer
```
```powershell
# Windows PowerShell (or use python -m http.server 8080 --directory nags-explorer)
Start-Process "http://127.0.0.1:8080"
```
*(Ensure your NAGS node is started with `--http.corsdomain "*"` so the browser can query JSON-RPC.)*

---

## 7. Building from Source & Running Tests

Pure Go (`CGO_ENABLED=0`)—no C compiler (`gcc`) required:

```bash
# Cross-compile all Windows, macOS, Linux binaries + WASM
./build-all.sh        # macOS / Linux
.\build-all.ps1       # Windows PowerShell

# Run NAGS PQC test suite
cd go-ethereum
CGO_ENABLED=0 go test -count=1 ./crypto/pqc/... ./p2p/pqcdisc/...
CGO_ENABLED=0 go test -count=1 ./core/types -run TestPQCTx
CGO_ENABLED=0 go test -count=1 ./core/vm -run TestMLDSAVerifyPrecompile
CGO_ENABLED=0 go test -count=1 ./p2p/rlpx -run TestPQCHandshakeMLKEM768
CGO_ENABLED=0 go test -count=1 ./core -run TestQETHPQCTxAndPrecompileE2E
```
