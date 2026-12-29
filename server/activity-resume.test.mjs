// 前端旧存档与服务端重放必须使用同一份开局题池。
import { expect, it } from 'vitest';
import { LESSONS } from '../src/content/lessons';
import { applyAttempt } from '../src/engine/progress';
import { activityContext } from '../src/activities/index';
import { prepareActivityReplay, settleActivity } from '../src/activities/session-rules';
import { proofread, evaluateProofreadEvidence } from '../src/activities/proofread/logic';
import { checkActivityRecord } from './activity-records.mjs';

function fixture(seed) {
  const progress = {};
  let at = 1000;
  for (const lesson of LESSONS) {
    progress[lesson.id] = applyAttempt(
      lesson,
      undefined,
      { stars: 3, accuracy: 1, wpm: 24 },
      at,
    ).next;
    if (lesson.id === '1-5') at = 3000;
    if (lesson.id === '2-1') break;
  }
  const original = activityContext(progress, undefined, undefined, 2000);
  const params = proofread.params(original, {});
  const { items } = proofread.replay.build(seed, params, original);
  const run = {
    id: proofread.id,
    profileId: 'child',
    runId: 'proof',
    activityVer: proofread.version,
    params,
    seed,
    startedAt: 2000,
    elapsedMs: 1200,
    payload: { itemIds: items.map((item) => item.id), entries: [answer(items[0], 0)] },
  };
  return { progress, run, items };
}

function answer(item, index) {
  return {
    itemId: item.id,
    actions: [
      { at: 2000 * index + 500, kind: 'pick', fieldId: item.diffFieldId },
      {
        at: 2000 * index + 1000,
        kind: 'submit',
        fieldId: item.diffFieldId,
        value: item.expectedValue,
      },
    ],
  };
}

it.each([1, 2])(
  '校对员通关 1-5 后存档，学到 2-1 时按原题序继续并通过服务端重放（种子 %i）',
  async (seed) => {
    const { progress, run, items } = fixture(seed);
    expect(run.params).toEqual({ layer: 'label' });
    const newer = proofread.replay.build(seed, run.params, activityContext(progress));
    expect(newer.items).not.toEqual(items);
    const { task, ctx } = prepareActivityReplay(proofread, run, progress);
    expect(task.items).toEqual(items);
    expect(evaluateProofreadEvidence(task, run.payload, run.elapsedMs)?.fixedCount).toBe(1);
    const submitted = {
      ...run,
      elapsedMs: 6000,
      payload: {
        itemIds: run.payload.itemIds,
        entries: [...run.payload.entries, ...task.items.map(answer).slice(1)],
      },
    };
    const local = await settleActivity(proofread, submitted, ctx, async () => {});
    expect(local).toMatchObject({ status: 'saved', result: { score: 150, passed: true } });
    const record = {
      ...submitted,
      clientId: run.runId,
      memberId: run.profileId,
      durationMs: submitted.elapsedMs,
      refId: run.id,
      complete: true,
    };
    expect(checkActivityRecord(record, { progress }).result).toEqual(local.result);
    expect(
      checkActivityRecord(
        { ...record, payload: { entries: newer.items.map(answer) } },
        { progress },
      ).reason,
    ).toBe('bad activity evidence');
  },
);

it('校对员兼容没有整组题号的旧存档，题号或动作顺序不符时保留原稿并停止恢复', () => {
  const { progress, run } = fixture(2);
  const { entries, itemIds } = run.payload;
  expect(
    prepareActivityReplay(proofread, { ...run, payload: { entries } }, progress),
  ).not.toBeNull();
  for (const payload of [
    { entries, itemIds: [itemIds[0], itemIds[2], itemIds[1]] },
    { entries: [{ ...entries[0], itemId: itemIds[1] }] },
    { entries: [{ ...entries[0], actions: entries[0].actions.toReversed() }] },
  ]) {
    const before = structuredClone(payload);
    expect(prepareActivityReplay(proofread, { ...run, payload }, progress)).toBeNull();
    expect(payload).toEqual(before);
  }
});
