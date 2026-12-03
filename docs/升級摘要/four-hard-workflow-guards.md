# 功能：防 AI 繞過與假通過的四道硬卡榫（A 兩拍與代價硬驗、預審 3+3、反例測試、E 真實現場）

分級：預測至少 **T2**（因為結案升版預計動到危險清單上的 `plugin.json`；另修改程式區的 `lib/checklist.mjs`、`lib/cliReport.mjs`、`lib/cliRerun.mjs`、`lib/verify.mjs`、`lib/lang.mjs`、`skills/spec/SKILL.md`、`skills/spec-precheck/SKILL.md`、`skills/chaos-check/SKILL.md`、`skills/verify/SKILL.md`、`rules/AGENTS.md`，新增測試 `scripts/guards.test.mjs` 並更新 `scripts/{precheck,verify,lang,skills}.test.mjs`、`package.json` 與 `AGENTS.md` 索引）。T2 要求 A、規格預審、C、D 與補測試。

> 2026-12-02 依本專案近 12 天 `agy-pipeline --retrospect` 真實紀錄（規格預審 21 次全 `found` 每次塞滿 7–8 條技術細節、`gate_blocked` 47 次有 35 次為 `D:ask`、E 驗收唯一抓出真 bug 的 11/26 為本機真實資料、以及現行 `lib/tier.mjs` 補測試只驗 `touchedTests > 0`）與現場「直接開對話施工卻沒進誠實任務板」返工複盤，經 Oscar 拍板先將此四道硬卡榫寫成規格開工。
> 讀了：`AGENTS.md`、`docs/FAILURE-PATTERNS.md`、`.agents/pipeline-stages.json`、`hooks.json`、`gate.mjs`、`guard.mjs`、`escalate.mjs`、`lib/{checklist,cliReport,cliRerun,verify,lang,tier}.mjs`、`skills/{spec,spec-precheck,chaos-check,verify}/SKILL.md`、`docs/升級摘要/{spec-chaos-precheck,honest-running-state-and-precheck-sync}.md`、`scripts/{precheck,skills,lang,docsIndex}.test.mjs`，以及 `agy-pipeline --retrospect` 與 `agy-pipeline --context` 反查結果；找不到 `docs/SPEC-TEMPLATE.md`（沿用既定最小格式）。

## 這是為了解決什麼

把容易被 AI 當成軟建議或靠「形式合規／自造假資料」繞過的四個環節，改成由 CLI 程式硬拒收與必查反例把關的四道硬卡榫，避免規格偷渡常用入口、預審被細碎技術洗版、測試只測順風球、以及 E 驗收只靠假資料演出「全部看到了」而造成一再返工。

## 日常入口與時間線

- **非標準入口 1（直接拿既有舊規格施工，例如此刻另一 worktree 進行中的 `docs/進行中/day-handdrawn-theme-unify.md`）**：這份舊規格沒有新欄位；因規格結構硬檢只綁在 `--report A ok`（寫新規格收尾），不綁 `--spec` 或歷史歸檔讀取，既有施工中 worktree 與 `docs/升級摘要/` 既有的 64 份歷史規格完全不受阻擋。
- **非標準入口 2（使用者口頭要寫規格，尚未先看現場對焦 vs 同對話已對焦拍板）**：尚未對焦時，A 第 1 拍禁止建 `docs/規劃中/*.md`，只先對照真實現場給白話預演並停下問方向；若同對話已先對焦並由使用者拍板方案（例如本對話），才進第 2 拍落盤規格並接受 `--report A ok` 硬檢。
- **非標準入口 3（AI 試圖走捷徑繞過：用 `--report A ok "寫好了"` 省略檔名、明確不做漏寫「代價：」、預審漏答前提拷問或塞超過 3 條技術毛病、E 驗收省略來源標籤或只交假資料不寫原因）**：CLI 當場回傳非零（`exit 1`）且不寫入事件紀錄；事件沒落地，儀表板與收工門禁就不會放行。
- **時間線 4 個瞬間**：
  1. *A 第 1 拍對焦中*：尚未建立規格檔與 `--report A`，白板維持進行中，不提前亮「等你點頭開工」紅燈。
  2. *A 第 2 拍落盤但 `--report A ok` 被拒收*：紀錄檔零寫入，儀表板 A 格維持「規格撰寫中，AI 還沒記結論」，直到補齊必填段落與代價重跑成功。
  3. *規格預審進行與記 `--precheck`*：子 agent 執行中任務板／白板列「等待子 agent 回報」；跑完記 `--precheck` 須通過 3 題必答與技術發現 ≤ 3 條才寫入，AI 停下後才轉等你點頭。
  4. *E 驗收走查與記 `--report E`*：開臨時埠唯讀看本機真實現場（隔離假資料僅補測壞況）；記結論時強制驗每條來源標籤，終端機與儀表板共用呈現幾條真實現場、幾條隔離假資料。

