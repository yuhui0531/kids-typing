// 新玩法学习结果归纳：跟着做过 / 独立做过 / 换个情境也做到了 / 未知（纯函数，无 DOM/DB 依赖）。
import {
  availableProofreadItems,
  evaluateProofreadEvidence,
  PROOFREAD_MS,
  proofreadParamsFor,
  resolveProofreadTaskFromRecord,
  type ProofreadExposureLike,
} from '../activities/proofread/logic';
import { readRouteBook } from '../activities/route-book/logic';
import {
  buildShadowTask,
  evaluateShadowEvidence,
  pickShadowParams,
  SILHOUETTE_LABELS,
  type ShadowExposureInput,
} from '../activities/shadow-lab/logic';
import {
  ACTIVITY_MAX_MS,
  type ActivityEvidence,
  type FamilyItem,
  type Json,
  type UnlockCtx,
  type VariantExposure,
} from '../activities/types';
import { type ProofreadLayer } from '../content/packs/proofread';

export type LearningStage = 'guided' | 'independent' | 'transfer' | 'unknown';
export type EvidenceActivityId = 'shadow-lab' | 'proofread' | 'route-book';

export const LEARNING_STAGE_LABELS: Readonly<Record<LearningStage, string>> = {
  guided: '跟着做过',
  independent: '独立做过',
  transfer: '换个情境也做到了',
  unknown: '未知',
};

const STAGE_RANK: Readonly<Record<LearningStage, number>> = {
  unknown: 0,
  guided: 1,
  independent: 2,
  transfer: 3,
};

export interface MinimalLearningEvidence {
  activityId: EvidenceActivityId;
  concept: string;
  variantId: string;
  hintShown: boolean;
  firstOutcomeCorrect: boolean;
  passed: boolean;
  stage: Exclude<LearningStage, 'unknown'>;
  startedAt: number;
}

export interface ActivityLearningSummary {
  activityId: EvidenceActivityId;
  title: string;
  stage: LearningStage;
  stageLabel: string;
  sessionCount: number;
  evidenceCount: number;
  variantCount: number;
  latest?: MinimalLearningEvidence;
  records: MinimalLearningEvidence[];
  growthNote: string;
}

export interface GentleVariantNudge {
  activityId: EvidenceActivityId;
  variantId: string;
  title: string;
  label: string;
  reason: string;
  params: Json;
}

export interface LearningGrowthSummary {
  activities: Record<EvidenceActivityId, ActivityLearningSummary>;
  primaryNote: string;
  gentleRecommendation?: GentleVariantNudge;
}

export interface EvidenceSessionLike {
  kind: 'lesson' | 'drill' | 'game' | 'activity';
  refId: string;
  startedAt: number;
  durationMs: number;
  complete: boolean;
  suspicious?: boolean;
  syncRejection?: string;
  activity?: ActivityEvidence;
  profileId?: string;
  memberId?: string;
}

const SHADOW_CTX: Pick<UnlockCtx, 'learnedKeys'> = { learnedKeys: ['f', 'j'] };

/** 校验单条学习记录是否包含必要最少证据：概念、变式、是否显示提示、首次结果。 */
export function hasMinimalEvidence(record: Partial<MinimalLearningEvidence>): boolean {
  return (
    typeof record.concept === 'string' &&
    record.concept.trim().length > 0 &&
    typeof record.variantId === 'string' &&
    record.variantId.trim().length > 0 &&
    typeof record.hintShown === 'boolean' &&
    typeof record.firstOutcomeCorrect === 'boolean'
  );
}

function maxStage(records: readonly MinimalLearningEvidence[]): LearningStage {
  let best: LearningStage = 'unknown';
  for (const r of records) {
    if (STAGE_RANK[r.stage] > STAGE_RANK[best]) best = r.stage;
  }
  return best;
}

function validActivitySessions(
  sessions: readonly EvidenceSessionLike[],
  refId: EvidenceActivityId,
  memberId?: string,
) {
  return sessions
    .filter((s) => {
      const owner = s.profileId ?? s.memberId;
      if (memberId && owner && owner !== memberId) return false;
      return (
        s.kind === 'activity' &&
        s.refId === refId &&
        s.complete &&
        !s.suspicious &&
        !s.syncRejection
      );
    })
    .sort((a, b) => a.startedAt - b.startedAt);
}

