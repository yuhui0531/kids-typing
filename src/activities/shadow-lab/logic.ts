// 影子实验船：光学位置模型、三步实验证据与纯函数重放校验。
import { seeded } from '../../content/lessons';
import {
  ACTIVITY_MAX_MS,
  type Activity,
  type ActivityContext,
  type ActivityResult,
  type Json,
} from '../types';

export const LAMP_X = 0;
export const SCREEN_X = 10;
export const MIN_POS = 2;
export const MAX_POS = 8;
export const EXPLORE_START_POS = 5;
export const MAX_PHASE_STEPS = 120;
export const MIN_STEP_GAP_MS = 40;
export const MAX_WRONG_KEYS = 500;

export const SHADOW_HEIGHTS: Readonly<Record<number, number>> = {
  2: 100,
  3: 80,
  4: 64,
  5: 52,
  6: 42,
  7: 34,
  8: 26,
};

export const SHADOW_SILHOUETTES = ['fish', 'shell', 'crab'] as const;
export type ShadowSilhouette = (typeof SHADOW_SILHOUETTES)[number];

export const SILHOUETTE_LABELS: Readonly<Record<ShadowSilhouette, string>> = {
  fish: '小鱼',
  shell: '贝壳',
  crab: '小蟹',
};

export interface ShadowVariant {
  readonly variantId: string;
  readonly silhouette: ShadowSilhouette;
  readonly startPos: number;
  readonly targetPos: number;
}

export const SHADOW_VARIANTS: readonly ShadowVariant[] = [
  { variantId: 'shadow:shell:s7:t3', silhouette: 'shell', startPos: 7, targetPos: 3 },
  { variantId: 'shadow:shell:s3:t7', silhouette: 'shell', startPos: 3, targetPos: 7 },
  { variantId: 'shadow:shell:s6:t2', silhouette: 'shell', startPos: 6, targetPos: 2 },
  { variantId: 'shadow:crab:s3:t6', silhouette: 'crab', startPos: 3, targetPos: 6 },
  { variantId: 'shadow:crab:s7:t4', silhouette: 'crab', startPos: 7, targetPos: 4 },
  { variantId: 'shadow:crab:s2:t7', silhouette: 'crab', startPos: 2, targetPos: 7 },
  { variantId: 'shadow:fish:s7:t3', silhouette: 'fish', startPos: 7, targetPos: 3 },
  { variantId: 'shadow:fish:s3:t7', silhouette: 'fish', startPos: 3, targetPos: 7 },
  { variantId: 'shadow:fish:s6:t3', silhouette: 'fish', startPos: 6, targetPos: 3 },
];

const VARIANT_BY_ID = new Map(SHADOW_VARIANTS.map((v) => [v.variantId, v]));

export type PredictQuestion = 'nearer' | 'farther';
export type PredictChoice = 'bigger' | 'smaller';
export type ShadowKey = 'f' | 'j';
export type ShadowStep = [atMs: number, key: ShadowKey];
export type ShadowLearningOutcome = 'guided' | 'independent' | 'transfer';

export interface ShadowParams {
  guidedSilhouette: ShadowSilhouette;
  challengeVariantId: string;
}

export interface ShadowTask {
  guidedSilhouette: ShadowSilhouette;
  exploreStartPos: number;
  predictQuestion: PredictQuestion;
  challengeVariant: ShadowVariant;
}

export interface ShadowPredictEvidence {
  question: PredictQuestion;
  firstChoice: PredictChoice;
  resolved: boolean;
}

export interface ShadowExploreEvidence {
  startPos: number;
  steps: ShadowStep[];
}

export interface ShadowChallengeEvidence {
  variantId: string;
  startPos: number;
  targetPos: number;
  steps: ShadowStep[];
  hintUsed: boolean;
  confirmedAt: number | null;
  wrongKeyCount?: number;
}

export interface ShadowPayload {
  predict: ShadowPredictEvidence;
  explore: ShadowExploreEvidence;
  challenge: ShadowChallengeEvidence;
}

