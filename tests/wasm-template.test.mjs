import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { Interpreter } from "../yanstack.mjs";
import { buildTemplate, templateAsYanString } from "../tools/wasm-template.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIBS = [
  "lib/unicode.yan",
  "lib/lexer-full.yan",
  "lib/parser-full.yan",
  "lib/compiler-full.yan",
  "lib/wasm-full.yan",
]
  .map((file) => readFileSync(join(ROOT, file), "utf8"))
  .join("\n");

const toJs = (value) =>
  value && value.kind === "vector" ? value.items.map(toJs) : value;

function sourceExpr(source) {
  let expr = "「」";
  let buffer = "";
  const flush = () => {
    if (buffer) {
      expr += ` 「${buffer}」 拼`;
      buffer = "";
    }
  };
  for (const char of source) {
    if (char === "」" || char === "\n" || char === "\r") {
      flush();
      expr += char === "」" ? " 引终 拼" : char === "\n" ? " {10} 字 拼" : " {13} 字 拼";
    } else {
      buffer += char;
    }
  }
  flush();
  return expr;
}

let templatePromise;
function templateString() {
  templatePromise ??= buildTemplate().then((template) => templateAsYanString(template.bytes));
  return templatePromise;
}

async function compile(source) {
  const template = await templateString();
  const interpreter = new Interpreter({ write: () => {}, read: () => "" });
  const stack = interpreter.run(
    `${LIBS}\n「${template}」 ${sourceExpr(source)} 编模板模块文。`,
    "<模板测试>",
  ).map(toJs);
  const result = stack.at(-1);
  assert.equal(Number(result[0]), 1, "编模板模块文应成功");
  return Uint8Array.from(result[1].map(Number));
}

function instantiate(bytes, stdin = "") {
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
            ...new Uint8Array(memory.buffer, pointer, length),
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
    stdout: Buffer.from(stdout).toString("utf8"),
    stderr: Buffer.from(stderr).toString("utf8"),
  };
}


describe("B4.5 模板补丁全语言 Wasm 生成（过渡）", () => {
  test("补丁后的模板模块可验证并执行全语言示例", async () => {
    for (const [source, stdin, expected] of [
      ["一 二加！", "", "3\n"],
      ["{1 2 3} [二乘] 映！", "", "{2 4 6}\n"],
      ["读 写。", "hi", "hi"],
    ]) {
      const bytes = await compile(source);
      assert.ok(WebAssembly.validate(bytes), `${source} 应通过验证`);
      assert.equal(instantiate(bytes, stdin).stdout, expected, source);
    }
  });

  test("黄金语料 33 例经模板模块输出/诊断/退出码一致", async () => {
    const corpus = join(ROOT, "corpus", "cases");
    let checked = 0;
    for (const name of readdirSync(corpus)) {
      if (name === "cli_missing_file" || name === "cli_usage") continue;
      const expected = JSON.parse(
        readFileSync(join(corpus, name, "expected.json"), "utf8"),
      );
      if (expected.exitCode === 2) continue;
      const source = readFileSync(join(corpus, name, "source.yan"), "utf8");
      const bytes = await compile(source);
      assert.ok(WebAssembly.validate(bytes), `${name} 应通过验证`);
      const result = instantiate(bytes, expected.stdin ?? "");
      assert.equal(result.exitCode, expected.exitCode, `${name} exitCode`);
      assert.equal(result.stdout, expected.stdout, `${name} stdout`);
      assert.equal(result.stderr, expected.stderr, `${name} stderr`);
      checked += 1;
    }
    assert.equal(checked, 33);
  });
});