/** 归纳「影子实验船」的学习阶段与每局最少证据；老记录无有效载荷时返回「未知」。 */
export function summarizeShadowLabEvidence(
  sessions: readonly EvidenceSessionLike[],
  exposures?: Readonly<Record<string, VariantExposure | undefined>>,
  memberId?: string,
): ActivityLearningSummary {
  const list = validActivitySessions(sessions, 'shadow-lab', memberId);
  const records: MinimalLearningEvidence[] = [];
  const priorAttempted = new Set<string>();
  const priorHinted = new Set<string>();

  for (const s of list) {
    const act = s.activity;
    if (
      !act ||
      act.params === undefined ||
      act.payload === undefined ||
      typeof act.seed !== 'number'
    ) {
      continue;
    }
    const task = buildShadowTask(act.seed, act.params, SHADOW_CTX);
    if (!task) continue;
    const variantId = task.challengeVariant.variantId;
    const exp = exposures?.[variantId];
    const hintExposedBefore =
      priorHinted.has(variantId) || Boolean(exp?.hintExposed || exp?.answerExposed);
    const sameVariantBefore = priorAttempted.has(variantId);

    const exposureInput: ShadowExposureInput = {
      hintExposed: hintExposedBefore,
      priorAttempted: sameVariantBefore,
      exposureConfirmed: exposures ? exp !== undefined || !hintExposedBefore : true,
    };

    const elapsed = Math.max(0, Math.min(ACTIVITY_MAX_MS, s.durationMs || ACTIVITY_MAX_MS));
    const evaluated = evaluateShadowEvidence(task, act.payload, elapsed, exposureInput);
    if (!evaluated) continue;

    const hintShown = evaluated.challenge.hintUsed || hintExposedBefore;
    let stage: Exclude<LearningStage, 'unknown'>;
    if (!evaluated.passed || hintShown) {
      stage = 'guided';
    } else if (sameVariantBefore) {
      // 同题重做即使不看提示也不升级为迁移掌握
      stage = 'independent';
    } else if (evaluated.silhouetteSwitched && evaluated.learningOutcome === 'transfer') {
      stage = 'transfer';
    } else {
      stage = 'independent';
    }

    if (evaluated.challenge.hintUsed) priorHinted.add(variantId);
    priorAttempted.add(variantId);

    const record: MinimalLearningEvidence = {
      activityId: 'shadow-lab',
      concept: 'shadow-size',
      variantId,
      hintShown,
      firstOutcomeCorrect:
        evaluated.firstPredictionCorrect &&
        evaluated.challenge.wrongKeyCount === 0 &&
        !evaluated.challenge.hintUsed,
      passed: evaluated.passed,
      stage,
      startedAt: s.startedAt,
    };
    if (hasMinimalEvidence(record)) records.push(record);
  }

  const stage = maxStage(records);
  const variantCount = new Set(records.filter((r) => r.passed).map((r) => r.variantId)).size;
  let growthNote = '';
  if (list.length > 0 && records.length === 0) {
    growthNote = '影子实验船有早期记录，但缺少步骤证据，再实验一局就会清晰记录。';
  } else if (stage === 'transfer') {
    growthNote = '在影子实验船换了新图形和起点，不用提示也自己调出了目标影子。';
  } else if (stage === 'independent') {
    growthNote = '在影子实验船已经能自己调准影子啦，下次试试换一种没试过的图形挑战。';
  } else if (stage === 'guided') {
    growthNote = '在影子实验船已经摸清靠灯越近影子越大的规律，下次试试不点提示自己调准。';
  }

  return {
    activityId: 'shadow-lab',
    title: '影子实验船',
    stage,
    stageLabel: LEARNING_STAGE_LABELS[stage],
    sessionCount: list.length,
    evidenceCount: records.length,
    variantCount,
    latest: records.at(-1),
    records,
    growthNote,
  };
}

