// 知识卡包闯关：内置及家长卡包的出题、入口与重放校验。by AI.Coding
import { LEGACY_CARDS } from './legacy-v1';
import { seeded } from '../../content/lessons';
import {
  BUILTIN_PACKS,
  BUILTIN_PACK_MAP,
  CARD_BADGE_LABELS,
  type CardItem,
  type CardMode,
} from '../../content/packs/cards';
import type {
  Activity,
  ActivityContext,
  ActivityEvidence,
  ActivityResult,
  ActivityRun,
  FamilyItem,
  Json,
} from '../types';
import { CUSTOM_MAX_CARDS, inferPackMode, type CustomCardRaw, type CustomPackJson } from './parse';

export const CARD_MS = 90_000;
export const CARDS_PER_RUN = 10;
export const MAX_EVENTS = 120;
export const WRONG_CARD_ATTEMPT = '\u0000';
const MIN_GAP_MS = 80;
const HAS_HANZI = /[\u4e00-\u9fff]/;

const FULL_PUNCT: Record<string, string> = {
  ',': '，',
  '.': '。',
  '?': '？',
  '!': '！',
  ';': '；',
  ':': '：',
};

export type CardParams =
  { kind: 'builtin'; packId: string } | { kind: 'custom'; packId: string; ver: number };

export interface CardsTask {
  legacy?: boolean;
  kind: 'builtin' | 'custom';
  packId: string;
  ver?: number;
  title: string;
  icon: string;
  mode: CardMode;
  requiresIme: boolean;
  cards: CardItem[];
}

/** 观测元组：[活跃毫秒, 卡片序号, 提交文本（空字符串表示跳过）] */
export type CardAttempt = [number, number, string];

