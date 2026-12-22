// 生成 C2 自举用 hole-CLI：内嵌大占位模板（洞省略占位字节，运行时补零）。
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildLargeTemplate, templateAsYanString, LARGE_PLACEHOLDER_LENGTH } from "./wasm-large-template.mjs";
import { buildTemplate } from "./wasm-template.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const libs = [
  "lib/unicode.yan",
  "lib/lexer-full.yan",
  "lib/parser-full.yan",
  "lib/compiler-full.yan",
  "lib/wasm-full.yan",
  "lib/semantics-full.yan",
].map((file) => readFileSync(`${ROOT}${file}`, "utf8")).join("\n");

const tpl = await buildLargeTemplate();
const small = await buildTemplate();
const P = tpl.placeholderLength;
if (P !== LARGE_PLACEHOLDER_LENGTH) throw new Error("占位长度不一致");
const rawString = (bytes) => Array.from(bytes, (b) => String.fromCodePoint(b)).join("");

// 生成直接字节串表达式：字符串字面量不含 LF/CR（分隔符用 {10}/{13} 字 拼接），
// 这样 码 之后直接得到模板字节向量，无需对整个模板串做映。
const LF_SENTINEL = String.fromCodePoint(256);
const CR_SENTINEL = String.fromCodePoint(257);
const bytePieces = (bytes) => {
  const pieces = [];
  let index = 0;
  while (index < bytes.length) {
    let end = index;
    while (end < bytes.length && bytes[end] !== 10 && bytes[end] !== 13) end += 1;
    if (end > index) pieces.push(rawString(bytes.subarray(index, end)));
    if (end < bytes.length) {
      pieces.push(bytes[end] === 10 ? LF_SENTINEL : CR_SENTINEL);
      end += 1;
    }
    index = end;
  }
  return pieces;
};
const byteExpr = (bytes) => {
  const pieces = bytePieces(bytes);
  const chunks = [];
  for (let i = 0; i < pieces.length; i += 8) {
    const group = pieces.slice(i, i + 8);
    while (group.length < 8) group.push("");
    chunks.push(`{ ${group.map((piece) => `「${piece}」`).join(" ")} }`);
  }
  return `{ ${chunks.join(" ")} } 并段`;
};

const existing = readFileSync(`${ROOT}tools/selfhost-cli.yan`, "utf8");
const helperStart = existing.indexOf("词《出模块》");
const helperEnd = existing.indexOf("\n{ ", helperStart);
if (helperStart < 0 || helperEnd < 0) throw new Error("未能从 selfhost-cli.yan 提取 CLI helper");
const helper = existing.slice(helperStart, helperEnd);

const libText = readFileSync(`${ROOT}lib/wasm-full.yan`, "utf8");
const pStart = libText.indexOf("词《编模板模块》——");
const pEnd = libText.indexOf("词《并文》——", pStart);
if (pStart < 0 || pEnd < 0) throw new Error("未能提取小模板 patcher");
let patcher = libText.slice(pStart, pEnd);
patcher = patcher
  .replaceAll("编模板模块", "编大模板模块")
  .replace("商余页 换 零 零 成肆", "分元")
  .replaceAll("空元", "大空元")
  .replaceAll(String(small.placeholderLength), String(P))
  .replaceAll(String(small.lengthFieldOffset), String(tpl.lengthFieldOffset))
  .replaceAll(String(small.lengthFieldOffset + 4), String(tpl.lengthFieldOffset + 4))
  .replaceAll(String(small.markerOffset), String(tpl.markerOffset))
  .replaceAll(String(small.markerOffset + small.placeholderLength), String(tpl.markerOffset + P));

const fourBytes = `词《分元》——商余页 换 商余页 换 商余页 换 商余页 换 弃 小聚毕。\n`;
const joinSeg = `词《簇块》——
  0 挑 0 取
  复 「Ā」 =？
    弃 {10} 字
  ；
    复 「ā」 =？
      弃 {13} 字
    ；
    ；
  ；
  1 挑 1 取
  复 「Ā」 =？
    弃 {10} 字
  ；
    复 「ā」 =？
      弃 {13} 字
    ；
    ；
  ；
  2 挑 2 取
  复 「Ā」 =？
    弃 {10} 字
  ；
    复 「ā」 =？
      弃 {13} 字
    ；
    ；
  ；
  3 挑 3 取
  复 「Ā」 =？
    弃 {10} 字
  ；
    复 「ā」 =？
      弃 {13} 字
    ；
    ；
  ；
  4 挑 4 取
  复 「Ā」 =？
    弃 {10} 字
  ；
    复 「ā」 =？
      弃 {13} 字
    ；
    ；
  ；
  5 挑 5 取
  复 「Ā」 =？
    弃 {10} 字
  ；
    复 「ā」 =？
      弃 {13} 字
    ；
    ；
  ；
  6 挑 6 取
  复 「Ā」 =？
    弃 {10} 字
  ；
    复 「ā」 =？
      弃 {13} 字
    ；
    ；
  ；
  7 挑 7 取
  复 「Ā」 =？
    弃 {10} 字
  ；
    复 「ā」 =？
      弃 {13} 字
    ；
    ；
  ；
  拼
  拼
  拼
  拼
  拼
  拼
  拼
  换 弃
毕。
词《并层》——
  复长 零 =？
    弃 {}
  ；
    复长 一 =？
    ；
      复首 换 尾
      复首
      换 尾
      轮 轮
      拼
      换
      并层
      换 前插
    ；
  ；
毕。
词《并层步》——
  复长 二 小于？
  ；
    并层 并层步
  ；
毕。
词《并段》——
  [ 簇块 ] 映
  并层步
  首
毕。
`;
const bigZero = `词《大空元》——\n  {0}\n  ${Array.from({ length: 20 }, () => "复 接").join("\n  ")}\n毕。\n`;
const zeroString = `{0} 字\n  ${Array.from({ length: 20 }, () => "复 拼").join("\n  ")}\n  零 ${P} 截\n`;

const mark = (label) => (process.env.HOLE_MARK ? `「${label}」 警\n` : "");
const prefixExpr = byteExpr(tpl.bytes.slice(0, tpl.markerOffset));
const suffixExpr = byteExpr(tpl.bytes.slice(tpl.markerOffset + P));
const tail = `${mark("甲")}${prefixExpr}
${mark("乙")}${zeroString}
拼
${mark("丙")}${suffixExpr}
${mark("丁")}拼
码
${mark("戊")}读
${mark("己")}复 节 长 ${P} 大于？
  「源码超过模板占位符容量」 警 零 长
；
  复 节 长 16384 大于？
    ${mark("庚")}编大模板模块 出模块
  ；
    复 编源文类
    ${mark("辛")}复首 一 =？
      弃
      ${mark("壬")}编大模板模块 出模块
    ；
      尾首 报错 零 长
    ；
  ；
；
。
`;
writeFileSync(`${ROOT}tools/selfhost-hole.yan`, `${libs}\n${helper}\n${fourBytes}${patcher}\n${joinSeg}${bigZero}\n${tail}`);
console.log("wrote tools/selfhost-hole.yan", "P", P);
