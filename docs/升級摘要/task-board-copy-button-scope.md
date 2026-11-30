# 功能：收斂誠實任務板「複製開工交辦」按鈕顯示規則

分級：預測至少 **T2**（會動到程式區 `lib/tasks.mjs` 與測試 `scripts/tasks.test.mjs`、`scripts/ui.test.mjs`、`scripts/lang.test.mjs`，且結案升版 `v0.18.0` 會動到危險清單 `tiers.danger` 上的 `plugin.json`，並更新 `package.json` 與 `AGENTS.md` 文件索引）。T2 要求 A、C、D 與補測試。

> 2026-11-27 規劃（對應誠實任務板 `T-20`；Oscar 已先確認「鎖定中」與「問不到／待釐清」一併拿掉複製按鈕，僅「可開工」保留）。
> 2026-11-27 經 Oscar 回覆「照建議開工」搬入 `docs/進行中/` 施工，並納入規格預審第 1 條補強。
> 讀了：`AGENTS.md`、`README.md`、`docs/FAILURE-PATTERNS.md`、`.agents/pipeline-stages.json`、`.agents/pipeline-tasks.json`、`docs/升級摘要/honest-task-board-director-dispatch.md`、`lib/tasks.mjs`、`lib/cliDispatch.mjs`、`ui/app.js`、`scripts/tasks.test.mjs`、`scripts/ui.test.mjs`、`scripts/lang.test.mjs`、`scripts/docsIndex.test.mjs`、`package.json`、`plugin.json` 與 `agy-pipeline --context` 反查結果；找不到 `docs/SPEC-TEMPLATE.md`（沿用最小格式）。

## 這是為了解決什麼

解決誠實任務板上「鎖定中、規格等點頭、施工與檢查中、只剩收尾、已歸檔、問不到／待釐清」等非可開工卡片仍掛著複製交辦按鈕、容易誤導使用者重複開新對話或誤開未解鎖任務的問題，讓按鈕只出現在確定可開工的卡片上。

## 驗收條件

**AC-1　只有「可開工」卡片允許複製開工交辦，其餘 6 欄一律不提供** ✅ 對過 2026-11-27
> **白話**：工地白板上只有「前置都歸檔、現在就能開工」的那一欄卡片才放開工派單鈕；還在等前置、等點頭、施工中、只剩收尾、已歸檔，或是狀態問不到待釐清的卡片，都不給複製開工鈕，避免同一張任務被重複開工或誤貼未解鎖交辦。
> **會發生的情況**：
> 1. `lib/tasks.mjs` 的 `deriveTaskBoard` 將 `canCopy` 改為白名單 `column === 'ready'`：僅 `ready`（「可開工」）為 `true`；`blocked`、`spec-waiting`、`in-progress`、`wrap-up`、`archived`、`unknown` 皆為 `false`。
> 2. 非 `ready` 欄位的 `copyPrompt` 與 `copyLabel` 一律回傳 `null`（移除原為 `blocked` 特製的前置未解鎖警告前綴與「複製交辦（前置未解鎖）」文案），確保資料層與畫面層口徑一致（P2），不殘留未使用的交辦字串。
> 3. `ready` 卡片照舊產生 `copyPrompt`（有填 `prompt` 用原值，否則用預設模板）與雙語 `copyLabel`（`複製開工交辦`／`Copy handoff prompt`）；`lib/cliDispatch.mjs` 僅允許 `column === 'ready'` 派工並讀取 `task.copyPrompt`，行為不受影響。
> **技術**：修改 `lib/tasks.mjs`（`deriveTaskBoard` lines 636–643）。

**AC-2　案件頁任務板僅在「可開工」卡片繪出複製按鈕，其餘 6 欄維持純進度提醒與對話連結** ✅ 對過 2026-11-27
> **白話**：打開儀表板案件頁的誠實任務板時，只有「可開工」卡片看得到「複製開工交辦」按鈕；其他 6 欄的卡片保留推導依據、警示與關聯對話連結，版面乾淨也不會誤按，且前端不另寫第二套欄位判斷規則。
> **會發生的情況**：
> 1. `ui/app.js` 的 `taskBoardBlock` 維持單純依 `t.canCopy && t.copyPrompt` 決定是否繪出 `.tb-copy`（`data-copy`）按鈕（P2：不在前端重複判斷 `t.column`）；`blocked`、`spec-waiting`、`in-progress`、`wrap-up`、`archived`、`unknown` 卡片不產生 `.tcard-act`／`data-copy` 按鈕，原本的 `t.reason`、`t.warnings` 與對話連結（`t.sessionId`）照舊呈現。
> 2. 既有舊服務提示（`OLD_LINE`）與 `--serve-restart` 提醒不受影響；畫面維持零 `%` 百分比與零綠燈／打勾背書（R2／P10），中英文切換零殘留、零禁語。
> **技術**：`ui/app.js` 既有 `t.canCopy && t.copyPrompt` 已依資料層驅動，確認不需在前端重複分支。

