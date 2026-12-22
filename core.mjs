

export const VERSION = "0.8";
export const CHINESE_DIGITS = new Map([
  ["零", 0n],
  ["一", 1n],
  ["二", 2n],
  ["三", 3n],
  ["四", 4n],
  ["五", 5n],
  ["六", 6n],
  ["七", 7n],
  ["八", 8n],
  ["九", 9n],
]);
export const PRIMITIVES = new Set([..."复弃换轮挑加减乘=><≥≤调择双长首尾单接滤取添片遍映置码字节串截拼读写警！"]);
export const STRUCTURES = new Set([..."词毕？[]{}"]);
export const TEXT_PRIMITIVES = new Map([
  ["大于等于", "≥"],
  ["小于等于", "≤"],
  ["大于", ">"],
  ["小于", "<"],
]);
const FIXED_BARE_CHARS = new Set([
  ...CHINESE_DIGITS.keys(),
  ...PRIMITIVES,
  ...STRUCTURES,
]);


function isQuotationValue(value) {
  return typeof value === "object" && value !== null && value.kind === "quotation";
}


function isVectorValue(value) {
  return typeof value === "object" && value !== null && value.kind === "vector";
}


function formatValue(value, nested = false) {
  if (typeof value === "bigint") return String(value);
  if (typeof value === "string") return nested ? `「${value}」` : value;
  if (isVectorValue(value)) {
    return `{${value.items.map((item) => formatValue(item, true)).join(" ")}}`;
  }
  return "[引文]";
}


export class YanError extends Error {
  constructor(message, token, category = "错误") {
    super(`${token.filename}:${token.line}:${token.column}: ${message}`);
    this.name = "YanError";
    this.messageDetail = message;
    this.token = token;
    this.category = category;
  }

  toDiagnostic() {
    return {
      category: this.category,
      filename: this.token?.filename ?? "<未知>",
      line: this.token?.line ?? 0,
      column: this.token?.column ?? 0,
      message: this.messageDetail,
    };
  }
}


export class YanSyntaxError extends YanError {
  constructor(message, token) {
    super(message, token, "语法错误");
    this.name = "YanSyntaxError";
  }
}


export class YanCompileError extends YanError {
  constructor(message, token) {
    super(message, token, "编译错误");
    this.name = "YanCompileError";
  }
}


export class YanRuntimeError extends YanError {
  constructor(message, token) {
    super(message, token, "运行错误");
    this.name = "YanRuntimeError";
  }
}


export class Lexer {
  constructor(source, filename) {
    this.chars = Array.from(source.replace(/\r\n?/g, "\n"));
    this.filename = filename;
    this.index = 0;
    this.line = 1;
    this.column = 1;
  }

  tokenize() {
    const tokens = [];
    while (this.index < this.chars.length) {
      const char = this.chars[this.index];
      const textPrimitive = this.matchTextPrimitive();
      if (/\s/u.test(char)) {
        this.advance();
      } else if (char === "，" || char === "、") {
        this.advance();
      } else if (char === "#") {
        this.skipComment();
      } else if (char === "「") {
        tokens.push(this.readDelimited("string", "」"));
      } else if (char === "《") {
        tokens.push(this.readDelimited("word", "》"));
      } else if (this.startsNumber()) {
        tokens.push(this.readNumber());
      } else if (char === "—" && this.chars[this.index + 1] === "—") {
        const start = this.tokenHere("——", "——");
        this.advance();
        this.advance();
        tokens.push(start);
      } else if (textPrimitive !== null) {
        tokens.push(this.tokenHere("primitive", textPrimitive.canonical));
        for (let count = 0; count < Array.from(textPrimitive.text).length; count += 1) {
          this.advance();
        }
      } else if (CHINESE_DIGITS.has(char)) {
        tokens.push(this.tokenHere("number", CHINESE_DIGITS.get(char)));
        this.advance();
      } else if (PRIMITIVES.has(char)) {
        tokens.push(this.tokenHere("primitive", char));
        this.advance();
      } else if (STRUCTURES.has(char)) {
        tokens.push(this.tokenHere(char, char));
        this.advance();
      } else if (char === "。" || char === "；") {
        tokens.push(this.tokenHere(char, char));
        this.advance();
      } else if (this.isBareChar(char)) {
        tokens.push(this.readBare());
      } else {
        throw new YanSyntaxError(`无法识别字符 ${JSON.stringify(char)}`, this.tokenHere(char));
      }
    }
    tokens.push(this.tokenHere("eof", ""));
    return tokens;
  }

