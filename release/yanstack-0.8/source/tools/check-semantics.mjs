#!/usr/bin/env node
// B0.1 语义清单校验：contract/semantics.json ↔ SPEC.md ↔ yanstack.mjs 逐项对应。
// 用法：node tools/check-semantics.mjs

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  CHINESE_DIGITS,
  Interpreter,
  Lexer,
  PRIMITIVES,
  STRUCTURES,
  TEXT_PRIMITIVES,
  VERSION,
  YanCompileError,
  YanError,
  YanRuntimeError,
  YanSyntaxError,
} from "../yanstack.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MANIFEST_PATH = fileURLToPath(new URL("../contract/semantics.json", import.meta.url));
const SPEC_PATH = fileURLToPath(new URL("../SPEC.md", import.meta.url));
const CLI = fileURLToPath(new URL("../yanstack.mjs", import.meta.url));

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
const spec = readFileSync(SPEC_PATH, "utf8");
const failures = [];
let checks = 0;

function check(condition, label) {
  checks += 1;
  if (!condition) failures.push(label);
}

function sameSet(actual, expected) {
  const left = [...actual].sort();
  const right = [...expected].sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function sectionBlock(source, heading) {
  const start = source.indexOf(heading);
  if (start < 0) return null;
  const fenceStart = source.indexOf("```text\n", start);
  if (fenceStart < 0) return null;
  const bodyStart = fenceStart + "```text\n".length;
  const fenceEnd = source.indexOf("```", bodyStart);
  if (fenceEnd < 0) return null;
  return source.slice(bodyStart, fenceEnd);
}

function runCli(args) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });
}


// 1. 版本：清单 = 实现 = SPEC 标题。
check(manifest.version === VERSION, `版本：清单 ${manifest.version} 与实现 ${VERSION} 不一致`);
check(spec.includes(`# Yan ${manifest.version} 语言规范`), "SPEC 标题版本与清单不一致");

// 2. 值类型：清单名称与实现实际运行值一一对应。
const expectedValueNames = ["integer", "string", "quotation", "vector"];
check(
  manifest.values.map((value) => value.name).join(",") === expectedValueNames.join(","),
  "值类型清单必须依次为 integer,string,quotation,vector",
);
{
  const interpreter = new Interpreter({ write: () => {} });
  const stack = interpreter.run("一「文」[]{}。", "<语义清单>");
  const kinds = stack.map((value) => {
    if (typeof value === "bigint") return "integer";
    if (typeof value === "string") return "string";
    if (value?.kind === "quotation") return "quotation";
    if (value?.kind === "vector") return "vector";
    return "unknown";
  });
  check(kinds.join(",") === expectedValueNames.join(","), `运行时值类型为 ${kinds.join(",")}`);
  check(typeof stack[0] === "bigint", "整数必须由 bigint 表示");
}

// 3. 错误类别：清单 = 导出类 = SPEC §8。
const dummyToken = { filename: "<语义清单>", line: 1, column: 1 };
const errorClasses = {
  语法错误: new YanSyntaxError("测试", dummyToken),
  编译错误: new YanCompileError("测试", dummyToken),
  运行错误: new YanRuntimeError("测试", dummyToken),
};
check(
  manifest.errors.map((error) => error.category).join(",") === "语法错误,编译错误,运行错误",
  "错误类别清单必须依次为 语法错误,编译错误,运行错误",
);
for (const entry of manifest.errors) {
  const instance = errorClasses[entry.category];
  check(instance instanceof YanError, `${entry.category} 必须继承 YanError`);
  check(instance.category === entry.category, `${entry.category} 的 category 不一致`);
  check(instance.constructor.name === entry.class, `${entry.category} 的类名不是 ${entry.class}`);
  check(spec.includes(entry.category), `SPEC 未提及错误类别 ${entry.category}`);
}
check(spec.includes("错误分为三类"), "SPEC §8 必须声明三类错误");

