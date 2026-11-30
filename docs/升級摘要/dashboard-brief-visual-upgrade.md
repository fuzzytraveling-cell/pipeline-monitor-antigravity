# 功能：儀表板首頁「工地晨報」卡片視覺化升級與全站狀態色統一

分級：預測至少 **T2**（因為結案升版會動到危險清單上的 `plugin.json`；另預計修改程式區的 `lib/brief.mjs`、`lib/collect.mjs`、`ui/app.js`、`ui/ui.css`，以及色票 `ui設計規格/variables.css`、文件 `docs/DESIGN.md` 與測試 `scripts/{brief,ui,theme,lang}.test.mjs` 與相關舊服務夾具，不碰感測器或任何攔截 hook）。T2 要求 A、C、D 與補測試（涉及首頁與案件頁任務板視覺改動，完工後可選跑 E 驗收）。

> 2026-11-30 依 `spec` 技能起草（對應 `.agents/pipeline-tasks.json` 任務 `T-18`，接續 `v0.11.0` `dashboard-brief-card` 與 `v0.16.0` `merge-suggestions-into-task-board`；同日依 Oscar 4 項設計拍板與規格預審 7 條補強更新，納入全站三處 5 色語意統一）。
> 讀了：`AGENTS.md`、`README.md`、`docs/ROADMAP.md`、`docs/DESIGN.md`、`docs/FAILURE-PATTERNS.md`、`.agents/pipeline-stages.json`、`.agents/pipeline-tasks.json`、`package.json`、`ui設計規格/variables.css`、`lib/brief.mjs`、`lib/todo.mjs`、`lib/tasks.mjs`、`server.mjs`、`ui/app.js`、`ui/ui.css`、`docs/升級摘要/{dashboard-brief-card,brief-patrol-command,context-token-visual-gauge}.md`、`scripts/{brief,ui,theme,lang,todo,docsIndex}.test.mjs` 與 `agy-pipeline --context` 反查結果。找不到 `docs/SPEC-TEMPLATE.md`（沿用通用最小格式）；`docs/LESSONS.md` 存在，本次只透過 `FAILURE-PATTERNS.md` 與 `AGENTS.md` 對照、未整份通讀。

## 這是為了解決什麼

目前儀表板首頁的「工地晨報」卡只把提醒塞成條列純字串，不但把「進行中待辦」與「可按結案」混在同一個藍色區塊、又把「可開工的待辦項目」塗成黃色，而案件頁「誠實任務板」卡片邊色（`spec-waiting` 用黃、`wrap-up` 用紅、`ready` 用藍）也與案件頁「還差什麼」白板的四色語意（紅＝等你決定、藍＝還差什麼、灰＝看不到、黃＝只差按結案）互相打架；升級首頁晨報卡為結構化視覺分區與可點擊導覽卡片，同步統一三處狀態色語意，並保留「複製純文字晨報」與終端機 `--brief` 共用單一真相來源。

## 驗收條件