  tokenHere(kind, value = "") {
    return {
      kind,
      value,
      filename: this.filename,
      line: this.line,
      column: this.column,
    };
  }

  advance() {
    const char = this.chars[this.index];
    this.index += 1;
    if (char === "\n") {
      this.line += 1;
      this.column = 1;
    } else {
      this.column += 1;
    }
  }

  skipComment() {
    while (this.index < this.chars.length && this.chars[this.index] !== "\n") {
      this.advance();
    }
  }

  startsNumber() {
    const char = this.chars[this.index];
    const next = this.chars[this.index + 1];
    return this.isAsciiDigit(char) || (char === "-" && this.isAsciiDigit(next));
  }

  isAsciiDigit(char) {
    return char !== undefined && char >= "0" && char <= "9";
  }

  isBareChar(char) {
    return char !== undefined && /^[\p{L}_]$/u.test(char);
  }

  matchTextPrimitive() {
    for (const [text, canonical] of TEXT_PRIMITIVES) {
      const chars = Array.from(text);
      const matches = chars.every(
        (char, offset) => this.chars[this.index + offset] === char,
      );
      if (matches) return { text, canonical };
    }
    return null;
  }

  readNumber() {
    const start = this.tokenHere("number");
    const startIndex = this.index;
    if (this.chars[this.index] === "-") {
      this.advance();
    }
    while (this.isAsciiDigit(this.chars[this.index])) {
      this.advance();
    }
    return {
      ...start,
      value: BigInt(this.chars.slice(startIndex, this.index).join("")),
    };
  }

  readBare() {
    const start = this.tokenHere("bare");
    const startIndex = this.index;
    while (
      this.isBareChar(this.chars[this.index]) &&
      !FIXED_BARE_CHARS.has(this.chars[this.index]) &&
      this.matchTextPrimitive() === null
    ) {
      this.advance();
    }
    if (this.chars[this.index] === ":") {
      this.advance();
      while (
        this.isBareChar(this.chars[this.index]) &&
        !FIXED_BARE_CHARS.has(this.chars[this.index]) &&
        this.matchTextPrimitive() === null
      ) {
        this.advance();
      }
      return {
        ...start,
        kind: "qualified",
        value: this.chars.slice(startIndex, this.index).join(""),
      };
    }
    return {
      ...start,
      value: this.chars.slice(startIndex, this.index).join(""),
    };
  }

  readDelimited(kind, closing) {
    const start = this.tokenHere(kind);
    this.advance();
    const chars = [];
    while (this.index < this.chars.length) {
      const char = this.chars[this.index];
      if (char === closing) {
        this.advance();
        const value = chars.join("");
        if (kind === "word" && value.length === 0) {
          throw new YanSyntaxError("词名不能为空", start);
        }
        return { ...start, value };
      }
      if (kind === "word" && char === "《") {
        throw new YanSyntaxError("词名不能包含嵌套书名号", start);
      }
      if (char === "\n") {
        const label = kind === "string" ? "字符串" : "词名";
        throw new YanSyntaxError(`${label}不能跨行或缺少${closing}`, start);
      }
      chars.push(char);
      this.advance();
    }
    const label = kind === "string" ? "字符串" : "词名";
    throw new YanSyntaxError(`未闭合的${label}，缺少${closing}`, start);
  }
}


