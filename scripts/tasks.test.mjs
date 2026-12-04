#!/usr/bin/env node
/**
 * tasks.test.mjs —— 誠實任務板測試（規格：honest-task-board-director-dispatch AC-1、AC-2、AC-6）
 *
 * 釘住會安靜說謊的地方：
 *   - 五態任務設定檔（no-main / unset / unreadable / broken / ok）與空陣列（P5）
 *   - 循環相依、無效 spec 路徑、重複 ID、忽略手寫 status/percent（P2）
 *   - 6 欄狀態 + unknown 推導（認 main/master、worktree 未併不歸檔、已結案且 gone 不阻擋、在線 dirty===null 標 unknown、活 worktree 優先於主線舊規劃中、提前動工警示、ls-tree 失敗）（P5/P6/P8/P10/P11）
 *   - --tasks CLI 與 collectAll 單一真相來源一致性與 ZH/EN 雙語（P2）
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { check, eq, makeRepo, section, summary } from './_harness.mjs';
import { CJK } from './_zhscan.mjs';
import { collectAll } from '../lib/collect.mjs';
import { safeName } from '../lib/events.mjs';
import { withLang } from '../lib/lang.mjs';
import { deriveTaskBoard, entryModeOf, formatTasksLines, isSuppressedNoMain, normSpecSlug, readTasksConfig } from '../lib/tasks.mjs';
import { todoBoard } from '../lib/todo.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = JSON.parse(readFileSync(join(ROOT, 'plugin.json'), 'utf8')).name;
const git = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();

function writeFile(dir, rel, content) {
  const full = join(dir, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

section('AC-1：五態任務設定檔、spec slug 正規化、循環相依與手寫假狀態忽略', 'P5');
{
  const nm = readTasksConfig(null);
  eq('找不到主資料夾 → no-main（不折成 unset）', nm.state, 'no-main');

  const r = makeRepo({ files: { 'README.md': 'hi\n' } });
  const root = git(r.dir, 'rev-parse', '--show-toplevel');
  eq('未建立任務檔 → unset', readTasksConfig(root).state, 'unset');

  // 權限不可讀（unreadable）：於非 root 帳號驗證 EACCES
  if (typeof process.getuid === 'function' && process.getuid() !== 0) {
    writeFile(root, '.agents/pipeline-tasks.json', JSON.stringify({ tasks: [] }));
    chmodSync(join(root, '.agents', 'pipeline-tasks.json'), 0o000);
    const un = readTasksConfig(root);
    eq('無權限讀任務檔 → unreadable（不折成 unset）', un.state, 'unreadable');
    chmodSync(join(root, '.agents', 'pipeline-tasks.json'), 0o600);
  }

  // 壞 JSON / 循環 / 非法 spec / 重複 ID
  writeFile(root, '.agents/pipeline-tasks.json', '{bad');
  eq('壞 JSON → broken', readTasksConfig(root).state, 'broken');

  writeFile(root, '.agents/pipeline-tasks.json', JSON.stringify({
    tasks: [
      { id: 'T1', title: '一', spec: 'docs/規劃中/a.md', dependsOn: ['T2'] },
      { id: 'T2', title: '二', dependsOn: ['T1'] },
    ],
  }));
  const brk = readTasksConfig(root);
  check('非法 spec 路徑＋循環相依 → broken 且逐條列錯', brk.state === 'broken' && brk.errors.some((e) => /slug/.test(e)) && brk.errors.some((e) => /循環/.test(e)), JSON.stringify(brk));

  eq('normSpecSlug 剝除 .md 尾碼', normSpecSlug('my-spec.md'), 'my-spec');
  eq('normSpecSlug 拒收路徑與 ..', normSpecSlug('../secret.md'), null);

  // 空陣列與手寫 status/percent 忽略
  writeFile(root, '.agents/pipeline-tasks.json', JSON.stringify({ status: 'done', tasks: [] }));
  const emptyTb = deriveTaskBoard({ project: { name: 'p', mainRoot: root, cards: [], sessions: [] }, desk: {}, events: [] });
  eq('tasks 空陣列 → empty', emptyTb.state, 'empty');
  eq('empty 任務板 entryMode → task-board', emptyTb.entryMode, 'task-board');
  eq('手寫 status 標註忽略', emptyTb.ignoredManualFields, true);

  // entryModeOf 六態對齊 R1（異常不折成 fallback）
  eq('entryModeOf(ok) === task-board', entryModeOf('ok'), 'task-board');
  eq('entryModeOf(empty) === task-board', entryModeOf('empty'), 'task-board');
  eq('entryModeOf(unset) === fallback', entryModeOf('unset'), 'fallback');
  eq('entryModeOf(broken) === unknown', entryModeOf('broken'), 'unknown');
  eq('entryModeOf(unreadable) === unknown', entryModeOf('unreadable'), 'unknown');
  eq('entryModeOf(no-main) === unknown', entryModeOf('no-main'), 'unknown');

  // 單一任務時英文 --tasks 輸出單數 1 task total:（預審 #1）
  writeFile(root, '.agents/pipeline-tasks.json', JSON.stringify({ tasks: [{ id: 'T1', title: 'Only one' }] }));
  const oneTb = deriveTaskBoard({ project: { name: 'p', mainRoot: root, cards: [], sessions: [] }, desk: {}, events: [] });
  const oneEn = withLang('en', () => formatTasksLines(oneTb, { displayName: 'demo' }).join('\n'));
  check('英文單一任務印出 1 task total:（預審 #1）', oneEn.includes('1 task total:'), oneEn);

  // 相容 .claude/pipeline-tasks.json fallback
  rmSync(join(root, '.agents', 'pipeline-tasks.json'));
  writeFile(root, '.claude/pipeline-tasks.json', JSON.stringify({
    tasks: [{ id: 'T1', title: '第一張', spec: 'first.md', status: 'done', percent: 100 }],
  }));
  const fb = readTasksConfig(root);
  check('無 .agents 時退回讀取 .claude/pipeline-tasks.json 並忽略手寫 status', fb.state === 'ok' && fb.tasks[0].spec === 'first' && fb.ignoredManualFields === true, JSON.stringify(fb));

  r.cleanup();
}

section('AC-1/AC-2：6 欄與 unknown 推導（主線 master、worktree 優先、已結案且 gone 不擋歸檔、提前動工警示、ls-tree 失敗）', 'P6');
{
  const now = Date.now();
  const T = (m) => new Date(now - m * 60_000).toISOString();
  const r = makeRepo({ at: T(120), files: {
    '.agents/pipeline-stages.json': JSON.stringify({ tiers: { code: ['a.js'], danger: [] } }),
    '.agents/pipeline-tasks.json': JSON.stringify({
      tasks: [
        { id: 'T-DONE', title: '已歸檔任務', spec: 'done-spec.md' },
        { id: 'T-CLEANED', title: '已歸檔且清理 worktree', spec: 'cleaned-spec' },
        { id: 'T-DIRTY', title: '主線已歸檔但 worktree 未併', spec: 'dirty-spec' },
        { id: 'T-INPROG', title: '活 worktree 優先於主線規劃中', spec: 'live-spec' },
        { id: 'T-EARLY', title: '前置未歸檔卻提前動工', spec: 'early-spec', dependsOn: ['T-DIRTY'] },
        { id: 'T-LOCKED', title: '等待前置解鎖', dependsOn: ['T-DIRTY'] },
        { id: 'T-READY', title: '已解鎖可開工', dependsOn: ['T-DONE', 'T-CLEANED'], prompt: 'Run T-READY now' },
        { id: 'T-WAIT', title: '規格等點頭', spec: 'wait-spec' },
        { id: 'T-WRAP', title: '只剩收尾', spec: 'wrap-spec' },
      ],
    }),
    'docs/升級摘要/done-spec.md': '# done\n',
    'docs/升級摘要/cleaned-spec.md': '# cleaned\n',
    'docs/升級摘要/dirty-spec.md': '# dirty\n',
    'docs/規劃中/live-spec.md': '# live planned on main\n',
    'docs/規劃中/wait-spec.md': '# wait\n',
    'docs/進行中/wrap-spec.md': '# wrap\n',
  } });
  const mainRoot = git(r.dir, 'rev-parse', '--show-toplevel');
  const wtBox = mkdtempSync(join(tmpdir(), 'pm-task-wt-'));
  const wtDirty = join(wtBox, 'wt-dirty');
  const wtLive = join(wtBox, 'wt-live');
  const wtEarly = join(wtBox, 'wt-early');
  const wtWrap = join(wtBox, 'wt-wrap');
  git(mainRoot, 'worktree', 'add', '-q', '-b', 'feat-dirty', wtDirty);
  git(mainRoot, 'worktree', 'add', '-q', '-b', 'feat-live', wtLive);
  git(mainRoot, 'worktree', 'add', '-q', '-b', 'feat-early', wtEarly);
  git(mainRoot, 'worktree', 'add', '-q', '-b', 'feat-wrap', wtWrap);

  const baseHead = git(mainRoot, 'rev-parse', '--short', 'HEAD');
  writeFile(wtDirty, 'src.txt', 'uncommitted\n');
  writeFile(wtLive, 'docs/進行中/live-spec.md', '# live doing\n');
  writeFile(wtLive, 'a.js', 'console.log(1);\n');
  git(wtLive, 'add', '-A');
  git(wtLive, 'commit', '-qm', 'wip live');
  writeFile(wtEarly, 'docs/進行中/early-spec.md', '# early doing\n');
  writeFile(wtWrap, 'a.js', 'console.log("wrap");\n');
  const tWrapEdit = new Date(Date.parse(T(20)));
  utimesSync(join(wtWrap, 'a.js'), tWrapEdit, tWrapEdit);
  execFileSync('git', ['add', '-A'], { cwd: wtWrap, stdio: 'ignore' });
  execFileSync('git', ['commit', '-qm', 'wrap ready'], { cwd: wtWrap, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: T(20), GIT_COMMITTER_DATE: T(20) } });

  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-task-mon-'));
  mkdirSync(join(monitorDir, 'logs')); mkdirSync(join(monitorDir, 'checkpoints'));
  copyFileSync(join(ROOT, 'stages.json'), join(monitorDir, 'stages.json'));
  const log = join(monitorDir, 'logs', `${safeName(basename(mainRoot))}.jsonl`);
  writeFileSync(log, [
    // cleaned-spec: 已結案且舊 worktree 已不存在 (gone)
    { ts: T(90), hook: 'UserPrompt', session: 's-cleaned', cwd: join(wtBox, 'gone-wt'), prompt: 'do cleaned' },
    { ts: T(85), hook: 'PostToolUse', session: 's-cleaned', tool: 'read_file', skill: `${PLUGIN}:spec`, cwd: join(wtBox, 'gone-wt') },
    { ts: T(80), event: 'stage_report', stage: 'A', verdict: 'ok', note: 'docs/升級摘要/cleaned-spec.md', by_session: 's-cleaned', cwd: join(wtBox, 'gone-wt'), source: 'ai' },
    { ts: T(75), event: 'session_closed', session: 's-cleaned', cwd: join(wtBox, 'gone-wt'), source: 'human' },
    // dirty-spec: 在 wtDirty 上尚未存檔
    { ts: T(60), hook: 'UserPrompt', session: 's-dirty', cwd: wtDirty, prompt: 'do dirty' },
    { ts: T(55), event: 'spec_link', spec: 'docs/升級摘要/dirty-spec.md', by_session: 's-dirty', cwd: wtDirty, source: 'ai' },
    // live-spec: 在 wtLive 進入施工（改了 a.js 需 D 尚未跑 D）
    { ts: T(50), hook: 'UserPrompt', session: 's-live', cwd: wtLive, prompt: 'do live' },
    { ts: T(45), event: 'spec_link', spec: 'docs/進行中/live-spec.md', by_session: 's-live', cwd: wtLive, source: 'ai' },
    { ts: T(42), hook: 'PostToolUse', session: 's-live', tool: 'write_file', file: join(wtLive, 'a.js'), cwd: wtLive },
    // early-spec: 前置沒歸檔卻已提前開工
    { ts: T(40), hook: 'UserPrompt', session: 's-early', cwd: wtEarly, prompt: 'do early' },
    // wrap-spec: 已寫完程式且過 D，只剩併與蓋章收尾
    { ts: T(30), hook: 'UserPrompt', session: 's-wrap', cwd: wtWrap, head: baseHead, prompt: 'do wrap' },
    { ts: T(25), event: 'spec_link', spec: 'docs/進行中/wrap-spec.md', by_session: 's-wrap', cwd: wtWrap, source: 'ai' },
    { ts: T(20), hook: 'PostToolUse', session: 's-wrap', tool: 'write_file', file: join(wtWrap, 'a.js'), cwd: wtWrap },
    { ts: T(15), hook: 'PostToolUse', session: 's-wrap', tool: 'read_file', skill: `${PLUGIN}:chaos-check`, cwd: wtWrap },
    { ts: T(12), event: 'stage_report', stage: 'D', verdict: 'ok', note: '沒對到已知死法', by_session: 's-wrap', cwd: wtWrap, source: 'ai' },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n');

  const all = collectAll({ monitorDir });
  const p = all.projects[0];
  eq('collectAll 附帶 taskBoardSupport', all.taskBoardSupport, true);
  eq('collectAll 附帶 taskEntryMergeSupport', all.taskEntryMergeSupport, true);
  eq('collectAll 附帶 taskUnlistedSupport', all.taskUnlistedSupport, true);
  const byId = Object.fromEntries(p.taskBoard.tasks.map((t) => [t.id, t]));
  eq('T-DONE 在 master 主線已歸檔 → archived', byId['T-DONE'].column, 'archived');
  eq('T-CLEANED 已結案且 worktree gone 不阻擋 → archived', byId['T-CLEANED'].column, 'archived');
  eq('T-DIRTY 雖主線有檔但工作區未存 → 不算歸檔', byId['T-DIRTY'].column === 'archived', false);
  eq('T-INPROG 活 worktree 優先於主線舊規劃中 → in-progress', byId['T-INPROG'].column, 'in-progress');
  check('T-EARLY 前置未歸檔卻提前動工 → 留 in-progress 並掛警告', byId['T-EARLY'].column === 'in-progress' && byId['T-EARLY'].warnings.some((w) => w.includes('T-DIRTY')), JSON.stringify(byId['T-EARLY']));
  eq('T-LOCKED 前置未歸檔且未動工 → blocked', byId['T-LOCKED'].column, 'blocked');
  eq('T-READY 前置皆已歸檔 → ready', byId['T-READY'].column, 'ready');
  eq('T-WAIT 僅規劃中有規格 → spec-waiting', byId['T-WAIT'].column, 'spec-waiting');
  eq('T-WRAP 有未蓋章 → wrap-up', byId['T-WRAP'].column, 'wrap-up');
  check('可開工任務（ready）提供複製開工交辦與文案',
    byId['T-READY'].canCopy === true && byId['T-READY'].copyPrompt === 'Run T-READY now' && byId['T-READY'].copyLabel === '複製開工交辦',
    JSON.stringify(byId['T-READY']));
  for (const id of ['T-LOCKED', 'T-WAIT', 'T-INPROG', 'T-WRAP', 'T-DONE', 'T-CLEANED']) {
    check(`非可開工任務 ${id}（${byId[id].column}）不提供複製交辦與殘留字串`,
      byId[id].canCopy === false && byId[id].copyPrompt === null && byId[id].copyLabel === null,
      JSON.stringify(byId[id]));
  }

  // CLI --tasks 在不同步的 worktree 跑：共用推導且提示不同步（P2）
  writeFile(wtLive, '.agents/pipeline-tasks.json', JSON.stringify({ tasks: [] }));
  const cliOut = execFileSync('node', [join(ROOT, 'status.mjs'), '--tasks'], {
    cwd: wtLive,
    encoding: 'utf8',
    env: { ...process.env, AGY_PIPELINE_HOME: monitorDir, AGY_PIPELINE_LOG_DIR: join(monitorDir, 'logs') },
  });
  check('--tasks 在 worktree 任務檔不同步時誠實提醒以主資料夾為準', /不同步/.test(cliOut) && cliOut.includes('T-READY') && !cliOut.includes('%'), cliOut);

  // 英文輸出零中文與禁語（扣除測試資料自帶的中文標題／對話名）
  let enText = withLang('en', () => formatTasksLines(collectAll({ monitorDir }).projects[0].taskBoard, { displayName: 'demo' }).join('\n'));
  for (const dataTitle of p.taskBoard.tasks.map((t) => t.title)) enText = enText.split(dataTitle).join('');
  check('--tasks 英文輸出無中文與禁語', !CJK.test(enText) && !/\bpassed\b|\ball clear\b|\bverified\b/i.test(enText), enText);

  try { git(mainRoot, 'worktree', 'remove', '--force', wtDirty); } catch { /* ok */ }
  try { git(mainRoot, 'worktree', 'remove', '--force', wtLive); } catch { /* ok */ }
  try { git(mainRoot, 'worktree', 'remove', '--force', wtEarly); } catch { /* ok */ }
  try { git(mainRoot, 'worktree', 'remove', '--force', wtWrap); } catch { /* ok */ }
  rmSync(wtBox, { recursive: true, force: true });
  rmSync(monitorDir, { recursive: true, force: true });
  r.cleanup();
}

