// 弱键挑战的前后端共用出题器。by AI.Coding
import { weakKeys, type KeyStat } from '../engine/adaptive';
import type { Hand } from '../engine/fingers';
import {
  balanceParts,
  handCounts,
  handOf,
  inHandRange,
  indexBalancePool,
  leftTarget,
  partCounts,
  partHits,
} from '../engine/hand-balance';
import { isCleared, isUnlocked, type LessonProgress } from '../engine/progress';
import { CHALLENGE_UNIT, LESSONS, materialFor, seeded, type Lesson, type Rng } from './lessons';
import { PY_V } from './words';

export const CHALLENGE_MIN_WEAK_KEYS = 6;
export const CHALLENGE_MAX_WEAK_KEYS = 8;
export const CHALLENGE_MIN_CHARS = 60;
export const CHALLENGE_MAX_CHARS = 80;
const WEAK_HITS = 3;
const ATTEMPTS = 12;
const MAX_FILL_WORDS = CHALLENGE_MIN_CHARS;
const BASE = LESSONS.findLastIndex((lesson) => lesson.unit === CHALLENGE_UNIT);
const vocabularies = new Map<string, ReturnType<typeof partCounts>[]>();

type Progress = Readonly<Record<string, LessonProgress | undefined>>;

/** 已学键按课程引入顺序排列，重放时允许使用成员当前已解锁的键。 */
export function challengeKeys(progress: Progress, unlocked = false): string[] {
  const lesson = LESSONS.findLast((l) =>
    unlocked ? isUnlocked(l.id, LESSONS, progress) : isCleared(progress[l.id]),
  );
  return lesson?.learned.filter((key) => handOf(key)) ?? [];
}

/** 开局快照随练习记录保存，同一局暂停或同步时继续使用。 */
export interface ChallengeSnapshot {
  challengeSeed: number;
  challengeWeak: readonly string[];
  challengeWeakHand?: Hand;
}

/** 样本足够时按熟悉程度选，刚起步时优先练最近学到的键。 */
export function selectChallengeWeak(
  stats: Readonly<Record<string, KeyStat>>,
  learned: readonly string[],
): string[] {
  if (learned.filter((key) => (stats[key]?.n ?? 0) >= 10).length < CHALLENGE_MIN_WEAK_KEYS)
    return learned.slice(-CHALLENGE_MAX_WEAK_KEYS).reverse();
  return weakKeys(stats, learned, CHALLENGE_MAX_WEAK_KEYS, 'familiarity');
}

/** 字词可带学过的标点，数字也作为整词保留。 */
function vocabulary(source: Lesson, hasUpper: boolean) {
  const cacheKey = source.id + (hasUpper ? ':upper' : '');
  const cached = vocabularies.get(cacheKey);
  if (cached) return cached;
  const { learned } = source;
  const allowed = new Set(learned);
  const words = [
    ...[...materialFor(learned), ...PY_V].flatMap((word) => word.split(' ')),
    'hi',
    'no',
    'oh',
    'ill',
    'lull',
    'hill',
    'look',
    'minimum',
    'street',
    'trees',
    'million',
    'onion',
    'hull',
    'pill',
    'stressed',
    'drafts',
    'secrets',
  ];
  const marks = ['a', 'i', 'o', 'hi', 'no', '4', '7'];
  const marked = marks.flatMap((word) => [
    ...[',', '.', ';', '?', '!', ':'].map((mark) => word + mark),
    "'" + word + "'",
    '"' + word + '"',
    word + '/' + word,
    word + '-' + word,
  ]);
  const digits = learned.filter((key) => /^\d$/.test(key));
  const numbers = digits.flatMap((digit) => [
    digit,
    digit.repeat(3),
    ...digits.map((n) => digit + n),
  ]);
  const upper = hasUpper
    ? words
        .filter(Boolean)
        .flatMap((word) => [word.toUpperCase(), word[0]!.toUpperCase() + word.slice(1)])
    : [];
  const pool = [...new Set([...words, ...upper, ...marked, ...numbers])]
    .filter((word) => word.length > 0 && [...word].every((key) => allowed.has(key)))
    .map(partCounts);
  vocabularies.set(cacheKey, pool);
  return pool;
}

/** 打散分配过程中的弱键块，整词一起移动。 */
function shuffledText(parts: string[], rng: Rng): string {
  for (let i = parts.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [parts[i], parts[j]] = [parts[j]!, parts[i]!];
  }
  return parts.join(' ');
}

