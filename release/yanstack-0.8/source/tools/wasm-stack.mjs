// B3.2 动态数据栈：栈是堆对象，容量按倍增扩容，单元沿用 B3.1 的 16 字节布局。
// 栈头 16 字节：{数据指针 i32, 容量 i32, 深度 i32, 保留 i32}。
// 下溢是 Wasm trap（B3.6 再映射为语言错误）；本阶段不做栈容量上限。

import {
  OP,
  WasmModule,
  call,
  globalGet,
  globalSet,
  i32Const,
  i32Load,
  i32Store,
  i64Load,
  i64Store,
  localGet,
  localSet,
  localTee,
  memoryCopy,
} from "./wasm-encoder.mjs";


export const CELL_SIZE = 16;
export const HEAP_BASE = 32768;
export const MEMORY_PAGES = 1;
export const HEADER_SIZE = 16;
export const OFFSET_DATA = 0;
export const OFFSET_CAPACITY = 4;
export const OFFSET_DEPTH = 8;


export function buildStackHarness() {
  const module = new WasmModule();
  module.addMemory(MEMORY_PAGES);
  module.addGlobal("i32", true, i32Const(HEAP_BASE));

  const allocateType = module.addType(["i32"], ["i32"]);
  const makeType = module.addType(["i32"], ["i32"]);
  const stackType = module.addType(["i32"], ["i32"]);
  const pushType = module.addType(["i32", "i64", "i64"], ["i32"]);
  const popType = module.addType(["i32"], ["i64", "i64"]);
  const peekType = module.addType(["i32", "i32"], ["i64"]);
  const growType = module.addType(["i32"], ["i32"]);

  const allocate = module.addFunction(allocateType, ["i32"], [
    ...globalGet(0),
    ...i32Const(7),
    OP.i32Add,
    ...i32Const(-8),
    OP.i32And,
    ...localTee(1),
    ...localGet(0),
    OP.i32Add,
    ...globalSet(0),
    ...localGet(1),
  ]);

  const makeStack = module.addFunction(makeType, ["i32", "i32"], [
    ...i32Const(HEADER_SIZE),
    ...call(allocate),
    ...localSet(1),
    ...localGet(0),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    ...call(allocate),
    ...localSet(2),
    ...localGet(1),
    ...localGet(2),
    ...i32Store(2, OFFSET_DATA),
    ...localGet(1),
    ...localGet(0),
    ...i32Store(2, OFFSET_CAPACITY),
    ...localGet(1),
    ...i32Const(0),
    ...i32Store(2, OFFSET_DEPTH),
    ...localGet(1),
  ]);

  const grow = module.addFunction(growType, ["i32", "i32"], [
    ...localGet(0),
    ...i32Load(2, OFFSET_CAPACITY),
    ...i32Const(2),
    OP.i32Mul,
    ...localSet(1),
    ...localGet(1),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    ...call(allocate),
    ...localSet(2),
    ...localGet(2),
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    ...memoryCopy(),
    ...localGet(0),
    ...localGet(2),
    ...i32Store(2, OFFSET_DATA),
    ...localGet(0),
    ...localGet(1),
    ...i32Store(2, OFFSET_CAPACITY),
    ...localGet(0),
  ]);

  const push = module.addFunction(pushType, ["i32"], [
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...localGet(0),
    ...i32Load(2, OFFSET_CAPACITY),
    OP.i32Eq,
    OP.if,
    0x40,
    ...localGet(0),
    ...call(grow),
    OP.drop,
    OP.end,
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(3),
    ...localGet(3),
    ...localGet(1),
    ...i64Store(3, 0),
    ...localGet(3),
    ...localGet(2),
    ...i64Store(3, 8),
    ...localGet(0),
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(1),
    OP.i32Add,
    ...i32Store(2, OFFSET_DEPTH),
    ...localGet(0),
  ]);

  const pop = module.addFunction(popType, ["i32"], [
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    OP.i32Eqz,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...localGet(0),
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(1),
    OP.i32Sub,
    ...i32Store(2, OFFSET_DEPTH),
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(1),
    ...localGet(1),
    ...i64Load(3, 0),
    ...localGet(1),
    ...i64Load(3, 8),
  ]);

  const dup = module.addFunction(stackType, ["i32", "i64", "i64"], [
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    OP.i32Eqz,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(1),
    OP.i32Sub,
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(1),
    ...localGet(1),
    ...i64Load(3, 0),
    ...localSet(2),
    ...localGet(1),
    ...i64Load(3, 8),
    ...localSet(3),
    ...localGet(0),
    ...localGet(2),
    ...localGet(3),
    ...call(push),
    OP.drop,
    ...localGet(0),
  ]);

  const swap = module.addFunction(stackType, ["i32", "i32", "i64", "i64", "i64", "i64"], [
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(2),
    OP.i32LtS,
    OP.if,
    0x40,
    OP.unreachable,
    OP.end,
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(1),
    OP.i32Sub,
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(1),
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
    ...i32Const(2),
    OP.i32Sub,
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...localSet(2),
    ...localGet(1),
    ...i64Load(3, 0),
    ...localSet(3),
    ...localGet(1),
    ...i64Load(3, 8),
    ...localSet(4),
    ...localGet(2),
    ...i64Load(3, 0),
    ...localSet(5),
    ...localGet(2),
    ...i64Load(3, 8),
    ...localSet(6),
    ...localGet(1),
    ...localGet(5),
    ...i64Store(3, 0),
    ...localGet(1),
    ...localGet(6),
    ...i64Store(3, 8),
    ...localGet(2),
    ...localGet(3),
    ...i64Store(3, 0),
    ...localGet(2),
    ...localGet(4),
    ...i64Store(3, 8),
    ...localGet(0),
  ]);

  const base = module.addFunction(stackType, [], [
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
  ]);

  const depth = module.addFunction(stackType, [], [
    ...localGet(0),
    ...i32Load(2, OFFSET_DEPTH),
  ]);

  const capacity = module.addFunction(stackType, [], [
    ...localGet(0),
    ...i32Load(2, OFFSET_CAPACITY),
  ]);

  const itemTag = module.addFunction(peekType, [], [
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
    ...localGet(1),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...i64Load(3, 0),
  ]);

  const itemPayload = module.addFunction(peekType, [], [
    ...localGet(0),
    ...i32Load(2, OFFSET_DATA),
    ...localGet(1),
    ...i32Const(CELL_SIZE),
    OP.i32Mul,
    OP.i32Add,
    ...i64Load(3, 8),
  ]);

  module.addExport("建栈", "func", makeStack);
  module.addExport("扩容", "func", grow);
  module.addExport("压", "func", push);
  module.addExport("弹", "func", pop);
  module.addExport("复", "func", dup);
  module.addExport("换", "func", swap);
  module.addExport("栈底", "func", base);
  module.addExport("栈深", "func", depth);
  module.addExport("容量", "func", capacity);
  module.addExport("取标签", "func", itemTag);
  module.addExport("取载荷", "func", itemPayload);
  module.addExport("内存", "memory", 0);
  module.addCustomSection(
    "yanstack.runtime",
    new TextEncoder().encode("B3.2 动态数据栈：堆上栈对象，容量倍增"),
  );
  return module;
}
