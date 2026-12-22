import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import {
  Compiler,
  Lexer,
  Parser,
  YanCompileError,
  Interpreter,
  YanRuntimeError,
  YanSyntaxError,
} from "../yanstack.mjs";


const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = fileURLToPath(new URL("../yanstack.mjs", import.meta.url));


function execute(source) {
  let output = "";
  const interpreter = new Interpreter({ write: (chunk) => { output += chunk; } });
  const stack = interpreter.run(source, "<测试>");
  return { stack, output };
}


function executeWith(source, { input = "", read } = {}) {
  const stdout = [];
  const stderr = [];
  const interpreter = new Interpreter({
    write: (chunk) => stdout.push(chunk),
    writeError: (chunk) => stderr.push(chunk),
    read: read ?? (() => input),
  });
  const stack = interpreter.run(source, "<测试>");
  return {
    stack,
    stdout,
    stderr,
    output: stdout.join(""),
    errorOutput: stderr.join(""),
  };
}


function assertSyntaxError(source, fragment) {
  assert.throws(
    () => execute(source),
    (error) => {
      assert.ok(error instanceof YanSyntaxError);
      assert.match(error.message, fragment);
      assert.match(error.message, /<测试>:1:/);
      return true;
    },
  );
}


function assertRuntimeError(source, fragment) {
  assert.throws(
    () => execute(source),
    (error) => {
      assert.ok(error instanceof YanRuntimeError);
      assert.match(error.message, fragment);
      return true;
    },
  );
}


function assertCompileError(source, fragment) {
  assert.throws(
    () => execute(source),
    (error) => {
      assert.ok(error instanceof YanCompileError);
      assert.match(error.message, fragment);
      return true;
    },
  );
}


function runCli(...args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: "utf8",
  });
}


function parse(source) {
  return new Parser(new Lexer(source, "<测试>").tokenize()).parse();
}


