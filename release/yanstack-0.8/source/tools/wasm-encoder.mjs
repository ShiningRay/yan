// B2.1 Wasm 模块编码器：LEB128、段编码、函数/导出/内存/数据。
// 只生成确定性的二进制字节；不做 Wasm 语义检查，是否合法由 WebAssembly.validate 判定。

export const VALUE_TYPES = {
  i32: 0x7f,
  i64: 0x7e,
  f32: 0x7d,
  f64: 0x7c,
};


export function encodeUnsigned(value) {
  let remaining = BigInt(value);
  if (remaining < 0n) throw new RangeError(`无符号 LEB128 不接受负数：${value}`);
  const bytes = [];
  do {
    let byte = Number(remaining & 0x7fn);
    remaining >>= 7n;
    if (remaining !== 0n) byte |= 0x80;
    bytes.push(byte);
  } while (remaining !== 0n);
  return bytes;
}


export function encodeSigned(value) {
  let remaining = BigInt(value);
  const bytes = [];
  while (true) {
    const byte = Number(remaining & 0x7fn);
    remaining >>= 7n;
    const signBit = (byte & 0x40) !== 0;
    if ((remaining === 0n && !signBit) || (remaining === -1n && signBit)) {
      bytes.push(byte);
      return bytes;
    }
    bytes.push(byte | 0x80);
  }
}


export function concatBytes(chunks) {
  const arrays = chunks.map((chunk) => Uint8Array.from(chunk));
  const total = arrays.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of arrays) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}


export function encodeName(text) {
  const bytes = new TextEncoder().encode(text);
  return concatBytes([encodeUnsigned(bytes.length), bytes]);
}


export function encodeVector(items) {
  return concatBytes([encodeUnsigned(items.length), ...items]);
}


// 基础指令编码；后续后端阶段按需扩充。
export const OP = {
  unreachable: 0x00,
  return: 0x0f,
  block: 0x02,
  loop: 0x03,
  if: 0x04,
  else: 0x05,
  end: 0x0b,
  br: 0x0c,
  brIf: 0x0d,
  call: 0x10,
  drop: 0x1a,
  localGet: 0x20,
  localSet: 0x21,
  localTee: 0x22,
  globalGet: 0x23,
  globalSet: 0x24,
  i32Load: 0x28,
  i64Load: 0x29,
  i32Load8U: 0x2d,
  i64Load32U: 0x35,
  i32Store: 0x36,
  i64Store: 0x37,
  i32Store8: 0x3a,
  memorySize: 0x3f,
  memoryGrow: 0x40,
  i64Store32: 0x3e,
  i32Eqz: 0x45,
  i32Eq: 0x46,
  i32Ne: 0x47,
  i32LtS: 0x48,
  i32LtU: 0x49,
  i32GtS: 0x4a,
  i32GeS: 0x4e,
  i32GeU: 0x4f,
  i32GtU: 0x4b,
  i32LeS: 0x4c,
  i32LeU: 0x4d,
  i64Eqz: 0x50,
  i64Eq: 0x51,
  i64Ne: 0x52,
  i64LtS: 0x53,
  i64GtS: 0x55,
  i64GtU: 0x56,
  i64LeS: 0x57,
  i64GeS: 0x59,
  i32Add: 0x6a,
  i32Sub: 0x6b,
  i32Mul: 0x6c,
  i32DivS: 0x6d,
  i32And: 0x71,
  i32Or: 0x72,
  i32Shl: 0x74,
  i32ShrU: 0x76,
  i64Add: 0x7c,
  i64Sub: 0x7d,
  i64Mul: 0x7e,
  i64DivS: 0x7f,
  i64DivU: 0x80,
  i64RemU: 0x82,
  i64And: 0x83,
  i64Or: 0x84,
  i64Shl: 0x86,
  i64Xor: 0x85,
  i64ShrU: 0x88,
  i32WrapI64: 0xa7,
  i64ExtendI32U: 0xad,
};


export function i32Const(value) {
  return [0x41, ...encodeSigned(value)];
}


export function i64Const(value) {
  return [0x42, ...encodeSigned(value)];
}


export function localGet(index) {
  return [OP.localGet, ...encodeUnsigned(index)];
}


export function localSet(index) {
  return [OP.localSet, ...encodeUnsigned(index)];
}