/** 归纳「海风校对员」的学习阶段与每局最少证据；同题提示后重做不得升级为迁移。 */
export function summarizeProofreadEvidence(
  sessions: readonly EvidenceSessionLike[],
  exposures?: Readonly<Record<string, VariantExposure | undefined>>,
  memberId?: string,
): ActivityLearningSummary {
  const list = validActivitySessions(sessions, 'proofread', memberId);
  const records: MinimalLearningEvidence[] = [];
  const priorAttemptedItems = new Set<string>();
  const priorHintedItems = new Set<string>();
  let hasPriorGuidedOrIndep = false;

  for (const s of list) {
    const act = s.activity;
    if (
      !act ||
      act.params === undefined ||
      act.payload === undefined ||
      typeof act.seed !== 'number'
    ) {
      continue;
    }
    const task = resolveProofreadTaskFromRecord(act);
    if (!task) continue;

    const priorExposureMap: Record<string, ProofreadExposureLike> = {};
    for (const item of task.items) {
      const exp = exposures?.[item.id];
      const hinted =
        priorHintedItems.has(item.id) || Boolean(exp?.hintExposed || exp?.answerExposed);
      const guidedDone = priorAttemptedItems.has(item.id) || Boolean(exp?.guidedDone);
      if (hinted || guidedDone) {
        priorExposureMap[item.id] = {
          hintExposed: hinted,
          answerExposed: exp?.answerExposed,
          guidedDone,
        };
      }
    }

    const elapsed = Math.max(0, Math.min(PROOFREAD_MS, s.durationMs || PROOFREAD_MS));
    const evaluated = evaluateProofreadEvidence(task, act.payload, elapsed, priorExposureMap);
    if (!evaluated) continue;

    const fixedItems = evaluated.items.filter((item) => item.fixed);
    const anyHintInRun = evaluated.hintUsedCount > 0;
    const anyPriorHintedFixed = fixedItems.some(
      (item) =>
        priorHintedItems.has(item.itemId) ||
        Boolean(exposures?.[item.itemId]?.hintExposed || exposures?.[item.itemId]?.answerExposed),
    );
    const hasNewUnexposedFixed = fixedItems.some(
      (item) =>
        !priorAttemptedItems.has(item.itemId) &&
        !priorHintedItems.has(item.itemId) &&
        !exposures?.[item.itemId]?.hintExposed &&
        !exposures?.[item.itemId]?.answerExposed,
    );

    let stage: Exclude<LearningStage, 'unknown'>;
    if (!evaluated.passed || anyHintInRun || anyPriorHintedFixed) {
      stage = 'guided';
    } else if (hasPriorGuidedOrIndep && hasNewUnexposedFixed) {
      stage = 'transfer';
    } else {
      stage = 'independent';
    }

    for (const item of evaluated.items) {
      if (item.hintUsed) priorHintedItems.add(item.itemId);
      if (item.fixed || item.foundField) priorAttemptedItems.add(item.itemId);
    }
    if (evaluated.passed || evaluated.fixedCount > 0) hasPriorGuidedOrIndep = true;

    const variantIds = task.items.map((i) => i.id).join(',');
    const record: MinimalLearningEvidence = {
      activityId: 'proofread',
      concept: `proofread:${task.activeLayer}`,
      variantId: variantIds,
      hintShown: anyHintInRun || anyPriorHintedFixed,
      firstOutcomeCorrect:
        fixedItems.length > 0 && fixedItems.every((item) => item.firstTryCorrect),
      passed: evaluated.passed,
      stage,
      startedAt: s.startedAt,
    };
    if (hasMinimalEvidence(record)) records.push(record);
  }

  const stage = maxStage(records);
  const variantCount = priorAttemptedItems.size;
  let growthNote = '';
  if (list.length > 0 && records.length === 0) {
    growthNote = '海风校对员有早期记录，但缺少题目证据，再校对一轮就会清晰记录。';
  } else if (stage === 'transfer') {
    growthNote = '海风校对员换了新单据也能先找对错处、再用键盘改对含义。';
  } else if (stage === 'independent') {
    growthNote = '在海风校对员已经能不看提示改对单据，下次可以试试新类型的校对单。';
  } else if (stage === 'guided') {
    growthNote = '海风校对员里已经学会对照原话找差异，下次试着先自己找错再修改。';
  }

  return {
    activityId: 'proofread',
    title: '海风校对员',
    stage,
    stageLabel: LEARNING_STAGE_LABELS[stage],
    sessionCount: list.length,
    evidenceCount: records.length,
    variantCount,
    latest: records.at(-1),
    records,
    growthNote,
  };
}

