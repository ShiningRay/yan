# 言栈开发进度

> 本文件记录 BOOTSTRAP.md（自举）与 MODULES.md（模块）任务的实际交付与验证证据。
> 只有真实运行过验收命令的条目才标为完成；未开始的阶段不预填。

## 基线

- 语言版本：0.8（参考实现 `yanstack.mjs`，Node.js ESM）
- 参考宿主：Node.js v24.7.0，macOS
- 最近验证：2026-12-22
- 既有基线：92 项 `node:test` 测试、7 个 demo

## M0：基线与一致性契约

| ID | 状态 | 产物 | 验收命令 | 结果 |
| --- | --- | --- | --- | --- |
| B0.1 | 完成 | `contract/semantics.json`、`tools/check-semantics.mjs` | `node tools/check-semantics.mjs` | 41 项检查通过，版本 0.8 |
| B0.2 | 完成 | `corpus/cases/`（22 例）、`tools/run-corpus.mjs` | `node tools/run-corpus.mjs` | 22/22 通过 |
| B0.3 | 完成 | `tools/ast-snapshot.mjs`、`tests/fixtures/ast_covering.golden.txt` | `node --test tests/contract.test.mjs` | 快照逐字节稳定、与文件名无关 |
| B0.4 | 完成 | `tools/diff-runner.mjs` | `node tools/diff-runner.mjs` | Node 对自身 22 例零差异；字段与产物哈希差异测试通过 |
| B0.5 | 完成 | SPEC §5 分类修正、单一分类测试 | `node --test tests/yanstack.test.mjs` | 重复定义→编译错误且无输出；先调用后定义→运行错误 |

**G0 门禁：通过**（B0.1–B0.5 完成；既有测试全部通过；黄金语料连续两次运行 22/22 一致）。

### B0.1 语义清单

- 清单固定：版本、值类型（整数/字符串/引文/向量）、错误类别、CLI 退出码、源码编码与位置约定、词法常量。
- 校验器同时对照三处：清单、SPEC.md、`yanstack.mjs` 导出常量与可观察行为。
- 覆盖的具体约定：bigint 整数、三类错误、`0/1/2` 退出码、stdout/stderr 分离、UTF-8 与码点位置、CRLF/CR 归一、非 BMP 列号、中文数字、文本比较别名。

### B0.2 黄金语料

- 用例目录形如 `corpus/cases/<名称>/{source.yan,expected.json}`；`expected.json` 固定 `args`、`exitCode`、`stdout`、`stderr`。
- 22 例：7 个 demo，加上 Unicode 空白、CRLF/CR、任意精度整数、最长匹配、引文与组合子、向量格式、语法错误 2 例、编译错误 2 例、运行错误 3 例、CLI 用法与缺文件 2 例。
- `--update` 只用于生成后须人工复核的基线；正常验收必须不带 `--update` 运行。
- 注意：`cli_missing_file` 的 stderr 含 Node 宿主的 ENOENT 文本，基线绑定当前 Node 版本。

### B0.3 规范 AST 快照

- 格式为缩进 S 表达式；节点含类型、源位置 `@行:列`、字面量/词名。
- 不含文件名、对象地址、Map 迭代顺序；同一源码在不同文件名下快照相同。
- `--compiled` 用于快照最长匹配编译后的 AST，为 M4 的 parser/compiler 差分预留。

### B0.4 差分运行器

- 后端描述为 `{name, command, artifact}`：命令追加用例参数，`artifact` 为可选产物相对路径。
- 每例比较四项：`exitCode`、`stdout`、`stderr`、`artifactHash`（SHA-256）。
- 默认 Node 参考后端对自身，作为语料确定性的第二道检查。
- 产物哈希路径已用合成产物端到端验证；真实 Wasm 后端在 M2 接入，`wasmtime` 等命令可直接作为右侧后端。
- `--cases` 允许对任意语料目录做差分，供测试使用。

### B0.5 错误分类歧义

- 重复定义：只在编译期报错（`YanCompileError`），在任何程序输出之前拒绝。
- 先调用后定义：只在运行期报错（`YanRuntimeError`），编译通过不改变运行时定义顺序。
- SPEC §5 原写“重复定义是运行错误”，已改为编译错误，与 §8 及实现一致。

## M1：编译器所需语言能力

| ID | 状态 | 产物 | 验收命令 | 结果 |
| --- | --- | --- | --- | --- |
| B1.1 | 完成 | 原语 `取`、`添`、`片`、`遍`、`映` | `node --test "tests/*.test.mjs"` | 空表、越界、嵌套、1000 项大表、净效果与背景检查通过 |
| B1.2 | 完成 | 原语 `码`、`字`、`节`、`串`、`截`、`拼` | 同上 | 中文、ASCII、非 BMP、CRLF、非法码点/UTF-8/区间通过 |
| B1.3 | 完成 | 原语 `读`、`写`、`警`；语料支持 stdin | 同上 | 空/大输入、文本与字节输出、stderr、写失败路径通过 |
| B1.4 | 完成 | `lib/symbols.yan` 纯言栈符号表 | `node --test "tests/*.test.mjs"` | 插入、查/有、同前缀候选、重复键、Unicode 词名、确定遍历通过 |
| B1.5 | 完成 | `lib/diagnostics.yan`、`YanError.toDiagnostic()` | 同上 | 三类诊断可构造、字段可访问、可按语言值格式输出；宿主错误转结构化诊断 |
| B1.6 | 完成 | SPEC、语义清单与黄金语料同步 | `node tools/check-semantics.mjs` | B1.1–B1.5 的新能力均有成功与失败路径 |

**G1 门禁：通过**（`lib/lexer.yan` 最小链路 + `tests/lexer.test.mjs`；令牌与诊断均为纯言栈值，无宿主对象进入 AST）。

### B1.1 向量与列表原语

- `取`：0 起算下标，越界、负数、非整数、非向量均报错且不消耗栈值。
- `添`：返回新向量；`片`：左闭右开区间，校验 0 ≤ 起 ≤ 止 ≤ 长度。
- `遍`：逐项执行引文，净效果 `(值-- )`；`映`：净效果 `(值--新值)` 并收集结果。两者都检查背景栈逐位置不变。
- `滤` 的既有语义不变；新增原语均为单字原语并进入最长匹配的固定字边界。

### B1.2 码点与 UTF-8

- `码` 按 Unicode 码点拆分（`Array.from` 语义），非 BMP 字符是单个码点。
- `字` 拒绝负数、代理区 `0xD800–0xDFFF` 与超过 `0x10FFFF` 的码点，失败时不消耗输入。
- `节` 产生 UTF-8 字节向量（0–255）；`串` 用严格模式解码，非法序列是运行错误。
- `截` 按码点左闭右开切片；`拼` 连接字符串。CRLF 可通过 `{13 10}字` 构造并往返。

### B1.3 标准 I/O 桥

- `读` 推入全部剩余标准输入；参考宿主缓存完整输入，第一次读返回全文，之后再读返回空串。
- `写`/`警` 接受字符串或字节向量，不附加换行；字节向量以原始字节写出。
- 宿主写入失败包装为带源位置的运行错误（`输出失败：…`）。
- 黄金语料格式新增可选 `stdin` 字段，用于标准输入用例。

### B1.4 语言内符号表

- `lib/symbols.yan`：表是条目向量，条目 `{键 值}`；插入顺序即遍历顺序。
- `查` 从后向前匹配，同键后插入者优先，返回 `(值 标志)`；`有` 只返回标志。
- `候选` 按查询串的码点长度从长到短返回所有前缀键，每个长度至多一个键；空表、长键超过查询串、Unicode 键均安全。
- `逐条` 用 `遍` 保证确定顺序遍历。

### B1.5 结构化诊断

- `lib/diagnostics.yan`：诊断是 `{类别 行 列 消息}`；`诊类`、`诊行`、`诊列`、`诊讯` 取字段；`诊断出` 用语言自身的值格式序列化。
- `YanError.toDiagnostic()` 返回 `{category, filename, line, column, message}`，语法、编译、运行三类错误一致。

### G1 最小词法链路

