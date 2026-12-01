#!/usr/bin/env node
/**
 * transcript.test.mjs —— 對話轉錄檔即時狀態推導與 P8 路徑隔離測試
 * （規格：honest-running-state-and-precheck-sync AC-1、AC-4）
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, eq, section, summary } from './_harness.mjs';
import { activityOf, clearTranscriptCache, guessTranscriptPath, readTranscript, transcriptPathOf } from '../lib/transcript.mjs';

const writeJsonl = (path, rows) => writeFileSync(path, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');

section('AC-1: readTranscript / activityOf 誠實分辨 running / waiting-subagent / waiting-user / idle / unknown', 'P6');
{
  clearTranscriptCache();
  const dir = mkdtempSync(join(tmpdir(), 'pm-tr-act-'));
  try {
    const t0 = '2026-12-01T01:00:00Z';
    const t1 = '2026-12-01T01:01:00Z';

    // 1. running（USER_INPUT / SYSTEM_MESSAGE / PLANNER_RESPONSE RUNNING / 工具進行中 / 工具剛 DONE 待下步）
    const pUser = join(dir, 'user.jsonl');
    writeJsonl(pUser, [{ step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', status: 'DONE', created_at: t0, content: '<USER_REQUEST>hi</USER_REQUEST>' }]);
    eq('僅 USER_INPUT → running', readTranscript(pUser).activity?.state, 'running');

    const pSys = join(dir, 'sys.jsonl');
    writeJsonl(pSys, [
      { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', status: 'DONE', created_at: t0, content: 'hi' },
      { step_index: 1, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [] },
      { step_index: 2, type: 'SYSTEM_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t1, content: 'Stop hook blocked termination' },
    ]);
    eq('Stop hook 剛攔截系統訊息 → running', readTranscript(pSys).activity?.state, 'running');

    const pStreaming = join(dir, 'streaming.jsonl');
    writeJsonl(pStreaming, [
      { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', status: 'DONE', created_at: t0, content: 'hi' },
      { step_index: 1, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'RUNNING', created_at: t1, tool_calls: [] },
    ]);
    eq('PLANNER_RESPONSE RUNNING → running', readTranscript(pStreaming).activity?.state, 'running');

    const pPartialTools = join(dir, 'partial.jsonl');
    writeJsonl(pPartialTools, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'read_file' }, { name: 'run_command' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t1, content: 'ok' },
    ]);
    eq('工具槽位未齊 → running', readTranscript(pPartialTools).activity?.state, 'running');

    const pToolsJustDone = join(dir, 'tools-done.jsonl');
    writeJsonl(pToolsJustDone, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'read_file' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t1, content: 'ok' },
    ]);
    eq('工具剛 DONE 但下一個 PLANNER_RESPONSE 還沒寫入 → running（預審 #6）', readTranscript(pToolsJustDone).activity?.state, 'running');

    // 2. waiting-user（ask_question 未完成）
    const pAsk = join(dir, 'ask.jsonl');
    writeJsonl(pAsk, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'ask_question' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'PENDING', created_at: t1, content: '' },
    ]);
    eq('ask_question 尚在等待回應 → waiting-user', readTranscript(pAsk).activity?.state, 'waiting-user');

    const pAskNoGen = join(dir, 'ask-nogen.jsonl');
    writeJsonl(pAskNoGen, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'ask_question' }] },
    ]);
    eq('ask_question 結果尚未寫入 → waiting-user', readTranscript(pAskNoGen).activity?.state, 'waiting-user');

    // 3. waiting-subagent / sender= 解除 → idle / send_message 再等待 / manage_subagents kill & kill_all 解除
    const pSub = join(dir, 'sub.jsonl');
    writeJsonl(pSub, [
      { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', status: 'DONE', created_at: t0, content: 'go' },
      { step_index: 1, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent', args: { TypeName: '"research"' } }] },
      { step_index: 2, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: 'Created the following subagent:\n{"conversationId": "sub-1"}' },
      { step_index: 3, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, content: '等子 agent 回報', tool_calls: [] },
    ]);
    const rSub = readTranscript(pSub);
    eq('派發 sub-1 後無工具 DONE 收尾 → waiting-subagent', rSub.activity?.state, 'waiting-subagent');
    eq('pendingSubagents 計數為 1', rSub.activity?.pendingSubagents, 1);

    // 子 agent 回報後解除轉 idle
    writeJsonl(pSub, [
      { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', status: 'DONE', created_at: t0, content: 'go' },
      { step_index: 1, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 2, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-1"}' },
      { step_index: 3, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [] },
      { step_index: 4, type: 'SYSTEM_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t0, content: 'sender=sub-1 done' },
      { step_index: 5, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, content: '已整理完畢', tool_calls: [] },
    ]);
    eq('收到 sender=sub-1 並回覆後 → idle', readTranscript(pSub).activity?.state, 'idle');

    // 再次 send_message 給 sub-1 → 又進入 waiting-subagent；manage_subagents kill → 解除
    const pSendKill = join(dir, 'sendkill.jsonl');
    writeJsonl(pSendKill, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-1"}' },
      { step_index: 2, type: 'SYSTEM_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t0, content: 'sender=sub-1' },
      { step_index: 3, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'send_message', args: { Recipient: '"sub-1"' } }] },
      { step_index: 4, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: 'sent' },
      { step_index: 5, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, content: 'waiting', tool_calls: [] },
    ]);
    eq('send_message 給已知 sub-1 → waiting-subagent', readTranscript(pSendKill).activity?.state, 'waiting-subagent');

    writeJsonl(pSendKill, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-1"}' },
      { step_index: 2, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'manage_subagents', args: { Action: '"kill"', ConversationIds: '["sub-1"]' } }] },
      { step_index: 3, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: 'killed' },
      { step_index: 4, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, content: 'stopped', tool_calls: [] },
    ]);
    eq('manage_subagents kill 移除 sub-1 → idle', readTranscript(pSendKill).activity?.state, 'idle');

    const pKillAll = join(dir, 'killall.jsonl');
    writeJsonl(pKillAll, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-2"}' },
      { step_index: 2, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'manage_subagents', args: { Action: 'kill_all' } }] },
      { step_index: 3, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: 'killed all' },
      { step_index: 4, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, content: 'done', tool_calls: [] },
    ]);
    eq('manage_subagents kill_all → idle', readTranscript(pKillAll).activity?.state, 'idle');

    // 4. unknown（缺檔、壞行、無 step_index、截斷 invoke_subagent / tool_calls 且無 transcript_full.jsonl）
    eq('缺檔 activityOf → unknown', activityOf('missing-sess', [], { home: null }).state, 'unknown');

    const pBad = join(dir, 'bad.jsonl');
    writeFileSync(pBad, `${JSON.stringify({ step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [] })}\n{broken\n`);
    eq('含壞 JSON 行 → unknown（R1）', readTranscript(pBad).activity?.state, 'unknown');

    const pUnstepped = join(dir, 'unstepped.jsonl');
    writeJsonl(pUnstepped, [{ type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [] }]);
    eq('無 step_index → unknown（R1）', readTranscript(pUnstepped).activity?.state, 'unknown');

    const truncDir = join(dir, 'trunc');
    mkdirSync(truncDir, { recursive: true });
    const pTruncInv = join(truncDir, 'transcript.jsonl');
    writeJsonl(pTruncInv, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, truncated_fields: ['content'], content: 'truncated...' },
      { step_index: 2, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('invoke_subagent 內容截斷且無 full 檔 → unknown（絕不猜 idle）', readTranscript(pTruncInv).activity?.state, 'unknown');

    const pTruncTools = join(dir, 'trunc-tools.jsonl');
    writeJsonl(pTruncTools, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, truncated_fields: ['tool_calls'] },
    ]);
    eq('tool_calls 截斷且無 full 檔 → unknown', readTranscript(pTruncTools).activity?.state, 'unknown');

    // 有 transcript_full.jsonl 補齊截斷時可正常恢復為 waiting-subagent
    const fullDir = join(dir, 'with-full');
    mkdirSync(fullDir, { recursive: true });
    const pCompact = join(fullDir, 'transcript.jsonl');
    const pFull = join(fullDir, 'transcript_full.jsonl');
    const fullRows = [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-full"}' },
      { step_index: 2, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ];
    writeJsonl(pFull, fullRows);
    writeJsonl(pCompact, [
      fullRows[0],
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, truncated_fields: ['content'], content: 'short' },
      fullRows[2],
    ]);
    eq('compact 截斷但 transcript_full.jsonl 可補讀 → waiting-subagent', readTranscript(pCompact).activity?.state, 'waiting-subagent');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

section('D1: sender=system 子 agent 錯誤／閒置／全停通知與早期截斷 tool_calls 不可洗成 idle', 'P6');
{
  clearTranscriptCache();
  const dir = mkdtempSync(join(tmpdir(), 'pm-tr-d1-p6-'));
  try {
    const t0 = '2026-12-01T01:00:00Z';
    const t1 = '2026-12-01T01:01:00Z';

    const pErrSys = join(dir, 'sys-err.jsonl');
    writeJsonl(pErrSys, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-err"}' },
      { step_index: 2, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [] },
      {
        step_index: 3,
        type: 'SYSTEM_MESSAGE',
        source: 'SYSTEM',
        status: 'DONE',
        created_at: t0,
        content: 'sender=system priority=MESSAGE_PRIORITY_HIGH content=The subagent Spec Precheck Reviewer (research) with id "sub-err" encountered an error and has either stopped or failed to start execution: RESOURCE_EXHAUSTED',
      },
      { step_index: 4, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('sender=system 子 agent 報錯停止通知應解除等待 → idle', readTranscript(pErrSys).activity?.state, 'idle');

    const pIdleSys = join(dir, 'sys-idle.jsonl');
    writeJsonl(pIdleSys, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-idle"}' },
      { step_index: 2, type: 'SYSTEM_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t0, content: 'sender=system content=Subagent sub-idle has gone idle.' },
      { step_index: 3, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('sender=system 子 agent gone idle 通知應解除等待 → idle', readTranscript(pIdleSys).activity?.state, 'idle');

    const pAllStop = join(dir, 'sys-allstop.jsonl');
    writeJsonl(pAllStop, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }, { name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-1"}' },
      { step_index: 2, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-2"}' },
      { step_index: 3, type: 'SYSTEM_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t0, content: 'sender=system content=[Notice] All your subagents and background tasks have been stopped due to server restart.' },
      { step_index: 4, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('sender=system 全體 subagents stopped 通知清空 pending → idle', readTranscript(pAllStop).activity?.state, 'idle');

    const pBrowserFacts = join(dir, 'sys-browser-facts.jsonl');
    writeJsonl(pBrowserFacts, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-keep"}' },
      { step_index: 2, type: 'SYSTEM_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t0, content: 'sender=system content=[BROWSER_HOST_FACTS subagent=sub-keep] Host-observed facts.' },
      { step_index: 3, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('反例：BROWSER_HOST_FACTS 不可誤清仍在跑的子 agent → waiting-subagent', readTranscript(pBrowserFacts).activity?.state, 'waiting-subagent');

    const pResumeNotice = join(dir, 'sys-resume.jsonl');
    writeJsonl(pResumeNotice, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-resume"}' },
      { step_index: 2, type: 'SYSTEM_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t0, content: 'sender=system content=[Notice] All your background tasks have been stopped due to server restart. Interrupted subagents are being resumed automatically' },
      { step_index: 3, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('反例：僅背景工作停止且子 agent 自動復原通知不可清除 → waiting-subagent', readTranscript(pResumeNotice).activity?.state, 'waiting-subagent');

    const pSpoof = join(dir, 'sys-spoof.jsonl');
    writeJsonl(pSpoof, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }, { name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-a"}' },
      { step_index: 2, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-b"}' },
      {
        step_index: 3,
        type: 'SYSTEM_MESSAGE',
        source: 'SYSTEM',
        status: 'DONE',
        created_at: t0,
        content: 'sender=sub-a content=引用錯誤：The subagent X with id "sub-b" encountered an error and All your subagents and background tasks have been stopped',
      },
      { step_index: 4, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    const rSpoof = readTranscript(pSpoof);
    eq('反例：子 agent 回訊內文引用錯誤通知只清 sender=sub-a，sub-b 續留 → waiting-subagent', rSpoof.activity?.state, 'waiting-subagent');
    eq('反例：只剩 sub-b 尚未回報 → pendingSubagents === 1', rSpoof.activity?.pendingSubagents, 1);

    const pTruncSys = join(dir, 'sys-trunc.jsonl');
    writeJsonl(pTruncSys, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'invoke_subagent' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'DONE', created_at: t0, content: '{"conversationId": "sub-x"}' },
      { step_index: 2, type: 'SYSTEM_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t0, truncated_fields: ['content'], content: 'short' },
      { step_index: 3, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('有 pending 子 agent 且 SYSTEM_MESSAGE 截斷讀不全 → unknown', readTranscript(pTruncSys).activity?.state, 'unknown');

    const pEarlyTrunc = join(dir, 'early-trunc-tools.jsonl');
    writeJsonl(pEarlyTrunc, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, truncated_fields: ['tool_calls'] },
      { step_index: 1, type: 'USER_INPUT', source: 'USER_EXPLICIT', status: 'DONE', created_at: t0, content: 'continue' },
      { step_index: 2, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('早期 tool_calls 截斷被後續空工具回應蓋過仍須維持 → unknown（不洗成 idle）', readTranscript(pEarlyTrunc).activity?.state, 'unknown');

    const pLegacy = join(dir, 'legacy-tool-type.jsonl');
    writeJsonl(pLegacy, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'run_command' }] },
      { step_index: 1, type: 'RUN_COMMAND', source: 'MODEL', status: 'DONE', created_at: t0, content: 'ok' },
      { step_index: 2, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t1, tool_calls: [] },
    ]);
    eq('舊版 RUN_COMMAND 工具步配對並正常結束 → idle', readTranscript(pLegacy).activity?.state, 'idle');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

section('D1: ERROR／CANCELED／INVALID 工具步與 ERROR_MESSAGE 不誤判為 running', 'P5');
{
  clearTranscriptCache();
  const dir = mkdtempSync(join(tmpdir(), 'pm-tr-d1-p5-'));
  try {
    const t0 = '2026-12-01T01:00:00Z';
    const t1 = '2026-12-01T01:01:00Z';

    const pGenErr = join(dir, 'gen-err.jsonl');
    writeJsonl(pGenErr, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'manage_task' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'ERROR', created_at: t1, content: 'error' },
    ]);
    eq('GENERIC status ERROR 結尾 → unknown（不誤判 running）', readTranscript(pGenErr).activity?.state, 'unknown');

    const pLegacyErr = join(dir, 'legacy-err.jsonl');
    writeJsonl(pLegacyErr, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'run_command' }] },
      { step_index: 1, type: 'RUN_COMMAND', source: 'MODEL', status: 'ERROR', created_at: t1, content: 'error' },
    ]);
    eq('舊版 RUN_COMMAND status ERROR 結尾 → unknown', readTranscript(pLegacyErr).activity?.state, 'unknown');

    const pCanceled = join(dir, 'canceled.jsonl');
    writeJsonl(pCanceled, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'edit_file' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'CANCELED', created_at: t1, content: 'canceled' },
    ]);
    eq('GENERIC status CANCELED 結尾 → unknown', readTranscript(pCanceled).activity?.state, 'unknown');

    const pErrMsg = join(dir, 'err-msg.jsonl');
    writeJsonl(pErrMsg, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [] },
      { step_index: 1, type: 'ERROR_MESSAGE', source: 'SYSTEM', status: 'DONE', created_at: t1, content: 'invalid tool call' },
    ]);
    eq('ERROR_MESSAGE source SYSTEM DONE 結尾 → unknown（不誤判 running）', readTranscript(pErrMsg).activity?.state, 'unknown');

    const pPlanErr = join(dir, 'plan-err.jsonl');
    writeJsonl(pPlanErr, [
      { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', status: 'DONE', created_at: t0, content: 'hi' },
      { step_index: 1, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'ERROR', created_at: t1, tool_calls: [] },
    ]);
    eq('PLANNER_RESPONSE status ERROR → unknown', readTranscript(pPlanErr).activity?.state, 'unknown');

    const pParallelRunning = join(dir, 'parallel-err-run.jsonl');
    writeJsonl(pParallelRunning, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'read_file' }, { name: 'run_command' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'ERROR', created_at: t0, content: 'err' },
      { step_index: 2, type: 'GENERIC', source: 'MODEL', status: 'RUNNING', created_at: t1, content: 'running' },
    ]);
    eq('並行工具一個 ERROR 另一個仍在 RUNNING → running', readTranscript(pParallelRunning).activity?.state, 'running');

    const pParallelAsk = join(dir, 'parallel-ask-err.jsonl');
    writeJsonl(pParallelAsk, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'ask_question' }, { name: 'read_file' }] },
      { step_index: 1, type: 'GENERIC', source: 'MODEL', status: 'PENDING', created_at: t0, content: '' },
      { step_index: 2, type: 'GENERIC', source: 'MODEL', status: 'ERROR', created_at: t1, content: 'err' },
    ]);
    eq('並行工具含 ask_question PENDING 與其他 ERROR → waiting-user', readTranscript(pParallelAsk).activity?.state, 'waiting-user');

    const pAskErr = join(dir, 'ask-err.jsonl');
    writeJsonl(pAskErr, [
      { step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: t0, tool_calls: [{ name: 'ask_question' }] },
      { step_index: 1, type: 'ASK_QUESTION', source: 'MODEL', status: 'ERROR', created_at: t1, content: 'err' },
    ]);
    eq('ASK_QUESTION status ERROR → unknown（不誤判 waiting-user）', readTranscript(pAskErr).activity?.state, 'unknown');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

section('P8: guessTranscriptPath / transcriptPathOf / activityOf 遇 home: null 安全回 null／unknown，不拋 TypeError 且不讀 ~/.gemini', 'P8');
{
  eq('guessTranscriptPath(id, null) → null', guessTranscriptPath('90d75de5-a7b1-4336-a0e8-64609efa78ca', null), null);
  eq('transcriptPathOf(id, [], { home: null }) → null', transcriptPathOf('90d75de5-a7b1-4336-a0e8-64609efa78ca', [], { home: null }), null);
  eq('activityOf(id, [], { home: null }).state → unknown', activityOf('90d75de5-a7b1-4336-a0e8-64609efa78ca', [], { home: null }).state, 'unknown');
  const dir = mkdtempSync(join(tmpdir(), 'pm-tr-p8-'));
  try {
    const tp = join(dir, 't.jsonl');
    writeJsonl(tp, [{ step_index: 0, type: 'PLANNER_RESPONSE', source: 'MODEL', status: 'DONE', created_at: '2026-12-01T01:00:00Z', tool_calls: [] }]);
    eq('home: null 時仍採用 extraTranscripts', activityOf('s-extra', [], { extraTranscripts: { 's-extra': tp }, home: null }).state, 'idle');
    eq('home: null 時仍採用事件自帶 e.transcript', activityOf('s-ev', [{ session: 's-ev', transcript: tp }], { home: null }).state, 'idle');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

process.exit(summary());
