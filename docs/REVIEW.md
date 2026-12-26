# 產品評審團審查意見：`chinese-checkers`

> 修繕進度：已於 v002 完成 Top 3 與關鍵 Bug 修繕
> 審閱日期：2026-12-26｜審閱模式：多觀點產品評審團（唯讀審閱，未修改任何程式碼）
> 綜合評分：**78 / 100**（🟡 75-89 堪用待打磨）｜美學 88 · 介面合理性 74 · 極簡 76 · 傳播 72 · 護城河 90
> 一句總評：單機引擎、6 級 AI 校準與無印護眼視覺已是準精品，但線上 P2P 竟然因為呼叫了不存在的 BoardPvP.openSession 而全線癱瘓，還留著幾處死掉的 UI 接線，像一輛裝了頂級引擎卻忘記插上點火鑰匙的跑車。

---

## 1. 一句總評與五維短評

- **一句總評**：單機引擎、6 級 AI 校準與無印護眼視覺已是準精品，但線上 P2P 竟然因為呼叫了不存在的 `BoardPvP.openSession` 而全線癱瘓，還留著幾處死掉的 UI 接線，像一輛裝了頂級引擎卻忘記插上點火鑰匙的跑車。

| 評審維度 | 分數 | 一句短評 |
| --- | --- | --- |
| 🎨 **美學（Aesthetics）** | **88** | 暖楓米木底搭配朱紅／深松綠立體玻璃彈珠質感極佳，三款護眼主題克制耐看，唯獨評估開啟時多出灰色停用下拉略顯突兀。 |
| 🖐️ **介面合理性（UX Ergonomics）** | **74** | 懸停連跳號碼預覽與分段拋物線動畫極爽，但線上 P2P 點擊即爆、手機三列底欄壓縮棋盤、且棋盤無鍵盤操作支援。 |
| ✂️ **極簡（KISS Minimalism）** | **76** | 基礎對局主畫面克制，但開啟評估後的雙小下拉、`?` 內的 Siri 工程師教學，以及分享鍵直接彈出肥大匯入匯出框都偏囉嗦。 |
| 🚀 **傳播（Virality）** | **72** | 具備 `CC1` 盤面碼、SVG QR、棋譜匯出與 4 碼房號設計，架構滿分，可惜核心「線上邀戰開房」目前實測直接報錯打不開。 |
| 🛡️ **差異化護城河（Moat）** | **90** | 同時囊括「標準／Fast-Pace 遠距大跳」與「防堵死／嚴格 10 洞」，搭配 46ms L6 純 JS AI 與防堵死殘局題庫，競品極難複製。 |

---

## 2. 七問直擊

### 賣點是什麼？
- **核心賣點**：**離線優先、零廣告且規則最完整的 1v1 中國跳棋訓練與對弈器**——整合「標準連跳／Fast-Pace 遠距大跳」與「防堵死／嚴格 10 洞」，加上針對對手難度校準勝率的「◎ 評估」教練箭頭與 10 則連跳題庫。
- **最受益族群**：想認真練連跳搭橋與殘局收官的進階跳棋玩家、想用手機隨手跟親友同機對戰（支援自動翻轉）的人，以及需要離線純淨棋盤的通勤族。
- **賣點隱憂**：多數人對中國跳棋的印象是「4～6 人派對混戰」，本作刻意做 1v1 策略版卻沒有在標題副標或 `studyLibrary` 之外強調「1v1 競技／防堵死／Fast-Pace」的獨特樂趣，新訪客第一眼很容易誤以為只是普通陽春單機跳棋。

### 功能有達到宣稱嗎？（功能核實）
逐條比對 `README.md`、`docs/HANDOFF.md`、HTML 元素與實際 JS 後，抓出** 1 個致命阻塞 Bug 與 4 處漏接／半成品**：

