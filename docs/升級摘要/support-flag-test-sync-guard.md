# 功能：新增老毛病 P14 與 *Support 能力旗標測試同步防呆

分級：預測至少 **T2**（結案升版會動到危險清單上的 `plugin.json`；預計修改程式區 `ui/app.js`、文件 `docs/FAILURE-PATTERNS.md`／`AGENTS.md`／`package.json` 與測試 `scripts/lang.test.mjs`／`scripts/ui.test.mjs`）。T2 要求 A、規格預審、C、D 與補測試；因涉及 `ui/app.js` 降級文案，完工後須依流程走 E 驗收。

> 2026-12-21 依第 1 拍本機現場盤點（`agy-pipeline --todo`／`--tasks` 對應 **T-23**、`--context` 反查與 `lib/collect.mjs`／`ui/app.js`／`scripts/lang.test.mjs`／`scripts/ui.test.mjs` 實況）與 Oscar 拍板 2 項決定開立；已讀：`AGENTS.md`、`docs/FAILURE-PATTERNS.md`、`.agents/pipeline-stages.json`、主資料夾 `.agents/pipeline-tasks.json`、`lib/collect.mjs`、`ui/app.js`、`scripts/lang.test.mjs`、`scripts/ui.test.mjs`、`scripts/_harness.mjs`、`scripts/docsIndex.test.mjs`、`docs/升級摘要/{dashboard-brief-card,context-token-visual-gauge,dashboard-brief-visual-upgrade,task-board-unlisted-active-sessions}.md`；找不到 `docs/SPEC-TEMPLATE.md`（沿用中文最小格式）。

## 這是為了解決什麼

防止每次新增 `*Support` 能力旗標時漏改前端舊服務守衛或英文測試替身（導致英文版任務板退回舊服務提示而漏測），並杜絕「新版服務單純缺資料欄位卻誤報成舊服務」的假指引。

## 日常入口與時間線

- **非標準入口 1（新增 `*Support` 旗標時只改後端、漏改頁頂守衛或測試替身）**：未來在 `lib/collect.mjs` 頂層加入新 `xxxSupport: true` 卻忘了補進 `ui/app.js` `oldServerBanner()` 或 `scripts/lang.test.mjs` `enWorld()` → 動態比對測試從真實 `collectAll()` 抽出所有 `*Support` 鍵名，跑 `npm test` 當場紅燈並於 `✗` 下印出 `P14`。
- **非標準入口 2（升級未重啟 vs 已重啟但單筆資料缺欄位）**：合併新版本後尚未跑 `--serve-restart`（缺 `*Support` 旗標）時，頁頂黃條與對應區塊照實印舊服務提示；已重啟成新版（旗標齊全）但個別專案缺 `taskBoard`/`entryMode` 或個別對話缺 `context` 時，區塊改印誠實的「問不到…」降級句，絕不誤導使用者白跑 `--serve-restart`。
- **時間線（英文全站回歸掃描）**：切 `--lang en` 或跑 `scripts/lang.test.mjs` 時，`enWorld()` 具備完整 `*Support` 旗標，頁頂不亮舊服務黃條，案件頁誠實任務板（含歷史折疊列、空任務板、異常態）與記憶量表實際渲染出英文畫面接受零中文與零禁語檢驗，不再被 `OLD_LINE` 遮蔽。

## 驗收條件

