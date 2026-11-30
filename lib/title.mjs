/**
 * title.mjs —— 對話標題單一真相來源（規格：smart-conversation-title）
 *
 * 優先順序（AC-1）：
 *   1. 紀錄顯式標題（e.title）
 *   2. Antigravity 純文字註記檔 annotations/<sessionId>.pbtxt 頂層 title
 *   3. 本對話明確歸屬的唯一規格檔（--spec / 第一支 skill 關卡結論或寫檔）Markdown 主標題
 *   4. 主任派工紀錄 task_dispatched 的標題
 *   5. 去噪後的任務核心句（剝除任務標籤、斜線指令與制式規格起手式，語意分界截斷）
 *   6. 誠實退回有效人類第一句首行（上限 50 字元＋…）；全無有效人話則回 null
 *
 * ⚠️ 嚴守 R1／P2／P4／P7／P8：
 *    - 不讀未驗證二進位資料庫（.db／.pb），不呼叫 LS API
 *    - 未傳入有效 home 時絕不偷讀開發機真實 ~/.gemini（P8）
 *    - 檔案缺漏、權限不足、畸形語法或 > 64 KB 一律回 null（R1）
 *    - 本檔禁止直寫任何中文或全形標點字面，雙語樣板集中於 lib/lang.mjs（_zhscan / P2）
 */
import { readFileSync, statSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { BRAIN_ROOTS, unwrapUserRequest } from './transcript.mjs';
import { locateSpec } from './checklist.mjs';
import {
  SPEC_HEAD_PREFIX_RE,
  TASK_LINE_RE,
  CONTEXT_LINE_RE,
  TITLE_SPEC_BOILERPLATE_COLON_RES,
  TITLE_SPEC_BOILERPLATE_INLINE_RES,
  TITLE_STRONG_BREAKS,
  TITLE_SOFT_BREAKS,
} from './lang.mjs';

export const TITLE_CAP = 50;

const CACHE_LIMIT = 200;
const MAX_FILE_BYTES = 64 * 1024;
const SESSION_ID_RE = /^[A-Za-z0-9._-]{4,120}$/;
const SEMANTIC_MIN_CHARS = 6;

const fileCache = new Map();

/** 清空標題檔案解析快取（供測試隔離重設）。 */
export function clearTitleCache() {
  fileCache.clear();
}

function getCached(key, sig) {
  const hit = fileCache.get(key);
  if (!hit || hit.sig !== sig) return undefined;
  fileCache.delete(key);
  fileCache.set(key, hit);
  return hit.val;
}

function setCached(key, sig, val) {
  if (fileCache.has(key)) fileCache.delete(key);
  else if (fileCache.size >= CACHE_LIMIT) {
    const oldest = fileCache.keys().next().value;
    if (oldest !== undefined) fileCache.delete(oldest);
  }
  fileCache.set(key, { sig, val });
}

function collapseSpaces(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

/** 依 Unicode 字元上限截短；超過上限時附加省略號。 */
function capText(text, cap = TITLE_CAP) {
  const s = collapseSpaces(text);
  if (!s) return null;
  const chars = [...s];
  return chars.length > cap ? `${chars.slice(0, cap).join('').trimEnd()}\u2026` : s;
}

/** 在單引或雙引號內消費一個 protobuf text 字串字面，還原跳脫與 UTF-8 八進位序列。 */
function readPbtxtString(raw, startIdx) {
  const quote = raw[startIdx];
  let i = startIdx + 1;
  const bytes = [];
  const pushText = (str) => {
    for (const b of Buffer.from(str, 'utf8')) bytes.push(b);
  };
  const SIMPLE_ESC = { a: 0x07, b: 0x08, f: 0x0c, n: 0x0a, r: 0x0d, t: 0x09, v: 0x0b, '\\': 0x5c, '\'': 0x27, '"': 0x22, '?': 0x3f };
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === quote) {
      return { ok: true, text: Buffer.from(bytes).toString('utf8'), next: i + 1 };
    }
    if (ch === '\n' || ch === '\r') return { ok: false, next: i };
    if (ch !== '\\') {
      const cp = raw.codePointAt(i);
      const step = cp > 0xffff ? 2 : 1;
      pushText(String.fromCodePoint(cp));
      i += step;
      continue;
    }
    i++;
    if (i >= raw.length) return { ok: false, next: i };
    const esc = raw[i];
    if (esc in SIMPLE_ESC) {
      bytes.push(SIMPLE_ESC[esc]);
      i++;
      continue;
    }
    if (/[0-7]/.test(esc)) {
      const oct = raw.slice(i, i + 3).match(/^[0-7]{1,3}/)[0];
      bytes.push(parseInt(oct, 8) & 0xff);
      i += oct.length;
      continue;
    }
    if (esc === 'x') {
      const hex = raw.slice(i + 1, i + 3).match(/^[0-9a-fA-F]{1,2}/)?.[0];
      if (!hex) return { ok: false, next: i };
      bytes.push(parseInt(hex, 16));
      i += 1 + hex.length;
      continue;
    }
    if (esc === 'u' || esc === 'U') {
      const len = esc === 'u' ? 4 : 8;
      const hex = raw.slice(i + 1, i + 1 + len);
      if (hex.length !== len || !/^[0-9a-fA-F]+$/.test(hex)) return { ok: false, next: i };
      let cp = parseInt(hex, 16);
      if (cp > 0x10ffff) return { ok: false, next: i };
      i += 1 + len;
      if (esc === 'u' && cp >= 0xd800 && cp <= 0xdbff && raw.slice(i, i + 2) === '\\u') {
        const lowHex = raw.slice(i + 2, i + 6);
        if (lowHex.length === 4 && /^[0-9a-fA-F]+$/.test(lowHex)) {
          const low = parseInt(lowHex, 16);
          if (low >= 0xdc00 && low <= 0xdfff) {
            cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
            i += 6;
          }
        }
      }
      pushText(String.fromCodePoint(cp));
      continue;
    }
    return { ok: false, next: i };
  }
  return { ok: false, next: i };
}

