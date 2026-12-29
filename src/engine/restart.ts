// 局中重来共享判定、异键对比较与参数展示纯函数。
import type { Activity, Json } from '../activities/types';

export type ActivityRestartMode = 'round' | 'creative' | 'none';

export interface LessonActionState {
  cursor: number;
  errN: number;
  wrongsOnCurrent: number;
  hasHintExposed?: boolean;
}

export interface ImeActionState {
  cursor: number;
  wrongsOnCurrent: number;
  missedCount?: number;
}

export interface RainActionState {
  elapsed: number;
  eventCount: number;
  score: number;
  missed: number;
}

export interface CanOpenRestartInput {
  rest: unknown;
  phase: string;
  busy?: boolean;
  finishing?: boolean;
  leaving?: boolean;
  composing?: boolean;
  restartMode?: ActivityRestartMode;
}

const BLOCKED_PHASES = new Set(['done', 'result', 'saving', 'saveError', 'over', 'loading']);

/** 判断当前阶段是否允许打开重来确认或执行局中重来（护眼/结算/保存/组合态/纯浏览均不可）。 */
export function canOpenRestart(input: CanOpenRestartInput): boolean {
  if (input.rest) return false;
  if (input.busy || input.finishing || input.leaving || input.composing) return false;
  if (input.restartMode === 'none') return false;
  return !BLOCKED_PHASES.has(input.phase);
}

/** 英文课/加练/珊瑚/挑战：是否已有输入、错键或提示曝光等有意义操作。 */
export function hasLessonAction(state: LessonActionState): boolean {
  return (
    state.cursor > 0 || state.errN > 0 || state.wrongsOnCurrent > 0 || state.hasHintExposed === true
  );
}

/** 中文 IME 课与中文加练：是否已有上屏或选错字等有意义操作。 */
export function hasImeLessonAction(state: ImeActionState): boolean {
  return state.cursor > 0 || state.wrongsOnCurrent > 0 || (state.missedCount ?? 0) > 0;
}

/** 雨滴游戏：是否已进入有效掉落/按键/失误/得分过程。 */
export function hasRainAction(state: RainActionState): boolean {
  return state.elapsed > 0 || state.eventCount > 0 || state.score > 0 || state.missed > 0;
}

/** 按活动声明或 scoring 推导重来模式：none 不可重来，creative 保留草稿另开，replay 单轮重来。 */
export function resolveActivityRestartMode(
  activity?: Pick<Activity, 'scoring' | 'restartMode'>,
  hasRetryEvidence = false,
): ActivityRestartMode {
  // 成绩已交付，写盘可能成功但回执丢失。重试必须沿用原局次。
  if (!activity || hasRetryEvidence) return 'none';
  if (activity.restartMode) return activity.restartMode;
  if (activity.scoring === 'none') return 'none';
  if (activity.scoring === 'creative') return 'creative';
  return 'round';
}

function isPlainObject(value: unknown): value is Record<string, Json> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** 判断活动载荷是否已有用户输入、预测、提示曝光等有意义操作。 */
export function hasActivityAction(
  activity: Pick<Activity, 'hasMeaningfulAction'> | undefined,
  payload: Json,
): boolean {
  if (activity?.hasMeaningfulAction) return activity.hasMeaningfulAction(payload);
  if (payload === null || payload === undefined) return false;
  if (Array.isArray(payload)) return payload.length > 0;
  if (typeof payload === 'string') return payload.trim().length > 0;
  if (!isPlainObject(payload)) return true;

  if (Array.isArray(payload.steps)) return payload.steps.length > 0;
  if (Array.isArray(payload.hits)) return payload.hits.length > 0;
  if (Array.isArray(payload.entries)) {
    return payload.entries.some(
      (entry) =>
        isPlainObject(entry) &&
        ((Array.isArray(entry.actions) && entry.actions.length > 0) || entry.hintUsed === true),
    );
  }
  if (typeof payload.code === 'string' || Array.isArray(payload.programs)) {
    const hasCode = typeof payload.code === 'string' && payload.code.trim().length > 0;
    const hasPrograms = Array.isArray(payload.programs) && payload.programs.length > 0;
    return hasCode || hasPrograms;
  }
  if (typeof payload.text === 'string' || typeof payload.title === 'string') {
    const text = typeof payload.text === 'string' ? payload.text.trim() : '';
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    return text.length > 0 || title.length > 0;
  }
  if (Array.isArray(payload.lines)) {
    return payload.lines.some((line) => typeof line === 'string' && line.trim().length > 0);
  }
  return Object.keys(payload).length > 0;
}

