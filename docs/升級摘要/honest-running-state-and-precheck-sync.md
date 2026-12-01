# 功能：誠實區分「AI 進行中」與「等你點頭」，並修正預審與預讀誤判

分級：預測至少 **T2**（會動到危險清單上的 `lib/transcript.mjs` 與結案升版時的 `plugin.json`；另改動程式區 `lib/rounds.mjs`、`lib/todo.mjs`、`lib/tasks.mjs`、`lib/collect.mjs`、`lib/stageLines.mjs`、`lib/lang.mjs`、`gate.mjs` 與對應測試）。T2 要求 A、規格預審、C、D 與補測試。

> 2026-12-01 依現場實況（T-21 正在等預審子 agent 卻被誠實任務板亮紅框「規格等點頭」＋近 11 天 35 次 `D:ask` 中 7 次因動工前預讀技能檔造成誤報）與 Oscar 第 1 拍白話對焦確認開立；已讀：`AGENTS.md`、`docs/FAILURE-PATTERNS.md`、`.agents/pipeline-stages.json`、`docs/升級摘要/honest-task-board-director-dispatch.md`、`docs/升級摘要/spec-chaos-precheck.md`、`docs/升級摘要/主任條列與工地帽.md`、`lib/transcript.mjs`、`lib/rounds.mjs`、`lib/todo.mjs`、`lib/tasks.mjs`、`lib/collect.mjs`、`lib/tier.mjs`、`gate.mjs`、`scripts/director.test.mjs`、`agy-pipeline --context` 反查結果；找不到 `docs/SPEC-TEMPLATE.md`（沿用既定最小格式）。

## 這是為了解決什麼

解決 AI 還在寫規格、跑規格預審或等待子 agent 回報時，白板與誠實任務板卻提早亮紅燈說「等你點頭開工」，以及預讀技能檔或直跑預審指令時造成系統失明與收工門禁誤擋收折回覆的問題。

## 驗收條件

**AC-1　從對話轉錄檔誠實辨識「AI 正在執行／等待子 agent／等你答題／已停下」，讀不到絕不瞎猜** ✅ 對過 2026-12-01
> **白話**：系統看一眼對話正在進行到哪一步，分得出 AI 還在忙、正在等派出去的小幫手、跳出選項卡等你按、還是已經講完交棒給你；如果檔案找不到或讀不懂，就照實說問不到，絕不假裝它還在跑或已經停好。
> **會發生的情況**：對話正在跑工具或剛送出指令還沒回覆完 → 辨識為「執行中」；對話派了子 agent 且還沒收到該子 agent 回報（或再傳訊給它還沒回）→ 辨識為「等待子 agent 回報」；跳出選項卡等你點選 → 辨識為「等你回答」；已經完整回覆且沒有未回報的子 agent → 辨識為「已停下」；已結案或已換手的舊對話一律不當成執行中；轉錄檔不存在、沒有權限讀、或內容殘缺截斷問不出時 → 辨識為「問不到」，不猜任何狀態（R1）。
> **技術**：在 `lib/transcript.mjs` 的 `readTranscript`（沿用 `(mtimeMs, size)` 快取，遇截斷 `GENERIC` 懶讀 `transcript_full.jsonl`）新增 `activity` 推導（回傳 `{ state: 'running' | 'waiting-subagent' | 'waiting-user' | 'idle' | 'unknown', pendingSubagents: number, at: string | null }`）：依 `step_index` 順序追蹤 `invoke_subagent` 輸出中的 `conversationId`（及後續對已知子 agent 的 `send_message`）加入 pending 集合、收到 `SYSTEM_MESSAGE` `sender=<id>` 或 `manage_subagents` `kill`/`kill_all` 移除；未結束之 `ask_question` 判 `waiting-user`，其餘未結束工具／`status !== 'DONE'`／剛收到的 `USER_INPUT` 或 `SYSTEM_MESSAGE` 判 `running`，收尾為無工具且 `DONE` 的 `PLANNER_RESPONSE` 時依 pending 是否非空判 `waiting-subagent` 或 `idle`；無 `step_index` 或讀檔／格式異常一律回 `unknown`。匯出 `activityOf` 並於 `lib/collect.mjs` 掛入 `s.activity`（隔離測試遵守 `extraTranscripts`／`home`，P8）。

