# 功能：無工作區對話不退回外掛目錄（`hook.sh` 與 `remind.sh` 拿掉 `pwd` 退路）

分級：預測至少 **T2**（會碰到危險清單上的 `hook.sh` 與結案升版的 `plugin.json`；另會改動程式區的 `remind.sh`、新增回歸測試於 `scripts/sensor.test.mjs` 與 `scripts/tier.test.mjs`，並同步更新 `docs/LESSONS.md` 與 `package.json`）。T2 要求 A、C、D 與補測試。

> 2026-11-30 規劃（起因：無工作區排程自動化 `weekly-retrospect` 的對話 `Weekly Site Retrospect Automation` 被 `hook.sh` 退回外掛目錄 `$(pwd)` 而錯歸到 `pipeline-monitor for antigravty`，連帶掛上主目錄未蓋章的 28 次存檔與缺少 C／D 的假警告）。
> 讀了：`AGENTS.md`、`README.md`、`docs/FAILURE-PATTERNS.md`、`docs/LESSONS.md`、`docs/ROADMAP.md`、`.agents/pipeline-stages.json`、`stages.json`、`hooks.json`、`hook.sh`、`remind.sh`、`gate.mjs`、`guard.mjs`、`escalate.mjs`、`scripts/sensor.test.mjs`、`scripts/tier.test.mjs`、`scripts/docsIndex.test.mjs`，並執行 `agy-pipeline --context hook.sh remind.sh` 反查歷史出處。找不到 `docs/SPEC-TEMPLATE.md`（沿用既定最小格式）。

## 這是為了解決什麼

當 Antigravity 在沒有綁定任何資料夾的對話裡執行動作（例如每週排程復盤 `weekly-retrospect` 或 `Outside of Project`）時，儀表板與晨報會把這段對話錯歸到外掛自己指向的 `pipeline-monitor for antigravty` 專案底下並套上假警告，開場提醒也可能誤查外掛所在專案的分級設定。

## 驗收條件

**AC-1　沒有有效工作區路徑的對話，感測器（`hook.sh`）安靜略過，絕不冒用外掛所在專案記帳** ✅ 對過 2026-11-30
> **白話**：外送員沒拿到收件地址時，不該把餐直接送到外送公司自己的總部——沒有工作區的排程或無專案對話，感測器拿不到合法目錄就直接安靜退出，絕不把外掛資料夾當成那個專案。
> **會發生的情況**：當 Antigravity 觸發 `PostToolUse`、payload 裡沒有有效絕對工作區目錄（`cwd` 與 `workspacePaths` 都缺席、`null`、空陣列、只含空字串或純空白、非 `/` 開頭的相對路徑如 `.`，或該路徑在磁碟上不存在）時，即使 `hook.sh` 是在某個 git 專案（外掛目錄）底下被執行，仍一律輸出 `{}`、離開碼 `0`，且**不建立也不寫入任何 `.jsonl` 紀錄檔**（包含外掛所屬專案與 `_不是git專案.jsonl`），儀表板與晨報不會再出現跨專案錯掛的對話與假警告；若領先的 `cwd` 或前幾項 `workspacePaths` 無效但後續仍有合法現存絕對目錄，仍可依序採用該有效目錄。
> **技術**：`hook.sh` 以單一 `jq` 查詢依序輸出 `[.cwd, ((.workspacePaths // []) | if type=="array" then .[] else empty end)]` 中所有 `type=="string" and startswith("/") and (contains("\n") | not)` 的候選路徑；移除 `[ -n "$CWD" ] || CWD=$(pwd)`；再以 POSIX `while IFS= read -r cand; do ... done <<EOF` 迴圈挑出第一個 `[ -d "$cand" ]` 成立者，全部不符才 `done_ok`（零額外 `git` 呼叫），確保 `cwd: "."` 或不存在的領先路徑不會遮蔽後面合法的 `workspacePaths`。並將下方 `jq FILTER` 的 `cwd` 欄位改為直接引用單一真相來源 `($cwd | cut(300))`，消除兩處各自解析 `cwd`（P2）。既有「有給有效現存絕對目錄」的 git 專案（主目錄、worktree、子目錄、指向目錄的 symlink、`cwd: ""` 但 `workspacePaths` 有有效路徑）與非 git 目錄（`_不是git專案.jsonl`）行為維持不變。