## 驗收條件

**AC-1　A 寫規格改「兩拍先對現場」，且 `--report A ok` 程式硬驗必填「日常入口與時間線」與「明確不做每條必帶代價」** ✅ 對過 2026-12-02
> **白話**：以後寫規格不能再一口氣憑空交卷、把麻煩的日常用法藏進「明確不做」偷渡；AI 得先看真實現場跟你對焦方向，真的寫出規格後，終端機指令還會直接檢查檔案裡有沒有寫出「日常入口與時間線」和每一條明確不做的「畫面代價」，少寫就當場拒收，不靠 AI 自律。
> **會發生的情況**：
> 1. `skills/spec/SKILL.md` 改為兩拍結構：第 1 拍先看本機真實現場（如 `--todo`、`--tasks`、活對話／worktree），輸出白話畫面預演、至少 2 條非標準日常入口與待拍板問題後停下，**第 1 拍禁寫 `docs/規劃中/*.md`**（僅同對話已先對焦拍板方向才直接進第 2 拍）；第 2 拍最小格式新增必填段 `## 日常入口與時間線`（EN：`## Everyday entries & timeline`）與每條 `## 明確不做`（EN：`## Not doing`）必附 `代價：`（EN：`Cost:`）。
> 2. 執行 `agy-pipeline --report A ok "<規格路徑>"`（對象為 `stages.json` 第一個帶 `skill` 的關卡，不寫死 `'spec'`）時，CLI 從說明抽出規格路徑並逐份讀取驗證：
>    - 未給任何規格路徑、檔案在本工作區找不到或讀不到、讀不出任何 AC、缺少 `## 日常入口與時間線`（或實質項目少於 2 條／僅含佔位符）、缺少 `## 明確不做`（或無清單項）、或「明確不做」任一頂層條目缺少非佔位符的 `代價：`／`Cost:`（排除 code fence 內範例，P4）→ **直接拒收（`exit 1`，不寫入 `stage_report` 事件）**並逐條列出缺項。
>    - 全部符合（中英雙語皆認）→ 照常寫入 `stage_report` 並回傳 `0`。`--report A found`、既有 `--spec` 連結與歷史歸檔檔不受影響。
> **技術**：`lib/lang.mjs` 定義 `ENTRIES_TIMELINE_HEAD`、`COST_CLAUSE_RE`、`PLACEHOLDER_RE`（`both()` 雙語並排）；`lib/checklist.mjs` 匯出單一真相來源 `validateSpecGuards(text)`（跳過 code fence、支援多行清單項，P2／P4）；`lib/cliReport.mjs` `doReport` 在首個 `skill` 關卡且 `verdict === 'ok'` 強制呼叫驗證；更新 `skills/spec/SKILL.md`（守住 `description < 1,536`、`TERMS`、`RED_LINES_EN`、`--context` 與「沒列到的不代表無關」）與 `rules/AGENTS.md`。必測反例：漏檔名、檔案不存在、缺入口段、僅佔位符、明確不做漏寫「代價：」或填「無」、假寫在 code fence 裡全數拒收零寫入。

