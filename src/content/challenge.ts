// 弱键挑战的前后端共用出题器。by AI.Coding
import { weakKeys, type KeyStat } from '../engine/adaptive';
import type { Hand } from '../engine/fingers';
import { balanceParts, handCounts, handOf, inHandRange, leftTarget } from '../engine/hand-balance';
import { isCleared, isUnlocked, type LessonProgress } from '../engine/progress';
import { CHALLENGE_UNIT, LESSONS, materialFor, seeded } from './lessons';
import { PY_V } from './words';

export const CHALLENGE_MIN_WEAK_KEYS = 6;
export const CHALLENGE_MAX_WEAK_KEYS = 8;
const MIN_CHARS = 60;
const MAX_CHARS = 80;
const WEAK_HITS = 3;
const BASE = LESSONS.findLastIndex((lesson) => lesson.unit === CHALLENGE_UNIT);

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
function vocabulary(learned: readonly string[], weak: readonly string[]): string[] {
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
  const upper = weak.some((key) => /^[A-Z]$/.test(key))
    ? words.flatMap((word) => [word.toUpperCase(), word[0]!.toUpperCase() + word.slice(1)])
    : [];
  return [...new Set([...words, ...upper, ...marked, ...numbers])].filter((word) =>
    [...word].every((key) => allowed.has(key)),
  );
}

/** 种子、弱键和弱手足以重放。填充词只用最早能练齐这批弱键的课程键。 */
export function challengeText(seed: number, weak: readonly string[], weakHand?: Hand): string {
  const source = LESSONS.find(
    (lesson, i) => i >= BASE && weak.every((key) => lesson.learned.includes(key)),
  );
  if (!source) throw new RangeError('无法出题：弱键超出课程词表');
  const rng = seeded(seed);
  const target = leftTarget(weakHand);
  const pool = vocabulary(source.learned, weak);
  const focus = pool.flatMap((word) => {
    const hits = weak.flatMap((key, i) => {
      const n = word.split(key).length - 1;
      return n ? [{ i, n }] : [];
    });
    if (!hits.length) return [];
    const { L, R } = handCounts(word);
    return [{ word, hits, bias: L - target * (L + R) }];
  });
  const required = Object.fromEntries(weak.map((key) => [key, WEAK_HITS]));
  for (let attempt = 0; attempt < 12; attempt++) {
    const words: string[] = [];
    const remaining = weak.map(() => WEAK_HITS);
    let length = -1;
    let bias = 0;
    while (remaining.some((n) => n > 0)) {
      let best: (typeof focus)[number] | undefined;
      let cost = Infinity;
      for (const item of focus) {
        if (length + item.word.length + 1 > MAX_CHARS) continue;
        const useful = item.hits.reduce((sum, { i, n }) => sum + Math.min(remaining[i]!, n), 0);
        if (!useful) continue;
        // 尽量一词覆盖多个目标键，为两手配平留足字数。
        const nextCost =
          (item.word.length + 1) / useful +
          (attempt < 4 ? 0.2 : attempt < 8 ? 0.45 : 0.75) * Math.abs(bias + item.bias) +
          rng() * (attempt < 8 ? 1.2 : 0.5);
        if (nextCost < cost) {
          best = item;
          cost = nextCost;
        }
      }
      if (!best) break;
      words.push(best.word);
      length += best.word.length + 1;
      bias += best.bias;
      for (const { i, n } of best.hits) remaining[i] = Math.max(0, remaining[i]! - n);
    }
    if (remaining.some((n) => n > 0)) continue;
    while (length < MIN_CHARS) {
      const word = pool[Math.floor(rng() * pool.length)]!;
      words.push(word);
      length += word.length + 1;
    }
    const adjusted = balanceParts(words, pool, {
      weakHand,
      minLength: MIN_CHARS,
      maxLength: MAX_CHARS,
      required,
    });
    const { L, R } = handCounts(adjusted.join(' '));
    if (!inHandRange(L / (L + R), target)) continue;
    // 打散分配过程中的弱键块，整词一起移动。
    for (let i = adjusted.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [adjusted[i], adjusted[j]] = [adjusted[j]!, adjusted[i]!];
    }
    return adjusted.join(' ');
  }
  throw new RangeError('无法在挑战字数内练齐弱键');
}
