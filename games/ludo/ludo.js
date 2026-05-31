import { $, el, sleep, rand, pick, toast, gameHeader, setupDialog, winModal, DIFFICULTY } from "../../js/common.js";

/* ---------- Board geometry ---------- */
const N = 15;
const CELL = 100 / N; // percent per cell

const PATH = [
  [6,1],[6,2],[6,3],[6,4],[6,5],
  [5,6],[4,6],[3,6],[2,6],[1,6],[0,6],
  [0,7],
  [0,8],[1,8],[2,8],[3,8],[4,8],[5,8],
  [6,9],[6,10],[6,11],[6,12],[6,13],[6,14],
  [7,14],
  [8,14],[8,13],[8,12],[8,11],[8,10],[8,9],
  [9,8],[10,8],[11,8],[12,8],[13,8],[14,8],
  [14,7],
  [14,6],[13,6],[12,6],[11,6],[10,6],[9,6],
  [8,5],[8,4],[8,3],[8,2],[8,1],[8,0],
  [7,0],
  [6,0],
];
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const ARMS = [
  { id: "red",    color: "#ff5d73", start: 0,  yard: [0, 0],  home: [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]] },
  { id: "green",  color: "#29d398", start: 13, yard: [0, 9],  home: [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]] },
  { id: "yellow", color: "#ffd166", start: 26, yard: [9, 9],  home: [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]] },
  { id: "blue",   color: "#4d96ff", start: 39, yard: [9, 0],  home: [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]] },
];
const SEATS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
const FINISH = 56; // step index of final home cell

let state = null;

/* ---------- Helpers ---------- */
const posPct = (row, col) => ({ x: (col + 0.5) * CELL, y: (row + 0.5) * CELL });

function cellStyle(row, col, span = 1) {
  return { left: col * CELL + "%", top: row * CELL + "%", width: CELL * span + "%", height: CELL * span + "%" };
}

// main-track absolute PATH index for a token at step s (0..50), else -1
function mainIndex(arm, step) {
  if (step < 0 || step > 50) return -1;
  return (arm.start + step) % 52;
}
// board cell [row,col] for a token belonging to arm at step
function tokenCell(arm, step) {
  if (step <= 50) { const [r, c] = PATH[(arm.start + step) % 52]; return [r, c]; }
  return arm.home[step - 51];
}

