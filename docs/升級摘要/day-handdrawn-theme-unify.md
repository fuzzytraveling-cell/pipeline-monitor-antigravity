# 功能：儀表板白天工班全站手繪風格統一（風格 A・清新微手繪・無粗邊）

分級：預測至少 **T1**（本次施工動程式區 `ui/ui.css`、`ui/app.js`，另動 `ui設計規格/variables.css`、`docs/DESIGN.md`、`scripts/theme.test.mjs`；結案升版若同步升 `plugin.json` 則升級為 T2）。

> 2026-12-02 依 Oscar 審定「風格 A（清新微手繪・無粗邊最終版）」預覽並點頭開工，直接建立於 `docs/進行中/`。
> 讀了：`AGENTS.md`、`docs/DESIGN.md`、`docs/FAILURE-PATTERNS.md`（P2、P4、P5、P10）、`.agents/pipeline-stages.json`、`ui設計規格/variables.css`、`ui/ui.css`、`ui/app.js`、`scripts/theme.test.mjs`、`scripts/docsIndex.test.mjs` 與 `agy-pipeline --context` 反查結果。

## 這是為了解決什麼

目前白天工班模式（`[data-theme="day"]`）混雜了兩種互相衝突的視覺語彙：首頁「工地晨報」與案件頁「誠實任務板」滑回冷白純平面框與平行藍線，誠實任務板欄頭 `<header class="tboard-chead">` 又因全域 `header` 選擇器被誤套頂列 sticky 與米色底而錯位，對話記憶量表外框也缺少方格紙與紙膠帶；同時圓角便簽若掛粗左邊線會在轉角彎成突兀粗條。本次把全站白天模式統一為「風格 A（清新微手繪・無粗邊）」紙張、和紙膠帶與水彩便利貼語彙，維持夜間工班風零退化與全站 5 色語意零綠燈（P10）。

## 驗收條件

**AC-1　修正全域 `header` 選擇器污染 `.tboard-chead` 的版面問題（日夜共用修復）** ✅ 對過 2026-12-02
> **白話**：誠實任務板每個欄位標題裡本來多了一塊突兀的米色大長方塊，是因為網頁把「整個頁面頂列」的樣式套到所有 `<header>` 標籤上了；修好之後欄頭就是乾淨的一行字加底線。
> **會發生的情況**：`ui/ui.css` 將 `header` 與 `[data-theme="day"] header` 限縮為 `body > header`（與 `[data-theme="day"] body > header`）；案件頁誠實任務板的 `<header class="tboard-chead">` 在白天與夜間模式都不再繼承 `position: sticky`、頂列內距或頂列底色。
> **技術**：`ui/ui.css` 僅有 `body > header` 頂列規則；`scripts/theme.test.mjs` 補檢查不含裸 `header {` 規則。

**AC-2　首頁「工地晨報」白天改為工程方格巡檢夾板＋無粗邊手貼便利貼** ✅ 對過 2026-12-02
> **白話**：首頁工地晨報換回和對話頁便條紙一樣的暖白工程方格紙與紙膠帶，緊急時換斜紋警戒膠帶；裡面的待辦項目不再疊兩層冷白框與粗藍線，變成淡淡水彩小便利貼、四邊細框不帶粗左邊。
> **會發生的情況**：白天模式 `.brief-card` 採暖白紙底＋淡藍工程方格＋微不規則手繪框＋雙側和紙膠帶（有緊急警示時中央換珊瑚白斜紋警戒帶）；`.brief-tile` 改為四邊 `1.25px` 細框＋對應 5 色極淡水彩與小圓點（`0` 項採淡鉛筆虛線框，無粗底邊）；`.brief-zone` 採輕量虛線隔欄（`overflow: visible` 不裁切膠帶）＋螢光筆底色標題＋手圈實數；`.brief-item-card` 改為四邊 `1.25px` 細框（無粗左邊）＋5 色水彩洗染＋方格底紋＋交替微傾角（hover 擺正）＋迷你和紙膠帶（`urgent` 用斜紋膠帶）與標籤語意小圓點。
> **技術**：沿用 `ui設計規格/variables.css` 單一色票來源與白名單內區域變數 `--ink`；保留 `data-k`／`data-item-k` 既有 5 色語意、零綠燈（P10）。

