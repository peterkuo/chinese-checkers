# 專案交接（Chinese Checkers 1v1）

## 目標與使用情境
- 獨立純靜態離線優先 Web App「中國跳棋 1v1（`chinese-checkers`）」，支援手機直向與桌機雙欄對弈。
- 完整對齊 `TWO-PLAYER-GAME-SPEC.md` 10 項棋類憲法清單與 `xiangqi` 母版體驗。

## 使用者已確認的偏好、專案例外及原因
- **全玩法支援**：預設「標準相鄰隔一子連跳（Standard）」＋「防堵死（Anti-Blockade）」，並於 `☰ 模式`／開局／擺殘局／P2P 開房提供切換「遠距對稱大跳（Fast-Pace）」與「嚴格佔滿 10 洞（Strict 10）」，全鏈路同步編入 `CC1` 盤面碼、棋譜匯出、分享網址與差分驗證。
- **單一輕量版（MIT）**：純 JS（BFS/DFS 連跳生成＋前進勢能／落後子懲罰＋Zobrist TT＋PVS Alpha-Beta）已達高強度且 L6 P95 僅 46ms，不另出 `*-master`。
- **棋子配色**：暖米白 `#f4f1e8` 底色上採朱紅 `#b83a2d`（先手）對深松綠 `#2f5d4b`（後手），並於 `?` 偏好設定提供 3 款護眼盤面主題（暖楓米木／靜謐青苔／柔霧灰藍）。

## 檔案分工、資料保存、版本與快取機制
- `engine.js`：121 洞六角星座標與規則引擎、標準／大跳連跳生成、防堵死／嚴格佔滿判定、`CC1` 盤面碼與座標棋譜進出口、Undo/Redo、Zobrist 雜湊。
- `ai.js`：6 級 PVS Alpha-Beta 搜尋、`opponentLevel` 勝率估算與 `evaluatePosition`。
- `classics.js`：10 則經引擎驗證的開局、搭橋連跳、Fast-Pace 與殘局／防堵死題庫。
- `pvp.js` / `qr.js`：零伺服器 PeerJS WebRTC P2P（4 碼房號＋最多 8 人唯讀觀戰）與離線 SVG QR 產生器。
- `app.js` / `index.html` / `style.css` / `locales.js`：121 洞 SVG 互動盤面、懸停連跳路徑預覽、逐段拋物線跳躍動畫、Web Audio 落子聲與 18 語系 UI。
- 目前版號：`v001`（正式發布收尾中；先完成本機 Git 提交，隨後推送 GitHub Pages 與同步 `webApps` / Local 清單）。

## 單檔離線版產生與驗收、授權和素材來源
- 以 `node tools/offline.mjs` 產生 `offline.html`；全站零外部字型／圖片素材，圖示由 `tools/icons.mjs` 程式繪製，採 MIT License © 2026 TaiOne。

## 本機預覽、測試、建置及發布指令
```powershell
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/audit-all.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4208
```

## 已測項目與結果、實機待測項目
- 已通過 `tools/verify.mjs`（18/18）、`tests/audit-all.mjs`（4/4）、`tools/audit-mutation.mjs`（12/12 KILLED）、`tools/calibrate-levels.mjs`（全綠燈）與 Headless Edge 桌機 `1280×800`＋手機 `390×844` 雙視窗 E2E（詳見 `AUDIT_REPORT.md`）。
- 本機預覽伺服器已關閉；待發布前已完成 `sitemap.xml`（19 網址）、`robots.txt`、`README.md` 完整說明及 `site.js` `canApplyUpdate()` 防呆補齊。

## 已知限制與下一步
- 依使用者 2026-12-25 明確授權執行 Git 本機提交、推送 GitHub Pages、同步公開目錄 `webApps` 與 Local 清單。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/chinese-checkers](https://github.com/peterkuo/chinese-checkers)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/chinese-checkers/](https://peterkuo.github.io/chinese-checkers/)（`main` / `/` 已啟用）
- **交付版本**：`v001`（程式提交 `e82a66afce05b96c5c601bfa803fd18862a6d393`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。
