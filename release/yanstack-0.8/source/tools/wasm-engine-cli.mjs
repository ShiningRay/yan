#!/usr/bin/env node
// B3.7 引擎 CLI：把言栈源码（单文件或模块图入口）编译为 Wasm 运行时并执行，
// 供差分运行器作为右侧后端。模块图先经 modules.mjs 链接，再交给引擎。
// 用法：node tools/wasm-engine-cli.mjs <源文件>
// 注意：错误消息目前是通用映射，尚不能与参考解释器逐字一致。

import { readFileSync } from "node:fs";

import { Compiler, Lexer, Parser } from "../core.mjs";
import { linkModules, loadModuleGraph } from "../modules.mjs";
import { buildEngineFromProgram } from "./wasm-engine.mjs";


const MESSAGES = {
  0: "未分类运行错误",
  1: "类型错误",
  2: "组合子净栈效果错误",
  3: "组合子背景栈改变",
  4: "调用时定义尚未登记",
  5: "未知用户词",
  6: "栈下溢",
};


function compile(source, filename) {
  const parsed = new Parser(new Lexer(source, filename).tokenize()).parse();
  if (parsed.some((node) => node.kind === "library" || node.kind === "import")) {
    return buildEngineFromProgram(linkModules(loadModuleGraph(filename)), filename);
  }
  return buildEngineFromProgram(new Compiler(parsed).compile(), filename);
}


function run(source, filename) {
  const bytes = compile(source, filename).encode();
  let stdin = null;
  let instance;
  const imports = {
    wasi_snapshot_preview1: {
      fd_write(fd, iovs, iovsLength, writtenPointer) {
        const memory = instance.exports.内存;
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          const chunk = Buffer.from(new Uint8Array(memory.buffer, pointer, length));
          (fd === 1 ? process.stdout : process.stderr).write(chunk);
          total += length;
        }
        view.setUint32(writtenPointer, total, true);
        return 0;
      },
      fd_read(fd, iovs, iovsLength, readPointer) {
        if (stdin === null) stdin = readFileSync(0);
        const memory = instance.exports.内存;
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          const take = Math.min(length, stdin.length);
          new Uint8Array(memory.buffer, pointer, take).set(stdin.subarray(0, take));
          stdin = stdin.subarray(take);
          total += take;
          if (take < length) break;
        }
        view.setUint32(readPointer, total, true);
        return 0;
      },
    },
  };
  instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), imports);
  try {
    instance.exports.主();
    return 0;
  } catch {
    if (typeof instance.exports.诊断 === "function") {
      instance.exports.诊断();
    } else {
      const code = instance.exports.错误();
      const line = instance.exports.错误行();
      const column = instance.exports.错误列();
      process.stderr.write(
        `运行错误：${filename}:${line}:${column}: ${MESSAGES[code] ?? MESSAGES[0]}\n`,
      );
    }
    return 1;
  }
}


const args = process.argv.slice(2);
if (args.length !== 1) {
  process.stderr.write("用法：node yanstack.mjs <UTF-8源文件>\n");
  process.exitCode = 2;
} else {
  const [filename] = args;
  let source;
  try {
    source = readFileSync(filename, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    process.stderr.write(`错误：无法读取${filename}：${detail}\n`);
    process.exitCode = 1;
  }
  if (source !== undefined) {
    try {
      process.exitCode = run(source, filename);
    } catch (error) {
      process.stderr.write(`${error.category ?? "编译错误"}：${error.message}\n`);
      process.exitCode = 1;
    }
  }
}