**AC-3　案件頁「誠實任務板」白天改為五張並排工程方格分欄紙＋無粗邊水彩便簽任務卡** ✅ 對過 2026-12-02
> **白話**：誠實任務板五個欄位各自像一張貼了紙膠帶的工程方格清單紙，欄頭用對應顏色的直尺馬克筆底線配手圈數字，「目前 0 項」放在鉛筆虛線空框裡，任務卡則是沒有粗彎邊的水彩便利貼。
> **會發生的情況**：白天模式 `.tboard-col` 採暖白方格紙＋微不規則細框＋頂端和紙膠帶；`.tboard-chead` 為單行標題＋對應 5 色水平馬克筆底線（`border-radius: 0` 不彎角）＋手圈計數 `.tboard-cnt`；`.tboard-empty` 採淡鉛筆虛線空框；`.tboard-pill` 於 0 件時標 `data-empty="1"` 呈虛線灰框，非 0 呈實線細框＋5 色圓點；`.tcard` 改為四邊 `1.25px` 細框（無粗左邊線）＋5 色水彩洗染＋方格底紋＋迷你和紙膠帶＋微傾角（hover 擺正）＋`tcard-id` 旁語意小圓點；已歸檔折疊卡採柔和泛黃存檔紙感。
> **技術**：`ui/app.js` 的 `taskBoardBlock()` 為 0 件 `.tboard-pill` 補上 `data-empty="1"`；更新 `scripts/theme.test.mjs` 對白天 `.tcard` 的樣式檢查，對齊無粗左邊的實作並保留夜間條紋與 5 色反回歸檢查。

**AC-4　全站白天風格統一收口（記憶量表外框、五關卡、對話清單列、Overview 與印章紙影按鈕）** ✅ 對過 2026-12-02
> **白話**：對話頁記憶量表外框不再是一塊素白框，補上跟裡面手繪尺規一樣的方格紙與紙膠帶；五關卡、對話列、Overview 看板與複製／結案按鈕也都一起套上同一套手繪細框與輕紙影。
> **會發生的情況**：白天模式 `.ctx-card` 採方格紙底＋微不規則細框＋頂端和紙膠帶；`.acard`、`.srow`、`.ov` 同步為清新微手繪細框與手繪圓角（不加會讓清單顯亂的傾角）；`button.copy`、`.mini-btn`、`.theme-seg` 採暖墨細框與輕硬紙影（hover 輕浮、active 按下）。
> **技術**：所有覆寫嚴格限定於 `[data-theme="day"]` 區塊，夜間模式（預設 `:root`）與三種動態縮減（`prefers-reduced-motion`）規則維持不變。

**AC-5　雙主題零退化、零硬編碼色碼、零綠燈背書與自動化測試檢查全綠** ✅ 對過 2026-12-02
> **白話**：修好白天模式後，夜間霓虹工班完全沒壞掉，程式碼裡也一樣沒有寫死色碼或偷用綠色代表完成，跑全部自動化測試檢查全綠。
> **會發生的情況**：新增之 `--color-sketch-*`／`--color-btn-*`／`--radius-*-day`／`--shadow-*-day` 成對定義於 `ui設計規格/variables.css` 的 `:root` 與 `:root[data-theme="day"]`，`ui/ui.css` 維持零色碼、零白名單外區域變數、零綠色狀態；`docs/DESIGN.md` 補記本次白天手繪統一規範；`npm test` 檢查全綠。
> **技術**：更新 `scripts/theme.test.mjs` 與 `AGENTS.md` 索引，並通過完整測試套組。

## 混沌推導

▸ **狀態邊界（緊急／清零／盲區）**：晨報有 `urgent`（且非 `data-empty="1"`）時外框頂端才換斜紋警戒膠帶；0 專案／全空欄仍保持淡鉛筆虛線框與誠實計數，不用顏色遮蔽盲區（R1／P5）。
▸ **容量與溢出**：長標題或長路徑在 `.brief-item-card`、`.tcard` 與 `.tboard-col` 維持正常換行（`overflow-wrap: anywhere`），`.brief-zone` 設 `overflow: visible` 確保凸出上緣的迷你膠帶不被截斷。
▸ **雙主題與斷線**：夜間模式僅受 `body > header` 修正正面受益（移除 `.tboard-chead` sticky 污染），其餘視覺維持原樣；斷線時 `body.dim` 整頁變灰照常運作。
▸ **舊服務相容**：若儀表板服務未重啟而降級顯示舊版 `.brief-group`，`:has(.brief-group[data-k="urgent"])` 亦同步切為斜紋警戒膠帶。

