# 功能：誠實任務板自動收錄未入表的進行中活對話

分級：預測至少 **T2**（因為結案升版會動到危險清單上的 `plugin.json`；預計修改程式區的 `lib/tasks.mjs`、`lib/todo.mjs`、`lib/collect.mjs`、`lib/brief.mjs`、`ui/app.js`、`ui/ui.css`，以及文件 `AGENTS.md`、`package.json` 與測試 `scripts/{tasks,ui,todo,brief,lang}.test.mjs`）。T2 要求 A、規格預審、C、D 與補測試（涉及看板案件頁改動，完工後必跑 E 真實現場驗收）。

> 2026-12-03 依第 1 拍本機現場實況（`--todo` 看到 `Weekly Site Retrospect Automation` 等未入表活對話、`--tasks` 漏列或全顯示 0）與 Oscar 拍板 3 項設計決策開立；已讀：`AGENTS.md`、`docs/FAILURE-PATTERNS.md`、`.agents/pipeline-stages.json`、`.agents/pipeline-tasks.json`（主資料夾與本 worktree）、`lib/{tasks,todo,collect,brief,cliTodo,cliDispatch}.mjs`、`ui/{app.js,ui.css}`、`docs/升級摘要/{honest-task-board-director-dispatch,merge-suggestions-into-task-board,honest-running-state-and-precheck-sync,four-hard-workflow-guards}.md`、`scripts/docsIndex.test.mjs` 及 `agy-pipeline --context` 反查結果；找不到 `docs/SPEC-TEMPLATE.md`（沿用中文最小格式）。

## 這是為了解決什麼

解決直接開對話施工卻沒先寫進 `.agents/pipeline-tasks.json` 時，上方「還差什麼」白板看得到活對話、下方誠實任務板卻全顯示 0 的落差，在終端機與看板上以單一真相來源同步呈現並明確區分已入表任務與未入表活對話。

## 日常入口與時間線

- **非標準入口 1（表內全已歸檔或 `tasks: []` 空清單時直接開對話施工／跑排程）**：如此刻主資料夾上的 `Weekly Site Retrospect Automation` 或先前直接開工的對話；即使 `state === 'empty'` 或表內全數已歸檔，只要白板上有未入表活對話，任務板照樣展開對應欄位列出，絕不顯示全 0 或被空清單提示遮住，同時保留 `empty` 既有的空清單說明字樣。
- **非標準入口 2（先直接開對話施工，做到一半才補寫進主資料夾 `.agents/pipeline-tasks.json`）**：補寫並對上 `spec` 或首句 `prompt` 後，下一次刷新或跑 `--tasks` 時，同一個對話自動收斂成該張表內任務卡，絕不同時出現兩張重複卡片（P2）。
- **非標準入口 3（已結案但仍有未存／未併、已換手未結案、或資料夾被刪未結案）**：已結案未存未併落入 `只剩收尾`（全問不到則落 `問不到／待釐清`）並標明已結案未存／未併，存好併完離開白板後自動消失；已結案且乾淨的舊對話絕不灌入 `已歸檔`；資料夾不在了但未結案落入 `問不到／待釐清`（R1）。
- **時間線 4 個瞬間**：① 未入表對話剛開口或 AI 執行中／寫規格中／等子 agent → 落 `施工與檢查中` 不提前亮紅燈；② 寫完規格且預審完停下 → 轉 `規格等點頭`；③ 只剩收尾或已結案未存未併 → 落 `只剩收尾`；④ 存好併完按結案 → 同時離開白板與任務板（不進 `已歸檔`）；常駐服務未 `--serve-restart` 前前端顯示舊服務提醒、不在前端反推未入表資料。

## 驗收條件

