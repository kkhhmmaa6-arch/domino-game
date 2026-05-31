import { $, el, sleep, toast, gameHeader, setupDialog, winModal, DIFFICULTY } from "../../js/common.js";
import { initialState, applyMove, gameStatus, inCheck, findKing, chooseMove, sqName } from "./engine.js";

const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const TYPE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };

let G = null; // { gs, mode, level, humanColor, sel, status, lastMove, history, busy, over }

async function start() {
  $("#header").replaceChildren(gameHeader({ title: "الشطرنج", emoji: "♟️" }));

  const cfg = await setupDialog({
    title: "الشطرنج",
    emoji: "♟️",
    modes: [
      { id: "bot", label: "ضد البوت 🤖" },
      { id: "friends", label: "لاعبان 👥" },
    ],
  });

  const gs = initialState();
  G = {
    gs,
    mode: cfg.mode,
    level: cfg.difficulty,
    humanColor: "w",
    sel: null,
    selMoves: [],
    lastMove: null,
    history: [],
    stack: [],
    busy: false,
    over: false,
  };
  G.status = gameStatus(gs);
  buildBoard();
  render();
  // if it were bot's turn first (not in this config) handle; human is white
}

/* ---------- Board build ---------- */
function buildBoard() {
  const board = $("#board");
  board.dir = "ltr";
  board.innerHTML = "";
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const light = (r + c) % 2 === 0;
      const sq = el("div", { class: `sq ${light ? "light" : "dark"}`, "data-r": r, "data-c": c,
        onClick: () => onSquare(r, c) });
      if (r === 7) sq.append(el("span", { class: "coord file" }, "abcdefgh"[c]));
      if (c === 0) sq.append(el("span", { class: "coord rank" }, String(8 - r)));
      board.append(sq);
    }
  }
}

const sqAt = (r, c) => $(`.sq[data-r="${r}"][data-c="${c}"]`);

/* ---------- Render ---------- */
function render() {
  const b = G.gs.board;
  // reset squares
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const sq = sqAt(r, c);
    sq.classList.remove("sel", "last", "check", "movable", "capture-hint");
    // remove piece / dots
    sq.querySelectorAll(".piece, .hint-dot").forEach((n) => n.remove());
    const p = b[r][c];
    if (p) sq.append(el("span", { class: `piece ${p[0]}` }, GLYPH[p[1]]));
  }
  // last move
  if (G.lastMove) {
    sqAt(G.lastMove.from[0], G.lastMove.from[1]).classList.add("last");
    sqAt(G.lastMove.to[0], G.lastMove.to[1]).classList.add("last");
  }
  // check indicator
  if (inCheck(b, G.gs.turn)) {
    const k = findKing(b, G.gs.turn);
    if (k) sqAt(k[0], k[1]).classList.add("check");
  }
  // selection + hints
  if (G.sel) {
    sqAt(G.sel[0], G.sel[1]).classList.add("sel");
    for (const m of G.selMoves) {
      const sq = sqAt(m.to[0], m.to[1]);
      if (m.captured) sq.classList.add("capture-hint");
      else sq.append(el("div", { class: "hint-dot" }));
    }
  }
  // mark human-movable pieces when it's their turn
  if (canHumanMove()) {
    for (const m of G.status.moves) sqAt(m.from[0], m.from[1]).classList.add("movable");
  }

  renderCaptured();
  renderTurn();
  renderMoves();
}

function canHumanMove() {
  if (G.over || G.busy) return false;
  if (G.mode === "friends") return true;
  return G.gs.turn === G.humanColor;
}

function renderTurn() {
  const turn = G.gs.turn;
  const nameW = G.mode === "bot" ? "أنت" : "الأبيض";
  const nameB = G.mode === "bot" ? "البوت 🤖" : "الأسود";
  const label = turn === "w" ? nameW : nameB;
  $("#turnCard").replaceChildren(
    el("span", { class: "dot", style: { background: turn === "w" ? "#fff" : "#20253c" } }),
    `دور ${label}`
  );
}

function renderCaptured() {
  // count missing pieces vs full set
  const full = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const live = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const row of G.gs.board) for (const p of row) if (p && p[1] !== "k") live[p[0]][p[1]]++;

  const capturedBy = (color) => {
    // pieces of `enemy` that are gone
    const en = color === "w" ? "b" : "w";
    const out = [];
    for (const t of ["q", "r", "b", "n", "p"]) {
      const gone = full[t] - live[en][t];
      for (let i = 0; i < gone; i++) out.push(t);
    }
    return out;
  };
  const score = (color) => {
    let s = 0;
    for (const row of G.gs.board) for (const p of row) if (p && p[0] === color && p[1] !== "k") s += TYPE_VAL[p[1]];
    return s;
  };
  const adv = score("w") - score("b");

  // top tray = black's captures (pieces white lost) ; bottom = white's captures
  const top = $("#capTop"), bot = $("#capBottom");
  top.replaceChildren(el("span", { class: "lbl" }, G.mode === "bot" ? "البوت أسر:" : "الأسود أسر:"),
    ...capturedBy("b").map((t) => el("span", { class: "cp w" }, GLYPH[t])),
    adv < 0 ? el("span", { class: "adv" }, `+${-adv}`) : "");
  bot.replaceChildren(el("span", { class: "lbl" }, G.mode === "bot" ? "أنت أسرت:" : "الأبيض أسر:"),
    ...capturedBy("w").map((t) => el("span", { class: "cp b" }, GLYPH[t])),
    adv > 0 ? el("span", { class: "adv" }, `+${adv}`) : "");
}

