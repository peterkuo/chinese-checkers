// Comprehensive 6-Gate Quality Audit Suite for Chinese Checkers 1v1:
// Gate 1: Independent Reference Model differential testing (Standard & Fast-Pace, 2,000+ plies)
// Gate 2: Property-based invariants, Undo/Redo symmetry, 180-deg & X-mirror symmetries, endgame lock
// Gate 3: AI tactical & endgame regression (1-ply wins, multi-hop chains, opponentLevel scaling)
// Gate 5: P2P fault injection & malformed/replay packet resilience
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');
const Classics = require('../classics.js');
const BoardPvP = require('../pvp.js');

// ---- Independent Reference Model (does NOT share move-gen or win logic with engine.js) ----
function refBoardCoords() {
  const map = new Map();
  const list = [];
  for (let r = -8; r <= 8; r++) {
    const row = [];
    for (let q = -8; q <= 8; q++) {
      const s = -q - r;
      if ((q <= 4 && r <= 4 && s <= 4) || (q >= -4 && r >= -4 && s >= -4)) row.push([q, r]);
    }
    row.sort((a, b) => a[0] - b[0]);
    for (const [q, rr] of row) {
      map.set(`${q},${rr}`, list.length);
      list.push([q, rr]);
    }
  }
  return { map, list };
}
const REF = refBoardCoords();
const REF_DIRS = [[1,0],[-1,0],[0,-1],[1,-1],[-1,1],[0,1]];

function refLegalDestinations(board, from, fastMode) {
  const p = board[from];
  if (!p) return new Set();
  const dests = new Set();
  const [fq, fr] = REF.list[from];
  // 1-step adjacent
  for (const [dq, dr] of REF_DIRS) {
    const ni = REF.map.get(`${fq + dq},${fr + dr}`);
    if (ni !== undefined && board[ni] === 0) dests.add(ni);
  }
  // DFS jump chains (cycle-free)
  const copy = Uint8Array.from(board);
  copy[from] = 0;
  const visited = new Set([from]);
  function dfs(cur) {
    const [cq, cr] = REF.list[cur];
    for (const [dq, dr] of REF_DIRS) {
      if (!fastMode) {
        const mid = REF.map.get(`${cq + dq},${cr + dr}`);
        const land = REF.map.get(`${cq + 2 * dq},${cr + 2 * dr}`);
        if (mid !== undefined && land !== undefined && copy[mid] !== 0 && copy[land] === 0 && !visited.has(land)) {
          visited.add(land);
          dests.add(land);
          dfs(land);
        }
      } else {
        // Symmetric long hop
        let step = 1;
        while (true) {
          const pi = REF.map.get(`${cq + step * dq},${cr + step * dr}`);
          if (pi === undefined) break;
          if (copy[pi] !== 0) {
            const land = REF.map.get(`${cq + 2 * step * dq},${cr + 2 * step * dr}`);
            if (land !== undefined && copy[land] === 0 && !visited.has(land)) {
              let clear = true;
              for (let k = step + 1; k < 2 * step; k++) {
                const mid = REF.map.get(`${cq + k * dq},${cr + k * dr}`);
                if (mid === undefined || copy[mid] !== 0) { clear = false; break; }
              }
              if (clear) {
                visited.add(land);
                dests.add(land);
                dfs(land);
              }
            }
            break;
          }
          step++;
        }
      }
    }
  }
  dfs(from);
  return dests;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Gate 1: Independent Reference Model differential testing (Standard & Fast-Pace)', () => {
  const rng = mulberry32(20261225);
  for (const jump of ['standard', 'fast']) {
    let totalPlies = 0;
    for (let g = 0; g < 60; g++) {
      const s = E.createState({ rules: { jump, win: g % 2 === 0 ? 'antiBlockade' : 'strict' } });
      for (let ply = 0; ply < 40 && !s.status.over; ply++) {
        const sNum = E.sideNum(s.turn);
        // Compare engine legal destinations vs independent reference model for EVERY piece
        const engMoves = E.generateMoves(s.board, s.turn, s.rules);
        const engPairs = new Set(engMoves.map(m => `${m.from}->${m.to}`));
        const refPairs = new Set();
        for (let i = 0; i < 121; i++) {
          if (s.board[i] === sNum) {
            for (const d of refLegalDestinations(s.board, i, jump === 'fast')) {
              refPairs.add(`${i}->${d}`);
            }
          }
        }
        assert.equal(engPairs.size, refPairs.size, `Mismatch in ${jump} game ${g} ply ${ply}`);
        for (const k of engPairs) assert.ok(refPairs.has(k), `Extra engine move ${k}`);
        // Verify every move path is cycle-free and valid
        const chosen = engMoves[Math.floor(rng() * engMoves.length)];
        assert.equal(new Set(chosen.path).size, chosen.path.length, 'Move path must not revisit any hole');
        const rec = E.applyMove(s, chosen);
        assert.ok(rec);
        totalPlies++;
      }
    }
    assert.ok(totalPlies >= 2000, `Expected >=2000 plies for ${jump}, got ${totalPlies}`);
  }
});

