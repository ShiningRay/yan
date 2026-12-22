#!/usr/bin/env node
// B0.4 差分运行器：在黄金语料上比较两个后端的 stdout、stderr、退出码与产物哈希。
// 用法：
//   node tools/diff-runner.mjs                          Node 参考后端与自身零差异
//   node tools/diff-runner.mjs --right '{"name":"wasm","command":["wasmtime","run","c.wasm"],"artifact":"out.wasm"}'
//   node tools/diff-runner.mjs --filter quick --cases corpus/cases
// 后端描述：{"name": "...", "command": ["可执行文件", "参数"...], "artifact": "可选产物相对路径"}
// 命令会追加用例 expected.json 中声明的参数（默认 ["source.yan"]）。

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "yanstack.mjs");

const NODE_BACKEND = { name: "node", command: [process.execPath, CLI] };


export function hashFile(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}


export function compareResults(left, right) {
  return ["exitCode", "stdout", "stderr", "artifactHash"].filter(
    (field) => left[field] !== right[field],
  );
}


export function runBackend(backend, caseDir, args) {
  const result = spawnSync(backend.command[0], [...backend.command.slice(1), ...args], {
    cwd: caseDir,
    encoding: "utf8",
  });
  let artifactHash = null;
  if (backend.artifact !== undefined) {
    const artifactPath = join(caseDir, backend.artifact);
    if (existsSync(artifactPath)) artifactHash = hashFile(artifactPath);
  }
  return {
    exitCode: result.status ?? -1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    artifactHash,
  };
}


function parseBackend(text, label) {
  if (text === "node") return { ...NODE_BACKEND };
  let backend;
  try {
    backend = JSON.parse(text);
  } catch {
    throw new Error(`${label} 不是合法 JSON：${text}`);
  }
  if (!Array.isArray(backend.command) || backend.command.length === 0) {
    throw new Error(`${label} 缺少非空 command 数组`);
  }
  return backend;
}


function caseArgs(caseDir) {
  const path = join(caseDir, "expected.json");
  if (!existsSync(path)) return ["source.yan"];
  return JSON.parse(readFileSync(path, "utf8")).args ?? ["source.yan"];
}


function main(argv) {
  let leftText = "node";
  let rightText = "node";
  let filter = null;
  let casesDir = join(ROOT, "corpus", "cases");
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === "--left") leftText = value;
    else if (flag === "--right") rightText = value;
    else if (flag === "--filter") filter = value;
    else if (flag === "--cases") casesDir = value;
    else {
      process.stderr.write(`未知参数 ${flag}\n`);
      return 2;
    }
    index += 1;
  }

  let left;
  let right;
  try {
    left = parseBackend(leftText, "--left");
    right = parseBackend(rightText, "--right");
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 2;
  }

  const names = readdirSync(casesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => filter === null || name.includes(filter))
    .sort();

  let differing = 0;
  const lines = [];
  for (const name of names) {
    const caseDir = join(casesDir, name);
    const args = caseArgs(caseDir);
    const leftResult = runBackend(left, caseDir, args);
    const rightResult = runBackend(right, caseDir, args);
    const fields = compareResults(leftResult, rightResult);
    if (fields.length === 0) continue;
    differing += 1;
    lines.push(`${name}: ${fields.join("、")} 不一致`);
    for (const field of fields) {
      lines.push(`  左 ${field}: ${JSON.stringify(leftResult[field])}`);
      lines.push(`  右 ${field}: ${JSON.stringify(rightResult[field])}`);
    }
  }

  if (differing > 0) {
    process.stdout.write(`差分 ${left.name} vs ${right.name}：${differing}/${names.length} 例不一致\n`);
    process.stdout.write(`${lines.join("\n")}\n`);
    return 1;
  }
  process.stdout.write(`差分 ${left.name} vs ${right.name}：${names.length} 例无差异\n`);
  return 0;
}


if (process.argv[1] !== undefined && process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
