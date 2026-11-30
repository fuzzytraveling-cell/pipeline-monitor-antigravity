/**
 * title.test.mjs —— 對話標題單一真相來源測試（規格：smart-conversation-title）
 *
 * 覆蓋 AC-1 ～ AC-5：
 *   1. 6 層優先序與誠實退回（P2 / R1）
 *   2. Antigravity .pbtxt 讀取、跳脫還原、快取更新與容錯（R1 / P8）
 *   3. 連結規格標題定位、搬家 basename 去重、刪 worktree 主資料夾唯讀與禁止猜測（P2 / P6）
 *   4. 去噪中英正反例、語意分界截斷與 P7 系統／外來包裝防護（P4 / P7）
 *   5. 全站單一真相來源與測試環境隔離（P2 / P8）
 */
import { section, check, eq, summary, makeRepo } from './_harness.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync, readFileSync, utimesSync, copyFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TITLE_CAP,
  clearTitleCache,
  parseAnnotationTitle,
  readAnnotationTitle,
  parseSpecHeading,
  linkedSpecTitleOf,
  unwrapTitlePrompt,
  extractCorePromptTitle,
  rawPromptTitle,
  resolveSessionTitle,
} from '../lib/title.mjs';
import { sessionsOf, firstPromptsOf, loadStages } from '../lib/rounds.mjs';
import { collectAll, projectConflictsFor } from '../lib/collect.mjs';
import { todoBoard } from '../lib/todo.mjs';
import { briefReport } from '../lib/brief.mjs';
import { deriveTaskBoard } from '../lib/tasks.mjs';
import { resolveCliContext } from '../lib/contextScale.mjs';
import { renderStages } from '../lib/cliStages.mjs';
import { createApp } from '../server.mjs';
import { safeName } from '../lib/events.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STAGES = JSON.parse(readFileSync(join(ROOT, 'stages.json'), 'utf8')).stages;
const T = (sec) => new Date(Date.UTC(2026, 10, 30, 0, 0, sec)).toISOString();

function writePbtxt(home, sessionId, content, rootDir = 'antigravity') {
  const dir = join(home, '.gemini', rootDir, 'annotations');
  mkdirSync(dir, { recursive: true });
  const p = join(dir, `${sessionId}.pbtxt`);
  writeFileSync(p, content);
  return p;
}

/* ════════════ 1. Antigravity .pbtxt 解析、跳脫、快取與容錯（AC-2 / R1 / P8） ════════════ */

section('AC-2：Antigravity .pbtxt 解析、跳脫還原、快取即時更新與容錯（R1）', 'P8');
{
  clearTitleCache();
  eq('基本頂層 title 解析', parseAnnotationTitle('title:"改善對話標題萃取邏輯" last_user_view_time:{seconds:1}'), '改善對話標題萃取邏輯');
  eq('忽略註解與巢狀物件內的 title，只採深度 0', parseAnnotationTitle('# title:"註解裡的"\nmeta { title: "巢狀裡的" }\nsubtitle: "副標"\ntitle: "真的頂層標題"'), '真的頂層標題');
  eq('相鄰字串字面串接與空白折疊', parseAnnotationTitle('title: "Part 1 "\n  "Part 2\\nLine 2"'), 'Part 1 Part 2 Line 2');
  eq('還原跳脫引號、反斜線與 UTF-8 八進位', parseAnnotationTitle('title: "\\346\\224\\271\\345\\226\\204 \\"Title\\" \\\\ OK"'), '改善 "Title" \\ OK');
  eq('還原 \\x 與 \\u Unicode 跳脫', parseAnnotationTitle('title: "\\x41\\u4E2D\\u6587"'), 'A中文');
  eq('保留未跳脫 4-byte emoji（Unicode code point 不損壞）', parseAnnotationTitle('title: "🚀 發布前檢查"'), '🚀 發布前檢查');
  eq('還原 UTF-16 surrogate pair 跳脫為 emoji', parseAnnotationTitle('title: "\\uD83D\\uDE80 Launch"'), '🚀 Launch');
  eq('忽略其他字串值內部的 title: 字面', parseAnnotationTitle('note: "title:\\"fake\\""\narchived: false'), null);
  eq('空標題回 null', parseAnnotationTitle('title: "   "'), null);
  eq('未閉合引號畸形語法回 null', parseAnnotationTitle('title: "沒閉合'), null);
  eq('非字串值（數字）回 null', parseAnnotationTitle('title: 123'), null);

  const home = mkdtempSync(join(tmpdir(), 'pm-title-ann-'));
  const sid = 'sess-pb-001';
  const pbPath = writePbtxt(home, sid, 'title:"初始門牌標題"\n');
  eq('帶假 home 讀取 .pbtxt', readAnnotationTitle(sid, { home }), '初始門牌標題');

  // 模擬 Antigravity 改名（更新內容與 mtime/size）
  writeFileSync(pbPath, 'title:"改名後的新門牌標題"\n');
  const future = new Date(Date.now() + 5000);
  utimesSync(pbPath, future, future);
  eq('改名後快取立即失效並讀出新標題', readAnnotationTitle(sid, { home }), '改名後的新門牌標題');

  // transcriptPath 旁支根目錄優先於一般根目錄
  const customRoot = join(home, 'custom-root');
  mkdirSync(join(customRoot, 'annotations'), { recursive: true });
  mkdirSync(join(customRoot, 'brain', sid, '.system_generated', 'logs'), { recursive: true });
  writeFileSync(join(customRoot, 'annotations', `${sid}.pbtxt`), 'title:"旁支根目錄標題"\n');
  const trPath = join(customRoot, 'brain', sid, '.system_generated', 'logs', 'transcript.jsonl');
  eq('transcriptPath 同根旁支 annotations 優先', readAnnotationTitle(sid, { transcriptPath: trPath, home }), '旁支根目錄標題');

  // 安全邊界與 R1 容錯
  eq('未傳 home 時絕不讀取磁碟（P8）', readAnnotationTitle(sid, {}), null);
  eq('非法 sessionId（路徑穿越）拒收回 null', readAnnotationTitle('../evil', { home }), null);
  eq('非法 sessionId（過短）拒收回 null', readAnnotationTitle('ab', { home }), null);

  const bigSid = 'sess-pb-big';
  writePbtxt(home, bigSid, `title:"${'a'.repeat(70 * 1024)}"\n`);
  eq('超過 64 KB 的 .pbtxt 安全忽略回 null', readAnnotationTitle(bigSid, { home }), null);

  const permSid = 'sess-pb-perm';
  const permPath = writePbtxt(home, permSid, 'title:"無權限"\n');
  chmodSync(permPath, 0o000);
  try {
    // root 使用者可能仍讀得到，非 root 會受限；無論如何皆不得拋錯
    const res = readAnnotationTitle(permSid, { home });
    check('無權限檔案絕不拋錯', res === null || res === '無權限');
  } finally {
    chmodSync(permPath, 0o600);
  }
  rmSync(home, { recursive: true, force: true });
}

