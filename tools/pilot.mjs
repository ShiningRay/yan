// 实验性后端共用的试点边界与错误类型；不是完整言栈语义。

export const I64_MIN = -(2n ** 63n);
export const I64_MAX = 2n ** 63n - 1n;


export class PilotError extends Error {
  constructor(message) {
    super(message);
    this.name = "PilotError";
  }
}