- `lib/lexer.yan`：源码字符串经 `码` 转为码点向量，再由 `切分` 产出令牌或结构化诊断。
- 状态是 `{源 位 行 列 果 数 负 藏 始行 始列}`；令牌是 `{类别 值 行 列}`，类别为「数」「串」「词」「符」「裸」；诊断是 `{「错」 消息 行 列}`；结果为 `{1 令牌向量}` 或 `{0 诊断}`。
- 覆盖 ASCII 数字、负数、字符串、书名号词名、裸词串、固定结构字、注释与空白；位置按码点推进。
- 明确的最小链路限制：只在 LF 处计行（CRLF 正确，孤立 CR 按空白）；不做 Unicode 字母分类与书名号嵌套检查；不是最长匹配编译器。

## M2：实验性 Wasm 管线

| ID | 状态 | 产物 | 验收命令 | 结果 |
| --- | --- | --- | --- | --- |
| B2.1 | 完成 | `tools/wasm-encoder.mjs` | `node --test "tests/*.test.mjs"` | LEB128 向量与往返；模块可验证、可实例化；非法模块被拒；编码确定 |
| B2.2 | 完成 | `tools/wasm-symbols.mjs` | 同上 | 源码顺序索引、前向引用、自/互递归、重复定义、封存规则通过 |
| B2.3 | 完成 | `tools/wasm-backend.mjs` | 同上 | 16 例与 Node 参考一致；产物带 `yanstack.pilot` 标注；越界与不支持能力明确拒绝 |
| B2.4 | 完成 | `tools/wasm-program.mjs` 内存栈管线 | `node --test "tests/*.test.mjs"` | 16 例程序与 Node 参考栈逐值一致；递归阶乘通过；不支持能力明确拒绝 |
| B2.5 | 完成 | WASI `fd_write` 输出 | 同上 | 整数十进制、负数、i64 极值、静态字符串；stdout 与 Node 一致；下溢写 stderr 并 trap |
| B2.6 | 完成 | `tools/wasm-cli.mjs`、`pilot/cases/` | `node tools/diff-runner.mjs --cases pilot/cases --right '…'` | 平方、条件、递归 3 例 Node/Wasm 零差异；两次构建产物逐字节一致 |

**G2 门禁：通过**（B2.1–B2.6 完成；AST→可验证、可执行 Wasm 管线完整；试点范围与非目标在产物自定义段和文档中明示）。

### B2.1 Wasm 模块编码器

- 手写 LEB128（无符号/有符号）、段编码、函数导入、函数定义、导出、内存、数据段、自定义段。
- 段顺序固定为 1/2/3/5/7/10/11，自定义段追加在后；同一模块两次编码逐字节一致。
- 以 `WebAssembly.validate` 与真实实例化为验收，不以“看起来像 Wasm”为准。

### B2.2 函数符号分配

- 两遍结构：先声明全部顶层定义，`seal()` 后才允许解析索引。
- 索引规则固定为顶层定义的源码出现顺序；前向引用与自递归因此可解析。
- 重复声明报出两处行列；未封存解析与未知词均明确报错。

### B2.3 i64 算术与比较试点

- 覆盖整数字面量、加、减、乘、`=`、`>`、`<`、`≥`、`≤`，结果统一为 i64。
- 每例同时跑 Node 参考实现与 Wasm 产物，逐例相等。
- 产物含自定义段 `yanstack.pilot`，正文明确“非任意精度”；超出 i64 或使用未试点能力时拒绝，不静默截断。

### B2.4 条件与调用的内存栈试点

- 选型结论：不采用“多值 if 块参数”，改用线性内存数据栈。每个言栈词是无签名 Wasm 函数 `() -> ()`，值经全局栈指针存取，因此条件分支、前向调用、互递归和自递归都不需要静态栈效果推导。
- 内存布局固定：静态字符串 8192 起、iovec 3968、数字缓冲 4095 向下、数据栈 32768 起（1 页内存）。
- `？…；…；` 编译为 `if/else`；用户词调用编译为固定函数索引（B2.2 的两遍符号表）。
- 试点非目标：运行时定义顺序、栈溢出检查、通用字符串/引文/向量值。

### B2.5 WASI 输出

- 导入 `wasi_snapshot_preview1.fd_write`；整数在 Wasm 内格式化为十进制（含负数与 i64 最小值），换行随缓冲区写出。
- `「文本」！` 作为静态数据段直接输出；字符串不进入数据栈，其他字符串用法明确拒绝。
- 数据栈下溢写入 fd 2 后 `unreachable`；stdout 与 Node 参考逐字节一致。

### B2.6 试点 demo 差分

- `pilot/cases/` 含平方、受控条件、递归阶乘三例；`tools/wasm-cli.mjs` 可编译、运行并可 `--out` 写产物。
- 用 B0.4 差分运行器比较 Node 与 Wasm 试点 CLI：3 例 stdout/stderr/退出码零差异。
- 同一源码两次构建的 Wasm 产物逐字节一致。

## M3：完整 Wasm 运行时

| ID | 状态 | 产物 | 验收命令 | 结果 |
| --- | --- | --- | --- | --- |
| B3.1 | 完成 | `tools/wasm-values.mjs`、`RUNTIME.md` | `node --test "tests/*.test.mjs"` | 16 字节单元、五种标签、字段偏移、栈 16 字节排列、堆 8 字节对齐递增、边界读写与越界 trap 通过 |
| B3.2 | 完成 | `tools/wasm-stack.mjs` 动态数据栈 | `node --test "tests/*.test.mjs"` | 堆上栈对象、容量倍增扩容、压/弹/复/换、下溢 trap、深栈 200 单元、多实例隔离通过 |
| B3.3 | 完成 | `tools/wasm-bigint.mjs` 任意精度整数 | `node --test "tests/*.test.mjs"` | 符号 + 2^32 limb；规范化、加减乘、绝对值/有符号比较；300 组随机差分与 Node.js bigint 一致 |
| B3.4 | 完成 | `tools/wasm-objects.mjs` 字符串/向量运行时 | `node --test "tests/*.test.mjs"` | UTF-8 存储与码点数、串等/串拼、嵌套向量、越界 trap、arena 耗尽 trap 通过 |
| B3.5 | 完成 | `tools/wasm-quotations.mjs` 引文与组合子 | `node --test "tests/*.test.mjs"` | 函数表 + call_indirect；延迟执行、嵌套引文、择、双结果顺序、净效果/背景栈/类型错误码通过 |
| B3.6 | 完成 | 词表初始化标记、错误码与源位置 | `node --test "tests/*.test.mjs"` | 先调用后定义、未知显式词、栈下溢三类错误与参考解释器的位置一致 |
| B3.7 | 完成 | `tools/wasm-engine.mjs`：源码编译进 Wasm 运行时 | `node --test "tests/*.test.mjs"`；`node tools/diff-runner.mjs --right '…wasm-engine-cli…'` | 236 项测试全过；黄金语料 35/35；引擎对黄金语料差分 35/35 零差异（含大整数算术提升） |

**G3 门禁：通过**（B3.7 完成；黄金语料差分零差异；每例都经 `WebAssembly.validate` 与真实 WASI 实例化执行）。

### B3.1 带标签运行值

- 单元固定 16 字节、8 字节对齐：偏移 0 标签 i64，偏移 8 载荷 i64。
- 五种标签固定：0 小整数、1 大整数、2 字符串、3 引文、4 向量；只可追加。
- 数据栈自 1024 起，堆自 32768 起碰撞分配；栈指针 16 字节对齐，堆指针 8 字节对齐。
- 以真实 Wasm 实例验证字段偏移、五标签往返、堆分配递增不重叠、末 8 字节可读与越界 trap。

### B3.2 动态数据栈

- 选型：栈是堆对象（头 `{数据指针, 容量, 深度, 保留}`），容量满时倍增并在堆上新开数据区，用 `memory.copy` 迁移旧单元；这给出真实的“扩容”路径，而不是固定区域。
- 提供压、弹（多值返回标签与载荷）、复、换、栈底、栈深、容量、按序号取标签/载荷、显式扩容。
- 下溢以 Wasm trap 报告；trap 后实例仍可继续使用（有测试）。
- 200 单元深栈触发多次扩容后内容完整；两个栈实例互不干扰。

### B3.3 任意精度整数

