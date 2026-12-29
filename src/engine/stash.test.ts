import { describe, expect, it } from 'vitest';
import type { ActivityRun } from '../activities/types';
import { readStashedList, removeStashedDraft, upsertStashedDraft } from './stash';

function mkRun(runId: string, params: unknown, startedAt = 1000): ActivityRun {
  return {
    id: 'shells',
    runId,
    profileId: 'p1',
    startedAt,
    elapsedMs: 500,
    activityVer: 1,
    seed: 42,
    params: params as ActivityRun['params'],
    payload: [[100, 'd']],
  };
}

describe('activity-stash 多参数待续局', () => {
  it('同参数新稿和普通稿数量上限都不会淘汰已交付的另一局', () => {
    const old = mkRun('retry', ['a', 'b']);
    const pending = { ...old, retryEvidence: old.payload };
    let stash = upsertStashedDraft(undefined, 'shells', pending);
    stash = upsertStashedDraft(stash, 'shells', old);
    for (const c of 'abcdefghijk')
      stash = upsertStashedDraft(stash, 'shells', mkRun('round-' + c, [c, 'b']));
    const list = readStashedList(stash, 'shells');
    expect(list).toHaveLength(11);
    expect(list.at(-1)).toEqual(pending);
  });
  it('同一关的旧版短题与新版百键挑战可以分别恢复', () => {
    const params = { island: 0, level: 0, difficulty: 0 };
    const old = { ...mkRun('old', params), id: 'islands' };
    const challenge = { ...old, runId: 'new', activityVer: 2 };
    const both = upsertStashedDraft({ islands: old }, 'islands', challenge);
    expect(readStashedList(both, 'islands')).toEqual([challenge, old]);
    expect(removeStashedDraft(both, 'islands', 'new')).toEqual({ islands: [old] });
  });

  it('连续两次换键对邀请不覆盖旧草稿，且支持按 runId 分别恢复', () => {
    const ds = mkRun('run-ds', ['d', 's'], 1000);
    const sl = mkRun('run-sl', ['s', 'l'], 2000);

    // 1) 暂停 D/S 后接受 S/L 邀请
    let stash = upsertStashedDraft(undefined, 'shells', ds);
    expect(readStashedList(stash, 'shells').map((r) => r.runId)).toEqual(['run-ds']);

    // 2) 暂停 S/L 后再接受 F/J 邀请：D/S 与 S/L 两份都保留
    stash = upsertStashedDraft(stash, 'shells', sl);
    expect(readStashedList(stash, 'shells').map((r) => r.runId)).toEqual(['run-sl', 'run-ds']);

    // 3) 恢复 S/L 后，D/S 仍在暂存槽中
    const afterResumeSl = removeStashedDraft(stash, 'shells', 'run-sl');
    expect(readStashedList(afterResumeSl, 'shells').map((r) => r.runId)).toEqual(['run-ds']);

    // 4) 再恢复 D/S，暂存槽清空
    const afterResumeDs = removeStashedDraft(afterResumeSl, 'shells', 'run-ds');
    expect(afterResumeDs).toBeUndefined();
  });

  it('兼容旧版单对象暂存格式并同参数更新覆盖', () => {
    const legacy = mkRun('run-ds-old', ['d', 's'], 1000);
    const newer = mkRun('run-ds-new', ['d', 's'], 3000);
    const legacyMap = { shells: legacy };

    expect(readStashedList(legacyMap, 'shells').map((r) => r.runId)).toEqual(['run-ds-old']);
    const updated = upsertStashedDraft(legacyMap, 'shells', newer);
    expect(readStashedList(updated, 'shells').map((r) => r.runId)).toEqual(['run-ds-new']);
  });
});