**AC-2　沒有有效工作區路徑的對話，開場提醒（`remind.sh`）安靜放行，不誤發外掛專案的分級提醒** ✅ 對過 2026-11-30
> **白話**：同一個道理——新對話根本沒有綁資料夾時，門口的接待員不要去翻自己總部的分級設定，然後對沒有工地的對話喊「你還沒設定分級」。
> **會發生的情況**：當 Antigravity 觸發 `SessionStart`、payload 沒有有效現存絕對工作區目錄（缺席、`null`、空字串／純空白、空陣列、非 `/` 開頭相對路徑如 `.` 或目錄不存在）時，即使 `remind.sh` 是在尚未設定 `tiers` 的 git 專案（外掛目錄）底下被執行，仍一律回傳 `{}`、離開碼 `0`，不注入任何 `[產線監視器]` 系統提醒；若 `cwd` 為空或無效（如 `.`）但 `workspacePaths` 含有效現存絕對目錄，則依序採用第一個有效目錄並照常檢查該專案是否需提醒。
> **技術**：`remind.sh` 改用與 `hook.sh` 一致的單一 `jq` 查詢依序輸出 `[.cwd, ((.workspacePaths // []) | if type=="array" then .[] else empty end)]` 中所有 `type=="string" and startswith("/") and (contains("\n") | not)` 的候選路徑，移除 `[ -n "$CWD" ] || CWD=$(pwd)`；再以 POSIX `while IFS= read -r cand; do ... done <<EOF` 迴圈挑出第一個 `[ -d "$cand" ]` 成立者，全部不符即 `done_ok` 才呼叫 `git -C "$CWD"`。註：`gate.mjs`、`guard.mjs`、`escalate.mjs` 在 `cwd` 與 `workspacePaths` 皆空時不退回 `pwd`，但目前仍未擋相對路徑 `.` 且僅看 `workspacePaths[0]`；本次依需求聚焦先修 `hook.sh`／`remind.sh`，那三支的細部對齊留待另案處理。

**AC-3　模擬真實外掛啟動環境的回歸測試釘死漏洞，並補記本次教訓** ✅ 對過 2026-11-30
> **白話**：以前測試沒測過「外掛自己住在一個 git 專案裡，卻收到一通沒有工作區的對話」，這次直接把那個真實現場寫進自動測試，以後誰再偷加 `$(pwd)` 退路就會當場紅燈。
> **會發生的情況**：執行 `npm test` 與 `npm run test:clean` 檢查全綠；測試會真的把子行程 `cwd` 設在一個未設定 `tiers` 的 git 專案（模擬外掛資料夾），分別餵給 `hook.sh` 與 `remind.sh` 各種無工作區與畸形路徑輸入（缺 `cwd`、空字串＋空陣列、純空白、相對路徑 `.`、不存在的絕對路徑、以及 `cwd: ""`／`cwd: "."` 搭配 `workspacePaths: ["/不存在", 合法目錄]` 與 symlink 目錄），驗證無有效目錄時 `hook.sh` 零寫入且 `remind.sh` 回 `{}`，有效目錄與 `workspacePaths` 後續有效路徑照常運作，且 `sh`／`dash` 語法檢核全綠。同時於 `docs/LESSONS.md` 記下這次從 Claude Code 沿用 `CWD=$(pwd)` 搬到 Antigravity 踩到的坑。
> **技術**：於 `scripts/sensor.test.mjs` 與 `scripts/tier.test.mjs` 新增回歸測試段落（以 `P2`／`P8` 標記對應 `section()`，不碰本機真實 `~/.pipeline-monitor-agy/` 資料），確認 `scripts/shellSyntax.test.mjs` 與 `scripts/docsIndex.test.mjs` 全綠，並於 `docs/LESSONS.md` 追加教訓條目。

