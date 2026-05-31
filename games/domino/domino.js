import { $, el, sleep, rand, pick, shuffle, toast, gameHeader, setupDialog, winModal, DIFFICULTY } from "../../js/common.js";

/* ---------- Domino constants ---------- */
const PIP_MAP = {
  0: [], 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9],
};

function fullSet() {
  const tiles = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) tiles.push([a, b]);
  return tiles;
}

let state = null;

/* ---------- Rendering of a single domino ---------- */
function half(value) {
  const h = el("div", { class: "half" });
  for (let i = 1; i <= 9; i++) {
    const cell = el("div", {});
    if (PIP_MAP[value].includes(i)) cell.append(el("div", { class: "pip" }));
    h.append(cell);
  }
  return h;
}
function dominoEl([a, b], { vertical = false, cls = "" } = {}) {
  const isDouble = a === b;
  const d = el("div", { class: "domino" + ((vertical || isDouble) ? " vertical" : "") + (cls ? " " + cls : "") });
  d.append(half(a), half(b));
  return d;
}

/* ---------- Setup ---------- */
async function start() {
  $("#header").replaceChildren(gameHeader({ title: "الدومينو", emoji: "🁢" }));

  const cfg = await setupDialog({
    title: "الدومينو",
    emoji: "🁢",
    modes: [
      { id: "bot", label: "ضد البوت 🤖" },
      { id: "friends", label: "لاعبان 👥" },
    ],
  });

  const deck = shuffle(fullSet());
  const players = [
    { name: cfg.mode === "bot" ? "أنت" : "اللاعب الأول", hand: deck.splice(0, 7), bot: false, lacks: new Set() },
    { name: cfg.mode === "bot" ? "البوت 🤖" : "اللاعب الثاني", hand: deck.splice(0, 7), bot: cfg.mode === "bot", lacks: new Set() },
  ];

  state = {
    players, boneyard: deck, chain: [], turn: 0,
    difficulty: cfg.difficulty, mode: cfg.mode, busy: false, over: false,
    selected: null, passes: 0,
  };

  // The player holding the highest double starts (classic rule)
  state.turn = startingPlayer();
  render();
  updateStatus();
  toast(`${state.players[state.turn].name} يبدأ`);
  if (currentPlayer().bot) setTimeout(botTurn, 900);
}

function startingPlayer() {
  for (let d = 6; d >= 0; d--) {
    for (let i = 0; i < state.players.length; i++) {
      if (state.players[i].hand.some(([a, b]) => a === d && b === d)) return i;
    }
  }
  return 0;
}

const currentPlayer = () => state.players[state.turn];
const leftEnd = () => state.chain.length ? state.chain[0][0] : null;
const rightEnd = () => state.chain.length ? state.chain[state.chain.length - 1][1] : null;

/* ---------- Placement ---------- */
function canPlay(hand) {
  if (!state.chain.length) return true;
  const L = leftEnd(), R = rightEnd();
  return hand.some(([a, b]) => a === L || b === L || a === R || b === R);
}
function validEnds(tile) {
  if (!state.chain.length) return ["right"]; // first tile
  const [a, b] = tile, L = leftEnd(), R = rightEnd(), ends = [];
  if (a === R || b === R) ends.push("right");
  if (a === L || b === L) ends.push("left");
  return ends;
}

function placeTile(player, tileIdx, end) {
  const tile = player.hand.splice(tileIdx, 1)[0];
  const [a, b] = tile;
  if (!state.chain.length) {
    state.chain.push([a, b]);
  } else if (end === "right") {
    const R = rightEnd();
    state.chain.push(a === R ? [a, b] : [b, a]);
  } else {
    const L = leftEnd();
    state.chain.unshift(b === L ? [a, b] : [b, a]);
  }
  state.passes = 0;
}

/* ---------- Rendering ---------- */
function render() {
  // opponent
  const opp = state.players[1];
  const oppArea = $("#oppArea");
  oppArea.classList.toggle("active", state.turn === 1);
  oppArea.replaceChildren(
    el("span", { class: "opp-title" }, `${opp.name}`, el("span", { class: "chip" }, `${opp.hand.length} حجر`)),
  );
  if (state.mode === "bot") {
    opp.hand.forEach(() => oppArea.append(el("div", { class: "tile-back" })));
  } else {
    // friends: hide tiles only for the inactive player would require pass-screen;
    // for simplicity show counts as backs (pass-and-play with honor system)
    opp.hand.forEach(() => oppArea.append(el("div", { class: "tile-back" })));
  }

  // chain
  const chain = $("#chain");
  chain.replaceChildren();
  state.chain.forEach((t, i) => {
    chain.append(dominoEl(t, { cls: i === state.chain.length - 1 ? "last-placed" : "" }));
  });

  renderHand();

  // info
  $("#boneyardInfo").textContent = `🀫 المخزن: ${state.boneyard.length}`;
  $("#endsInfo").textContent = state.chain.length ? `الأطراف: ${leftEnd()} و ${rightEnd()}` : "ابدأ بأي حجر";
  $("#handLabel").textContent = state.mode === "bot" ? "يدك" : `يد ${currentPlayer().name}`;

  // controls
  const human = !currentPlayer().bot && !state.over;
  const playable = canPlay(currentPlayer().hand);
  $("#drawBtn").disabled = !human || playable || state.boneyard.length === 0;
  $("#passBtn").disabled = !human || playable || state.boneyard.length > 0;
}

