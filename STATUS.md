# Yan完成状态审计

核对基准：`BOOTSTRAP.md`、`MODULES.md`、`SPEC.md` 与 `PROGRESS.md`。

## 已完成并有验证记录

- G0–G3 / M0–M3 / B3.1–B3.7：参考解释器、词法、语法、最长匹配编译器、结构化诊断与黄金语料差分通过；全套测试 `node --test "tests/*.test.mjs"` 当前 267 通过 / 0 失败 / 0 跳过。
- M4：B4.1–B4.6 自写 lexer/parser/compiler/semantics、Wasm 模板补丁生成与 stdio CLI 完成（`tests/wasm-selfhost.test.mjs` 等）；B4.5 走模板补丁路线，非从零直出机器码。B4.7 编译器级差分：`reports/compiler-diff.md` 记录 33 例行为一致、字节差异 0/33；差异已获 SPEC §11.12 明确解释（规范只约束行为与验证，不固定自举模块布局），B4.7 验收的“差异被规范明确解释”条件满足；直接字节一致仍未实现。
- M5：B5.1–B5.5 完成。`tools/wasm-bootstrap.mjs` 生成 C1=592260、C2=C3=599261；`reports/bootstrap-matrix.json` 33 例三代行为矩阵 0 失败；`reports/bootstrap-repro.json` 两次独立构建哈希全等；C2=C3 sha256 `d2ea3cac59accab7d42f767627a8414035c545a8d1021d35b0448311d5f5e42c`。
- M6：B6.1–B6.4 完成。`reports/clean-wasi.log` 无 Node PATH 下 wasmtime 51.0.0 Python runner C1→C2→C3 哈希一致；`reports/bootstrap-failures.json` 语法错误/超容量/非法 UTF-8/深递归/断管全部通过；`release/yanstack-0.8/` 含 138 文件与 `SHA256SUMS`；`CHANGE_GATES.md` 七项门禁。
- MD0–MD4：参考 Node 模块加载器、路径规范化、依赖图、解析/链接、WASI CLI 支持完成，`tests/modules.test.mjs` 覆盖。
- MD5（部分）：自写 compiler 已能处理单文件 bundle 中 `库/引入/公词/别名:词`：丢弃 library/import 节点，`冒后`/`编跨` 将 qualifiedCall 转 bare 精确调用；`examples/modules/bundle-simple.yan` 经 C1/C2 编译运行输出 `甲乙3\n`（`reports/module-bundle.json`）；`tools/module-bundle.mjs` 提供参考 `linkModules` AST→单文件源的桥，真实模块示例编译运行输出 `{1 3 3 5 9}`（`reports/module-linked.json`）。

## 尚未完成（目标仍保持 active）

1. **MD5 最终要求**：自写编译器内建 WASI 预开放项目根路径读取、真实多文件依赖图/循环检测、别名与私有词隔离、同名词消歧；目前 bundle 仅按全局词名匹配（唯一名才能工作），真实模块依赖参考 Node `linkModules` 预处理。
2. **B4.5 直接代码生成**：自写后端目前用模板补丁，不是完整直接 Wasm 代码生成。
3. **B4.7 字节一致（优化项）**：自写编译器产物与参考后端产物尚未逐字节一致；SPEC §11.12 已明确行为一致即符合规范，直接字节相等仅作为未完成的优化目标。

因此整体目标尚未达到“全部完成”，不得将 goal 标记 complete。
