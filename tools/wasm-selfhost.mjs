// 用扩大布局的参考后端编译 tools/selfhost-cli.yan，得到 C1 Wasm CLI。
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ROOT = new URL("..", import.meta.url).pathname;
let cached = null;

export async function buildSelfhostCli() {
  if (cached) return cached;
  let quotations = readFileSync(`${ROOT}tools/wasm-quotations.mjs`, "utf8")
    .replace("export const HEAP_BASE = 32768;", "export const HEAP_BASE = 1100000;")
    .replace("export const MEMORY_PAGES = 1;", "export const MEMORY_PAGES = 32;")
    .replace("export const WORD_CAPACITY = 64;", "export const WORD_CAPACITY = 1024;")
    .replace("export const STACK_CAPACITY = 1024;", "export const STACK_CAPACITY = 262144;");
  let engine = readFileSync(`${ROOT}tools/wasm-engine.mjs`, "utf8")
    .replace("./wasm-quotations.mjs", "./.tmp-selfhost-quotations.mjs")
    .replace("const BUFFER = 16384;", "const BUFFER = 1048576;")
    .replace("const BUFFER_LIMIT = 20480;", "const BUFFER_LIMIT = 1052672;")
    .replace("let stringCursor = 4096;", "let stringCursor = 32768;")
    .replaceAll("stringCursor > 16384", "stringCursor > 1000000")
    .replace("const READ_BUFFER = 24576;", "const READ_BUFFER = 1056768;")
    .replace("const READ_CAPACITY = 8192;", "const READ_CAPACITY = 32768;");
  const qPath = `${ROOT}tools/.tmp-selfhost-quotations.mjs`;
  const ePath = `${ROOT}tools/.tmp-selfhost-engine.mjs`;
  writeFileSync(qPath, quotations);
  writeFileSync(ePath, engine);
  try {
    const { buildEngine } = await import(pathToFileURL(ePath).href);
    const source = readFileSync(`${ROOT}tools/selfhost-cli.yan`, "utf8");
    cached = buildEngine(source).encode();
    return cached;
  } finally {
    unlinkSync(qPath);
    unlinkSync(ePath);
  }
}
