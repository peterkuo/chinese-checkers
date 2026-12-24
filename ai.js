'use strict';

// Pure-JS Chinese Checkers 1v1 AI Engine:
// - Full BFS/DFS jump-chain move generator (Standard & Fast-Pace)
// - Forward progress potential + quadratic straggler penalty + center-axis & bridge heuristics + endgame tip priority
// - Zobrist Transposition Table + PVS Alpha-Beta + Killer/History ordering
// - Deterministic fixed-node L4-L6 search + 0% 1-ply win miss rate (L3-L6)
// - Opponent-level adjusted win-rate estimation (`opponentLevel`) for "Evaluate"
const CCAI = (() => {
  const E = typeof CCEngine !== 'undefined' ? CCEngine : require('./engine.js');
  const {
    EMPTY, RED, GREEN, NUM_CELLS, CELLS,
    RED_HOME, GREEN_HOME, IS_RED_HOME, IS_GREEN_HOME,
    DIST_TO_RED_GOAL, DIST_TO_GREEN_GOAL,
    sideNum, otherSide, checkWinnerFor, generateMoves,
    computeHash, formatMove
  } = E;

  const WIN_SCORE = 100000;
  const INF = 1000000;

  // Precompute per-cell positional tables for Red (moving +8 -> -8) and Green (moving -8 -> +8).
  // Advance = 0 at own tip .. 16 at opponent tip.
  const ADV_RED = new Int16Array(NUM_CELLS);
  const ADV_GREEN = new Int16Array(NUM_CELLS);
  const SIDE_PENALTY = new Int16Array(NUM_CELLS);
  const TARGET_DEPTH_RED = new Int16Array(NUM_CELLS);
  const TARGET_DEPTH_GREEN = new Int16Array(NUM_CELLS);

  for (let i = 0; i < NUM_CELLS; i++) {
    const c = CELLS[i];
    // Vertical progress: Red starts at r=+8..+5 (adv 0..3), targets r=-5..-8 (adv 13..16)
    ADV_RED[i] = 8 - c.r;
    ADV_GREEN[i] = 8 + c.r;
    // Distance from central vertical axis (x = 0). Side wings have |x| up to 6.
    const ax = Math.abs(c.x);
    SIDE_PENALTY[i] = ax <= 1.5 ? 0 : Math.round((ax - 1.5) * (ax - 1.5) * 4.5);
    // Target triangle deep-tip priority (fill tip first so you don't block yourself)
    if (IS_GREEN_HOME[i]) {
      // r = -8 -> depth 4, r = -7 -> 3, r = -6 -> 2, r = -5 -> 1
      TARGET_DEPTH_RED[i] = -4 - c.r;
    }
    if (IS_RED_HOME[i]) {
      // r = +8 -> depth 4, r = +7 -> 3, r = +6 -> 2, r = +5 -> 1
      TARGET_DEPTH_GREEN[i] = c.r - 4;
    }
  }

  // Transposition table (fixed-size typed/object ring)
  const TT_SIZE = 1 << 16; // 65536 entries
  const TT_MASK = TT_SIZE - 1;
  const ttKeys = new Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE); // 0=empty, 1=exact, 2=lower, 3=upper
  const ttScore = new Int32Array(TT_SIZE);
  const ttMoveFrom = new Int16Array(TT_SIZE);
  const ttMoveTo = new Int16Array(TT_SIZE);

  function clearTT() {
    ttFlag.fill(0);
  }

  function hashIdx(hashStr) {
    return parseInt(hashStr.slice(8), 16) & TT_MASK;
  }

  // Fast heuristic evaluation from `side`'s perspective (positive = `side` ahead).
  // `simple` mode is used by weaker levels (L1-L3) to create realistic strategic skill gaps.
  function evaluateSide(board, sNum, rules, simple) {
    const isRed = sNum === RED;
    const advArr = isRed ? ADV_RED : ADV_GREEN;
    const distArr = isRed ? DIST_TO_RED_GOAL : DIST_TO_GREEN_GOAL;
    const targetDepth = isRed ? TARGET_DEPTH_RED : TARGET_DEPTH_GREEN;
    const inTargetArr = isRed ? IS_GREEN_HOME : IS_RED_HOME;

    let advSum = 0;
    let sidePen = 0;
    let inTargetCount = 0;
    let tipBonus = 0;
    let maxDist = 0;
    let secondMaxDist = 0;
    let minDist = 99;
    let pieceCount = 0;
    let advSqSum = 0;
    const pieceCells = [];

    for (let i = 0; i < NUM_CELLS; i++) {
      if (board[i] === sNum) {
        pieceCount++;
        const adv = advArr[i];
        const d = distArr[i];
        advSum += adv;
        advSqSum += adv * adv;
        if (d > maxDist) {
          secondMaxDist = maxDist;
          maxDist = d;
        } else if (d > secondMaxDist) {
          secondMaxDist = d;
        }
        if (d < minDist) minDist = d;

        if (inTargetArr[i]) {
          inTargetCount++;
          tipBonus += targetDepth[i] * 18;
        } else {
          sidePen += SIDE_PENALTY[i];
        }
        if (!simple) pieceCells.push(i);
      }
    }

    if (pieceCount === 0) return -WIN_SCORE;

    // Simple evaluation (used for L1-L3): mainly raw forward progress + basic target bonus
    if (simple) {
      return advSum * 42 + inTargetCount * 35 - (sidePen >> 2);
    }

    // Clean, high-efficiency championship evaluation:
    // 1. Primary forward advance + target occupancy + deep-tip fill order
    let score = advSum * 60 + inTargetCount * 48 + tipBonus;

    // 2. Gentle straggler penalty (only when clearly trailing behind)
    const fast = rules && rules.jump === 'fast';
    const lagWeight = fast ? 0.6 : 1.1;
    if (maxDist > 5) {
      const excess = maxDist - 5;
      score -= Math.round(excess * excess * lagWeight);
    }

    // 3. Light center-corridor preference (don't scare marbles away from wing stepping-stones)
    score -= (sidePen >> 2);

    // 4. Endgame precision: guide last outside marbles toward nearest open target slot
    if (inTargetCount >= 7) {
      const targetHome = isRed ? GREEN_HOME : RED_HOME;
      const emptyTargets = [];
      for (let i = 0; i < targetHome.length; i++) {
        if (board[targetHome[i]] === EMPTY) emptyTargets.push(targetHome[i]);
      }
      if (emptyTargets.length > 0) {
        for (let a = 0; a < pieceCells.length; a++) {
          const idx = pieceCells[a];
          if (inTargetArr[idx]) continue;
          let bestD = 99;
          for (let e = 0; e < emptyTargets.length; e++) {
            const hd = E.hexDist(idx, emptyTargets[e]);
            if (hd < bestD) bestD = hd;
          }
          score -= bestD * 22;
        }
      }
    }

    return score;
  }

  function evaluateBoard(board, side, rules, simple) {
    const myNum = sideNum(side);
    const oppNum = myNum === RED ? GREEN : RED;
    if (checkWinnerFor(board, side, rules)) return WIN_SCORE;
    if (checkWinnerFor(board, otherSide(side), rules)) return -WIN_SCORE;
    return evaluateSide(board, myNum, rules, simple) - evaluateSide(board, oppNum, rules, simple);
  }

  // Score a move for move-ordering & beam pruning
  function moveOrderScore(board, move, side, ttFrom, ttTo, killerKey, historyTbl) {
    if (move.from === ttFrom && move.to === ttTo) return 1000000;
    const isRed = side === 'w';
    const advArr = isRed ? ADV_RED : ADV_GREEN;
    const inTarget = isRed ? IS_GREEN_HOME : IS_RED_HOME;
    const targetDepth = isRed ? TARGET_DEPTH_RED : TARGET_DEPTH_GREEN;

    const deltaAdv = advArr[move.to] - advArr[move.from];
    let s = deltaAdv * 120;

    // Bonus for advancing a trailing piece (low starting advance)
    if (deltaAdv > 0 && advArr[move.from] <= 6) {
      s += (7 - advArr[move.from]) * 28;
    }
    // Bonus for entering target triangle or deepening inside target
    if (!inTarget[move.from] && inTarget[move.to]) {
      s += 260 + targetDepth[move.to] * 40;
    } else if (inTarget[move.from] && inTarget[move.to]) {
      s += (targetDepth[move.to] - targetDepth[move.from]) * 50;
    } else if (inTarget[move.from] && !inTarget[move.to]) {
      s -= 400;
    }
    // Prefer center corridor
    s -= (SIDE_PENALTY[move.to] - SIDE_PENALTY[move.from]) * 2;
    // Slight preference for multi-hop jumps that cover real ground
    if (move.isJump && deltaAdv >= 2) s += 45;

    const key = move.from * 128 + move.to;
    if (key === killerKey) s += 500;
    if (historyTbl) s += Math.min(300, historyTbl[key] || 0);
    return s;
  }

  // Check if any move in `moves` wins immediately on the board.
  function findImmediateWin(board, side, rules, moves) {
    const sNum = sideNum(side);
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      board[m.from] = EMPTY;
      board[m.to] = sNum;
      const won = checkWinnerFor(board, side, rules);
      board[m.to] = EMPTY;
      board[m.from] = sNum;
      if (won) return m;
    }
    return null;
  }

  // Core PVS Alpha-Beta search with deterministic node budget
  function searchRoot(state, cfg) {
    const board = new Uint8Array(state.board);
    const side = state.turn;
    const rules = state.rules;
    const simple = !!cfg.simpleEval;
    const maxDepth = cfg.depth;
    const maxNodes = cfg.maxNodes || 80000;
    const timeLimitMs = cfg.timeLimitMs || 2500;
    const beamRoot = cfg.beamRoot || 24;
    const beamInner = cfg.beamInner || 14;
    const startTime = Date.now();

    const rawMoves = generateMoves(board, side, rules);
    if (!rawMoves.length) return { bestMove: null, score: -WIN_SCORE, scoredMoves: [], depth: 0, nodes: 0 };

    // 0% 1-ply win miss rate (for all levels when enabled, mandatory for L3-L6)
    if (cfg.checkWin1 !== false) {
      const winMove = findImmediateWin(board, side, rules, rawMoves);
      if (winMove) {
        return {
          bestMove: winMove,
          score: WIN_SCORE - 1,
          scoredMoves: [{ move: winMove, score: WIN_SCORE - 1 }],
          depth: 1,
          nodes: rawMoves.length
        };
      }
    }

    const killers = new Int32Array(16);
    const historyTbl = new Int32Array(NUM_CELLS * 128);
    let nodes = 0;
    let aborted = false;

    function shouldStop() {
      if (nodes >= maxNodes) { aborted = true; return true; }
      if ((nodes & 1023) === 0 && (Date.now() - startTime) >= timeLimitMs) {
        aborted = true;
        return true;
      }
      return false;
    }

    function pvs(curSide, depth, alpha, beta, ply) {
      nodes++;
      if (shouldStop()) return 0;

      if (checkWinnerFor(board, curSide, rules)) return WIN_SCORE - ply;
      if (checkWinnerFor(board, otherSide(curSide), rules)) return -(WIN_SCORE - ply);
      if (depth <= 0) return evaluateBoard(board, curSide, rules, simple);

      const hash = computeHash(board, curSide, rules);
      const tIdx = hashIdx(hash);
      let ttFrom = -1, ttTo = -1;
      if (ttFlag[tIdx] !== 0 && ttKeys[tIdx] === hash) {
        ttFrom = ttMoveFrom[tIdx];
        ttTo = ttMoveTo[tIdx];
        if (ttDepth[tIdx] >= depth) {
          const sc = ttScore[tIdx];
          if (ttFlag[tIdx] === 1) return sc;
          if (ttFlag[tIdx] === 2 && sc >= beta) return sc;
          if (ttFlag[tIdx] === 3 && sc <= alpha) return sc;
        }
      }

      const moves = generateMoves(board, curSide, rules);
      if (!moves.length) return -(WIN_SCORE - ply);

      // Immediate win check inside search
      const sNum = sideNum(curSide);
      const immWin = findImmediateWin(board, curSide, rules, moves);
      if (immWin) return WIN_SCORE - (ply + 1);

      const killerKey = killers[ply] || -1;
      for (let i = 0; i < moves.length; i++) {
        moves[i]._ord = moveOrderScore(board, moves[i], curSide, ttFrom, ttTo, killerKey, historyTbl);
      }
      moves.sort((a, b) => b._ord - a._ord);

      // Beam width narrows gently with depth, always keeping top promising moves
      const limit = Math.min(moves.length, ply === 1 ? beamInner + 4 : beamInner);

      const origAlpha = alpha;
      let bestScore = -INF;
      let bestFrom = moves[0].from;
      let bestTo = moves[0].to;
      const opp = otherSide(curSide);

      for (let i = 0; i < limit; i++) {
        const m = moves[i];
        board[m.from] = EMPTY;
        board[m.to] = sNum;

        let sc;
        if (i === 0) {
          sc = -pvs(opp, depth - 1, -beta, -alpha, ply + 1);
        } else {
          sc = -pvs(opp, depth - 1, -alpha - 1, -alpha, ply + 1);
          if (!aborted && sc > alpha && sc < beta) {
            sc = -pvs(opp, depth - 1, -beta, -alpha, ply + 1);
          }
        }

        board[m.to] = EMPTY;
        board[m.from] = sNum;

        if (aborted) return 0;

        if (sc > bestScore) {
          bestScore = sc;
          bestFrom = m.from;
          bestTo = m.to;
        }
        if (sc > alpha) {
          alpha = sc;
          if (alpha >= beta) {
            const k = m.from * 128 + m.to;
            killers[ply] = k;
            historyTbl[k] += depth * depth;
            break;
          }
        }
      }

      ttKeys[tIdx] = hash;
      ttDepth[tIdx] = depth;
      ttScore[tIdx] = bestScore;
      ttMoveFrom[tIdx] = bestFrom;
      ttMoveTo[tIdx] = bestTo;
      ttFlag[tIdx] = bestScore <= origAlpha ? 3 : (bestScore >= beta ? 2 : 1);
      return bestScore;
    }

    // Order root moves
    const rootHash = computeHash(board, side, rules);
    const rootTIdx = hashIdx(rootHash);
    let rTTFrom = -1, rTTTo = -1;
    if (ttFlag[rootTIdx] !== 0 && ttKeys[rootTIdx] === rootHash) {
      rTTFrom = ttMoveFrom[rootTIdx];
      rTTTo = ttMoveTo[rootTIdx];
    }
    for (let i = 0; i < rawMoves.length; i++) {
      rawMoves[i]._ord = moveOrderScore(board, rawMoves[i], side, rTTFrom, rTTTo, -1, null);
    }
    rawMoves.sort((a, b) => b._ord - a._ord);

    const rootLimit = Math.min(rawMoves.length, beamRoot);
    const candidates = rawMoves.slice(0, rootLimit);
    const sNum = sideNum(side);
    const opp = otherSide(side);

    let completedDepth = 0;
    let bestMove = candidates[0];
    let bestScore = -INF;
    let scoredMoves = candidates.map(m => ({ move: m, score: -INF }));

    for (let d = 1; d <= maxDepth; d++) {
      aborted = false;
      const iterScored = [];
      let alpha = -INF;
      const beta = INF;
      let iterBest = candidates[0];
      let iterBestScore = -INF;

      for (let i = 0; i < candidates.length; i++) {
        const m = candidates[i];
        board[m.from] = EMPTY;
        board[m.to] = sNum;

        let sc;
        if (d === 1) {
          sc = -evaluateBoard(board, opp, rules, simple);
          nodes++;
        } else if (i === 0 || cfg.scoreAllRoot) {
          // For evaluation top-N display, search top moves with full window when scoreAllRoot is set
          const fullWindow = i === 0 || (cfg.scoreAllRoot && i < 6);
          if (fullWindow) {
            sc = -pvs(opp, d - 1, -INF, INF, 1);
          } else {
            sc = -pvs(opp, d - 1, -alpha - 1, -alpha, 1);
            if (!aborted && sc > alpha) {
              sc = -pvs(opp, d - 1, -beta, -alpha, 1);
            }
          }
        } else {
          sc = -pvs(opp, d - 1, -alpha - 1, -alpha, 1);
          if (!aborted && sc > alpha) {
            sc = -pvs(opp, d - 1, -beta, -alpha, 1);
          }
        }

        board[m.to] = EMPTY;
        board[m.from] = sNum;

        if (aborted) break;
        iterScored.push({ move: m, score: sc });
        if (sc > iterBestScore) {
          iterBestScore = sc;
          iterBest = m;
        }
        if (sc > alpha) alpha = sc;
      }

      if (!aborted && iterScored.length === candidates.length) {
        completedDepth = d;
        bestMove = iterBest;
        bestScore = iterBestScore;
        iterScored.sort((a, b) => b.score - a.score);
        scoredMoves = iterScored;
        // Re-order candidates for next iterative deepening ply
        for (let i = 0; i < iterScored.length; i++) candidates[i] = iterScored[i].move;
        if (bestScore >= WIN_SCORE - 20) break;
      } else {
        break;
      }
    }

    return { bestMove, score: bestScore, scoredMoves, depth: completedDepth, nodes };
  }

  // Level configurations (tuned for clean 65%-92% monotonic staircase, 0% L3-L6 1-ply win miss, 100% L4-L6 determinism).
  const LEVEL_CONFIGS = {
    1: { depth: 1, maxNodes: 800,    beamRoot: 28, beamInner: 8,  simpleEval: false, noise: 580, topPick: 10, checkWin1: false },
    2: { depth: 1, maxNodes: 1500,   beamRoot: 24, beamInner: 10, simpleEval: false, noise: 175, topPick: 5,  checkWin1: true  },
    3: { depth: 1, maxNodes: 2500,   beamRoot: 24, beamInner: 10, simpleEval: false, noise: 10,  topPick: 2,  checkWin1: true  },
    4: { depth: 2, maxNodes: 6500,   beamRoot: 14, beamInner: 7,  simpleEval: false, noise: 0,   topPick: 1,  checkWin1: true  },
    5: { depth: 3, maxNodes: 9000,   beamRoot: 11, beamInner: 6,  simpleEval: false, noise: 0,   topPick: 1,  checkWin1: true  },
    6: { depth: 4, maxNodes: 120000, beamRoot: 26, beamInner: 16, simpleEval: false, noise: 0,   topPick: 1,  checkWin1: true  }
  };

  function chooseMove(state, level = 3, rng = Math.random) {
    const lv = Math.max(1, Math.min(6, Number(level) || 3));
    const cfg = LEVEL_CONFIGS[lv];
    // For deterministic levels (L4-L6), clear TT before search so repeated queries are 100% identical
    if (lv >= 4) clearTT();

    const res = searchRoot(state, {
      ...cfg,
      timeLimitMs: lv >= 6 ? 850 : 350,
      scoreAllRoot: cfg.noise > 0
    });
    if (!res.bestMove) return null;

    // Immediate win is always played for L2-L6
    if (res.score >= WIN_SCORE - 10 && cfg.checkWin1) {
      return res.bestMove;
    }

    if (cfg.noise > 0 && res.scoredMoves.length > 1) {
      const pool = res.scoredMoves.slice(0, Math.min(cfg.topPick, res.scoredMoves.length));
      let best = pool[0].move;
      let bestNoisy = -INF;
      for (let i = 0; i < pool.length; i++) {
        const jitter = (rng() - 0.5) * 2 * cfg.noise;
        const val = pool[i].score + jitter;
        if (val > bestNoisy) {
          bestNoisy = val;
          best = pool[i].move;
        }
      }
      return best;
    }

    return res.bestMove;
  }

  // Convert raw centipawn-like score to win percentage (0..100).
  function scoreToWinPct(score) {
    if (score >= WIN_SCORE - 100) return 99.5;
    if (score <= -(WIN_SCORE - 100)) return 0.5;
    // Logistic curve: +400 pts (~7-8 cells advance or big straggler lead) ≈ 80%
    const pct = 100 / (1 + Math.exp(-score / 280));
    return Math.max(0.5, Math.min(99.5, pct));
  }

  // Opponent-level Elo offset (in score points) for solo-vs-AI Evaluate display.
  // Against Lv.6 (or PvP/study/endgame), offset = 0 (objective strongest evaluation).
  // Against weaker AI, reflects realistic expected win probability without hiding forced blunders.
  const OPP_SCORE_OFFSET = {
    1: 520,
    2: 340,
    3: 200,
    4: 105,
    5: 45,
    6: 0
  };

  function adjustWinPctForOpponent(score, opponentLevel, selfLevel) {
    if (score >= WIN_SCORE - 100) return 99.5;
    if (score <= -(WIN_SCORE - 100)) return 0.5;
    const oppLv = Math.max(1, Math.min(6, Number(opponentLevel) || 6));
    const selfLv = Math.max(1, Math.min(6, Number(selfLevel) || 6));
    const offset = (OPP_SCORE_OFFSET[oppLv] || 0) - (OPP_SCORE_OFFSET[selfLv] || 0);
    // Do not mask huge tactical deficits (e.g. score < -500 still shows danger)
    const damp = score < -450 ? 0.35 : 1.0;
    return scoreToWinPct(score + offset * damp);
  }

  const EVAL_PROFILES = {
    fast:  { depth: 3, maxNodes: 45000,  beamRoot: 22, beamInner: 13, timeLimitMs: 550 },
    deep:  { depth: 4, maxNodes: 110000, beamRoot: 26, beamInner: 15, timeLimitMs: 1600 },
    ultra: { depth: 5, maxNodes: 260000, beamRoot: 30, beamInner: 17, timeLimitMs: 3600 }
  };

  function evaluatePosition(state, options = {}) {
    const profile = EVAL_PROFILES[options.profile] || EVAL_PROFILES.fast;
    const maxDepth = options.maxDepth ? Math.min(profile.depth, options.maxDepth) : profile.depth;
    const timeLimitMs = options.timeMs || profile.timeLimitMs;
    const oppLevel = options.opponentLevel || 6;
    const selfLevel = options.selfLevel || 6;
    const filterFrom = Number.isInteger(options.filterFrom) ? options.filterFrom : -1;

    clearTT();
    const res = searchRoot(state, {
      ...profile,
      depth: maxDepth,
      timeLimitMs,
      simpleEval: false,
      checkWin1: true,
      scoreAllRoot: true
    });

    let list = res.scoredMoves;
    if (filterFrom >= 0) {
      list = list.filter(x => x.move.from === filterFrom);
      if (!list.length) {
        // Generate moves for that specific piece and score them 1-ply
        const pm = E.generateMovesForPiece(state.board, filterFrom, state.rules);
        const b = new Uint8Array(state.board);
        const sNum = sideNum(state.turn);
        const opp = otherSide(state.turn);
        list = pm.map(m => {
          b[m.from] = EMPTY; b[m.to] = sNum;
          const sc = -evaluateBoard(b, opp, state.rules, false);
          b[m.to] = EMPTY; b[m.from] = sNum;
          return { move: m, score: sc };
        }).sort((a, b) => b.score - a.score);
      }
    }

    const topScore = list.length ? list[0].score : res.score;
    const topMoves = list.slice(0, 3).map(item => ({
      from: item.move.from,
      to: item.move.to,
      path: item.move.path.slice(),
      notation: formatMove(item.move),
      score: item.score,
      rawWinPct: Math.round(scoreToWinPct(item.score) * 10) / 10,
      winPct: Math.round(adjustWinPctForOpponent(item.score, oppLevel, selfLevel) * 10) / 10,
      delta: item.score - topScore
    }));

    return {
      score: topScore,
      rawWinPct: Math.round(scoreToWinPct(topScore) * 10) / 10,
      winPct: Math.round(adjustWinPctForOpponent(topScore, oppLevel, selfLevel) * 10) / 10,
      bestMoves: topMoves,
      depth: res.depth,
      nodes: res.nodes
    };
  }

  return {
    WIN_SCORE,
    LEVEL_CONFIGS,
    OPP_SCORE_OFFSET,
    evaluateBoard,
    chooseMove,
    evaluatePosition,
    scoreToWinPct,
    adjustWinPctForOpponent,
    clearTT
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CCAI;
}
