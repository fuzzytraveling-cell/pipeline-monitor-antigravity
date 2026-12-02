#!/usr/bin/env node
/**
 * guards.test.mjs —— 四道硬卡榫的反例與邊界測試（規格：four-hard-workflow-guards）
 *
 * 釘住會被 AI 繞過或假通過的四件事：
 *   ① [P2][P4][P6] --report A ok 硬驗「日常入口與時間線」＋「明確不做必帶代價」；gate.mjs 須驗 doneAt 不提前催跑
 *   ② [P2][P4] --precheck 硬驗第 0 行摘要＋3 題必答（不可佔位符）＋技術發現 ≤ 3 條＋ok 禁帶條目（截斷前驗）
 *   ③ [P2] --round D 雙語提醒檢查本輪測試含壞掉／反例覆蓋
 *   ④ [P2][P4][P5] --report E 硬驗來源標籤（剝引號後掃描、walk.all 防覆寫、禁零格式、全假資料必附原因）；舊紀錄誠實不瞎猜
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, mkdirSync, rmSync, copyFileSync, symlinkSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { section, check, eq, summary, makeRepo } from './_harness.mjs';
import * as checklist from '../lib/checklist.mjs';
import { parseWalk, walkSummary, summaryLine, walkItems, eWhere } from '../lib/verify.mjs';
import { safeName } from '../lib/events.mjs';
import { withLang } from '../lib/lang.mjs';
import { decide } from '../gate.mjs';
import { CJK } from './_zhscan.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = JSON.parse(readFileSync(join(ROOT, 'plugin.json'), 'utf8')).name;
const out = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
const T = (offsetSec) => new Date(Date.now() + offsetSec * 1000).toISOString();
const MIN = 60;

const VALID_SPEC_ZH = `# 功能：測試規格卡榫

分級：預測至少 **T2**（會碰到危險清單）

## 這是為了解決什麼
測試寫規格與預審硬檢。

## 日常入口與時間線
- 入口 1：直接開新對話不寫任務板 → 維持只出現在白板。
- 入口 2：在子目錄跑相對路徑 → 照工作區根目錄定位。
- 時間線 4 瞬間：撰寫中不提前催預審、拒收時零寫入。

## 驗收條件
**AC-1　第一條**
> **白話**：測試白話

## 明確不做
- 不改既有 hook。
  - **代價**：未跑 CLI 時不會在背景自動攔截。
- 不回溯舊紀錄，代價：無需修改歷史資料格式，舊紀錄維持原樣顯示。
`;

const VALID_SPEC_EN = `# Feature: guard check

Tier: predicted at least T1 (only code area)

## What this solves
Verify spec guard rules.

## Everyday entries & timeline
- Entry 1: running from a subdirectory resolves against workspace root.
- Entry 2: existing archived specs remain unaffected by new report checks.

## Acceptance criteria
**AC-1 First item**
> **In plain words**: plain text

## Not doing
- Leave existing hooks untouched.
  - **Cost**: checks happen when CLI report commands run, not in background hooks.
- Skip old archive backfill. Cost: no need to migrate old files; old records stay as-is.
`;

function setupScene({ lang = 'zh', files = {}, tier = { code: ['src/'], danger: ['src/danger.js'] } } = {}) {
  const r = makeRepo({
    files: {
      'src/a.js': '1\n',
      'src/danger.js': 'd\n',
      'docs/FAILURE-PATTERNS.md': '## P1\n',
      ...files,
    },
  });
  const root = out(r.dir, 'rev-parse', '--show-toplevel');
  if (tier !== null) {
    mkdirSync(join(root, '.agents'), { recursive: true });
    writeFileSync(join(root, '.agents', 'pipeline-stages.json'), JSON.stringify({ tiers: tier }));
  }
  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-guard-data-'));
  mkdirSync(join(monitorDir, 'logs'));
  mkdirSync(join(monitorDir, 'checkpoints'));
  copyFileSync(join(ROOT, 'stages.json'), join(monitorDir, 'stages.json'));
  if (lang === 'en') writeFileSync(join(monitorDir, 'lang.json'), JSON.stringify({ lang: 'en' }));
  else writeFileSync(join(monitorDir, 'lang.json'), JSON.stringify({ lang: 'zh' }));
  const home = mkdtempSync(join(tmpdir(), 'pm-guard-home-'));
  mkdirSync(join(home, '.gemini', 'config', 'plugins'), { recursive: true });
  symlinkSync(ROOT, join(home, '.gemini', 'config', 'plugins', PLUGIN));
  const log = join(monitorDir, 'logs', `${safeName(basename(root))}.jsonl`);
  const cli = (args, { cwd = root, sid = 's1', lang: runLang = null } = {}) => {
    if (runLang) writeFileSync(join(monitorDir, 'lang.json'), JSON.stringify({ lang: runLang }));
    const env = { ...process.env, HOME: home, AGY_PIPELINE_HOME: monitorDir, AGY_PIPELINE_LOG_DIR: join(monitorDir, 'logs') };
    if (sid) env.ANTIGRAVITY_CONVERSATION_ID = sid;
    else delete env.ANTIGRAVITY_CONVERSATION_ID;
    try {
      return { code: 0, out: execFileSync(process.execPath, [join(ROOT, 'status.mjs'), ...args], { cwd, encoding: 'utf8', env }) };
    } catch (e) {
      return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
    }
  };
  const events = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const cleanup = () => {
    rmSync(monitorDir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
    r.cleanup();
  };
  return { root, monitorDir, home, log, cli, events, cleanup };
}

/* ════════════ 1. 卡榫 1：A 規格硬檢與 gate.mjs doneAt ════════════ */

