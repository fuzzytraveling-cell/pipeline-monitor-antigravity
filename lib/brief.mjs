/**
 * brief.mjs —— 定時工地巡檢晨報（--brief / --brief --quiet-if-clear）與首頁晨報卡的單一真相來源。
 * 規格：brief-patrol-command、dashboard-brief-card（路徑看 AGENTS.md 的表）
 *
 * ⚠️ 零額外 git 查詢：只消費 collectAll 與 todoBoard 已經算好的事實（P2）。
 * ⚠️ 三條紅線：
 *   R1 任何「問不到／看不到」（含 0 專案、儀表板連不上／忙碌／舊版、分級未設／讀不懂、感測器掛壞、
 *      故障檔讀不懂、衝突檢查不全、規格失蹤或讀不出 AC、emptyLine）一律納入提醒且不進入安靜模式。
 *   R2 清零時不宣稱「通過／安全／all clear」（P10），僅誠實說明已檢查幾個專案、紀錄裡看得到的項目都沒列。
 *   R3 不自編「太久沒動」天數門檻或緊急分數，只印既有的最後動作時間與事實。
 */
import { zhEn, plural, langBrokenLine, langUnreadableLine } from './lang.mjs';
import { ago as agoNow } from './git.mjs';
import { cardState } from './rounds.mjs';
import { checklistHead, specNotes } from './stageLines.mjs';
import { isSuppressedNoMain } from './tasks.mjs';

export const BRIEF_CARD_CAP = 5;

const ALLOWED_BRIEF_FLAGS = new Set(['--brief', '--quiet-if-clear']);
const BAD_SPEC_PLACES = new Set(['missing', 'older', 'outside', 'ambiguous']);

/**
 * 嚴格檢查 --brief 參數：只允許 --brief 與 --quiet-if-clear，拒絕其他一切旗標與位置引數（P4）。
 */
export function parseBriefArgs(argv = []) {
  const bad = argv.filter((a) => !ALLOWED_BRIEF_FLAGS.has(a));
  if (bad.length) {
    return {
      ok: false,
      quietIfClear: false,
      bad,
      errorLine: zhEn(
        `不認得搭配 --brief 使用的參數：${bad.join(' ')}。可用法：agy-pipeline --brief [--quiet-if-clear]`,
        `Unrecognized argument(s) with --brief: ${bad.join(' ')}. Usage: agy-pipeline --brief [--quiet-if-clear]`,
      ),
    };
  }
  return { ok: true, quietIfClear: argv.includes('--quiet-if-clear'), bad: [], errorLine: null };
}

const isBadPlace = (at) => !!at && (at.gone || BAD_SPEC_PLACES.has(at.found));

/**
 * 統一產出晨報條目（純文字 text 與網頁卡片結構化欄位同源，禁止前端用正則反拆標題，P2）。
 */
function makeItem({
  text,
  project = null,
  projectLabel = null,
  sessionId = null,
  title = null,
  detail = null,
  meta = null,
  tag = null,
  itemKind = null,
  onTopBanner = false,
  summary = false,
  sourceKind = null,
}) {
  return {
    text,
    project,
    projectLabel,
    sessionId,
    title,
    detail,
    meta,
    tag,
    itemKind,
    onTopBanner: Boolean(onTopBanner),
    summary: Boolean(summary),
    sourceKind,
  };
}

/**
 * 檢查進行中對話的 A 關卡規格失蹤、同名歧義、來源不明或讀不出 AC 格式（預審 #5，P5/R1）。
 * 正在寫規格初態（spec.state === 'current' && !spec.doneAt && !spec.link）不算異常。
 */
