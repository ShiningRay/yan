import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import { Interpreter, Lexer, Parser } from "../yanstack.mjs";
import {
  OP,
  WasmModule,
  call,
  encodeSigned,
  encodeUnsigned,
  i32Const,
  localGet,
} from "../tools/wasm-encoder.mjs";
import { FunctionTable, buildFunctionTable } from "../tools/wasm-symbols.mjs";
import { compileAndRunSubset, compileSubsetBytes } from "../tools/wasm-backend.mjs";
import { compileProgramBytes, runProgramSource } from "../tools/wasm-program.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WASM_CLI = fileURLToPath(new URL("../tools/wasm-cli.mjs", import.meta.url));


function decodeUnsigned(bytes) {
  let value = 0n;
  let shift = 0n;
  for (const byte of bytes) {
    value |= BigInt(byte & 0x7f) << shift;
    shift += 7n;
    if ((byte & 0x80) === 0) return value;
  }
  throw new Error("截断的无符号 LEB128");
}


function decodeSigned(bytes) {
  let value = 0n;
  let shift = 0n;
  let last = 0;
  for (const byte of bytes) {
    last = byte;
    value |= BigInt(byte & 0x7f) << shift;
    shift += 7n;
    if ((byte & 0x80) === 0) break;
  }
  if ((last & 0x40) !== 0) value |= -1n << shift;
  return value;
}


function parse(source) {
  return new Parser(new Lexer(source, "<wasm测试>").tokenize()).parse();
}


function containsBytes(haystack, needle) {
  outer: for (let index = 0; index + needle.length <= haystack.length; index += 1) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) continue outer;
    }
    return true;
  }
  return false;
}


describe("B2.1 Wasm 模块编码器", () => {
  test("LEB128 已知向量与往返", () => {
    assert.deepEqual(encodeUnsigned(0), [0x00]);
    assert.deepEqual(encodeUnsigned(624485), [0xe5, 0x8e, 0x26]);
    assert.deepEqual(encodeUnsigned(2n ** 32n - 1n), [0xff, 0xff, 0xff, 0xff, 0x0f]);
    assert.deepEqual(encodeSigned(0), [0x00]);
    assert.deepEqual(encodeSigned(-1), [0x7f]);
    assert.deepEqual(encodeSigned(64), [0xc0, 0x00]);
    assert.deepEqual(encodeSigned(-123456), [0xc0, 0xbb, 0x78]);

    for (const value of [0n, 1n, 127n, 128n, 624485n, 2n ** 32n - 1n]) {
      assert.equal(decodeUnsigned(encodeUnsigned(value)), value);
    }
    for (const value of [-(2n ** 63n), -123456n, -1n, 0n, 63n, 64n, 2n ** 31n - 1n, 2n ** 63n - 1n]) {
      assert.equal(decodeSigned(encodeSigned(value)), value);
    }
  });

  test("整数加法函数可验证、可实例化、可调用", () => {
    const module = new WasmModule();
    const type = module.addType(["i32", "i32"], ["i32"]);
    const add = module.addFunction(type, [], [...localGet(0), ...localGet(1), OP.i32Add]);
    module.addExport("加", "func", add);
    const bytes = module.encode();
    assert.ok(WebAssembly.validate(bytes));
    const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes));
    assert.equal(instance.exports.加(2, 3), 5);
  });

  test("导入函数先于本地函数编号并可调用", () => {
    const calls = [];
    const module = new WasmModule();
    const logType = module.addType(["i32"], []);
    const log = module.addFunctionImport("env", "log", logType);
    const mainType = module.addType(["i32"], ["i32"]);
    const main = module.addFunction(mainType, [], [...localGet(0), ...call(log), ...localGet(0)]);
    module.addExport("主", "func", main);
    const bytes = module.encode();
    assert.ok(WebAssembly.validate(bytes));
    const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), {
      env: { log: (value) => calls.push(value) },
    });
    assert.equal(instance.exports.主(7), 7);
    assert.deepEqual(calls, [7]);
  });

  test("内存导出与数据段", () => {
    const text = new TextEncoder().encode("言栈");
    const module = new WasmModule();
    module.addMemory(1);
    module.addData(text, 16);
    module.addExport("内存", "memory", 0);
    const bytes = module.encode();
    assert.ok(WebAssembly.validate(bytes));
    const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes));
    const memory = new Uint8Array(instance.exports.内存.buffer);
    assert.deepEqual([...memory.slice(16, 16 + text.length)], [...text]);
  });

  test("非法类型索引与越界导出不能通过验证", () => {
    const badType = new WasmModule();
    badType.addFunction(99, [], []);
    badType.addExport("坏", "func", 0);
    assert.equal(WebAssembly.validate(badType.encode()), false);

    const badExport = new WasmModule();
    const type = badExport.addType([], []);
    badExport.addFunction(type, [], []);
    badExport.addExport("越界", "func", 5);
    assert.equal(WebAssembly.validate(badExport.encode()), false);
  });

  test("编码确定：同一模块两次编码逐字节一致", () => {
    const module = new WasmModule();
    const type = module.addType([], ["i32"]);
    const constant = module.addFunction(type, [], [...i32Const(42)]);
    module.addExport("常数", "func", constant);
    assert.deepEqual(module.encode(), module.encode());
  });
});