**AC-1　單一真相來源同步收錄白板上的未入表活對話，精準歸欄、防重複且絕不污染表內任務清單** ✅ 對過 2026-12-03
> **白話**：只要專案有建任務板，任何出現在上方「還差什麼」白板、卻還沒寫進任務表的對話，都會自動照真實進度放進誠實任務板同一欄裡（絕不塞進可開工、鎖定中或已歸檔）；做到一半補寫進任務表就會自動合併成同一張卡，不會重複算兩次。
> **會發生的情況**：`lib/todo.mjs` 標記白板在列與否作為單一來源；`deriveTaskBoard` 在 `ok` 與 `empty` 模式收錄在列且未被表內認領的對話（標 `unlisted: true`、`id: null` 不編假編號、`canCopy: false`），共用狀態推導優先序（執行中／寫規格中／等子 agent → `in-progress`；只剩收尾或已結案未存未併 → `wrap-up`；規格等點頭 → `spec-waiting`；工作區消失或問不到 → `unknown`；無改動初開活對話 → `in-progress`）；`tasks`／`total` 僅計表內任務，`unlisted`／`unlistedCount` 計未入表，`counts` 反映各欄真實張數；`unset`／`broken`／`unreadable`／`no-main` 不偷轉態。
> **技術**：`lib/todo.mjs` 於 `rowOf`／`closedDesk` 輸出 `onBoard: boolean`；`lib/tasks.mjs` 抽出共用對話狀態推導供表內與未入表共用（依 `desk[s.id]?.onBoard === true`，缺 `onBoard` 時相容舊呼叫端以 `!s.closedAt || row?.items?.length` 推導），並回傳 `unlisted`、`unlistedCount`、`listedCounts`、`unlistedCounts`（P2／P5／P6／R1／R3）。

**AC-2　終端機 `--tasks` 與案件頁「誠實任務板」明確區分已入表與未入表、數字零打架、純檢視且支援舊服務降級** ✅ 對過 2026-12-03
> **白話**：畫面上與終端機都看得出「幾張是任務表的、幾個是還沒入表的活對話」，未入表卡片用虛線與徽章一眼區別、沒有複製交辦或寫檔按鈕；服務還沒重啟成新版時老實提醒重啟，不亂猜。
> **會發生的情況**：`formatTasksLines` 與 `taskBoardBlock` 總覽分開寫「任務表 N 項」與「未入表活對話 M 個」（M = 0 時維持精簡；`empty` 且 M > 0 保留空清單 `note` 並照畫總覽、欄位與底部建議卡）；欄頭與摘要膠囊印 `counts[col]`，未入表卡片印「`未入表對話`」徽章（已結案未存未併加標「`已結案未存／未併`」）、虛線區隔樣式（吃 `ui設計規格/variables.css` token 支援白天／夜間工班、零 `%` 與零綠燈背書）、理由、警示與對話頁連結（無標題不漏 `null`）、零按鈕；舊服務缺 `taskUnlistedSupport` 時 `oldServerBanner()` 與 `taskBoardBlock()` 皆顯示 `OLD_LINE`。
> **技術**：`lib/collect.mjs` 頂層附 `taskUnlistedSupport: true`；`lib/tasks.mjs` `formatTasksLines` 與 `ui/app.js` `taskBoardBlock`／`oldServerBanner` 同步對齊，`ui/ui.css` 新增 `.tcard[data-unlisted="1"]` 與 `.tcard-badge` token 樣式（P2）。

**AC-3　與 `--todo`、`--brief`、`--wrap dispatch` 及 `director`/`retrospect` 技能邊界零衝突、零重複告警** ✅ 對過 2026-12-03
> **白話**：未入表對話在白板與晨報本來就有提醒，不會因為進了任務板就多跳一次重複紅牌；派工指令也只認正式任務表裡的「可開工」項目，不會誤對未入表對話派工。
> **會發生的情況**：`lib/todo.mjs` `tasksLine` 與 `lib/brief.mjs` 改讀 `tb.listedCounts?.unknown ?? tb.counts?.unknown ?? 0` 不重複計入未入表 `unknown`；`--wrap dispatch` 只認 `tb.tasks` 中 `ready` 任務；`--tasks` 在 `state === 'empty'` 仍輸出既有空清單句，不破壞 `director`／`retrospect` 分路。
> **技術**：更新 `lib/todo.mjs` `tasksLine` 與 `lib/brief.mjs`（P2）；確認 `lib/cliDispatch.mjs` 只查 `tb.tasks`。

**AC-4　中英雙語零殘留、零禁語，補齊先紅再綠正反與壞掉情況測試** ✅ 對過 2026-12-03
> **白話**：切英文時全部新字自然且不碰紅線禁語；先寫會紅燈的測試再動程式，把空清單、補入任務表、已結案未存、資料夾消失、不重複告警、舊服務降級全部釘死。
> **會發生的情況**：新文案採 `zhEn(中文, English)` 通過 `_zhscan` 與禁語檢查；擴充 `scripts/{tasks,ui,todo,brief,lang}.test.mjs`（標記 `P2`、`P5`、`P6`、`P10`）並實測先紅再綠；完工後 `npm test` 與 `npm run test:clean` 全綠且真實 `~/.pipeline-monitor-agy/` 零殘留。
> **技術**：以隔離暫存 repo 與 `AGY_PIPELINE_HOME` 測試，涵蓋全數 AC-1～AC-3 正反邊界與舊服務降級（P8）。

