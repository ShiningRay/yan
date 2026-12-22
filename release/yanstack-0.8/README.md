# 言栈 0.8 自举发布包

内容：自举源 S（`S.yan`）、三代产物（`wasm/C1.wasm`、`C2.wasm`、`C3.wasm`）、
`wasm/yanstack.wasm`（即 C2，stdin 源码 stdout Wasm 的编译器）、规范/语料/脚本/来源哈希。

## 无 Node 验证

需要 Python 3 与 `wasmtime==51.0.0` Python 绑定（WASI preview1 运行器 `scripts/wasi-run.py` 只依赖它）：

```sh
python3 -m pip install wasmtime==51.0.0
sh scripts/verify-wasi.sh
shasum -a 256 -c SHA256SUMS
```

## 从源码重建（有 Node 时）

在仓库根目录运行 `node tools/wasm-bootstrap.mjs`，或用源码包中 `source/tools/wasm-bootstrap.mjs`
再生成 C1/C2/C3；构建确定性由 `reports/bootstrap-repro.json` 与 `SHA256SUMS` 记录。
