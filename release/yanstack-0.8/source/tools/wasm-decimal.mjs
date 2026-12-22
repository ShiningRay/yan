// 最小验证模块：只含缓冲区、写字节/写串与大整数十进制输出。
// 用于在接入完整引擎前单独验证 writeBigInteger 的局部变量与指令序列。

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
  localGet,
  localSet,
  localTee,
  memoryCopy,
} from "./wasm-encoder.mjs";


export const HEAP_BASE = 32768;
export const BUFFER = 2048;
export const BUFFER_LIMIT = 4096;


// 把大整数十进制输出函数加入模块；writeByteFn/writeBytesFn 必须已存在。
export function addDecimalWriter(module, writeByteFn, writeBytesFn) {
  const ifBlock = () => [OP.if, 0x40];
  return module.addFunction(
    module.addType(["i32"], []),
    ["i32", "i32", "i64", "i64", "i32"],
    [
      ...localGet(0),
      ...i32Load(2, 4),
      ...localSet(1),
      ...localGet(1),
      OP.i32Eqz,
      ...ifBlock(),
      ...i32Const(48),
      ...call(writeByteFn),
      OP.else,
      // 拷贝 limb 到 12288。
      ...i32Const(0),
      ...localSet(2),
      OP.block,
      0x40,
      OP.loop,
      0x40,
      ...localGet(2),
      ...localGet(1),
      OP.i32GeS,
      OP.brIf,
      1,
      ...i32Const(12288),
      ...localGet(2),
      ...i32Const(4),
      OP.i32Mul,
      OP.i32Add,
      ...localGet(0),
      ...i32Const(8),
      OP.i32Add,
      ...localGet(2),
      ...i32Const(4),
      OP.i32Mul,
      OP.i32Add,
      ...i32Load(2, 0),
      ...i32Store(2, 0),
      ...localGet(2),
      ...i32Const(1),
      OP.i32Add,
      ...localSet(2),
      OP.br,
      0,
      OP.end,
      OP.end,
      // 数字个数清零。
      ...i32Const(0),
      ...localSet(5),
      OP.block,
      0x40,
      OP.loop,
      0x40,
      ...i64Const(0),
      ...localSet(3),
      ...localGet(1),
      ...localSet(2),
      OP.block,
      0x40,
      OP.loop,
      0x40,
      ...localGet(2),
      OP.i32Eqz,
      OP.brIf,
      1,
      ...localGet(2),
      ...i32Const(1),
      OP.i32Sub,
      ...localSet(2),
      ...localGet(3),
      ...i64Const(32),
      OP.i64Shl,
      ...i32Const(12288),
      ...localGet(2),
      ...i32Const(4),
      OP.i32Mul,
      OP.i32Add,
      ...i32Load(2, 0),
      OP.i64ExtendI32U,
      OP.i64Or,
      ...localSet(4),
      ...i32Const(12288),
      ...localGet(2),
      ...i32Const(4),
      OP.i32Mul,
      OP.i32Add,
      ...localGet(4),
      ...i64Const(10),
      OP.i64DivU,
      OP.i32WrapI64,
      ...i32Store(2, 0),
      ...localGet(4),
      ...i64Const(10),
      OP.i64RemU,
      ...localSet(3),
      OP.br,
      0,
      OP.end,
      OP.end,
      // 去掉高位零。
      OP.block,
      0x40,
      OP.loop,
      0x40,
      ...localGet(1),
      OP.i32Eqz,
      OP.brIf,
      1,
      ...i32Const(12288),
      ...localGet(1),
      ...i32Const(1),
      OP.i32Sub,
      ...i32Const(4),
      OP.i32Mul,
      OP.i32Add,
      ...i32Load(2, 0),
      OP.i32Eqz,
      OP.i32Eqz,
      OP.brIf,
      1,
      ...localGet(1),
      ...i32Const(1),
      OP.i32Sub,
      ...localSet(1),
      OP.br,
      0,
      OP.end,
      OP.end,
      // 存一位数字到 14336+个数。
      ...i32Const(14336),
      ...localGet(5),
      OP.i32Add,
      ...localGet(3),
      OP.i32WrapI64,
      ...i32Const(48),
      OP.i32Add,
      OP.i32Store8,
      0x00,
      0x00,
      ...localGet(5),
      ...i32Const(1),
      OP.i32Add,
      ...localSet(5),
      ...localGet(1),
      OP.i32Eqz,
      OP.brIf,
      1,
      OP.br,
      0,
      OP.end,
      OP.end,
      // 符号。
      ...localGet(0),
      ...i32Load(2, 0),
      ...i32Const(0),
      OP.i32LtS,
      OP.if,
      0x40,
      ...i32Const(45),
      ...call(writeByteFn),
      OP.end,
      // 倒序输出。
      OP.block,
      0x40,
      OP.loop,
      0x40,
      ...localGet(5),
      OP.i32Eqz,
      OP.brIf,
      1,
      ...localGet(5),
      ...i32Const(1),
      OP.i32Sub,
      ...localTee(5),
      ...i32Const(14336),
      OP.i32Add,
      OP.i32Load8U,
      0x00,
      0x00,
      ...call(writeByteFn),
      OP.br,
      0,
      OP.end,
      OP.end,
      OP.end,
    ],
  );

}


export function buildDecimalHarness() {
  const module = new WasmModule();
  const ifBlock = () => [OP.if, 0x40];
  module.addMemory(1);
  module.addGlobal("i32", true, i32Const(HEAP_BASE)); // 0 堆指针
  module.addGlobal("i32", true, i32Const(BUFFER)); // 1 缓冲指针

  const tUnary = module.addType(["i32"], []);
  const tAlloc = module.addType(["i32"], ["i32"]);
  const tBinary = module.addType(["i32", "i32"], []);

  module.addFunction(tAlloc, ["i32"], [
    ...globalGet(0),
    ...i32Const(7),
    OP.i32Add,
    ...i32Const(-8),
    OP.i32And,
    ...localSet(1),
    ...localGet(1),
    ...localGet(0),
    OP.i32Add,
    ...globalSet(0),
    ...localGet(1),
  ]);

  const writeByte = module.addFunction(tUnary, [], [
    ...globalGet(1),
    ...localGet(0),
    OP.i32Store8,
    0x00,
    0x00,
    ...globalGet(1),
    ...i32Const(1),
    OP.i32Add,
    ...globalSet(1),
  ]);

  const writeBytes = module.addFunction(tBinary, [], [
    ...globalGet(1),
    ...localGet(0),
    ...localGet(1),
    ...memoryCopy(),
    ...globalGet(1),
    ...localGet(1),
    OP.i32Add,
    ...globalSet(1),
  ]);

  const writeBigInteger = addDecimalWriter(module, writeByte, writeBytes);

  module.addExport("写大整数", "func", writeBigInteger);
  module.addExport("内存", "memory", 0);
  module.addExport("缓冲长", "func", module.addFunction(module.addType([], ["i32"]), [], [
    ...globalGet(1),
    ...i32Const(BUFFER),
    OP.i32Sub,
  ]));
  module.addExport("重置缓冲", "func", module.addFunction(module.addType([], []), [], [
    ...i32Const(BUFFER),
    ...globalSet(1),
  ]));
  return module;
}
