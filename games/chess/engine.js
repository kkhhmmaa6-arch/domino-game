/* ============================================================
   Chess engine: board, move generation, legality, search.
   Board: 8x8 array of strings. row 0 = rank 8 (top), row 7 = rank 1.
   Piece encoding: color('w'|'b') + type('p','n','b','r','q','k').  null = empty.
   ============================================================ */

export const START = [
  ["br","bn","bb","bq","bk","bb","bn","br"],
  ["bp","bp","bp","bp","bp","bp","bp","bp"],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  ["wp","wp","wp","wp","wp","wp","wp","wp"],
  ["wr","wn","wb","wq","wk","wb","wn","wr"],
];

export const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const colorOf = (p) => p ? p[0] : null;
const typeOf = (p) => p ? p[1] : null;
const enemy = (c) => (c === "w" ? "b" : "w");

export function cloneState(s) {
  return {
    board: s.board.map((row) => row.slice()),
    turn: s.turn,
    castling: { ...s.castling },
    ep: s.ep ? [...s.ep] : null,
  };
}

export function initialState() {
  return {
    board: START.map((r) => r.slice()),
    turn: "w",
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    ep: null,
  };
}

/* ---------- Attack detection ---------- */
export function isAttacked(board, r, c, by) {
  // pawns
  const dir = by === "w" ? 1 : -1; // a 'by' pawn sits at r+dir relative? compute attackers
  // white pawns attack upward (toward row-1); so a white pawn attacking (r,c) sits at (r+1, c±1)
  const pr = by === "w" ? r + 1 : r - 1;
  for (const pc of [c - 1, c + 1]) {
    if (inside(pr, pc) && board[pr][pc] === by + "p") return true;
  }
  // knights
  const KN = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  for (const [dr, dc] of KN) {
    const nr = r + dr, nc = c + dc;
    if (inside(nr, nc) && board[nr][nc] === by + "n") return true;
  }
  // king
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const nr = r + dr, nc = c + dc;
    if (inside(nr, nc) && board[nr][nc] === by + "k") return true;
  }
  // sliding: bishops/queens (diagonals), rooks/queens (orthogonals)
  const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
  const orth = [[-1,0],[1,0],[0,-1],[0,1]];
  for (const [dr, dc] of diag) {
    let nr = r + dr, nc = c + dc;
    while (inside(nr, nc)) {
      const p = board[nr][nc];
      if (p) { if (colorOf(p) === by && (typeOf(p) === "b" || typeOf(p) === "q")) return true; break; }
      nr += dr; nc += dc;
    }
  }
  for (const [dr, dc] of orth) {
    let nr = r + dr, nc = c + dc;
    while (inside(nr, nc)) {
      const p = board[nr][nc];
      if (p) { if (colorOf(p) === by && (typeOf(p) === "r" || typeOf(p) === "q")) return true; break; }
      nr += dr; nc += dc;
    }
  }
  return false;
}

export function findKing(board, color) {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (board[r][c] === color + "k") return [r, c];
  return null;
}

export function inCheck(board, color) {
  const k = findKing(board, color);
  return k ? isAttacked(board, k[0], k[1], enemy(color)) : false;
}

/* ---------- Pseudo-legal move generation ---------- */
function pushMove(moves, m) { moves.push(m); }

export function genPseudo(state) {
  const { board, turn, castling, ep } = state;
  const moves = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || colorOf(p) !== turn) continue;
      const t = typeOf(p);
      if (t === "p") genPawn(board, r, c, turn, ep, moves);
      else if (t === "n") genStep(board, r, c, turn, [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]], moves);
      else if (t === "k") genKing(board, r, c, turn, castling, moves);
      else if (t === "b") genSlide(board, r, c, turn, [[-1,-1],[-1,1],[1,-1],[1,1]], moves);
      else if (t === "r") genSlide(board, r, c, turn, [[-1,0],[1,0],[0,-1],[0,1]], moves);
      else if (t === "q") genSlide(board, r, c, turn, [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]], moves);
    }
  }
  return moves;
}

function genPawn(board, r, c, color, ep, moves) {
  const dir = color === "w" ? -1 : 1;
  const startRow = color === "w" ? 6 : 1;
  const promoRow = color === "w" ? 0 : 7;
  const one = r + dir;
  // forward
  if (inside(one, c) && !board[one][c]) {
    addPawnMove(moves, r, c, one, c, color, promoRow, null);
    const two = r + 2 * dir;
    if (r === startRow && !board[two][c]) {
      pushMove(moves, { from: [r, c], to: [two, c], piece: color + "p", captured: null, dbl: true });
    }
  }
  // captures
  for (const dc of [-1, 1]) {
    const nc = c + dc;
    if (!inside(one, nc)) continue;
    const target = board[one][nc];
    if (target && colorOf(target) === enemy(color)) {
      addPawnMove(moves, r, c, one, nc, color, promoRow, target);
    } else if (ep && ep[0] === one && ep[1] === nc) {
      pushMove(moves, { from: [r, c], to: [one, nc], piece: color + "p", captured: enemy(color) + "p", enpassant: true });
    }
  }
}
function addPawnMove(moves, r, c, nr, nc, color, promoRow, captured) {
  if (nr === promoRow) {
    for (const pr of ["q", "r", "b", "n"]) {
      pushMove(moves, { from: [r, c], to: [nr, nc], piece: color + "p", captured, promotion: pr });
    }
  } else {
    pushMove(moves, { from: [r, c], to: [nr, nc], piece: color + "p", captured });
  }
}

