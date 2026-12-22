# Yan后续变更门禁（B6.4）

任何语法、词法、语义、运行时、模块或编译器变更，合入与发布前必须全部通过以下门禁；任一失败或无记录即不得发布。

1. 全套测试：`node --test "tests/*.test.mjs"`，必须 0 fail / 0 skip。
2. 自举不动点：`node tools/wasm-bootstrap.mjs`，必须 `equal=true` 且 C2/C3 为有效 Wasm。
3. 黄金语料三代矩阵：`BOOTSTRAP_JOBS=8 node tools/bootstrap-matrix.mjs`，必须 `behaviorMatchAll=true`、`failures:0`，更新 `reports/bootstrap-matrix.json`。
4. 重复构建：两个独立进程运行 `node tools/wasm-bootstrap.mjs` 并比较 C1/C2/C3 sha256；必须全等，记录 `reports/bootstrap-repro.json`。
5. 失败与资源边界：`python3 tools/bootstrap-failures.py <C1> <C2>`，必须 `allPassed=true`（语法错误、超容量、非法 UTF-8、深递归、I/O 失败均有非零退出与非空诊断，stdout 不产出损坏模块）。
6. 无 Node 清洁验证：在仅含 WASI 运行时（wasmtime Python 绑定）与 `tools/wasi-run.py` 的 PATH 下执行 C1→C2→C3，并比对哈希；记录 `reports/clean-wasi.log`。
7. 发布包重建：`node tools/build-release.mjs`，在 `release/yanstack-0.8/` 执行 `sh scripts/verify-wasi.sh` 与 `shasum -a 256 -c SHA256SUMS` 全部通过。

以上 1–7 也可一键执行：`PYTHONPATH=<wasmtime包路径> sh tools/verify-all.sh`（要求 Python 3 + wasmtime==51.0.0）。

禁止通过放宽 expected、减少语料、跳过测试或直接提交生成物而不更新来源哈希来绕过上述门禁。
