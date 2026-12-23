// 浏览器内运行 Yan：加载参考解释器 core.mjs，在独立 Worker 中执行并流式回传输出。
import { Compiler, Interpreter, Lexer, Parser, YanError } from "./core.mjs";

self.onmessage = function (event) {
  const data = event.data || {};
  const source = typeof data.source === "string" ? data.source : "";
  const filename = typeof data.filename === "string" ? data.filename : "playground.yan";
  const stdin = typeof data.stdin === "string" ? data.stdin : "";
  let stdinConsumed = false;
  const started = performance.now();
  const interpreter = new Interpreter({
    write: function (chunk) {
      self.postMessage({ type: "out", text: String(chunk) });
    },
    writeError: function (chunk) {
      self.postMessage({ type: "err", text: String(chunk) });
    },
    read: function () {
      if (stdinConsumed) return "";
      stdinConsumed = true;
      return stdin;
    },
  });
  try {
    const tokens = new Lexer(source, filename).tokenize();
    const parsed = new Parser(tokens).parse();
    const program = new Compiler(parsed).compile();
    interpreter.runProgram(program);
    self.postMessage({
      type: "exit",
      ok: true,
      ms: performance.now() - started,
      stack: interpreter.stack.length,
    });
  } catch (error) {
    if (error instanceof YanError || (error && error.category !== undefined)) {
      self.postMessage({ type: "err", text: error.category + "：" + error.message + "\n" });
      self.postMessage({
        type: "exit",
        ok: false,
        category: error.category,
        ms: performance.now() - started,
      });
    } else {
      const detail = error instanceof Error ? error.message : String(error);
      const hint = /stack/i.test(detail)
        ? "运行错误：递归或调用层级过深，超出浏览器调用栈上限。\n"
        : "运行错误：内部异常：" + detail + "\n";
      self.postMessage({ type: "err", text: hint });
      self.postMessage({
        type: "exit",
        ok: false,
        category: "运行错误",
        ms: performance.now() - started,
      });
    }
  }
};