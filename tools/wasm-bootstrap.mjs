import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildC1Hole } from "./wasm-c2.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export function runWasi(bytes, stdin = "") {
  let instance;
  const stdout = [];
  const stderr = [];
  const remaining = [...Buffer.from(stdin)];
  const imports = {
    wasi_snapshot_preview1: {
      fd_write(fd, iovs, iovsLength, writtenPointer) {
        const memory = instance.exports.内存;
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          (fd === 1 ? stdout : stderr).push(
            Buffer.from(new Uint8Array(memory.buffer, pointer, length)),
          );
          total += length;
        }
        view.setUint32(writtenPointer, total, true);
        return 0;
      },
      fd_read(fd, iovs, iovsLength, readPointer) {
        const memory = instance.exports.内存;
        const view = new DataView(memory.buffer);
        let total = 0;
        for (let index = 0; index < iovsLength; index += 1) {
          const pointer = view.getUint32(iovs + index * 8, true);
          const length = view.getUint32(iovs + index * 8 + 4, true);
          const take = Math.min(length, remaining.length);
          new Uint8Array(memory.buffer, pointer, take).set(remaining.splice(0, take));
          total += take;
          if (take < length) break;
        }
        view.setUint32(readPointer, total, true);
        return 0;
      },
    },
  };
  instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), imports);
  let exitCode = 0;
  try {
    instance.exports.主();
  } catch {
    exitCode = 1;
  }
  return {
    exitCode,
    stdout: Buffer.concat(stdout),
    stderr: Buffer.concat(stderr).toString("utf8"),
    memoryBytes: instance.exports.内存?.buffer.byteLength ?? 0,
  };
}

export async function buildBootstrap() {
  const c1 = await buildC1Hole();
  const source = readFileSync(join(ROOT, "tools", "selfhost-hole.yan"));
  const c1run = runWasi(c1, source);
  if (c1run.exitCode !== 0) throw new Error(`C1-hole 失败: ${c1run.stderr}`);
  const c2 = c1run.stdout;
  const c2run = runWasi(c2, source);
  if (c2run.exitCode !== 0) throw new Error(`C2 失败: ${c2run.stderr}`);
  const c3 = c2run.stdout;
  return { c1, c2, c3, c1run, c2run, equal: Buffer.compare(c2, c3) === 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const started = Date.now();
  const result = await buildBootstrap();
  console.log(JSON.stringify({
    ms: Date.now() - started,
    c1Bytes: result.c1.length,
    c2Bytes: result.c2.length,
    c3Bytes: result.c3.length,
    c2Valid: WebAssembly.validate(result.c2),
    c3Valid: WebAssembly.validate(result.c3),
    equal: result.equal,
    c2MemoryMB: Math.round(result.c1run.memoryBytes / 1048576),
    c2RunMemoryMB: Math.round(result.c2run.memoryBytes / 1048576),
  }, null, 2));
  if (!result.equal) process.exitCode = 1;
}