section('R1/P5：零 commit 新專案主線不可知 → 依賴主線任務標 unknown、無規格任務照常可開工', 'P5');
{
  const dir = mkdtempSync(join(tmpdir(), 'pm-task-nocommit-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  writeFile(dir, '.agents/pipeline-tasks.json', JSON.stringify({
    tasks: [
      { id: 'T1', title: '依賴規格', spec: 's1' },
      { id: 'T2', title: '無規格直接開工' },
    ],
  }));
  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-task-nocommit-mon-'));
  mkdirSync(join(monitorDir, 'logs'));
  const cliOut = execFileSync('node', [join(ROOT, 'status.mjs'), '--tasks'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, AGY_PIPELINE_HOME: monitorDir, AGY_PIPELINE_LOG_DIR: join(monitorDir, 'logs') },
  });
  check('零 commit 專案 --tasks 照常可執行，有 spec 者標問不到、無 spec 者標可開工', cliOut.includes('問不到／待釐清') && cliOut.includes('可開工'), cliOut);

  // unknown（問不到）不給複製按鈕；無自訂 prompt 的 ready 任務產生預設模板（中文／英文）
  const tbZh = withLang('zh', () => deriveTaskBoard({ project: { name: 'nocommit', displayName: 'nocommit', mainRoot: dir, cards: [], sessions: [] }, events: [] }));
  const tbEn = withLang('en', () => deriveTaskBoard({ project: { name: 'nocommit', displayName: 'nocommit', mainRoot: dir, cards: [], sessions: [] }, events: [] }));
  const t1Zh = tbZh.tasks.find((x) => x.id === 'T1');
  const t2Zh = tbZh.tasks.find((x) => x.id === 'T2');
  const t1En = tbEn.tasks.find((x) => x.id === 'T1');
  const t2En = tbEn.tasks.find((x) => x.id === 'T2');
  check('unknown 任務（T1）中英文皆不給複製交辦與殘留字串',
    t1Zh?.column === 'unknown' && t1Zh.canCopy === false && t1Zh.copyPrompt === null && t1Zh.copyLabel === null
    && t1En?.column === 'unknown' && t1En.canCopy === false && t1En.copyPrompt === null && t1En.copyLabel === null,
    JSON.stringify({ t1Zh, t1En }));
  check('ready 任務（T2）無自訂 prompt 時中英文產生預設模板與對應按鈕文案',
    t2Zh?.column === 'ready' && t2Zh.canCopy === true && typeof t2Zh.copyPrompt === 'string' && t2Zh.copyPrompt.includes('T2') && t2Zh.copyLabel === '複製開工交辦'
    && t2En?.column === 'ready' && t2En.canCopy === true && typeof t2En.copyPrompt === 'string' && t2En.copyPrompt.includes('T2') && t2En.copyLabel === 'Copy handoff prompt',
    JSON.stringify({ t2Zh, t2En }));

  // D1 迴歸：無 hook 派工對話（task_dispatched）按結案（session_closed）後不再永遠卡在 in-progress（P2/P6）
  const tOpen = new Date(Date.now() - 600_000).toISOString();
  const tClose = new Date(Date.now() - 300_000).toISOString();
  const tbOpen = deriveTaskBoard({
    project: { name: 'nocommit', displayName: 'nocommit', mainRoot: dir, cards: [], sessions: [] },
    events: [{ ts: tOpen, event: 'task_dispatched', taskId: 'T2', conversationId: 'conv-zero-1', title: '[T2] 無規格直接開工', cwd: dir }],
  });
  const tbClosed = deriveTaskBoard({
    project: { name: 'nocommit', displayName: 'nocommit', mainRoot: dir, cards: [], sessions: [] },
    events: [
      { ts: tOpen, event: 'task_dispatched', taskId: 'T2', conversationId: 'conv-zero-1', title: '[T2] 無規格直接開工', cwd: dir },
      { ts: tClose, event: 'session_closed', session: 'conv-zero-1', cwd: dir, source: 'human' },
    ],
  });
  check('無 hook 派工對話未結案時為 in-progress、結案後回到 ready（P2/P6 迴歸）',
    tbOpen.tasks.find((x) => x.id === 'T2')?.column === 'in-progress'
    && tbClosed.tasks.find((x) => x.id === 'T2')?.column === 'ready',
    JSON.stringify({ open: tbOpen.tasks.find((x) => x.id === 'T2')?.column, closed: tbClosed.tasks.find((x) => x.id === 'T2')?.column }));

  rmSync(dir, { recursive: true, force: true });
  rmSync(monitorDir, { recursive: true, force: true });
}

