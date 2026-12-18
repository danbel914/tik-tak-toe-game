(() => {
  "use strict";

  /* ---------- Constants ---------- */
  const WIN_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // columns
    [0, 4, 8], [2, 4, 6],            // diagonals
  ];
  const HUMAN = "X";
  const AI = "O";
  const STORAGE_KEY = "ttt-scores-v1";

  // pathLength="100" lets the CSS draw animation work for any shape
  const SVG = {
    X: `<svg class="mark mark-x" viewBox="0 0 100 100" aria-hidden="true">
          <path pathLength="100" d="M22 22 L78 78"/>
          <path pathLength="100" d="M78 22 L22 78"/>
        </svg>`,
    O: `<svg class="mark mark-o" viewBox="0 0 100 100" aria-hidden="true">
          <circle pathLength="100" cx="50" cy="50" r="30"/>
        </svg>`,
  };

  /* ---------- Elements ---------- */
  const $ = (sel) => document.querySelector(sel);
  const boardEl = $("#board");
  const statusEl = $("#status");
  const modeBtns = document.querySelectorAll(".mode");
  const difficultyWrap = $("#difficultyWrap");
  const difficultyEl = $("#difficulty");
  const scoreEls = { X: $("#scoreX"), O: $("#scoreO"), draw: $("#scoreDraw") };
  const scoreCards = { X: $("#scoreCardX"), O: $("#scoreCardO") };
  const labelEls = { X: $("#labelX"), O: $("#labelO") };
  const modal = $("#modal");

  /* ---------- State ---------- */
  const emptyScores = () => ({ X: 0, O: 0, draw: 0 });
  const loadScores = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && saved.pvp && saved.ai) return saved;
    } catch (_) { /* ignore */ }
    return { pvp: emptyScores(), ai: emptyScores() };
  };

  const state = {
    board: Array(9).fill(null),
    current: "X",
    starter: "X",
    over: false,
    busy: false,
    round: 0,
    mode: "pvp",
    difficulty: "hard",
    scores: loadScores(),
  };

  const saveScores = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.scores)); } catch (_) { /* ignore */ }
  };

  /* ---------- Build board ---------- */
  const cells = Array.from({ length: 9 }, (_, i) => {
    const cell = document.createElement("button");
    cell.className = "cell";
    cell.type = "button";
    cell.dataset.index = i;
    cell.setAttribute("role", "gridcell");
    cell.setAttribute("aria-label", `Cell ${i + 1}, empty`);
    boardEl.appendChild(cell);
    return cell;
  });

  /* ---------- Game logic ---------- */
  function checkWinner(b) {
    for (const line of WIN_LINES) {
      const [a, c, d] = line;
      if (b[a] && b[a] === b[c] && b[a] === b[d]) return { player: b[a], line };
    }
    return null;
  }

  function handleMove(index, byHuman) {
    if (state.over || state.board[index]) return;
    if (byHuman && (state.busy || (state.mode === "ai" && state.current === AI))) return;

    place(index, state.current);

    const result = checkWinner(state.board);
    if (result) return endRound(result.player, result.line);
    if (state.board.every(Boolean)) return endRound(null);

    state.current = state.current === "X" ? "O" : "X";
    updateTurnUI();

    if (state.mode === "ai" && state.current === AI) aiTurn();
  }

  function place(index, player) {
    state.board[index] = player;
    const cell = cells[index];
    cell.innerHTML = SVG[player];
    cell.classList.add("filled", player.toLowerCase());
    cell.setAttribute("aria-label", `Cell ${index + 1}, ${player}`);
  }

  function endRound(winner, line = []) {
    state.over = true;
    boardEl.classList.add("locked");
    scoreCards.X.classList.remove("active");
    scoreCards.O.classList.remove("active");

    const key = winner || "draw";
    state.scores[state.mode][key]++;
    saveScores();
    renderScores(key);

    if (winner) {
      line.forEach((i) => cells[i].classList.add("win"));
      boardEl.classList.add("has-winner");
      const cls = winner.toLowerCase();
      statusEl.innerHTML =
        state.mode === "ai"
          ? winner === HUMAN
            ? `<span class="${cls}">You</span> win! 🎉`
            : `<span class="${cls}">Computer</span> wins 🤖`
          : `<span class="${cls}">Player ${winner}</span> wins! 🎉`;

      const humanLost = state.mode === "ai" && winner === AI;
      if (!humanLost) launchConfetti(winner);
    } else {
      boardEl.classList.add("draw");
      statusEl.textContent = "It's a draw! 🤝";
    }

    const round = state.round;
    setTimeout(() => {
      if (round === state.round) showModal(winner);
    }, 1100);
  }

  function startRound({ alternate = true } = {}) {
    state.round++;
    if (alternate) state.starter = state.starter === "X" ? "O" : "X";
    state.board.fill(null);
    state.current = state.starter;
    state.over = false;
    state.busy = false;

    boardEl.classList.remove("has-winner", "draw", "locked", "thinking");
    cells.forEach((cell, i) => {
      cell.innerHTML = "";
      cell.className = "cell";
      cell.setAttribute("aria-label", `Cell ${i + 1}, empty`);
    });
    hideModal();
    updateTurnUI();

    if (state.mode === "ai" && state.current === AI) aiTurn();
  }

  /* ---------- Computer player ---------- */
  function aiTurn() {
    state.busy = true;
    boardEl.classList.add("locked");
    updateTurnUI();
    const round = state.round;
    setTimeout(() => {
      if (round !== state.round || state.over) return; // round was reset meanwhile
      state.busy = false;
      boardEl.classList.remove("locked");
      handleMove(pickAIMove(), false);
    }, 450 + Math.random() * 300);
  }

  function pickAIMove() {
    const empty = [];
    state.board.forEach((v, i) => { if (!v) empty.push(i); });
    const randomMove = () => empty[Math.floor(Math.random() * empty.length)];

    if (state.difficulty === "easy") return randomMove();
    if (state.difficulty === "medium" && Math.random() < 0.45) return randomMove();
    return minimax(state.board.slice(), AI, 0).index;
  }

  // Classic minimax: AI maximises, human minimises. Depth makes it prefer faster wins.
  function minimax(b, turn, depth) {
    const result = checkWinner(b);
    if (result) return { score: result.player === AI ? 10 - depth : depth - 10 };
    if (b.every(Boolean)) return { score: 0 };

    let best = { score: turn === AI ? -Infinity : Infinity, index: -1 };
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = turn;
      const { score } = minimax(b, turn === AI ? HUMAN : AI, depth + 1);
      b[i] = null;
      if (turn === AI ? score > best.score : score < best.score) best = { score, index: i };
    }
    return best;
  }

  /* ---------- UI ---------- */
  function updateTurnUI() {
    const p = state.current;
    boardEl.dataset.turn = p;
    scoreCards.X.classList.toggle("active", p === "X");
    scoreCards.O.classList.toggle("active", p === "O");

    const cls = p.toLowerCase();
    if (state.mode === "ai") {
      statusEl.innerHTML =
        p === AI
          ? `<span class="${cls}">Computer</span> is thinking…`
          : `<span class="${cls}">Your</span> turn`;
    } else {
      statusEl.innerHTML = `<span class="${cls}">Player ${p}</span>'s turn`;
    }
  }

  function renderScores(bumpKey) {
    const s = state.scores[state.mode];
    for (const key of ["X", "O", "draw"]) {
      scoreEls[key].textContent = s[key];
    }
    if (bumpKey) {
      const el = scoreEls[bumpKey];
      el.classList.remove("bump");
      void el.offsetWidth; // restart animation
      el.classList.add("bump");
    }
    labelEls.X.textContent = state.mode === "ai" ? "You (X)" : "Player X";
    labelEls.O.textContent = state.mode === "ai" ? "Computer" : "Player O";
  }

  function showModal(winner) {
    const icon = $("#modalIcon");
    const title = $("#modalTitle");
    const text = $("#modalText");

    if (!winner) {
      icon.textContent = "🤝";
      title.textContent = "It's a Draw!";
      text.textContent = "Well matched. Go again?";
    } else {
      icon.innerHTML = SVG[winner];
      if (state.mode === "ai") {
        title.textContent = winner === HUMAN ? "You Win!" : "Computer Wins";
        text.textContent =
          winner === HUMAN ? "Brilliant move. Can you do it again?" : "So close. Try another round!";
      } else {
        title.textContent = `Player ${winner} Wins!`;
        text.textContent = "Congratulations! 🏆";
      }
    }
    title.style.color = winner === "X" ? "var(--x)" : winner === "O" ? "var(--o)" : "";
    modal.hidden = false;
    $("#playAgain").focus();
  }

  function hideModal() {
    modal.hidden = true;
  }

  function setMode(mode) {
    if (mode === state.mode) return;
    state.mode = mode;
    modeBtns.forEach((btn) => {
      const on = btn.dataset.mode === mode;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on);
    });
    difficultyWrap.hidden = mode !== "ai";
    state.starter = "X";
    renderScores();
    startRound({ alternate: false });
  }

  /* ---------- Confetti ---------- */
  const canvas = $("#confetti");
  const ctx = canvas.getContext("2d");
  let pieces = [];
  let rafId = null;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function sizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function launchConfetti(winner) {
    if (reduceMotion) return;
    const main = winner === "X" ? "#ff4d8d" : "#3ee6ff";
    const palette = [main, main, "#a66bff", "#ffd166", "#ffffff"];
    const count = Math.min(220, Math.round(innerWidth / 5));
    for (let i = 0; i < count; i++) {
      pieces.push({
        x: Math.random() * innerWidth,
        y: -20 - Math.random() * innerHeight * 0.6,
        w: 6 + Math.random() * 6,
        h: 8 + Math.random() * 10,
        vx: (Math.random() - 0.5) * 3,
        vy: 2 + Math.random() * 3,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        color: palette[Math.floor(Math.random() * palette.length)],
      });
    }
    if (!rafId) rafId = requestAnimationFrame(drawConfetti);
  }

  function drawConfetti() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.035;
      p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot)));
      ctx.restore();
    }
    pieces = pieces.filter((p) => p.y < innerHeight + 40);
    rafId = pieces.length ? requestAnimationFrame(drawConfetti) : null;
    if (!rafId) ctx.clearRect(0, 0, innerWidth, innerHeight);
  }

  /* ---------- Events ---------- */
  boardEl.addEventListener("click", (e) => {
    const cell = e.target.closest(".cell");
    if (cell) handleMove(Number(cell.dataset.index), true);
  });

  // Arrow-key navigation between cells
  boardEl.addEventListener("keydown", (e) => {
    const i = cells.indexOf(document.activeElement);
    if (i < 0) return;
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const next = i + moves[e.key];
    const sameRow = Math.floor(next / 3) === Math.floor(i / 3);
    if (next >= 0 && next < 9 && (Math.abs(moves[e.key]) === 3 || sameRow)) cells[next].focus();
  });

  modeBtns.forEach((btn) => btn.addEventListener("click", () => setMode(btn.dataset.mode)));

  difficultyEl.addEventListener("change", () => {
    state.difficulty = difficultyEl.value;
    startRound({ alternate: false });
  });

  $("#newRound").addEventListener("click", () => startRound());
  $("#playAgain").addEventListener("click", () => startRound());

  $("#resetScores").addEventListener("click", () => {
    state.scores[state.mode] = emptyScores();
    saveScores();
    state.starter = "X";
    renderScores();
    startRound({ alternate: false });
  });

  modal.addEventListener("click", (e) => { if (e.target === modal) hideModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) hideModal(); });

  window.addEventListener("resize", sizeCanvas);

  /* ---------- Init ---------- */
  sizeCanvas();
  renderScores();
  startRound({ alternate: false });
})();