## 混沌推導

▸ **併發與補入收斂（P2／P6）**：對話開工後才補進 `.agents/pipeline-tasks.json` → 表內先行以 `sessionSpecs`／`dispatch`／`startMatch` 認領，剩餘未在 `linkedSessionIds` 的白板對話才進 `unlisted`，絕不重複出現。
▸ **時間與跨 worktree（P10）**：主資料夾有未入表對話而你在別的 worktree 跑 `--tasks` → 任務板照主資料夾讀表、仍共用 `collectAll` 全部活對話，不漏列也不誤改 `mainRoot`。
▸ **容量**：歷史已結案且乾淨的對話數十筆 → `closedDesk` 的 `onBoard` 為 `false`，絕不進入 `unlisted` 或 `archived`。
▸ **輸入畸形與舊服務（P5／R1）**：未入表對話無標題（`title: null`）、資料夾已刪（`card.gone`）或舊服務缺 `taskUnlistedSupport` → 標題退回「（還沒有標題）」不漏 `null`，`gone` 進 `unknown`，舊服務報 `OLD_LINE` 不在前端猜算。
▸ **權限與無紀錄**：專案退出記錄或感測器失效導致看不到對話 → 維持白板既有感測器警示，任務板不編造未入表數字。

## 明確不做

- **不在網頁未入表卡片放「一鍵寫入 `.agents/pipeline-tasks.json`」或「複製補入 JSON 草稿」按鈕**
  - **代價**：想把未入表活對話補登進正式任務板時，須在對話裡請 AI 或手動編輯主資料夾的 `.agents/pipeline-tasks.json`，無法直接在網頁卡片上按按鈕生成草稿。
- **不把已結案且無未存／未併的未入表歷史對話收進 `已歸檔` 欄**
  - **代價**：沒寫進任務表就做完收尾並按結案的對話，結案後只留在案件頁下方的「對話」清單與「Overview 已結案」，不會出現在誠實任務板的「已歸檔」統計數字裡。
- **不對未建立 `.agents/pipeline-tasks.json` 的小專案（`unset`）或異常態（`broken`／`unreadable`／`no-main`）強畫任務板來列未入表對話**
  - **代價**：尚未建立任務板的小專案仍只在上方「還差什麼」白板與下方輕量建議卡看到進行中對話，不會看到誠實任務板的六欄分區。
- **不改動五支生命週期 hook（`hook.sh`、`guard.*`、`escalate.*`、`gate.*`、`remind.sh`）與 `stages.json` 關卡數量**
  - **代價**：未入表活對話的可見性仰賴既有感測器與轉錄檔紀錄；若某專案退出記錄或感測器掛壞，誠實任務板一樣看不到那個對話。

## 已拍板（2026-12-03，Oscar 確認開工）

1. **納入獨立規格預審全部 3 條補強**：
   - ① `serverEntryMode(p)` 與 `oldServerBanner()`、`taskBoardBlock(p)` 同步檢查 `taskUnlistedSupport`（缺欄時退回 `taskBoardBlock + suggestionsBlock`，避免舊服務重啟前吞掉底部建議卡）。
   - ② `formatTasksLines` 在 `state === 'ok'` 保留 `共 ${tb.total} 項：`／`${plural(tb.total, 'task')} total:` 前綴結構不破壞 `director`／`retrospect` 分路；`unlistedCount > 0` 時於次行附註未入表活對話數。
   - ③ 已結案未入表對話落入 `wrap-up` 標「`已結案未存／未併`」、全 `unknown` 落入 `unknown` 標「`已結案問不到`」，共用推導之 `unknown` 判斷涵蓋 `onBoard` 已結案對話。

## 施作紀錄

### 2026-12-03　階段 B（先紅再綠反例測試、程式實作與全套驗證）