describe("言栈 0.8 词法与执行", () => {
  test("无空格原语与感叹号输出", () => {
    assert.deepEqual(execute("七复乘！"), { stack: [], output: "49\n" });
  });

  test("中文数字是独立字面量", () => {
    assert.deepEqual(execute("一二三。").stack, [1n, 2n, 3n]);
  });

  test("阿拉伯整数与运算顺序", () => {
    assert.deepEqual(execute("20 3减2乘。").stack, [34n]);
  });

  test("负整数与任意精度", () => {
    const source = "-12二加，999999999999999999999999999999九加。";
    assert.deepEqual(execute(source).stack, [-10n, 1000000000000000000000000000008n]);
  });

  test("栈原语", () => {
    assert.deepEqual(execute("一 二换复弃。").stack, [2n, 1n]);
  });

  test("字符串输出", () => {
    assert.equal(execute("「你好，言栈」！").output, "你好，言栈\n");
  });

  test("注释、空白与硬词界", () => {
    const source = "一，# 注释忽略二\n二、加。";
    assert.deepEqual(execute(source).stack, [3n]);
  });

  test("半角全角空白与回车均可主动分词", () => {
    const definitions = "词《甲》——一毕。\r\n词《乙》——二毕。";
    assert.deepEqual(execute(`${definitions}甲　乙。`).stack, [1n, 2n]);
    assert.deepEqual(execute("# 回车结束注释\r一　二 加。").stack, [3n]);
  });

  test("CRLF与CR统一换算错误行号", () => {
    assert.throws(
      () => execute("一弃。\r\n二弃。\r复。"),
      (error) => {
        assert.ok(error instanceof YanRuntimeError);
        assert.match(error.message, /<测试>:3:1:/);
        return true;
      },
    );
  });

  test("定义保留书名号，调用可以裸写", () => {
    const source = "词《平方》——复乘毕。七平方！三平方，四平方，加！";
    assert.equal(execute(source).output, "49\n25\n");
  });

  test("显式书名号调用保持合法", () => {
    const source = "词《平方》——复乘毕。七《平方》！";
    assert.equal(execute(source).output, "49\n");
  });

  test("同前缀用户词优先最长匹配", () => {
    const source = "词《平》——一毕。词《平方》——二毕。平方平。";
    assert.deepEqual(execute(source).stack, [2n, 1n]);
  });

  test("相邻裸用户词可用逗号或顿号分隔", () => {
    const definitions = "词《甲》——一毕。词《乙》——二毕。";
    assert.deepEqual(execute(`${definitions}甲，乙。`).stack, [1n, 2n]);
    assert.deepEqual(execute(`${definitions}甲、乙。`).stack, [1n, 2n]);
  });

  test("未分隔的相邻用户词按最长匹配连续调用", () => {
    const source = "词《甲》——一毕。词《乙》——二毕。甲乙。";
    assert.deepEqual(execute(source).stack, [1n, 2n]);
  });

  test("前向引用在调用时解析", () => {
    const source = "词《甲》——乙毕。词《乙》——九毕。甲。";
    assert.deepEqual(execute(source).stack, [9n]);
  });

  test("比较原语", () => {
    assert.deepEqual(execute("9 9=，9 3>，3 9<，9 9≥，3 9≤。").stack, [1n, 1n, 1n, 1n, 1n]);
  });

  test("文本比较词与符号别名等价", () => {
    const text = "9 3大于，9 9大于，3 9小于，9 3小于，9 9大于等于，3 9大于等于，3 9小于等于，9 3小于等于。";
    const symbols = "9 3>，9 9>，3 9<，9 3<，9 9≥，3 9≥，3 9≤，9 3≤。";
    const expected = [1n, 0n, 1n, 0n, 1n, 0n, 1n, 0n];
    assert.deepEqual(execute(text).stack, expected);
    assert.deepEqual(execute(symbols).stack, expected);
  });

  test("完整文本比较词才构成裸词边界", () => {
    const source = "词《大数》——七毕。大数，九大数大于。";
    assert.deepEqual(execute(source).stack, [7n, 1n]);
  });

  test("等号支持字符串并区分类型", () => {
    assert.deepEqual(execute("「甲」「甲」=，「一」一=。").stack, [1n, 0n]);
  });

  test("分号分隔条件分支", () => {
    const source = "一？「真」！；「假」！；。零？「真」！；「假」！；。";
    assert.equal(execute(source).output, "真\n假\n");
  });

  test("嵌套条件与裸调用评级", () => {
    const source = "词《评级》——复90大于等于？，弃「优秀」；60大于等于？，「及格」；「不及格」；；毕。95评级！85评级！50评级！";
    assert.equal(execute(source).output, "优秀\n及格\n不及格\n");
  });

  test("定义内部可以使用感叹号输出", () => {
    const source = "词《问》——「好」！毕。问。";
    assert.equal(execute(source).output, "好\n");
  });

  test("递归斐波那契用户词", () => {
    const definition = "词《斐》——复1大于？，复1减斐，换2减斐，加；；毕。";
    const calls = Array.from({ length: 11 }, (_, n) => `${n}斐`).join("，") + "。";
    const result = execute(definition + calls);
    assert.deepEqual(result.stack, [0n, 1n, 1n, 2n, 3n, 5n, 8n, 13n, 21n, 34n, 55n]);
    assert.equal(result.output, "");
  });

  test("引文入栈但不立即执行", () => {
    const result = execute("[七复乘！]。");
    assert.equal(result.output, "");
    assert.equal(result.stack.length, 1);
    assert.equal(result.stack[0].kind, "quotation");
  });

  test("调执行栈顶引文", () => {
    assert.equal(execute("七[复乘]调！").output, "49\n");
  });

  test("引文可以嵌套并逐层调用", () => {
    assert.equal(execute("[[七复乘]调]调！").output, "49\n");
  });

  test("择执行条件对应的引文", () => {
    const source = "一[「真」][「假」]择！零[「真」][「假」]择！";
    assert.equal(execute(source).output, "真\n假\n");
  });

  test("双让两个引文作用于同一输入并保留结果顺序", () => {
    const result = execute("五[复乘][一减]双。");
    assert.deepEqual(result.stack, [25n, 4n]);
  });

  test("向量字面量、嵌套与输出", () => {
    assert.equal(execute("{1 2「三」{4}}！").output, "{1 2 「三」 {4}}\n");
  });

  test("长首尾单接", () => {
    assert.deepEqual(execute("{4 5}长。").stack, [2n]);
    assert.deepEqual(execute("{4 5}首。").stack, [4n]);
    assert.equal(execute("{4 5}尾！").output, "{5}\n");
    assert.equal(execute("九单！").output, "{9}\n");
    assert.equal(execute("{1 2}{3}接！").output, "{1 2 3}\n");
  });

  test("取按下标访问并拒绝越界", () => {
    assert.deepEqual(execute("{4 5 6}零取。").stack, [4n]);
    assert.deepEqual(execute("{4 5 6}二取。").stack, [6n]);
    assert.deepEqual(execute("{{1 2} {3}}一取首。").stack, [3n]);
    assertRuntimeError("{4 5}二取。", /序号越界/);
    assertRuntimeError("{4 5}-1取。", /序号越界/);
    assertRuntimeError("{}零取。", /序号越界/);
    assertRuntimeError("一零取。", /需要一个向量和整数序号/);
    assertRuntimeError("{1}「零」取。", /序号必须是整数/);
  });

  test("添追加元素并返回新向量", () => {
    assert.equal(execute("{1 2} 3添！").output, "{1 2 3}\n");
    assert.equal(execute("{}一添！").output, "{1}\n");
    assert.equal(execute("{1}复二添！！").output, "{1 2}\n{1}\n");
    assertRuntimeError("一 二添。", /需要一个向量和值/);
  });

  test("置替换指定序号并返回新向量", () => {
    assert.equal(execute("{1 2 3}一 九置！").output, "{1 9 3}\n");
    assert.equal(execute("{1}零 五置！").output, "{5}\n");
    assert.equal(execute("{1 2}复零 九置！！").output, "{9 2}\n{1 2}\n");
    assertRuntimeError("{1 2}二 九置。", /序号越界/);
    assertRuntimeError("{1 2}-1 九置。", /序号越界/);
    assertRuntimeError("一 零 九置。", /需要一个向量、序号和值/);
    assertRuntimeError("{1}「零」九置。", /序号必须是整数/);
  });

  test("片取左闭右开区间", () => {
    assert.equal(execute("{1 2 3 4}一 三片！").output, "{2 3}\n");
    assert.equal(execute("{1 2}零 零片！").output, "{}\n");
    assert.equal(execute("{1 2}零 二片！").output, "{1 2}\n");
    assertRuntimeError("{1 2}二 一片。", /区间越界/);
    assertRuntimeError("{1 2}零 三片。", /区间越界/);
    assertRuntimeError("{1 2}-1 一片。", /区间越界/);
    assertRuntimeError("一 零 一片。", /需要一个向量和起止序号/);
    assertRuntimeError("{1}「零」一片。", /起止序号必须是整数/);
  });

  test("大向量与嵌套向量", () => {
    const items = Array.from({ length: 1000 }, (_, index) => String(index)).join(" ");
    assert.deepEqual(execute(`{${items}}长。`).stack, [1000n]);
    assert.deepEqual(execute(`{${items}}999取。`).stack, [999n]);
    assert.equal(execute("{{{1}}}首首首！").output, "1\n");
  });

  test("遍逐项执行引文并检查净效果与背景", () => {
    assert.equal(execute("{1 2 3}[！]遍。").output, "1\n2\n3\n");
    assert.deepEqual(execute("{}[！]遍。").stack, []);
    assertRuntimeError("{1}[复]遍。", /必须具有\(值-- \)栈效果/);
    assertRuntimeError("一[一]遍。", /需要一个向量和一个引文/);
    assertRuntimeError("八 九{一}[弃换]遍。", /不得改变背景栈/);
  });

  test("映逐项映射并收集结果", () => {
    assert.equal(execute("{1 2 3}[二乘]映！").output, "{2 4 6}\n");
    assert.equal(execute("{}[二乘]映！").output, "{}\n");
    assert.equal(execute("{1 2}[单]映！").output, "{{1} {2}}\n");
    assertRuntimeError("{1}[复]映。", /必须具有\(值--新值\)栈效果/);
    assertRuntimeError("{1}[弃]映。", /必须具有\(值--新值\)栈效果/);
    assertRuntimeError("一[一]映。", /需要一个向量和一个引文/);
    assertRuntimeError("八 九{一}[弃换一]映。", /不得改变背景栈/);
  });

  test("轮执行标准三项轮转", () => {
    assert.deepEqual(execute("一 二 三轮。").stack, [2n, 3n, 1n]);
  });

  test("挑复制从零起算的第N项", () => {
    assert.deepEqual(execute("一 二 三二挑。").stack, [1n, 2n, 3n, 1n]);
    assert.deepEqual(execute("一 二 三零挑。").stack, [1n, 2n, 3n, 3n]);
  });

  test("滤按引文条件保留向量元素", () => {
    assert.equal(execute("{1 2 3}[弃一]滤！").output, "{1 2 3}\n");
    assert.equal(execute("{1 2 3}[弃零]滤！").output, "{}\n");
  });

  test("码按码点拆分字符串", () => {
    assert.equal(execute("「a😀」码！").output, "{97 128512}\n");
    assert.equal(execute("「」码！").output, "{}\n");
    assertRuntimeError("一码。", /需要字符串/);
  });

  test("字由码点构造字符串并拒绝非法码点", () => {
    assert.equal(execute("{97 128512}字！").output, "a😀\n");
    assert.equal(execute("{}字！").output, "\n");
    assertRuntimeError("一 字。", /需要码点向量/);
    assertRuntimeError("{-1}字。", /不是合法码点/);
    assertRuntimeError("{1114112}字。", /不是合法码点/);
    assertRuntimeError("{55296}字。", /不是合法码点/);
    assertRuntimeError("{「一」}字。", /不是合法码点/);
  });

  test("字节与字符串互相转换", () => {
    assert.equal(execute("「言栈」节！").output, "{232 168 128 230 160 136}\n");
    assert.equal(execute("「言栈😀」节串「言栈😀」=！").output, "1\n");
    assert.equal(execute("{13 10}字节！").output, "{13 10}\n");
    assert.equal(execute("{13 10}字节串！").output, "\r\n\n");
    assertRuntimeError("一 节。", /需要字符串/);
    assertRuntimeError("{256}串。", /不是字节/);
    assertRuntimeError("{255}串。", /不是合法 UTF-8/);
    assertRuntimeError("一 串。", /需要字节向量/);
  });

  test("截按码点切片", () => {
    assert.equal(execute("「a😀b」一 二截！").output, "😀\n");
    assert.equal(execute("「言栈」零 零截！").output, "\n");
    assert.equal(execute("「言栈」零 二截！").output, "言栈\n");
    assertRuntimeError("「言栈」二 一截。", /区间越界/);
    assertRuntimeError("「言栈」零 三截。", /区间越界/);
    assertRuntimeError("「言栈」-1 一截。", /区间越界/);
    assertRuntimeError("一 零 一截。", /需要一个字符串和起止序号/);
    assertRuntimeError("「言栈」「零」一截。", /起止序号必须是整数/);
  });

  test("拼连接字符串", () => {
    assert.equal(execute("「言」「栈」拼！").output, "言栈\n");
    assertRuntimeError("一「栈」拼。", /需要两个字符串/);
  });

  test("读推入标准输入", () => {
    assert.deepEqual(executeWith("读。", { input: "言栈" }).stack, ["言栈"]);
    const chunks = ["言栈", ""];
    assert.deepEqual(executeWith("读读。", { read: () => chunks.shift() }).stack, [
      "言栈",
      "",
    ]);
    assert.deepEqual(executeWith("读。").stack, [""]);
    const large = "言".repeat(100000);
    assert.equal(executeWith("读。", { input: large }).stack[0].length, 100000);
  });

  test("写与警不换行输出", () => {
    assert.equal(executeWith("「甲」写「乙」写。").output, "甲乙");
    const warning = executeWith("「警告」警。");
    assert.equal(warning.errorOutput, "警告");
    assert.equal(warning.output, "");
  });

  test("写字节向量输出原始字节", () => {
    const result = executeWith("{0 255}写。");
    assert.deepEqual([...result.stdout[0]], [0, 255]);
  });

  test("写失败转为运行错误", () => {
    assert.throws(
      () => {
        const interpreter = new Interpreter({
          write: () => {
            throw new Error("管道关闭");
          },
        });
        interpreter.run("「甲」写。", "<测试>");
      },
      (error) => {
        assert.ok(error instanceof YanRuntimeError);
        assert.match(error.message, /输出失败：管道关闭/);
        assert.match(error.message, /<测试>:1:/);
        return true;
      },
    );
  });

  test("纯言栈快速排序处理乱序重复和负数", () => {
    const definition = "词《快排》——复长1大于？复首换尾复[二挑小于]滤换[二挑大于等于]滤换快排换快排轮单轮换接换接；；毕。";
    const result = execute(`${definition}{5 1 9 3 3 8 2 7 0 6}快排！{-2 5 0 -9 4}快排！`);
    assert.equal(result.output, "{0 1 2 3 3 5 6 7 8 9}\n{-9 -2 0 4 5}\n");
  });

  test("快速排序直接返回空向量和单项向量", () => {
    const definition = "词《快排》——复长1大于？复首换尾复[二挑小于]滤换[二挑大于等于]滤换快排换快排轮单轮换接换接；；毕。";
    assert.equal(execute(`${definition}{}快排！{1}快排！`).output, "{}\n{1}\n");
  });

  test("深度优先遍历先访问当前值并先左后右", () => {
    const definition = "词《深优》——复长零=？弃；复首！尾复首换尾首换深优深优；毕。";
    const tree = "{1 {2 {4 {} {}} {5 {} {}}} {3 {} {6 {} {}}}}";
    const skewed = "{1 {} {2 {} {3 {} {}}}}";
    const result = execute(`${definition}${tree}深优。${skewed}深优。`);
    assert.equal(result.output, "1\n2\n4\n5\n3\n6\n1\n2\n3\n");
  });

  test("深度优先遍历空树不输出且不残留栈值", () => {
    const definition = "词《深优》——复长零=？弃；复首！尾复首换尾首换深优深优；毕。";
    const result = execute(`${definition}{}深优。`);
    assert.equal(result.output, "");
    assert.deepEqual(result.stack, []);
  });
});


