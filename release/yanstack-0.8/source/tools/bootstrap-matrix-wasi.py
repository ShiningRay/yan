#!/usr/bin/env python3
"""Fast B5.4 matrix using the wasmtime WASI runner (no Node runtime needed)."""
import concurrent.futures
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
RUNNER = ROOT / "tools" / "wasi-run.py"
ENV = os.environ.copy()
EXCLUDED = {"cli_usage", "cli_missing_file"}


def wasi(wasm: pathlib.Path, data: bytes):
    proc = subprocess.run(
        [sys.executable, str(RUNNER), str(wasm)],
        input=data,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=ENV,
        timeout=120,
    )
    return proc.returncode, proc.stdout, proc.stderr.decode("utf-8", "replace")


def run_task(args):
    gen, wasm, name, source, expected = args
    code, out, err = wasi(wasm, source)
    row = {"gen": gen, "compileExit": code, "compileStderr": err, "compiledBytes": len(out)}
    if code == 0:
        row["valid"] = out[:4] == b"\0asm"
        row["sha256"] = hashlib.sha256(out).hexdigest()
        with tempfile.NamedTemporaryFile(suffix=".wasm", delete=False) as handle:
            handle.write(out)
            path = pathlib.Path(handle.name)
        try:
            run_code, run_out, run_err = wasi(path, str(expected.get("stdin", "")).encode())
        finally:
            path.unlink(missing_ok=True)
        row["run"] = {"exitCode": run_code, "stdout": run_out.decode("utf-8", "replace"), "stderr": run_err}
    return name, row


def main():
    if len(sys.argv) != 4:
        sys.stderr.write("用法：bootstrap-matrix-wasi.py C1.wasm C2.wasm C3.wasm\n")
        return 2
    wasms = {"c1": pathlib.Path(sys.argv[1]), "c2": pathlib.Path(sys.argv[2]), "c3": pathlib.Path(sys.argv[3])}
    cases = sorted(p.name for p in (ROOT / "corpus" / "cases").iterdir() if p.is_dir() and p.name not in EXCLUDED)
    tasks = []
    expecteds = {}
    sources = {}
    for name in cases:
        source = (ROOT / "corpus" / "cases" / name / "source.yan").read_bytes()
        expected = json.loads((ROOT / "corpus" / "cases" / name / "expected.json").read_text())
        sources[name] = source
        expecteds[name] = expected
        for gen, wasm in wasms.items():
            tasks.append((gen, wasm, name, source, expected))
    results = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for name, row in pool.map(run_task, tasks):
            results.setdefault(name, []).append(row)
    failures = []
    rows = []
    for name in cases:
        generations = sorted(results[name], key=lambda r: r["gen"])
        expected = expecteds[name]
        compile_error = any(r["compileExit"] != 0 for r in generations)
        kind = "compile-error" if compile_error else "compiled"
        if compile_error:
            first = generations[0]
            if any(r["compileExit"] != first["compileExit"] or r["compileStderr"] != first["compileStderr"] or r["compiledBytes"] != 0 for r in generations):
                failures.append({"case": name, "reason": "compile error differs across generations"})
            if first["compileExit"] != expected["exitCode"] or first["compileStderr"] != expected["stderr"]:
                failures.append({"case": name, "reason": "compile error differs from expected"})
        else:
            hashes = {r["sha256"] for r in generations}
            if len(hashes) != 1 or any(not r.get("valid") for r in generations):
                failures.append({"case": name, "reason": "compiled module differs across generations"})
            for r in generations:
                run = r["run"]
                if run["exitCode"] != expected["exitCode"] or run["stdout"] != expected["stdout"] or run["stderr"] != expected["stderr"]:
                    failures.append({"case": name, "reason": f"behavior mismatch ({r['gen']})"})
        rows.append({"case": name, "kind": kind, "generations": generations, "expected": expected})
    report = {
        "runner": "wasmtime Python binding via tools/wasi-run.py",
        "caseCount": len(cases),
        "compiledCases": sum(1 for r in rows if r["kind"] == "compiled"),
        "compileErrorCases": sum(1 for r in rows if r["kind"] == "compile-error"),
        "behaviorMatchAll": not failures,
        "failures": failures,
        "rows": rows,
    }
    (ROOT / "reports" / "bootstrap-matrix.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({k: report[k] for k in ["caseCount", "compiledCases", "compileErrorCases", "behaviorMatchAll"]}, ensure_ascii=False))
    print("failures", len(failures))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
