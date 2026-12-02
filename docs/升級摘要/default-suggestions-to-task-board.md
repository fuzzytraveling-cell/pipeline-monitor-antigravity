# 功能：建議卡／另開新對話任務預設全面收斂到誠實任務板

分級：預測至少 **T2**（預計修改程式區 `rules/AGENTS.md`、`skills/director/SKILL.md`、`skills/retrospect/SKILL.md` 與測試 `scripts/skills.test.mjs`、`scripts/director.test.mjs`，且結案升版 `v0.23.0` 會動到危險清單 `tiers.danger` 上的 `plugin.json`，並更新 `package.json`、`AGENTS.md` 文件索引與視需要更新 `docs/ROADMAP.md`）。T2 要求 A、C、D 與補測試。

> 2026-12-01 從最新 `main`（`v0.22.0` `12edbd8`）重新規劃並納入獨立預審 8 條補強，經 Oscar 回覆「照建議開工」搬入 `docs/進行中/` 施工（對應誠實任務板 `T-21`）。
> 讀了：`AGENTS.md`、`README.md`、`docs/ROADMAP.md`、`docs/FAILURE-PATTERNS.md`、`.agents/pipeline-stages.json`、`.agents/pipeline-tasks.json`、`package.json`、`plugin.json`、`rules/AGENTS.md`、`skills/{spec,spec-precheck,director,retrospect}/SKILL.md`、`lib/{tasks,cliReport,cliTodo,cliFacts}.mjs`、`status.mjs`、`docs/升級摘要/{merge-suggestions-into-task-board,honest-task-board-director-dispatch,retrospect-skill,task-board-copy-button-scope,honest-running-state-and-precheck-sync}.md`、`scripts/{_harness,skills,director,docsIndex,askQuestion}.test.mjs` 與 `agy-pipeline --context` 反查結果；找不到 `docs/SPEC-TEMPLATE.md`（沿用最小格式）。

## 這是為了解決什麼

解決 `v0.16.0` 只在「已有任務板的 `director`／`retrospect`」停開 `--suggest`，導致一般對話或尚未建檔的 git 專案收到「開建議卡／開新任務／另開對話處理」要求時仍慣性往 `--suggest` 塞卡、讓待辦重新分散成兩套清單的問題，將預設行為全面收斂到該專案主資料夾的誠實任務板（`.agents/pipeline-tasks.json`）。

## 驗收條件

