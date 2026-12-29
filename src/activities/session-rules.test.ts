// 码头只推荐确实操作过的存档，兼容旧局。by AI.Coding
import { expect, it, vi } from 'vitest';
import {
  canRecommendDraft,
  lastMailAction,
  newActivityBadges,
  settleActivity,
  sortHarborDrafts,
} from './session-rules';
import { ACTIVITY_MAX_MS, type ActivityRun, type Json } from './types';
import { blankPart, blankMailInputs, type MailDraft } from '../engine/postcard';
import { activityBadges, activityContext } from './index';
import { emptyProgress } from '../engine/progress';
import { resolvePauseDialogState } from '../engine/restart';
import { createEmptyShadowDraft, shadowLab } from './shadow-lab/logic';
import { proofread } from './proofread/logic';
import { shells } from './shells/logic';

/** 构造保存在本机的未完成练习。 */
function sample(id: string, payload: Json, at?: number): ActivityRun {
  return {
    id,
    payload,
    profileId: 'a',
    runId: id,
    startedAt: 7,
    elapsedMs: 200,
    lastActionAt: at,
    seed: 3,
    activityVer: 1,
    params: null,
  };
}

it('浏览过的活动、空输入、默认草稿都不挤掉真正的练习', () => {
  for (const id of [
    'cards',
    'seasons',
    'shadow-lab',
    'proofread',
    'beat',
    'notes',
    'repair',
    'paper',
    'story',
    'maze',
    'relay',
    'islands',
  ]) {
    expect(canRecommendDraft(sample(id, null)), id).toBe(false);
  }
  expect(canRecommendDraft(sample('story', { steps: [], scriptId: 'A' }))).toBe(false);
  expect(canRecommendDraft(sample('story', { steps: [], scriptId: 'cloud' }))).toBe(true);
  expect(canRecommendDraft(sample('beat', { hits: [], tempo: 'slow' }))).toBe(true);
  expect(canRecommendDraft(sample('maze', { code: '', programs: [] }))).toBe(false);
  expect(canRecommendDraft(sample('cards', []))).toBe(false);
  expect(canRecommendDraft(sample('unknown', { key: 1 }))).toBe(false);
  expect(canRecommendDraft(sample('cards', null, 98))).toBe(true);
});

it('旧存档按开局时间保底，已作答的练习按最后操作排序并隔离其他成员', () => {
  const old = sample('cards', [[80, 0, 'yes']]);
  const paper = sample('paper', { text: '一份小报' }, 44);
  const maze = sample('maze', { code: 'go 1' }, 36);
  const other = { ...old, profileId: 'b', lastActionAt: 70 };
  expect(sortHarborDrafts([old, sample('seasons', null), maze, other, paper], 'a')).toEqual([
    paper,
    maze,
    old,
  ]);
});

it('邮袋按实际输入时间参与排序，单纯翻阅和退出不更新推荐', () => {
  const mail: MailDraft = {
    seed: 1,
    choice: 0,
    run: { runId: 'r', profileId: 'a', startedAt: 11 },
    parts: { english: blankPart(), pinyin: blankPart(), reply: blankPart() },
    step: 'english',
    wrong: false,
    recent: [],
    combo: 0,
    best: 0,
    savedAt: 40,
    inputs: blankMailInputs(),
  };
  expect(lastMailAction(mail)).toBe(0);
  mail.inputs!.english.push([22, 0, 'a']);
  expect(lastMailAction(mail)).toBe(22);
  mail.savedAt = 100;
  expect(lastMailAction(mail)).toBe(22);
  mail.step = 'delivered';
  expect(lastMailAction(mail)).toBe(0);
});

const passed = { ...emptyProgress(), firstPassedAt: 1 };
const ctx = activityContext({ '1-1': passed, '1-3': passed, '1-5': passed });