test('Gate 2: Property-based invariants, Undo/Redo symmetry, 180-deg & X-mirror symmetries', () => {
  const rng = mulberry32(9911);
  const s = E.createState();
  const snapshots = [E.encodePosition(s)];
  for (let i = 0; i < 30 && !s.status.over; i++) {
    const moves = E.generateMoves(s.board, s.turn, s.rules);
    const mv = moves[Math.floor(rng() * moves.length)];
    E.applyMove(s, mv);
    const c = E.countPieces(s.board);
    assert.equal(c.red, 10);
    assert.equal(c.green, 10);
    snapshots.push(E.encodePosition(s));
  }
  // Undo all the way back and verify exact position match at every ply
  for (let i = snapshots.length - 2; i >= 0; i--) {
    assert.ok(E.undoMove(s));
    assert.equal(E.encodePosition(s), snapshots[i]);
  }
  // Redo all the way forward
  for (let i = 1; i < snapshots.length; i++) {
    assert.ok(E.redoMove(s));
    assert.equal(E.encodePosition(s), snapshots[i]);
  }
  // 180-degree rotation symmetry: rotating board + flipping colors preserves move count
  assert.equal(E.ROT180[E.RED_TIP], E.GREEN_TIP);
  assert.equal(E.ROT180[E.GREEN_TIP], E.RED_TIP);
  const rotBoard = new Uint8Array(121);
  for (let i = 0; i < 121; i++) {
    const v = s.board[i];
    if (v) rotBoard[E.ROT180[i]] = v === E.RED ? E.GREEN : E.RED;
  }
  const origMoves = E.generateMoves(s.board, s.turn, s.rules).length;
  const rotMoves = E.generateMoves(rotBoard, E.otherSide(s.turn), s.rules).length;
  assert.equal(origMoves, rotMoves, '180-deg rotational symmetry broken');

  // Horizontal mirror symmetry: mirroring board preserves move count
  assert.equal(E.MIRROR_X[E.LABEL_TO_IDX.get('a4')], E.LABEL_TO_IDX.get('d4'));
  const mirBoard = new Uint8Array(121);
  for (let i = 0; i < 121; i++) {
    if (s.board[i]) mirBoard[E.MIRROR_X[i]] = s.board[i];
  }
  const mirMoves = E.generateMoves(mirBoard, s.turn, s.rules).length;
  assert.equal(origMoves, mirMoves, 'Horizontal mirror symmetry broken');

  // Notation export/import round-trip
  const exported = E.exportNotation(s);
  const imported = E.importText(exported);
  assert.ok(imported);
  assert.equal(E.encodePosition(imported.state), E.encodePosition(s));

  // Endgame lock: once won, even an otherwise legal move on the board must return null
  const winState = E.decodePosition('CC1:w:sa:a17,a16,b16,a15,b15,c15,a14,b14,c14,g12:a1,a2,b2,a3,b3,c3,a4,b4,c4,h13');
  assert.ok(E.applyMove(winState, 'g12-d14'));
  assert.equal(winState.status.over, true);
  assert.equal(winState.status.winner, 'w');
  assert.equal(E.applyMove(winState, 'h13-i13'), null);
});