function specUnknownItems(rawS, { ago }) {
  if (!rawS || rawS.card?.gone || rawS.card?.notGit) return [];
  const spec = (rawS.stages ?? []).find((x) => x.skill) ?? null;
  if (!spec) return [];
  const out = [];
  const many = Array.isArray(spec.specPlaces) && spec.specPlaces.length > 1;
  const badPlaces = many ? spec.specPlaces.filter(isBadPlace) : [];
  const badPlace = !many && isBadPlace(spec.specPlace) ? spec.specPlace : null;
  const badInput = {
    ...(badPlace ? { specPlace: badPlace } : {}),
    ...(badPlaces.length ? { specPlaces: badPlaces } : {}),
    ...(spec.unsure ? { unsure: spec.unsure } : {}),
    ...(spec.ghostSpecs?.length ? { ghostSpecs: spec.ghostSpecs } : {}),
  };
  if (Object.keys(badInput).length) out.push(...specNotes(badInput, { ago }));

  const writingSpec = spec.state === 'current' && !spec.doneAt && !spec.link;
  const hasMissingNote = badPlace?.found === 'missing' || badPlaces.some((at) => at.found === 'missing');
  if (spec.checklist && spec.checklist.parsed === false && !writingSpec && !(spec.checklist.missing && hasMissingNote)) {
    const head = checklistHead(spec.checklist);
    if (head) out.push(head);
  }
  return out;
}

/**
 * 從 collectAll 與 todoBoard 濃縮晨報結構與輸出行（終端機與儀表板共用同一份，P2）。
 * clear 僅在 system / loss / ask / unknown / todo / closeable 六區皆空時為 true；未開始建議卡與 goneHidden 不單獨打破靜音。
 */
