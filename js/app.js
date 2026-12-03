"use strict";

/* =========================================================
 * 設定
 * ========================================================= */
const STAGES = [
  { id: 1, work: 30, rest: 30, note: "1〜2週目" },
  { id: 2, work: 40, rest: 20, note: "3〜4週目" },
  { id: 3, work: 45, rest: 15, note: "慣れてきたら" }
];
const DEFAULT_STAGE = 1;
const DEFAULT_SLOTS = ["スクワット", "腕立て伏せ", "プランク", "グッドモーニング", "ニーレイズ"];
const SLOT_COUNT = 5;
const ROUNDS = 2;
const STORAGE_STAGE = "kintore-timer.stage";
const STORAGE_SLOTS = "kintore-timer.slots";

/* ---------- ユーティリティ ---------- */
const $ = (id) => document.getElementById(id);
const findExercise = (name) => EXERCISES.find((e) => e.name === name);
function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function listEl(tag, items) {
  const ul = document.createElement(tag);
  items.forEach((t) => ul.appendChild(el("li", t)));
  return ul;
}
const FOCUS_MARKS = ["①", "②", "③"];
/** 意識ポイント3つを①②③の順に並べる */
function focusListEl(focus) {
  const box = el("div", null, "focus-list");
  focus.forEach((f, i) => box.appendChild(el("div", FOCUS_MARKS[i] + " " + f, "focus-item")));
  return box;
}
/** 1行に収まらないときだけ、収まるまで文字を小さくする（表示中の要素に使う） */
function fitOneLine(e) {
  let size = parseFloat(getComputedStyle(e).fontSize);
  while (e.scrollWidth > e.clientWidth && size > 10) {
    size -= 1;
    e.style.fontSize = size + "px";
  }
}
/** 部位ごとにまとめる（配列に現れた順） */
function groupByPart() {
  const groups = new Map();
  EXERCISES.forEach((ex) => {
    if (!groups.has(ex.part)) groups.set(ex.part, []);
    groups.get(ex.part).push(ex);
  });
  return groups;
}

/* =========================================================
 * 保存（localStorage）：負荷段階と5枠の種目のみ
 * ========================================================= */
function loadStage() {
  try {
    const v = Number(localStorage.getItem(STORAGE_STAGE));
    if (STAGES.some((s) => s.id === v)) return v;
  } catch (e) { /* 失敗時は初期値 */ }
  return DEFAULT_STAGE;
}
function saveStage(id) {
  try { localStorage.setItem(STORAGE_STAGE, String(id)); } catch (e) { /* 無視 */ }
}
function loadSlots() {
  try {
    const raw = localStorage.getItem(STORAGE_SLOTS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length === SLOT_COUNT) {
        return arr.map((n, i) => (findExercise(n) ? n : DEFAULT_SLOTS[i]));
      }
    }
  } catch (e) { /* 失敗時は初期値 */ }
  return DEFAULT_SLOTS.slice();
}
function saveSlots(slots) {
  try { localStorage.setItem(STORAGE_SLOTS, JSON.stringify(slots)); } catch (e) { /* 無視 */ }
}

/* =========================================================
 * 画面切り替え
 * ========================================================= */
function show(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  window.scrollTo(0, 0);
}

/* =========================================================
 * 開始画面
 * ========================================================= */
let currentStage = loadStage();
let currentSlots = loadSlots();

function renderStages() {
  const box = $("stage-list");
  box.innerHTML = "";
  STAGES.forEach((s) => {
    const label = el("label", null, "stage");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "stage";
    input.value = String(s.id);
    input.checked = s.id === currentStage;
    input.addEventListener("change", () => {
      currentStage = s.id;
      saveStage(s.id);
    });
    const text = el("div");
    text.appendChild(el("div", "段階" + s.id + "（" + s.note + "）", "s-title"));
    text.appendChild(el("div", "運動 " + s.work + "秒 ／ 休憩 " + s.rest + "秒", "s-detail"));
    label.appendChild(input);
    label.appendChild(text);
    box.appendChild(label);
  });
}