function renderMoves() {
  const list = $("#moveList");
  list.replaceChildren();
  for (let i = 0; i < G.history.length; i += 2) {
    list.append(el("span", { class: "mv-num" }, `${i / 2 + 1}.`));
    list.append(el("span", { class: "mv" + (i === G.history.length - 1 ? " cur" : "") }, G.history[i]));
    list.append(G.history[i + 1] ? el("span", { class: "mv" + (i + 1 === G.history.length - 1 ? " cur" : "") }, G.history[i + 1]) : el("span", {}));
  }
  list.scrollTop = list.scrollHeight;
}

/* ---------- Interaction ---------- */
function onSquare(r, c) {
  if (!canHumanMove()) return;
  const b = G.gs.board;
  const p = b[r][c];

  // clicking a destination?
  if (G.sel) {
    const candidates = G.selMoves.filter((m) => m.to[0] === r && m.to[1] === c);
    if (candidates.length) {
      if (candidates.length > 1 && candidates[0].promotion) {
        askPromotion(candidates);
      } else {
        commit(candidates[0]);
      }
      return;
    }
  }
  // select own piece
  if (p && p[0] === G.gs.turn) {
    G.sel = [r, c];
    G.selMoves = G.status.moves.filter((m) => m.from[0] === r && m.from[1] === c);
    render();
  } else {
    G.sel = null; G.selMoves = [];
    render();
  }
}

function askPromotion(candidates) {
  const overlay = $("#promo");
  const choices = $("#promoChoices");
  const color = G.gs.turn;
  choices.replaceChildren(
    ...["q", "r", "b", "n"].map((t) =>
      el("button", { class: `piece ${color}`, onClick: () => {
        overlay.classList.add("hidden");
        commit(candidates.find((m) => m.promotion === t));
      } }, el("span", { class: `piece ${color}` }, GLYPH[t]))
    )
  );
  overlay.classList.remove("hidden");
}

function moveToSAN(move, statusBefore, gsAfter) {
  // simple algebraic notation
  if (move.castle === "K") return "O-O";
  if (move.castle === "Q") return "O-O-O";
  const t = move.piece[1];
  const pieceLetter = t === "p" ? "" : t.toUpperCase().replace("N", "N");
  const cap = move.captured ? "x" : "";
  const dest = sqName(move.to[0], move.to[1]);
  let from = "";
  if (t === "p" && move.captured) from = "abcdefgh"[move.from[1]];
  const promo = move.promotion ? "=" + move.promotion.toUpperCase() : "";
  let san = (t === "p" ? from + cap : pieceLetter + cap) + dest + promo;
  // check / mate suffix
  const st = gameStatus(gsAfter);
  if (st.over && st.result === "checkmate") san += "#";
  else if (inCheck(gsAfter.board, gsAfter.turn)) san += "+";
  return san;
}

async function commit(move) {
  if (G.busy) return;
  G.busy = true;
  G.sel = null; G.selMoves = [];
  G.stack.push({ gs: G.gs, lastMove: G.lastMove, history: [...G.history] });

  const after = applyMove(G.gs, move);
  const san = moveToSAN(move, G.status, after);
  G.history.push(san);
  G.gs = after;
  G.lastMove = move;
  G.status = gameStatus(G.gs);
  render();
  await sleep(120);

  if (checkEnd()) return;

  G.busy = false;
  // bot reply?
  if (G.mode === "bot" && G.gs.turn !== G.humanColor) {
    botMove();
  }
}

async function botMove() {
  G.busy = true;
  $("#thinking").textContent = "البوت يفكّر… 🤔";
  await sleep(60); // let UI paint
  // run search (sync). Wrap in timeout to avoid blocking paint.
  const move = await new Promise((resolve) => setTimeout(() => resolve(chooseMove(G.gs, G.level)), 20));
  $("#thinking").textContent = "";
  if (!move) { checkEnd(); return; }

  const after = applyMove(G.gs, move);
  const san = moveToSAN(move, G.status, after);
  G.history.push(san);
  G.gs = after;
  G.lastMove = move;
  G.status = gameStatus(G.gs);
  render();
  await sleep(120);
  if (checkEnd()) return;
  G.busy = false;
}

function checkEnd() {
  if (!G.status.over) {
    if (inCheck(G.gs.board, G.gs.turn)) toast("كش! ⚠️");
    return false;
  }
  G.over = true;
  G.busy = true;
  let title, sub, emoji = "🏆";
  if (G.status.result === "checkmate") {
    const winner = G.status.winner; // 'w' or 'b'
    if (G.mode === "bot") {
      const youWon = winner === G.humanColor;
      title = youWon ? "كش ملك — فزت! 🎉" : "كش ملك — خسرت 😔";
      sub = youWon ? "أحسنت اللعب!" : "حاول مستوى أسهل أو خطة جديدة";
      emoji = youWon ? "🏆" : "🤖";
    } else {
      title = `كش ملك! فاز ${winner === "w" ? "الأبيض" : "الأسود"} 🎉`;
      sub = "نهاية حاسمة";
    }
  } else {
    title = "تعادل (بات) 🤝";
    sub = "لا توجد نقلات قانونية والملك ليس تحت كش";
    emoji = "🤝";
  }
  render();
  winModal({ title, sub, emoji, onAgain: () => location.reload() });
  return true;
}

/* ---------- Undo ---------- */
function undo() {
  if (G.busy || G.over) return;
  // in bot mode, undo a full pair (human + bot) so it's human's turn again
  const steps = (G.mode === "bot") ? 2 : 1;
  for (let i = 0; i < steps && G.stack.length; i++) {
    const prev = G.stack.pop();
    G.gs = prev.gs; G.lastMove = prev.lastMove; G.history = prev.history;
  }
  G.sel = null; G.selMoves = [];
  G.status = gameStatus(G.gs);
  render();
}

$("#undoBtn").addEventListener("click", undo);
$("#newBtn").addEventListener("click", () => location.reload());

start();
