// B2.4/B2.5 条件、调用与 WASI 输出：线性内存数据栈试点。
// 每个言栈词编译为无签名的 Wasm 函数 () -> ()；值放在线性内存的动态栈上，
// 因此条件分支、用户词调用和递归都不需要静态栈效果推导。
// 明确非目标：任意精度整数、通用字符串/引文/向量值、运行时定义顺序、栈溢出检查。
// 字符串只支持「…」！的直接输出（静态数据段），不进入数据栈。

import { Compiler, Lexer, Parser } from "../yanstack.mjs";
import {
  OP,
  WasmModule,
  call,
  concatBytes,
  globalGet,
  globalSet,
  i32Const,
  i64Const,
  i64Load,
  i64Store,
  localGet,
  localSet,
  localTee,
} from "./wasm-encoder.mjs";
import { I64_MAX, I64_MIN, PilotError } from "./pilot.mjs";
import { buildFunctionTable } from "./wasm-symbols.mjs";


export const STACK_BASE = 32768;
export const CELL_SIZE = 8;
export const MEMORY_PAGES = 1;
export const PROGRAM_PILOT_NOTE =
  "i64 内存栈试点：非任意精度，不模拟运行时定义顺序，不含完整言栈语义";

const SP = 0;
const WASI_FD_WRITE = 0;
const PUSH = 1;
const POP = 2;
const WRITE_INTEGER = 3;
const CALL_BASE = 4;

const LOCAL_A = 0;
const LOCAL_B = 1;
const LOCAL_C = 2;
const SCRATCH_LOCALS = ["i64", "i64", "i64"];

// 线性内存布局（1 页 = 65536 字节）。
const IOVEC = 3968;
const NWRITTEN = 3976;
const NUMBER_END = 4095;
const ERROR_MESSAGE = 512;
const ERROR_MESSAGE_TEXT = "言栈试点运行错误：数据栈下溢\n";
const STRING_BASE = 8192;
const STRING_LIMIT = STACK_BASE;


const BINARY = {
  加: OP.i64Add,
  减: OP.i64Sub,
  乘: OP.i64Mul,
};


const COMPARE = {
  "=": OP.i64Eq,
  ">": OP.i64GtS,
  "<": OP.i64LtS,
  "≥": OP.i64GeS,
  "≤": OP.i64LeS,
};


function binaryOperands() {
  return [
    ...call(POP),
    ...localSet(LOCAL_B),
    ...call(POP),
    ...localSet(LOCAL_A),
    ...localGet(LOCAL_A),
    ...localGet(LOCAL_B),
  ];
}


function compilePrimitive(name) {
  if (BINARY[name] !== undefined) {
    return [...binaryOperands(), BINARY[name], ...call(PUSH)];
  }
  if (COMPARE[name] !== undefined) {
    return [...binaryOperands(), COMPARE[name], OP.i64ExtendI32U, ...call(PUSH)];
  }
  if (name === "复") {
    return [...call(POP), ...localTee(LOCAL_A), ...call(PUSH), ...localGet(LOCAL_A), ...call(PUSH)];
  }
  if (name === "弃") {
    return [...call(POP), OP.drop];
  }
  if (name === "换") {
    return [
      ...call(POP),
      ...localSet(LOCAL_B),
      ...call(POP),
      ...localSet(LOCAL_A),
      ...localGet(LOCAL_B),
      ...call(PUSH),
      ...localGet(LOCAL_A),
      ...call(PUSH),
    ];
  }
  if (name === "轮") {
    return [
      ...call(POP),
      ...localSet(LOCAL_C),
      ...call(POP),
      ...localSet(LOCAL_B),
      ...call(POP),
      ...localSet(LOCAL_A),
      ...localGet(LOCAL_B),
      ...call(PUSH),
      ...localGet(LOCAL_C),
      ...call(PUSH),
      ...localGet(LOCAL_A),
      ...call(PUSH),
    ];
  }
  if (name === "！") {
    return [...call(POP), ...call(WRITE_INTEGER)];
  }
  throw new PilotError(`i64 内存栈试点不支持原语「${name}」`);
}


function compileStaticString(text, context) {
  const bytes = new TextEncoder().encode(`${text}\n`);
  const address = context.stringCursor;
  context.stringCursor += bytes.length;
  if (context.stringCursor > STRING_LIMIT) {
    throw new PilotError("静态字符串超出试点内存区");
  }
  context.module.addData(bytes, address);
  return [
    ...i32Const(IOVEC),
    ...i32Const(address),
    OP.i32Store,
    0x02,
    0x00,
    ...i32Const(IOVEC + 4),
    ...i32Const(bytes.length),
    OP.i32Store,
    0x02,
    0x00,
    ...i32Const(1),
    ...i32Const(IOVEC),
    ...i32Const(1),
    ...i32Const(NWRITTEN),
    ...call(WASI_FD_WRITE),
    OP.drop,
  ];
}


