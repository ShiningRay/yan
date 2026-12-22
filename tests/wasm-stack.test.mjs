import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { HEAP_BASE, buildStackHarness } from "../tools/wasm-stack.mjs";


function harness() {
  const bytes = buildStackHarness().encode();
  assert.ok(WebAssembly.validate(bytes));
  return new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
}


describe("B3.2 动态数据栈", () => {
  test("压入弹出、深度与栈底指针", () => {
    const exports = harness();
    const stack = exports.建栈(2);
    assert.equal(exports.栈深(stack), 0);
    assert.equal(exports.容量(stack), 2);
    assert.equal(exports.栈底(stack), HEAP_BASE + 16);

    exports.压(stack, 0n, 42n);
    exports.压(stack, 2n, 7n);
    assert.equal(exports.栈深(stack), 2);
    assert.deepEqual(exports.弹(stack), [2n, 7n]);
    assert.deepEqual(exports.弹(stack), [0n, 42n]);
    assert.equal(exports.栈深(stack), 0);
  });

  test("容量倍增扩容并保留旧值", () => {
    const exports = harness();
    const stack = exports.建栈(2);
    for (let index = 0; index < 5; index += 1) exports.压(stack, 0n, BigInt(index));
    assert.equal(exports.栈深(stack), 5);
    assert.equal(exports.容量(stack), 8);
    for (let index = 4; index >= 0; index -= 1) {
      assert.deepEqual(exports.弹(stack), [0n, BigInt(index)]);
    }
  });

  test("复制与交换", () => {
    const exports = harness();
    const stack = exports.建栈(2);
    exports.压(stack, 0n, 1n);
    exports.压(stack, 2n, 2n);

    exports.复(stack);
    assert.equal(exports.栈深(stack), 3);
    assert.deepEqual(exports.弹(stack), [2n, 2n]);

    exports.换(stack);
    assert.deepEqual(exports.弹(stack), [0n, 1n]);
    assert.deepEqual(exports.弹(stack), [2n, 2n]);
  });

  test("下溢 trap 且栈实例仍可用", () => {
    const exports = harness();
    const stack = exports.建栈(2);
    assert.throws(() => exports.弹(stack), WebAssembly.RuntimeError);
    assert.throws(() => exports.复(stack), WebAssembly.RuntimeError);
    exports.压(stack, 0n, 1n);
    assert.throws(() => exports.换(stack), WebAssembly.RuntimeError);
    assert.equal(exports.栈深(stack), 1);
    assert.deepEqual(exports.弹(stack), [0n, 1n]);
  });

  test("深栈与按序号读取", () => {
    const exports = harness();
    const stack = exports.建栈(1);
    for (let index = 0; index < 200; index += 1) {
      exports.压(stack, BigInt(index % 5), BigInt(index));
    }
    assert.equal(exports.栈深(stack), 200);
    assert.ok(exports.容量(stack) >= 200);
    assert.equal(exports.取标签(stack, 0), 0n);
    assert.equal(exports.取载荷(stack, 0), 0n);
    assert.equal(exports.取标签(stack, 199), 199n % 5n);
    assert.equal(exports.取载荷(stack, 199), 199n);
    for (let index = 199; index >= 0; index -= 1) {
      assert.deepEqual(exports.弹(stack), [BigInt(index % 5), BigInt(index)]);
    }
  });

  test("显式扩容不改变深度", () => {
    const exports = harness();
    const stack = exports.建栈(2);
    exports.压(stack, 0n, 9n);
    assert.equal(exports.扩容(stack), stack);
    assert.equal(exports.容量(stack), 4);
    assert.equal(exports.栈深(stack), 1);
    assert.deepEqual(exports.弹(stack), [0n, 9n]);
  });

  test("多个栈实例互不干扰", () => {
    const exports = harness();
    const first = exports.建栈(1);
    const second = exports.建栈(1);
    assert.notEqual(first, second);
    exports.压(first, 0n, 1n);
    exports.压(second, 0n, 2n);
    assert.deepEqual(exports.弹(first), [0n, 1n]);
    assert.deepEqual(exports.弹(second), [0n, 2n]);
  });
});
