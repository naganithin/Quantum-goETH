$ErrorActionPreference = "Stop"

function RpcCall($url, $method, $params) {
    $body = @{ jsonrpc = "2.0"; id = 1; method = $method; params = $params } | ConvertTo-Json -Depth 10 -Compress
    $res = Invoke-RestMethod -Uri $url -Method Post -ContentType "application/json" -Body $body
    if ($res.error) { throw "RPC $method error: $($res.error.message)" }
    return $res.result
}

function To0x($s) {
    if ($s.StartsWith("nagsx")) { return "0x" + $s.Substring(5) }
    return $s
}

function ToNagsx($s) {
    if ($s -and $s.StartsWith("0x")) { return "nagsx" + $s.Substring(2) }
    return $s
}

function WaitReceipt($rpcUrl, $txHashNagsx) {
    $h0x = To0x $txHashNagsx
    for ($i = 0; $i -lt 60; $i++) {
        $r = RpcCall $rpcUrl "eth_getTransactionReceipt" @($h0x)
        if ($null -ne $r) { return $r }
        Start-Sleep -Milliseconds 150
    }
    throw "Timed out waiting for receipt $txHashNagsx"
}

function SendMeasuredTx($label, $keyfile, $rpcUrl, $to, $valueWei, $dataHex, $gas) {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $args = @("send", "--key", $keyfile, "--password", "nags-pass", "--rpc", $rpcUrl, "--value", $valueWei, "--gas", $gas)
    if ($to -ne "") { $args += @("--to", $to) }
    if ($dataHex -ne "") { $args += @("--data", $dataHex) }
    $out = & .\dist\windows-amd64\nags-wallet.exe @args
    $txHash = ($out | Select-String "TxHash:\s*(nagsx[0-9a-fA-F]+)").Matches[0].Groups[1].Value
    $rcpt = WaitReceipt $rpcUrl $txHash
    $sw.Stop()
    $txObj = RpcCall $rpcUrl "eth_getTransactionByHash" @((To0x $txHash))
    $sigBytes = if ($txObj.pqcSignature) { ($txObj.pqcSignature.Length - 2) / 2 } else { 0 }
    $pubBytes = if ($txObj.pqcPubKey) { ($txObj.pqcPubKey.Length - 2) / 2 } else { 0 }
    return [PSCustomObject]@{
        Label           = $label
        From            = ToNagsx $txObj.from
        To              = if ($txObj.to) { ToNagsx $txObj.to } else { "ContractDeploy" }
        TxHash          = $txHash
        Status          = $rcpt.status
        Block           = [Convert]::ToInt64($rcpt.blockNumber, 16)
        GasUsed         = [Convert]::ToInt64($rcpt.gasUsed, 16)
        LatencyMs       = $sw.ElapsedMilliseconds
        PubKeyBytes     = $pubBytes
        SigBytes        = $sigBytes
        ContractAddress = if ($rcpt.contractAddress) { ToNagsx $rcpt.contractAddress } else { "" }
        RpcNode         = $rpcUrl
    }
}

$addrs = @{}
foreach ($i in 1..4) {
    $addrs[$i] = (.\dist\windows-amd64\nags-wallet.exe address --key "nags-run\node$i.json" --password nags-pass).Trim()
}

$records = @()

# 1-4. Take NAGS from Faucet for Node 1, 2, 3, 4 (100 NAGS each)
foreach ($i in 1..4) {
    $resp = Invoke-RestMethod -Uri "http://127.0.0.1:8090/faucet?address=$($addrs[$i])"
    $records += [PSCustomObject]@{
        Label           = "Tx $i (Faucet -> Node $i, 100 NAGS)"
        From            = $resp.from
        To              = $resp.to
        TxHash          = $resp.txHash
        Status          = $resp.receipt.status
        Block           = [Convert]::ToInt64($resp.receipt.blockNumber, 16)
        GasUsed         = [Convert]::ToInt64($resp.receipt.gasUsed, 16)
        LatencyMs       = $resp.latencyMs
        PubKeyBytes     = 1312
        SigBytes        = 2420
        ContractAddress = ""
        RpcNode         = "http://127.0.0.1:8090/faucet"
    }
}

# Wait briefly for Nodes 2,3,4 to sync the faucet blocks
Start-Sleep -Seconds 2

# 5-7. Peer-to-peer transfers between nodes (sent through each node's own RPC!)
$records += SendMeasuredTx "Tx 5 (Node 1 -> Node 2, 5 NAGS)" "nags-run\node1.json" "http://127.0.0.1:8545" $addrs[2] "5000000000000000000" "" 250000
$records += SendMeasuredTx "Tx 6 (Node 2 -> Node 3, 3 NAGS)" "nags-run\node2.json" "http://127.0.0.1:8546" $addrs[3] "3000000000000000000" "" 250000
$records += SendMeasuredTx "Tx 7 (Node 3 -> Node 4, 2 NAGS)" "nags-run\node3.json" "http://127.0.0.1:8547" $addrs[4] "2000000000000000000" "" 250000

