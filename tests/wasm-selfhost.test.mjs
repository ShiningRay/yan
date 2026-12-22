import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildSelfhostCli } from "../tools/wasm-selfhost.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));

function runWasi(bytes, stdin) {
  let instance;
  const stdout = [];
  const stderr = [];
  const remaining = [...Buffer.from(stdin)];
  const imports = {
    wasi_snapshot_preview1: {
      fd_write(fd, iovs, iovsLength, writtenPointer) {
        const memory = instance.exports.内存;
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          (fd === 1 ? stdout : stderr).push(
            Buffer.from(new Uint8Array(memory.buffer, pointer, length)),
          );
          total += length;
        }
        view.setUint32(writtenPointer, total, true);
        return 0;
      },
      fd_read(fd, iovs, iovsLength, readPointer) {
        const memory = instance.exports.内存;
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          const take = Math.min(length, remaining.length);
          new Uint8Array(memory.buffer, pointer, take).set(remaining.splice(0, take));
          total += take;
          if (take < length) break;
        }
        view.setUint32(readPointer, total, true);
        return 0;
      },
    },
  };
  instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), imports);
  let exitCode = 0;
  try {
    instance.exports.主();
  } catch {
    exitCode = 1;
  }
  return {
    exitCode,
    stdout: Buffer.concat(stdout),
    stderr: Buffer.concat(stderr).toString("utf8"),
  };
}


describe("B4.6 自举 Wasm CLI（C1）", () => {
  test("C1 读取源码并输出可执行 Wasm", async () => {
    const cli = await buildSelfhostCli();
    assert.ok(WebAssembly.validate(cli));
    for (const name of ["demo_fibonacci", "runtime_underflow", "string_utf8_ops"]) {
      const expected = JSON.parse(
        readFileSync(join(ROOT, "corpus", "cases", name, "expected.json"), "utf8"),
      );
      const source = readFileSync(join(ROOT, "corpus", "cases", name, "source.yan"), "utf8");
      const compiled = runWasi(cli, source);
      assert.equal(compiled.exitCode, 0, `${name} CLI 应成功`);
      assert.equal(compiled.stderr, "", `${name} CLI stderr`);
      assert.ok(compiled.stdout.length > 0, `${name} 应输出 Wasm`);
      assert.deepEqual([...compiled.stdout.subarray(0, 4)], [0, 97, 115, 109]);
      assert.ok(WebAssembly.validate(compiled.stdout), `${name} 模块应通过验证`);
      const result = runWasi(compiled.stdout, expected.stdin ?? "");
      assert.equal(result.exitCode, expected.exitCode, `${name} exitCode`);
      assert.equal(result.stdout.toString("utf8"), expected.stdout, `${name} stdout`);
      assert.equal(result.stderr, expected.stderr, `${name} stderr`);
    }
  });

  test("空文件、编译期诊断与退出码", async () => {
    const cli = await buildSelfhostCli();
    const empty = runWasi(cli, "");
    assert.equal(empty.exitCode, 0);
    assert.equal(empty.stderr, "");
    assert.ok(WebAssembly.validate(empty.stdout));
    const emptyModule = runWasi(empty.stdout, "");
    assert.equal(emptyModule.exitCode, 0);
    assert.equal(emptyModule.stdout.length, 0);
    assert.equal(emptyModule.stderr, "");

    const syntax = runWasi(cli, "；");
    assert.equal(syntax.exitCode, 1);
    assert.equal(syntax.stdout.length, 0);
    assert.equal(syntax.stderr, "语法错误：source.yan:1:1: 孤立的「；」\n");

    const compile = runWasi(cli, "甲甲。");
    assert.equal(compile.exitCode, 1);
    assert.equal(compile.stdout.length, 0);
    assert.equal(
      compile.stderr,
      "编译错误：source.yan:1:1: 裸词串《甲甲》在「甲甲」处无法按词典最长匹配完成切分\n",
    );

    const runtime = runWasi(cli, "一 二 三 挑。");
    assert.equal(runtime.exitCode, 0);
    assert.ok(WebAssembly.validate(runtime.stdout));
    const runtimeModule = runWasi(runtime.stdout, "");
    assert.equal(runtimeModule.exitCode, 1);
    assert.equal(
      runtimeModule.stderr,
      "运行错误：source.yan:1:7: 「挑」的序号必须是非负整数且小于剩余栈深\n",
    );
  });

  test("大文件输入输出与容量边界", async () => {
    const cli = await buildSelfhostCli();
    const large = Array.from({ length: 400 }, (_, index) => `${index} 弃。`).join("\n");
    const compiled = runWasi(cli, large);
    assert.equal(compiled.exitCode, 0);
    assert.equal(compiled.stderr, "");
    assert.ok(compiled.stdout.length > 0);
    assert.ok(WebAssembly.validate(compiled.stdout));
    const largeModule = runWasi(compiled.stdout, "");
    assert.equal(largeModule.exitCode, 0);
    assert.equal(largeModule.stderr, "");

    const hugeComment = `# ${"a".repeat(16000)}`;
    const fastPath = runWasi(cli, hugeComment);
    assert.equal(fastPath.exitCode, 0);
    assert.equal(fastPath.stderr, "");
    assert.ok(WebAssembly.validate(fastPath.stdout));
    const commentModule = runWasi(fastPath.stdout, "");
    assert.equal(commentModule.exitCode, 0);
    assert.equal(commentModule.stderr, "");

    const tooLarge = runWasi(cli, "x".repeat(16385));
    assert.equal(tooLarge.exitCode, 1);
    assert.equal(tooLarge.stdout.length, 0);
    assert.equal(tooLarge.stderr, "源码超过模板占位符容量");
  });
});
