import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBootstrap } from "../tools/wasm-bootstrap.mjs";

test("B5.2/B5.3 C1 生成 C2，C2 自编译得到字节一致的 C3", { timeout: 180000 }, async () => {
  const result = await buildBootstrap();
  assert.equal(result.c1run.exitCode, 0);
  assert.equal(result.c2run.exitCode, 0);
  assert.ok(WebAssembly.validate(result.c2), "C2 应为有效 Wasm 模块");
  assert.ok(WebAssembly.validate(result.c3), "C3 应为有效 Wasm 模块");
  assert.equal(result.equal, true, "bytes(C2) 应等于 bytes(C3)");
});