/* ════════════ 2. 連結規格標題與 6 層優先序（AC-1 / P2 / P6） ════════════ */

section('AC-1：連結規格主標題解析、搬家去重、刪 worktree 讀主資料夾與 6 層優先序', 'P6');
{
  clearTitleCache();
  eq('忽略 code fence 內 # 並剝除「功能：」前綴', parseSpecHeading('```md\n# 功能：假標題\n```\n# 功能：真規格標題\n'), '真規格標題');
  eq('4 個 backtick 包住 3 個 backtick 不提前結束 fence',
    parseSpecHeading('````markdown\n```md\n# 功能：巢狀假標題\n```\n````\n# 功能：真標題\n'),
    '真標題');
  eq('剝除英文 Feature: 與行內格式', parseSpecHeading('# Feature: `Smart` **Title**\n'), 'Smart Title');
  eq('佔位符 <一句話> 回 null', parseSpecHeading('# 功能：<一句話>\n'), null);
  eq('沒有 # 主標題回 null', parseSpecHeading('## 次標題\n正文\n'), null);

  const r = makeRepo({ files: { 'README.md': '# proj\n' } });
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: r.dir, encoding: 'utf8' }).trim();
  const wt = join(root, '..', `${basename(root)}-wt`);
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'feat-title', wt], { cwd: root });

  // 規格寫在規劃中，後來搬到進行中；同份搬家依 basename 去重仍只算 1 份
  mkdirSync(join(wt, 'docs', '進行中'), { recursive: true });
  writeFileSync(join(wt, 'docs', '進行中', 'demo.md'), '# 功能：搬家後唯一規格標題\n');
  eq('同份規格搬家（write 規劃中 + report 進行中）依 basename 去重仍取到標題',
    linkedSpecTitleOf({
      aRuns: [{ ts: T(1), cwd: wt }],
      writes: [{ ts: T(2), file: join(wt, 'docs', '規劃中', 'demo.md'), cwd: wt }],
      reports: [{ ts: T(3), files: ['docs/進行中/demo.md'], cwd: wt }],
      root: wt,
      mainRoot: root,
    }),
    '搬家後唯一規格標題');

  // 兩份不同規格 → 不猜（R1）
  writeFileSync(join(wt, 'docs', '進行中', 'other.md'), '# 功能：另一份\n');
  eq('同批次兩份不同規格 → 回 null 不亂猜',
    linkedSpecTitleOf({
      aRuns: [{ ts: T(1), cwd: wt }],
      writes: [
        { ts: T(2), file: join(wt, 'docs', '進行中', 'demo.md'), cwd: wt },
        { ts: T(3), file: join(wt, 'docs', '進行中', 'other.md'), cwd: wt },
      ],
      root: wt,
      mainRoot: root,
    }),
    null);

  // --spec 無 解除連結 → 回 null
  eq('--spec 無 解除連結後 → 回 null',
    linkedSpecTitleOf({
      aRuns: [{ ts: T(1), cwd: wt }],
      writes: [{ ts: T(2), file: join(wt, 'docs', '進行中', 'demo.md'), cwd: wt }],
      links: [{ ts: T(5), spec: null, none: true, cwd: wt }],
      root: wt,
      mainRoot: root,
    }),
    null);

  // [P2] 已有 --spec 時另寫 side 規格保留主連結；後續 --spec 無 還原最後一份 side 規格
  eq('[P2] 已有 --spec 時另寫 side 規格仍保留主連結標題',
    linkedSpecTitleOf({
      links: [{ ts: T(2), spec: 'docs/進行中/demo.md', cwd: wt }],
      aRuns: [{ ts: T(5), cwd: wt }],
      writes: [{ ts: T(6), file: join(wt, 'docs', '進行中', 'other.md'), cwd: wt }],
      root: wt,
      mainRoot: root,
    }),
    '搬家後唯一規格標題');
  eq('[P2] --spec 後另寫 side 規格再 --spec 無時還原 side 規格標題',
    linkedSpecTitleOf({
      links: [
        { ts: T(2), spec: 'docs/進行中/demo.md', cwd: wt },
        { ts: T(9), spec: null, none: true, cwd: wt },
      ],
      aRuns: [{ ts: T(5), cwd: wt }],
      writes: [{ ts: T(6), file: join(wt, 'docs', '進行中', 'other.md'), cwd: wt }],
      root: wt,
      mainRoot: root,
    }),
    '另一份');

  // [P2] write 視窗受下一句人話 (nextPrompt) 界定，不把下一回合草稿併進前一次 A
  eq('[P2] linkedSpecTitleOf 寫檔視窗止於 nextPrompt 不被下一回合草稿汙染',
    linkedSpecTitleOf({
      aRuns: [{ ts: T(1), cwd: wt }],
      writes: [
        { ts: T(2), file: join(wt, 'docs', '進行中', 'demo.md'), cwd: wt },
        { ts: T(10), file: join(wt, 'docs', '進行中', 'other.md'), cwd: wt },
      ],
      promptTs: [T(8)],
      root: wt,
      mainRoot: root,
    }),
    '搬家後唯一規格標題');
  eq('[P2] sessionsOf 端到端驗證下一回合無 A 寫草稿不蓋掉前一次 A 規格標題',
    sessionsOf([
      { ts: T(1), hook: 'PostToolUse', tool: 'read_file', session: 's-nextp', cwd: wt, skill: 'spec' },
      { ts: T(2), hook: 'PostToolUse', tool: 'write_file', session: 's-nextp', cwd: wt, file: join(wt, 'docs', '進行中', 'demo.md') },
      { ts: T(8), hook: 'UserPrompt', session: 's-nextp', cwd: wt, prompt: '繼續處理別的草稿' },
      { ts: T(10), hook: 'PostToolUse', tool: 'write_file', session: 's-nextp', cwd: wt, file: join(wt, 'docs', '進行中', 'other.md') },
    ], { mainRoot: root, stages: STAGES }).find((s) => s.id === 's-nextp')?.title,
    '搬家後唯一規格標題');

  // prompt_id 隔離：不同 prompt_id 的 write 不混進同一次 A
  eq('prompt_id 隔離：不同 prompt_id 的 write 不併入同次 A',
    linkedSpecTitleOf({
      aRuns: [{ ts: T(1), cwd: wt, prompt_id: 'p1' }],
      writes: [
        { ts: T(2), file: join(wt, 'docs', '進行中', 'demo.md'), cwd: wt, prompt_id: 'p1' },
        { ts: T(3), file: join(wt, 'docs', '進行中', 'other.md'), cwd: wt, prompt_id: 'p2' },
      ],
      root: wt,
      mainRoot: root,
    }),
    '搬家後唯一規格標題');

  // worktree 已刪除但規格已併入主資料夾 → 讀 mainFile
  mkdirSync(join(root, 'docs', '升級摘要'), { recursive: true });
  writeFileSync(join(root, 'docs', '升級摘要', 'merged-spec.md'), '# 功能：併入主線的規格標題\n');
  rmSync(wt, { recursive: true, force: true });
  execFileSync('git', ['worktree', 'prune'], { cwd: root });
  eq('worktree 已刪除時唯讀主資料夾 mainFile 取得規格標題',
    linkedSpecTitleOf({
      links: [{ ts: T(10), spec: 'docs/進行中/merged-spec.md', none: false, cwd: wt, main: root }],
      root: wt,
      mainRoot: root,
    }),
    '併入主線的規格標題');

  // 跨 cwd（主資料夾記 --spec，之後切進新 worktree）與純 edit_file 不誤掛、未傳 stages 不寫死 A（預審 #3）
  const wt2 = join(root, '..', `${basename(root)}-wt2`);
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'feat-2', wt2], { cwd: root });
  mkdirSync(join(root, 'docs', '進行中'), { recursive: true });
  mkdirSync(join(wt2, 'docs', '進行中'), { recursive: true });
  writeFileSync(join(root, 'docs', '進行中', 'linked.md'), '# 功能：跨工作區連結標題\n');
  writeFileSync(join(wt2, 'docs', '進行中', 'typo.md'), '# 功能：只是修錯字的規格\n');
  const crossEvents = [
    { ts: T(1), hook: 'UserPrompt', session: 's-cross', cwd: root, prompt: '要做什麼：寫規格' },
    { ts: T(2), event: 'spec_link', spec: 'docs/進行中/linked.md', by_session: 's-cross', cwd: root, main: root },
    { ts: T(3), hook: 'PostToolUse', tool: 'edit_file', session: 's-cross', cwd: wt2, file: join(wt2, 'docs', '進行中', 'typo.md') },
  ];
  eq('主資料夾 --spec 後切進 worktree 仍找得到連結規格，且不被 edit_file 修錯字干擾',
    sessionsOf(crossEvents, { mainRoot: root, stages: STAGES }).find((s) => s.id === 's-cross')?.title,
    '跨工作區連結標題');

  const noStagesReportEvents = [
    { ts: T(1), hook: 'UserPrompt', session: 's-nostg', cwd: wt2, prompt: '請幫我檢查這個功能' },
    { ts: T(2), hook: 'PostToolUse', tool: 'read_file', session: 's-nostg', cwd: wt2, skill: 'spec' },
    { ts: T(3), event: 'stage_report', stage: 'A', verdict: 'ok', note: 'docs/進行中/typo.md', by_session: 's-nostg', cwd: wt2 },
  ];
  eq('未傳 stages 時不寫死 \'A\' 認 stage_report（退回原人話）',
    sessionsOf(noStagesReportEvents, { mainRoot: root }).find((s) => s.id === 's-nostg')?.title,
    '請幫我檢查這個功能');

  // 6 層優先序完整比對
  const home6 = mkdtempSync(join(tmpdir(), 'pm-title-p6-'));
  writePbtxt(home6, 's-prio', 'title:"2-Antigravity標題"\n');
  const specArg = { links: [{ ts: T(1), spec: 'docs/進行中/linked.md', cwd: wt2 }], root: wt2, mainRoot: root };
  eq('層1 explicit > 層2 pbtxt', resolveSessionTitle({
    sessionId: 's-prio', explicitTitle: '1-顯式標題', home: home6, specInput: specArg, dispatchTitle: '4-派工標題',
    promptCandidates: [{ prompt: '5-人話標題' }],
  }), '1-顯式標題');
  eq('層2 pbtxt > 層3 spec', resolveSessionTitle({
    sessionId: 's-prio', home: home6, specInput: specArg, dispatchTitle: '4-派工標題',
    promptCandidates: [{ prompt: '5-人話標題' }],
  }), '2-Antigravity標題');
  eq('層3 spec > 層4 dispatch', resolveSessionTitle({
    sessionId: 's-no-pb', home: home6, specInput: specArg, dispatchTitle: '4-派工標題',
    promptCandidates: [{ prompt: '5-人話標題' }],
  }), '跨工作區連結標題');
  eq('層4 dispatch > 層5 prompt', resolveSessionTitle({
    sessionId: 's-no-pb', home: home6, dispatchTitle: '4-派工標題',
    promptCandidates: [{ prompt: '5-人話標題' }],
  }), '4-派工標題');
  eq('層5 去噪核心句', resolveSessionTitle({
    sessionId: 's-no-pb', home: home6,
    promptCandidates: [{ prompt: '要做什麼：改善標題萃取' }],
  }), '改善標題萃取');
  eq('層6 退回原第一句（純 /spec 無正文）', resolveSessionTitle({
    sessionId: 's-no-pb', home: home6,
    promptCandidates: [{ prompt: '/spec' }],
  }), '/spec');
  eq('全無有效人話 → null', resolveSessionTitle({ sessionId: 's-no-pb', home: home6, promptCandidates: [] }), null);

  rmSync(home6, { recursive: true, force: true });
  r.cleanup();
}