/* ---------- Build static board ---------- */
function buildBoard() {
  const board = $("#board");
  board.dir = "ltr";
  board.innerHTML = "";

  // yards
  ARMS.forEach((arm) => {
    const [r, c] = arm.yard;
    const yard = el("div", { class: "b-el yard", style: { ...cellStyle(r, c, 6), background: hexA(arm.color, 0.5) } },
      el("div", { class: "yard-inner" }));
    board.append(yard);
  });

  // track cells
  PATH.forEach(([r, c], idx) => {
    const cls = "b-el track-cell" + (SAFE.has(idx) ? " safe" : "");
    const cell = el("div", { class: cls, style: cellStyle(r, c) });
    // color start cells
    const startArm = ARMS.find((a) => a.start === idx);
    if (startArm) { cell.style.background = hexA(startArm.color, 0.85); cell.classList.add("start"); }
    board.append(cell);
  });

  // home columns
  ARMS.forEach((arm) => {
    arm.home.forEach(([r, c], i) => {
      board.append(el("div", { class: "b-el home-cell", style: { ...cellStyle(r, c), background: hexA(arm.color, i === 5 ? 0.95 : 0.7) } }));
    });
  });

  // center
  board.append(el("div", { class: "b-el center-piece", style: cellStyle(6, 6, 3) }, "🏆"));
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* ---------- Setup ---------- */
async function start() {
  $("#header").replaceChildren(gameHeader({ title: "ليدو", emoji: "🎲" }));
  buildBoard();

  const cfg = await setupDialog({
    title: "ليدو",
    emoji: "🎲",
    playerOptions: [2, 3, 4],
    defaultPlayers: 2,
  });

  const seats = SEATS[cfg.players];
  const players = seats.map((armIdx, i) => {
    const isBot = cfg.mode === "bot" && i > 0;
    return {
      arm: ARMS[armIdx],
      name: isBot ? `بوت ${i}` : (cfg.mode === "friends" ? `لاعب ${i + 1}` : "أنت"),
      bot: isBot,
      tokens: [-1, -1, -1, -1], // step per token (-1 = in base)
    };
  });

  state = {
    players, turn: 0, dice: 0, difficulty: cfg.difficulty, mode: cfg.mode,
    busy: false, over: false, awaitMove: false,
  };

  renderTokens();
  renderSide();
  updateStatus();
  if (current().bot) setTimeout(rollDice, 800);
}

const current = () => state.players[state.turn];

/* ---------- Token rendering ---------- */
function renderTokens() {
  const board = $("#board");
  board.querySelectorAll(".token").forEach((t) => t.remove());

  // collect occupancy of board cells to offset stacked tokens
  const cellKey = (r, c) => `${r},${c}`;
  const occ = {};
  state.players.forEach((p) => p.tokens.forEach((step, ti) => {
    let r, c;
    if (step < 0) { [r, c] = baseSlot(p.arm, ti); }
    else { [r, c] = tokenCell(p.arm, step); }
    (occ[cellKey(r, c)] ??= []).push({ p, ti, r, c, step });
  }));

  const movable = state.awaitMove && !current().bot ? movableTokens(current(), state.dice) : [];

  Object.values(occ).forEach((group) => {
    group.forEach((g, k) => {
      const { x, y } = posPct(g.r, g.c);
      const size = CELL * 0.7;
      const spread = group.length > 1 ? 1.6 : 0;
      const off = (k - (group.length - 1) / 2) * spread;
      const tok = el("div", {
        class: "token" + (g.step >= FINISH ? " done" : ""),
        style: {
          background: g.p.arm.color,
          width: size + "%", height: size + "%",
          left: `calc(${x + off}% - ${size / 2}%)`,
          top: `calc(${y}% - ${size / 2}%)`,
        },
      }, g.p.bot ? "" : "");
      // human movable highlight
      const pIdx = state.players.indexOf(g.p);
      if (pIdx === state.turn && !current().bot && movable.includes(g.ti)) {
        tok.classList.add("movable");
        tok.addEventListener("click", () => humanMove(g.ti));
      }
      board.append(tok);
    });
  });
}

function baseSlot(arm, ti) {
  const [r, c] = arm.yard;
  const slots = [[r + 1.5, c + 1.5], [r + 1.5, c + 3.5], [r + 3.5, c + 1.5], [r + 3.5, c + 3.5]];
  return slots[ti];
}

/* ---------- Side panel ---------- */
function renderSide() {
  $("#playersList").replaceChildren(
    ...state.players.map((p, i) =>
      el("div", { class: "player-row" + (i === state.turn ? " active" : "") },
        el("span", { class: "dot", style: { background: p.arm.color } }),
        `${p.name}${p.bot ? " 🤖" : ""}`,
        el("span", { class: "home-count" }, `🏁 ${p.tokens.filter((s) => s >= FINISH).length}/4`)
      )
    )
  );
  const c = current();
  $("#turnCard").replaceChildren(el("span", { class: "dot", style: { background: c.arm.color, color: c.arm.color } }), `دور: ${c.name}`);
}

function updateStatus() {
  $("#status").replaceChildren(
    el("span", {}, "🎲 أوصل أحجارك الأربعة إلى المركز"),
    el("span", { class: "chip" }, state.mode === "bot" ? `🤖 ${DIFFICULTY[state.difficulty].name}` : "👥 أصدقاء"),
    el("span", { class: "spacer" }),
    el("span", {}, `الدور: ${current().name}`)
  );
}

/* ---------- Dice ---------- */
async function rollDice() {
  if (state.busy || state.over || state.awaitMove) return;
  state.busy = true;
  $("#rollBtn").disabled = true;
  const dice = $("#dice");
  dice.classList.add("rolling");
  for (let i = 0; i < 8; i++) { dice.textContent = "⚀⚁⚂⚃⚄⚅"[rand(6)]; await sleep(55); }
  dice.classList.remove("rolling");

  const v = 1 + rand(6);
  state.dice = v;
  dice.textContent = "⚀⚁⚂⚃⚄⚅"[v - 1];
  $("#hint").textContent = `${current().name} رمى ${v}`;
  await sleep(300);

  const moves = movableTokens(current(), v);
  if (moves.length === 0) {
    $("#hint").textContent = "لا توجد حركة ممكنة";
    await sleep(700);
    endTurn(v === 6); // a 6 with no move still passes
    return;
  }

  state.busy = false;
  if (current().bot) {
    await sleep(450);
    const ti = chooseBotToken(current(), v, moves);
    humanMove(ti, true);
  } else {
    state.awaitMove = true;
    renderTokens();
    $("#hint").textContent = "اختر حجراً لتحريكه";
  }
}

function movableTokens(player, v) {
  const out = [];
  player.tokens.forEach((step, ti) => {
    if (step >= FINISH) return; // already home
    if (step < 0) { if (v === 6) out.push(ti); }
    else if (step + v <= FINISH) out.push(ti);
  });
  return out;
}

/* ---------- Moving ---------- */
async function humanMove(ti, fromBot = false) {
  if (!fromBot && (!state.awaitMove || state.busy || current().bot)) return;
  state.awaitMove = false;
  state.busy = true;
  const player = current();
  const v = state.dice;
  let captured = false, reachedHome = false;

  if (player.tokens[ti] < 0) {
    player.tokens[ti] = 0; // enter at start cell
    renderTokens();
    await sleep(350);
  } else {
    // step-by-step animation
    const target = player.tokens[ti] + v;
    while (player.tokens[ti] < target) {
      player.tokens[ti]++;
      renderTokens();
      await sleep(140);
    }
  }

  // landing
  const step = player.tokens[ti];
  if (step === FINISH) { reachedHome = true; toast("🏁 حجر وصل للمركز!"); }

  // capture check (only on main track & not safe)
  const mi = mainIndex(player.arm, step);
  if (mi >= 0 && !SAFE.has(mi)) {
    state.players.forEach((opp) => {
      if (opp === player) return;
      opp.tokens.forEach((oStep, oti) => {
        if (oStep < 0 || oStep > 50) return;
        if (mainIndex(opp.arm, oStep) === mi) {
          opp.tokens[oti] = -1; // send home
          captured = true;
        }
      });
    });
    if (captured) { toast("⚔️ أسرت حجر خصم!"); renderTokens(); await sleep(300); }
  }

  renderTokens();
  renderSide();

  // win?
  if (player.tokens.every((s) => s >= FINISH)) { finish(player); return; }

  const extra = (v === 6) || captured || reachedHome;
  state.busy = false;
  endTurn(!extra);
}

function endTurn(advance) {
  state.dice = 0;
  if (advance) state.turn = (state.turn + 1) % state.players.length;
  renderSide();
  updateStatus();
  renderTokens();
  if (state.over) return;
  if (current().bot) {
    $("#rollBtn").disabled = true;
    setTimeout(rollDice, 750);
  } else {
    $("#rollBtn").disabled = false;
    $("#hint").textContent = advance ? "دورك — ارمِ النرد" : "🎉 رمية إضافية!";
  }
}

/* ---------- Bot AI (5 levels) ---------- */
function chooseBotToken(player, v, moves) {
  const lvl = state.difficulty;
  if (lvl === 1) return pick(moves);

  const scored = moves.map((ti) => ({ ti, s: scoreMove(player, ti, v, lvl) }));
  scored.sort((a, b) => b.s - a.s);

  const randomness = { 2: 0.45, 3: 0.2, 4: 0.07, 5: 0 }[lvl] ?? 0;
  if (Math.random() < randomness) return pick(scored.slice(0, Math.max(1, Math.ceil(scored.length / 2)))).ti;
  return scored[0].ti;
}

function scoreMove(player, ti, v, lvl) {
  const step = player.tokens[ti];
  let score = 0;

  // entering board on a 6
  if (step < 0) { score += 25; return score + (lvl >= 3 ? 0 : 0); }

  const newStep = step + v;

  // reaching home center
  if (newStep === FINISH) score += 60;
  // advancing into home column (safe & progress)
  if (newStep > 50) score += 20;

  // progress reward (closer to home is better)
  score += newStep * 0.5;

  // capture opportunity
  const mi = mainIndex(player.arm, newStep);
  if (mi >= 0 && !SAFE.has(mi)) {
    for (const opp of state.players) {
      if (opp === player) continue;
      for (const oStep of opp.tokens) {
        if (oStep < 0 || oStep > 50) continue;
        if (mainIndex(opp.arm, oStep) === mi) {
          score += 45 + oStep * 0.6; // capturing an advanced token is better
        }
      }
    }
  }

  // landing on a safe square is good
  if (mi >= 0 && SAFE.has(mi)) score += 12;

  // risk avoidance (lvl4+): penalize landing where an opponent can capture us next
  if (lvl >= 4 && mi >= 0 && !SAFE.has(mi)) {
    for (const opp of state.players) {
      if (opp === player) continue;
      for (const oStep of opp.tokens) {
        if (oStep < 0 || oStep > 50) continue;
        const oi = mainIndex(opp.arm, oStep);
        const dist = ((mi - oi) + 52) % 52;
        if (dist >= 1 && dist <= 6) { score -= 18 - dist; } // closer threat = bigger penalty
      }
    }
  }

  // expert: prefer getting tokens out of base to keep options open
  if (lvl >= 5) {
    const baseCount = player.tokens.filter((s) => s < 0).length;
    if (baseCount >= 2 && v === 6) score += 6;
  }

  return score;
}

/* ---------- End ---------- */
function finish(winner) {
  state.over = true;
  state.busy = true;
  $("#rollBtn").disabled = true;
  renderSide();
  winModal({
    title: `${winner.name} فاز! 🎉`,
    sub: "أوصل كل أحجاره إلى المركز أولاً",
    emoji: "🏆",
    onAgain: () => location.reload(),
  });
}

/* ---------- Wire ---------- */
$("#rollBtn").addEventListener("click", rollDice);
$("#newBtn").addEventListener("click", () => location.reload());

start();
