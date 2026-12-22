// B2.2 函数符号分配：先在收集遍声明全部用户词，再在生成遍解析调用索引。
// 索引规则固定为顶层定义在源码中的出现顺序，保证前向引用与自递归都能解析。

export class FunctionTable {
  #names = [];
  #entries = new Map();
  #sealed = false;

  declare(name, token) {
    if (this.#sealed) throw new Error(`函数表已封存，不能再声明《${name}》`);
    const existing = this.#entries.get(name);
    if (existing !== undefined) {
      const first = existing.token === undefined ? "" : `（首次定义于 ${existing.token.line}:${existing.token.column}）`;
      const again = token === undefined ? "" : `（再次定义于 ${token.line}:${token.column}）`;
      throw new Error(`重复定义《${name}》${first}${again}`);
    }
    const index = this.#names.length;
    this.#names.push(name);
    this.#entries.set(name, { index, token });
    return index;
  }

  seal() {
    this.#sealed = true;
  }

  get sealed() {
    return this.#sealed;
  }

  get size() {
    return this.#names.length;
  }

  indexOf(name) {
    if (!this.#sealed) throw new Error("函数表尚未封存，索引不可用");
    const entry = this.#entries.get(name);
    if (entry === undefined) throw new Error(`未知用户词《${name}》`);
    return entry.index;
  }

  names() {
    return [...this.#names];
  }
}


export function buildFunctionTable(program) {
  const table = new FunctionTable();
  for (const node of program) {
    if (node.kind === "definition") table.declare(node.name, node.token);
  }
  table.seal();
  return table;
}
