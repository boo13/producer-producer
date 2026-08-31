#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v playwright-cli >/dev/null 2>&1; then
    echo "Install playwright-cli before running the browser checks." >&2
    exit 1
fi

pp_test_dir=$(mktemp -d)
pp_test_session="pp-tests-$$"
pp_server_pid=''

cleanup() {
    playwright-cli -s="$pp_test_session" close >/dev/null 2>&1 || true
    if [[ -n "$pp_server_pid" ]]; then
        kill "$pp_server_pid" 2>/dev/null || true
        wait "$pp_server_pid" 2>/dev/null || true
    fi
    rm -rf "$pp_test_dir"
}
trap cleanup EXIT

if lsof -iTCP:8080 -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port 8080 is in use. Stop the existing server before running browser checks." >&2
    exit 1
fi
python3 -m http.server 8080 --bind 127.0.0.1 >"$pp_test_dir/server.log" 2>&1 &
pp_server_pid=$!

for attempt in {1..50}; do
    if curl --silent --fail http://localhost:8080/index.html -o "$pp_test_dir/index.html"; then
        break
    fi
    sleep 0.1
done

if ! cmp -s index.html "$pp_test_dir/index.html"; then
    echo "Port 8080 must serve this frontend checkout to run browser checks." >&2
    exit 1
fi

for test_file in tests/*.browser.js; do
    playwright-cli -s="$pp_test_session" open about:blank
    playwright-cli -s="$pp_test_session" run-code --filename "$test_file" --raw
    playwright-cli -s="$pp_test_session" close
done
