/* ============================================================
   Shared helpers used by all games.
   ============================================================ */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k === "html") node.innerHTML = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === "style" && typeof v === "object") {
      Object.assign(node.style, v);
    } else if (v !== null && v !== undefined && v !== false) {
      node.setAttribute(k, v);
    }
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c.nodeType ? c : document.createTextNode(c));
  }
  return node;
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const rand = (n) => Math.floor(Math.random() * n);
export const pick = (arr) => arr[rand(arr.length)];
export const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* Toast notifications */
let toastTimer;
export function toast(msg, ms = 1800) {
  let t = $("#toast");
  if (!t) {
    t = el("div", { id: "toast", class: "toast" });
    document.body.append(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), ms);
}

/* Difficulty metadata shared by all games */
export const DIFFICULTY = {
  1: { name: "مبتدئ", en: "Beginner" },
  2: { name: "سهل", en: "Easy" },
  3: { name: "متوسط", en: "Medium" },
  4: { name: "صعب", en: "Hard" },
  5: { name: "خبير", en: "Expert" },
};

/* Build a standard setup dialog. Returns a promise resolving with
   { mode: 'bot'|'friends', difficulty: 1..5, players: n } */
export function setupDialog({
  title,
  emoji = "🎮",
  modes = [
    { id: "bot", label: "ضد البوت 🤖" },
    { id: "friends", label: "مع الأصدقاء 👥" },
  ],
  playerOptions = null, // e.g. [2,3,4] -> show player count selector
  defaultPlayers = 2,
} = {}) {
  return new Promise((resolve) => {
    const state = { mode: modes[0].id, difficulty: 3, players: defaultPlayers };

    const modeSeg = el("div", { class: "seg" },
      modes.map((m) =>
        el("div", {
          class: "opt" + (m.id === state.mode ? " active" : ""),
          "data-mode": m.id,
          onClick: (e) => {
            state.mode = m.id;
            modeSeg.querySelectorAll(".opt").forEach((o) => o.classList.toggle("active", o.dataset.mode === m.id));
            diffField.style.display = m.id === "bot" ? "" : "none";
          },
        }, m.label)
      )
    );

    const levels = el("div", { class: "levels" },
      [1, 2, 3, 4, 5].map((lvl) =>
        el("div", {
          class: "level" + (lvl === state.difficulty ? " active" : ""),
          "data-lvl": lvl,
          onClick: () => {
            state.difficulty = lvl;
            levels.querySelectorAll(".level").forEach((o) => o.classList.toggle("active", +o.dataset.lvl === lvl));
          },
        }, DIFFICULTY[lvl].name, el("small", {}, "Lv." + lvl))
      )
    );

    const diffField = el("div", { class: "field" },
      el("label", {}, "مستوى صعوبة البوت"), levels);

    let playersField = null;
    if (playerOptions) {
      const pseg = el("div", { class: "seg" },
        playerOptions.map((n) =>
          el("div", {
            class: "opt" + (n === state.players ? " active" : ""),
            "data-n": n,
            onClick: () => {
              state.players = n;
              pseg.querySelectorAll(".opt").forEach((o) => o.classList.toggle("active", +o.dataset.n === n));
            },
          }, n + " لاعبين")
        )
      );
      playersField = el("div", { class: "field" }, el("label", {}, "عدد اللاعبين"), pseg);
    }

    const overlay = el("div", { class: "overlay" },
      el("div", { class: "dialog" },
        el("h2", {}, `${emoji} ${title}`),
        el("p", { class: "sub" }, "اختر طريقة اللعب ثم اضغط ابدأ"),
        el("div", { class: "field" }, el("label", {}, "طريقة اللعب"), modeSeg),
        playersField,
        diffField,
        el("div", { class: "row", style: { marginTop: "6px" } },
          el("div", { class: "spacer" }),
          el("button", {
            class: "btn primary",
            onClick: () => {
              overlay.remove();
              resolve({ ...state });
            },
          }, "ابدأ اللعب ▶")
        )
      )
    );
    document.body.append(overlay);
  });
}

/* Generic win modal */
export function winModal({ title, sub = "", emoji = "🏆", onAgain, onHome }) {
  const overlay = el("div", { class: "overlay" },
    el("div", { class: "dialog win-modal" },
      el("div", { class: "trophy" }, emoji),
      el("h2", {}, title),
      el("p", { class: "sub" }, sub),
      el("div", { class: "row", style: { justifyContent: "center", marginTop: "10px" } },
        el("button", { class: "btn primary", onClick: () => { overlay.remove(); onAgain?.(); } }, "العب مرة أخرى 🔄"),
        el("a", { class: "btn ghost", href: "../../index.html" }, "القائمة الرئيسية 🏠")
      )
    )
  );
  document.body.append(overlay);
  launchConfetti();
  return overlay;
}

/* Lightweight confetti burst (canvas-free, DOM based) */
export function launchConfetti(count = 90) {
  const colors = ["#7c5cff", "#00d4ff", "#ffd166", "#29d398", "#ff5d73", "#ff924c"];
  const wrap = el("div", { style: { position: "fixed", inset: "0", pointerEvents: "none", zIndex: "70", overflow: "hidden" } });
  document.body.append(wrap);
  for (let i = 0; i < count; i++) {
    const p = el("div", {
      style: {
        position: "absolute",
        top: "-12px",
        left: Math.random() * 100 + "vw",
        width: 6 + Math.random() * 8 + "px",
        height: 8 + Math.random() * 10 + "px",
        background: colors[rand(colors.length)],
        opacity: "0.9",
        borderRadius: Math.random() > 0.5 ? "2px" : "50%",
        transform: `rotate(${Math.random() * 360}deg)`,
      },
    });
    wrap.append(p);
    const fall = 1200 + Math.random() * 1600;
    const drift = (Math.random() - 0.5) * 240;
    p.animate(
      [
        { transform: `translate(0,0) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${drift}px, 110vh) rotate(${720 * (Math.random() > .5 ? 1 : -1)}deg)`, opacity: 0.9 },
      ],
      { duration: fall, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" }
    );
  }
  setTimeout(() => wrap.remove(), 3200);
}

/* Build the standard game header into a given container */
export function gameHeader({ title, emoji, actions = [] }) {
  return el("div", { class: "game-header" },
    el("div", { class: "row" },
      el("a", { class: "back-link", href: "../../index.html" }, "‹ الرئيسية"),
      el("div", { class: "game-title" }, el("span", { class: "emoji" }, emoji), title)
    ),
    el("div", { class: "row" }, actions)
  );
}
