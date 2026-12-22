// B3.5 引文与组合子：引文对象 {函数索引 i32, 保留 i32}，函数表 + call_indirect。
// 组合子语义对齐参考解释器：调直接执行；择按整数条件选择；双让两个引文作用于同一输入，
// 并检查 (甲--乙) 净栈效果与背景栈逐位置一致。错误以全局错误码 + trap 报告：
// 1 = 类型/引文错误，2 = 净栈效果错误，3 = 背景栈改变。

import {
  OP,
  WasmModule,
  call,
  globalGet,
  globalSet,
  i32Const,
  i32Load,
  i32Store,
  i64Const,
  i64Load,
  i64Store,
  localGet,
  localSet,
  localTee,
  encodeUnsigned,
  memoryCopy,
} from "./wasm-encoder.mjs";


export const HEAP_BASE = 32768;
export const MEMORY_PAGES = 1;
export const STACK_CAPACITY = 1024;
export const ERROR_NONE = 0;
export const ERROR_TYPE = 1;
export const ERROR_EFFECT = 2;
export const ERROR_BACKGROUND = 3;
export const ERROR_UNINITIALIZED = 4;
export const ERROR_UNKNOWN = 5;
export const ERROR_UNDERFLOW = 6;
// B3.6 词表：每项 16 字节 {函数索引 i32, 已初始化 i32, 行 i32, 列 i32}
export const WORD_TABLE = 2048;
export const WORD_CAPACITY = 64;


