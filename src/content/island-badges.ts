// 海岛徽章定义、纯函数证据判定与故事文案（客户端与服务端共用，不依赖 DOM/IndexedDB/Svelte）。
import { buildShells, SHELL_MS, verifyShells } from '../activities/shells/logic';
import type { FamilyItem } from '../activities/types';
import { POSTCARD } from '../engine/postcard';
import { ISLES } from './lessons';
import { PROOFREAD_BY_ID } from './packs/proofread';

export const ISLAND_BADGE_IDS = [
  'island-shell-postman',
  'island-explorer',
  'island-light-observer',
  'island-shadow-transfer',
  'island-number-lens',
  'island-meaning-detective',
  'island-route-fixer',
  'island-route-author',
] as const;

export type IslandBadgeId = (typeof ISLAND_BADGE_IDS)[number];

export interface IslandBadgeDef {
  readonly id: IslandBadgeId;
  readonly group: '海岛';
  readonly title: string;
  readonly how: string;
  readonly storyTemplate: string;
  readonly icon: string;
}

export const ISLAND_BADGES: readonly IslandBadgeDef[] = [
  {
    id: 'island-shell-postman',
    group: '海岛',
    title: '贝壳邮差',
    how: '第一次在贝壳辨键中收齐一盒',
    storyTemplate: '我按节奏把十枚同字母贝壳收进盒子里啦。',
    icon: '🐚',
  },
  {
    id: 'island-explorer',
    group: '海岛',
    title: '海岛尝鲜家',
    how: '完成 3 种不同的单人出海练习',
    storyTemplate: '我在出海码头试过了三种不同的打字任务！',
    icon: '🚩',
  },
  {
    id: 'island-light-observer',
    group: '海岛',
    title: '追光观察员',
    how: '在影子实验船向两侧移动纸偶，看到影子变大和变小并完成观察',
    storyTemplate: '我移动纸偶看到了影子越靠灯越大、越靠屏越小！',
    icon: '🔦',
  },
  {
    id: 'island-shadow-transfer',
    group: '海岛',
    title: '换物也会',
    how: '做过引导实验后，在新变式中不用提示调出目标影子大小',
    storyTemplate: '换了一个新图形和新位置，我不用提示也调出了目标影子！',
    icon: '✨',
  },
  {
    id: 'island-number-lens',
    group: '海岛',
    title: '数字校对镜',
    how: '在海风校对员两张不同的数量单据里找到并改对数量',
    storyTemplate: '我在两张海风单据里找到了写错的数字并改对啦。',
    icon: '🔎',
  },
  {
    id: 'island-meaning-detective',
    group: '海岛',
    title: '小小语义侦探',
    how: '在海风校对员两个不同的中文语义场景里改对短词',
    storyTemplate: '我认出了中文单据里意思相反的词，改对后船只状态也对了！',
    icon: '🪧',
  },
  {
    id: 'island-route-fixer',
    group: '海岛',
    title: '航线修图师',
    how: '根据回放修改路书里走偏的指令，从起点成功抵达港口',
    storyTemplate: '小八本来会开进死胡同，我改了一个转弯，它就到港了！',
    icon: '🧭',
  },
  {
    id: 'island-route-author',
    group: '海岛',
    title: '领航小作者',
    how: '写好一份路书并让小八从头照走到港口',
    storyTemplate: '我写了一份领航路书，小八一步一步照着走到了港口！',
    icon: '📘',
  },
] as const;

export const ISLAND_BADGE_SET: ReadonlySet<string> = new Set(ISLAND_BADGE_IDS);

export interface IslandBadgeSession {
  profileId?: string;
  memberId?: string;
  kind: 'lesson' | 'drill' | 'game' | 'activity';
  refId: string;
  startedAt?: number;
  durationMs?: number;
  complete: boolean;
  suspicious?: boolean;
  activityPassed?: boolean;
  activity?: {
    activityVer?: number;
    seed?: number;
    params?: unknown;
    payload?: unknown;
  };
  postcard?: unknown;
}

