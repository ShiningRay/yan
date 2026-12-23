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
const BASE_TOKEN_PARTS = [
  "(#[^\\n]*)",
  "(「[^」\\n]*」?)",
  "(《[^》\\n]*》?)",
  "(——|词|毕)",
  "(" + [...aliasAlternatives, ...primitiveAlternatives].join("|") + ")",
  "(？|；|[\\[\\]{}])",
  "(-?\\d+)",
  "([" + digitClass + "])",
];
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
  "tok-user",
  null,
];

function buildTokenPattern(userWords) {
  const names = [...userWords]
    .filter((word) => word && !/[\\s{}]/.test(word))
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  const parts = BASE_TOKEN_PARTS.concat([
    names.length > 0 ? "(" + names.join("|") + ")" : "((?!))",
    "([\\s\\S])",
  ]);
  return new RegExp(parts.join("|"), "g");
}

const TOKEN_PATTERN = buildTokenPattern([]);

function highlight(source, userWords = []) {
  const pattern = userWords.length > 0 ? buildTokenPattern(userWords) : TOKEN_PATTERN;
  let html = "";
  let match;
  pattern.lastIndex = 0;
  while ((match = pattern.exec(source)) !== null) {
    let group = 1;
    while (group <= 10 && match[group] === undefined) group += 1;
    const text = escapeHtml(match[0]);
    const className = group <= 10 ? TOKEN_CLASSES[group] : null;
    html += className ? '<span class="' + className + '">' + text + "</span>" : text;
  }
  return html;
}

// 扫描源码中的用户词定义：名称、定义行号与去掉注释后的词体摘要。
function scanUserWords(source) {
  const words = new Map();
  let index = 0;
  while (index < source.length) {
    const ch = source[index];
    if (ch === "#") {
      const newline = source.indexOf("\n", index);
      index = newline === -1 ? source.length : newline;
      continue;
    }
    if (ch === "「") {
      const close = source.indexOf("」", index + 1);
      if (close === -1) break;
      index = close + 1;
      continue;
    }
    if (ch === "词" && source[index + 1] === "《") {
      const closeName = source.indexOf("》", index + 2);
      if (closeName === -1) break;
      const name = source.slice(index + 2, closeName);
      if (!name || /[\n《]/.test(name)) {
        index = closeName + 1;
        continue;
      }
      let cursor = closeName + 1;
      let end = -1;
      while (cursor < source.length) {
        const current = source[cursor];
        if (current === "#") {
          const newline = source.indexOf("\n", cursor);
          cursor = newline === -1 ? source.length : newline;
          continue;
        }
        if (current === "「") {
          const close = source.indexOf("」", cursor + 1);
          cursor = close === -1 ? source.length : close + 1;
          continue;
        }
        if (current === "毕") {
          end = cursor;
          break;
        }
        cursor += 1;
      }
      const rawBody = (end === -1 ? source.slice(closeName + 1) : source.slice(closeName + 1, end))
        .replace(/^\s*——\s*/, "")
        .replace(/#[^\n]*/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const body = rawBody.length > 46 ? rawBody.slice(0, 46) + "…" : rawBody;
      const line = source.slice(0, index).split("\n").length;
      if (!words.has(name)) words.set(name, { line, body });
      index = end === -1 ? source.length : end + 1;
      continue;
    }
    index += 1;
  }
  return words;
}

// 静态示例代码高亮：HTML 中保留原始文本，脚本加载后替换为着色后的标记。
for (const element of document.querySelectorAll("[data-yan]")) {
  element.innerHTML = highlight(element.textContent);
}

// ---------- 单字原语悬停帮助 ----------

const bandEl = document.getElementById("prim-band-words");
const tipEl = document.getElementById("prim-tip");
const tipGlyph = document.getElementById("prim-tip-glyph");
const tipKind = tipEl.querySelector(".prim-tip-kind");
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

function bandTip(chip) {
  const glyph = chip.dataset.prim;
  const help = PRIMITIVE_HELP[glyph];
  if (!help) return null;
  return {
    glyph,
    kind: "单字原语 · 帮助",
    effect: help.effect,
    desc: help.desc,
    footer: help.alias ? "也可写作「" + help.alias + "」" : "",
  };
}

function fillTip(spec) {
  tipGlyph.textContent = spec.glyph;
  tipKind.textContent = spec.kind;
  tipEffect.textContent = spec.effect;
  tipDesc.textContent = spec.desc;
  if (spec.footer) {
    tipAlias.textContent = spec.footer;
    tipAlias.hidden = false;
  } else {
    tipAlias.textContent = "";
    tipAlias.hidden = true;
  }
}

function setActiveAnchor(anchorEl) {
  for (const item of primButtons) item.classList.toggle("is-active", item === anchorEl);
  for (const item of highlightEl.querySelectorAll(".is-active")) item.classList.remove("is-active");
  if (anchorEl && highlightEl.contains(anchorEl)) anchorEl.classList.add("is-active");
}

function showTip(chip) {
  if (!chip) return;
  const spec = bandTip(chip);
  if (!spec) return;
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (pinnedChip && pinnedChip !== chip) pinnedChip = null;
  fillTip(spec);
  tipTarget = chip;
  tipEl.hidden = false;
  positionTip(chip.getBoundingClientRect());
  setActiveAnchor(chip);
}

function showEditorTip(tokenEl, spec) {
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  pinnedChip = null;
  fillTip(spec);
  tipTarget = tokenEl;
  tipEl.hidden = false;
  positionTip(tokenEl.getBoundingClientRect());
  setActiveAnchor(tokenEl);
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
  for (const item of highlightEl.querySelectorAll(".is-active")) item.classList.remove("is-active");
}

function scheduleHide() {
  if (hideTimer !== null) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideTimer = null;
    hideTip(false);
  }, 90);
}

