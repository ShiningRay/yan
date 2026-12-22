#!/usr/bin/env python3
"""Minimal WASI preview1 runner using wasmtime's Python bindings.

Usage: wasi-run.py <module.wasm>
stdin/stdout/stderr are inherited. A Wasm trap returns exit status 1.
Only fd_read and fd_write are provided, matching the imports of generated modules.
"""
import os
import struct
import sys

from wasmtime import Config, Engine, Func, FuncType, Linker, Module, Store, ValType


def main() -> int:
    if len(sys.argv) != 2:
        sys.stderr.write("用法：wasi-run.py <module.wasm>\n")
        return 2
    remaining = bytearray(sys.stdin.buffer.read())
    state = {}

    def fd_write(caller, fd, iovs, iovs_length, written_pointer):
        memory = caller.get("内存")
        view = memory.read(caller, iovs, iovs + iovs_length * 8)
        total = 0
        for index in range(iovs_length):
            pointer, length = struct.unpack_from("<II", view, index * 8)
            payload = bytes(memory.read(caller, pointer, pointer + length))
            stream = sys.stdout.buffer if fd == 1 else sys.stderr.buffer
            try:
                stream.write(payload)
                stream.flush()
            except OSError as exc:
                state["wrote_stderr"] = True
                sys.stderr.write(f"WASI I/O 错误：fd_write({fd}) 失败：{exc}\n")
                sys.stderr.flush()
                os._exit(1)
            if fd != 1 and payload:
                state["wrote_stderr"] = True
            total += length
        memory.write(caller, struct.pack("<I", total), written_pointer)
        return 0

    def fd_read(caller, fd, iovs, iovs_length, read_pointer):
        memory = caller.get("内存")
        view = memory.read(caller, iovs, iovs + iovs_length * 8)
        total = 0
        for index in range(iovs_length):
            pointer, length = struct.unpack_from("<II", view, index * 8)
            take = min(length, len(remaining))
            if take:
                memory.write(caller, bytes(remaining[:take]), pointer)
                del remaining[:take]
            total += take
            if take < length:
                break
        memory.write(caller, struct.pack("<I", total), read_pointer)
        return 0

    engine = Engine(Config())
    store = Store(engine)
    state["store"] = store
    i32 = ValType.i32()
    linker = Linker(engine)
    fd_type = FuncType([i32, i32, i32, i32], [i32])
    linker.define(store, "wasi_snapshot_preview1", "fd_write", Func(store, fd_type, fd_write, access_caller=True))
    linker.define(store, "wasi_snapshot_preview1", "fd_read", Func(store, fd_type, fd_read, access_caller=True))
    module = Module.from_file(engine, sys.argv[1])
    instance = linker.instantiate(store, module)
    exports = instance.exports(store)
    state["memory"] = exports["内存"]
    entry = exports["主"] if "主" in exports else exports["_start"]
    try:
        entry(store)
    except Exception as exc:
        if not state.get("wrote_stderr"):
            sys.stderr.write("WASI 运行陷阱：Wasm 执行中止\n")
            sys.stderr.flush()
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
