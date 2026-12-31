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
- 目前版號：`v003`（Wave 2 棋類 `v2`＋`R163` 護眼配色對齊）。

## Wave 2 修繕紀錄（2026-12-27，`v003`）
- 手機直向改採 5 層 Flex 直列（徹底修復 `.topbar` 67px 雙行與 **`status-bar → #boardSvg` 131px 巨大空白**，間距降至 `≤ 24px`），`#language` 收進 `#helpDialog` 偏好設定頂端、`.menu-stack` 補 `minmax(0, 1fr)` 清零全部 `stability-lint` 警告。
- 新增 `R163` 護眼背景與功能區同步配色（6 組預設色票＋自訂 `<input type="color">`、深色模式棋盤微降亮度 `0.93`）；新增 `#evalBar` 細長勝率條（`position: absolute` 0px 擠移）、終局 `#reviewStrip` 覆盤找 3 大失誤＋迷你 SVG 曲線＋錯題本分頁、猜招 v2（暫停評估、±3% 好手同認）、進行中 `#newGameBtn` 3 秒二次確認（R099）；18 語系全齊。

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

## 審查修繕紀錄（2026-12-26，`v002`）
- **線上 P2P 與觀戰全鏈路修復**：`app.js` 改用 `BoardPvP.createRoom` / `BoardPvP.joinRoom`（修正誤呼叫不存在的 `openSession`）；訪客收到 `sync` 封包自動切入唯讀 `spectator` 模式；`move` 封包補齊回合與 ply 防呆檢查；接通 `#pvpOppAssistBar` 對手輔助提示與 `assistCapToEvalOptions`；認輸鈕補上 3 秒雙擊防誤觸（`R099`）。
- **手機版面釋放與觸控體驗**：移除永遠停用的 `#evalOpponentSelect`，手機 `#playBar` 從 3 列精簡為 2 列（上列 `↶ ↷ ⇅ ◎` 四鈕、下列 `↺ 新局` + `☰ 模式` + 條件式 `evalSelfSelect`，按鈕高度 `44px` 符合 `R100`），釋放 `.board-wrap` 垂直空間並為 121 洞加上 `r="15.5"` 透明點擊感應圓；同機對弈補齊跳法／勝利規則切換；`#helpDialog` 內的 Siri／自動化教學收合進 `<details>`。
- **打譜動畫與評估狀態同步**：`#studyPlayBtn` 自動打譜與 `#studyNextBtn` 補上 `animateMovePath` 分段拋物線跳躍動畫；開新局／重開殘局／殘局開始／接管／匯入／Rematch 同步重算 `evalActive`；18 語系補齊 `pvpOppAssistOn` 與 `pvpResignConfirm`；`tests/audit-all.mjs` 補上 P2P UI 接線防回歸測試。
- **驗證結果**：已重建 `offline.html`（`v002`），`node --test tools/verify.mjs tests/audit-all.mjs`（22/22 PASS）、`stability-lint`（0 error / 0 warn）、`stability-smoke`（5/5 gates PASS）。

## v004 回歸檢查

進入連線房時撤銷舊 AI 計時器。R252 再核對棋局與控制權，避免延遲動作干擾新局。

## 2026-12-29 · wave5 CHINESE-CHECKERS-P2-001、CHINESE-CHECKERS-P2-002

已修正「同機未確認就回退、猜著狀態仍可看到正解」。Chrome 本機與離線版回測及專案驗證 18 項通過，靜態檢查無新增項目。v005 僅本機預覽，未提交、未發布。

## T5 靜態回測 · v005

已處理 clipboard-missing-execcommand、css-top-gap-double-safe-area、hardware-missing-pagehide、lifecycle-audio、moreapps-id-nonstandard。Chrome 網頁與離線版、專案測試 18 項及 strict 通過。沿用本機候選，未提交、未發布。