export interface ShadowDraftPayload {
  predict: {
    question: PredictQuestion;
    firstChoice: PredictChoice | null;
    resolved: boolean;
  };
  explore: ShadowExploreEvidence;
  challenge: ShadowChallengeEvidence;
}

export interface ShadowExposureInput {
  /** 该变式此前是否已曝光过提示或答案 */
  hintExposed?: boolean;
  answerExposed?: boolean;
  /** 该变式此前是否已完整或带记录出现过（同题重开不算新变式迁移） */
  priorAttempted?: boolean;
  /** 若显式为 false，表示尚未经曝光表确认为未曝光新变式 */
  exposureConfirmed?: boolean;
}

export interface ShadowExploreReplay {
  finalPos: number;
  minPos: number;
  maxPos: number;
  movedNearer: boolean;
  movedFarther: boolean;
  sawBigger: boolean;
  sawSmaller: boolean;
  observedBothDirections: boolean;
  boundaryHits: { lamp: number; screen: number };
  stepCount: number;
}

export interface ShadowChallengeReplay {
  variantId: string;
  silhouette: ShadowSilhouette;
  startPos: number;
  targetPos: number;
  finalPos: number;
  matched: boolean;
  hintUsed: boolean;
  confirmedAt: number | null;
  wrongKeyCount: number;
  boundaryHits: { lamp: number; screen: number };
  stepCount: number;
}