**AC-2　白板與誠實任務板統一分清「AI 還在跑」與「真的等你點頭」，刪掉自相矛盾文案** ✅ 對過 2026-12-01
> **白話**：只要 AI 還沒寫完規格、還沒跑完高風險預審、或還在等小幫手回報，紅框「規格等點頭」跟紅點「等你決定」就絕對不能亮；等 AI 真的停下來交給你，紅框才出現，白板、終端機和網頁永遠講同一套話。
> **會發生的情況**：
> 1. 瞬間 A（正在寫規格、跑工具、或等待子 agent 回報）：誠實任務板放在藍框「施工與檢查中」，理由明寫正在寫規格、執行中或等待子 agent 回報、尚未交給你確認；白板與終端機總表列為藍點進行中項目，不亮紅點「等你決定」，F 工地主任也不亮黃燈「只剩收尾」（即使中途你插話也一樣）。
> 2. 瞬間 B（剛存出規劃中規格檔且已記完 A 結論，但專案有設分級、該份規格預測為最高級且規格預審還沒跑完或還沒記結論）：同樣留在藍框「施工與檢查中」，不提前進紅框「規格等點頭」；白板列藍點標明預審尚未完成。
> 3. 瞬間 C（規格寫完、需要預審的也已記完結論，且 AI 已停下來交給你）：這時才進紅框「規格等點頭」與白板紅點「等你決定（A 寫規格）」，文案明確區分「規格已寫好，等你確認並點頭開工」與「規格已寫好，預審找到問題，等你確認並點頭開工」，徹底移除原本自相矛盾的「或預審中，等你確認或點頭開工」。
> 4. 瞬間 D（讀不到轉錄檔、問不到是否還在跑）：不編造「執行中」，改依看得到的階段與預審狀態誠實判斷。
> **技術**：`lib/todo.mjs` 的 `stageItems` 單一來源計算（P2）：① 複用 `lib/checklist.mjs` 的 `predictsDanger`（當 `s.tier` 具備 `levels.danger.id` 且 `state` 為 `ok`/`no-change` 時判定是否須預審）；② `specOpen`（寫規格中）、`precheck.state === 'no-report'`、須預審卻仍 `precheck.state === 'none'`、或 `!s.closedAt && !s.movedOn && (s.activity?.state === 'running' || s.activity?.state === 'waiting-subagent')` 時，抑制 `waitingNod` 並改列 `kind: 'todo'`（標記如 `specBusy: true`／`busy: true`，保留 F `call === null` 不亮黃燈，正式取代 2026-11-03 `主任條列與工地帽` AC-5 把 `specOpen` 放進 `ask`/`hold` 的舊捷徑）；③ `lib/tasks.mjs` 的 `deriveTaskBoard` 優先讀取關聯活對話的白板與 `s.activity` 狀態——只要關聯活對話處於寫規格中、預審未完或執行中／等子 agent，即便工作區已出現 `docs/規劃中/<slug>.md` 仍歸入 `in-progress` 並輸出對應 `zhEn` 理由；只有確定非進行中且 `hold` 或靜態 `規劃中/` 才歸入 `spec-waiting`，刪掉「規格已寫好或預審中」字樣；終端機 `--tasks`／`--todo` 與看板 `ui/app.js` 共用同一份 `zhEn` 文案。

