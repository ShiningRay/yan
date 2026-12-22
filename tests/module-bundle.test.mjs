import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { Interpreter } from "../yanstack.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIBS = ["lib/unicode.yan", "lib/lexer-full.yan", "lib/parser-full.yan", "lib/compiler-full.yan"]
  .map((name) => readFileSync(join(ROOT, name), "utf8"))
  .join("\n");

const toJs = (value) =>
  value && value.kind === "vector"
    ? value.items.map(toJs)
    : typeof value === "bigint"
      ? Number(value)
      : value;

test("MD5 部分：自写编译器接受 bundle 中库声明/公词/限定调用", () => {
  const source = [
    "库《主库》。",
    "引入「./lib/a.yan」为《甲》。",
    "引入「./lib/b.yan」为《乙》。",
    "库《甲库》。",
    "公词《大甲》——「甲」 写 一毕。",
    "库《乙库》。",
    "公词《小乙》——「乙」 写 二毕。",
    "甲:大甲 乙:小乙 加 ！",
    "",
  ].join("\n");
  const interpreter = new Interpreter({ write: () => {}, read: () => source });
  const stack = interpreter.run(`${LIBS}\n句编。`, "<模块bundle测试>");
  const result = toJs(stack.at(-1));
  assert.equal(result[0], 1);
  const compiled = result[1];
  assert.deepEqual(
    compiled.map((node) => node[0]),
    ["public-definition", "public-definition", "call", "call", "primitive", "primitive"],
  );
  assert.equal(compiled[2][1], "大甲");
  assert.equal(compiled[3][1], "小乙");
});

test("参考 linkModules 链接结果序列化后可被自写编译器编译", async () => {
  const { bundleModuleSource } = await import("../tools/module-bundle.mjs");
  const linked = bundleModuleSource(join(ROOT, "examples", "modules", "main.yan"));
  assert.match(linked, /lib\/quicksort\.yan@快排/);
  assert.match(linked, /packages\/vector\/mod\.yan@较小/);
  const interpreter = new Interpreter({ write: () => {}, read: () => linked });
  const stack = interpreter.run(`${LIBS}\n句编。`, "<模块链接序列化测试>");
  const result = toJs(stack.at(-1));
  assert.equal(result[0], 1);
  const names = result[1].filter((node) => node[0] === "definition").map((node) => node[1]);
  assert.ok(names.includes("packages/vector/mod.yan@较小"));
  assert.ok(names.includes("lib/quicksort.yan@快排"));
  assert.ok(names.includes("lib/quicksort.yan@较小"));
});