describe("言栈 0.8 语法、编译与运行失败", () => {
  test("未定义裸词是编译错误", () => {
    assertCompileError("平方。", /无法按词典最长匹配完成切分/);
  });

  test("多位中文数字不作为数值解析", () => {
    assertCompileError("十二。", /无法按词典最长匹配完成切分/);
  });

  test("未闭合字符串", () => {
    assertSyntaxError("「未闭合。", /缺少」/);
  });

  test("未闭合词名", () => {
    assertSyntaxError("《平方。", /缺少》/);
  });

  test("空词名", () => {
    assertSyntaxError("《》。", /词名不能为空/);
  });

  test("嵌套词名分隔符", () => {
    assertSyntaxError("《甲《乙》。", /不能包含嵌套书名号/);
  });

  test("定义需要词名", () => {
    assertSyntaxError("词——复乘毕。", /必须紧跟《词名》/);
  });

  test("定义需要双破折号", () => {
    assertSyntaxError("词《平方》复乘毕。", /必须使用「——」/);
  });

  test("旧版冒号在词法层被拒绝", () => {
    assertSyntaxError("词《平方》：复乘毕。", /无法识别字符/);
  });

  test("定义需要毕", () => {
    assertSyntaxError("词《平方》——复乘", /缺少「毕」/);
  });

  test("定义需要句号", () => {
    assertSyntaxError("词《平方》——复乘毕", /定义必须以「毕。」结束/);
  });

  test("条件需要真假分支间的分号", () => {
    assertSyntaxError("一？「真」！", /缺少真假分支间的「；」/);
  });

  test("条件需要第二个分号收尾", () => {
    assertSyntaxError("一？「真」！；「假」！", /缺少收尾的「；」/);
  });

  test("普通语句需要终止符", () => {
    assertSyntaxError("七复乘", /语句缺少终止符/);
  });

  test("不允许空语句", () => {
    assertSyntaxError("。", /不允许空语句/);
  });

  test("分号不能离开条件", () => {
    assertSyntaxError("一；二。", /孤立的「；」/);
  });

  test("双破折号不能离开定义头", () => {
    assertSyntaxError("一——二。", /只能用于定义头/);
  });

  test("ASCII标点不自动等价", () => {
    assertSyntaxError("七复乘!", /无法识别字符/);
    assertSyntaxError("一？一；二;", /无法识别字符/);
  });

  test("旧若字不再是条件结构", () => {
    assertCompileError("若。", /无法按词典最长匹配完成切分/);
  });

  test("旧止字不再是条件结构", () => {
    assertCompileError("止。", /无法按词典最长匹配完成切分/);
  });

  test("ASCII问号不自动等价", () => {
    assertSyntaxError("一?一；；。", /无法识别字符/);
  });

  test("未知用户词", () => {
    assertRuntimeError("《不存在》。", /未知用户词/);
  });

  test("重复定义", () => {
    assertCompileError("词《甲》——一毕。词《甲》——二毕。", /词典编译存在歧义/);
  });

  test("三类错误可转为结构化诊断", () => {
    const cases = [
      ["「未闭合", "语法错误"],
      ["词《甲》——一毕。词《甲》——二毕。", "编译错误"],
      ["一加。", "运行错误"],
    ];
    for (const [source, category] of cases) {
      try {
        execute(source);
        assert.fail(`应当失败：${source}`);
      } catch (error) {
        const diagnostic = error.toDiagnostic();
        assert.deepEqual(Object.keys(diagnostic), [
          "category",
          "filename",
          "line",
          "column",
          "message",
        ]);
        assert.equal(diagnostic.category, category);
        assert.equal(diagnostic.filename, "<测试>");
        assert.equal(diagnostic.line, 1);
        assert.ok(diagnostic.column >= 1);
        assert.ok(diagnostic.message.length > 0);
      }
    }
  });

  test("错误分类单一：重复定义只在编译期拒绝且不产生输出", () => {
    const output = [];
    const interpreter = new Interpreter({ write: (chunk) => output.push(chunk) });
    assert.throws(
      () => interpreter.run("一！词《甲》——一毕。词《甲》——二毕。"),
      (error) => {
        assert.ok(error instanceof YanCompileError);
        assert.equal(error.category, "编译错误");
        return true;
      },
    );
    assert.deepEqual(output, []);
    assert.throws(
      () => execute("甲。词《甲》——一毕。"),
      (error) => {
        assert.ok(error instanceof YanRuntimeError);
        assert.equal(error.category, "运行错误");
        return true;
      },
    );
  });

  test("最长匹配后仍有未覆盖后缀则编译失败且不回溯", () => {
    const source = "词《甲》——一毕。词《甲乙》——二毕。词《乙丙》——三毕。甲乙丙。";
    assertCompileError(source, /在「丙」处无法按词典最长匹配/);
  });

  test("编译通过不改变先调用后定义的运行错误", () => {
    assertRuntimeError("甲。词《甲》——一毕。", /未知用户词《甲》/);
  });

  test("栈下溢不消耗已有值", () => {
    const interpreter = new Interpreter({ write: () => {} });
    assert.throws(() => interpreter.run("一加。"), YanRuntimeError);
    assert.deepEqual(interpreter.stack, [1n]);
  });

  test("算术类型错误", () => {
    assertRuntimeError("「一」二加。", /必须都是整数/);
  });

  test("条件类型错误", () => {
    assertRuntimeError("「真」？一；；。", /条件必须是整数/);
  });

  test("引文需要收尾括号", () => {
    assertSyntaxError("[一", /引文缺少收尾的「]」/);
  });

  test("孤立引文收尾括号", () => {
    assertSyntaxError("]。", /孤立的「]」/);
  });

  test("引文不能直接输出", () => {
    assertRuntimeError("[一]！", /引文不能直接输出/);
  });

  test("调拒绝非引文", () => {
    assertRuntimeError("一调。", /栈顶值必须是引文/);
  });

  test("择检查两个引文", () => {
    assertRuntimeError("一[一]二择。", /需要条件、真引文和假引文/);
  });

  test("择检查整数条件", () => {
    assertRuntimeError("「真」[一][二]择。", /条件必须是整数/);
  });

  test("双检查每个引文的单入单出栈效果", () => {
    assertRuntimeError("五[复乘][复]双。", /第二个引文必须具有\(甲--乙\)栈效果/);
  });

  test("旧中文方头括号不再识别", () => {
    assertSyntaxError("〔一〕。", /无法识别字符/);
  });

  test("向量字面量拒绝可执行条目", () => {
    assertSyntaxError("{一 弃}。", /只能包含字面量和嵌套向量/);
  });

  test("向量需要收尾括号", () => {
    assertSyntaxError("{一", /向量缺少收尾的「}」/);
  });

  test("首尾拒绝空向量", () => {
    assertRuntimeError("{}首。", /不能用于空向量/);
    assertRuntimeError("{}尾。", /不能用于空向量/);
  });

  test("滤检查输入类型", () => {
    assertRuntimeError("一[一]滤。", /需要一个向量和一个引文/);
  });

  test("滤检查引文条件类型", () => {
    assertRuntimeError("{一}[弃「真」]滤。", /结果必须是整数条件/);
  });

  test("滤检查引文栈效果", () => {
    assertRuntimeError("{一}[复]滤。", /必须具有\(值--条件\)栈效果/);
  });

  test("挑拒绝负数与越界序号", () => {
    assertRuntimeError("一 -1挑。", /序号必须是非负整数/);
    assertRuntimeError("一 一挑。", /小于剩余栈深/);
  });

  test("滤拒绝保持高度但换乱背景的引文", () => {
    assertRuntimeError("八 九{一}[轮弃零]滤。", /不得改变背景栈/);
  });

  test("双拒绝保持高度但换乱背景的引文", () => {
    assertRuntimeError("八 九 五[复乘][轮弃零]双。", /不得改变背景栈/);
  });
});