1. **【致命 Bug】線上 P2P 開房與加入房號 100% 癱瘓**：
   - `pvp.js` 最後實際匯出的工廠方法是 `BoardPvP.createRoom(...)` 與 `BoardPvP.joinRoom(...)`，**根本沒有匯出 `openSession`**。
   - 然而 `app.js` 的 `startOnlineHost()` 與 `startOnlineJoin()` 卻直接呼叫 `BoardPvP.openSession('host', ...)` 與 `BoardPvP.openSession('guest', ...)`！只要在介面上點 `#pvpCreateBtn`（建立房間）、`#pvpJoinBtn`（加入房間）或帶 `?room=1234` 進房，立刻拋出 `TypeError: BoardPvP.openSession is not a function`。因為單元測試只測 `pvp.js` 沒測 `app.js` 點擊流程，導致這個致命傷漏網至今。
2. **【半成品】P2P 觀戰（最多 8 人唯讀）無法進入觀戰模式**：
   - `pvp.js` 雖然在房主端實作了 `handleSpectatorOffer`，但第 3 位訪客連線後，`pvp.js` 的 `wireDataChannel` 仍只觸發 `onStatus('connected')`，永遠不會觸發 `app.js` 期待的 `st === 'spectating'`。結果第 3 位訪客收到 `sync` 封包時，因 `mode` 仍停留在 `'pvp'` 而非 `'spectator'`，直接被 `handlePvpMessage` 忽略，畫面卡在空盤。
3. **【孤兒元件】`#pvpOppAssistBar` 永遠隱藏未接線**：
   - `index.html` 放置了 `<div id="pvpOppAssistBar" class="pvp-opp-assist" hidden></div>`，但 `app.js` 除了在 `closePvp()` 把它重設為 `hidden = true` 外，完全沒有任何地方通知對手或渲染此提示列。
4. **【邏輯漏洞】P2P 走法校驗與開局評估狀態不同步**：
   - `handlePvpMessage` 收到 `msg.type === 'move'` 直接呼叫 `E.applyMove(state, { path: msg.path })`，未驗證是否確實輪到對方回合（若封包重複或狀態錯位會吃進非法回合）。
   - `pvp.js` 規範了 `assistCap` 與 `assistCapToEvalOptions`，但 `app.js` 未接線，對戰開啟輔助時仍直接跑玩家本機的 `prefs.evalProfile`。
   - 開啟 `◎ 評估` 後若點 `#newGameBtn` 開新局或由 `#setupStartBtn` 開始殘局，按鈕保持 `aria-pressed="true"` 卻清除了 `evalResult` 也未重新計算，造成按鈕亮著但棋盤沒有箭頭的假開啟狀態。
5. **已充分兌現的宣稱**：
   - `engine.js` 121 洞軸座標、無環 BFS 連跳生成、Standard 與 Fast-Pace 對稱長跳、Anti-Blockade 與 Strict 10 判定、`CC1` 編碼／棋譜進出口與 Undo/Redo 皆紮實無誤。
   - `ai.js` L1–L6 階梯強度、確定性與 `opponentLevel` 勝率偏移運作正常，10 則 `classics.js` 棋譜全數經過引擎驗證。

