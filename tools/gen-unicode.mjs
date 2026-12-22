#!/usr/bin/env node
// 生成 lib/unicode.yan：把 JS 正则的 Unicode 分类固化为言栈可用的码点区间表。
// 用法：node tools/gen-unicode.mjs
// 只用码点全集上的正则测试生成，不依赖宿主 locale。

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";


const TARGET = fileURLToPath(new URL("../lib/unicode.yan", import.meta.url));
const MAX = 0x10ffff;


function rangesOf(pattern) {
  const regex = new RegExp(pattern, "u");
  const ranges = [];
  let start = -1;
  for (let cp = 0; cp <= MAX; cp += 1) {
    const matched = regex.test(String.fromCodePoint(cp));
    if (matched && start < 0) start = cp;
    if (!matched && start >= 0) {
      ranges.push([start, cp - 1]);
      start = -1;
    }
  }
  if (start >= 0) ranges.push([start, MAX]);
  return ranges;
}


const letters = rangesOf("^\\p{L}$");
const spaces = rangesOf("^\\s$");
// 字母按区间对存储，供区间包含判断；空白是小集合，展开为精确码点，供线性查找。
const letterPairs = letters.map(([start, end]) => `{${start} ${end}}`).join(" ");
const spacePoints = [];
for (const [start, end] of spaces) {
  for (let cp = start; cp <= end; cp += 1) spacePoints.push(cp);
}

const lines = [
  "# 由 tools/gen-unicode.mjs 生成，勿手改。",
  "# 字母是 \\p{L} 的码点区间对；空白是 JS 正则 \\s 的精确码点集合。",
  "",
  "词《字母区》——",
  `  { ${letterPairs} }`,
  "毕。",
  "",
  "词《空白区》——",
  `  { ${spacePoints.join(" ")} }`,
  "毕。",
  "",
];
writeFileSync(TARGET, lines.join("\n"));
process.stdout.write(
  `已写入 ${TARGET}：字母 ${letters.length} 段，空白 ${spacePoints.length} 个码点\n`,
);