## 明確不做

- **不更動夜間工班風視覺**：夜間模式維持賽博霓虹暗面與卡片左側發光邊條（除修復 `body > header` 污染）。
- **不使用粗左邊線或粗墨線插畫風**：白天圓角便簽與統計標籤一律採四邊 `1.25px` 細框，不套 `border-left: 3.5px` 彎角粗邊。
- **不引入外部字型、圖片檔或新相依套件**：純 CSS 與既有 inline SVG，離線可用。
- **不改任何後端邏輯、5 色語意或綠燈禁令**：紅／藍／黃／紫／灰語意與零百分比、零綠燈背書維持不變（P10）。

## 施作紀錄

### 2026-12-02　B 寫程式＋對過 AC-1～AC-5
- **色票與版面修復**：
  - [ui設計規格/variables.css](../../ui設計規格/variables.css)：於 `:root` 與 `:root[data-theme="day"]` 成對新增 `--color-sketch-border`、`--color-sketch-border-strong`、`--color-btn-border`，並於 `:root[data-theme="day"]` 新增 `--radius-board-day`、`--radius-card-day`、`--shadow-board-day`、`--shadow-btn-day`、`--shadow-pill-day`。
  - [ui/ui.css](../../ui/ui.css)：將全域 `header` 與 `[data-theme="day"] header` 限縮為 `body > header` 與 `[data-theme="day"] body > header`，根除 `.tboard-chead` 被頂列 sticky 與米色背景污染的問題；將白天模式 `.brief-*`、`.tboard-*`、`.tcard`、`.ctx-card`、`.acard`、`.srow`、`.ov`、`button.copy`、`.mini-btn` 與 `.theme-seg` 統一為風格 A（清新微手繪・無粗邊），維持零硬編碼色碼、零白名單外區域變數、零綠色背書與夜間模式不變。
  - [ui/app.js](../../ui/app.js)：`taskBoardBlock()` 於 `.tboard-pill` 計數為 0 時加上 `data-empty="1"`。
- **文件與自動化測試**：
  - [docs/DESIGN.md](../../docs/DESIGN.md) 與 [AGENTS.md](../../AGENTS.md)：補記「白天工班全站手繪風格統一（2026-12-02 起）」規範與索引。
  - [scripts/theme.test.mjs](../../scripts/theme.test.mjs)：更新 `[data-theme="day"] .tcard` 斷言以對齊無粗左邊線實作，並新增 `body > header`、方格底紋／紙膠帶與 `.brief-zone` `overflow: visible` 檢查。
  - 執行 `npm test`：40/40 支測試檔檢查全綠（真實 `~/.pipeline-monitor-agy/` 與 `~/.pipeline-monitor/` 無測試殘留）。
- **尚未在真實瀏覽器肉眼看過的項目**：首頁工地晨報、案件頁誠實任務板與對話頁記憶量表／五關卡在白天工班與夜間工班切換下的實際畫面像素與間距，尚未在瀏覽器開預覽實看（待後續視需要跑 E 驗收）。


### 2026-12-02　C／D／E 與結案升版
- **C 打掃與 D 魔鬼教官**：C 打掃檢視後未改動既有控制流；D 魔鬼教官第 1、2 輪依 `docs/FAILURE-PATTERNS.md` 逐條對照，未對到已知死法。
- **E 驗收走查**：已在本機預覽 `http://127.0.0.1:4328` 透過 browser 子 agent 切換白天模式走看首頁、案件頁與對話頁截圖，依實況將 AC-1～AC-4 記為「看到了」，AC-5 與動畫／程式碼檢查記為「驗不了」（由自動化測試檢查全綠覆蓋）。
- **結案歸檔**：依 `AGENTS.md` 搬入 `docs/升級摘要/`、更新索引並升版。

上線版本：v0.24.0