**AC-1　終端機 `--brief` 與首頁晨報卡共用 `lib/brief.mjs` 單一真相來源，拆出「可結案」並輸出結構化視覺分區（零額外 git 查詢）** ✅ 對過 2026-11-30
> **白話**：不管是早班終端機晨報還是首頁這張視覺公告欄，都從同一本帳本出稿；「還在施工」和「只差按結案」在終端機與網頁同步分成兩區，卡片上拆出來的專案標籤、對話標題、原因與時間都直接由帳本給好，畫面不用自己硬拆字串猜意思。
> **會發生的情況**：
> 1. `lib/brief.mjs` 的 `briefReport()` 將原本混在一起的「其餘進行中待辦與可結案」在終端機 `--brief`、複製純文字與首頁同步拆為「進行中待辦（`todo`）」與「可按結案（`closeable`）」兩組；`closeable` 仍使 `clear === false`（不影響 `--quiet-if-clear` 既定規則），且含規格失蹤或 `unknownNote` 的對話絕不歸入 `closeable`（R1／P5）。
> 2. 每個晨報條目同步產出結構化欄位（`text`、`project`、`projectLabel`、`sessionId`、`title`、`detail`、`meta`、`tag`、`itemKind`、`onTopBanner`、`summary`、`sourceKind`），其中 `urgent` 合併之 `unreadableLine`、`p.note`（含感測器異常與 `optedOutLine`）、`c.stagesNote`、`conflicts` 中 `kind === 'unknown'`、`p.pushKind === 'unknown'`，以及 `r.closed` 中 `(r.items ?? []).every(i => i.kind === 'unknown')` 者一律標為 `itemKind: 'unknown'`（預審 #4，R1／P10）。
> 3. 由同一份條目衍生：終端機與複製用的 `lines`／`copyText`／`sections`／`groups`（含 `onTopBanner` 系統項）；以及首頁視覺分區 `zones`（僅排除 `onTopBanner` 系統項），依序分為：**緊急警示（`urgent`，合併卡內系統異常與防丟／衝突）**、**等你拍板（`ask`）**、**問不到與看不全（`unknown`）**、**進行中（`todo`）**、**可結案（`closeable`）**、**可開工待辦（`cards`，保留 `BRIEF_CARD_CAP` 截短、真實 `total` 與 `badge`）**。驗證 `zones` 所有條目與「濾掉 `onTopBanner` 後的 `groups` 條目」一對一吻合、零遺漏零重複，`copyText === lines.join('\n')`，且 `lib/brief.mjs` 維持零額外 git 查詢（P2）。
> **技術**：`lib/brief.mjs` 以單一內部 helper 同時產出純文字 `text` 與結構化顯示欄位（不讓 `ui/app.js` 用正則反拆 `【專案】「標題」`）；`lib/collect.mjs` 頂層新增 `briefVisualSupport: true`，`server.mjs` 維持直接傳遞 `briefReport(all, todo, { langState: L.state })`。

**AC-2　首頁晨報卡提供結構化分區概覽與可點擊導覽卡片，保留一鍵複製、收合記憶與誠實清零／盲區／舊服務降級** ✅ 對過 2026-11-30
> **白話**：進首頁先看到一排清楚的分類計數格，展開後每個分區是一張張好掃好點的小卡片，點卡片直接進對應案件或對話頁；沒有東西要處理或資料問不到時老實講清楚，服務還沒重啟也不會畫空框或把緊急警示藏起來。
> **會發生的情況**：
> 1. **標頭與概覽列**：首頁（`#/`）案件列表上方保留標題、「已檢查 N 個專案」實數副標與獨立於 `<summary>` 之外的「複製純文字晨報」鈕（複製完整 `brief.copyText`，含頁頂系統項）；案件頁與對話頁不重複畫。`<details class="brief-details" data-fold="home|brief">` 的 `<summary>` 與展開後 `.brief-body` 規則如下：
>    - 當有卡內待留意項（且非 0 專案）時，`<summary>` 固定呈現「緊急警示／待拍板／進行中／可結案」四格實數（0 件格採安靜灰框不亮燈不打勾），若有「問不到與看不全」則同列顯眼灰格、若有「可開工待辦」則同列附真實總數格（不被截短成 5）；
>    - 當全機 0 專案時，`<summary>` **不畫**四格 `0`（避免把看不到當成 0 件，R1／P5），只固定呈現「問不到與看不全」盲區標記；若並存 `urgent`（如故障檔壞行）仍須於同列顯示 `urgent` 計數格（預審 #1）；
>    - 當 `topOnly`（僅剩頁頂橫條提醒）時，`<summary>` 顯示「見上方全機提醒」（若有 `cards` 仍同列附真實總數格），預設收合，展開後 `.brief-body` 顯示 `topOnlyLine` 與非空 `cards` 分區（預審 #2，P5）；
>    - 當 `clear === true` 時，`<summary>` 顯示中性「已檢查 N 個專案 · 未列待辦」摘要（有 `cards` 仍同列附總數格），展開後 `.brief-body` 顯示 `clearLine` 並照常呈現非空 `cards` 分區（不互斥，P5）；`!clear` 且 `goneHidden` 時 `.brief-body` 底部照印 `goneNote`（R1）。
> 2. **結構化分區與可點擊導覽卡片**：展開後依 `zones` 順序呈現非空分區，每區含分區標題、實數計數（統一採 `zone.total ?? zone.items.filter(it => !it.summary).length`，嚴禁直接取 `zone.items.length` 以免把 `summary` 尾行多算 1 筆，預審 #3）與響應式多欄卡片網格：
>    - 綁定對話的卡片為 `<a class="brief-item-card" href="#/p/<project>/s/<sessionId>">`、綁定專案或可開工任務／建議卡為 `<a class="brief-item-card" href="#/p/<project>">`，內含專案膠囊、類別標籤、導覽箭頭、標題（若有）、事實詳情與時間／補充列；
>    - 全機靜態項目（如故障檔壞行、0 專案）畫成不可點擊靜態卡（不附假連結與箭頭）；可開工待辦尾行彙總（`summary: true`）改畫於該區卡片格下方作為純文字腳註（不偽裝成可點卡片）；所有文字與屬性均走 `esc()`、路由走 `encodeURIComponent()`。
> 3. **收合記憶與舊服務四層分流**：沿用 `foldOpen('home|brief', hasWorkOrAlert)` 存於 `localStorage`（5 秒自動刷新不覆蓋）；`oldServerBanner()` 納入 `!('briefVisualSupport' in latest)`；`briefCard()` 採四層分流：① `!latest` 回空字串；② 缺 `brief` 或 `brief: null` → 顯示重啟提示；③ 有舊 `brief` 但缺 `briefVisualSupport`（`v0.11`–`v0.19` 舊服務）→ 檢查 `Array.isArray(b.groups)`，合法時於卡內顯示重啟黃條＋舊 `groups` 降級條列＋保留複製鈕，缺 `groups` 則只顯重啟黃條、不誤掉進 `topOnly`；④ 有 `briefVisualSupport` 但不符 `Array.isArray(b.zones) && typeof b.clear === 'boolean'` → 誠實顯示「問不到視覺化晨報分區資料」（若已有 `b.copyText` 仍保留複製鈕），絕不誤掉 `topOnly` 或在前端自組 `zones`（預審 #6，P2／P5）。
> **技術**：`ui/app.js` 的 `briefCard()` 嚴格消費 `latest.brief.zones`，零正則反拆字串、零 `<progress>`、零 `%` 字樣（P4）。