**AC-3　補認預審指令入口，並修正「動工前預讀技能檔」造成的 D／預審過期誤判與門禁誤擋** ✅ 對過 2026-12-01
> **白話**：就算 AI 忘了重讀預審說明檔、直接跑指令啟動預審，系統也要認得預審已經開始，跑完不要被大門誤擋；如果 AI 動工前先預習過檢查清單、寫完程式才真的跑完檢查，系統要以「真的開始檢查的那一刻」算時間，不再把剛跑完的檢查誤判成過期而擋下收折回覆。
> **會發生的情況**：
> 1. AI 沒重讀預審技能檔，直接執行預審範圍指令並開始預審 → 儀表板與白板立即認得出「預審進行中、尚未記結論」，記完預審結論後收工大門正常認帳、不再誤擋「這一輪還沒跑」。
> 2. AI 先讀了技能檔、之後才改規格或改程式、改完後才真的執行範圍指令並記下結論（且之後沒再改檔）→ 不再把這次剛跑完的檢查誤判成「之後又改了檔、要不要再跑」或「預審後規格有改動」，收工大門也不誤擋。
> 3. 僅執行範圍指令來準備問人、後面沒有接續記結論 → 不會因此多算成「叫了沒記結論」的假紀錄；若在執行範圍指令**之後**真的又改了程式檔 → 照常要求先問使用者，不削弱原有把關（R2）。
> **技術**：`lib/rounds.mjs` 新增精準命令比對（只認實際呼叫 `agy-pipeline`／`pipeline-status`／`status.mjs` 帶 `--round precheck` 或 `--round D`／目標關卡代號，避開 `grep`／`echo` 裡的字面字串，防 P4）：① `spec-precheck` 將 `--round precheck` 視為有效啟動入口（P6）並與同輪 `spec-precheck/SKILL.md` 讀取合併，當先預讀 `SKILL.md` 再改規格、最後跑 `--round precheck` 時，將該次預審錨點更新至 `--round precheck` 時間戳（`stale` 以實際開跑時刻比對）；② `rerunOf`／`pairRuns` 處理 `rerunAfterChange` 關卡（如 D）時，**不**把孤立的 `--round D` 當成未完成呼叫（避免問人流程變成假 `no-report`），但若一筆 `stage_report` 前存在同對話的 `--round <id>` 且比預讀 `SKILL.md` 晚（或未讀 `SKILL.md` 但有 `--round <id>` → `stage_report` 配對），以該次 `--round <id>` 為該筆已完成檢查的實際開跑時間 `effectiveCallTs`（`afterCall(lastEdit, effectiveCallTs)` 與 `took` 均以此計算，若其後仍有改檔照常進 `ask`）。`gate.mjs` 共用 `roundView` 結果（P2）。

**AC-4　中英雙語完整對齊與「四個瞬間＋預讀誤判」自動化迴歸測試檢查全綠** ✅ 對過 2026-12-01
> **白話**：切成英文時所有新狀態句子都是自然且守住紅線的英文；自動化測試把今天撞到的四個進行中瞬間、讀不到轉錄檔、漏讀預審檔、與動工前預讀技能檔全部釘死，以後改程式不會悄悄退回說謊。
> **會發生的情況**：切換中英文時白板、任務板與終端機零中文殘留且不含紅線禁用字；更新舊有「寫規格中算等你決定」測試（保留 F 不亮黃燈之驗證），並補齊四個瞬間與預讀／漏讀的成對正反測試，本機全套測試與乾淨副本測試皆檢查全綠。
> **技術**：所有新文案以 `zhEn(中文, English)` 並排並過 `scripts/lang.test.mjs`（`_zhscan`）；更新 `scripts/director.test.mjs` 原 L396–399（維持 `call === null`，改驗 `kind === 'todo'` 與非 `hold`），於 `scripts/tasks.test.mjs`、`scripts/precheck.test.mjs`、`scripts/todo.test.mjs`、`scripts/gate.test.mjs` 與新／既有轉錄檔測試補齊覆蓋（`section()` 標記單一代號 `P2`、`P4`、`P6`、`P8`、`P9`、`P10`）；完工跑 `npm test` 與 `npm run test:clean`。

## 混沌推導

