import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { Interpreter } from "../yanstack.mjs";
import {
  ERROR_BACKGROUND,
  ERROR_EFFECT,
  ERROR_TYPE,
  ERROR_UNDERFLOW,
  ERROR_UNINITIALIZED,
  ERROR_UNKNOWN,
  buildQuotationHarness,
} from "../tools/wasm-quotations.mjs";


function harness() {
  const bytes = buildQuotationHarness().encode();
  assert.ok(WebAssembly.validate(bytes));
  const exports = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  exports.初始化();
  return exports;
}


function pushQuotation(exports, pointer) {
  exports.压(3n, BigInt(pointer));
}


describe("B3.5 引文与组合子", () => {
  test("引文延迟执行：入栈时不运行，调才运行", () => {
    const exports = harness();
    pushQuotation(exports, exports.文一());
    assert.equal(exports.深(), 1);
    assert.equal(exports.取标签(0), 3n);
    exports.调();
    assert.equal(exports.深(), 1);
    assert.equal(exports.取载荷(0), 1n);
  });

  test("嵌套引文：引文内再调另一引文", () => {
    const exports = harness();
    pushQuotation(exports, exports.文调一());
    exports.调();
    assert.equal(exports.深(), 1);
    assert.equal(exports.取载荷(0), 1n);
  });

  test("择按整数条件选择真/假引文", () => {
    const truthy = harness();
    truthy.压(0n, 1n);
    pushQuotation(truthy, truthy.文一());
    pushQuotation(truthy, truthy.文二());
    truthy.择();
    assert.equal(truthy.取载荷(0), 1n);

    const falsy = harness();
    falsy.压(0n, 0n);
    pushQuotation(falsy, falsy.文一());
    pushQuotation(falsy, falsy.文二());
    falsy.择();
    assert.equal(falsy.取载荷(0), 2n);
  });

  test("双让两个引文作用于同一输入并保留结果顺序", () => {
    const exports = harness();
    exports.压(0n, 5n);
    pushQuotation(exports, exports.文倍增());
    pushQuotation(exports, exports.文加一());
    exports.双();
    assert.equal(exports.深(), 2);
    assert.equal(exports.取载荷(0), 10n);
    assert.equal(exports.取载荷(1), 6n);
  });

  test("双的净栈效果错误被报告", () => {
    const exports = harness();
    exports.压(0n, 5n);
    pushQuotation(exports, exports.文二值());
    pushQuotation(exports, exports.文一());
    assert.throws(() => exports.双(), WebAssembly.RuntimeError);
    assert.equal(exports.错误(), ERROR_EFFECT);
  });

  test("双的背景栈改变被报告", () => {
    const exports = harness();
    exports.压(0n, 8n);
    exports.压(0n, 9n);
    exports.压(0n, 1n);
    pushQuotation(exports, exports.文轮());
    pushQuotation(exports, exports.文轮());
    assert.throws(() => exports.双(), WebAssembly.RuntimeError);
    assert.equal(exports.错误(), ERROR_BACKGROUND);
  });

  test("调与择的类型错误被报告", () => {
    const exports = harness();
    exports.压(0n, 1n);
    assert.throws(() => exports.调(), WebAssembly.RuntimeError);
    assert.equal(exports.错误(), ERROR_TYPE);

    exports.重置错误();
    pushQuotation(exports, exports.文一());
    pushQuotation(exports, exports.文二());
    pushQuotation(exports, exports.文一());
    assert.throws(() => exports.择(), WebAssembly.RuntimeError);
    assert.equal(exports.错误(), ERROR_TYPE);
  });
});


describe("B3.6 定义时序与错误位置", () => {
  function referenceError(source) {
    try {
      new Interpreter({ write: () => {} }).run(source, "<参考>");
    } catch (error) {
      return { category: error.category, line: error.token.line, column: error.token.column };
    }
    throw new Error(`应当失败：${source}`);
  }

  function functionIndex(exports, quotationPointer) {
    return new DataView(exports.内存.buffer).getInt32(quotationPointer, true);
  }

  test("先调用后定义：未登记即报错，登记后可执行", () => {
    const exports = harness();
    const body = functionIndex(exports, exports.文一());
    exports.记词(0, body, 1, 1);

    assert.throws(() => exports.调词(0), WebAssembly.RuntimeError);
    assert.equal(exports.错误(), ERROR_UNINITIALIZED);
    const reference = referenceError("甲。词《甲》——一毕。");
    assert.equal(exports.错误行(), reference.line);
    assert.equal(exports.错误列(), reference.column);

    exports.重置错误();
    exports.登记(0);
    exports.调词(0);
    assert.equal(exports.深(), 1);
    assert.equal(exports.取载荷(0), 1n);
  });

  test("未知显式词的位置与参考一致", () => {
    const exports = harness();
    const reference = referenceError("一\n《不存在》。");
    assert.throws(() => exports.未知(reference.line, reference.column), WebAssembly.RuntimeError);
    assert.equal(exports.错误(), ERROR_UNKNOWN);
    assert.equal(exports.错误行(), reference.line);
    assert.equal(exports.错误列(), reference.column);
    assert.equal(reference.line, 2);
    assert.equal(reference.column, 1);
  });

  test("栈下溢的位置与参考一致", () => {
    const exports = harness();
    exports.设位(1, 2);
    assert.throws(() => exports.加(), WebAssembly.RuntimeError);
    assert.equal(exports.错误(), ERROR_UNDERFLOW);
    const reference = referenceError("一加。");
    assert.equal(exports.错误行(), reference.line);
    assert.equal(exports.错误列(), reference.column);
  });
});