**AC-1　任何對話開建議卡或另開新對話任務，預設全面收斂到專案主資料夾的誠實任務板（含未建檔 git 專案主動提議建檔）** ✅ 對過 2026-12-01
> **白話**：以後不管在哪一個對話裡，只要你說「幫我開張建議卡」「開新任務」或「這件另開對話做」，AI 都先查工地大任務板並先確認主資料夾實際位置：已經有板子就幫你擬好卡片草稿、經你確認寫進主資料夾的既有任務清單；還沒掛板子的 git 專案，也先主動提議幫你把大任務板建起來，不再默默貼回舊小便條。
> **會發生的情況**：
> 1. 更新 `rules/AGENTS.md`，將任務板單軌規則從僅限 `director`／`retrospect` 擴大為**所有對話通用預設**：口語說「開建議卡／開新任務／另開對話處理」一律先走任務板入口（僅明確點名 `--suggest` 或明拒任務板才走兜底），在 git 專案內一律先執行 `agy-pipeline --tasks` 查現況；同時依 **P7** 排除對話開頭由系統或他對話包入的背景摘要（`Background (from the session that started this one):`／`Task (from the session that started this one):`，不將背景字句當成使用者開任務指令或確認原話）。
> 2. **唯讀安全定位主資料夾 `mainRoot` 與實際任務檔（P13／P11／P6／P2）**：因 `lib/tasks.mjs` 的 `--tasks` 在 `ok`／`empty`／`unset` 不印出主資料夾實體路徑與 `relPath`，擬草稿或寫檔前一律先用 `git worktree list --porcelain` 第一筆 `worktree `（或 `dirname(real(resolve(cwd, commonDir)))`，與 `lib/git.mjs` `gitContext` 同一算法，避免誤寫進 `.git/` 或混淆相對 `.git` 與 worktree 絕對路徑）確認主資料夾 `mainRoot`，再檢查 `mainRoot/.agents/pipeline-tasks.json` 與 `mainRoot/.claude/pipeline-tasks.json` 哪一份存在。
> 3. **已有任務板（`ok`／`empty`）**：對照 `--tasks`，並視需要併查 `--cards`（若印出「紀錄裡找不到這個專案／`isn't in the records`」照實說明本機紀錄看不到舊卡但不擋流程，R1／P5）與未完成規格資料夾（位於獨立 worktree 時同步檢查當前 worktree 與 `mainRoot` 兩邊的 `docs/規劃中/`、`docs/進行中/` 及英文資料夾，P6）避免重複或重開使用者說不做了的項目；提出符合結構的精簡任務草稿（僅 `{ id, title, epic?, spec?, dependsOn?, prompt?, model? }`，不重複 `id`、`spec` 僅寫純 slug、絕不手寫 `status`/`column`/`percent`/`progress`/`done`/`completedAt`），**經使用者確認後寫入主資料夾既有的任務清單檔**（優先 `.agents/pipeline-tasks.json`；若主資料夾僅有 `.claude/pipeline-tasks.json`，預設直接沿用更新該檔，僅在使用者明確確認遷移至 `.agents/pipeline-tasks.json` 時必將舊 `.claude/pipeline-tasks.json` 一併搬移或移除，確保兩者不並存，P2），不跑 `--suggest`。
> 4. **尚未建檔的 git 專案（`unset`）**：不預設直開 `--suggest`，先對照 `--cards`（同上處理「紀錄裡找不到這個專案」）與雙邊未完成規格資料夾防重後，**主動提議**在主資料夾建立 `.agents/pipeline-tasks.json` 並附上初始任務草稿（在提供或退回選填 `--suggest` 彈性前，必先唯讀檢查 `git rev-parse --verify -q HEAD`，`0 commit` 專案不提供 `--suggest` 選項，P6／R1），**經使用者確認後**才新建並寫入。
> 5. **寫後驗證與主資料夾提醒（R2）**：每次寫入、新建或遷移主資料夾任務檔後必重跑 `agy-pipeline --tasks` 核對解析成功並看到全部舊／新項目才回報完成（並註明 `0 commit` 專案帶 `spec` 的任務因無主線分支會依設計顯示於 `問不到／待釐清`，不誤判為設定壞檔）；若主資料夾留有未 commit 變更順帶提醒使用者（避免日後 `--wrap dispatch` 因主資料夾不乾淨被擋）。維持 `rules/AGENTS.md` 不含 YAML frontmatter、`< 24,000 bytes`，完整保留三條紅線、`retrospect`、`--retrospect`、`--tasks`、`--wrap dispatch`、`任務板單軌` 與 `ask_question` 條目。
> **技術**：更新 `rules/AGENTS.md`「工作流與指令入口」任務板條目；維持既有測試要求的全部契約關鍵詞與位元組上限。