export function briefReport(all, board, { langState = 'ok', ago = agoNow, cardCap = BRIEF_CARD_CAP } = {}) {
  const rawByName = new Map((all?.projects ?? []).map((p) => [p.name, p]));
  const systemItems = [];
  const lossItems = [];
  const askItems = [];
  const unknownItems = [];
  const todoItems = [];
  const closeableItems = [];
  const cardItems = [];

  // 1. 系統與服務提醒（onTopBanner: 已畫在儀表板頁頂橫條者，網頁卡省略不重複，但 copyText 與終端機照列）
  if (langState === 'broken') {
    const t = langBrokenLine();
    systemItems.push(makeItem({ text: t, detail: t, tag: zhEn('語言設定', 'Language'), itemKind: 'unknown', onTopBanner: true }));
  } else if (langState === 'unreadable') {
    const t = langUnreadableLine();
    systemItems.push(makeItem({ text: t, detail: t, tag: zhEn('語言設定', 'Language'), itemKind: 'unknown', onTopBanner: true }));
  }
  for (const f of all?.faults?.banner ?? []) {
    if (!f?.text) continue;
    systemItems.push(makeItem({
      text: f.text,
      detail: f.text,
      tag: zhEn('系統提醒', 'System alert'),
      itemKind: f.tone === 'red' ? 'ask' : 'unknown',
      onTopBanner: true,
    }));
  }
  if (all?.faults?.unreadableLine) {
    systemItems.push(makeItem({
      text: all.faults.unreadableLine,
      detail: all.faults.unreadableLine,
      tag: zhEn('故障紀錄', 'Fault log'),
      itemKind: 'unknown',
    }));
  }
  if (board?.restart) {
    systemItems.push(makeItem({
      text: board.restart,
      detail: board.restart,
      tag: zhEn('儀表板服務', 'Dashboard service'),
      itemKind: 'unknown',
      onTopBanner: true,
    }));
  }

  const boardProjects = board?.projects ?? [];
  const projectCount = (all?.projects ?? []).length;

  // 4（全機層）. 看不到任何專案
  if (board?.empty) {
    unknownItems.push(makeItem({
      text: board.empty,
      detail: board.empty,
      tag: zhEn('看不到案件', 'No projects visible'),
      itemKind: 'unknown',
    }));
  } else if (!projectCount) {
    const msg = zhEn(
      '這裡還看不到任何案件（只列有紀錄或有還原點的專案）。',
      'No projects can be seen here yet (only projects with records or a restore point are listed).',
    );
    unknownItems.push(makeItem({
      text: msg,
      detail: msg,
      tag: zhEn('看不到案件', 'No projects visible'),
      itemKind: 'unknown',
    }));
  }

  for (const p of boardProjects) {
    const rawP = rawByName.get(p.name) ?? null;
    const projTag = (text) => zhEn(`【${p.displayName}】${text}`, `[${p.displayName}] ${text}`);

    if (p.note) {
      systemItems.push(makeItem({
        text: projTag(p.note),
        project: p.name,
        projectLabel: p.displayName,
        detail: p.note,
        tag: zhEn('專案感測器', 'Project sensor'),
        itemKind: 'unknown',
      }));
    }
    const seenStagesNotes = new Set();
    for (const c of rawP?.cards ?? []) {
      if (c?.stagesNote && !seenStagesNotes.has(c.stagesNote)) {
        seenStagesNotes.add(c.stagesNote);
        systemItems.push(makeItem({
          text: projTag(c.stagesNote),
          project: p.name,
          projectLabel: p.displayName,
          detail: c.stagesNote,
          tag: zhEn('關卡設定', 'Stages config'),
          itemKind: 'unknown',
        }));
      }
    }

    // 專案層盲區（預審 #2）
    let orphanGoneReported = false;
    if (!rawP?.optedOut && rawP?.emptyLine) {
      unknownItems.push(makeItem({
        text: projTag(rawP.emptyLine),
        project: p.name,
        projectLabel: p.displayName,
        detail: rawP.emptyLine,
        tag: zhEn('無近期紀錄', 'No recent records'),
        itemKind: 'unknown',
      }));
    } else if (
      rawP && Array.isArray(rawP.cards) && rawP.cards.length > 0
      && !rawP.cards.some((c) => c && !c.gone && !c.notGit)
      && !(p.rows ?? []).length && !p.push && !p.note
      && !(rawP.sessions ?? []).some((s) => s.closedAt)
    ) {
      orphanGoneReported = true;
      const msg = zhEn(
        '找不到還在的資料夾，看不到這個專案的現況',
        'Can\'t find a folder that\'s still there, so can\'t see this project\'s current status',
      );
      unknownItems.push(makeItem({
        text: projTag(msg),
        project: p.name,
        projectLabel: p.displayName,
        detail: msg,
        tag: zhEn('工作區不在', 'Workspace gone'),
        itemKind: 'unknown',
      }));
    }
    // 誠實任務板異常或「問不到／待釐清」（R1/P5：絕不折成沒事或進入靜音；排除已結案刪檔、90 天清空空檔與孤兒已刪資料夾）
    const tb = rawP?.taskBoard ?? null;
    if (tb && (tb.state === 'broken' || tb.state === 'unreadable' || (tb.state === 'no-main' && !orphanGoneReported && !isSuppressedNoMain(rawP)))) {
      const msg = zhEn(
        `誠實任務板異常或問不到：${tb.note ?? tb.state}（跑 agy-pipeline --tasks 查看）`,
        `Honest task board couldn't be checked or has errors: ${tb.note ?? tb.state} (run agy-pipeline --tasks)`,
      );
      unknownItems.push(makeItem({
        text: projTag(msg),
        project: p.name,
        projectLabel: p.displayName,
        detail: msg,
        tag: zhEn('誠實任務板', 'Honest task board'),
        itemKind: 'unknown',
      }));
    } else if (tb?.state === 'ok' && Number(tb.listedCounts?.unknown ?? tb.counts?.unknown ?? 0) > 0) {
      const listedUnknown = Number(tb.listedCounts?.unknown ?? tb.counts?.unknown ?? 0);
      const msg = zhEn(
        `誠實任務板有 ${listedUnknown} 項「問不到／待釐清」（跑 agy-pipeline --tasks 查看）`,
        `Honest task board has ${plural(listedUnknown, 'item')} in "Unknown / clarify" (run agy-pipeline --tasks)`,
      );
      unknownItems.push(makeItem({
        text: projTag(msg),
        project: p.name,
        projectLabel: p.displayName,
        detail: msg,
        tag: zhEn('誠實任務板', 'Honest task board'),
        itemKind: 'unknown',
      }));
    }

    // 2. 防丟與衝突警示（已結案未存未併、跨 worktree 衝突／檢查不全、main 未推／問不到）
    for (const r of p.rows ?? []) {
      if (!r.closed) continue;
      const itemText = (r.items ?? []).map((i) => i.text).filter(Boolean).join(zhEn('；', '; '));
      const allClosedUnknown = (r.items ?? []).length > 0 && (r.items ?? []).every((i) => i.kind === 'unknown');
      const metaParts = [r.closedNote, r.last].filter(Boolean).join(' · ');
      lossItems.push(makeItem({
        text: zhEn(
          `【${p.displayName}】「${r.title}」（${r.closedNote ? `${r.closedNote} · ` : ''}${r.last}）：${itemText}`,
          `[${p.displayName}] "${r.title}" (${r.closedNote ? `${r.closedNote} · ` : ''}${r.last}): ${itemText}`,
        ),
        project: p.name,
        projectLabel: p.displayName,
        sessionId: r.id,
        title: r.title,
        detail: itemText,
        meta: metaParts || null,
        tag: allClosedUnknown
          ? zhEn('已結案問不到', 'Closed unknown')
          : zhEn('已結案未存／未併', 'Closed uncommitted/unmerged'),
        itemKind: allClosedUnknown ? 'unknown' : 'ask',
      }));
    }
    for (const c of p.conflicts ?? []) {
      if (!c?.text) continue;
      const isUnk = c.kind === 'unknown';
      lossItems.push(makeItem({
        text: projTag(c.text),
        project: p.name,
        projectLabel: p.displayName,
        detail: c.text,
        tag: isUnk ? zhEn('衝突檢查不全', 'Incomplete conflict check') : zhEn('跨 worktree 衝突', 'Cross-worktree conflict'),
        itemKind: isUnk ? 'unknown' : 'ask',
      }));
    }
    if (p.push) {
      const isUnk = p.pushKind === 'unknown';
      lossItems.push(makeItem({
        text: projTag(p.push),
        project: p.name,
        projectLabel: p.displayName,
        detail: p.push,
        tag: isUnk ? zhEn('main 問不到', 'main unknown') : zhEn('main 尚未 push', 'main not pushed'),
        itemKind: isUnk ? 'unknown' : 'ask',
      }));
    }

    // 3 / 4 / 5. 進行中對話：等你拍板、問不到與看不全、進行中待辦、可按結案
    for (const r of p.rows ?? []) {
      if (r.closed) continue;
      const rowPrefix = zhEn(`【${p.displayName}】「${r.title}」`, `[${p.displayName}] "${r.title}"`);
      for (const i of r.items ?? []) {
        if (i.kind === 'ask') {
          askItems.push(makeItem({
            text: zhEn(`${rowPrefix}：${i.text}`, `${rowPrefix}: ${i.text}`),
            project: p.name,
            projectLabel: p.displayName,
            sessionId: r.id,
            title: r.title,
            detail: i.text,
            meta: r.last || null,
            tag: zhEn('等你拍板', 'Needs your call'),
            itemKind: 'ask',
          }));
        } else if (i.kind === 'unknown') {
          unknownItems.push(makeItem({
            text: zhEn(`${rowPrefix}：${i.text}`, `${rowPrefix}: ${i.text}`),
            project: p.name,
            projectLabel: p.displayName,
            sessionId: r.id,
            title: r.title,
            detail: i.text,
            meta: r.last || null,
            tag: zhEn('問不到／看不全', 'Couldn\'t check'),
            itemKind: 'unknown',
          }));
        }
      }

      const rawS = rawP?.sessions?.find((s) => s.id === r.id) ?? null;
      let extraUnknown = false;
      if (rawS?.unknownNote) {
        unknownItems.push(makeItem({
          text: zhEn(`${rowPrefix}：${rawS.unknownNote}`, `${rowPrefix}: ${rawS.unknownNote}`),
          project: p.name,
          projectLabel: p.displayName,
          sessionId: r.id,
          title: r.title,
          detail: rawS.unknownNote,
          meta: r.last || null,
          tag: zhEn('訊息格式未知', 'Unknown message format'),
          itemKind: 'unknown',
        }));
        extraUnknown = true;
      }
      for (const note of specUnknownItems(rawS, { ago })) {
        unknownItems.push(makeItem({
          text: zhEn(`${rowPrefix}：${note}`, `${rowPrefix}: ${note}`),
          project: p.name,
          projectLabel: p.displayName,
          sessionId: r.id,
          title: r.title,
          detail: note,
          meta: r.last || null,
          tag: zhEn('規格異常', 'Spec issue'),
          itemKind: 'unknown',
        }));
        extraUnknown = true;
      }

      const openTodo = (r.items ?? []).filter((i) => i.kind === 'todo').map((i) => i.text).filter(Boolean);
      if (openTodo.length) {
        const detailText = openTodo.join(zhEn('；', '; '));
        todoItems.push(makeItem({
          text: zhEn(
            `${rowPrefix}（${r.last}）：${detailText}`,
            `${rowPrefix} (${r.last}): ${detailText}`,
          ),
          project: p.name,
          projectLabel: p.displayName,
          sessionId: r.id,
          title: r.title,
          detail: detailText,
          meta: r.last || null,
          tag: zhEn('進行中待辦', 'Open work'),
          itemKind: 'todo',
        }));
      } else if (r.clear && !extraUnknown) {
        closeableItems.push(makeItem({
          text: zhEn(
            `${rowPrefix}（${r.last}）：${r.clear}`,
            `${rowPrefix} (${r.last}): ${r.clear}`,
          ),
          project: p.name,
          projectLabel: p.displayName,
          sessionId: r.id,
          title: r.title,
          detail: r.clear,
          meta: r.last || null,
          tag: zhEn('可按結案', 'Ready to close'),
          itemKind: 'closeable',
        }));
      }
    }
  }

  // 6. 可開工的待辦項目（同時收錄誠實任務板 ready 任務與尚存未開始 --suggest 建議卡；不單獨打破靜音）
  const readyTasks = [];
  const openCards = [];
  for (const p of all?.projects ?? []) {
    const projName = p.displayName ?? p.name;
    if (p.taskBoard?.state === 'ok') {
      for (const t of p.taskBoard.columns?.ready ?? []) {
        const epic = t.epic ? `[${t.epic}] ` : '';
        readyTasks.push(makeItem({
          text: zhEn(
            `【${projName}】${t.id} ${epic}「${t.title}」（任務板可開工）`,
            `[${projName}] ${t.id} ${epic}"${t.title}" (task board ready)`,
          ),
          project: p.name,
          projectLabel: projName,
          title: `${t.id} ${epic}${t.title}`,
          detail: t.reason ?? zhEn('任務板可開工', 'Task board ready'),
          meta: t.spec ? zhEn(`規格：${t.spec}`, `Spec: ${t.spec}`) : null,
          tag: zhEn('誠實任務板', 'Honest task board'),
          itemKind: 'cards',
          sourceKind: 'task',
        }));
      }
    }
    for (const sg of p.suggestions ?? []) {
      if (cardState(sg) !== 'open') continue;
      const titleText = `${sg.title ?? zhEn('（沒有標題）', '(no title)')}${(sg.cut ?? []).includes('title') ? '…' : ''}`;
      const targetDetail = sg.openIn
        ? (sg.openIn.name
          ? zhEn(`要開在「${sg.openIn.name}」`, `to open in "${sg.openIn.name}"`)
          : zhEn('要開在別的資料夾（路徑沒記完整）', 'to open in another folder (path wasn\'t recorded in full)'))
        : zhEn('未開始的建議卡', 'Unstarted suggestion card');
      const target = sg.openIn
        ? (sg.openIn.name
          ? zhEn(` → 要開在「${sg.openIn.name}」`, ` -> to open in "${sg.openIn.name}"`)
          : zhEn(' → 要開在別的資料夾（路徑沒記完整）', ' -> to open in another folder (path wasn\'t recorded in full)'))
        : '';
      const when = sg.ts ? ago(sg.ts) : null;
      openCards.push(makeItem({
        text: zhEn(
          `【${projName}】「${titleText}」${target}${when ? ` · ${when}` : ''}`,
          `[${projName}] "${titleText}"${target}${when ? ` · ${when}` : ''}`,
        ),
        project: p.name,
        projectLabel: projName,
        title: titleText,
        detail: targetDetail,
        meta: when,
        tag: zhEn('建議卡', 'Suggestion card'),
        itemKind: 'cards',
        sourceKind: 'card',
      }));
    }
  }
  const hasTasks = readyTasks.length > 0;
  const hasCards = openCards.length > 0;
  const readyItems = [...readyTasks, ...openCards];
  const cardsTitle = hasTasks && hasCards
    ? zhEn('可開工的待辦項目（任務板＋未開始建議卡）', 'Ready to start (task board + unstarted suggestion cards)')
    : hasTasks
      ? zhEn('可開工的待辦項目（誠實任務板）', 'Ready to start (honest task board)')
      : zhEn('可開工的待辦項目（還沒開始的建議卡）', 'Ready to start (unstarted suggestion cards)');
  const cardsCliTitle = hasTasks && hasCards
    ? zhEn('【可開工的待辦項目（任務板＋未開始建議卡）】', '[Ready to start (task board + unstarted suggestion cards)]')
    : hasTasks
      ? zhEn('【可開工的待辦項目（誠實任務板）】', '[Ready to start (honest task board)]')
      : zhEn('【可開工的待辦項目（還沒開始的建議卡）】', '[Ready to start (unstarted suggestion cards)]');
  const readyBadge = hasTasks && hasCards
    ? zhEn(
      `可開工 ${readyItems.length} 項（任務 ${readyTasks.length}、建議卡 ${openCards.length}）`,
      `Ready to start: ${readyItems.length} (${plural(readyTasks.length, 'task')}, ${plural(openCards.length, 'card')})`,
    )
    : hasTasks
      ? zhEn(`可開工任務 ${readyTasks.length} 項`, `Ready tasks: ${readyTasks.length}`)
      : hasCards
        ? zhEn(`可開工建議卡 ${openCards.length} 張`, `Ready suggestion cards: ${openCards.length}`)
        : null;
  if (readyItems.length) {
    cardItems.push(...readyItems.slice(0, cardCap));
    const more = readyItems.length > cardCap;
    const sumText = !hasTasks && hasCards
      ? (more
        ? zhEn(
          `……等共 ${openCards.length} 張（在對應專案資料夾執行 agy-pipeline --cards 查看完整內容）`,
          `...and more (${plural(openCards.length, 'card')} total; run agy-pipeline --cards in the corresponding project folder to see all of them)`,
        )
        : zhEn(
          `共 ${openCards.length} 張（在對應專案資料夾執行 agy-pipeline --cards 查看詳情）`,
          `${plural(openCards.length, 'card')} total (run agy-pipeline --cards in the corresponding project folder for details)`,
        ))
      : hasTasks && !hasCards
        ? (more
          ? zhEn(
            `……等共 ${readyTasks.length} 項（在對應專案資料夾執行 agy-pipeline --tasks 查看完整內容）`,
            `...and more (${plural(readyTasks.length, 'task')} total; run agy-pipeline --tasks in the corresponding project folder to see all of them)`,
          )
          : zhEn(
            `共 ${readyTasks.length} 項（在對應專案資料夾執行 agy-pipeline --tasks 查看詳情）`,
            `${plural(readyTasks.length, 'task')} total (run agy-pipeline --tasks in the corresponding project folder for details)`,
          ))
        : (more
          ? zhEn(
            `……等共 ${readyItems.length} 項（任務 ${readyTasks.length} 項、建議卡 ${openCards.length} 張；執行 agy-pipeline --tasks／--cards 查看完整內容）`,
            `...and more (${readyItems.length} total: ${plural(readyTasks.length, 'task')}, ${plural(openCards.length, 'card')}; run agy-pipeline --tasks / --cards to see all of them)`,
          )
          : zhEn(
            `共 ${readyItems.length} 項（任務 ${readyTasks.length} 項、建議卡 ${openCards.length} 張；執行 agy-pipeline --tasks／--cards 查看詳情）`,
            `${readyItems.length} total (${plural(readyTasks.length, 'task')}, ${plural(openCards.length, 'card')}; run agy-pipeline --tasks / --cards for details)`,
          ));
    cardItems.push(makeItem({ text: sumText, detail: sumText, itemKind: 'cards', summary: true }));
  }

  const groupDefs = [
    { id: 'system', title: zhEn('系統與服務提醒', 'System & service alerts'), cliTitle: zhEn('【系統與服務提醒】', '[System & service alerts]'), kind: 'unknown', items: systemItems },
    { id: 'loss', title: zhEn('防丟與衝突警示', 'Data-loss & conflict alerts'), cliTitle: zhEn('【防丟與衝突警示】', '[Data-loss & conflict alerts]'), kind: 'ask', items: lossItems },
    { id: 'ask', title: zhEn('等你拍板', 'Needs your decision'), cliTitle: zhEn('【等你拍板】', '[Needs your decision]'), kind: 'ask', items: askItems },
    { id: 'unknown', title: zhEn('問不到與看不全', 'Couldn\'t check or incomplete'), cliTitle: zhEn('【問不到與看不全】', '[Couldn\'t check or incomplete]'), kind: 'unknown', items: unknownItems },
    { id: 'todo', title: zhEn('進行中待辦', 'Open work in progress'), cliTitle: zhEn('【進行中待辦】', '[Open work in progress]'), kind: 'todo', items: todoItems },
    { id: 'closeable', title: zhEn('可按結案', 'Ready to close'), cliTitle: zhEn('【可按結案】', '[Ready to close]'), kind: 'closeable', items: closeableItems },
    { id: 'cards', title: cardsTitle, cliTitle: cardsCliTitle, kind: 'cards', items: cardItems, ...(readyItems.length ? { total: readyItems.length, badge: readyBadge } : {}) },
  ];

  const urgentItems = [...systemItems.filter((it) => !it.onTopBanner), ...lossItems];
  const zoneDefs = [
    { id: 'urgent', title: zhEn('緊急警示', 'Urgent alerts'), kind: 'urgent', items: urgentItems },
    { id: 'ask', title: zhEn('等你拍板', 'Needs your decision'), kind: 'ask', items: askItems },
    { id: 'unknown', title: zhEn('問不到與看不全', 'Couldn\'t check or incomplete'), kind: 'unknown', items: unknownItems },
    { id: 'todo', title: zhEn('進行中', 'In progress'), kind: 'todo', items: todoItems },
    { id: 'closeable', title: zhEn('可結案', 'Ready to close'), kind: 'closeable', items: closeableItems },
    { id: 'cards', title: cardsTitle, kind: 'cards', items: cardItems, ...(readyItems.length ? { total: readyItems.length, badge: readyBadge } : {}) },
  ];

  const sections = Object.fromEntries(groupDefs.map((g) => [g.id, g.items.map((it) => it.text)]));
  const groups = groupDefs.filter((g) => g.items.length > 0).map(({ id, title: gTitle, kind, items, total, badge }) => ({
    id, title: gTitle, kind, items, ...(total !== undefined ? { total } : {}), ...(badge ? { badge } : {}),
  }));
  const zones = zoneDefs.filter((z) => z.items.length > 0).map(({ id, title: zTitle, kind, items, total, badge }) => ({
    id, title: zTitle, kind, items, ...(total !== undefined ? { total } : {}), ...(badge ? { badge } : {}),
  }));

  const clear = !(systemItems.length || lossItems.length || askItems.length || unknownItems.length || todoItems.length || closeableItems.length);
  const goneHidden = boardProjects.some((p) => p.goneHidden);
  const title = zhEn('工地晨報（所有專案）', 'Site brief (all projects)');
  const clearLine = clear
    ? zhEn(
      `目前沒有列出故障、待拍板、未存未併或進行中待辦（已檢查 ${projectCount} 個專案；這只代表紀錄裡看得到的項目都沒列）${goneHidden ? '（已結案且資料夾已經不在的看不到）' : ''}。`,
      `No faults, pending decisions, uncommitted/unmerged work, or open tasks are listed right now (checked ${plural(projectCount, 'project')}; this only reflects what can be seen in the records)${goneHidden ? ' (closed conversations whose folders are gone can\'t be seen)' : ''}.`,
    )
    : null;
  const topOnlyLine = zhEn(
    '上方全機提醒之外，目前沒有列出其他待拍板、未存未併或進行中待辦。',
    'Aside from the alerts at the top, no other pending decisions, uncommitted/unmerged work, or open tasks are listed right now.',
  );
  const goneNote = !clear && goneHidden
    ? zhEn('註：已結案且資料夾已經不在的對話看不到。', 'Note: closed conversations whose folders are gone can\'t be seen.')
    : null;

  const lines = [title];
  const bullet = (t) => zhEn(`  ・${t}`, `  - ${t}`);
  if (clear) {
    lines.push(clearLine);
    const cardsDef = groupDefs.find((g) => g.id === 'cards');
    if (cardsDef?.items.length) lines.push('', cardsDef.cliTitle, ...cardsDef.items.map((it) => bullet(it.text)));
  } else {
    for (const g of groupDefs) {
      if (!g.items.length) continue;
      lines.push('', g.cliTitle, ...g.items.map((it) => bullet(it.text)));
    }
    if (goneNote) lines.push('', goneNote);
  }

  return {
    title,
    clear,
    clearLine,
    topOnlyLine,
    goneHidden,
    goneNote,
    projectCount,
    sections,
    groups,
    zones,
    lines,
    copyText: lines.join('\n'),
  };
}
