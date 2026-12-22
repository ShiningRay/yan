import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { linkModules, loadModuleGraph } from "../modules.mjs";
import { buildEngine, buildEngineFromProgram } from "../tools/wasm-engine.mjs";
import {
  ERROR_BACKGROUND,
  ERROR_EFFECT,
  ERROR_TYPE,
  ERROR_UNINITIALIZED,
  ERROR_UNKNOWN,
} from "../tools/wasm-quotations.mjs";


function engine(source, { stdin = [] } = {}) {
  const bytes = buildEngine(source).encode();
  assert.ok(WebAssembly.validate(bytes));
  return instantiate(bytes, { stdin });
}


function engineFromProgram(program) {
  const bytes = buildEngineFromProgram(program).encode();
  assert.ok(WebAssembly.validate(bytes));
  return instantiate(bytes, { stdin: [] });
}


function instantiate(bytes, { stdin }) {
  const stdout = [];
  const stderr = [];
  const remaining = [...stdin];
  let instance;
  const imports = {
    wasi_snapshot_preview1: {
      fd_write(fd, iovs, iovsLength, writtenPointer) {
        const memory = instance.exports.内存;
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          const chunk = new Uint8Array(memory.buffer, pointer, length);
          if (fd === 1) stdout.push(...chunk);
          else if (fd === 2) stderr.push(...chunk);
          total += length;
        }
        view.setUint32(writtenPointer, total, true);
        return 0;
      },
      fd_read(fd, iovs, iovsLength, readPointer) {
        const memory = instance.exports.内存;
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          const take = Math.min(length, remaining.length);
          new Uint8Array(memory.buffer, pointer, take).set(remaining.splice(0, take));
          total += take;
          if (take < length) break;
        }
        view.setUint32(readPointer, total, true);
        return 0;
      },
    },
  };
  instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), imports);
  return {
    ...instance.exports,
    文本: () => new TextDecoder().decode(Uint8Array.from(stdout)),
    错误文本: () => new TextDecoder().decode(Uint8Array.from(stderr)),
    字节: () => [...stdout],
  };
}


function values(exports) {
  const depth = exports.深();
  return Array.from({ length: depth }, (_, index) => exports.取载荷(index));
}


