# Yan 0.8

> 正式语言名：**Yan**。为兼容历史脚本、模块包与自举产物，文件名及内部标识符（如 `yanstack.mjs`、`yanstack.runtime` 自定义段、`yanstack_host` 旧称）保留原名。

一个受 Forth 启发的无空格中文串联语言最小实现。解释器使用 Node.js ESM 和内置 `node:test`，无第三方依赖。

```text
词《平方》——复乘毕。
七平方！
三平方，四平方，加！
```

输出：

```text
49
25
```

0.4 支持已定义词的精确裸调用，半角空格、全角空格、回车等 Unicode 空白均可主动分词。条件写为`？真分支；假分支；`，两个分号分别负责分支与收尾。比较操作既可写`>`、`≥`、`<`、`≤`，也可写等价的`大于`、`大于等于`、`小于`、`小于等于`。

0.5 新增 Factor 式引文与组合子：`[…]`创建延迟执行代码，`调`执行引文，`择`选择条件引文，`双`让两个引文作用于同一输入。

0.6 新增词典最长匹配编译：同前缀词优先最长项，连续裸词可自动切分。重复定义或最长匹配后仍无法覆盖整串都会在执行前报编译错误；显式《词名》调用不参与切分。

0.7 将引文括号统一为可直接键盘输入的 ASCII `[]`，与 Factor 一致；旧`〔〕`不再识别。

0.8 新增`{…}`向量、`长`、`首`、`尾`、`单`、`接`、`滤`、`轮`、`挑`、`取`、`添`、`片`、`遍`、`映`、`码`、`字`、`节`、`串`、`截`、`拼`、`读`、`写`和`警`。快速排序 demo 由这些原语与递归用户词纯Yan实现。

## 运行

需要 Node.js 20 或更高版本。在本目录执行：

```bash
node yanstack.mjs demos/01_square.yan
node yanstack.mjs demos/02_grade.yan
node yanstack.mjs demos/03_fibonacci.yan
node yanstack.mjs demos/04_quotations.yan
node yanstack.mjs demos/05_longest_match.yan
node yanstack.mjs demos/06_quicksort.yan
node yanstack.mjs demos/07_dfs.yan
```

平方 demo 输出：

```text
49
25
```

最长匹配 demo 输出：

```text
3
2
1
1
```

快速排序 demo 输出：

```text
{}
{1}
{0 1 2 3 3 5 6 7 8 9}
{-9 -2 0 4 5}
```

评级 demo 输出：

```text
优秀
及格
不及格
```

斐波那契 demo 使用递归用户词，输出第 0 至 10 项：

```text
0
1
1
2
3
5
8
13
21
34
55
```

引文与组合子 demo 输出：

```text
49
真
假
4
25
```

深度优先搜索 demo 用嵌套向量表示二叉树，先序输出：

```text
1
2
4
5
3
6
1
2
3
```

## 测试

```bash
node --check yanstack.mjs
node --test "tests/*.test.mjs"
node tools/check-semantics.mjs
node tools/run-corpus.mjs
```

测试覆盖无空格词法、裸调用最长匹配、编译歧义与切分失败、硬词界、标点位置、中文数字、任意精度整数、栈操作、词典定义、递归、文本与符号比较别名、嵌套条件、引文、向量及组合子、取添片遍映、码点与 UTF-8、标准 I/O，也覆盖快速排序、深度优先搜索、语法错误、栈下溢、类型错误、组合子净效果与背景栈、CLI 退出码及无 traceback 的失败路径。

## 一致性契约与进度

- `contract/semantics.json`：版本、值类型、错误类别、CLI 契约与词法常量的机器可读清单；`node tools/check-semantics.mjs` 同时对照 SPEC 与实现。
- `corpus/cases/`：黄金语料，每例保存 stdout、stderr 与退出码；`node tools/run-corpus.mjs` 逐例比较。
- `tools/ast-snapshot.mjs`：与宿主无关的规范 AST 快照。
- `tools/diff-runner.mjs`：比较两个后端的退出码、stdout、stderr 与产物哈希。
- [PROGRESS.md](PROGRESS.md)：BOOTSTRAP.md 任务 ID 的交付与验证记录。

## 模块与库设计

[MODULES.md](MODULES.md) 给出 Factor 式词汇表、显式导出、封闭引入、限定调用、库包、宿主库和跨模块自举方案。其规范草案已固定为 [SPEC.md](SPEC.md) §11 并附 [examples/modules/](examples/modules/) 示例；解释器尚未实现这些语法（MD0 完成，MD1–MD5 待做）。

## 自举路线

[BOOTSTRAP.md](BOOTSTRAP.md) 给出 M0–M6 里程碑、任务 ID、依赖、验收门禁和三代编译不动点证明。当前 M0 与 M2 已完成并通过 G0、G2；仍未自举。

## Wasm 试点

`tools/wasm-cli.mjs` 把Yan源码编译为 i64 内存栈试点的 Wasm 并运行：

```bash
node tools/wasm-cli.mjs pilot/cases/square/source.yan
node tools/wasm-cli.mjs pilot/cases/square/source.yan --out /tmp/square.wasm
```

试点只支持整数、算术与比较、条件、用户词/递归，以及整数或直接字符串输出；不是完整Yan，产物带 `yanstack.program-pilot` 自定义段标注。Node 与 Wasm 的差分（命令在用例目录中执行，故后端路径需为绝对路径）：

