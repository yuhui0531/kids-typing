// 海风校对员：三层次题库筛选、解锁说明、错误分类与严格证据重放校验。
import { seeded } from '../../content/lessons';
import {
  PROOFREAD_BY_ID,
  PROOFREAD_ITEMS,
  type ProofreadItem,
  type ProofreadLayer,
} from '../../content/packs/proofread';
import { ACTIVITY_MAX_MS } from '../types';
import type { Activity, ActivityEvidence, ActivityResult, Json, UnlockCtx } from '../types';

export const PROOFREAD_MS = ACTIVITY_MAX_MS;
export const PROOFREAD_ROUND_SIZE = 3;
export const PROOFREAD_MIN_AVAILABLE = 2;
export const PROOFREAD_RESTART_MODE = 'round' as const;

export const MAX_ACTIONS_PER_ENTRY = 40;
const MAX_VALUE_LEN = 60;

export type ProofreadLayerRequest = 'auto' | ProofreadLayer;

export interface ProofreadParams {
  layer: ProofreadLayerRequest;
}

export interface ProofreadTask {
  requestedLayer: ProofreadLayerRequest;
  activeLayer: ProofreadLayer | 'mixed';
  fallbackNotice?: string;
  items: ProofreadItem[];
  learnedKeys: readonly string[];
  imeUnlocked: boolean;
}

export interface ProofreadAction {
  at: number;
  fieldId: string;
  kind: 'pick' | 'submit';
  value?: string;
}

export interface ProofreadEntry {
  itemId: string;
  actions: ProofreadAction[];
  hintUsed?: boolean;
}

export interface ProofreadPayload {
  entries: ProofreadEntry[];
  itemIds?: string[];
}

export interface LayerAvailability {
  layer: ProofreadLayer;
  label: string;
  unlocked: boolean;
  availableCount: number;
  missingLesson?: string;
  missingKeys: string[];
  unlockHint: string;
}

export type ProofreadLearningOutcome = 'guided' | 'independent' | 'transfer';

export interface ProofreadItemOutcome {
  itemId: string;
  layer: ProofreadLayer;
  foundField: boolean;
  fixed: boolean;
  hintUsed: boolean;
  wrongFieldCount: number;
  wrongValueCount: number;
  uncommittedPinyinCount: number;
  wrongSelectionCount: number;
  firstTryCorrect: boolean;
  chars: number;
  outcome: 'guided' | 'independent' | 'incomplete';
}

export interface ProofreadEvaluation {
  items: ProofreadItemOutcome[];
  done: boolean;
  fixedCount: number;
  fixedQuantityIds: string[];
  fixedLabelIds: string[];
  fixedSemanticIds: string[];
  wrongFieldTotal: number;
  wrongValueTotal: number;
  uncommittedPinyinTotal: number;
  wrongSelectionTotal: number;
  hintUsedCount: number;
  chars: number;
  score: number;
  passed: boolean;
  learningOutcome: ProofreadLearningOutcome;
}

export type ProofreadMistakeResult =
  | { kind: 'wrong-field'; message: string }
  | { kind: 'field-found'; message: string }
  | { kind: 'fixed'; message: string }
  | {
      kind: 'wrong-value';
      subkind: 'empty' | 'uncommitted-pinyin' | 'unchanged' | 'wrong-hanzi' | 'wrong-text';
      message: string;
    };

export interface ProofreadExposureLike {
  hintExposed?: boolean;
  answerExposed?: boolean;
  guidedDone?: boolean;
}

const LAYER_LABELS: Readonly<Record<ProofreadLayer, string>> = {
  quantity: '数量校对',
  label: '字母编号',
  semantic: '中文词义',
};

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function formatKeyList(keys: readonly string[]): string {
  return keys.map((k) => (k === ' ' ? '空格' : /^[a-z]$/.test(k) ? k.toUpperCase() : k)).join('、');
}

