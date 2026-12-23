# AGENTS.md

本文件面向在本仓库工作的编码代理。先读本文件，再读任务相关的 `SPEC.md`、`STATUS.md` 和 `CHANGE_GATES.md`。

## 项目速览

Yan 0.8 是一门中文串联语言：字面量、单字原语和用户词在共享数据栈上求值。仓库包含 Node.js 参考解释器与 CLI、Wasm 后端、三代自举编译器和发布脚本。

- `core.mjs`：`Lexer`、`Parser`、`Compiler`、`Interpreter`、错误类与 `VERSION`。语言行为的主要实现。
- `yanstack.mjs`：CLI 入口（单文件或模块图），也重新导出 `core.mjs`。
- `modules.mjs`：参考实现的模块加载器与链接器（MD1–MD4）。
- `lib/*.yan`：用 Yan 自写的词法、语法、编译、求值与 Wasm 实现。
- `tools/`：契约检查、语料运行、AST 快照、Wasm 生成、自举与发布。
- `contract/semantics.json`、`corpus/cases/`、`tests/`：机器可读契约、黄金语料与 `node:test` 测试。
- `editors/vscode/`：VS Code 语法高亮支持。

## 常用命令

要求 Node.js 20 或更高版本。根目录没有 `package.json`，参考解释器和测试不依赖第三方包。在仓库根目录运行：

| 用途 | 命令 |
| --- | --- |
| 运行示例 | `node yanstack.mjs demos/01_square.yan` |
| 语法检查 | `node --check yanstack.mjs` |
| 全套测试 | `node --test "tests/*.test.mjs"` |
| 语义清单校验 | `node tools/check-semantics.mjs` |
| 黄金语料 | `node tools/run-corpus.mjs` |
| 过滤语料 | `node tools/run-corpus.mjs --filter <子串>` |
| 单个测试文件 | `node --test tests/modules.test.mjs` |

- 全套测试约需一分钟，提交前必须 0 fail、0 skip。
- `node tools/run-corpus.mjs --update` 会改写 `expected.json`。只在有意变更时配合 `--filter` 或 `--cases` 使用，并人工核对 stdout、stderr、exitCode 的差异；禁止用更新期望或跳过测试掩盖回归。
- 改动 Wasm、自举或发布相关代码时，以 `CHANGE_GATES.md` 的七项门禁为准。一次执行：`PYTHONPATH=<wasmtime 包路径> sh tools/verify-all.sh`（需 Python 3 与 `wasmtime==51.0.0`）。
- 改代码后跑全套测试，不要只跑 `node --check`。

## 语言改动约定

- `SPEC.md` 规定语言语义与错误契约，`contract/semantics.json` 是机器可读清单。增删原语、结构字、比较别名、中文字面量或错误类别时，同步 `core.mjs`、清单、`SPEC.md`、测试与黄金语料，并运行 `node tools/check-semantics.mjs` 与全套测试。
- `core.mjs` 的 `VERSION`、`contract/semantics.json` 的 `version` 和 `SPEC.md` 标题中的版本必须一致。
- 错误类别固定为语法、编译、运行三类，均继承 `YanError`；语言错误带文件名、行、列。预期内的语言错误写入 stderr 并由 CLI 返回退出码 1，参数数量错误返回 2；不要让它们变成 Node.js traceback。
- 正式语言名是 **Yan**。历史和兼容标识符（如 `yanstack.mjs`、Wasm 自定义段 `yanstack.runtime`）保留原名，不要随手重命名。
- 语言示例要实际运行核对输出，不要只靠读代码推断。

## 生成物与报告

- `release/` 已被 `.gitignore` 忽略，由 `node tools/build-release.mjs` 生成。不要手改或提交。
- `tools/selfhost-hole.yan`、`tools/selfhost-cli.yan`、`lib/unicode.yan` 是生成物。修改源头后分别用 `node tools/gen-selfhost-hole.mjs`、`node tools/gen-selfhost-cli.mjs`、`node tools/gen-unicode.mjs` 重新生成，不要直接编辑生成结果。
- `reports/` 是验证记录。Wasm 自举、差分等报告由对应工具刷新；不要手改数字。

## 当前完成度

以 `STATUS.md` 为准，并重新运行命令核实。仍有已知缺口：

- MD5 仅部分完成：Node 参考实现支持模块（MD0–MD4），但自写编译器只处理单文件 bundle；真实多文件加载、WASI 预开放项目根读取、依赖图/循环检测、别名与私有词隔离、同名词消歧未完成。
- 自写后端仍是 Wasm 模板补丁路线，并非从零直接生成完整 Wasm 代码（B4.5）。
- 自写编译器与参考后端在 33 例语料上行为一致，但逐字节一致 0/33（B4.7）。`SPEC.md` §11.12 只要求行为一致；不要把它当作“全部完成”。

不要把局部验证通过说成全部完成；宣称完成时附上实际命令与结果，不要只引用旧记录。

## 文档约定

- 根目录 `README.md` 只写主要语法、用法与参与贡献，不要把版本历史、模块设计、自举与发布、文件索引或已知限制搬回去。
- README 开头只提一次受 Forth 与 Factor 启发，其他位置不再出现这两个名字。
- 相关细节写到对应文档：语言语义进 `SPEC.md`，模块设计进 `MODULES.md`，Wasm 值布局进 `RUNTIME.md`，自举路线进 `BOOTSTRAP.md`，进度与验证进 `PROGRESS.md`、`reports/`，当前状态进 `STATUS.md`。