**AC-2　規格預審瘦身為「必答 3 題前提拷問＋最多 3 條致命技術死法」，`--precheck` 程式硬驗少答或超額直接拒收** ✅ 對過 2026-12-02
> **白話**：預審不再用 7～8 條技術細枝末節把考卷塞滿交差；改為強制先回答「日常入口、同頁打架、過渡瞬間」3 題前提拷問，致命技術死法最多只准列 3 條，少答任何一題、超額湊數、或明明列了問題條目卻記 `ok`，`--precheck` 指令直接拒收不讓收尾。
> **會發生的情況**：
> 1. `skills/spec-precheck/SKILL.md` 與 `agy-pipeline --round precheck` 統一改為兩段式輸出：
>    - 第一段必答 3 題（無論 `ok` 或 `found` 皆必答，禁止空白或佔位符）：`入口拷問：`／`Entry check:`、`同頁拷問：`／`Same-page check:`、`瞬間拷問：`／`Transition check:`。
>    - 第二段致命技術死法上限從 8 條砍到 **3 條**（超過只留最嚴重的 3 條並標明砍掉幾條）。
> 2. 執行 `agy-pipeline --precheck <ok|found> "<說明>"` 時由共用函式驗證：
>    - 缺少任 1 題必答標籤、或該題後方為空白／佔位符 → **直接拒收（`exit 1`，不寫入 `spec_precheck`）**。
>    - 條列之技術發現條目（`- [判準]`／`1. [判準]` 等，排除 3 題拷問行）**超過 3 條** → **直接拒收（`exit 1`，不寫入 `spec_precheck`）**。
>    - 結論填 `ok` 卻附帶任何 `[判準]` 發現條目（R2）→ **直接拒收（`exit 1`，不寫入 `spec_precheck`）**並要求改記 `found`。
>    - 歷史既有 21 筆舊格式 `spec_precheck` 紀錄讀取端維持完全相容。
> **技術**：`lib/lang.mjs` 定義 `PRECHECK_QUESTIONS`（3 題中英 `both()`）；`lib/checklist.mjs` 匯出 `validatePrecheckNote(verdict, text)` 供 `lib/cliReport.mjs` `doPrecheck` 與測試共用（P2）；更新 `lib/cliRerun.mjs` `roundOfPrecheck` 提示與 `skills/spec-precheck/SKILL.md`（維持 `description < 1,536`、全部英文觸發句、`TERMS`、`RED_LINES_EN`、英文固定結尾與 `--round precheck` 契約）。必測反例：漏答任一題、答佔位符、硬塞 4 條技術發現、`ok` 偷帶發現條目全數拒收零寫入；舊歷史紀錄讀取零異常。

**AC-3　寫程式與補測試明定「先紅再綠＋壞掉情況測試」，D 魔鬼教官必查並對「只有順風測試」直接報 `found`** ✅ 對過 2026-12-02
> **白話**：不再允許 AI 寫完程式才反推幾條「一定會過」的順風測試交差；規則與魔鬼教官明定修問題前先寫會紅燈的重現測試、每個 AC 必配壞掉情況測試，而且 D 魔鬼教官檢查時只要發現這一輪只有順風測試，直接報 `found` 擋下來。
> **會發生的情況**：
> 1. `rules/AGENTS.md`（嚴守 `< 24,000 bytes`、無 frontmatter）補入「反例測試契約」：修 bug／補防呆必先寫能重現壞掉情況的測試並實跑看到紅燈，再修程式轉綠；每個新增／改動 AC 的測試須成對涵蓋正常路與壞掉／蓄意繞過情況。
> 2. `skills/chaos-check/SKILL.md` 升級測試查核為必查項：檢視本輪改動對應測試檔是否具備「把實作拿掉或蓄意繞過就會紅燈」的反例測試；若本次動到程式區卻只有順風測試、缺少壞掉情況測試，**強制記為 `found` 發現**，不可記 `ok`。
> 3. `agy-pipeline --round D`（`lib/cliRerun.mjs`）列完本輪改動範圍與歷史反查後，加印一行提醒檢查本輪測試是否包含壞掉／反例覆蓋（中英雙語，P2）。
> **技術**：更新 `rules/AGENTS.md`、`skills/chaos-check/SKILL.md`（維持 `description < 1,536`、`TERMS`、`RED_LINES_EN`、`noLevelOf` 全四種原因、歷史反查與升版順序契約）、`lib/cliRerun.mjs`。必測反例：透過 `scripts/skills.test.mjs` 正反例檢查釘死規則與 `--round D` 雙語提示不被刪改。

