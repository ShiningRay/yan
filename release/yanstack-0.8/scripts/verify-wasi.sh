#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
python3 -c 'import wasmtime' 2>/dev/null || {
  echo "需要 Python 3 与 wasmtime Python 绑定：python3 -m pip install wasmtime==51.0.0" >&2
  exit 2
}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
python3 "$ROOT/scripts/wasi-run.py" "$ROOT/wasm/C1.wasm" < "$ROOT/S.yan" > "$TMP/C2.wasm"
python3 "$ROOT/scripts/wasi-run.py" "$ROOT/wasm/C2.wasm" < "$ROOT/S.yan" > "$TMP/C3.wasm"
cmp "$ROOT/wasm/C2.wasm" "$TMP/C2.wasm"
cmp "$ROOT/wasm/C2.wasm" "$TMP/C3.wasm"
echo "WASI 自举通过：C1(S)=C2 且 C2(S)=C3，bytes(C2)==bytes(C3)"
shasum -a 256 "$TMP/C2.wasm" "$TMP/C3.wasm" 2>/dev/null || sha256sum "$TMP/C2.wasm" "$TMP/C3.wasm"
