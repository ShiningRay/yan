import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import { Interpreter } from "../yanstack.mjs";


const LIBRARY = [
  readFileSync(new URL("../lib/symbols.yan", import.meta.url), "utf8"),
  readFileSync(new URL("../lib/diagnostics.yan", import.meta.url), "utf8"),
].join("\n");


function execute(program) {
  let output = "";
  const interpreter = new Interpreter({
    write: (chunk) => {
      output += chunk;
    },
  });
  const stack = interpreter.run(LIBRARY + program, "<符号表测试>");
  return { stack, output };
}


describe("B1.4 语言内符号表", () => {
  test("空表与条目数", () => {
    const result = execute("空表条目数！");
    assert.equal(result.output, "0\n");
    assert.equal(execute("空表「甲」一插入条目数！").output, "1\n");
  });

  test("插入、精确查询与有", () => {
    assert.equal(execute("空表「甲」一插入「甲」查弃！").output, "1\n");
    assert.equal(execute("空表「甲」有！").output, "0\n");
    assert.equal(execute("空表「甲」一插入「甲」有！").output, "1\n");
    assert.deepEqual(execute("空表「甲」查。").stack, [0n, 0n]);
  });

  test("重复键后插入者优先且候选去重", () => {
    assert.equal(execute("空表「甲」一插入「甲」二插入「甲」查弃！").output, "2\n");
    assert.equal(execute("空表「甲」一插入「甲」二插入「甲」候选！").output, "{「甲」}\n");
  });

  test("同前缀候选按键长从长到短", () => {
    const program =
      "空表「甲」一插入「甲乙」二插入「甲乙丙」三插入「甲乙丁」四插入「甲乙丙丁」候选！";
    assert.equal(execute(program).output, "{「甲乙丙」 「甲乙」 「甲」}\n");
  });

  test("候选不因长键超过查询串而报错", () => {
    assert.equal(execute("空表「甲乙」一插入「甲」候选！").output, "{}\n");
  });

  test("Unicode 词名按码点处理", () => {
    const program = "空表「😀」一插入「😀甲」二插入「😀甲乙」候选！";
    assert.equal(execute(program).output, "{「😀甲」 「😀」}\n");
  });

  test("逐条按插入顺序确定遍历", () => {
    const program = "空表「甲」一插入「乙」二插入「丙」三插入[首！]逐条。";
    assert.equal(execute(program).output, "甲\n乙\n丙\n");
  });
});


describe("B1.5 结构化诊断", () => {
  test("构造三类诊断并以语言值格式序列化", () => {
    assert.equal(
      execute("「语法」三 七「缺少收尾」诊断诊断出。").output,
      "{「语法」 3 7 「缺少收尾」}\n",
    );
    assert.equal(
      execute("「编译」12 4「切分失败」诊断诊断出。").output,
      "{「编译」 12 4 「切分失败」}\n",
    );
    assert.equal(
      execute("「运行」二 五「除零」诊断诊断出。").output,
      "{「运行」 2 5 「除零」}\n",
    );
  });

  test("字段访问器保持数据类型", () => {
    assert.equal(execute("「编译」12 4「切分失败」诊断诊行！").output, "12\n");
    assert.equal(execute("「运行」二 五「除零」诊断诊列！").output, "5\n");
    assert.equal(execute("「运行」二 五「除零」诊断诊类！").output, "运行\n");
    assert.equal(execute("「运行」二 五「除零」诊断诊讯！").output, "除零\n");
  });
});
