# 功能：對話標題自動抓重點（不硬截第一句話）

分級：預測至少 **T2**（因為預計從危險清單 `tiers.danger` 上的 `lib/transcript.mjs` 匯出共用的 `BRAIN_ROOTS` 常數，且結案升版會動到危險清單上的 `plugin.json`；另預計新增 `lib/title.mjs` 並修改程式區 `lib/rounds.mjs`、`lib/collect.mjs`、`lib/contextScale.mjs`、`lib/lang.mjs`、`lib/cliTodo.mjs`、`lib/cliStages.mjs`、`server.mjs`、`status.mjs`，以及 `package.json`、`AGENTS.md` 文件索引與測試檔 `scripts/title.test.mjs`、`scripts/{collect,todo,lang}.test.mjs`）。T2 要求 A、C、D 與補測試。

> 2026-11-30 規劃（對應 `.agents/pipeline-tasks.json` 任務 `T-17`；已納入 Oscar 3 項拍板與獨立規格預審 6 條補強，搬入 `docs/進行中/` 開工）。
> 讀了：`AGENTS.md`、`README.md`、`docs/ROADMAP.md`、`docs/FAILURE-PATTERNS.md`、`.agents/pipeline-stages.json`、`.agents/pipeline-tasks.json`、`package.json`、`hook.sh`、`server.mjs`、`status.mjs`、`ui/app.js`、`lib/{rounds,transcript,collect,checklist,todo,cliTodo,cliStages,cliDispatch,contextScale,lang,events,freshness}.mjs`、`docs/升級摘要/{antigravity-v01-foundation,merge-suggestions-into-task-board,task-board-copy-button-scope}.md`、`scripts/{collect,sensor,askQuestion,docsIndex,lang,run-tests}.test.mjs`、`skills/{spec,spec-precheck}/SKILL.md`、Antigravity 內建 `conversations` 技能說明、`agy-pipeline --context` 歷史反查，並已於本機實測確認 `~/.gemini/antigravity/annotations/<sessionId>.pbtxt` 為 UTF-8 純文字 protobuf 檔（含頂層 `title` 欄位）。找不到 `docs/SPEC-TEMPLATE.md`（沿用最小格式）。

## 這是為了解決什麼

解決儀表板、白板與終端機目前只硬截第一句話前 50 字元當作對話標題，導致大量以「要做什麼：」「用 spec 技能撰寫一頁規格並等點頭：」開頭的對話看起來幾乎長得一樣、分不出各自在做哪一件事的問題。

## 驗收條件

**AC-1　對話標題依單一優先順序從有憑據的來源抓取，抓不到才誠實退回原第一句** ✅ 對過 2026-11-30
> **白話**：幫每個對話掛門牌時，先看 Antigravity 自己寫好的門牌名，沒有才看這個對話正在做的那張設計圖標題，再沒有才把重複的任務開場白撕掉抓重點，真的都抓不到就照原本的第一句顯示，絕不自己編一個名字。
> **會發生的情況**：
> 1. 單一解析器統一依下列優先順序決定每個對話的顯示標題（超過 50 Unicode 字元時截斷並加 `…`）：
>    - ① **紀錄顯式標題**：同對話事件紀錄本身已帶非空 `e.title`（維持既有紀錄契約）。
>    - ② **Antigravity 對話標題**：讀取本機純文字 `annotations/<sessionId>.pbtxt` 頂層 `title` 欄位（同步反映使用者在 Antigravity 改名）。
>    - ③ **連結規格標題**：本對話明確歸屬的**唯一**規格檔（只採本對話 `spec_link` 跨工作區連結、由 `stages` 動態取得第一支 `skill` 關卡之 `stage_report` 與 `isWriteEvent`＋`isOpenSpec` 寫檔，並依 `basename` 去重，不含除錯時 `edit_file` 順手修錯字；未傳 `stages` 時不寫死 `'A'`；含搬家後、已結案蓋章後、或 worktree 已刪但已併入主資料夾者）之首個非程式碼區塊 Markdown `# ` 主標題（剝除 `功能：`、`規格：`、`需求：`、`任務：`、`Feature:`、`Spec:`、`Task:` 等前綴）。若讀不到、找不到、分不出、已執行 `--spec 無` 解除連結、或該批次同時含 2 份以上不同規格檔，**不猜**，往下退一層（R1／P2／P5／P6）。
>    - ④ **派工紀錄標題**：若無上述三者，且同專案有對應此 `conversationId` 的 `task_dispatched` 紀錄（F 主任派工開出），沿用其非空 `title`。
>    - ⑤ **去噪後的任務核心句**：自第一則有效人類打字訊息剝除重複工地指令前綴後抽取核心短句（凡 `prompt_wrap` 或 `Background (from the session that started this one):`／`Task (from the session that started this one):` 剝除後無實質 `Task:` 正文者一律略過，往下一則尋找，P7）。
>    - ⑥ **誠實退回原第一句**：若去噪後為空或僅剩無意義殘餘（少於 2 字元或純標點），退回該有效人類打字訊息的首行（上限 50 字元＋`…`；**絕不**將截斷於 `Task:` 前或無正文之系統／外來包裝頭充當退路）；若全程無有效人類打字訊息，回傳 `null`（畫面照舊顯示「（還沒有標題）」／`(no title yet)`，R1／P7）。
> 2. 絕不讀取未驗證的二進位內部資料庫（`.db`／`.pb`），亦不觸碰 `ANTIGRAVITY_CSRF_TOKEN` 或呼叫需憑證的 LS API，確保常駐背景服務 `server.mjs` 與一般終端機皆可離線運作。
> **技術**：新增 `lib/title.mjs`（匯出 `resolveSessionTitle`、`readAnnotationTitle`、`parseAnnotationTitle`、`linkedSpecTitleOf`、`parseSpecHeading`、`readSpecHeading`、`unwrapTitlePrompt`、`extractCorePromptTitle`、`rawPromptTitle`、`clearTitleCache`、`TITLE_CAP`）；從 `lib/transcript.mjs` 匯出既有的 `BRAIN_ROOTS` 共用（避免 P2 重複維護）；規格定位與事件歸屬複用 `lib/checklist.mjs`（`locateSpec`、`specPathsInNote`、`isOpenSpec`）與 `lib/rounds.mjs`（`linkOwner`、`isWriteEvent`、`reportText`）。