### 操作方式、任務流程與介面配置合理且最佳化了嗎？
- **端到端主流程（打開 → 下棋 → 評估 → 重來）**：
  - 首屏 0 遮罩、1 秒可直接選紅子開跳，選子後立即標出單步與多段連跳目標，多段目標圓點內還直接顯示跳躍步數（如 `3`、`5`），桌機滑鼠懸停會即時畫出橘色虛線中繼站順序，手感極佳。
  - **但手機版棋盤被底欄壓小**：`#playBar` 在手機版為 3 列垂直網格（`.move-slot` + `.eval-slot` + `.end-slot`），加上頂部常折行的 `.topbar`、`status-bar` 與 `moveLog`，逼得 `.board-wrap` 用 `100dvh - 210px` 限縮尺寸，在 6 吋手機上 121 洞圓點偏小、手指容易誤觸相鄰棋洞。
  - **假可選下拉佔位**：按下 `#evalBtn`（`◎ 評估`）後，第二列會冒出 `#evalSelfSelect` 和 `#evalOpponentSelect`，但 `#evalOpponentSelect` 在 `app.js` 被寫死 `disabled = true`，僅重複顯示頂部 `#levelSelect` 已有的對手難度，既佔寬度又讓人誤以為可調。
  - **分享動線過重**：頂部 `#quickShareBtn`（向右彎的轉寄箭頭，語意不夠直覺）一點開就直接彈出包含 5 個匯出卡＋文字框匯入＋檔案上傳的 `#ioDialog`；單純想分享這盤棋給朋友或掃 QR，得在擁擠的對話框裡找按鈕。
  - **「同機對弈」選項不對稱**：`#pvpPaneLocal` 只有「棋盤方向」與「AI 輔助」，無法像開新局或開房一樣直接選「標準／Fast-Pace」與「防堵死／嚴格 10 洞」，必須先退回開新局改好再切回來。
  - **無障礙／桌面鍵盤流缺口**：`#boardSvg` 設了 `role="application"`，但 121 個棋洞 `<g>` 完全沒有 `tabindex` 與方向鍵／Enter 操作邏輯，桌機純鍵盤無法下棋。

### KISS 了嗎？最簡了嗎？
- **基本克制但細節不夠純粹**：主畫面保留高頻操作是對的，但還有 3 處明顯可砍／可收：
  1. `#evalOpponentSelect` 在單人模式下直接移除，只保留 `#evalSelfSelect`（或合併為一句精簡說明），讓評估列少一顆沒意義的灰掉下拉。
  2. `#helpDialog` 內的「Shortcuts & Automation（Siri 捷徑三步驟與 URL hash 參數說明）」帶有濃厚工程師設定腔，對 95% 跳棋玩家屬於多餘資訊，應摺疊進 `<details>` 或精簡為單一「複製目前設定連結」小字按鈕。
  3. `status-bar` 右側同時掛了 `#ruleTag`（`標準跳法 · 防堵死`）與 `#statusMeta`（`8/10 · 6/10`），文字太長時會擠壓左側 `#statusText` 導致「輪到誰／誰獲勝」被截斷成 `...`。

### 有更好的做法嗎？
1. **手機底欄合併精簡，把螢幕還給 121 洞大棋盤**：將 `#playBar` 在手機版從 3 列壓成「雙列緊湊列」：第一列放高頻操作 `↶ 悔棋`、`↷ 前進`、`⇅ 換邊`、`◎ 評估`（4 顆等寬橫排）；第二列放 `↺ 新局`、`☰ 模式`，開啟評估時用不撐高版面的輕量浮條／狀態列顯示「假設己方 Lv.X」。瞬間幫手機棋盤搶回 ~50px 垂直高度，每顆棋洞放大約 10%，誤觸率大減！
2. **「分享／邀請」與「棋譜進出口」分家**：頂部 `#quickShareBtn` 改為標準分享圖示，點擊直接開「輕量分享卡（一鍵複製局面連結＋SVG QR＋複製 `CC1` 碼）」，把複雜的「匯入／匯出 `.txt` 棋譜」留在 `☰ 模式 → 保存／載入棋譜` 中。
3. **手機「拖曳落子或雙重確認」或擴大點擊感應區**：針對手機 121 洞密集問題，為每個有棋子或合法落點的洞加上透明較大的感應圓（如 `r="15"` 透明 hit-area），在不改視覺棋洞大小的前提下提升拇指命中率。

---

## 3. 六大評審犀利點評