/** 归纳「领航员路书」的学习阶段（基于不可变路书快照校验结果）。 */
export function summarizeRouteBookEvidence(
  sessions: readonly EvidenceSessionLike[],
  familyItems: readonly FamilyItem[],
  memberId?: string,
): ActivityLearningSummary {
  const sessionList = validActivitySessions(sessions, 'route-book', memberId);
  const routeItems = familyItems
    .filter(
      (item) =>
        !item.deleted && item.type === 'routebook' && (!memberId || item.memberId === memberId),
    )
    .sort((a, b) => a.createdAt - b.createdAt);

  const records: MinimalLearningEvidence[] = [];
  const seenSignatures = new Set<string>();
  const seenSpecs = new Set<string>();
  const seenKinds = new Set<string>();
  let hasPriorSuccess = false;

  for (const item of routeItems) {
    const book = readRouteBook(item.json);
    if (!book) continue;
    const specKey = `${book.mapKind}:${book.mapSeed}`;
    const signature = `${specKey}:${book.lines.join('|')}`;
    const isDuplicate = seenSignatures.has(signature);
    const isNewContext = !seenKinds.has(book.mapKind) || !seenSpecs.has(specKey);

    let stage: Exclude<LearningStage, 'unknown'>;
    if (!book.outcome.reachedGoal || book.mode === 'repair') {
      stage = 'guided';
    } else if (hasPriorSuccess && !isDuplicate && isNewContext && book.mapKind === 'turn') {
      stage = 'transfer';
    } else if (hasPriorSuccess && !isDuplicate && !seenKinds.has(book.mapKind)) {
      stage = 'transfer';
    } else {
      stage = 'independent';
    }

    if (book.outcome.reachedGoal) {
      hasPriorSuccess = true;
      seenSpecs.add(specKey);
      seenKinds.add(book.mapKind);
    }
    seenSignatures.add(signature);

    records.push({
      activityId: 'route-book',
      concept: `route-book:${book.mapKind}`,
      variantId: `${book.rootId}-v${book.rev}`,
      hintShown: book.mode === 'repair',
      firstOutcomeCorrect: book.mode === 'author' && book.outcome.reachedGoal,
      passed: book.outcome.reachedGoal,
      stage,
      startedAt: item.createdAt,
    });
  }

  const stage = maxStage(records);
  const sessionCount = Math.max(sessionList.length, routeItems.length);
  const variantCount = new Set(records.filter((r) => r.passed).map((r) => r.concept)).size;
  let growthNote = '';
  if (sessionCount > 0 && records.length === 0) {
    growthNote = '领航员路书暂无可验证的路书版本记录，保存一份路书后就会看到清晰进步。';
  } else if (stage === 'transfer') {
    growthNote = '在领航员路书已经能给不同海岛转弯航线写出一次走通的路书啦。';
  } else if (stage === 'independent') {
    growthNote = '已经会自己写出让小八顺利靠岸的路书了，下次可以试试多弯道航线。';
  } else if (stage === 'guided') {
    growthNote = '已经帮小八看懂哪里偏航并修好路书，下次试着自己从起点写一条短航线。';
  }

  return {
    activityId: 'route-book',
    title: '领航员路书',
    stage,
    stageLabel: LEARNING_STAGE_LABELS[stage],
    sessionCount,
    evidenceCount: records.length,
    variantCount,
    latest: records.at(-1),
    records,
    growthNote,
  };
}

/** 隔次温和推荐判定：第 1、3、5... 次完成后给出可跳过的温和推荐，避免每次催促。 */
export function shouldOfferVariantNudge(completedCount: number): boolean {
  return completedCount > 0 && completedCount % 2 === 1;
}