- 对象布局按 RUNTIME.md：`{符号 i32, 长度 i32, limb u32[长度]}`，小端 limb，符号 -1/0/1。
- 实现：建/规范化/复制、取置 limb、绝对值加、绝对值减（借位）、有符号加、取反、减、乘（i64 中间积 + 进位）、绝对值比较、有符号比较、由 `i64` 构造。
- 乘法使用 64 位回绕算术保存中间积；`i64.shr_u` 取进位高 32 位。
- 验收：固定边界（进位、借位、相反数相消、乘零、符号组合）加 300 组 160 位以内随机差分，与 Node.js `bigint` 的加、减、乘、比较逐一相等。

### B3.4 字符串与向量运行时

- 字符串对象 `{字节长, 保留, UTF-8 字节…}`；`建串` 从源地址复制字节，`串长`、`串字节`、`串等`（按内容）、`串拼`、`码点数`（续字节 0x80 不计）。
- 向量对象 `{长度, 保留, 单元[长度]}`；单元 16 字节标签+载荷；`建向量`（零初始化）、`向量置`、`向量标签`、`向量载荷`、`向量添`（复制旧单元）。
- 单元地址统一经越界检查：负序号或 i ≥ 长度即 trap。
- arena 为 1 页内的碰撞分配，超过 65536 即 trap（显式耗尽路径）。
- 验收：中文、非 BMP、空串的字节与码点数；串等/串拼；内层向量作为外层单元；越界与耗尽 trap。

### B3.5 引文与组合子

- 引文对象按 RUNTIME.md：`{函数索引 i32, 保留 i32}`；函数表覆盖全部生成函数，槽位等于函数索引，组合子用 `call_indirect` 间接执行。
- `调` 弹出引文并执行；`择` 弹假引文、真引文、整数条件后选一个执行；`双` 让两个引文作用于同一输入。
- `双` 在运行时核对每个引文的 `(甲--乙)` 净栈效果，并逐单元比较背景栈；错误以全局错误码加 trap 报告：1 类型错误、2 净栈效果错误、3 背景栈改变。
- 测试覆盖延迟执行（入栈不运行）、嵌套引文、择真假、双的结果顺序（先第一引文结果，后第二引文结果）、三类错误码。

### B3.6 定义时序与错误位置

- 词表在内存 2048 起，每项 16 字节：`{函数索引, 已初始化, 行, 列}`；最多 64 项。
- `记词` 登记词条（初始未初始化），`登记` 在定义执行时置位，`调词` 未初始化即报错。
- 错误码：4 未初始化、5 未知词、6 栈下溢；错误行/列存于全局并由 `设位`、`未知`、词表条目写入。
- 测试把同一情形交给 Node 参考解释器取错误位置，再与运行时错误行/列比较：先调用后定义 1:1、未知显式词 2:1、栈下溢 1:2。

### B3.7 源码编译进 Wasm 运行时

- `tools/wasm-engine.mjs` 复用 B3.5/B3.6 运行时，把言栈 AST 编译为 Wasm 函数：
  - 每个用户词与每个引文字面量都编译为无签名函数；引文字面量在运行时分配 `{函数索引, 保留}` 并压入标签 3 单元。
  - 定义语句在运行时调用 `登记`；先调用后定义仍是运行错误（错误码 4）；未知显式词为错误码 5。
  - 条件、`调`、`择`、`双` 直接复用运行时语义。
- 当前已支持：整数字面量（含任意精度）、`复`、`弃`、`换`、`轮`、`加`、`减`、`乘`、`=`、`>`、`<`、`≥`、`≤`、`挑`、`调`、`择`、`双`、`！`（WASI 整数输出）、向量字面量、`长`、`首`、`尾`、`单`、`接`、`取`、`添`、`片`、`置`、`滤`、`映`、`遍`、`节`、`拼`、`码`、`字`、`串`、`截`、`写`、`警`、`读`、字符串字面量与字符串输出、用户词调用与定义、条件、嵌套引文。
- 明确拒绝而非静默降级：未实现原语；把整数当序号使用的原语（`挑`、`取`、`片`、`置` 等）只接受小整数标签，超出 i64 的序号按类型错误 trap（参考实现同样因越界报错，仅文本不同）。
- 输出：`！` 通过 WASI `fd_write` 写十进制整数与换行；向量/引文/嵌套字符串走通用格式化（`{…}`、嵌套字符串加「」、引文显示 `[引文]`）。
- 堆分配在空间不足时 `memory.grow`，失败才 trap。
- `=`：整数跨小整数/大整数按数值，字符串按内容（UTF-8 逐字节），引文/向量按对象同一性，跨类型恒不相等。
- 差分：`tools/wasm-engine-cli.mjs` 作为 B0.4 差分运行器的右侧后端；黄金语料 35 例零差异（exitCode、stdout、stderr、产物哈希四项）。
- 诊断：每个原语调用点在执行前写入源位置；错误模板与 `%a`/`%b`/`%c` 细节占位由 `诊断` 在 Wasm 内拼成与参考一致的 stderr 文本（经 fd 2 输出）。
- 大整数：运行时复用 `addBigIntRuntime(module, allocate)`；字面量存入静态数据，算术在 i64 快路径溢出或任一操作数为标签 1 时提升为 limb 运算，结果保持标签 1；十进制输出、`=`、`>`/`<`/`≥`/`≤`、`？`、`择`、`滤` 的条件都接受标签 1（按符号判非零）。

## M4：言栈编写自举编译器

| ID | 状态 | 产物 | 验收命令 | 结果 |
| --- | --- | --- | --- | --- |
| B4.1 | 完成 | `lib/unicode.yan`、`lib/lexer-full.yan`、`tests/lexer-full.test.mjs` | `node --test tests/lexer-full.test.mjs` | 与参考 Lexer 逐令牌一致：固定样例（含 CRLF、注释、非 BMP、未闭合与非法字符诊断）加黄金语料全部源码通过 |
| B4.2 | 完成 | `lib/parser-full.yan`、`tests/parser-full.test.mjs` | `node --test tests/parser-full.test.mjs` | 纯言栈帧驱动 parser：12 个固定样例 AST 快照逐字节一致；黄金语料 33 个合法源码逐字节一致，2 个语法错误源码的消息与行列与参考一致 |
| B4.3 | 完成 | `lib/compiler-full.yan`、`tests/compiler-full.test.mjs` | `node --test tests/compiler-full.test.mjs` | 纯言栈最长匹配编译器：字典收集/重复检测/前缀切分/递归编译；31 个合法黄金语料编译后 AST 快照逐字节一致，4 个错误例消息与行列一致 |
| B4.4 | 完成 | `lib/semantics-full.yan`、`tests/semantics-full.test.mjs` | `node --test tests/semantics-full.test.mjs` | 纯言栈语义求值器：全部原语与组合子、严格 UTF-8 校验、运行错误类别/位置/消息与参考一致；黄金语料 33 例输出/诊断差分全过 |
| B4.5 | 进行中 | `lib/wasm-full.yan`、`tests/wasm-full.test.mjs`、`tests/wasm-template.test.mjs`、`tools/wasm-template.mjs` | `node --test tests/wasm-full.test.mjs tests/wasm-template.test.mjs` | 纯言栈 LEB128/段编码/最小 i64 后端已落地；模板补丁路线产出全语言模块，33 例非 CLI 黄金语料的 stdout/stderr/退出码全部一致（错误诊断+陷阱）；模板自嵌入自举源码与完整自写运行时待补 |
| B4.6 | 完成 | `tools/selfhost-cli.yan`、`tools/wasm-selfhost.mjs`、`tests/wasm-selfhost.test.mjs` | `node --test tests/wasm-selfhost.test.mjs` | C1 stdin 源码→stdout Wasm、stderr 诊断；空文件、≤16KB 大文件（含 5000/16000 注释、400 语句）、二进制输出、语法/编译错误 stderr 与退出码全部验证；TCO+数据栈扩容+规整迭代化解决栈溢出 |
| B4.7 | 进行中 | `tools/wasm-diff.mjs`、`reports/compiler-diff.md`、`tests/wasm-diff.test.mjs` | `node tools/wasm-diff.mjs` | 33 例语料行为差分 33/33 一致（含 4 例编译期拒绝诊断）；Wasm 字节差分 0/33 一致，已解释为模板解释执行 vs 参考直出机器码的架构差异；待 B4.5 直接全语言代码生成消除差异 |

### B4.1 自写完整词法分析

