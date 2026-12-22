#!/usr/bin/env python3
"""B6.2 failure and resource-boundary checks using the WASI runner."""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNNER = ROOT / "tools" / "wasi-run.py"
PYTHON = sys.executable
ENV = os.environ.copy()


def run(wasm: Path, stdin: bytes, stdout_closed: bool = False):
    if not stdout_closed:
        proc = subprocess.run(
            [PYTHON, str(RUNNER), str(wasm)],
            input=stdin,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=ENV,
            timeout=120,
        )
        return proc.returncode, proc.stdout, proc.stderr.decode("utf-8", "replace")
    read_fd, write_fd = os.pipe()
    os.close(read_fd)
    proc = subprocess.Popen(
        [PYTHON, str(RUNNER), str(wasm)],
        stdin=subprocess.DEVNULL,
        stdout=write_fd,
        stderr=subprocess.PIPE,
        env=ENV,
    )
    os.close(write_fd)
    _, stderr = proc.communicate(timeout=120)
    return proc.returncode, b"", stderr.decode("utf-8", "replace")


def main() -> int:
    if len(sys.argv) != 3:
        sys.stderr.write("用法：bootstrap-failures.py <C1.wasm> <C2.wasm>\n")
        return 2
    c1, c2 = Path(sys.argv[1]), Path(sys.argv[2])
    results = []

    code, out, err = run(c2, "；".encode())
    results.append({"name": "syntax_error", "exit": code, "stdoutBytes": len(out), "stderr": err})
    assert code == 1 and len(out) == 0 and "语法错误" in err

    code, out, err = run(c2, b"x" * 380001)
    results.append({"name": "oversized_source", "exit": code, "stdoutBytes": len(out), "stderr": err})
    assert code == 1 and len(out) == 0 and err == "源码超过模板占位符容量"

    code, out, err = run(c2, bytes([0xFF, 0xFE, 0x80]))
    results.append({"name": "invalid_utf8_stdin", "exit": code, "stdoutBytes": len(out), "stderr": err})
    assert code == 1 and len(out) == 0 and len(err) > 0

    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory)
        deep_src = "词《深》——深 一 加 毕。\n深。\n".encode()
        code, module, err = run(c1, deep_src)
        assert code == 0 and module[:4] == b"\0asm"
        (tmp / "deep.wasm").write_bytes(module)
        code, out, err = run(tmp / "deep.wasm", b"")
        results.append({"name": "deep_recursion", "exit": code, "stdoutBytes": len(out), "stderr": err})
        assert code == 1 and len(out) == 0 and len(err) > 0

        hello_src = "「试」 写。\n".encode()
        code, module, err = run(c1, hello_src)
        assert code == 0 and module[:4] == b"\0asm"
        (tmp / "hello.wasm").write_bytes(module)
        code, out, err = run(tmp / "hello.wasm", b"", stdout_closed=True)
        results.append({"name": "broken_stdout", "exit": code, "stdoutBytes": len(out), "stderr": err})
        assert code == 1 and "WASI I/O 错误" in err

    report = {"allPassed": True, "cases": results}
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