▸ **時間**：先預讀技能檔再改檔，最後才跑 `--round precheck` 或 `--round D` → 更新有效開跑時間至實跑指令時刻；`--round D` 之後若真的又改程式檔，照常進入「要不要再跑由你決定」（P9）。
▸ **併發**：同工作區有子 agent 被 `invoke_subagent` 派發、再次 `send_message` 喚醒或被 `kill`／`kill_all` 結束，且工作區可能並存主線舊 `規劃中/` 檔與活對話 → 嚴格以唯一 `conversationId` 追蹤待回報集合並區分「執行中」與「等子 agent」，且活對話進行中優先於主線舊 `規劃中/` 檔（P6）。
▸ **輸入畸形**：轉錄檔被截斷（`truncated_fields`）、缺乏 `step_index`、讀不到或已刪除，以及命令列內出現 `grep '--round precheck'` 等搜尋字面 → 缺漏轉錄檔回 `unknown` 不猜執行中（R1）；命令列只認實際 CLI 呼叫不認 `grep`/`echo` 字面（P4）；孤立 `--round D` 不產出假未完成呼叫（P5）。
▸ **容量**：長轉錄檔每 5 秒刷新頻繁重讀 → 沿用 `readTranscript` 既有的 `(mtimeMs, size)` 快取，僅在步驟欄位被截斷時懶讀取 `transcript_full.jsonl`。

## 明確不做

- 不改 `skills/` 與 `rules/AGENTS.md`（留給下一張獨立規格處理兩拍線性與時間線拷問）。
- 不在誠實任務板新增第 7 欄或新色票（維持既有 6 欄與 5 色規範）。
- 不呼叫 Antigravity 本地 `ConversationService` API、不寫入任何憑證，亦不自編「超過幾分鐘算停掉」的假時間門檻（R3）。
- 不處理 11 天前 `_sensor.jsonl` 的舊改檔把關黃條，亦不削弱真正改檔後的 `D:ask` 收工門禁。

## 已拍板（2026-12-01，Oscar 確認開工）

1. **獨立規格預審 8 條補強全數納入**：
   - ① `lib/stageLines.mjs` 在 `specOpen`（寫規格中）同步改為誠實雙語句「規格撰寫中，AI 還沒記結論」，與白板一致；
   - ② `lib/todo.mjs` 的 `precheck.state === 'found'` 僅於 `!isBusy`（非 `specOpen` 且非執行中／等子 agent）時進 `ask`/`hold`；
   - ③ 尚未讀到 `spec/SKILL.md` 但 `isActiveBusy`（如不分級或無改動）時，`todo.mjs` 一律補入進行中 `todo` 並抑制 `clearLine`/`callLine`，且 `deriveTaskBoard` 優先判進行中再判 `wrapHit`；
   - ④ 須預審卻 `none` 僅於 `!b?.ranAt && !b?.closedBy && !spec.link && !specOpen` 時成立，並統一 `precheckPendingLine` 雙語文案；
   - ⑤ `--round <id>` 配對 `stage_report` 同步更新 `roundView` 該關的 `ranAt`/`state` 與 `first`/`last.call.head`；
   - ⑥ `readTranscript` `activity` 補齊「工具剛 `DONE` 待下個 `PLANNER_RESPONSE`」「`tool_calls` 未齊槽位」與「`invoke_subagent` 截斷／壞行／無 `step_index` 一律回 `unknown`」；
   - ⑦ `guessTranscriptPath`／`transcriptPathOf` 遇 `home == null` 安全跳過磁碟猜測，且 `lib/collect.mjs` 明確傳入 `home: home ?? null`；
   - ⑧ 瞬間 C 統一沿用既有的「`規格寫好了，等你點頭開工`」與「`規格寫好了，規格預審找到問題（…），等你確認並點頭開工`」（`tasks.mjs` 與 `todo.mjs` 對齊，只刪「或預審中」）。

## 施作紀錄