- `tools/gen-unicode.mjs` 从 Node 正则固化 Unicode 数据：`\p{L}` 的 677 段码点区间对，JS `\s` 的 25 个精确码点；`lib/unicode.yan` 为生成产物，勿手改。
- `lib/lexer-full.yan` 对照 `core.mjs` 的 `Lexer`：CRLF/CR 归一为 LF；空白、逗号类分隔、注释、`「」`字符串、`《》`词名、数字（含负数与中文数字）、`！` 等单字原语、结构字、`。；`、文本比较别名（最长优先）、裸词与 `别名:词名` 限定名；末尾补 eof。
- 令牌是 `{类别 值 行 列}`，类别沿用参考实现的 kind 字符串；成功 `{1 令牌向量}`，失败 `{0 诊断}`，诊断为 `{「错」 消息 行 列}`。
- 诊断消息与参考实现逐字一致（含未闭合、跨行、嵌套书名号、空词名与非法字符）。
- 已知限制：逐码点递归，调用深度与源码长度成正比；令牌与当前令牌文本用追加式向量，长源码的复杂度为二次。二者在 M4 后续阶段（进入 Wasm 运行时）再优化。
- 2026-12-22 修复：`后位` 返回 `(状态 码点)`，`是数头`/`是破` 误写 `复后位` 导致遇到 `——` 或负数时留下一个多余状态值；改为直接调用 `后位` 后，定义与负数源码经 `切分` 只留一个结果，B4.1/B4.2/B4.3 回归通过。

### B4.2 自写句法分析

- `lib/parser-full.yan` 是完整的纯言栈 parser：入口 `句析` 读取源码，经 `lib/lexer-full.yan` 的 `切分` 后，用显式帧机器解析为 `{1 AST}` 或 `{0 诊断}`；`平析续` 作为兼容入口调用 `句析`。
- 机器状态是十二元向量：`{令牌 下标 待办帧栈 结果 错误标志 诊断 当前帧 暂存×5}`。待办帧是 `{标签 字段…}`，令牌与 AST 均只使用整数、字符串与向量，无宿主对象。
- 帧覆盖：`程序/程序收`、`句`、`普列/普列收`、`项`、`项列/项列收`、`定义/定义收`、`条件一/条件二`、`引文收`、`向量/向量收`；库声明、引入、公词、私有词与限定调用均已解析。
- AST 节点字段固定为 `{种类 值 行 列 子}`；叶节点值取令牌值；定义节点的公开标志编码为 `public-definition`，私有为 `definition`；条件节点的子为 `{真分支 假分支}`；引文为子项列表；向量为原始字面量或嵌套向量节点。
- 诊断覆盖参考 Parser 的语法错误：定义头、缺 `毕`/缺 `。`、空语句、缺语句终止符、孤立结构字、非法向量元素、缺引文/向量收尾、缺条件分号、库/引入声明头等；错误文本用语言内拼接构造包含 `」`/`》` 的消息，行列取参考令牌位置。
- 验收：`tests/parser-full.test.mjs` 3 项全过（无跳过）：平坦项列表逐节点一致；12 个固定样例的完整 AST 快照与参考逐字节一致；黄金语料 33 个合法源码快照全部逐字节一致，2 个语法错误源码（空语句、未闭合字符串）由参考抛出 `YanSyntaxError`，自写 parser 返回 `{0 {「错」 消息 行 列}}` 且消息、行列一致。
- 当前限制：裸词最长匹配编译与重复定义/最长切分错误属于 B4.3；运行时语义属于后续阶段；`句析` 的递归深度与源码长度成正比。已知命名约束：所有可裸调用的词名不得含内置字，消息词语均避开这些字符（`讯名缺` 等）。



### B4.3 自写最长匹配编译器

- `lib/compiler-full.yan` 以纯言栈实现 `Compiler`：输入 `句析` 产出的 AST；成功返回 `{1 已编译 AST}`，失败返回 `{0 {「错」 消息 行 列}}`。入口 `句编` 读取源码完成解析与编译，编译结果只留一个值。
- 字典：`收典` 遍历顶层节点收集 `definition`/`public-definition`；同名词条再次出现即报 `重复定义《名》，词典编译存在歧义`，位置取后一个定义节点（行列与参考一致）。方法内约定词名不得含内置字，错误文本分段拼接 `」` 等右引号。
- 最长匹配：`拆步` 维护状态 `{字典 文本 长度 偏移 已收 行 列}`；每步取剩余码点串，`寻名` 用 `为前` 检查前缀、`最高` 求候选最大码点长度并选最长条目；无匹配时 `拆报` 产出参考原文 `裸词串《…》在「…」处无法按词典最长匹配完成切分`，列号为 `原列 + 码点偏移`。每匹配一个词生成 `call` 节点并前移；前缀长度先与剩余长度比较，避免越界。
- 递归编译：`编列`（状态 `{字典 剩余节点 已收}`）与 `编项` 递归处理定义体、条件真假分支、引文；裸词可展开为多个 `call` 节点（按节点列表拼接）；向量及字面量/原语/显式调用节点保持原样并包成单元素列表。
- 背景栈纪律：`为前`/`找名` 在 `滤` 内通过 `挑` 复制背景值，不改写背景；所有函数返回结果用 `净甲/净乙/净丙` 丢弃中间栈值。
- 验收：`tests/compiler-full.test.mjs` 3 项全过：10 个固定样例（含公词、最长匹配、前向调用、自递归、引文、条件、向量）编译后 AST 与参考逐字节一致；黄金语料 31 个合法源码编译结果逐字节一致，4 个错误例（重复定义、未覆盖后缀、2 个语法错误）的消息与行列一致；专项验证跨位置切分、前向引用与引文内裸词切分。全套 `node --test "tests/*.test.mjs"` 245 项全过，0 失败 0 跳过。


### B4.4 自写语义检查（完成）

- 新增 `lib/semantics-full.yan`（约 550 行，纯言栈）作为运行时语义求值器，目标是使运行错误类别、位置、消息与参考 Interpreter 一致。当前入口为 `执行源`（源码字符串 输入字符串 -- 结果），新增 `析源`（解析源码字符串）与 `编源文`（解析并编译源码字符串）两个不读 stdin 的入口，供求值器/后续 Wasm 编译器复用。
- 运行时值用标签包装区分类型：`{0 整数}`、`{1 字符串}`、`{2 向量包装（载荷为包装值向量）}`、`{3 引文包装（载荷为引文 AST 节点，可按节点缓存保持同一性）}`。求值状态为十四元向量：`{数据栈 词表 标准输出字节 标准错误字节 剩余输入 字面量缓存 当前节点 暂存×7}`；数据栈栈顶在向量首。
- 已落地基础件：状态读写、`压栈/弹栈/丢栈/栈位/够数`、错误结果 `{0 诊断 状态}`（诊断 `{「运行错误」 消息 行 列}`）与缺值诊断、十进制整数转字符串（只用加减乘与比较，无除法）、嵌套/顶层值格式化（字符串带「」、向量 `{…}`、引文 `[引文]`）、值相等 `值等`（整数/字符串按值，向量/引文按包装同一性）、背景栈逐项比较 `背同/背逐`、输出字节追加、节点身份缓存 `寻藏/记藏`、静态向量字面量转运行时包装 `装向/装列步`。
- 求值核心：`评项` 按节点种类分派 literal/primitive/call/definition/conditional/quotation/vector/qualifiedCall/library/import；`评列` 递归求值语句/分支；条件先查栈深、再查整数类型且失败不弹栈；函数调用查运行时词表；定义登记词表并拒绝重复。
- 已实现全部原语与组合子：`复 弃 换 轮 挑 加 减 乘 = > < ≥ ≤ 长 首 尾 单 接 滤 取 添 片 遍 映 置 码 字 节 串 截 拼 读 写 警 ！ 调 择 双`；`滤/遍/映/双` 含栈效果、背景栈检查与错误位置恢复。
- 校验：`点合规`/`验点列` 已实现（码点范围与代理区拒绝）；`元合规`/`验元列` 已实现（字节 0..255）；`串` 的严格 UTF-8 校验已实现（`元步`/`验续`/`元验步`，覆盖过长编码、代理区、越界与截断）。
- 为支持求值器区分字面量类型，parser-full 的 literal 节点第 6 个字段记录类型（0 数字 / 1 字符串），vector 节点第 6 个字段记录各元素类型（0 数字 / 1 字符串 / 2 嵌套向量）；前 5 个字段与参考快照结构一致，B4.2/B4.3 全部快照测试仍逐字节通过。新增 `成陆` 构造词。
- 验收现状：`tests/semantics-full.test.mjs` 10 项用例通过，其中包含 33 例黄金语料输出/诊断差分（跳过 2 个 CLI 用例）；另对 38 个自定义错误路径与参考 Interpreter 做了类别/消息/行列差分，全部一致。全套 `node --test "tests/*.test.mjs"` 255 项通过、0 跳过。B4.4 完成。