section('卡榫 1（AC-1）：validateSpecGuards 成對正反例與 code fence / 佔位符邊界（P4）', 'P4');
{
  check('lib/checklist.mjs 匯出 validateSpecGuards', typeof checklist.validateSpecGuards === 'function');
  if (typeof checklist.validateSpecGuards === 'function') {
    const okZh = checklist.validateSpecGuards(VALID_SPEC_ZH);
    eq('合法中文規格（含「代價：無需修改歷史資料格式」）放行', okZh.ok, true);
    const okEn = checklist.validateSpecGuards(VALID_SPEC_EN);
    eq('合法英文規格（含 Cost: no need to...）放行', okEn.ok, true);

    const badNoAc = VALID_SPEC_ZH.replace('**AC-1　第一條**', '條目一');
    check('缺少 AC 條目 → 拒收', !checklist.validateSpecGuards(badNoAc).ok);

    const badNoEntries = VALID_SPEC_ZH.replace(/## 日常入口與時間線[\s\S]*?## 驗收條件/, '## 驗收條件');
    check('缺少「日常入口與時間線」→ 拒收', !checklist.validateSpecGuards(badNoEntries).ok);

    const badOneEntry = VALID_SPEC_ZH.replace(/- 入口 2[\s\S]*?## 驗收條件/, '## 驗收條件');
    check('日常入口少於 2 條 → 拒收', !checklist.validateSpecGuards(badOneEntry).ok);

    const badPlaceholderEntry = VALID_SPEC_ZH.replace(/- 入口 1：[^\n]+/, '- <待補>').replace(/- 入口 2：[^\n]+/, '- TBD');
    check('日常入口僅含佔位符 → 拒收', !checklist.validateSpecGuards(badPlaceholderEntry).ok);

    const badNoNotDoing = VALID_SPEC_ZH.replace(/## 明確不做[\s\S]*$/, '');
    check('缺少「明確不做」→ 拒收', !checklist.validateSpecGuards(badNoNotDoing).ok);

    const badMissingCost = VALID_SPEC_ZH.replace(/  - \*\*代價\*\*：[^\n]+\n/, '');
    check('明確不做漏寫「代價：」→ 拒收', !checklist.validateSpecGuards(badMissingCost).ok);

    const badZeroCost = VALID_SPEC_ZH.replace('未跑 CLI 時不會在背景自動攔截。', '無');
    check('明確不做填「代價：無」→ 拒收', !checklist.validateSpecGuards(badZeroCost).ok);

    const badTbdCost = VALID_SPEC_ZH.replace('未跑 CLI 時不會在背景自動攔截。', 'TBD');
    check('明確不做填「代價：TBD」→ 拒收', !checklist.validateSpecGuards(badTbdCost).ok);

    const badFenced = `${VALID_SPEC_ZH.replace(/## 明確不做[\s\S]*$/, '')}\n\`\`\`markdown\n## 明確不做\n- 假項目\n  - 代價：假裝有寫\n\`\`\`\n`;
    check('把明確不做放在 code fence 裡 → 拒收', !checklist.validateSpecGuards(badFenced).ok);
  }
}

section('卡榫 1（AC-1）：--report A ok CLI 拒收與多份規格／子目錄／空白檔名／--spec 舊規格相容（P6）', 'P6');
{
  const s = setupScene({
    files: {
      'docs/規劃中/good.md': VALID_SPEC_ZH,
      'docs/規劃中/my guard spec.md': VALID_SPEC_ZH,
      'docs/規劃中/bad-no-cost.md': VALID_SPEC_ZH.replace(/  - \*\*代價\*\*：[^\n]+\n/, ''),
      'docs/進行中/old-legacy.md': '# 功能：舊規格\n\n## 驗收條件\n**AC-1　舊條目**\n> **白話**：舊格式\n',
      'docs/升級摘要/archived.md': VALID_SPEC_ZH,
    },
  });
  try {
    let r = s.cli(['--report', 'A', 'ok', '寫好了']);
    eq('--report A ok 沒附規格路徑 → exit 1', r.code, 1);
    eq('拒收後零寫入 stage_report', s.events().filter((e) => e.event === 'stage_report').length, 0);

    r = s.cli(['--report', 'A', 'ok', 'docs/規劃中/missing.md']);
    eq('--report A ok 檔案不存在 → exit 1', r.code, 1);

    r = s.cli(['--report', 'A', 'ok', 'docs/升級摘要/archived.md']);
    eq('--report A ok 指向已歸檔規格 → exit 1', r.code, 1);

    r = s.cli(['--report', 'A', 'ok', 'docs/規劃中/bad-no-cost.md']);
    eq('--report A ok 規格缺代價 → exit 1', r.code, 1);

    r = s.cli(['--report', 'A', 'ok', 'docs/規劃中/good.md、docs/規劃中/bad-no-cost.md']);
    eq('多份規格其中 1 份缺代價 → 整筆拒收 exit 1', r.code, 1);
    eq('所有拒收測試過後紀錄仍為 0 筆', s.events().filter((e) => e.event === 'stage_report').length, 0);

    // 正例：含空白檔名、子目錄相對路徑、合法規格與舊規格 --spec
    r = s.cli(['--report', 'A', 'ok', 'docs/規劃中/my guard spec.md']);
    eq('含空白檔名合法規格 → exit 0', r.code, 0);

    r = s.cli(['--report', 'A', 'ok', '../docs/規劃中/good.md'], { cwd: join(s.root, 'src') });
    eq('從子目錄傳相對路徑 → exit 0', r.code, 0);

    r = s.cli(['--spec', 'docs/進行中/old-legacy.md']);
    eq('既有 --spec 連結無新欄位舊規格不受擋 → exit 0', r.code, 0);

    // gate.mjs 須驗 doneAt：第 2 拍寫入 T2 規格但 --report A ok 還沒成功前，不提前催跑 A:precheck
    const s2 = setupScene({ files: { 'docs/規劃中/t2.md': VALID_SPEC_ZH } });
    try {
      const ev = (o) => JSON.stringify({ session: 's1', cwd: s2.root, ...o });
      writeFileSync(s2.log, [
        ev({ ts: T(-20 * MIN), hook: 'UserPrompt', prompt: '幫我寫規格' }),
        ev({ ts: T(-19 * MIN), hook: 'PostToolUse', tool: 'read_file', file: join(s2.home, '.gemini/config/plugins', PLUGIN, 'skills/spec/SKILL.md'), skill: `${PLUGIN}:spec` }),
        ev({ ts: T(-18 * MIN), hook: 'PostToolUse', tool: 'write_file', file: join(s2.root, 'docs/規劃中/t2.md') }),
      ].join('\n') + '\n');
      const gPending = decide({ payload: { cwd: s2.root, conversationId: 's1', terminationReason: 'NO_TOOL_CALL', executionNum: 0 }, monitorDir: s2.monitorDir, skillHome: s2.home });
      eq('規格尚未通過 --report A ok（doneAt 空）→ gate 不提前催跑 A:precheck', gPending, null);
    } finally {
      s2.cleanup();
    }
  } finally {
    s.cleanup();
  }
}

/* ════════════ 2. 卡榫 2：規格預審 3+3 硬檢 ════════════ */

section('卡榫 2（AC-2）：validatePrecheckNote 與 --precheck 硬檢（第 0 行摘要、3 題必答、技術發現 ≤ 3、截斷前驗證）（P2）', 'P2');
{
  check('lib/checklist.mjs 匯出 validatePrecheckNote', typeof checklist.validatePrecheckNote === 'function');
  const GOOD_OK_ZH = [
    '沒對到已知死法',
    '入口拷問：直接開對話不建任務板仍出現在白板，未漏接。',
    '同頁拷問：無同頁衝突，兩區顯示同一組統計。',
    '瞬間拷問：子 agent 等待中只顯示等待回報，不提前亮紅燈。',
  ].join('\n');
  const GOOD_FOUND_ZH = [
    '找到 2 條',
    '入口拷問：--report E ok 無格式文字會繞過檢查。',
    '同頁拷問：eWhere 未同步標示僅看假資料。',
    '瞬間拷問：第 2 拍寫檔後 gate 會提前擋預審。',
    '- [P2] eWhere 與 summaryLine 未同步標示僅看假資料',
    '- [P4] 引號內文字若含標籤字樣會誤判來源',
  ].join('\n');
  const GOOD_OK_EN = [
    'didn\'t match any known failure pattern',
    'Entry check: direct conversations still show on the todo board.',
    'Same-page check: no conflict between dashboard panels.',
    'Transition check: stays in-progress while waiting for subagent.',
  ].join('\n');

  if (typeof checklist.validatePrecheckNote === 'function') {
    eq('合法中文 ok（含「無同頁衝突…」不被誤殺）放行', checklist.validatePrecheckNote('ok', GOOD_OK_ZH).ok, true);
    eq('合法中文 found（2 條）放行', checklist.validatePrecheckNote('found', GOOD_FOUND_ZH).ok, true);
    eq('合法英文 ok 放行', checklist.validatePrecheckNote('ok', GOOD_OK_EN).ok, true);

    check('缺第 0 行摘要（第 0 行直接寫入口拷問）→ 拒收', !checklist.validatePrecheckNote('ok', GOOD_OK_ZH.split('\n').slice(1).join('\n')).ok);
    check('缺「同頁拷問：」→ 拒收', !checklist.validatePrecheckNote('ok', GOOD_OK_ZH.replace(/同頁拷問：[^\n]+\n/, '')).ok);
    check('必答題填佔位符「N/A」→ 拒收', !checklist.validatePrecheckNote('ok', GOOD_OK_ZH.replace('無同頁衝突，兩區顯示同一組統計。', 'N/A')).ok);
    check('verdict=ok 偷帶清單條目（無方括號也抓）→ 拒收', !checklist.validatePrecheckNote('ok', `${GOOD_OK_ZH}\n- P2：其實還有這條沒修`).ok);
    check('found 塞 4 條發現（超額 3 條）→ 拒收', !checklist.validatePrecheckNote('found', `${GOOD_FOUND_ZH}\n- [P6] 第三條\n- 第四條無括號`).ok);
  }

  const s = setupScene();
  try {
    let r = s.cli(['--precheck', 'ok', '沒對到已知死法']);
    eq('--precheck ok 漏 3 題 → exit 1', r.code, 1);

    const longBroken = ['找到 1 條', `入口拷問：${'a'.repeat(3000)}`, '同頁拷問：已核對無衝突。', '- [P2] 某條問題'].join('\n');
    r = s.cli(['--precheck', 'found', longBroken]);
    eq('長文（>2500B）漏第 3 題須在截斷前拒收 → exit 1', r.code, 1);
    eq('拒收後無 spec_precheck 事件寫入', s.events().filter((e) => e.event === 'spec_precheck').length, 0);

    r = s.cli(['--precheck', 'found', GOOD_FOUND_ZH]);
    eq('合法 --precheck found → exit 0', r.code, 0);
    const longOk = ['沒對到已知死法', `入口拷問：${'長內容說明'.repeat(600)}`, '同頁拷問：已核對無同頁衝突。', '瞬間拷問：等待回報中不提前亮紅燈。'].join('\n');
    r = s.cli(['--precheck', 'ok', longOk]);
    eq('合法長文 --precheck ok → exit 0', r.code, 0);
  } finally {
    s.cleanup();
  }
}

/* ════════════ 3. 卡榫 3：--round D 反例測試提醒 ════════════ */

section('卡榫 3（AC-3）：--round D 雙語提醒檢查本輪測試含壞掉／反例覆蓋（P2）', 'P2');
{
  const s = setupScene({ files: { 'src/a.js': '1\n' } });
  try {
    writeFileSync(join(s.root, 'src/a.js'), '2\n');
    const rZh = s.cli(['--round', 'D'], { lang: 'zh' });
    check('--round D（zh）含壞掉／反例測試提醒', rZh.code === 0 && /壞掉|反例/.test(rZh.out), rZh.out);
    const rEn = s.cli(['--round', 'D'], { lang: 'en' });
    check('--round D（en）含失敗／反例測試提醒且零中文殘留',
      rEn.code === 0 && !CJK.test(rEn.out) && /failing|broken|counter-example|negative/i.test(rEn.out), rEn.out);
  } finally {
    s.cleanup();
  }
}

/* ════════════ 4. 卡榫 4：E 驗收來源硬檢 ════════════ */

section('卡榫 4（AC-4）：parseWalk／walkSummary／summaryLine／walkItems／eWhere 與 --report E 硬檢（P4/P5）', 'P4');
{
  // 引號內含 [真實現場] 字樣不可誤認（P4）
  const quoteInjected = parseWalk('第 1 趟\nAC-1 看到了：畫面上顯示「[真實現場] 1 條」');
  eq('引號內含 [真實現場] 但引號外未標來源 → unlabeled', quoteInjected.items[0]?.source, 'unlabeled');

  const conflictLine = parseWalk('第 1 趟\nAC-1 看到了：[真實現場] [隔離假資料] 「首頁」');
  eq('引號外雙標籤同時出現 → conflict', conflictLine.items[0]?.source, 'conflict');

  // walkSummary 分母只計入對得上 expected 的項目（R3）
  const extraWalk = parseWalk('第 1 趟\nAC-1 看到了：[真實現場] 「標題」\nextra-spec AC-1 看到了：[隔離假資料] 「別份」');
  const sumExtra = walkSummary(extraWalk, ['AC-1']);
  eq('walkSummary.live 只算 expected 內的 AC-1（=1）', sumExtra.live, 1);
  eq('walkSummary.fixture 不混入對不上的 extra（=0）', sumExtra.fixture, 0);

  // 舊無標籤紀錄保持誠實：不瞎猜為真實現場，也不誤標「僅看隔離假資料」（R1）
  const legacyWalk = parseWalk('第 1 趟\nAC-1 看到了：「首頁」');
  const legacySum = walkSummary(legacyWalk, ['AC-1']);
  eq('舊無標籤紀錄 fixtureOnly 為 false', legacySum.fixtureOnly, false);
  const legacyLine = summaryLine(legacySum);
  check('舊無標籤紀錄不誤標僅看隔離假資料', !/隔離假資料/.test(legacyLine), legacyLine);

  // 全為 [隔離假資料] ＋ 原因：summaryLine 與 eWhere 同步標示
  const fixNote = '第 1 趟（真實現場不適用：本功能為純終端機指令，無畫面）\nAC-1 看到了：[隔離假資料] 「測試輸出」';
  const fixWalk = parseWalk(fixNote);
  const fixSum = walkSummary(fixWalk, ['AC-1']);
  eq('純假資料 fixtureOnly 為 true', fixSum.fixtureOnly, true);
  check('summaryLine 標明僅看隔離假資料，未看真實現場', /僅看隔離假資料，未看真實現場/.test(summaryLine(fixSum)), summaryLine(fixSum));
  const ewFix = eWhere({ type: 'browser', estate: 'ok', report: { note: fixNote }, verify: { expected: ['AC-1'] } });
  check('eWhere 同步標示僅看隔離假資料', /僅看隔離假資料/.test(ewFix ?? ''), ewFix);

  // 英文模式零中文殘留
  withLang('en', () => {
    const enFixNote = 'Walk 1 (No live check: CLI-only change)\nAC-1 seen [fixture]: "CLI output"';
    const wEn = parseWalk(enFixNote);
    const sEn = walkSummary(wEn, ['AC-1']);
    const lineEn = summaryLine(sEn);
    const itemsEn = walkItems(wEn, ['AC-1']);
    const ewEn = eWhere({ type: 'browser', estate: 'ok', report: { note: enFixNote }, verify: { expected: ['AC-1'] } });
    check('英文模式 summaryLine / walkItems / eWhere 零中文殘留',
      !CJK.test(`${lineEn} ${JSON.stringify(itemsEn)} ${ewEn}`), `${lineEn} | ${ewEn}`);
  });

  // CLI --report E 拒收與放行
  const s = setupScene();
  try {
    let r = s.cli(['--report', 'E', 'ok', '走了一遍，都看到了']);
    eq('--report E ok 零格式純文字 → exit 1', r.code, 1);

    r = s.cli(['--report', 'E', 'ok', '第 1 趟\nAC-1 看到了：「首頁」']);
    eq('--report E ok 漏標來源標籤 → exit 1', r.code, 1);

    r = s.cli(['--report', 'E', 'ok', '第 1 趟\nAC-1 看到了：畫面上顯示「[真實現場] 1 條」']);
    eq('--report E ok 僅引號內有標籤 → exit 1', r.code, 1);

    r = s.cli(['--report', 'E', 'ok', '第 1 趟\nAC-1 看到了：「未標」\nAC-1 看到了：[真實現場] 「補標」']);
    eq('--report E ok 前一行漏標後面補標（walk.all 把關）→ exit 1', r.code, 1);

    r = s.cli(['--report', 'E', 'ok', '第 1 趟\nAC-1 看到了：[真實現場] [隔離假資料] 「雙標」']);
    eq('--report E ok 雙標籤衝突 → exit 1', r.code, 1);

    r = s.cli(['--report', 'E', 'ok', '第 1 趟\nAC-1 看到了：[隔離假資料] 「純假資料」']);
    eq('--report E ok 純假資料無原因 → exit 1', r.code, 1);

    r = s.cli(['--report', 'E', 'ok', '第 1 趟\n真實現場不適用：無\nAC-1 看到了：[隔離假資料] 「純假資料」']);
    eq('--report E ok 純假資料原因填「無」→ exit 1', r.code, 1);
    eq('拒收後零寫入 stage_report', s.events().filter((e) => e.event === 'stage_report').length, 0);

    // 放行正例
    r = s.cli(['--report', 'E', 'ok', '第 1 趟\nAC-1 看到了：[真實現場] 「真實首頁」\nAC-2 驗不了：需登入']);
    eq('--report E ok 標明 [真實現場]（驗不了不要求）→ exit 0', r.code, 0);

    r = s.cli(['--report', 'E', 'ok', '第 1 趟\n真實現場不適用：此功能為純後端 CLI，無網頁畫面\nAC-1 看到了：[隔離假資料] 「終端輸出」']);
    eq('--report E ok 全假資料附有效原因 → exit 0', r.code, 0);

    r = s.cli(['--report', 'E', 'ok', 'Walk 1\nAC-1 seen [live]: "Live homepage"'], { lang: 'en' });
    eq('英文 --report E ok [live] → exit 0', r.code, 0);
  } finally {
    s.cleanup();
  }
}

process.exit(summary());
