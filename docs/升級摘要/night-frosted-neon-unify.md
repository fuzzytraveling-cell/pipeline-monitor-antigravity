# 功能：儀表板夜間工班全站毛玻璃霓虹風格統一（還差什麼招牌語言＋呼吸燈）

分級：預測至少 **T1**（本次施工動程式區 `ui/ui.css`，另動 `docs/DESIGN.md`、`scripts/theme.test.mjs`；結案升版若同步升 `plugin.json` 則升級為 T2）。

> 2026-12-02 依 Oscar 指示「接下來改夜間的，統一成還差什麼這風格，但不用做閃爍，做呼吸燈就好」建立於 `docs/進行中/`。
> 讀了：`AGENTS.md`、`docs/DESIGN.md`、`docs/FAILURE-PATTERNS.md`（P2、P4、P5、P10）、`.agents/pipeline-stages.json`、`ui設計規格/variables.css`、`ui/ui.css`、`scripts/theme.test.mjs`、`docs/進行中/day-handdrawn-theme-unify.md`。

## 這是為了解決什麼

目前夜間工班模式（預設 `:root`）只有案件頁的「還差什麼」看板具備深藍炭毛玻璃藍圖底板與霓虹招牌卡，首頁「工地晨報」、案件頁「誠實任務板」、對話記憶量表與五關卡仍顯得扁平不統一；同時「還差什麼」招牌與彩虹燈管的急促閃爍（`sign-flicker`／`wf-tube-glow` 驟暗驟亮）在長時間檢視時偏刺眼。本次將全站夜間模式統一為「還差什麼」毛玻璃藍圖與霓虹招牌語言，並把急促閃爍改為柔和緩慢的呼吸燈（breathing glow），同時完整隔離白天手繪風（`[data-theme="day"]`）且守住零色碼、零綠燈（P10）。

## 驗收條件

**AC-1　夜間看板與燈管移除急促閃爍（flicker），改為柔和緩慢的呼吸燈（breathing glow）** ✅ 對過 2026-12-02
> **白話**：原本霓虹招牌跟工作流燈管會突然暗掉閃一下，改成像睡前小夜燈那樣穩定地慢慢亮起、慢慢收回，看久不刺眼；灰色看不到的、還沒跑或鎖定／歸檔的照舊安靜不亮燈。
> **會發生的情況**：`ui/ui.css` 移除 `sign-flicker`、`sign-bar-flicker` 與 `wf-tube-glow` 的急促驟暗關鍵影格，改為 `sign-breathe`、`sign-bar-breathe`（`4.8s ease-in-out infinite`）與平滑 `wf-tube-glow`；灰（`data-ink="gray"`）、未知（`data-item-k="unknown"`）、鎖定／歸檔（`blocked`／`unknown`／`.tboard-arch .tcard`）及空項目（`data-empty="1"`）維持 `animation: none` 不亮燈也不呼吸。
> **技術**：所有呼吸動畫使用一致週期與 `--t` 負延遲時鐘（不以快慢暗示誰在忙，AC-3／AC-9）；全部納入 `@media (prefers-reduced-motion: reduce)` 停止動畫。

**AC-2　首頁「工地晨報」夜間統一為「還差什麼」毛玻璃藍圖看板與霓虹呼吸燈招牌卡** ✅ 對過 2026-12-02
> **白話**：首頁工地晨報在夜間模式下長得跟案件頁「還差什麼」同一塊藍圖玻璃板，裡面每張待辦小卡變成左邊有直條燈管的半透明毛玻璃霓虹招牌。
> **會發生的情況**：夜間 `.brief-card` 採 28px 電青藍圖方格＋三點環境微光＋毛玻璃＋框架；`.brief-tile` 採毛玻璃膠囊（有數量的彩色格帶細微外光，`0` 項與 `unknown` 靜止暗灰）；`.brief-zone` 改為輕量半透隔區；`.brief-item-card` 採霧面斜紋毛玻璃、左側垂直霓虹燈管（`::before`）與 `sign-breathe` 呼吸燈（`urgent`／`ask` 紅、`todo` 藍、`closeable` 主任黃、`cards` 電紫、`unknown` 靜止灰不呼吸）。
> **技術**：沿用白名單內 `--ink` 與 `--sign-ph`，絕不使用薄荷綠／賽博綠（`P10`）。