function skipWsAndComments(raw, idx) {
  let i = idx;
  while (i < raw.length) {
    const ch = raw[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '#') {
      const nl = raw.indexOf('\n', i);
      i = nl === -1 ? raw.length : nl + 1;
      continue;
    }
    break;
  }
  return i;
}

/**
 * 解析 Antigravity 純文字 protobuf (.pbtxt) 頂層 title 欄位。
 * 僅採認大括號／角括號深度 0 的 title:"..."（略過註解、巢狀物件與其他字串內字面）。
 */
export function parseAnnotationTitle(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let i = 0;
  let depth = 0;
  let foundTitle = null;
  let malformed = false;

  while (i < raw.length) {
    i = skipWsAndComments(raw, i);
    if (i >= raw.length) break;
    const ch = raw[i];

    if (ch === '{' || ch === '<') { depth++; i++; continue; }
    if (ch === '}' || ch === '>') {
      if (depth > 0) depth--;
      i++;
      continue;
    }
    if (ch === '"' || ch === '\'') {
      const str = readPbtxtString(raw, i);
      if (!str.ok) { malformed = true; break; }
      i = str.next;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const prevCh = i > 0 ? raw[i - 1] : '';
      const id = raw.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/)[0];
      i += id.length;
      if (depth === 0 && id === 'title' && !/[A-Za-z0-9_]/.test(prevCh)) {
        const afterKey = skipWsAndComments(raw, i);
        if (raw[afterKey] === ':') {
          let cursor = skipWsAndComments(raw, afterKey + 1);
          if (raw[cursor] !== '"' && raw[cursor] !== '\'') {
            malformed = true;
            break;
          }
          const parts = [];
          while (cursor < raw.length && (raw[cursor] === '"' || raw[cursor] === '\'')) {
            const lit = readPbtxtString(raw, cursor);
            if (!lit.ok) { malformed = true; break; }
            parts.push(lit.text);
            cursor = skipWsAndComments(raw, lit.next);
          }
          if (malformed) break;
          const cleaned = collapseSpaces(parts.join(''));
          if (cleaned) foundTitle = cleaned;
          i = cursor;
          continue;
        }
      }
      continue;
    }
    i++;
  }
  return malformed ? null : foundTitle;
}

