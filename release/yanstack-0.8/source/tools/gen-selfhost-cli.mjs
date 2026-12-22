// 生成 tools/selfhost-cli.yan：自举库 + 分块内嵌模板 + stdio CLI。
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildTemplate, templateAsYanString } from "./wasm-template.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const libs = [
  "lib/unicode.yan",
  "lib/lexer-full.yan",
  "lib/parser-full.yan",
  "lib/compiler-full.yan",
  "lib/wasm-full.yan",
  "lib/semantics-full.yan",
].map((file) => readFileSync(`${ROOT}${file}`, "utf8"));

const template = await buildTemplate();
const text = templateAsYanString(template.bytes);
const chunks = text.match(/[\s\S]{1,500}/g);
const vector = `{ ${chunks.map((chunk) => `「${chunk}」`).join(" ")} }`;
const helper = `词《出模块》——
  复首 一 =？
    尾首 写
  ；
    尾首 警 零 长
  ；
毕。
词《报错》——
  复首 「运行错误」 =？
    「运行错误：source.yan:」
  ；
    复首 「编译错误」 =？
      「编译错误：source.yan:」
    ；
      复首 「语法错误」 =？
        「语法错误：source.yan:」
      ；
        「错误：source.yan:」
      ；
    ；
  ；
  换
  复 2 取 数文
  换
  复 3 取 数文
  换
  复 1 取
  换 弃
  「: 」 换 拼
  拼
  「:」 换 拼
  拼
  拼
  {10} 字 拼
  警
毕。
`;
const cli = `${helper}${vector}
并文
读
复 节 长 16384 大于？
  「源码超过模板占位符容量」 警 零 长
；
  复 编源文类 复首 一 =？
    弃 编模板模块文 出模块
  ；
    尾首 报错 零 长
  ；
；
。
`;
writeFileSync(`${ROOT}tools/selfhost-cli.yan`, `${libs.join("\n")}\n${cli}`);
console.log("wrote tools/selfhost-cli.yan", chunks.length, "chunks");