/* ════════════ 3. 去噪中英正反例與 P7 系統／外來包裝防護（AC-3 / P4 / P7） ════════════ */

section('AC-3：去噪正反例、語意分界截斷與 P7 外框拆解檢查順序', 'P4');
{
  // 正例：制式工地開場白
  eq('剝除「要做什麼：用 spec 技能撰寫「…」」取引號核心',
    extractCorePromptTitle('要做什麼：用 `spec` 技能撰寫「誠實任務板＋F 主任調度整合＋新版 Antigravity ROADMAP」一頁規格（本對話先做階段 0）'),
    '誠實任務板＋F 主任調度整合＋新版 Antigravity ROADMAP');
  eq('剝除「用 spec 技能撰寫一頁規格並等點頭：」並停於語意分界（引號外）',
    extractCorePromptTitle('用 spec 技能撰寫一頁規格並等點頭：改善儀表板與白板上的對話標題萃取邏輯，不再單純截斷第一句話（避免大量長得幾乎一樣），改為優先從 Antigravity 對話標題抓取'),
    '改善儀表板與白板上的對話標題萃取邏輯，不再單純截斷第一句話');
  eq('剝除「為 agy-pipeline 寫一頁規格並實作「…」」',
    extractCorePromptTitle('要做什麼：為 agy-pipeline 寫一頁規格並實作「舊規格與已知死法即時反查」，解決專案累積過多規格找不到決定'),
    '舊規格與已知死法即時反查');
  eq('剝除「為 agy-pipeline 寫一頁規格並新增…」保留動作',
    extractCorePromptTitle('要做什麼：為 agy-pipeline 寫一頁規格並新增第 8 支通用非關卡技能 `skills/retrospect/SKILL.md`'),
    '新增第 8 支通用非關卡技能 `skills/retrospect/SKILL.md`');
  eq('剝除主任交辦預設模板「請依照任務 T-17「…」」',
    extractCorePromptTitle('請依照任務 T-17「對話標題自動抓重點（不硬截第一句話）」（對應規格：smart-conversation-title）開始處理。'),
    '對話標題自動抓重點（不硬截第一句話）');
  eq('剝除斜線技能前綴 /agy-pipeline:spec',
    extractCorePromptTitle('/agy-pipeline:spec 改善對話標題萃取邏輯'),
    '改善對話標題萃取邏輯');
  eq('多行開頭「背景：」跳到「要做什麼：」行',
    extractCorePromptTitle('背景：使用者常看到一堆一樣的標題\n要做什麼：改用 Antigravity 標題優先'),
    '改用 Antigravity 標題優先');
  eq('英文樣板 Write a spec for:',
    extractCorePromptTitle('Write a spec for: Smart conversation title extraction in dashboard'),
    'Smart conversation title extraction in dashboard');
  eq('英文樣板 Use the spec skill to write a one-page spec:',
    extractCorePromptTitle('Use the spec skill to write a one-page spec: Smart conversation title'),
    'Smart conversation title');
  eq('英文樣板 Please start working on task T-17 "…"',
    extractCorePromptTitle('Please start working on task T-17 "Smart conversation title" (spec: smart-conversation-title).'),
    'Smart conversation title');
  eq('語意分界不早於 6 字元才截，過短時不提前截',
    extractCorePromptTitle('修（a），把整個標題萃取管線與快取機制重構並補齊隔離測試與雙語檢查與安全防護網全部完成並且確認無誤超過五十字元'),
    '修（a），把整個標題萃取管線與快取機制重構並補齊隔離測試與雙語檢查與安全防護網全部完成並且確認無誤超過五十字元'.slice(0, TITLE_CAP) + '…');
  eq('引號內的括號不觸發語意截斷',
    extractCorePromptTitle('用 spec 技能撰寫一頁規格：將「建議新增的對話（--suggest）」與「誠實任務板（tasks）」軟整併為單一入口——這是為了讓版面乾淨'),
    '將「建議新增的對話（--suggest）」與「誠實任務板（tasks）」軟整併為單一入口');

  // 反例（P4）：普通人話不可誤剝
  eq('普通人話原樣保留（1）', extractCorePromptTitle('請幫我做一個新按鈕'), '請幫我做一個新按鈕');
  eq('普通人話原樣保留（2）', extractCorePromptTitle('履歷轉換系統重構'), '履歷轉換系統重構');
  eq('普通問句含引號不誤剝引號外文字', extractCorePromptTitle('幫我看看這個「按鈕」為什麼不會動'), '幫我看看這個「按鈕」為什麼不會動');
  eq('復盤提示原樣保留（停於句號分界前）',
    extractCorePromptTitle('你是定期自動執行的工地復盤官（Weekly Site Retrospect）。'),
    '你是定期自動執行的工地復盤官（Weekly Site Retrospect）。');
  eq('純 /spec 去噪回 null（交由 rawPromptTitle 退回 /spec）', extractCorePromptTitle('/spec'), null);
  eq('rawPromptTitle 退回 /spec', rawPromptTitle('/spec'), '/spec');
  eq('多行單列任務標籤「要做什麼：\\n…」改取下一行',
    extractCorePromptTitle('要做什麼：\n改善對話標題萃取邏輯'),
    '改善對話標題萃取邏輯');
  eq('多行「背景：…\\n要做什麼：\\n用 spec 技能撰寫…」取下一行再去噪',
    extractCorePromptTitle('背景：標題太像\n要做什麼：\n用 spec 技能撰寫一頁規格：統一標題解析'),
    '統一標題解析');
  eq('單行無後續內容之「要做什麼：」回 null 並誠實退回原句', extractCorePromptTitle('要做什麼：'), null);
  eq('單行「要做什麼：」rawPromptTitle 誠實退回「要做什麼：」', rawPromptTitle('要做什麼：'), '要做什麼：');
}

