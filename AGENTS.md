# Chinese Checkers 1v1 專案規則

本專案沿用上層共用規範 `../webapp-kit/AGENTS.md`（備援快照見 `docs/WEBAPP-RULES.md`）與二人對戰棋類共通規範 `../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md`。

## 專案定位與規則摘要

- **產品名稱**：`chinese-checkers`（繁中「中國跳棋」、英文「Chinese Checkers」）。
- **裝置定位**：一般全裝置，手機直向與桌機橫向雙欄兼顧（`390×844` 與 `1280×800` 皆 0px 水平溢出）。
- **核心設計與玩法變體**：
  - 經典六角星 121 洞盤面、紅方（先手）對綠方（後手）各 10 顆棋子對向衝鋒。
  - **跳躍規則選項**：預設「標準連跳（Standard）」，可切換「遠距對稱大跳（Fast-Pace）」。
  - **終局判定選項**：預設「防堵死（Anti-Blockade）」，可切換「嚴格佔滿 10 洞（Strict 10）」。
  - 規則參數同步編入 `CC1` 盤面碼、座標連跳棋譜、分享／殘局網址與 P2P 開房。
  - 支援連跳路徑懸停高亮、逐段拋物線跳躍動畫、Web Audio 落子音效（可於 `?` 關閉）與 3 款護眼盤面主題。
  - 完整交付棋類憲法 10 項清單（名局打譜、擺殘局、存／讀棋譜含貼上匯入、二人電腦輔助含線上同意、`opponentLevel` 依對手實力算勝率、可捲動棋譜、悔棋／前進／獨立分享鍵、P2P 4 碼開房＋QR＋觀戰、L1–L6 校準、變體規則全鏈路同步）。

## 常用指令

```powershell
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/audit-all.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4186 --lan <LAN_IP>
```