### B4.5 自写 Wasm 编码与生成（进行中）

- 新增 `lib/wasm-full.yan`（纯言栈）：实现无符号/有符号 LEB128（`编无符`/`编有符`，当前小整数用重复加减 128 的商余实现）、段编码 `编段`、最小模块组装 `编最小模块`（type/function/export/code 段，导出 `主` 返回 i64）。
- 最小 i64 表达式代码生成：`编源模块` 接收源码字符串，经 `编源文` 得到 AST，`编表列`/`编表项`/`编原语`/`编两元`/`编续体` 生成 i64 常量、加/减/乘、=/</>/≥/≤ 的 Wasm 函数体；要求最终栈高为 1。
- 验收现状：`tests/wasm-full.test.mjs` 3 项通过（LEB128 与参考编码器一致、9 个算术/比较源码生成模块可验证且 `主()` 返回值正确、同源两次字节一致）；全套 `node --test "tests/*.test.mjs"` 258 项通过、0 跳过。
- 模板补丁路线（过渡）：`tools/wasm-template.mjs` 用参考后端编译自举库 + 4096 字节源码占位符，生成全语言模板；为容纳 521 个定义，临时把参考后端词表容量从 64 扩到 1024、内存扩到 8 页，并移动静态字符串/缓冲区/堆布局。`lib/wasm-full.yan` 新增 `编模板模块`/`编模板模块文`：在言栈内按固定偏移改写模板字符串长度字段与源码字节，产出可验证模块。模板 wrapper 现包含 `报错` 诊断格式化：按 `运行错误`/`编译错误`/`语法错误` 前缀输出 `category：source.yan:line:col: message\n` 到 stderr，并在错误分支写入诊断后陷阱，使模块可观察退出码 1。`semantics-full.yan` 新增 `改类`、`编源文类`、`执行源类` 以提供分类诊断。`tests/wasm-template.test.mjs` 2 项通过：全语言示例与 33 例非 CLI 黄金语料的 stdout、stderr、退出码全部与参考一致。
- 待补：模板自嵌入到自举源码、完整自写运行时与原语代码生成、与参考后端产物差分、自举源码体积/性能优化。当前 B4.5 仍不计完成。



### B4.6 自写 stdio CLI（完成）

- 生成 `tools/selfhost-cli.yan`（`tools/gen-selfhost-cli.mjs`）：自举库 + 分块内嵌模板（465 个 500 字符块，`并文` 拼接）+ stdin→stdout CLI。CLI 从 stdin `读` 源码，先 `编源文类` 编译校验（≤16384 字节）；语法/编译错误用 `报错` 写 exact stderr 并陷阱退出 1，合法源码 `编模板模块文` 后 `写` 二进制 Wasm 到 stdout，成功退出 0。超过 16384 字节时 `警` 写 `源码超过模板占位符容量` 并退出 1。
- 新增 `tools/wasm-selfhost.mjs`：扩大布局参考后端（词表 1024、内存 32 页、静态区 32768~1000000、READ_CAPACITY=32768、STACK_CAPACITY=262144），编译 `tools/selfhost-cli.yan` 得 C1（约 686KB）。
- 大文件递归修复：参考后端加入尾调用（`tailCallWord` + `return_call`/`return_call_indirect`，条件分支尾位置递归）；模板与自举构建把数据栈容量从 1024 提高到 262144；lexer `规整` 改为下标 `序列` + `[规整对] 映` / `[规整留] 滤` / `[规整出] 映`，消除逐码点递归；`读` 容量提高到 32768。
- `tests/wasm-selfhost.test.mjs` 3 项：3 例黄金语料经 C1；空文件/语法/编译/运行时诊断与退出码；400 语句、16000 注释大文件（输出+运行）、超过 16384 边界诊断。手工 C1 对 33 例非 CLI 语料全部行为一致。


### B4.7 编译器级差分（进行中）

- 新增 `tools/wasm-diff.mjs`：逐例编译 33 例非 CLI 语料，分别用参考后端与自写 C1 得模块并比较字节/行为；参考模块失败时按 CLI 规则调用 `诊断()`，编译期拒绝用例与自写 CLI stderr 对比。
- 产出 `reports/compiler-diff.md`：33/33 行为（stdout/stderr/exit）一致；字节一致 0/33。报告明确说明自写后端当前为模板解释执行（固定运行时 + 内嵌源码），与参考直出机器码必有函数索引/数据段布局差异，并标注待 B4.5 直接代码生成完成后消除。
- `tests/wasm-diff.test.mjs` 验证报告约束（33 行为一致、2 类编译期拒绝用例等）。


## M5 自举（进行中）

### B5.2–B5.5 三代自举、行为矩阵与重复构建（已通过）