**AC-2　明確界定唯二 `--suggest` 兜底條件，並將非 git、`0 commit` 與任務板異常三種邊界清楚分流** ✅ 對過 2026-12-01
> **白話**：舊的小便條（`--suggest`）不再是預設，只留給兩種明確情況——你親口點名「用 `--suggest` 開」或明說不要建／寫任務板，或是真的寫不進主資料夾的任務板；如果這裡根本不是 git 專案、或專案連一筆存檔都還沒有（小便條指令自己也寫不進去），就直接給你可複製的交辦文字不裝開成了；如果任務板檔案壞掉或沒權限看，一律先報錯停手問你，絕不偷偷開卡。
> **會發生的情況**：
> 1. **唯二允許退回輕量 `--suggest` 兜底的條件**（三份文件同步）：① **使用者明確指定**改用輕量 `--suggest`（僅當明確點名指令／機制如「用 `--suggest` 開」「不要建／寫任務板，改開輕量建議卡」時成立，口語「幫我開一張建議卡」不屬此類，P4／P6）且經 `git rev-parse --verify -q HEAD` 確認非 `0 commit`；② git 專案主資料夾的 `.agents/pipeline-tasks.json` **無法寫入**（如目錄唯讀、權限不足或獨立 worktree 寫檔邊界觸不到主資料夾）且經 `git rev-parse --verify -q HEAD` 確認可用 `--suggest`（先照實說明無法寫入的原因，絕不偷改當前 worktree 副本冒充主資料夾已生效）。走 `--suggest` 必先跑 `--cards` 去重（若印「紀錄裡找不到這個專案／`isn't in the records`」照實說明看不到舊卡但不擋流程）、不重開使用者說不做了的卡、用 stdin `<<'EOF'` 餵內文，並核對終端機確實印出「放上儀表板了」／`Put on the dashboard` 才回報完成（R2）。
> 2. **非 git 專案與 `0 commit` 專案獨立分流（不與待修復壞檔混寫，P2／P6／R1／R2）**：
>    - **非 git 專案**（`--tasks` 印 `這裡看起來不是一個 git 專案`／`doesn't look like a git project`）：因現行 `status.mjs` 在 `!ctx.isGit` 會早退回 `0` 且不寫入 `--suggest` 事件，三份文件統一明定照實告知「這裡不是 git 專案，無法建立任務板也無法寫入 `--suggest`」，直接在回覆中附上可複製的新對話交辦文字，絕不假裝開卡成功。
>    - **`0 commit` git 專案**：因現行 `status.mjs` 在 `!ctx.hasCommits`（印 `還沒有任何 commit`／`has no commits yet`）會於 `--suggest` 前早退回 `0` 且不寫事件，且 `--tasks`／`--cards` 執行時不會主動印出 `還沒有任何 commit`，故進 `--suggest` 兜底或列出該選項前必先檢查 `git rev-parse --verify -q HEAD`，**`0 commit` 專案全面禁用 `--suggest` 兜底**（無論使用者要求 `--suggest` 或主資料夾無法寫入，皆照實說明須至少 1 個 commit 才能寫入 `--suggest` 並改附純文字交辦）；但因 `--tasks` 支援 `0 commit`，仍優先主動提議建立 `.agents/pipeline-tasks.json`。
> 3. **任務板異常或問不到（`broken`／`unreadable`／`no-main`／權限被擋）**：三份文件維持完整中英異常字樣與 `lib/tasks.mjs`／`status.mjs` 逐字同步（`設定有誤`／`讀不懂`／`結構不符`／`讀取失敗`／`沒有權限讀取`／`沒有權限存取`／`找不到主資料夾` 及英文 `has errors`／`can't be parsed`／`has an invalid structure`／`Couldn't read task list`／`No permission to read task list`／`No permission to access`／`Can't find the main folder`），一律先報錯停下來問使用者，**絕不當成無任務板偷開 `--suggest`**（R1／P2）。
> **技術**：於 `rules/AGENTS.md`、`skills/director/SKILL.md`、`skills/retrospect/SKILL.md` 同步寫明唯二兜底條件、非 git／`0 commit` 獨立誠實邊界與異常止步規則。