### 2026-12-01　階段 B（程式實作與迴歸測試）
- **`lib/transcript.mjs`**：新增 `readTranscript` 的 `activity` 推導（追蹤 `invoke_subagent`、`send_message`、`manage_subagents kill/kill_all`、`SYSTEM_MESSAGE sender=`、未完成 `ask_question`、工具剛 `DONE` 待下步與截斷／壞行退回 `unknown`），匯出 `activityOf` 並修正 `guessTranscriptPath` / `transcriptPathOf` 支援 `home: null`（`P8`）。
- **`lib/collect.mjs` & `lib/cliFacts.mjs`**：於活對話掛載 `s.activity`（`home: home ?? null`，已結案／已換手為 `null`），並同步改用 `precheckCallsOf`。
- **`lib/rounds.mjs`**：新增 `roundCmdTargets`（引號感知避開 `grep`/`echo`）、`precheckCallsOf`（補認 `--round precheck` 並推進預讀時間錨點）、`reconcileRerunCalls`（修正預讀 `SKILL.md` 誤判 `D:ask`、直跑 `--round D`＋`--report D` 同步 `roundView`／`perStageOfRound`、孤立 `--round D` 不生假 `no-report`）。
- **`lib/stageLines.mjs`、`lib/todo.mjs`、`lib/tasks.mjs`**：更新 `stageLine` `specOpen` 為「規格撰寫中，AI 還沒記結論」、新增 `precheckPendingLine` 與 `activityBusyLine`、`todo.mjs` 抑制 `specOpen`/`precheckPending`/`isActiveBusy` 的 `waitingNod` 與 `clearLine`/`callLine` 並保留 `--spec` 手動預審顯示、`tasks.mjs` 優先將進行中對話歸入 `in-progress` 並統一 `spec-waiting` 文案。
- **測試與驗證**：更新 `scripts/director.test.mjs`、`scripts/lang.test.mjs`；新增 `scripts/transcript.test.mjs` 並擴充 `scripts/{tasks,todo,precheck,rerun,gate}.test.mjs`；執行 `npm test`（40/40 支測試檔檢查全綠，真實 `~/.pipeline-monitor-agy` 零殘留）。

### 2026-12-01　階段 D 第 1 輪修補（`lib/transcript.mjs` 邊界補強）
- **`sender=system` 子 agent 終止／閒置通知與防偽（`P6`／`R1`）**：處理 `The subagent ... with id "..." encountered an error/stopped/failed/...`、`Subagent <id> has gone idle` 與 `All your subagents ... stopped` 清出 `pending`；排除 `[BROWSER_HOST_FACTS]`、`Interrupted subagents are being resumed automatically` 與子 agent 自帶引文；`SYSTEM_MESSAGE` 截斷且仍有 `pending` 時退回 `unknown`。
- **終止態錯誤步不誤判為 `running`（`P5`／`R1`）**：辨識 `ERROR`、`INVALID`、`CANCELED`、`CANCELLED`、`FAILED`、`REJECTED` 與 `ERROR_MESSAGE`，最後一筆工具步錯誤（無並行 `RUNNING`／`ask_question PENDING`）改回 `unknown`，並收掉階段 C 發現的雙重 `return 'running'` 冗餘判斷。
- **早期 `tool_calls` 截斷不洗成 `idle` 與舊版工具步相容（`P6`／`R1`）**：任一 `PLANNER_RESPONSE` 的 `readRawToolsOf` 失敗即清空 `pending` 並標記 `opaqueSubagent = true`，避免後續空 `tool_calls` 回應誤判 `idle`；放寬工具步配對條件為 `source === 'MODEL' && type !== 'PLANNER_RESPONSE'`，相容舊版 `RUN_COMMAND` 等型別。
- **迴歸測試**：於 `scripts/transcript.test.mjs` 補齊正反對照測試區段（`P6` 與 `P5`）。

### 2026-12-01　階段 D 第 2 輪、階段 E 驗收與結案
- **D 魔鬼教官第 2 輪**：僅檢視第 1 輪後改動的 `lib/transcript.mjs`、`scripts/transcript.test.mjs` 兩個檔案，沒對到已知死法（`--report D ok`）。
- **E 驗收第 1 趟**：於本機隔離伺服器（`http://127.0.0.1:14320`，不碰真實紀錄）以內建瀏覽器走查中英文畫面，AC-1 ~ AC-4 四條皆看到了對應畫面原文（`--report E ok`），Oscar 確認驗收過了並記錄 `--clear E`。
上線版本：v0.22.0