**AC-3　全站三處（首頁晨報、案件頁白板、誠實任務板卡片左邊色條）統一 5 色語意並支援日夜配色，零硬編碼色碼與零綠燈背書** ✅ 對過 2026-11-30
> **白話**：不管是首頁晨報、案件頁白板還是誠實任務板卡片邊色，紅永遠是等你決定／緊急警示、藍永遠是進行中、灰永遠是看不到／鎖定／歸檔、黃永遠是只剩收尾／可結案、紫永遠是可開工待辦——再也不會一邊黃一邊藍讓人搞混；日夜兩套配色都守住不用綠燈背書、不畫百分比。
> **會發生的情況**：
> 1. **三處統一 5 色語意（P2／P10）**：
>    - **紅（`--color-marker-red`）**：白板「等你決定」＝ 晨報 `ask`（等你拍板）＋ `urgent`（緊急警示：紅基底搭斜紋警戒標記，其內 `itemKind === 'unknown'` 盲區項附獨立灰底類別標籤）＝ 任務板 `.tcard[data-col="spec-waiting"]`（規格等點頭，由原黃改紅）；
>    - **藍（`--color-marker-blue`）**：白板「還差什麼」＝ 晨報 `todo`（進行中）＝ 任務板 `.tcard[data-col="in-progress"]`（施工與檢查中，日夜統一 `--color-marker-blue`）；
>    - **黃（`--color-marker-yellow`，工地主任黃）**：白板「只差按結案」＝ 晨報 `closeable`（可結案，照實標示哪幾關結論是 AI 說的，不用綠燈或打勾）＝ 任務板 `.tcard[data-col="wrap-up"]`（只剩收尾，由原紅改黃）；
>    - **紫（`--color-lilac-ink`，白薰衣草紫／夜電紫）**：晨報 `cards`（可開工待辦，由原黃改紫）＝ 任務板 `.tcard[data-col="ready"]`（可開工，由原藍改紫）；
>    - **灰（`--color-marker-gray`，夜間靜止不發光）**：白板「看不到」＝ 晨報 `unknown`（問不到與看不全）＝ 任務板 `.tcard` 預設（`unknown`、`blocked`、`archived`）。任務板頂部統計小膠囊（`.tboard-pill`）維持素灰不更動。
> 2. **日夜雙風格與零色碼規範**：白天工班（`[data-theme="day"]`）為暖白鋁框白板＋紙卡馬克筆色條，夜間工班（預設 `:root`）為深炭藍圖格線＋暗面分區卡與克制微光邊框；所有新增 `--color-brief-*` 色票成對定義於 `ui設計規格/variables.css` 的 `:root` 與 `:root[data-theme="day"]`。`ui/ui.css` 沿用白名單內既有的 `--ink` 區域變數（不新增 `scripts/theme.test.mjs` `localVars` 以外的區域 CSS 變數，預審 #7），並維持零硬編碼色碼、零 `data-k="clear"`、零薄荷綠／賽博綠（`--color-mint`／`--color-agent-c`）與零閃爍動畫（P4／P10）；按 `T` 換班、斷線變灰（`body.dim`）及窄視窗皆清晰不爆版；`docs/DESIGN.md` 同步補記三處統一 5 色規則。
> 3. **雙語同步**：切換 `--lang en` 或按 `L` 後，所有分區名、計數格、類別標籤、卡片文案、降級提示與無障礙標籤全數切換英文，零中文與全形空白、不含禁語（`passed`、`all clear`、`verified`、`safe`、`✓`、`✅`）。
> **技術**：複用既有 `ui設計規格/variables.css` 與 `[data-theme="day"]` 分流架構，不新增外部套件或圖片；長檔名與標題套用 `overflow-wrap: anywhere`。

