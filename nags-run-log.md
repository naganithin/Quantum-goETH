# NAGS 4-Node Network Run Log (Chain ID `141719`)

## 1. Live Endpoints & URLs
- **NAGS Block Explorer:** `http://127.0.0.1:8080`
- **NAGS Faucet:** `http://127.0.0.1:8090/faucet?address=nagsx...`
- **Main Node 1 RPC:** `http://127.0.0.1:8545` (RLPx `:30331`, `pqcdisc` `:31331`, `--dev --dev.period 1`)
- **Node 2 RPC:** `http://127.0.0.1:8546` (RLPx `:30332`, `pqcdisc` `:31332`)
- **Node 3 RPC:** `http://127.0.0.1:8547` (RLPx `:30333`, `pqcdisc` `:31333`)
- **Node 4 RPC:** `http://127.0.0.1:8548` (RLPx `:30334`, `pqcdisc` `:31334`)

---

## 2. Accounts (ML-DSA-44, `nagsx` Prefix)
| Role | Address |
| :--- | :--- |
| **Faucet** | `nagsx19FF96659d0707dE2833c2227b8e020fA3F7A07c` |
| **Node 1** | `nagsx0BC6703A07Aefcc4cB609a49aEC8C5C9824f27a2` |
| **Node 2** | `nagsxA4F69fF8A82C0A8f9CF7Ae1871d1dEb922D9E8F3` |
| **Node 3** | `nagsxF345dcCd638F45CD21721ABE21774cEBDe7EFf67` |
| **Node 4** | `nagsxAD2285Abddce4751656F88B09a338731A006F1E8` |

---

## 3. Cluster Sync & Latency Measurements (Post-Run)
| Node | RPC Endpoint | Block Height | Connected Peers (ML-KEM-768 + `pqcdisc`) | RPC Latency | Final Balance (wei) |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Node 1** | `http://127.0.0.1:8545` | `421` | `3` | `8 ms` | `284999711608390438403` |
| **Node 2** | `http://127.0.0.1:8546` | `421` | `3` | `1 ms` | `311999803468998624283` |
| **Node 3** | `http://127.0.0.1:8547` | `421` | `3` | `1 ms` | `300999803468998624283` |
| **Node 4** | `http://127.0.0.1:8548` | `421` | `3` | `1 ms` | `301999717869998025090` |

---

## 4. Measured Transactions (11 `PQCTx` Type `0x05` Transactions)

All transactions were signed with **ML-DSA-44** (`1,312`-byte `PubKey` + `2,420`-byte `Signature` = `3,732` bytes per tx). Plain transfers paid `21,000 + 24,928 = 45,928` gas.

| # | Description | Submitted Via | Block | Gas Used | E2E Latency | Status | Tx Hash |
| :-: | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| 1 | Faucet → Node 1 (100 NAGS) | `:8090/faucet` | `407` | `45,928` | `911 ms` | `0x1` | `nagsxd265cb011a37ad2cd3157d0d7e6c1a5f93170df892afc3bd9a1d96ed6af38fb2` |
| 2 | Faucet → Node 2 (100 NAGS) | `:8090/faucet` | `408` | `45,928` | `1065 ms` | `0x1` | `nagsx0012fc64d751517c56e6b54b8192b061413ac148e79913bd04da5528f1152156` |
| 3 | Faucet → Node 3 (100 NAGS) | `:8090/faucet` | `409` | `45,928` | `922 ms` | `0x1` | `nagsx5f7b7fc52c3de01643178f191755b8e5af003085ed240da3e88511fef6b7b5f6` |
| 4 | Faucet → Node 4 (100 NAGS) | `:8090/faucet` | `410` | `45,928` | `1069 ms` | `0x1` | `nagsxe802c68b1cc860cff5a4e1896b618a19ca6ee8274552e8990a93b5d2dbab4548` |
| 5 | Node 1 → Node 2 (5 NAGS) | `:8545` | `413` | `45,928` | `955 ms` | `0x1` | `nagsxaf8bb08ce022f99b09180154ae300d5302ea571729bc3d3405b41c231a36e762` |
| 6 | Node 2 → Node 3 (3 NAGS) | `:8546` | `414` | `45,928` | `1410 ms` | `0x1` | `nagsx129379db762bbb1c4329eb3d81b8bceab297cabbac29fc37f70726f1e3e538f0` |
| 7 | Node 3 → Node 4 (2 NAGS) | `:8547` | `415` | `45,928` | `946 ms` | `0x1` | `nagsxa539c17f124daf15c26eb9479824d8e51c997e44ee969d7daea38bfa10e1e5bb` |
| 8 | **Node 4 → Deploy `DataStore`** | `:8548` | `416` | `282,130` | `1075 ms` | `0x1` | `nagsx7e442f619cbcabed9f8035d626053339eb6d653791a72a46b81ca9b7e36a85ff` |
| 9 | Node 1 → `DataStore.store(k=1)` | `:8545` | `417` | `150,603` | `574 ms` | `0x1` | `nagsxdd6787c82aae807c645da181c114b0754874ff7b0497bc978a6579b3fc577574` |
| 10 | Node 2 → `DataStore.store(k=2)` | `:8546` | `418` | `150,603` | `1418 ms` | `0x1` | `nagsxfb8be292df6417720d9587915ed6020ff93752c57f795923dce37e2b3fa65670` |
| 11 | Node 3 → `DataStore.store(k=3)` | `:8547` | `419` | `150,603` | `511 ms` | `0x1` | `nagsx38f3bab4c50eb9c16c9975db8c8af3966f38ed3fccbc3862d9e77fe24e30d540` |

- **Average E2E Confirmation Latency:** `987 ms` (min `511 ms`, max `1,418 ms` across 1s block period + P2P tx propagation)

---

## 5. `DataStore` Smart Contract Verification
- **Deployed by:** Node 4 (`nagsxAD2285Abddce4751656F88B09a338731A006F1E8`)
- **Contract Address:** `nagsxf9106247b7d83e08a978a73c22ce27ae909412e2`
- **Initcode (`44` bytes):** `6020600c60003960206000f3604036106013576020356000355560006000f35b6000355460005260206000f3`

| Key | Stored Raw Hex (`eth_call` on Node 4 `:8548`) | Decoded UTF-8 String |
| :-: | :--- | :--- |
| `1` | `nagsx6e6f6465312d7071632d6d6c2d6473612d34342d766572696669656421000000` | `node1-pqc-ml-dsa-44-verified!` |
| `2` | `nagsx6e6f6465322d7175616e74756d2d726573697374616e742d6e61677321000000` | `node2-quantum-resistant-nags!` |
| `3` | `nagsx6e6f6465332d636861696e2d3134313731392d636f6e6669726d656421000000` | `node3-chain-141719-confirmed!` |

---

## 6. Explorer Visual Proofs
- **Live Explorer URL:** `http://127.0.0.1:8080`
- **Screenshot (Contract Inspector on 4-Node Explorer):** `C:\Users\nagan\.gemini\antigravity\brain\b4bf4faa-f7c8-4b94-85d7-39c569294c98\browser_evidence\7175819e-3dab-4f67-a8a5-7e24d18e0ffe\final_step_8.png`