export interface ShadowEvaluation {
  predictQuestion: PredictQuestion;
  firstChoice: PredictChoice;
  firstPredictionCorrect: boolean;
  predictResolved: boolean;
  explore: ShadowExploreReplay;
  challenge: ShadowChallengeReplay;
  silhouetteSwitched: boolean;
  chars: number;
  passed: boolean;
  score: number;
  learningOutcome: ShadowLearningOutcome;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isSilhouette(v: unknown): v is ShadowSilhouette {
  return typeof v === 'string' && (SHADOW_SILHOUETTES as readonly string[]).includes(v);
}

/** 规范化并读取当前位置的影子高度（越靠近灯 pos 越小，影子越大）。 */
export function shadowHeightAt(pos: number): number {
  const clamped = Math.max(MIN_POS, Math.min(MAX_POS, Math.round(pos)));
  return SHADOW_HEIGHTS[clamped]!;
}

/** 纸偶在灯 (x=0) 与屏 (x=10) 之间的单步移动，越界会被安全挡住。 */
export function stepShadowPos(
  pos: number,
  key: ShadowKey,
): { pos: number; moved: boolean; hitBoundary: 'lamp' | 'screen' | null } {
  const current = Math.max(MIN_POS, Math.min(MAX_POS, Math.round(pos)));
  if (key === 'f') {
    if (current <= MIN_POS) return { pos: MIN_POS, moved: false, hitBoundary: 'lamp' };
    return { pos: current - 1, moved: true, hitBoundary: null };
  }
  if (current >= MAX_POS) return { pos: MAX_POS, moved: false, hitBoundary: 'screen' };
  return { pos: current + 1, moved: true, hitBoundary: null };
}

/** 预测题正确答案：移近灯变大，移远灯变小。 */
export function expectedPredictChoice(question: PredictQuestion): PredictChoice {
  return question === 'nearer' ? 'bigger' : 'smaller';
}

/** 按引导轮廓挑选一个轮廓和起止位置都不同的挑战变式。 */
export function pickShadowParams(
  options: {
    guidedSilhouette?: ShadowSilhouette;
    excludeVariantIds?: readonly string[];
    rng?: () => number;
  } = {},
): ShadowParams {
  const guidedSilhouette = options.guidedSilhouette ?? 'fish';
  const rng = options.rng ?? Math.random;
  const excluded = new Set(options.excludeVariantIds ?? []);
  const diffSilhouette = SHADOW_VARIANTS.filter(
    (v) => v.silhouette !== guidedSilhouette && v.startPos !== EXPLORE_START_POS,
  );
  const freshPool = diffSilhouette.filter((v) => !excluded.has(v.variantId));
  const pool = freshPool.length > 0 ? freshPool : diffSilhouette;
  const chosen = pool[Math.floor(rng() * pool.length) % pool.length]!;
  return {
    guidedSilhouette,
    challengeVariantId: chosen.variantId,
  };
}

/** 根据种子与开局参数确定性生成一轮影子实验任务。 */
export function buildShadowTask(
  seed: number,
  params: unknown,
  ctx: Pick<ActivityContext, 'learnedKeys'>,
): ShadowTask | null {
  if (!ctx.learnedKeys.includes('f') || !ctx.learnedKeys.includes('j')) return null;
  if (!isPlainObject(params)) return null;
  const { guidedSilhouette, challengeVariantId } = params;
  if (!isSilhouette(guidedSilhouette) || typeof challengeVariantId !== 'string') return null;
  const challengeVariant = VARIANT_BY_ID.get(challengeVariantId);
  if (!challengeVariant) return null;
  // 挑战变式必须与引导探索的轮廓与位置不同，不能照抄上一步。
  if (
    challengeVariant.silhouette === guidedSilhouette ||
    challengeVariant.startPos === EXPLORE_START_POS ||
    challengeVariant.startPos === challengeVariant.targetPos
  ) {
    return null;
  }
  const rng = seeded(seed);
  const predictQuestion: PredictQuestion = rng() < 0.5 ? 'nearer' : 'farther';
  return {
    guidedSilhouette,
    exploreStartPos: EXPLORE_START_POS,
    predictQuestion,
    challengeVariant,
  };
}

function replayStepSequence(
  startPos: number,
  rawSteps: unknown,
  elapsedMs: number,
): {
  finalPos: number;
  minPos: number;
  maxPos: number;
  sawBigger: boolean;
  sawSmaller: boolean;
  boundaryHits: { lamp: number; screen: number };
  stepCount: number;
} | null {
  if (!Array.isArray(rawSteps) || rawSteps.length > MAX_PHASE_STEPS) return null;
  let pos = startPos;
  const startHeight = shadowHeightAt(startPos);
  let minPos = startPos;
  let maxPos = startPos;
  let sawBigger = false;
  let sawSmaller = false;
  let lampHits = 0;
  let screenHits = 0;
  let lastAt = -MIN_STEP_GAP_MS;

  for (const entry of rawSteps) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [atMs, key] = entry;
    if (
      !Number.isInteger(atMs) ||
      atMs < 0 ||
      atMs < lastAt + MIN_STEP_GAP_MS ||
      atMs > elapsedMs ||
      (key !== 'f' && key !== 'j')
    ) {
      return null;
    }
    lastAt = atMs;
    const next = stepShadowPos(pos, key);
    if (next.hitBoundary === 'lamp') lampHits++;
    if (next.hitBoundary === 'screen') screenHits++;
    pos = next.pos;
    if (pos < minPos) minPos = pos;
    if (pos > maxPos) maxPos = pos;
    const h = shadowHeightAt(pos);
    if (h > startHeight) sawBigger = true;
    if (h < startHeight) sawSmaller = true;
  }

  return {
    finalPos: pos,
    minPos,
    maxPos,
    sawBigger,
    sawSmaller,
    boundaryHits: { lamp: lampHits, screen: screenHits },
    stepCount: rawSteps.length,
  };
}

/** 重放探索阶段按键，用于界面实时视图与服务端校验共用。 */
export function replayShadowExplore(
  startPos: number,
  steps: unknown,
  elapsedMs: number,
): ShadowExploreReplay | null {
  if (!Number.isInteger(startPos) || startPos < MIN_POS || startPos > MAX_POS) return null;
  const seq = replayStepSequence(startPos, steps, elapsedMs);
  if (!seq) return null;
  const movedNearer = seq.minPos < startPos;
  const movedFarther = seq.maxPos > startPos;
  return {
    ...seq,
    movedNearer,
    movedFarther,
    observedBothDirections: seq.sawBigger && seq.sawSmaller,
  };
}