**AC-3　案件頁「誠實任務板」夜間統一為毛玻璃藍圖分欄與霓虹呼吸燈任務招牌卡** ✅ 對過 2026-12-02
> **白話**：案件頁誠實任務板在夜間模式下五個欄位像五塊立在藍圖上的毛玻璃小看板，裡面每一張可開工／等點頭／施工中／只剩收尾的任務卡都像「還差什麼」的迷你霓虹招牌輕輕呼吸，鎖定中跟已歸檔維持暗灰靜止。
> **會發生的情況**：夜間 `.tboard-pill` 採毛玻璃膠囊（有數量的四色帶小圓點微光、`data-empty="1"` 暗灰虛線）；`.tboard-col` 採 24px 藍圖方格＋毛玻璃＋頂部欄頭語意光線；`.tboard-empty` 採靜止暗灰虛線槽；`.tcard` 對 `ready`（電紫）、`spec-waiting`（紅）、`in-progress`（藍）、`wrap-up`（主任黃）套用毛玻璃霓虹招牌與左側垂直燈管（`::before`）呼吸燈；`blocked`、`unknown` 與 `.tboard-arch .tcard`（已歸檔）強制維持靜止暗灰毛玻璃（不亮燈、不呼吸、無左側燈管）。
> **技術**：保留既有 5 色語意對齊與 `scripts/theme.test.mjs` 反回歸檢查。

**AC-4　全站其餘夜間元件同步毛玻璃藍圖質感與柔和呼吸發光** ✅ 對過 2026-12-02
> **白話**：首頁的案件卡、對話頁的四張工作卡、記憶量表卡、Overview 與正在這一關發光的工班卡片，在夜間模式下全部一起換上同一種毛玻璃藍圖與柔和光澤。
> **會發生的情況**：夜間 `.pcard`、`.stat`、`.ctx-card`、`.acard`、`.ov` 均補齊毛玻璃（`backdrop-filter`）、斜向玻璃細紋或藍圖微光與頂緣亮線；`.acard[data-here="1"]`（目前這一關）改採電光藍毛玻璃＋左側電光藍呼吸燈管，且絕不用綠色（P10）。
> **技術**：所有新增有動畫的選擇器均單行書寫並逐一列入 `@media (prefers-reduced-motion: reduce)`。

**AC-5　白天手繪風格零干擾、零色碼、零綠燈且自動化測試檢查全綠** ✅ 對過 2026-12-02
> **白話**：白天模式完全不受夜間毛玻璃和呼吸燈管影響，還是乾淨清新的方格紙和和紙膠帶；全部測試檢查全綠。
> **會發生的情況**：`[data-theme="day"]` 顯式重設 `.brief-card`、`.tboard-col`、`.ctx-card`、`.pcard`、`.stat`、`.acard`、`.ov`、`.brief-tile`、`.brief-item-card`、`.tcard` 的 `backdrop-filter: none` 與 `animation: none`，並重設 `.brief-item-card::before`／`.tcard::before` 的 `bottom: auto; box-shadow: none; animation: none;` 與 `.acard[data-here="1"]::before` 的 `display: none; content: none;`；`ui/ui.css` 零硬編碼色碼、零白名單外區域變數、零綠色狀態；`docs/DESIGN.md` 補記本次規範；`npm test` 全綠。
> **技術**：更新 `scripts/theme.test.mjs` 並執行完整測試套組。

## 混沌推導