export function buildQuotationHarness(indices = null, { wasi = false } = {}) {
  const module = new WasmModule();
  module.addMemory(MEMORY_PAGES);
  module.addGlobal("i32", true, i32Const(HEAP_BASE)); // 0 堆指针
  module.addGlobal("i32", true, i32Const(0)); // 1 数据栈对象
  module.addGlobal("i32", true, i32Const(0)); // 2 错误码
  module.addGlobal("i32", true, i32Const(0)); // 3 错误行
  module.addGlobal("i32", true, i32Const(0)); // 4 错误列

  let fdWrite;
  let fdRead;
  if (wasi) {
    // 导入必须位于所有本地函数之前，函数索引空间才不会错位。
    const fdWriteType = module.addType(["i32", "i32", "i32", "i32"], ["i32"]);
    fdWrite = module.addFunctionImport("wasi_snapshot_preview1", "fd_write", fdWriteType);
    fdRead = module.addFunctionImport("wasi_snapshot_preview1", "fd_read", fdWriteType);
  }

  const tAlloc = module.addType(["i32"], ["i32"]);
  const tMakeStack = module.addType(["i32"], ["i32"]);
  const tPush = module.addType(["i64", "i64"], []);
  const tPop = module.addType([], ["i64", "i64"]);
  const tDepth = module.addType([], ["i32"]);
  const tVoid = module.addType([], []);
  const tMakeQuotation = module.addType(["i32"], ["i32"]);
  const tValidateQuotation = module.addType(["i64", "i64"], ["i32"]);
  const tValidateInteger = module.addType(["i64", "i64"], ["i64"]);
  const tRunQuotation = module.addType(["i32", "i32", "i32", "i64", "i64", "i32", "i32"], ["i64", "i64"]);
  const tPeek = module.addType(["i32"], ["i64"]);
  const tNullaryI32 = module.addType([], ["i32"]);

  // 碰撞分配；空间不足时 memory.grow，失败即 trap。
  const allocate = module.addFunction(tAlloc, ["i32", "i32"], [
    ...globalGet(0),
    ...i32Const(7),
    OP.i32Add,
    ...i32Const(-8),
    OP.i32And,
    ...localSet(1),
    ...localGet(1),
    ...localGet(0),
    OP.i32Add,
    ...localSet(2),
    ...localGet(2),
    OP.memorySize,
    0x00,
    ...i32Const(16),
    OP.i32Shl,
    OP.i32GtU,
    OP.if,
    0x40,
    ...localGet(2),
    OP.memorySize,
    0x00,
    ...i32Const(16),
    OP.i32Shl,
    OP.i32Sub,
    ...i32Const(65535),
    OP.i32Add,
    ...i32Const(16),
    OP.i32ShrU,
    OP.memoryGrow,
    0x00,
    ...i32Const(-1),
    OP.i32Eq,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    OP.end,
    ...localGet(2),
    ...globalSet(0),
    ...localGet(1),
  ]);

  const makeStack = module.addFunction(tMakeStack, ["i32", "i32"], [
    ...i32Const(16),
    ...call(allocate),
    ...localSet(1),
    ...localGet(0),
    ...i32Const(16),
    OP.i32Mul,
    ...call(allocate),
    ...localSet(2),
    ...localGet(1),
    ...localGet(2),
    ...i32Store(2, 0),
    ...localGet(1),
    ...localGet(0),
    ...i32Store(2, 4),
    ...localGet(1),
    ...i32Const(0),
    ...i32Store(2, 8),
    ...localGet(1),
  ]);

  const push = module.addFunction(tPush, ["i32"], [
    ...globalGet(1),
    ...i32Load(2, 0),
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(2),
    ...localGet(2),
    ...localGet(0),
    ...i64Store(3, 0),
    ...localGet(2),
    ...localGet(1),
    ...i64Store(3, 8),
    ...globalGet(1),
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(1),
    OP.i32Add,
    ...i32Store(2, 8),
  ]);

  const pop = module.addFunction(tPop, ["i32"], [
    ...globalGet(1),
    ...i32Load(2, 8),
    OP.i32Eqz,
    OP.if,
    0x40,
    ...i32Const(ERROR_UNDERFLOW),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    ...globalGet(1),
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(1),
    OP.i32Sub,
    ...i32Store(2, 8),
    ...globalGet(1),
    ...i32Load(2, 0),
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(0),
    ...localGet(0),
    ...i64Load(3, 0),
    ...localGet(0),
    ...i64Load(3, 8),
  ]);

  const depth = module.addFunction(tDepth, [], [
    ...globalGet(1),
    ...i32Load(2, 8),
  ]);

  const dup = module.addFunction(tVoid, ["i32", "i64", "i64"], [
    ...globalGet(1),
    ...i32Load(2, 8),
    OP.i32Eqz,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...globalGet(1),
    ...i32Load(2, 0),
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(1),
    OP.i32Sub,
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(0),
    ...localGet(0),
    ...i64Load(3, 0),
    ...localSet(1),
    ...localGet(0),
    ...i64Load(3, 8),
    ...localSet(2),
    ...localGet(1),
    ...localGet(2),
    ...call(push),
  ]);

  const drop = module.addFunction(tVoid, [], [
    ...globalGet(1),
    ...i32Load(2, 8),
    OP.i32Eqz,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...globalGet(1),
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(1),
    OP.i32Sub,
    ...i32Store(2, 8),
  ]);

  const swap = module.addFunction(tVoid, ["i32", "i32", "i64", "i64", "i64", "i64"], [
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(2),
    OP.i32LtS,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...globalGet(1),
    ...i32Load(2, 0),
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(1),
    OP.i32Sub,
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(0),
    ...globalGet(1),
    ...i32Load(2, 0),
    ...globalGet(1),
    ...i32Load(2, 8),
    ...i32Const(2),
    OP.i32Sub,
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(1),
    ...localGet(0),
    ...i64Load(3, 0),
    ...localSet(2),
    ...localGet(0),
    ...i64Load(3, 8),
    ...localSet(3),
    ...localGet(1),
    ...i64Load(3, 0),
    ...localSet(4),
    ...localGet(1),
    ...i64Load(3, 8),
    ...localSet(5),
    ...localGet(0),
    ...localGet(4),
    ...i64Store(3, 0),
    ...localGet(0),
    ...localGet(5),
    ...i64Store(3, 8),
    ...localGet(1),
    ...localGet(2),
    ...i64Store(3, 0),
    ...localGet(1),
    ...localGet(3),
    ...i64Store(3, 8),
  ]);

  const rotate = module.addFunction(
    tVoid,
    ["i32", "i32", "i32", "i64", "i64", "i64", "i64", "i64", "i64"],
    [
      ...globalGet(1),
      ...i32Load(2, 8),
      ...i32Const(3),
      OP.i32LtS,
      OP.if,
      0x40,
      OP.unreachable,
      OP.end,
      ...globalGet(1),
      ...i32Load(2, 0),
      ...globalGet(1),
      ...i32Load(2, 8),
      ...i32Const(3),
      OP.i32Sub,
      ...i32Const(16),
      OP.i32Mul,
      OP.i32Add,
      ...localSet(0),
      ...localGet(0),
      ...i32Const(16),
      OP.i32Add,
      ...localSet(1),
      ...localGet(0),
      ...i32Const(32),
      OP.i32Add,
      ...localSet(2),
      ...localGet(0),
      ...i64Load(3, 0),
      ...localSet(3),
      ...localGet(0),
      ...i64Load(3, 8),
      ...localSet(4),
      ...localGet(1),
      ...i64Load(3, 0),
      ...localSet(5),
      ...localGet(1),
      ...i64Load(3, 8),
      ...localSet(6),
      ...localGet(2),
      ...i64Load(3, 0),
      ...localSet(7),
      ...localGet(2),
      ...i64Load(3, 8),
      ...localSet(8),
      ...localGet(0),
      ...localGet(5),
      ...i64Store(3, 0),
      ...localGet(0),
      ...localGet(6),
      ...i64Store(3, 8),
      ...localGet(1),
      ...localGet(7),
      ...i64Store(3, 0),
      ...localGet(1),
      ...localGet(8),
      ...i64Store(3, 8),
      ...localGet(2),
      ...localGet(3),
      ...i64Store(3, 0),
      ...localGet(2),
      ...localGet(4),
      ...i64Store(3, 8),
    ],
  );

  // 小整数加法；溢出即 trap。
  const add = module.addFunction(tVoid, ["i64", "i64", "i64"], [
    ...call(pop),
    ...localSet(1),
    OP.i64Eqz,
    OP.i32Eqz,
    OP.if,
    0x40,
    ...i32Const(ERROR_TYPE),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    ...call(pop),
    ...localSet(0),
    OP.i64Eqz,
    OP.i32Eqz,
    OP.if,
    0x40,
    ...i32Const(ERROR_TYPE),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    ...localGet(0),
    ...localGet(1),
    OP.i64Add,
    ...localSet(2),
    ...localGet(0),
    ...localGet(2),
    OP.i64Xor,
    ...localGet(1),
    ...localGet(2),
    OP.i64Xor,
    OP.i64And,
    ...i64Const(0),
    OP.i64LtS,
    OP.if,
    0x40,
    ...i32Const(ERROR_TYPE),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    ...i64Const(0),
    ...localGet(2),
    ...call(push),
  ]);

  const makeQuotation = module.addFunction(tMakeQuotation, ["i32"], [
    ...i32Const(8),
    ...call(allocate),
    ...localSet(1),
    ...localGet(1),
    ...localGet(0),
    ...i32Store(2, 0),
    ...localGet(1),
    ...i32Const(0),
    ...i32Store(2, 4),
    ...localGet(1),
  ]);

  const validateQuotation = module.addFunction(tValidateQuotation, [], [
    ...localGet(0),
    ...i64Const(3),
    OP.i64Eq,
    OP.i32Eqz,
    OP.if,
    0x40,
    ...i32Const(ERROR_TYPE),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    ...localGet(1),
    OP.i32WrapI64,
  ]);

  const validateInteger = module.addFunction(tValidateInteger, [], [
    ...localGet(0),
    ...i64Const(1),
    OP.i64GtU,
    OP.if,
    0x40,
    ...i32Const(ERROR_TYPE),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    // 返回非零标志：小整数取载荷；大整数取偏移 0 的符号（零已规范化，见 RUNTIME.md）。
    ...localGet(0),
    OP.i64Eqz,
    OP.if,
    0x7e,
    ...localGet(1),
    OP.else,
    ...localGet(1),
    OP.i32WrapI64,
    ...i32Load(2, 0),
    OP.i64ExtendI32U,
    OP.end,
  ]);

  const wordType = module.addType([], []);
  const callIndirect = (index) => [0x11, ...encodeUnsigned(wordType), 0x00];

  const apply = module.addFunction(tVoid, [], [
    ...call(pop),
    ...call(validateQuotation),
    ...i32Load(2, 0),
    ...callIndirect(),
  ]);

  const select = module.addFunction(tVoid, ["i32", "i32", "i64"], [
    ...call(pop),
    ...call(validateQuotation),
    ...localSet(0),
    ...call(pop),
    ...call(validateQuotation),
    ...localSet(1),
    ...call(pop),
    ...call(validateInteger),
    ...localSet(2),
    ...localGet(2),
    ...i64Const(0),
    OP.i64Ne,
    OP.if,
    0x40,
    ...localGet(1),
    ...i32Load(2, 0),
    ...callIndirect(),
    OP.else,
    ...localGet(0),
    ...i32Load(2, 0),
    ...callIndirect(),
    OP.end,
  ]);

  const runQuotation = module.addFunction(tRunQuotation, ["i32", "i32"], [
    ...localGet(3),
    ...localGet(4),
    ...call(push),
    ...localGet(0),
    ...i32Load(2, 0),
    ...callIndirect(),
    ...call(depth),
    ...localGet(1),
    ...i32Const(1),
    OP.i32Add,
    OP.i32Ne,
    OP.if,
    0x40,
    ...localGet(5),
    ...globalSet(3),
    ...localGet(6),
    ...globalSet(4),
    ...i32Const(ERROR_EFFECT),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    ...i32Const(0),
    ...localSet(5),
    OP.block,
    0x40,
    OP.loop,
    0x40,
    ...localGet(5),
    ...localGet(1),
    OP.i32GeS,
    OP.brIf,
    1,
    ...globalGet(1),
    ...i32Load(2, 0),
    ...localGet(5),
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(6),
    ...localGet(6),
    ...i64Load(3, 0),
    ...localGet(2),
    ...localGet(5),
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...i64Load(3, 0),
    OP.i64Ne,
    OP.if,
    0x40,
    ...localGet(5),
    ...globalSet(3),
    ...localGet(6),
    ...globalSet(4),
    ...i32Const(ERROR_BACKGROUND),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    ...localGet(6),
    ...i64Load(3, 8),
    ...localGet(2),
    ...localGet(5),
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...i64Load(3, 8),
    OP.i64Ne,
    OP.if,
    0x40,
    ...i32Const(ERROR_BACKGROUND),
    ...globalSet(2),
    OP.unreachable,
    OP.end,
    ...localGet(5),
    ...i32Const(1),
    OP.i32Add,
    ...localSet(5),
    OP.br,
    0,
    OP.end,
    OP.end,
    ...call(pop),
  ]);

  const bi = module.addFunction(
    tVoid,
    ["i32", "i32", "i64", "i64", "i32", "i32", "i64", "i64", "i64", "i64"],
    [
      ...call(pop),
      ...call(validateQuotation),
      ...localSet(1),
      ...call(pop),
      ...call(validateQuotation),
      ...localSet(0),
      ...call(pop),
      ...localSet(3),
      ...localSet(2),
      ...call(depth),
      ...localSet(4),
      ...localGet(4),
      ...i32Const(16),
      OP.i32Mul,
      ...call(allocate),
      ...localSet(5),
      ...localGet(5),
      ...globalGet(1),
      ...i32Load(2, 0),
      ...localGet(4),
      ...i32Const(16),
      OP.i32Mul,
      ...memoryCopy(),
      ...localGet(0),
      ...localGet(4),
      ...localGet(5),
      ...localGet(2),
      ...localGet(3),
      ...globalGet(3),
      ...globalGet(4),
      ...call(runQuotation),
      ...localSet(7),
      ...localSet(6),
      ...localGet(1),
      ...localGet(4),
      ...localGet(5),
      ...localGet(2),
      ...localGet(3),
      ...globalGet(3),
      ...globalGet(4),
      ...call(runQuotation),
      ...localSet(9),
      ...localSet(8),
      ...localGet(6),
      ...localGet(7),
      ...call(push),
      ...localGet(8),
      ...localGet(9),
      ...call(push),
    ],
  );

  const initialize = module.addFunction(tVoid, [], [
    ...i32Const(STACK_CAPACITY),
    ...call(makeStack),
    ...globalSet(1),
    ...i32Const(0),
    ...globalSet(2),
  ]);

  // B3.6 定义时序与错误位置。
  const tWordSet = module.addType(["i32", "i32", "i32", "i32"], []);
  const tPair = module.addType(["i32", "i32"], []);
  const tWordIndex = module.addType(["i32"], []);

  const wordAddress = module.addFunction(tAlloc, [], [
    ...localGet(0),
    ...i32Const(WORD_CAPACITY),
    OP.i32LtU,
    OP.i32Eqz,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...i32Const(WORD_TABLE),
    ...localGet(0),
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
  ]);

  const defineWord = module.addFunction(tWordSet, ["i32"], [
    ...localGet(0),
    ...call(wordAddress),
    ...localSet(4),
    ...localGet(4),
    ...localGet(1),
    ...i32Store(2, 0),
    ...localGet(4),
    ...i32Const(0),
    ...i32Store(2, 4),
    ...localGet(4),
    ...localGet(2),
    ...i32Store(2, 8),
    ...localGet(4),
    ...localGet(3),
    ...i32Store(2, 12),
  ]);

  const markInitialized = module.addFunction(tWordIndex, [], [
    ...localGet(0),
    ...call(wordAddress),
    ...i32Const(1),
    ...i32Store(2, 4),
  ]);

  const callWord = module.addFunction(tWordIndex, ["i32"], [
    ...localGet(0),
    ...call(wordAddress),
    ...localSet(1),
    ...localGet(1),
    ...i32Load(2, 4),
    OP.i32Eqz,
    OP.if,
    0x40,
    ...i32Const(ERROR_UNINITIALIZED),
    ...globalSet(2),
    ...localGet(1),
    ...i32Load(2, 8),
    ...globalSet(3),
    ...localGet(1),
    ...i32Load(2, 12),
    ...globalSet(4),
    OP.unreachable,
    OP.end,
    ...localGet(1),
    ...i32Load(2, 0),
    ...callIndirect(),
  ]);

  const tailCallWord = module.addFunction(tWordIndex, ["i32"], [
    ...localGet(0),
    ...call(wordAddress),
    ...localSet(1),
    ...localGet(1),
    ...i32Load(2, 4),
    OP.i32Eqz,
    OP.if,
    0x40,
    ...i32Const(ERROR_UNINITIALIZED),
    ...globalSet(2),
    ...localGet(1),
    ...i32Load(2, 8),
    ...globalSet(3),
    ...localGet(1),
    ...i32Load(2, 12),
    ...globalSet(4),
    OP.unreachable,
    OP.end,
    ...localGet(1),
    ...i32Load(2, 0),
    0x13,
    ...encodeUnsigned(wordType),
    0x00,
  ]);

  const unknownWord = module.addFunction(tPair, [], [
    ...i32Const(ERROR_UNKNOWN),
    ...globalSet(2),
    ...localGet(0),
    ...globalSet(3),
    ...localGet(1),
    ...globalSet(4),
    OP.unreachable,
  ]);

  const setPosition = module.addFunction(tPair, [], [
    ...localGet(0),
    ...globalSet(3),
    ...localGet(1),
    ...globalSet(4),
  ]);

  const errorLine = module.addFunction(tDepth, [], [...globalGet(3)]);
  const errorColumn = module.addFunction(tDepth, [], [...globalGet(4)]);

  const quoteOne = module.addFunction(tVoid, [], [...i64Const(0), ...i64Const(1), ...call(push)]);
  const quoteTwo = module.addFunction(tVoid, [], [...i64Const(0), ...i64Const(2), ...call(push)]);
  const quoteDup = module.addFunction(tVoid, [], [...call(dup)]);
  const quoteInc = module.addFunction(tVoid, [], [
    ...i64Const(0),
    ...i64Const(1),
    ...call(push),
    ...call(add),
  ]);
  const quoteRotate = module.addFunction(tVoid, [], [...call(rotate)]);
  const quoteNested = module.addFunction(tVoid, [], [
    ...i64Const(3),
    ...i32Const(quoteOne),
    ...call(makeQuotation),
    OP.i64ExtendI32U,
    ...call(push),
    ...call(apply),
  ]);
  const quoteTwoValues = module.addFunction(tVoid, [], [
    ...i64Const(0),
    ...i64Const(1),
    ...call(push),
    ...i64Const(0),
    ...i64Const(2),
    ...call(push),
  ]);
  const quoteDouble = module.addFunction(tVoid, [], [...call(dup), ...call(add)]);

  // 构造引文对象供测试使用：( -- 引文指针)
  const makeRef = (bodyIndex) =>
    module.addFunction(tNullaryI32, [], [...i32Const(bodyIndex), ...call(makeQuotation)]);
  const refOne = makeRef(quoteOne);
  const refTwo = makeRef(quoteTwo);
  const refDup = makeRef(quoteDup);
  const refInc = makeRef(quoteInc);
  const refRotate = makeRef(quoteRotate);
  const refNested = makeRef(quoteNested);
  const refTwoValues = makeRef(quoteTwoValues);
  const refDouble = makeRef(quoteDouble);

  const tableSize = module.functionCount;
  module.setTable(Array.from({ length: tableSize }, (_, index) => index));

  module.addExport("初始化", "func", initialize);
  module.addExport("深", "func", depth);
  module.addExport("压", "func", push);
  module.addExport("弹", "func", pop);
  module.addExport("建引文", "func", makeQuotation);
  module.addExport("调", "func", apply);
  module.addExport("择", "func", select);
  module.addExport("双", "func", bi);
  module.addExport("加", "func", add);
  module.addExport("引一", "func", quoteOne);
  module.addExport("引二", "func", quoteTwo);
  module.addExport("引复", "func", quoteDup);
  module.addExport("引加一", "func", quoteInc);
  module.addExport("引轮", "func", quoteRotate);
  module.addExport("引调一", "func", quoteNested);
  module.addExport("引二值", "func", quoteTwoValues);
  module.addExport("引倍增", "func", quoteDouble);
  module.addExport("文一", "func", refOne);
  module.addExport("文二", "func", refTwo);
  module.addExport("文复", "func", refDup);
  module.addExport("文加一", "func", refInc);
  module.addExport("文轮", "func", refRotate);
  module.addExport("文调一", "func", refNested);
  module.addExport("文二值", "func", refTwoValues);
  module.addExport("文倍增", "func", refDouble);
  module.addExport("取标签", "func", module.addFunction(tPeek, [], [
    ...globalGet(1),
    ...i32Load(2, 0),
    ...localGet(0),
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...i64Load(3, 0),
  ]));
  module.addExport("取载荷", "func", module.addFunction(tPeek, [], [
    ...globalGet(1),
    ...i32Load(2, 0),
    ...localGet(0),
    ...i32Const(16),
    OP.i32Mul,
    OP.i32Add,
    ...i64Load(3, 8),
  ]));
  module.addExport("错误", "func", module.addFunction(tDepth, [], [...globalGet(2)]));
  module.addExport("错误行", "func", errorLine);
  module.addExport("错误列", "func", errorColumn);
  module.addExport("记词", "func", defineWord);
  module.addExport("登记", "func", markInitialized);
  module.addExport("调词", "func", callWord);
  module.addExport("未知", "func", unknownWord);
  module.addExport("设位", "func", setPosition);
  module.addExport("重置错误", "func", module.addFunction(tVoid, [], [
    ...i32Const(0),
    ...globalSet(2),
    ...i32Const(0),
    ...globalSet(3),
    ...i32Const(0),
    ...globalSet(4),
  ]));
  module.addExport("内存", "memory", 0);
  module.addCustomSection(
    "yanstack.runtime",
    new TextEncoder().encode("B3.5 引文与组合子：函数表 + call_indirect"),
  );
  if (indices !== null) {
    Object.assign(indices, {
      allocate,
      push,
      pop,
      depth,
      dup,
      drop,
      swap,
      rotate,
      add,
      makeQuotation,
      apply,
      select,
      bi,
      runQuotation,
      defineWord,
      markInitialized,
      callWord,
      tailCallWord,
      unknownWord,
      initialize,
      errorLine,
      errorColumn,
      fdWrite,
      fdRead,
    });
  }
  return module;
}