/** 20 组三键共 79 字。每手至少分到 8 组，足够覆盖全部弱键。 */
function fallbackText(
  weak: readonly string[],
  pool: readonly ReturnType<typeof partCounts>[],
  target: number,
  rng: Rng,
): string {
  const words = weak.map((key) => key.repeat(WEAK_HITS));
  const leftGroups = Math.round(20 * target);
  let leftMissing = leftGroups - weak.filter((key) => handOf(key) === 'L').length;
  const left = pool.filter((part) => part.total === 3 && part.len === 4 && part.left === 3);
  const right = pool.filter((part) => part.total === 3 && part.len === 4 && part.left === 0);
  for (let i = words.length; i < 20; i++) {
    const useLeft = leftMissing-- > 0;
    const fillers = useLeft ? left : right;
    words.push(fillers[Math.floor(rng() * fillers.length)]?.text ?? (useLeft ? 'fff' : 'jjj'));
  }
  return shuffledText(words, rng);
}

/** 种子、弱键和弱手足以重放。填充词只用最早能练齐这批弱键的课程键。 */
export function challengeText(seed: number, weak: readonly string[], weakHand?: Hand): string {
  const source = LESSONS.find(
    (lesson, i) => i >= BASE && weak.every((key) => lesson.learned.includes(key)),
  );
  if (!source) throw new RangeError('无法出题：弱键超出课程词表');
  const rng = seeded(seed);
  const target = leftTarget(weakHand);
  const pool = vocabulary(
    source,
    weak.some((key) => /^[A-Z]$/.test(key)),
  );
  const required = Object.fromEntries(weak.map((key) => [key, WEAK_HITS]));
  const keys = Object.keys(required);
  const counted = pool.map((part) => partHits(part, keys));
  const focus = counted.flatMap((part) => {
    const hits = part.hits.flatMap((n, i) => (n ? [{ i, n }] : []));
    const mask = hits.reduce((bits, { i }) => bits | (1 << i), 0);
    return mask ? [{ part, hits, mask, bias: part.left - target * part.total }] : [];
  });
  // 空素材代表移除一个词，沿用旧算法放在候选末尾。
  const balancePool = indexBalancePool([...counted, partHits(partCounts(''), keys)]);
  const longest = pool.reduce((max, part) => Math.max(max, part.len), 0);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const words: string[] = [];
    const remaining = keys.map(() => WEAK_HITS);
    let missing = (1 << keys.length) - 1;
    let length = -1;
    let bias = 0;
    const biasWeight = attempt < 4 ? 0.2 : attempt < 8 ? 0.45 : 0.75;
    const noise = attempt < 8 ? 1.2 : 0.5;
    // 每次至少补齐一个缺少的击键，最多选 3 × 弱键数个词。
    for (let step = 0; step < keys.length * WEAK_HITS && missing; step++) {
      let best: (typeof focus)[number] | undefined;
      let cost = Infinity;
      for (const item of focus) {
        if (!(item.mask & missing) || length + item.part.len > CHALLENGE_MAX_CHARS) continue;
        let useful = 0;
        for (const { i, n } of item.hits) useful += Math.min(remaining[i]!, n);
        // 尽量一词覆盖多个目标键，为两手配平留足字数。
        const nextCost =
          item.part.len / useful + biasWeight * Math.abs(bias + item.bias) + rng() * noise;
        if (nextCost < cost) {
          best = item;
          cost = nextCost;
        }
      }
      if (!best) break;
      words.push(best.part.text);
      length += best.part.len;
      bias += best.bias;
      for (const { i, n } of best.hits) {
        remaining[i] = Math.max(0, remaining[i]! - n);
        if (remaining[i] === 0) missing &= ~(1 << i);
      }
    }
    if (missing) continue;
    for (let step = 0; step < MAX_FILL_WORDS && length < CHALLENGE_MIN_CHARS; step++) {
      const fits =
        length + longest <= CHALLENGE_MAX_CHARS
          ? pool
          : pool.filter((part) => length + part.len <= CHALLENGE_MAX_CHARS);
      const part = fits[Math.floor(rng() * fits.length)];
      if (!part) break;
      words.push(part.text);
      length += part.len;
    }
    if (length < CHALLENGE_MIN_CHARS || length > CHALLENGE_MAX_CHARS) continue;
    const adjusted = balanceParts(words, balancePool, {
      weakHand,
      minLength: CHALLENGE_MIN_CHARS,
      maxLength: CHALLENGE_MAX_CHARS,
      required,
    });
    const text = adjusted.join(' ');
    const { L, R } = handCounts(text);
    if (
      text.length >= CHALLENGE_MIN_CHARS &&
      text.length <= CHALLENGE_MAX_CHARS &&
      inHandRange(L / (L + R), target)
    ) {
      return shuffledText(adjusted, rng);
    }
  }
  return fallbackText(weak, pool, target, rng);
}
