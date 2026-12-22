// MD1 模块加载与依赖图：路径规范化、规范模块 ID、去重、循环检测、初始化顺序。
// 规范见 SPEC §11；本文件只解析模块头部（库/引入），不执行模块体。

import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { Compiler, Lexer, Parser, YanCompileError } from "./core.mjs";


export class ModuleError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "ModuleError";
    this.category = "编译错误";
    this.details = details;
  }
}


function toPosix(path) {
  return path.split(sep).join("/");
}


// (项目根, 引用方文件, 原始路径 -- 规范模块 ID)
export function canonicalModuleId(projectRoot, importerFile, rawPath) {
  if (!rawPath.endsWith(".yan")) {
    throw new ModuleError(`模块路径必须以 .yan 结尾：${rawPath}`, { rawPath });
  }
  if (rawPath.includes("\\")) {
    throw new ModuleError(`模块路径不得包含主机分隔符：${rawPath}`, { rawPath });
  }
  if (isAbsolute(rawPath)) {
    throw new ModuleError(`模块路径不得为绝对路径：${rawPath}`, { rawPath });
  }
  const base =
    rawPath.startsWith("./") || rawPath.startsWith("../")
      ? dirname(resolve(importerFile))
      : resolve(projectRoot);
  const absolute = resolve(base, rawPath);
  const root = resolve(projectRoot);
  const relativePath = relative(root, absolute);
  if (relativePath === "" || relativePath.startsWith("..") || isAbsolute(relativePath)) {
    throw new ModuleError(`模块路径逃出项目根：${rawPath}`, {
      projectRoot: root,
      attempted: absolute,
      rawPath,
    });
  }
  return toPosix(relativePath);
}


// 解析模块头部：库声明与引入。返回 {name, imports, restIndex}。
export function parseModuleHeader(source, filename, { allowMissingName = false } = {}) {
  const tokens = new Lexer(source, filename).tokenize();
  let index = 0;
  const peek = () => tokens[index];
  const take = () => tokens[index++];
  const expectTerminator = (token) => {
    const terminator = take();
    if (terminator.kind !== "。") {
      throw new ModuleError(
        `${token.filename}:${token.line}:${token.column}: 模块头部语句必须以「。」结束`,
        { filename, line: token.line, column: token.column },
      );
    }
  };

  let name = "<entry>";
  if (peek().kind === "bare" && peek().value === "库") {
    const keyword = take();
    const nameToken = take();
    if (nameToken.kind !== "word") {
      throw new ModuleError(
        `${filename}:${keyword.line}:${keyword.column}: 「库」后必须紧跟《库名》`,
        { filename, line: keyword.line, column: keyword.column },
      );
    }
    name = nameToken.value;
    expectTerminator(nameToken);
  } else if (!allowMissingName) {
    const token = peek();
    throw new ModuleError(
      `${filename}:${token.line}:${token.column}: 库文件首条语句必须是「库《名称》。」`,
      { filename, line: token.line, column: token.column },
    );
  }

  const imports = [];
  while (peek().kind === "bare" && peek().value === "引入") {
    take();
    const pathToken = take();
    if (pathToken.kind !== "string") {
      throw new ModuleError(
        `${filename}:${pathToken.line}:${pathToken.column}: 「引入」后必须紧跟「路径」字符串`,
        { filename, line: pathToken.line, column: pathToken.column },
      );
    }
    let alias;
    let aliasToken;
    if (peek().kind === "bare" && peek().value === "为") {
      take();
      aliasToken = take();
      if (aliasToken.kind !== "word") {
        throw new ModuleError(
          `${filename}:${aliasToken.line}:${aliasToken.column}: 「为」后必须紧跟《别名》`,
          { filename, line: aliasToken.line, column: aliasToken.column },
        );
      }
      alias = aliasToken.value;
    }
    expectTerminator(pathToken);
    imports.push({
      rawPath: pathToken.value,
      alias,
      line: pathToken.line,
      column: pathToken.column,
    });
  }
  return { name, imports, restIndex: index };
}


// 读入口及其依赖，返回 {entryId, modules, order}。
// modules: Map<规范 ID, {id, path, name, imports, source}>
// order: 依赖在前、引用方在后；同一层按引入顺序。
export function loadModuleGraph(entryFile, { projectRoot = dirname(resolve(entryFile)) } = {}) {
  const root = resolve(projectRoot);
  const entryPath = resolve(entryFile);
  const entryRelative = relative(root, entryPath);
  if (entryRelative.startsWith("..") || isAbsolute(entryRelative)) {
    throw new ModuleError(`入口文件不在项目根内：${entryFile}`, {
      projectRoot: root,
      entry: entryPath,
    });
  }
  const entryId = toPosix(entryRelative);

  const modules = new Map();
  const states = new Map();
  const stack = [];
  const order = [];

  const visit = (id, importer) => {
    const state = states.get(id);
    if (state === "done") return;
    if (state === "visiting") {
      const start = stack.indexOf(id);
      const chain = [...stack.slice(start), id];
      throw new ModuleError(`循环引用：${chain.join(" → ")}`, { chain });
    }
    states.set(id, "visiting");
    stack.push(id);

    const path = join(root, ...id.split("/"));
    let source;
    try {
      source = readFileSync(path, "utf8");
    } catch {
      throw new ModuleError(`模块不存在：${id}`, {
        rawPath: importer?.rawPath,
        resolved: id,
        importer: importer?.importer,
      });
    }

    const header = parseModuleHeader(source, id, { allowMissingName: id === entryId });
    const module = { id, path, name: header.name, imports: [], source };
    modules.set(id, module);

    for (const item of header.imports) {
      const childId = canonicalModuleId(root, path, item.rawPath);
      module.imports.push({ ...item, id: childId });
      visit(childId, { rawPath: item.rawPath, importer: id });
    }

    const aliases = new Map();
    for (const item of module.imports) {
      const alias = item.alias ?? modules.get(item.id).name;
      const existing = aliases.get(alias);
      if (existing !== undefined && existing.id !== item.id) {
        throw new ModuleError(
          `重复库别名《${alias}》：${existing.id} 与 ${item.id}`,
          { alias, first: existing.id, second: item.id },
        );
      }
      if (alias === module.name) {
        throw new ModuleError(`库别名《${alias}》不得与当前库同名`, { alias, module: module.id });
      }
      aliases.set(alias, item);
    }

    stack.pop();
    states.set(id, "done");
    order.push(id);
  };

  visit(entryId, undefined);
  return { entryId, modules, order };
}