/** 重放挑战阶段按键，验证是否从起点合法调到目标影子大小。 */
export function replayShadowChallenge(
  variant: ShadowVariant,
  challenge: unknown,
  elapsedMs: number,
): ShadowChallengeReplay | null {
  if (!isPlainObject(challenge)) return null;
  const { variantId, startPos, targetPos, steps, hintUsed, confirmedAt, wrongKeyCount } = challenge;
  if (
    variantId !== variant.variantId ||
    startPos !== variant.startPos ||
    targetPos !== variant.targetPos ||
    typeof hintUsed !== 'boolean'
  ) {
    return null;
  }
  if (
    confirmedAt !== null &&
    (typeof confirmedAt !== 'number' ||
      !Number.isInteger(confirmedAt) ||
      confirmedAt < 0 ||
      confirmedAt > elapsedMs)
  ) {
    return null;
  }
  if (
    wrongKeyCount !== undefined &&
    (typeof wrongKeyCount !== 'number' ||
      !Number.isInteger(wrongKeyCount) ||
      wrongKeyCount < 0 ||
      wrongKeyCount > MAX_WRONG_KEYS)
  ) {
    return null;
  }
  const seq = replayStepSequence(variant.startPos, steps, elapsedMs);
  if (!seq) return null;
  if (confirmedAt !== null && Array.isArray(steps) && steps.length > 0) {
    const lastStepAt = (steps[steps.length - 1] as ShadowStep)[0];
    if ((confirmedAt as number) < lastStepAt) return null;
  }
  const matched =
    seq.finalPos === variant.targetPos &&
    shadowHeightAt(seq.finalPos) === shadowHeightAt(variant.targetPos);
  return {
    variantId: variant.variantId,
    silhouette: variant.silhouette,
    startPos: variant.startPos,
    targetPos: variant.targetPos,
    finalPos: seq.finalPos,
    matched,
    hintUsed,
    confirmedAt: confirmedAt as number | null,
    wrongKeyCount: (wrongKeyCount as number | undefined) ?? 0,
    boundaryHits: seq.boundaryHits,
    stepCount: seq.stepCount,
  };
}

/** 严格重放整局影子实验证据，供 H 徽章与 E 学习反馈共用。 */
export function evaluateShadowEvidence(
  task: ShadowTask,
  evidence: unknown,
  elapsedMs: number,
  exposure?: ShadowExposureInput,
): ShadowEvaluation | null {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > ACTIVITY_MAX_MS) return null;
  if (!isPlainObject(evidence)) return null;
  const { predict, explore, challenge } = evidence;

  if (!isPlainObject(predict)) return null;
  const { question, firstChoice, resolved } = predict;
  if (
    question !== task.predictQuestion ||
    (firstChoice !== 'bigger' && firstChoice !== 'smaller') ||
    typeof resolved !== 'boolean'
  ) {
    return null;
  }

  if (!isPlainObject(explore) || explore.startPos !== task.exploreStartPos) return null;
  const exploreReplay = replayShadowExplore(explore.startPos, explore.steps, elapsedMs);
  if (!exploreReplay) return null;

  const challengeReplay = replayShadowChallenge(task.challengeVariant, challenge, elapsedMs);
  if (!challengeReplay) return null;

  const firstPredictionCorrect = firstChoice === expectedPredictChoice(task.predictQuestion);
  const silhouetteSwitched = task.challengeVariant.silhouette !== task.guidedSilhouette;
  const passed =
    resolved &&
    exploreReplay.observedBothDirections &&
    challengeReplay.matched &&
    challengeReplay.confirmedAt !== null;

  let learningOutcome: ShadowLearningOutcome;
  if (!passed || challengeReplay.hintUsed) {
    learningOutcome = 'guided';
  } else if (exposure?.hintExposed || exposure?.answerExposed) {
    // 同变式此前已曝光提示或答案，重开再做不能升级为独立/迁移。
    learningOutcome = 'guided';
  } else if (exposure?.priorAttempted || exposure?.exposureConfirmed === false) {
    learningOutcome = 'independent';
  } else if (silhouetteSwitched) {
    learningOutcome = 'transfer';
  } else {
    learningOutcome = 'independent';
  }

  const chars = exploreReplay.stepCount + challengeReplay.stepCount;
  const score = passed
    ? learningOutcome === 'transfer'
      ? 100
      : learningOutcome === 'independent'
        ? 80
        : 60
    : 0;

  return {
    predictQuestion: task.predictQuestion,
    firstChoice,
    firstPredictionCorrect,
    predictResolved: resolved,
    explore: exploreReplay,
    challenge: challengeReplay,
    silhouetteSwitched,
    chars,
    passed,
    score,
    learningOutcome,
  };
}