function compileItems(items, context) {
  const code = [];
  for (let index = 0; index < items.length; index += 1) {
    const node = items[index];
    if (node.kind === "definition") continue;
    const next = items[index + 1];
    if (
      node.kind === "literal" &&
      typeof node.value === "string" &&
      next !== undefined &&
      next.kind === "primitive" &&
      next.name === "！"
    ) {
      code.push(...compileStaticString(node.value, context));
      index += 1;
      continue;
    }
    code.push(...compileNode(node, context));
  }
  return code;
}


function compileNode(node, context) {
  if (node.kind === "literal") {
    if (typeof node.value !== "bigint") {
      throw new PilotError(
        `i64 内存栈试点只支持整数字面量或直接的字符串输出，收到 ${JSON.stringify(node.value)}`,
      );
    }
    if (node.value < I64_MIN || node.value > I64_MAX) {
      throw new PilotError(`整数 ${node.value} 超出 i64 试点范围 [${I64_MIN}, ${I64_MAX}]`);
    }
    return [...i64Const(node.value), ...call(PUSH)];
  }
  if (node.kind === "primitive") return compilePrimitive(node.name);
  if (node.kind === "call") return call(CALL_BASE + context.table.indexOf(node.name));
  if (node.kind === "conditional") {
    return [
      ...call(POP),
      OP.i64Eqz,
      OP.i32Eqz,
      OP.if,
      0x40,
      ...compileItems(node.thenBody, context),
      OP.else,
      ...compileItems(node.elseBody, context),
      OP.end,
    ];
  }
  throw new PilotError(`i64 内存栈试点不支持 ${node.kind} 节点`);
}


function pushFunctionBody() {
  return [
    ...globalGet(SP),
    ...localGet(0),
    ...i64Store(3, 0),
    ...globalGet(SP),
    ...i32Const(CELL_SIZE),
    OP.i32Add,
    ...globalSet(SP),
  ];
}


function popFunctionBody() {
  return [
    ...globalGet(SP),
    ...i32Const(STACK_BASE),
    OP.i32Eq,
    OP.if,
    0x40,
    ...i32Const(IOVEC),
    ...i32Const(ERROR_MESSAGE),
    OP.i32Store,
    0x02,
    0x00,
    ...i32Const(IOVEC + 4),
    ...i32Const(new TextEncoder().encode(ERROR_MESSAGE_TEXT).length),
    OP.i32Store,
    0x02,
    0x00,
    ...i32Const(2),
    ...i32Const(IOVEC),
    ...i32Const(1),
    ...i32Const(NWRITTEN),
    ...call(WASI_FD_WRITE),
    OP.drop,
    OP.unreachable,
    OP.end,
    ...globalGet(SP),
    ...i32Const(CELL_SIZE),
    OP.i32Sub,
    ...globalSet(SP),
    ...globalGet(SP),
    ...i64Load(3, 0),
  ];
}


function writeIntegerBody() {
  const VALUE = 1;
  const POINTER = 2;
  const NEGATIVE = 3;
  return [
    ...localGet(0),
    ...localSet(VALUE),
    ...i32Const(NUMBER_END),
    ...localSet(POINTER),

    // if 值 == 0：写单个 0。
    ...localGet(VALUE),
    OP.i64Eqz,
    OP.if,
    0x40,
    ...localGet(POINTER),
    ...i32Const(1),
    OP.i32Sub,
    ...localTee(POINTER),
    ...i32Const(48),
    OP.i32Store8,
    0x00,
    0x00,
    OP.else,

    // 负数先记标记，再取无符号绝对值。
    ...localGet(VALUE),
    ...i64Const(0),
    OP.i64LtS,
    OP.if,
    0x40,
    ...i32Const(1),
    ...localSet(NEGATIVE),
    ...i64Const(0),
    ...localGet(VALUE),
    OP.i64Sub,
    ...localSet(VALUE),
    OP.end,

    OP.block,
    0x40,
    OP.loop,
    0x40,
    ...localGet(POINTER),
    ...i32Const(1),
    OP.i32Sub,
    ...localTee(POINTER),
    ...localGet(VALUE),
    ...i64Const(10),
    OP.i64RemU,
    OP.i32WrapI64,
    ...i32Const(48),
    OP.i32Add,
    OP.i32Store8,
    0x00,
    0x00,
    ...localGet(VALUE),
    ...i64Const(10),
    OP.i64DivU,
    ...localTee(VALUE),
    OP.i64Eqz,
    OP.brIf,
    1,
    OP.br,
    0,
    OP.end,
    OP.end,

    ...localGet(NEGATIVE),
    OP.if,
    0x40,
    ...localGet(POINTER),
    ...i32Const(1),
    OP.i32Sub,
    ...localTee(POINTER),
    ...i32Const(45),
    OP.i32Store8,
    0x00,
    0x00,
    OP.end,
    OP.end,

    // iovec = {指针, 4096 - 指针}，长度含 4095 处的换行符。
    ...i32Const(IOVEC),
    ...localGet(POINTER),
    OP.i32Store,
    0x02,
    0x00,
    ...i32Const(IOVEC + 4),
    ...i32Const(4096),
    ...localGet(POINTER),
    OP.i32Sub,
    OP.i32Store,
    0x02,
    0x00,
    ...i32Const(1),
    ...i32Const(IOVEC),
    ...i32Const(1),
    ...i32Const(NWRITTEN),
    ...call(WASI_FD_WRITE),
    OP.drop,
  ];
}


