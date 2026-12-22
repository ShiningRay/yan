import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import { snapshot } from "../tools/ast-snapshot.mjs";
import { compareResults, hashFile } from "../tools/diff-runner.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));


function runNode(script, args = []) {
  return spawnSync(process.execPath, [script, ...args], { cwd: ROOT, encoding: "utf8" });
}


describe("B0.1 语义清单", () => {
  test("contract/semantics.json 与 SPEC、实现逐项对应", () => {
    const result = runNode("tools/check-semantics.mjs");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /语义清单校验通过：\d+ 项检查/);
  });
});


describe("B0.2 黄金语料", () => {
  test("全部用例与 expected.json 一致", () => {
    const result = runNode("tools/run-corpus.mjs");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /黄金语料通过：\d+\/\d+/);
  });
});


describe("B0.3 规范 AST 快照", () => {
  const source = readFileSync(new URL("./fixtures/ast_covering.yan", import.meta.url), "utf8");
  const golden = readFileSync(new URL("./fixtures/ast_covering.golden.txt", import.meta.url), "utf8");

  test("同源码快照逐字节一致并匹配黄金文件", () => {
    assert.equal(snapshot(source, "ast_covering.yan"), golden);
    assert.equal(snapshot(source, "ast_covering.yan"), snapshot(source, "ast_covering.yan"));
  });

  test("快照与文件名、对象地址无关", () => {
    const first = snapshot(source, "甲.yan");
    const second = snapshot(source, "乙.yan");
    assert.equal(first, second);
    assert.doesNotMatch(first, /0x[0-9a-f]+/i);
    assert.doesNotMatch(first, /\[object /);
  });

  test("CLI 输出与函数结果一致", () => {
    const result = runNode("tools/ast-snapshot.mjs", ["tests/fixtures/ast_covering.yan"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, golden);
  });

  test("--compiled 快照完成裸词切分", () => {
    const compiled = snapshot("词《甲》——一毕。甲 甲。", "x.yan", { compiled: true });
    assert.doesNotMatch(compiled, /\(bare/);
    assert.match(compiled, /\(call @1:10 "甲"\)/);
  });

  test("模块节点快照稳定", () => {
    const source = "库《主》。引入「a.yan」为《甲》。公词《乙》——甲:丙毕。";
    const first = snapshot(source, "m.yan");
    assert.equal(first, snapshot(source, "m.yan"));
    assert.match(first, /\(library @\d+:\d+ "主"\)/);
    assert.match(first, /\(import @\d+:\d+ "a\.yan" "甲"\)/);
    assert.match(first, /\(public-definition @\d+:\d+ "乙"/);
    assert.match(first, /\(qualified-call @\d+:\d+ "甲:丙"\)/);
  });
});


describe("B0.4 差分运行器", () => {
  test("Node 参考后端与自身在全部语料上零差异", () => {
    const result = runNode("tools/diff-runner.mjs");
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /\d+ 例无差异/);
  });

  test("行为不同即报告字段并返回失败", () => {
    const right = JSON.stringify({
      name: "failing",
      command: [process.execPath, "-e", "process.exit(3)"],
    });
    const result = runNode("tools/diff-runner.mjs", ["--filter", "demo_square", "--right", right]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /exitCode/);
  });

  test("产物哈希不同即报告 artifactHash", () => {
    const dir = mkdtempSync(join(tmpdir(), "yanstack-diff-"));
    const caseDir = join(dir, "case");
    mkdirSync(caseDir);
    writeFileSync(join(caseDir, "source.yan"), "一！\n");
    const writer = (content) =>
      JSON.stringify({
        name: `writer-${content}`,
        command: [
          process.execPath,
          "-e",
          `require("fs").writeFileSync("out.wasm", ${JSON.stringify(content)})`,
        ],
        artifact: "out.wasm",
      });

    const same = runNode("tools/diff-runner.mjs", ["--cases", dir, "--left", writer("ABC"), "--right", writer("ABC")]);
    assert.equal(same.status, 0, same.stdout + same.stderr);

    const different = runNode("tools/diff-runner.mjs", ["--cases", dir, "--left", writer("ABC"), "--right", writer("XYZ")]);
    assert.equal(different.status, 1);
    assert.match(different.stdout, /artifactHash/);
  });

  test("比较器覆盖退出码、输出、诊断与产物哈希", () => {
    const base = { exitCode: 0, stdout: "a", stderr: "", artifactHash: null };
    assert.deepEqual(compareResults(base, { ...base }), []);
    assert.deepEqual(
      compareResults(base, { exitCode: 1, stdout: "b", stderr: "c", artifactHash: "h" }),
      ["exitCode", "stdout", "stderr", "artifactHash"],
    );
  });

  test("文件哈希对相同字节稳定、不同字节不同", () => {
    const source = fileURLToPath(new URL("./fixtures/ast_covering.yan", import.meta.url));
    const spec = fileURLToPath(new URL("../SPEC.md", import.meta.url));
    assert.equal(hashFile(source), hashFile(source));
    assert.notEqual(hashFile(source), hashFile(spec));
  });
});
