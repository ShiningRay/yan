#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
python3 -c 'import wasmtime' 2>/dev/null || {
  echo "需要 Python 3 + wasmtime Python 绑定：python3 -m pip install wasmtime==51.0.0" >&2
  exit 2
}
node --test "tests/*.test.mjs"
node tools/build-release.mjs
R=release/yanstack-0.8
python3 tools/bootstrap-matrix-wasi.py "$R/wasm/C1.wasm" "$R/wasm/C2.wasm" "$R/wasm/C3.wasm"
python3 tools/bootstrap-failures.py "$R/wasm/C1.wasm" "$R/wasm/C2.wasm" > reports/bootstrap-failures.json
python3 tools/check-module-bundle.py "$R/wasm/C1.wasm" "$R/wasm/C2.wasm" > /dev/null
node tools/build-release.mjs
(cd "$R" && sh scripts/verify-wasi.sh && shasum -a 256 -c SHA256SUMS > /dev/null)
echo "全部门禁通过：测试 / 发布构建 / 33例矩阵 / 失败边界 / 模块bundle / WASI清洁自举 / SHA256SUMS"
