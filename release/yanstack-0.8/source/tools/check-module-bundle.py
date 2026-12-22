#!/usr/bin/env python3
"""MD5 partial check: self-hosted compiler bundle + qualified-call smoke."""
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
RUNNER = ROOT / "tools" / "wasi-run.py"


def run(wasm, source):
    proc = subprocess.run(
        [sys.executable, str(RUNNER), str(wasm)],
        input=source,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=120,
    )
    return proc.returncode, proc.stdout, proc.stderr.decode("utf-8", "replace")


def main():
    if len(sys.argv) != 3:
        sys.stderr.write("用法：check-module-bundle.py <C1.wasm> <C2.wasm>\n")
        return 2
    c1, c2 = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    source = (ROOT / "examples" / "modules" / "bundle-simple.yan").read_bytes()
    code1, m1, err1 = run(c1, source)
    code2, m2, err2 = run(c2, source)
    equal = m1 == m2 and len(m1) > 0
    with tempfile.NamedTemporaryFile(suffix=".wasm", delete=False) as handle:
        handle.write(m2)
        path = pathlib.Path(handle.name)
    try:
        run_code, out, run_err = run(path, b"")
    finally:
        path.unlink(missing_ok=True)
    report = {
        "bundle": "examples/modules/bundle-simple.yan",
        "c1Exit": code1,
        "c2Exit": code2,
        "c1Stderr": err1,
        "c2Stderr": err2,
        "compiledBytes": len(m2),
        "compiledEqual": equal,
        "compiledSha256": hashlib.sha256(m2).hexdigest(),
        "runExit": run_code,
        "runStdout": out.decode("utf-8", "replace"),
        "runStderr": run_err,
        "passed": code1 == 0 and code2 == 0 and equal and run_code == 0 and out == "甲乙3\n".encode() and run_err == "",
    }
    (ROOT / "reports" / "module-bundle.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
