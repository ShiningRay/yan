import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { Interpreter } from "../yanstack.mjs";
import { encodeSigned, encodeUnsigned } from "../tools/wasm-encoder.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIBS = [
  "lib/unicode.yan",
  "lib/lexer-full.yan",
  "lib/parser-full.yan",
  "lib/compiler-full.yan",
  "lib/wasm-full.yan",
]
  .map((file) => readFileSync(join(ROOT, file), "utf8"))
  .join("\n");

const toJs = (value) =>
  value && value.kind === "vector" ? value.items.map(toJs) : value;


function run(code) {
  const interpreter = new Interpreter({ write: () => {}, read: () => "" });
  return interpreter.run(`${LIBS}\n${code}`, "<wasm-full 测试>").map(toJs);
}

function sourceExpr(source) {
  const parts = source.split("」");
  let expr = `「${parts[0]}」`;
  for (let index = 1; index < parts.length; index += 1) {
    expr += ` 引终 拼 「${parts[index]}」 拼`;
  }
  return expr;
}

function compile(source) {
  const result = run(`${sourceExpr(source)} 编源模块。`).at(-1);
  assert.equal(Number(result[0]), 1, "编源模块应返回成功结果");
  return Uint8Array.from(result[1].map(Number));
}


describe("B4.5 自写 Wasm 编码与生成（最小 i64 子集）", () => {
  test("LEB128 与参考编码器一致", () => {
    for (const value of [0, 1, 63, 64, 127, 128, 129, 255, 256, 1000, 16384]) {
      const unsigned = run(`${value} 编无符。`).at(-1).map(Number);
      const signed = run(`${value} 编有符。`).at(-1).map(Number);
      assert.deepEqual(unsigned, encodeUnsigned(value));
      assert.deepEqual(signed, encodeSigned(value));
    }
    for (const value of [-1, -2, -64, -65, -127, -128, -129, -1000]) {
      const signed = run(`${value} 编有符。`).at(-1).map(Number);
      assert.deepEqual(signed, encodeSigned(value));
    }
  });

  test("最小模块可验证、可执行", () => {
    const cases = [
      ["一 二加。", 3n],
      ["三 四乘。", 12n],
      ["五 二减。", 3n],
      ["一 二=。", 0n],
      ["三 四<。", 1n],
      ["三 四>。", 0n],
      ["三 三≥。", 1n],
      ["三 三≤。", 1n],
      ["一 二加 三乘。", 9n],
    ];
    for (const [source, expected] of cases) {
      const bytes = compile(source);
      assert.ok(WebAssembly.validate(bytes), `${source} 应通过验证`);
      const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes));
      assert.equal(instance.exports.主(), expected, source);
    }
  });

  test("同一源码两次生成字节一致", () => {
    const first = compile("一 二加 三乘。");
    const second = compile("一 二加 三乘。");
    assert.deepEqual(first, second);
  });
});