section('D1 回歸（P2/P5/P8）：isSuppressedNoMain 僅抑制已結案刪檔與 90 天清空空檔之 no-main，不吞任何真異常或未結案對話', 'P5');
{
  const closed = [{ id: 's1', closedAt: '2026-11-01T00:00:00Z' }];
  const active = [{ id: 's2', closedAt: null }];
  eq('已結案且無活卡的 no-main 專案 → true', isSuppressedNoMain({
    taskBoard: { state: 'no-main' },
    cards: [{ path: '/w/gone', gone: true }],
    sessions: closed,
  }), true);
  eq('90 天清空空檔（emptyLine 且未退出）之 no-main → true', isSuppressedNoMain({
    taskBoard: { state: 'no-main' },
    emptyLine: '90 天內沒有任何對話紀錄',
    optedOut: null,
    cards: [],
    sessions: [],
  }), true);
  eq('已退出記錄即使帶 emptyLine 也不靠 emptyLine 抑制 → false', isSuppressedNoMain({
    taskBoard: { state: 'no-main' },
    emptyLine: 'x',
    optedOut: { at: '2026-11-01T00:00:00Z' },
    cards: [],
    sessions: [],
  }), false);
  eq('no-main 但仍有活工作區卡 → false', isSuppressedNoMain({
    taskBoard: { state: 'no-main' },
    cards: [{ path: '/w/live', gone: false, notGit: false }],
    sessions: closed,
  }), false);
  eq('no-main 且仍有未結案對話 → false', isSuppressedNoMain({
    taskBoard: { state: 'no-main' },
    cards: [{ path: '/w/gone', gone: true }],
    sessions: active,
  }), false);
  eq('no-main 且 emptyLine 為空、無對話也無卡 → false', isSuppressedNoMain({
    taskBoard: { state: 'no-main' },
    emptyLine: null,
    cards: [],
    sessions: [],
  }), false);
  for (const st of ['broken', 'unreadable', 'ok', 'empty', 'unset']) {
    eq(`非 no-main 狀態（${st}）一律不抑制 → false`, isSuppressedNoMain({
      taskBoard: { state: st },
      emptyLine: '90 天內沒有任何對話紀錄',
      cards: [{ path: '/w/gone', gone: true }],
      sessions: closed,
    }), false);
  }
}

