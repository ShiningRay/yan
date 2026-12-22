import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { buildObjectsHarness } from "../tools/wasm-objects.mjs";


const SCRATCH = 1024;


function harness() {
  const bytes = buildObjectsHarness().encode();
  assert.ok(WebAssembly.validate(bytes));
  return new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
}


function writeBytes(exports, address, bytes) {
  new Uint8Array(exports.内存.buffer, address, bytes.length).set(bytes);
}


function readBytes(exports, pointer, length) {
  return [...new Uint8Array(exports.内存.buffer, pointer + 8, length)];
}


function makeString(exports, text) {
  const bytes = new TextEncoder().encode(text);
  writeBytes(exports, SCRATCH, bytes);
  return exports.建串(SCRATCH, bytes.length);
}


describe("B3.4 字符串与向量运行时", () => {
  test("UTF-8 存储、字节长度与码点数（中文与非 BMP）", () => {
    const exports = harness();
    for (const text of ["", "a", "言栈", "😀", "言栈😀"]) {
      exports.重置堆();
      const bytes = new TextEncoder().encode(text);
      const pointer = makeString(exports, text);
      assert.equal(pointer % 8, 0, "字符串指针须 8 字节对齐");
      assert.equal(exports.串长(pointer), bytes.length, text);
      assert.equal(exports.码点数(pointer), [...text].length, text);
      assert.deepEqual(readBytes(exports, pointer, bytes.length), [...bytes], text);
    }
  });

  test("字符串相等按内容、拼接保序", () => {
    const exports = harness();
    const left = makeString(exports, "言");
    const right = makeString(exports, "栈😀");
    assert.equal(exports.串等(left, left), 1);
    assert.equal(exports.串等(left, right), 0);
    const joined = exports.串拼(left, right);
    assert.equal(exports.串长(joined), exports.串长(left) + exports.串长(right));
    assert.equal(exports.串等(joined, exports.串拼(left, right)), 1);
    assert.equal(exports.码点数(joined), 3);
  });

  test("向量单元与嵌套向量", () => {
    const exports = harness();
    const text = makeString(exports, "内");
    const inner = exports.建向量(1);
    exports.向量置(inner, 0, 0n, 42n);
    const outer = exports.建向量(2);
    exports.向量置(outer, 0, 4n, BigInt(inner));
    exports.向量置(outer, 1, 2n, BigInt(text));

    assert.equal(exports.向量长(outer), 2);
    assert.equal(exports.向量标签(outer, 0), 4n);
    const innerPointer = Number(exports.向量载荷(outer, 0));
    assert.equal(exports.向量标签(innerPointer, 0), 0n);
    assert.equal(exports.向量载荷(innerPointer, 0), 42n);
    assert.equal(exports.向量标签(outer, 1), 2n);
    assert.equal(exports.向量载荷(outer, 1), BigInt(text));
  });

  test("向量越界与负序号 trap", () => {
    const exports = harness();
    const vector = exports.建向量(1);
    exports.向量置(vector, 0, 0n, 1n);
    assert.throws(() => exports.向量标签(vector, 1), WebAssembly.RuntimeError);
    assert.throws(() => exports.向量载荷(vector, 1), WebAssembly.RuntimeError);
    assert.throws(() => exports.向量置(vector, -1, 0n, 0n), WebAssembly.RuntimeError);
  });

  test("向量添返回新向量且保留旧单元", () => {
    const exports = harness();
    let vector = exports.建向量(0);
    vector = exports.向量添(vector, 1n, 7n);
    vector = exports.向量添(vector, 2n, 8n);
    assert.equal(exports.向量长(vector), 2);
    assert.equal(exports.向量标签(vector, 0), 1n);
    assert.equal(exports.向量载荷(vector, 0), 7n);
    assert.equal(exports.向量标签(vector, 1), 2n);
    assert.equal(exports.向量载荷(vector, 1), 8n);
  });

  test("arena 耗尽路径 trap", () => {
    const exports = harness();
    exports.重置堆();
    const big = exports.建串(SCRATCH, 30000);
    assert.equal(exports.串长(big), 30000);
    assert.throws(() => exports.建串(SCRATCH, 10000), WebAssembly.RuntimeError);
    assert.throws(() => exports.建向量(3000), WebAssembly.RuntimeError);
  });
});