**AC-2　Antigravity 對話標題讀取安全抗畸形、改名即時生效，讀不到絕不當機** ✅ 對過 2026-11-30
> **白話**：翻 Antigravity 的門牌筆記時，只認最外層真正寫著標題的那一欄、把跳脫字還原回正常文字；門牌改名後下次刷新就跟著換，檔案不見、沒權限看或寫壞了就安靜交給下一順位，不拖慢也不弄壞畫面。
> **會發生的情況**：
> 1. 先驗證 `sessionId` 格式（`^[A-Za-z0-9._-]{4,120}$`，拒收含 `/` 或 `..` 的非法字串），依序查找：若事件帶 `transcript` 且路徑符合 `…/brain/<id>/…`，先查同根目錄旁支 `annotations/<id>.pbtxt`，再查 `<home>/.gemini/{antigravity,antigravity-cli,antigravity-ide}/annotations/<id>.pbtxt`。
> 2. Protobuf 純文字解析僅採認大括號深度 0 的頂層 `title:`（略過 `#` 註解、巢狀 `{ title: "..." }`、`subtitle:` 與其他字串值內字面），支援相鄰字串字面串接、標準跳脫（`\"`、`\\`、`\n`、`\t`）與 UTF-8 八進位／十六進位／Unicode 跳脫還原，內部換行與連續空白折為單一空白，結果為空則回 `null`。
> 3. 檔案不存在、非一般檔、超過 64 KB、權限受阻（`EPERM`/`EACCES`）或壞語法一律回 `null` 不拋錯（R1）；與規格檔 H1 讀取皆按 `(path, mtimeMs, size)` 設上限 LRU 快取，5 秒輪詢不重讀未變動檔，檔案一改名或更新即刻讀出新值，並提供 `clearTitleCache()` 供測試重設。
> **技術**：`lib/title.mjs` 實作 `parseAnnotationTitle`、`readAnnotationTitle` 及同型受限快取（上限 200 筆、單檔上限 64 KB）。

