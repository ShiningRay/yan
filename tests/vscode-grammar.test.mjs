import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIR = join(ROOT, "editors", "vscode");

test("VS Code Yan 语法文件有效且覆盖主要语法", () => {
  const pkg = JSON.parse(readFileSync(join(DIR, "package.json"), "utf8"));
  const grammar = JSON.parse(readFileSync(join(DIR, "syntaxes", "yan.tmLanguage.json"), "utf8"));
  const config = JSON.parse(readFileSync(join(DIR, "language-configuration.json"), "utf8"));
  assert.equal(pkg.contributes.languages[0].id, "yan");
  assert.ok(pkg.contributes.languages[0].extensions.includes(".yan"));
  assert.equal(grammar.scopeName, "source.yan");
  assert.equal(config.comments.lineComment, "#");
  const patterns = [];
  const walk = (value) => {
    if (!value || typeof value !== "object") return;
    if (typeof value.match === "string") patterns.push(value.match);
    for (const child of Object.values(value)) walk(child);
  };
  walk(grammar);
  for (const pattern of patterns) new RegExp(pattern, "u");
  const repository = grammar.repository;
  assert.match("词《平方》——复乘毕。", new RegExp(repository.definitions.patterns[0].match, "u"));
  assert.match("引入「./lib/q.yan」为《排序》。", new RegExp(repository.modules.patterns[1].match, "u"));
  assert.match("「文本」", new RegExp(repository.strings.patterns[0].match, "u"));
  assert.match("-12", new RegExp(repository.numbers.patterns[0].match, "u"));
  assert.match("大于等于", new RegExp(repository.comparisons.patterns[0].match, "u"));
  assert.match("# 注释", new RegExp(repository.comments.patterns[0].match, "u"));
});
