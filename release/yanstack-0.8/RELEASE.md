# 发布来源与哈希

- 版本：言栈 0.8
- 自举源 S：`S.yan`（来自 `tools/selfhost-hole.yan`，sha256 `2f032167dc746f3205ff3fce1a5c9ea6f7e50211d183d1ad53c040f65d3a6b55`）
- C1：`wasm/C1.wasm` 592260 字节，sha256 `e1bfddf7dceee01c94132f5f59cf051c17760a631ca3d179d6f958a446da5782`
- C2：`wasm/C2.wasm` 599261 字节，sha256 `d2ea3cac59accab7d42f767627a8414035c545a8d1021d35b0448311d5f5e42c`
- C3：`wasm/C3.wasm` 599261 字节，sha256 `d2ea3cac59accab7d42f767627a8414035c545a8d1021d35b0448311d5f5e42c`
- 构建命令：`node tools/wasm-bootstrap.mjs`
- 参考运行时：Python 3.14.2 + wasmtime 51.0.0 Python 绑定（WASI preview1 shim 见 `scripts/wasi-run.py`）
- 行为矩阵：33 例黄金语料 C1/C2/C3 全通过（`reports/bootstrap-matrix.json`）
- 重复构建：两个独立进程 C1/C2/C3 哈希一致（`reports/bootstrap-repro.json`）
- 清洁环境：无 Node PATH 下从 S 经 C1 得 C2、C2 得 C3（`reports/clean-wasi.log`）
- 失败与资源边界：语法错误、超容量、非法 UTF-8、深递归、stdout 断开（`reports/bootstrap-failures.json`）