export class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.index = 0;
  }

  parse() {
    const program = [];
    while (this.peek().kind !== "eof") {
      program.push(...this.parseStatement());
    }
    return program;
  }

  peek() {
    return this.tokens[this.index];
  }

  take() {
    const token = this.tokens[this.index];
    this.index += 1;
    return token;
  }

  isOutput(token) {
    return token.kind === "primitive" && token.value === "！";
  }

  parseStatement() {
    if (this.peek().kind === "词") {
      const start = this.take();
      const definition = this.parseDefinition(start, false);
      if (this.peek().kind !== "。") {
        throw new YanSyntaxError("定义必须以「毕。」结束", this.peek());
      }
      this.take();
      return [definition];
    }
    if (
      this.peek().kind === "bare" &&
      this.peek().value === "公" &&
      this.tokens[this.index + 1]?.kind === "词"
    ) {
      const start = this.take();
      this.take();
      const definition = this.parseDefinition(start, true);
      if (this.peek().kind !== "。") {
        throw new YanSyntaxError("定义必须以「毕。」结束", this.peek());
      }
      this.take();
      return [definition];
    }
    if (this.peek().kind === "bare" && this.peek().value === "库") {
      return [this.parseLibrary()];
    }
    if (this.peek().kind === "bare" && this.peek().value === "引入") {
      return [this.parseImport()];
    }

    const start = this.peek();
    const items = [];
    while (
      this.peek().kind !== "eof" &&
      this.peek().kind !== "。" &&
      !this.isOutput(this.peek())
    ) {
      items.push(this.parseItem());
    }
    if (this.peek().kind === "。") {
      const end = this.take();
      if (items.length === 0) {
        throw new YanSyntaxError("不允许空语句", end);
      }
      return items;
    }
    if (this.isOutput(this.peek())) {
      const output = this.take();
      items.push({ kind: "primitive", name: "！", token: output });
      return items;
    }
    throw new YanSyntaxError("语句缺少终止符「。」或「！」", start);
  }

  parseItem() {
    const token = this.take();
    if (token.kind === "number" || token.kind === "string") {
      return { kind: "literal", value: token.value, token };
    }
    if (token.kind === "primitive") {
      return { kind: "primitive", name: token.value, token };
    }
    if (token.kind === "qualified" || (token.kind === "word" && token.value.includes(":"))) {
      const separator = token.value.indexOf(":");
      const alias = token.value.slice(0, separator);
      const name = token.value.slice(separator + 1);
      if (alias === "" || name === "") {
        throw new YanSyntaxError("限定调用必须写成 别名:词名", token);
      }
      return { kind: "qualifiedCall", alias, name, token };
    }
    if (token.kind === "word") {
      return { kind: "call", name: token.value, token };
    }
    if (token.kind === "bare") {
      return { kind: "bare", text: token.value, token };
    }
    if (token.kind === "？") {
      return this.parseConditional(token);
    }
    if (token.kind === "[") {
      return this.parseQuotation(token);
    }
    if (token.kind === "{") {
      return this.parseVector(token);
    }
    if (token.kind === "词") {
      throw new YanSyntaxError("定义必须是独立的顶层语句", token);
    }
    if (["毕", "；", "]", "}"].includes(token.kind)) {
      throw new YanSyntaxError(`孤立的「${token.value}」`, token);
    }
    if (token.kind === "——") {
      throw new YanSyntaxError("「——」只能用于定义头", token);
    }
    throw new YanSyntaxError(`此处不能使用「${token.value}」`, token);
  }

  parseItems(stops) {
    const items = [];
    while (this.peek().kind !== "eof" && !stops.has(this.peek().kind)) {
      if (this.peek().kind === "。") {
        throw new YanSyntaxError("「。」不能出现在定义、条件或引文内部", this.peek());
      }
      items.push(this.parseItem());
    }
    return items;
  }

  parseDefinition(start, isPublic) {
    if (this.peek().kind !== "word") {
      throw new YanSyntaxError("「词」后必须紧跟《词名》", this.peek());
    }
    const name = this.take();
    if (this.peek().kind !== "——") {
      throw new YanSyntaxError("定义头后必须使用「——」", this.peek());
    }
    this.take();
    const body = this.parseItems(new Set(["毕"]));
    if (this.peek().kind !== "毕") {
      throw new YanSyntaxError(`词《${name.value}》缺少「毕」`, start);
    }
    this.take();
    return { kind: "definition", name: name.value, body, token: start, public: isPublic };
  }

  parseLibrary() {
    const start = this.take();
    if (this.peek().kind !== "word") {
      throw new YanSyntaxError("「库」后必须紧跟《库名》", this.peek());
    }
    const name = this.take();
    if (this.peek().kind !== "。") {
      throw new YanSyntaxError("库声明必须以「。」结束", this.peek());
    }
    this.take();
    return { kind: "library", name: name.value, token: start };
  }

  parseImport() {
    const start = this.take();
    if (this.peek().kind !== "string") {
      throw new YanSyntaxError("「引入」后必须紧跟「路径」字符串", this.peek());
    }
    const path = this.take();
    let alias;
    if (this.peek().kind === "bare" && this.peek().value === "为") {
      this.take();
      if (this.peek().kind !== "word") {
        throw new YanSyntaxError("「为」后必须紧跟《别名》", this.peek());
      }
      alias = this.take().value;
    }
    if (this.peek().kind !== "。") {
      throw new YanSyntaxError("引入声明必须以「。」结束", this.peek());
    }
    this.take();
    return { kind: "import", path: path.value, alias, token: start };
  }

  parseConditional(start) {
    const thenBody = this.parseItems(new Set(["；"]));
    if (this.peek().kind !== "；") {
      throw new YanSyntaxError("「？」缺少真假分支间的「；」", start);
    }
    this.take();
    const elseBody = this.parseItems(new Set(["；"]));
    if (this.peek().kind !== "；") {
      throw new YanSyntaxError("「？」缺少收尾的「；」", start);
    }
    this.take();
    return { kind: "conditional", thenBody, elseBody, token: start };
  }

  parseQuotation(start) {
    const body = this.parseItems(new Set(["]"]));
    if (this.peek().kind !== "]") {
      throw new YanSyntaxError("引文缺少收尾的「]」", start);
    }
    this.take();
    return { kind: "quotation", body, token: start };
  }

  parseVector(start) {
    const items = [];
    while (this.peek().kind !== "eof" && this.peek().kind !== "}") {
      const token = this.take();
      if (token.kind === "number" || token.kind === "string") {
        items.push(token.value);
      } else if (token.kind === "{") {
        items.push(this.parseVector(token));
      } else {
        throw new YanSyntaxError("向量字面量只能包含字面量和嵌套向量", token);
      }
    }
    if (this.peek().kind !== "}") {
      throw new YanSyntaxError("向量缺少收尾的「}」", start);
    }
    this.take();
    return { kind: "vector", items, token: start };
  }
}