section('AC-3 / P7：<USER_REQUEST> 拆框順序、截斷 Background 包裝與既有比對不受影響', 'P7');
{
  const p7Events = [
    // 預審 #4：殘留 <USER_REQUEST> 的真話可拆框，夾帶 <bash-input> 必被拒收
    { ts: T(1), hook: 'UserPrompt', session: 's-unwrap', cwd: '/p', prompt: '<USER_REQUEST>\n要做什麼：改善拆框後標題\n</USER_REQUEST>' },
    { ts: T(2), hook: 'UserPrompt', session: 's-bash', cwd: '/p', prompt: '<USER_REQUEST>\n<bash-input>ls</bash-input>\n</USER_REQUEST>' },
    { ts: T(3), hook: 'PostToolUse', tool: 'read_file', session: 's-bash', cwd: '/p' },
    // 預審 #5：截斷在 Task: 前的 Background 包裝絕不退回原文，且讓出給第二則真實人話
    { ts: T(4), hook: 'UserPrompt', session: 's-bg-cut', cwd: '/p', prompt: 'Background (from the session that started this one): 前一個對話交代了很多背景但超過兩百字還沒出現任務行…', prompt_wrap: 'task' },
    { ts: T(5), hook: 'UserPrompt', session: 's-bg-cut', cwd: '/p', prompt: '開始實作標題萃取' },
    // 只有截斷 Background 包裝沒有後續人話 → null
    { ts: T(6), hook: 'UserPrompt', session: 's-bg-only', cwd: '/p', prompt: 'Background (from the session that started this one): 只有背景沒有 Task' },
    { ts: T(7), hook: 'PostToolUse', tool: 'edit_file', session: 's-bg-only', cwd: '/p', file: '/p/a.js' },
    // 系統標籤與 ask_question 絕不成為標題
    { ts: T(8), hook: 'UserPrompt', session: 's-sys', cwd: '/p', prompt: '<task-notification>bg done</task-notification>' },
    { ts: T(9), hook: 'UserPrompt', session: 's-sys', cwd: '/p', prompt: '選項回覆', via: 'ask_question' },
    { ts: T(10), hook: 'PostToolUse', tool: 'read_file', session: 's-sys', cwd: '/p' },
  ];
  const sess = Object.fromEntries(sessionsOf(p7Events).map((s) => [s.id, s]));
  eq('預審 #4：殘留 <USER_REQUEST> 的人話拆框並去噪', sess['s-unwrap']?.title, '改善拆框後標題');
  eq('預審 #4：<USER_REQUEST><bash-input> 不成為標題', sess['s-bash']?.title, null);
  eq('預審 #5：截斷在 Task: 前的 Background 包裝略過並取下一則真正人話', sess['s-bg-cut']?.title, '開始實作標題萃取');
  eq('預審 #5：僅有截斷 Background 包裝時誠實為 null（不洩漏包裝頭）', sess['s-bg-only']?.title, null);
  eq('系統標籤與 ask_question 不成為標題', sess['s-sys']?.title, null);
  eq('unwrapTitlePrompt 對完整 Background+Task 取出 Task 正文',
    unwrapTitlePrompt('Background (from the session that started this one): 說明\n\nTask:\n請修這個問題', { promptWrap: 'task' }),
    '請修這個問題');
  // 確認 firstPromptsOf 保留原始第一句供建議卡 startMatch 使用
  const fp = firstPromptsOf([
    { ts: T(1), hook: 'UserPrompt', session: 's-fp', cwd: '/p', prompt: '要做什麼：用 spec 技能寫規格' },
  ]);
  eq('firstPromptsOf 保留原始第一句不破壞 startMatch', fp.get('s-fp')?.prompt, '要做什麼：用 spec 技能寫規格');
}