**AC-4　補齊前後端、單一來源一致、全站三處 5 色對齊、舊服務降級與雙語回歸測試，本機與乾淨副本檢查全綠** ✅ 對過 2026-11-30
> **白話**：把「網頁分區跟終端機一字不差不漏項」「首頁晨報、白板、任務板卡片 5 色全部對齊且零綠燈」「0 專案壞行不遮蔽、topOnly 不吞可開工、卡片數不把尾行多算 1」「舊服務與畸形資料降級不說謊」「英文零漏翻」全部釘進自動化測試，本機與乾淨副本都檢查全綠。
> **會發生的情況**：擴充 `scripts/brief.test.mjs`、`scripts/ui.test.mjs`、`scripts/theme.test.mjs` 與 `scripts/lang.test.mjs`（標記 `P2`、`P4`、`P5`、`P10`），涵蓋：`todo`／`closeable` 拆分與 `clear` 語意、`zones` 與非頁頂 `groups` 一對一吻合、`urgent` 內全數盲區子項 `itemKind === 'unknown'`、0 專案不畫四格 `0` 但並存 `urgent` 時照顯、`topOnly`＋`cards` 不吞卡、`cards` 分區標題實數排除尾行、可點擊導覽卡片與靜態卡／尾行不掛假連結、特殊字元與 `【】「」` 標題安全渲染、四層舊服務／畸形 `brief` 分流、同步為 `scripts/brief.test.mjs` 既有 6 處夾具與 `scripts/lang.test.mjs`（`enWorld()` 與英文 clear 夾具）及 `scripts/ui.test.mjs` `oldServerBanner` 基準夾具補上 `briefVisualSupport: true`（預審 #5）並另設獨立測試覆蓋缺旗標降級、`.brief-*` 與 `.tcard` 5 色票對齊白板且 `cards`/`spec-waiting` 禁用 `--color-marker-yellow`、`--color-brief-*` 日夜成對且無綠無色碼無白名單外區域變數、英文全區零中文與禁語；`npm test` 與 `npm run test:clean` 檢查全綠。
> **技術**：沿用 `uiOf()` 真實執行 `ui/app.js` 測法，使用暫存目錄不碰真實 `~/.pipeline-monitor-agy/`（P8）；結案時同步升版 `package.json` 與 `plugin.json` 並歸檔本規格與更新 `AGENTS.md`。

## 混沌推導

