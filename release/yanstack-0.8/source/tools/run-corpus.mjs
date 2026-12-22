#!/usr/bin/env node
// B0.2 黄金语料运行器：逐例执行 corpus/cases/<名称>，比较 stdout、stderr 与退出码。
// 用法：
//   node tools/run-corpus.mjs            运行全部用例
//   node tools/run-corpus.mjs --filter b 只运行名称包含 b 的用例
//   node tools/run-corpus.mjs --cases pilot/cases 运行指定语料目录
//   node tools/run-corpus.mjs --update   用实际结果重写 expected.json（须人工复核）

import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "yanstack.mjs");

const argv = process.argv.slice(2);
const update = argv.includes("--update");
const filterIndex = argv.indexOf("--filter");
const filter = filterIndex >= 0 ? argv[filterIndex + 1] : null;
const casesIndex = argv.indexOf("--cases");
const CASES = casesIndex >= 0 ? argv[casesIndex + 1] : join(ROOT, "corpus", "cases");

function readExpected(caseDir) {
  const path = join(caseDir, "expected.json");
  if (!existsSync(path)) return { args: ["source.yan"] };
  const expected = JSON.parse(readFileSync(path, "utf8"));
  return { args: expected.args ?? ["source.yan"], stdin: expected.stdin, expected };
}

const caseNames = readdirSync(CASES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .filter((name) => filter === null || name.includes(filter))
  .sort();

let passed = 0;
let failed = 0;
const failures = [];

for (const name of caseNames) {
  const caseDir = join(CASES, name);
  if (!existsSync(join(caseDir, "source.yan"))) {
    failures.push(`${name}: 缺少 source.yan`);
    failed += 1;
    continue;
  }
  const { args, stdin, expected } = readExpected(caseDir);
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd: caseDir,
    encoding: "utf8",
    input: stdin,
  });
  const actual = {
    exitCode: result.status ?? -1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
  if (update) {
    writeFileSync(
      join(caseDir, "expected.json"),
      `${JSON.stringify({ args, ...(stdin === undefined ? {} : { stdin }), ...actual }, null, 2)}\n`,
      "utf8",
    );
    process.stdout.write(`更新 ${name}\n`);
    passed += 1;
    continue;
  }
  if (expected === undefined) {
    failures.push(`${name}: 缺少 expected.json（先运行 --update 并复核）`);
    failed += 1;
    continue;
  }
  const differences = ["exitCode", "stdout", "stderr"].filter(
    (field) => expected[field] !== actual[field],
  );
  if (differences.length === 0) {
    passed += 1;
  } else {
    failed += 1;
    failures.push(
      `${name}: ${differences.join("、")} 不一致\n` +
        differences
          .map(
            (field) =>
              `  期望 ${field}: ${JSON.stringify(expected[field])}\n  实际 ${field}: ${JSON.stringify(actual[field])}`,
          )
          .join("\n"),
    );
  }
}

if (update) {
  process.stdout.write(`已更新 ${passed} 个用例的 expected.json，请人工复核后再运行一次。\n`);
} else if (failed > 0) {
  process.stderr.write(`黄金语料失败 ${failed}/${caseNames.length}：\n${failures.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`黄金语料通过：${passed}/${caseNames.length}\n`);
}