function renderSlots() {
  const box = $("slot-list");
  box.innerHTML = "";
  const groups = groupByPart();
  for (let i = 0; i < SLOT_COUNT; i++) {
    const row = el("div", null, "slot");
    row.appendChild(el("div", String(i + 1), "num"));
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", "枠" + (i + 1) + "の種目");
    groups.forEach((list, part) => {
      const og = document.createElement("optgroup");
      og.label = part;
      list.forEach((ex) => {
        const op = el("option", ex.name);
        op.value = ex.name;
        og.appendChild(op);
      });
      sel.appendChild(og);
    });
    sel.value = currentSlots[i];
    sel.addEventListener("change", () => {
      currentSlots[i] = sel.value;
      saveSlots(currentSlots);
    });
    row.appendChild(sel);
    box.appendChild(row);
  }
}

$("btn-reset").addEventListener("click", () => {
  currentSlots = DEFAULT_SLOTS.slice();
  saveSlots(currentSlots);
  renderSlots();
});

/* =========================================================
 * 音（Web Audio API）
 * ========================================================= */
let audioCtx = null;

function prepareAudio() {
  try {
    // ほかのアプリの音楽を止めずに重ねて鳴らす
    if (navigator.audioSession) navigator.audioSession.type = "ambient";
  } catch (e) { /* 無視 */ }
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state !== "running") audioCtx.resume();
  } catch (e) { /* 無視 */ }
}

/** 1音を鳴らす。startOffset 秒後に、freq Hz を duration 秒 */
function tone(freq, duration, startOffset = 0, volume = 0.22) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + startOffset;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, t0);
  // 立ち上がりと減衰をなめらかにして、プツッという雑音を防ぐ
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
  gain.gain.setValueAtTime(volume, t0 + Math.max(0.02, duration - 0.06));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}
const sound = {
  pip:    () => tone(1480, 0.12),                 // 3秒前の短い「ピッ」
  switch: () => tone(1480, 0.7),                  // 切り替えの長めの「ピー」
  end:    () => {                                 // 終了音：上がっていく3音
    tone(1047, 0.22, 0.00);
    tone(1319, 0.22, 0.26);
    tone(1568, 0.6, 0.52);
  }
};

/* =========================================================
 * 画面の点灯（Screen Wake Lock）
 * ========================================================= */
let wakeLock = null;

async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator) {
      wakeLock = await navigator.wakeLock.request("screen");
    }
  } catch (e) { wakeLock = null; }
}
async function releaseWakeLock() {
  try {
    if (wakeLock) await wakeLock.release();
  } catch (e) { /* 無視 */ }
  wakeLock = null;
}

/* =========================================================
 * タイマー
 * 開始時刻と現在時刻の差（一時停止時間を除く）から経過時間を計算する。
 * ========================================================= */
const timer = {
  running: false,     // トレーニング中（一時停止中も含む）
  paused: false,
  startAt: 0,         // 開始時刻（ms）
  pausedTotal: 0,     // 一時停止していた合計時間（ms）
  pausedAt: 0,        // 一時停止した時刻（ms）
  phases: [],         // { type: "work"|"rest", ex, focus, next, round, start, end }（秒）
  total: 0,           // 全体の長さ（秒）
  events: [],         // { t: 秒, kind: "pip"|"switch"|"end" }
  eventIndex: 0,
  intervalId: null
};

/**
 * 運動中に出す意識ポイントを1つ選ぶ。
 * 同じトレーニングの中では、同じ種目に同じ意識ポイントを出さない。
 * その種目の3つを使い切ったら、再び3つから選ぶ。
 * used: 種目名 → 出した番号の Set（1回のトレーニングごとに新しく作る）
 */
function pickFocus(name, used) {
  const ex = findExercise(name);
  if (!ex || !ex.focus || ex.focus.length === 0) return null;
  let shown = used.get(name);
  if (!shown || shown.size >= ex.focus.length) {
    shown = new Set();
    used.set(name, shown);
  }
  const candidates = ex.focus.map((_, k) => k).filter((k) => !shown.has(k));
  const k = candidates[Math.floor(Math.random() * candidates.length)];
  shown.add(k);
  return ex.focus[k];
}