section('honest-running-state AC-2：四個瞬間（寫規格中／預審未完／執行中／等子 agent → in-progress；停下後才進 spec-waiting；問不到照階段推導）與雙語', 'P10');
{
  const r = makeRepo({ files: { 'README.md': 'hi\n' } });
  const root = git(r.dir, 'rev-parse', '--show-toplevel');
  writeFile(root, '.agents/pipeline-tasks.json', JSON.stringify({
    tasks: [
      { id: 'T1', title: '開發中任務', spec: 'run-spec' },
      { id: 'T2', title: '未建規格剛開工', prompt: '請檢查這個專案的設定' },
    ],
  }));
  writeFile(root, 'docs/規劃中/run-spec.md', '# 功能：測試\n\n分級：預測至少 T2\n\n## 驗收條件\n**AC-1　第一條**\n');
  const card = {
    path: root, gone: false, notGit: false, dirty: 0,
    ladder: { onMain: true, steps: [{ id: 'commit', state: 'done', text: '都存好了' }, { id: 'merge', state: 'none', text: '' }, { id: 'push', state: 'none', text: '' }] },
    checkpoint: { commit: 'abc' }, checkpointRelation: { state: 'ok', commitsAfter: 0 },
    health: { files: 0, list: [] }, base: { kind: 'checkpoint' },
  };
  const tierT2 = { state: 'ok', levels: { danger: { id: 'T2' } }, lines: { reqs: [] }, staleNotes: [] };
  const clT2 = { parsed: true, total: 1, checked: 0, unmarked: 1, pending: 0, predictedTier: 'T2', file: join(root, 'docs/規劃中/run-spec.md') };

  const deriveWith = (sess) => {
    const p = { name: 'p', displayName: 'p', mainRoot: root, cards: [card], sessions: [sess], suggestions: [], incomingSuggestions: [] };
    const b = todoBoard({ projects: [p] });
    return { board: b, tb: deriveTaskBoard({ project: p, desk: b.desk, events: [] }) };
  };

  // 瞬間 A1：正在寫規格（specOpen）→ in-progress（不進 spec-waiting）
  const sSpecOpen = {
    id: 's1', title: '寫規格中', cwd: root, lastTs: '2026-12-01T01:00:00Z', lastSaidAt: '2026-12-01T00:59:00Z',
    closedAt: null, movedOn: null, card, tier: tierT2, activity: { state: 'running', pendingSubagents: 0 },
    stages: [
      { id: 'A', name: '寫規格', skill: 'spec', state: 'current', ranAt: '2026-12-01T00:59:30Z', doneAt: null, doneBy: null, checklist: clT2 },
      { id: 'B', name: '寫程式', type: 'main-conversation', state: 'main' },
    ],
  };
  const resA1 = deriveWith(sSpecOpen);
  eq('瞬間 A（寫規格中）→ in-progress', resA1.tb.tasks[0].column, 'in-progress');

  // 瞬間 A2：剛記完 --report A ok 與 --precheck found，但還在等待子 agent → in-progress 且不亮 hold 紅點
  const sWaitSub = {
    ...sSpecOpen,
    activity: { state: 'waiting-subagent', pendingSubagents: 1 },
    stages: [
      { id: 'A', name: '寫規格', skill: 'spec', state: 'done', ranAt: '2026-12-01T00:59:30Z', doneBy: 'ai', doneAt: '2026-12-01T01:00:00Z', checklist: clT2, precheck: { state: 'found', head: '找到 1 條', note: '找到 1 條' } },
      { id: 'B', name: '寫程式', type: 'main-conversation', state: 'main' },
    ],
  };
  const resA2 = deriveWith(sWaitSub);
  eq('瞬間 A（waiting-subagent 且 precheck found）→ in-progress', resA2.tb.tasks[0].column, 'in-progress');
  check('瞬間 A（waiting-subagent）理由明寫等待子 agent', resA2.tb.tasks[0].reason.includes('等待子 agent 回報'), resA2.tb.tasks[0].reason);
  check('瞬間 A（waiting-subagent）白板不亮 hold 紅點', !resA2.board.desk.s1.items.some((i) => i.hold), JSON.stringify(resA2.board.desk.s1.items));

  // 瞬間 A3：剛開工還沒讀 /spec、專案設為不分級（off）且無改動，活動為 running → 不被 wrapHit 吸進 wrap-up，進 in-progress（預審 #3）
  const sEarlyOff = {
    id: 's2', title: '剛開始檢查', cwd: root, lastTs: '2026-12-01T01:00:00Z', lastSaidAt: '2026-12-01T00:59:00Z',
    closedAt: null, movedOn: null, card, tier: { state: 'off', lines: { reqs: [] }, staleNotes: [] },
    activity: { state: 'running', pendingSubagents: 0 },
    stages: [{ id: 'A', name: '寫規格', skill: 'spec', state: 'none' }, { id: 'B', name: '寫程式', type: 'main-conversation', state: 'main' }],
  };
  const pEarly = { name: 'p', displayName: 'p', mainRoot: root, cards: [card], sessions: [sEarlyOff], suggestions: [], incomingSuggestions: [] };
  const bEarly = todoBoard({ projects: [pEarly] });
  const tbEarly = deriveTaskBoard({
    project: pEarly, desk: bEarly.desk,
    events: [{ ts: '2026-12-01T00:59:00Z', hook: 'UserPrompt', session: 's2', cwd: root, prompt: '請檢查這個專案的設定' }],
  });
  eq('瞬間 A（未讀 /spec 且 off 無改動，activity running）→ in-progress（絕不進 wrap-up）', tbEarly.tasks[1].column, 'in-progress');
  eq('瞬間 A（running）clear 為 null', bEarly.desk.s2.clear, null);

  // 瞬間 B：--report A ok 已記但 T2 預審仍 none 或 no-report（即使 activity idle）→ in-progress
  const sPreNone = {
    ...sSpecOpen,
    activity: { state: 'idle', pendingSubagents: 0 },
    stages: [
      { id: 'A', name: '寫規格', skill: 'spec', state: 'done', ranAt: '2026-12-01T00:59:30Z', doneBy: 'ai', doneAt: '2026-12-01T01:00:00Z', checklist: clT2, precheck: { state: 'none' } },
      { id: 'B', name: '寫程式', type: 'main-conversation', state: 'main' },
    ],
  };
  const resB1 = deriveWith(sPreNone);
  eq('瞬間 B（T2 規格剛寫好但預審仍 none）→ in-progress', resB1.tb.tasks[0].column, 'in-progress');
  check('瞬間 B 理由明寫預審尚未完成且不含「或預審中」', resB1.tb.tasks[0].reason.includes('規格預審尚未完成') && !resB1.tb.tasks[0].reason.includes('或預審中'), resB1.tb.tasks[0].reason);

  // 瞬間 C：T2 預審已記 ok 且 activity idle → 這時才進 spec-waiting
  const sIdleReady = {
    ...sSpecOpen,
    activity: { state: 'idle', pendingSubagents: 0 },
    stages: [
      { id: 'A', name: '寫規格', skill: 'spec', state: 'done', ranAt: '2026-12-01T00:59:30Z', doneBy: 'ai', doneAt: '2026-12-01T01:00:00Z', checklist: clT2, precheck: { state: 'ok', reportedAt: '2026-12-01T01:02:00Z' } },
      { id: 'B', name: '寫程式', type: 'main-conversation', state: 'main' },
    ],
  };
  const resC = deriveWith(sIdleReady);
  eq('瞬間 C（預審完成且 idle）→ spec-waiting', resC.tb.tasks[0].column, 'spec-waiting');
  eq('瞬間 C 統一文案（無「或預審中」）', resC.tb.tasks[0].reason, '規格寫好了，等你點頭開工');

  // 瞬間 D：轉錄檔問不到（unknown）但預審已完 → 誠實照階段判 spec-waiting，不瞎猜執行中
  const resD = deriveWith({ ...sIdleReady, activity: { state: 'unknown', pendingSubagents: 0 } });
  eq('瞬間 D（activity unknown 且預審已完）→ spec-waiting（不編造執行中）', resD.tb.tasks[0].column, 'spec-waiting');

  // 英文版（--lang en）零中文殘留且不含紅線禁詞
  withLang('en', () => {
    const en1 = deriveWith(sWaitSub).tb.tasks[0].reason;
    const en2 = deriveWith(sPreNone).tb.tasks[0].reason;
    const en3 = deriveWith(sIdleReady).tb.tasks[0].reason;
    check('英文理由零中文且不含禁詞', ![en1, en2, en3].some((x) => CJK.test(x) || /\b(?:passed|all clear|no problems|safe|verified)\b/i.test(x)), JSON.stringify({ en1, en2, en3 }));
  });

  r.cleanup();
}

