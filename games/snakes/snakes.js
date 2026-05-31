import { $, el, sleep, rand, toast, gameHeader, setupDialog, winModal, DIFFICULTY } from "../../js/common.js";

/* ---------- Board definition ---------- */
const SIZE = 10;
const GOAL = 100;
// Classic ladders (foot -> top) and snakes (head -> tail)
const LADDERS = { 1: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
const SNAKES  = { 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };

const COLORS = ["#ff5d73", "#4d96ff", "#29d398", "#ffd166"];
const NAMES = ["اللاعب", "اللاعب الثاني", "اللاعب الثالث", "اللاعب الرابع"];

/* number -> {row(from top), col} & center % */
function cellPos(n) {
  const rowFromBottom = Math.floor((n - 1) / SIZE);
  const idx = (n - 1) % SIZE;
  const col = rowFromBottom % 2 === 0 ? idx : SIZE - 1 - idx;
  const rowFromTop = SIZE - 1 - rowFromBottom;
  return { row: rowFromTop, col };
}
function centerPct(n) {
  const { row, col } = cellPos(n);
  return { x: ((col + 0.5) / SIZE) * 100, y: ((row + 0.5) / SIZE) * 100 };
}

let state = null;

function buildBoard() {
  const board = $("#board");
  board.dir = "ltr";
  board.innerHTML = "";

  // SVG connectors for snakes & ladders
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("id", "connectors");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  for (const [from, to] of Object.entries(LADDERS)) addConnector(svg, +from, to, "ladder");
  for (const [from, to] of Object.entries(SNAKES)) addConnector(svg, +from, to, "snake");
  board.append(svg);

  for (let n = GOAL; n >= 1; n--) {
    const { row, col } = cellPos(n);
    const isDark = (row + col) % 2 === 0;
    const c = el("div", {
      class: "cell" + (isDark ? " dark" : "") +
        (n === GOAL ? " goal" : "") +
        (LADDERS[n] ? " ladder-foot" : "") +
        (SNAKES[n] ? " snake-head" : ""),
      style: { gridColumn: col + 1, gridRow: row + 1 },
    }, String(n));
    if (LADDERS[n]) c.append(el("span", { class: "badge" }, "🪜"));
    if (SNAKES[n]) c.append(el("span", { class: "badge" }, "🐍"));
    if (n === GOAL) c.append(el("span", { class: "badge" }, "🏁"));
    board.append(c);
  }
}

function addConnector(svg, from, to, type) {
  const a = centerPct(from), b = centerPct(to);
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", a.x); line.setAttribute("y1", a.y);
  line.setAttribute("x2", b.x); line.setAttribute("y2", b.y);
  line.setAttribute("stroke", type === "ladder" ? "rgba(41,211,152,.55)" : "rgba(255,93,115,.55)");
  line.setAttribute("stroke-width", type === "ladder" ? "1.6" : "1.8");
  line.setAttribute("stroke-linecap", "round");
  if (type === "snake") line.setAttribute("stroke-dasharray", "3 2");
  svg.append(line);
}

/* ---------- Tokens ---------- */
function renderTokens() {
  const board = $("#board");
  board.querySelectorAll(".token").forEach((t) => t.remove());
  // group players by position to offset overlapping tokens
  const byPos = {};
  state.players.forEach((p, i) => {
    (byPos[p.pos] ??= []).push(i);
  });
  state.players.forEach((p, i) => {
    const tok = el("div", { class: "token", style: { background: COLORS[i] } }, p.bot ? "🤖" : "");
    if (p.pos === 0) {
      tok.style.opacity = "0";
    } else {
      const { x, y } = centerPct(p.pos);
      const group = byPos[p.pos];
      const k = group.indexOf(i);
      const offset = (k - (group.length - 1) / 2) * 8;
      tok.style.left = `calc(${x}% + ${offset}px - 10px)`;
      tok.style.top = `calc(${y}% - 10px)`;
    }
    board.append(tok);
  });
}

/* ---------- Setup ---------- */
async function start() {
  $("#header").replaceChildren(
    gameHeader({ title: "السلم والثعبان", emoji: "🐍" })
  );
  buildBoard();

  const cfg = await setupDialog({
    title: "السلم والثعبان",
    emoji: "🐍",
    playerOptions: [2, 3, 4],
    defaultPlayers: 2,
  });

  const players = [];
  for (let i = 0; i < cfg.players; i++) {
    const isBot = cfg.mode === "bot" && i > 0;
    players.push({
      name: isBot ? `بوت ${i}` : (cfg.mode === "friends" ? `لاعب ${i + 1}` : "أنت"),
      pos: 0,
      bot: isBot,
      color: COLORS[i],
    });
  }
  state = { players, turn: 0, difficulty: cfg.difficulty, mode: cfg.mode, busy: false, over: false };

  renderTokens();
  renderSide();
  updateStatus();
  maybeBotTurn();
}

function renderSide() {
  const list = $("#playersList");
  list.replaceChildren(
    ...state.players.map((p, i) =>
      el("div", { class: "player-row" + (i === state.turn ? " active" : ""), id: `prow-${i}` },
        el("span", { class: "dot", style: { background: p.color } }),
        `${p.name}${p.bot ? " 🤖" : ""}`,
        el("span", { class: "pos" }, `خانة ${p.pos}`)
      )
    )
  );
  const cur = state.players[state.turn];
  $("#turnCard").replaceChildren(
    el("span", { class: "dot", style: { background: cur.color, color: cur.color } }),
    `دور: ${cur.name}`
  );
}

function updateStatus() {
  const cur = state.players[state.turn];
  $("#status").replaceChildren(
    el("span", {}, `🎯 الهدف: الوصول للخانة ${GOAL}`),
    el("span", { class: "chip" }, state.mode === "bot" ? `🤖 ${DIFFICULTY[state.difficulty].name}` : "👥 أصدقاء"),
    el("span", { class: "spacer" }),
    el("span", {}, `الدور: ${cur.name}${cur.bot ? " 🤖" : ""}`)
  );
}

/* ---------- Dice & movement ---------- */
function rollDie() { return 1 + rand(6); }

// Bot "luck": at higher difficulty, choose the die value (among a few sampled)
// that yields the best resulting square. Probability of being smart scales with level.
function botRoll(pos) {
  const smartChance = [0, 0.12, 0.3, 0.55, 0.85][state.difficulty - 1];
  if (Math.random() > smartChance) return rollDie();
  // sample candidate values and pick best resulting position
  let best = rollDie(), bestScore = -Infinity;
  const tries = state.difficulty + 1;
  for (let t = 0; t < tries; t++) {
    const v = rollDie();
    const score = evalLanding(pos, v);
    if (score > bestScore) { bestScore = score; best = v; }
  }
  return best;
}
function evalLanding(pos, v) {
  let np = pos + v;
  if (np > GOAL) return pos - 5; // overshoot is bad
  if (LADDERS[np]) np = LADDERS[np];
  else if (SNAKES[np]) np = SNAKES[np];
  return np; // higher is better
}

async function doRoll() {
  if (state.busy || state.over) return;
  state.busy = true;
  $("#rollBtn").disabled = true;

  const cur = state.players[state.turn];
  const dice = $("#dice");
  dice.classList.add("rolling");
  // visual roll animation
  for (let i = 0; i < 8; i++) { dice.textContent = "⚀⚁⚂⚃⚄⚅"[rand(6)]; await sleep(55); }
  dice.classList.remove("rolling");

  const value = cur.bot ? botRoll(cur.pos) : rollDie();
  dice.textContent = "⚀⚁⚂⚃⚄⚅"[value - 1];
  $("#hint").textContent = `${cur.name} حصل على ${value}`;
  await sleep(350);

  await moveBy(cur, value);

  if (cur.pos >= GOAL) { finish(cur); return; }

  // roll again on 6, otherwise pass turn
  if (value === 6) {
    $("#hint").textContent = `🎉 ${cur.name} حصل على ٦ — رمية إضافية!`;
    state.busy = false;
    renderSide();
    maybeBotTurn(true);
  } else {
    nextTurn();
  }
}

async function moveBy(player, value) {
  let target = player.pos + value;
  if (target > GOAL) {
    $("#hint").textContent = `يحتاج رقماً أدق للوصول إلى ${GOAL}`;
    await sleep(500);
    return; // can't overshoot — stay
  }
  // step animation
  while (player.pos < target) {
    player.pos++;
    renderTokens();
    updatePosLabel(player);
    await sleep(150);
  }
  // snake or ladder
  if (LADDERS[player.pos]) {
    await sleep(250);
    player.pos = LADDERS[player.pos];
    $("#hint").textContent = "🪜 سلّم! اصعد للأعلى";
    toast("🪜 سلّم محظوظ!");
  } else if (SNAKES[player.pos]) {
    await sleep(250);
    player.pos = SNAKES[player.pos];
    $("#hint").textContent = "🐍 ثعبان! تنزل للأسفل";
    toast("🐍 لدغة ثعبان!");
  }
  renderTokens();
  updatePosLabel(player);
  await sleep(250);
}

function updatePosLabel(player) {
  const i = state.players.indexOf(player);
  const row = $(`#prow-${i}`);
  if (row) row.querySelector(".pos").textContent = `خانة ${player.pos}`;
}

function nextTurn() {
  state.turn = (state.turn + 1) % state.players.length;
  state.busy = false;
  renderSide();
  updateStatus();
  maybeBotTurn();
}

function maybeBotTurn(again = false) {
  const cur = state.players[state.turn];
  if (state.over) return;
  if (cur.bot) {
    $("#rollBtn").disabled = true;
    setTimeout(() => doRoll(), again ? 700 : 900);
  } else {
    $("#rollBtn").disabled = false;
  }
}

function finish(winner) {
  state.over = true;
  state.busy = true;
  $("#rollBtn").disabled = true;
  renderSide();
  winModal({
    title: `${winner.name} فاز! 🎉`,
    sub: winner.bot ? "حظ أوفر في المرة القادمة 🤖" : "وصلت إلى الخانة ١٠٠ أولاً!",
    emoji: "🏆",
    onAgain: () => location.reload(),
  });
}

/* ---------- Wire up ---------- */
$("#rollBtn").addEventListener("click", doRoll);
$("#newBtn").addEventListener("click", () => location.reload());

start();