function renderHand() {
  const hand = $("#hand");
  hand.replaceChildren();
  const p = currentPlayer();
  // In bot mode always show human (player 0). In friends, show the active player's hand.
  const showFor = state.mode === "bot" ? state.players[0] : p;
  const interactive = !showFor.bot && state.turn === state.players.indexOf(showFor) && !state.over;

  showFor.hand.forEach((tile, idx) => {
    const ends = validEnds(tile);
    const ok = state.chain.length === 0 ? interactive : ends.length > 0;
    const d = dominoEl(tile, {});
    d.classList.add(ok && interactive ? "playable" : "disabled");
    if (state.selected === idx) d.classList.add("selected");
    if (interactive && ok) {
      d.addEventListener("click", () => onHandClick(idx, tile));
    }
    hand.append(d);
  });
}

/* ---------- Human interaction ---------- */
function onHandClick(idx, tile) {
  if (state.busy || currentPlayer().bot) return;
  const ends = validEnds(tile);
  if (ends.length === 1) {
    commitMove(idx, ends[0]);
  } else {
    // toggle selection and show end zones
    state.selected = state.selected === idx ? null : idx;
    renderHand();
    showEndZones(state.selected === idx ? idx : null);
  }
}

function showEndZones(idx) {
  // remove existing
  $("#chain").querySelectorAll(".end-zone").forEach((z) => z.remove());
  if (idx === null) return;
  const chain = $("#chain");
  const leftZone = el("div", { class: "end-zone", onClick: () => commitMove(idx, "left") }, "يسار ←");
  const rightZone = el("div", { class: "end-zone", onClick: () => commitMove(idx, "right") }, "→ يمين");
  chain.prepend(leftZone);
  chain.append(rightZone);
}

function commitMove(idx, end) {
  if (state.busy) return;
  placeTile(currentPlayer(), idx, end);
  state.selected = null;
  afterMove();
}

/* ---------- Draw / pass ---------- */
function doDraw() {
  if (state.busy || currentPlayer().bot) return;
  if (!state.boneyard.length) return;
  currentPlayer().hand.push(state.boneyard.pop());
  render();
  if (!canPlay(currentPlayer().hand) && !state.boneyard.length) {
    toast("لا يمكنك اللعب — مرّر دورك");
  }
}
function doPass() {
  if (state.busy || currentPlayer().bot) return;
  registerPass(currentPlayer());
  nextTurn();
}

function registerPass(player) {
  if (state.chain.length) { player.lacks.add(leftEnd()); player.lacks.add(rightEnd()); }
  state.passes++;
}

/* ---------- Turn flow ---------- */
function afterMove() {
  render();
  if (currentPlayer().hand.length === 0) { finish(currentPlayer()); return; }
  nextTurn();
}

function nextTurn() {
  // blocked game? everyone passed in a row
  if (state.passes >= state.players.length) { finishBlocked(); return; }
  state.turn = (state.turn + 1) % state.players.length;
  state.selected = null;
  render();
  updateStatus();
  if (currentPlayer().bot && !state.over) {
    state.busy = true;
    setTimeout(botTurn, 850);
  }
}

/* ---------- Bot AI (5 difficulty levels) ---------- */
async function botTurn() {
  const bot = currentPlayer();
  // draw until can play (if boneyard available) — but weaker bots may pass early
  const maxDraw = state.difficulty <= 1 ? 0 : Infinity;
  let drawn = 0;
  while (!canPlay(bot.hand) && state.boneyard.length && drawn < maxDraw) {
    bot.hand.push(state.boneyard.pop());
    drawn++;
    render(); await sleep(220);
  }
  if (!canPlay(bot.hand)) {
    registerPass(bot);
    toast(`${bot.name} مرّر الدور`);
    await sleep(400);
    state.busy = false;
    nextTurn();
    return;
  }

  const move = chooseBotMove(bot);
  await sleep(300);
  placeTile(bot, move.idx, move.end);
  state.busy = false;
  afterMove();
}

function legalMoves(hand) {
  const moves = [];
  hand.forEach((tile, idx) => {
    validEnds(tile).forEach((end) => moves.push({ idx, end, tile }));
  });
  return moves;
}