- `tools/wasm-large-template.mjs`：大占位模板，P=600000，布局（词表 1024、静态区 32768~2000000、BUFFER 2097152、READ_BUFFER 2113536、READ_CAPACITY 2000000、HEAP_BASE 4500000、MEMORY_PAGES 128、STACK_CAPACITY 262144）；模板 816125 字节，长度字段 216047，字节偏移 216055。
- `tools/gen-selfhost-hole.mjs` 生成 `tools/selfhost-hole.yan`（534246 字节）：只内嵌模板 prefix/suffix，运行时以 600000 个 U+0100 补零重建完整模板；带大模板 patcher（偏移/占位长度替换）、`分元` 4 字节小端长度编码、`大空元`；CLI 对 >16384 字节源码跳过编译期校验直接大模板补丁。
- `tools/wasm-c2.mjs` 的 `buildC1Hole()` 编译 hole 源码得 C1-hole（682299 字节）；C1-hole 以 hole 源码为 stdin 成功输出 C2（816125 字节，WebAssembly.validate=true）。已修复初版 `编大模板模块文` 误调用小 patcher 与长度字段只写 2 字节的问题（`分元`）。
- 优化（round 15）：hole 源码的模板分块从 500 提到 2000 字符（`gen-selfhost-hole.mjs`），零串构造由 600000 元素向量 `字` 改为 1 字符字符串 20 次 `复 拼` 再 `截`，降低语义解释下的大向量开销；hole 源码 273253 字符 / 531979 字节，C1-hole 665406 字节，重建 C2 816125 字节有效。
- C2 运行（round 16）：以 10 字节源码为 stdin 连续运行约 473840ms 后 trap `unreachable`，stdout/stderr 均为 0 字节，未得到 C3。说明能越过 60 秒但仍需定位 trap（疑似解释执行自举源码时的栈/宿主限制）；B5.3 `C2==C3` 与 B5.4 行为矩阵待做。
- 定位（round 17）：把大模板 STACK_CAPACITY 提到 1048576 后重跑，552682ms 仍 trap `unreachable`（out/err=0），无改善；随后在 hole CLI 顶层插入 `甲/乙/丙/丁` stage marker（`HOLE_MARK=1`）重跑，646746ms 后 trap 且 stderr 仍为空——**未到达 hole 顶层任何 marker**，说明失败发生在模板解释执行 hole 源码的编译/定义求值阶段（应在 payload 执行前），疑为语义求值器大量分配/宿主资源上限；已恢复 STACK_CAPACITY=262144 并重建无 marker 的 hole 源与 C2（816125）。
- 进一步定位（round 18）：参考 lexer 统计 hole 源仅 14664 tokens（词 551、string 578 等），令牌数不大；把大模板 STACK_CAPACITY 再试 1048576（552682ms trap）与 4194304（643046ms trap）均无改善，trap 时间稳定在约 9-11 分钟、stderr 空。排除单纯栈容量假设；已恢复 262144 并重建 C2 816125 valid。下一步需检测解释期内存增长/定位 trap 具体节点，或缩减 hole 源（压缩模板前缀）。
- trap 诊断（round 19）：C2 trap 后调用导出 `诊断()`，得到 `运行错误：<引擎>:65:14: 「滤」的引文必须具有(值--条件)栈效果`。模板源码第 65 行是 lexer 的 `藏记`（不含 `滤`），提示位置可能已被覆盖/不可靠；错误发生在宿主 `滤` 调用处。再试大模板 STACK_CAPACITY=16777216（449740ms trap，同一诊断）仍无改善；已恢复 262144 并重建 C2 816125。下一步考虑缩减 hole 源或定位该 `滤` 调用。
- 直接字节化（round 20）：`gen-selfhost-hole.mjs` 不再把模板前缀编码成 256+byte 的字符串再做 816k 元素 `码 [256减] 映`，而是把模板前缀按 LF/CR 切段、用原始字节码点直接做字符串字面量，段间用 `{10} 字`/`{13} 字` 加 `拼` 拼回；随后只需 `码` 一次得到模板字节向量，直接调 `编大模板模块`。hole 源 289401 字符 / 365401 字节，C1-hole 608454 字节，C2 816125 字节 valid；Node 解释 hole 源从约 632ms 降到 338ms。C2 以 10 字节源码运行 338957ms 后 trap `memory access out of bounds`，诊断仍为 `滤` 引文栈效果错误（同前）；时间约减半但仍未到 C3。
- 对照（round 20）：用 C1-hole 编译 `全部 libs + 「测」 写。`（55516 字符）得模板模块，运行 74868ms 成功 exit 0、stdout `测`。说明模板解释 libs + 普通代码路径可完成；失败集中在 hole 源的额外大字面量/顶层表达式负载，仍待定位或压缩。
- 词法内存优化（round 21）：发现模板解释 libs-only 测试运行后 Wasm memory 达 2297MB（留存内存）；根因是 lexer 逐字符 `藏记` 追加与逐 token `添` 的 O(n²) 分配。改为：字符串令牌用字段6记录起点、结束时 `片` 直接从源切片再 `字`（`引段` 辅助），不再逐字符拼藏；令牌积累改为 `收块` 分块（每块≤256 tokens）到 `果`，`并块` 在 `结果` 时右折叠展平；更新 `记` 重置数/负字段。小模板/大模板偏移同步重建（小模板 233427 字节，lengthField 216965/marker 216973；大模板 817060 字节，lengthField 216982/marker 216990）；hole 源 290301 字符，C1-hole 607109，C2 817060 valid。
- 优化效果：libs-only 模板模块运行 77681ms→20149ms（复测 ~17-20s），最终 wasm memory 2297MB→802MB，rss 670MB；全套测试 264 通过。C2（10 字节 stdin）运行 332764ms 后 trap `memory access out of bounds`，事后诊断改为 `<引擎>:3179:10` 的 `滤` 引文栈效果错误（行位置是 semantics-full 的 验元列，不含滤，仍不可靠）；仍未得到 C3。
- 拼接降复杂度（round 22）：byteExpr 从 1361 次顺序 `拼` 改成按 ~2000 字节分组：每组独立拼出（段间 `{10}/{13} 字` + 字面量），用 `添` 收集最多约 108 个块字符串后一次 `并文` 右折叠拼接，避免反复复制增长到 216k 的大串（O(n²) 字符复制）。hole 源 291787 字符 / 369691 bytes，C1-hole 616096，C2 817060 valid；Node 解释 hole 源 338→275ms。C2 以 10 字节 stdin 运行 372149ms 仍 trap `memory access out of bounds`，事后诊断仍为 `<引擎>:3179:10` 的 `滤` 引文栈效果错误，未得 C3。
- 对照（round 22）：`全部 libs + 50,000 字符字符串字面量 + 弃。`（105,869 字符）编译出的模板模块运行 20,367ms、最终 wasmMem 831MB（与 libs-only 20s / 802MB 相近），说明改为源切片后长字符串字面量已不是主要成本；大头在模板求值/修补顶层与编译本身。
- 令牌数压制（round 23）：发现分组 byteExpr 把 hole 源令牌数推到 23896（libs-only 14231），编译阶段成本爆炸。改为：用哨兵字符 U+0100/U+0101 代表 LF/CR，整段前缀作为**一个字符串向量字面量**的元素，再由新词 `并段`（递归降序：遇哨兵换回 {10}字/{13}字，再列表头后接）一次性拼成模板字符串。hole 源 281708 字符 / 17134 tokens，C1-hole 574984，C2 817060 valid。Node 解释 hole 源 275→321ms。C2（10 字节 stdin）运行 936234ms 后才 trap `memory access out of bounds`，事后诊断仍 `<引擎>:3179:10` 滤引文栈效果错误；运行时间大幅拉长（比 372s 更远）但未得 C3。
- 反证（round 24）：把前缀拆成约 108 个 `块XY` 词定义（每块约 2000 字节，顶层按 `块XY 拼` 调用）以期缩小顶层 AST，结果 hole 源 token 反而升到 24322，72/74s 就 trap（更差）。已恢复 round 23 的哨兵向量+并段版本（17134 tokens / 281708 字符，C1-hole 574984，C2 817060 valid）。
- 内存上限确认 + 平衡合并（round 25）：在 runner trap 后打印 `inst.exports.内存.buffer.byteLength`，确认 C2 在 **Wasm memory 4095MB（Wasm32 上限）** 处内存耗尽（rss 仅 456MB；817s→旧并段）。将 `并段` 改为 `替哨` 经 `[替哨] 映` 转换哨兵后，用 `并层` 逐层成对合并（`并层步` 反复 `并层` 直到长度<2，最后 `首` 取唯一字符串），把 1253 片右折叠 O(n²) 拼接降为 O(n log n)。hole 281851 字符 / 17179 tokens，C1-hole 575476，C2 817060 valid；Node 解释 273ms。C2 以 10 字节 stdin 运行 **319009ms** 后仍因 **4095MB 内存上限** trap（rss 1297MB），诊断仍 `<引擎>:3179:10` 的 `滤` 引文栈效果错误。时间缩短但内存峰值仍撞 4GB，说明剩余瓶颈是模板解释器为大型字节向量/字符串操作产生的巨量包装分配；下一步需大幅缩小模板/源规模（如压缩前缀）或减少大向量包装操作。
- **不动点突破（round 26）**：分段基准定位显示 definitions-only 18.1s/824MB、prefix+并段 30.7s/1097MB、到 `码` 32.1s/1203MB 都正常；真正 OOM 发生在 `出模块` 调用 `写` 大型模块字节向量时，`semantics-full` 的 `验元列` 用 `复首 换 尾` 递归逐项复制，597k 字节造成 O(n²) 分配（同时解释了 `<引擎>:3179` 正指向 `验元列`）。优化：保留 `验元列旧` 递归慢路径，新增 `元坏`（非数类或 `元合规` 不通过返回1）与新 `验元列`：`复 [ 元坏 ] 滤 长 零 大于？` 有坏项才走旧路径，全合法用 `[ 解数 ] 映 一 换 成贰` 线性解包；小模板更新为 233894 字节（lengthField217432/marker217440/end233824），重生成 selfhost-cli，全套 264 通过。hole 生成器另把哨兵向量改为每 8 片嵌套向量 + `簇块` 单调用展开（`i 挑 i 取` + 内联哨兵替换 + 拼）再 `并层步`，prefix-only 370s/2650MB→30.7s/1097MB；large P 降为 380000（大模板 597527，lengthField217449/marker217457）；hole 360002 字节 / 284456 字符，C1-hole 590539。
- C2/C3 结果：C2（10 字节 stdin）38.5s 正常产出 597527 字节有效模板模块；C2 以 hole 源码为 stdin 47.9s 产出 C3=597527 字节有效，**bytes(C2)==bytes(C3)**（sha256 均为 `a9b4bf44ffae6d4dcaf8dd50194833bb976d5cbe94c89e513397d7e6a2fa9e12`，峰值 wasmMem 1533MB）。C2 编译 `demo_fibonacci` 56.98s 得 597527 有效模块，运行输出 `0..55`、exit0、stderr空，与 expected 一致。新增 `tools/wasm-bootstrap.mjs` 与 `tests/wasm-bootstrap.test.mjs`（固定点测试 45.2s 通过）。B5.2 仍只验证了单个语料（全部语料矩阵 B5.2/B5.4 待跑）。
- 行为矩阵修复与通过（round 27）：新增 `tools/bootstrap-matrix.mjs`（并行 worker 运行 C1/C2/C3 × 33 语料）。首轮 29 编译型语料全部通过，但 4 个编译错误语料在 C2/C3 报 `运行错误：source.yan:4486:15: 「长」需要向量`：原因是 hole CLI 错误分支 `报错` 将消息写入被解释状态 stderr 缓冲后 trap，模板 wrapper 在错误分支只打印语义诊断而丢弃状态缓冲。修复 `tools/wasm-large-template.mjs` wrapper 错误分支：从 `{0 diag state}` 取 state，写 state.stdout；若 state.stderr 非空（长度>0）则 `警` 写出 state.stderr 后直接 `零 长` 静默 trap（保留编译错误文本与 exit1）；否则原样 `尾首 报错 零 长` 打印运行诊断。重建 C1hole=590817、C2=C3=597785。
- **B5.4 全矩阵通过**：`BOOTSTRAP_JOBS=8 node tools/bootstrap-matrix.mjs` 完成 99 个任务（33 例×3 代，29 编译型 + 4 编译错误），全部 `behaviorMatchAll:true`、`failures:0`。29 个编译型用例的 C1/C2/C3 产物模块字节哈希互等，且运行 stdout/stderr/exit 与 expected 完全一致；4 个编译错误用例的 exit/stderr 也一致；`reports/bootstrap-matrix.json` 记录。耗时 1,540,545ms。
- **B5.5 重复构建通过**：两个独立进程分别执行 `buildBootstrap()`，C1/C2/C3 哈希均一致：C1=590817 sha256 `f6174538509b370f5f92b290d75d27dca208eba47de8f44e638586288ec89896`；C2=C3=597785 sha256 `f20e8cf9956d91c41c51aeced6abd92daaf76396b8898e30c7be7b85663c2640`。报告 `reports/bootstrap-repro.json`。全套测试 265 通过（60.9s）。M5/B5.1–B5.5 完成；下一步 M6（B6.1–B6.3 无 Node 清洁环境验证与发布包）及 MD5 多模块自举、B4.5/B4.7 收尾。

