// 影子实验船光学模型、三步证据重放与曝光保护测试。
import { describe, expect, it } from 'vitest';
import { ACTIVITY_MAX_MS } from '../types';
import {
  EXPLORE_START_POS,
  MAX_PHASE_STEPS,
  MAX_POS,
  MIN_POS,
  SHADOW_HEIGHTS,
  SHADOW_VARIANTS,
  activity,
  buildShadowTask,
  createEmptyShadowDraft,
  evaluateShadowEvidence,
  hasMeaningfulShadowAction,
  pickShadowParams,
  replayShadowChallenge,
  replayShadowExplore,
  shadowHeightAt,
  shadowLab,
  stepShadowPos,
  verifyShadowLab,
  type ShadowPayload,
} from './logic';

const learnedFJ = ['f', 'j', ' '];
const ctxOk = {
  learnedKeys: learnedFJ,
  cleared: (id: string) => id === '1-1',
  familyItem: () => undefined,
};

const shellParams = {
  guidedSilhouette: 'fish' as const,
  challengeVariantId: 'shadow:shell:s7:t3',
};

describe('影子实验船 (shadow-lab)', () => {
  it('元数据、解锁条件与只读档案字段配置正确', () => {
    expect(activity).toBe(shadowLab);
    expect(activity.id).toBe('shadow-lab');
    expect(activity.version).toBe(1);
    expect(activity.scoring).toBe('replay');
    expect(activity.ranked).toBe(false);
    expect(activity.coins.perRun({ score: 100, chars: 6, passed: true })).toBe(0);
    expect(activity.coins.dailyFullCap).toBe(0);
    expect(activity.evidenceFields?.[1]).toEqual({
      params: ['guidedSilhouette', 'challengeVariantId'],
      payload: ['predict', 'explore', 'challenge'],
    });

    // 通关 1-1 且学会 F 和 J 后即可开放，不必等待 3-6
    expect(activity.unlock(ctxOk)).toBe(true);
    expect(activity.harborPriority?.(ctxOk)).toBe(12);
    expect(activity.unlock({ ...ctxOk, cleared: () => false })).toBe(false);
    expect(activity.harborPriority?.({ ...ctxOk, cleared: () => false })).toBe(0);
    expect(activity.unlock({ ...ctxOk, learnedKeys: ['f'] })).toBe(false);
  });

  it('光学模型严格单调且 F/J 移动不穿过灯与屏幕', () => {
    for (let pos = MIN_POS; pos < MAX_POS; pos++) {
      expect(SHADOW_HEIGHTS[pos]!).toBeGreaterThan(SHADOW_HEIGHTS[pos + 1]!);
    }

    // F 移近灯（pos 减小）并在 MIN_POS=2 处被挡住
    expect(stepShadowPos(5, 'f')).toEqual({ pos: 4, moved: true, hitBoundary: null });
    expect(stepShadowPos(MIN_POS, 'f')).toEqual({
      pos: MIN_POS,
      moved: false,
      hitBoundary: 'lamp',
    });

    // J 移远灯（pos 增大）并在 MAX_POS=8 处被挡住
    expect(stepShadowPos(5, 'j')).toEqual({ pos: 6, moved: true, hitBoundary: null });
    expect(stepShadowPos(MAX_POS, 'j')).toEqual({
      pos: MAX_POS,
      moved: false,
      hitBoundary: 'screen',
    });
    expect(shadowHeightAt(2)).toBe(100);
    expect(shadowHeightAt(8)).toBe(26);
  });

  it('同种子确定生成任务，且挑战变式必须换轮廓和位置', () => {
    const taskA = buildShadowTask(101, shellParams, ctxOk)!;
    const taskB = buildShadowTask(101, shellParams, ctxOk)!;
    expect(taskA).toEqual(taskB);
    expect(taskA.exploreStartPos).toBe(EXPLORE_START_POS);
    expect(taskA.challengeVariant.silhouette).toBe('shell');
    expect(taskA.challengeVariant.silhouette).not.toBe(taskA.guidedSilhouette);

    // 挑选参数永不照抄引导轮廓或起点
    for (let i = 0; i < 10; i++) {
      const p = pickShadowParams({ guidedSilhouette: 'fish', rng: () => i / 10 });
      const variant = SHADOW_VARIANTS.find((v) => v.variantId === p.challengeVariantId)!;
      expect(variant.silhouette).not.toBe('fish');
      expect(variant.startPos).not.toBe(EXPLORE_START_POS);
    }

    // 拒绝同轮廓或未知变式或未学 F/J
    expect(
      buildShadowTask(
        101,
        { guidedSilhouette: 'shell', challengeVariantId: 'shadow:shell:s7:t3' },
        ctxOk,
      ),
    ).toBeNull();
    expect(
      buildShadowTask(
        101,
        { guidedSilhouette: 'fish', challengeVariantId: 'shadow:unknown' },
        ctxOk,
      ),
    ).toBeNull();
    expect(buildShadowTask(101, shellParams, { learnedKeys: ['f'] })).toBeNull();
  });

  it('完整三步独立换物完成返回 transfer，且预测错不记成指法错', () => {
    const task = buildShadowTask(7, shellParams, ctxOk)!;
    const wrongPredictChoice = task.predictQuestion === 'nearer' ? 'smaller' : 'bigger';

    const payload: ShadowPayload = {
      predict: {
        question: task.predictQuestion,
        firstChoice: wrongPredictChoice,
        resolved: true,
      },
      explore: {
        startPos: EXPLORE_START_POS,
        // 5 -> 4 -> 5 -> 6：同时向灯侧和屏侧移动过
        steps: [
          [100, 'f'],
          [300, 'j'],
          [500, 'j'],
        ],
      },
      challenge: {
        variantId: 'shadow:shell:s7:t3',
        startPos: 7,
        targetPos: 3,
        // 7 -> 6 -> 5 -> 4 -> 3
        steps: [
          [900, 'f'],
          [1100, 'f'],
          [1300, 'f'],
          [1500, 'f'],
        ],
        hintUsed: false,
        confirmedAt: 1800,
        wrongKeyCount: 0,
      },
    };

    const evaluated = evaluateShadowEvidence(task, payload, 2000)!;
    expect(evaluated.firstPredictionCorrect).toBe(false);
    expect(evaluated.challenge.wrongKeyCount).toBe(0);
    expect(evaluated.explore.observedBothDirections).toBe(true);
    expect(evaluated.explore.minPos).toBe(4);
    expect(evaluated.explore.maxPos).toBe(6);
    expect(evaluated.challenge.matched).toBe(true);
    expect(evaluated.passed).toBe(true);
    expect(evaluated.learningOutcome).toBe('transfer');

    const verified = verifyShadowLab(task, payload, 2000);
    expect(verified).toEqual({ score: 100, chars: 7, passed: true });
  });

  it('使用提示后不算独立或迁移，同变式曝光后重开仍受保护', () => {
    const task = buildShadowTask(7, shellParams, ctxOk)!;
    const basePayload: ShadowPayload = {
      predict: {
        question: task.predictQuestion,
        firstChoice: task.predictQuestion === 'nearer' ? 'bigger' : 'smaller',
        resolved: true,
      },
      explore: {
        startPos: 5,
        steps: [
          [100, 'f'],
          [250, 'j'],
          [400, 'j'],
        ],
      },
      challenge: {
        variantId: 'shadow:shell:s7:t3',
        startPos: 7,
        targetPos: 3,
        steps: [
          [700, 'f'],
          [900, 'f'],
          [1100, 'f'],
          [1300, 'f'],
        ],
        hintUsed: true,
        confirmedAt: 1500,
      },
    };

    const hinted = evaluateShadowEvidence(task, basePayload, 1600)!;
    expect(hinted.passed).toBe(true);
    expect(hinted.learningOutcome).toBe('guided');
    expect(hinted.score).toBe(60);

    // 若新局客户端把 hintUsed 标成 false，但变式曝光表已有 hintExposed，仍不可升级为迁移/独立
    const unhintedPayload: ShadowPayload = {
      ...basePayload,
      challenge: { ...basePayload.challenge, hintUsed: false },
    };
    const reopenedAfterHint = evaluateShadowEvidence(task, unhintedPayload, 1600, {
      hintExposed: true,
    })!;
    expect(reopenedAfterHint.learningOutcome).toBe('guided');

    // 同变式此前已做过（无提示），再次重开只能算 independent，不能冒充新变式 transfer
    const repeatedSameVariant = evaluateShadowEvidence(task, unhintedPayload, 1600, {
      priorAttempted: true,
    })!;
    expect(repeatedSameVariant.learningOutcome).toBe('independent');

    // 未经曝光表确认新变式时也可保守标为 independent
    const unconfirmed = evaluateShadowEvidence(task, unhintedPayload, 1600, {
      exposureConfirmed: false,
    })!;
    expect(unconfirmed.learningOutcome).toBe('independent');
  });

  it('探索只朝单侧移动或未越过起点双向观察时不能通过', () => {
    const task = buildShadowTask(7, shellParams, ctxOk)!;

    // 5 -> 4 -> 5 只看过变大并回到起点，未移向屏侧变小
    const oneSide = replayShadowExplore(
      5,
      [
        [100, 'f'],
        [250, 'j'],
      ],
      500,
    )!;
    expect(oneSide.minPos).toBe(4);
    expect(oneSide.maxPos).toBe(5);
    expect(oneSide.sawBigger).toBe(true);
    expect(oneSide.sawSmaller).toBe(false);
    expect(oneSide.observedBothDirections).toBe(false);

    const payload: ShadowPayload = {
      predict: {
        question: task.predictQuestion,
        firstChoice: task.predictQuestion === 'nearer' ? 'bigger' : 'smaller',
        resolved: true,
      },
      explore: {
        startPos: 5,
        steps: [
          [100, 'f'],
          [250, 'j'],
        ],
      },
      challenge: {
        variantId: 'shadow:shell:s7:t3',
        startPos: 7,
        targetPos: 3,
        steps: [
          [500, 'f'],
          [600, 'f'],
          [700, 'f'],
          [800, 'f'],
        ],
        hintUsed: false,
        confirmedAt: 900,
      },
    };
    expect(verifyShadowLab(task, payload, 1000)).toEqual({
      score: 0,
      chars: 6,
      passed: false,
    });
  });

  it('重放边界撞墙后位置不越界，并准确记录 boundaryHits', () => {
    const explore = replayShadowExplore(
      5,
      [
        [100, 'f'],
        [200, 'f'],
        [300, 'f'],
        [400, 'f'], // 撞灯边界 (pos=2)
        [500, 'j'],
        [600, 'j'],
        [700, 'j'],
        [800, 'j'],
        [900, 'j'],
        [1000, 'j'],
        [1100, 'j'], // 撞屏边界 (pos=8)
      ],
      1200,
    )!;
    expect(explore.minPos).toBe(MIN_POS);
    expect(explore.maxPos).toBe(MAX_POS);
    expect(explore.boundaryHits).toEqual({ lamp: 1, screen: 1 });
    expect(explore.observedBothDirections).toBe(true);
  });

  it('拒绝非法、伪造、连按过快与超长观测', () => {
    const task = buildShadowTask(7, shellParams, ctxOk)!;
    const valid: ShadowPayload = {
      predict: { question: task.predictQuestion, firstChoice: 'bigger', resolved: true },
      explore: {
        startPos: 5,
        steps: [
          [100, 'f'],
          [200, 'j'],
          [300, 'j'],
        ],
      },
      challenge: {
        variantId: 'shadow:shell:s7:t3',
        startPos: 7,
        targetPos: 3,
        steps: [
          [500, 'f'],
          [600, 'f'],
          [700, 'f'],
          [800, 'f'],
        ],
        hintUsed: false,
        confirmedAt: 900,
      },
    };

    // 连按过快 (<40ms)
    expect(
      evaluateShadowEvidence(
        task,
        {
          ...valid,
          explore: {
            startPos: 5,
            steps: [
              [100, 'f'],
              [110, 'j'],
            ],
          },
        },
        1000,
      ),
    ).toBeNull();

    // 超出已用时间
    expect(evaluateShadowEvidence(task, valid, 850)).toBeNull();

    // 确认时间早于最后一步
    expect(
      evaluateShadowEvidence(
        task,
        { ...valid, challenge: { ...valid.challenge, confirmedAt: 750 } },
        1000,
      ),
    ).toBeNull();

    // 非法按键
    expect(replayShadowExplore(5, [[100, 'a']], 500)).toBeNull();

    // 超过单阶段步数上限
    const tooMany = Array.from({ length: MAX_PHASE_STEPS + 1 }, (_, i) => [i * 50, 'f']);
    expect(replayShadowExplore(5, tooMany, 10_000)).toBeNull();

    // 未确认完成（未到上限）不可直接 verify 结算
    expect(
      verifyShadowLab(
        task,
        { ...valid, challenge: { ...valid.challenge, confirmedAt: null } },
        1000,
      ),
    ).toBeNull();

    // 到达最大时长上限允许按未通过结算
    expect(
      verifyShadowLab(
        task,
        { ...valid, challenge: { ...valid.challenge, confirmedAt: null } },
        ACTIVITY_MAX_MS,
      ),
    ).toEqual({ score: 0, chars: 7, passed: false });

    // 确认时位置不对 -> passed: false
    expect(
      replayShadowChallenge(
        task.challengeVariant,
        {
          ...valid.challenge,
          steps: [[500, 'f']],
        },
        1000,
      )?.matched,
    ).toBe(false);
  });

  it('hasMeaningfulShadowAction 准确区分空草稿与已有预测/操作/提示', () => {
    const task = buildShadowTask(7, shellParams, ctxOk)!;
    const empty = createEmptyShadowDraft(task);
    expect(hasMeaningfulShadowAction(empty as unknown as import('../types').Json)).toBe(false);
    expect(
      hasMeaningfulShadowAction({
        ...empty,
        predict: { ...empty.predict, firstChoice: 'bigger' },
      } as unknown as import('../types').Json),
    ).toBe(true);
    expect(
      hasMeaningfulShadowAction({
        ...empty,
        challenge: { ...empty.challenge, hintUsed: true },
      } as unknown as import('../types').Json),
    ).toBe(true);
  });
});