export interface VariantExposureHint {
  concept?: string;
  firstSeenAt?: number;
  hintExposed?: boolean;
  answerExposed?: boolean;
  guidedDone?: boolean;
  firstPredictionCorrect?: boolean;
}

/** 单调合并两份变式曝光映射：已曝光的提示/答案/引导记录不会回退。 */
export function mergeVariantExposureMaps<T extends VariantExposureHint>(
  a?: Readonly<Record<string, T | undefined>>,
  b?: Readonly<Record<string, T | undefined>>,
): Record<string, T> {
  const out: Record<string, T> = {};
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  for (const key of keys) {
    const left = a?.[key];
    const right = b?.[key];
    if (!left && !right) continue;
    const firstSeenA = typeof left?.firstSeenAt === 'number' ? left.firstSeenAt : undefined;
    const firstSeenB = typeof right?.firstSeenAt === 'number' ? right.firstSeenAt : undefined;
    const firstSeenAt =
      firstSeenA !== undefined && firstSeenB !== undefined
        ? Math.min(firstSeenA, firstSeenB)
        : (firstSeenA ?? firstSeenB);
    const concept = left?.concept || right?.concept;
    const firstPredictionCorrect =
      left?.firstPredictionCorrect !== undefined
        ? left.firstPredictionCorrect
        : right?.firstPredictionCorrect;
    out[key] = {
      ...(concept !== undefined && { concept }),
      ...(firstSeenAt !== undefined && { firstSeenAt }),
      ...((left?.hintExposed || right?.hintExposed) && { hintExposed: true }),
      ...((left?.answerExposed || right?.answerExposed) && { answerExposed: true }),
      ...((left?.guidedDone || right?.guidedDone) && { guidedDone: true }),
      ...(firstPredictionCorrect !== undefined && { firstPredictionCorrect }),
    } as T;
  }
  return out;
}

export interface EvaluateIslandBadgesInput {
  memberId: string;
  sessions: readonly IslandBadgeSession[];
  familyItems: readonly FamilyItem[];
  variantExposure?: Readonly<Record<string, VariantExposureHint | undefined>>;
}

const SOLO_EXPLORER_ACTIVITIES: ReadonlySet<string> = new Set([
  'shells',
  'beat',
  'dive',
  'cards',
  'repair',
  'grocery',
  'maze',
  'maze-draw',
  'paper',
  'story',
  'shadow-lab',
  'proofread',
]);

const SHADOW_MIN_POS = 2;
const SHADOW_MAX_POS = 8;
const SHADOW_HEIGHTS: Readonly<Record<number, number>> = {
  2: 100,
  3: 80,
  4: 64,
  5: 52,
  6: 42,
  7: 34,
  8: 26,
};

function asObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function isPosInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= SHADOW_MIN_POS &&
    value <= SHADOW_MAX_POS
  );
}

function replayShadowSteps(
  startPos: number,
  steps: unknown,
): { finalPos: number; sawBigger: boolean; sawSmaller: boolean } | null {
  if (!Array.isArray(steps) || steps.length > 500) return null;
  let pos = startPos;
  const startShadow = SHADOW_HEIGHTS[startPos]!;
  let prevAt = -1;
  let sawBigger = false;
  let sawSmaller = false;
  for (const step of steps) {
    if (!Array.isArray(step) || step.length !== 2) return null;
    const [atMs, key] = step;
    if (typeof atMs !== 'number' || !Number.isFinite(atMs) || atMs < 0 || atMs < prevAt)
      return null;
    if (key !== 'f' && key !== 'j') return null;
    prevAt = atMs;
    pos = key === 'f' ? Math.max(SHADOW_MIN_POS, pos - 1) : Math.min(SHADOW_MAX_POS, pos + 1);
    const nextShadow = SHADOW_HEIGHTS[pos]!;
    if (nextShadow > startShadow) sawBigger = true;
    else if (nextShadow < startShadow) sawSmaller = true;
  }
  return { finalPos: pos, sawBigger, sawSmaller };
}