**AC-1　在老毛病清單新增 P14，記錄 `*Support` 能力旗標漏同步與缺資料誤報舊服務的形狀與判準** ✅ 對過 2026-12-21
> **白話**：把「加了新能力開關卻忘了同步改所有檢查站與假資料替身」以及「新版單純缺資料卻叫人去重啟舊服務」寫進專案老毛病清單，讓以後測試紅燈時直接點出這個坑。
> **會發生的情況**：`docs/FAILURE-PATTERNS.md` 末尾新增 `## P14` 條目，含 2026-12-21 工地復盤 4 份證據（11/25 `dashboard-brief-card`、11/27 `context-token-visual-gauge`、11/30 `dashboard-brief-visual-upgrade`、12/03 `task-board-unlisted-active-sessions`）與 `scripts/lang.test.mjs:980` `enWorld()` 實測漏補 5 個旗標（含 `taskUnlistedSupport`）紀錄、一句話判準、漏掉方向警告、哪裡會再犯，並指向 `scripts/ui.test.mjs` 與 `scripts/lang.test.mjs` 標記 `P14` 的測試段落。
> **技術**：標題格式符合 `scripts/_harness.mjs` 的 `^##\s*P14(?![0-9])`（全形空格分隔），確保 `section(..., 'P14')` 紅燈時正確印出 `P14` 標題。

**AC-2　補齊英文全站測試替身全部缺失 `*Support` 旗標，並修補兩處前端「新服務缺欄位卻誤報舊服務」** ✅ 對過 2026-12-21
> **白話**：把英文測試用的假世界一次補齊全部 5 個漏掉的新版開關，不再讓英文任務板退回「舊服務」字樣掩蓋真實畫面；同時修正任務板與記憶量表兩處卡片，服務確定是新版但資料缺欄位時老實說「問不到…」，不誤導你白跑 `--serve-restart`。
> **會發生的情況**：`scripts/lang.test.mjs` 的 `enWorld()` 補齊全部 5 個缺失旗標，涵蓋 `collectAll()` 頂層所有 `*Support` 鍵名且頁頂不再亮舊服務黃條、案件頁任務板不再退回 `OLD_LINE`；`ui/app.js` 在旗標俱全但缺資料時，`taskBoardBlock(p)` 與 `contextScaleCard(s)` 皆改印對應英文／中文「問不到…」降級句，且 `taskBoardBlock` 缺欄時不吞掉底部建議卡。
> **技術**：`enWorld()`（L980）補齊 `guardSupport: true`、`precheckSupport: true`、`escalateSupport: true`、`conflictSupport: true`、`taskUnlistedSupport: true`；`ui/app.js` 的 `taskBoardBlock(p)`（L1368）將缺 `taskBoardSupport`／`taskEntryMergeSupport`／`taskUnlistedSupport` 才印 `OLD_LINE`，三旗標俱全但缺 `p.taskBoard` 或 `p.taskBoard.entryMode` 時改印 `zhEn('問不到誠實任務板資料。', 'Couldn\'t check the Honest task board data.')`（`serverEntryMode(p)` 維持回 `null`，不吞底部建議卡）；`contextScaleCard(s)`（L1754）將缺 `contextScaleSupport` 才印 `OLD_LINE`，有 `contextScaleSupport` 但缺 `s.context`（非物件）時改印 `zhEn('問不到對話記憶量表資料。', 'Couldn\'t check the context memory scale data.')`。

