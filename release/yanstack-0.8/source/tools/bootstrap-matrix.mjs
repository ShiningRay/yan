import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBootstrap, runWasi } from "./wasm-bootstrap.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const EXCLUDED = new Set(["cli_usage", "cli_missing_file"]);

function listCases() {
  return readdirSync(join(ROOT, "corpus", "cases"))
    .filter((name) => !EXCLUDED.has(name))
    .sort();
}

function workerMain() {
  const [, , , wasmPath, name, gen] = process.argv;
  const source = readFileSync(join(ROOT, "corpus", "cases", name, "source.yan"), "utf8");
  const expected = JSON.parse(readFileSync(join(ROOT, "corpus", "cases", name, "expected.json"), "utf8"));
  const wasm = readFileSync(wasmPath);
  const compiled = runWasi(wasm, source);
  if (compiled.exitCode !== 0) {
    console.log(JSON.stringify({
      case: name,
      gen,
      compileExit: compiled.exitCode,
      compileStderr: compiled.stderr,
      compiledBytes: compiled.stdout.length,
    }));
    return;
  }
  const valid = WebAssembly.validate(compiled.stdout);
  const sha256 = createHash("sha256").update(compiled.stdout).digest("hex");
  const run = runWasi(compiled.stdout, expected.stdin ?? "");
  console.log(JSON.stringify({
    case: name,
    gen,
    compileExit: 0,
    compileStderr: compiled.stderr,
    compiledBytes: compiled.stdout.length,
    valid,
    sha256,
    run: {
      exitCode: run.exitCode,
      stdout: run.stdout.toString("utf8"),
      stderr: run.stderr,
    },
  }));
}

function runWorker(wasmPath, name, gen) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--worker", wasmPath, name, gen], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out = [];
    const err = [];
    child.stdout.on("data", (chunk) => out.push(chunk));
    child.stderr.on("data", (chunk) => err.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      const stdout = Buffer.concat(out).toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      if (code !== 0) {
        reject(new Error(`worker ${gen}/${name} exit ${code}: ${stderr || stdout}`));
        return;
      }
      try {
        const lines = stdout.trim().split("\n");
        resolve(JSON.parse(lines.at(-1)));
      } catch (error) {
        reject(new Error(`worker ${gen}/${name} bad output: ${error.message}\n${stdout}\n${stderr}`));
      }
    });
  });
}

async function main() {
  const started = Date.now();
  console.log("building C1/C2/C3 ...");
  const boot = await buildBootstrap();
  if (!boot.equal) throw new Error("C2 != C3; cannot run behavior matrix");
  const dir = mkdtempSync(join(tmpdir(), "yanstack-bootstrap-"));
  const paths = {
    c1: join(dir, "c1.wasm"),
    c2: join(dir, "c2.wasm"),
    c3: join(dir, "c3.wasm"),
  };
  writeFileSync(paths.c1, boot.c1);
  writeFileSync(paths.c2, boot.c2);
  writeFileSync(paths.c3, boot.c3);
  console.log(`built in ${Date.now() - started}ms; C1=${boot.c1.length} C2=C3=${boot.c2.length}`);

  const cases = listCases();
  const gens = ["c1", "c2", "c3"];
  const tasks = [];
  for (const name of cases) for (const gen of gens) tasks.push({ name, gen });
  const jobs = Number(process.env.BOOTSTRAP_JOBS || 8);
  let next = 0;
  let completed = 0;
  const results = new Map();
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= tasks.length) return;
      const task = tasks[index];
      const result = await runWorker(paths[task.gen], task.name, task.gen);
      results.set(`${task.gen}:${task.name}`, result);
      completed += 1;
      console.log(`[${completed}/${tasks.length}] ${task.gen} ${task.name}${result.compileExit !== 0 ? " (compile-error)" : ""}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, worker));

  const failures = [];
  const rows = [];
  for (const name of cases) {
    const expected = JSON.parse(readFileSync(join(ROOT, "corpus", "cases", name, "expected.json"), "utf8"));
    const rs = gens.map((gen) => results.get(`${gen}:${name}`));
    const row = { case: name, generations: rs, expected };
    if (rs.some((r) => r.compileExit !== 0)) {
      const first = rs[0];
      for (const r of rs) {
        if (r.compileExit !== first.compileExit || r.compileStderr !== first.compileStderr || r.compiledBytes !== 0) {
          failures.push({ case: name, reason: "compile error differs across generations" });
        }
      }
      if (first.compileExit !== expected.exitCode || first.compileStderr !== expected.stderr) {
        failures.push({ case: name, reason: "compile error differs from expected", got: first, expected });
      }
      row.kind = "compile-error";
    } else {
      const hashes = new Set(rs.map((r) => r.sha256));
      const sizes = new Set(rs.map((r) => r.compiledBytes));
      if (hashes.size !== 1 || sizes.size !== 1 || rs.some((r) => !r.valid)) {
        failures.push({ case: name, reason: "compiled module differs across generations", hashes: [...hashes], sizes: [...sizes] });
      }
      for (const r of rs) {
        if (r.run.exitCode !== expected.exitCode || r.run.stdout !== expected.stdout || r.run.stderr !== expected.stderr) {
          failures.push({ case: name, reason: `behavior mismatch (${r.gen})`, got: r.run, expected });
        }
      }
      row.kind = "compiled";
    }
    rows.push(row);
  }
  const report = {
    generatedAt: new Date().toISOString(),
    elapsedMs: Date.now() - started,
    jobs,
    c1Bytes: boot.c1.length,
    c2Bytes: boot.c2.length,
    c3Bytes: boot.c3.length,
    c2EqualsC3: boot.equal,
    caseCount: cases.length,
    compiledCases: rows.filter((r) => r.kind === "compiled").length,
    compileErrorCases: rows.filter((r) => r.kind === "compile-error").length,
    behaviorMatchAll: failures.length === 0,
    failures,
    rows,
  };
  writeFileSync(join(ROOT, "reports", "bootstrap-matrix.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({
    elapsedMs: report.elapsedMs,
    caseCount: report.caseCount,
    compiledCases: report.compiledCases,
    compileErrorCases: report.compileErrorCases,
    behaviorMatchAll: report.behaviorMatchAll,
    failures: failures.length,
  }, null, 2));
  if (failures.length) process.exitCode = 1;
}

if (process.argv[2] === "--worker") workerMain();
else await main();
