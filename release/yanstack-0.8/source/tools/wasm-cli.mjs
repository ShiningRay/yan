#!/usr/bin/env node
// B2.6 试点 Wasm CLI：编译 .yan 为 Wasm 产物（可选写盘），在当前进程运行。
// 用法：node tools/wasm-cli.mjs <源文件> [--out <产物.wasm>]

import { readFileSync, writeFileSync } from "node:fs";

import { PilotError } from "./pilot.mjs";
import { compileProgramBytes, runProgram } from "./wasm-program.mjs";


const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const out = outIndex >= 0 ? args[outIndex + 1] : undefined;
const filename = args.find(
  (arg, index) => !arg.startsWith("--") && (outIndex < 0 || index !== outIndex + 1),
);

if (filename === undefined) {
  process.stderr.write("用法：node tools/wasm-cli.mjs <源文件> [--out <产物.wasm>]\n");
  process.exitCode = 2;
} else {
  try {
    const source = readFileSync(filename, "utf8");
    const bytes = compileProgramBytes(source, filename);
    if (out !== undefined) writeFileSync(out, bytes);
    runProgram(bytes, {
      stdout: (text) => process.stdout.write(text),
      stderr: (text) => process.stderr.write(text),
    });
  } catch (error) {
    if (error instanceof WebAssembly.RuntimeError) {
      // 运行时错误已经由 WASI fd_write 写入 stderr。
      process.exitCode = 1;
    } else if (error instanceof PilotError || error?.category !== undefined) {
      process.stderr.write(`${error.category ?? "试点错误"}：${error.message}\n`);
      process.exitCode = 1;
    } else {
      throw error;
    }
  }
}