**AC-3　在畫面測試與英文測試新增標記 P14 的動態反例守衛，漏補任一旗標或誤報舊服務直接紅燈** ✅ 對過 2026-12-21
> **白話**：不要再靠手抄清單抓漏——測試直接從真實 `collectAll()` 撈出所有 `*Support` 開關名字，只要漏補任一個到頁頂守衛或英文假世界，或把「新版缺資料」誤講成「舊服務」，`npm test` 當場紅燈並提示老毛病 P14。
> **會發生的情況**：`scripts/ui.test.mjs` 與 `scripts/lang.test.mjs` 各新增 `section(..., 'P14')`，以隔離暫存目錄執行真實 `collectAll()` 動態抽出頂層 `/Support$/` 鍵名並驗證正反兩種情況與缺資料不誤報舊服務。
> **技術**：
> 1. `scripts/ui.test.mjs`（標 `P14`）：先斷言抽出的鍵名陣列非空且含 `taskUnlistedSupport`（防空迴圈假綠），驗證 ① 補齊全鍵時 `oldServerBanner()` 回傳空字串；② 逐一移除任一 `*Support` 鍵時 `oldServerBanner()` 皆回傳含 `--serve-restart` 的黃條；③ 新服務旗標齊全但缺資料（`taskBoardBlock` 缺 `taskBoard`/`entryMode`、`contextScaleCard` 缺 `context` 與缺 `gauge`、`briefCard` 缺合法 `zones`/`clear`）時皆印「問不到…」且不含 `OLD_LINE`／`--serve-restart`，且 `projectPage` 在 `taskBoard` 缺欄時不吞底部建議卡；④ 反例對照：拔除對應 `*Support` 旗標時照舊印 `OLD_LINE`／重啟提醒。
> 2. `scripts/lang.test.mjs`（標 `P14`）：先斷言抽出的鍵名陣列非空，驗證 ① `enWorld()` 每個 `*Support` 鍵皆為 `true`；② `uiOf(enWorld(), { lang: 'en' }).oldServerBanner()` 為空字串；③ `enWorld()` 渲染案件頁任務板（含歷史折疊列、0 張折疊列、空任務板、異常態）與對話頁記憶量表皆不含 `OLD_LINE`；④ `taskBoardBlock` 與 `contextScaleCard` 新補的英文「問不到」降級文案零中文、零全形空白、零禁語且不含 `OLD_LINE`。

**AC-4　先紅再綠反例驗證、文件索引同步與雙語紅線檢查全綠** ✅ 對過 2026-12-21
> **白話**：動手修補前先寫測試並看到它真的變紅，修完再看到它轉綠；確認中英文都不踩紅線禁語，本機與乾淨副本測試都全綠，且不碰真實資料夾。
> **會發生的情況**：階段 B 改產品碼與修補 `enWorld()` 前，先寫入 P14 反例測試並實跑觀察預期紅燈，再修補轉綠；補新文案嚴守 `zhEn(中文, English)` 與紅線禁用語；完成後 `npm test` 與 `npm run test:clean` 全綠且真實 `~/.pipeline-monitor-agy/` 零殘留。
> **技術**：動態測試使用隔離暫存 `monitorDir`／`home`／`skillHome`（P8）；結案時依規矩同步搬移規格檔、更新 `AGENTS.md` 索引並升版 `package.json` 與 `plugin.json`。

## 混沌推導

▸ **動態抽鍵回空假綠（P5／P8）**：隔離暫存目錄執行 `collectAll()` 若未來簽名變動導致抽不到任何 `/Support$/` 鍵名，迴圈 `every`/`for` 會靜默全過 → 兩支測試皆須先斷言鍵名陣列非空且含已知旗標（`taskUnlistedSupport`）。
▸ **新服務缺 `taskBoard` 時吞建議卡（P6／R1）**：`taskBoardBlock(p)` 區分出「問不到誠實任務板資料。」後，若 `serverEntryMode(p)` 誤回 `'task-board'` 就會在 `projectPage(name)` 把底部建議卡收折藏起來 → `serverEntryMode(p)` 維持回 `null`，走 `taskBoardBlock(p) + suggestionsBlock(p)` 雙區塊共存。
▸ **`enWorld()` 漏鍵掩蓋中文殘留（P14）**：`enWorld()` 漏補任一 `*Support` 鍵時，`taskBoardBlock` 會提早回傳 `OLD_LINE` 英文短句，導致 `lang.test.mjs` 的 `noZh` 檢查完全沒走到真實任務板分支卻回報全綠 → `lang.test.mjs` 必須斷言渲染結果不含 `OLD_LINE` 且涵蓋 `collectAll()` 全部 `*Support` 鍵。

## 明確不做

- **不統一改寫其他專項測試（`brief.test.mjs`、`contextScale.test.mjs`、`todo.test.mjs` 等）內部的局部最小夾具**
  - **代價**：專項測試各自建局部假物件時仍需自帶該元件的 `*Support` 旗標，本輪集中以動態守衛鎖死最易全域漏同步的 `oldServerBanner()` 與 `enWorld()`。