**AC-4　既有正常專案與現有歷史紀錄不受波及** ✅ 對過 2026-11-30
> **白話**：修掉「沒地址寄到總部」之後，原本有綁資料夾的所有專案運作照舊，本機已經寫好的歷史紀錄檔也不會被自動偷刪或改寫。
> **會發生的情況**：一般 git 專案、worktree、子目錄、指向目錄的 symlink，以及明確傳入現存非 git 絕對目錄（如系統暫存目錄）的感測器紀錄與退出記號（`.agents/pipeline-monitor.off`／`.claude/pipeline-monitor.off`）維持原樣；本機既有的 `~/.pipeline-monitor-agy/logs/*.jsonl` 不被修補程式自動刪改（畫面上已錯掛的舊 `Weekly Site Retrospect Automation` 對話維持 append-only，由你決定是否在儀表板點結案）。
> **技術**：不動 `lib/events.mjs`、`lib/collect.mjs`、`hooks.json` 與本機既有紀錄檔；`hook.sh` 仍嚴守 `/bin/sh` + `jq` 熱路徑、單行 `< 4096 bytes`、不記代理成功旗標，且既有全套測試零回歸。

## 混沌推導

▸ **輸入畸形**：`payload.cwd` 為 `null`、`""`、`"   "`、數字、相對路徑 `"."`／`"../repo"`、含換行、或不存在的絕對路徑 `"/no/such/dir"`；或 `payload.workspacePaths` 為 `null`、非陣列、`[]`、`["", "   "]`、`["/no/such/dir", "/valid/repo"]` → 單一 `jq` 查詢依序輸出所有 `type=="string" and startswith("/") and (contains("\n") | not)` 候選路徑，再以 POSIX `while IFS= read -r cand; do ... done <<EOF` 迴圈挑出第一個 `[ -d "$cand" ]` 成立者（含指向目錄的 symlink），全部不符直接 `done_ok` 輸出 `{}`＋`exit 0`，絕不退回 `$(pwd)` 或讓無效領先項遮蔽後面有效的 `workspacePaths`。
▸ **權限憑證**：無工作區對話若實際呼叫寫／改檔工具修改某個 git 專案的危險檔 → 改檔前的即時 `force_ask` 仍由 `PreToolUse`（`guard.mjs`）依**目標檔自身路徑**獨立把關並記 `guard_asked`；但感測器本次刻意不為無工作區對話從 `args.Path` 反推 `cwd` 補記改檔事件，避免 `read_file`/`view_file` 讀外掛 `SKILL.md` 指回外掛 repo，也避免為無工作區對話在看板長出半殘工作區卡。
▸ **併發／熱路徑**：`hook.sh` 每次工具呼叫都會執行 → 維持純 `/bin/sh` + `jq` 零 node 啟動；無工作區時在任何 `git -C` 之前即提早 `done_ok`，減少多餘子行程。
▸ **環境差異（P8）**：macOS `/bin/sh` 與 GitHub Actions `dash` 語法差異 → 僅使用標準 POSIX `case`、`while IFS= read -r`、`<<EOF` 與 `[ -n ... ]`／`[ -d ... ]`，不用 bash 專屬語法，並以 `scripts/shellSyntax.test.mjs` 與 `npm run test:clean` 驗證。

## 明確不做

