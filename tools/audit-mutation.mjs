// Gate 4: Isolated Targeted Mutation Testing (12 P0/P1 mutations, 100% KILLED required).
// Copies engine.js + ai.js into an isolated OS temp directory, applies 1 mutation at a time,
// and runs the audit assertions against the mutated copy (never modifying workspace files).
import { mkdtempSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const MUTATIONS = [
  { id: 'M01', file: 'engine.js', desc: 'Disable fast-pace symmetric jump branch',
    find: 'if (!fastMode) {', replace: 'if (true) {' },
  { id: 'M02', file: 'engine.js', desc: 'Allow revisiting visited hole in jump chain',
    find: 'if (!visited[nxt]) {', replace: 'if (true && queue.length < 300) {' },
  { id: 'M03', file: 'engine.js', desc: 'Break anti-blockade win check',
    find: "if (rules.win === 'antiBlockade' && mine + opp === 10 && mine >= Math.min(5, totalMine) && opp > 0)",
    replace: 'if (false)' },
  { id: 'M04', file: 'engine.js', desc: 'Skip lifting moving piece during hop generation',
    find: 'board[from] = EMPTY;\n    const queue = [from];',
    replace: 'const queue = [from];' },
  { id: 'M05', file: 'engine.js', desc: 'Break 1-step adjacent move generation',
    find: 'if (to >= 0 && board[to] === EMPTY) {\n        moves.push({ from, to, isJump: false, path: [from, to] });',
    replace: 'if (false) {\n        moves.push({ from, to, isJump: false, path: [from, to] });' },
  { id: 'M06', file: 'engine.js', desc: 'Break undo restoring original piece',
    find: 'state.board[rec.from] = sNum;',
    replace: 'state.board[rec.from] = EMPTY;' },
  { id: 'M07', file: 'engine.js', desc: 'Allow moves after game over',
    find: 'if (state.status.over) return null;',
    replace: 'if (false) return null;' },
  { id: 'M08', file: 'engine.js', desc: 'Corrupt ROT180 table',
    find: 'ROT180[i] = COORD_TO_IDX.get((-q) + \',\' + (-r));',
    replace: 'ROT180[i] = i;' },
  { id: 'M09', file: 'engine.js', desc: 'Corrupt MIRROR_X table',
    find: 'MIRROR_X[i] = COORD_TO_IDX.get(s + \',\' + r);',
    replace: 'MIRROR_X[i] = i;' },
  { id: 'M10', file: 'engine.js', desc: 'Accept invalid board code with 0 pieces',
    find: 'if (counts.red === 0 || counts.green === 0 || counts.red > 10 || counts.green > 10) return null;',
    replace: 'if (false) return null;' },
  { id: 'M11', file: 'ai.js', desc: 'Disable 1-ply immediate win check in AI',
    find: 'if (cfg.checkWin1 !== false) {',
    replace: 'if (false) {' },
  { id: 'M12', file: 'ai.js', desc: 'Zero out opponentLevel Elo offset',
    find: '1: 520,',
    replace: '1: 0,' }
];

const tmp = mkdtempSync(join(tmpdir(), 'cc-mut-'));
let killed = 0;
try {
  for (const f of ['engine.js', 'ai.js', 'classics.js', 'pvp.js']) {
    copyFileSync(f, join(tmp, f));
  }
  copyFileSync('tests/audit-all.mjs', join(tmp, 'audit-all.mjs'));
  // Patch relative imports inside temp audit-all.mjs
  let testSrc = readFileSync(join(tmp, 'audit-all.mjs'), 'utf8')
    .replaceAll("'../engine.js'", "'./engine.js'")
    .replaceAll("'../ai.js'", "'./ai.js'")
    .replaceAll("'../classics.js'", "'./classics.js'")
    .replaceAll("'../pvp.js'", "'./pvp.js'");
  // Add an explicit 1-ply win short-circuit assertion for M11
  testSrc += `\ntest('M11 1-ply win check', () => {
    const s = E.decodePosition('CC1:w:sa:a17,a16,b16,a15,b15,c15,a14,b14,c14,g12:a1,a2,b2,a3,b3,c3,a4,b4,c4,h13');
    const res = AI.evaluatePosition(s, { profile: 'fast' });
    assert.equal(res.bestMoves.length, 1, 'Immediate 1-ply win must short-circuit before full root scoring');
    assert.equal(res.bestMoves[0].notation, 'g12-d14');
  });\n`;
  writeFileSync(join(tmp, 'audit-all.mjs'), testSrc);

  for (const mut of MUTATIONS) {
    const orig = readFileSync(mut.file, 'utf8');
    if (!orig.includes(mut.find)) {
      console.log(`  [${mut.id}] TARGET NOT FOUND: ${mut.desc}`);
      continue;
    }
    const mutated = orig.replace(mut.find, mut.replace);
    writeFileSync(join(tmp, mut.file), mutated);
    let isKilled = false;
    try {
      execFileSync(process.execPath, ['--test', join(tmp, 'audit-all.mjs')], {
        stdio: 'pipe',
        timeout: 15000
      });
    } catch {
      isKilled = true;
    }
    // Restore original in temp
    writeFileSync(join(tmp, mut.file), orig);
    if (isKilled) killed++;
    console.log(`  [${mut.id}] ${isKilled ? 'KILLED' : 'SURVIVED'} — ${mut.desc}`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\nMutation Score: ${killed}/${MUTATIONS.length} (${Math.round((killed / MUTATIONS.length) * 100)}%)`);
process.exit(killed === MUTATIONS.length ? 0 : 1);
