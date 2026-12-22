import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { Interpreter } from "../yanstack.mjs";
import { render, snapshot } from "../tools/ast-snapshot.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIBS = [
  "lib/unicode.yan",
  "lib/lexer-full.yan",
  "lib/parser-full.yan",
  "lib/compiler-full.yan",
]
  .map((file) => readFileSync(join(ROOT, file), "utf8"))
  .join("\n");
const PROGRAM = `${LIBS}\n句编。`;


const toJs = (value) =>
  value && value.kind === "vector" ? value.items.map(toJs) : value;


function compile(text) {
  const interpreter = new Interpreter({ write: () => {}, read: () => text });
  const stack = interpreter.run(PROGRAM, "<编译测试>");
  assert.equal(stack.length, 1, "编译器必须只留下一个结果值");
  return toJs(stack[0]);
}


function literalEntry(value, withPosition = null) {
  return {
    head: `literal${withPosition === null ? "" : position(withPosition)}`,
    value: typeof value === "bigint" ? String(value) : JSON.stringify(value),
    children: [],
  };
}

function position(node) {
  return ` @${node[2]}:${node[3]}`;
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
      return { head: `qualified-call${position(node)}`, value: JSON.stringify(value), children: [] };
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
    case "library":
      return { head: `library${position(node)}`, value: JSON.stringify(value), children: [] };
    case "import":
      return {
        head: `import${position(node)}`,
        value:
          typeof children === "string"
            ? `${JSON.stringify(value)} ${JSON.stringify(children)}`
            : JSON.stringify(value),
        children: [],
      };
    default:
      throw new Error(`未知节点 ${kind}`);
  }
}


function mySnapshot(text) {
  const result = compile(text);
  assert.equal(Number(result[0]), 1, `编译失败：${text} ${JSON.stringify(result, (_, value) => (typeof value === "bigint" ? String(value) : value))}`);
  return `${render({ head: "program", value: "", children: result[1].map(entry) })}\n`;
}


const SAMPLES = [
  "一 二加。",
  "词《平方》——复乘毕。三平方！",
  "公词《平方》——复乘毕。三平方！",
  "词《甲》——一毕。词《甲乙》——二毕。甲乙！",
  "词《甲》——一毕。词《乙》——二毕。甲乙。",
  "词《递归》——复一=？弃一；复一减递归乘；毕。五递归。",
  "词《平方》——复乘毕。[三平方]调。",
  "词《平方》——复乘毕。一？三平方；四平方；。",
  "词《空隙》——复乘毕。三空隙 {一 {二 三} 「字」}。",
  "公词《问》——一？[二加]调；[三加]调；毕。五问！",
];


describe("B4.3 自写最长匹配编译器", () => {
  test("固定样例的编译后 AST 快照与参考一致", () => {
    for (const sample of SAMPLES) {
      assert.equal(mySnapshot(sample), snapshot(sample, "<参考>", { compiled: true }), `样例：${sample}`);
    }
  });

  test("黄金语料全部源码的编译结果与参考一致", () => {
    const dir = join(ROOT, "corpus", "cases");
    const names = readdirSync(dir, { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
      .sort();
    let compiled = 0;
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
        expected = snapshot(source, "<参考>", { compiled: true });
      } catch (error) {
        const result = compile(source);
        assert.equal(Number(result[0]), 0, `应拒绝 ${name}`);
        assert.equal(result[1][0], "错", name);
        assert.equal(result[1][1], error.messageDetail, name);
        assert.equal(Number(result[1][2]), error.token.line, name);
        assert.equal(Number(result[1][3]), error.token.column, name);
        rejected += 1;
        continue;
      }
      assert.equal(mySnapshot(source), expected, `语料：${name}`);
      compiled += 1;
    }
    assert.ok(compiled >= 31, `只编译了 ${compiled} 个合法语料`);
    assert.ok(rejected >= 4, `只检查到 ${rejected} 个错误语料`);
  });

  test("重复定义、最长匹配、前向与自递归及嵌套 bare 切分", () => {
    const duplicate = compile("词《甲》——一毕。词《甲》——二毕。");
    assert.equal(Number(duplicate[0]), 0);
    assert.deepEqual(
      [duplicate[1][0], duplicate[1][1], Number(duplicate[1][2]), Number(duplicate[1][3])],
      ["错", "重复定义《甲》，词典编译存在歧义", 1, 10],
    );

    const uncovered = compile("词《甲》——一毕。词《甲乙》——二毕。三甲乙丙！");
    assert.equal(Number(uncovered[0]), 0);
    assert.deepEqual(
      [uncovered[1][0], uncovered[1][1], Number(uncovered[1][2]), Number(uncovered[1][3])],
      ["错", "裸词串《甲乙丙》在「丙」处无法按词典最长匹配完成切分", 1, 23],
    );

    const split = compile("词《甲乙》——一毕。词《丙》——二毕。丙甲乙！");
    assert.equal(Number(split[0]), 1);
    assert.deepEqual(
      split[1].slice(2).map((node) => [node[0], node[1], Number(node[2]), Number(node[3])]),
      [
        ["call", "丙", 1, 20],
        ["call", "甲乙", 1, 21],
        ["primitive", "！", 1, 23],
      ],
    );

    const forward = compile("词《前》——后毕。词《后》——一毕。前。");
    assert.equal(Number(forward[0]), 1);
    const quotation = compile("词《平方》——复乘毕。[三平方]调。");
    assert.equal(Number(quotation[0]), 1);
    assert.equal(quotation[1].at(-1)[0], "primitive");
    assert.equal(quotation[1].at(-1)[1], "调");
    assert.equal(quotation[1].at(-2)[4][1][0], "call");
    assert.equal(quotation[1].at(-2)[4][1][1], "平方");
  });
});