/** 逐题检查目标与所需键是否全部在开局已学键与解锁条件内。 */
export function isProofreadItemAvailable(item: ProofreadItem, ctx: UnlockCtx): boolean {
  if (item.requiresIme && !ctx.cleared('10-1')) return false;
  const learned = new Set(ctx.learnedKeys);
  return item.requiredKeys.every((key) => learned.has(key));
}

/** 列出当前账号进度下可用（可选按层次筛选）的校对题目。 */
export function availableProofreadItems(ctx: UnlockCtx, layer?: ProofreadLayer): ProofreadItem[] {
  return PROOFREAD_ITEMS.filter(
    (item) => (!layer || item.layer === layer) && isProofreadItemAvailable(item, ctx),
  );
}

/** 生成某一层次的解锁状态与缺失按键/课程说明。 */
export function describeLayerAvailability(
  layer: ProofreadLayer,
  ctx: UnlockCtx,
): LayerAvailability {
  const label = LAYER_LABELS[layer];
  if (layer === 'semantic') {
    const unlocked = ctx.cleared('10-1');
    const availableCount = unlocked ? availableProofreadItems(ctx, 'semantic').length : 0;
    return {
      layer,
      label,
      unlocked: unlocked && availableCount >= PROOFREAD_MIN_AVAILABLE,
      availableCount,
      ...(!unlocked && { missingLesson: '10-1' }),
      missingKeys: [],
      unlockHint: unlocked ? '' : '通关中文岛 10-1「打单字」后开放中文词义校对',
    };
  }

  const learned = new Set(ctx.learnedKeys);
  const pool = PROOFREAD_ITEMS.filter((item) => item.layer === layer);
  const available = pool.filter((item) => isProofreadItemAvailable(item, ctx));
  const unlocked = available.length >= PROOFREAD_MIN_AVAILABLE;
  if (unlocked) {
    return {
      layer,
      label,
      unlocked: true,
      availableCount: available.length,
      missingKeys: [],
      unlockHint: '',
    };
  }

  // 从还差得最少的两道题里汇总缺少的按键，给出可操作解锁提示。
  const missingCounts = pool
    .map((item) => ({
      item,
      missing: item.requiredKeys.filter((k) => !learned.has(k)),
    }))
    .filter((entry) => entry.missing.length > 0)
    .sort((a, b) => a.missing.length - b.missing.length);

  const neededCount = Math.max(0, PROOFREAD_MIN_AVAILABLE - available.length);
  const missingKeys = [
    ...new Set(missingCounts.slice(0, neededCount).flatMap((entry) => entry.missing)),
  ];
  const missingLesson = layer === 'quantity' ? '5-1' : '1-5';
  const keyHint = missingKeys.length > 0 ? `还缺：${formatKeyList(missingKeys)}` : '继续学新键即可';
  return {
    layer,
    label,
    unlocked: false,
    availableCount: available.length,
    missingLesson,
    missingKeys,
    unlockHint:
      layer === 'quantity'
        ? `学完数字岛 ${missingLesson} 等数字课后开放（${keyHint}）`
        : `学完基准键岛 ${missingLesson} 等字母课后开放（${keyHint}）`,
  };
}

function pickBestPool(ctx: UnlockCtx): {
  activeLayer: ProofreadLayer | 'mixed';
  pool: ProofreadItem[];
} | null {
  const semantic = availableProofreadItems(ctx, 'semantic');
  if (semantic.length >= PROOFREAD_MIN_AVAILABLE) {
    return { activeLayer: 'semantic', pool: semantic };
  }
  const quantity = availableProofreadItems(ctx, 'quantity');
  if (quantity.length >= PROOFREAD_MIN_AVAILABLE) {
    return { activeLayer: 'quantity', pool: quantity };
  }
  const label = availableProofreadItems(ctx, 'label');
  if (label.length >= PROOFREAD_MIN_AVAILABLE) {
    return { activeLayer: 'label', pool: label };
  }
  const all = availableProofreadItems(ctx);
  if (all.length >= PROOFREAD_MIN_AVAILABLE) {
    return { activeLayer: 'mixed', pool: all };
  }
  return null;
}