**AC-3　`skills/director/SKILL.md` 與 `skills/retrospect/SKILL.md` 全段落對齊預設任務板、未建檔主動提議與非 git／`0 commit` 邊界** ✅ 對過 2026-12-01
> **白話**：F 工地主任和工地復盤官從說明、分流表、選項卡到回覆格式全部跟上：就算這座工地還沒掛大任務板，兩支技能也不再自動改貼舊便條，而是先遞給你一份建板草稿等你點頭，確認前一樣不動任何檔案。
> **會發生的情況**：
> 1. **`skills/director/SKILL.md`**：同步更新 frontmatter `description`（中英兩段）、產出段、第二步 ⑦、第三步 #10、第四步（安全定位 `mainRoot`、`.claude/` 防遮蔽與遷移移除舊檔、worktree＋`mainRoot` 雙邊未完成規格查重、口語「開建議卡」規則、`git rev-parse --verify -q HEAD` 前置檢查、`--cards` 找不到紀錄處理，及分流表四列：`已有任務板`、`還沒建立`、`非 git 專案`、`任務板異常或問不到` 與兜底小節）、回覆格式（中英皆移除回答前「開了卡／`Raised a card`」並區分「既有任務板草稿」「尚未建檔、擬建立主資料夾 `.agents/pipeline-tasks.json` 初始草稿」「待確認兜底 `--suggest`」與「非 git／`0 commit` 純文字交辦」，不對未建檔專案誤標 `有任務板`／`task board mode`，R1／R2）、使用者回答之後 `開卡／任務草稿` 列（確認後才於 `mainRoot` 寫入／新建任務檔，僅符唯二兜底且確認時才跑 `--suggest`）及「邊界」段（拿掉「跳過第四步」，改列 `--tasks` 與非 git 改附純文字交辦）。維持 `description < 1,536` 字元與全部英文觸發句、`TERMS`／`RED_LINES_EN` 逐字同步、P7 背景摘要排除、升版與 D 順序提醒、`--wrap` 契約及 `## 第三步：`／`## 第四步：`／`## 使用者回答之後`／`## 邊界` 標題不變。
> 2. **`skills/retrospect/SKILL.md`**：同步檢視並更新 `description`（維持 `< 1,536` 字元與全部英文觸發句）、第四步正文（拿掉「建議改開建議卡留給新對話」，改為建議改提議列進主資料夾 `.agents/pipeline-tasks.json`）與 `ask_question` 選項卡（200 字內，拿掉「無任務板開建議卡」，改為預設主資料夾 `.agents/pipeline-tasks.json` 草稿／主動提議建檔，且僅經 `git rev-parse --verify -q HEAD` 確認非 `0 commit` 才可附選填兜底；保留「直接套用」禁標 `(Recommended)`）、第五步標題（改為 `選「留給新對話處理（開新任務／建議卡）」`）與「留給新對話處理」分流（安全定位 `mainRoot`、`.claude/` 防遮蔽與遷移移除舊檔、`--cards` 找不到紀錄處理、口語「開建議卡」規則、`unset` 主動提議建 `.agents/pipeline-tasks.json` 待確認、僅符唯二兜底且確認非 `0 commit` 才走 `--cards`＋`--suggest` stdin `<<'EOF'`、非 git／`0 commit` 改附純文字交辦、異常停手不偷開）與第五步 #3 提醒（改提列進主資料夾 `.agents/pipeline-tasks.json` 連測試一起做），保留 `不跑 \`agy-pipeline --suggest\`` 等既有測試契約字樣、`TERMS`／`RED_LINES_EN` 同步與拍板前零改檔。
> **技術**：修改 `skills/director/SKILL.md` 與 `skills/retrospect/SKILL.md`，全數異常字樣與中英單複數持續跟 `lib/tasks.mjs`、`status.mjs` 實印字樣對齊（P2）。