function buildPlan(stage) {
  const phases = [];
  const usedFocus = new Map();
  let t = 0;
  for (let r = 0; r < ROUNDS; r++) {
    for (let i = 0; i < SLOT_COUNT; i++) {
      const ex = currentSlots[i];
      const isLast = r === ROUNDS - 1 && i === SLOT_COUNT - 1;
      const next = isLast ? null : currentSlots[(i + 1) % SLOT_COUNT];
      const focus = pickFocus(ex, usedFocus);
      phases.push({ type: "work", ex, focus, next: null, round: r + 1, start: t, end: t + stage.work });
      t += stage.work;
      phases.push({ type: "rest", ex, next, round: r + 1, start: t, end: t + stage.rest });
      t += stage.rest;
    }
  }
  // 音の予定：各切り替えの3秒前・2秒前・1秒前に「ピッ」、切り替え時に「ピー」、最後は終了音
  const events = [];
  phases.forEach((p, idx) => {
    const isLast = idx === phases.length - 1;
    for (let k = 3; k >= 1; k--) events.push({ t: p.end - k, kind: "pip" });
    events.push({ t: p.end, kind: isLast ? "end" : "switch" });
  });
  return { phases, total: t, events };
}

function elapsedSec() {
  const now = timer.paused ? timer.pausedAt : Date.now();
  return (now - timer.startAt - timer.pausedTotal) / 1000;
}

function startTraining() {
  prepareAudio();
  const stage = STAGES.find((s) => s.id === currentStage) || STAGES[0];
  const plan = buildPlan(stage);
  timer.phases = plan.phases;
  timer.total = plan.total;
  timer.events = plan.events;
  timer.eventIndex = 0;
  timer.startAt = Date.now();
  timer.pausedTotal = 0;
  timer.pausedAt = 0;
  timer.paused = false;
  timer.running = true;
  $("btn-pause").textContent = "一時停止";
  lastRendered = { phaseIndex: -1, seconds: -1 };
  show("screen-train");
  requestWakeLock();
  tick();
  timer.intervalId = setInterval(tick, 100);
}

function stopTraining() {
  timer.running = false;
  timer.paused = false;
  if (timer.intervalId) clearInterval(timer.intervalId);
  timer.intervalId = null;
  disarmQuit();
  releaseWakeLock();
}

function togglePause() {
  if (!timer.running) return;
  if (timer.paused) {
    timer.pausedTotal += Date.now() - timer.pausedAt;
    timer.paused = false;
    $("btn-pause").textContent = "一時停止";
  } else {
    timer.pausedAt = Date.now();
    timer.paused = true;
    $("btn-pause").textContent = "再開";
  }
  tick();
}

/** 経過時間に応じて音を鳴らす。一時停止中は経過時間が進まないので鳴らない。 */
function processSounds(elapsed) {
  while (timer.eventIndex < timer.events.length && timer.events[timer.eventIndex].t <= elapsed) {
    const ev = timer.events[timer.eventIndex];
    // アプリが裏に回っていたなどで大きく遅れた音は鳴らさない
    if (elapsed - ev.t < 0.5) sound[ev.kind]();
    timer.eventIndex++;
  }
}

let lastRendered = { phaseIndex: -1, seconds: -1 };

function tick() {
  if (!timer.running) return;
  const elapsed = elapsedSec();
  processSounds(elapsed);

  if (elapsed >= timer.total) {
    stopTraining();
    show("screen-done");
    return;
  }

  const phaseIndex = timer.phases.findIndex((p) => elapsed < p.end);
  const phase = timer.phases[phaseIndex];
  const seconds = Math.ceil(phase.end - elapsed);

  if (phaseIndex !== lastRendered.phaseIndex) renderPhase(phase);
  if (seconds !== lastRendered.seconds) $("t-seconds").textContent = String(seconds);
  $("t-bar").style.width = Math.min(100, (elapsed / timer.total) * 100) + "%";
  lastRendered = { phaseIndex, seconds };
}