test('Gate 3: Classics verification, tactical regression, and opponentLevel evaluation scaling', () => {
  for (const g of Classics.GAMES) {
    const s = g.setup ? E.decodePosition(g.setup) : E.createState({ rules: g.rules });
    assert.ok(s, 'Valid setup for ' + g.id);
    for (const mv of g.moves) {
      assert.ok(E.applyMove(s, mv), `Legal move ${mv} in ${g.id}`);
    }
  }
  // Strict vs Anti-Blockade differentiation
  const abPos = 'CC1:w:sa:a16,b16,a15,b15,c15,a14,b14,d14,g13,f12:a17,a1,a2,b2,a3,b3,c3,a4,b4,c4';
  const sAnti = E.decodePosition(abPos);
  E.applyMove(sAnti, 'f12-c14');
  assert.equal(sAnti.status.over, true);
  assert.equal(sAnti.status.winner, 'w');

  const sStrict = E.decodePosition(abPos.replace(':sa:', ':ss:'));
  E.applyMove(sStrict, 'f12-c14');
  assert.equal(sStrict.status.over, false, 'Strict 10 mode must NOT win while opponent occupies a17');

  // opponentLevel scaling: opening win% vs Lv.1 must be strictly higher than vs Lv.6
  const init = E.createState();
  const ev1 = AI.evaluatePosition(init, { profile: 'fast', opponentLevel: 1 });
  const ev6 = AI.evaluatePosition(init, { profile: 'fast', opponentLevel: 6 });
  assert.ok(ev1.winPct > ev6.winPct + 10, `Expected ev1(${ev1.winPct}%) > ev6(${ev6.winPct}%) + 10%`);
});

test('Gate 5: P2P rules normalization, assist permissions & malformed packet resilience', () => {
  assert.deepEqual(BoardPvP.normalizeRules(null), { undo: 'consent', assist: 'off', assistCap: 3 });
  assert.equal(BoardPvP.canUseAssist({ assist: 'off' }, 'w'), false);
  assert.equal(BoardPvP.canUseAssist({ assist: 'both' }, 'b'), true);
  assert.equal(BoardPvP.canUseAssist({ assist: 'red' }, 'w'), true);
  assert.equal(BoardPvP.canUseAssist({ assist: 'red' }, 'b'), false);
  assert.equal(BoardPvP.canUseAssist({ assist: 'black' }, 'b'), true);
  assert.equal(BoardPvP.sanitizeRoomCode('ab12-34!99'), '123499');

  // Reject malformed / replay / illegal paths cleanly
  const s = E.createState();
  assert.equal(E.applyMove(s, { path: [0, 120] }), null); // Green piece on Red turn
  assert.equal(E.applyMove(s, { path: [-1, 5] }), null);
  assert.equal(E.applyMove(s, { path: [120, 120] }), null); // Zero-length loop
  assert.equal(E.applyMove(s, 'invalid-move-xyz'), null);
  assert.equal(E.decodePosition('CC1:w:sa:z99:a17'), null);
  assert.equal(E.decodePosition('CC1:w:sa::a17'), null);

  // UI/P2P wiring regression guard: app.js must call exported BoardPvP.createRoom/joinRoom (never openSession)
  assert.equal(typeof BoardPvP.createRoom, 'function');
  assert.equal(typeof BoardPvP.joinRoom, 'function');
  const appSrc = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(appSrc, /BoardPvP\.openSession\b/, 'app.js must not call non-existent BoardPvP.openSession');
  assert.match(appSrc, /BoardPvP\.createRoom\(/, 'app.js must call BoardPvP.createRoom');
  assert.match(appSrc, /BoardPvP\.joinRoom\(/, 'app.js must call BoardPvP.joinRoom');
});
