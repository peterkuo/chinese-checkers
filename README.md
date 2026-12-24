# Chinese Checkers 1v1（中國跳棋）

[Open Chinese Checkers 1v1](https://peterkuo.github.io/chinese-checkers/) · [More apps by TaiOne](https://peterkuo.github.io/webApps/)

Calm, minimal, offline-first 121-hole Chinese Checkers (Sternhalma) 1v1 web app by TaiOne. Works on iPhone, iPad, Android phones and tablets, and desktop browsers.

## Features
- **Classic 121-Hole Hexagram Board**: 10 vs 10 marbles (Red vs Green) with smooth segment-by-segment hop animations, hover jump-chain previews, optional coordinates, subtle click sounds, and 3 board themes (Warm Maple, Calm Sage, Soft Slate).
- **Full Variant Support**:
  - Jump rules: **Standard** adjacent chain hops & **Fast-Pace** symmetric long-distance hops.
  - Win rules: **Anti-Blockade** (default) & **Strict 10-hole fill**.
  - Rule parameters sync across `CC1` position codes, move notation, share links, endgame setup, and P2P rooms.
- **6-Level Calibrated Pure-JS AI**: PVS Alpha-Beta + Zobrist TT + full jump-chain generator, calibrated via `tools/calibrate-levels.mjs` (deterministic L4–L6, 0% 1-ply win miss L3–L6).
- **Evaluate (`◎`)**: Top-3 move arrows and win-rate display calibrated to opponent difficulty (`opponentLevel`) in solo mode.
- **Study Library & Endgame Setup**: 10 verified openings, multi-hop chains, Fast-Pace studies, and endgame puzzles with guess-the-move and takeover; interactive board editor with QR & link sharing.
- **Save / Load Notation**: Export or paste-import `CC1` position codes and coordinate jump-chain notation (`.txt`).
- **Two-Player Match**: Same-device tabletop mode (with optional auto-flip on phones) and zero-server WebRTC P2P rooms (4-digit code, QR scan, up to 8 read-only spectators, mutual-consent undo & AI assist).
- **18 Languages**: Automatic browser language detection with fallback to English and direct `?lang=` links (e.g. [繁體中文](https://peterkuo.github.io/chinese-checkers/?lang=zh-TW)).

## Install, Updates & Offline Use
- **Add to Home Screen**: On iPhone/iPad, open in Safari and choose **Share → Add to Home Screen**. On Android, use Chrome → **⋮ → Install** or **Add to Home screen**. Open once while online to cache the app.
- **Updating**: Regular browser tabs check automatically on open or reload. Installed Home Screen apps keep their saved release until you tap **? → Check for updates and install**.
- **Standalone Offline HTML**: Press **Ctrl+S** / **⌘S** or tap **? → Download offline HTML** to save a portable single-file copy that stays fixed at its downloaded version even when online. Past published releases are archived on demand under **? → Version history**.

## Privacy & Limitations
- Game state and preferences are stored only in your browser's `localStorage` on this device.
- On the official GitHub Pages site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/chinese-checkers/` with a fixed title and random cache buster. URL parameters, fragments, room codes, and board data are never sent. Local previews, offline launches, and downloaded HTML files skip counting.
- Online 2-player rooms connect peers directly via WebRTC using public PeerJS signaling (`wss://0.peerjs.com/peerjs`) and STUN servers. Signaling is only used while connecting; game moves are not stored by this app on any server. Strict corporate NAT/firewalls may block P2P connections.
- P2P multiplayer and checking for updates require internet access. Core solo play, same-device play, study library, endgame setup, and notation import/export work fully offline.

## Local Development

Use Node.js 22.15+ or 24+ and Git from the project root.

```powershell
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/audit-all.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4208
```

## Author & License
Created under the pen name **TaiOne**. Licensed under the [MIT License](LICENSE) © 2026 TaiOne.
