import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { buildBigIntHarness } from "../tools/wasm-bigint.mjs";


function harness() {
  const bytes = buildBigIntHarness().encode();
  assert.ok(WebAssembly.validate(bytes));
  return new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
}


function toWasm(exports, value) {
  const sign = value < 0n ? -1 : value > 0n ? 1 : 0;
  let magnitude = value < 0n ? -value : value;
  const limbs = [];
  while (magnitude > 0n) {
    limbs.push(magnitude & 0xffffffffn);
    magnitude >>= 32n;
  }
  const pointer = exports.建(sign, limbs.length);
  limbs.forEach((limb, index) => exports.置limb(pointer, index, limb));
  return pointer;
}


function fromWasm(exports, pointer) {
  const sign = BigInt(exports.符号(pointer));
  const length = exports.长度(pointer);
  let magnitude = 0n;
  for (let index = length - 1; index >= 0; index -= 1) {
    magnitude = (magnitude << 32n) | BigInt(exports.取limb(pointer, index));
  }
  return magnitude * sign;
}


function binary(exports, word, left, right) {
  exports.重置堆();
  const a = toWasm(exports, left);
  const b = toWasm(exports, right);
  return fromWasm(exports, exports[word](a, b));
}


function compare(exports, left, right) {
  exports.重置堆();
  return exports.比(toWasm(exports, left), toWasm(exports, right));
}


describe("B3.3 任意精度整数", () => {
  test("从 i64 构造并保持符号与幅度", () => {
    const exports = harness();
    const values = [
      0n,
      1n,
      -1n,
      255n,
      4294967295n,
      4294967296n,
      4294967297n,
      2n ** 63n - 1n,
      -(2n ** 63n),
    ];
    for (const value of values) {
      exports.重置堆();
      const pointer = exports.从i64(value);
      assert.equal(fromWasm(exports, pointer), value, String(value));
    }
  });

  test("规范化去掉高位零 limb 并归零符号", () => {
    const exports = harness();
    exports.重置堆();
    const pointer = exports.建(1, 3);
    exports.置limb(pointer, 0, 5n);
    const normalized = exports.规范(pointer);
    assert.equal(exports.符号(normalized), 1);
    assert.equal(exports.长度(normalized), 1);
    assert.equal(fromWasm(exports, normalized), 5n);

    const zero = exports.建(1, 2);
    assert.equal(exports.符号(exports.规范(zero)), 0);
    assert.equal(exports.长度(exports.规范(zero)), 0);
  });

  test("进位、借位、相反数相消与零的边界", () => {
    const exports = harness();
    assert.equal(binary(exports, "加", 4294967295n, 1n), 4294967296n);
    assert.equal(binary(exports, "减", 4294967296n, 1n), 4294967295n);
    assert.equal(binary(exports, "加", 2n ** 96n, 2n ** 64n), 2n ** 96n + 2n ** 64n);
    assert.equal(binary(exports, "加", 5n, -5n), 0n);
    assert.equal(binary(exports, "加", -5n, 5n), 0n);
    assert.equal(binary(exports, "加", 0n, -7n), -7n);
    assert.equal(binary(exports, "加", -7n, 0n), -7n);
    assert.equal(binary(exports, "减", 0n, 7n), -7n);
    assert.equal(binary(exports, "减", 7n, 0n), 7n);
    assert.equal(binary(exports, "减", 0n, 0n), 0n);
    assert.equal(binary(exports, "乘", 0n, 123n), 0n);
    assert.equal(binary(exports, "乘", -3n, 5n), -15n);
    assert.equal(binary(exports, "乘", -3n, -5n), 15n);
    assert.equal(binary(exports, "乘", 4294967295n, 4294967295n), 4294967295n * 4294967295n);
    assert.equal(
      binary(exports, "乘", 2n ** 64n + 3n, 2n ** 64n + 5n),
      (2n ** 64n + 3n) * (2n ** 64n + 5n),
    );
  });

  test("有符号比较覆盖符号与幅度", () => {
    const exports = harness();
    const cases = [
      [0n, 0n],
      [1n, 0n],
      [-1n, 0n],
      [1n, 2n],
      [-1n, -2n],
      [2n ** 32n, 2n ** 32n - 1n],
      [-(2n ** 32n), -(2n ** 32n - 1n)],
      [5n, -5n],
    ];
    for (const [left, right] of cases) {
      const expected = left < right ? -1 : left > right ? 1 : 0;
      assert.equal(compare(exports, left, right), expected, `${left} vs ${right}`);
    }
  });

  test("与 Node.js bigint 随机差分：加、减、乘、比较", () => {
    const exports = harness();
    let seed = 20261222;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    const randomValue = () => {
      const bits = random() % 160;
      let value = 0n;
      for (let shift = 0; shift < bits; shift += 31) {
        value = (value << 31n) | BigInt(random());
      }
      if (bits > 0) value &= (1n << BigInt(bits)) - 1n;
      return random() % 2 === 0 ? value : -value;
    };

    for (let round = 0; round < 300; round += 1) {
      const left = randomValue();
      const right = randomValue();
      assert.equal(binary(exports, "加", left, right), left + right, `加 ${left} ${right}`);
      assert.equal(binary(exports, "减", left, right), left - right, `减 ${left} ${right}`);
      assert.equal(binary(exports, "乘", left, right), left * right, `乘 ${left} ${right}`);
      const expected = left < right ? -1 : left > right ? 1 : 0;
      assert.equal(compare(exports, left, right), expected, `比 ${left} ${right}`);
    }
  });
});
