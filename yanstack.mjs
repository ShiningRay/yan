#!/usr/bin/env node
// 言栈 CLI：单文件或模块图入口。语言核心在 core.mjs，模块加载/链接在 modules.mjs。

import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { Compiler, Interpreter, Lexer, Parser, YanError } from "./core.mjs";
import { linkModules, loadModuleGraph } from "./modules.mjs";


export * from "./core.mjs";


export async function main(argv = process.argv.slice(2)) {
  if (argv.length !== 1) {
    process.stderr.write("用法：node yanstack.mjs <UTF-8源文件>\n");
    return 2;
  }
  const filename = argv[0];
  let source;
  try {
    source = await readFile(filename, "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    process.stderr.write(`错误：无法读取${filename}：${detail}\n`);
    return 1;
  }
  try {
    let stdinConsumed = false;
    const readStdin = () => {
      if (stdinConsumed) return "";
      stdinConsumed = true;
      return readFileSync(0, "utf8");
    };
    const interpreter = new Interpreter({
      write: (chunk) => process.stdout.write(chunk),
      writeError: (chunk) => process.stderr.write(chunk),
      read: readStdin,
    });
    const parsed = new Parser(new Lexer(source, filename).tokenize()).parse();
    if (parsed.some((node) => node.kind === "library" || node.kind === "import")) {
      interpreter.runProgram(linkModules(loadModuleGraph(filename)));
    } else {
      interpreter.runProgram(new Compiler(parsed).compile());
    }
    return 0;
  } catch (error) {
    if (error instanceof YanError || error?.category !== undefined) {
      process.stderr.write(`${error.category}：${error.message}\n`);
      return 1;
    }
    throw error;
  }
}


const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invokedDirectly) {
  process.exitCode = await main();
}
