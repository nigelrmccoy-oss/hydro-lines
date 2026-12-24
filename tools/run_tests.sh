#!/usr/bin/env bash
# Heavy-test wrapper: one heavy test at a time on this machine (flock), 15-minute cap, full logs in logs/, trimmed output only.
set -u; cd "$(dirname "$0")/.."; mkdir -p logs; [ -n "${PW:-}" ] && export PW || { [ -d "node_modules/playwright" ] && export PW="./node_modules/playwright" || { echo "Error: Playwright not found. Run 'npm install' first." >&2; exit 1; }; }
PORT=8790; python3 tools/serve.py $PORT > logs/serve.log 2>&1 & SP=$!; trap 'kill $SP 2>/dev/null' EXIT
for i in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:$PORT/ && break; sleep 0.25; done
flock /tmp/nigian-heavy-tests.lock timeout 900 bash -c "node tests/engine.mjs > logs/engine.log 2>&1; e=\$?; for t in tests/alarms.mjs tests/circuits.mjs tests/scenario.mjs tests/tree.mjs tests/lod.mjs; do node \$t >> logs/engine.log 2>&1 || e=1; done; for t in tests/live_parse.py tests/live_endpoint.py tests/neighbours_fetch.py; do python3 \$t >> logs/engine.log 2>&1 || e=1; done; node tests/smoke.mjs http://127.0.0.1:$PORT/ > logs/smoke.log 2>&1; s=\$?; exit \$((e|s))"; rc=$?
echo "--- engine (tail)"; tail -n 8 logs/engine.log; echo "--- smoke (tail)"; tail -n 40 logs/smoke.log | cut -c1-300; echo "--- grep"; grep -iE "error|warn|FAIL" logs/smoke.log logs/engine.log | grep -v "errors: 0" | head -20; echo "exit $rc"; exit $rc