interface ShadowReplayOutcome {
  observedBoth: boolean;
  challengeVariantId?: string;
  challengeMatched: boolean;
  challengeHintUsed: boolean;
}

function replayShadowSession(session: IslandBadgeSession): ShadowReplayOutcome | null {
  const act = session.activity;
  const payload = asObject(act?.payload);
  if (!payload) return null;

  const predict = asObject(payload.predict);
  const explore = asObject(payload.explore);
  const challenge = asObject(payload.challenge);
  if (!predict || !explore || !challenge) return null;

  const predictResolved = predict.resolved === true;
  if (!isPosInt(explore.startPos)) return null;
  const exploreReplay = replayShadowSteps(explore.startPos, explore.steps);
  if (!exploreReplay) return null;

  const observedBoth = predictResolved && exploreReplay.sawBigger && exploreReplay.sawSmaller;

  const variantId = nonEmptyString(challenge.variantId);
  const hintUsed = challenge.hintUsed === true;
  const confirmed =
    typeof challenge.confirmedAt === 'number' &&
    Number.isFinite(challenge.confirmedAt) &&
    challenge.confirmedAt >= 0;

  let challengeMatched = false;
  if (variantId && isPosInt(challenge.startPos) && isPosInt(challenge.targetPos) && confirmed) {
    const paramsObj = asObject(act?.params);
    const expectedVariant = nonEmptyString(paramsObj?.challengeVariantId);
    const variantMatchesParams = !expectedVariant || expectedVariant === variantId;
    const challengeReplay = replayShadowSteps(challenge.startPos, challenge.steps);
    if (variantMatchesParams && challengeReplay) {
      challengeMatched =
        SHADOW_HEIGHTS[challengeReplay.finalPos] === SHADOW_HEIGHTS[challenge.targetPos];
    }
  }

  return {
    observedBoth,
    challengeVariantId: variantId,
    challengeMatched,
    challengeHintUsed: hintUsed,
  };
}

function hasShellPostman(sessions: readonly IslandBadgeSession[]): boolean {
  for (const s of sessions) {
    if (s.kind !== 'activity' || s.refId !== 'shells' || !s.complete || s.suspicious) continue;
    const act = s.activity;
    if (
      act &&
      act.payload !== undefined &&
      act.params !== undefined &&
      typeof act.seed === 'number'
    ) {
      if (!Array.isArray(act.params)) continue;
      const learned = act.params.filter((k): k is string => typeof k === 'string');
      const task = buildShells(act.seed, act.params, learned);
      if (!task) continue;
      const elapsed =
        typeof s.durationMs === 'number' && Number.isFinite(s.durationMs)
          ? Math.max(0, Math.min(SHELL_MS, s.durationMs))
          : SHELL_MS;
      const replayed = verifyShells(task, act.payload, elapsed);
      if (replayed?.passed) return true;
      continue;
    }
    // 兼容历史未保存完整活动载荷的老记录
    if (s.activityPassed === true) return true;
  }
  return false;
}

function hasExplorer(sessions: readonly IslandBadgeSession[]): boolean {
  const completedKinds = new Set<string>();
  for (const s of sessions) {
    if (!s.complete || s.suspicious) continue;
    if (s.kind === 'activity' && SOLO_EXPLORER_ACTIVITIES.has(s.refId)) {
      completedKinds.add(s.refId);
    } else if (Boolean(s.postcard) || s.refId === POSTCARD) {
      completedKinds.add('postcard');
    }
    if (completedKinds.size >= 3) return true;
  }
  return false;
}

const PUNCTUATION_RE = /[\s\p{P}\p{S}]/gu;
function stripPunctuation(text: string): string {
  return text.replace(PUNCTUATION_RE, '');
}

