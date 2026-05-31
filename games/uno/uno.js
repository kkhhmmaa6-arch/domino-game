import { $, $$, el, sleep, rand, pick, shuffle, toast, gameHeader, setupDialog, winModal, DIFFICULTY } from "../../js/common.js";

/* ---------- Deck ---------- */
const COLORS = ["red", "yellow", "green", "blue"];
const COLOR_AR = { red: "أحمر", yellow: "أصفر", green: "أخضر", blue: "أزرق" };
const GLYPH = { skip: "🚫", reverse: "🔄", draw2: "+2", wild: "🎨", wild4: "+4" };

function buildDeck() {
  const deck = [];
  for (const c of COLORS) {
    deck.push({ color: c, value: "0" });
    for (let n = 1; n <= 9; n++) { deck.push({ color: c, value: String(n) }); deck.push({ color: c, value: String(n) }); }
    for (const a of ["skip", "reverse", "draw2"]) { deck.push({ color: c, value: a }); deck.push({ color: c, value: a }); }
  }
  for (let i = 0; i < 4; i++) { deck.push({ color: "wild", value: "wild" }); deck.push({ color: "wild", value: "wild4" }); }
  return shuffle(deck);
}

let state = null;

/* ---------- Card rendering ---------- */
function cardLabel(card) {
  if (card.value === "wild") return "WILD";
  if (card.value === "wild4") return "+4";
  if (GLYPH[card.value]) return GLYPH[card.value];
  return card.value;
}
function cardEl(card, { cls = "" } = {}) {
  const colorClass = card.color === "wild" ? "wild" : card.color;
  const c = el("div", { class: `uno-card ${colorClass} ${cls}` });
  const lbl = cardLabel(card);
  c.append(el("span", { class: "corner tl" }, lbl));
  c.append(el("div", { class: "pill" }, lbl));
  c.append(el("span", { class: "corner br" }, lbl));
  return c;
}

/* ---------- Setup ---------- */
async function start() {
  $("#header").replaceChildren(gameHeader({ title: "أونو", emoji: "🎴" }));

  const cfg = await setupDialog({
    title: "أونو",
    emoji: "🎴",
    playerOptions: [2, 3, 4],
    defaultPlayers: 3,
  });

  const deck = buildDeck();
  const players = [];
  for (let i = 0; i < cfg.players; i++) {
    const bot = cfg.mode === "bot" && i > 0;
    players.push({
      name: bot ? `بوت ${i}` : (cfg.mode === "friends" ? `لاعب ${i + 1}` : "أنت"),
      bot, hand: deck.splice(0, 7), calledUno: false,
    });
  }
  // first non-wild colored card
  let first;
  do { first = deck.pop(); if (first.color === "wild") deck.unshift(first); } while (first.color === "wild");

  state = {
    players, deck, discard: [first], activeColor: first.color,
    dir: 1, turn: 0, difficulty: cfg.difficulty, mode: cfg.mode,
    busy: false, over: false,
  };

  render();
  updateStatus();
  await beginTurn();
}

const cur = () => state.players[state.turn];
const top = () => state.discard[state.discard.length - 1];
const n = () => state.players.length;
const nextIndex = (from, steps = 1) => ((from + state.dir * steps) % n() + n() * 2) % n();
const perspective = () => state.mode === "bot" ? 0 : state.turn;

/* ---------- Validity ---------- */
function playable(card) {
  if (card.color === "wild") return true;
  return card.color === state.activeColor || card.value === top().value;
}

/* ---------- Drawing ---------- */
function drawCards(count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    if (!state.deck.length) {
      const keep = state.discard.pop();
      state.deck = shuffle(state.discard);
      state.discard = [keep];
      if (!state.deck.length) break;
    }
    out.push(state.deck.pop());
  }
  return out;
}

/* ---------- Rendering ---------- */
function render() {
  // opponents (everyone except perspective)
  const oppWrap = $("#opponents");
  oppWrap.replaceChildren();
  state.players.forEach((p, i) => {
    if (i === perspective()) return;
    const mini = el("div", { class: "mini-cards" });
    for (let k = 0; k < Math.min(p.hand.length, 7); k++) mini.append(el("div", { class: "mini" }));
    oppWrap.append(
      el("div", { class: "opp" + (i === state.turn ? " active" : "") + (p.hand.length === 1 && p.calledUno ? " said-uno" : "") },
        el("div", { class: "opp-name" }, `${p.name}${p.bot ? " 🤖" : ""}`),
        mini,
        el("div", { class: "count-badge" }, `${p.hand.length} بطاقة`)
      )
    );
  });

  // discard + color
  const dz = $("#discard");
  dz.replaceChildren(cardEl(top(), { cls: "" }));
  $("#colorLabel").textContent = "اللون: " + (COLOR_AR[state.activeColor] || "—");
  $("#colorLabel").style.color = colorHex(state.activeColor);

  // direction
  $("#dirIndicator").classList.toggle("reverse", state.dir === -1);

  // deck
  const deckEl = $("#deck");
  const canAct = !cur().bot && state.turn === perspective() && !state.busy && !state.over;
  deckEl.classList.toggle("disabled", !canAct);

  renderHand();

  // uno button
  const me = state.players[perspective()];
  $("#unoBtn").disabled = !(state.turn === perspective() && !me.bot && me.hand.length === 2 && !state.busy);
  $("#handLabel").textContent = state.mode === "bot" ? "يدك" : `يد ${state.players[perspective()].name}`;
}

