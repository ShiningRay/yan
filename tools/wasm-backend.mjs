// B2.3 i64 算术与比较试点后端：只验证代码生成管线，不是完整言栈语义。
// 支持：整数字面量、加、减、乘、=、>、<、≥、≤；程序最终必须恰好留下一个 i64 值。
// 明确非目标：任意精度整数、字符串、引文、向量、用户词、条件、输出。

import { Compiler, Lexer, Parser } from "../yanstack.mjs";
import { OP, WasmModule, i64Const } from "./wasm-encoder.mjs";
import { I64_MAX, I64_MIN, PilotError } from "./pilot.mjs";


export { I64_MAX, I64_MIN, PilotError } from "./pilot.mjs";
export const PILOT_NOTE = "i64 算术与比较试点：非任意精度，不具备完整言栈语义";


const OPERATIONS = {
  加: [OP.i64Add],
  减: [OP.i64Sub],
  乘: [OP.i64Mul],
  "=": [OP.i64Eq, OP.i64ExtendI32U],
  ">": [OP.i64GtS, OP.i64ExtendI32U],
  "<": [OP.i64LtS, OP.i64ExtendI32U],
  "≥": [OP.i64GeS, OP.i64ExtendI32U],
  "≤": [OP.i64LeS, OP.i64ExtendI32U],
};


export function compileSubset(program) {
  const module = new WasmModule();
  const body = [];
  let height = 0;

  for (const node of program) {
    if (node.kind === "literal") {
      if (typeof node.value !== "bigint") {
        throw new PilotError(`i64 试点只支持整数字面量，收到 ${JSON.stringify(node.value)}`);
      }
      if (node.value < I64_MIN || node.value > I64_MAX) {
        throw new PilotError(`整数 ${node.value} 超出 i64 试点范围 [${I64_MIN}, ${I64_MAX}]`);
      }
      body.push(...i64Const(node.value));
      height += 1;
      continue;
    }
    if (node.kind === "primitive") {
      const operation = OPERATIONS[node.name];
      if (operation === undefined) {
        throw new PilotError(`i64 试点不支持原语「${node.name}」`);
      }
      if (height < 2) {
        throw new PilotError(`「${node.name}」需要两个操作数，当前只有 ${height} 个`);
      }
      body.push(...operation);
      height -= 1;
      continue;
    }
    throw new PilotError(`i64 试点不支持 ${node.kind} 节点`);
  }

  if (height !== 1) {
    throw new PilotError(`i64 试点要求程序最终恰好留下一个值，当前为 ${height} 个`);
  }

  const type = module.addType([], ["i64"]);
  const main = module.addFunction(type, [], body);
  module.addExport("主", "func", main);
  module.addCustomSection("yanstack.pilot", new TextEncoder().encode(PILOT_NOTE));
  return module;
}


export function compileSubsetBytes(source, filename = "<i64试点>") {
  const tokens = new Lexer(source, filename).tokenize();
  const program = new Compiler(new Parser(tokens).parse()).compile();
  return compileSubset(program).encode();
}


export function runSubset(bytes) {
  const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes));
  return instance.exports.主();
}


export function compileAndRunSubset(source, filename = "<i64试点>") {
  return runSubset(compileSubsetBytes(source, filename));
}