/** 在新玩法有隔次节奏时，温和推荐一个尚未尝试或可拓展的新变式（可跳过）。 */
export function recommendNextVariant(input: {
  activities: Record<EvidenceActivityId, ActivityLearningSummary>;
  ctx?: UnlockCtx;
  exposures?: Readonly<Record<string, VariantExposure | undefined>>;
}): GentleVariantNudge | undefined {
  const { activities, ctx, exposures } = input;
  const shadow = activities['shadow-lab'];
  const proofread = activities.proofread;

  const shadowUnlocked =
    !ctx || (ctx.cleared('1-1') && ctx.learnedKeys.includes('f') && ctx.learnedKeys.includes('j'));
  if (
    shadowUnlocked &&
    shouldOfferVariantNudge(shadow.evidenceCount) &&
    shadow.stage !== 'transfer'
  ) {
    const seen = [
      ...shadow.records.map((r) => r.variantId),
      ...Object.keys(exposures ?? {}).filter((k) => k.startsWith('shadow:')),
    ];
    const params = pickShadowParams({
      guidedSilhouette: 'fish',
      excludeVariantIds: seen,
      rng: () => 0,
    });
    const silhouette = params.challengeVariantId.split(':')[1] as keyof typeof SILHOUETTE_LABELS;
    const labelName = SILHOUETTE_LABELS[silhouette] ?? '新图形';
    return {
      activityId: 'shadow-lab',
      variantId: params.challengeVariantId,
      title: '影子实验船',
      label: `试试${labelName}新挑战`,
      reason:
        shadow.stage === 'guided'
          ? `下次可以不看提示，直接把${labelName}影子调到目标大小（也可跳过）。`
          : `要不要换${labelName}和新的起点试试一次调准（也可跳过）？`,
      params: params as unknown as Json,
    };
  }

  const proofreadUnlocked = !ctx || availableProofreadItems(ctx).length >= 2;
  if (
    proofreadUnlocked &&
    shouldOfferVariantNudge(proofread.evidenceCount) &&
    proofread.stage !== 'transfer'
  ) {
    const triedConcepts = new Set(proofread.records.map((r) => r.concept));
    const layerOrder: ProofreadLayer[] = ['semantic', 'quantity', 'label'];
    let pickedLayer: ProofreadLayer | undefined;
    for (const layer of layerOrder) {
      if (ctx && availableProofreadItems(ctx, layer).length < 2) continue;
      if (!triedConcepts.has(`proofread:${layer}`)) {
        pickedLayer = layer;
        break;
      }
    }
    if (!pickedLayer) {
      pickedLayer = ctx
        ? proofreadParamsFor(ctx).layer === 'auto'
          ? 'label'
          : (proofreadParamsFor(ctx).layer as ProofreadLayer)
        : 'quantity';
    }
    const layerTitle =
      pickedLayer === 'semantic'
        ? '中文词义校对'
        : pickedLayer === 'quantity'
          ? '数量校对'
          : '字母编号校对';
    return {
      activityId: 'proofread',
      variantId: `proofread:${pickedLayer}`,
      title: '海风校对员',
      label: `试试${layerTitle}`,
      reason: `换一组「${layerTitle}」的新单据练练眼力，随时都可以跳过。`,
      params: { layer: pickedLayer },
    };
  }

  return undefined;
}

/** 汇总三个新玩法的学习阶段、1 条孩子可读可行动的成长说明，以及隔次新变式推荐。 */
export function buildGrowthSummary(input: {
  sessions: readonly EvidenceSessionLike[];
  familyItems?: readonly FamilyItem[];
  variantExposure?: Readonly<Record<string, VariantExposure | undefined>>;
  memberId?: string;
  ctx?: UnlockCtx;
}): LearningGrowthSummary {
  const { sessions, familyItems = [], variantExposure, memberId, ctx } = input;
  const shadow = summarizeShadowLabEvidence(sessions, variantExposure, memberId);
  const proofread = summarizeProofreadEvidence(sessions, variantExposure, memberId);
  const routeBook = summarizeRouteBookEvidence(sessions, familyItems, memberId);

  const activities: Record<EvidenceActivityId, ActivityLearningSummary> = {
    'shadow-lab': shadow,
    proofread,
    'route-book': routeBook,
  };

  const candidates = [shadow, proofread, routeBook]
    .filter((a) => a.sessionCount > 0)
    .sort((a, b) => (b.latest?.startedAt ?? 0) - (a.latest?.startedAt ?? 0));

  const primaryNote =
    candidates.find((c) => c.evidenceCount > 0)?.growthNote ?? candidates[0]?.growthNote ?? '';

  const gentleRecommendation = recommendNextVariant({
    activities,
    ctx,
    exposures: variantExposure,
  });

  return {
    activities,
    primaryNote,
    ...(gentleRecommendation && { gentleRecommendation }),
  };
}
