import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { compilerDiff } from "../tools/wasm-diff.mjs";


describe("B4.7 编译器级差分", () => {
  test("33 例语料行为一致，字节差异有说明", async () => {
    const report = await compilerDiff();
    assert.equal(report.rows.length, 33);
    assert.equal(report.behaviorEqual, 33);
    assert.equal(report.byteEqual, 0);
    const explained = report.rows.filter((row) => row.rejected).length;
    assert.equal(explained, 4);
  });
});
