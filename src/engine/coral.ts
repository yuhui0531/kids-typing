// 修补珊瑚的六道短词题和判定。by AI.Coding
import { combos, materialFor, roundTrip, wordRanges, type Lesson } from '../content/lessons';
import type { ImeWord } from '../content/words';
import type { Hand } from './fingers';
import { balanceParts } from './hand-balance';
import type { KeyObservation, SessionSummary } from './session';

export const CORAL_QUESTIONS = 6;
export const CORAL_PASS = 4;

/** 先练本局错得最多的目标键，满分时复习本课重点键。 */
export function buildCoral(
  lesson: Lesson,
  observations: readonly KeyObservation[],
  ime?: readonly ImeWord[],
  weakHand?: Hand,
  previousKeys?: SessionSummary['perKey'],
): { text: string; weak: string[]; ime?: ImeWord[] } {
  if (lesson.ime) {
    // 优先选本局错过的汉字词，再用本局及本课的示例词补足。
    let start = 0;
    const missed: ImeWord[] = [];
    for (const word of ime ?? lesson.ime) {
      const end = start + word.hanzi.length;
      if (
        observations.slice(start, end).some((o) => o.err) ||
        (!observations.length && [...word.hanzi].some((key) => (previousKeys?.[key]?.err ?? 0) > 0))
      )
        missed.push(word);
      start = end;
    }
    const pool = [
      ...new Map(
        [...missed, ...(ime ?? []), ...lesson.ime]
          .filter((word) => word.pinyin)
          .map((word) => [word.hanzi, word] as const),
      ).values(),
    ];
    const words = Array.from({ length: CORAL_QUESTIONS }, (_, i) => pool[i % pool.length]!);
    return { text: words.map((word) => word.hanzi).join(' '), weak: [], ime: words };
  }

  const errors = new Map<string, number>();
  for (const o of observations)
    if (o.err && o.key !== ' ')
      errors.set(o.key, (errors.get(o.key) ?? 0) + Math.max(1, o.confusions.length));
  // 从地图重进时只留有完成课的逐键统计，沿用相同的弱键选题规则。
  if (!observations.length) {
    for (const [key, stats] of Object.entries(previousKeys ?? {})) {
      if (key !== ' ' && lesson.learned.includes(key) && stats.err > 0) errors.set(key, stats.err);
    }
  }
  const weak = [...errors]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([key]) => key);
  const focus = weak.length ? weak : lesson.newKeys.filter((key) => key !== ' ').slice(0, 2);
  if (!focus.length) focus.push('f', 'j');

  const seenWords = observations
    .map((o) => o.key)
    .join('')
    .split(' ');
  const words = [...new Set([...seenWords, ...materialFor(lesson.learned)])].filter(
    (word) => word.length >= 2 && word.length <= 6 && !/\s/.test(word),
  );
  const pools = focus.map((key) => {
    const pool = words.filter((word) => word.includes(key));
    if (pool.length >= CORAL_QUESTIONS) return pool;
    return [...new Set([...pool, roundTrip(key), ...combos([key], lesson.learned)])];
  });
  const questions = Array.from({ length: CORAL_QUESTIONS }, (_, i) => {
    const pool = pools[i % pools.length]!;
    return pool[Math.floor(i / pools.length) % pool.length]!;
  });
  if (!weakHand) return { text: questions.join(' '), weak };
  // 每个位置保留自己对应的错键，必要时用往返键组合配平。
  const originalLength = questions.join(' ').length;
  const adjusted = balanceParts(questions, [...pools.flat(), ...combos(focus, lesson.learned)], {
    weakHand,
    minLength: Math.min(CORAL_QUESTIONS * 3 - 1, originalLength),
    maxLength: Math.max(CORAL_QUESTIONS * 7 - 1, originalLength),
    fixedCount: true,
    partKeys: questions.map((_, i) => focus[i % focus.length]!),
  });
  return { text: adjusted.join(' '), weak };
}

/** 整题首次按对才得分，中文按上屏词尾分题，英文按空格分题。 */
export function coralCorrect(observations: readonly KeyObservation[], ime = false): number {
  if (ime) {
    let words = 0;
    let correct = 0;
    let missed = false;
    for (const o of observations) {
      missed ||= o.err;
      if (!o.wordEnd) continue;
      words++;
      if (!missed) correct++;
      missed = false;
    }
    return words === CORAL_QUESTIONS && observations.at(-1)?.wordEnd ? correct : 0;
  }
  const ranges = wordRanges(observations.map((o) => o.key).join(''));
  if (
    ranges.length !== CORAL_QUESTIONS ||
    ranges.some(([start, end]) => end - start < 2 || end - start > 6)
  )
    return 0;
  return ranges.filter(([start, end]) => observations.slice(start, end).every((o) => !o.err))
    .length;
}