/** 根据已学键与 10-1 解锁状态自动选择默认参数。 */
export function proofreadParamsFor(ctx: UnlockCtx): ProofreadParams {
  const picked = pickBestPool(ctx);
  if (!picked || picked.activeLayer === 'mixed') return { layer: 'auto' };
  return { layer: picked.activeLayer };
}

/** 确定性抽取一轮校对单据（3 题，若可用仅 2 题则抽 2 题）；请求层次未解锁时自动退回并给出原因。 */
export function buildProofread(
  seed: number,
  params: unknown,
  ctx: UnlockCtx,
): ProofreadTask | null {
  if (!isObject(params)) return null;
  const requested = params.layer;
  if (
    requested !== 'auto' &&
    requested !== 'quantity' &&
    requested !== 'label' &&
    requested !== 'semantic'
  ) {
    return null;
  }

  const best = pickBestPool(ctx);
  if (!best) return null;

  let activeLayer: ProofreadLayer | 'mixed' = best.activeLayer;
  let pool = best.pool;
  let fallbackNotice: string | undefined;

  if (requested !== 'auto') {
    const requestedPool = availableProofreadItems(ctx, requested);
    if (requestedPool.length >= PROOFREAD_MIN_AVAILABLE) {
      activeLayer = requested;
      pool = requestedPool;
    } else {
      const info = describeLayerAvailability(requested, ctx);
      const fallbackLabel =
        activeLayer === 'mixed' ? '当前已学键混合校对' : LAYER_LABELS[activeLayer];
      fallbackNotice = `${info.unlockHint}，已自动为你切换为「${fallbackLabel}」。`;
    }
  }

  const shuffled = [...pool];
  const rng = seeded(seed);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  const count = Math.min(PROOFREAD_ROUND_SIZE, shuffled.length);

  return {
    requestedLayer: requested,
    activeLayer,
    ...(fallbackNotice && { fallbackNotice }),
    items: shuffled.slice(0, count),
    learnedKeys: [...ctx.learnedKeys],
    imeUnlocked: ctx.cleared('10-1'),
  };
}

/** 规范化玩家输入的改错内容，保留中文语义词严格区分（不忽略标点篡改）。 */
export function normalizeProofreadInput(value: string, _layer: ProofreadLayer): string {
  return value.trim();
}

/** 区分「找错位置」「找对但输错（含拼音未上屏 / 选错字）」「改对含义」三类反馈。 */
export function classifyProofreadAttempt(
  item: ProofreadItem,
  fieldId: string,
  submittedValue?: string,
): ProofreadMistakeResult {
  if (fieldId !== item.diffFieldId) {
    return { kind: 'wrong-field', message: item.explainWrongField };
  }
  if (submittedValue === undefined) {
    return { kind: 'field-found', message: '找对地方啦！现在用键盘把这一处改对。' };
  }
  const trimmed = normalizeProofreadInput(submittedValue, item.layer);
  if (trimmed === item.expectedValue) {
    return { kind: 'fixed', message: item.explainSuccess };
  }
  if (item.layer === 'semantic') {
    if (!trimmed) {
      return {
        kind: 'wrong-value',
        subkind: 'empty',
        message: '先用中文输入法打出正确的词，再按确认。',
      };
    }
    if (/^[a-zA-Z\s]+$/.test(trimmed)) {
      return {
        kind: 'wrong-value',
        subkind: 'uncommitted-pinyin',
        message: '看起来还是拼音字母，记得按空格或数字键把汉字选上屏哦！',
      };
    }
    if (trimmed === item.wrongValue) {
      return {
        kind: 'wrong-value',
        subkind: 'unchanged',
        message: '这一处还是原来的错词，对照原话改一下意思吧。',
      };
    }
    return {
      kind: 'wrong-value',
      subkind: 'wrong-hanzi',
      message: `汉字还没选对哦。${item.explainWrongValue}`,
    };
  }
  return {
    kind: 'wrong-value',
    subkind: 'wrong-text',
    message: item.explainWrongValue,
  };
}