# 8. Deploy DataStore smart contract from Node 4 account
$initcode = "6020600c60003960206000f3604036106013576020356000355560006000f35b6000355460005260206000f3"
$deployRec = SendMeasuredTx "Tx 8 (Node 4 -> Deploy DataStore)" "nags-run\node4.json" "http://127.0.0.1:8548" "" "0" $initcode 500000
$records += $deployRec
$contractAddr = $deployRec.ContractAddress
Write-Host "Deployed DataStore Contract: $contractAddr"

# 9-11. Node 1, Node 2, Node 3 store data into DataStore contract
$k1 = "0000000000000000000000000000000000000000000000000000000000000001"
$v1 = ([System.Text.Encoding]::UTF8.GetBytes("node1-pqc-ml-dsa-44-verified!") | ForEach-Object { $_.ToString("x2") }) -join ""
$v1 = $v1.PadRight(64, '0')
$records += SendMeasuredTx "Tx 9 (Node 1 -> DataStore.store k=1)" "nags-run\node1.json" "http://127.0.0.1:8545" $contractAddr "0" ($k1 + $v1) 250000

$k2 = "0000000000000000000000000000000000000000000000000000000000000002"
$v2 = ([System.Text.Encoding]::UTF8.GetBytes("node2-quantum-resistant-nags!") | ForEach-Object { $_.ToString("x2") }) -join ""
$v2 = $v2.PadRight(64, '0')
$records += SendMeasuredTx "Tx 10 (Node 2 -> DataStore.store k=2)" "nags-run\node2.json" "http://127.0.0.1:8546" $contractAddr "0" ($k2 + $v2) 250000

$k3 = "0000000000000000000000000000000000000000000000000000000000000003"
$v3 = ([System.Text.Encoding]::UTF8.GetBytes("node3-chain-141719-confirmed!") | ForEach-Object { $_.ToString("x2") }) -join ""
$v3 = $v3.PadRight(64, '0')
$records += SendMeasuredTx "Tx 11 (Node 3 -> DataStore.store k=3)" "nags-run\node3.json" "http://127.0.0.1:8547" $contractAddr "0" ($k3 + $v3) 250000

Start-Sleep -Seconds 2

# Verify eth_call reads from Node 4
$readResults = @()
foreach ($pair in @(@("1", $k1), @("2", $k2), @("3", $k3))) {
    $resHex = RpcCall "http://127.0.0.1:8548" "eth_call" @(@{ to = (To0x $contractAddr); data = "0x" + $pair[1] }, "latest")
    $bytes = for ($b = 2; $b -lt $resHex.Length; $b += 2) { [Convert]::ToByte($resHex.Substring($b, 2), 16) }
    $txt = ([System.Text.Encoding]::UTF8.GetString($bytes)).TrimEnd([char]0)
    $readResults += [PSCustomObject]@{ Key = $pair[0]; RawHex = ToNagsx $resHex; DecodedText = $txt }
}

# Measure 4-node cluster state
$cluster = @()
foreach ($i in 1..4) {
    $url = "http://127.0.0.1:$((8544 + $i))"
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $blkHex = RpcCall $url "eth_blockNumber" @()
    $peersHex = RpcCall $url "net_peerCount" @()
    $sw.Stop()
    $balWei = RpcCall $url "eth_getBalance" @((To0x $addrs[$i]), "latest")
    $cluster += [PSCustomObject]@{
        Node      = "Node $i"
        RpcUrl    = $url
        Address   = $addrs[$i]
        Height    = [Convert]::ToInt64($blkHex, 16)
        Peers     = [Convert]::ToInt64($peersHex, 16)
        RpcMs     = $sw.ElapsedMilliseconds
        BalanceWei = ([System.Numerics.BigInteger]::Parse("0" + $balWei.Substring(2), [System.Globalization.NumberStyles]::HexNumber)).ToString()
    }
}

@{
    contractAddress = $contractAddr
    transactions    = $records
    contractReads   = $readResults
    cluster         = $cluster
} | ConvertTo-Json -Depth 10 | Set-Content "nags-run\results.json"

$records | Format-Table Label, Block, GasUsed, LatencyMs, Status, TxHash -AutoSize
$readResults | Format-Table -AutoSize
$cluster | Format-Table Node, Height, Peers, RpcMs, BalanceWei, Address -AutoSize
