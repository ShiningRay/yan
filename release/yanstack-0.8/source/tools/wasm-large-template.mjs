// C2 自举用大占位符模板：布局扩大，占位符长度可配置。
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
export const LARGE_PLACEHOLDER_LENGTH = 380000;

let cached = null;

export async function buildLargeTemplate() {
  if (cached) return cached;
  let quotations = readFileSync(`${ROOT}tools/wasm-quotations.mjs`, "utf8");
  quotations = quotations
    .replace("export const HEAP_BASE = 32768;", "export const HEAP_BASE = 4500000;")
    .replace("export const MEMORY_PAGES = 1;", "export const MEMORY_PAGES = 128;")
    .replace("export const WORD_CAPACITY = 64;", "export const WORD_CAPACITY = 1024;")
    .replace("export const STACK_CAPACITY = 1024;", "export const STACK_CAPACITY = 262144;");
  let engine = readFileSync(`${ROOT}tools/wasm-engine.mjs`, "utf8");
  engine = engine
    .replace("./wasm-quotations.mjs", "./.tmp-large-quotations.mjs")
    .replace("const BUFFER = 16384;", "const BUFFER = 2097152;")
    .replace("const BUFFER_LIMIT = 20480;", "const BUFFER_LIMIT = 2105344;")
    .replace("let stringCursor = 4096;", "let stringCursor = 32768;")
    .replaceAll("stringCursor > 16384", "stringCursor > 2000000")
    .replace("const READ_BUFFER = 24576;", "const READ_BUFFER = 2113536;")
    .replace("const READ_CAPACITY = 8192;", "const READ_CAPACITY = 2000000;");
  const qPath = `${ROOT}tools/.tmp-large-quotations.mjs`;
  const ePath = `${ROOT}tools/.tmp-large-engine.mjs`;
  writeFileSync(qPath, quotations);
  writeFileSync(ePath, engine);
  try {
    const { buildEngine } = await import(pathToFileURL(ePath).href);
    const libs = LIBS.map((file) => readFileSync(`${ROOT}${file}`, "utf8")).join("\n");
    let placeholder = "";
    while (placeholder.length < LARGE_PLACEHOLDER_LENGTH) placeholder += MARKER;
    placeholder = placeholder.slice(0, LARGE_PLACEHOLDER_LENGTH);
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
  复 尾 尾 首
  复 二 取 写
  复 三 取
  复 长 零 大于？
    警
    零 长
  ；
    弃 弃
    尾首 报错
    零 长
  ；
；
。
`;
    const bytes = buildEngine(`${libs}\n${wrapper}`).encode();
    const needle = new TextEncoder().encode(MARKER);
    let markerOffset = -1;
    outer: for (let index = 0; index <= bytes.length - needle.length; index += 1) {
      for (let j = 0; j < needle.length; j += 1) {
        if (bytes[index + j] !== needle[j]) continue outer;
      }
      markerOffset = index;
      break;
    }
    if (markerOffset < 0) throw new Error("大模板占位符未找到");
    cached = {
      bytes,
      markerOffset,
      lengthFieldOffset: markerOffset - 8,
      placeholderLength: LARGE_PLACEHOLDER_LENGTH,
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
