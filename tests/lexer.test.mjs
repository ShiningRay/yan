import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import { Interpreter } from "../yanstack.mjs";


const LIBRARY = readFileSync(new URL("../lib/lexer.yan", import.meta.url), "utf8");


function execute(program) {
  let output = "";
  const interpreter = new Interpreter({
    write: (chunk) => {
      output += chunk;
    },
  });
  const stack = interpreter.run(LIBRARY + program, "<词法测试>");
  return { stack, output };
}


// 把任意源码文本作为码点向量字面量嵌入言栈程序，避免字符串嵌套与转义限制。
function sourceLiteral(text) {
  const codePoints = [...text].map((char) => char.codePointAt(0)).join(" ");
  return `{${codePoints}}字`;
}


function tokenize(text) {
  return execute(`${sourceLiteral(text)}切分！`).output.trimEnd();
}


describe("G1 最小词法链路", () => {
  test("源码字符串先转码点再切分为令牌", () => {
    assert.equal(
      tokenize("一 二加。"),
      "{1 {{「裸」 「一」 1 1} {「裸」 「二加」 1 3} {「符」 12290 1 5}}}",
    );
  });

  test("数字、字符串与书名号词名", () => {
    assert.equal(
      tokenize("12 「你好」 《甲》 -3"),
      "{1 {{「数」 12 1 1} {「串」 「你好」 1 4} {「词」 「甲」 1 9} {「数」 -3 1 13}}}",
    );
  });

  test("行号列号按码点推进并处理换行与 CRLF", () => {
    assert.equal(tokenize("一\n二"), "{1 {{「裸」 「一」 1 1} {「裸」 「二」 2 1}}}");
    assert.equal(
      tokenize("一\r\n二\r三"),
      // 最小链路只在 LF 处计行：CRLF 正确，孤立 CR 按空白处理。
      "{1 {{「裸」 「一」 1 1} {「裸」 「二」 2 1} {「裸」 「三」 2 3}}}",
    );
    assert.equal(
      tokenize("😀 一"),
      "{1 {{「裸」 「😀」 1 1} {「裸」 「一」 1 3}}}",
    );
  });

  test("注释与空白不产生令牌", () => {
    assert.equal(tokenize("# 注释\n一 "), "{1 {{「裸」 「一」 2 1}}}");
    assert.equal(tokenize("  \t "), "{1 {}}");
  });

  test("非法输入产生结构化诊断并停止", () => {
    assert.equal(tokenize("「未闭合"), "{0 {「错」 「未闭合字符串」 1 1}}");
    assert.equal(tokenize("《未闭合"), "{0 {「错」 「未闭合词名」 1 1}}");
    assert.equal(tokenize("」 一"), "{0 {「错」 「孤立的收尾括号」 1 1}}");
    assert.equal(tokenize("- 5"), "{0 {「错」 「负号后缺少数字」 1 1}}");
    assert.equal(tokenize("「多行\n字符串」"), "{0 {「错」 「字符串不能跨行」 1 1}}");
  });

  test("诊断与令牌使用同一四字段表示", () => {
    const result = execute(`${sourceLiteral("「未闭合")}切分 尾 首 首！`);
    assert.equal(result.output, "错\n");
  });
});