export function localTee(index) {
  return [OP.localTee, ...encodeUnsigned(index)];
}


export function globalGet(index) {
  return [OP.globalGet, ...encodeUnsigned(index)];
}


export function globalSet(index) {
  return [OP.globalSet, ...encodeUnsigned(index)];
}


export function i64Load(align = 3, offset = 0) {
  return [OP.i64Load, ...encodeUnsigned(align), ...encodeUnsigned(offset)];
}


export function i32Load(align = 2, offset = 0) {
  return [OP.i32Load, ...encodeUnsigned(align), ...encodeUnsigned(offset)];
}


export function i32Store(align = 2, offset = 0) {
  return [OP.i32Store, ...encodeUnsigned(align), ...encodeUnsigned(offset)];
}


export function memoryCopy() {
  return [0xfc, 0x0a, 0x00, 0x00];
}


export function i64Store(align = 3, offset = 0) {
  return [OP.i64Store, ...encodeUnsigned(align), ...encodeUnsigned(offset)];
}


export function i64Load32U(align = 2, offset = 0) {
  return [OP.i64Load32U, ...encodeUnsigned(align), ...encodeUnsigned(offset)];
}


export function i64Store32(align = 2, offset = 0) {
  return [OP.i64Store32, ...encodeUnsigned(align), ...encodeUnsigned(offset)];
}


export function call(index) {
  return [OP.call, ...encodeUnsigned(index)];
}


export class WasmModule {
  #types = [];
  #typeKeys = new Map();
  #imports = [];
  #importedFunctions = 0;
  #functions = [];
  #table = [];
  #exports = [];
  #memories = [];
  #globals = [];
  #data = [];
  #custom = [];

  addType(params, results) {
    const key = `${params.join(",")}->${results.join(",")}`;
    if (this.#typeKeys.has(key)) return this.#typeKeys.get(key);
    const index = this.#types.length;
    this.#types.push({ params, results });
    this.#typeKeys.set(key, index);
    return index;
  }

  #valueType(name) {
    const byte = VALUE_TYPES[name];
    if (byte === undefined) throw new RangeError(`未知值类型 ${name}`);
    return byte;
  }

  addFunctionImport(module, name, typeIndex) {
    const index = this.#importedFunctions;
    this.#imports.push({ module, name, typeIndex });
    this.#importedFunctions += 1;
    return index;
  }

  addFunction(typeIndex, locals, body) {
    const index = this.#importedFunctions + this.#functions.length;
    this.#functions.push({ typeIndex, locals, body: Uint8Array.from(body) });
    return index;
  }

  addMemory(minPages, maxPages) {
    const index = this.#memories.length;
    this.#memories.push({ minPages, maxPages });
    return index;
  }

  addGlobal(valueType, mutable, init) {
    const index = this.#globals.length;
    this.#globals.push({ valueType, mutable, init: Uint8Array.from(init) });
    return index;
  }

  addExport(name, kind, index) {
    this.#exports.push({ name, kind, index });
  }

  setTable(functionIndices) {
    this.#table = [...functionIndices];
  }

  addData(bytes, offset = 0, memoryIndex = 0) {
    this.#data.push({ bytes: Uint8Array.from(bytes), offset, memoryIndex });
  }

  addCustomSection(name, bytes) {
    this.#custom.push({ name, bytes: Uint8Array.from(bytes) });
  }

  get functionCount() {
    return this.#importedFunctions + this.#functions.length;
  }