function genStep(board, r, c, color, deltas, moves) {
  for (const [dr, dc] of deltas) {
    const nr = r + dr, nc = c + dc;
    if (!inside(nr, nc)) continue;
    const target = board[nr][nc];
    if (!target || colorOf(target) === enemy(color)) {
      pushMove(moves, { from: [r, c], to: [nr, nc], piece: board[r][c], captured: target });
    }
  }
}
function genSlide(board, r, c, color, deltas, moves) {
  for (const [dr, dc] of deltas) {
    let nr = r + dr, nc = c + dc;
    while (inside(nr, nc)) {
      const target = board[nr][nc];
      if (!target) {
        pushMove(moves, { from: [r, c], to: [nr, nc], piece: board[r][c], captured: null });
      } else {
        if (colorOf(target) === enemy(color)) pushMove(moves, { from: [r, c], to: [nr, nc], piece: board[r][c], captured: target });
        break;
      }
      nr += dr; nc += dc;
    }
  }
}

function genKing(board, r, c, color, castling, moves) {
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const nr = r + dr, nc = c + dc;
    if (!inside(nr, nc)) continue;
    const target = board[nr][nc];
    if (!target || colorOf(target) === enemy(color)) {
      pushMove(moves, { from: [r, c], to: [nr, nc], piece: color + "k", captured: target });
    }
  }
  // castling
  const row = color === "w" ? 7 : 0;
  if (r === row && c === 4) {
    const en = enemy(color);
    const kSide = color === "w" ? castling.wK : castling.bK;
    const qSide = color === "w" ? castling.wQ : castling.bQ;
    if (kSide && !board[row][5] && !board[row][6] && board[row][7] === color + "r" &&
        !isAttacked(board, row, 4, en) && !isAttacked(board, row, 5, en) && !isAttacked(board, row, 6, en)) {
      pushMove(moves, { from: [row, 4], to: [row, 6], piece: color + "k", captured: null, castle: "K" });
    }
    if (qSide && !board[row][3] && !board[row][2] && !board[row][1] && board[row][0] === color + "r" &&
        !isAttacked(board, row, 4, en) && !isAttacked(board, row, 3, en) && !isAttacked(board, row, 2, en)) {
      pushMove(moves, { from: [row, 4], to: [row, 2], piece: color + "k", captured: null, castle: "Q" });
    }
  }
}

/* ---------- Apply a move (returns new state) ---------- */
export function applyMove(state, m) {
  const s = cloneState(state);
  const b = s.board;
  const color = s.turn;
  const [fr, fc] = m.from, [tr, tc] = m.to;

  b[fr][fc] = null;
  // en passant: remove captured pawn
  if (m.enpassant) b[fr][tc] = null;
  // place piece (promotion?)
  b[tr][tc] = m.promotion ? color + m.promotion : m.piece;

  // castle: move the rook
  if (m.castle === "K") { b[tr][5] = color + "r"; b[tr][7] = null; }
  if (m.castle === "Q") { b[tr][3] = color + "r"; b[tr][0] = null; }

  // update castling rights
  if (m.piece === color + "k") {
    if (color === "w") { s.castling.wK = false; s.castling.wQ = false; }
    else { s.castling.bK = false; s.castling.bQ = false; }
  }
  // rook moved or captured
  const touch = (r, c) => {
    if (r === 7 && c === 0) s.castling.wQ = false;
    if (r === 7 && c === 7) s.castling.wK = false;
    if (r === 0 && c === 0) s.castling.bQ = false;
    if (r === 0 && c === 7) s.castling.bK = false;
  };
  touch(fr, fc); touch(tr, tc);

  // set en passant target
  s.ep = m.dbl ? [(fr + tr) / 2, fc] : null;

  s.turn = enemy(color);
  return s;
}

/* ---------- Legal moves ---------- */
export function legalMoves(state) {
  const pseudo = genPseudo(state);
  const color = state.turn;
  const out = [];
  for (const m of pseudo) {
    const ns = applyMove(state, m);
    if (!inCheck(ns.board, color)) out.push(m);
  }
  return out;
}

export function gameStatus(state) {
  const moves = legalMoves(state);
  if (moves.length > 0) return { over: false, moves };
  if (inCheck(state.board, state.turn)) return { over: true, result: "checkmate", winner: enemy(state.turn), moves };
  return { over: true, result: "stalemate", winner: null, moves };
}

/* ---------- Evaluation ---------- */
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

