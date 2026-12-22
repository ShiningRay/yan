import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { Interpreter } from "../yanstack.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIBS = [
  "lib/unicode.yan",
  "lib/lexer-full.yan",
  "lib/parser-full.yan",
  "lib/compiler-full.yan",
  "lib/semantics-full.yan",
]
  .map((file) => readFileSync(join(ROOT, file), "utf8"))
  .join("\n");

const toJs = (value) =>
  value && value.kind === "vector" ? value.items.map(toJs) : value;


function evaluate(source, stdin = "") {
  const interpreter = new Interpreter({ write: () => {}, read: () => "" });
  const stack = interpreter.run(
    `${LIBS}\n「${source}」 「${stdin}」 执行源。`,
    "<求值测试>",
  ).map(toJs);
  assert.equal(stack.length, 1, "执行源应只留下一个结果值");
  return stack[0];
}

const decode = (bytes) => Buffer.from(bytes.map(Number)).toString("utf8");

// 把任意源码安全嵌入外层言栈字符串字面量。
function sourceExpr(source) {
  let expr = "「」";
  let buffer = "";
  const flush = () => {
    if (buffer) {
      expr += ` 「${buffer}」 拼`;
      buffer = "";
    }
  };
  for (const char of source) {
    if (char === "」" || char === "\n" || char === "\r") {
      flush();
      expr += char === "」" ? " 引终 拼" : char === "\n" ? " 行文 拼" : " {13} 字 拼";
    } else {
      buffer += char;
    }
  }
  flush();
  return expr;
}

function evaluateSource(source, stdin = "") {
  const interpreter = new Interpreter({ write: () => {}, read: () => "" });
  const stack = interpreter.run(
    `${LIBS}\n${sourceExpr(source)} ${sourceExpr(stdin)} 执行源。`,
    "<求值测试>",
  ).map(toJs);
  assert.equal(stack.length, 1, "执行源应只留下一个结果值");
  return stack[0];
}


describe("B4.4 自写语义求值器（进行中）", () => {
  test("字面量、加法与输出", () => {
    const result = evaluate("一 二加！");
    assert.equal(Number(result[0]), 1);
    const state = result[1];
    assert.equal(decode(state[2]), "3\n");
    assert.equal(decode(state[3]), "");
    assert.deepEqual(state[0], []);
  });

  test("读入与换行输出", () => {
    const result = evaluate("读！", "hello");
    assert.equal(Number(result[0]), 1);
    assert.equal(decode(result[1][2]), "hello\n");
  });

  test("顶层栈保留整数包装", () => {
    const result = evaluate("一 二加。");
    assert.equal(Number(result[0]), 1);
    assert.deepEqual(result[1][0], [[0n, 3n]]);
  });

  test("调与择执行引文", () => {
    assert.equal(decode(evaluateSource("[一 二加] 调！")[1][2]), "3\n");
    assert.equal(decode(evaluateSource("零 [一] [二] 择！")[1][2]), "2\n");
    assert.equal(decode(evaluateSource("一 [一] [二] 择！")[1][2]), "1\n");
  });

  test("映、滤、遍组合子", () => {
    assert.equal(decode(evaluateSource("{1 2 3} [二乘] 映！")[1][2]), "{2 4 6}\n");
    assert.equal(decode(evaluateSource("{1 2 3} [二 >] 滤！")[1][2]), "{3}\n");
    assert.equal(decode(evaluateSource("{1 2 3} [！] 遍。")[1][2]), "1\n2\n3\n");
  });

  test("字符串与字节原语", () => {
    assert.equal(decode(evaluateSource("「ab」 节 长！")[1][2]), "2\n");
    assert.equal(decode(evaluateSource("「hello」 一 三截！")[1][2]), "el\n");
    assert.equal(decode(evaluateSource("「ab」 「cd」 拼！")[1][2]), "abcd\n");
    assert.equal(decode(evaluateSource("「a」 码 字！")[1][2]), "a\n");
    assert.equal(decode(evaluateSource("{97 98} 串！")[1][2]), "ab\n");
  });

  test("写与警分别进入标准输出和标准错误", () => {
    const written = evaluateSource("「hi」 写。");
    assert.equal(Number(written[0]), 1);
    assert.equal(decode(written[1][2]), "hi");
    assert.equal(decode(written[1][3]), "");
    const warned = evaluateSource("「x」 警。");
    assert.equal(Number(warned[0]), 1);
    assert.equal(decode(warned[1][2]), "");
    assert.equal(decode(warned[1][3]), "x");
  });

  test("双组合子", () => {
    assert.equal(decode(evaluateSource("五 [一加] [二乘] 双 ！ ！")[1][2]), "10\n6\n");
    const bad = evaluateSource("五 [一加] [一] 双。");
    assert.equal(Number(bad[0]), 0);
    assert.equal(bad[1][1], "「双」的第二个引文必须具有(甲--乙)栈效果");
  });

  test("串严格校验 UTF-8", () => {
    assert.equal(decode(evaluateSource("{228 184 173} 串！")[1][2]), "中\n");
    const bad = evaluateSource("{228 184} 串！");
    assert.equal(Number(bad[0]), 0);
    assert.equal(bad[1][1], "「串」的字节不是合法 UTF-8");
    const overlong = evaluateSource("{224 128 128} 串！");
    assert.equal(Number(overlong[0]), 0);
    assert.equal(overlong[1][1], "「串」的字节不是合法 UTF-8");
  });

  test("黄金语料 33 例与参考输出/诊断一致", () => {
    const corpus = join(ROOT, "corpus", "cases");
    let checked = 0;
    for (const name of readdirSync(corpus)) {
      if (name === "cli_missing_file" || name === "cli_usage") continue;
      const expected = JSON.parse(
        readFileSync(join(corpus, name, "expected.json"), "utf8"),
      );
      if (expected.exitCode === 2) continue;
      const source = readFileSync(join(corpus, name, "source.yan"), "utf8");
      const result = evaluateSource(source, expected.stdin ?? "");
      if (expected.exitCode === 0) {
        assert.equal(Number(result[0]), 1, `${name} 应成功`);
        assert.equal(decode(result[1][2]), expected.stdout, `${name} stdout`);
        assert.equal(decode(result[1][3]), expected.stderr, `${name} stderr`);
      } else {
        assert.equal(Number(result[0]), 0, `${name} 应失败`);
        const match = expected.stderr.match(
          /^(.*?)：source\.yan:(\d+):(\d+): (.*)\n?$/s,
        );
        assert.ok(match, `${name} 诊断格式`);
        const [, category, line, column, messageRaw] = match;
        const message = messageRaw.replace(/\n$/, "");
        const diagnostic = result[1];
        assert.equal(diagnostic[1], message, `${name} 消息`);
        assert.equal(String(diagnostic[2]), line, `${name} 行`);
        assert.equal(String(diagnostic[3]), column, `${name} 列`);
        if (category === "运行错误") {
          assert.equal(diagnostic[0], "运行错误", `${name} 类别`);
        } else {
          assert.equal(diagnostic[0], "错", `${name} 类别`);
        }
      }
      checked += 1;
    }
    assert.equal(checked, 33);
  });
});
