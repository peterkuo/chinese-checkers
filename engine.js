'use strict';

// Pure-JS 121-hole 1v1 Chinese Checkers (Sternhalma) rules engine.
// Supports Standard adjacent single-hop chains, Fast-Pace symmetric long hops,
// Anti-Blockade & Strict 10-hole win conditions, compact board codes, move notation,
// Zobrist hashing, undo/redo, and 3-fold repetition / ply-cap draw detection.
const CCEngine = (() => {
  const EMPTY = 0;
  const RED = 1;   // 'w' (first player, starts at bottom triangle r = +5..+8, targets top r = -8..-5)
  const GREEN = 2; // 'b' (second player, starts at top triangle r = -8..-5, targets bottom r = +5..+8)

  const DIRS = [
    [1, 0], [-1, 0],
    [0, -1], [1, -1],
    [-1, 1], [0, 1]
  ];

  // Build the canonical 121-hole hexagram in axial coordinates (q, r, s = -q - r).
  // Valid iff (q <= 4 && r <= 4 && s <= 4) || (q >= -4 && r >= -4 && s >= -4).
  // Ordered row by row from r = -8 (top, row 17) down to r = +8 (bottom, row 1), left to right by q.
  const CELLS = [];
  const COORD_TO_IDX = new Map();
  const LABEL_TO_IDX = new Map();

  for (let r = -8; r <= 8; r++) {
    const rowCells = [];
    for (let q = -8; q <= 8; q++) {
      const s = -q - r;
      if ((q <= 4 && r <= 4 && s <= 4) || (q >= -4 && r >= -4 && s >= -4)) {
        rowCells.push({ q, r, s });
      }
    }
    // Sort left to right by visual x = q + r / 2 (which is equivalent to ascending q for fixed r).
    rowCells.sort((a, b) => a.q - b.q);
    const rowNum = 9 - r; // r = +8 -> row 1 (Red tip), r = 0 -> row 9 (center), r = -8 -> row 17 (Green tip)
    for (let col = 0; col < rowCells.length; col++) {
      const { q, r: rr, s } = rowCells[col];
      const idx = CELLS.length;
      const colChar = String.fromCharCode(97 + col); // 'a'..'m'
      const label = colChar + String(rowNum);
      const x = q + rr * 0.5;
      const y = rr * 0.8660254037844386; // sqrt(3)/2
      const home = rr >= 5 ? RED : (rr <= -5 ? GREEN : 0);
      const cell = { idx, q, r: rr, s, x, y, rowNum, col, label, home };
      CELLS.push(cell);
      COORD_TO_IDX.set(q + ',' + rr, idx);
      LABEL_TO_IDX.set(label, idx);
    }
  }

  const NUM_CELLS = CELLS.length; // 121
  const RED_HOME = [];
  const GREEN_HOME = [];
  const IS_RED_HOME = new Uint8Array(NUM_CELLS);
  const IS_GREEN_HOME = new Uint8Array(NUM_CELLS);

  for (let i = 0; i < NUM_CELLS; i++) {
    if (CELLS[i].home === RED) {
      RED_HOME.push(i);
      IS_RED_HOME[i] = 1;
    } else if (CELLS[i].home === GREEN) {
      GREEN_HOME.push(i);
      IS_GREEN_HOME[i] = 1;
    }
  }

  // Precompute neighbor table: NEIGHBORS[idx][dir] = neighbor index or -1
  // and RAY[idx][dir] = array of cell indices along direction dir (step 1, 2, 3, ...).
  const NEIGHBORS = new Array(NUM_CELLS);
  const RAYS = new Array(NUM_CELLS);
  const ROT180 = new Int16Array(NUM_CELLS);
  const MIRROR_X = new Int16Array(NUM_CELLS);

  for (let i = 0; i < NUM_CELLS; i++) {
    const { q, r, s } = CELLS[i];
    const nb = new Int16Array(6);
    const rays = new Array(6);
    for (let d = 0; d < 6; d++) {
      const [dq, dr] = DIRS[d];
      const nIdx = COORD_TO_IDX.get((q + dq) + ',' + (r + dr));
      nb[d] = nIdx === undefined ? -1 : nIdx;
      const ray = [];
      let cq = q + dq, cr = r + dr;
      while (true) {
        const idx = COORD_TO_IDX.get(cq + ',' + cr);
        if (idx === undefined) break;
        ray.push(idx);
        cq += dq;
        cr += dr;
      }
      rays[d] = Int16Array.from(ray);
    }
    NEIGHBORS[i] = nb;
    RAYS[i] = rays;
    ROT180[i] = COORD_TO_IDX.get((-q) + ',' + (-r));
    MIRROR_X[i] = COORD_TO_IDX.get(s + ',' + r);
  }

  // Hex distance between any two cells
  function hexDist(i, j) {
    const a = CELLS[i], b = CELLS[j];
    return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.s - b.s)) >> 1;
  }

  // Target tip indices: RED aims for top tip (r=-8, idx=0), GREEN aims for bottom tip (r=+8, idx=120).
  const RED_TIP = COORD_TO_IDX.get('4,-8');
  const GREEN_TIP = COORD_TO_IDX.get('-4,8');

  // Precompute distance to target tip for each side
  const DIST_TO_RED_GOAL = new Uint8Array(NUM_CELLS);
  const DIST_TO_GREEN_GOAL = new Uint8Array(NUM_CELLS);
  for (let i = 0; i < NUM_CELLS; i++) {
    DIST_TO_RED_GOAL[i] = hexDist(i, RED_TIP);
    DIST_TO_GREEN_GOAL[i] = hexDist(i, GREEN_TIP);
  }

  // Deterministic 32-bit xorshift PRNG for Zobrist keys
  const ZOBRIST_HI = new Uint32Array(NUM_CELLS * 3);
  const ZOBRIST_LO = new Uint32Array(NUM_CELLS * 3);
  let seed = 0x5f3759df;
  function nextRand32() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  }
  for (let i = 0; i < NUM_CELLS * 3; i++) {
    ZOBRIST_HI[i] = nextRand32();
    ZOBRIST_LO[i] = nextRand32();
  }
  const ZOBRIST_TURN_HI = nextRand32();
  const ZOBRIST_TURN_LO = nextRand32();
  const ZOBRIST_FAST_HI = nextRand32();
  const ZOBRIST_FAST_LO = nextRand32();

  function defaultRules() {
    return { jump: 'standard', win: 'antiBlockade' };
  }

  function normalizeRules(r) {
    if (!r || typeof r !== 'object') return defaultRules();
    return {
      jump: r.jump === 'fast' ? 'fast' : 'standard',
      win: r.win === 'strict' ? 'strict' : 'antiBlockade'
    };
  }

  function sideCode(side) {
    return side === RED || side === 'w' ? 'w' : 'b';
  }

  function sideNum(side) {
    return side === RED || side === 'w' ? RED : GREEN;
  }

  function otherSide(side) {
    return side === 'w' ? 'b' : 'w';
  }

  function computeHash(board, turn, rules) {
    let hi = 0, lo = 0;
    for (let i = 0; i < NUM_CELLS; i++) {
      const p = board[i];
      if (p) {
        const k = i * 3 + p;
        hi ^= ZOBRIST_HI[k];
        lo ^= ZOBRIST_LO[k];
      }
    }
    if (turn === 'b') {
      hi ^= ZOBRIST_TURN_HI;
      lo ^= ZOBRIST_TURN_LO;
    }
    if (rules && rules.jump === 'fast') {
      hi ^= ZOBRIST_FAST_HI;
      lo ^= ZOBRIST_FAST_LO;
    }
    return (hi >>> 0).toString(16).padStart(8, '0') + (lo >>> 0).toString(16).padStart(8, '0');
  }

  function createInitialBoard() {
    const b = new Uint8Array(NUM_CELLS);
    for (const idx of RED_HOME) b[idx] = RED;
    for (const idx of GREEN_HOME) b[idx] = GREEN;
    return b;
  }

  function createState(options = {}) {
    const rules = normalizeRules(options.rules);
    const board = options.board ? new Uint8Array(options.board) : createInitialBoard();
    const turn = options.turn === 'b' ? 'b' : 'w';
    const hash = computeHash(board, turn, rules);
    const state = {
      board,
      turn,
      rules,
      ply: 0,
      noProgressPly: 0,
      history: [],
      redoStack: [],
      hashCounts: { [hash]: 1 },
      startCode: '',
      status: { over: false, winner: null, reason: null }
    };
    state.startCode = encodePosition(state);
    state.status = evaluateStatus(state);
    return state;
  }

  function cloneState(state) {
    return {
      board: new Uint8Array(state.board),
      turn: state.turn,
      rules: { ...state.rules },
      ply: state.ply,
      noProgressPly: state.noProgressPly,
      history: state.history.map(h => ({
        ...h,
        path: h.path.slice()
      })),
      redoStack: state.redoStack.map(h => ({
        ...h,
        path: h.path.slice()
      })),
      hashCounts: { ...state.hashCounts },
      startCode: state.startCode,
      status: { ...state.status }
    };
  }

  function countPieces(board) {
    let red = 0, green = 0;
    for (let i = 0; i < NUM_CELLS; i++) {
      if (board[i] === RED) red++;
      else if (board[i] === GREEN) green++;
    }
    return { red, green };
  }

  function countInTarget(board, side) {
    const sNum = sideNum(side);
    const oppNum = sNum === RED ? GREEN : RED;
    const targetCells = sNum === RED ? GREEN_HOME : RED_HOME;
    let mine = 0, opp = 0;
    for (let i = 0; i < targetCells.length; i++) {
      const p = board[targetCells[i]];
      if (p === sNum) mine++;
      else if (p === oppNum) opp++;
    }
    return { mine, opp, empty: 10 - mine - opp };
  }

  function checkWinnerFor(board, side, rules) {
    const sNum = sideNum(side);
    const { red, green } = countPieces(board);
    const totalMine = sNum === RED ? red : green;
    if (totalMine === 0) return false;
    const { mine, opp } = countInTarget(board, side);
    if (mine === totalMine && totalMine > 0) return true; // all my pieces (10 in standard, or fewer in custom endgame) are in target
    if (rules.win === 'antiBlockade' && mine + opp === 10 && mine >= Math.min(5, totalMine) && opp > 0) {
      return true;
    }
    return false;
  }

  function evaluateStatus(state) {
    const rWin = checkWinnerFor(state.board, 'w', state.rules);
    const gWin = checkWinnerFor(state.board, 'b', state.rules);
    if (rWin && !gWin) return { over: true, winner: 'w', reason: 'goal' };
    if (gWin && !rWin) return { over: true, winner: 'b', reason: 'goal' };
    if (rWin && gWin) {
      // If somehow both satisfied (custom endgame), the player who just moved wins
      const lastSide = state.history.length ? state.history[state.history.length - 1].side : otherSide(state.turn);
      return { over: true, winner: lastSide, reason: 'goal' };
    }
    const hash = computeHash(state.board, state.turn, state.rules);
    if ((state.hashCounts[hash] || 0) >= 3) {
      return { over: true, winner: 'draw', reason: 'repetition' };
    }
    if (state.noProgressPly >= 200) {
      return { over: true, winner: 'draw', reason: 'noProgress' };
    }
    // Check if current player has any legal move
    if (!hasAnyMove(state.board, state.turn, state.rules)) {
      return { over: true, winner: otherSide(state.turn), reason: 'stalemate' };
    }
    return { over: false, winner: null, reason: null };
  }

  // Generate single-hop landing squares from `pos` given `board` (where the moving piece has been lifted from `origin`).
  function getSingleHops(board, pos, fastMode) {
    const landings = [];
    if (!fastMode) {
      const nb = NEIGHBORS[pos];
      for (let d = 0; d < 6; d++) {
        const mid = nb[d];
        if (mid < 0 || board[mid] === EMPTY) continue;
        const land = NEIGHBORS[mid][d];
        if (land >= 0 && board[land] === EMPTY) {
          landings.push(land);
        }
      }
    } else {
      const rays = RAYS[pos];
      for (let d = 0; d < 6; d++) {
        const ray = rays[d];
        const len = ray.length;
        // Find first occupied cell along ray at index k (0-based, meaning k empty cells before pivot)
        let pivotIdx = -1;
        for (let k = 0; k < len; k++) {
          if (board[ray[k]] !== EMPTY) {
            pivotIdx = k;
            break;
          }
        }
        if (pivotIdx < 0) continue;
        const landRayPos = pivotIdx * 2 + 1;
        if (landRayPos >= len) continue;
        // All cells strictly between pivotIdx and landRayPos, AND landRayPos itself, must be empty
        let clear = true;
        for (let k = pivotIdx + 1; k <= landRayPos; k++) {
          if (board[ray[k]] !== EMPTY) {
            clear = false;
            break;
          }
        }
        if (clear) landings.push(ray[landRayPos]);
      }
    }
    return landings;
  }

  // Generate all legal moves for a single piece at `from`.
  // Returns array of { from, to, isJump, path: [from, ..., to] }
  // Uses BFS for jump chains so each reachable destination gets a shortest hop path,
  // and never revisits any cell within a single turn (cycle-free).
  function generateMovesForPiece(board, from, rules) {
    const piece = board[from];
    if (piece === EMPTY) return [];
    const fastMode = rules && rules.jump === 'fast';
    const moves = [];
    const visited = new Uint8Array(NUM_CELLS);
    visited[from] = 1;

    // 1. Adjacent 1-step moves
    const nb = NEIGHBORS[from];
    for (let d = 0; d < 6; d++) {
      const to = nb[d];
      if (to >= 0 && board[to] === EMPTY) {
        moves.push({ from, to, isJump: false, path: [from, to] });
      }
    }

    // 2. Multi-hop jump chains via BFS (temporarily lift piece from `from` so it cannot jump over itself)
    board[from] = EMPTY;
    const queue = [from];
    const parent = new Int16Array(NUM_CELLS);
    parent.fill(-1);
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const landings = getSingleHops(board, cur, fastMode);
      for (let i = 0; i < landings.length; i++) {
        const nxt = landings[i];
        if (!visited[nxt]) {
          visited[nxt] = 1;
          parent[nxt] = cur;
          queue.push(nxt);
          // Reconstruct shortest hop path
          const path = [];
          let p = nxt;
          while (p !== -1) {
            path.push(p);
            p = parent[p];
          }
          path.reverse();
          moves.push({ from, to: nxt, isJump: true, path });
        }
      }
    }
    board[from] = piece;
    return moves;
  }

  function hasAnyMove(board, side, rules) {
    const sNum = sideNum(side);
    const fastMode = rules && rules.jump === 'fast';
    for (let i = 0; i < NUM_CELLS; i++) {
      if (board[i] !== sNum) continue;
      const nb = NEIGHBORS[i];
      for (let d = 0; d < 6; d++) {
        const to = nb[d];
        if (to >= 0 && board[to] === EMPTY) return true;
      }
      board[i] = EMPTY;
      const hops = getSingleHops(board, i, fastMode);
      board[i] = sNum;
      if (hops.length > 0) return true;
    }
    return false;
  }

  function generateMoves(board, side, rules) {
    const sNum = sideNum(side);
    const all = [];
    for (let i = 0; i < NUM_CELLS; i++) {
      if (board[i] === sNum) {
        const pm = generateMovesForPiece(board, i, rules);
        for (let j = 0; j < pm.length; j++) all.push(pm[j]);
      }
    }
    return all;
  }

  // Validate a specific path [p0, p1, ..., pk] for `side` under `rules`.
  function isValidPath(board, side, path, rules) {
    if (!Array.isArray(path) || path.length < 2) return false;
    const sNum = sideNum(side);
    const from = path[0];
    if (from < 0 || from >= NUM_CELLS || board[from] !== sNum) return false;
    const seen = new Uint8Array(NUM_CELLS);
    seen[from] = 1;
    // Single step move
    if (path.length === 2) {
      const to = path[1];
      if (to < 0 || to >= NUM_CELLS || board[to] !== EMPTY) return false;
      const nb = NEIGHBORS[from];
      for (let d = 0; d < 6; d++) {
        if (nb[d] === to) return true;
      }
    }
    // Otherwise must be a valid hop chain
    const fastMode = rules && rules.jump === 'fast';
    board[from] = EMPTY;
    let ok = true;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      if (b < 0 || b >= NUM_CELLS || seen[b] || board[b] !== EMPTY) {
        ok = false;
        break;
      }
      const hops = getSingleHops(board, a, fastMode);
      if (!hops.includes(b)) {
        ok = false;
        break;
      }
      seen[b] = 1;
    }
    board[from] = sNum;
    return ok;
  }

  function formatMove(move) {
    if (move && Array.isArray(move.path) && move.path.length >= 2) {
      return move.path.map(idx => CELLS[idx].label).join('-');
    }
    return CELLS[move.from].label + '-' + CELLS[move.to].label;
  }

  function parseMoveText(board, side, text, rules) {
    const clean = String(text || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!clean) return null;
    const parts = clean.split(/[-–—>]+/).filter(Boolean);
    if (parts.length < 2) return null;
    const idxs = [];
    for (const p of parts) {
      const idx = LABEL_TO_IDX.get(p);
      if (idx === undefined) return null;
      idxs.push(idx);
    }
    if (idxs.length >= 2 && isValidPath(board, side, idxs, rules)) {
      const isJump = idxs.length > 2 || hexDist(idxs[0], idxs[1]) > 1;
      return { from: idxs[0], to: idxs[idxs.length - 1], isJump, path: idxs };
    }
    // Fallback: if user gave only from-to (2 coords) for a multi-hop, find shortest legal path
    if (idxs.length === 2) {
      const legal = generateMovesForPiece(board, idxs[0], rules);
      const match = legal.find(m => m.to === idxs[1]);
      if (match) return match;
    }
    return null;
  }

  function applyMove(state, moveInput) {
    if (state.status.over) return null;
    const side = state.turn;
    const sNum = sideNum(side);
    let move = null;

    if (typeof moveInput === 'string') {
      move = parseMoveText(state.board, side, moveInput, state.rules);
    } else if (moveInput && Array.isArray(moveInput.path) && moveInput.path.length >= 2) {
      if (isValidPath(state.board, side, moveInput.path, state.rules)) {
        const isJump = moveInput.path.length > 2 || hexDist(moveInput.path[0], moveInput.path[1]) > 1;
        move = {
          from: moveInput.path[0],
          to: moveInput.path[moveInput.path.length - 1],
          isJump,
          path: moveInput.path.slice()
        };
      }
    } else if (moveInput && Number.isInteger(moveInput.from) && Number.isInteger(moveInput.to)) {
      const legal = generateMovesForPiece(state.board, moveInput.from, state.rules);
      move = legal.find(m => m.to === moveInput.to) || null;
    }
    if (!move || state.board[move.from] !== sNum || state.board[move.to] !== EMPTY) return null;

    const distBefore = side === 'w' ? DIST_TO_RED_GOAL[move.from] : DIST_TO_GREEN_GOAL[move.from];
    const distAfter = side === 'w' ? DIST_TO_RED_GOAL[move.to] : DIST_TO_GREEN_GOAL[move.to];
    const prevNoProgress = state.noProgressPly;

    state.board[move.from] = EMPTY;
    state.board[move.to] = sNum;
    state.turn = otherSide(side);
    state.ply++;
    state.noProgressPly = distAfter < distBefore ? 0 : state.noProgressPly + 1;

    const hash = computeHash(state.board, state.turn, state.rules);
    state.hashCounts[hash] = (state.hashCounts[hash] || 0) + 1;

    const record = {
      from: move.from,
      to: move.to,
      isJump: move.isJump,
      path: move.path.slice(),
      side,
      notation: formatMove(move),
      hash,
      prevNoProgress
    };
    state.history.push(record);
    state.redoStack = [];
    state.status = evaluateStatus(state);
    return record;
  }

  function undoMove(state) {
    if (!state.history.length) return null;
    const rec = state.history.pop();
    const curHash = rec.hash;
    if (state.hashCounts[curHash] > 1) state.hashCounts[curHash]--;
    else delete state.hashCounts[curHash];

    const sNum = sideNum(rec.side);
    state.board[rec.to] = EMPTY;
    state.board[rec.from] = sNum;
    state.turn = rec.side;
    state.ply--;
    state.noProgressPly = rec.prevNoProgress;
    state.redoStack.push(rec);
    state.status = evaluateStatus(state);
    return rec;
  }

  function redoMove(state) {
    if (!state.redoStack.length) return null;
    const rec = state.redoStack.pop();
    const sNum = sideNum(rec.side);
    state.board[rec.from] = EMPTY;
    state.board[rec.to] = sNum;
    state.turn = otherSide(rec.side);
    state.ply++;
    const distBefore = rec.side === 'w' ? DIST_TO_RED_GOAL[rec.from] : DIST_TO_GREEN_GOAL[rec.from];
    const distAfter = rec.side === 'w' ? DIST_TO_RED_GOAL[rec.to] : DIST_TO_GREEN_GOAL[rec.to];
    state.noProgressPly = distAfter < distBefore ? 0 : rec.prevNoProgress + 1;
    state.hashCounts[rec.hash] = (state.hashCounts[rec.hash] || 0) + 1;
    state.history.push(rec);
    state.status = evaluateStatus(state);
    return rec;
  }

  // Compact position code:
  // CC1:<turn>:<jump(s|f)><win(a|s)>:<redLabels_csv>:<greenLabels_csv>
  // Example: CC1:w:sa:a4,b4,c4,d4,a3,b3,c3,a2,b2,a1:a17,a16,b16,...
  function encodePosition(state) {
    const red = [], green = [];
    for (let i = 0; i < NUM_CELLS; i++) {
      if (state.board[i] === RED) red.push(CELLS[i].label);
      else if (state.board[i] === GREEN) green.push(CELLS[i].label);
    }
    const r = normalizeRules(state.rules);
    const flags = (r.jump === 'fast' ? 'f' : 's') + (r.win === 'strict' ? 's' : 'a');
    return `CC1:${state.turn}:${flags}:${red.join(',')}:${green.join(',')}`;
  }

  function decodePosition(code) {
    const raw = String(code || '').trim();
    const m = /^CC1:([wb]):([sf])([as]):([^:]*):([^:\s]*)$/i.exec(raw);
    if (!m) return null;
    const turn = m[1].toLowerCase();
    const rules = {
      jump: m[2].toLowerCase() === 'f' ? 'fast' : 'standard',
      win: m[3].toLowerCase() === 's' ? 'strict' : 'antiBlockade'
    };
    const board = new Uint8Array(NUM_CELLS);
    const parseList = (str, val) => {
      if (!str.trim()) return true;
      for (const tok of str.split(',')) {
        const idx = LABEL_TO_IDX.get(tok.trim().toLowerCase());
        if (idx === undefined || board[idx] !== EMPTY) return false;
        board[idx] = val;
      }
      return true;
    };
    if (!parseList(m[4], RED) || !parseList(m[5], GREEN)) return null;
    const counts = countPieces(board);
    if (counts.red === 0 || counts.green === 0 || counts.red > 10 || counts.green > 10) return null;
    return createState({ board, turn, rules });
  }

  function exportNotation(state, meta = {}) {
    const lines = [];
    lines.push(`[Game "Chinese Checkers 1v1"]`);
    lines.push(`[Rules "${state.rules.jump}/${state.rules.win}"]`);
    if (meta.event) lines.push(`[Event "${meta.event}"]`);
    const stdInit = encodePosition(createState({ rules: state.rules }));
    if (state.startCode && state.startCode !== stdInit) {
      lines.push(`[Setup "${state.startCode}"]`);
    }
    const result = state.status.over
      ? (state.status.winner === 'w' ? '1-0' : state.status.winner === 'b' ? '0-1' : '1/2-1/2')
      : '*';
    lines.push(`[Result "${result}"]`);
    lines.push('');
    const moves = [];
    for (let i = 0; i < state.history.length; i++) {
      const rec = state.history[i];
      if (i % 2 === 0) moves.push(`${(i >> 1) + 1}. ${rec.notation}`);
      else moves[moves.length - 1] += ` ${rec.notation}`;
    }
    if (moves.length) lines.push(moves.join(' '));
    else lines.push(result);
    return lines.join('\n');
  }

  function importText(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;

    // 1. Direct CC1 position code
    const direct = decodePosition(text);
    if (direct) return { state: direct, kind: 'position', moves: [] };

    // 2. Notation text with optional headers [Rules "..."] [Setup "CC1:..."]
    let rules = defaultRules();
    let setupCode = null;
    const headerRe = /\[(\w+)\s+"([^"]*)"\]/g;
    let hm;
    while ((hm = headerRe.exec(text)) !== null) {
      const key = hm[1].toLowerCase();
      const val = hm[2].trim();
      if (key === 'rules') {
        const parts = val.split('/');
        rules = normalizeRules({ jump: parts[0], win: parts[1] });
      } else if (key === 'setup' || key === 'fen' || key === 'pos') {
        setupCode = val;
      }
    }

    const baseState = setupCode ? decodePosition(setupCode) : createState({ rules });
    if (!baseState) return null;
    if (!setupCode) baseState.rules = normalizeRules(rules);

    // Strip headers, comments {...}, and move numbers "1." / results
    const body = text
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\b\d+\.+/g, ' ')
      .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
      .trim();

    if (!body) return { state: baseState, kind: setupCode ? 'position' : 'game', moves: [] };

    const tokens = body.split(/\s+/).filter(Boolean);
    const parsedMoves = [];
    for (const tok of tokens) {
      if (baseState.status.over) break;
      const rec = applyMove(baseState, tok);
      if (!rec) return null;
      parsedMoves.push(rec.notation);
    }
    return { state: baseState, kind: 'game', moves: parsedMoves };
  }

  function stateAtPly(state, ply) {
    const target = Math.max(0, Math.min(state.history.length, ply));
    const base = decodePosition(state.startCode) || createState({ rules: state.rules });
    for (let i = 0; i < target; i++) {
      applyMove(base, { path: state.history[i].path });
    }
    return base;
  }

  // Board progress metric (lower is better; 0..16 per piece, sum of 10 pieces).
  // Starting sum of distances to tip: 1*16 + 2*15 + 3*14 + 4*13 = 16+30+42+52 = 140.
  // Goal sum of distances to tip: 1*0 + 2*1 + 3*2 + 4*3 = 0+2+6+12 = 20.
  function progressStats(board, side) {
    const sNum = sideNum(side);
    const distArr = sNum === RED ? DIST_TO_RED_GOAL : DIST_TO_GREEN_GOAL;
    let sum = 0, maxD = 0, count = 0;
    for (let i = 0; i < NUM_CELLS; i++) {
      if (board[i] === sNum) {
        const d = distArr[i];
        sum += d;
        if (d > maxD) maxD = d;
        count++;
      }
    }
    const { mine } = countInTarget(board, side);
    return { sum, maxDist: maxD, count, inTarget: mine };
  }

  return {
    EMPTY, RED, GREEN,
    NUM_CELLS, CELLS, COORD_TO_IDX, LABEL_TO_IDX,
    RED_HOME, GREEN_HOME, IS_RED_HOME, IS_GREEN_HOME,
    NEIGHBORS, RAYS, ROT180, MIRROR_X,
    RED_TIP, GREEN_TIP, DIST_TO_RED_GOAL, DIST_TO_GREEN_GOAL,
    DIRS,
    hexDist,
    defaultRules, normalizeRules,
    sideCode, sideNum, otherSide,
    computeHash, createInitialBoard, createState, cloneState,
    countPieces, countInTarget, checkWinnerFor, evaluateStatus,
    getSingleHops, generateMovesForPiece, generateMoves, hasAnyMove, isValidPath,
    formatMove, parseMoveText, applyMove, undoMove, redoMove,
    encodePosition, decodePosition, exportNotation, importText, stateAtPly,
    progressStats
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CCEngine;
}