  #section(id, content) {
    if (content.length === 0) return new Uint8Array();
    return concatBytes([Uint8Array.of(id), encodeUnsigned(content.length), content]);
  }

  #typeSection() {
    const entries = this.#types.map((type) =>
      concatBytes([
        Uint8Array.of(0x60),
        encodeVector(type.params.map((name) => Uint8Array.of(this.#valueType(name)))),
        encodeVector(type.results.map((name) => Uint8Array.of(this.#valueType(name)))),
      ]),
    );
    return encodeVector(entries);
  }

  #importSection() {
    const entries = this.#imports.map((entry) =>
      concatBytes([
        encodeName(entry.module),
        encodeName(entry.name),
        Uint8Array.of(0x00),
        encodeUnsigned(entry.typeIndex),
      ]),
    );
    return encodeVector(entries);
  }

  #functionSection() {
    return encodeVector(this.#functions.map((entry) => encodeUnsigned(entry.typeIndex)));
  }

  #tableSection() {
    return encodeVector([
      concatBytes([Uint8Array.of(0x70), Uint8Array.of(0x00), encodeUnsigned(this.#table.length)]),
    ]);
  }

  #elementSection() {
    const segment = concatBytes([
      encodeUnsigned(0),
      Uint8Array.from(i32Const(0)),
      Uint8Array.of(OP.end),
      encodeVector(this.#table.map((index) => encodeUnsigned(index))),
    ]);
    return encodeVector([segment]);
  }

  #memorySection() {
    const entries = this.#memories.map((memory) => {
      if (memory.maxPages === undefined) {
        return concatBytes([Uint8Array.of(0x00), encodeUnsigned(memory.minPages)]);
      }
      return concatBytes([
        Uint8Array.of(0x01),
        encodeUnsigned(memory.minPages),
        encodeUnsigned(memory.maxPages),
      ]);
    });
    return encodeVector(entries);
  }

  #globalSection() {
    const entries = this.#globals.map((entry) =>
      concatBytes([
        Uint8Array.of(this.#valueType(entry.valueType), entry.mutable ? 0x01 : 0x00),
        entry.init,
        Uint8Array.of(OP.end),
      ]),
    );
    return encodeVector(entries);
  }

  #exportSection() {
    const kinds = { func: 0x00, memory: 0x02, global: 0x03 };
    const entries = this.#exports.map((entry) => {
      const kind = kinds[entry.kind];
      if (kind === undefined) throw new RangeError(`未知导出类别 ${entry.kind}`);
      return concatBytes([
        encodeName(entry.name),
        Uint8Array.of(kind),
        encodeUnsigned(entry.index),
      ]);
    });
    return encodeVector(entries);
  }

  #codeSection() {
    const entries = this.#functions.map((entry) => {
      const groupedLocals = [];
      for (const type of entry.locals) {
        const previous = groupedLocals.at(-1);
        if (previous !== undefined && previous.type === type) previous.count += 1;
        else groupedLocals.push({ type, count: 1 });
      }
      const locals = encodeVector(
        groupedLocals.map((local) =>
          concatBytes([encodeUnsigned(local.count), Uint8Array.of(this.#valueType(local.type))]),
        ),
      );
      const body = concatBytes([locals, entry.body, Uint8Array.of(OP.end)]);
      return concatBytes([encodeUnsigned(body.length), body]);
    });
    return encodeVector(entries);
  }

  #dataSection() {
    const entries = this.#data.map((segment) =>
      concatBytes([
        encodeUnsigned(segment.memoryIndex),
        Uint8Array.from(i32Const(segment.offset)),
        Uint8Array.of(OP.end),
        concatBytes([encodeUnsigned(segment.bytes.length), segment.bytes]),
      ]),
    );
    return encodeVector(entries);
  }

  #customSections() {
    return this.#custom.map((entry) =>
      this.#section(0, concatBytes([encodeName(entry.name), entry.bytes])),
    );
  }

  encode() {
    const header = Uint8Array.of(0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00);
    return concatBytes([
      header,
      this.#section(1, this.#types.length > 0 ? this.#typeSection() : new Uint8Array()),
      this.#section(2, this.#imports.length > 0 ? this.#importSection() : new Uint8Array()),
      this.#section(3, this.#functions.length > 0 ? this.#functionSection() : new Uint8Array()),
      this.#section(4, this.#table.length > 0 ? this.#tableSection() : new Uint8Array()),
      this.#section(5, this.#memories.length > 0 ? this.#memorySection() : new Uint8Array()),
      this.#section(6, this.#globals.length > 0 ? this.#globalSection() : new Uint8Array()),
      this.#section(7, this.#exports.length > 0 ? this.#exportSection() : new Uint8Array()),
      this.#section(9, this.#table.length > 0 ? this.#elementSection() : new Uint8Array()),
      this.#section(10, this.#functions.length > 0 ? this.#codeSection() : new Uint8Array()),
      this.#section(11, this.#data.length > 0 ? this.#dataSection() : new Uint8Array()),
      ...this.#customSections(),
    ]);
  }
}