function collectProofreadSolved(sessions: readonly IslandBadgeSession[]) {
  const quantityIds = new Set<string>();
  const semanticIds = new Set<string>();

  for (const s of sessions) {
    if (s.kind !== 'activity' || s.refId !== 'proofread' || !s.complete || s.suspicious) continue;
    const payloadObj = asObject(s.activity?.payload);
    const entries = Array.isArray(payloadObj?.entries)
      ? payloadObj.entries
      : Array.isArray(s.activity?.payload)
        ? s.activity.payload
        : null;
    if (!entries) continue;

    for (const raw of entries) {
      const entry = asObject(raw);
      if (!entry) continue;

      // 优先支持海风校对员真实载荷：{ itemId, actions, hintUsed }
      const itemId = nonEmptyString(entry.itemId);
      if (itemId && Array.isArray(entry.actions)) {
        const item = PROOFREAD_BY_ID.get(itemId);
        if (!item || (item.layer !== 'quantity' && item.layer !== 'semantic')) continue;
        const validFields = new Set(item.fields.map((f) => f.id));
        let prevAt = 0;
        let fixed = false;
        let validActions = true;
        for (const rawAct of entry.actions) {
          const act = asObject(rawAct);
          if (!act) {
            validActions = false;
            break;
          }
          const { at, fieldId, kind, value } = act;
          if (
            typeof at !== 'number' ||
            !Number.isFinite(at) ||
            at < prevAt ||
            typeof fieldId !== 'string' ||
            !validFields.has(fieldId) ||
            (kind !== 'pick' && kind !== 'submit')
          ) {
            validActions = false;
            break;
          }
          prevAt = at;
          if (kind === 'submit' && fieldId === item.diffFieldId && typeof value === 'string') {
            const trimmed = value.trim();
            if (trimmed === item.expectedValue) {
              if (
                item.layer === 'semantic' &&
                stripPunctuation(item.wrongValue) === stripPunctuation(trimmed)
              ) {
                continue;
              }
              fixed = true;
            }
          }
        }
        if (validActions && fixed) {
          if (item.layer === 'quantity') quantityIds.add(item.id);
          else semanticIds.add(item.id);
        }
        continue;
      }

      const layer = entry.layer;
      if (layer !== 'quantity' && layer !== 'semantic') continue;
      const questionId =
        nonEmptyString(entry.questionId) ??
        nonEmptyString(entry.id) ??
        nonEmptyString(entry.variantId);
      if (!questionId) continue;
      if (entry.punctuationOnly === true) continue;
      if (entry.correct === false || entry.solved === false) continue;

      if (entry.selectedField !== undefined && entry.expectedField !== undefined) {
        if (entry.selectedField !== entry.expectedField) continue;
      }
      if (entry.foundField === false) continue;

      if (entry.submittedValue !== undefined && entry.expectedValue !== undefined) {
        const submitted = String(entry.submittedValue).trim();
        const expected = String(entry.expectedValue).trim();
        if (!submitted || submitted !== expected) continue;
        if (entry.wrongValue !== undefined) {
          const wrong = String(entry.wrongValue).trim();
          if (wrong === submitted) continue;
          if (layer === 'semantic' && stripPunctuation(wrong) === stripPunctuation(submitted)) {
            continue;
          }
        }
      } else if (entry.correct !== true && entry.solved !== true) {
        continue;
      }

      if (layer === 'quantity') quantityIds.add(questionId);
      else semanticIds.add(questionId);
    }
  }

  return { quantityIds, semanticIds };
}