- **先紅再綠實測**：修改任何產品程式碼前先擴充 [scripts/tasks.test.mjs](../../scripts/tasks.test.mjs)、[scripts/ui.test.mjs](../../scripts/ui.test.mjs)、[scripts/todo.test.mjs](../../scripts/todo.test.mjs) 與 [scripts/brief.test.mjs](../../scripts/brief.test.mjs) 並實跑，觀察預期紅燈（`tasks.test.mjs` 報 `taskUnlistedSupport` 與 `unlistedCount` 缺漏並以 exit 1 中止、`ui.test.mjs` 4 項失敗、`todo.test.mjs` 1 項失敗、`brief.test.mjs` 1 項失敗）。
- **階段 B 改動檔案**：
  - [lib/todo.mjs](../../lib/todo.mjs)：`rowOf` 標記 `onBoard: true`、`closedDesk` 標記 `onBoard: false`，`tasksLine` 改讀 `listedCounts?.unknown ?? tb.counts?.unknown ?? 0`（`P2`）。
  - [lib/tasks.mjs](../../lib/tasks.mjs)：抽出共用對話忙碌／等待／在列判斷（`isBusySession`、`busyReasonOf`、`holdReasonOf`、`isOnBoardSession`、`classifyUnlistedSession`、`collectUnlistedSessions`），於 `deriveTaskBoard`（`ok` 與 `empty`）同步收錄白板上未被表內認領之活對話與已結案未存未併／問不到對話，回傳 `listedCounts`、`unlistedCounts`、`unlisted`、`unlistedCount`；修正 `unknownDeskHit` 涵蓋 `onBoard` 已結案對話；更新 `formatTasksLines` 保留 `ok`／`empty` 分路字樣並顯示未入表數與徽章。
  - [lib/collect.mjs](../../lib/collect.mjs)：頂層附帶 `taskUnlistedSupport: true`。
  - [lib/brief.mjs](../../lib/brief.mjs)：任務板 `unknown` 告警改讀 `listedCounts?.unknown ?? tb.counts?.unknown ?? 0`，避免與白板／晨報重複告警（`P2`）。
  - [ui/app.js](../../ui/app.js) & [ui/ui.css](../../ui/ui.css)：`oldServerBanner` 與 `serverEntryMode` 納入 `taskUnlistedSupport` 檢查（缺欄不吞舊建議卡）；`taskBoardBlock` 支援 `empty` 有未入表活對話不早退並保留底部建議卡、總覽分開呈現表內與未入表數、渲染 `[data-unlisted="1"]` 虛線卡片與三態徽章（吃 `variables.css` token、零按鈕、零 `%`、零綠燈背書）。
- **測試與實況驗證**：執行 `npm test`（41/41 支測試檔全綠，真實 `~/.pipeline-monitor-agy/` 與 `~/.pipeline-monitor/` 零殘留）、`npm run test:clean`（`68d6c5f` 乾淨副本全綠）、以及本工作區 `node status.mjs --tasks`（實測同時列出 `T-22` 與 `[未入表對話] Weekly Site Retrospect Automation`）；於本規格對過 AC-1 ～ AC-4。

### 2026-12-03　階段 C（打掃）、階段 D 第 1 輪與階段 E（實況走查）

- **階段 C（打掃，`--report C ok`）**：檢視本輪 6 支非測試檔（4 支測試檔維持唯讀），安全刪除 0 項、提出跨分支與文案整併建議 2 條、因規則放過舊服務旗標守衛 1 項。
- **階段 D 第 1 輪（T1，`--report D ok`）**：檢視本輪全部 10 個改動檔，對照 [FAILURE-PATTERNS.md](../FAILURE-PATTERNS.md)（P1–P13）、R1–R3 與反例測試覆蓋，未對到已知死法。
- **階段 E 第 1 趟（`--report E ok`）**：於臨時埠 `http://127.0.0.1:4329/#/p/pipeline-monitor_for_antigravty` 以 `browser` 子 agent 純唯讀走查本機真實現場，AC-1、AC-2 皆看到了（同時列出 `T-22` 與 `[未入表對話] Weekly Site Retrospect Automation`、`施工與檢查中 2`、`已歸檔: 7`、虛線框與日夜間切換），AC-3、AC-4 標「驗不了」並附隔離測試說明後關閉臨時伺服器；經 Oscar 回覆「驗收過」並執行 `agy-pipeline --clear E "驗收過"`。

### 2026-12-04　結案升版與歸檔

- **結案升版與歸檔**：依 `照建議收尾` 將 `package.json` 與危險清單上的 `plugin.json` 升版至 `0.27.0`，同步補入本分支 `.agents/pipeline-tasks.json` 之 `T-22`，將本規格自 `docs/進行中/` 歸檔至 `docs/升級摘要/task-board-unlisted-active-sessions.md` 並更新 [AGENTS.md](../../AGENTS.md) 索引，接續執行升版後 D 第 2 輪審查與全套測試驗證。
- 上線版本：v0.27.0