**AC-3　去噪規則只剝制式工地開場白、放過普通人話，並嚴守 P7 阻擋系統與外來包裝** ✅ 對過 2026-11-30
> **白話**：只把「要做什麼：」「用 spec 技能撰寫一頁規格並等點頭：」這種每張單都一樣的制式前綴撕掉，露出後面真正要做的事；平常自然打的一句話原封不動留著；系統通知、選項卡點選或別的對話塞進來的背景外框絕不冒充標題。
> **會發生的情況**：
> 1. **必須剝除的樣板（P4 正例，中英皆支援）**：
>    - 行首任務標籤：`要做什麼：`、`任務：`、`需求：`、`目標：`、`What to do:`、`Task:`、`Goal:`（若第一行是 `背景：`／`專案：`／`脈絡：`／`Context:`／`Project:` 而後面某行起頭為任務標籤，直接改取該任務行）。
>    - 行首斜線技能指令後接任務說明：`/agy-pipeline:<skill> …`、`/<skill> …`（只有斜線本身無後續文字時退回原第一句）。
>    - 制式規格與交辦起手式（冒號結尾或引導核心引號）：如 `用 spec 技能撰寫一頁規格並等點頭：改善…` → `改善…`；`用 \`spec\` 技能撰寫「誠實任務板…」一頁規格…` → `誠實任務板…`；`為 agy-pipeline 寫一頁規格並實作「舊規格…」，…` → `舊規格…`；`請依照任務 T-17「對話標題自動抓重點…」…` → `對話標題自動抓重點…`；英文 `Write a spec for: …`、`Use the spec skill to …: …`、`Please start working on task T-17 "…" …`。
>    - 去噪後若仍超過 50 字元，優先在語意分界（`（`、`(`、`——`、`。`、`，`、`. `、`, `）截斷（須保留至少 6 字元才於分界停，避免截得過短），仍超長才截於 50 字元＋`…`。
> 2. **必須放過的普通人話（P4 反例）**：`請幫我做一個新按鈕`、`履歷轉換系統重構`、`做一個體檢和統整，看還有沒有哪裡可以優化或整理…`、`幫我看看這個「按鈕」為什麼不會動`（不得把普通問句中引號以外的字剝掉）、`你是定期自動執行的工地復盤官…` 等皆原樣保留。
> 3. **P7 系統與外來字防護**：檢查順序嚴格為「先濾掉 `ask_question` 與非 `UserPrompt`/`UserPromptSubmit` → 執行 `unwrapUserRequest` 拆框 → 再對拆框後內文跑 `promptKind` 與 `NO_WORDS` → 再經 `unwrapTitlePrompt` 處理 `Background (from the session that started this one):`／`Task (from the session that started this one):` 與 `prompt_wrap`（無實質 `Task:` 正文者一律回 `null` 跳過找下一則，絕不回退原文）」，確保 `<USER_REQUEST>` 真話能進拆框且系統標籤／`<bash-input>` 無法穿透（預審 #4／#5）。
> 4. **不改既有比對與起點語意**：`firstPromptsOf()`、`saidByHuman()`、`promptKind()`、`s.prompts` 訊息數與起點（`origin`）判斷完全不動，建議卡與任務板的 `startMatch` 照舊比對原始第一句。
> **技術**：`lib/title.mjs` 禁止直寫任何中文或全形標點字面；中英樣板、規格標題前綴與語意分界符號統一集中於 `lib/lang.mjs`（以 `both(zh, en)` 與 `\uXXXX` 匯出，通過 `_zhscan` 與 P2）；`lib/title.mjs` 複用 `unwrapUserRequest`（`lib/transcript.mjs`）。

**AC-4　全站單一真相來源：儀表板、白板、晨報、任務板、衝突與終端機顯示同一標題** ✅ 對過 2026-11-30
> **白話**：不管是網頁首頁、案件總覽、對話清單、對話頁、白板、任務板、晨報，還是終端機打 `--todo`、`--brief`、`--tasks` 或看到衝突與記憶量表提醒，同一個對話永遠顯示一模一樣的標題，不會一邊寫舊的、一邊寫新的。
> **會發生的情況**：
> 1. `lib/rounds.mjs` 的 `sessionsOf(events, titleOpts)` 統一呼叫 `lib/title.mjs` 算出 `s.title`（未傳 `home` 時僅做記憶體內解析，絕不偷讀開發機真實 `~/.gemini`，守住 P8）；正式服務與 CLI 入口（`server.mjs` `isMain()`、`status.mjs` `main()`）顯式傳入 `home: homedir()`，串連 `createApp`、`collectAll`、`doTodo`／`doBrief`／`doCards`／`doTasks`、`projectConflictsFor`（`lib/collect.mjs`）、`resolveCliContext`（`lib/contextScale.mjs`）與 `renderStages`（`lib/cliStages.mjs`），全數傳入一致的 `{ home, extraTranscripts, mainRoot, stages }`（預審 #1／#2）。
> 2. 儀表板各處（`ui/app.js` 首頁、Overview、對話清單、對話頁、麵包屑、白板、任務板、晨報卡）、`lib/todo.mjs`、`lib/brief.mjs`、`lib/tasks.mjs`、`lib/conflicts.mjs`、`lib/cliStages.mjs` 與 `lib/cliDispatch.mjs` 全數直接消費 `s.title`，**前端 `ui/app.js` 不寫任何第二套標題萃取或去噪邏輯**（P2）。
> 3. 更新程式後由既有 `programChanges` 自動偵測 `lib/*.mjs` 變動並提示 `--serve-restart`，無須另增前端相容旗標。
> **技術**：更新 `lib/rounds.mjs`（移除舊 `titleFromPrompt` 改走 `lib/title.mjs`）、`lib/collect.mjs`、`lib/contextScale.mjs`、`lib/cliTodo.mjs`、`lib/cliStages.mjs`、`server.mjs`、`status.mjs`；`ui/app.js` 維持唯讀 `s.title`。