function evaluateRouteItems(items: readonly FamilyItem[], memberId: string) {
  let hasFixer = false;
  let hasAuthor = false;

  for (const item of items) {
    if (item.deleted || item.type !== 'routebook' || item.memberId !== memberId) continue;
    const json = asObject(item.json);
    if (!json) continue;
    if (json.kind !== undefined && json.kind !== 'routebook') continue;

    const lines = Array.isArray(json.lines)
      ? json.lines.filter(
          (line): line is string => typeof line === 'string' && line.trim().length > 0,
        )
      : null;
    if (
      !lines ||
      lines.length === 0 ||
      lines.length !== (json.lines as unknown[]).length ||
      lines.length > 16
    ) {
      continue;
    }

    const outcome = asObject(json.outcome);
    if (!outcome || outcome.reachedGoal !== true) continue;
    if (typeof outcome.reachedStep === 'number' && outcome.reachedStep <= 0) continue;
    if (typeof outcome.totalLines === 'number' && outcome.totalLines !== lines.length) continue;

    if (json.mode === 'repair') {
      const repairedFrom = Array.isArray(json.repairedFrom)
        ? json.repairedFrom.filter((line): line is string => typeof line === 'string')
        : null;
      if (!repairedFrom || repairedFrom.length === 0) continue;
      const repairedFromOutcome = asObject(json.repairedFromOutcome);
      if (repairedFromOutcome?.reachedGoal === true) continue;
      const changed =
        lines.length !== repairedFrom.length ||
        lines.some((line, i) => line.trim() !== repairedFrom[i]!.trim());
      if (changed) hasFixer = true;
    } else if (json.mode === 'author') {
      if (!nonEmptyString(json.title)) continue;
      hasAuthor = true;
    }
  }

  return { hasFixer, hasAuthor };
}

/** 纯函数：基于实际练习证据和家庭条目，评估当前成员可获得的海岛徽章列表。 */
export function evaluateIslandBadges({
  memberId,
  sessions,
  familyItems,
  variantExposure,
}: EvaluateIslandBadgesInput): IslandBadgeId[] {
  const memberSessions = sessions.filter((s) => {
    const owner = s.profileId ?? s.memberId;
    return owner === undefined || owner === memberId;
  });

  const earned = new Set<IslandBadgeId>();

  if (hasShellPostman(memberSessions)) {
    earned.add('island-shell-postman');
  }

  if (hasExplorer(memberSessions)) {
    earned.add('island-explorer');
  }

  // 影子实验船：按时间顺序检查引导实验与无提示迁移变式，防止同变式重开或曝光后洗白
  const shadowSessions = memberSessions
    .filter((s) => s.kind === 'activity' && s.refId === 'shadow-lab')
    .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));

  let hasGuidedShadow = false;
  const seenVariants = new Set<string>();
  const taintedVariants = new Set<string>();

  if (variantExposure) {
    for (const [variantId, info] of Object.entries(variantExposure)) {
      if (info?.hintExposed || info?.answerExposed) taintedVariants.add(variantId);
    }
  }

  for (const s of shadowSessions) {
    const challengeObj = asObject(asObject(s.activity?.payload)?.challenge);
    const rawVariant = nonEmptyString(challengeObj?.variantId);
    const rawHintUsed = challengeObj?.hintUsed === true;

    if (!s.complete || s.suspicious) {
      if (rawVariant && rawHintUsed) taintedVariants.add(rawVariant);
      continue;
    }

    const replayed = replayShadowSession(s);
    if (!replayed) {
      if (rawVariant && rawHintUsed) taintedVariants.add(rawVariant);
      continue;
    }

    if (replayed.observedBoth && replayed.challengeMatched) {
      earned.add('island-light-observer');
    }

    const guidedAvailable = hasGuidedShadow || replayed.observedBoth;
    if (
      guidedAvailable &&
      replayed.challengeMatched &&
      !replayed.challengeHintUsed &&
      replayed.challengeVariantId &&
      !seenVariants.has(replayed.challengeVariantId) &&
      !taintedVariants.has(replayed.challengeVariantId)
    ) {
      earned.add('island-shadow-transfer');
    }

    if (replayed.observedBoth) hasGuidedShadow = true;
    if (replayed.challengeVariantId) {
      seenVariants.add(replayed.challengeVariantId);
      if (replayed.challengeHintUsed) taintedVariants.add(replayed.challengeVariantId);
    }
  }

  const proofread = collectProofreadSolved(memberSessions);
  if (proofread.quantityIds.size >= 2) earned.add('island-number-lens');
  if (proofread.semanticIds.size >= 2) earned.add('island-meaning-detective');

  const route = evaluateRouteItems(familyItems, memberId);
  if (route.hasFixer) earned.add('island-route-fixer');
  if (route.hasAuthor) earned.add('island-route-author');

  return ISLAND_BADGE_IDS.filter((id) => earned.has(id));
}