function chooseBotMove(bot) {
  const moves = legalMoves(bot.hand);
  if (moves.length === 1) return moves[0];

  const lvl = state.difficulty;
  if (lvl === 1) return pick(moves); // random

  const opp = state.players[(state.players.indexOf(bot) + 1) % state.players.length];
  const scored = moves.map((m) => ({ m, s: scoreMove(m, bot, opp, lvl) }));
  scored.sort((a, b) => b.s - a.s);

  // blend randomness: lower levels sometimes pick a non-optimal move
  const randomness = { 2: 0.45, 3: 0.2, 4: 0.07, 5: 0 }[lvl] ?? 0;
  if (Math.random() < randomness) {
    const top = scored.slice(0, Math.max(2, Math.ceil(scored.length / 2)));
    return pick(top).m;
  }
  return scored[0].m;
}

function scoreMove(move, bot, opp, lvl) {
  const [a, b] = move.tile;
  let score = 0;

  // 1) Dump heavy tiles to reduce risk if blocked
  score += (a + b) * 1.2;

  // 2) Doubles are awkward — prefer getting rid of them, more so early
  if (a === b) score += 6;

  // simulate resulting ends
  const sim = simulateEnds(move);
  // 3) Flexibility: how many of MY remaining tiles still match the new ends
  const remaining = bot.hand.filter((_, i) => i !== move.idx);
  const myMatches = remaining.filter(([x, y]) => sim.includes(x) || sim.includes(y)).length;
  score += myMatches * 2.5;

  // 4) Block strategy (lvl 4-5): set ends to numbers opponent is known to lack
  if (lvl >= 4) {
    const lackHits = sim.filter((e) => opp.lacks.has(e)).length;
    score += lackHits * 7;
    // double-end (both ends same value) is strong for blocking
    if (sim[0] === sim[1]) score += 4;
  }

  // 5) Expert (lvl 5): estimate opponent's options on the new ends.
  if (lvl >= 5) {
    const seen = countSeen();
    let oppLikely = 0;
    sim.forEach((e) => { oppLikely += Math.max(0, remainingWithValue(e, seen)); });
    score -= oppLikely * 0.8; // fewer options for opponent is better
  }
  return score;
}

function simulateEnds(move) {
  if (!state.chain.length) return [move.tile[0], move.tile[1]];
  const L = leftEnd(), R = rightEnd();
  const [a, b] = move.tile;
  if (move.end === "right") {
    const newR = a === R ? b : a;
    return [L, newR];
  } else {
    const newL = b === L ? a : b;
    return [newL, R];
  }
}

// count how many tiles of each value are visible to the bot (chain + own hand)
function countSeen() {
  const seen = {};
  for (let v = 0; v <= 6; v++) seen[v] = 0;
  state.chain.forEach(([a, b]) => { seen[a]++; seen[b]++; });
  return seen;
}
function remainingWithValue(v, seen) {
  // 7 tiles contain value v in a double-six set (0..6 paired + the double counts twice)
  // total pips of value v across set = 8 occurrences (each value appears in 7 tiles, double twice)
  const total = 8;
  return Math.max(0, total - (seen[v] || 0));
}

/* ---------- Status / end ---------- */
function updateStatus() {
  const cur = currentPlayer();
  $("#status").replaceChildren(
    el("span", {}, "🁢 صِل الأحجار وكن أول من ينتهي"),
    el("span", { class: "chip" }, state.mode === "bot" ? `🤖 ${DIFFICULTY[state.difficulty].name}` : "👥 لاعبان"),
    el("span", { class: "spacer" }),
    el("span", {}, `الدور: ${cur.name}`)
  );
}

function handPips(p) { return p.hand.reduce((s, [a, b]) => s + a + b, 0); }

function finish(winner) {
  state.over = true;
  render();
  winModal({
    title: `${winner.name} فاز! 🎉`,
    sub: "تخلّص من كل أحجاره أولاً",
    emoji: "🏆",
    onAgain: () => location.reload(),
  });
}

function finishBlocked() {
  state.over = true;
  render();
  const scores = state.players.map((p) => ({ p, pips: handPips(p) }));
  scores.sort((a, b) => a.pips - b.pips);
  const winner = scores[0];
  const tie = scores[0].pips === scores[1].pips;
  winModal({
    title: tie ? "تعادل! 🤝" : `${winner.p.name} فاز! 🎉`,
    sub: `اللعبة مغلقة — أقل مجموع نقاط يفوز (${scores.map((s) => `${s.p.name}: ${s.pips}`).join(" · ")})`,
    emoji: tie ? "🤝" : "🏆",
    onAgain: () => location.reload(),
  });
}

/* ---------- Wire up ---------- */
$("#drawBtn").addEventListener("click", doDraw);
$("#passBtn").addEventListener("click", doPass);
$("#newBtn").addEventListener("click", () => location.reload());

start();