describe("言栈 0.8 CLI", () => {
  test("平方 demo", () => {
    const result = runCli("demos/01_square.yan");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "49\n25\n");
    assert.equal(result.stderr, "");
  });

  test("评级 demo", () => {
    const result = runCli("demos/02_grade.yan");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "优秀\n及格\n不及格\n");
    assert.equal(result.stderr, "");
  });

  test("斐波那契 demo", () => {
    const result = runCli("demos/03_fibonacci.yan");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "0\n1\n1\n2\n3\n5\n8\n13\n21\n34\n55\n");
    assert.equal(result.stderr, "");
  });

  test("引文与组合子 demo", () => {
    const result = runCli("demos/04_quotations.yan");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "49\n真\n假\n4\n25\n");
    assert.equal(result.stderr, "");
  });

  test("最长匹配 demo", () => {
    const result = runCli("demos/05_longest_match.yan");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "3\n2\n1\n1\n");
    assert.equal(result.stderr, "");
  });

  test("快速排序 demo", () => {
    const result = runCli("demos/06_quicksort.yan");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "{}\n{1}\n{0 1 2 3 3 5 6 7 8 9}\n{-9 -2 0 4 5}\n");
    assert.equal(result.stderr, "");
  });

  test("深度优先搜索 demo", () => {
    const result = runCli("demos/07_dfs.yan");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "1\n2\n4\n5\n3\n6\n1\n2\n3\n");
    assert.equal(result.stderr, "");
  });

  test("缺少文件无 Node traceback", () => {
    const result = runCli("demos/not-found.yan");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /错误：无法读取/);
    assert.doesNotMatch(result.stderr, /^\s+at\s/m);
  });

  test("运行错误含源位置且无 traceback", () => {
    const result = runCli("tests/fixtures/underflow.yan");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /运行错误：/);
    assert.match(result.stderr, /:1:1:/);
    assert.doesNotMatch(result.stderr, /^\s+at\s/m);
  });

  test("缺少参数返回用法状态码", () => {
    const result = runCli();
    assert.equal(result.status, 2);
    assert.match(result.stderr, /用法：node yanstack\.mjs/);
  });
});


