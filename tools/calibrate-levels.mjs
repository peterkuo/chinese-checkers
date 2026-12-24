// Headless L1-L6 AI Level Calibration Gate for Chinese Checkers 1v1.
// Verifies:
// 1. Monotonic adjacent win rates (L2>L1, L3>L2, L4>L3, L5>L4, L6>L5) within 65%-92%
// 2. 0% 1-ply immediate win miss rate for L3-L6
// 3. 100% determinism for L4-L6 across 5 repeated calls on identical positions
// 4. Latency bounds: L1-L5 P95 <= 400ms, L6 P95 <= 1000ms
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Generate 10 distinct balanced 2-ply opening positions (seed-fixed) so each pair plays 20 color-swapped games.
function buildOpenings() {
  const openings = [];
  const init = E.createState();
  const wMoves = E.generateMoves(init.board, 'w', init.rules);
  for (let i = 0; i < 10; i++) {
    const s = E.createState();
    const wm = wMoves[i % wMoves.length];
    E.applyMove(s, wm);
    const bMoves = E.generateMoves(s.board, 'b', s.rules);
    const bm = bMoves[(i * 3 + 1) % bMoves.length];
    E.applyMove(s, bm);
    openings.push(E.encodePosition(s));
  }
  return openings;
}

function playMatch(startCode, lvW, lvB, seed, latencies) {
  const rng = mulberry32(seed);
  const s = E.decodePosition(startCode);
  let plies = 0;
  while (!s.status.over && plies < 180) {
    const lv = s.turn === 'w' ? lvW : lvB;
    const t0 = performance.now();
    const mv = AI.chooseMove(s, lv, rng);
    const dt = performance.now() - t0;
    latencies[lv].push(dt);
    if (!mv) break;
    E.applyMove(s, mv);
    plies++;
  }
  if (s.status.over && s.status.winner !== 'draw') {
    return s.status.winner;
  }
  // Adjudicate rare ply-cap tie by progress distance
  const pw = E.progressStats(s.board, 'w').sum;
  const pb = E.progressStats(s.board, 'b').sum;
  if (pw < pb) return 'w';
  if (pb < pw) return 'b';
  return 'draw';
}

const openings = buildOpenings();
const latencies = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
const pairs = [[2, 1], [3, 2], [4, 3], [5, 4], [6, 5]];
const pairResults = [];
let allPass = true;

console.log('=== 1. Adjacent Level Monotonicity (20 games/pair, 10 openings x color swap) ===');
for (const [hi, lo] of pairs) {
  let hiWins = 0, loWins = 0, draws = 0;
  for (let i = 0; i < openings.length; i++) {
    // Game A: hi plays Red ('w')
    const rA = playMatch(openings[i], hi, lo, 1000 * hi + i * 2 + 1, latencies);
    if (rA === 'w') hiWins++; else if (rA === 'b') loWins++; else draws++;
    // Game B: hi plays Green ('b')
    const rB = playMatch(openings[i], lo, hi, 1000 * hi + i * 2 + 2, latencies);
    if (rB === 'b') hiWins++; else if (rB === 'w') loWins++; else draws++;
  }
  const score = (hiWins + draws * 0.5) / (openings.length * 2);
  const pct = Math.round(score * 1000) / 10;
  const ok = pct >= 65 && pct <= 92;
  if (!ok) allPass = false;
  pairResults.push({ pair: `L${hi} vs L${lo}`, hiWins, loWins, draws, pct, ok });
  console.log(`  L${hi} vs L${lo}: ${hiWins}W-${loWins}L-${draws}D (${pct}%) [${ok ? 'PASS' : 'FAIL (target 65%-92%)'}]`);
}

console.log('\n=== 2. 1-Ply Immediate Win Detection (L3-L6 must be 0% miss) ===');
const winPuzzles = [
  'CC1:w:sa:a17,a16,b16,a15,b15,c15,a14,b14,c14,g12:a1,a2,b2,a3,b3,c3,a4,b4,c4,h13',
  'CC1:w:sa:a16,b16,a15,b15,c15,a14,b14,d14,g13,f12:a17,a1,a2,b2,a3,b3,c3,a4,b4,c4',
  'CC1:b:sa:a17,a16,b16,a15,b15,c15,a14,b14,c14,g5:a1,a2,b2,a3,b3,c3,a4,b4,c4,h5',
  'CC1:w:fa:a17,a16,b16,a15,b15,c15,a14,b14,c14,g12:a1,a2,b2,a3,b3,c3,a4,b4,c4,h13'
];
for (const lv of [3, 4, 5, 6]) {
  let misses = 0;
  for (const code of winPuzzles) {
    const s = E.decodePosition(code);
    const m = AI.chooseMove(s, lv, mulberry32(42));
    E.applyMove(s, m);
    if (!s.status.over || s.status.winner !== E.otherSide(s.turn)) misses++;
  }
  const ok = misses === 0;
  if (!ok) allPass = false;
  console.log(`  L${lv}: ${misses}/${winPuzzles.length} misses [${ok ? 'PASS' : 'FAIL'}]`);
}

console.log('\n=== 3. Determinism Check (L4-L6, 5 repeats) ===');
const detState = E.decodePosition('CC1:w:sa:d8,e8,f8,d7,e7,g7,g6,h5,a4,a2:c15,a14,b14,c14,f12,e11,f11,e10,d9,f7');
for (const lv of [4, 5, 6]) {
  const moves = new Set();
  for (let r = 0; r < 5; r++) {
    moves.add(E.formatMove(AI.chooseMove(detState, lv)));
  }
  const ok = moves.size === 1;
  if (!ok) allPass = false;
  console.log(`  L${lv}: ${moves.size} unique move(s) (${[...moves].join(', ')}) [${ok ? 'PASS' : 'FAIL'}]`);
}

console.log('\n=== 4. Latency P95 Check (L1-L5 <= 400ms, L6 <= 1000ms) ===');
for (const lv of [1, 2, 3, 4, 5, 6]) {
  const arr = latencies[lv].slice().sort((a, b) => a - b);
  const p95 = arr.length ? Math.round(arr[Math.floor(arr.length * 0.95)] * 10) / 10 : 0;
  const limit = lv === 6 ? 1000 : 400;
  const ok = p95 <= limit;
  if (!ok) allPass = false;
  console.log(`  L${lv}: P95 = ${p95}ms (limit ${limit}ms, n=${arr.length}) [${ok ? 'PASS' : 'FAIL'}]`);
}

console.log('\nOVERALL:', allPass ? 'ALL CALIBRATION GATES PASSED' : 'NEEDS TUNING');
process.exit(allPass ? 0 : 1);