export class Compiler {
  constructor(program) {
    this.program = program;
    this.dictionary = new Map();
    this.names = [];
  }

  compile() {
    for (const node of this.program) {
      if (node.kind !== "definition") continue;
      if (this.dictionary.has(node.name)) {
        throw new YanCompileError(`重复定义《${node.name}》，词典编译存在歧义`, node.token);
      }
      this.dictionary.set(node.name, node.body);
    }
    this.names = [...this.dictionary.keys()].sort((left, right) => {
      const lengthDifference = Array.from(right).length - Array.from(left).length;
      return lengthDifference || left.localeCompare(right);
    });
    return this.compileItems(this.program);
  }

  compileItems(items) {
    const compiled = [];
    for (const node of items) {
      if (node.kind === "bare") {
        compiled.push(...this.compileBare(node));
      } else if (node.kind === "definition") {
        compiled.push({ ...node, body: this.compileItems(node.body) });
      } else if (node.kind === "conditional") {
        compiled.push({
          ...node,
          thenBody: this.compileItems(node.thenBody),
          elseBody: this.compileItems(node.elseBody),
        });
      } else if (node.kind === "quotation") {
        compiled.push({ ...node, body: this.compileItems(node.body) });
      } else {
        compiled.push(node);
      }
    }
    return compiled;
  }

  compileBare(node) {
    const chars = Array.from(node.text);
    const calls = [];
    let offset = 0;
    while (offset < chars.length) {
      const remaining = chars.slice(offset).join("");
      const name = this.names.find((candidate) => remaining.startsWith(candidate));
      if (name === undefined) {
        const token = {
          ...node.token,
          column: node.token.column + offset,
        };
        throw new YanCompileError(
          `裸词串《${node.text}》在「${remaining}」处无法按词典最长匹配完成切分`,
          token,
        );
      }
      calls.push({
        kind: "call",
        name,
        token: { ...node.token, column: node.token.column + offset },
      });
      offset += Array.from(name).length;
    }
    return calls;
  }
}


export class Interpreter {
  constructor(options = process.stdout) {
    this.output = options;
    this.errorOutput =
      typeof options.writeError === "function" ? { write: options.writeError } : { write: () => {} };
    this.input = typeof options.read === "function" ? options.read : () => "";
    this.stack = [];
    this.words = new Map();
  }

  run(source, filename = "<输入>") {
    const tokens = new Lexer(source, filename).tokenize();
    const program = new Compiler(new Parser(tokens).parse()).compile();
    return this.runProgram(program);
  }

  runProgram(program) {
    this.stack = [];
    this.words = new Map();
    this.executeItems(program);
    return this.stack;
  }

