#!/usr/bin/env node
// B0.3 规范 AST 快照：与宿主无关、逐字节确定的 AST 文本格式。
// 用法：node tools/ast-snapshot.mjs <源文件> [--compiled]
// 默认快照 parser 产物；--compiled 快照最长匹配编译后的 AST。

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { Compiler, Lexer, Parser } from "../yanstack.mjs";


function position(token) {
  return token === undefined ? "" : ` @${token.line}:${token.column}`;
}


function literal(value, token) {
  const text = typeof value === "bigint" ? String(value) : JSON.stringify(value);
  return { head: `literal${position(token)}`, value: text, children: [] };
}


function rawValue(value) {
  if (typeof value === "bigint" || typeof value === "string") {
    return literal(value);
  }
  return node(value);
}


function node(ast) {
  switch (ast.kind) {
    case "literal":
      return literal(ast.value, ast.token);
    case "primitive":
      return { head: `primitive${position(ast.token)}`, value: JSON.stringify(ast.name), children: [] };
    case "call":
      return { head: `call${position(ast.token)}`, value: JSON.stringify(ast.name), children: [] };
    case "qualifiedCall":
      return {
        head: `qualified-call${position(ast.token)}`,
        value: JSON.stringify(`${ast.alias}:${ast.name}`),
        children: [],
      };
    case "bare":
      return { head: `bare${position(ast.token)}`, value: JSON.stringify(ast.text), children: [] };
    case "library":
      return { head: `library${position(ast.token)}`, value: JSON.stringify(ast.name), children: [] };
    case "import":
      return {
        head: `import${position(ast.token)}`,
        value:
          ast.alias === undefined
            ? JSON.stringify(ast.path)
            : `${JSON.stringify(ast.path)} ${JSON.stringify(ast.alias)}`,
        children: [],
      };
    case "definition":
      return {
        head: `${ast.public ? "public-definition" : "definition"}${position(ast.token)}`,
        value: JSON.stringify(ast.name),
        children: ast.body.map(node),
      };
    case "conditional":
      return {
        head: `conditional${position(ast.token)}`,
        value: "",
        children: [
          { head: "then", value: "", children: ast.thenBody.map(node) },
          { head: "else", value: "", children: ast.elseBody.map(node) },
        ],
      };
    case "quotation":
      return { head: `quotation${position(ast.token)}`, value: "", children: ast.body.map(node) };
    case "vector":
      return { head: `vector${position(ast.token)}`, value: "", children: ast.items.map(rawValue) };
    default:
      throw new Error(`未知 AST 节点 ${ast.kind}`);
  }
}


export function render(entry, indent = 0) {
  const padding = " ".repeat(indent);
  const head = `(${entry.head}${entry.value === "" ? "" : ` ${entry.value}`}`;
  if (entry.children.length === 0) return `${padding}${head})`;
  const children = entry.children.map((child) => render(child, indent + 2)).join("\n");
  return `${padding}${head}\n${children})`;
}


export function snapshot(source, filename = "<快照>", { compiled = false } = {}) {
  let program = new Parser(new Lexer(source, filename).tokenize()).parse();
  if (compiled) program = new Compiler(program).compile();
  return `${render({ head: "program", value: "", children: program.map(node) })}\n`;
}


function invokedDirectly() {
  return (
    process.argv[1] !== undefined &&
    import.meta.url === pathToFileURL(resolve(process.argv[1])).href
  );
}


if (invokedDirectly()) {
  const args = process.argv.slice(2);
  const filename = args.find((arg) => !arg.startsWith("--"));
  if (filename === undefined) {
    process.stderr.write("用法：node tools/ast-snapshot.mjs <源文件> [--compiled]\n");
    process.exitCode = 2;
  } else {
    const source = readFileSync(filename, "utf8");
    process.stdout.write(snapshot(source, filename, { compiled: args.includes("--compiled") }));
  }
}