/* ════════════ 4. 全站單一真相來源與測試隔離（AC-4 / AC-5 / P2 / P8） ════════════ */

section('AC-4 / AC-5：儀表板、/api/status、白板、晨報、任務板、衝突與量表標題逐字一致', 'P2');
{
  clearTitleCache();
  const r = makeRepo({ files: { 'a.js': 'console.log(1)\n' } });
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: r.dir, encoding: 'utf8' }).trim();
  const wt = join(root, '..', `${basename(root)}-wt`);
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'feat-all', wt], { cwd: root });

  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-title-mon-'));
  const home = mkdtempSync(join(tmpdir(), 'pm-title-home-'));
  mkdirSync(join(monitorDir, 'logs'), { recursive: true });
  mkdirSync(join(monitorDir, 'checkpoints'), { recursive: true });
  copyFileSync(join(ROOT, 'stages.json'), join(monitorDir, 'stages.json'));
  mkdirSync(join(root, '.agents'), { recursive: true });
  mkdirSync(join(root, 'docs', '規劃中'), { recursive: true });
  writeFileSync(join(root, 'docs', '規劃中', 'demo-spec.md'), '# 功能：示範規格\n');
  writeFileSync(join(root, '.agents', 'pipeline-tasks.json'), JSON.stringify({
    tasks: [{ id: 'T-1', title: '統一標題測試任務', spec: 'demo-spec' }],
  }));
  writeFileSync(join(wt, 'a.js'), 'console.log(2)\n');
  writeFileSync(join(root, 'a.js'), 'console.log(3)\n');

  const proj = basename(root);
  const sid1 = 'sess-pb-sync';
  const sid2 = 'sess-prompt-sync';
  writePbtxt(home, sid1, 'title:"Antigravity 門牌同步標題"\n');
  const trDir = join(home, '.gemini', 'antigravity', 'brain', sid2, '.system_generated', 'logs');
  mkdirSync(trDir, { recursive: true });
  const trPath = join(trDir, 'transcript.jsonl');
  writeFileSync(trPath, JSON.stringify({
    step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', created_at: T(1),
    content: '<USER_REQUEST>\n要做什麼：用 `spec` 技能撰寫「去噪後的同步標題」一頁規格\n</USER_REQUEST>',
  }) + '\n');

  writeFileSync(join(monitorDir, 'logs', `${safeName(proj)}.jsonl`), [
    JSON.stringify({ ts: T(1), hook: 'UserPrompt', session: sid1, cwd: root, prompt: '要做什麼：舊開場白' }),
    JSON.stringify({ ts: T(2), hook: 'PostToolUse', tool: 'edit_file', session: sid1, cwd: root, file: join(root, 'a.js') }),
    JSON.stringify({ ts: T(3), hook: 'PostToolUse', tool: 'read_file', session: sid1, cwd: root, skill: 'spec' }),
    JSON.stringify({ ts: T(4), event: 'stage_report', stage: 'A', verdict: 'ok', note: 'docs/規劃中/demo-spec.md', by_session: sid1, cwd: root }),
    JSON.stringify({ ts: T(5), hook: 'PostToolUse', tool: 'edit_file', session: sid2, cwd: wt, file: join(wt, 'a.js'), transcript: trPath }),
    JSON.stringify({ ts: T(6), hook: 'UserPrompt', session: sid2, cwd: wt, prompt: '<unknown-msg>hi</unknown-msg>' }),
  ].join('\n') + '\n');

  const all = collectAll({ monitorDir, skillHome: home, home });
  const p = all.projects[0];
  const s1 = p.sessions.find((x) => x.id === sid1);
  const s2 = p.sessions.find((x) => x.id === sid2);
  eq('collectAll 對話 1 採 Antigravity 門牌標題', s1?.title, 'Antigravity 門牌同步標題');
  eq('collectAll 對話 2 採去噪核心標題', s2?.title, '去噪後的同步標題');

  const tb = todoBoard(all);
  const row1 = tb.projects[0].rows.find((x) => x.id === sid1);
  const row2 = tb.projects[0].rows.find((x) => x.id === sid2);
  eq('todoBoard 對話 1 標題一致', row1?.title, s1?.title);
  eq('todoBoard 對話 2 標題一致', row2?.title, s2?.title);

  const brief = briefReport(all, tb);
  const briefText = brief.lines.join('\n');
  check('briefReport 包含同步後標題（不含舊開場白）', briefText.includes('Antigravity 門牌同步標題') && !briefText.includes('舊開場白'), briefText);

  const taskT1 = deriveTaskBoard({ project: p, desk: tb.desk, events: [] }).tasks.find((t) => t.id === 'T-1');
  eq('誠實任務板 sessionTitle 與對話標題一致', taskT1?.sessionTitle, 'Antigravity 門牌同步標題');

  const conflicts = projectConflictsFor({
    monitorDir,
    ctx: { isGit: true, root, mainRoot: root, project: proj, branch: 'master', hasCommits: true },
    ev: { state: 'ok', events: [
      { ts: T(1), hook: 'UserPrompt', session: sid1, cwd: root, prompt: '要做什麼：舊開場白' },
      { ts: T(2), hook: 'PostToolUse', tool: 'edit_file', session: sid1, cwd: root, file: join(root, 'a.js') },
      { ts: T(4), hook: 'UserPrompt', session: sid2, cwd: wt, prompt: '要做什麼：用 `spec` 技能撰寫「去噪後的同步標題」一頁規格' },
      { ts: T(5), hook: 'PostToolUse', tool: 'edit_file', session: sid2, cwd: wt, file: join(wt, 'a.js'), transcript: trPath },
    ] },
    current: {
      health: { list: ['a.js'], files: 1, lines: 1 },
      base: { kind: 'head' },
      dirty: 1,
      dirtyFiles: ['a.js'],
    },
    home,
    stages: STAGES,
  });
  check('projectConflictsFor 使用同步後標題',
    conflicts.items.some((it) => it.text.includes('Antigravity 門牌同步標題') && it.text.includes('去噪後的同步標題')),
    JSON.stringify(conflicts));

  // resolveCliContext 多對話同工作區提示也使用同一套標題
  const ctxView = resolveCliContext({
    ctx: { root, mainRoot: root },
    events: [
      { ts: T(1), hook: 'UserPrompt', session: sid1, cwd: root, prompt: '要做什麼：舊開場白' },
      { ts: T(2), hook: 'PostToolUse', tool: 'edit_file', session: sid1, cwd: root, file: join(root, 'a.js') },
      { ts: T(7), hook: 'UserPrompt', session: 'sess-other', cwd: root, prompt: '要做什麼：另一個去噪標題' },
      { ts: T(8), hook: 'PostToolUse', tool: 'read_file', session: 'sess-other', cwd: root },
    ],
    sessionId: null,
    home,
    stages: STAGES,
  });
  check('resolveCliContext 提示採用新標題', ctxView.subjectNote?.includes('另一個去噪標題'), ctxView.subjectNote ?? '');

  // renderStages 多對話未知格式訊息採用同一套標題
  const logs = [];
  const origLog = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  try {
    renderStages(
      { root: wt, mainRoot: root, branch: 'feat-all' },
      {
        state: 'ok',
        events: [
          { ts: T(4), hook: 'UserPrompt', session: sid2, cwd: wt, prompt: '要做什麼：用 `spec` 技能撰寫「去噪後的同步標題」一頁規格' },
          { ts: T(5), hook: 'PostToolUse', tool: 'edit_file', session: sid2, cwd: wt, file: join(wt, 'a.js'), transcript: trPath },
          { ts: T(6), hook: 'UserPrompt', session: sid2, cwd: wt, prompt: '<unknown-a>1</unknown-a>' },
          { ts: T(7), hook: 'UserPrompt', session: 'sess-wt2', cwd: wt, prompt: '要做什麼：第二個工作區對話' },
          { ts: T(8), hook: 'UserPrompt', session: 'sess-wt2', cwd: wt, prompt: '<unknown-b>2</unknown-b>' },
        ],
      },
      { stages: STAGES, sawAnyEventHere: true, view: { roundStart: null, origin: null, stages: [] } },
      { home },
    );
  } finally {
    console.log = origLog;
  }
  const stagesOut = logs.join('\n');
  check('renderStages 多對話未知訊息帶出同步標題', stagesOut.includes('去噪後的同步標題') && stagesOut.includes('第二個工作區對話'), stagesOut);

  // 真實 createApp HTTP /api/status 回傳一致標題
  const srv = createApp({ monitorDir, statusShareMs: 0, home });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  const apiStatus = await new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path: '/api/status' }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.end();
  });
  srv.close();
  const apiProj = apiStatus.projects[0];
  eq('/api/status 對話 1 與 collectAll 一致', apiProj.sessions.find((x) => x.id === sid1)?.title, s1?.title);
  eq('/api/status 對話 2 與 collectAll 一致', apiProj.sessions.find((x) => x.id === sid2)?.title, s2?.title);
  eq('/api/status todo 與 todoBoard 一致', apiStatus.todo.projects[0].rows.find((x) => x.id === sid1)?.title, s1?.title);

  // P8：未傳 home 的 collectAll 不偷讀外部 home 的 .pbtxt（s1 退回連結規格「示範規格」；無規格時退回去噪標題）
  const allNoHome = collectAll({ monitorDir, skillHome: home });
  const s1NoHome = allNoHome.projects[0].sessions.find((x) => x.id === sid1);
  eq('collectAll 未傳 home 時不讀取 .pbtxt，誠實退回下一層連結規格標題（P8）', s1NoHome?.title, '示範規格');
  writePbtxt(home, sid2, 'title:"不該被偷讀的pbtxt標題"\n');
  const s2NoHome = collectAll({ monitorDir, skillHome: home }).projects[0].sessions.find((x) => x.id === sid2);
  eq('collectAll 未傳 home 時不偷讀 .pbtxt，無規格對話退回去噪標題（P8）', s2NoHome?.title, '去噪後的同步標題');

  execFileSync('git', ['worktree', 'remove', '--force', wt], { cwd: root });
  rmSync(home, { recursive: true, force: true });
  rmSync(monitorDir, { recursive: true, force: true });
  r.cleanup();
}

process.exit(summary());