**AC-4　E 驗收強制標明證據來源（`[真實現場]` vs `[隔離假資料]`），且禁止無故只憑自造假資料交差** ✅ 對過 2026-12-02
> **白話**：驗屋師傅以後不能只拿自己捏出來的乾淨示範資料回報「全部看到了」；每一條驗收結果都要標清楚看的是「真實現場」還是「隔離假資料」，終端機跟儀表板都照實印出來；如果全部只看假資料又不說明為什麼不能看真實現場，`--report E ok` 直接拒收。
> **會發生的情況**：
> 1. `lib/verify.mjs` `parseWalk` 辨識每條 `看到了`/`seen` 與 `沒看到`/`not seen` 的證據來源標籤（中文 `[真實現場]` vs `[隔離假資料]`；英文 `[live]`／`[real]` vs `[fixture]`／`[mock]`；`驗不了`/`can't verify` 不要求），未標者記為 `unlabeled`。`walkSummary` 彙總 `live`、`fixture`、`unlabeled` 真實整數，`summaryLine` 與 `walkItems` 由單一來源呈現來源統計與逐條標註（歷史舊 E 紀錄無標籤時誠實呈現、絕不瞎猜為真實現場，R1）。
> 2. `lib/cliReport.mjs` `doReport` 針對瀏覽器驗收關（`st.type === 'browser'`）執行兩條硬檢：
>    - 若任一條 `看到了`／`沒看到` 漏標來源（`unlabeled > 0`）→ **直接拒收（`exit 1`，不寫入 `stage_report`）**並印合法格式範例。
>    - 若 `verdict === 'ok'`、存在 `看到了` 條目且 `live === 0`（全為 `[隔離假資料]`），又未在摘要／回報中附帶非空之 `真實現場不適用：`／`No live check:` 具體原因 → **直接拒收（`exit 1`，不寫入 `stage_report`）**；若已寫明原因則允許記下，但 `summaryLine` 明標「僅看隔離假資料，未看真實現場」（R1／R2）。
> 3. 更新 `skills/verify/SKILL.md` 與 `lib/cliRerun.mjs` `--round E` 範例與規則，明定動到畫面時必開臨時埠唯讀看一次本機真實現場，隔離假資料僅補測現場欠缺之極端壞況。
> **技術**：`lib/lang.mjs` 定義 `WALK_SOURCES`（`live: both('真實現場', 'live')`、`fixture: both('隔離假資料', 'fixture')`、`NO_LIVE_REASON`）；`lib/verify.mjs` 擴充 `parseWalk`、`walkSummary`、`walkItems`、`summaryLine`（單一來源給終端機與網頁共用，P2）；`lib/cliReport.mjs` 加入硬拒收檢查；更新 `skills/verify/SKILL.md` 與 `lib/cliRerun.mjs`。必測反例：漏標來源拒收、純假資料記 `ok` 且無原因拒收、填空白原因拒收、舊無標籤紀錄不瞎猜為真實現場。

**AC-5　四道卡榫全配「蓄意繞過會紅燈拒收」的壞掉情況測試，中英雙語零殘留、零禁語，本機與乾淨副本全綠** ✅ 對過 2026-12-02
> **白話**：這四道卡榫不是寫好看的——我們直接寫一套「故意偷懶繞過」的測試，親眼驗證程式真的每一關都紅燈拒收、不寫入任何假成功紀錄；切換英文零中文殘留、零紅線禁語，且既有全套測試與乾淨副本檢查全綠。
> **會發生的情況**：
> 1. 新增 `scripts/guards.test.mjs`（每段 `section()` 標記對應 `P2`/`P4`/`P5`/`P6`/`P10`），先寫壞掉／繞過反例確認紅燈，再實作轉綠，覆蓋 AC-1 ～ AC-4 所有拒收與放行正反邊界及歷史紀錄相容性。
> 2. 同步更新 `scripts/precheck.test.mjs`、`scripts/verify.test.mjs`、`scripts/lang.test.mjs`、`scripts/skills.test.mjs` 對齊新 CLI 硬檢契約與中英雙語（過 `_zhscan` 與紅線禁語檢查）；執行 `npm test` 與 `npm run test:clean` 檢查全綠且真實 `~/.pipeline-monitor-agy/` 零殘留。
> **技術**：所有測試採隔離暫存 repo 與 `AGY_PIPELINE_HOME`（P8）；不觸碰真實家目錄與常駐服務。