/** replay.verify 入口：未确认完成且未到最大时长上限时返回 null。 */
export function verifyShadowLab(
  task: ShadowTask,
  evidence: unknown,
  elapsedMs: number,
): ActivityResult | null {
  const evaluated = evaluateShadowEvidence(task, evidence, elapsedMs);
  if (!evaluated) return null;
  if (evaluated.challenge.confirmedAt === null && elapsedMs < ACTIVITY_MAX_MS) return null;
  return {
    score: evaluated.score,
    chars: evaluated.chars,
    passed: evaluated.passed,
  };
}

/** 供「这局重来」判断是否已有预测、移动或提示曝光等有意义操作。 */
export function hasMeaningfulShadowAction(payload: Json): boolean {
  if (!isPlainObject(payload)) return false;
  const { predict, explore, challenge } = payload;
  if (
    isPlainObject(predict) &&
    (predict.firstChoice === 'bigger' || predict.firstChoice === 'smaller')
  ) {
    return true;
  }
  if (isPlainObject(explore) && Array.isArray(explore.steps) && explore.steps.length > 0) {
    return true;
  }
  if (
    isPlainObject(challenge) &&
    ((Array.isArray(challenge.steps) && challenge.steps.length > 0) ||
      challenge.hintUsed === true ||
      challenge.confirmedAt !== null)
  ) {
    return true;
  }
  return false;
}

/** 创建初始空草稿结构。 */
export function createEmptyShadowDraft(task: ShadowTask): ShadowDraftPayload {
  return {
    predict: {
      question: task.predictQuestion,
      firstChoice: null,
      resolved: false,
    },
    explore: {
      startPos: task.exploreStartPos,
      steps: [],
    },
    challenge: {
      variantId: task.challengeVariant.variantId,
      startPos: task.challengeVariant.startPos,
      targetPos: task.challengeVariant.targetPos,
      steps: [],
      hintUsed: false,
      confirmedAt: null,
      wrongKeyCount: 0,
    },
  };
}

export const shadowLab: Activity<ShadowTask> = {
  id: 'shadow-lab',
  version: 1,
  title: '影子实验船',
  icon: '🔦',
  desc: '把纸鱼的影子调到虚线框里。',
  category: 'learn',
  unlock: (ctx) =>
    ctx.cleared('1-1') && ctx.learnedKeys.includes('f') && ctx.learnedKeys.includes('j'),
  unlockHint: '通关 1-1（学会 F 和 J）后开放',
  harborPriority: (ctx) => (ctx.cleared('1-1') ? 12 : 0),
  scoring: 'replay',
  discardEmptyAtLimit: true,
  ranked: false,
  coins: { perRun: () => 0, dailyFullCap: 0 },
  restartMode: 'round',
  hasMeaningfulAction: hasMeaningfulShadowAction,
  evidenceFields: {
    1: {
      params: ['guidedSilhouette', 'challengeVariantId'],
      payload: ['predict', 'explore', 'challenge'],
    },
  },
  params: () => pickShadowParams() as unknown as Json,
  replay: {
    build: buildShadowTask,
    verify: verifyShadowLab,
  },
};

export { shadowLab as activity };