function colorHex(c) { return { red: "#ff5d73", yellow: "#ffd166", green: "#29d398", blue: "#4d96ff" }[c] || "#fff"; }

function renderHand() {
  const hand = $("#hand");
  hand.replaceChildren();
  const me = state.players[perspective()];
  const interactive = state.turn === perspective() && !me.bot && !state.busy && !state.over;
  me.hand.forEach((card, idx) => {
    const ok = playable(card);
    const c = cardEl(card, { cls: interactive ? (ok ? "playable" : "unplayable") : "" });
    if (interactive && ok) c.addEventListener("click", () => humanPlay(idx));
    hand.append(c);
  });
}

/* ---------- Turn flow ---------- */
async function beginTurn() {
  if (state.over) return;
  const p = cur();
  // friends-mode privacy hand-off between humans
  if (state.mode === "friends" && !p.bot) {
    await passScreen(p);
  }
  render();
  updateStatus();
  if (p.bot) { state.busy = true; await sleep(800); botTurn(); }
}

function passScreen(player) {
  return new Promise((resolve) => {
    const ov = el("div", { class: "overlay" },
      el("div", { class: "dialog center" },
        el("h2", {}, `دور ${player.name}`),
        el("p", { class: "sub" }, "مرّر الجهاز للاعب التالي ثم اكشف بطاقاتك"),
        el("button", { class: "btn primary", onClick: () => { ov.remove(); resolve(); } }, "اكشف بطاقاتي 👀")
      )
    );
    document.body.append(ov);
  });
}

async function humanPlay(idx) {
  if (state.busy) return;
  const p = cur();
  const card = p.hand[idx];
  if (!playable(card)) return;
  let chosen = null;
  if (card.color === "wild") {
    chosen = await pickColor();
  }
  await playCard(state.turn, idx, chosen);
}

function pickColor() {
  return new Promise((resolve) => {
    const picker = $("#colorPicker");
    picker.classList.remove("hidden");
    const handler = (e) => {
      const btn = e.target.closest(".color-choice");
      if (!btn) return;
      picker.classList.add("hidden");
      $$(".color-choice", picker).forEach((b) => b.removeEventListener("click", handler));
      resolve(btn.dataset.c);
    };
    $$(".color-choice", picker).forEach((b) => b.addEventListener("click", handler));
  });
}

async function playCard(playerIdx, cardIdx, chosenColor) {
  state.busy = true;
  const player = state.players[playerIdx];
  const card = player.hand.splice(cardIdx, 1)[0];
  state.discard.push(card);

  // animate
  render();
  await sleep(220);

  // UNO enforcement when going to 1 card
  if (player.hand.length === 1) {
    if (player.bot) player.calledUno = Math.random() < unoReliability();
    if (!player.calledUno) {
      const pen = drawCards(2);
      player.hand.push(...pen);
      toast(`${player.name} نسي أن يقول أونو! +2 🔻`);
    } else {
      toast(`${player.name}: أونو! 🔥`);
    }
  }
  player.calledUno = false;

  if (player.hand.length === 0) { finish(player); return; }

  // resolve effect & advance
  let skip = false, drawAmt = 0;
  switch (card.value) {
    case "skip": skip = true; state.activeColor = card.color; break;
    case "reverse": state.dir *= -1; if (n() === 2) skip = true; state.activeColor = card.color; break;
    case "draw2": drawAmt = 2; skip = true; state.activeColor = card.color; break;
    case "wild": state.activeColor = chosenColor || botChooseColor(player); break;
    case "wild4": drawAmt = 4; skip = true; state.activeColor = chosenColor || botChooseColor(player); break;
    default: state.activeColor = card.color;
  }

  const victim = nextIndex(state.turn, 1);
  if (drawAmt > 0) {
    const cards = drawCards(drawAmt);
    state.players[victim].hand.push(...cards);
    toast(`${state.players[victim].name} يسحب ${drawAmt} 📥`);
  }
  state.turn = skip ? nextIndex(state.turn, 2) : nextIndex(state.turn, 1);

  state.busy = false;
  render();
  await sleep(250);
  await beginTurn();
}

/* ---------- Human draw ---------- */
$("#deck").addEventListener("click", async () => {
  if (cur().bot || state.busy || state.turn !== perspective() || state.over) return;
  state.busy = true;
  const [c] = drawCards(1);
  if (!c) { state.busy = false; return; }
  cur().hand.push(c);
  render();
  await sleep(280);
  if (playable(c)) {
    toast("سحبت بطاقة قابلة للعب — يمكنك لعبها أو تمرير الدور");
    state.busy = false;
    render();
    // add a temporary "pass" affordance
    showSkipDraw();
  } else {
    toast("لا توجد بطاقة مناسبة — انتقل الدور");
    state.busy = false;
    state.turn = nextIndex(state.turn, 1);
    await beginTurn();
  }
});