## 混沌推導

▸ **輸入畸形（P4 假標題與佔位符繞過）**：AI 把 `## 明確不做` 或 `代價：` 放在 markdown code fence 裡、寫 `代價：<待補>`／`代價：無`、或在預審的 3 題必答後面只留空白／`N/A` → `validateSpecGuards` 與 `validatePrecheckNote` 一律跳過 fenced code block 並比對佔位符清單，視為缺項拒收（`exit 1`）。
▸ **併發與多份規格（P6）**：一次 A 寫兩份規格（`--report A ok "docs/規劃中/a.md、docs/規劃中/b.md"`），其中一份合格、另一份缺「代價：」或找不到 → 逐份驗證，只要任一份不合格就整筆拒收，避免帶病通關。
▸ **時間與舊資料相容（P5／R1）**：專案既有 64 份 `docs/升級摘要/*.md`、進行中的舊規格（如 `day-handdrawn-theme-unify.md`）、既有 21 筆舊 `spec_precheck` 與舊 E 驗收紀錄皆不含新欄位 → 讀取端維持寬容解析並誠實標記（舊 E 紀錄不把缺標籤當成真實現場）；硬拒收僅作用於新執行的 CLI 寫入指令（`--report A ok`、`--precheck`、`--report E`）。
▸ **雙語漂移（P2）**：中文規格混寫英文 `Cost:`、或英文模式 `--lang en` 下錯誤提示漏翻中文／冒出紅線禁詞（`passed`、`verified`、`all clear`）→ 標籤與正則集中於 `lib/lang.mjs` 以 `both()`／`zhEn()` 並排定義，通過 `scripts/lang.test.mjs` `_zhscan` 與禁詞掃描。
▸ **權限與寫檔失敗**：驗證通過後若寫入紀錄檔遇 `EPERM`/`EROFS` → 維持既有大聲報錯並回傳 `1`，絕不印成功（R2）。

## 明確不做

- **不改動五支生命週期 hook（`hook.sh`、`guard.*`、`escalate.*`、`gate.*`、`remind.sh`）的執行契約與 `stages.json` 五關數量**。
  - **代價**：硬擋發生在 CLI 記結論那一刻（`--report A ok`、`--precheck`、`--report E`）；如果一個專案還沒設定分級、收工門禁不會擋，而 AI 根本不跑那些記結論指令，這幾道 CLI 硬檢就不會自動跳出來攔它。
- **不對「測試檔內容是不是只寫順風測試」做程式碼 AST 靜態語意分析或改 `gate.mjs` 強攔**。
  - **代價**：寫程式階段的「先紅再綠」與「壞掉情況測試」仍靠常駐規則、實跑證據與 D 魔鬼教官把關；若某輪不跑 D（例如未設分級），`gate.mjs` 仍只檢查有沒有改到測試檔（`touchedTests > 0`），抓不到測試裡只寫順風球。
- **不把「誠實任務板自動收錄未入表活對話」混進本份規格**。
  - **代價**：本份規格完工上線前，像此刻「儀表板手繪風格優化計劃」這類沒先寫進 `pipeline-tasks.json` 的直接開工對話，仍只出現在上方「還差什麼」白板、不會出現在下方誠實任務板（留待本套四道卡榫落地後另立規格處理）。
- **不回溯驗證或阻擋 `docs/升級摘要/` 既有的 64 份歷史規格、他對話既有 `--spec` 連結規格、或歷史紀錄檔裡的舊事件**。
  - **代價**：舊規格與舊紀錄不會補顯示新欄位（例如舊 E 紀錄不會有真實現場／假資料統計），本輪四道卡榫僅對上線後新執行的紀錄生效。

## 已拍板（2026-12-02，Oscar 確認「照建議開工」）