describe("B3.7 源码编译进 Wasm 运行时（第一步）", () => {
  test("整数字面量与栈操作", () => {
    const exports = engine("一 二 三 轮。");
    exports.主();
    assert.deepEqual(values(exports), [2n, 3n, 1n]);
    assert.equal(exports.取标签(0), 0n);
  });

  test("定义、调用与定义时序", () => {
    const exports = engine("词《倍》——复加毕。五倍。");
    exports.主();
    assert.deepEqual(values(exports), [10n]);

    const early = engine("甲。词《甲》——一毕。");
    assert.throws(() => early.主(), WebAssembly.RuntimeError);
    assert.equal(early.错误(), ERROR_UNINITIALIZED);

    const unknown = engine("《不存在》。");
    assert.throws(() => unknown.主(), WebAssembly.RuntimeError);
    assert.equal(unknown.错误(), ERROR_UNKNOWN);
  });

  test("引文与调、择、双", () => {
    const applied = engine("五[复加]调。");
    applied.主();
    assert.deepEqual(values(applied), [10n]);

    const chosen = engine("零[一][二]择。");
    chosen.主();
    assert.deepEqual(values(chosen), [2n]);

    const doubled = engine("五[复加][一加]双。");
    doubled.主();
    assert.deepEqual(values(doubled), [10n, 6n]);
  });

  test("嵌套引文", () => {
    const exports = engine("一[[二]调]调。");
    exports.主();
    assert.deepEqual(values(exports), [1n, 2n]);
  });

  test("减、比较与挑", () => {
    const cases = [
      ["七 二 减。", [5n]],
      ["二 三 <。", [1n]],
      ["三 二 <。", [0n]],
      ["三 二 >。", [1n]],
      ["二 二 ≥。", [1n]],
      ["二 三 ≤。", [1n]],
      ["二 二 =。", [1n]],
      ["二 三 =。", [0n]],
      ["一 二 三 一挑。", [1n, 2n, 3n, 2n]],
      ["一 零挑。", [1n, 1n]],
    ];
    for (const [source, expected] of cases) {
      const exports = engine(source);
      exports.主();
      assert.deepEqual(values(exports), expected, source);
    }
    const underflow = engine("一 一挑。");
    assert.throws(() => underflow.主(), WebAssembly.RuntimeError);
    assert.equal(underflow.错误(), ERROR_TYPE);
  });

  test("乘与输出", () => {
    const product = engine("六 七 乘。");
    product.主();
    assert.deepEqual(values(product), [42n]);

    const printed = engine("零！ -5！ 9223372036854775807！");
    printed.主();
    assert.equal(printed.文本(), "0\n-5\n9223372036854775807\n");
    assert.equal(printed.深(), 0);

    const square = engine("词《平方》——复乘毕。七平方！");
    square.主();
    assert.equal(square.文本(), "49\n");
  });

  test("向量字面量与长首尾单接取", () => {
    const cases = [
      ["{1 2 3}长。", [3n]],
      ["{1 2 3}首。", [1n]],
      ["{1 2 3}尾长。", [2n]],
      ["{1 2 3}尾首。", [2n]],
      ["九单长。", [1n]],
      ["九单首。", [9n]],
      ["{1 2}{3 4}接长。", [4n]],
      ["{1 2 3}一取。", [2n]],
      ["{{1 2} 3}零取长。", [2n]],
    ];
    for (const [source, expected] of cases) {
      const exports = engine(source);
      exports.主();
      assert.deepEqual(values(exports), expected, source);
    }
    for (const source of ["{}首。", "{1}五取。", "一 长。"]) {
      const exports = engine(source);
      assert.throws(() => exports.主(), WebAssembly.RuntimeError, source);
      assert.equal(exports.错误(), ERROR_TYPE, source);
    }
  });

  test("滤与映检查引文效果并处理向量", () => {
    const cases = [
      ["{1 2 3 4}[二大于]滤长。", [2n]],
      ["{1 2 3 4}[二大于]滤首。", [3n]],
      ["{1 2 3}[弃一]滤长。", [3n]],
      ["{1 2 3}[弃零]滤长。", [0n]],
      ["{1 2 3}[二乘]映长。", [3n]],
      ["{1 2 3}[二乘]映一取。", [4n]],
      ["{1 2 3}[二乘]映零取。", [2n]],
    ];
    for (const [source, expected] of cases) {
      const exports = engine(source);
      exports.主();
      assert.deepEqual(values(exports), expected, source);
    }

    const effect = engine("{1}[复]滤。");
    assert.throws(() => effect.主(), WebAssembly.RuntimeError);
    assert.equal(effect.错误(), ERROR_EFFECT);

    const background = engine("八 九{一}[弃换一]滤。");
    assert.throws(() => background.主(), WebAssembly.RuntimeError);
    assert.equal(background.错误(), ERROR_BACKGROUND);
  });

  test("添、片、置返回新向量并检查边界", () => {
    const cases = [
      ["{1 2}九添长。", [3n]],
      ["{1 2}九添二取。", [9n]],
      ["{1 2 3 4}一 三片长。", [2n]],
      ["{1 2 3 4}一 三片首。", [2n]],
      ["{1 2 3}一 九置一取。", [9n]],
      ["{1 2 3}一 九置零取。", [1n]],
    ];
    for (const [source, expected] of cases) {
      const exports = engine(source);
      exports.主();
      assert.deepEqual(values(exports), expected, source);
    }
    for (const source of ["{1}一 九置。", "{1}二 一片。", "{1}零 二片。", "一 九添。"]) {
      const exports = engine(source);
      assert.throws(() => exports.主(), WebAssembly.RuntimeError, source);
      assert.equal(exports.错误(), ERROR_TYPE, source);
    }
  });

  test("遍逐项执行并检查净效果", () => {
    const printed = engine("{1 2 3}[！]遍。");
    printed.主();
    assert.equal(printed.文本(), "1\n2\n3\n");
    assert.equal(printed.深(), 0);

    const background = engine("八{1 2}[弃]遍。");
    background.主();
    assert.deepEqual(values(background), [8n]);

    const effect = engine("{1}[复]遍。");
    assert.throws(() => effect.主(), WebAssembly.RuntimeError);
    assert.equal(effect.错误(), ERROR_EFFECT);

    const changed = engine("八 九{一}[弃换]遍。");
    assert.throws(() => changed.主(), WebAssembly.RuntimeError);
    assert.equal(changed.错误(), ERROR_BACKGROUND);
  });

  test("字符串字面量、输出、节与拼", () => {
    const text = engine("「你好」！");
    text.主();
    assert.equal(text.文本(), "你好\n");

    const bytes = engine("「言」节长。");
    bytes.主();
    assert.deepEqual(values(bytes), [3n]);

    const first = engine("「ab」节首。");
    first.主();
    assert.deepEqual(values(first), [97n]);

    const joined = engine("「言」「栈」拼！");
    joined.主();
    assert.equal(joined.文本(), "言栈\n");

    const mixed = engine("一！「甲」！二！");
    mixed.主();
    assert.equal(mixed.文本(), "1\n甲\n2\n");
  });

  test("码把 UTF-8 字符串解码为码点向量", () => {
    const cases = [
      ["「A」码长。", [1n]],
      ["「A」码首。", [65n]],
      ["「言」码首。", [35328n]],
      ["「😀」码首。", [128512n]],
      ["「a😀」码长。", [2n]],
      ["「a😀」码一取。", [128512n]],
    ];
    for (const [source, expected] of cases) {
      const exports = engine(source);
      exports.主();
      assert.deepEqual(values(exports), expected, source);
    }
  });

  test("字把码点向量编码为 UTF-8 字符串", () => {
    const cases = [
      ["{65}字！", "A\n"],
      ["{35328}字！", "言\n"],
      ["{128512}字！", "😀\n"],
      ["{97 128512}字！", "a😀\n"],
    ];
    for (const [source, expected] of cases) {
      const exports = engine(source);
      exports.主();
      assert.equal(exports.文本(), expected, source);
    }
    for (const source of ["{55296}字。", "{1114112}字。"]) {
      const exports = engine(source);
      assert.throws(() => exports.主(), WebAssembly.RuntimeError, source);
      assert.equal(exports.错误(), ERROR_TYPE, source);
    }
  });

  test("串重建 UTF-8 字符串并校验，截按码点切片", () => {
    const roundtrip = engine("「言栈😀」节串！");
    roundtrip.主();
    assert.equal(roundtrip.文本(), "言栈😀\n");

    const ascii = engine("{65 66}串！");
    ascii.主();
    assert.equal(ascii.文本(), "AB\n");

    for (const source of ["{255}串。", "{256}串。"]) {
      const exports = engine(source);
      assert.throws(() => exports.主(), WebAssembly.RuntimeError, source);
      assert.equal(exports.错误(), ERROR_TYPE, source);
    }

    const slices = [
      ["「a😀b」一 二截！", "😀\n"],
      ["「a😀b」零 三截！", "a😀b\n"],
      ["「a😀b」零 零截！", "\n"],
    ];
    for (const [source, expected] of slices) {
      const exports = engine(source);
      exports.主();
      assert.equal(exports.文本(), expected, source);
    }
    const invalid = engine("「a😀b」二 一截。");
    assert.throws(() => invalid.主(), WebAssembly.RuntimeError);
    assert.equal(invalid.错误(), ERROR_TYPE);
  });

  test("写与警输出字符串或字节向量", () => {
    const text = engine("「甲」写「乙」写。");
    text.主();
    assert.equal(text.文本(), "甲乙");

    const warning = engine("「警告」警。");
    warning.主();
    assert.equal(warning.错误文本(), "警告");
    assert.equal(warning.文本(), "");

    const bytes = engine("{0 255}写。");
    bytes.主();
    assert.deepEqual(bytes.字节(), [0, 255]);

    for (const source of ["{256}写。", "一 写。"]) {
      const exports = engine(source);
      assert.throws(() => exports.主(), WebAssembly.RuntimeError, source);
      assert.equal(exports.错误(), ERROR_TYPE, source);
    }
  });

  test("读从 stdin 取字符串", () => {
    const text = engine("读！", { stdin: [...new TextEncoder().encode("言栈")] });
    text.主();
    assert.equal(text.文本(), "言栈\n");

    const empty = engine("读！");
    empty.主();
    assert.equal(empty.文本(), "\n");

    const length = engine("读码长！", { stdin: [...new TextEncoder().encode("言栈😀")] });
    length.主();
    assert.equal(length.文本(), "3\n");
  });

  test("= 按类型比较：整数按值、字符串按内容、引文/向量按同一性", () => {
    const cases = [
      ["一 一 =。", [1n]],
      ["一 二 =。", [0n]],
      ["「甲」「甲」=。", [1n]],
      ["「甲」「乙」=。", [0n]],
      ["「言栈😀」「言栈😀」=。", [1n]],
      ["{1}{1}=。", [0n]],
      ["{1}复=。", [1n]],
      ["一「一」=。", [0n]],
    ];
    for (const [source, expected] of cases) {
      const exports = engine(source);
      exports.主();
      assert.deepEqual(values(exports), expected, source);
    }
  });

  test("向量与引文经通用格式化输出", () => {
    const vector = engine("{1 「b」 {2}}！");
    vector.主();
    assert.equal(vector.文本(), "{1 「b」 {2}}\n");

    const nested = engine("{{{1}}}！");
    nested.主();
    assert.equal(nested.文本(), "{{{1}}}\n");

    const quotation = engine("[]！");
    quotation.主();
    assert.equal(quotation.文本(), "[引文]\n");
  });

  test("超出 i64 的字面量走大整数路径", () => {
    const exports = engine("18446744073709551616！");
    exports.主();
    assert.equal(exports.文本(), "18446744073709551616\n");

    const negative = engine("-999999999999999999999999999999！");
    negative.主();
    assert.equal(negative.文本(), "-999999999999999999999999999999\n");
  });

  test("大整数参与算术、比较、相等与条件", () => {
    const cases = [
      ["9223372036854775807 1加！", "9223372036854775808\n"],
      ["-9223372036854775808 1减！", "-9223372036854775809\n"],
      ["-9223372036854775808 -1乘！", "9223372036854775808\n"],
      ["9223372036854775807 1加 1减 9223372036854775807 =！", "1\n"],
      ["9223372036854775807 1加 9223372036854775807 >！", "1\n"],
      ["-9223372036854775808 1减 -9223372036854775808 <！", "1\n"],
      ["9223372036854775807 1加？「大」！；「小」！；。", "大\n"],
      ["0？「大」！；「小」！；。", "小\n"],
      ["9223372036854775807 1加[「真」][「假」]择！", "真\n"],
      ["{1 2 3}[9223372036854775807 1加乘]滤长！", "3\n"],
      ["{1 2 3}[弃零]滤长！", "0\n"],
    ];
    for (const [source, expected] of cases) {
      const exports = engine(source);
      exports.主();
      assert.equal(exports.文本(), expected, source);
    }
  });

  test("同一源码两次编码逐字节一致", () => {
    const source = "词《倍》——复加毕。五倍[复加]调。";
    assert.deepEqual(buildEngine(source).encode(), buildEngine(source).encode());
  });

  test("模块图链接后的 IR 可直接编译执行", () => {
    const entry = fileURLToPath(new URL("../examples/modules/main.yan", import.meta.url));
    const program = linkModules(loadModuleGraph(entry));
    const exports = engineFromProgram(program);
    exports.主();
    assert.equal(exports.文本(), "{1 3 3 5 9}\n");
    assert.deepEqual(
      buildEngineFromProgram(program).encode(),
      buildEngineFromProgram(program).encode(),
    );
  });
});