// 4. 词法常量：清单 = 实现 = SPEC §2.3。
check(sameSet(PRIMITIVES, manifest.lexical.primitives), "原语集合与清单不一致");
check(sameSet(STRUCTURES, manifest.lexical.structures), "结构字集合与清单不一致");
check(
  [...TEXT_PRIMITIVES].map(([text, canonical]) => `${text}=${canonical}`).join(",") ===
    Object.entries(manifest.lexical.textPrimitiveAliases).map(([text, canonical]) => `${text}=${canonical}`).join(","),
  "文本比较别名与清单不一致",
);
check(
  [...CHINESE_DIGITS].map(([char, value]) => `${char}=${value}`).join(",") ===
    Object.entries(manifest.lexical.chineseDigits).map(([char, value]) => `${char}=${BigInt(value)}`).join(","),
  "中文数字与清单不一致",
);
const primitiveBlock = sectionBlock(spec, "### 2.3 内置原语与结构字");
check(primitiveBlock !== null, "SPEC §2.3 缺少原语清单代码块");
if (primitiveBlock !== null) {
  const listed = primitiveBlock.split(/\s+/u).filter(Boolean);
  const single = listed.filter((item) => Array.from(item).length === 1);
  const multi = listed.filter((item) => Array.from(item).length > 1);
  check(
    sameSet(single, [...manifest.lexical.primitives, ...manifest.lexical.structures]),
    "SPEC §2.3 的单字原语/结构字与清单不一致",
  );
  check(
    sameSet(multi, Object.keys(manifest.lexical.textPrimitiveAliases)),
    "SPEC §2.3 的文本比较词与清单不一致",
  );
}

// 5. 源码与位置约定。
check(spec.includes("源文件必须是 UTF-8"), "SPEC 未声明 UTF-8");
check(spec.includes("按 Unicode 码点计数"), "SPEC 未声明码点计数");
{
  const tokens = new Lexer("「😀」一", "<语义清单>").tokenize();
  const one = tokens.find((token) => token.kind === "number");
  check(one?.column === 4, `非 BMP 字符后的列号应为 4，实际为 ${one?.column}`);
  const lines = new Lexer("一\r\n二\r三", "<语义清单>")
    .tokenize()
    .filter((token) => typeof token.value === "bigint")
    .map((token) => token.line);
  check(lines.join(",") === "1,2,3", `CRLF/CR 行号应为 1,2,3，实际为 ${lines.join(",")}`);
}

// 6. CLI：退出码、stdout/stderr 分离。
check(spec.includes("状态码 1"), "SPEC 未声明失败状态码 1");
check(spec.includes("状态码 2"), "SPEC 未声明参数错误状态码 2");
{
  const usage = runCli([]);
  check(usage.status === manifest.cli.exitCodes.usageError, `无参数退出码应为 2，实际 ${usage.status}`);
  check(usage.stdout === "", "无参数时 stdout 必须为空");
  check(usage.stderr.includes("用法"), "无参数时 stderr 必须给出用法");

  const missing = runCli(["tests/fixtures/不存在.yan"]);
  check(missing.status === manifest.cli.exitCodes.sourceOrRuntimeFailure, `缺少文件退出码应为 1，实际 ${missing.status}`);
  check(missing.stdout === "", "缺少文件时 stdout 必须为空");
  check(!missing.stderr.includes("at file:"), "缺少文件时不得输出 Node traceback");

  const ok = runCli(["demos/01_square.yan"]);
  check(ok.status === manifest.cli.exitCodes.success, `demo 退出码应为 0，实际 ${ok.status}`);
  check(ok.stdout === "49\n25\n", `demo stdout 不符：${JSON.stringify(ok.stdout)}`);
  check(ok.stderr === "", `demo stderr 必须为空：${JSON.stringify(ok.stderr)}`);
}

if (failures.length > 0) {
  process.stderr.write(`语义清单校验失败（${failures.length}/${checks} 项）：\n`);
  for (const failure of failures) process.stderr.write(`- ${failure}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`语义清单校验通过：${checks} 项检查，版本 ${manifest.version}\n`);
}