/** 校验任务本身在开局上下文内的合法性（防止伪造未学题进入 verify）。 */
function isTaskValidForSnapshot(task: ProofreadTask): boolean {
  if (!Array.isArray(task.items) || task.items.length < PROOFREAD_MIN_AVAILABLE) return false;
  const ctx: UnlockCtx = {
    cleared: (id) => id === '10-1' && task.imeUnlocked,
    learnedKeys: task.learnedKeys,
  };
  return task.items.every((item) => isProofreadItemAvailable(item, ctx));
}

const COMPACT_ACTIONS_PER_ENTRY = 6;

/** 追加一条校对动作；超过紧凑上限时折叠中间重复尝试，保证多题反复试错仍不超过公共载荷字节上限。 */
export function appendProofreadAction(
  prevActions: readonly ProofreadAction[],
  nextAction: ProofreadAction,
  diffFieldId: string,
  maxActions = COMPACT_ACTIONS_PER_ENTRY,
): ProofreadAction[] {
  const limit = Math.min(maxActions, MAX_ACTIONS_PER_ENTRY);
  const combined = [...prevActions, nextAction];
  if (combined.length <= limit) return combined;

  const keep = new Set<number>([0, combined.length - 1]);
  const firstFoundIdx = combined.findIndex(
    (act) => act.kind === 'pick' && act.fieldId === diffFieldId,
  );
  if (firstFoundIdx >= 0) keep.add(firstFoundIdx);
  const firstWrongPickIdx = combined.findIndex(
    (act) => act.kind === 'pick' && act.fieldId !== diffFieldId,
  );
  if (firstWrongPickIdx >= 0) keep.add(firstWrongPickIdx);
  const firstWrongSubmitIdx = combined.findIndex(
    (act) => act.kind === 'submit' && act.fieldId === diffFieldId,
  );
  if (firstWrongSubmitIdx >= 0) keep.add(firstWrongSubmitIdx);

  const keptIndices = [...keep].sort((a, b) => a - b);
  while (keptIndices.length > limit) {
    const dropPos = keptIndices.findIndex(
      (idx) => idx !== 0 && idx !== combined.length - 1 && idx !== firstFoundIdx,
    );
    if (dropPos < 0) break;
    keptIndices.splice(dropPos, 1);
  }
  return keptIndices.map((idx) => combined[idx]!);
}