- 🎨 **美學與視覺總監**：暖楓米木底、漸層玻璃質感彈珠與 3 款低彩度護眼主題完全踩中無印良品級質感，但 `#evalOpponentSelect` 灰掉卡在控制列、以及 `#modeBadge`／`#pvpRoomBadge` 淺藍膠囊偏生硬，稍微破壞了溫潤的桌面氛圍。
- 🖐️ **互動／流程與介面合理性審查員**：連跳懸停預覽數字與逐段拋物線音效讓人愛不釋手，但 **P2P 點擊即拋 `TypeError`** 是不可接受的發行級漏網之魚，加上手機 121 洞密集卻受限於 3 列底欄高度，拇指體驗還有明顯升級空間。
- ✂️ **80/20 減法極簡師**：主頁表面克制，但細節偷藏了冗餘——`#evalOpponentSelect` 根本不能點卻放上主介面、`#helpDialog` 塞了三段 Siri 自動化教學、打譜模式也有獨立 5 顆大鈕＋6 顆膠囊，應該砍掉無效下拉並收斂工程師說明。
- 🚀 **病毒傳播與分享顧問**：你們明明把「掃 QR 進房、帶參數網址、棋譜重播」都寫好了，結果因為 `openSession` 命名筆誤讓最容易病毒擴散的「傳連結跟朋友線上對跳」直接掛點，修好這條線傳播力才會真正釋放。
- 😈 **魔鬼代言人**：為什麼寫了 6 道驗證門檻、Mutation Test 12/12 全殺，卻沒發現整個線上 P2P 按下去就噴錯？因為測試只測了 `pvp.js` 的單元邏輯，沒做一鍵點擊 `#pvpCreateBtn` 的真實 UI 整合測試——別被全綠的測試報告麻痺了！
- 🎯 **領域／目標族群專家**：支援 **Fast-Pace 遠距對稱大跳**與**防堵死判定**是真懂中國跳棋痛點（傳統規則最怕對手最後留一顆子在家裡擺爛），但進階玩家開局打譜時「自動播放 (`▶`) 卻沒有逐段動畫只有瞬移」，讓觀摩五段神跳少了一半爽感。

> ⚡ **評審團觀點衝突點**：
> **✂️ 減法極簡師** 主張砍掉 `#playBar` 的評估難度選單、只保留一鍵 `◎ 評估` 以還原棋盤面積；但 **🎯 領域專家** 堅決認為 `opponentLevel` 校準與調整假想等級是本作超越同類的教練亮點，**不應刪除，而應改為純狀態小標籤或長按／點擊勝率膠囊切換**，兼顧極簡版面與專業深度。

---

## 4. 🏆 Top 3 最該改的高槓桿升級建議

1. **【緊急修復】打通線上 P2P 與觀戰全鏈路**（投入：極低 ｜ 爽度：極高）
   - **位置**：`app.js`（`startOnlineHost`、`startOnlineJoin`、`handlePvpStatus`、`handlePvpMessage`）與 `pvp.js`（`wireDataChannel`）。
   - **改法**：將 `BoardPvP.openSession(...)` 改回正確的 `BoardPvP.createRoom(...)` / `BoardPvP.joinRoom(...)`；在訪客端收到 `sync` 封包時自動切換 `mode = 'spectator'` 並禁止操作；為 P2P 收到的 `move` 加上「須為對手回合」檢查；補接 `#pvpOppAssistBar` 通知對手使用 AI 輔助。
2. **【體感飛躍】精簡手機 `#playBar` 為 2 列，砍掉假下拉 `#evalOpponentSelect` 並擴大棋洞感應區**（投入：低 ｜ 爽度：極高）
   - **位置**：`index.html`（`#playBar`、`#evalSlot`）、`style.css`（`.board-wrap` 高度保留與 `.action-bar` 網格）、`app.js`（棋洞透明 hit-circle）。
   - **改法**：移除永遠 `disabled` 的 `#evalOpponentSelect`；手機版 `.action-bar` 改為上下 2 列（上列 `↶ ↷ ⇅ ◎` 四鈕、下列 `↺ 新局` + `☰ 模式`），將 `evalSelfSelect` 移至 `#statusBar` 旁或精簡小膠囊；為 `#boardSvg` 每個棋洞補上 `r="15.5"` 透明點擊感應圓，讓手機六角星盤更大更好點。
