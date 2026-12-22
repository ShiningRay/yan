import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  CELL_SIZE,
  HEAP_BASE,
  PAGE_SIZE,
  STACK_BASE,
  TAGS,
  TAG_NAMES,
  buildValueHarness,
} from "../tools/wasm-values.mjs";


function harness() {
  const bytes = buildValueHarness().encode();
  assert.ok(WebAssembly.validate(bytes));
  return new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
}


describe("B3.1 带标签运行值", () => {
  test("单元读写与字段偏移", () => {
    const exports = harness();
    exports.写单元(0n, 42n);
    assert.equal(exports.读标签(), 0n);
    assert.equal(exports.读载荷(), 42n);
    exports.写单元(2n, 12345n);
    assert.equal(exports.栈深(), 2);
    assert.equal(exports.读标签(), 2n);
    assert.equal(exports.读载荷(), 12345n);

    const view = new DataView(exports.内存.buffer);
    assert.equal(view.getBigInt64(STACK_BASE, true), 0n);
    assert.equal(view.getBigInt64(STACK_BASE + 8, true), 42n);
    assert.equal(view.getBigInt64(STACK_BASE + CELL_SIZE, true), 2n);
    assert.equal(view.getBigInt64(STACK_BASE + CELL_SIZE + 8, true), 12345n);
  });

  test("五种标签均可识别", () => {
    const exports = harness();
    for (const name of TAG_NAMES) {
      exports.写单元(TAGS[name], 7n);
      assert.equal(exports.读标签(), TAGS[name], name);
      assert.equal(exports.读载荷(), 7n, name);
    }
  });

  test("栈单元按 16 字节排列，堆分配 8 字节对齐且递增", () => {
    const exports = harness();
    for (let index = 0; index < 10; index += 1) exports.写单元(0n, BigInt(index));
    assert.equal(exports.栈深(), 10);

    const pointers = [1, 5, 8, 17].map((size) => exports.分配(size));
    for (const pointer of pointers) {
      assert.equal(pointer % 8, 0, `堆指针 ${pointer} 未按 8 字节对齐`);
      assert.ok(pointer >= HEAP_BASE);
    }
    for (let index = 1; index < pointers.length; index += 1) {
      assert.ok(pointers[index] > pointers[index - 1], "堆分配必须递增且不重叠");
    }

    const zero = exports.分配(0);
    assert.equal(zero % 8, 0);
    assert.equal(exports.堆顶(), zero);
  });

  test("边界读写与越界 trap", () => {
    const exports = harness();
    assert.equal(exports.读长(PAGE_SIZE - 8), 0n);
    assert.throws(() => exports.读长(PAGE_SIZE - 4), WebAssembly.RuntimeError);
    assert.equal(exports.读字节(PAGE_SIZE - 1), 0);
    assert.throws(() => exports.读字节(PAGE_SIZE), WebAssembly.RuntimeError);

    exports.写字节(PAGE_SIZE - 1, 255);
    assert.equal(exports.读字节(PAGE_SIZE - 1), 255);
  });
});
