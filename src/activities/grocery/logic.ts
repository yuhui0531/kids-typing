// 潮汐杂货铺：商品表 × 订单约束生成、连续服务涨口碑解锁新货架与按键重放校验。
import { seeded } from '../../content/lessons';
import {
  CUSTOMERS,
  GROCERY_ITEMS,
  QTY_WORDS,
  SHELVES,
  type CustomerDef,
  type GroceryItem,
  type ShelfTier,
} from '../../content/packs/grocery';
import type { Activity, ActivityContext, ActivityResult, Json } from '../types';

export const GROCERY_MS = 120_000;
export const GROCERY_ORDERS = 12;
const MAX_EVENTS = 480;
const MIN_GAP_MS = 35;
const VALID_KEY = /^[a-z0-9 ]$/;
const NON_ZERO_DIGITS = '123456789';

export type GroceryLang = 'pinyin' | 'en';

export interface GroceryParams {
  lang: GroceryLang;
  digits: string;
}

export interface OrderLine {
  item: GroceryItem;
  qty: number;
  qtyToken: string;
  target: string;
}

export interface GroceryOrder {
  customer: CustomerDef;
  lines: OrderLine[];
}

export interface GroceryTask {
  lang: GroceryLang;
  usesDigits: boolean;
  /** ordersByTier[orderIndex][tier - 1]：按当时已解锁的最高货架档位确定性取单。 */
  ordersByTier: [GroceryOrder, GroceryOrder, GroceryOrder, GroceryOrder][];
}

/** 观测元组：[活跃毫秒, 按键字符] */
export type GroceryKeyEvent = [number, string];