- **不以動態協議（伺服器回傳鍵名清單）取代 `ui/app.js` 內 `oldServerBanner()` 的靜態條件**
  - **代價**：新增 `*Support` 旗標仍須同步手補 `oldServerBanner()`，但漏補時 P14 測試會直接紅燈攔阻，並保有對舊服務的零協商離線相容。
- **不調整 `directorOf()`（`ui/app.js:1174`）僅查 `taskEntryMergeSupport` 的 F 列建議卡文案分支，亦不動五支生命週期 hook 與 `stages.json`**
  - **代價**：僅在極短未重啟且恰缺 `taskUnlistedSupport` 的過渡狀態下，對話頁 F 列仍照 `entryMode` 顯示該行文案（同頁頁頂仍會亮舊服務黃條提醒重啟）。

## 已拍板（2026-12-21，第 1 拍對焦確認與開工）

1. 一併修補 `ui/app.js` 的 `taskBoardBlock`（缺 `taskBoard`／`entryMode`）與 `contextScaleCard`（缺 `s.context`）兩處「有旗標但缺欄位卻誤報舊服務」，改印誠實「問不到…」文案，並以 P14 反例測試釘死。
2. 一次補齊 `scripts/lang.test.mjs` `enWorld()` 全部 5 個缺失旗標（`guardSupport`、`precheckSupport`、`escalateSupport`、`conflictSupport`、`taskUnlistedSupport`），並讓 P14 動態測試保證 `enWorld()` 永遠涵蓋 `collectAll()` 所有 `*Support` 鍵名且頁頂不誤亮舊服務黃條。
3. **開工納編獨立規格預審 2 條補強**：
   - `[P2]`：`taskBoardBlock(p)` 與 `serverEntryMode(p)` 共用非陣列物件＋三態白名單（`'task-board' | 'fallback' | 'unknown'`），`contextScaleCard(s)` 排除陣列（`!Array.isArray(s.context)`），並於 `scripts/ui.test.mjs` 補畸形 `entryMode`／`[]` 反例。
   - `[P6]`：`scripts/lang.test.mjs` P14 段落補英文未入表卡片（`unlisted: true`、`closedState: 'unfinished' | 'unknown'`、`unlistedCount > 0`）渲染檢查。

## 施作紀錄

### 2026-12-21　階段 B（先紅再綠反例測試、修補與本機全套測試）

- **先紅驗證實測**：先新增 `docs/FAILURE-PATTERNS.md` 的 `## P14` 與 `scripts/ui.test.mjs`／`scripts/lang.test.mjs` 標記 `P14` 的動態守衛與反例測試，在尚未修補 `ui/app.js` 與 `enWorld()` 前實跑：
  - `node scripts/ui.test.mjs`：預期 **6 項失敗 / 共 255 項**（`taskBoard` 為 `null`／`[]`／缺 `entryMode`／非法 `bogus`、`s.context` 為 `null`／`[]`），失敗項下皆印出 `⚠️ 老毛病又來了:P14`。
  - `node scripts/lang.test.mjs`：預期 **14 項失敗 / 共 983 項**（`enWorld()` 缺 `guardSupport, precheckSupport, escalateSupport, conflictSupport, taskUnlistedSupport`、`oldServerBanner()` 誤亮黃條、6 個任務板英文分支退回 `OLD_LINE`、4 個英文缺欄降級分支誤報 `OLD_LINE` 或空白 `headline`）。
