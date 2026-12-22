import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { Interpreter, Lexer, YanSyntaxError } from "../yanstack.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const UNICODE = readFileSync(new URL("../lib/unicode.yan", import.meta.url), "utf8");
const LIBRARY = readFileSync(new URL("../lib/lexer-full.yan", import.meta.url), "utf8");
const PROGRAM = `${UNICODE}\n${LIBRARY}\n读切分。`;


const toJs = (value) =>
  value && value.kind === "vector" ? value.items.map(toJs) : value;


function tokenize(text) {
  const interpreter = new Interpreter({ write: () => {}, read: () => text });
  const stack = interpreter.run(PROGRAM, "<词法测试>");
  return toJs(stack.at(-1));
}


function reference(text) {
  try {
    return [1, new Lexer(text, "<参考>").tokenize()];
  } catch (error) {
    if (!(error instanceof YanSyntaxError)) throw error;
    const token = error.token;
    return [0, ["错", error.messageDetail, token.line, token.column]];
  }
}


const scalar = (value) => (typeof value === "bigint" ? value.toString() : String(value));


// 统一成 [类别, 值, 行, 列] 的纯文本形状。
function shape(tokens) {
  return tokens.map((token) =>
    Array.isArray(token)
      ? token.map(scalar)
      : [token.kind, scalar(token.value), scalar(token.line), scalar(token.column)],
  );
}


function check(text) {
  const [ok, ...rest] = tokenize(text);
  const [refOk, refValue] = reference(text);
  assert.equal(Number(ok), refOk, `成功标志不一致：${JSON.stringify(text)}`);
  assert.deepEqual(
    shape(rest[0]),
    shape(refValue),
    `${ok === 1n ? "令牌" : "诊断"}不一致：${JSON.stringify(text)}`,
  );
}


const SAMPLES = [
  "",
  " ",
  "\n\t\r\n",
  "一 二加。",
  "12 「你好」 《甲》 -3",
  "大于等于 小于 大于 小于等于",
  "1 2 3 4 5 6 7 8 9 10",
  "甲:词 乙:丙",
  "甲:乙",
  "甲:",
  "# 注释\n一 # 尾注释",
  "、 ， 分隔",
  "词《平方》——复乘毕。三平方！",
  "{1 2 3} [复加] 调",
  "「多行\n字符串」",
  "「未闭合",
  "《未闭合",
  "《》",
  "《甲《乙》",
  "( 无法识别",
  "😀 一",
  "「😀」",
  "a_b_c 词名",
  "123456789012345678901234567890 -98765432109876543210",
  "一\r\n二\r三",
  "？；[]{}毕",
];


describe("B4.1 自写完整词法分析", () => {
  test("固定样例与参考 Lexer 一致", () => {
    for (const sample of SAMPLES) {
      try {
        check(sample);
      } catch (error) {
        error.message = `${error.message}\n样例：${JSON.stringify(sample)}`;
        throw error;
      }
    }
  });

  test("黄金语料全部源码与参考 Lexer 一致", () => {
    const dir = join(ROOT, "corpus", "cases");
    const names = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    let count = 0;
    for (const name of names) {
      const path = join(dir, name, "source.yan");
      let source;
      try {
        source = readFileSync(path, "utf8");
      } catch {
        continue;
      }
      try {
        check(source);
      } catch (error) {
        error.message = `${error.message}\n语料：${name}`;
        throw error;
      }
      count += 1;
    }
    assert.ok(count >= 30, `只检查到 ${count} 个语料源码`);
  });
});