section('task-board-unlisted-active-sessions：未入表活對話同步收錄、補表去重、empty 不早退、已結案邊界與中英雙語', 'P2');
{
  const r = makeRepo({
    files: {
      '.agents/pipeline-stages.json': JSON.stringify({ tiers: { code: ['a.js'], danger: [] } }),
      '.agents/pipeline-tasks.json': JSON.stringify({
        tasks: [
          { id: 'T-DONE', title: '表內已歸檔任務', spec: 'done-spec' },
        ],
      }),
      'docs/升級摘要/done-spec.md': '# done\n',
      'docs/規劃中/wait-unlisted.md': '# wait unlisted\n\n## 驗收條件\n**AC-1　一條**\n',
    },
  });
  const root = git(r.dir, 'rev-parse', '--show-toplevel');
  const card = {
    path: root, gone: false, notGit: false, dirty: 0,
    ladder: { onMain: true, steps: [{ id: 'commit', state: 'done', text: '都存好了' }, { id: 'merge', state: 'none', text: '' }, { id: 'push', state: 'none', text: '' }] },
    checkpoint: { commit: 'abc' }, checkpointRelation: { state: 'ok', commitsAfter: 0 },
    health: { files: 0, list: [] }, base: { kind: 'checkpoint' },
  };
  const dirtyCard = {
    path: join(root, 'wt-dirty'), gone: false, notGit: false, dirty: 2,
    ladder: { onMain: false, steps: [{ id: 'commit', state: 'pending', text: '2 個檔案沒存' }, { id: 'merge', state: 'pending', text: '還沒併進 main' }, { id: 'push', state: 'none', text: '' }] },
    checkpoint: { commit: 'abc' }, checkpointRelation: { state: 'ok', commitsAfter: 0 },
    health: { files: 1, list: ['a.js'] }, base: { kind: 'checkpoint' },
  };
  const closedDirtyCard = {
    ...dirtyCard,
    path: join(root, 'wt-closed-dirty'),
  };
  const unkCard = {
    path: join(root, 'wt-unk'), gone: false, notGit: false, dirty: null,
    ladder: { onMain: false, steps: [{ id: 'commit', state: 'unknown', text: '問不到有沒有沒存的檔案' }, { id: 'merge', state: 'unknown', text: '問不到併了沒' }, { id: 'push', state: 'none', text: '' }] },
    checkpoint: null, checkpointRelation: null, health: null, base: null,
  };
  const tierT1 = { state: 'ok', levels: { danger: { id: 'T2' } }, lines: { reqs: [] }, staleNotes: [] };
  const clWait = { parsed: true, total: 1, checked: 0, unmarked: 1, pending: 0, predictedTier: 'T1', file: join(root, 'docs/規劃中/wait-unlisted.md') };

  const sessions = [
    // 1. 剛開工無改動活對話（無標題 → 不漏 null）→ in-progress
    {
      id: 'u-fresh', title: null, cwd: root, lastTs: '2026-12-03T01:00:00Z',
      closedAt: null, movedOn: null, card, tier: tierT1, activity: { state: 'running', pendingSubagents: 0 },
      stages: [{ id: 'A', name: '寫規格', skill: 'spec', state: 'none' }, { id: 'B', name: '寫程式', type: 'main-conversation', state: 'main' }],
    },
    // 2. 寫完規格等點頭（無 spec_link、未入表）→ spec-waiting
    {
      id: 'u-wait', title: '直接開的規格等點頭', cwd: root, lastTs: '2026-12-03T02:00:00Z', lastSaidAt: '2026-12-03T01:58:00Z',
      closedAt: null, movedOn: null, card, tier: tierT1, activity: { state: 'idle', pendingSubagents: 0 },
      stages: [
        { id: 'A', name: '寫規格', skill: 'spec', state: 'done', doneBy: 'ai', doneAt: '2026-12-03T01:59:00Z', checklist: clWait },
        { id: 'B', name: '寫程式', type: 'main-conversation', state: 'main' },
      ],
    },
    // 3. 進行中改過檔（還差 D）→ in-progress
    {
      id: 'u-doing', title: '未入表直接施工', cwd: join(root, 'wt-dirty'), lastTs: '2026-12-03T03:00:00Z',
      closedAt: null, movedOn: null, card: dirtyCard,
      tier: { state: 'ok', levels: { danger: { id: 'T2' } }, lines: { reqs: [{ key: 'D', label: 'D 魔鬼教官', state: 'missing', mark: '⚠️', text: '沒有紀錄' }] }, staleNotes: [] },
      activity: { state: 'idle', pendingSubagents: 0 },
      stages: [
        { id: 'A', name: '寫規格', skill: 'spec', state: 'none' },
        { id: 'B', name: '寫程式', type: 'main-conversation', state: 'main', ranAt: '2026-12-03T02:30:00Z' },
        { id: 'D', name: '魔鬼教官', skill: 'chaos-check', state: 'none' },
      ],
    },
    // 4. 資料夾消失但未結案 → unknown
    {
      id: 'u-gone', title: '資料夾不見的活對話', cwd: join(root, 'wt-gone'), lastTs: '2026-12-03T04:00:00Z',
      closedAt: null, movedOn: null, card: { path: join(root, 'wt-gone'), gone: true }, tier: null,
      stages: [],
    },
    // 5. 已結案但工作區仍有未存／未併 → wrap-up + closedState: 'unfinished'
    {
      id: 'u-closed-dirty', title: '已結案但沒存檔', cwd: join(root, 'wt-closed-dirty'), lastTs: '2026-12-03T05:00:00Z',
      closedAt: '2026-12-03T05:00:00Z', movedOn: null, card: closedDirtyCard, tier: null,
      stages: [],
    },
    // 6. 已結案但工作區全部問不到（dirty === null）→ unknown + closedState: 'unknown'（絕不進 in-progress 也不標未存未併）
    {
      id: 'u-closed-unk', title: '已結案但問不到', cwd: join(root, 'wt-unk'), lastTs: '2026-12-03T06:00:00Z',
      closedAt: '2026-12-03T06:00:00Z', movedOn: null, card: unkCard, tier: null,
      stages: [],
    },
    // 7. 已結案且乾淨 → 不進 unlisted 也不進 archived
    {
      id: 'u-closed-clean', title: '已結案且乾淨舊對話', cwd: join(root, 'wt-clean'), lastTs: '2026-12-03T07:00:00Z',
      closedAt: '2026-12-03T07:00:00Z', movedOn: null, card: { path: join(root, 'wt-clean'), gone: true }, tier: null,
      stages: [],
    },
  ];

  const proj = { name: 'p', displayName: 'p', mainRoot: root, cards: [card, dirtyCard, closedDirtyCard, unkCard], sessions, suggestions: [], incomingSuggestions: [] };
  const board = todoBoard({ projects: [proj] });
  const tb = deriveTaskBoard({ project: proj, desk: board.desk, events: [] });

  eq('表內 tasks 只計入 T-DONE（1 筆）', tb.tasks.length, 1);
  eq('tb.total 維持表內數 1', tb.total, 1);
  eq('unlistedCount 收錄白板上全部 6 個未入表對話（排除乾淨已結案 u-closed-clean）', tb.unlistedCount, 6);
  check('u-closed-clean 絕不出現在 unlisted 或 archived',
    !tb.unlisted.some((x) => x.sessionId === 'u-closed-clean') && tb.columns.archived.length === 1 && tb.columns.archived[0].id === 'T-DONE',
    JSON.stringify({ unlisted: tb.unlisted.map((x) => x.sessionId), archived: tb.columns.archived }));
  check('counts 等於 listedCounts + unlistedCounts 且吻合各欄張數',
    ['blocked', 'ready', 'spec-waiting', 'in-progress', 'wrap-up', 'archived', 'unknown']
      .every((c) => tb.counts[c] === (tb.listedCounts?.[c] ?? -1) + (tb.unlistedCounts?.[c] ?? -1) && tb.counts[c] === tb.columns[c].length),
    JSON.stringify({ counts: tb.counts, listed: tb.listedCounts, unlisted: tb.unlistedCounts }));

  const uBySid = Object.fromEntries(tb.unlisted.map((u) => [u.sessionId, u]));
  eq('新開活對話 u-fresh 進 in-progress 且標題不漏 null', uBySid['u-fresh']?.column, 'in-progress');
  check('u-fresh 標題為 fallback（非 null）、id 為 null、canCopy 為 false',
    uBySid['u-fresh']?.id === null && uBySid['u-fresh']?.unlisted === true && uBySid['u-fresh']?.canCopy === false
    && typeof uBySid['u-fresh']?.title === 'string' && !uBySid['u-fresh'].title.includes('null'),
    JSON.stringify(uBySid['u-fresh']));
  eq('等點頭 u-wait 進 spec-waiting', uBySid['u-wait']?.column, 'spec-waiting');
  eq('施工中 u-doing 進 in-progress', uBySid['u-doing']?.column, 'in-progress');
  eq('資料夾不見 u-gone 進 unknown', uBySid['u-gone']?.column, 'unknown');
  check('已結案未存 u-closed-dirty 進 wrap-up 且標 closedState: unfinished',
    uBySid['u-closed-dirty']?.column === 'wrap-up' && uBySid['u-closed-dirty']?.closedState === 'unfinished',
    JSON.stringify(uBySid['u-closed-dirty']));
  check('已結案問不到 u-closed-unk 進 unknown 且標 closedState: unknown（不標未存未併）',
    uBySid['u-closed-unk']?.column === 'unknown' && uBySid['u-closed-unk']?.closedState === 'unknown'
    && !uBySid['u-closed-unk']?.reason?.includes('未存或未併'),
    JSON.stringify(uBySid['u-closed-unk']));

  // 反例：補寫進 .agents/pipeline-tasks.json 後同對話自動收斂成表內任務、從 unlisted 消失（P2）
  writeFile(root, '.agents/pipeline-tasks.json', JSON.stringify({
    tasks: [
      { id: 'T-DONE', title: '表內已歸檔任務', spec: 'done-spec' },
      { id: 'T-NOW', title: '補入表內的規格任務', prompt: '我要寫 wait-unlisted 這份規格' },
    ],
  }));
  const tbBackfill = deriveTaskBoard({
    project: proj,
    desk: board.desk,
    events: [{ ts: '2026-12-03T01:57:00Z', hook: 'UserPrompt', session: 'u-wait', cwd: root, prompt: '我要寫 wait-unlisted 這份規格' }],
  });
  check('補入任務表後 u-wait 歸入 T-NOW，不再重複出現在 unlisted',
    tbBackfill.tasks.find((x) => x.id === 'T-NOW')?.sessionId === 'u-wait'
    && !tbBackfill.unlisted.some((x) => x.sessionId === 'u-wait'),
    JSON.stringify({ tasks: tbBackfill.tasks, unlisted: tbBackfill.unlisted.map((x) => x.sessionId) }));

  // 反例：tasks: []（state === 'empty'）仍有未入表活對話時不早退吞掉，且保留 empty note
  writeFile(root, '.agents/pipeline-tasks.json', JSON.stringify({ tasks: [] }));
  const tbEmpty = deriveTaskBoard({ project: proj, desk: board.desk, events: [] });
  eq('empty 任務板維持 state === empty 與 entryMode === task-board', `${tbEmpty.state}:${tbEmpty.entryMode}`, 'empty:task-board');
  check('empty 任務板照收錄未入表活對話且保留 note',
    tbEmpty.unlistedCount === 6 && tbEmpty.counts['in-progress'] === 2 && Boolean(tbEmpty.note),
    JSON.stringify({ state: tbEmpty.state, unlistedCount: tbEmpty.unlistedCount, counts: tbEmpty.counts }));
  const cliEmpty = withLang('zh', () => formatTasksLines(tbEmpty, { displayName: 'demo' }).join('\n'));
  check('empty 下 formatTasksLines 同時印出既有空清單字樣與未入表活對話',
    cliEmpty.includes('任務清單裡目前沒有任何任務') && cliEmpty.includes('另收錄未入表活對話 6 個') && cliEmpty.includes('[未入表對話]'),
    cliEmpty);

  // formatTasksLines 在 ok 狀態保留「共 N 項：」與英文「1 task total:」不破壞 director/retrospect 分路，且英文無中文無禁語
  writeFile(root, '.agents/pipeline-tasks.json', JSON.stringify({
    tasks: [{ id: 'T-DONE', title: '表內已歸檔任務', spec: 'done-spec' }],
  }));
  const cliOkZh = withLang('zh', () => formatTasksLines(tb, { displayName: 'demo' }).join('\n'));
  check('ok 下 --tasks 中文保留「共 1 項：」並附未入表活對話數與徽章',
    cliOkZh.includes('共 1 項：') && cliOkZh.includes('另收錄未入表活對話 6 個')
    && cliOkZh.includes('[未入表對話]') && cliOkZh.includes('[未入表對話 · 已結案未存／未併]') && cliOkZh.includes('[未入表對話 · 已結案問不到]'),
    cliOkZh);
  let cliOkEn = withLang('en', () => {
    const enDirtyCard = {
      ...dirtyCard,
      ladder: { onMain: false, steps: [{ id: 'commit', state: 'pending', text: '2 files not committed yet' }, { id: 'merge', state: 'pending', text: 'not merged into main yet' }, { id: 'push', state: 'none', text: '' }] },
    };
    const enClosedDirtyCard = { ...enDirtyCard, path: join(root, 'wt-closed-dirty') };
    const enUnkCard = {
      ...unkCard,
      ladder: { onMain: false, steps: [{ id: 'commit', state: 'unknown', text: 'Couldn\'t check for files not committed yet' }, { id: 'merge', state: 'unknown', text: 'Couldn\'t check merge state' }, { id: 'push', state: 'none', text: '' }] },
    };
    const enSessions = sessions.map((s) => (
      s.id === 'u-doing' ? { ...s, card: enDirtyCard, tier: { state: 'ok', levels: { danger: { id: 'T2' } }, lines: { reqs: [{ key: 'D', label: 'D Chaos check', state: 'missing', mark: '⚠️', text: 'no record' }] }, staleNotes: [] }, stages: [{ id: 'A', name: 'Write spec', skill: 'spec', state: 'none' }, { id: 'B', name: 'Build', type: 'main-conversation', state: 'main', ranAt: '2026-12-03T02:30:00Z' }, { id: 'D', name: 'Chaos check', skill: 'chaos-check', state: 'none' }] }
        : s.id === 'u-closed-dirty' ? { ...s, card: enClosedDirtyCard }
        : s.id === 'u-closed-unk' ? { ...s, card: enUnkCard }
        : s
    ));
    const enProj = { ...proj, cards: [card, enDirtyCard, enClosedDirtyCard, enUnkCard], sessions: enSessions };
    const enBoard = todoBoard({ projects: [enProj] });
    return formatTasksLines(deriveTaskBoard({ project: enProj, desk: enBoard.desk, events: [] }), { displayName: 'demo' }).join('\n');
  });
  check('ok 下 --tasks 英文保留「1 task total:」並附英文 unlisted 標示',
    cliOkEn.includes('1 task total:') && cliOkEn.includes('6 unlisted active conversations') && cliOkEn.includes('[Unlisted conversation]'),
    cliOkEn);
  for (const s of sessions) if (s.title) cliOkEn = cliOkEn.split(s.title).join('');
  cliOkEn = cliOkEn.split('表內已歸檔任務').join('');
  check('ok 下 --tasks 英文零中文與零紅線禁語',
    !CJK.test(cliOkEn) && !/\b(?:passed|all clear|no problems|safe|verified)\b/i.test(cliOkEn), cliOkEn);

  // unset / broken 維持 0 unlisted（不偷建任務板）
  writeFile(root, '.agents/pipeline-tasks.json', '{bad');
  const tbBroken = deriveTaskBoard({ project: proj, desk: board.desk, events: [] });
  eq('broken 狀態不收錄未入表對話（unlistedCount === 0）', tbBroken.unlistedCount, 0);

  r.cleanup();
}

process.exit(summary());
