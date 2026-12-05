#!/usr/bin/env bash
# Boot order: ledger node -> deploy contracts (writes .data/chain.json) -> web app.
set -uo pipefail
PORT="${PORT:-8080}"
cd /app/chain
npx hardhat node --hostname 127.0.0.1 --port 8545 > /tmp/chain.log 2>&1 &
for i in $(seq 1 60); do
  node -e "fetch('http://127.0.0.1:8545',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_blockNumber',params:[]})}).then(()=>process.exit(0)).catch(()=>process.exit(1))" && break
  sleep 1
done
npx hardhat run --network localhost scripts/deploy.js || echo "contract deploy failed; ledger will show as unreachable"
cd /app
exec npx next start -p "${PORT}" -H 0.0.0.0
