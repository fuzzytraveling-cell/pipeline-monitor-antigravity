/**
 * ui.test.mjs —— 只釘畫面「會安靜說謊」的那幾條（AC-1／AC-2／AC-8）
 *
 * ⚠️ 刻意**不測長相**。樣式壞了看得見;下面這幾條壞了畫面照跑、測試全綠,
 *    而使用者會照著三小時前的資料做決定。
 */
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { describeFreshness, STALE_AFTER_SECONDS } from '../lib/freshness.mjs';
import { createApp } from '../server.mjs';
import { sessionView } from '../lib/rounds.mjs';
import { changeScope, stampHelp, greenIsNotCorrect } from '../lib/scope.mjs';
const STAMP_HELP = stampHelp(), GREEN_IS_NOT_CORRECT = greenIsNotCorrect();   // 中文那一份(測試沒設語言)
import { tierLines } from '../lib/tier.mjs';
import { cardLines, screenStages, collectAll } from '../lib/collect.mjs';
import { deriveTaskBoard } from '../lib/tasks.mjs';
import { stageLine } from '../lib/stageLines.mjs';
import { RETAIN_DAYS } from '../lib/events.mjs';
import { section, check, eq, summary, makeRepo } from './_harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const T0 = new Date('2026-09-10T10:00:00Z').getTime();

section('AC-1：畫面必須隨時說出「這些資料是什麼時候的」');
{
  const fresh = describeFreshness({ generatedAt: T0, now: T0 + 3000, connected: true });
  eq('剛拿到 → fresh', fresh.state, 'fresh');
  check('說得出幾秒前', fresh.label.includes('3 秒前'), fresh.label);
  check('fresh 不變灰', fresh.dim === false);

  const stale = describeFreshness({
    generatedAt: T0, now: T0 + (STALE_AFTER_SECONDS + 1) * 1000, connected: true });
  eq(`超過 ${STALE_AFTER_SECONDS} 秒 → stale`, stale.state, 'stale');
  check('明講「可能過期了」', stale.label.includes('過期'), stale.label);
  check('stale 要變灰', stale.dim === true);
}

section('AC-1：沒有時間戳的時候不准假裝資料是新的');
{
  const u = describeFreshness({ generatedAt: NaN, now: T0, connected: true });
  eq('沒有時間戳 → unknown(不是 fresh)', u.state, 'unknown');
  check('說「不知道」', u.label.includes('不知道'), u.label);
  check('要變灰', u.dim === true);
}

section('AC-1：時鐘被調過(筆電睡醒)不准印出負數的「-5 秒前」');
{
  const back = describeFreshness({ generatedAt: T0, now: T0 - 60_000, connected: true });
  eq('時間倒退 → unknown', back.state, 'unknown');
  check('說「時間對不上」,不編一個看起來正常的數字', back.label.includes('對不上'), back.label);
}

section('AC-2：斷線時整頁都要承認,不准靜靜停止更新');
{
  const d = describeFreshness({ generatedAt: T0, now: T0 + 9000, connected: false });
  eq('連不上 → disconnected', d.state, 'disconnected');
  check('文案明講「連不上了」', d.label.includes('連不上'), d.label);
  check('而且要說出那份舊資料是什麼時候的', /\d\d:\d\d/.test(d.label), d.label);
  check('要變灰', d.dim === true);
  // ⚠️ 最重要的一條:斷線時**絕對不准**回 fresh。
  check('斷線時永遠不可能是 fresh',
    ['fresh'].includes(d.state) === false);
}

section('AC-8：畫面不准把「進度百分比」秀給使用者看', 'P4');
{
  // ⚠️ L10 第 3 次的修正:第一版掃到 `width: 100%`、`border-radius: 50%`、
  //    漸層的 `70%`——**那些是版面長度,不是給人看的進度**。
  //    CSS 的百分比一律不算違規;要抓的是「輸出到畫面上的字串裡有百分比」
  //    以及 <progress> 這種元件。
  const violates = (line) => {
    const t = line.trim();
    if (t.startsWith('*') || t.startsWith('//') || t.startsWith('/*')) return false;
    if (/<progress\b/i.test(line)) return true;
    // 只看字串字面量與樣板字串裡的百分比(那才會被印給人看)
    for (const m of line.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
      if (/\d\s*%|\$\{[^}]*\}\s*%|進度|百分比/.test(m[2])) return true;
    }
    return false;
  };
  for (const f of ['ui/app.js', 'ui/index.html']) {
    const hits = readFileSync(join(ROOT, f), 'utf8').split('\n')
      .map((l, i) => [i + 1, l]).filter(([, l]) => violates(l));
    check(`${f} 沒有把進度百分比印給使用者`, hits.length === 0,
      hits.map(([n, l]) => `${n}: ${l.trim()}`).join('\n      '));
  }
  // 反向確認:這條檢查抓得到真的違規,也不會誤殺 CSS 長度
  check('會抓到 `完成 87%` 這種字串', violates('el.textContent = "完成 87%";'));
  check('會抓到樣板字串算出來的百分比', violates('html += `${pct}% 完成`;'));
  check('不會誤殺 width: 100%', !violates('  width: 100%;'));
  check('不會誤殺漸層的 70%', !violates('background: radial-gradient(circle, var(--x), transparent 70%);'));
}

section('AC-7：伺服器只綁 127.0.0.1');
{
  const src = readFileSync(join(ROOT, 'server.mjs'), 'utf8');
  check("HOST 寫死 127.0.0.1", /const HOST = '127\.0\.0\.1'/.test(src));
  check('沒有對外綁定的開關(不准有 0.0.0.0)', !src.includes('0.0.0.0'));
}

section('只綁 127.0.0.1 不夠(L28):網址不是 127.0.0.1／localhost 的不理(擋 DNS 重新綁定);按鈕只收這一頁自己送的;不准被別的網頁框起來', 'P3');
{
  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-monitor-'));
  mkdirSync(join(monitorDir, 'logs'));
  const server = createApp({ monitorDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  // fetch 不准自己改 Host(瀏覽器也不准)——假冒別的網址只能用 node:http 直接送,跟 DNS 重新綁定之後瀏覽器送出來的一樣
  const send = (method, path, headers, body = null) => new Promise((resolve, reject) => {
    const rq = httpRequest({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ code: res.statusCode, headers: res.headers, body: b }));
    });
    rq.on('error', reject);
    if (body) rq.write(body);
    rq.end();
  });
  const evil = await send('GET', '/api/status', { host: `evil.example:${port}` });
  eq('別的網址(Host: evil.example)要資料 → 403', evil.code, 403);
  check('……而且一個字的資料都沒給', !evil.body.includes('projects'), evil.body.slice(0, 80));
  eq('別的網址要首頁 → 403', (await send('GET', '/', { host: `evil.example:${port}` })).code, 403);
  eq('用 127.0.0.1 打開 → 200', (await send('GET', '/api/status', { host: `127.0.0.1:${port}` })).code, 200);
  eq('用 localhost 打開 → 200', (await send('GET', '/', { host: `localhost:${port}` })).code, 200);

  const close = (origin, host = `127.0.0.1:${port}`) => send('POST', '/api/close',
    { host, 'content-type': 'application/json', ...(origin ? { origin } : {}) }, JSON.stringify({ project: 'p', session: 's1' }));
  const logged = () => existsSync(join(monitorDir, 'logs', 'p.jsonl'));
  eq('同一台電腦別的埠(localhost:5173,像開發伺服器)送來的按鈕 → 403', (await close('http://localhost:5173')).code, 403);
  eq('外部網站送來的按鈕 → 403', (await close('https://evil.example')).code, 403);
  eq('沙盒裡的網頁(Origin: null)送來的 → 403', (await close('null')).code, 403);
  check('被擋下的一筆都沒寫進紀錄', !logged());
  const own = await close(`http://127.0.0.1:${port}`);
  eq('這一頁自己送的 → 200', own.code, 200);
  check('……真的記下了', logged());
  eq('用 localhost 打開的這一頁送的也算自己 → 200', (await close(`http://localhost:${port}`, `localhost:${port}`)).code, 200);
  eq('按鈕的回覆有標 JSON(以前 content-type 被 Node 當成狀態列的字)', own.headers['content-type'], 'application/json; charset=utf-8');

  const home = await send('GET', '/', { host: `127.0.0.1:${port}` });
  eq('不准被別的網頁框起來(X-Frame-Options)', home.headers['x-frame-options'], 'DENY');
  check("……新的瀏覽器看的那一條也有(frame-ancestors 'none')", /frame-ancestors 'none'/.test(home.headers['content-security-policy'] ?? ''), home.headers['content-security-policy']);
  eq('不准瀏覽器自己猜檔案類型', home.headers['x-content-type-options'], 'nosniff');
  server.close();
  rmSync(monitorDir, { recursive: true, force: true });
}

section('API 回的東西一定要帶伺服器產生的時間戳(AC-1 的來源)');
{
  const server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port, address } = server.address();
  eq('實際綁定位址是 127.0.0.1', address, '127.0.0.1');
  const res = await fetch(`http://127.0.0.1:${port}/api/status`);
  const json = await res.json();
  eq('HTTP 200', res.status, 200);
  check('有 generatedAt,而且是伺服器給的數字',
    Number.isFinite(json.generatedAt) && Math.abs(Date.now() - json.generatedAt) < 60_000);
  check('有 projects 陣列', Array.isArray(json.projects));
  server.close();
}