it.each([shadowLab, proofread])(
  '$id 空等到时不写成绩，也不允许继续或重试结算',
  async (activity) => {
    const run = {
      ...sample(activity.id, null),
      elapsedMs: ACTIVITY_MAX_MS,
      params: activity.params!(ctx, {}),
    };
    const save = vi.fn();
    const empty =
      activity.id === 'shadow-lab'
        ? createEmptyShadowDraft(shadowLab.replay!.build(run.seed, run.params, ctx)!)
        : { entries: [] };
    for (const payload of [null, empty as unknown as Json]) {
      const result = await settleActivity(activity, { ...run, payload }, ctx, save);
      expect(result.status).toBe('empty');
      if (result.status !== 'empty') throw new Error(result.status);
      expect(
        resolvePauseDialogState({
          error: '',
          hasRetryEvidence: false,
          timeUp: true,
          blocked: result.status,
        }),
      ).toMatchObject({
        heading: '这次还没作答',
        showResume: false,
        showRetry: false,
      });
    }
    expect(save).not.toHaveBeenCalled();
  },
);

it('校对员只答第一题就到时仍可结算，错题号证据无法重试写入', async () => {
  const params = proofread.params!(ctx, {});
  const run = { ...sample(proofread.id, null), params, elapsedMs: ACTIVITY_MAX_MS };
  const item = proofread.replay!.build(run.seed, params, ctx)!.items[0]!;
  const actions = [
    { at: 800, fieldId: item.diffFieldId, kind: 'submit', value: item.expectedValue },
  ];
  const save = vi.fn();
  const finish = (itemId: string) =>
    settleActivity(proofread, { ...run, payload: { entries: [{ itemId, actions }] } }, ctx, save);
  expect(await finish('unknown')).toEqual({ status: 'invalid' });
  expect(save).not.toHaveBeenCalled();
  expect(await finish(item.id)).toMatchObject({ status: 'saved', result: { score: 50 } });
  expect(save).toHaveBeenCalledTimes(1);
});

it('影子实验船只做预测也能结算，临时写盘失败后用同一份有效答案重试', async () => {
  const params = shadowLab.params!(ctx, {});
  const run = { ...sample(shadowLab.id, null), params, elapsedMs: ACTIVITY_MAX_MS };
  const payload = createEmptyShadowDraft(shadowLab.replay!.build(run.seed, params, ctx)!);
  payload.predict.firstChoice = 'bigger';
  const save = vi
    .fn()
    .mockRejectedValueOnce(new Error('quota'))
    .mockResolvedValueOnce({ coins: 0 });
  const attempt = await settleActivity(
    shadowLab,
    { ...run, payload: payload as unknown as Json },
    ctx,
    save,
  );
  expect(attempt.status).toBe('retry');
  if (attempt.status !== 'retry') throw new Error(attempt.status);
  expect(attempt.payload).toEqual(payload);
  const retry = await settleActivity(shadowLab, { ...run, payload: attempt.payload }, ctx, save);
  expect(retry).toMatchObject({ status: 'saved', result: { score: 0, passed: false } });
  expect(save).toHaveBeenCalledTimes(2);
});

it('贝壳辨键同一对连续满分只在首局提示新收藏，部分已有时仅提示剩余一枚', async () => {
  const params = ['f', 'j'];
  const run = { ...sample(shells.id, null), params, activityVer: shells.version, elapsedMs: 6000 };
  const task = shells.replay!.build(run.seed, params, ctx)!;
  const payload = task.targets.map((key, i) => [250 * (i + 1), key]);
  const played = { ...run, payload };
  const result = await settleActivity(shells, played, ctx, async (score) => ({
    badgeIds: activityBadges(shells, played, score),
  }));
  expect(result).toMatchObject({ status: 'saved', result: { score: 200 } });
  if (result.status !== 'saved') throw new Error(result.status);
  const first = newActivityBadges({ ...result.saved, freshBadgeIds: result.saved.badgeIds });
  expect(first.freshBadgeIds).toEqual(['shell:f', 'shell:j']);
  // 同样的达标记录遇到另一窗口先写入，或同一局丢回执后重提，均不重复提示。
  expect(newActivityBadges({ ...result.saved, freshBadgeIds: [] })).toEqual({
    freshBadgeIds: [],
    newBadgeIds: [],
  });
  expect(
    newActivityBadges({ ...result.saved, freshBadgeIds: ['shell:j'], medals: [{ id: 'first' }] }),
  ).toEqual({
    freshBadgeIds: ['shell:j'],
    newBadgeIds: ['first', 'shell:j'],
  });
});