1. **納入獨立規格預審全部 6 條補強**：
   - ① `gate.mjs` 觸發 `A:precheck` 須檢查 `Boolean(aStage.doneAt)`，避免第 2 拍落盤但 `--report A ok` 被拒收時提前催跑預審（與 `todo.mjs` `!specOpen` 同調，P2）。
   - ② AC-4 補上「`--report E ok` 時 `walk.items.length === 0`（零格式化純文字）一律拒收」；`parseWalk` 掃來源標籤前先剝除 `QUOTED`（`「…」`/`"…"`/`“…”`）原文防誤讀畫面內字樣，引號外同時出現雙標籤視同衝突拒收。
   - ③ AC-2 明定 `--precheck` 第 0 行為摘要句、第 1 行起含 3 題必答（維護 `precheckLine`／長文 `noteFile` 契約）；技術發現計數不限死 `[判準]` 方括號，對 3 題以外所有頂層清單項計數，且在 `MAX_NOTE_BYTES` 截斷前先對全文執行驗證。
   - ④ AC-1 `--report A ok` 路徑解析支援子目錄相對路徑、含空白檔名與 `locateSpec` 讀 `mainRoot`，並刻意限定須位於未完成規格資料夾（`docs/規劃中|進行中` / `docs/planned|in-progress`），純文字或已歸檔檔明確拒收指路。
   - ⑤ AC-4 `doReport` 依 `walk.all` 檢查每筆 `saw`/`missing` 防重覆覆寫偷渡；`walkSummary` 來源數只計入對得上 `expected` 的條目；僅 `fixture > 0 && live === 0 && unlabeled === 0 && conflict === 0` 時於 `summaryLine` 與 `eWhere` 標示「僅看隔離假資料，未看真實現場」，舊無標籤紀錄維持誠實不瞎猜。
   - ⑥ `PLACEHOLDER_RE` 採去括號空白後整段匹配（防誤殺「代價：無需改 UI」），所有新增雙語標籤／正則集中於 `lib/lang.mjs` `both()` 過 `_zhscan`，同步翻新既有關聯測試。

## 施作紀錄

### 2026-12-02　階段 A（規格與預審）＋ 階段 B（先紅再綠、程式實作與全套驗證）