const STATIC_BADGE_STORIES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(ISLAND_BADGES.map((b) => [b.id, b.storyTemplate])),
  'first-lesson': '我认认真真完成了自己的第一节打字课。',
  'first-3star': '我在课上又稳又准，第一次拿到了三颗星！',
  'stars-30': '一课一课积累起来，我已经收集到 30 颗星啦。',
  'stars-100': '坚持练过这么多课，我的小岛亮起了 100 颗星！',
  'quiz-3star': '我在单元小考里稳稳过关，拿到了三颗星！',
  comeback: '遇到难按的键没有放弃，我完成了一次专项加练。',
  ...Object.fromEntries(
    ISLES.map((isle, unit) => [`isle-${unit}`, `我把${isle.name}的课程全都通关啦！`]),
  ),
  'streak-3': '我连续三天都打开小岛练习打字了。',
  'streak-7': '一整周每天都有练习，连续坚持了 7 天！',
  'week-5': '这一周里我抽空练了五天，手感越来越稳了。',
  'time-60': '认真练习的时间加起来，已经满一小时啦。',
  'time-300': '一步一步积累练习，我已经练满五小时了！',
  'combo-50': '我在一节课里连续按对了 50 个字，没有乱敲！',
  'combo-100': '我在一节课里稳稳连续按对了 100 个字！',
  'wpm-20': '手指越来越熟，一节课打到了每分钟 20 个词。',
  'wpm-30': '不用着急也能又快又准，一节课打到了每分钟 30 个词！',
  'ten-finger-knight': '我连续三局保持了稳稳的十指分工，用到了至少四根手指的键。',
  'game-gold': '我在海岛打字小游戏里稳稳闯到了第 10 关！',
  'game-all': '海岛上的每一种打字小游戏，我都玩出了自己的成绩。',
};

export const BADGE_STORIES: Readonly<Record<string, string>> = STATIC_BADGE_STORIES;

/** 为任意徽章或图鉴藏品返回真实、不含虚构细节的「我是怎么得到它的」故事。 */
export function getBadgeStory(badgeId: string): string {
  if (Object.hasOwn(STATIC_BADGE_STORIES, badgeId)) {
    return STATIC_BADGE_STORIES[badgeId]!;
  }
  const sep = badgeId.indexOf(':');
  if (sep > 0) {
    const ns = badgeId.slice(0, sep);
    const id = badgeId.slice(sep + 1);
    switch (ns) {
      case 'shell':
        return `我在贝壳辨键里把十枚 ${id.toUpperCase()} 贝壳按节奏收进了盒子。`;
      case 'fish':
        return '我在深海潜艇里找准字符，遇见了这只深海小伙伴。';
      case 'card':
        return '我在知识卡片中稳稳输入关键词，翻开并收下了这张卡片。';
      case 'beat-tone':
        return '我跟着海浪节拍敲准了节奏，收下了这段海岛音色。';
      case 'story':
        return '我在海岛故事里打字做出了选择，走到了这个故事结局。';
      case 'wonder':
        return '我和家人一起打卡完成了一次每周海岛奇观！';
      case 'stamp':
        return '我和家人互传了一张海岛纸条，留下了这枚邮票。';
      case 'coral':
        return `我修好了 ${id} 这片海岛珊瑚，看着它重新长出来！`;
    }
  }
  return '这是我在打字小岛认真完成一次挑战后留下的纪念。';
}