function transformItems(items, fn) {
  return items.map((node) => transformNode(node, fn));
}


function transformNode(node, fn) {
  const replaced = fn(node) ?? node;
  if (replaced.kind === "definition") {
    return { ...replaced, body: transformItems(replaced.body, fn) };
  }
  if (replaced.kind === "conditional") {
    return {
      ...replaced,
      thenBody: transformItems(replaced.thenBody, fn),
      elseBody: transformItems(replaced.elseBody, fn),
    };
  }
  if (replaced.kind === "quotation") {
    return { ...replaced, body: transformItems(replaced.body, fn) };
  }
  return replaced;
}


// MD3 编译与链接：本地词典与导出表、限定调用解析、全局重命名。
// 返回可直接交给 Interpreter.runProgram 的 AST。
export function linkModules(graph) {
  const { modules, order, entryId } = graph;

  const parsed = new Map();
  const libraryNames = new Map();
  for (const id of order) {
    const module = modules.get(id);
    parsed.set(id, new Parser(new Lexer(module.source, id).tokenize()).parse());
    const existing = libraryNames.get(module.name);
    if (existing !== undefined && existing !== id) {
      throw new ModuleError(`重复库名《${module.name}》：${existing} 与 ${id}`, {
        name: module.name,
        first: existing,
        second: id,
      });
    }
    libraryNames.set(module.name, id);
  }

  const tables = new Map();
  for (const id of order) {
    const program = parsed.get(id);
    let inHeader = true;
    const locals = new Map();
    for (const node of program) {
      if (node.kind === "library" || node.kind === "import") {
        if (!inHeader) {
          throw new ModuleError(`模块头部语句必须位于文件开头：${id}`, { id });
        }
        continue;
      }
      inHeader = false;
      if (node.kind === "definition") {
        if (locals.has(node.name)) {
          throw new YanCompileError(`重复定义《${node.name}》`, node.token);
        }
        if (node.name.includes(":")) {
          throw new YanCompileError(`模块中的词名不得包含「:」：${node.name}`, node.token);
        }
        locals.set(node.name, { public: node.public === true });
        continue;
      }
      if (id !== entryId) {
        throw new ModuleError(`库文件只允许库/引入/词/公词语句：${id}`, { id });
      }
    }
    tables.set(id, {
      locals,
      exports: new Map([...locals].filter(([, entry]) => entry.public)),
    });
  }

  const aliasMaps = new Map();
  for (const id of order) {
    const aliases = new Map();
    for (const item of modules.get(id).imports) {
      aliases.set(item.alias ?? modules.get(item.id).name, item.id);
    }
    aliasMaps.set(id, aliases);
  }

  const linked = [];
  for (const id of order) {
    const module = modules.get(id);
    const table = tables.get(id);
    const aliases = aliasMaps.get(id);

    const resolveQualified = (node) => {
      if (node.kind !== "qualifiedCall") return undefined;
      const targetId = node.alias === module.name ? id : aliases.get(node.alias);
      if (targetId === undefined) {
        throw new YanCompileError(`未知库别名《${node.alias}》`, node.token);
      }
      const target = tables.get(targetId);
      if (target.exports.has(node.name)) {
        return { kind: "call", name: `${targetId}:${node.name}`, token: node.token };
      }
      if (target.locals.has(node.name)) {
        throw new YanCompileError(
          `不得访问库 ${targetId} 的私有词《${node.name}》`,
          node.token,
        );
      }
      const available = [...target.exports.keys()].sort().join("、");
      throw new YanCompileError(
        `库 ${targetId} 没有公开词《${node.name}》，可用导出：${available}`,
        node.token,
      );
    };

    const resolved = transformItems(parsed.get(id), resolveQualified);
    const compiled = new Compiler(resolved).compile();
    const renameLocal = (node) => {
      if (node.kind === "call" && table.locals.has(node.name)) {
        return { ...node, name: `${id}:${node.name}` };
      }
      return undefined;
    };
    for (const node of compiled) {
      if (node.kind === "library" || node.kind === "import") continue;
      if (node.kind === "definition") {
        linked.push(transformNode({ ...node, name: `${id}:${node.name}` }, renameLocal));
      } else {
        linked.push(transformNode(node, renameLocal));
      }
    }
  }
  return linked;
}
