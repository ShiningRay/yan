// 言栈 Yan 官网：Playground 交互与静态代码高亮。
// 参考解释器 core.mjs 是浏览器可直接加载的 ES 模块；运行隔离在 playground-worker.js。

import { CHINESE_DIGITS, PRIMITIVES, TEXT_PRIMITIVES } from "./core.mjs";
import { EXAMPLES } from "./examples.js";
import { PRIMITIVE_HELP } from "./primitives.js";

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

// ---------- 单字原语悬停帮助 ----------

const bandEl = document.getElementById("prim-band-words");
const tipEl = document.getElementById("prim-tip");
const tipGlyph = document.getElementById("prim-tip-glyph");
const tipEffect = document.getElementById("prim-tip-effect");
const tipDesc = document.getElementById("prim-tip-desc");
const tipAlias = document.getElementById("prim-tip-alias");

const primButtons = bandEl ? [...bandEl.querySelectorAll(".prim-chip")] : [];
let tipTarget = null;
let pinnedChip = null;
let hideTimer = null;

function speakHelp(glyph, help) {
  const name = help.alias ? help.alias + "（" + glyph + "）" : glyph;
  return name + "：" + help.desc + " 栈效果 " + help.effect;
}

for (let index = 0; index < primButtons.length; index += 1) {
  const chip = primButtons[index];
  const glyph = chip.dataset.prim;
  const help = PRIMITIVE_HELP[glyph];
  if (help) chip.setAttribute("aria-label", speakHelp(glyph, help));
  chip.tabIndex = index === 0 ? 0 : -1;
}

function showTip(chip) {
  if (!chip) return;
  const glyph = chip.dataset.prim;
  const help = PRIMITIVE_HELP[glyph];
  if (!help) return;
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (pinnedChip && pinnedChip !== chip) pinnedChip = null;
  tipGlyph.textContent = glyph;
  tipEffect.textContent = help.effect;
  tipDesc.textContent = help.desc;
  if (help.alias) {
    tipAlias.textContent = "也可写作「" + help.alias + "」";
    tipAlias.hidden = false;
  } else {
    tipAlias.textContent = "";
    tipAlias.hidden = true;
  }
  tipTarget = chip;
  tipEl.hidden = false;
  positionTip(chip);
  for (const item of primButtons) item.classList.toggle("is-active", item === chip);
}

function hideTip(force = false) {
  if (!force && (pinnedChip || primButtons.includes(document.activeElement))) return;
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  tipTarget = null;
  tipEl.hidden = true;
  for (const item of primButtons) item.classList.remove("is-active");
}

function scheduleHide() {
  if (hideTimer !== null) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideTimer = null;
    hideTip(false);
  }, 90);
}

function positionTip(chip) {
  const gap = 10;
  const margin = 12;
  const rect = chip.getBoundingClientRect();
  const tipRect = tipEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let placement = "bottom";
  if (rect.bottom + gap + tipRect.height > vh - margin && rect.top - gap - tipRect.height >= margin) {
    placement = "top";
  }
  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(left, vw - tipRect.width - margin));
  let top = placement === "bottom" ? rect.bottom + gap : rect.top - gap - tipRect.height;
  top = Math.max(margin, Math.min(top, vh - tipRect.height - margin));
  const arrowX = Math.max(14, Math.min(tipRect.width - 14, rect.left + rect.width / 2 - left));
  tipEl.style.left = Math.round(left) + "px";
  tipEl.style.top = Math.round(top) + "px";
  tipEl.style.setProperty("--arrow-x", Math.round(arrowX) + "px");
  tipEl.dataset.placement = placement;
}

for (const chip of primButtons) {
  chip.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") showTip(chip);
  });
  chip.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") scheduleHide();
  });
  chip.addEventListener("focus", () => showTip(chip));
  chip.addEventListener("blur", scheduleHide);
  chip.addEventListener("click", () => {
    if (pinnedChip === chip) {
      pinnedChip = null;
      hideTip(true);
      return;
    }
    pinnedChip = chip;
    showTip(chip);
  });
}

if (bandEl) {
  bandEl.addEventListener("keydown", (event) => {
    const currentIndex = primButtons.indexOf(document.activeElement);
    if (currentIndex === -1) return;
    let nextIndex = null;
    if (event.key === "ArrowRight") nextIndex = Math.min(primButtons.length - 1, currentIndex + 1);
    else if (event.key === "ArrowLeft") nextIndex = Math.max(0, currentIndex - 1);
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = primButtons.length - 1;
    if (nextIndex === null || nextIndex === currentIndex) return;
    event.preventDefault();
    primButtons[currentIndex].tabIndex = -1;
    const next = primButtons[nextIndex];
    next.tabIndex = 0;
    next.focus();
    showTip(next);
  });
}

document.addEventListener("pointerdown", (event) => {
  if (!pinnedChip) return;
  if (event.target instanceof Element && event.target.closest(".prim-chip")) return;
  pinnedChip = null;
  hideTip(true);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || (!pinnedChip && !tipTarget)) return;
  pinnedChip = null;
  hideTip(true);
});

window.addEventListener("scroll", () => {
  if (tipEl.hidden) return;
  pinnedChip = null;
  hideTip(true);
}, { passive: true });

window.addEventListener("resize", () => {
  if (tipTarget && !tipEl.hidden) positionTip(tipTarget);
});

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