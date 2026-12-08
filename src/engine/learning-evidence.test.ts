import { describe, expect, it } from 'vitest';
import { LESSONS } from '../content/lessons';
import {
  buildShadowTask,
  createEmptyShadowDraft,
  SHADOW_VARIANTS,
} from '../activities/shadow-lab/logic';
import { buildProofread } from '../activities/proofread/logic';
import { buildRouteMap } from '../activities/route-book/logic';
import type { FamilyItem, UnlockCtx, VariantExposure } from '../activities/types';
import {
  buildGrowthSummary,
  hasMinimalEvidence,
  LEARNING_STAGE_LABELS,
  shouldOfferVariantNudge,
  summarizeProofreadEvidence,
  summarizeRouteBookEvidence,
  summarizeShadowLabEvidence,
  type EvidenceSessionLike,
} from './learning-evidence';

const ALL_KEYS = [
  'a',
  'b',
  'c',
  'd',
  'e',
  'f',
  'g',
  'h',
  'i',
  'j',
  'k',
  'l',
  'm',
  'n',
  'o',
  'p',
  'q',
  'r',
  's',
  't',
  'u',
  'v',
  'w',
  'x',
  'y',
  'z',
  ' ',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
];

const FULL_CTX: UnlockCtx = {
  cleared: () => true,
  learnedKeys: ALL_KEYS,
};

function makeShadowSession(options: {
  startedAt: number;
  variantId?: string;
  hintUsed?: boolean;
  firstChoice?: 'bigger' | 'smaller';
  passed?: boolean;
}): EvidenceSessionLike {
  const variant =
    SHADOW_VARIANTS.find((v) => v.variantId === (options.variantId ?? 'shadow:shell:s7:t3')) ??
    SHADOW_VARIANTS[0]!;
  const params = { guidedSilhouette: 'fish' as const, challengeVariantId: variant.variantId };
  const seed = 42;
  const task = buildShadowTask(seed, params, { learnedKeys: ['f', 'j'] })!;
  const draft = createEmptyShadowDraft(task);
  const expectedChoice = task.predictQuestion === 'nearer' ? 'bigger' : 'smaller';
  const firstChoice = options.firstChoice ?? expectedChoice;
  const challengeSteps: [number, 'f' | 'j'][] = [];
  if (options.passed !== false) {
    let pos = variant.startPos;
    let t = 500;
    while (pos !== variant.targetPos) {
      const key = pos > variant.targetPos ? 'f' : 'j';
      challengeSteps.push([t, key]);
      pos += key === 'f' ? -1 : 1;
      t += 120;
    }
  }
  return {
    kind: 'activity',
    refId: 'shadow-lab',
    startedAt: options.startedAt,
    durationMs: 25_000,
    complete: true,
    activity: {
      activityVer: 1,
      seed,
      params,
      payload: {
        predict: {
          question: task.predictQuestion,
          firstChoice,
          resolved: true,
        },
        explore: {
          startPos: draft.explore.startPos,
          steps: [
            [100, 'f'],
            [200, 'j'],
            [300, 'j'],
          ],
        },
        challenge: {
          variantId: variant.variantId,
          startPos: variant.startPos,
          targetPos: variant.targetPos,
          steps: challengeSteps,
          hintUsed: options.hintUsed ?? false,
          confirmedAt: options.passed === false ? null : 2000,
          wrongKeyCount: 0,
        },
      },
    },
  };
}

function makeProofreadSession(options: {
  startedAt: number;
  seed: number;
  layer: 'quantity' | 'label' | 'semantic';
  hintIndices?: number[];
}): EvidenceSessionLike {
  const params = { layer: options.layer };
  const task = buildProofread(options.seed, params, FULL_CTX)!;
  let at = 100;
  const entries = task.items.map((item, idx) => {
    const a1 = { at, fieldId: item.diffFieldId, kind: 'pick' as const };
    at += 100;
    const a2 = {
      at,
      fieldId: item.diffFieldId,
      kind: 'submit' as const,
      value: item.expectedValue,
    };
    at += 100;
    return {
      itemId: item.id,
      actions: [a1, a2],
      hintUsed: options.hintIndices?.includes(idx) ?? false,
    };
  });
  return {
    kind: 'activity',
    refId: 'proofread',
    startedAt: options.startedAt,
    durationMs: 20_000,
    complete: true,
    activity: {
      activityVer: 1,
      seed: options.seed,
      params,
      payload: { entries },
    },
  };
}

