import { resolve } from "node:path";
import { linkModules, loadModuleGraph } from "../modules.mjs";

const safeName = (name) => name.replaceAll(":", "@");

function serializeValue(value) {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") {
    if (/[」\n\r]/.test(value)) throw new Error("向量内字符串含不可表示字符");
    return `「${value}」`;
  }
  if (Array.isArray(value)) return `{ ${value.map(serializeValue).join(" ")} }`;
  throw new Error(`未知向量元素 ${String(value)}`);
}

function serializeItem(node) {
  switch (node.kind) {
    case "definition":
      return `词《${safeName(node.name)}》—— ${node.body.map(serializeItem).join(" ")} 毕。`;
    case "primitive":
      return node.name;
    case "literal": {
      if (typeof node.value === "string") {
        const cps = [...node.value].map((ch) => ch.codePointAt(0));
        return `{ ${cps.join(" ")} } 字`;
      }
      const value = node.value;
      if (value < 0n) return `0 ${(-value).toString()} 减`;
      return value.toString();
    }
    case "call":
      return `《${safeName(node.name)}》`;
    case "conditional":
      return `？ ${node.thenBody.map(serializeItem).join(" ")} ； ${node.elseBody.map(serializeItem).join(" ")} ；`;
    case "quotation":
      return `[ ${node.body.map(serializeItem).join(" ")} ]`;
    case "vector":
      return `{ ${node.items.map(serializeValue).join(" ")} }`;
    case "bare":
      return node.value;
    case "qualifiedCall":
      return node.value;
    default:
      throw new Error(`无法序列化节点 ${node.kind}`);
  }
}

export function bundleModuleSource(entryFile, options = {}) {
  const graph = loadModuleGraph(resolve(entryFile), options);
  const ast = linkModules(graph);
  return ast.map(serializeItem).join("\n") + "\n";
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const entry = process.argv[2];
  if (!entry) {
    console.error("用法：node tools/module-bundle.mjs <入口.yan> > linked.yan");
    process.exit(2);
  }
  process.stdout.write(bundleModuleSource(entry));
}