**AC-3　全 7 欄推導、案件頁渲染、雙語與乾淨副本驗證齊備** ✅ 對過 2026-11-27
> **白話**：把 7 個欄位「哪一欄有按鈕、哪 6 欄沒有按鈕」全部釘進自動化測試，連英文畫面與乾淨環境副本都跑一遍，確保以後改別的功能不會悄悄把按鈕又放回去。
> **會發生的情況**：
> 1. `scripts/tasks.test.mjs` 驗證全 7 欄：`ready` 為 `canCopy === true` 且含正確 `copyPrompt`／`copyLabel`；`blocked`、`spec-waiting`、`in-progress`、`wrap-up`、`archived`、`unknown` 皆為 `canCopy === false`、`copyPrompt === null`、`copyLabel === null`。
> 2. `scripts/ui.test.mjs` 驗證 7 欄卡片經 `taskBoardBlock` 渲染後，僅 `ready` 出現 `data-copy`／`.tb-copy` 按鈕，其餘 6 欄零複製按鈕且保留進度理由、警示與對話連結（含以真實 `deriveTaskBoard` 產物串接渲染，防假資料脫節 P2／P8）。
> 3. `scripts/lang.test.mjs` 同步更新 `blocked` 測試假資料為 `canCopy: false`、`copyPrompt: null`、`copyLabel: null`（與 AC-1 一致），英文整頁零中文與禁語；`npm test` 與 `npm run test:clean` 全綠且不碰真實 `~/.pipeline-monitor-agy/`。
> **技術**：更新 `scripts/tasks.test.mjs`、`scripts/ui.test.mjs`、`scripts/lang.test.mjs`；結案歸檔至 `docs/升級摘要/task-board-copy-button-scope.md` 並同步升版 `package.json`／`plugin.json` 至 `v0.18.0` 與更新 `AGENTS.md` 索引。

## 混沌推導

▸ **舊服務未重啟（P3）**：常駐背景服務（`launchd`）在程式更新後若未執行 `--serve-restart`，伺服器會持續送出舊版 `canCopy: column !== 'archived'` → 仰賴既有 `todo` 重啟提醒與收尾 `--serve-restart`，不在 `ui/app.js` 偷塞第二份欄位過濾補丁（防 P2）。
▸ **狀態問不到（`unknown`，R1／P5）**：零 commit 新專案、主線不可查或規格同時存在已完成與規劃中資料夾時，卡片落在 `unknown` → 白名單 `column === 'ready'` 自動給 `canCopy: false`，不對狀態不明的任務出現開工按鈕。
▸ **資料層殘留未用文案（P2）**：若只把 `canCopy` 改成 `false` 卻留著 `blocked` 專用警告前綴與 `copyLabel`，會留下不可達文案或被其他消費端誤用 → 非 `ready` 一律將 `copyPrompt` 與 `copyLabel` 設為 `null`，`lib/cliDispatch.mjs` 既有 `task.column !== 'ready'` 守門維持不變。
▸ **測試假資料與實作脫節（P8）**：若 `ui.test.mjs` 只用手寫假物件而不串真實 `deriveTaskBoard`，兩邊契約漂移時不會紅 → 補上真實 `deriveTaskBoard` 產物進 `taskBoardBlock` 的驗證，並同步更新 `lang.test.mjs` 假資料。

## 明確不做

- **不在 `ui/app.js` 重寫欄位名稱白名單**：按鈕顯示資格的單一真相來源只在 `lib/tasks.mjs`（P2）。
- **不改動 6 欄＋`unknown` 狀態推導邏輯、排序、已歸檔摺疊行為或 `ui/ui.css` 樣式**。
- **不改動 `lib/cliDispatch.mjs` 的派工檢查邏輯與 `agy-pipeline --tasks` 終端機輸出格式**。
- **不新增新的頂層 `*Support` 旗標**：沿用既有 `taskBoardSupport` 與背景服務重啟偵測。

## 施作紀錄

### 2026-11-27　階段 A（規格與預審）＋ 階段 B（程式、測試與歸檔升版）

- **階段 A 與規格預審**：完成規格撰寫並由獨立 `research` 子 agent 跑過一輪 `spec-precheck`（抓到 1 條 P2／P8：`scripts/lang.test.mjs` 的 `blocked` 假資料應同步清空 `copyPrompt`/`copyLabel`）；經 Oscar 確認「照建議開工」後納入補強並搬入 `docs/進行中/`。
- **階段 B 實作與測試**：將 [lib/tasks.mjs](../../lib/tasks.mjs) 的 `canCopy` 改為 `column === 'ready'`，非 `ready` 欄位的 `copyPrompt` 與 `copyLabel` 一律設為 `null`；同步更新 [scripts/tasks.test.mjs](../../scripts/tasks.test.mjs)、[scripts/ui.test.mjs](../../scripts/ui.test.mjs)（新增真實 `deriveTaskBoard` 全 7 欄串接 `taskBoardBlock` 渲染驗證）與 [scripts/lang.test.mjs](../../scripts/lang.test.mjs)。
- **歸檔與升版**：對過 AC-1～AC-3，因主線 `T-16`（`fe2c6d4`）已先佔用 `v0.17.0`，對齊主線時將 [package.json](../../package.json) 與 [plugin.json](../../plugin.json) 順升至 `v0.18.0`，歸檔本規格至 `docs/升級摘要/task-board-copy-button-scope.md` 並更新 [AGENTS.md](../../AGENTS.md) 與 [docs/ROADMAP.md](../ROADMAP.md)。
- **上線版本：v0.18.0**
