import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBootstrap } from "./wasm-bootstrap.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "release", "yanstack-0.8");

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}
const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

const boot = await buildBootstrap();
if (!boot.equal) throw new Error("C2 != C3，拒绝发布");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, "wasm"), { recursive: true });
mkdirSync(join(OUT, "docs"), { recursive: true });
mkdirSync(join(OUT, "scripts"), { recursive: true });
mkdirSync(join(OUT, "source"), { recursive: true });
mkdirSync(join(OUT, "reports"), { recursive: true });

writeFileSync(join(OUT, "S.yan"), readFileSync(join(ROOT, "tools", "selfhost-hole.yan")));
writeFileSync(join(OUT, "wasm", "C1.wasm"), boot.c1);
writeFileSync(join(OUT, "wasm", "C2.wasm"), boot.c2);
writeFileSync(join(OUT, "wasm", "C3.wasm"), boot.c3);
writeFileSync(join(OUT, "wasm", "yanstack.wasm"), boot.c2);

for (const doc of ["SPEC.md", "BOOTSTRAP.md", "MODULES.md", "RUNTIME.md", "PROGRESS.md", "CHANGE_GATES.md", "STATUS.md"]) {
  cpSync(join(ROOT, doc), join(OUT, "docs", doc));
}
cpSync(join(ROOT, "corpus"), join(OUT, "corpus"), { recursive: true });
cpSync(join(ROOT, "lib"), join(OUT, "source", "lib"), { recursive: true });
cpSync(join(ROOT, "editors"), join(OUT, "source", "editors"), { recursive: true });
cpSync(join(ROOT, "tools"), join(OUT, "source", "tools"), { recursive: true });
for (const file of ["core.mjs", "yanstack.mjs", "modules.mjs", "README.md"]) {
  cpSync(join(ROOT, file), join(OUT, "source", file));
}
for (const file of ["tools/wasi-run.py", "tools/bootstrap-failures.py"]) {
  cpSync(join(ROOT, file), join(OUT, "scripts", file.replace(/^tools\//, "")));
}
for (const file of ["bootstrap-matrix.json", "bootstrap-repro.json", "clean-wasi.log", "bootstrap-failures.json"]) {
  const source = join(ROOT, "reports", file);
  if (existsSync(source)) cpSync(source, join(OUT, "reports", file));
}

writeFileSync(join(OUT, "scripts", "verify-wasi.sh"), `#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
python3 -c 'import wasmtime' 2>/dev/null || {
  echo "需要 Python 3 与 wasmtime Python 绑定：python3 -m pip install wasmtime==51.0.0" >&2
  exit 2
}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
python3 "$ROOT/scripts/wasi-run.py" "$ROOT/wasm/C1.wasm" < "$ROOT/S.yan" > "$TMP/C2.wasm"
python3 "$ROOT/scripts/wasi-run.py" "$ROOT/wasm/C2.wasm" < "$ROOT/S.yan" > "$TMP/C3.wasm"
cmp "$ROOT/wasm/C2.wasm" "$TMP/C2.wasm"
cmp "$ROOT/wasm/C2.wasm" "$TMP/C3.wasm"
echo "WASI 自举通过：C1(S)=C2 且 C2(S)=C3，bytes(C2)==bytes(C3)"
shasum -a 256 "$TMP/C2.wasm" "$TMP/C3.wasm" 2>/dev/null || sha256sum "$TMP/C2.wasm" "$TMP/C3.wasm"
`);
writeFileSync(join(OUT, "README.md"), `# 言栈 0.8 自举发布包

内容：自举源 S（\`S.yan\`）、三代产物（\`wasm/C1.wasm\`、\`C2.wasm\`、\`C3.wasm\`）、
\`wasm/yanstack.wasm\`（即 C2，stdin 源码 stdout Wasm 的编译器）、规范/语料/脚本/来源哈希。

## 无 Node 验证

需要 Python 3 与 \`wasmtime==51.0.0\` Python 绑定（WASI preview1 运行器 \`scripts/wasi-run.py\` 只依赖它）：

\`\`\`sh
python3 -m pip install wasmtime==51.0.0
sh scripts/verify-wasi.sh
shasum -a 256 -c SHA256SUMS
\`\`\`

## 从源码重建（有 Node 时）

在仓库根目录运行 \`node tools/wasm-bootstrap.mjs\`，或用源码包中 \`source/tools/wasm-bootstrap.mjs\`
再生成 C1/C2/C3；构建确定性由 \`reports/bootstrap-repro.json\` 与 \`SHA256SUMS\` 记录。
`);
writeFileSync(join(OUT, "RELEASE.md"), `# 发布来源与哈希

- 版本：言栈 0.8
- 自举源 S：\`S.yan\`（来自 \`tools/selfhost-hole.yan\`，sha256 \`${sha(join(OUT, "S.yan"))}\`）
- C1：\`wasm/C1.wasm\` ${boot.c1.length} 字节，sha256 \`${sha(join(OUT, "wasm", "C1.wasm"))}\`
- C2：\`wasm/C2.wasm\` ${boot.c2.length} 字节，sha256 \`${sha(join(OUT, "wasm", "C2.wasm"))}\`
- C3：\`wasm/C3.wasm\` ${boot.c3.length} 字节，sha256 \`${sha(join(OUT, "wasm", "C3.wasm"))}\`
- 构建命令：\`node tools/wasm-bootstrap.mjs\`
- 参考运行时：Python 3.14.2 + wasmtime 51.0.0 Python 绑定（WASI preview1 shim 见 \`scripts/wasi-run.py\`）
- 行为矩阵：33 例黄金语料 C1/C2/C3 全通过（\`reports/bootstrap-matrix.json\`）
- 重复构建：两个独立进程 C1/C2/C3 哈希一致（\`reports/bootstrap-repro.json\`）
- 清洁环境：无 Node PATH 下从 S 经 C1 得 C2、C2 得 C3（\`reports/clean-wasi.log\`）
- 失败与资源边界：语法错误、超容量、非法 UTF-8、深递归、stdout 断开（\`reports/bootstrap-failures.json\`）
`);

const sums = [];
for (const file of walk(OUT).sort()) {
  if (file === join(OUT, "SHA256SUMS")) continue;
  const rel = relative(OUT, file);
  sums.push(`${sha(file)}  ${rel}`);
}
writeFileSync(join(OUT, "SHA256SUMS"), sums.join("\n") + "\n");
console.log(JSON.stringify({ out: OUT, files: sums.length, c1: boot.c1.length, c2: boot.c2.length, c3: boot.c3.length, equal: boot.equal }, null, 2));