- **階段 B 改動檔案**：
  - [docs/FAILURE-PATTERNS.md](../FAILURE-PATTERNS.md)：新增 `## P14`（收錄 2026-12-21 工地復盤 4 份證據、`enWorld()` 漏 5 鍵實測、前端兩處誤報舊服務與測試指向）。
  - [ui/app.js](../../ui/app.js)：`serverEntryMode(p)` 排除非物件／陣列；`taskBoardBlock(p)` 與 `contextScaleCard(s)` 分流「缺 `*Support` 旗標（舊服務 `OLD_LINE`）」與「有旗標但缺／畸形欄位（誠實 `問不到…` 降級句）」，且 `taskBoardBlock` 共用 `serverEntryMode(p)` 三態白名單避免同頁矛盾。
  - [scripts/lang.test.mjs](../../scripts/lang.test.mjs)：`enWorld()` 一次補齊 5 個缺失旗標（涵蓋 `collectAll()` 全部 10 個 `*Support` 鍵名）；新增標記 `P14` 的動態守衛、英文未入表卡片三態徽章檢查與缺欄降級零中文檢查。
  - [scripts/ui.test.mjs](../../scripts/ui.test.mjs)：新增標記 `P14` 的動態守衛（逐鍵移除任一 `*Support` 皆亮 `oldServerBanner()`）、缺欄／畸形值不印 `OLD_LINE` 且不吞建議卡、以及拔除旗標照舊印 `OLD_LINE`／重啟提醒的反例對照。
- **測試驗證**：`npm test` 41/41 支測試檔檢查全綠（含 `_zhscan`、`docsIndex`，真實 `~/.pipeline-monitor-agy/` 與 `~/.pipeline-monitor/` 零殘留）。`npm run test:clean` 待結案存檔後於乾淨副本執行。

### 2026-12-21　階段 C（打掃）、階段 D 第 1 輪與階段 E 第 1 趟（實況走查）

- **階段 C（打掃，`--report C ok`）**：檢視 `ui/app.js` 改動（兩支測試檔唯讀未動），改 0、建議 0、因規則放過 2（測試檔唯讀；`ui/app.js` 既有舊服務降級與 `serverEntryMode` 守衛分支保留）。
- **階段 D 第 1 輪（T1 自行對照，未派 agent，`--report D ok`）**：檢視 `ui/app.js`、`scripts/ui.test.mjs`、`scripts/lang.test.mjs` 共 3 檔 diff（範圍起點 `de12cb2`，無未追蹤程式新檔），逐條對照 `P1`–`P14`、R1–R3 與先紅再綠反例測試覆蓋，沒對到已知死法。
- **階段 E 第 1 趟（`--report E ok`）**：於本工作區臨時埠 `http://127.0.0.1:4329` 以內建 `browser` 子 agent 純唯讀走查首頁、案件頁與活對話頁（走查完已關閉臨時伺服器）：
  - AC-1 驗不了（純文件條目，已於 `npm test` 對到 `P14` 標題）；
  - AC-2 看到了 `[真實現場]`（三頁皆無舊服務黃條、案件頁誠實任務板正常顯示 `共 9 項 · 未入表活對話 1 個` 與 `T-23`、對話頁記憶量表正常顯示 `195k tokens` 與專案歷史比例尺，無誤報舊服務；缺欄／畸形降級與英文 `enWorld()` 補齊於隔離測試覆蓋）；
  - AC-3 驗不了（動態守衛與缺欄反例無法於正常實況觸發，已由 `scripts/ui.test.mjs`／`scripts/lang.test.mjs` P14 覆蓋）；
  - AC-4 驗不了（終端機檢查項目，`npm test` 41/41 檢查全綠；`npm run test:clean` 待結案存檔後執行）。

### 2026-12-21　結案升版與歸檔

- **結案升版與歸檔**：依 Oscar 選擇「再跑第 2 輪 D」與「驗收過了（升版 0.28.0 與歸檔）」，已記錄 `--clear E`（註：因採選項卡回覆，感測器提示 E 之後尚未看到純文字訊息，待收尾提醒），將 `package.json` 與危險清單 `plugin.json` 升版至 `0.28.0`，規格自 `docs/進行中/` 歸檔至 `docs/升級摘要/support-flag-test-sync-guard.md` 並同步更新 [AGENTS.md](../../AGENTS.md) 索引，接續執行 D 第 2 輪審查、`npm test`、存檔 commit 與 `npm run test:clean`。
- 上線版本：v0.28.0