section('退出按鈕只准對儀表板列得出來的專案動手（root 是瀏覽器送來的字串）');
{
  // 造一個假的 monitor 資料夾,裡面一個案件(靠章讓它出現)
  const r = makeRepo({ files: { 'a.js': '1\n' } });
  const out = (...a) => execFileSync('git', a, { cwd: r.dir, encoding: 'utf8' }).trim();
  const root = out('rev-parse', '--show-toplevel');
  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-monitor-'));
  mkdirSync(join(monitorDir, 'checkpoints'));
  const branch = out('rev-parse', '--abbrev-ref', 'HEAD');   // 章照真的分支名寫,不寫死 main(GitHub 的機器預設 master,L24 的第二次)
  writeFileSync(join(monitorDir, 'checkpoints', `${basename(root)}__${branch}.json`), JSON.stringify({
    commit: out('rev-parse', 'HEAD'), branch, worktree: root, at: new Date().toISOString(), checks: ['test'],
  }));
  const server = createApp({ monitorDir });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const { port } = server.address();
  const post = (body) => fetch(`http://127.0.0.1:${port}/api/optout`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const stranger = mkdtempSync(join(tmpdir(), 'pm-stranger-'));
  eq('不認識的資料夾 → 400,不寫檔', (await post({ root: stranger })).status, 400);
  check('陌生資料夾裡真的沒被放東西', !existsSync(join(stranger, '.agents')) && !existsSync(join(stranger, '.claude')));
  eq('認識的專案 → 200', (await post({ root })).status, 200);
  check('記號檔真的放了', existsSync(join(root, '.agents', 'pipeline-monitor.off')));
  eq('重新加入 → 200', (await post({ root, undo: true })).status, 200);
  check('記號檔拿掉了', !existsSync(join(root, '.agents', 'pipeline-monitor.off')));
  server.close();
  for (const d of [monitorDir, stranger]) rmSync(d, { recursive: true, force: true });
  r.cleanup();
}

section('調高分級的按鈕:只准對認識的工作區、只准往上、理由必填;收回只收回自己調的');
{
  const r = makeRepo({ pkg: { name: 'x' }, files: { 'src/a.js': '1\n', 'README.md': 'r\n' } });
  const out = (...a) => execFileSync('git', a, { cwd: r.dir, encoding: 'utf8' }).trim();
  const root = out('rev-parse', '--show-toplevel');
  const name = basename(root);
  mkdirSync(join(root, '.claude'), { recursive: true });
  writeFileSync(join(root, '.claude', 'pipeline-stages.json'), JSON.stringify({ tiers: { code: ['src/'], danger: [] } }));
  writeFileSync(join(root, 'src', 'a.js'), '2\n');   // 碰到程式區 → 機器算第二級
  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-monitor-'));
  mkdirSync(join(monitorDir, 'checkpoints')); mkdirSync(join(monitorDir, 'logs'));
  copyFileSync(join(ROOT, 'stages.json'), join(monitorDir, 'stages.json'));   // 三級的預設值住在這裡
  const branch = out('rev-parse', '--abbrev-ref', 'HEAD');   // 章照真的分支名寫,不寫死 main(GitHub 的機器預設 master,L24 的第二次)
  writeFileSync(join(monitorDir, 'checkpoints', `${name}__${branch}.json`), JSON.stringify({
    commit: out('rev-parse', 'HEAD'), branch, worktree: root, at: new Date().toISOString(), checks: ['test'],
  }));
  const server = createApp({ monitorDir });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const { port } = server.address();
  const post = (body) => fetch(`http://127.0.0.1:${port}/api/tier`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const tier = async () => (await (await fetch(`http://127.0.0.1:${port}/api/status`)).json())
    .projects.find((x) => x.name === name)?.cards?.[0]?.tier;
  eq('機器算第二級(碰到程式區)', (await tier())?.machine?.id, 'T1');
  eq('不認識的工作區 → 400', (await post({ project: name, cwd: '/不存在', level: 'T2', why: 'x' })).status, 400);
  eq('沒理由 → 400', (await post({ project: name, cwd: root, level: 'T2', why: '  ' })).status, 400);
  eq('調到不比機器高的 → 400', (await post({ project: name, cwd: root, level: 'T1', why: 'x' })).status, 400);
  eq('T2 ＋ 理由 → 200', (await post({ project: name, cwd: root, level: 'T2', why: '重寫了整個上傳流程' })).status, 200);
  const after = await tier();
  check('畫面上變成「你說 T2」,機器算的還是 T1', after?.manual?.id === 'T2' && after?.machine?.id === 'T1', JSON.stringify(after?.manual));
  eq('收回 → 200', (await post({ project: name, cwd: root, retract: true })).status, 200);
  eq('收回後沒有你說的', (await tier())?.manual, null);
  eq('再收回一次 → 400(沒有東西可以收)', (await post({ project: name, cwd: root, retract: true })).status, 400);
  const log = readFileSync(join(monitorDir, 'logs', `${name}.jsonl`), 'utf8');
  check('紀錄裡兩行都是 source:human', log.includes('"event":"tier_set"') && log.includes('"event":"tier_retracted"') && !log.includes('"source":"sensor"'));
  check('沒有寫進真的 logs/', !existsSync(join(ROOT, 'logs', `${name}.jsonl`)));
  server.close();
  rmSync(monitorDir, { recursive: true, force: true });
  r.cleanup();
}

section('「你說驗收過了」按鈕:只准認識的工作區、只准驗收那一關(其他關自動辨識,AC-10);「不做了」只准認識的建議');
{
  const r = makeRepo({ pkg: { name: 'x' }, files: { 'a.js': '1\n' } });
  const out = (...a) => execFileSync('git', a, { cwd: r.dir, encoding: 'utf8' }).trim();
  const root = out('rev-parse', '--show-toplevel');
  const name = basename(root);
  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-monitor-'));
  mkdirSync(join(monitorDir, 'logs'));
  copyFileSync(join(ROOT, 'stages.json'), join(monitorDir, 'stages.json'));
  const ts = new Date().toISOString();
  writeFileSync(join(monitorDir, 'logs', `${name}.jsonl`), [
    JSON.stringify({ ts, hook: 'PostToolUse', tool: 'read_file', skill: 'chaos-check', session: 's1', cwd: root }),
    JSON.stringify({ ts, hook: 'PostToolUse', tool: 'browser_navigate', session: 's1', cwd: root }),
    JSON.stringify({ ts, event: 'suggestion', id: 'sg-9', title: 't', prompt: 'p', cwd: root, source: 'ai' }),
    JSON.stringify({ ts, event: 'suggestion', id: 'sg-10', title: '另一張建議卡', tldr: '說明', prompt: '要貼的話', cwd: root, by_session: 's1', source: 'ai' }),
  ].join('\n') + '\n');
  const server = createApp({ monitorDir });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const { port } = server.address();
  const post = (path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  eq('不認識的工作區 → 400', (await post('/api/clear', { project: name, cwd: '/沒有', stage: 'D' })).status, 400);
  eq('B(對話本身)不能按 → 400', (await post('/api/clear', { project: name, cwd: root, stage: 'B' })).status, 400);
  eq('D 不能按 → 400(由儀表板自動辨識)', (await post('/api/clear', { project: name, cwd: root, stage: 'D' })).status, 400);
  eq('E → 200', (await post('/api/clear', { project: name, cwd: root, stage: 'E' })).status, 200);
  const st = (await (await fetch(`http://127.0.0.1:${port}/api/status`)).json()).projects.find((x) => x.name === name).cards[0].stages.find((s) => s.id === 'E');
  eq('按完 E 是 done(你說驗收過了)', st.state, 'done');
  eq('不認識的建議 → 400', (await post('/api/suggest-dismiss', { project: name, id: 'sg-x' })).status, 400);
  eq('認識的建議 → 200', (await post('/api/suggest-dismiss', { project: name, id: 'sg-9' })).status, 200);
  const sgs = async () => Object.fromEntries((await (await fetch(`http://127.0.0.1:${port}/api/status`)).json()).projects.find((x) => x.name === name).suggestions.map((s) => [s.id, s]));
  let sg = await sgs();
  check('建議標成不做了', !!sg['sg-9']?.dismissedAt);
  check('另一張建議卡也在清單上且尚未收起', sg['sg-10']?.source === 'ai' && sg['sg-10']?.dismissedAt === null, JSON.stringify(sg['sg-10']));
  eq('另一張建議卡按「不做了」→ 200', (await post('/api/suggest-dismiss', { project: name, id: 'sg-10' })).status, 200);
  sg = await sgs();
  check('另一張建議卡標成不做了,而且還在清單上(收起來不是刪掉)', !!sg['sg-10']?.dismissedAt);
  server.close();
  rmSync(monitorDir, { recursive: true, force: true }); r.cleanup();
}

section('兩個分頁同時開著也不准卡死:伺服器幾秒內算過的整頁資料共用一份(generatedAt 照實是那一次的),按了按鈕馬上作廢(2026-09-22 實測:兩個分頁各自每五秒要一次,回應一次要 15～19 秒)');
{
  const r = makeRepo({ pkg: { name: 'x' }, files: { 'a.js': '1\n' } });
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: r.dir, encoding: 'utf8' }).trim();
  const name = basename(root);
  const monitorDir = mkdtempSync(join(tmpdir(), 'pm-monitor-'));
  mkdirSync(join(monitorDir, 'logs'));
  copyFileSync(join(ROOT, 'stages.json'), join(monitorDir, 'stages.json'));
  writeFileSync(join(monitorDir, 'logs', `${name}.jsonl`), JSON.stringify({ ts: new Date().toISOString(), hook: 'UserPromptSubmit', session: 's1', cwd: root, prompt: 'hi' }) + '\n');
  const server = createApp({ monitorDir });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async () => (await fetch(`${base}/api/status`)).json();
  const post = (path, body) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const a = await get();
  const again = await get();
  eq('幾秒內再要一次 → 同一份(generatedAt 是那一次算的,不是現在)', again.generatedAt, a.generatedAt);
  const many = await Promise.all(Array.from({ length: 5 }, get));
  check('五個分頁同時要 → 共用同一份,不各算一次', many.every((x) => x.generatedAt === a.generatedAt), many.map((x) => x.generatedAt).join(','));
  eq('按鈕寫入被擋下(400:不認得的工作區)不作廢', (await post('/api/clear', { project: name, cwd: '/沒有這個工作區', stage: 'E' })).status, 400);
  eq('……之後拿到的還是同一份', (await get()).generatedAt, a.generatedAt);
  eq('按鈕寫入成功(結案這個對話)→ 200', (await post('/api/close', { project: name, session: 's1', cwd: root })).status, 200);
  const after = await get();
  check('寫入成功之後馬上重算:按了看得到(對話已結案),不是幾秒前那份', after.generatedAt > a.generatedAt && !!after.projects.find((x) => x.name === name)?.sessions.find((x) => x.id === 's1')?.closedAt, JSON.stringify({ g: after.generatedAt, a: a.generatedAt }));
  server.close();
  const quick = createApp({ monitorDir, statusShareMs: 30 });
  await new Promise((res) => quick.listen(0, '127.0.0.1', res));
  const qb = `http://127.0.0.1:${quick.address().port}`;
  const q1 = await (await fetch(`${qb}/api/status`)).json();
  await new Promise((res) => setTimeout(res, 80));
  const q2 = await (await fetch(`${qb}/api/status`)).json();
  check('過了共用的時間就重算(不會一直給舊的)', q2.generatedAt > q1.generatedAt, `${q1.generatedAt} → ${q2.generatedAt}`);
  quick.close();
  rmSync(monitorDir, { recursive: true, force: true }); r.cleanup();
}

section('畫面的輪詢:上一次回來才要下一次(不疊著要);伺服器卡住要放棄、照實說連不上,之後還要再問(真的跑 ui/app.js 的 poll／pollLoop)');
{
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  check('不再用 setInterval 固定每幾秒要一次(不管上一次回來了沒)', !/setInterval\(\s*poll\b/.test(src));
  const loop = loadPollLoop();
  check('從 ui/app.js 拿得出 poll 與 pollLoop(拿不出來這一段就什麼都沒測到)', typeof loop === 'function');
  if (typeof loop === 'function') {
    // 伺服器慢(每次 40 毫秒才回),畫面每 5 毫秒就想問一次:同一時間在路上的請求不准超過一個
    const slow = await loop({ mode: 'slow', POLL_MS: 5, GIVE_UP_MS: 1000, runMs: 400 });
    eq('伺服器慢的時候,同一時間最多一個請求在路上', slow.maxInflight, 1);
    check('……而且一直有在問(不是問一次就停)', slow.calls >= 4, `問了 ${slow.calls} 次`);
    check('……拿到資料就是連得上', slow.connectedSeen.includes(true));
    // 伺服器卡住、永遠不回:等到盡頭就放棄,說連不上,然後繼續問(伺服器好了才接得回來)
    const hung = await loop({ mode: 'hung', POLL_MS: 5, GIVE_UP_MS: 30, runMs: 200 });
    check('伺服器不回 → 放棄那一次,說連不上', hung.connectedSeen.includes(false), JSON.stringify(hung));
    check('……放棄之後還會再問(不會停在那裡)', hung.calls >= 3, `問了 ${hung.calls} 次`);
    eq('……同一時間也最多一個請求在路上', hung.maxInflight, 1);
  }
}

/**
 * 把 ui/app.js 的 poll 與 pollLoop **原封不動**拿出來,配上假的 fetch 與計時器跑一段時間(L20:畫面的程式跑在瀏覽器裡,測試沒真的跑過就等於沒測)。
 * mode:slow = 每次 40 毫秒才回;hung = 永遠不回,只有被放棄(abort)才結束。回:問了幾次、同一時間最多幾個在路上、看過哪些連線狀態。
 */
function loadPollLoop() {
  const text = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const poll = text.match(/^async function poll\(\) \{\n[\s\S]*?\n\}\n/m);
  const loop = text.match(/^async function pollLoop\(\) \{\n[\s\S]*?\n\}\n/m);
  if (!poll || !loop) return null;
  return async ({ mode, POLL_MS, GIVE_UP_MS, runMs }) => {
    let calls = 0, inflight = 0, maxInflight = 0, stop = false;
    const connectedSeen = [];
    const fakeFetch = (url, { signal } = {}) => new Promise((resolve, reject) => {
      calls++; inflight++; maxInflight = Math.max(maxInflight, inflight);
      let settled = false;
      const end = (fn) => { if (settled) return; settled = true; inflight--; fn(); };
      signal?.addEventListener('abort', () => end(() => reject(new Error('放棄了'))));
      if (mode === 'slow') setTimeout(() => end(() => resolve({ ok: true, json: async () => ({ generatedAt: Date.now(), projects: [] }) })), 40);
    });
    const later = (fn, ms) => (stop ? 0 : setTimeout(fn, ms));
    const make = new Function('POLL_MS', 'GIVE_UP_MS', 'fetch', 'setTimeout', 'clearTimeout', 'AbortController', 'document', 'location', 'safeRender', 'paintFreshness',
      `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\nconst LANG = 'zh';\nlet latest = null, connected = false, bootVersion = null;\n${poll[0]}\n${loop[0]}\nreturn { pollLoop, connected: () => connected };`);
    let api;
    const paint = () => connectedSeen.push(api?.connected());
    api = make(POLL_MS, GIVE_UP_MS, fakeFetch, later, clearTimeout, AbortController, { activeElement: null }, { reload() {} }, () => {}, paint);
    api.pollLoop();
    await new Promise((res) => setTimeout(res, runMs));
    stop = true;
    await new Promise((res) => setTimeout(res, Math.max(60, GIVE_UP_MS + 20)));
    return { calls, maxInflight, connectedSeen: [...new Set(connectedSeen)] };
  };
}

/**
 * 把 ui/app.js 裡的 suggestionsBlock **原封不動**拿出來跑(L20:畫面的程式跑在瀏覽器裡,十幾支測試全綠也沒有一支真的畫過)。
 * 這個函式不碰 DOM,補上它用到的五個外部名字就能在 node 裡跑。拿不出來要紅——不准安靜地跳過。
 * ⚠️ 不把它搬成獨立的檔案給兩邊 import:常駐的儀表板服務只送它啟動那一刻白名單裡的檔案,多一個新檔,更新後沒重啟的那段時間整個畫面會載不進來。
 */
function loadSuggestionsBlock(latest) {
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const m = src.match(/^function suggestionsBlock\([^)]*\) \{\n[\s\S]*?\n\}\n/m);
  // 「這張卡收起來了沒」跟 F 工地主任共用一個 cardFolded(規格:還差什麼總表 AC-12),一起拿出來
  const cf = src.match(/^function cardFolded\(s\) \{\n[\s\S]*?\n\}\n/m);
  if (!m || !cf) return null;
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ago = (iso) => (iso ? '3 分鐘前' : '');
  const clock = (iso) => (Number.isFinite(new Date(iso).getTime()) ? '9/17 12:00' : '時間對不上');
  return new Function('esc', 'ago', 'clock', 'foldOpen', 'latest', `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${cf[0]}\n${m[0]}; return suggestionsBlock;`)(esc, ago, clock, () => false, latest);
}
const TS = '2026-09-17T04:00:00Z';
const sgCard = (o) => ({ id: 'sg_1', ts: TS, source: 'ai', title: '修徽章', tldr: '一句說明', prompt: '要貼的話', cwd: '/x', session: 's1', target: null, cut: [],
  dismissedAt: null, startedBy: null, startedIn: null, openIn: null, startedTitle: null, startedProject: null, fromTitle: '提建議的對話', supersededAt: null, ...o });

section('建議新增的對話:一張卡都沒有也要畫這一區;說明只看得到 --suggest 放的與保留天數;要開在這裡的卡掛在別頁要指路;收起來的數字要自洽（真的跑 ui/app.js 的 suggestionsBlock）', 'P5');
{
  const block = loadSuggestionsBlock({ retainDays: 90 });
  check('從 ui/app.js 拿得出 suggestionsBlock(拿不出來這一段就什麼都沒測到)', typeof block === 'function');
  if (typeof block === 'function') {
    const empty = block({ name: 'x', suggestions: [], incomingSuggestions: [] });
    check('一張都沒有也畫這一區(沒有卡跟根本沒在記長得一樣,不准整區不見)', empty.includes('建議新增的對話'), empty.slice(0, 80));
    check('講明只看得到用 --suggest 放的，且超過保留期限(90 天)會清掉', empty.includes('只看得到用 --suggest 放的') && empty.includes('90 天') && empty.includes('agy-pipeline --suggest'), empty);
    const pointed = block({ name: 'x', suggestions: [], incomingSuggestions: [{ project: 'other_repo', name: 'other repo', count: 2 }] });
    check('別的專案掛著 2 張要開在這裡的卡 → 這一頁指路過去', pointed.includes('2 張要開在這裡') && pointed.includes('#/p/other_repo'), pointed);

    const html = block({ name: 'x', incomingSuggestions: [], suggestions: [
      sgCard({ id: 'open1' }),
      sgCard({ id: 'both', startedBy: 's9', startedTitle: '照著開的對話', dismissedAt: TS }),   // 既已開始、又按過不做了:只能算一次
      sgCard({ id: 'gone', dismissedAt: TS }),
    ] });
    check('收起來的 2 張 = 已開始 1 ＋ 你說不做了 1(同一張卡不算兩次)', html.includes('收起來的 2 張（已開始 1、你說不做了 1）'), html.match(/收起來的[^<]*/)?.[0]);
    check('還沒處理的那張有「不做了」按鈕,收起來的沒有', (html.match(/data-dismiss=/g) ?? []).length === 1);
    check('標明來源為 AI 用 --suggest 放的', html.includes('AI 用 --suggest 放的'), html);
    check('被截短的卡標「已截短」', block({ name: 'x', suggestions: [sgCard({ cut: ['prompt'] })] }).includes('已截短'));
    check('空的卡講「這張卡沒有內容」,不是不畫(混沌推導:輸入畸形)', block({ name: 'x', suggestions: [sgCard({ tldr: null, prompt: '' })] }).includes('這張卡沒有內容'));

    // 收起來的數字含同名取代:每張只算一種(已開始 → 後來又提了同名的卡 → 你說不做了)
    const html2 = block({ name: 'x', incomingSuggestions: [], suggestions: [
      sgCard({ id: 'o1' }),
      sgCard({ id: 'o2', supersededAt: TS }),
      sgCard({ id: 'o3', supersededAt: TS, dismissedAt: TS }),
      sgCard({ id: 'o4', startedBy: 's9', startedTitle: '照卡開的對話', supersededAt: TS }),
      sgCard({ id: 'g1', dismissedAt: TS }),
    ] });
    check('收起來的 4 張 = 已開始 1 ＋ 後來又提了同名的卡 2 ＋ 你說不做了 1', html2.includes('收起來的 4 張（已開始 1、後來又提了同名的卡 2、你說不做了 1）'), html2.match(/收起來的[^<]*/)?.[0]);
    check('後來同名的那張:卡上講看那一張,沒有「不做了」按鈕', html2.includes('後來同一個對話又提了一張同名的卡') && (html2.match(/data-dismiss=/g) ?? []).length === 1);
    check('沒有同名的時候,摘要不多一個 0', !block({ name: 'x', suggestions: [sgCard({ dismissedAt: TS })] }).includes('後來又提了同名的卡'));

    // 程式的內部值漏到畫面上等於沒有畫面:缺欄位、怪欄位都餵一次
    const odd = [
      { name: 'x' }, { name: 'x', suggestions: null },
      { name: 'x', suggestions: [{ id: 'a' }] },
      { name: 'x', suggestions: [sgCard({ title: undefined, tldr: null, prompt: '', ts: undefined, fromTitle: null, session: null })] },
      { name: 'x', suggestions: [sgCard({ cut: ['title', 'tldr', 'prompt', 'cwd'], openIn: { project: null, name: null } }), sgCard({ id: 'b', source: 'ai', tldr: null, session: null, fromTitle: null })] },
      { name: 'x', suggestions: [sgCard({ startedBy: 's9', startedTitle: null })], incomingSuggestions: [{ project: 'o', name: null, count: 1 }] },
    ];
    const leaks = odd.map((o) => block(o)).filter((h) => /undefined|NaN|\bnull\b|\[object/.test(h));
    check('缺欄位、怪欄位都不會把 undefined／NaN／null 印到畫面上', leaks.length === 0, leaks.map((h) => h.match(/.{30}(undefined|NaN|null|\[object).{30}/s)?.[0]).join('\n      '));
  }
}

section('分級卡與存檔與蓋章卡:只看得到還沒存的時候不畫「沒有改動」那張綠臉(真的跑 ui/app.js 的 statTier／statChanges;規格:這一輪的起點 AC-4、AC-5,先講commit再講蓋章 AC-5)', 'P5');
{
  // 跟 suggestionsBlock 同一種做法:原封不動拿出來跑,補上它們用到的外部名字。拿不出來要紅——不准安靜地跳過(L20)
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const pick = (name, sig) => src.match(new RegExp(`^function ${name}\\(${sig}\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, 'm'))?.[0] ?? null;
  const one = (name) => src.match(new RegExp(`^const ${name} = .*;$`, 'm'))?.[0] ?? null;
  const code = [one('OLD_LINE'), one('mark'), pick('statChanges', 'c'), pick('statTier', 'c, p')];
  check('從 ui/app.js 拿得出 statChanges、statTier(拿不出來這一段就什麼都沒測到)', code.every(Boolean));
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ago = (iso) => (iso ? '3 分鐘前' : '');
  const cpOk = (c) => !!c?.checkpoint && c?.checkpointRelation?.state === 'ok';
  // foldOpen:檔名清單收起來的記憶(工地工班風畫面 AC-13),這裡一律當沒記過;latest:最上層的 stampHelp(commit 跟蓋章差在哪),照伺服器的做法給
  const ui = code.every(Boolean) ? new Function('esc', 'ago', 'cpOk', 'foldOpen', 'latest', `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${code.join('\n')}; return { statChanges, statTier };`)(esc, ago, cpOk, () => false, { stampHelp: STAMP_HELP }) : null;
  const empty = { total: 0, newCount: 0, uncommittedCount: 0, groups: [], unsaved: { count: 0, groups: [] }, saved: { count: 0, groups: [] } };
  // 分級卡的那幾句是伺服器照 lib/tier.mjs 的 tierLines 算好的(lines;規格:終端機與網頁說同一句)——這裡照伺服器的做法附上
  const unseen = { state: 'unseen', basis: { kind: 'head', why: 'not-found', origin: null } };
  const blind = { path: '/x', files: empty, scope: changeScope({ kind: 'head', why: 'not-found', origin: null }, ago),
                  tier: { ...unseen, lines: tierLines(unseen, { ago }) } };
  const tierHtml = ui?.statTier(blind, { name: 'p' }) ?? '';
  const filesHtml = ui?.statChanges(blind) ?? '';
  check('分級卡:看不全、不是安全的綠臉、不寫「沒有改動」', /看不全/.test(tierHtml) && !/data-tone="safe"/.test(tierHtml) && !/沒有改動/.test(tierHtml), tierHtml);
  check('存檔與蓋章卡:都 commit 了,但 commit 過、還沒蓋章的看不到——講看不到,不寫「沒有改動」',
    /<div class="big">都 commit 了<\/div>/.test(filesHtml) && /這裡看不到（找不到這一輪開始時的版本）/.test(filesHtml) && !/沒有改動/.test(filesHtml), filesHtml);
  const moved = { path: '/x', files: empty, scope: changeScope({ kind: 'origin', why: null, moved: true, origin: { at: '2026-09-22T01:00:00Z', from: 'prompt', sessions: 1 } }, ago) };
  const movedHtml = ui?.statChanges(moved) ?? '';
  check('這一輪中間切過分支、現在跟開始時一樣:看不全,不寫「沒有改動」', /看不全/.test(movedHtml) && /切過分支/.test(movedHtml) && !/沒有改動/.test(movedHtml), movedHtml);
  const eight = changeScope({ kind: 'origin', why: null, commits: 8, origin: { at: '2026-09-22T01:00:00Z', from: 'A' } }, ago);
  const scaleHtml = ui?.statChanges({ path: '/x', scope: eight, scale: { median: 2, max: 20 }, lines: cardLines({ scale: { median: 2, max: 20 }, commitsNote: eight.commitsNote, dirty: 0 }),
    files: { total: 22, newCount: 0, uncommittedCount: 0, groups: [], unsaved: { count: 0, groups: [] }, saved: { count: 22, groups: [] } } }) ?? '';
  check('比例尺講「一次存檔」,而且講這裡是 8 次存檔加起來的(L6);收在「commit 跟蓋章差在哪？」裡',
    /<details class="why"[^>]*><summary>commit 跟蓋章差在哪？<\/summary>[\s\S]*一次存檔（commit）通常 2 個[\s\S]*8 次存檔加起來[\s\S]*<\/details>/.test(scaleHtml), scaleHtml);
  // 案件首頁(Oscar 第一個看到的畫面)也不准把「看不全」講成「沒有待檢查的檔案」
  const ovSrc = [pick('focusOf', 'p'), pick('overview', 'p')];
  check('從 ui/app.js 拿得出 focusOf、overview', ovSrc.every(Boolean));
  // overview 要讀伺服器給的保留天數(「N 天內沒有結案的對話」;規格:90天清空之後的說法 AC-3)
  // foldOpen:已結案收起來的記憶(工地工班風畫面 AC-1),這裡一律當沒記過
  const ov = ovSrc.every(Boolean) ? new Function('esc', 'ago', 'cpOk', 'latest', 'foldOpen', `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${ovSrc.join('\n')}; return overview;`)(esc, ago, cpOk, { retainDays: RETAIN_DAYS }, () => false) : null;
  const ovCard = { path: '/x', ladder: { uncommitted: 0 }, checkpoint: null, files: empty, scope: blind.scope };
  const ovHtml = ov?.({ name: 'p', mainRoot: '/x', cards: [ovCard], sessions: [{ id: 's1', title: '調標籤', lastTs: '2026-09-22T01:00:00Z', closedAt: null, card: ovCard }] }) ?? '';
  check('案件首頁:看不全,不寫「沒有待檢查的檔案」', /看不全/.test(ovHtml) && !/沒有待檢查的檔案/.test(ovHtml), ovHtml.slice(0, 600));
  // 常駐服務還沒重啟(這一版以前的伺服器不給「還沒 commit 的是哪些」):不拿標了還沒存的那幾個硬湊(那一份會漏),講服務還在跑舊的程式
  const old = ui?.statChanges({ path: '/x', files: { total: 3, newCount: 0, uncommittedCount: 1, groups: [] }, scope: blind.scope }) ?? '';
  check('舊的服務沒給還沒 commit 的那一份:講服務還在跑舊的程式,不當掉、不湊數字(規格:先講commit再講蓋章 AC-10)',
    /服務還在跑舊的程式/.test(old) && !/class="num"/.test(old) && !/undefined|NaN|\bnull\b/.test(old), old);
  check('畫面不 import 新檔(常駐服務只送啟動那一刻白名單裡的檔案,多一個新檔,重啟之前整個畫面載不進來)',
    !/from '\/scope\.mjs'/.test(src) && [...src.matchAll(/^import .* from '([^']+)'/gm)].every((m) => m[1] === '/freshness.mjs'), [...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]).join(','));

  // 從 main 併進來、這一輪沒算的檔(規格:併進來的不算這一輪 AC-5):0 的時候不畫「沒有改動」、不講「一模一樣」——檔案已經跟開始時不一樣了
  const mergedBase = (extra) => ({ kind: 'origin', why: null, moved: true, merged: 22, origin: { at: '2026-11-03T02:00:00Z', from: 'A', sessions: null }, ...extra });
  const onlyMerged = { path: '/x', files: empty, scope: changeScope(mergedBase(), ago) };
  const onlyHtml = ui?.statChanges(onlyMerged) ?? '';
  check('存檔與蓋章卡:只有從 main 併進來的 → 大字「這一輪沒有改動」,底下講另外 22 個從 main 併進來,不寫「沒有改動」「看不全」「一模一樣」',
    /<div class="big">這一輪沒有改動<\/div>/.test(onlyHtml) && /另外 22 個檔是從 main 併進來的，沒看到這個對話動過，不算這一輪/.test(onlyHtml)
    && !/<div class="big">(沒有改動|看不全)<\/div>/.test(onlyHtml) && !/一模一樣/.test(onlyHtml), onlyHtml);
  const g1 = [{ dir: 'src', items: [{ name: 'a.js', isNew: false, uncommitted: null }] }];
  const mine = { total: 1, newCount: 0, uncommittedCount: 0, groups: g1, unsaved: { count: 0, groups: [] }, saved: { count: 1, groups: g1 } };
  const bothHtml = ui?.statChanges({ path: '/x', files: mine, scope: changeScope(mergedBase(), ago) }) ?? '';
  check('自己有改的(都 commit 了):照舊「1 個檔案還沒蓋章」,清單底下另起一行講 22 個從 main 併進來',
    /<span class="num">1<\/span>/.test(bothHtml) && /a\.js/.test(bothHtml) && /<div class="hint">另外 22 個檔是從 main 併進來的，沒看到這個對話動過，不算這一輪。<\/div>/.test(bothHtml), bothHtml);
  const dirtyHtml = ui?.statChanges({ path: '/x', files: { ...mine, uncommittedCount: 1, unsaved: { count: 1, groups: g1 }, saved: { count: 0, groups: [] } }, scope: changeScope(mergedBase(), ago) }) ?? '';
  check('還有沒 commit 的:那一張也講 22 個從 main 併進來', /個檔案還沒 commit/.test(dirtyHtml) && /另外 22 個檔是從 main 併進來的/.test(dirtyHtml), dirtyHtml);
  const stampedHtml = ui?.statChanges({ path: '/x', files: empty, scope: changeScope({ kind: 'checkpoint', merged: 3 }, ago) }) ?? '';
  check('蓋章之後才併進來的:講它們在這個資料夾還沒跑過檢查,不講「跟蓋章時一模一樣」',
    /蓋章之後從 main 併進來的，沒看到這個對話動過，不算這一輪；它們在這個資料夾還沒跑過檢查/.test(stampedHtml) && !/一模一樣/.test(stampedHtml), stampedHtml);
  const ovMerged = { path: '/x', ladder: { uncommitted: 0 }, checkpoint: null, files: empty, scope: onlyMerged.scope };
  const ovMergedHtml = ov?.({ name: 'p', mainRoot: '/x', cards: [ovMerged], sessions: [{ id: 's1', title: '主任第三段', lastTs: '2026-11-03T02:00:00Z', closedAt: null, card: ovMerged }] }) ?? '';
  check('案件首頁:只有從 main 併進來的 → 講這一輪沒有待檢查的、另外 22 個從 main 併進來,不寫「沒有待檢查的檔案」「看不全」',
    /這一輪沒有待檢查的檔案；另外 22 個從 main 併進來/.test(ovMergedHtml) && !/<div>沒有待檢查的檔案<\/div>/.test(ovMergedHtml) && !/看不全/.test(ovMergedHtml), ovMergedHtml.slice(0, 800));
  const ovMine = { ...ovMerged, files: mine };
  const ovMineHtml = ov?.({ name: 'p', mainRoot: '/x', cards: [ovMine], sessions: [{ id: 's1', title: '主任第三段', lastTs: '2026-11-03T02:00:00Z', closedAt: null, card: ovMine }] }) ?? '';
  check('案件首頁:自己有 1 個 → 「1 個檔案還沒檢查（另外 22 個從 main 併進來）」', /1 個檔案還沒檢查（另外 22 個從 main 併進來）/.test(ovMineHtml), ovMineHtml.slice(0, 800));
}

section('存檔與蓋章卡:先講 commit 了沒,都 commit 了才講還沒蓋章;問不到不講成都 commit 了;不打勾、不變綠(真的跑 ui/app.js 的 statChanges;規格:先講commit再講蓋章 AC-1、AC-3~AC-8)', 'P10');
{
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const pick = (name, sig) => src.match(new RegExp(`^function ${name}\\(${sig}\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, 'm'))?.[0] ?? null;
  const one = (name) => src.match(new RegExp(`^const ${name} = .*;$`, 'm'))?.[0] ?? null;
  const code = [one('OLD_LINE'), one('mark'), pick('statChanges', 'c')];
  check('從 ui/app.js 拿得出 statChanges(拿不出來這一段就什麼都沒測到)', code.every(Boolean));
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ago = (iso) => (iso ? '3 分鐘前' : '');
  const draw = code.every(Boolean) ? new Function('esc', 'ago', 'foldOpen', 'latest', `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${code.join('\n')}; return statChanges;`)(esc, ago, () => false, { stampHelp: STAMP_HELP }) : () => '';
  const g = (dir, ...names) => ({ dir, items: names.map((n) => ({ name: n, isNew: n.startsWith('new'), uncommitted: null })) });
  const many = (n, p = 'f') => Array.from({ length: n }, (_, i) => `${p}${i}.md`);
  const fl = ({ total, unsaved, saved }) => ({ total, newCount: 0, uncommittedCount: null, groups: [], unsaved, saved });
  const stamped = changeScope({ kind: 'checkpoint', why: null, origin: null, commits: 4 }, ago);
  const card = (scope, files, dirty) => draw({ path: '/x', scope, files, lines: cardLines({ dirty }) });
  // Oscar 10/29 第一張截圖那一刻:蓋章之後改過 23 個,其中 3 個沒 commit
  const p1 = card(stamped, fl({ total: 23, unsaved: { count: 3, groups: [g('根目錄', 'config.json'), g('suite', 'a.py', 'new-b.py')] }, saved: { count: 20, groups: [g('docs', ...many(20))] } }), 3);
  check('AC-7:標題「存檔與蓋章」、小字「commit 了沒、蓋章了沒」;「未檢查清單」與舊的小標都不見了',
    /<h3 class="ctitle">存檔與蓋章<\/h3><div class="label">commit 了沒、蓋章了沒<\/div>/.test(p1) && !/未檢查清單|還沒重新檢查的檔案|含已存檔的/.test(p1), p1);
  check('AC-1:大字是還沒 commit 的 3 個', /<span class="num">3<\/span><span class="unit">個檔案還沒 commit<\/span>/.test(p1), p1);
  const fold = p1.match(/<details class="more" data-fold="saved\|\/x">[\s\S]*?<\/details>/)?.[0] ?? '';
  const outside = p1.replace(fold, '');
  check('AC-1:清單列那 3 個,新檔照舊標;已經 commit 的不混在外面', ['config.json', 'a.py', 'new-b.py · 新檔案'].every((n) => outside.includes(n)) && !outside.includes('f0.md'), outside);
  check('AC-1:「其中 N 個還沒存進保險箱」那一行不再出現', !/其中|保險箱/.test(p1), p1);
  check('AC-3:「另外 20 個已經 commit、還沒蓋章」收著(沒有 open),點開列那 20 個',
    /<summary>另外 20 個已經 commit、還沒蓋章<\/summary>/.test(fold) && !/data-fold="saved\|\/x" open/.test(fold) && fold.includes('f19.md'), fold || p1);
  const only = card(stamped, fl({ total: 3, unsaved: { count: 3, groups: [g('src', 'a', 'b', 'c')] }, saved: { count: 0, groups: [] } }), 3);
  check('AC-3:已經 commit 的是 0 → 那一行不出現', !/另外/.test(only), only);
  // 第二張截圖那一刻:都 commit 了,蓋章之後改過 23 個
  const p2 = card(stamped, fl({ total: 23, unsaved: { count: 0, groups: [] }, saved: { count: 23, groups: [g('docs', ...many(23))] } }), 0);
  check('AC-4:都 commit 了 → 大字「23 個檔案還沒蓋章」,底下講是蓋章之後改的、在那個資料夾跑哪個指令',
    /<span class="num">23<\/span><span class="unit">個檔案還沒蓋章<\/span>/.test(p2) && /都 commit 了，這些是蓋章之後改的。要蓋章：在那個資料夾跑 <code>agy-pipeline --checkpoint<\/code>/.test(p2), p2);
  check('AC-4:清單照舊只露前 5 個,其餘收進「還有 18 個檔案」', /<summary>還有 18 個檔案<\/summary>/.test(p2) && p2.includes('f4.md'), p2);
  const again = card(stamped, fl({ total: 0, unsaved: { count: 0, groups: [] }, saved: { count: 0, groups: [] } }), 0);
  check('AC-4:重新蓋章之後照舊「沒有改動」「現在的檔案跟蓋章時一模一樣」', /<div class="big">沒有改動<\/div>/.test(again) && /現在的檔案跟蓋章時一模一樣/.test(again), again);
  check('P10:三種都不打勾、不畫安全的綠', [p1, p2, again].every((h) => !/✅|✓|data-tone="safe"/.test(h) && /data-tone="change"/.test(h)));
  // AC-5:沒有能用的章、找得到這一輪的起點
  const own = changeScope({ kind: 'origin', why: null, origin: { at: '2026-09-22T01:00:00Z', from: 'prompt', sessions: 1 } }, ago);
  const o1 = card(own, fl({ total: 2, unsaved: { count: 1, groups: [g('src', 'a.js')] }, saved: { count: 1, groups: [g('src', 'b.js')] } }), 1);
  check('AC-5:沒有能用的章、還有沒 commit 的 →「另外 1 個已經 commit、還沒蓋章(只算這一輪改的)」', /另外 1 個已經 commit、還沒蓋章（只算這一輪改的）/.test(o1), o1);
  const o2 = card(own, fl({ total: 2, unsaved: { count: 0, groups: [] }, saved: { count: 2, groups: [g('src', 'a.js', 'b.js')] } }), 0);
  check('AC-5:沒有能用的章、都 commit 了 → 講還沒有能用的章、只算這一輪', /個檔案還沒蓋章/.test(o2) && /都 commit 了，還沒有能用的章；這裡只算這一輪改的/.test(o2), o2);
  check('AC-8:從哪一刻算起收在說明裡', /<details class="why"[\s\S]*這個對話第一句話[\s\S]*<\/details>/.test(o2), o2);
  // AC-5:找不到這一輪的起點、還有沒 commit 的;一個 commit 都沒有
  const lost = changeScope({ kind: 'head', why: 'not-found', origin: null }, ago);
  const b1 = card(lost, fl({ total: 2, unsaved: { count: 2, groups: [g('src', 'a.js', 'b.js')] }, saved: { count: 0, groups: [] } }), 2);
  check('AC-5:找不到起點 → 講 commit 過、還沒蓋章的看不到,不寫「另外 0 個」',
    /commit 過、還沒蓋章的有哪些，這裡看不到（找不到這一輪開始時的版本）/.test(b1) && !/另外/.test(b1), b1);
  const none = changeScope({ kind: 'head', why: 'no-commits', origin: null }, ago);
  const n1 = card(none, fl({ total: 2, unsaved: { count: 2, groups: [g('src', 'a.js', 'b.js')] }, saved: { count: 0, groups: [] } }), 2);
  check('AC-5:一個 commit 都沒有 → 加一句還沒有東西可以蓋章', /還沒有任何 commit，所以也還沒有東西可以蓋章/.test(n1), n1);
  // AC-6:問不到哪些還沒 commit
  const unk = card(stamped, fl({ total: 5, unsaved: null, saved: null }), null);
  check('AC-6:問不到 → 大字問不到、講問不到;不講都 commit 了、也不講還沒蓋章',
    /<div class="big">問不到<\/div>/.test(unk) && /問不到你有沒有還沒 commit 的檔案。/.test(unk) && !/都 commit 了|個檔案還沒蓋章|個檔案還沒 commit/.test(unk), unk);
  // AC-8:最下面收著「commit 跟蓋章差在哪？」
  const help = p1.match(/<details class="why" data-fold="why\|\/x\|changes">[\s\S]*?<\/details>/)?.[0] ?? '';
  check('AC-8:「commit 跟蓋章差在哪？」預設收著,三句說明照伺服器給的印,蓋章的指令標成指令、接著講全綠不等於功能正確',
    /<summary>commit 跟蓋章差在哪？<\/summary>/.test(help) && help.includes(STAMP_HELP.commit) && help.includes(STAMP_HELP.order)
      && help.includes('蓋章（<code>agy-pipeline --checkpoint</code>）') && help.includes(GREEN_IS_NOT_CORRECT), help || p1);
  check('AC-8:全部改了幾個收在裡面(蓋章之後的改動:23 個)', help.includes('蓋章之後的改動：23 個檔案。'), help);
  const leaks = [p1, only, p2, again, o1, o2, b1, n1, unk].filter((h) => /undefined|NaN|\bnull\b|\[object/.test(h));
  check('每一種都不把 undefined／null／NaN 印到畫面上', leaks.length === 0, leaks.join('\n---\n'));
}

section('還原點那一行照實講:有沒 commit 的才說會丟掉幾個、問不到講問不到、一個都沒有不掛 ⚠️;舊的服務沒給那一句照以前提醒(真的跑 ui/app.js 的 statRestore;規格:先講commit再講蓋章 AC-9、AC-10)', 'P10');
{
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const pick = (name, sig) => src.match(new RegExp(`^function ${name}\\(${sig}\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, 'm'))?.[0] ?? null;
  const one = (name) => src.match(new RegExp(`^const ${name} = .*;$`, 'm'))?.[0] ?? null;
  const code = [one('OLD_LINE'), one('cpOk'), pick('statRestore', 'c')];
  check('從 ui/app.js 拿得出 statRestore(拿不出來這一段就什麼都沒測到)', code.every(Boolean));
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const draw = code.every(Boolean) ? new Function('esc', 'ago', 'clock', 'foldOpen', `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${code.join('\n')}; return statRestore;`)(esc, () => '17 小時前', () => '10/28 16:55', () => false) : () => '';
  const base = { path: '/x', checkpoint: { commit: 'a'.repeat(40), at: '2026-10-28T08:55:00Z', checks: ['lint', 'test'] },
                 checkpointRelation: { state: 'ok', commitsAfter: 4 }, backupBranch: '備份-2026-10-29-0931', cpVersion: null };
  const at = (dirty, lines = cardLines({ stamped: true, relation: base.checkpointRelation, dirty })) => draw({ ...base, dirty, lines });
  const three = at(3);
  check('3 個沒 commit → ⚠️ 回去會丟掉你還沒 commit 的 3 個檔案', /<div class="hint warn">⚠️ 回去會丟掉你還沒 commit 的 3 個檔案<\/div>/.test(three), three);
  const zero = at(0);
  check('0 個 →「現在沒有還沒 commit 的檔案」,不帶 ⚠️、不說會丟掉',
    /<div class="hint">現在沒有還沒 commit 的檔案<\/div>/.test(zero) && !/會丟掉/.test(zero), zero);
  const unknown = at(null);
  check('問不到 → ⚠️ 問不到你有沒有還沒 commit 的檔案(問不到 ≠ 沒有)', /<div class="hint warn">⚠️ 問不到你有沒有還沒 commit 的檔案<\/div>/.test(unknown), unknown);
  check('複製回去的指令照舊在(含 cd、先留備份分支)', /data-copy="cd &quot;\/x&quot; &amp;&amp; git branch 備份-2026-10-29-0931 &amp;&amp; git reset --hard aaaaaaa"/.test(zero), zero);
  const { restoreUnsaved, unsavedWhether, ...oldLines } = cardLines({ stamped: true, relation: base.checkpointRelation, dirty: 0 });
  const old = at(0, oldLines);
  check('舊的服務沒給那一句 → 不知道有沒有,照以前提醒;不印 undefined', /⚠️ 回去會丟掉還沒 commit 的東西/.test(old) && !/undefined|\bnull\b/.test(old), old);
  // 頁面最上面那一條:這一版以前的服務有 sharedLines、沒有 stampHelp——只看 sharedLines 認不出來(AC-10)
  const banner = src.match(/^function oldServerBanner\(\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  const bannerOf = (latest) => (banner ? new Function('latest', `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${banner}; return oldServerBanner();`)(latest) : '');
  check('從 ui/app.js 拿得出 oldServerBanner', !!banner);
  check('上一版的服務(有 sharedLines、沒有 stampHelp)→ 最上面講服務還在跑舊的程式', /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {} })));
  check('這一版的服務 → 不講', bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true, brief: { clear: true, groups: [], zones: [] }, briefVisualSupport: true, contextScaleSupport: true, contextGaugeSupport: true, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }) === '');
}

section('舊的服務認得出來:「還差什麼」那一版以前的服務(有 stampHelp、沒有 todo)要重啟那一句講不出來 → 每一頁最上面講服務還在跑舊的程式(規格:還差什麼總表 AC-7,魔鬼教官第二輪)', 'P2');
{
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const banner = src.match(/^function oldServerBanner\(\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  const bannerOf = (latest) => (banner ? new Function('latest', `const zhEn = (zh) => zh;\n${banner}; return oldServerBanner();`)(latest) : '');
  check('從 ui/app.js 拿得出 oldServerBanner', !!banner);
  check('必抓:有 stampHelp、沒有 todo → 每一頁最上面講服務還在跑舊的程式', /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP })));
  check('必抓:有 todo 但沒有 guardSupport（v0.1 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] } })));
  check('必抓:有 guardSupport 但沒有 precheckSupport（v0.2 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true })));
  check('必抓:有 precheckSupport 但沒有 escalateSupport（v0.3 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true })));
  check('必抓:有 escalateSupport 但沒有 conflictSupport（v0.8 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true })));
  check('必抓:有 conflictSupport 但沒有 brief（v0.10 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true })));
  check('必抓:有 brief 但沒有 contextScaleSupport（v0.11 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true, brief: { clear: true, groups: [] } })));
  check('必抓:有 contextScaleSupport 但沒有 taskBoardSupport（v0.14 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true, brief: { clear: true, groups: [] }, contextScaleSupport: true })));
  check('必抓:有 taskBoardSupport 但沒有 taskEntryMergeSupport（v0.15 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true, brief: { clear: true, groups: [] }, contextScaleSupport: true, taskBoardSupport: true })));
  check('必抓:有 taskEntryMergeSupport 但沒有 contextGaugeSupport（v0.16 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true, brief: { clear: true, groups: [] }, contextScaleSupport: true, taskBoardSupport: true, taskEntryMergeSupport: true })));
  check('必抓:有 contextGaugeSupport 但沒有 briefVisualSupport（v0.19 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true, brief: { clear: true, groups: [] }, contextScaleSupport: true, contextGaugeSupport: true, taskBoardSupport: true, taskEntryMergeSupport: true })));
  check('必抓:有 briefVisualSupport 但沒有 taskUnlistedSupport（v0.26 舊服務）→ 每一頁最上面講服務還在跑舊的程式',
    /--serve-restart/.test(bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true, brief: { clear: true, groups: [], zones: [] }, briefVisualSupport: true, contextScaleSupport: true, contextGaugeSupport: true, taskBoardSupport: true, taskEntryMergeSupport: true })));
  check('必放:有全部旗標含 taskUnlistedSupport → 不講', bannerOf({ projects: [], sharedLines: {}, stampHelp: STAMP_HELP, todo: { projects: [] }, guardSupport: true, precheckSupport: true, escalateSupport: true, conflictSupport: true, brief: { clear: true, groups: [], zones: [] }, briefVisualSupport: true, contextScaleSupport: true, contextGaugeSupport: true, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }) === '');
}

section('案件頁「誠實任務板」（taskBoardBlock）與三態任務入口整併（AC-1/AC-2）：舊服務降級、empty 不早退吞卡、無 % 與無綠燈背書', 'P10');
{
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const code = src.match(/^function taskBoardBlock\(p\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  const sgCode = src.match(/^function suggestionsBlock\([^)]*\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  const cfCode = src.match(/^function cardFolded\(s\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  const semCode = src.match(/^function serverEntryMode\(p\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  const ppCode = src.match(/^function projectPage\(name\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  const oldLine = src.match(/^const OLD_LINE = .*;$/m)?.[0] ?? '';
  check('從 ui/app.js 拿得出 taskBoardBlock／suggestionsBlock／projectPage', Boolean(code && sgCode && cfCode && semCode && ppCode));
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ago = (iso) => (iso ? '3 分鐘前' : '');
  const stub = () => '';
  const drawWith = (latest, p, fold = (_k, d) => d) => (code && sgCode && cfCode ? new Function('latest', 'p', 'esc', 'ago', 'foldOpen', 'overview', 'optOutLine', 'whiteboard', 'sessionList',
    `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${oldLine}\n${cfCode}\n${sgCode}\n${code}\n${semCode}\n${ppCode}\nreturn { tb: taskBoardBlock(p), page: projectPage(p.name) };`)(
    latest, p, esc, ago, fold, stub, stub, stub, stub,
  ) : { tb: '', page: '' });
  const oldHtml = drawWith({ projects: [] }, { name: 'p' }).tb;
  check('舊服務缺 taskBoardSupport → 任務板區塊顯示 OLD_LINE', oldHtml.includes('誠實任務板') && oldHtml.includes('服務還在跑舊的程式'), oldHtml);

  // v0.15.0 舊服務：有 taskBoardSupport 但缺 taskEntryMergeSupport → 區塊也報 OLD_LINE 且 projectPage 不收折建議卡（預審 #6）
  const v15Project = {
    name: 'p',
    suggestions: [sgCard({ id: 'open-v15', title: '舊服務不能被收起來的卡' })],
    taskBoard: { state: 'ok', total: 0, counts: {}, columns: { blocked: [], ready: [], 'spec-waiting': [], 'in-progress': [], 'wrap-up': [], archived: [], unknown: [] } },
  };
  const v15Res = drawWith({ projects: [v15Project], taskBoardSupport: true }, v15Project);
  check('v0.15.0 舊服務缺 taskEntryMergeSupport → taskBoardBlock 顯示 OLD_LINE 且不自行反推模式',
    v15Res.tb.includes('服務還在跑舊的程式') && v15Res.page.includes('建議新增的對話') && v15Res.page.includes('舊服務不能被收起來的卡'), v15Res.tb);

  // v0.26 舊服務：有 taskBoardSupport 與 taskEntryMergeSupport 但缺 taskUnlistedSupport → 區塊報 OLD_LINE 且 projectPage 不吞掉建議卡（預審 #1）
  const v26Project = {
    name: 'p',
    suggestions: [sgCard({ id: 'open-v26', title: 'v0.26 舊服務不能被吞掉的卡' })],
    taskBoard: { state: 'ok', entryMode: 'task-board', total: 0, counts: {}, columns: { blocked: [], ready: [], 'spec-waiting': [], 'in-progress': [], 'wrap-up': [], archived: [], unknown: [] } },
  };
  const v26Res = drawWith({ projects: [v26Project], taskBoardSupport: true, taskEntryMergeSupport: true }, v26Project);
  check('v0.26 舊服務缺 taskUnlistedSupport → taskBoardBlock 顯示 OLD_LINE 且保留建議卡',
    v26Res.tb.includes('服務還在跑舊的程式') && v26Res.page.includes('建議新增的對話') && v26Res.page.includes('v0.26 舊服務不能被吞掉的卡'), v26Res.page);

  // task-board 模式下 0 未開始、0 歷史卡：預設收折單行折疊列、不畫獨立「建議新增的對話」區塊
  const okTb = (o = {}) => ({
    state: 'ok', entryMode: 'task-board', total: 2, ignoredManualFields: true,
    counts: { blocked: 0, ready: 1, 'spec-waiting': 0, 'in-progress': 0, 'wrap-up': 0, archived: 1, unknown: 0 },
    columns: {
      blocked: [],
      ready: [{ id: 'T2', title: '可開工項', epic: 'E1', spec: 's2', column: 'ready', reason: '無前置', warnings: [], canCopy: true, copyPrompt: 'run T2', copyLabel: '複製開工交辦' }],
      'spec-waiting': [], 'in-progress': [], 'wrap-up': [],
      archived: [{ id: 'T1', title: '已歸檔項', spec: 's1', column: 'archived', reason: '已歸檔', warnings: [], canCopy: false }],
      unknown: [],
    },
    ...o,
  });
  const pClean = { name: 'p', suggestions: [], incomingSuggestions: [], taskBoard: okTb() };
  const tbRes = drawWith({ projects: [pClean], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pClean);
  check('任務板畫出 6 欄數量、忽略手寫狀態註記、無 % 百分比、無綠燈或 ✅',
    tbRes.tb.includes('共 2 項') && tbRes.tb.includes('data-copy="run T2"') && tbRes.tb.includes('已忽略任務清單內的手寫狀態')
    && !tbRes.tb.includes('%') && !/[✅✓]/.test(tbRes.tb), tbRes.tb);
  check('有任務板且 0 未開始、0 歷史卡 → 單一主力區塊、保留「紀錄裡 0 張」預設收折列、不畫獨立建議新增的對話',
    tbRes.page.includes('data-fold="sg-hist|p"') && !tbRes.page.includes('data-fold="sg-hist|p" open')
    && tbRes.page.includes('歷史建議卡（--suggest）：紀錄裡 0 張') && !tbRes.page.includes('建議新增的對話'), tbRes.page);

  // 有歷史建議卡、0 未開始：摘要精確計算並保留完整舊卡，支援 localStorage 展開記憶
  const pHist = {
    name: 'p',
    suggestions: [sgCard({ id: 'h1', title: '曾開過的卡', startedBy: 's9', startedTitle: '已開對話' }), sgCard({ id: 'h2', title: '說不做的卡', dismissedAt: TS })],
    incomingSuggestions: [],
    taskBoard: okTb(),
  };
  const histClosed = drawWith({ projects: [pHist], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pHist);
  const histOpened = drawWith({ projects: [pHist], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pHist, (k, d) => (k === 'sg-hist|p' ? true : d));
  check('0 未開始但有 2 張歷史卡 → 預設收折列顯示真實分類張數且展開保留全部舊卡',
    histClosed.page.includes('歷史建議卡（--suggest）：目前 0 張未開始 · 已收起 2 張（已開始 1、你說不做了 1）')
    && !histClosed.page.includes('data-fold="sg-hist|p" open')
    && histOpened.page.includes('data-fold="sg-hist|p" open')
    && histOpened.page.includes('曾開過的卡') && histOpened.page.includes('說不做的卡'), histClosed.page);

  // 仍有未開始卡或 incomingSuggestions（且已收起為 0）：不可收進預設折疊列，且必帶保留期誠實說明（預審 #7）
  const pOpen = {
    name: 'p',
    suggestions: [sgCard({ id: 'o1', title: '待清理卡' })],
    incomingSuggestions: [{ project: 'q', name: 'Q', count: 1 }],
    taskBoard: okTb(),
  };
  const openRes = drawWith({ projects: [pOpen], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pOpen);
  check('仍有未開始卡或他專案待開卡 → 直接展開待清理子區、含 data-dismiss 與保留期誠實說明',
    openRes.page.includes('待清理建議卡（--suggest）') && openRes.page.includes('待清理卡')
    && openRes.page.includes('data-dismiss="o1"') && openRes.page.includes('保留期限（90 天）')
    && openRes.page.includes('#/p/q') && !openRes.page.includes('data-fold="sg-hist|p"'), openRes.page);

  // empty 任務板（tasks: []）不早退吞卡（預審 #4）
  const pEmpty = {
    name: 'p',
    suggestions: [sgCard({ id: 'oe', title: '空任務板也要看得到的舊卡' })],
    incomingSuggestions: [],
    taskBoard: { state: 'empty', entryMode: 'task-board', note: '任務清單裡目前沒有任何任務（tasks 為空）。', total: 0, unlistedCount: 0, counts: {}, columns: {}, errors: [] },
  };
  const emptyRes = drawWith({ projects: [pEmpty], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pEmpty);
  check('empty 任務板不早退吞掉底部待清理建議卡（預審 #4）',
    emptyRes.page.includes('任務清單裡目前沒有任何任務') && emptyRes.page.includes('待清理建議卡（--suggest）') && emptyRes.page.includes('空任務板也要看得到的舊卡'), emptyRes.page);

  // empty 任務板但有未入表活對話：保留 empty note、畫出欄位與未入表卡片且仍保留底部建議卡
  const pEmptyUnlisted = {
    name: 'p',
    suggestions: [sgCard({ id: 'oeu', title: 'empty+unlisted 底部舊卡' })],
    incomingSuggestions: [],
    taskBoard: {
      state: 'empty', entryMode: 'task-board', note: '任務清單裡目前沒有任何任務（tasks 為空）。',
      total: 0, unlistedCount: 1,
      counts: { blocked: 0, ready: 0, 'spec-waiting': 0, 'in-progress': 1, 'wrap-up': 0, archived: 0, unknown: 0 },
      columns: {
        blocked: [], ready: [], 'spec-waiting': [],
        'in-progress': [{ id: null, unlisted: true, closedState: null, title: '直接開工對話', column: 'in-progress', reason: '進行中對話（尚未寫規格或改動檔案）', warnings: [], sessionId: 's-eu', canCopy: false }],
        'wrap-up': [], archived: [], unknown: [],
      },
      errors: [],
    },
  };
  const emptyUnlistedRes = drawWith({ projects: [pEmptyUnlisted], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pEmptyUnlisted);
  check('empty 有未入表活對話 → 保留空清單說明、畫出未入表卡片（data-unlisted="1"）與底部建議卡',
    emptyUnlistedRes.page.includes('任務清單裡目前沒有任何任務')
    && emptyUnlistedRes.page.includes('任務表 0 項')
    && emptyUnlistedRes.page.includes('未入表活對話 1 個')
    && emptyUnlistedRes.page.includes('data-unlisted="1"')
    && emptyUnlistedRes.page.includes('未入表對話')
    && emptyUnlistedRes.page.includes('#/p/p/s/s-eu')
    && !emptyUnlistedRes.page.includes('tb-copy')
    && emptyUnlistedRes.page.includes('empty+unlisted 底部舊卡'),
    emptyUnlistedRes.page);

  // ok 任務板含未入表對話（一般、已結案未存、已結案問不到）
  const pOkUnlisted = {
    name: 'p',
    suggestions: [],
    incomingSuggestions: [],
    taskBoard: okTb({
      unlistedCount: 3,
      counts: { blocked: 0, ready: 1, 'spec-waiting': 0, 'in-progress': 1, 'wrap-up': 1, archived: 1, unknown: 1 },
      columns: {
        ...okTb().columns,
        'in-progress': [{ id: null, unlisted: true, closedState: null, title: '主線巡檢對話', column: 'in-progress', reason: 'AI 執行中', warnings: [], sessionId: 'su-1', canCopy: false }],
        'wrap-up': [{ id: null, unlisted: true, closedState: 'unfinished', title: '未存檔結案對話', column: 'wrap-up', reason: '已結案但工作區仍有未存或未併改動', warnings: [], sessionId: 'su-2', canCopy: false }],
        unknown: [{ id: null, unlisted: true, closedState: 'unknown', title: '問不到結案對話', column: 'unknown', reason: '問不到有沒有沒存的檔案', warnings: [], sessionId: 'su-3', canCopy: false }],
      },
    }),
  };
  const okUnlistedRes = drawWith({ projects: [pOkUnlisted], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pOkUnlisted);
  check('ok 含未入表活對話 → 分開總覽「共 2 項」「未入表活對話 3 個」、標明三種未入表徽章、無複製鈕且無 % 或 ✅',
    okUnlistedRes.tb.includes('共 2 項')
    && okUnlistedRes.tb.includes('未入表活對話 3 個')
    && okUnlistedRes.tb.includes('未入表對話')
    && okUnlistedRes.tb.includes('已結案未存／未併')
    && okUnlistedRes.tb.includes('已結案問不到')
    && okUnlistedRes.tb.includes('#/p/p/s/su-1')
    && (okUnlistedRes.tb.match(/tb-copy/g) ?? []).length === 1
    && !okUnlistedRes.tb.includes('%')
    && !/[✅✓]/.test(okUnlistedRes.tb),
    okUnlistedRes.tb);

  // fallback（unset）：維持輕量建議卡單區塊＋輕量說明，不畫任務板區塊
  const pFallback = {
    name: 'p',
    suggestions: [sgCard({ id: 'of', title: '無任務板兜底卡' })],
    incomingSuggestions: [],
    taskBoard: { state: 'unset', entryMode: 'fallback', note: '這個專案還沒建立 .agents/pipeline-tasks.json 任務清單。', total: 0, counts: {}, columns: {}, errors: [] },
  };
  const fbRes = drawWith({ projects: [pFallback], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pFallback);
  check('unset (fallback) → 維持「建議新增的對話」＋輕量說明，不另畫誠實任務板區塊',
    fbRes.page.includes('建議新增的對話') && fbRes.page.includes('目前使用輕量建議卡模式') && fbRes.page.includes('無任務板兜底卡') && !fbRes.page.includes('<h2 class="section serif">誠實任務板</h2>'), fbRes.page);

  // unknown（broken / unreadable / no-main）：雙區塊共存且絕不收折建議卡
  const pUnknown = {
    name: 'p',
    suggestions: [sgCard({ id: 'ou', title: '壞任務檔不能收折的卡' })],
    incomingSuggestions: [],
    taskBoard: { state: 'broken', entryMode: 'unknown', note: '任務清單讀不懂。', errors: ['JSON 格式錯誤'], total: 0, counts: {}, columns: {} },
  };
  const unkRes = drawWith({ projects: [pUnknown], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pUnknown);
  check('broken (unknown) → 同時顯示任務板錯誤與完整「建議新增的對話」不收折',
    unkRes.page.includes('誠實任務板') && unkRes.page.includes('JSON 格式錯誤') && unkRes.page.includes('建議新增的對話') && unkRes.page.includes('壞任務檔不能收折的卡'), unkRes.page);

  // 全 7 欄由真實 deriveTaskBoard 產物串接 taskBoardBlock 渲染（P2/P8）：僅 ready 出現複製按鈕，其餘 6 欄零按鈕且保留理由與對話連結
  const r7 = makeRepo({
    files: {
      '.agents/pipeline-tasks.json': JSON.stringify({
        tasks: [
          { id: 'T-DONE', title: '已歸檔任務', spec: 'done' },
          { id: 'T-WAIT', title: '等點頭任務', spec: 'wait' },
          { id: 'T-DOING', title: '施工中任務', spec: 'doing' },
          { id: 'T-WRAP', title: '收尾任務', spec: 'wrap' },
          { id: 'T-LOCKED', title: '鎖定中任務', dependsOn: ['T-DOING'] },
          { id: 'T-READY', title: '可開工任務', dependsOn: ['T-DONE'], prompt: 'start ready' },
          { id: 'T-UNK', title: '問不到任務', spec: 'conflict' },
        ],
      }),
      'docs/升級摘要/done.md': '# done\n',
      'docs/規劃中/wait.md': '# wait\n',
      'docs/進行中/doing.md': '# doing\n',
      'docs/進行中/wrap.md': '# wrap\n',
      'docs/升級摘要/conflict.md': '# conflict done\n',
      'docs/規劃中/conflict.md': '# conflict planned\n',
    },
  });
  const root7 = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: r7.dir, encoding: 'utf8' }).trim();
  const tb7 = deriveTaskBoard({
    project: {
      name: 'p',
      mainRoot: root7,
      cards: [],
      sessions: [
        { id: 's-doing', title: '施工對話', closedAt: null, movedOn: null, stages: [{ id: 'A', skill: 'spec', link: { name: 'doing.md' } }] },
        { id: 's-wrap', title: '收尾對話', closedAt: null, movedOn: null, stages: [{ id: 'A', skill: 'spec', link: { name: 'wrap.md' } }] },
      ],
    },
    desk: { 's-wrap': { call: '只剩收尾' } },
    events: [],
  });
  check('真實 deriveTaskBoard 涵蓋全部 7 欄各 1 筆',
    ['blocked', 'ready', 'spec-waiting', 'in-progress', 'wrap-up', 'archived', 'unknown'].every((c) => tb7.counts[c] === 1),
    JSON.stringify(tb7.counts));
  const pAll7 = { name: 'p', suggestions: [], incomingSuggestions: [], taskBoard: tb7 };
  const all7Res = drawWith({ projects: [pAll7], retainDays: 90, taskBoardSupport: true, taskEntryMergeSupport: true, taskUnlistedSupport: true }, pAll7);
  const copyBtnMatches = all7Res.tb.match(/class="copy tb-copy"/g) ?? [];
  check('全 7 欄渲染後整個任務板僅出現 1 顆複製按鈕', copyBtnMatches.length === 1, all7Res.tb);
  const cardByCol = new Map();
  for (const m of all7Res.tb.matchAll(/<article class="tcard" data-col="([^"]+)">([\s\S]*?)<\/article>/g)) {
    cardByCol.set(m[1], m[2]);
  }
  const readyCard = cardByCol.get('ready') ?? '';
  check('ready 卡片渲染複製開工交辦按鈕且含正確 data-copy',
    readyCard.includes('class="copy tb-copy"') && readyCard.includes('data-copy="start ready"') && readyCard.includes('tcard-reason'),
    readyCard);
  for (const col of ['blocked', 'spec-waiting', 'in-progress', 'wrap-up', 'archived', 'unknown']) {
    const html = cardByCol.get(col) ?? '';
    check(`${col} 卡片不渲染複製按鈕且保留進度理由`,
      html.length > 0 && !html.includes('tb-copy') && !html.includes('data-copy') && !html.includes('tcard-act') && html.includes('tcard-reason'),
      html);
  }
  check('in-progress 與 wrap-up 卡片保留關聯對話連結',
    (cardByCol.get('in-progress') ?? '').includes('#/p/p/s/s-doing')
    && (cardByCol.get('wrap-up') ?? '').includes('#/p/p/s/s-wrap'),
    JSON.stringify({ inProg: cardByCol.get('in-progress'), wrap: cardByCol.get('wrap-up') }));
  r7.cleanup();
}

section('感測器列（sensorLine）：有 q.guard 與 q.escalate 時一併畫出小標籤', 'P2');
{
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const markSrc = src.match(/^const mark = .*;$/m)?.[0] ?? null;
  const sl = src.match(/^function sensorLine\(c\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  check('從 ui/app.js 拿得出 sensorLine', !!sl && !!markSrc);
  const line = sl && markSrc ? new Function('latest', 'esc', 'ago', `const zhEn = (zh) => zh;\n${markSrc}\n${sl}; return sensorLine;`)({ faults: {} }, (v) => String(v ?? ''), () => '') : () => '';
  const html = line({ sensor: { mount: { state: 'ok', where: 'plugin' }, noneLine: null, lines: { mounted: '感測器：已掛上', seen: '最後一筆：剛剛', gate: '收工 hook：還沒跑過', guard: '改檔把關：最後一次跑 1 分鐘前', escalate: '分級通知：最後一次跑 1 分鐘前' } } });
  check('畫面上畫得出「改檔把關：最後一次跑 1 分鐘前」chip', html.includes('<span class="chip">改檔把關：最後一次跑 1 分鐘前</span>'), html);
  check('畫面上畫得出「分級通知：最後一次跑 1 分鐘前」chip', html.includes('<span class="chip">分級通知：最後一次跑 1 分鐘前</span>'), html);
}

section('上一手的對話頁:講明資料夾換人了,不畫資料夾現在的分支、還原點、改動、分級;五關那一格不給按資料夾記的按鈕(真的跑 ui/app.js 的 sessionPage;規格:新對話接手舊資料夾 AC-5)', 'P6');
{
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const code = src.match(/^function sessionPage\(name, sid\) \{\n[\s\S]*?\n\}\n/m)?.[0] ?? null;
  check('從 ui/app.js 拿得出 sessionPage(拿不出來這一段就什麼都沒測到)', !!code);
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ago = (iso) => (iso ? '2 天前' : '');
  const stub = (n) => () => `<${n}>`;
  const card = { path: '/w', branch: 'claude/new', project: 'p', stages: [] };
  const sess = (o) => ({ id: 's0', title: '舊對話', prompts: 3, lastTs: '2026-09-22T07:45:00Z', closedAt: '2026-09-22T07:45:00Z', stages: [], card, cwd: '/w', ...o });
  const latest = { projects: [{ name: 'p', sessions: [
    sess({ movedOn: { at: '2026-09-24T01:52:43Z' }, sharesCwd: false }),
    sess({ id: 's1', title: '新對話', closedAt: null, movedOn: null, sharesCwd: false }),
  ] }] };
  // workflow 換成會講出它拿到哪個資料夾的替身:E 那一格「你說驗收過了」的按鈕是按資料夾記的,path 在就會畫
  const oldLine = src.match(/^const OLD_LINE = .*;$/m)?.[0] ?? '';   // 「叫了不等於通過」那一句是伺服器給的;舊的服務沒給時用這一句
  // directorOf:F 工地主任要的那一份(規格:還差什麼總表 AC-12),這一段只看資料夾換人那幾行,給一個替身；contextScaleCard 同步注入（預審）
  const page = code ? new Function('latest', 'esc', 'ago', 'workflow', 'statRestore', 'statLadder', 'statChanges', 'statTier', 'sensorLine', 'stagesNoteLine', 'directorOf', 'contextScaleCard',
    `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${oldLine}\n${code}; return sessionPage;`)(latest, esc, ago, (c) => `<workflow path=${c.path}>`, stub('restore'), stub('ladder'), stub('changes'), stub('tier'), stub('sensor'), stub('stagesNote'), () => null, stub('context')) : null;
  const old = page?.('p', 's0') ?? '';
  check('上一手:講這個資料夾 N 前換到另一條分支、給別的對話用了', /2 天前換到另一條分支、給別的對話用了/.test(old), old);
  check('上一手:不畫還原點、三階梯、改動、分級(那是下一手的)', !/<restore>|<ladder>|<changes>|<tier>/.test(old), old);
  check('上一手:仍畫得出對話記憶量表卡（轉錄檔跟著對話走）', /<context>/.test(old), old);
  check('上一手:不寫資料夾現在的分支名', !old.includes('claude/new'), old);
  check('上一手:五關照畫,但沒有資料夾(按鈕不畫——在這一頁按,記到的是下一手)', /<workflow path=null>/.test(old), old);
  const cur = page?.('p', 's1') ?? '';
  check('這一手:照舊畫四張卡與記憶量表、寫分支名、不說跟別的對話共用', /<restore>/.test(cur) && /<tier>/.test(cur) && /<context>/.test(cur) && cur.includes('claude/new') && !/還有別的對話在用/.test(cur), cur);
}

section('五關的工班:笑眼只給「你說處理完了」——Claude 自己回報 ok、Claude 對完清單、照開始改程式算你點頭的都不笑(真的跑 ui/app.js 的 workflow;規格:工地工班風畫面 AC-8)', 'P10');
{
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const fn = (name) => src.match(new RegExp(`^function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, 'm'))?.[0] ?? null;
  const one = (name) => src.match(new RegExp(`^const ${name} = .*;$`, 'm'))?.[0] ?? null;
  const parts = [one('stageState'), one('OLD_LINE'), one('FACE'), fn('roundStage'), fn('eyes'), fn('hat'), fn('agent'), fn('workflow')];
  check('從 ui/app.js 拿得出 workflow 與畫工班的小函式(拿不出來這一段就什麼都沒測到)', parts.every(Boolean), parts.map((p, i) => (p ? '' : i)).join(','));
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wf = parts.every(Boolean) ? new Function('esc', 'ago', 'ROLE', 'foldOpen', `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${parts.join('\n')}; return workflow;`)(esc, () => '5 分鐘前', {}, () => false) : null;
  // 這一輪走到的那一關是 done(處理完了):誰說的決定給不給笑眼
  const face = (st) => (wf?.({ path: '/x', sensor: { state: 'ok' }, stages: [{ line: '處理完了', ...st }] }) ?? '')
    .match(new RegExp(`class="agent" data-id="${st.id}" data-face="([a-z]+)"`))?.[1] ?? null;
  // 誰說處理完了是伺服器給的 doneBy(lib/rounds.mjs);closedBy 是憑什麼劃掉,照伺服器會給的一起放
  check('D:Claude 自己回報 ok(doneBy:claude)→ 不是笑眼', face({ id: 'D', name: '魔鬼教官', skill: 'chaos-check', state: 'done', closedBy: 'claude', doneBy: 'claude' }) === 'open');
  check('B:Claude 對完清單(doneBy:claude)→ 不是笑眼', face({ id: 'B', name: '寫程式', type: 'main-conversation', state: 'done', closedBy: 'checklist', doneBy: 'claude' }) === 'open');
  check('A:算你點頭開工、處理完了是 Claude 回報的(closedBy:nod、doneBy:claude)→ 不是笑眼', face({ id: 'A', name: '寫規格', skill: 'spec', state: 'done', closedBy: 'nod', doneBy: 'claude' }) === 'open');
  check('沒寫是誰說的 → 不是笑眼(分不出來就不替它高興)', face({ id: 'C', name: '打掃', skill: 'cleanup', state: 'done' }) === 'open');
  check('E:你說驗收過了(doneBy:human)→ 笑眼', face({ id: 'E', name: '驗收', type: 'browser', skill: 'verify', state: 'done', closedBy: 'human', doneBy: 'human' }) === 'happy');
  check('叫了(current)→ 睜眼看著那一行字,不是笑眼', face({ id: 'D', name: '魔鬼教官', skill: 'chaos-check', state: 'current' }) === 'look');
}

section('誰說處理完了只算一次(lib/rounds.mjs 的 doneBy):那一格的字(伺服器照 lib/stageLines.mjs 算,終端機同一句)與工班的臉(ui/app.js 的 agent)讀同一個——A 由 Claude 回報 ok、之後才開始改程式檔,不准寫成「你說處理完了」(先寫一個必須抓到、一個必須放過)', 'P2');
{
  // 2026-10-27 實例(ai-english-course「查證語音備援模型 11 月下架的影響」):Claude 叫了 A → 開始改程式檔(算你點頭開工)→
  // 最後 Claude 才記 A 的結論(規格搬到升級摘要之後再記一次),A 又是這一輪最新的那一步(done)。「點頭開工」把 closedBy 蓋成 nod,
  // 那一句只分 claude 跟「其他一律你說」,寫成「17 天前你說處理完了」;臉看的是「是不是 human」,睜著眼——同一件事,字跟臉各猜一個
  const stages = JSON.parse(readFileSync(join(ROOT, 'stages.json'), 'utf8')).stages;
  const T = (h) => new Date(Date.UTC(2026, 9, 8, h)).toISOString();
  const start = [
    { ts: T(1), hook: 'PreToolUse', tool: 'Skill', skill: 'pipeline-monitor:spec', session: 's1', cwd: '/x' },
    { ts: T(2), hook: 'PostToolUse', tool: 'Edit', session: 's1', cwd: '/x', file: '/x/src/a.js' },   // 開始改程式檔:算你點頭開工
  ];
  const claudeSaid = [...start, { ts: T(3), event: 'stage_report', stage: 'A', verdict: 'ok', note: 'docs/升級摘要/y.md', cwd: '/x', source: 'claude' }];
  const youSaid = [...start, { ts: T(3), event: 'stage_cleared', stage: 'A', cwd: '/x', source: 'human' }];   // 舊紀錄:以前 A 也能按「處理完了」
  // 伺服器做的事:算這一輪、每一格附上那一句(screenStages)。網頁拿到的就是這幾格
  const screenOf = (events) => screenStages(sessionView(events, stages, 's1', null, '/x').view.stages);
  const src = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const fn = (name) => src.match(new RegExp(`^function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, 'm'))?.[0] ?? null;
  const one = (name) => src.match(new RegExp(`^const ${name} = .*;$`, 'm'))?.[0] ?? null;
  const parts = [one('stageState'), one('OLD_LINE'), one('FACE'), fn('roundStage'), fn('eyes'), fn('hat'), fn('agent'), fn('workflow')];
  check('從 ui/app.js 拿得出 workflow 與畫工班的小函式(拿不出來這一段就什麼都沒測到)', parts.every(Boolean), parts.map((p, i) => (p ? '' : i)).join(','));
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wf = parts.every(Boolean) ? new Function('esc', 'ago', 'ROLE', 'foldOpen', `const zhEn = (zh) => zh; const many = (n, one, more = one + 's') => n + ' ' + (n === 1 ? one : more);\n${parts.join('\n')}; return workflow;`)(esc, () => '5 分鐘前', {}, () => false) : null;
  const paint = (screen) => wf?.({ path: '/x', sensor: { state: 'ok' }, stages: screen }) ?? '';
  const faceOf = (html, id) => html.match(new RegExp(`class="agent" data-id="${id}" data-face="([a-z]+)"`))?.[1] ?? null;

  const c = screenOf(claudeSaid), cA = c.find((s) => s.id === 'A'), cHtml = paint(c);
  check('必須抓到的那個樣子:A 是這一輪最新的那一步(done),憑什麼劃掉被蓋成點頭開工(nod)', cA?.state === 'done' && cA?.closedBy === 'nod', JSON.stringify({ state: cA?.state, closedBy: cA?.closedBy }));
  check('必須抓到:那一句寫 AI 說(帶它記的那一句),不寫「你說處理完了」', /AI 說：docs\/升級摘要\/y\.md/.test(cA?.line ?? '') && !/你說/.test(cA?.line ?? ''), cA?.line);
  eq('必須抓到:工班睜著眼,不是笑眼', faceOf(cHtml, 'A'), 'open');
  check('網頁照印伺服器給的那一句', cHtml.includes(esc(cA?.line)), cHtml.slice(0, 300));

  // 舊的臉在這裡也錯(睜著眼)——字跟臉各猜一個,錯在相反的兩邊
  const y = screenOf(youSaid), yA = y.find((s) => s.id === 'A'), yHtml = paint(y);
  check('必須放過:真的是你說的(舊紀錄),A 一樣被蓋成點頭開工 → 那一句照舊寫「你說處理完了」', yA?.state === 'done' && yA?.closedBy === 'nod' && /你說處理完了/.test(yA?.line ?? '') && !/AI 說/.test(yA?.line ?? ''), yA?.line);
  eq('必須放過:工班笑眼', faceOf(yHtml, 'A'), 'happy');

  // 字跟臉是同一個事實:這一輪每一格處理完了的,笑眼 ⇔ 那一句寫你說
  const pairs = [[c, cHtml], [y, yHtml]].flatMap(([screen, html]) => screen.filter((s) => s.state === 'done').map((s) => ({ id: s.id, line: s.line, face: faceOf(html, s.id) })));
  check('處理完了的每一格:笑眼的才寫你說、寫你說的才笑眼', pairs.length === 2 && pairs.every((p) => (p.face === 'happy') === /你說/.test(p.line)), JSON.stringify(pairs));

  // 分不出是誰說的(誰說的那一欄沒有):不替你說、也不替 AI 說(R1);臉也不笑
  const unknown = { ...cA, doneBy: undefined };
  const uLine = stageLine(unknown, { ago: () => '3 天前' });
  check('分不出是誰說的:不寫你說、也不寫 AI 說,照講分不出', !/你說|AI 說/.test(uLine) && /分不出是誰說的/.test(uLine), uLine);
  eq('分不出是誰說的:工班不笑', faceOf(paint(c.map((s) => (s.id === 'A' ? { ...unknown, line: uLine } : s))), 'A'), 'open');
  // 網頁不自己從 closedBy 猜:舊的服務(合併之後還沒 --serve-restart)只給 closedBy:human、沒給 doneBy,也不笑——笑不笑只看伺服器算好的那一個
  eq('舊的服務只給 closedBy:human、沒給 doneBy → 不笑(網頁不自己猜)', faceOf(paint(y.map((s) => (s.id === 'A' ? { ...s, closedBy: 'human', doneBy: undefined } : s))), 'A'), 'open');
}

section('夜間工班主題：ui/ui.css 零色碼（全部吃 tokens.css）且 server.mjs 的 appVersion 納入 /tokens.css', 'P4');
{
  const stripCssComments = (s) => String(s ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
  const hasHardcodedColor = (css) => /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\s*\(/i.test(stripCssComments(css));
  const uiCss = readFileSync(join(ROOT, 'ui', 'ui.css'), 'utf8');
  check('ui/ui.css 不含任何寫死色碼（全部透過 var(--...) 吃 variables.css）', !hasHardcodedColor(uiCss),
    stripCssComments(uiCss).split('\n').filter((l) => hasHardcodedColor(l)).slice(0, 5).join('\n      '));
  check('反向測試：必須抓到 color: #fff; 與 rgba(0, 0, 0, .5)',
    hasHardcodedColor('body { color: #fff; }') && hasHardcodedColor('.x { background: rgba(0, 0, 0, .5); }'));
  check('反向測試：必須放過 var(--color-text-primary) 與註解裡的 #fff',
    !hasHardcodedColor('/* #fff rgb(0,0,0) */\nbody { color: var(--color-text-primary); }'));

  const srvSrc = readFileSync(join(ROOT, 'server.mjs'), 'utf8');
  check("server.mjs 的 appVersion() 納入 SERVE['/tokens.css']", /SERVE\['\/tokens\.css'\]/.test(srvSrc.match(/function appVersion\(\)[\s\S]*?\n\}/)?.[0] ?? ''));
  const server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const json = await fetch(`http://127.0.0.1:${server.address().port}/api/status`).then((r) => r.json());
  check('/api/status 的 appVersion 帶有 3 段時間戳（app.js + ui.css + variables.css）',
    /^\d+(?:\.\d+)?-\d+(?:\.\d+)?-\d+(?:\.\d+)?$/.test(String(json.appVersion ?? '')), String(json.appVersion));
  server.close();
}

section('能力旗標（*Support）動態守衛與缺資料不誤報舊服務：漏補任一旗標到 oldServerBanner 或將新服務缺欄位報成 OLD_LINE 直接紅燈（AC-3）', 'P14');
{
  const monDir = mkdtempSync(join(tmpdir(), 'pm-ui-p14-'));
  let supportKeys = [];
  try {
    mkdirSync(join(monDir, 'logs'), { recursive: true });
    mkdirSync(join(monDir, 'checkpoints'), { recursive: true });
    const all = collectAll({ monitorDir: monDir, home: monDir, skillHome: monDir });
    supportKeys = Object.keys(all).filter((k) => /Support$/.test(k));
  } finally {
    rmSync(monDir, { recursive: true, force: true });
  }
  check('動態抽出 collectAll() 頂層 *Support 鍵名非空且含已知關鍵旗標（防空迴圈假綠）',
    supportKeys.length > 0 && supportKeys.includes('taskUnlistedSupport') && supportKeys.includes('contextScaleSupport') && supportKeys.includes('briefVisualSupport'),
    JSON.stringify(supportKeys));

  const appSrc = readFileSync(join(ROOT, 'ui', 'app.js'), 'utf8');
  const appBody = appSrc.replace(/^import .*$/m, '').replace(/^pollLoop\(\);$/m, '').replace(/^setInterval\(paintFreshness, 1000\);$/m, '');
  const uiHarness = (latest) => {
    const noop = () => {};
    const els = {};
    const el = (id) => (els[id] ??= { dataset: {}, classList: { toggle: noop }, innerHTML: '', textContent: '', style: { setProperty: noop }, querySelectorAll: () => [], attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); } });
    const doc = { getElementById: el, addEventListener: noop, body: el('body'), activeElement: null, documentElement: { dataset: { lang: 'zh' } } };
    const make = new Function('describeFreshness', 'STALE_AFTER_SECONDS', 'document', 'window', 'localStorage', 'sessionStorage', 'location', 'setTimeout', 'setInterval', 'fetch', 'performance', 'console', '__LATEST',
      `${appBody}\nlatest = __LATEST;\nreturn { oldServerBanner, taskBoardBlock, projectPage, contextScaleCard, briefCard, OLD_LINE };`);
    return make(describeFreshness, 60, doc, { addEventListener: noop }, { getItem: () => null, setItem: noop }, { getItem: () => null, setItem: noop, removeItem: noop },
      { hash: '', reload: noop }, noop, noop, () => Promise.reject(new Error('no net')), { now: () => 0 }, { ...console, error: noop }, latest);
  };

  const fullFlags = Object.fromEntries(supportKeys.map((k) => [k, true]));
  const fullLatest = {
    generatedAt: T0, retainDays: 90, projects: [],
    sharedLines: { calledNotPassed: '叫了' }, stampHelp: STAMP_HELP,
    todo: { projects: [] }, brief: { clear: true, groups: [], zones: [] },
    ...fullFlags,
  };
  eq('補齊 collectAll() 全部 *Support 鍵時 oldServerBanner() 不亮黃條', uiHarness(fullLatest).oldServerBanner(), '');
  for (const k of supportKeys) {
    const missing = { ...fullLatest };
    delete missing[k];
    const banner = uiHarness(missing).oldServerBanner();
    check(`逐鍵移除 ${k} → oldServerBanner() 必亮含 --serve-restart 的舊服務黃條`, /--serve-restart/.test(banner), banner);
  }

  // 新服務旗標齊全但缺資料／畸形欄位：誠實顯示「問不到…」且不含 OLD_LINE 或 --serve-restart，taskBoard 缺欄不吞底部建議卡
  const sg = { id: 'sg-p14', title: '缺欄也不能吞掉的卡', ts: '2026-09-10T09:50:00Z', cut: [], prompt: 'next task' };
  const badBoardCases = [
    ['taskBoard 為 null', null],
    ['taskBoard 為空陣列 []', []],
    ['taskBoard 缺 entryMode', { state: 'ok' }],
    ['taskBoard entryMode 為非法值 bogus', { state: 'ok', entryMode: 'bogus' }],
  ];
  for (const [label, tb] of badBoardCases) {
    const p = { name: 'p', displayName: 'P', cards: [], sessions: [], suggestions: [sg], incomingSuggestions: [], taskBoard: tb };
    const h = uiHarness({ ...fullLatest, projects: [p] });
    const tbHtml = h.taskBoardBlock(p);
    const pageHtml = h.projectPage('p');
    check(`新服務 ${label} → taskBoardBlock 印「問不到誠實任務板資料」且不含 OLD_LINE`,
      tbHtml.includes('問不到誠實任務板資料') && !tbHtml.includes(h.OLD_LINE) && !tbHtml.includes('--serve-restart'), tbHtml);
    check(`新服務 ${label} → projectPage 不吞底部建議卡`,
      pageHtml.includes('建議新增的對話') && pageHtml.includes('缺欄也不能吞掉的卡'), pageHtml);
  }

  const ctxUi = uiHarness(fullLatest);
  for (const [label, sess] of [
    ['s.context 為 null', { id: 's1', context: null }],
    ['s.context 為空陣列 []', { id: 's1', context: [] }],
  ]) {
    const html = ctxUi.contextScaleCard(sess);
    check(`新服務 ${label} → contextScaleCard 印「問不到對話記憶量表資料」且不含 OLD_LINE`,
      html.includes('問不到對話記憶量表資料') && !html.includes(ctxUi.OLD_LINE) && !html.includes('--serve-restart'), html);
  }
  const noGaugeHtml = ctxUi.contextScaleCard({ id: 's2', context: { state: 'ok', headline: '50k tokens', metaLine: 'm' } });
  check('新服務缺 s.context.gauge → contextScaleCard 印「問不到視覺量表資料」且不含 OLD_LINE',
    noGaugeHtml.includes('問不到視覺量表資料') && !noGaugeHtml.includes(ctxUi.OLD_LINE) && !noGaugeHtml.includes('--serve-restart'), noGaugeHtml);

  const badBriefUi = uiHarness({ ...fullLatest, brief: { title: '工地晨報', copyText: 'x', zones: null, clear: 'nope' } });
  const badBriefHtml = badBriefUi.briefCard();
  check('新服務 brief 缺合法 zones／clear → briefCard 印「問不到視覺化晨報分區資料」且不含 OLD_LINE／--serve-restart',
    badBriefHtml.includes('問不到視覺化晨報分區資料') && !badBriefHtml.includes(badBriefUi.OLD_LINE) && !badBriefHtml.includes('--serve-restart'), badBriefHtml);

  // 反例對照：真舊服務拔掉對應旗標時照舊印 OLD_LINE／重啟提醒
  const noUnlisted = { ...fullLatest };
  delete noUnlisted.taskUnlistedSupport;
  const noUnlistedUi = uiHarness(noUnlisted);
  const noUnlistedHtml = noUnlistedUi.taskBoardBlock({ name: 'p', taskBoard: { state: 'ok', entryMode: 'task-board', counts: {}, columns: {} } });
  check('反例對照:拔除 taskUnlistedSupport → taskBoardBlock 照舊印 OLD_LINE', noUnlistedHtml.includes(noUnlistedUi.OLD_LINE), noUnlistedHtml);

  const noCtxScale = { ...fullLatest };
  delete noCtxScale.contextScaleSupport;
  const noCtxScaleUi = uiHarness(noCtxScale);
  const noCtxScaleHtml = noCtxScaleUi.contextScaleCard({ id: 's1', context: { state: 'ok', headline: '50k tokens' } });
  check('反例對照:拔除 contextScaleSupport → contextScaleCard 照舊印 OLD_LINE', noCtxScaleHtml.includes(noCtxScaleUi.OLD_LINE), noCtxScaleHtml);

  const noBriefVis = { ...fullLatest, brief: { title: '工地晨報', copyText: 'x', clear: true, groups: [] } };
  delete noBriefVis.briefVisualSupport;
  const noBriefVisHtml = uiHarness(noBriefVis).briefCard();
  check('反例對照:拔除 briefVisualSupport → briefCard 照舊印 --serve-restart', /--serve-restart/.test(noBriefVisHtml), noBriefVisHtml);
}

process.exit(summary());
