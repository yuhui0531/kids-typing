import { describe, expect, it } from 'vitest';
import { legacyChallengeText, LESSONS, pickBounty, seeded, wordRanges } from './lessons';
import { handCounts, handOf } from '../engine/hand-balance';
import { DAY, ymd } from '../engine/time';

describe('赏金词', () => {
  it('同一种子返回相同的 3–5 个完整词，优先新键和弱键', () => {
    const lesson = LESSONS.find((l) => l.id === '2-1')!;
    const weakKeys = ['a'];
    const text = 'jj  fee!\tka\nai jj ff kk ll sj ss jj';
    const ranges = pickBounty(text, lesson, 36, weakKeys);
    expect(ranges).toEqual(pickBounty(text, lesson, 36, weakKeys));
    expect(ranges).toHaveLength(new Set(ranges.map(String)).size);
    expect(ranges.length).toBeGreaterThanOrEqual(3);
    expect(ranges.length).toBeLessThanOrEqual(5);
    expect(ranges.every((r) => wordRanges(text).some(([a, b]) => r[0] === a && r[1] === b))).toBe(
      true,
    );
    expect(ranges.map(([a, b]) => text.slice(a, b))).toEqual(
      expect.arrayContaining(['fee!', 'ka', 'ai']),
    );
  });

  it('引导、小考、中文课及不足三个词不给赏金', () => {
    for (const id of ['0-1', '1-7', '10-2']) {
      expect(
        pickBounty(
          'aa bb cc dd ee',
          LESSONS.find((l) => l.id === id)!,
          1,
          [],
        ),
      ).toEqual([]);
    }
    expect(
      pickBounty(
        'aa  bb',
        LESSONS.find((l) => l.id === '1-1')!,
        1,
        [],
      ),
    ).toEqual([]);
  });

  it('实际普通课出题都能挑足赏金词', () => {
    for (const l of LESSONS.filter((l) => l.kind === 'lesson' && !l.ime)) {
      expect(
        pickBounty(l.gen?.(seeded(17)).text ?? l.text, l, 17, []).length,
        l.id,
      ).toBeGreaterThanOrEqual(3);
    }
  });
});

/** 统计目标字符的物理主键，排除空格和没有物理键映射的字符。 */
function leftShare(text: string) {
  const { L, R } = handCounts(text);
  return L / (L + R);
}

const handLessons = LESSONS.filter((lesson) => {
  const hands = new Set(lesson.learned.map(handOf));
  return lesson.gen && !lesson.ime && hands.has('L') && hands.has('R');
});

it.each(handLessons)('$id 两手都已学键，20 个种子均在 45%–55%', (lesson) => {
  for (let seed = 1; seed <= 20; seed++) {
    const text = lesson.gen!(seeded(seed)).text;
    const share = leftShare(text);
    expect(share, String(seed)).toBeGreaterThanOrEqual(0.45);
    expect(share, String(seed)).toBeLessThanOrEqual(0.55);
    expect(lesson.gen!(seeded(seed)).text).toBe(text);
    if (lesson.newKeys.length) expect(lesson.gen!(seeded(seed), 'R').text).toBe(text);
  }
});

it.each(handLessons.filter((lesson) => lesson.review))(
  '$id 复习出题对两侧弱手都落在 55%–65%',
  (lesson) => {
    for (let seed = 1; seed <= 20; seed++) {
      const left = leftShare(lesson.gen!(seeded(seed), 'L').text);
      const right = 1 - leftShare(lesson.gen!(seeded(seed), 'R').text);
      for (const share of [left, right]) {
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
      }
    }
  },
);

it('旧挑战按原日期种子逐字兼容，连续 60 天取完整词并且只用 U0–U2 的已学键', () => {
  const available = new Set(LESSONS.filter((l) => l.unit <= 2).flatMap((l) => l.learned));
  expect(legacyChallengeText('2026-12-04')).toBe(
    'hua hua qi uju see guo yjy yi qi dao wfw lit gui iji a yi gei pjp eat kuo efe he',
  );
  expect(legacyChallengeText('2026-11-30')).toBe(
    'hua hua kao tft lit gei yjy lao lao kou uju wet liao qfq shui jiao tie rfr his',
  );
  for (let day = 0; day < 60; day++) {
    const date = ymd(Date.UTC(2026, 11, 1) + day * DAY);
    const text = legacyChallengeText(date);
    expect(text.length, date).toBeGreaterThanOrEqual(60);
    expect(text.length, date).toBeLessThanOrEqual(80);
    expect(text).toBe(text.trim());
    expect([...text].every((c) => available.has(c))).toBe(true);
  }
});

it('中文各课的字数上限可由真实出题达到，词表包含素材里的标点', () => {
  const lessons = LESSONS.filter((l) => l.imeRules);
  expect(lessons.map((l) => l.imeRules!.maxChars)).toEqual([12, 16, 21, 25, 37, 33]);
  for (const lesson of lessons) {
    const { words, maxChars } = lesson.imeRules!;
    let longest = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const generated = lesson.gen!(seeded(seed));
      expect(generated.ime!.every((w) => words.has(w.hanzi))).toBe(true);
      longest = Math.max(longest, generated.text.length);
    }
    expect(longest, lesson.id).toBe(maxChars);
  }
  expect(lessons[3]!.imeRules!.words.has('。')).toBe(true);
});