  executeItems(items) {
    for (const node of items) {
      if (node.kind === "literal") {
        this.stack.push(node.value);
      } else if (node.kind === "quotation") {
        this.stack.push(node);
      } else if (node.kind === "vector") {
        this.stack.push(node);
      } else if (node.kind === "primitive") {
        this.executePrimitive(node.name, node.token);
      } else if (node.kind === "call") {
        const body = this.words.get(node.name);
        if (body === undefined) {
          throw new YanRuntimeError(`未知用户词《${node.name}》`, node.token);
        }
        this.executeItems(body);
      } else if (node.kind === "definition") {
        if (this.words.has(node.name)) {
          throw new YanRuntimeError(`重复定义《${node.name}》`, node.token);
        }
        this.words.set(node.name, node.body);
      } else if (node.kind === "conditional") {
        this.require(1, "？", node.token);
        const condition = this.stack.at(-1);
        if (typeof condition !== "bigint") {
          throw new YanRuntimeError("「？」的条件必须是整数", node.token);
        }
        this.stack.pop();
        this.executeItems(condition === 0n ? node.elseBody : node.thenBody);
      } else if (node.kind === "library" || node.kind === "import") {
        throw new YanRuntimeError("模块语法尚未接入运行流程", node.token);
      } else if (node.kind === "qualifiedCall") {
        throw new YanRuntimeError(
          `跨库调用尚未实现《${node.alias}:${node.name}》`,
          node.token,
        );
      }
    }
  }

  require(count, name, token) {
    if (this.stack.length < count) {
      throw new YanRuntimeError(
        `「${name}」需要${count}个栈值，当前只有${this.stack.length}个`,
        token,
      );
    }
  }

  integerOperands(name, token) {
    this.require(2, name, token);
    const left = this.stack.at(-2);
    const right = this.stack.at(-1);
    if (typeof left !== "bigint" || typeof right !== "bigint") {
      throw new YanRuntimeError(`「${name}」的两个操作数必须都是整数`, token);
    }
    return [left, right];
  }

  assertBackground(background, name, token) {
    for (let index = 0; index < background.length; index += 1) {
      if (this.stack[index] !== background[index]) {
        throw new YanRuntimeError(`「${name}」的引文不得改变背景栈`, token);
      }
    }
  }

  writeChunk(writer, chunk, token) {
    try {
      writer.write(chunk);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new YanRuntimeError(`输出失败：${detail}`, token);
    }
  }