**AC-4　以獨立 `P2`、`P4` 測試區段補齊三份文件的正反向契約驗證，本機與乾淨副本檢查全綠** ✅ 對過 2026-12-01
> **白話**：把新規矩和「不能再退回舊習慣」的反向檢查拆成符合測試框架規定的段落釘進測試裡，本機與乾淨副本都跑一遍檢查全綠，確保以後不會悄悄退回預設貼小便條。
> **會發生的情況**：
> 1. 更新 `scripts/skills.test.mjs`（依 `scripts/_harness.mjs` 單一代號契約拆為獨立的 `section(..., 'P2')` 與 `section(..., 'P4')`）：
>    - `P2` 段落驗證 `rules/AGENTS.md`（通用所有對話、`git worktree list --porcelain`＋`dirname(real(resolve(cwd, commonDir)))`、`.claude/` 防遮蔽與遷移移除、P7 背景排除、worktree＋`mainRoot` 雙邊規格查重、`unset` 主動提議建檔、`git rev-parse --verify -q HEAD`、口語規則、`--cards` 找不到紀錄處理、寫後重跑 `--tasks`、唯二兜底、非 git／`0 commit` 邊界、異常停手不偷開）與 `skills/retrospect/SKILL.md`（`unset` 主動提議建檔、唯二兜底、非 git／`0 commit` 邊界、全部異常字樣與實印對齊、`description < 1,536`、`TERMS` 同步）。
>    - `P4` 段落以成對正反例驗證（必抓舊預設退化句、必放過合法兜底條件說明中的 `--suggest`），並驗證 `rules/AGENTS.md` 不再殘留 `無任務板小專案維持 \`--suggest\` 兜底`、`skills/retrospect/SKILL.md` 不再殘留 `有任務板提供任務草稿／無任務板開建議卡`、`提醒使用者先開建議卡連測試一起做`、`建議改開建議卡留給新對話` 與 `選「留給新對話處理（或另開建議卡）」`。
> 2. 更新 `scripts/director.test.mjs`（拆為獨立的 `section(..., 'P2')` 與 `section(..., 'P4')`）：
>    - `P2` 段落驗證 `skills/director/SKILL.md` 中英 `description`、第三步 #10、第四步、回覆格式、使用者回答之後與邊界全段落對齊預設主資料夾任務板、未建檔主動提議建檔、唯二兜底、非 git／`0 commit` 邊界與雙邊 worktree 規格查重，並持續與真實 `formatTasksLines`、`status.mjs`、`lib/todo.mjs`、`lib/cliReport.mjs` 實印字樣及真實 `--suggest` 行為核對。
>    - `P4` 段落以成對正反例驗證（必抓舊退化句、必放過合法兜底條件說明中的 `--suggest`），並驗證 `skills/director/SKILL.md` 不再殘留 `無任務板才用 agy-pipeline --suggest 開建議卡`、`using agy-pipeline --suggest only without a task board`、`走下面原輕量 \`--suggest\` 兜底流程`、`無任務板專案開卡排最後`、`無任務板專案照第四步開 --suggest 卡`、`任務草稿（有任務板、尚未寫檔，等你確認）`、`Task draft (task board mode, not written yet, waiting for your confirmation)`、`開了卡：「<標題>」`、`Raised a card: "<title>"` 與 `跑不了就跳過第四步`。
> 3. 實作階段完成後跑 `npm test` 與 `npm run test:clean` 檢查全綠且不碰本機真實 `~/.pipeline-monitor-agy/`。
> **技術**：擴充 `scripts/skills.test.mjs` 與 `scripts/director.test.mjs`；結案升版 `package.json` 與 `plugin.json` 至 `v0.23.0` 並歸檔本規格至 `docs/升級摘要/default-suggestions-to-task-board.md`、同步更新 `AGENTS.md` 索引。

## 混沌推導