describe("模块语法（MD2）", () => {
  test("库声明与引入", () => {
    const ast = parse("库《主》。引入「./a.yan」为《甲》。引入「b.yan」。");
    assert.deepEqual(
      ast.map((node) => node.kind),
      ["library", "import", "import"],
    );
    assert.equal(ast[0].name, "主");
    assert.equal(ast[1].path, "./a.yan");
    assert.equal(ast[1].alias, "甲");
    assert.equal(ast[2].alias, undefined);
  });

  test("公词与私有词", () => {
    const ast = parse("词《甲》——一毕。公词《乙》——二甲毕。");
    assert.equal(ast[0].public, false);
    assert.equal(ast[1].public, true);
    assert.equal(ast[1].name, "乙");
  });

  test("限定调用两种写法", () => {
    const ast = parse("排序:快排！《排序:快排》！");
    assert.equal(ast[0].kind, "qualifiedCall");
    assert.equal(ast[0].alias, "排序");
    assert.equal(ast[0].name, "快排");
    assert.equal(ast[2].kind, "qualifiedCall");
    assert.equal(ast[2].alias, "排序");
    assert.equal(ast[2].name, "快排");
  });

  test("模块节点执行时明确报未接入", () => {
    assertRuntimeError("库《主》。", /模块语法尚未接入/);
    assertRuntimeError("引入「a.yan」。", /模块语法尚未接入/);
    assertRuntimeError("甲:乙。", /跨库调用尚未实现/);
  });

  test("非法模块语法", () => {
    assertSyntaxError("库。", /「库」后必须紧跟《库名》/);
    assertSyntaxError("库《甲》", /库声明必须以「。」结束/);
    assertSyntaxError("引入。", /「引入」后必须紧跟/);
    assertSyntaxError("引入「a」为。", /「为」后必须紧跟《别名》/);
    assertSyntaxError("甲:！", /限定调用必须写成/);
    assertSyntaxError("《:甲》！", /限定调用必须写成/);
  });
});