// Piece-square tables (from white's perspective, row0 = rank8)
const PST = {
  p: [
    [0,0,0,0,0,0,0,0],
    [50,50,50,50,50,50,50,50],
    [10,10,20,30,30,20,10,10],
    [5,5,10,25,25,10,5,5],
    [0,0,0,20,20,0,0,0],
    [5,-5,-10,0,0,-10,-5,5],
    [5,10,10,-20,-20,10,10,5],
    [0,0,0,0,0,0,0,0],
  ],
  n: [
    [-50,-40,-30,-30,-30,-30,-40,-50],
    [-40,-20,0,0,0,0,-20,-40],
    [-30,0,10,15,15,10,0,-30],
    [-30,5,15,20,20,15,5,-30],
    [-30,0,15,20,20,15,0,-30],
    [-30,5,10,15,15,10,5,-30],
    [-40,-20,0,5,5,0,-20,-40],
    [-50,-40,-30,-30,-30,-30,-40,-50],
  ],
  b: [
    [-20,-10,-10,-10,-10,-10,-10,-20],
    [-10,0,0,0,0,0,0,-10],
    [-10,0,5,10,10,5,0,-10],
    [-10,5,5,10,10,5,5,-10],
    [-10,0,10,10,10,10,0,-10],
    [-10,10,10,10,10,10,10,-10],
    [-10,5,0,0,0,0,5,-10],
    [-20,-10,-10,-10,-10,-10,-10,-20],
  ],
  r: [
    [0,0,0,0,0,0,0,0],
    [5,10,10,10,10,10,10,5],
    [-5,0,0,0,0,0,0,-5],
    [-5,0,0,0,0,0,0,-5],
    [-5,0,0,0,0,0,0,-5],
    [-5,0,0,0,0,0,0,-5],
    [-5,0,0,0,0,0,0,-5],
    [0,0,0,5,5,0,0,0],
  ],
  q: [
    [-20,-10,-10,-5,-5,-10,-10,-20],
    [-10,0,0,0,0,0,0,-10],
    [-10,0,5,5,5,5,0,-10],
    [-5,0,5,5,5,5,0,-5],
    [0,0,5,5,5,5,0,-5],
    [-10,5,5,5,5,5,0,-10],
    [-10,0,5,0,0,0,0,-10],
    [-20,-10,-10,-5,-5,-10,-10,-20],
  ],
  k: [
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-20,-30,-30,-40,-40,-30,-30,-20],
    [-10,-20,-20,-20,-20,-20,-20,-10],
    [20,20,0,0,0,0,20,20],
    [20,30,10,0,0,10,30,20],
  ],
};

// returns score from White's perspective (centipawns)
export function evaluate(board) {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const t = typeOf(p);
      const base = VAL[t];
      if (colorOf(p) === "w") score += base + PST[t][r][c];
      else score -= base + PST[t][7 - r][c];
    }
  }
  return score;
}

/* ---------- Search (alpha-beta minimax) ---------- */
function orderMoves(moves) {
  // captures first (MVV-LVA-ish), promotions high
  return moves.map((m) => {
    let s = 0;
    if (m.captured) s += 10 * VAL[m.captured[1]] - VAL[m.piece[1]];
    if (m.promotion) s += VAL[m.promotion];
    return { m, s };
  }).sort((a, b) => b.s - a.s).map((x) => x.m);
}

const MATE = 100000;

function search(state, depth, alpha, beta) {
  const moves = legalMoves(state);
  if (moves.length === 0) {
    if (inCheck(state.board, state.turn)) {
      // side to move is checkmated -> very bad for that side
      return state.turn === "w" ? -MATE - depth : MATE + depth;
    }
    return 0; // stalemate
  }
  if (depth === 0) return evaluate(state.board);

  const ordered = orderMoves(moves);
  if (state.turn === "w") {
    let best = -Infinity;
    for (const m of ordered) {
      const val = search(applyMove(state, m), depth - 1, alpha, beta);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of ordered) {
      const val = search(applyMove(state, m), depth - 1, alpha, beta);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

// Returns array of {move, score} for the side to move, sorted best-first.
export function rootSearch(state, depth) {
  const moves = orderMoves(legalMoves(state));
  const results = [];
  for (const m of moves) {
    const score = search(applyMove(state, m), depth - 1, -Infinity, Infinity);
    results.push({ move: m, score });
  }
  // best-first relative to side to move
  results.sort((a, b) => state.turn === "w" ? b.score - a.score : a.score - b.score);
  return results;
}

/* ---------- Public: pick a move by difficulty level ---------- */
export function chooseMove(state, level) {
  const legal = legalMoves(state);
  if (!legal.length) return null;
  if (level <= 1) return legal[Math.floor(Math.random() * legal.length)];

  const depth = { 2: 1, 3: 2, 4: 3, 5: 4 }[level] || 2;
  const results = rootSearch(state, depth);

  // weaker levels: choose randomly among "good enough" moves to allow mistakes
  const margin = { 2: 120, 3: 60, 4: 20, 5: 0 }[level] ?? 0;
  const bestScore = results[0].score;
  const pool = results.filter((r) => Math.abs(r.score - bestScore) <= margin);
  const chosen = pool[Math.floor(Math.random() * pool.length)] || results[0];
  return chosen.move;
}

/* ---------- Utilities ---------- */
export const sqName = (r, c) => "abcdefgh"[c] + (8 - r);