describe("Wasm 工具静态检查", () => {
  test("所有 OP 引用都在编码器中定义", () => {
    const files = [
      "wasm-engine.mjs",
      "wasm-quotations.mjs",
      "wasm-bigint.mjs",
      "wasm-objects.mjs",
      "wasm-stack.mjs",
      "wasm-values.mjs",
      "wasm-program.mjs",
      "wasm-backend.mjs",
    ];
    for (const file of files) {
      const text = readFileSync(new URL(`../tools/${file}`, import.meta.url), "utf8");
      for (const match of text.matchAll(/OP\.(\w+)/g)) {
        assert.ok(match[1] in OP, `${file}: 缺少 OP.${match[1]}`);
      }
    }
  });
});


describe("B2.2 函数符号分配", () => {
  test("按源码顺序分配索引并支持前向引用", () => {
    const table = new FunctionTable();
    table.declare("甲");
    table.declare("乙");
    table.seal();
    assert.equal(table.indexOf("乙"), 1);
    assert.equal(table.indexOf("甲"), 0);
    assert.deepEqual(table.names(), ["甲", "乙"]);
  });

  test("自递归与互递归都能解析到自身索引", () => {
    const table = buildFunctionTable(parse("词《甲》——乙毕。词《乙》——甲毕。"));
    assert.equal(table.indexOf("甲"), 0);
    assert.equal(table.indexOf("乙"), 1);
  });

  test("重复定义报出两处位置", () => {
    const table = new FunctionTable();
    table.declare("甲", { line: 1, column: 1 });
    assert.throws(
      () => table.declare("甲", { line: 1, column: 10 }),
      /重复定义《甲》.*1:1.*1:10/,
    );
  });

  test("封存前不能解析、封存后不能声明", () => {
    const table = new FunctionTable();
    table.declare("甲");
    assert.throws(() => table.indexOf("甲"), /尚未封存/);
    table.seal();
    assert.throws(() => table.declare("乙"), /已封存/);
    assert.throws(() => table.indexOf("丙"), /未知用户词《丙》/);
  });

  test("同一程序两次建表结果一致", () => {
    const program = parse("词《甲》——一毕。词《乙》——二毕。");
    const first = buildFunctionTable(program);
    const second = buildFunctionTable(program);
    assert.deepEqual(first.names(), second.names());
    assert.equal(first.indexOf("乙"), second.indexOf("乙"));
  });
});


describe("B2.3 i64 算术与比较试点", () => {
  function reference(source) {
    const interpreter = new Interpreter({ write: () => {} });
    return interpreter.run(source, "<参考>").at(-1);
  }

  const CASES = [
    "七 二 加。",
    "七 二 减。",
    "6 7 乘。",
    "2 3 >。",
    "3 2 >。",
    "2 3 <。",
    "3 2 <。",
    "2 2 ≥。",
    "2 3 ≥。",
    "2 2 ≤。",
    "2 3 =。",
    "2 2 =。",
    "-5 3 乘。",
    "1 2 加 3 乘。",
    "2 3 < 5 加。",
    "9223372036854775807 1 减。",
  ];

  test("与 Node 参考结果逐例一致", () => {
    for (const source of CASES) {
      assert.equal(compileAndRunSubset(source), reference(source), source);
    }
  });

  test("产物可验证并带试点标注", () => {
    const bytes = compileSubsetBytes("一 二 加。");
    assert.ok(WebAssembly.validate(bytes));
    assert.ok(containsBytes(bytes, new TextEncoder().encode("yanstack.pilot")));
    assert.ok(containsBytes(bytes, new TextEncoder().encode("非任意精度")));
  });

  test("超出 i64 或完整语义能力时明确拒绝", () => {
    assert.throws(() => compileAndRunSubset("9223372036854775808。"), /超出 i64/);
    assert.throws(() => compileAndRunSubset("-9223372036854775809。"), /超出 i64/);
    assert.throws(() => compileAndRunSubset("「文」。"), /只支持整数字面量/);
    assert.throws(() => compileAndRunSubset("七！"), /不支持原语「！」/);
    assert.throws(() => compileAndRunSubset("词《甲》——一毕。"), /不支持 definition 节点/);
    assert.throws(() => compileAndRunSubset("一 二。"), /恰好留下一个值/);
    assert.throws(() => compileAndRunSubset("加。"), /需要两个操作数/);
  });
});