function renderPhase(phase) {
  const screen = $("screen-train");
  screen.classList.toggle("work", phase.type === "work");
  screen.classList.toggle("rest", phase.type === "rest");
  $("t-round").textContent = phase.round + "/" + ROUNDS + " 周目";

  // 運動中は今の種目の意識ポイント1つ、休憩中は次の種目と意識ポイント3つを、残り秒数の下に出す
  const next = $("t-next");
  next.innerHTML = "";
  if (phase.type === "work") {
    $("t-label").textContent = phase.ex;
    if (phase.focus) {
      const line = el("div", phase.focus, "focus-now");
      next.appendChild(line);
      fitOneLine(line);
    }
  } else {
    $("t-label").textContent = "休憩";
    if (phase.next) {
      next.appendChild(el("div", "次：" + phase.next, "next-name"));
      const ex = findExercise(phase.next);
      if (ex && ex.focus) next.appendChild(focusListEl(ex.focus));
    } else {
      next.appendChild(el("div", "次：終了", "next-name"));
    }
  }
}

$("btn-start").addEventListener("click", startTraining);
$("btn-pause").addEventListener("click", togglePause);
/* 「やめる」は2回押しで確定する。1回目から3秒以内に押されなければ元に戻す。 */
let quitArmTimer = null;

function disarmQuit() {
  if (quitArmTimer) clearTimeout(quitArmTimer);
  quitArmTimer = null;
  $("t-buttons").classList.remove("quit-armed");
  $("btn-quit").textContent = "やめる";
}

$("btn-quit").addEventListener("click", () => {
  if (quitArmTimer) {
    stopTraining();
    show("screen-start");
    return;
  }
  $("t-buttons").classList.add("quit-armed");
  $("btn-quit").textContent = "もう一度押すとやめます";
  quitArmTimer = setTimeout(disarmQuit, 3000);
});
$("btn-done-back").addEventListener("click", () => show("screen-start"));

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && timer.running) {
    requestWakeLock();
    try { if (audioCtx && audioCtx.state !== "running") audioCtx.resume(); } catch (e) { /* 無視 */ }
    tick();
  }
});

/* =========================================================
 * 辞書
 * ========================================================= */
function renderDictList() {
  const box = $("dict-groups");
  box.innerHTML = "";
  groupByPart().forEach((list, part) => {
    box.appendChild(el("h2", part));
    const wrap = el("div", null, "dict-list");
    list.forEach((ex) => {
      const b = el("button", ex.name);
      b.type = "button";
      b.addEventListener("click", () => openDetail(ex));
      wrap.appendChild(b);
    });
    box.appendChild(wrap);
  });
}

function openDetail(ex) {
  const body = $("detail-body");
  body.innerHTML = "";
  body.appendChild(el("h1", ex.name));
  body.appendChild(el("p", "部位：" + ex.part, "detail-part"));
  body.appendChild(el("h2", "やり方"));
  body.appendChild(listEl("ol", ex.how));
  body.appendChild(el("h2", "効く部位"));
  body.appendChild(el("p", ex.target));
  body.appendChild(el("h2", "フォームのポイント"));
  body.appendChild(listEl("ul", ex.points));
  body.appendChild(el("h2", "よくある間違い"));
  body.appendChild(listEl("ul", ex.mistakes));
  if (ex.focus) {
    body.appendChild(el("h2", "意識ポイント"));
    body.appendChild(focusListEl(ex.focus));
  }
  show("screen-detail");
}

$("btn-open-dict").addEventListener("click", () => show("screen-dict"));
$("btn-dict-back").addEventListener("click", () => show("screen-start"));
$("btn-detail-back").addEventListener("click", () => show("screen-dict"));

/* ---------- 初期表示 ---------- */
renderStages();
renderSlots();
renderDictList();