export interface GroceryReplayState {
  orderIndex: number;
  lineIndex: number;
  charIndex: number;
  served: number;
  reputation: number;
  streak: number;
  maxStreak: number;
  unlockedTier: ShelfTier;
  orderWrong: number;
  totalWrong: number;
  chars: number;
  score: number;
  baggedCount: number;
  done: boolean;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** 口碑星数换算当前已解锁的最高货架档位。 */
export function tierForReputation(rep: number): ShelfTier {
  let tier: ShelfTier = 1;
  for (const shelf of SHELVES) {
    if (rep >= shelf.unlockRep) tier = shelf.tier;
  }
  return tier;
}

/** 按当前进度生成默认参数（9-1 之后默认英文，之前用拼音；已学 3 个及以上非零数字即用数字数量）。 */
export function groceryParamsFor(
  ctx: Pick<ActivityContext, 'cleared' | 'learnedKeys'>,
): GroceryParams {
  const learned = new Set(ctx.learnedKeys);
  const digits = [...NON_ZERO_DIGITS].filter((d) => learned.has(d)).join('');
  return {
    lang: ctx.cleared('9-1') ? 'en' : 'pinyin',
    digits: digits.length >= 3 ? digits : '',
  };
}

function makeOrder(
  rng: () => number,
  customer: CustomerDef,
  tier: ShelfTier,
  orderIdx: number,
  lang: GroceryLang,
  digitChoices: readonly number[],
): GroceryOrder {
  const available = GROCERY_ITEMS.filter((it) => it.tier <= tier);
  const topTier = GROCERY_ITEMS.filter((it) => it.tier === tier);
  // 前 2 单各 1 件快速上手，之后每单 1–2 件（高档货架更多 2 件组合）
  const lineCount = orderIdx < 2 ? 1 : orderIdx % 3 === 2 && tier < 3 ? 1 : 2;
  const picked: GroceryItem[] = [];
  // 约束 1：优先带一件当前最高档货架的新品，让解锁新货架立刻有感
  const firstPool = tier > 1 && topTier.length ? topTier : available;
  picked.push(firstPool[Math.floor(rng() * firstPool.length)]!);
  while (picked.length < lineCount) {
    const rest = available.filter((it) => !picked.some((p) => p.id === it.id));
    if (!rest.length) break;
    picked.push(rest[Math.floor(rng() * rest.length)]!);
  }

  const lines: OrderLine[] = picked.map((item) => {
    let qty: number;
    let qtyToken: string;
    if (digitChoices.length >= 3) {
      qty = digitChoices[Math.floor(rng() * digitChoices.length)]!;
      qtyToken = String(qty);
    } else {
      qty = 1 + Math.floor(rng() * 5);
      qtyToken = QTY_WORDS[qty]![lang];
    }
    const nameToken = lang === 'en' ? item.en : item.pinyin;
    return {
      item,
      qty,
      qtyToken,
      target: `${nameToken} ${qtyToken}`,
    };
  });

  return { customer, lines };
}

/** 用确定性种子生成全部 12 槽 × 4 档货架的订单表。 */
export function buildGrocery(
  seed: number,
  params: unknown,
  ctx: ActivityContext,
): GroceryTask | null {
  if (!isObject(params)) return null;
  const { lang, digits } = params;
  if ((lang !== 'pinyin' && lang !== 'en') || typeof digits !== 'string') return null;
  if (lang === 'en' && !ctx.cleared('9-1')) return null;

  const learned = new Set(ctx.learnedKeys);
  const hasLower = [...'abcdefghijklmnopqrstuvwxyz'].every((c) => learned.has(c));
  if (!hasLower || !learned.has(' ')) return null;

  const uniqueDigits = [...new Set(digits)];
  if (
    (uniqueDigits.length !== 0 && uniqueDigits.length < 3) ||
    uniqueDigits.length > 9 ||
    !uniqueDigits.every((d) => NON_ZERO_DIGITS.includes(d) && learned.has(d))
  ) {
    return null;
  }
  const digitChoices = uniqueDigits.map(Number);

  const rng = seeded(seed);
  const ordersByTier: GroceryTask['ordersByTier'] = [];
  for (let i = 0; i < GROCERY_ORDERS; i++) {
    const customer = CUSTOMERS[(Math.floor(rng() * CUSTOMERS.length) + i) % CUSTOMERS.length]!;
    const t1 = makeOrder(rng, customer, 1, i, lang, digitChoices);
    const t2 = makeOrder(rng, customer, 2, i, lang, digitChoices);
    const t3 = makeOrder(rng, customer, 3, i, lang, digitChoices);
    const t4 = makeOrder(rng, customer, 4, i, lang, digitChoices);
    ordersByTier.push([t1, t2, t3, t4]);
  }

  return {
    lang,
    usesDigits: digitChoices.length >= 3,
    ordersByTier,
  };
}

/** 获取重放状态下当前正在服务的订单。 */
export function activeOrder(
  task: GroceryTask,
  state: GroceryReplayState,
): GroceryOrder | undefined {
  const slot = task.ordersByTier[state.orderIndex];
  return slot ? slot[state.unlockedTier - 1] : undefined;
}

/** 逐步重放按键，计算实时口碑、已解锁货架、装袋进度与得分。 */
export function replayGrocery(
  task: GroceryTask,
  evidence: unknown,
  elapsedMs: number,
  legacy = false,
): GroceryReplayState | null {
  if (!Array.isArray(evidence) || evidence.length > MAX_EVENTS || elapsedMs > GROCERY_MS) {
    return null;
  }
  let orderIndex = 0;
  let lineIndex = 0;
  let charIndex = 0;
  let served = 0;
  let reputation = 0;
  let streak = 0;
  let maxStreak = 0;
  let unlockedTier: ShelfTier = 1;
  let orderWrong = 0;
  let totalWrong = 0;
  let chars = 0;
  let score = 0;
  let baggedCount = 0;
  const gap = legacy ? MIN_GAP_MS : 0;
  let last = -gap;

  for (const ev of evidence) {
    if (!Array.isArray(ev) || ev.length !== 2) return null;
    const [at, key] = ev;
    if (
      !Number.isInteger(at) ||
      at < last + gap ||
      at > elapsedMs ||
      typeof key !== 'string' ||
      !VALID_KEY.test(key) ||
      orderIndex >= GROCERY_ORDERS
    ) {
      return null;
    }
    last = at;
    const order = task.ordersByTier[orderIndex]![unlockedTier - 1]!;
    const line = order.lines[lineIndex]!;
    const expected = line.target[charIndex]!;
    if (key !== expected) {
      orderWrong++;
      totalWrong++;
      score = Math.max(0, score - 1);
      continue;
    }
    chars++;
    score += 4;
    charIndex++;
    if (charIndex === line.target.length) {
      baggedCount++;
      score += line.item.points;
      lineIndex++;
      charIndex = 0;
      if (lineIndex === order.lines.length) {
        served++;
        if (orderWrong <= 1) {
          streak++;
          if (streak > maxStreak) maxStreak = streak;
          reputation++;
          unlockedTier = tierForReputation(reputation);
          score += 20 + Math.min(30, streak * 6);
        } else {
          streak = 0;
          score += 12;
        }
        orderIndex++;
        lineIndex = 0;
        orderWrong = 0;
      }
    }
  }

  return {
    orderIndex,
    lineIndex,
    charIndex,
    served,
    reputation,
    streak,
    maxStreak,
    unlockedTier,
    orderWrong,
    totalWrong,
    chars,
    score,
    baggedCount,
    done: orderIndex === GROCERY_ORDERS,
  };
}

/** 结算完整回合（服务完 12 单或时间到）。至少服务 3 位顾客即通过。 */
export function verifyGrocery(
  task: GroceryTask,
  evidence: unknown,
  elapsedMs: number,
  legacy = false,
): ActivityResult | null {
  const state = replayGrocery(task, evidence, elapsedMs, legacy);
  if (!state) return null;
  if (!state.done && elapsedMs < GROCERY_MS) return null;
  const passed = state.served >= 3;
  const timeBonus =
    state.done && passed ? Math.min(60, Math.floor((GROCERY_MS - elapsedMs) / 2000)) : 0;
  return {
    score: state.score + timeBonus,
    chars: state.chars,
    passed,
  };
}

export const groceryActivity: Activity<GroceryTask> = {
  id: 'grocery',
  version: 2,
  evidenceFields: { 1: { params: ['lang', 'digits'] }, 2: { params: ['lang', 'digits'] } },
  versions: {
    1: {
      build: buildGrocery,
      verify: (task, evidence, ms) => verifyGrocery(task, evidence, ms, true),
    },
  },
  uploadParams: (params, ctx) =>
    isObject(params) &&
    params.digits === groceryParamsFor(ctx).digits &&
    (params.lang === 'pinyin' || (params.lang === 'en' && ctx.cleared('9-1'))),
  title: '潮汐杂货铺',
  icon: '🧺',
  desc: '看顾客订单打品名和数量装袋，连胜涨口碑解锁新货架！',
  category: 'play',
  unlock: (ctx) => ctx.cleared('4-1'),
  unlockHint: '通关 4-1 后开放',
  scoring: 'replay',
  durationMs: GROCERY_MS,
  replay: {
    build: buildGrocery,
    verify: verifyGrocery,
  },
  params(ctx): Json {
    return groceryParamsFor(ctx) as unknown as Json;
  },
  coins: {
    perRun: (result) => (result.passed ? 6 + Math.min(6, Math.floor(result.score / 80)) : 0),
    dailyFullCap: 3,
  },
  ranked: true,
  harborPriority: (ctx) => (ctx.cleared('4-1') ? 16 : 0),
};

export { groceryActivity as activity };