function positionTip(rect) {
  const gap = 10;
  const margin = 12;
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

function tokenTip(tokenEl, userWords) {
  const raw = tokenEl.textContent;
  const isExplicit = tokenEl.classList.contains("tok-word") || tokenEl.classList.contains("tok-user");
  let word = raw;
  if (word.startsWith("《") && word.endsWith("》")) word = word.slice(1, -1);
  const user = userWords.get(word);
  if (isExplicit && user) {
    return {
      glyph: word,
      kind: "用户词 · 第 " + user.line + " 行定义",
      effect: "词《" + word + "》",
      desc: "用户词；调用时在当前数据栈上依次执行词体。",
      footer: user.body ? "词体：" + user.body : "",
    };
  }
  if (PRIMITIVE_HELP[word]) {
    const help = PRIMITIVE_HELP[word];
    return {
      glyph: word,
      kind: "单字原语 · 帮助",
      effect: help.effect,
      desc: help.desc,
      footer: help.alias ? "也可写作「" + help.alias + "」" : "",
    };
  }
  const symbol = TEXT_PRIMITIVES.get(word);
  if (symbol && PRIMITIVE_HELP[symbol]) {
    const help = PRIMITIVE_HELP[symbol];
    return {
      glyph: word,
      kind: "原语别名 · 帮助",
      effect: help.effect,
      desc: help.desc,
      footer: "对应符号 " + symbol,
    };
  }
  return null;
}

const TOKEN_SELECTOR = ".tok-prim, .tok-word, .tok-user";

function editorTokenAt(clientX, clientY) {
  const stack = document.elementsFromPoint(clientX, clientY);
  for (const element of stack) {
    if (!(element instanceof Element) || !highlightEl.contains(element)) continue;
    if (element.matches(TOKEN_SELECTOR)) return element;
  }
  return null;
}

function hideEditorTip() {
  if (tipTarget && highlightEl.contains(tipTarget)) hideTip(true);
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
  if (tipTarget && !tipEl.hidden) positionTip(tipTarget.getBoundingClientRect());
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
let userWordDefs = new Map();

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
  hideEditorTip();
  const source = codeEl.value;
  const display = source.endsWith("\n") ? source + " " : source;
  userWordDefs = scanUserWords(source);
  highlightEl.innerHTML = highlight(display, [...userWordDefs.keys()]);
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

codeEl.addEventListener("scroll", () => {
  syncEditorScroll();
  hideEditorTip();
});

codeEl.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch" || event.buttons !== 0) {
    hideEditorTip();
    return;
  }
  const tokenEl = editorTokenAt(event.clientX, event.clientY);
  if (!tokenEl) {
    hideEditorTip();
    return;
  }
  const spec = tokenTip(tokenEl, userWordDefs);
  if (!spec) {
    hideEditorTip();
    return;
  }
  if (tipTarget === tokenEl && !tipEl.hidden) return;
  showEditorTip(tokenEl, spec);
});

codeEl.addEventListener("pointerleave", () => hideEditorTip());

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