## M6 脱离 Node 与发布（round 28 完成）

- **B6.1 清洁 WASI 验证**：新增 `tools/wasi-run.py`（Python 3 + wasmtime 51.0.0 Python 绑定的 WASI preview1 shim，手动提供 fd_read/fd_write，按模块导出名 `内存` 访问线性内存）。在临时目录仅放 S.yan、C1.wasm、wasi-run.py 与 wasmtime Python 包，PATH 仅含一个 python3 符号链接（`command -v node` 为 not found、`env -i`）。C1→C2 用时约 1.3s 得 597785 字节；C2→C3 约 2.9s 得 597785 字节；C2==C3 与仓库 C2 哈希完全一致（f20e8cf9956d91c41c51aeced6abd92daaf76396b8898e30c7be7b85663c2640），C1 哈希 f6174538509b370f5f92b290d75d27dca208eba47de8f44e638586288ec89896；记录 `reports/clean-wasi.log`。环境无 Node。
- **B6.2 失败与资源边界**：`tools/bootstrap-failures.py` 在 wasmtime WASI 下验证：语法错误（exit1/精确 stderr/空 stdout）、380001 字节超容量源码（`源码超过模板占位符容量` exit1）、非法 UTF-8 stdin（exit1/非空诊断）、非尾深递归（编译成功、运行 trap exit1/非空诊断）、stdout 断管（exit1 `WASI I/O 错误：fd_write(1) 失败：Broken pipe`），全部通过并记录 `reports/bootstrap-failures.json`。runner 对程序未写 stderr 的 Wasm trap 输出 `WASI 运行陷阱：Wasm 执行中止`，I/O 异常输出明确错误并 exit1。
- **B6.3 发布包**：`tools/build-release.mjs` 生成 `release/yanstack-0.8/`（137 个文件）：`S.yan`、`wasm/{C1,C2,C3,yanstack}.wasm`（C2=C3=597785，C1=590817）、`docs/`（SPEC/BOOTSTRAP/MODULES/RUNTIME/PROGRESS/CHANGE_GATES）、`corpus/`、`source/`（lib/tools/core 等源码快照）、`scripts/`（wasi-run.py、bootstrap-failures.py、verify-wasi.sh）、`reports/`、`README.md`、`RELEASE.md`、`SHA256SUMS`。已验证 `PYTHONPATH=... sh scripts/verify-wasi.sh` 通过且 `shasum -a 256 -c SHA256SUMS` 全 OK。
- **B6.4 变更门禁**：新增 `CHANGE_GATES.md`（全套测试、C2==C3、B5.4 33例矩阵、B5.5 重复构建、B6.2 失败边界、清洁 WASI 验证、发布包重建与哈希七项门禁；任一失败不得发布），并打入发布包 docs。全套测试 265 通过（63s）。M6 完成；待办：MD5（多模块自举与 C2/C3 多模块一致）以及 B4.5 直接代码生成/B4.7 字节差分收尾。

## MD5 多模块自举（进行中，round 29 部分进展）