  executePrimitive(name, token) {
    if (name === "复") {
      this.require(1, name, token);
      this.stack.push(this.stack.at(-1));
      return;
    }
    if (name === "弃") {
      this.require(1, name, token);
      this.stack.pop();
      return;
    }
    if (name === "换") {
      this.require(2, name, token);
      [this.stack[this.stack.length - 2], this.stack[this.stack.length - 1]] = [
        this.stack.at(-1),
        this.stack.at(-2),
      ];
      return;
    }
    if (name === "轮") {
      this.require(3, name, token);
      const first = this.stack.splice(-3, 1)[0];
      this.stack.push(first);
      return;
    }
    if (name === "挑") {
      this.require(1, name, token);
      const index = this.stack.at(-1);
      if (typeof index !== "bigint" || index < 0n || index >= BigInt(this.stack.length - 1)) {
        throw new YanRuntimeError("「挑」的序号必须是非负整数且小于剩余栈深", token);
      }
      const value = this.stack[this.stack.length - 2 - Number(index)];
      this.stack.pop();
      this.stack.push(value);
      return;
    }
    if (name === "调") {
      this.require(1, name, token);
      const quotation = this.stack.at(-1);
      if (!isQuotationValue(quotation)) {
        throw new YanRuntimeError("「调」的栈顶值必须是引文", token);
      }
      this.stack.pop();
      this.executeItems(quotation.body);
      return;
    }
    if (name === "择") {
      this.require(3, name, token);
      const condition = this.stack.at(-3);
      const trueQuotation = this.stack.at(-2);
      const falseQuotation = this.stack.at(-1);
      if (!isQuotationValue(trueQuotation) || !isQuotationValue(falseQuotation)) {
        throw new YanRuntimeError("「择」需要条件、真引文和假引文", token);
      }
      if (typeof condition !== "bigint") {
        throw new YanRuntimeError("「择」的条件必须是整数", token);
      }
      this.stack.splice(-3, 3);
      this.executeItems(condition === 0n ? falseQuotation.body : trueQuotation.body);
      return;
    }
    if (name === "双") {
      this.require(3, name, token);
      const input = this.stack.at(-3);
      const firstQuotation = this.stack.at(-2);
      const secondQuotation = this.stack.at(-1);
      if (!isQuotationValue(firstQuotation) || !isQuotationValue(secondQuotation)) {
        throw new YanRuntimeError("「双」需要一个输入值和两个引文", token);
      }
      const baseHeight = this.stack.length - 3;
      this.stack.splice(baseHeight, 3);
      const background = this.stack.slice();
      const apply = (quotation, label) => {
        this.stack.push(input);
        this.executeItems(quotation.body);
        if (this.stack.length !== baseHeight + 1) {
          throw new YanRuntimeError(`「双」的${label}引文必须具有(甲--乙)栈效果`, token);
        }
        this.assertBackground(background, name, token);
        return this.stack.pop();
      };
      const firstResult = apply(firstQuotation, "第一个");
      const secondResult = apply(secondQuotation, "第二个");
      this.stack.push(firstResult, secondResult);
      return;
    }
    if (name === "长") {
      this.require(1, name, token);
      const vector = this.stack.at(-1);
      if (!isVectorValue(vector)) throw new YanRuntimeError("「长」需要向量", token);
      this.stack.pop();
      this.stack.push(BigInt(vector.items.length));
      return;
    }
    if (name === "首" || name === "尾") {
      this.require(1, name, token);
      const vector = this.stack.at(-1);
      if (!isVectorValue(vector)) throw new YanRuntimeError(`「${name}」需要向量`, token);
      if (vector.items.length === 0) {
        throw new YanRuntimeError(`「${name}」不能用于空向量`, token);
      }
      this.stack.pop();
      this.stack.push(
        name === "首"
          ? vector.items[0]
          : { kind: "vector", items: vector.items.slice(1), token },
      );
      return;
    }
    if (name === "单") {
      this.require(1, name, token);
      this.stack.push({ kind: "vector", items: [this.stack.pop()], token });
      return;
    }
    if (name === "接") {
      this.require(2, name, token);
      const left = this.stack.at(-2);
      const right = this.stack.at(-1);
      if (!isVectorValue(left) || !isVectorValue(right)) {
        throw new YanRuntimeError("「接」需要两个向量", token);
      }
      this.stack.splice(-2, 2, {
        kind: "vector",
        items: [...left.items, ...right.items],
        token,
      });
      return;
    }
    if (name === "滤") {
      this.require(2, name, token);
      const vector = this.stack.at(-2);
      const quotation = this.stack.at(-1);
      if (!isVectorValue(vector) || !isQuotationValue(quotation)) {
        throw new YanRuntimeError("「滤」需要一个向量和一个引文", token);
      }
      this.stack.pop();
      this.stack.pop();
      const baseHeight = this.stack.length;
      const background = this.stack.slice();
      const selected = [];
      for (const item of vector.items) {
        this.stack.push(item);
        this.executeItems(quotation.body);
        if (this.stack.length !== baseHeight + 1) {
          throw new YanRuntimeError("「滤」的引文必须具有(值--条件)栈效果", token);
        }
        this.assertBackground(background, name, token);
        const condition = this.stack.pop();
        if (typeof condition !== "bigint") {
          throw new YanRuntimeError("「滤」的引文结果必须是整数条件", token);
        }
        if (condition !== 0n) selected.push(item);
      }
      this.stack.push({ kind: "vector", items: selected, token });
      return;
    }
    if (name === "取") {
      this.require(2, name, token);
      const index = this.stack.at(-1);
      const vector = this.stack.at(-2);
      if (!isVectorValue(vector)) {
        throw new YanRuntimeError("「取」需要一个向量和整数序号", token);
      }
      if (typeof index !== "bigint") {
        throw new YanRuntimeError("「取」的序号必须是整数", token);
      }
      if (index < 0n || index >= BigInt(vector.items.length)) {
        throw new YanRuntimeError(
          `「取」的序号越界：${index}，向量长度 ${vector.items.length}`,
          token,
        );
      }
      this.stack.splice(-2, 2, vector.items[Number(index)]);
      return;
    }
    if (name === "添") {
      this.require(2, name, token);
      const vector = this.stack.at(-2);
      const value = this.stack.at(-1);
      if (!isVectorValue(vector)) {
        throw new YanRuntimeError("「添」需要一个向量和值", token);
      }
      this.stack.splice(-2, 2, { kind: "vector", items: [...vector.items, value], token });
      return;
    }
    if (name === "置") {
      this.require(3, name, token);
      const value = this.stack.at(-1);
      const index = this.stack.at(-2);
      const vector = this.stack.at(-3);
      if (!isVectorValue(vector)) {
        throw new YanRuntimeError("「置」需要一个向量、序号和值", token);
      }
      if (typeof index !== "bigint") {
        throw new YanRuntimeError("「置」的序号必须是整数", token);
      }
      if (index < 0n || index >= BigInt(vector.items.length)) {
        throw new YanRuntimeError(
          `「置」的序号越界：${index}，向量长度 ${vector.items.length}`,
          token,
        );
      }
      const items = [...vector.items];
      items[Number(index)] = value;
      this.stack.splice(-3, 3, { kind: "vector", items, token });
      return;
    }
    if (name === "片") {
      this.require(3, name, token);
      const end = this.stack.at(-1);
      const start = this.stack.at(-2);
      const vector = this.stack.at(-3);
      if (!isVectorValue(vector)) {
        throw new YanRuntimeError("「片」需要一个向量和起止序号", token);
      }
      if (typeof start !== "bigint" || typeof end !== "bigint") {
        throw new YanRuntimeError("「片」的起止序号必须是整数", token);
      }
      if (start < 0n || end < start || end > BigInt(vector.items.length)) {
        throw new YanRuntimeError(
          `「片」的区间越界：${start}..${end}，向量长度 ${vector.items.length}`,
          token,
        );
      }
      this.stack.splice(-3, 3, {
        kind: "vector",
        items: vector.items.slice(Number(start), Number(end)),
        token,
      });
      return;
    }
    if (name === "遍" || name === "映") {
      this.require(2, name, token);
      const quotation = this.stack.at(-1);
      const vector = this.stack.at(-2);
      if (!isVectorValue(vector) || !isQuotationValue(quotation)) {
        throw new YanRuntimeError(`「${name}」需要一个向量和一个引文`, token);
      }
      this.stack.pop();
      this.stack.pop();
      const baseHeight = this.stack.length;
      const background = this.stack.slice();
      const results = [];
      for (const item of vector.items) {
        this.stack.push(item);
        this.executeItems(quotation.body);
        const expectedHeight = name === "遍" ? baseHeight : baseHeight + 1;
        const effect = name === "遍" ? "(值-- )" : "(值--新值)";
        if (this.stack.length !== expectedHeight) {
          throw new YanRuntimeError(`「${name}」的引文必须具有${effect}栈效果`, token);
        }
        this.assertBackground(background, name, token);
        if (name === "映") results.push(this.stack.pop());
      }
      if (name === "映") {
        this.stack.push({ kind: "vector", items: results, token });
      }
      return;
    }
    if (name === "码") {
      this.require(1, name, token);
      const text = this.stack.at(-1);
      if (typeof text !== "string") {
        throw new YanRuntimeError("「码」需要字符串", token);
      }
      this.stack.pop();
      this.stack.push({
        kind: "vector",
        items: Array.from(text, (char) => BigInt(char.codePointAt(0))),
        token,
      });
      return;
    }
    if (name === "字") {
      this.require(1, name, token);
      const vector = this.stack.at(-1);
      if (!isVectorValue(vector)) {
        throw new YanRuntimeError("「字」需要码点向量", token);
      }
      const chunks = [];
      for (const item of vector.items) {
        if (
          typeof item !== "bigint" ||
          item < 0n ||
          item > 0x10ffffn ||
          (item >= 0xd800n && item <= 0xdfffn)
        ) {
          throw new YanRuntimeError(
            `「字」的元素不是合法码点：${formatValue(item, true)}`,
            token,
          );
        }
        chunks.push(String.fromCodePoint(Number(item)));
      }
      this.stack.pop();
      this.stack.push(chunks.join(""));
      return;
    }
    if (name === "节") {
      this.require(1, name, token);
      const text = this.stack.at(-1);
      if (typeof text !== "string") {
        throw new YanRuntimeError("「节」需要字符串", token);
      }
      this.stack.pop();
      this.stack.push({
        kind: "vector",
        items: [...new TextEncoder().encode(text)].map((byte) => BigInt(byte)),
        token,
      });
      return;
    }
    if (name === "串") {
      this.require(1, name, token);
      const vector = this.stack.at(-1);
      if (!isVectorValue(vector)) {
        throw new YanRuntimeError("「串」需要字节向量", token);
      }
      const bytes = new Uint8Array(vector.items.length);
      for (let index = 0; index < vector.items.length; index += 1) {
        const item = vector.items[index];
        if (typeof item !== "bigint" || item < 0n || item > 255n) {
          throw new YanRuntimeError(
            `「串」的元素不是字节：${formatValue(item, true)}`,
            token,
          );
        }
        bytes[index] = Number(item);
      }
      let text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new YanRuntimeError("「串」的字节不是合法 UTF-8", token);
      }
      this.stack.pop();
      this.stack.push(text);
      return;
    }
    if (name === "截") {
      this.require(3, name, token);
      const end = this.stack.at(-1);
      const start = this.stack.at(-2);
      const text = this.stack.at(-3);
      if (typeof text !== "string") {
        throw new YanRuntimeError("「截」需要一个字符串和起止序号", token);
      }
      if (typeof start !== "bigint" || typeof end !== "bigint") {
        throw new YanRuntimeError("「截」的起止序号必须是整数", token);
      }
      const chars = Array.from(text);
      if (start < 0n || end < start || end > BigInt(chars.length)) {
        throw new YanRuntimeError(
          `「截」的区间越界：${start}..${end}，码点长度 ${chars.length}`,
          token,
        );
      }
      this.stack.splice(-3, 3, chars.slice(Number(start), Number(end)).join(""));
      return;
    }
    if (name === "拼") {
      this.require(2, name, token);
      const right = this.stack.at(-1);
      const left = this.stack.at(-2);
      if (typeof left !== "string" || typeof right !== "string") {
        throw new YanRuntimeError("「拼」需要两个字符串", token);
      }
      this.stack.splice(-2, 2, left + right);
      return;
    }
    if (name === "读") {
      this.stack.push(this.input());
      return;
    }
    if (name === "写" || name === "警") {
      this.require(1, name, token);
      const value = this.stack.at(-1);
      let chunk;
      if (typeof value === "string") {
        chunk = value;
      } else if (isVectorValue(value)) {
        const bytes = new Uint8Array(value.items.length);
        for (let index = 0; index < value.items.length; index += 1) {
          const item = value.items[index];
          if (typeof item !== "bigint" || item < 0n || item > 255n) {
            throw new YanRuntimeError(
              `「${name}」的元素不是字节：${formatValue(item, true)}`,
              token,
            );
          }
          bytes[index] = Number(item);
        }
        chunk = bytes;
      } else {
        throw new YanRuntimeError(`「${name}」需要字符串或字节向量`, token);
      }
      this.writeChunk(name === "写" ? this.output : this.errorOutput, chunk, token);
      this.stack.pop();
      return;
    }
    if (name === "！") {
      this.require(1, name, token);
      const value = this.stack.at(-1);
      if (isQuotationValue(value)) {
        throw new YanRuntimeError("引文不能直接输出，请先用「调」「择」或「双」执行", token);
      }
      this.writeChunk(this.output, `${formatValue(value)}\n`, token);
      this.stack.pop();
      return;
    }
    if (name === "=") {
      this.require(2, name, token);
      const left = this.stack.at(-2);
      const right = this.stack.at(-1);
      const result = typeof left === typeof right && left === right ? 1n : 0n;
      this.stack.splice(-2, 2, result);
      return;
    }
    if (["加", "减", "乘", ">", "<", "≥", "≤"].includes(name)) {
      const [left, right] = this.integerOperands(name, token);
      let result;
      if (name === "加") result = left + right;
      else if (name === "减") result = left - right;
      else if (name === "乘") result = left * right;
      else if (name === ">") result = left > right ? 1n : 0n;
      else if (name === "<") result = left < right ? 1n : 0n;
      else if (name === "≥") result = left >= right ? 1n : 0n;
      else result = left <= right ? 1n : 0n;
      this.stack.splice(-2, 2, result);
      return;
    }
    throw new YanRuntimeError(`未实现的原语「${name}」`, token);
  }
}