3. **【質感統一】打譜自動播放補上分段跳躍動畫 ＋ 修復評估開關重開狀態同步**（投入：低 ｜ 爽度：高）
   - **位置**：`app.js`（`studyPlayBtn`、`newGameBtn`、`setupStartBtn`）。
   - **改法**：`studyPlayBtn` 前進一手時取得該手 `record` 並呼叫 `animateMovePath(rec)`，讓五段大跳神局真正「跳」起來；同時在開新局、接管殘局或匯入局面後，若 `evalActive === true` 自動重算 `runEvaluation()`（或明確關閉重置 `aria-pressed="false"`），消滅亮燈沒箭頭的錯覺。

---

## 5. 💎 最值得保留、千萬別改壞的原亮點

- **121 洞軸座標與雙跳法引擎（`engine.js`）**：用簡潔的軸座標與 6 向射線預計算同時精準駕馭 Standard 相鄰連跳與 Fast-Pace 遠距對稱跳，且無環 BFS 確保同回合不重複繞圈，是整款遊戲最堅實的底座。
- **反過度懲罰的 46ms L6 純 JS AI 與 `opponentLevel` 勝率校準（`ai.js`）**：棄用會抑制長跳的過度 `span` 懲罰後，L1–L6 呈單調勝率階梯、L3–L6 0% 漏一步勝、L6 P95 僅 46ms，這套評估與搜尋調校千萬別輕易動參數。
- **懸停多段路徑數字提示與拋物線跳躍聲光回饋（`app.js`）**：選子後標出跳躍段數徽章、滑鼠懸停描繪橘色虛線中繼序號、落子搭配漸進升調 Web Audio 木珠清脆聲，直覺與療癒感都是頂尖水準。
- **三款護眼主題與 10 則引擎驗證題庫（`style.css` / `classics.js`）**：特別是「防堵死護盾判定」殘局題，直接用一局實戰教會玩家最容易起爭議的防賴皮規則，教育價值極高。

---

## 6. 📋 給開發窗口的討論起手式（精準改版指令）

> 我們已完成 `chinese-checkers`（`v001`）的唯讀深度審查，單機規則引擎、AI 階梯強度與暖楓視覺已達精品水準，但發現 **1 個線上 P2P 阻塞級 Bug** 與數個高槓桿優化點，請依序確認與排程：
> 1. **立即修補線上 P2P 斷線級 Bug**：`app.js` 的 `startOnlineHost` / `startOnlineJoin` 誤呼叫了不存在的 `BoardPvP.openSession`，請改為 `BoardPvP.createRoom` / `BoardPvP.joinRoom`；補齊第 3 人收到 `sync` 切換 `spectator` 模式、`handlePvpMessage` 回合防呆檢查，並決定 `#pvpOppAssistBar` 與 `assistCap` 是要接通還是移除死碼。
> 2. **手機端版面釋放與控制列減法**：移除 `#playBar` 內永遠 `disabled` 的 `#evalOpponentSelect`；手機版將 `#playBar` 3 列縮減為 2 列（上列 `↶ ↷ ⇅ ◎`、下列 `↺ 新局` + `☰ 模式`），把垂直空間還給 `.board-wrap` 並為棋洞加上較大透明點擊感應圓；同時確認 `#pvpPaneLocal` 是否補上跳法／勝利規則切換。
> 3. **細節打磨與真機補測**：讓 `#studyPlayBtn` 自動打譜支援 `animateMovePath` 分段跳躍動畫、統一新局時 `evalActive` 狀態、`#helpDialog` 內的 Siri／URL 教學改為摺疊收合，並為 `tests/audit-all.mjs` 或瀏覽器 E2E 補上「點擊 `#pvpCreateBtn` 實際呼叫 `BoardPvP.createRoom`」的整合驗證，避免單元測試綠燈但 UI 接線斷裂。