export interface CardsReplayState {
  index: number;
  correct: number;
  wrong: number;
  skipped: number;
  combo: number;
  maxCombo: number;
  chars: number;
  score: number;
  earnedBadges: string[];
  outcomes: ('correct' | 'wrong' | 'skipped')[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** 校验 family_items(pack) 内容（兼容简写字符串数组和 { q, a, hint? } 对象数组）。 */
export function isValidPackJson(value: unknown, legacy = false): value is CustomPackJson {
  if (!isObject(value)) return false;
  const { title, cards, mode } = value;
  if (typeof title !== 'string' || title.trim().length === 0 || title.length > 80) return false;
  if (mode !== undefined && mode !== 'en' && mode !== 'zh' && mode !== 'tf') return false;
  if (!Array.isArray(cards) || cards.length < (legacy ? 1 : 4) || cards.length > CUSTOM_MAX_CARDS)
    return false;
  const validShape = cards.every((item) => {
    if (typeof item === 'string') return item.trim().length > 0 && item.length <= 40;
    if (!isObject(item)) return false;
    const { q, a, hint } = item;
    return (
      typeof q === 'string' &&
      q.trim().length > 0 &&
      q.length <= 120 &&
      typeof a === 'string' &&
      a.trim().length > 0 &&
      a.length <= 40 &&
      (hint === undefined || (typeof hint === 'string' && hint.length <= 80))
    );
  });
  if (!validShape || legacy) return validShape;
  const answers = (cards as CustomPackJson['cards']).map((item) =>
    typeof item === 'string' ? item : item.a,
  );
  const actualMode = mode ?? inferPackMode(answers.map((a) => ({ q: a, a })));
  return answers.every((answer) => isPackAnswer(answer, actualMode));
}

/** 逐行校对与整包提交共用答案规则。 */
export function isPackAnswer(answer: string, mode: CardMode) {
  return mode === 'tf'
    ? parseTfAnswer(answer) !== null
    : mode === 'en'
      ? /^[ -~]+$/.test(answer.trim())
      : !!normalizeText(answer, 'zh') && !/\p{Cc}/u.test(answer.trim());
}

function normalizeCustomPack(json: CustomPackJson): {
  cards: CardItem[];
  mode: CardMode;
  requiresIme: boolean;
} {
  const rawList: CustomCardRaw[] = json.cards.map((item) =>
    typeof item === 'string'
      ? { q: `请打出：${item.trim()}`, a: item.trim() }
      : {
          q: item.q.trim(),
          a: item.a.trim(),
          ...(item.hint?.trim() ? { hint: item.hint.trim() } : {}),
        },
  );
  const mode = json.mode ?? inferPackMode(rawList);
  const requiresIme = mode === 'zh' || rawList.some((c) => HAS_HANZI.test(c.a));
  const cards: CardItem[] = rawList.map((c, i) => {
    const tf = mode === 'tf' ? parseTfAnswer(c.a) : null;
    return {
      id: `c${i + 1}`,
      prompt: c.q,
      answer: tf === null ? c.a : tf ? 'y' : 'n',
      ...(tf !== null && { truth: tf }),
      ...(c.hint && { hint: c.hint }),
    };
  });
  return { cards, mode, requiresIme };
}

/** 码头和家长区使用与开局一致的解锁规则，捷径只携带标识和版本。 */
export function familyPackInfo(item: FamilyItem, ctx: ActivityContext) {
  if (item.deleted || item.type !== 'pack' || !isValidPackJson(item.json)) return;
  const { requiresIme, mode } = normalizeCustomPack(item.json);
  const locked = !cardsActivity.unlock(ctx)
    ? '通关 3-6 后开放'
    : requiresIme && !ctx.cleared('10-1')
      ? '通关 10-1 后开放'
      : '';
  return {
    title: item.json.title,
    count: item.json.cards.length,
    input: mode === 'zh' ? '中文输入' : mode === 'en' ? '英文拼写' : '判断对错',
    params: { kind: 'custom' as const, packId: item.id, ver: item.ver },
    locked,
  };
}

/** 货架只收当前家庭的有效条目，以最新修改的版本在前。 */
export function familyPackShelf(
  items: readonly FamilyItem[],
  familyId: string,
  ctx: ActivityContext,
) {
  return items
    .filter((item) => item.familyId === familyId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((item) => familyPackInfo(item, ctx))
    .filter((info) => info !== undefined);
}

/** 参数只关联当前家庭的确切版本，不能把旧答案带进另一份卡包。 */
export function matchesFamilyPack(
  info: NonNullable<ReturnType<typeof familyPackInfo>>,
  params: Json | undefined,
) {
  return (
    isObject(params) &&
    params.kind === 'custom' &&
    info.params.packId === params.packId &&
    info.params.ver === params.ver
  );
}

/** 最近保存的中文包未解锁时，优先推荐当前孩子能练的家庭包。 */
export function bestFamilyPack(list: ReturnType<typeof familyPackShelf>) {
  return list.find((info) => !info.locked) ?? list[0];
}

function pickCards(pool: readonly CardItem[], seed: number, count = CARDS_PER_RUN): CardItem[] {
  const copy = [...pool];
  const rng = seeded(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, Math.min(count, copy.length));
}

/** 解析判断题输入：对/错 或 y/n。 */
export function parseTfAnswer(raw: string): boolean | null {
  const s = raw.trim().toLowerCase();
  if (s === 'y' || s === 'yes' || s === 't' || s === 'true' || s === '对' || s === '正确') {
    return true;
  }
  if (s === 'n' || s === 'no' || s === 'f' || s === 'false' || s === '错' || s === '错误') {
    return false;
  }
  return null;
}

/** 标准化答案比对：英文忽略大小写与首尾空白；中文统一常见标点与空白。 */
export function normalizeText(text: string, mode: CardMode, legacy = false): string {
  const trimmed = text.trim();
  if (mode === 'en') return trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (mode === 'zh') {
    const normalized = [...trimmed]
      .filter((ch) => ch !== ' ' && ch !== '\u3000')
      .map((ch) => FULL_PUNCT[ch] ?? ch)
      .join('');
    return legacy ? normalized : normalized.replace(/[。！？]+$/u, '');
  }
  return trimmed.toLowerCase();
}

export function matchesCard(
  card: CardItem,
  input: string,
  mode: CardMode,
  legacy = false,
): boolean {
  if (mode === 'tf') {
    const ans = parseTfAnswer(input);
    const expected = card.truth ?? parseTfAnswer(card.answer);
    return ans !== null && expected !== null && ans === expected;
  }
  if (input === WRONG_CARD_ATTEMPT) return false;
  return normalizeText(input, mode, legacy) === normalizeText(card.answer, mode, legacy);
}

/** 构建内置卡包任务（供 build 与收藏重放复用）。 */
export function buildBuiltinCards(seed: number, packId: string, legacy = false): CardsTask | null {
  const pack = BUILTIN_PACK_MAP.get(packId);
  if (!pack) return null;
  const source = !legacy
    ? pack.cards
    : pack.id === 'science'
      ? LEGACY_CARDS.science.map(([id, prompt, truth, explain, badge]) => ({
          id,
          prompt,
          truth,
          answer: truth ? 'y' : 'n',
          explain,
          badge,
        }))
      : pack.id in LEGACY_CARDS
        ? LEGACY_CARDS[pack.id as Exclude<keyof typeof LEGACY_CARDS, 'science'>].map(
            ([id, prompt, answer, badge]) => ({
              id,
              prompt,
              answer,
              badge,
              hint: `${answer.length} 个字母，首字母 ${answer[0]}`,
            }),
          )
        : pack.cards;
  return {
    legacy,
    kind: 'builtin',
    packId: pack.id,
    title: pack.title,
    icon: pack.icon,
    mode: pack.mode,
    requiresIme: pack.requiresIme,
    cards: pickCards(source, seed),
  };
}

/** 按参数和上下文构建一局卡包任务；校验中文 IME 解锁与自定义包版本。 */
export function buildCards(
  seed: number,
  params: unknown,
  ctx: ActivityContext,
  legacy = false,
): CardsTask | null {
  if (!isObject(params) || typeof params.packId !== 'string') return null;
  if (params.kind === 'builtin') {
    const task = buildBuiltinCards(seed, params.packId, legacy);
    if (!task) return null;
    if (task.requiresIme && !ctx.cleared('10-1')) return null;
    return task;
  }
  if (params.kind === 'custom') {
    if (!Number.isInteger(params.ver) || (params.ver as number) < 1) return null;
    const item = ctx.familyItem(params.packId, params.ver as number);
    if (!item || item.deleted || item.type !== 'pack' || item.ver !== params.ver) return null;
    if (!isValidPackJson(item.json, legacy)) return null;
    const { cards, mode, requiresIme } = normalizeCustomPack(item.json);
    if (requiresIme && !ctx.cleared('10-1')) return null;
    return {
      legacy,
      kind: 'custom',
      packId: item.id,
      ver: item.ver,
      title: item.json.title.trim(),
      icon: '📦',
      mode,
      requiresIme,
      cards: pickCards(cards, seed),
    };
  }
  return null;
}

/** 逐步重放观测，供 View 渲染实时进度与服务端校验共用。 */
/** 规范化旧草稿证据的文本表示，答案和重放结果保持一致。 */
export function compactCardAttempt(task: CardsTask, [at, index, input]: CardAttempt): CardAttempt {
  const card = task.cards[index];
  if (!input || !card) return [at, index, input];
  if (task.mode === 'tf') {
    const answer = parseTfAnswer(input);
    return [at, index, answer === null ? input : answer ? 'y' : 'n'];
  }
  return [
    at,
    index,
    matchesCard(card, input, task.mode, task.legacy) ? card.answer : WRONG_CARD_ATTEMPT,
  ];
}

export function replayCards(
  task: CardsTask,
  evidence: unknown,
  elapsedMs: number,
): CardsReplayState | null {
  if (!Array.isArray(evidence) || evidence.length > MAX_EVENTS || elapsedMs > CARD_MS) return null;
  let index = 0;
  let last = -MIN_GAP_MS;
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let combo = 0;
  let maxCombo = 0;
  let chars = 0;
  let score = 0;
  const badges = new Set<string>();
  const outcomes: ('correct' | 'wrong' | 'skipped')[] = [];

  for (const entry of evidence) {
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const [at, idx, text] = entry;
    if (
      !Number.isInteger(at) ||
      at < last + MIN_GAP_MS ||
      at > elapsedMs ||
      !Number.isInteger(idx) ||
      idx !== index ||
      index >= task.cards.length ||
      typeof text !== 'string' ||
      text.length > 60
    ) {
      return null;
    }
    last = at;
    const card = task.cards[index]!;

    // 空字符串表示主动跳过当前卡
    if (text === '') {
      skipped++;
      combo = 0;
      outcomes[index] = 'skipped';
      index++;
      continue;
    }

    if (task.mode === 'tf') {
      const parsed = parseTfAnswer(text);
      if (parsed === null) return null;
      const ok = matchesCard(card, text, 'tf');
      if (ok) {
        correct++;
        combo++;
        if (combo > maxCombo) maxCombo = combo;
        chars += 1;
        score += 20 + Math.min(16, (combo - 1) * 4);
        if (card.badge) badges.add(card.badge);
        outcomes[index] = 'correct';
      } else {
        wrong++;
        combo = 0;
        outcomes[index] = 'wrong';
      }
      index++;
      continue;
    }

    if (matchesCard(card, text, task.mode, task.legacy)) {
      correct++;
      combo++;
      if (combo > maxCombo) maxCombo = combo;
      const len = [...card.answer].length;
      chars += len;
      score += 20 + Math.min(20, len * 3) + Math.min(20, (combo - 1) * 4);
      if (card.badge) badges.add(card.badge);
      outcomes[index] = 'correct';
      index++;
    } else {
      wrong++;
      combo = 0;
      score = Math.max(0, score - 2);
    }
  }

  return {
    index,
    correct,
    wrong,
    skipped,
    combo,
    maxCombo,
    chars,
    score,
    earnedBadges: [...badges],
    outcomes,
  };
}

/** 通过门槛：至少答对 4 张（若总卡数少于 8 张，至少答对一半向上取整）。 */
export function passThreshold(totalCards: number): number {
  return Math.min(4, Math.ceil(totalCards * 0.5));
}

/** 只结算答完全部卡片或时间用完的完整回合。 */
export function verifyCards(
  task: CardsTask,
  evidence: unknown,
  elapsedMs: number,
): ActivityResult | null {
  const state = replayCards(task, evidence, elapsedMs);
  if (!state) return null;
  const doneAll = state.index === task.cards.length;
  if (
    !doneAll &&
    elapsedMs < CARD_MS &&
    (!Array.isArray(evidence) || evidence.length !== MAX_EVENTS)
  )
    return null;
  const passed = state.correct >= passThreshold(task.cards.length);
  const timeBonus = doneAll && passed ? Math.min(30, Math.floor((CARD_MS - elapsedMs) / 3000)) : 0;
  return {
    score: state.score + timeBonus,
    chars: state.chars,
    passed,
  };
}

/** 答对并通关后点亮本局答对主题的 card: 图鉴；自定义卡包点亮家庭自制卡包徽章。 */
function cardBadges(record: ActivityEvidence, result: ActivityResult): string[] {
  if (!result.passed || !isObject(record.params) || typeof record.params.packId !== 'string') {
    return [];
  }
  if (record.params.kind === 'custom') return ['custom_pack'];
  if (record.params.kind !== 'builtin') return [];
  const task = buildBuiltinCards(record.seed, record.params.packId, record.activityVer === 1);
  if (!task) return [];
  return replayCards(task, record.payload, CARD_MS)?.earnedBadges ?? [];
}

/** 待交付局可使用已核对的本家庭原版本，普通续玩不得重新打开已下架包。 */
function prepareCardDraft(run: ActivityRun, context: ActivityContext, familyId?: string) {
  const params = run.params;
  if (
    !familyId ||
    !isObject(params) ||
    params.kind !== 'custom' ||
    typeof params.packId !== 'string' ||
    typeof params.ver !== 'number'
  )
    return { context };
  const { packId, ver } = params;
  const matches = (item: FamilyItem | undefined): item is FamilyItem =>
    !!item &&
    item.familyId === familyId &&
    item.id === packId &&
    item.ver === ver &&
    item.type === 'pack' &&
    !item.deleted;
  const current = context.familyItem(packId, ver);
  const cardPack = matches(current)
    ? current
    : run.retryEvidence !== undefined && matches(run.cardPack)
      ? run.cardPack
      : undefined;
  if (!cardPack) return { context };
  return {
    context: {
      ...context,
      familyItem: (id: string, version?: number) =>
        id === packId && version === ver ? cardPack : context.familyItem(id, version),
    },
    draftPatch: { cardPack },
  };
}

export const cardsActivity: Activity<CardsTask> = {
  id: 'cards',
  version: 2,
  evidenceFields: {
    1: { params: ['kind', 'packId', 'ver'] },
    2: { params: ['kind', 'packId', 'ver'] },
  },
  versions: {
    1: { build: (seed, params, ctx) => buildCards(seed, params, ctx, true), verify: verifyCards },
  },
  title: '知识卡包闯关',
  icon: '🃏',
  desc: '90 秒知识卡包挑战：英语、百科、古诗、成语与家庭自制卡包。',
  category: 'learn',
  unlock: (ctx) => ctx.cleared('3-6'),
  unlockHint: '通关 3-6 后开放（古诗与成语卡包需通关 10-1）',
  scoring: 'replay',
  draftPolicy: {
    prepare: prepareCardDraft,
    unavailable: {
      draft: '这份旧存档打不开，可以重新开一局。',
      submitted: '无法核对旧卡包的题目或答案。交付记录已保留，可以新开一局内置卡包。',
      restartWithDefault: true,
    },
  },
  durationMs: CARD_MS,
  replay: {
    build: buildCards,
    verify: verifyCards,
  },
  params(ctx): Json {
    // 默认选最稳妥的已解锁卡包；玩家可在界面一键切换任意内置或自定义卡包。
    if (ctx.cleared('10-1')) return { kind: 'builtin', packId: 'poetry' };
    return { kind: 'builtin', packId: 'en-g12' };
  },
  coins: {
    perRun: (result) => (result.passed ? 6 + Math.min(6, Math.floor(result.score / 50)) : 0),
    dailyFullCap: 3,
  },
  uploadParams: (params, ctx) => {
    if (!isObject(params) || params.kind !== 'custom') return true;
    return (
      typeof params.packId === 'string' &&
      typeof params.ver === 'number' &&
      isValidPackJson(ctx.familyItem(params.packId, params.ver)?.json)
    );
  },
  ranked: true,
  rankEvidence: (evidence) => isObject(evidence.params) && evidence.params.kind === 'builtin',
  harborPriority: (ctx) => (ctx.cleared('3-6') ? 20 : 0),
  familyItems: {
    pack: {
      access: 'parent',
      maxItems: 24,
      maxBytes: 8192,
      validate: (json) => isValidPackJson(json),
    },
  },
  collections: {
    card: {
      label: (id) => CARD_BADGE_LABELS[id] ?? `知识卡·${id}`,
      earn: cardBadges,
      accepts: (id) => Object.hasOwn(CARD_BADGE_LABELS, id),
    },
  },
};

export { BUILTIN_PACKS, cardsActivity as activity };