▸ **併發／更新時序**：每 5 秒輪詢更新或按 `T` 換班時，使用者剛收合或展開晨報卡 → 沿用 `foldOpen('home|brief', ...)` 記於 `localStorage`，日夜切換走純 CSS 分流，不重置收合狀態。
▸ **舊版服務與畸形資料**：合併進 `main` 後尚未 `--serve-restart`，新前端收到不含 `briefVisualSupport` 的舊 `/api/status`，或收到缺 `groups`/`zones`/`clear` 的畸形物件 → 頁頂 `oldServerBanner()` 提醒，晨報卡依四層分流降級並檢查陣列與布林型別，不吞緊急警示、不誤掉進 `topOnly`、不在前端硬猜分區（P2／P5）。
▸ **容量與溢出**：多專案同時有大量進行中對話、長檔名／長標題或超過 `BRIEF_CARD_CAP` 張可開工項目 → 可開工區沿用上限截短＋真實總數腳註（標題計數排除尾行），卡片網格自動換行＋ `overflow-wrap: anywhere` 不爆版。
▸ **輸入畸形**：專案名含空白或斜線、標題含 `<script>`／雙引號／`【】「」` → 結構欄位由 `lib/brief.mjs` 直接提供不靠正則拆字，全數走 `esc()` 與 `encodeURIComponent()`。
▸ **0 的雙義與盲區（R1／P5）**：0 專案（含並存故障檔壞行）、`topOnly`（含並存 `cards`）、規格失蹤的對話 → 0 專案不顯示四格 `0` 但保留並存 `urgent`；`topOnly` 顯示 `topOnlyLine` 且保留 `cards`；規格失蹤／`unknownNote` 的對話永遠留在「問不到與看不全」、絕不進「可結案」。

## 已拍板（2026-11-30，Oscar 確認設計點與預審補強）

1. **概覽列與分區**：有事（非 0 專案）時固定呈現四核心計數格（0 件格為安靜灰框不亮燈），有「問不到與看不全」或「可開工待辦」則同列補上；展開後「問不到與看不全」維持獨立灰區；終端機 `--brief` 與「複製純文字晨報」同步把「進行中待辦」與「可按結案」拆成兩區。
2. **全站三處 5 色語意統一**：維持「只剩收尾／可結案」用工地主任黃（`--color-marker-yellow`，守住 P10 不畫綠燈背書），紅＝等你決定／緊急警示／`spec-waiting`、藍＝進行中／`in-progress`、黃＝可結案／`wrap-up`、紫＝可開工待辦／`ready`、灰＝看不到／`unknown`／`blocked`／`archived`；誠實任務板僅調整卡片左邊色條（`.tcard`），頂部小膠囊（`.tboard-pill`）維持素灰。
3. **採納規格預審全部 7 條補強**：0 專案並存 `urgent` 不遮蔽、`topOnly` 保留 `cards` 並區分 `<summary>` 與 `.brief-body`、分區標題實數排除 `summary` 尾行、`urgent` 內全部盲區子項標為 `itemKind: 'unknown'`、同步補齊既有測試夾具 `briefVisualSupport: true`、第 ③／④ 層型別檢查防誤掉 `topOnly`、CSS 沿用白名單內 `--ink`。

## 明確不做

- **不在晨報導覽卡片上放寫入按鈕**（如「結案」「合併」「重啟」「複製交辦」）：晨報卡只做唯讀全機總覽、點擊直達案件／對話頁與「複製純文字晨報」，寫入動作留在案件白板、對話頁與 F 主任。
- **不畫完成率／健康度百分比、進度條（`<progress>`）、風險分數或「超過幾天沒動」自訂門檻**（R3／P4）。
- **不用綠色燈號、打勾或笑臉替「清零」或「可結案」背書**（R2／P10）。
- **不新增跨分區前端篩選器或第二份快取狀態**：結構化分區與計數一律由 `lib/brief.mjs` 單次產出（P2）。
- **不更動案件頁「還差什麼」白板結構、誠實任務板結構與 `.tboard-pill` 顏色、對話頁介面，亦不碰感測器與任何 hook**（案件頁僅同步調整 `.tcard` 卡片左邊色條以統一全站 5 色語意）。

## 施作紀錄