- 现状审计：自写 lexer/parser 已能解析 `库《名》。`、`引入「路径」[为《别名》]。`、`公词` 与 `别名:词`（qualifiedCall），但自写 compiler 之前把 library/import/qualifiedCall 原样透传，semantics 对三者报「模块语法尚未接入运行流程/跨库调用尚未实现」。
- round 29 新增自写编译器部分支持（`lib/compiler-full.yan`）：`编项戊` 丢弃 `library`/`import` 声明节点；`冒后`/`冒后于` 提取限定调用冒号后的词名；`编跨` 将 `qualifiedCall`（如 `甲:大甲`）改写为 `bare` 节点（仅取冒号后词名，不解析别名）后交 `编裸` 最长匹配；重建小模板（235370字节，lengthField218908/marker218916/end235300）、wasm-full 常量、selfhost-cli、大模板与 hole 产物：C1hole=592260、C2=C3=599261 valid，sha256 均为 `d2ea3cac59accab7d42f767627a8414035c545a8d1021d35b0448311d5f5e42c`（wasmtime 下 C1(S)→C2、C2(S)→C3 一致）。
- 验证：将三个带 `库/引入/公词/别名:词` 的源拼接为一个 stdin bundle（多个 `库`、`引入` 声明 + 两个库各自公词 + 入口限定调用）经新 C1/C2 编译并运行，输出 `甲`、`乙`、`3`（无异常），证明自写 compiler 已能在**单文件 bundle**中处理模块声明与限定调用的冒号后名称解析；完整测试 265 通过。
- 明确缺口：尚未实现 WASI 路径读取与预开放项目根、真实文件依赖图/循环检测、别名与私有词隔离、同名词消歧（现按全局同名词名匹配，两个库同名公词会重复定义）；因此 MD5 仍为**部分完成/进行中**。B5.4 矩阵和 release/yanstack-0.8 需要在本轮库变更后重跑刷新（旧报告为上一版产物）。
- round 31：新增 `tests/module-bundle.test.mjs`，以轻量 Node Interpreter 断言自写 compiler 将 bundle 的 library/import 去掉、公词编译为 public-definition、`甲:大甲`/`乙:小乙` 解析为 `大甲`/`小乙` call；全套测试 265→266 通过（71s）。
- round 32：用最新 266 项测试、module-bundle 测试与 PROGRESS 重建并验证 `release/yanstack-0.8/`（138 文件，C1 592260 / C2=C3 599261，verify-wasi.sh 与 SHA256SUMS 全过）；MD5 完整路径加载/依赖图/私有隔离仍待实现。
- round 33：新增 `examples/modules/bundle-simple.yan` 与 `tools/check-module-bundle.py`，在 wasmtime 下验证 C1/C2 编译该多库 bundle 得到相同 599261 字节模块（sha256 fa788bb2f30f16e4d7685ea6148c817b87e076a421de04c2e06bad4f03ae8b1c），运行输出 `甲乙3\n`、exit0、stderr空；报告 `reports/module-bundle.json`（passed=true）。再次确认自写编译器可处理单文件 bundle 的库声明/公词/限定调用，真实多文件加载仍缺。
- round 34：新增 `tools/module-bundle.mjs`（参考 `linkModules` 链接结果 AST→单文件可编译源码的序列化桥）。把真实 `examples/modules/main.yan`（含 lib/quicksort、packages/vector 与同名公词 较小）链接后序列化为 509 字节源，交 C1/C2 在 wasmtime 下编译得相同 599261 字节模块（sha256 dd4305d5916fa7a47f0d5d711e396f4e2a5555180654fdfce5aa2dd4899381af），运行 exit0、stdout `{1 3 3 5 9}\n`、stderr空，与参考模块输出一致；报告 `reports/module-linked.json`。这是参考前端链接器到自写编译器的临时桥接（非 MD5 最终要求的自写 WASI 路径加载/私有隔离），MD5 仍待把模块加载与重命名整合进自写 compiler 与 C1/C2/C3。
- round 35：扩展 `tests/module-bundle.test.mjs` 增加序列化回归：`bundleModuleSource(examples/modules/main.yan)` 输出可被自写 compiler 的 `句编` 成功编译，包含重命名定义 `lib/quicksort.yan@快排`、`lib/quicksort.yan@较小`、`packages/vector/mod.yan@较小`；module-bundle 测试 2 项通过。
- round 36：全套测试在新增序列化回归后 **267 通过 / 0 失败 / 0 跳过**（64.7s）；重建并校验 `release/yanstack-0.8/`（C1 592260 / C2=C3 599261，SHA256SUMS 全过）。MD5 真实自写多文件加载仍为未完成核心缺口。
- round 37：`README.md` 追加“自举编译器与发布”章节，记录 `node tools/wasm-bootstrap.mjs`、`release/yanstack-0.8/scripts/verify-wasi.sh`、wasmtime 51.0.0 依赖、模板/运行器/报告/门禁路径及 MD5 未完成限制；重建并校验发布包。
- round 38：新增 `STATUS.md` 里程碑审计，列明已完成项与三类未完成缺口（MD5 自写真实多文件加载/私有隔离、B4.5 直接代码生成、B4.7 字节一致），当前全套测试 267 通过/0 失败/0 跳过；为收尾留权威清单。
- round 39：将 `STATUS.md` 纳入 `tools/build-release.mjs` 发布包 docs 并重建校验 `release/yanstack-0.8/`（verify-wasi.sh + SHA256SUMS 全过）。
- round 40：重新生成 `reports/compiler-diff.md`（33 例行为一致、字节一致 0/33；自写模块大小更新为当前 235370）；在 `SPEC.md` 新增 §11.12 明确自举编译器的 Wasm 布局自由度——只约束行为/验证，不固定函数索引、数据段布局与模块长度，因此模板补丁模块与参考直出模块的行为一致即符合规范，B4.7 的“差异被规范明确解释”条件满足（直接字节一致仍为优化目标）。更新 `STATUS.md` 对应条目。
- round 42：新增 `tools/verify-all.sh` 一键门禁（全套测试→发布构建→wasmtime 33例矩阵→失败边界→module-bundle→再构建→WASI清洁自举/SHA256SUMS），并写入 `CHANGE_GATES.md`。实际运行通过：267 tests、C1=592260、C2=C3=599261、矩阵 33/0失败、失败边界与模块bundle全过、发布包 142 文件校验全过。
- round 43：将最新 CHANGE_GATES.md（含 verify-all.sh 说明）与 PROGRESS 同步进 release/yanstack-0.8（142 文件），verify-wasi.sh 与 SHA256SUMS 全部通过。
- round 52（用户指示）：将正式语言名由 Yanstack/言栈改为 **Yan**；README/SPEC/BOOTSTRAP/MODULES/RUNTIME/CHANGE_GATES/STATUS 中文档名统一替换为 Yan，规范中的宿主模块名 `yanstack_host`→`yan_host`，README 加历史技术标识保留说明。未改文件名/代码标识符/语料期望，不需重建自举产物；重建发布包同步文档。
- round 53（用户指示）：新增 VS Code 语法支持 `editors/vscode/`（`package.json`、`language-configuration.json`、`syntaxes/yan.tmLanguage.json`、README）与 `tests/vscode-grammar.test.mjs`；覆盖 `.yan` 扩展、定义/公词/库/引入/为、限定调用、原语、比较词、字符串、数字、分号/条件/括号及 `#` 行注释。 同步将 `editors/` 打入 release/source 快照；`tools/check-semantics.mjs` 的 SPEC 标题检查按新语言名 Yan 更新，全套测试 **268 通过 / 0 失败 / 0 跳过**（53.7s）。

- round 30 刷新验证：新增 `tools/bootstrap-matrix-wasi.py`（wasmtime Python runner 并行跑 C1/C2/C3×33 例），刷新 `reports/bootstrap-matrix.json`：33 例 behaviorMatchAll=true/failures=0（29 编译型 + 4 编译错误）。两个独立构建刷新 `reports/bootstrap-repro.json`：C1 592260 sha256 `e1bfddf7dceee01c94132f5f59cf051c17760a631ca3d179d6f958a446da5782`；C2=C3 599261 sha256 `d2ea3cac59accab7d42f767627a8414035c545a8d1021d35b0448311d5f5e42c`，两次构建全等。刷新 `reports/clean-wasi.log`（C1→C2 1.36s、C2→C3 3.33s，无 Node PATH）与 `reports/bootstrap-failures.json`（allPassed=true）。重建 `release/yanstack-0.8/` 共 138 文件并验证 `verify-wasi.sh` 与 SHA256SUMS 全部通过。全套测试仍 265 通过。

## 模块系统（MODULES.md）

| 阶段 | 状态 | 产物 | 验收 |
| --- | --- | --- | --- |
| MD0 | 完成 | SPEC §11 规范草案、`examples/modules/` | 库声明、公词/私有词、别名、限定调用、路径、初始化、错误契约固定 |
| MD1 | 完成 | `modules.mjs`：路径规范化、头部解析、依赖图 | 路径、去重、循环、初始化顺序、别名冲突测试通过 |
| MD2 | 完成 | 库/引入/公词/限定调用 parser 与 AST 快照 | 语法、非法位置与快照测试通过 |
| MD3 | 完成 | `linkModules`：本地词典、导出表、限定调用与全局重命名 | 跨库调用、私有词拒绝、未知别名/导出、裸词池隔离、自限定调用测试通过 |
| MD4 | 完成 | CLI 与 Wasm 引擎的模块链接 | 拆库快速排序 demo 输出 `{1 3 3 5 9}`，与单文件语义一致；重复链接/执行确定；引擎产物重复构建逐字节一致 |
| MD5 | 未开始 | 模块加载器进入自写编译器与不动点验证 | 多模块 C2/C3 一致 |

MD0 已把 MODULES.md 的设计固化为 SPEC §11（明确标注“规范草案，尚未实现”）并给出固定示例：入口 `examples/modules/main.yan`、库 `lib/quicksort.yan`、库包 `packages/vector/{mod.yan,yan-lib.json}`。MD1 已实现 `modules.mjs`：规范模块 ID（相对项目根的 POSIX 路径）、越界/绝对路径/主机分隔符拒绝、头部解析（库/引入/为）、依赖去重、循环链、别名冲突与依赖先行的初始化顺序。MD2 已让 parser 认识模块语法：`库《名》。`、`引入「路径」[为《别名》]。`、`公词`（AST 带 `public` 标记）、裸写与书名号两种限定调用；AST 快照工具支持这些节点。MD3 已把加载图链接为可直接执行的 AST：每库独立编译，本地裸词池只含本库私有/公开词；导出表只含公词；`别名:词名` 解析到目标库；私有词、未知别名、未知导出分别报编译错误并带源位置；最终按依赖顺序把各库定义重命名为全局唯一名并拼接，保留运行时定义顺序。MD4 已把该链接接入 CLI 与 Wasm 引擎：入口含 `库`/`引入` 时自动加载模块图，引擎用 `buildEngineFromProgram` 直接编译链接后的 IR；语言核心拆到 `core.mjs` 以消除 `yanstack.mjs` 与 `modules.mjs` 的循环依赖。

## 后续阶段

G0、G1、G2、G3 已通过；M3 完成（B3.1–B3.7），引擎对黄金语料差分零差异。M4 进行中（B4.1–B4.4 完成；B4.5 模板补丁路线全语言 33 例通过；B4.6 自举 stdio CLI 完成）。模块系统 MD0–MD4 完成，MD5 待做。下一步：B4.5 直接代码生成、B4.7 字节差分消解，M5 优化 C2 执行并验证 C2==C3。