describe("B2.4 条件与调用（内存栈试点）", () => {
  function reference(source) {
    const interpreter = new Interpreter({ write: () => {} });
    return interpreter.run(source, "<参考>");
  }

  const CASES = [
    "一？一；二；。",
    "零？一；二；。",
    "一？；二；。",
    "零？一；；。",
    "一？一？10；20；；30；。",
    "零？一？10；20；；30；。",
    "一 二 >？10；20；。",
    "词《平方》——复乘毕。七平方。",
    "词《甲》——乙毕。词《乙》——42毕。甲。",
    "词《阶乘》——复一大于？复一减《阶乘》乘；弃一；毕。五《阶乘》。",
    "词《阶乘》——复一大于？复一减《阶乘》乘；弃一；毕。10《阶乘》。",
    "一 二 三。",
    "一 二 换。",
    "一 二 三 轮。",
    "一 二 加 三 乘。",
    "-5 三 乘。",
  ];

  test("与 Node 参考栈逐值一致", () => {
    for (const source of CASES) {
      assert.deepEqual(runProgramSource(source).stack, reference(source), source);
    }
  });

  test("产物可验证并带试点标注", () => {
    const bytes = compileProgramBytes("一。");
    assert.ok(WebAssembly.validate(bytes));
    assert.ok(containsBytes(bytes, new TextEncoder().encode("yanstack.program-pilot")));
    assert.ok(containsBytes(bytes, new TextEncoder().encode("非任意精度")));
    assert.deepEqual(compileProgramBytes("一。"), compileProgramBytes("一。"));
  });

  test("未试点能力明确拒绝", () => {
    assert.throws(() => runProgramSource("「文」弃。"), /只支持整数字面量或直接的字符串输出/);
    assert.throws(() => runProgramSource("一 二 长。"), /不支持原语「长」/);
    assert.throws(() => runProgramSource("一[二]调。"), /不支持 quotation 节点/);
    assert.throws(() => runProgramSource("一 一挑。"), /不支持原语「挑」/);
    assert.throws(() => runProgramSource("9223372036854775808。"), /超出 i64/);
  });
});


describe("B2.5 WASI 输出", () => {
  function capture(source) {
    let out = "";
    let err = "";
    const result = runProgramSource(source, {
      stdout: (text) => {
        out += text;
      },
      stderr: (text) => {
        err += text;
      },
    });
    return { ...result, out, err };
  }

  function referenceOutput(source) {
    let out = "";
    const interpreter = new Interpreter({
      write: (chunk) => {
        out += chunk;
      },
    });
    interpreter.run(source, "<参考>");
    return out;
  }

  const CASES = [
    "七 二 加！",
    "零！",
    "-5 三 乘！",
    "9223372036854775807！",
    "-9223372036854775808！",
    "一！二！三！",
    "「你好，言栈」！",
    "词《评级》——复60大于等于？「及格」！；「不及格」！；弃毕。75评级。55评级。",
    "词《阶乘》——复一大于？复一减《阶乘》乘；弃一；毕。10《阶乘》！",
  ];

  test("stdout 字节与 Node 参考一致", () => {
    for (const source of CASES) {
      assert.equal(capture(source).out, referenceOutput(source), source);
    }
  });

  test("数据栈下溢写 stderr 并 trap", () => {
    let err = "";
    assert.throws(
      () =>
        runProgramSource("弃。", {
          stderr: (text) => {
            err += text;
          },
        }),
      WebAssembly.RuntimeError,
    );
    assert.match(err, /数据栈下溢/);
  });
});


describe("B2.6 试点 demo 差分", () => {
  test("Node 与 Wasm 试点 CLI 对 pilot/cases 零差异", () => {
    const backend = JSON.stringify({
      name: "wasm-pilot",
      command: [process.execPath, WASM_CLI],
    });
    const result = spawnSync(
      process.execPath,
      ["tools/diff-runner.mjs", "--cases", "pilot/cases", "--right", backend],
      { cwd: ROOT, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /3 例无差异/);
  });

  test("试点产物可写盘且两次构建逐字节一致", () => {
    const dir = mkdtempSync(join(tmpdir(), "yanstack-pilot-"));
    const artifacts = ["a.wasm", "b.wasm"].map((name) => join(dir, name));
    for (const artifact of artifacts) {
      const result = spawnSync(
        process.execPath,
        [WASM_CLI, "pilot/cases/square/source.yan", "--out", artifact],
        { cwd: ROOT, encoding: "utf8" },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, "49\n9\n");
    }
    assert.deepEqual(readFileSync(artifacts[0]), readFileSync(artifacts[1]));
  });
});
