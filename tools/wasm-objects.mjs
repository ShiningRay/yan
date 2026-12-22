// B3.4 字符串与向量运行时：UTF-8 字符串对象、带标签单元的向量对象、arena 分配。
// 字符串：{字节长 i32, 保留 i32, UTF-8 字节…}
// 向量：{长度 i32, 保留 i32, 单元[长度]}，单元 16 字节 {标签 i64, 载荷 i64}。
// arena 为固定 1 页内的碰撞分配；耗尽时 trap。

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
  memoryCopy,
} from "./wasm-encoder.mjs";


export const HEAP_BASE = 32768;
export const HEAP_LIMIT = 65536;
export const MEMORY_PAGES = 1;
export const CELL_SIZE = 16;
export const OBJECT_HEADER = 8;


export function buildObjectsHarness() {
  const module = new WasmModule();
  module.addMemory(MEMORY_PAGES);
  module.addGlobal("i32", true, i32Const(HEAP_BASE));

  const tUnary = module.addType(["i32"], ["i32"]);
  const tBinary = module.addType(["i32", "i32"], ["i32"]);
  const tMakeString = module.addType(["i32", "i32"], ["i32"]);
  const tMakeVector = module.addType(["i32"], ["i32"]);
  const tSetCell = module.addType(["i32", "i32", "i64", "i64"], []);
  const tGetCell = module.addType(["i32", "i32"], ["i64"]);
  const tAppend = module.addType(["i32", "i64", "i64"], ["i32"]);
  const tVoid = module.addType([], []);

  // (字节数 -- 指针) 8 字节对齐；超出 arena 上限即 trap。
  const allocate = module.addFunction(tUnary, ["i32"], [
    ...globalGet(0),
    ...i32Const(7),
    OP.i32Add,
    ...i32Const(-8),
    OP.i32And,
    ...localSet(1),
    ...localGet(1),
    ...localGet(0),
    OP.i32Add,
    ...i32Const(HEAP_LIMIT),
    OP.i32GtS,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...localGet(1),
    ...localGet(0),
    OP.i32Add,
    ...globalSet(0),
    ...localGet(1),
  ]);

  // (源地址 字节长 -- 字符串指针)
  const makeString = module.addFunction(tMakeString, ["i32"], [
    ...localGet(1),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...call(allocate),
    ...localSet(2),
    ...localGet(2),
    ...localGet(1),
    ...i32Store(2, 0),
    ...localGet(2),
    ...i32Const(0),
    ...i32Store(2, 4),
    ...localGet(2),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(0),
    ...localGet(1),
    ...memoryCopy(),
    ...localGet(2),
  ]);

  const stringLength = module.addFunction(tUnary, [], [
    ...localGet(0),
    ...i32Load(2, 0),
  ]);

  // (字符串 序号 -- 字节)
  const stringByte = module.addFunction(tBinary, [], [
    ...localGet(0),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(1),
    OP.i32Add,
    OP.i32Load8U,
    0x00,
    0x00,
  ]);

  const stringEqual = module.addFunction(tBinary, ["i32", "i32", "i32"], [
    ...localGet(0),
    ...i32Load(2, 0),
    ...localSet(2),
    ...localGet(1),
    ...i32Load(2, 0),
    ...localSet(3),
    ...localGet(2),
    ...localGet(3),
    OP.i32Ne,
    OP.if,
    0x40,
    ...i32Const(0),
    OP.return,
    OP.end,
    ...i32Const(0),
    ...localSet(4),
    OP.block,
    0x40,
    OP.loop,
    0x40,
    ...localGet(4),
    ...localGet(2),
    OP.i32GeS,
    OP.brIf,
    1,
    ...localGet(0),
    ...localGet(4),
    ...call(stringByte),
    ...localGet(1),
    ...localGet(4),
    ...call(stringByte),
    OP.i32Ne,
    OP.if,
    0x40,
    ...i32Const(0),
    OP.return,
    OP.end,
    ...localGet(4),
    ...i32Const(1),
    OP.i32Add,
    ...localSet(4),
    OP.br,
    0,
    OP.end,
    OP.end,
    ...i32Const(1),
  ]);

  const stringConcat = module.addFunction(tBinary, ["i32", "i32", "i32", "i32"], [
    ...localGet(0),
    ...i32Load(2, 0),
    ...localSet(2),
    ...localGet(1),
    ...i32Load(2, 0),
    ...localSet(3),
    ...localGet(2),
    ...localGet(3),
    OP.i32Add,
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...call(allocate),
    ...localSet(4),
    ...localGet(4),
    ...localGet(2),
    ...localGet(3),
    OP.i32Add,
    ...i32Store(2, 0),
    ...localGet(4),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(0),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(2),
    ...memoryCopy(),
    ...localGet(4),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(2),
    OP.i32Add,
    ...localGet(1),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(3),
    ...memoryCopy(),
    ...localGet(4),
  ]);

  // (字符串 -- 码点数) UTF-8 续字节不以 0x80 开头。
  const codePointCount = module.addFunction(tUnary, ["i32", "i32", "i32", "i32"], [
    ...localGet(0),
    ...i32Load(2, 0),
    ...localSet(1),
    ...i32Const(0),
    ...localSet(2),
    ...i32Const(0),
    ...localSet(3),
    OP.block,
    0x40,
    OP.loop,
    0x40,
    ...localGet(2),
    ...localGet(1),
    OP.i32GeS,
    OP.brIf,
    1,
    ...localGet(0),
    ...localGet(2),
    ...call(stringByte),
    ...localSet(4),
    ...localGet(4),
    ...i32Const(0xc0),
    OP.i32And,
    ...i32Const(0x80),
    OP.i32Ne,
    OP.if,
    0x40,
    ...localGet(3),
    ...i32Const(1),
    OP.i32Add,
    ...localSet(3),
    OP.end,
    ...localGet(2),
    ...i32Const(1),
    OP.i32Add,
    ...localSet(2),
    OP.br,
    0,
    OP.end,
    OP.end,
    ...localGet(3),
  ]);

  // (单元数 -- 向量指针)
  const makeVector = module.addFunction(tMakeVector, ["i32", "i32"], [
    ...localGet(0),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...call(allocate),
    ...localSet(1),
    ...localGet(1),
    ...localGet(0),
    ...i32Store(2, 0),
    ...localGet(1),
    ...i32Const(0),
    ...i32Store(2, 4),
    ...i32Const(0),
    ...localSet(2),
    OP.block,
    0x40,
    OP.loop,
    0x40,
    ...localGet(2),
    ...localGet(0),
    OP.i32GeS,
    OP.brIf,
    1,
    ...localGet(1),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(2),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...i64Const(0),
    ...i64Store(3, 0),
    ...localGet(1),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(2),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...i64Const(0),
    ...i64Store(3, 8),
    ...localGet(2),
    ...i32Const(1),
    OP.i32Add,
    ...localSet(2),
    OP.br,
    0,
    OP.end,
    OP.end,
    ...localGet(1),
  ]);

  const vectorLength = module.addFunction(tUnary, [], [
    ...localGet(0),
    ...i32Load(2, 0),
  ]);

  // (向量 序号 -- 单元地址) 越界或负数即 trap。
  const cellAddress = module.addFunction(tBinary, [], [
    ...localGet(1),
    ...i32Const(0),
    OP.i32LtS,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...localGet(1),
    ...localGet(0),
    ...i32Load(2, 0),
    OP.i32GeS,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...localGet(0),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(1),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
  ]);

  const setCell = module.addFunction(tSetCell, ["i32"], [
    ...localGet(0),
    ...localGet(1),
    ...call(cellAddress),
    ...localTee(4),
    ...localGet(2),
    ...i64Store(3, 0),
    ...localGet(4),
    ...localGet(3),
    ...i64Store(3, 8),
  ]);

  const cellTag = module.addFunction(tGetCell, [], [
    ...localGet(0),
    ...localGet(1),
    ...call(cellAddress),
    ...i64Load(3, 0),
  ]);

  const cellPayload = module.addFunction(tGetCell, [], [
    ...localGet(0),
    ...localGet(1),
    ...call(cellAddress),
    ...i64Load(3, 8),
  ]);

  const vectorAppend = module.addFunction(tAppend, ["i32", "i32"], [
    ...localGet(0),
    ...i32Load(2, 0),
    ...localSet(3),
    ...localGet(3),
    ...i32Const(1),
    OP.i32Add,
    ...call(makeVector),
    ...localSet(4),
    ...localGet(4),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(0),
    ...i32Const(OBJECT_HEADER),
    OP.i32Add,
    ...localGet(3),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    ...memoryCopy(),
    ...localGet(4),
    ...localGet(3),
    ...localGet(1),
    ...localGet(2),
    ...call(setCell),
    ...localGet(4),
  ]);

  const resetHeap = module.addFunction(tVoid, [], [...i32Const(HEAP_BASE), ...globalSet(0)]);

  module.addExport("建串", "func", makeString);
  module.addExport("串长", "func", stringLength);
  module.addExport("串字节", "func", stringByte);
  module.addExport("串等", "func", stringEqual);
  module.addExport("串拼", "func", stringConcat);
  module.addExport("码点数", "func", codePointCount);
  module.addExport("建向量", "func", makeVector);
  module.addExport("向量长", "func", vectorLength);
  module.addExport("向量置", "func", setCell);
  module.addExport("向量标签", "func", cellTag);
  module.addExport("向量载荷", "func", cellPayload);
  module.addExport("向量添", "func", vectorAppend);
  module.addExport("重置堆", "func", resetHeap);
  module.addExport("内存", "memory", 0);
  module.addCustomSection(
    "yanstack.runtime",
    new TextEncoder().encode("B3.4 字符串与向量运行时：UTF-8、16 字节单元、arena"),
  );
  return module;
}