- **階段 A 與規格預審**：寫就規格並由獨立唯讀 `research` 子 agent 跑過一輪 `spec-precheck`（記 `--precheck found` 6 條）。Oscar 確認「照建議開工」後，將規格搬移至 `docs/進行中/four-hard-workflow-guards.md`，更新 [AGENTS.md](../../AGENTS.md) 索引並納入 6 條預審補強。
- **先紅再綠實測**：修改任何產品程式碼前先建立 [scripts/guards.test.mjs](../../scripts/guards.test.mjs)，實跑 `node scripts/guards.test.mjs` 觀察 31 項失敗（共 46 項），確認蓄意繞過四道卡榫皆呈紅燈；實作完成並修正測試中 1 處縮排替換正則後重跑達 65/65 項全數通過。
- **階段 B 改動檔案**：
  - [lib/lang.mjs](../../lib/lang.mjs)：集中以 `both()`／Unicode 跳脫定義 `ENTRIES_TIMELINE_HEAD`、`COST_CLAUSE_RE`、`PRECHECK_QUESTIONS`、`precheckQuestionOf`、`isPlaceholderText`、`WALK_SOURCES`、`NO_LIVE_REASON_LABEL`、`walkSourceScan`、`stripWalkTagsOutside`、`parseNoLiveReason`（零 `_zhscan` 違規）。
  - [lib/checklist.mjs](../../lib/checklist.mjs)：新增並匯出 `validateSpecGuards`（跳過 code fence、檢查 AC、`## 日常入口與時間線` ≥ 2 條、與 `## 明確不做` 每條帶非佔位符 `代價／Cost`）及 `validatePrecheckNote`（第 0 行摘要＋3 題必答＋技術發現 ≤ 3 條＋`ok` 禁帶條目）。
  - [lib/verify.mjs](../../lib/verify.mjs)：`parseWalk` 剝除 `QUOTED` 原文後掃描來源標籤與 `noLiveReason`；`walkSummary` 依 `expected` 分母統計 `live`／`fixture`／`unlabeled`／`conflict` 與 `fixtureOnly`；`summaryLine`、`walkItems`、`eWhere` 共用來源呈現並對舊無標籤紀錄保持誠實不瞎猜。
  - [lib/cliReport.mjs](../../lib/cliReport.mjs)：`doReport` 對寫規格 ok 強制執行路徑解析與 `validateSpecGuards`（支援空白檔名、子目錄相對路徑、`locateSpec`、拒收已歸檔與多份規格任一不合格）；對瀏覽器驗收關強制拒收 `items.length === 0`、`walk.all` 任一漏標／衝突來源與無故全假資料 `ok`；`doPrecheck` 於 `MAX_NOTE_BYTES` 截斷前執行 `validatePrecheckNote`。
  - [gate.mjs](../../gate.mjs)：`A:precheck` 觸發條件補上 `Boolean(aStage.doneAt)`，防止 `--report A ok` 被拒收後提前催跑預審。
  - [lib/cliRerun.mjs](../../lib/cliRerun.mjs)：更新 `--round precheck`、`--round D`（雙語反例／壞掉測試檢查提醒）與 `--round E`（來源標籤與 `真實現場不適用：` 契約提示）。
  - [skills/spec/SKILL.md](../../skills/spec/SKILL.md)、[skills/spec-precheck/SKILL.md](../../skills/spec-precheck/SKILL.md)、[skills/chaos-check/SKILL.md](../../skills/chaos-check/SKILL.md)、[skills/verify/SKILL.md](../../skills/verify/SKILL.md)、[rules/AGENTS.md](../../rules/AGENTS.md)：同步四道硬卡榫與「先紅再綠＋壞掉情況測試」規則（`rules/AGENTS.md` 維持 `< 24,000 bytes`，`skills/` 維持既有中英契約）。
  - [scripts/guards.test.mjs](../../scripts/guards.test.mjs)（新增）與 [scripts/{precheck,verify,lang,skills}.test.mjs](../../scripts/precheck.test.mjs)：補齊四道卡榫正反反例測試與契約驗證。
- **測試驗證**：執行 `node scripts/verify.test.mjs`（222/222）、`npm test`（41/41 支測試檔檢查全綠，真實 `~/.pipeline-monitor-agy/` 與 `~/.pipeline-monitor/` 零殘留）及 `npm run test:clean`（`2ddf6fd`，40/40 支測試檔檢查全綠）。
- **階段 C（打掃，`--report C ok`）**：檢查本輪 11 個非測試檔（5 支測試檔維持唯讀），安全刪除 2 項死碼（`lib/checklist.mjs` 未使用之 `plural` import，與 `lib/lang.mjs` 零呼叫點之 `WALK_TAG_PREFIX_RE`／`stripWalkSourceTag`），另留 1 條建議；刪除後重跑 `npm test`（41/41 支測試檔檢查全綠）。
- **階段 D 第 1 輪（魔鬼教官，`--report D ok`）**：依 T1 由本對話檢視 `git diff 2ddf6fd` 全部 16 個改動／新增檔，對照 `docs/FAILURE-PATTERNS.md`（P1–P13）、R1–R3 與反例測試覆蓋必查，未對到已知死法。
- **結案升版與歸檔（2026-12-02）**：依已讀外掛技能重新以新版 `node status.mjs --report A ok` 驗證規格結構放行後，將 [package.json](../../package.json) 與危險清單檔 [plugin.json](../../plugin.json) 升版至 `0.24.0`（觸發 `force_ask` 經使用者核准），規格自 `docs/進行中/` 搬移歸檔至 `docs/升級摘要/four-hard-workflow-guards.md` 並更新 [AGENTS.md](../../AGENTS.md) 索引，並完成階段 C 打掃與 1 名獨立唯讀子 agent T2 階段 D 魔鬼教官審查（沒對到已知死法）。後因主線 `main`（`8f3b003`）先行上線 `v0.24.0`／`v0.25.0`，併入 `main` 時將結案版本號同步調整為 `0.26.0`（觸發 `force_ask` 經使用者核准）。
- 上線版本：v0.26.0