/** 提取创作草稿的可读标题摘要（供历史草稿列表展示）。 */
export function extractCreativeDraftTitle(payload: Json): string | undefined {
  if (!isPlainObject(payload)) return undefined;
  if (isPlainObject(payload.author) || isPlainObject(payload.repair)) {
    const active = payload.tab === 'author' ? payload.author : payload.repair;
    if (isPlainObject(active)) {
      const nested = extractCreativeDraftTitle(active);
      if (nested) return nested;
    }
  }
  for (const key of ['title', 'text', 'code']) {
    const val = payload[key];
    if (typeof val === 'string') {
      const trimmed = val.trim().replace(/\s+/g, ' ');
      if (trimmed) return [...trimmed].slice(0, 24).join('');
    }
  }
  if (Array.isArray(payload.lines)) {
    const first = payload.lines.find((l) => typeof l === 'string' && l.trim().length > 0);
    if (typeof first === 'string') return [...first.trim()].slice(0, 24).join('');
  }
  return undefined;
}

/** 规范化 JSON 字符串用于参数比较（对象按 key 排序，避免属性顺序差异误判）。 */
export function canonicalJson(value: Json | undefined): string {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

/** A2 参数一致判定：entry.params 与已存 draft.params 是否表示同一配置。 */
export function paramsEqual(a: Json | undefined, b: Json | undefined): boolean {
  return canonicalJson(a ?? null) === canonicalJson(b ?? null);
}

/** 将活动参数格式化为儿童友好的短标签（如 ['s', 'l'] -> 'S / L'）。 */
export function formatActivityParamsLabel(activityId: string, params: Json | undefined): string {
  if (
    Array.isArray(params) &&
    params.length === 2 &&
    params.every((item) => typeof item === 'string')
  ) {
    return params.map((item) => item.toUpperCase()).join(' / ');
  }
  if (typeof params === 'string' && params.trim()) return params.trim();
  if (isPlainObject(params)) {
    if (
      activityId === 'islands' &&
      typeof params.island === 'number' &&
      typeof params.level === 'number'
    ) {
      const mode = params.relay
        ? '接力'
        : params.review
          ? '回练'
          : params.difficulty
            ? '进阶'
            : '轻松';
      return mode + ' · 第 ' + (params.island + 1) + ' 岛第 ' + (params.level + 1) + ' 关';
    }
    if (activityId === 'proofread' && typeof params.layer === 'string') {
      const labels: Record<string, string> = {
        quantity: '数量校对',
        label: '名称编号校对',
        semantic: '语义校对',
        auto: '自动匹配',
      };
      return labels[params.layer] ?? params.layer;
    }
    if (activityId === 'shadow-lab' && typeof params.guidedSilhouette === 'string') {
      return params.guidedSilhouette === 'shell' ? '贝壳影子' : '小鱼影子';
    }
  }
  return '新配置';
}

export interface PauseDialogState {
  isSettlementRetry: boolean;
  showResume: boolean;
  showRetry: boolean;
  heading: string;
}

/** 区分普通暂停与结算失败重试弹窗，防止已结束回合切回 run 造成原地死循环。 */
export function resolvePauseDialogState(input: {
  error: string;
  hasRetryEvidence: boolean;
  timeUp: boolean;
  blocked?: 'empty' | 'invalid';
}): PauseDialogState {
  if (input.blocked) {
    return {
      isSettlementRetry: false,
      showResume: false,
      showRetry: false,
      heading: input.blocked === 'empty' ? '这次还没作答' : '这局暂时不能结算',
    };
  }
  if (Boolean(input.error) && input.hasRetryEvidence) {
    return {
      isSettlementRetry: true,
      showResume: false,
      showRetry: true,
      heading: '成绩还没存好',
    };
  }
  return {
    isSettlementRetry: false,
    showResume: true,
    showRetry: false,
    heading: input.timeUp ? '这段时间到了' : '先歇一会儿',
  };
}