function showSkipDraw() {
  // allow ending turn after drawing
  const lbl = $("#handLabel");
  let btn = $("#passDrawBtn");
  if (!btn) {
    btn = el("button", { id: "passDrawBtn", class: "btn ghost sm", style: { marginInlineStart: "10px" } }, "تمرير ⏭");
    lbl.after(btn);
  }
  btn.onclick = async () => {
    btn.remove();
    state.turn = nextIndex(state.turn, 1);
    await beginTurn();
  };
}

/* ---------- UNO button ---------- */
$("#unoBtn").addEventListener("click", () => {
  const me = state.players[perspective()];
  if (state.turn === perspective() && me.hand.length === 2) {
    me.calledUno = true;
    toast("استعداد لقول أونو! 🔥");
  }
});

/* ---------- Bot AI ---------- */
function unoReliability() { return [0.1, 0.35, 0.6, 0.85, 0.98][state.difficulty - 1]; }

async function botTurn() {
  const bot = cur();
  await sleep(400);
  const choices = bot.hand.map((c, i) => ({ c, i })).filter(({ c }) => playable(c));

  if (!choices.length) {
    // draw one
    const [d] = drawCards(1);
    if (d) { bot.hand.push(d); render(); await sleep(450); }
    if (d && playable(d)) {
      await playCard(state.turn, bot.hand.length - 1, d.color === "wild" ? botChooseColor(bot) : null);
    } else {
      state.turn = nextIndex(state.turn, 1);
      state.busy = false;
      await beginTurn();
    }
    return;
  }

  // pre-call UNO if going to 1 card
  if (bot.hand.length === 2) bot.calledUno = Math.random() < unoReliability();

  const choice = chooseBotCard(bot, choices);
  const color = choice.c.color === "wild" ? botChooseColor(bot) : null;
  await playCard(state.turn, choice.i, color);
}

function chooseBotCard(bot, choices) {
  const lvl = state.difficulty;
  if (lvl === 1) return pick(choices);

  const nextP = state.players[nextIndex(state.turn, 1)];
  const nextLow = nextP.hand.length <= 2;

  const scored = choices.map((ch) => {
    const card = ch.c;
    let s = 0;
    // dump high-value number cards
    if (/^\d$/.test(card.value)) s += Number(card.value) * 0.4;
    // keep wilds for later (penalize using them unless useful)
    if (card.value === "wild") s -= lvl >= 3 ? 8 : 2;
    if (card.value === "wild4") s -= lvl >= 3 ? 6 : 1;
    // action cards: good, extra good when next player is low on cards
    if (["skip", "reverse", "draw2", "wild4"].includes(card.value)) {
      s += 4;
      if (nextLow && lvl >= 3) s += 12;
    }
    // prefer playing a color we hold a lot of (keeps options open)
    if (card.color !== "wild" && lvl >= 3) {
      const same = bot.hand.filter((h) => h.color === card.color).length;
      s += same * 1.2;
    }
    // lvl5: if next player low, strongly prefer attack cards & wild4
    if (lvl >= 5 && nextLow && ["draw2", "wild4", "skip"].includes(card.value)) s += 10;
    return { ch, s };
  });
  scored.sort((a, b) => b.s - a.s);

  const randomness = { 2: 0.5, 3: 0.22, 4: 0.08, 5: 0 }[lvl] ?? 0;
  if (Math.random() < randomness) return pick(scored.slice(0, Math.ceil(scored.length / 2))).ch;
  return scored[0].ch;
}

function botChooseColor(bot) {
  // pick the color the bot holds most (excluding wilds)
  const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
  bot.hand.forEach((c) => { if (counts[c.color] !== undefined) counts[c.color]++; });
  let best = "red", bestN = -1;
  for (const c of COLORS) if (counts[c] > bestN) { bestN = counts[c]; best = c; }
  if (state.difficulty <= 1 || bestN === 0) return pick(COLORS);
  return best;
}

/* ---------- Status / end ---------- */
function updateStatus() {
  $("#status").replaceChildren(
    el("span", {}, "🎴 طابق اللون أو الرقم وتخلّص من بطاقاتك"),
    el("span", { class: "chip" }, state.mode === "bot" ? `🤖 ${DIFFICULTY[state.difficulty].name}` : "👥 أصدقاء"),
    el("span", { class: "spacer" }),
    el("span", {}, `الدور: ${cur().name}`)
  );
}

function finish(winner) {
  state.over = true;
  state.busy = true;
  render();
  winModal({
    title: `${winner.name} فاز! 🎉`,
    sub: "تخلّص من كل بطاقاته أولاً",
    emoji: "🏆",
    onAgain: () => location.reload(),
  });
}

$("#newBtn").addEventListener("click", () => location.reload());

start();