▸ **併發（worktree 定位 `mainRoot` 與 `--wrap dispatch` 乾淨門檻）**：`--tasks` 在 `ok`/`empty`/`unset` 不印主資料夾路徑與 `relPath`；在獨立 worktree 若未安全解析 `mainRoot`（或誤把 `git rev-parse --git-common-dir` 只做 `resolve` 而未取 `dirname`，直接寫進 `.git/`）恐寫錯位置或寫進 worktree 副本，亦可能漏看 `mainRoot` 尚未同步的未完成規格；反之寫進 `mainRoot` 後留著未 commit 改動會擋住日後 `--wrap dispatch` → 明訂以 `git worktree list --porcelain`（或 `dirname(real(resolve(cwd, commonDir)))`）定位 `mainRoot`、檢查 `.agents/` 與 `.claude/`、雙邊檢查未完成規格、寫後重跑 `--tasks` 確認並提醒是否順手 commit（P13／P11／P6／P2／R2）。
▸ **權限憑證（無法寫主資料夾 vs 沙盒擋本機紀錄）**：獨立 worktree 受寫檔邊界或權限無法寫主資料夾 `.agents/` 時不偷改 worktree 副本，改照實告知並視條件（先確認有 commit）退回 `--suggest`；若 `~/.pipeline-monitor-agy/` 亦受沙盒阻擋或印出 `沒有權限存取`／`沒記成功` → 誠實報錯並改附純文字交辦，絕不裝成成功（R1／R2）。
▸ **輸入畸形／環境邊界（非 git、`0 commit`、既有 `.claude/pipeline-tasks.json`、無紀錄專案 `--cards`、系統背景包裝）**：① `status.mjs` 在非 git 與 `0 commit` 專案遇到 `--suggest` 會早退回 `0` 不寫事件且 `--tasks`/`--cards` 不印 `還沒有任何 commit` → 兜底前先驗 `git rev-parse --verify -q HEAD`，非 git 與 `0 commit` 皆禁用 `--suggest` 並改附可複製純文字交辦，`0 commit` 仍可提議建 `.agents/pipeline-tasks.json`（帶 `spec` 項目在 `--tasks` 呈 `問不到／待釐清` 屬預期），執行 `--suggest` 必對照實印成功句（R1／R2／P6）；② 主資料夾僅有 `.claude/pipeline-tasks.json` 時預設沿用該檔，僅明確遷移時才建立 `.agents/` 並移除舊 `.claude/` 檔避免雙檔並存（P2／P6）；③ 尚無本機紀錄專案跑 `--cards` 印「紀錄裡找不到這個專案」時照實說明看不到舊卡但不擋建板提議（P5／R1）；④ `broken`／`unreadable`／`no-main` 一律報錯停手不偷開 `--suggest`（R1）；⑤ 任務草稿嚴守 schema，且一般對話同 `director`/`retrospect` 排除對話開頭系統或他對話背景包裝文字（P7）。

## 已拍板（2026-12-01，Oscar 確認開工）

1. **納入獨立規格預審全部 8 條補強**：涵蓋 `dirname(real(resolve(cwd, commonDir)))` 安全定位 `mainRoot`、`git rev-parse --verify -q HEAD` 前置檢查、`director` 回覆格式與「邊界」段同步、獨立 worktree 雙邊未完成規格查重、口語「開建議卡」與明確點名 `--suggest` 分界、`--cards`「紀錄裡找不到這個專案」誠實不擋、`.claude/pipeline-tasks.json` 遷移時移除舊檔防雙檔並存，以及 `retrospect` 第四步 T2 引導與第五步標題清理＋`P4` 反向斷言。
2. **不動 `status.mjs` 等 CLI／網頁程式碼**：非 git 與 `0 commit` 專案維持規則與技能層禁用 `--suggest`、改附可複製純文字交辦。
3. **口語「幫我開一張建議卡」預設走誠實任務板**：僅在使用者明確點名 `--suggest`／明拒任務板或主資料夾無法寫入（且有 commit）時才走 `--suggest` 兜底。

## 明確不做

- **不改動 CLI 程式碼（`status.mjs`、`lib/cliReport.mjs`、`lib/tasks.mjs`、`lib/todo.mjs`、`lib/brief.mjs`）與儀表板網頁（`ui/app.js`、`ui/ui.css`、`server.mjs`）**：`--suggest`／`--cards` 指令與無任務板小專案的看板輕量兜底顯示維持相容；非 git／`0 commit` 專案的 CLI 早退行為本輪亦不更動，改由規則與技能誠實處理。
- **不改動五支生命週期 hook（`hook.sh`、`guard.*`、`escalate.*`、`gate.*`、`remind.sh`）、`stages.json` 關卡定義與其他 6 支技能**。
- **不讓 AI 在使用者確認前自動新建或改寫主資料夾 `.agents/pipeline-tasks.json`（或既有的 `.claude/pipeline-tasks.json`），也不在無法寫主資料夾時偷改 worktree 副本冒充生效**。
- **不遷移或刪除既有的 `~/.pipeline-monitor-agy/logs/*.jsonl` 歷史建議卡紀錄**。

## 施作紀錄

### 2026-12-01　階段 A（規格與預審）＋ 階段 B（規則、技能與測試實作）