**AC-5　隔離自動化測試覆蓋全優先層、正反例、P7 邊界、跨端同源與雙語零殘留** ✅ 對過 2026-11-30
> **白話**：把 6 層來源順序、改名與壞檔無權限、該去噪跟不該去噪的句子、系統塞字防護、網頁跟終端機一字不差，全用不碰真實電腦資料的測試釘死，中英文切換零殘留、零禁語。
> **會發生的情況**：
> 1. 新增 `scripts/title.test.mjs`（`section()` 標記 `P2`、`P4`、`P6`、`P7`、`P8`），驗證：6 層優先序與降級退回；`.pbtxt` 正常／改名更新／跳脫與 UTF-8 八進位／巢狀忽略／空檔／壞檔／超 64 KB／無權限／非法 `sessionId`；規格檔 H1 忽略 code fence／剝前綴／無 H1 或佔位符退回／搬家 `basename` 去重與刪 worktree 讀 `mainFile`／跨 `cwd` `--spec`／純 `edit_file` 修錯字不誤掛／多份規格與 `--spec 無` 不猜／未傳 `stages` 不寫死 `'A'`；去噪中英正反例與 P7 系統標籤／`ask_question`／`<USER_REQUEST>` 順序／截斷 `Background...` 跳過與找下一則防護；同份隔離資料跑 `collectAll`、`createApp`、`/api/status`、`todoBoard`、`briefReport`、`deriveTaskBoard`、`projectConflictsFor`、`resolveCliContext` 與 `renderStages` 標題逐字一致（P2）；未傳 `home` 與假 `home` 絕不洩漏本機真實 `~/.gemini/antigravity/annotations/`（P8）。
> 2. 既有測試零倒退，通過 `scripts/lang.test.mjs`（`_zhscan` 與英文整頁零中文／零禁語）、`npm test` 與 `npm run test:clean`，真實 `~/.pipeline-monitor-agy/` 與 `~/.pipeline-monitor/` 零殘留。
> **技術**：新增 `scripts/title.test.mjs`（由 `scripts/run-tests.mjs` 自動發現執行），並視需要於 `scripts/{collect,todo,lang}.test.mjs` 補齊交叉斷言。

## 混沌推導

▸ **輸入畸形**：`.pbtxt` 含跳脫字元（`\"`、UTF-8 八進位）、巢狀 `{ title: "..." }`、空字串、壞語法或超 64 KB；規格檔無 `#` 標題、標題在 code fence 內或為 `<一句話>` 佔位符；首句為系統標籤、`ask_question`、`NO_WORDS`、截斷在 `Task:` 前的外來 `prompt_wrap` 或純前綴去噪後變空 → 逐層安全回 `null` 往下一層退回，最末退回有效第一句或 `null`（顯示「（還沒有標題）」），絕不拋錯或漏出內部值（R1／P4／P7）。
▸ **權限憑證**：沙盒或系統權限阻擋讀取 `~/.gemini/<root>/annotations/`（`EACCES`/`EPERM`），或常駐服務 `server.mjs` 與一般終端機環境沒有 `ANTIGRAVITY_LS_ADDRESS`／`ANTIGRAVITY_CSRF_TOKEN` → 全程不依賴 LS 憑證、無權限時靜默降級往連結規格／去噪核心句退回（R1）。
▸ **時間與併發**：使用者於 Antigravity 改名對話，或規格開工／結案搬家，或常駐背景服務尚未 `--serve-restart` → 檔案讀取以 `(path, mtimeMs, size)` 快取兼顧 5 秒輪詢效能與改名即時反映；搬家透過 `locateSpec` 與 `basename` 去重追蹤；未重啟由既有 `programChanges` 提醒。
▸ **多路與隔離（P6／P8）**：worktree 已刪但規格已併入主資料夾（`locateSpec` 回 `found:'main'` 唯讀 `mainFile`）、主資料夾 `--spec` 後切進 worktree、已結案蓋章後的歷史規格、同對話多份規格（不亂挑第一份）、以及未傳 `home` 的單元測試（不碰真實 `~/.gemini`）→ 每一條路都有明確規則與隔離測試覆蓋。

