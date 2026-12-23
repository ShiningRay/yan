// 言栈 Yan 官网：Playground 交互与静态代码高亮。
// 参考解释器 core.mjs 是浏览器可直接加载的 ES 模块；运行隔离在 playground-worker.js。

import { CHINESE_DIGITS, PRIMITIVES, TEXT_PRIMITIVES } from "./core.mjs";
import { EXAMPLES } from "./examples.js";

const ESCAPE_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text) => text.replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch]);
const escapeRegExp = (text) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

const primitiveAlternatives = [...PRIMITIVES].sort((a, b) => b.length - a.length).map(escapeRegExp);
const aliasAlternatives = [...TEXT_PRIMITIVES.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
const digitClass = [...CHINESE_DIGITS.keys()].map(escapeRegExp).join("");
const TOKEN_PATTERN = new RegExp(
  [
    "(#[^\\n]*)",
    "(「[^」\\n]*」?)",
    "(《[^》\\n]*》?)",
    "(——|词|毕)",
    "(" + [...aliasAlternatives, ...primitiveAlternatives].join("|") + ")",
    "(？|；|[\\[\\]{}])",
    "(-?\\d+)",
    "([" + digitClass + "])",
    "([\\s\\S])",
  ].join("|"),
  "g",
);
const TOKEN_CLASSES = [
  null,
  "tok-comment",
  "tok-string",
  "tok-word",
  "tok-keyword",
  "tok-prim",
  "tok-struct",
  "tok-num",
  "tok-num",
  null,
];

function highlight(source) {
  let html = "";
  let match;
  TOKEN_PATTERN.lastIndex = 0;
  while ((match = TOKEN_PATTERN.exec(source)) !== null) {
    let group = 1;
    while (group <= 9 && match[group] === undefined) group += 1;
    const text = escapeHtml(match[0]);
    const className = group <= 9 ? TOKEN_CLASSES[group] : null;
    html += className ? '<span class="' + className + '">' + text + "</span>" : text;
  }
  return html;
}

// 静态示例代码高亮：HTML 中保留原始文本，脚本加载后替换为着色后的标记。
for (const element of document.querySelectorAll("[data-yan]")) {
  element.innerHTML = highlight(element.textContent);
}

// ---------- Playground ----------

const MOD_LABEL = /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || "") ? "⌘" : "Ctrl";
const RUN_TIMEOUT_MS = 5000;
const STORAGE_KEY = "yan.playground.v1";

const EXAMPLES_BY_ID = new Map(EXAMPLES.map((example) => [example.id, example]));

const codeEl = document.getElementById("pg-code");
const highlightEl = document.querySelector("#pg-highlight code");
const highlightPre = document.getElementById("pg-highlight");
const gutterEl = document.getElementById("pg-gutter");
const stdoutEl = document.getElementById("pg-stdout");
const statusEl = document.getElementById("pg-status");
const runButton = document.getElementById("pg-run");
const runLabel = document.getElementById("pg-run-label");
const runIcon = runButton.querySelector(".run-icon");
const runKbd = document.getElementById("pg-kbd");
const resetButton = document.getElementById("pg-reset");
const examplesEl = document.getElementById("pg-examples");
const stdinEl = document.getElementById("pg-stdin");

runKbd.textContent = MOD_LABEL + "↵";

let currentExampleId = EXAMPLES[0].id;
let running = false;
let worker = null;
let timeoutId = null;
let placeholderEl = null;

function showPlaceholder(text) {
  stdoutEl.textContent = "";
  placeholderEl = document.createElement("span");
  placeholderEl.className = "chunk-muted";
  placeholderEl.textContent = text;
  stdoutEl.append(placeholderEl);
}

function appendChunk(text, className) {
  if (!text) return;
  if (placeholderEl) {
    placeholderEl.remove();
    placeholderEl = null;
  }
  const span = document.createElement("span");
  if (className) span.className = className;
  span.textContent = text;
  stdoutEl.append(span);
  stdoutEl.scrollTop = stdoutEl.scrollHeight;
}

function setStatus(text, state) {
  statusEl.textContent = text;
  if (state) statusEl.dataset.state = state;
  else delete statusEl.dataset.state;
}

function renderEditor() {
  const source = codeEl.value;
  const display = source.endsWith("\n") ? source + " " : source;
  highlightEl.innerHTML = highlight(display);
  const lineCount = source.split("\n").length;
  const lines = new Array(lineCount);
  for (let index = 0; index < lineCount; index += 1) lines[index] = index + 1;
  gutterEl.textContent = lines.join("\n");
  syncEditorScroll();
}

function syncEditorScroll() {
  highlightPre.scrollTop = codeEl.scrollTop;
  highlightPre.scrollLeft = codeEl.scrollLeft;
  gutterEl.scrollTop = codeEl.scrollTop;
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: currentExampleId, source: codeEl.value }));
  } catch (error) {
    // 无痕模式或存储被禁用时忽略。
  }
}

function restoreState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.source !== "string") return null;
    const id = EXAMPLES_BY_ID.has(parsed.id) ? parsed.id : EXAMPLES[0].id;
    return { id, source: parsed.source };
  } catch (error) {
    return null;
  }
}

function setActiveChip(id) {
  for (const chip of examplesEl.querySelectorAll(".pg-chip")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.id === id));
  }
}

for (const example of EXAMPLES) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "pg-chip";
  chip.dataset.id = example.id;
  chip.textContent = example.label;
  chip.title = example.title + " · " + example.file;
  chip.setAttribute("aria-pressed", "false");
  chip.addEventListener("click", () => selectExample(example.id));
  examplesEl.append(chip);
}

