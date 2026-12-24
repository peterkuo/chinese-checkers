# Chinese Checkers 1v1 (`v001`) — Quality Audit Report

Date: 2026-12-25

## 6-Gate Quality Verification Summary

| Gate | Suite / Command | Result | Key Metrics |
| --- | --- | --- | --- |
| **Gate 1: Reference Model Differential** | `node --test tests/audit-all.mjs` | **PASS** | Independent DFS Reference Model vs `engine.js`, 2,000+ plies each for Standard & Fast-Pace, 0 mismatches, cycle-free jump chains |
| **Gate 2: Invariants & Symmetries** | `node --test tests/audit-all.mjs` | **PASS** | 10+10 marble conservation, Undo/Redo exact round-trip, 180° rotation & X-mirror symmetries, notation round-trip, endgame lock |
| **Gate 3: Tactical & Classics Regression** | `node --test tests/audit-all.mjs` | **PASS** | 10/10 `classics.js` games/puzzles verified, Anti-Blockade vs Strict 10 differentiation, `opponentLevel` scaling verified |
| **Gate 4: Isolated Mutation Testing** | `node tools/audit-mutation.mjs` | **PASS** | **12/12 KILLED (100%)** in isolated temp directory |
| **Gate 5: P2P Fault Injection** | `node --test tests/audit-all.mjs` | **PASS** | Rules normalization, assist permissions, room code sanitization, malformed/out-of-turn/loop packet rejection |
| **Gate 6: `webapp-kit` + Dual-Viewport E2E** | `node --test tools/verify.mjs` + Headless Edge CDP | **PASS** | `verify.mjs` 18/18 PASS (18 languages, `offline.html`, `sw.js`, `QrEncode`); Desktop `1280×800` & Mobile `390×844` 0 errors, 0px overflow, QR `<svg>` `188×188` rendered |

## L1–L6 Calibration (`node tools/calibrate-levels.mjs`)

| Metric | Target | Measured | Status |
| --- | --- | --- | --- |
| L2 vs L1 | 65%–92% | **75%** (15W-5L-0D) | PASS |
| L3 vs L2 | 65%–92% | **75%** (15W-5L-0D) | PASS |
| L4 vs L3 | 65%–92% | **85%** (17W-3L-0D) | PASS |
| L5 vs L4 | 65%–92% | **85%** (17W-3L-0D) | PASS |
| L6 vs L5 | 65%–92% | **80%** (16W-4L-0D) | PASS |
| 1-Ply Immediate Win (L3–L6) | 0% miss | **0/4 misses** across L3–L6 | PASS |
| Determinism (L4–L6, 5 repeats) | 100% | **100%** (1 unique move each) | PASS |
| Latency P95 (L1–L5 / L6) | ≤400ms / ≤1000ms | L1–L5: **0.2–4.1ms**, L6: **46.0ms** | PASS |