```bash
node tools/diff-runner.mjs --cases pilot/cases \
  --right "{\"name\":\"wasm-pilot\",\"command\":[\"node\",\"$PWD/tools/wasm-cli.mjs\"]}"
```

## 文件

- `SPEC.md`：0.8 词法、最长匹配编译、空白、标点、引文、向量、组合子、栈语义、错误契约及旧版迁移表。
- `yanstack.mjs`：Node.js lexer、parser、解释器及 CLI。
- `demos/01_square.yan`：用户词定义、裸调用与复用。
- `demos/02_grade.yan`：分号分支、嵌套条件与字符串结果。
- `demos/03_fibonacci.yan`：递归计算并输出斐波那契数列前 11 项。
- `demos/04_quotations.yan`：Factor 式引文、`调`、`择`与`双`。
- `demos/05_longest_match.yan`：同前缀最长匹配与连续裸词切分。
- `demos/06_quicksort.yan`：纯Yan函数式快速排序，覆盖空表、单项、重复值与负数。
- `demos/07_dfs.yan`：嵌套向量二叉树的深度优先先序遍历，覆盖空树与偏斜树。
- `tests/yanstack.test.mjs`：内置 `node:test` 测试。
- `tests/contract.test.mjs`：语义清单、黄金语料与 AST 快照的一致性测试。
- `tests/wasm.test.mjs`：Wasm 模块编码器、函数符号分配与 i64 试点后端测试。
- `tests/wasm-quotations.test.mjs`：引文对象、函数表与 `调`、`择`、`双` 组合子测试。
- `tests/library.test.mjs`：纯Yan符号表与结构化诊断库测试。
- `tests/lexer.test.mjs`：纯Yan最小词法链路（码点 → 令牌 → 诊断）测试。
- `lib/symbols.yan`：语言内符号表（插入、查询、同前缀候选、确定遍历）。
- `lib/diagnostics.yan`：结构化诊断 `{类别 行 列 消息}` 的构造、访问与输出。
- `lib/lexer.yan`：最小词法链路；输入源码字符串，输出令牌向量或结构化诊断。
- `tests/fixtures/underflow.yan`：CLI 运行错误夹具。
- `tests/modules.test.mjs`：模块路径规范化、头部解析与依赖图测试。
- `core.mjs`：语言核心（lexer、parser、最长匹配编译、解释器与错误类型）。
- `yanstack.mjs`：CLI 入口，按单文件或模块图执行。
- `modules.mjs`：模块加载器与链接器（规范 ID、依赖去重、循环检测、初始化顺序、跨库链接）。
- `contract/semantics.json`：语义清单。
- `corpus/cases/`：黄金语料用例。
- `pilot/cases/`：Wasm 试点差分用例。
- `tools/`：清单校验、语料运行、AST 快照、Wasm 编码/符号分配/试点后端与 CLI。
- `editors/vscode/`：VS Code 扩展清单、语言配置与 TextMate 语法 `syntaxes/yan.tmLanguage.json`（高亮定义/原语/模块/字符串/数字/注释）。
- `PROGRESS.md`：自举与模块任务的进度记录。
- `RUNTIME.md`：Wasm 运行时值布局契约（16 字节标签单元、堆对象、内存分区）。

语言范围、标点细则与迁移方式见 `SPEC.md`。这是一份可运行的最小语言原型，不是自然语言编程系统。

## 自举编译器与发布

自写词法/语法/最长匹配编译器、Wasm 模板补丁生成器与 stdio CLI 已完成三代自举（M5）与无 Node 的 WASI 验证（M6）：

```bash
# 用参考后端构建 C1，C1(S) 得 C2，C2(S) 得 C3 并验证不动点（Node 仅作为构建宿主）
node tools/wasm-bootstrap.mjs

# 无 Node PATH 下用 wasmtime Python 绑定运行发布包 C1/C2/C3
release/yanstack-0.8/
python3 -m pip install wasmtime==51.0.0
PYTHONPATH=... sh release/yanstack-0.8/scripts/verify-wasi.sh
```

- 自举源：`tools/selfhost-hole.yan`（由 `tools/gen-selfhost-hole.mjs` 生成；bundle 中已支持自写编译器处理 `库/引入/公词/限定调用` 的单文件形式）。
- 参考后端：`tools/wasm-engine.mjs` 生成 Wasm 与模板；`tools/wasm-template.mjs` / `tools/wasm-large-template.mjs` 生成运行时模板。
- 运行器：`tools/wasi-run.py`（Python 3 + wasmtime Python 绑定，WASI preview1 `fd_read/fd_write` shim）。
- 报告：`reports/bootstrap-matrix.json`（33 例三代行为矩阵）、`reports/bootstrap-repro.json`（独立重复构建哈希）、`reports/clean-wasi.log`、`reports/bootstrap-failures.json`。
- 门禁：`CHANGE_GATES.md`。发布包由 `tools/build-release.mjs` 生成，含 `S.yan`、`wasm/C1.wasm`、`C2.wasm`、`C3.wasm`、`SHA256SUMS`、语料、源码快照和复现脚本。
- 已知未完成：MD5 要求的自写编译器内建 WASI 预开放项目根/真实多文件加载、依赖图/循环检测、别名与私有词隔离与同名词消歧尚未实现（当前仅支持唯一名词 bundle；真实模块示例通过 `tools/module-bundle.mjs` 的参考链接桥验证）。