export function compileProgram(program) {
  const table = buildFunctionTable(program);
  const definitions = new Map(
    program.filter((node) => node.kind === "definition").map((node) => [node.name, node]),
  );

  const module = new WasmModule();
  module.addMemory(MEMORY_PAGES);
  module.addGlobal("i32", true, i32Const(STACK_BASE));
  module.addData(new TextEncoder().encode(ERROR_MESSAGE_TEXT), ERROR_MESSAGE);
  module.addData([0x0a], NUMBER_END);

  const pushType = module.addType(["i64"], []);
  const popType = module.addType([], ["i64"]);
  const wordType = module.addType([], []);
  const topType = module.addType([], ["i64"]);
  const depthType = module.addType([], ["i32"]);
  const fdWriteType = module.addType(["i32", "i32", "i32", "i32"], ["i32"]);

  const fdWrite = module.addFunctionImport("wasi_snapshot_preview1", "fd_write", fdWriteType);
  const push = module.addFunction(pushType, [], pushFunctionBody());
  const pop = module.addFunction(popType, [], popFunctionBody());
  const writeInteger = module.addFunction(pushType, ["i64", "i32", "i32"], writeIntegerBody());
  if (fdWrite !== WASI_FD_WRITE || push !== PUSH || pop !== POP || writeInteger !== WRITE_INTEGER) {
    throw new Error("运行时辅助函数索引不稳定");
  }

  const context = { table, module, stringCursor: STRING_BASE };
  for (const name of table.names()) {
    const definition = definitions.get(name);
    module.addFunction(wordType, SCRATCH_LOCALS, compileItems(definition.body, context));
  }

  const main = module.addFunction(wordType, SCRATCH_LOCALS, compileItems(program, context));
  const top = module.addFunction(topType, [], [
    ...globalGet(SP),
    ...i32Const(CELL_SIZE),
    OP.i32Sub,
    ...i64Load(3, 0),
  ]);
  const depth = module.addFunction(depthType, [], [
    ...globalGet(SP),
    ...i32Const(STACK_BASE),
    OP.i32Sub,
    ...i32Const(CELL_SIZE),
    OP.i32DivS,
  ]);

  module.addExport("主", "func", main);
  module.addExport("顶", "func", top);
  module.addExport("深", "func", depth);
  module.addExport("内存", "memory", 0);
  module.addCustomSection("yanstack.program-pilot", new TextEncoder().encode(PROGRAM_PILOT_NOTE));
  return module;
}


export function compileProgramBytes(source, filename = "<内存栈试点>") {
  const tokens = new Lexer(source, filename).tokenize();
  const program = new Compiler(new Parser(tokens).parse()).compile();
  return compileProgram(program).encode();
}


export function runProgram(bytes, { stdout = () => {}, stderr = () => {} } = {}) {
  const module = new WebAssembly.Module(bytes);
  let memory = null;
  const decoder = new TextDecoder();
  const imports = {
    wasi_snapshot_preview1: {
      fd_write(fd, iovs, iovsLength, writtenPointer) {
        const view = new DataView(memory.buffer);
        const chunks = [];
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          chunks.push(new Uint8Array(memory.buffer, pointer, length));
          total += length;
        }
        view.setUint32(writtenPointer, total, true);
        const text = decoder.decode(concatBytes(chunks));
        if (fd === 1) stdout(text);
        else if (fd === 2) stderr(text);
        return 0;
      },
    },
  };
  const instance = new WebAssembly.Instance(module, imports);
  memory = instance.exports.内存;
  instance.exports.主();
  const depth = instance.exports.深();
  const stack =
    depth === 0 ? [] : [...new BigInt64Array(memory.buffer, STACK_BASE, depth)];
  return { depth, stack, top: stack.at(-1) };
}


export function runProgramSource(source, options, filename = "<内存栈试点>") {
  return runProgram(compileProgramBytes(source, filename), options);
}