/** 供逻辑校验、H 徽章和 E 成长证据复用的纯函数重放评估。 */
export function evaluateProofreadEvidence(
  task: ProofreadTask,
  evidence: unknown,
  elapsedMs: number,
  priorExposures?: Readonly<Record<string, ProofreadExposureLike>>,
): ProofreadEvaluation | null {
  if (!isTaskValidForSnapshot(task)) return null;
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > PROOFREAD_MS) return null;
  if (!isObject(evidence) || !Array.isArray(evidence.entries)) return null;
  if (evidence.entries.length > task.items.length) return null;

  let lastAt = 0;
  const itemOutcomes: ProofreadItemOutcome[] = [];

  for (let i = 0; i < task.items.length; i++) {
    const item = task.items[i]!;
    const rawEntry = evidence.entries[i];
    if (rawEntry === undefined) {
      itemOutcomes.push({
        itemId: item.id,
        layer: item.layer,
        foundField: false,
        fixed: false,
        hintUsed: false,
        wrongFieldCount: 0,
        wrongValueCount: 0,
        uncommittedPinyinCount: 0,
        wrongSelectionCount: 0,
        firstTryCorrect: false,
        chars: 0,
        outcome: 'incomplete',
      });
      continue;
    }
    if (!isObject(rawEntry) || rawEntry.itemId !== item.id || !Array.isArray(rawEntry.actions)) {
      return null;
    }
    if (rawEntry.hintUsed !== undefined && typeof rawEntry.hintUsed !== 'boolean') return null;
    if (rawEntry.actions.length > MAX_ACTIONS_PER_ENTRY) return null;

    const validFieldIds = new Set(item.fields.map((f) => f.id));
    let foundField = false;
    let fixed = false;
    let wrongFieldCount = 0;
    let wrongValueCount = 0;
    let uncommittedPinyinCount = 0;
    let wrongSelectionCount = 0;

    for (const action of rawEntry.actions) {
      if (!isObject(action)) return null;
      const { at, fieldId, kind, value } = action;
      if (
        !Number.isInteger(at) ||
        (at as number) < lastAt ||
        (at as number) > elapsedMs ||
        typeof fieldId !== 'string' ||
        !validFieldIds.has(fieldId) ||
        (kind !== 'pick' && kind !== 'submit')
      ) {
        return null;
      }
      if (kind === 'submit' && (typeof value !== 'string' || value.length > MAX_VALUE_LEN)) {
        return null;
      }
      if (kind === 'pick' && value !== undefined) return null;
      if (fixed) return null;

      lastAt = at as number;

      if (kind === 'pick') {
        if (fieldId === item.diffFieldId) foundField = true;
        else wrongFieldCount++;
        continue;
      }

      // kind === 'submit'
      const res = classifyProofreadAttempt(item, fieldId, value as string);
      if (res.kind === 'wrong-field') {
        wrongFieldCount++;
      } else if (res.kind === 'fixed') {
        foundField = true;
        fixed = true;
      } else if (res.kind === 'wrong-value') {
        foundField = true;
        wrongValueCount++;
        if (res.subkind === 'uncommitted-pinyin') uncommittedPinyinCount++;
        else if (res.subkind === 'wrong-hanzi' || res.subkind === 'unchanged') {
          wrongSelectionCount++;
        }
      }
    }

    const hintUsed = rawEntry.hintUsed === true;
    const firstTryCorrect = fixed && !hintUsed && wrongFieldCount === 0 && wrongValueCount === 0;
    const chars = fixed ? [...item.expectedValue].length : 0;
    const outcome: ProofreadItemOutcome['outcome'] = !fixed
      ? 'incomplete'
      : hintUsed
        ? 'guided'
        : 'independent';

    itemOutcomes.push({
      itemId: item.id,
      layer: item.layer,
      foundField,
      fixed,
      hintUsed,
      wrongFieldCount,
      wrongValueCount,
      uncommittedPinyinCount,
      wrongSelectionCount,
      firstTryCorrect,
      chars,
      outcome,
    });
  }

  const fixedItems = itemOutcomes.filter((o) => o.fixed);
  const fixedCount = fixedItems.length;
  const done = fixedCount === task.items.length;
  const fixedQuantityIds = fixedItems.filter((o) => o.layer === 'quantity').map((o) => o.itemId);
  const fixedLabelIds = fixedItems.filter((o) => o.layer === 'label').map((o) => o.itemId);
  const fixedSemanticIds = fixedItems.filter((o) => o.layer === 'semantic').map((o) => o.itemId);
  const wrongFieldTotal = itemOutcomes.reduce((s, o) => s + o.wrongFieldCount, 0);
  const wrongValueTotal = itemOutcomes.reduce((s, o) => s + o.wrongValueCount, 0);
  const uncommittedPinyinTotal = itemOutcomes.reduce((s, o) => s + o.uncommittedPinyinCount, 0);
  const wrongSelectionTotal = itemOutcomes.reduce((s, o) => s + o.wrongSelectionCount, 0);
  const hintUsedCount = itemOutcomes.filter((o) => o.hintUsed).length;
  const chars = itemOutcomes.reduce((s, o) => s + o.chars, 0);

  let score = 0;
  for (const o of fixedItems) {
    score += 30;
    if (o.firstTryCorrect) score += 20;
    else if (!o.hintUsed && o.wrongFieldCount === 0 && o.wrongValueCount === 0) score += 10;
  }
  const passed = done || (elapsedMs >= PROOFREAD_MS && fixedCount >= PROOFREAD_MIN_AVAILABLE);

  // 区分学习结果：有提示/未达标为 guided；全部无提示为 independent；若有跨变式前置证据且新变式未曝光过则为 transfer。
  let learningOutcome: ProofreadLearningOutcome = 'guided';
  if (passed && hintUsedCount === 0 && fixedItems.every((o) => !o.hintUsed)) {
    const hasPriorGuidedOrIndep =
      priorExposures &&
      Object.values(priorExposures).some((exp) => exp.guidedDone || exp.hintExposed);
    const hasNewUnexposedVariant =
      priorExposures &&
      fixedItems.some((o) => {
        const exp = priorExposures[o.itemId];
        return !exp || (!exp.hintExposed && !exp.answerExposed);
      });
    learningOutcome = hasPriorGuidedOrIndep && hasNewUnexposedVariant ? 'transfer' : 'independent';
  }

  return {
    items: itemOutcomes,
    done,
    fixedCount,
    fixedQuantityIds,
    fixedLabelIds,
    fixedSemanticIds,
    wrongFieldTotal,
    wrongValueTotal,
    uncommittedPinyinTotal,
    wrongSelectionTotal,
    hintUsedCount,
    chars,
    score,
    passed,
    learningOutcome,
  };
}