### 2026-11-30　B 寫程式＋對過 AC-1～AC-4
- **後端單一真相來源與相容旗標**：
  - [lib/brief.mjs](../../lib/brief.mjs)：新增 `makeItem()` 統一產出純文字 `text` 與結構化顯示欄位（`projectLabel`、`title`、`detail`、`meta`、`tag`、`itemKind`、`onTopBanner`、`summary`、`sourceKind`）；將原 `todo` 正式拆分為「進行中待辦（`todo`）」與「可按結案（`closeable`）」並維持 `clear` 語意（含規格異常與 `unknownNote` 絕不歸入 `closeable`）；同時輸出首頁視覺分區 `zones`（`urgent`／`ask`／`unknown`／`todo`／`closeable`／`cards`），並將 `urgent` 內全部盲區子項標為 `itemKind: 'unknown'`，維持零額外 git 查詢。
  - [lib/collect.mjs](../../lib/collect.mjs)：`collectAll()` 頂層補上 `briefVisualSupport: true`。
- **雙主題色票、全站三處 5 色統一與前端渲染**：
  - [ui設計規格/variables.css](../../ui設計規格/variables.css)：於 `:root` 與 `:root[data-theme="day"]` 成對定義 10 個 `--color-brief-*` 雙主題色票（無綠色）。
  - [ui/ui.css](../../ui/ui.css) 與 [docs/DESIGN.md](../../docs/DESIGN.md)：補齊 `.brief-*` 日夜視覺分區與可點擊導覽卡片樣式（僅沿用白名單 `--ink`，`urgent` 採紅基底搭斜紋頂條、`unknown` 維持靜止灰框、`cards` 改用 `--color-lilac-ink`）；同步將誠實任務板 `.tcard` 左邊色條對齊全站 5 色（`ready` 紫／`spec-waiting` 紅／`in-progress` 藍／`wrap-up` 黃）並修正白天模式 `border-left-color: var(--ink)`，同步補記設計文件。
  - [ui/app.js](../../ui/app.js)：`oldServerBanner()` 納入 `briefVisualSupport`；`briefCard()` 實作四層舊服務／畸形分流、結構化概覽計數格（0 專案不畫四格 `0` 且保留並存 `urgent`、`topOnly` 保留 `cards`）、響應式導覽卡片與靜態卡、尾行純文字腳註及複製純文字晨報按鈕。
- **自動化測試**：更新 [scripts/brief.test.mjs](../../scripts/brief.test.mjs)、[scripts/ui.test.mjs](../../scripts/ui.test.mjs)、[scripts/theme.test.mjs](../../scripts/theme.test.mjs) 與 [scripts/lang.test.mjs](../../scripts/lang.test.mjs)，本機 `npm test` 39/39 支測試檔檢查全綠（真實 `~/.pipeline-monitor-agy/` 與 `~/.pipeline-monitor/` 零污染）。
- **尚未在真實瀏覽器肉眼看過的項目**：首頁晨報視覺分區與案件頁任務板 `.tcard` 新配色在日間／夜間工班模式的實際像素渲染與排版間距，尚未開瀏覽器預覽目視確認，待 Oscar 指示是否跑 E 驗收或結案。

### 2026-11-30　C 打掃、D 魔鬼教官、E 驗收過了與升版結案
- C 打掃：`--report C ok`（已改 0 項、建議 0 條；測試檔唯讀）。
- D 魔鬼教官：第 1 輪檢視 8 支程式與測試檔沒對到已知死法（`--report D ok`）；因先前讀取技能早於編輯致系統標記過期，經 Oscar 選擇不用再跑（`--decide D skip`）；升版 `plugin.json` 後另跑最後一輪 D 檢視。
- E 驗收：第 1 趟於本工作區獨立預覽（`http://127.0.0.1:4328`，已關閉）透過瀏覽器走查 `AC-1`～`AC-3` 看到了、`AC-4` 標記驗不了由自動化測試涵蓋（`--report E ok`）；Oscar 回覆「驗收過了，主任」（`--clear E`）。
- 規格搬入 `docs/升級摘要/dashboard-brief-visual-upgrade.md`、更新 [AGENTS.md](../../AGENTS.md) 索引，並將 [package.json](../../package.json) 與 [plugin.json](../../plugin.json) 同步升版為 `0.20.0`。

上線版本：v0.20.0