## 已拍板（2026-11-30，Oscar 確認）

1. **Antigravity 標題優先**：維持 Antigravity `.pbtxt` 標題優先於連結規格標題，確保與側邊欄同名並尊重手動改名。
2. **截長規則**：上限 50 Unicode 字元，超長時優先於語意分界截斷（至少保留 6 字元才於分界停）。
3. **版面維持乾淨**：不在儀表板或白板額外增加「標題來源標籤／徽章」。
4. **獨立規格預審 6 條補強全數納入**：正式入口傳 `home: homedir()`（#1）、修正 `projectConflictsFor`/`resolveCliContext` 並納入 `lib/cliStages.mjs` 與 `status.mjs`（#2）、③ 限縮 `isWriteEvent`＋`basename` 去重＋跨 `cwd` 連結與動態 `stages`（#3）、`<USER_REQUEST>` 拆框檢查順序（#4）、截斷 `Background...` 外來包裝跳過不退回原文（#5）、`lib/title.mjs` 零 CJK 字面收進 `lib/lang.mjs`（#6）。

## 明確不做

- **不讀取未驗證的 Antigravity 二進位內部檔**（如 `conversation_summaries.db`、`agyhub_summaries_proto.pb`），也不在背景服務呼叫 `ConversationService` 或將 `ANTIGRAVITY_CSRF_TOKEN` 落地。
- **不以啟發式語意猜測或呼叫 LLM 來重寫標題**，也不自作主張判斷 Antigravity 標題「夠不夠具體」而覆蓋使用者改過的名。
- **不改動 `firstPromptsOf()`、`saidByHuman()`、`promptKind()`、`startMatch`、訊息計數或起點（`origin`）邏輯**，也不改動 `hook.sh`／`guard.*`／`escalate.*`／`gate.*`／`remind.sh` 五支生命週期 hook。
- **不在儀表板新增額外的「標題來源標籤／徽章」或重寫前端截斷邏輯**（維持版面簡潔與 P2 單一真相來源）。
- **不更改既有 `（還沒有標題）`／`(no title yet)` 空狀態文案，不新增任何外部 npm 相依**。

## 施作紀錄

- **2026-11-30**：完成實作、雙向測試與整理結案：
  - 新增 `lib/title.mjs` 統一實作 6 層對話標題解析（顯式標題 → Antigravity `.pbtxt` → 唯一連結規格 H1 → `task_dispatched` 標題 → 去噪核心句 → 誠實退回原第一句／`null`），從 `lib/transcript.mjs` 匯出 `BRAIN_ROOTS` 共用，並將中英樣板、規格前綴與語意分界符號集中於 `lib/lang.mjs`（通過 `_zhscan` 零 CJK 字面檢核）。
  - 更新 `lib/rounds.mjs`（移除舊 `titleFromPrompt` 改走 `resolveSessionTitle`，保留既有 `firstPromptsOf`、`saidByHuman`、`promptKind` 與起點語意），並串連 `lib/collect.mjs`、`lib/contextScale.mjs`、`lib/cliTodo.mjs`、`lib/cliStages.mjs`、`server.mjs` 與 `status.mjs` 共用一致的標題解析與 P8 測試隔離。
  - 新增 `scripts/title.test.mjs` 覆蓋 6 層優先序、`.pbtxt` 解碼與異常容錯、連結規格定位、去噪正反例、P7 外來包裝防護、跨端同源與 P8 `home` 隔離。
  - 依 C（cleanup）與 D 魔鬼教官第一輪結果修正 `[P2]`（`linkedSpecTitleOf` 對齊 `roundOf` 與 `specsOfRun` 的 `side` 規格還原與 `nextPrompt` 寫檔視窗）及 3 條細節（4-byte emoji Unicode code point／surrogate pair 解碼、多行獨立任務標籤落到下一行、巢狀 code fence 追蹤），並完成 `--tier-checked` 確認 `lib/title.mjs` 留在一般程式區。
  - 上線版本：v0.19.0