/** 供服务端校验与成绩结算使用。 */
export function verifyProofread(
  task: ProofreadTask,
  evidence: unknown,
  elapsedMs: number,
): ActivityResult | null {
  const evaluation = evaluateProofreadEvidence(task, evidence, elapsedMs);
  if (!evaluation) return null;
  if (!evaluation.done && elapsedMs < PROOFREAD_MS) return null;
  return {
    score: evaluation.score,
    chars: evaluation.chars,
    passed: evaluation.passed,
  };
}

const FULL_PROOFREAD_KEYS = [...new Set(PROOFREAD_ITEMS.flatMap((item) => item.requiredKeys))];

const FULL_PROOFREAD_CTX: UnlockCtx = {
  cleared: (id) => id === '10-1',
  learnedKeys: FULL_PROOFREAD_KEYS,
};

function resolveItemsFromPayload(payload: unknown): ProofreadItem[] | null {
  if (!isObject(payload)) return null;
  const rawIds: string[] = [];
  if (Array.isArray(payload.itemIds)) {
    for (const id of payload.itemIds) {
      if (typeof id === 'string') rawIds.push(id);
    }
  } else if (Array.isArray(payload.entries)) {
    for (const entry of payload.entries) {
      if (isObject(entry) && typeof entry.itemId === 'string') rawIds.push(entry.itemId);
    }
  }
  if (rawIds.length < PROOFREAD_MIN_AVAILABLE) return null;
  const items: ProofreadItem[] = [];
  const seen = new Set<string>();
  for (const id of rawIds) {
    if (seen.has(id)) return null;
    const item = PROOFREAD_BY_ID.get(id);
    if (!item) return null;
    seen.add(id);
    items.push(item);
  }
  return items;
}

