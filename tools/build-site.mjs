#!/usr/bin/env node
// 同步官网静态站所需的内嵌副本：core.mjs 与 demos/*.yan → site/examples.js。
// 修改 core.mjs 或 demos/ 后运行：node tools/build-site.mjs
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const siteDir = join(root, "site");

const DEMOS = [
  { id: "square", file: "01_square.yan", label: "平方", title: "定义与调用：平方" },
  { id: "grade", file: "02_grade.yan", label: "评级", title: "条件：评级" },
  { id: "fibonacci", file: "03_fibonacci.yan", label: "斐波那契", title: "递归：斐波那契" },
  { id: "quotations", file: "04_quotations.yan", label: "引文", title: "引文与组合子" },
  { id: "longest-match", file: "05_longest_match.yan", label: "最长匹配", title: "词法：最长匹配" },
  { id: "quicksort", file: "06_quicksort.yan", label: "快速排序", title: "完整程序：快速排序" },
  { id: "dfs", file: "07_dfs.yan", label: "深度优先", title: "递归：二叉树深度优先遍历" },
];

const examples = [];
for (const demo of DEMOS) {
  const source = await readFile(join(root, "demos", demo.file), "utf8");
  examples.push({
    id: demo.id,
    label: demo.label,
    title: demo.title,
    file: demo.file,
    source,
  });
}

await mkdir(siteDir, { recursive: true });
await writeFile(
  join(siteDir, "examples.js"),
  "// 由 tools/build-site.mjs 从 demos/*.yan 生成，请勿手改。\nexport const EXAMPLES = " +
    JSON.stringify(examples, null, 2) +
    ";\n",
  "utf8",
);
await copyFile(join(root, "core.mjs"), join(siteDir, "core.mjs"));
console.log("site: 已同步 core.mjs 与 " + examples.length + " 个示例");