function annotationCandidates(sessionId, { transcriptPath = null, home = null } = {}) {
  const out = [];
  const pushUnique = (p) => { if (p && !out.includes(p)) out.push(p); };
  if (typeof transcriptPath === 'string' && transcriptPath.trim()) {
    let cur = dirname(transcriptPath.trim());
    for (let step = 0; step < 6; step++) {
      const parent = dirname(cur);
      if (basename(cur) === sessionId && basename(parent) === 'brain') {
        const rootDir = dirname(parent);
        pushUnique(join(rootDir, 'annotations', `${sessionId}.pbtxt`));
        break;
      }
      if (parent === cur) break;
      cur = parent;
    }
  }
  if (typeof home === 'string' && home.trim()) {
    for (const rootName of BRAIN_ROOTS) {
      pushUnique(join(home, '.gemini', rootName, 'annotations', `${sessionId}.pbtxt`));
    }
  }
  return out;
}

/**
 * 從 Antigravity 本機 annotations/<sessionId>.pbtxt 讀取對話標題。
 * 未傳有效 home、非法 sessionId、缺檔、無權限、超 64 KB 或語法異常皆安全回 null（R1 / P8）。
 */
export function readAnnotationTitle(sessionId, { transcriptPath = null, home = null } = {}) {
  if (typeof home !== 'string' || !home.trim()) return null;
  if (typeof sessionId !== 'string' || !SESSION_ID_RE.test(sessionId)) return null;

  for (const filePath of annotationCandidates(sessionId, { transcriptPath, home })) {
    let st;
    try { st = statSync(filePath); } catch { continue; }
    if (!st.isFile() || st.size > MAX_FILE_BYTES) continue;
    const key = `ann:${filePath}`;
    const sig = `${st.mtimeMs}:${st.size}`;
    const cached = getCached(key, sig);
    if (cached !== undefined) {
      if (cached !== null) return cached;
      continue;
    }
    let raw;
    try { raw = readFileSync(filePath, 'utf8'); } catch { continue; }
    const val = parseAnnotationTitle(raw);
    setCached(key, sig, val);
    if (val !== null) return val;
  }
  return null;
}