▸ **動態與節律（R2／AC-9）**：所有呼吸燈（`.wb-task`、`.brief-item-card`、`.tcard`、`.acard[data-here="1"]`）共用 `4.8s ease-in-out` 與頁面同步 `--t` 負延遲，僅錯開相位 `--sign-ph`，不以節奏快慢暗示工作狀態；5 秒輪詢重畫不會讓呼吸跳回起點。
▸ **未亮燈誠實邊界（R1／P5／P10）**：灰招牌（`unknown`）、`blocked`、已歸檔（`.tboard-arch .tcard`）及 `0` 項膠囊（`[data-empty="1"]`）維持靜止無發光、無呼吸動畫，不替未知或鎖定項偽裝亮燈。
▸ **日夜主題切換隔離**：按 `T` 從夜間切回白天時，白天所有紙片卡片的頂端和紙膠帶（`::before`）不會因夜間左側燈管的 `bottom: 10px` 變形拉長，也不會殘留毛玻璃或呼吸動畫。
▸ **降動態設定**：`prefers-reduced-motion: reduce` 完整涵蓋所有新增 `animation` 選擇器，開啟後呈穩定常亮低對比光暈。

## 明確不做

- **不做急促閃爍或故障抽動燈效**：移除所有 `flicker` 類驟暗關鍵影格，只留平順呼吸燈。
- **不改動白天手繪風視覺與 `ui/app.js` 邏輯／文案**。
- **不引入新色碼進 `ui/ui.css`、不使用任何綠色狀態色（P10）**。

## 施作紀錄

### 2026-12-02　B 寫程式＋對過 AC-1～AC-5
- **樣式統一與呼吸燈**：
  - [ui/ui.css](../../ui/ui.css)：移除 `sign-flicker`／`sign-bar-flicker` 與 `wf-tube-glow` 的驟暗閃爍，改為平滑 `4.8s ease-in-out` 呼吸發光（`sign-breathe`／`sign-bar-breathe`）；將夜間 `.brief-card`、`.brief-tile`、`.brief-zone`、`.brief-item-card`、`.ctx-card`、`.pcard`、`.stat`、`.acard`、`.acard[data-here="1"]`、`.ov`、`.tboard-pill`、`.tboard-col`、`.tcard` 統一為「還差什麼」毛玻璃藍圖看板與霓虹招牌語言，並使 `unknown`／`blocked`／`.tboard-arch .tcard`／`data-empty="1"` 維持靜止不亮燈不呼吸；全部呼吸選擇器納入 `@media (prefers-reduced-motion: reduce)`；於 `[data-theme="day"]` 顯式清除 `backdrop-filter`、`animation` 與 `::before` 垂直燈管定位以免污染白天手繪風。
- **文件與自動化測試**：
  - [docs/DESIGN.md](../../docs/DESIGN.md) 與 [AGENTS.md](../../AGENTS.md)：補記「夜間工班全站毛玻璃霓虹統一與呼吸燈（2026-12-02 起）」規範與索引。
  - [scripts/theme.test.mjs](../../scripts/theme.test.mjs)：新增 `sign-breathe`／無 `flicker`、毛玻璃藍圖格線、靜止灰／未知／歸檔、與白天隔離重設檢查。
  - 執行 `npm test`：40/40 支測試檔檢查全綠（真實 `~/.pipeline-monitor-agy/` 與 `~/.pipeline-monitor/` 無測試殘留）。
- **尚未在真實瀏覽器肉眼看過的項目**：夜間模式與白天模式在真實瀏覽器（1440×900）切換下的毛玻璃模糊效果、呼吸節奏與各頁像素呈現，尚未開預覽目視走查。


### 2026-12-02　C／D／E 與結案升版
- **C 打掃與 D 魔鬼教官**：C 打掃檢視後未改動既有控制流；D 魔鬼教官第 1、2 輪依 `docs/FAILURE-PATTERNS.md` 逐條對照，未對到已知死法。
- **E 驗收走查**：已在本機預覽 `http://127.0.0.1:4328` 透過 browser 子 agent 切換夜間模式走看首頁與案件頁截圖，依實況將 AC-2、AC-3、AC-5（畫面隔離）記為「看到了」，AC-1、AC-4 與動態呼吸細節記為「驗不了」（由程式碼與 `npm test` 檢查全綠覆蓋）。
- **結案歸檔**：依 `AGENTS.md` 搬入 `docs/升級摘要/`、更新索引並升版。

上線版本：v0.25.0