- **不在儀表板新增「非 git／排程自動化專案」卡片**：維持既有設計（儀表板只顯示有紀錄或還原點的 git 專案）；若未來想在看板追蹤無工作區排程自動化，另開獨立規格。
- **不自動刪改本機 `~/.pipeline-monitor-agy/logs/pipeline-monitor_for_antigravty.jsonl` 中既有已錯記的 19 筆 `Weekly Site Retrospect Automation` 紀錄**：維持 append-only 原則；修好後若不想在進行中看到它，在儀表板點進該對話按結案即可。
- **不擴大改動 `gate.mjs`、`guard.mjs`、`escalate.mjs`**：`gate.mjs`、`guard.mjs`、`escalate.mjs` 在 `cwd` 與 `workspacePaths` 皆空時不退回 `pwd`，但目前仍未擋相對路徑 `.` 且僅看 `workspacePaths[0]`；本次依需求聚焦先修 `hook.sh`／`remind.sh`，那三支的細部對齊留待另案處理。
- **不從 `toolCall.args.Path` 為無工作區對話反推專案**：`read_file`/`view_file` 不能反推以免讀外掛 `SKILL.md` 再次指回外掛 repo；至於無工作區對話跨專案寫／改檔時，`guard.mjs` 仍會依目標檔路徑觸發 `force_ask` 並記 `guard_asked`，但感測器本次刻意不反推 `cwd` 補記改檔事件，避免為無工作區對話在看板長出半殘工作區卡。
- **本次不引入 Playwright 或瀏覽器 E2E 測試**：維持零外部 npm 相依。

## 已拍板（2026-11-30，Oscar 點頭開工）
- 吸納規格預審 #3：`hook.sh` 與 `remind.sh` 依序檢查所有 `/` 開頭候選路徑並取第一個現存目錄，避免無效領先項遮蔽後續有效 `workspacePaths`。
- 吸納規格預審 #1／#2：本輪維持聚焦 `hook.sh` 與 `remind.sh`，不擴大改動 `gate.mjs`／`guard.mjs`／`escalate.mjs` 也不為無工作區對話反推 `args.Path`，並於本規格如實記載兩項邊界與取捨。

## 施作紀錄
- **2026-11-30 ～ 2026-12-01（開工與實作）**：
  - 吸納 `spec-precheck` 3 條建議並移至 `docs/進行中/hook-no-pwd-fallback.md`。
  - 修改 `hook.sh` 與 `remind.sh`：移除 `[ -n "$CWD" ] || CWD=$(pwd)` 退路，改以單一 `jq` 查詢依序展開 `.cwd` 與 `.workspacePaths[]`（過濾非字串、非 `/` 開頭及含換行路徑），再以 POSIX `while IFS= read -r` 挑出第一個 `[ -d "$cand" ]` 成立的現存目錄，全部不符即輸出 `{}` 並 `exit 0`；並將 `hook.sh` `FILTER` 的 `cwd` 欄位收斂為直接引用 `$cwd`（單一真相來源，P2）。
  - 於 `scripts/sensor.test.mjs` 與 `scripts/tier.test.mjs` 新增標記 `P8` 的回歸測試段落，刻意將子行程 `cwd` 設在未設分級的外掛模擬 git repo，涵蓋無工作區、空字串／純空白、相對路徑 `.`、不存在路徑、無效領先項不遮蔽後續有效 `workspacePaths`、symlink 目錄與現存非 git 目錄。
  - 追加 `L52` 至 `docs/LESSONS.md`；`package.json` 與 `plugin.json` 升版至 `0.21.0`。
- **階段 C 打掃（`--report C ok`）**：已改 0 項、建議 1 條（`hook.sh` 與 `remind.sh` 挑目錄片段相同，不跨檔抽共用檔）、因為規則放過 3 類（測試檔唯讀、守衛條件不碰、熱路徑與 `{}`＋`exit 0` 刻意設計）；未動任何測試檔。
- **階段 D 魔鬼教官（`--report D ok`）**：T2 第一輪派 1 個獨立唯讀子 agent 對照 `FAILURE-PATTERNS.md`、`AGENTS.md` 與 R1–R3（含 `dash` 實測），回報沒對到任何已知死法。
- **檢查與歸檔**：`npm test` 39/39 支測試檔檢查全綠；將本規格搬至 `docs/升級摘要/hook-no-pwd-fallback.md` 並同步更新 `AGENTS.md` 索引。
- 上線版本：v0.21.0