function selectExample(id) {
  const example = EXAMPLES_BY_ID.get(id);
  if (!example) return;
  if (running) finishRun();
  currentExampleId = id;
  codeEl.value = example.source;
  codeEl.scrollTop = 0;
  codeEl.scrollLeft = 0;
  highlightPre.scrollTop = 0;
  highlightPre.scrollLeft = 0;
  gutterEl.scrollTop = 0;
  renderEditor();
  setActiveChip(id);
  saveState();
  showPlaceholder("已加载示例「" + example.title + "」。点击「运行」或按 " + MOD_LABEL + " + Enter 开始。");
  setStatus("就绪");
}

function setRunning(value) {
  running = value;
  runButton.classList.toggle("is-running", value);
  runLabel.textContent = value ? "停止" : "运行";
  runIcon.textContent = value ? "■" : "▶";
  runButton.title = value ? "停止运行" : "运行（" + MOD_LABEL + " + Enter）";
  runButton.setAttribute("aria-label", value ? "停止运行" : "运行代码");
}

function releaseWorker() {
  if (timeoutId !== null) {
    clearTimeout(timeoutId);
    timeoutId = null;
  }
  if (worker) {
    worker.terminate();
    worker = null;
  }
}

function finishRun() {
  releaseWorker();
  if (running) setRunning(false);
}

function stopRun() {
  if (!running) return;
  finishRun();
  appendChunk("已手动停止运行。\n", "chunk-muted");
  setStatus("已停止", "warn");
}

function startRun() {
  if (running) return;
  stdoutEl.textContent = "";
  placeholderEl = null;
  setRunning(true);
  setStatus("运行中…", "run");
  const started = performance.now();
  let nextWorker;
  try {
    nextWorker = new Worker("./playground-worker.js", { type: "module" });
  } catch (error) {
    setRunning(false);
    appendChunk("无法启动浏览器 Worker：请通过 HTTP(S) 访问本页，并确认浏览器支持模块 Worker。\n", "chunk-err");
    setStatus("启动失败", "err");
    return;
  }
  worker = nextWorker;
  timeoutId = setTimeout(() => {
    if (worker !== nextWorker) return;
    finishRun();
    appendChunk("运行错误：执行超过 " + RUN_TIMEOUT_MS / 1000 + " 秒，已自动停止（可能是无限递归或死循环）。\n", "chunk-err");
    setStatus("已超时停止", "err");
  }, RUN_TIMEOUT_MS);
  nextWorker.onmessage = (event) => {
    if (worker !== nextWorker) return;
    const message = event.data;
    if (!message || typeof message !== "object") return;
    if (message.type === "out") {
      appendChunk(message.text);
      return;
    }
    if (message.type === "err") {
      appendChunk(message.text, "chunk-err");
      return;
    }
    if (message.type === "exit") {
      const elapsed = performance.now() - started;
      finishRun();
      const timeText = elapsed < 10 ? elapsed.toFixed(1) + " ms" : Math.round(elapsed) + " ms";
      if (message.ok) {
        if (!stdoutEl.textContent) appendChunk("（程序正常结束，没有输出）\n", "chunk-muted");
        const stackNote = message.stack > 0 ? " · 栈上余 " + message.stack + " 项" : "";
        setStatus("完成 · " + timeText + stackNote, "ok");
      } else {
        setStatus((message.category || "运行错误") + " · " + timeText, "err");
      }
    }
  };
  nextWorker.onerror = (event) => {
    if (worker !== nextWorker) return;
    finishRun();
    const detail = event && event.message ? event.message : "Worker 加载失败";
    appendChunk("无法加载浏览器内解释器：" + detail + "。请确认通过 HTTP(S) 访问本页，且 core.mjs 与 playground-worker.js 未被拦截。\n", "chunk-err");
    setStatus("加载失败", "err");
  };
  nextWorker.postMessage({ source: codeEl.value, filename: "playground.yan", stdin: stdinEl.value });
}

codeEl.addEventListener("input", () => {
  renderEditor();
  saveState();
});

codeEl.addEventListener("scroll", syncEditorScroll);

codeEl.addEventListener("keydown", (event) => {
  if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    const start = codeEl.selectionStart;
    const end = codeEl.selectionEnd;
    codeEl.setRangeText("  ", start, end, "end");
    codeEl.dispatchEvent(new Event("input", { bubbles: true }));
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    if (running) stopRun();
    else startRun();
  }
});

runButton.addEventListener("click", () => {
  if (running) stopRun();
  else startRun();
});

resetButton.addEventListener("click", () => {
  const example = EXAMPLES_BY_ID.get(currentExampleId) || EXAMPLES[0];
  if (running) finishRun();
  codeEl.value = example.source;
  codeEl.scrollTop = 0;
  codeEl.scrollLeft = 0;
  highlightPre.scrollTop = 0;
  highlightPre.scrollLeft = 0;
  gutterEl.scrollTop = 0;
  renderEditor();
  setActiveChip(example.id);
  saveState();
  showPlaceholder("已重置为示例「" + example.title + "」。点击「运行」或按 " + MOD_LABEL + " + Enter 开始。");
  setStatus("就绪");
});

// 初始化：恢复上次编辑内容（若存在），否则载入第一个示例。
const restored = restoreState();
if (restored) {
  currentExampleId = restored.id;
  codeEl.value = restored.source;
} else {
  codeEl.value = EXAMPLES[0].source;
}
setActiveChip(currentExampleId);
renderEditor();
setRunning(false);
showPlaceholder("点击「运行」或按 " + MOD_LABEL + " + Enter 开始。输出与错误会显示在这里。");
setStatus("就绪");