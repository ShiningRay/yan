// 生成 B4.5 过渡模板：用参考后端编译自举库 + 源码占位符，扩大词表与内存布局。
// 返回模板字节与占位符偏移，供 lib/wasm-full.yan 的 编模板模块 补丁。
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ROOT = new URL("..", import.meta.url).pathname;
const LIBS = [
  "lib/unicode.yan",
  "lib/lexer-full.yan",
  "lib/parser-full.yan",
  "lib/compiler-full.yan",
  "lib/semantics-full.yan",
];
const MARKER = "YANSTACK_TEMPLATE_PLACEHOLDER_";
const PLACEHOLDER_LENGTH = 16384;

let cached = null;

export async function buildTemplate() {
  if (cached) return cached;
  let quotations = readFileSync(`${ROOT}tools/wasm-quotations.mjs`, "utf8");
  quotations = quotations
    .replace("export const HEAP_BASE = 32768;", "export const HEAP_BASE = 131072;")
    .replace("export const MEMORY_PAGES = 1;", "export const MEMORY_PAGES = 8;")
    .replace("export const WORD_CAPACITY = 64;", "export const WORD_CAPACITY = 1024;")
    .replace("export const STACK_CAPACITY = 1024;", "export const STACK_CAPACITY = 262144;");
  let engine = readFileSync(`${ROOT}tools/wasm-engine.mjs`, "utf8");
  engine = engine
    .replace("./wasm-quotations.mjs", "./.tmp-wasm-quotations.mjs")
    .replace("const BUFFER = 16384;", "const BUFFER = 65536;")
    .replace("const BUFFER_LIMIT = 20480;", "const BUFFER_LIMIT = 73728;")
    .replace("let stringCursor = 4096;", "let stringCursor = 32768;")
    .replaceAll("stringCursor > 16384", "stringCursor > 65536")
    .replace("const READ_BUFFER = 24576;", "const READ_BUFFER = 81920;");
  const qPath = `${ROOT}tools/.tmp-wasm-quotations.mjs`;
  const ePath = `${ROOT}tools/.tmp-wasm-engine.mjs`;
  writeFileSync(qPath, quotations);
  writeFileSync(ePath, engine);
  try {
    const { buildEngine } = await import(pathToFileURL(ePath).href);
    const libs = LIBS.map((file) => readFileSync(`${ROOT}${file}`, "utf8")).join("\n");
    let placeholder = "";
    while (placeholder.length < PLACEHOLDER_LENGTH) placeholder += MARKER;
    placeholder = placeholder.slice(0, PLACEHOLDER_LENGTH);
    const wrapper = `词《报错》——
  复首 「运行错误」 =？
    「运行错误：source.yan:」
  ；
    复首 「编译错误」 =？
      「编译错误：source.yan:」
    ；
      复首 「语法错误」 =？
        「语法错误：source.yan:」
      ；
        「错误：source.yan:」
      ；
    ；
  ；
  换
  复 2 取 数文
  换
  复 3 取 数文
  换
  复 1 取
  换 弃
  「: 」 换 拼
  拼
  「:」 换 拼
  拼
  拼
  {10} 字 拼
  警
毕。
读 「${placeholder}」 换 执行源类。
复首 一 =？
  尾首 复 二 取 写 复 三 取 警 弃
；
  尾首 报错 零 长
；
。
`;
    const bytes = buildEngine(`${libs}\n${wrapper}`).encode();
    const needle = new TextEncoder().encode(MARKER);
    let markerOffset = -1;
    for (let index = 0; index <= bytes.length - needle.length; index += 1) {
      let match = true;
      for (let j = 0; j < needle.length; j += 1) {
        if (bytes[index + j] !== needle[j]) {
          match = false;
          break;
        }
      }
      if (match) {
        markerOffset = index;
        break;
      }
    }
    if (markerOffset < 0) throw new Error("模板占位符未找到");
    cached = {
      bytes,
      markerOffset,
      lengthFieldOffset: markerOffset - 8,
      placeholderLength: PLACEHOLDER_LENGTH,
    };
    return cached;
  } finally {
    unlinkSync(qPath);
    unlinkSync(ePath);
  }
}

export function templateAsYanString(bytes) {
  return Array.from(bytes, (byte) => String.fromCodePoint(256 + byte)).join("");
}