/** 解析規格 Markdown 檔案的首個非 code fence `# ` 主標題並剝除制式前綴。 */
export function parseSpecHeading(markdown) {
  if (typeof markdown !== 'string' || !markdown.trim()) return null;
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let fence = null;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (fence) {
      if (trimmed.length >= fence.len && trimmed === fence.char.repeat(trimmed.length)) {
        fence = null;
      }
      continue;
    }
    const fm = trimmed.match(/^(`{3,}|~{3,})/);
    if (fm) {
      const fChar = fm[1][0];
      const fLen = fm[1].length;
      if (fChar !== '`' || !trimmed.slice(fLen).includes('`')) {
        fence = { char: fChar, len: fLen };
        continue;
      }
    }
    const hm = trimmed.match(/^#\s+(.+?)\s*#*$/);
    if (!hm) continue;
    let heading = hm[1]
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(SPEC_HEAD_PREFIX_RE, '');
    heading = collapseSpaces(heading);
    if (!heading || heading.startsWith('<') || /^TBD$/i.test(heading)) return null;
    return heading;
  }
  return null;
}

/** 讀取單一規格檔並快取其主標題；讀不到或逾限回 null。 */
export function readSpecHeading(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return null;
  let st;
  try { st = statSync(filePath); } catch { return null; }
  if (!st.isFile() || st.size > MAX_FILE_BYTES) return null;
  const key = `spec:${filePath}`;
  const sig = `${st.mtimeMs}:${st.size}`;
  const cached = getCached(key, sig);
  if (cached !== undefined) return cached;
  let raw;
  try { raw = readFileSync(filePath, 'utf8'); } catch { return null; }
  const val = parseSpecHeading(raw);
  setCached(key, sig, val);
  return val;
}

/** 將同一批 write/report 依 basename 去重；僅於唯一規格時給出 candidate。 */
function groupSpecBatch(bw, br, fallbackRoot, mainRoot) {
  const byName = new Map();
  const pushItem = (entry) => {
    const k = basename(String(entry.file ?? ''));
    if (!k) return;
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(entry);
  };
  for (const w of bw) pushItem({ file: w.file, cwd: w.cwd ?? fallbackRoot, how: 'write', ts: Date.parse(w.ts) });
  for (const r of br) {
    for (const f of r.files) pushItem({ file: f, cwd: r.cwd ?? fallbackRoot, how: 'report', ts: Date.parse(r.ts) });
  }
  const basenames = [...byName.keys()];
  if (byName.size !== 1) return { basenames, candidate: null };
  const entries = [...byName.values()][0];
  const pickedWrite = entries.filter((x) => x.how === 'write').sort((a, b) => a.ts - b.ts).at(-1);
  const picked = pickedWrite ?? entries.sort((a, b) => a.ts - b.ts).at(-1);
  return { basenames, candidate: { file: picked.file, cwd: picked.cwd ?? fallbackRoot, main: mainRoot } };
}

/**
 * 自本對話明確歸屬的唯一規格檔（--spec 連結、第一支 skill 關卡結論或寫檔）抽出主標題。
 * 與 roundOf／specsOfRun 同調時間線：同份搬家依 basename 去重、寫檔視窗受下一句人話／下一次 A 界定、
 * 已有連結期間另寫別份視為 side（不蓋掉主連結，且 --spec 無 時可還原 sideNow.at(-1)）。
 * 同時有 2 份以上不同規格、已 --spec 無且無 side、或定位不到唯一檔案皆回 null（R1 / P2 / P5 / P6）。
 */
export function linkedSpecTitleOf({ links = [], aRuns = [], reports = [], writes = [], promptTs = [], root = null, mainRoot = null } = {}) {
  const validLinks = (Array.isArray(links) ? links : [])
    .filter((l) => l && Number.isFinite(Date.parse(l.ts)))
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const validRuns = (Array.isArray(aRuns) ? aRuns : [])
    .filter((r) => r && Number.isFinite(Date.parse(r.ts)))
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const validReports = (Array.isArray(reports) ? reports : [])
    .filter((rep) => rep && Array.isArray(rep.files) && rep.files.length && Number.isFinite(Date.parse(rep.ts)));
  const validWrites = (Array.isArray(writes) ? writes : [])
    .filter((w) => w && typeof w.file === 'string' && w.file && Number.isFinite(Date.parse(w.ts)));
  const validPromptMs = (Array.isArray(promptTs) ? promptTs : [])
    .map((t) => (typeof t === 'number' ? t : Date.parse(t)))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);

  const runBatches = new Map();
  for (let i = 0; i < validRuns.length; i++) {
    const run = validRuns[i];
    const from = Date.parse(run.ts);
    const nextA = i + 1 < validRuns.length ? Date.parse(validRuns[i + 1].ts) : Infinity;
    const nextPrompt = validPromptMs.find((t) => t > from) ?? Infinity;
    const writeUntil = Math.min(nextA, nextPrompt);
    const bw = run.prompt_id
      ? validWrites.filter((w) => w.prompt_id === run.prompt_id && Date.parse(w.ts) >= from)
      : validWrites.filter((w) => { const t = Date.parse(w.ts); return t >= from && t < writeUntil; });
    const br = validReports.filter((r) => { const t = Date.parse(r.ts); return t >= from && t < nextA; });
    runBatches.set(run, groupSpecBatch(bw, br, root, mainRoot));
  }

  let candidate = null;
  if (validRuns.length || validLinks.length) {
    const items = [
      ...validRuns.map((a) => ({ at: Date.parse(a.ts), k: 0, a })),
      ...validLinks.map((l) => ({ at: Date.parse(l.ts), k: 1, l })),
    ].sort((x, y) => x.at - y.at || x.k - y.k);
    let activeRun = null;
    let activeLink = null;
    let sideNow = [];
    for (const x of items) {
      if (x.l) {
        if (x.l.none) {
          if (activeLink && sideNow.length) activeRun = sideNow.at(-1);
          else activeRun = null;
          activeLink = null;
          sideNow = [];
        } else {
          activeLink = x.l;
        }
        continue;
      }
      if (activeLink) {
        const b = runBatches.get(x.a);
        if (!b?.basenames.includes(basename(String(activeLink.spec ?? '')))) {
          sideNow.push(x.a);
          continue;
        }
      }
      activeRun = x.a;
      activeLink = null;
      sideNow = [];
    }
    if (activeLink && activeLink.spec) {
      candidate = { file: activeLink.spec, cwd: activeLink.cwd ?? root, main: activeLink.main ?? mainRoot };
    } else if (activeRun) {
      candidate = runBatches.get(activeRun)?.candidate ?? null;
    }
  } else if (validWrites.length || validReports.length) {
    candidate = groupSpecBatch(validWrites, validReports, root, mainRoot).candidate;
  }

  if (!candidate?.file) return null;
  const searchRoot = candidate.cwd ?? root ?? mainRoot;
  if (!searchRoot) return null;
  const loc = locateSpec(candidate.file, { root: searchRoot, mainRoot: mainRoot ?? candidate.main ?? null });
  if (loc.found === 'here' && loc.file) return readSpecHeading(loc.file);
  if (loc.found === 'main' && loc.mainFile) return readSpecHeading(loc.mainFile);
  return null;
}

const BG_WRAP_RE = /^Background\s*\(from the session that started this one\)\s*:/i;
const TASK_WRAP_RE = /^Task\s*\(from the session that started this one\)\s*:/i;
const BG_TASK_SPLIT_RE = /\n\s*Task\s*:\s*\n?/i;

/**
 * 拆除外來系統框架（<USER_REQUEST> 與 Background/Task from the session that started this one）。
 * 若包裝被截斷在 Task: 之前（僅剩別的對話背景）或無實質正文，一律回 null（P7）。
 */
export function unwrapTitlePrompt(prompt, { promptWrap = null } = {}) {
  if (typeof prompt !== 'string') return null;
  let s = unwrapUserRequest(prompt).trim();
  if (!s) return null;

  if (BG_WRAP_RE.test(s)) {
    const m = s.match(BG_TASK_SPLIT_RE);
    if (!m || m.index === undefined) return null;
    s = s.slice(m.index + m[0].length).trim();
    return s || null;
  }
  if (TASK_WRAP_RE.test(s)) {
    s = s.replace(TASK_WRAP_RE, '').trim();
    return s || null;
  }
  if (promptWrap && !s) return null;
  return s;
}

const SLASH_CMD_WITH_BODY_RE = /^\/[A-Za-z0-9_.:-]+\s+([\s\S]+)$/;
const MD_LEAD_RE = /^(?:#+\s+|[-*\u2022\u30FB]\s+)/;
const MEANINGFUL_RE = /[\p{L}\p{N}]/gu;

function extractQuotedHead(rest) {
  const open = rest[0];
  if (open !== '\u300C' && open !== '"') return null;
  const close = open === '\u300C' ? '\u300D' : '"';
  const end = rest.indexOf(close, 1);
  if (end > 1) return rest.slice(1, end).trim();
  if (end === -1 && rest.length > 2) return rest.slice(1).trim();
  return null;
}

function capAtSemanticBoundary(text, cap = TITLE_CAP) {
  const chars = [...text];
  if (chars.length <= cap) return text;

  let quoteDepth = 0;
  let inAsciiQuote = false;
  let firstStrong = -1;
  let lastSoft = -1;

  for (let i = 0; i < cap; i++) {
    const ch = chars[i];
    if (ch === '\u300C') { quoteDepth++; continue; }
    if (ch === '\u300D') { if (quoteDepth > 0) quoteDepth--; continue; }
    if (ch === '"') { inAsciiQuote = !inAsciiQuote; continue; }
    if (quoteDepth > 0 || inAsciiQuote) continue;

    if (i >= SEMANTIC_MIN_CHARS) {
      const sliceFrom = chars.slice(i, i + 2).join('');
      if (TITLE_STRONG_BREAKS.some((b) => (b.length === 2 ? sliceFrom === b : ch === b))) {
        if (firstStrong === -1) firstStrong = i;
      } else if (TITLE_SOFT_BREAKS.some((b) => (b.length === 2 ? sliceFrom === b : ch === b))) {
        lastSoft = i;
      }
    }
  }

  const cutAt = firstStrong !== -1 ? firstStrong : lastSoft;
  if (cutAt >= SEMANTIC_MIN_CHARS) {
    const chosen = chars.slice(0, cutAt).join('').trim();
    if (chosen) return chosen;
  }
  return `${chars.slice(0, cap).join('').trimEnd()}\u2026`;
}

/**
 * 從人類打字第一句剝除制式工地開場白、任務標籤與斜線前綴，抽出任務核心短句。
 * 僅剝命中樣板的固定起手式，普通人話原樣保留（P4）；去噪後不足 2 字元回 null 交由退路處理。
 */
export function extractCorePromptTitle(prompt, { promptWrap = null } = {}) {
  const unwrapped = unwrapTitlePrompt(prompt, { promptWrap });
  if (!unwrapped) return null;

  const lines = unwrapped.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;

  let idx = 0;
  if (CONTEXT_LINE_RE.test(lines[0].replace(MD_LEAD_RE, '').trim())) {
    const foundIdx = lines.findIndex((l, i) => i > 0 && TASK_LINE_RE.test(l.replace(MD_LEAD_RE, '').trim()));
    if (foundIdx !== -1) idx = foundIdx;
  }
  let s = lines[idx].replace(MD_LEAD_RE, '').trim();
  let didStrip = false;
  if (TASK_LINE_RE.test(s)) {
    const after = s.replace(TASK_LINE_RE, '').trim();
    if (after) {
      s = after;
      didStrip = true;
    } else if (idx + 1 < lines.length) {
      s = lines[idx + 1].replace(MD_LEAD_RE, '').trim();
      didStrip = true;
    }
  }
  if (/^\/[A-Za-z0-9_.:-]+$/.test(s)) return null;
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    if (TASK_LINE_RE.test(s)) {
      s = s.replace(TASK_LINE_RE, '').trim();
      didStrip = true;
      changed = true;
      continue;
    }
    const slash = s.match(SLASH_CMD_WITH_BODY_RE);
    if (slash) {
      s = slash[1].trim();
      didStrip = true;
      changed = true;
      continue;
    }
    for (const re of TITLE_SPEC_BOILERPLATE_COLON_RES) {
      if (re.test(s)) {
        s = s.replace(re, '').trim();
        didStrip = true;
        changed = true;
        break;
      }
    }
    if (changed) continue;

    for (const re of TITLE_SPEC_BOILERPLATE_INLINE_RES) {
      const m = s.match(re);
      if (m) {
        const rest = s.slice(m[0].length).trim();
        const quoted = extractQuotedHead(rest);
        s = quoted ?? rest;
        didStrip = true;
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }

  s = collapseSpaces(s);
  if (didStrip) {
    if ((s.startsWith('\u300C') && s.endsWith('\u300D')) || (s.startsWith('"') && s.endsWith('"'))) {
      s = collapseSpaces(s.slice(1, -1));
    }
  }
  const meaningful = s.match(MEANINGFUL_RE) ?? [];
  if (meaningful.length < 2) return null;
  return capAtSemanticBoundary(s, TITLE_CAP);
}

/** 誠實退回有效人類第一句首行（經 P7 外框拆解防護，上限 50 字元＋…）。 */
export function rawPromptTitle(prompt, { promptWrap = null } = {}) {
  const unwrapped = unwrapTitlePrompt(prompt, { promptWrap });
  if (!unwrapped) return null;
  const first = unwrapped.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  return capText(first, TITLE_CAP);
}

/** 依 6 層優先序決定對話顯示標題，全部來源無有效結果則回 null（R1）。 */
export function resolveSessionTitle({
  sessionId,
  explicitTitle = null,
  transcriptPath = null,
  home = null,
  specInput = null,
  dispatchTitle = null,
  promptCandidates = [],
} = {}) {
  const exp = typeof explicitTitle === 'string' ? capText(explicitTitle, TITLE_CAP) : null;
  if (exp) return exp;

  const ann = readAnnotationTitle(sessionId, { transcriptPath, home });
  if (ann) return capText(ann, TITLE_CAP);

  const specArg = typeof specInput === 'function' ? specInput() : specInput;
  if (specArg) {
    const specTitle = linkedSpecTitleOf(specArg);
    if (specTitle) return capText(specTitle, TITLE_CAP);
  }

  const disp = typeof dispatchTitle === 'string' ? capText(dispatchTitle, TITLE_CAP) : null;
  if (disp) return disp;

  const candidates = Array.isArray(promptCandidates) ? promptCandidates : [];
  for (const c of candidates) {
    const core = extractCorePromptTitle(c.prompt, { promptWrap: c.promptWrap ?? null });
    if (core) return core;
    const raw = rawPromptTitle(c.prompt, { promptWrap: c.promptWrap ?? null });
    if (raw) return raw;
  }
  return null;
}