- **階段 A 與規格預審**：從最新 `main`（`v0.22.0` `12edbd8`）重新起草規格並記 `--report A ok`；派獨立唯讀 `research` 子 agent 跑過一輪 `spec-precheck`（記 `--precheck found` 8 條補強）。經 Oscar 回覆「照建議開工」將 8 條補強與 3 項拍板寫入本規格，搬入 `docs/進行中/` 並更新 [AGENTS.md](../../AGENTS.md) 索引。
- **階段 B 完成項目**：
  - [rules/AGENTS.md](../../rules/AGENTS.md)：擴大任務板單軌為所有對話通用預設（含口語「開建議卡」判定、P7 開頭背景包裝排除、`git worktree list --porcelain`＋`dirname(real(resolve(cwd, commonDir)))` 安全定位 `mainRoot`、`.claude/pipeline-tasks.json` 防遮蔽與遷移移除舊檔、worktree＋`mainRoot` 雙邊未完成規格防重、`unset` 主動提議建立 `.agents/pipeline-tasks.json`、寫後重跑 `--tasks` 核對與未 commit 提醒、唯二 `--suggest` 兜底條件與 `git rev-parse --verify -q HEAD` 前置檢查、非 git／`0 commit` 純文字交辦，以及任務板異常停手不偷開）。
  - [skills/director/SKILL.md](../../skills/director/SKILL.md)：同步更新 `description`（`< 1,536` 字元）、產出段、第二步 ⑦、第三步 #10、第四步四路分流與兜底規則、回覆格式（中英移除回答前「開了卡／`Raised a card`」並區分既有／新建板／待確認兜底／純文字交辦）、使用者回答之後與邊界段（移除「跳過第四步」），維持 `TERMS`／`RED_LINES_EN` 同步。
  - [skills/retrospect/SKILL.md](../../skills/retrospect/SKILL.md)：同步更新第四步 T2 引導語與 `ask_question` 選項卡、第五步標題與四路分流（`unset` 主動提議建板、唯二兜底與 `0 commit`／非 git 純文字交辦、異常停手）、以及第五步 #3 提醒，維持既有契約字樣與 `TERMS` 同步。
  - [scripts/skills.test.mjs](../../scripts/skills.test.mjs) 與 [scripts/director.test.mjs](../../scripts/director.test.mjs)：各自新增獨立 `P2`（對照 `status.mjs`、`lib/todo.mjs`、`lib/cliReport.mjs` 實印字樣與規則技能契約）及 `P4`（成對正反例＋舊預設退化句移除斷言）測試段落；已於本規格對過 AC-1 ～ AC-4。
  - **測試驗證**：執行 `npm test`（40/40 支測試檔）與 `npm run test:clean`（`12edbd8`）皆檢查全綠，本機真實 `~/.pipeline-monitor-agy/` 與 `~/.pipeline-monitor/` 無多出測試檔。

### 2026-12-01 – 2026-12-02　階段 C（打掃）、階段 D（魔鬼教官）與升版 `v0.23.0` 歸檔

- **階段 C（打掃，`--report C ok`）**：依 `--round C` 清查本輪 3 個非測試改動檔，確認無死碼／無冗餘且測試檔全程唯讀（已改 0 項、建議 1 條跨檔 P2 同步觀察、放過 0 項）。
- **階段 D（魔鬼教官第 1 輪，`--report D ok`）**：依 T1 由本對話對照 `git diff 12edbd8`、`docs/FAILURE-PATTERNS.md`（P1–P13）與 R1–R3 自查，未對到已知死法；升版動到危險清單 `plugin.json` 後另跑最終第 2 輪 D 確認。
- **升版與歸檔**：經 Oscar 透過 `director` 確認「照建議收尾」，將本規格搬移至 `docs/升級摘要/default-suggestions-to-task-board.md`，同步更新 [AGENTS.md](../../AGENTS.md) 索引與 [package.json](../../package.json)／[plugin.json](../../plugin.json) 版本號至 `v0.23.0`。
上線版本：v0.23.0
