// B3.1 带标签运行值：单元布局、对齐与类型识别的最小运行时骨架。
// 布局契约见 RUNTIME.md；本文件只实现单元的读写、栈指针、堆指针与对齐分配。

import {
  OP,
  WasmModule,
  globalGet,
  globalSet,
  i32Const,
  i64Load,
  i64Store,
  localGet,
  localSet,
  localTee,
} from "./wasm-encoder.mjs";


export const CELL_SIZE = 16;
export const STACK_BASE = 1024;
export const STACK_LIMIT = 32768;
export const HEAP_BASE = 32768;
export const MEMORY_PAGES = 1;
export const PAGE_SIZE = 65536;

// 标签顺序是契约的一部分，不得重排。
export const TAGS = {
  小整数: 0n,
  大整数: 1n,
  字符串: 2n,
  引文: 3n,
  向量: 4n,
};
export const TAG_NAMES = ["小整数", "大整数", "字符串", "引文", "向量"];


const SP = 0;
const HP = 1;


export function buildValueHarness() {
  const module = new WasmModule();
  module.addMemory(MEMORY_PAGES);
  module.addGlobal("i32", true, i32Const(STACK_BASE));
  module.addGlobal("i32", true, i32Const(HEAP_BASE));

  const writeCell = module.addType(["i64", "i64"], []);
  const readTagType = module.addType([], ["i64"]);
  const depthType = module.addType([], ["i32"]);
  const allocType = module.addType(["i32"], ["i32"]);
  const writeByteType = module.addType(["i32", "i32"], []);
  const readByteType = module.addType(["i32"], ["i32"]);
  const readI64Type = module.addType(["i32"], ["i64"]);

  // (标签 载荷 -- )：在当前栈顶写入一个 16 字节单元。
  const write = module.addFunction(writeCell, [], [
    ...globalGet(SP),
    ...localGet(0),
    ...i64Store(3, 0),
    ...globalGet(SP),
    ...localGet(1),
    ...i64Store(3, 8),
    ...globalGet(SP),
    ...i32Const(CELL_SIZE),
    OP.i32Add,
    ...globalSet(SP),
  ]);

  const readTag = module.addFunction(readTagType, [], [
    ...globalGet(SP),
    ...i32Const(CELL_SIZE),
    OP.i32Sub,
    ...i64Load(3, 0),
  ]);

  const readPayload = module.addFunction(readTagType, [], [
    ...globalGet(SP),
    ...i32Const(CELL_SIZE),
    OP.i32Sub,
    ...i64Load(3, 8),
  ]);

  const depth = module.addFunction(depthType, [], [
    ...globalGet(SP),
    ...i32Const(STACK_BASE),
    OP.i32Sub,
    ...i32Const(CELL_SIZE),
    OP.i32DivS,
  ]);

  // (字节数 -- 指针)：8 字节对齐的碰撞分配。
  const allocate = module.addFunction(allocType, ["i32"], [
    ...globalGet(HP),
    ...i32Const(7),
    OP.i32Add,
    ...i32Const(-8),
    OP.i32And,
    ...localTee(1),
    ...localGet(0),
    OP.i32Add,
    ...globalSet(HP),
    ...localGet(1),
  ]);

  const heapTop = module.addFunction(depthType, [], [...globalGet(HP)]);

  const writeByte = module.addFunction(writeByteType, [], [
    ...localGet(0),
    ...localGet(1),
    OP.i32Store8,
    0x00,
    0x00,
  ]);

  const readByte = module.addFunction(readByteType, [], [
    ...localGet(0),
    OP.i32Load8U,
    0x00,
    0x00,
  ]);

  const readI64 = module.addFunction(readI64Type, [], [...localGet(0), ...i64Load(3, 0)]);

  module.addExport("写单元", "func", write);
  module.addExport("读标签", "func", readTag);
  module.addExport("读载荷", "func", readPayload);
  module.addExport("栈深", "func", depth);
  module.addExport("分配", "func", allocate);
  module.addExport("堆顶", "func", heapTop);
  module.addExport("写字节", "func", writeByte);
  module.addExport("读字节", "func", readByte);
  module.addExport("读长", "func", readI64);
  module.addExport("内存", "memory", 0);
  module.addCustomSection(
    "yanstack.runtime",
    new TextEncoder().encode("B3.1 带标签运行值骨架：16 字节单元，8 字节对齐"),
  );
  return module;
}