describe('learning-evidence', () => {
  it('老记录缺少步骤证据时返回「未知」，绝不回填虚构成就', () => {
    const legacyShadow: EvidenceSessionLike = {
      kind: 'activity',
      refId: 'shadow-lab',
      startedAt: 1000,
      durationMs: 20_000,
      complete: true,
    };
    const legacyProofread: EvidenceSessionLike = {
      kind: 'activity',
      refId: 'proofread',
      startedAt: 2000,
      durationMs: 20_000,
      complete: true,
    };
    const legacyRoute: EvidenceSessionLike = {
      kind: 'activity',
      refId: 'route-book',
      startedAt: 3000,
      durationMs: 20_000,
      complete: true,
    };

    const summary = buildGrowthSummary({
      sessions: [legacyShadow, legacyProofread, legacyRoute],
      familyItems: [],
      ctx: FULL_CTX,
    });
    expect(summary.activities['shadow-lab'].stage).toBe('unknown');
    expect(summary.activities['shadow-lab'].stageLabel).toBe(LEARNING_STAGE_LABELS.unknown);
    expect(summary.activities.proofread.stage).toBe('unknown');
    expect(summary.activities['route-book'].stage).toBe('unknown');
  });

  it('影子实验船区分 guided / independent / transfer，且同题提示后重做不得升级为迁移掌握', () => {
    // 1) 看提示完成 -> guided
    const s1 = makeShadowSession({
      startedAt: 1000,
      variantId: 'shadow:shell:s7:t3',
      hintUsed: true,
    });
    const res1 = summarizeShadowLabEvidence([s1]);
    expect(res1.stage).toBe('guided');
    expect(res1.stageLabel).toBe('跟着做过');
    expect(hasMinimalEvidence(res1.latest!)).toBe(true);

    // 2) 同题不看提示再做一次 -> 绝不升级为 transfer（被锁定在 guided）
    const s2 = makeShadowSession({
      startedAt: 2000,
      variantId: 'shadow:shell:s7:t3',
      hintUsed: false,
    });
    const exposures: Record<string, VariantExposure> = {
      'shadow:shell:s7:t3': { concept: 'shadow-size', firstSeenAt: 900, hintExposed: true },
    };
    const res2 = summarizeShadowLabEvidence([s1, s2], exposures);
    expect(res2.stage).toBe('guided');
    expect(res2.records[1]!.stage).toBe('guided');

    // 3) 换一个未曝光过的新变式，不用提示完成 -> transfer（换个情境也做到了）
    const s3 = makeShadowSession({
      startedAt: 3000,
      variantId: 'shadow:crab:s3:t6',
      hintUsed: false,
    });
    const exposuresWithNew: Record<string, VariantExposure> = {
      ...exposures,
      'shadow:crab:s3:t6': { concept: 'shadow-size', firstSeenAt: 2900 },
    };
    const res3 = summarizeShadowLabEvidence([s1, s2, s3], exposuresWithNew);
    expect(res3.stage).toBe('transfer');
    expect(res3.stageLabel).toBe('换个情境也做到了');
  });

  it('海风校对员区分三种学习结果，并阻止同题提示后重做升级', () => {
    const r1 = makeProofreadSession({
      startedAt: 1000,
      seed: 1,
      layer: 'quantity',
      hintIndices: [0],
    });
    expect(summarizeProofreadEvidence([r1]).stage).toBe('guided');

    // 同 seed 同层不看提示重做，因为之前提示过同一批题，不能升级到 transfer
    const r2Same = makeProofreadSession({
      startedAt: 2000,
      seed: 1,
      layer: 'quantity',
    });
    expect(summarizeProofreadEvidence([r1, r2Same]).stage).toBe('guided');

    // 单局无提示 -> independent
    const rSingle = makeProofreadSession({
      startedAt: 1500,
      seed: 2,
      layer: 'quantity',
    });
    expect(summarizeProofreadEvidence([rSingle]).stage).toBe('independent');

    // 先做 quantity，再切换全新语义层且无提示 -> transfer
    const r3Transfer = makeProofreadSession({
      startedAt: 3000,
      seed: 7,
      layer: 'semantic',
    });
    expect(summarizeProofreadEvidence([r1, r3Transfer]).stage).toBe('transfer');
  });

  it('早期 1-5 已学键、seed=42 全对校对记录不会在进步页显示未知，后续解锁新键不改写旧结果', () => {
    const lesson15 = LESSONS.find((l) => l.id === '1-5')!;
    const ctx15: UnlockCtx = {
      cleared: (id) => id === '1-5',
      learnedKeys: lesson15.learned,
    };
    const earlyTask = buildProofread(42, { layer: 'auto' }, ctx15)!;
    expect(earlyTask.items).toHaveLength(3);
    let at = 200;
    const entries = earlyTask.items.map((item) => {
      const a1 = { at, fieldId: item.diffFieldId, kind: 'pick' as const };
      at += 100;
      const a2 = {
        at,
        fieldId: item.diffFieldId,
        kind: 'submit' as const,
        value: item.expectedValue,
      };
      at += 100;
      return { itemId: item.id, actions: [a1, a2], hintUsed: false };
    });
    const earlySession: EvidenceSessionLike = {
      kind: 'activity',
      refId: 'proofread',
      startedAt: 1000,
      durationMs: 12_000,
      complete: true,
      activity: {
        activityVer: 1,
        seed: 42,
        params: { layer: 'auto' },
        payload: { entries },
      },
    };

    const summary = summarizeProofreadEvidence([earlySession]);
    expect(summary.stage).toBe('independent');
    expect(summary.evidenceCount).toBe(1);
    expect(summary.records[0]?.variantId).toBe(earlyTask.items.map((i) => i.id).join(','));
  });

  it('领航员路书从真实不可变快照区分修图引导、独立创作与跨图迁移', () => {
    const repairItem: FamilyItem = {
      id: 'rb-1',
      familyId: 'fam-1',
      memberId: 'kid-1',
      type: 'routebook',
      ver: 1,
      createdAt: 1000,
      updatedAt: 1000,
      deleted: false,
      json: {
        kind: 'routebook',
        rootId: 'root-1',
        rev: 1,
        mapSeed: 0,
        mapKind: 'fix-xiaoba',
        rulesVer: 1,
        title: '修好小八海湾路书',
        lines: ['turn right', 'go 3', 'turn left', 'go 3'],
        mode: 'repair',
        repairedFrom: ['turn right', 'go 3', 'turn right', 'go 3'],
        outcome: { reachedGoal: true, reachedStep: 4, totalLines: 4 },
      },
    };
    expect(summarizeRouteBookEvidence([], [repairItem], 'kid-1').stage).toBe('guided');

    const turnIsland = buildRouteMap(1, 'turn', 1);
    expect(turnIsland.size).toBe(6);
    const authorStarter: FamilyItem = {
      id: 'rb-2',
      familyId: 'fam-1',
      memberId: 'kid-1',
      type: 'routebook',
      ver: 1,
      createdAt: 2000,
      updatedAt: 2000,
      deleted: false,
      json: {
        kind: 'routebook',
        rootId: 'root-2',
        rev: 1,
        mapSeed: 0,
        mapKind: 'starter',
        rulesVer: 1,
        title: '入门直航',
        lines: ['go 4'],
        mode: 'author',
        outcome: { reachedGoal: true, reachedStep: 1, totalLines: 1 },
      },
    };
    const res2 = summarizeRouteBookEvidence([], [authorStarter], 'kid-1');
    expect(res2.stage).toBe('independent');
  });

  it('提供 1 条孩子可读的成长说明，并隔次温和推荐新变式', () => {
    expect(shouldOfferVariantNudge(0)).toBe(false);
    expect(shouldOfferVariantNudge(1)).toBe(true);
    expect(shouldOfferVariantNudge(2)).toBe(false);
    expect(shouldOfferVariantNudge(3)).toBe(true);

    const s1 = makeShadowSession({
      startedAt: 1000,
      variantId: 'shadow:shell:s7:t3',
      hintUsed: true,
    });
    const summary1 = buildGrowthSummary({ sessions: [s1], ctx: FULL_CTX });
    expect(summary1.primaryNote).toContain('影子实验船');
    expect(summary1.gentleRecommendation?.activityId).toBe('shadow-lab');

    // 第二局（仍为 independent 且未到 transfer）隔次不打扰
    const s2 = makeShadowSession({
      startedAt: 2000,
      variantId: 'shadow:shell:s7:t3',
      hintUsed: false,
    });
    const summary2 = buildGrowthSummary({ sessions: [s1, s2], ctx: FULL_CTX });
    expect(summary2.gentleRecommendation).toBeUndefined();
  });
});
