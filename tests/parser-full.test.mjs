import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { Interpreter, Lexer, Parser } from "../yanstack.mjs";
import { render, snapshot } from "../tools/ast-snapshot.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIBS = ["lib/unicode.yan", "lib/lexer-full.yan", "lib/parser-full.yan"]
  .map((file) => readFileSync(join(ROOT, file), "utf8"))
  .join("\n");
const PROGRAM = `${LIBS}\n句析。`;
const FLAT_PROGRAM = `${LIBS}\n平析续。`;


const toJs = (value) =>
  value && value.kind === "vector" ? value.items.map(toJs) : value;


function parse(text) {
  const interpreter = new Interpreter({ write: () => {}, read: () => text });
  return toJs(interpreter.run(PROGRAM, "<句法测试>").at(-1));
}


// 帧驱动的平坦项列表：列表由 对 尾递归拼成（对 在向量上等价于连接）。
function flatParse(text) {
  const interpreter = new Interpreter({ write: () => {}, read: () => text });
  const result = toJs(interpreter.run(FLAT_PROGRAM, "<句法测试>").at(-1));
  assert.equal(Number(result[0]), 1, `解析失败：${text}`);
  return result[1];
}


function referenceItems(text) {
  const program = new Parser(new Lexer(text, "<参考>").tokenize()).parse();
  return program.map((node) => {
    const value =
      node.kind === "literal"
        ? node.value
        : node.kind === "primitive" || node.kind === "call"
          ? node.name
          : node.kind === "bare"
            ? node.text
            : `${node.alias}:${node.name}`;
    return [node.kind, String(value), String(node.token.line), String(node.token.column)];
  });
}


function shapeNodes(nodes) {
  return nodes.map((node) => node.map((field) => (typeof field === "bigint" ? field.toString() : String(field))));
}


function position(node) {
  const line = node[2];
  return ` @${line}:${node[3]}`;
}


function literalEntry(value, withPosition = null) {
  return {
    head: `literal${withPosition === null ? "" : position(withPosition)}`,
    value: typeof value === "bigint" ? String(value) : JSON.stringify(value),
    children: [],
  };
}


function rawValue(value) {
  return Array.isArray(value) ? entry(value) : literalEntry(value);
}


function entry(node) {
  const [kind, value, , , children] = node;
  switch (kind) {
    case "literal":
      return literalEntry(value, node);
    case "primitive":
      return { head: `primitive${position(node)}`, value: JSON.stringify(value), children: [] };
    case "call":
      return { head: `call${position(node)}`, value: JSON.stringify(value), children: [] };
    case "qualifiedCall":
      return {
        head: `qualified-call${position(node)}`,
        value: JSON.stringify(value),
        children: [],
      };
    case "bare":
      return { head: `bare${position(node)}`, value: JSON.stringify(value), children: [] };
    case "definition":
    case "public-definition":
      return {
        head: `${kind}${position(node)}`,
        value: JSON.stringify(value),
        children: children.map(entry),
      };
    case "conditional":
      return {
        head: `conditional${position(node)}`,
        value: "",
        children: [
          { head: "then", value: "", children: children[0].map(entry) },
          { head: "else", value: "", children: children[1].map(entry) },
        ],
      };
    case "quotation":
      return { head: `quotation${position(node)}`, value: "", children: children.map(entry) };
    case "vector":
      return { head: `vector${position(node)}`, value: "", children: children.map(rawValue) };
    default:
      throw new Error(`未知节点 ${kind}`);
  }
}


function mySnapshot(text) {
  const result = parse(text);
  assert.equal(Number(result[0]), 1, `解析失败：${text}`);
  return `${render({ head: "program", value: "", children: result[1].map(entry) })}\n`;
}


const SAMPLES = [
  "一 二加。",
  "词《平方》——复乘毕。三平方！",
  "[1 2]！",
  "{1 {2 3}}！",
  "大于等于 小于。",
  "甲:乙 丙:丁。",
  "一？二；三；。",
  "词《甲》——一毕。甲！",
  "公词《乙》——复长零大于？一；零；毕。",
  "一？；「假」！；。",
  "{1 {2 {3}} 「字」}。",
  "词《问》——一？「真」！；「假」！；毕。问！",
];


describe("B4.2 自写句法分析", () => {
  test("帧驱动平坦项列表与参考令牌一致", () => {
    for (const sample of [
      "一 二",
      "12 「你好」 《甲》 -3",
      "大于等于 小于 大于",
      "甲:乙",
      "1 2 3",
      "复加乘！",
      "9007199254740993 2乘",
      "一 二加",
    ]) {
      const source = `${sample}！`;
      const mine = shapeNodes(flatParse(source)).map((node) => node.slice(0, 4));
      assert.deepEqual(mine, referenceItems(source), sample);
    }
  });

  test("固定样例的 AST 快照与参考一致", () => {
    for (const sample of SAMPLES) {
      assert.equal(mySnapshot(sample), snapshot(sample), `样例：${JSON.stringify(sample)}`);
    }
  });

  test("黄金语料全部源码的 AST 快照与参考一致", () => {
    const dir = join(ROOT, "corpus", "cases");
    const names = readdirSync(dir, { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
      .sort();
    let count = 0;
    let rejected = 0;
    for (const name of names) {
      let source;
      try {
        source = readFileSync(join(dir, name, "source.yan"), "utf8");
      } catch {
        continue;
      }
      let expected;
      try {
        expected = snapshot(source);
      } catch (error) {
        // 参考 Parser 拒绝的源码：自写 parser 也必须拒绝，消息与位置一致。
        const result = parse(source);
        assert.equal(Number(result[0]), 0, `应拒绝 ${name}`);
        assert.equal(result[1][0], "错", name);
        assert.equal(result[1][1], error.messageDetail, name);
        assert.equal(Number(result[1][2]), error.token.line, name);
        assert.equal(Number(result[1][3]), error.token.column, name);
        rejected += 1;
        continue;
      }
      try {
        assert.equal(mySnapshot(source), expected, `语料：${name}`);
      } catch (error) {
        error.message = `${error.message}\n语料：${name}`;
        throw error;
      }
      count += 1;
    }
    assert.ok(count >= 30, `只检查到 ${count} 个合法语料`);
    assert.ok(rejected >= 1, "语料应包含语法错误例");
  });
});