/** 从历史记录还原开局时的任务快照（优先用记录里的题目 ID，避免新解锁键位改写旧题）。 */
export function resolveProofreadTaskFromRecord(
  record: ActivityEvidence,
  ctx?: UnlockCtx,
): ProofreadTask | null {
  if (!ctx) {
    const snapshotItems = resolveItemsFromPayload(record.payload);
    if (snapshotItems) {
      const requested =
        isObject(record.params) &&
        (record.params.layer === 'auto' ||
          record.params.layer === 'quantity' ||
          record.params.layer === 'label' ||
          record.params.layer === 'semantic')
          ? record.params.layer
          : 'auto';
      const firstLayer = snapshotItems[0]!.layer;
      const activeLayer: ProofreadLayer | 'mixed' = snapshotItems.every(
        (item) => item.layer === firstLayer,
      )
        ? firstLayer
        : 'mixed';
      return {
        requestedLayer: requested,
        activeLayer,
        items: snapshotItems,
        learnedKeys: FULL_PROOFREAD_KEYS,
        imeUnlocked: true,
      };
    }
  }
  let effectiveParams = record.params;
  if (
    !ctx &&
    isObject(record.params) &&
    record.params.layer === 'auto' &&
    isObject(record.payload) &&
    Array.isArray(record.payload.entries)
  ) {
    const first = record.payload.entries[0];
    const firstId = isObject(first) && typeof first.itemId === 'string' ? first.itemId : undefined;
    const inferredLayer = firstId ? PROOFREAD_BY_ID.get(firstId)?.layer : undefined;
    if (inferredLayer) effectiveParams = { layer: inferredLayer };
  }
  return buildProofread(record.seed, effectiveParams, ctx ?? FULL_PROOFREAD_CTX);
}

/** 供 H 徽章和 E 成长报告从历史 SessionRec.activity 直接重放校对成果。 */
export function evaluateProofreadRecord(
  record: ActivityEvidence,
  ctx?: UnlockCtx,
  elapsedMs = PROOFREAD_MS,
): ProofreadEvaluation | null {
  const task = resolveProofreadTaskFromRecord(record, ctx);
  if (!task) return null;
  return evaluateProofreadEvidence(task, record.payload, elapsedMs);
}

/** G1 局中重来检查：是否已有真实作答或提示曝光行为。 */
export function hasProofreadMeaningfulAction(payload: Json): boolean {
  if (!isObject(payload) || !Array.isArray(payload.entries)) return false;
  return payload.entries.some(
    (entry) =>
      isObject(entry) &&
      ((Array.isArray(entry.actions) && entry.actions.length > 0) || entry.hintUsed === true),
  );
}

/** 存档题号只能核对，不能覆盖原版本重建出的题目。 */
function validateCheckpoint(task: ProofreadTask, payload: Json, elapsedMs: number): boolean {
  if (payload === null) return true;
  if (!isObject(payload)) return false;
  const ids = payload.itemIds;
  if (
    ids !== undefined &&
    (!Array.isArray(ids) ||
      ids.length !== task.items.length ||
      !ids.every((item, i) => item === task.items[i]?.id))
  )
    return false;
  return evaluateProofreadEvidence(task, payload, elapsedMs) !== null;
}

export const proofread: Activity<ProofreadTask> = {
  id: 'proofread',
  version: 1,
  evidenceFields: {
    1: { params: ['layer'], payload: ['entries', 'itemIds'] },
  },
  title: '海风校对员',
  icon: '📋',
  desc: '对照原话找出单据里唯一写错的那一处，用键盘改对它。',
  category: 'learn',
  unlock: (ctx) => availableProofreadItems(ctx).length >= PROOFREAD_MIN_AVAILABLE,
  unlockHint: '多学几个键后开放',
  harborPriority: (ctx) =>
    availableProofreadItems(ctx).length >= PROOFREAD_MIN_AVAILABLE ? 11 : 0,
  scoring: 'replay',
  replay: {
    build: buildProofread,
    verify: verifyProofread,
    validateCheckpoint,
  },
  params: (ctx) => proofreadParamsFor(ctx) as unknown as Json,
  coins: { perRun: () => 0, dailyFullCap: 0 },
  ranked: false,
  discardEmptyAtLimit: true,
  draftPolicy: { unavailable: { draft: '题目和上次的存档对不上。已保留原存档，可以新开一局。' } },
  restartMode: PROOFREAD_RESTART_MODE,
  hasMeaningfulAction: hasProofreadMeaningfulAction,
};

export { proofread as activity };
