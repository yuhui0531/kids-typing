import { describe, expect, it } from 'vitest';
import { challengeText, LESSONS, pickBounty, seeded, wordRanges } from './lessons';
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

describe('每日挑战', () => {
  it('连续 60 天都取完整词，长度 60–80，首尾无空格，只用已学键', () => {
    const available = new Set(LESSONS.filter((l) => l.unit <= 2).flatMap((l) => l.learned));
    const lesson = LESSONS.find((l) => l.id === '2-6')!;
    const first = challengeText('2026-12-04');
    expect(first).toBe(challengeText('2026-12-04'));
    expect(first).not.toBe(challengeText('2026-12-05'));
    for (let day = 0; day < 60; day++) {
      const date = ymd(Date.UTC(2026, 11, 1) + day * DAY);
      const text = challengeText(date);
      const source = lesson.gen!(seeded(Number(date.replaceAll('-', '')))).text;
      expect(text.length, date).toBeGreaterThanOrEqual(60);
      expect(text.length, date).toBeLessThanOrEqual(80);
      expect(text).toBe(text.trim());
      expect(source.startsWith(text + ' ')).toBe(true);
      expect(text.length + 1 + source.slice(text.length + 1).split(' ')[0]!.length).toBeGreaterThan(
        80,
      );
      expect([...text].every((c) => available.has(c))).toBe(true);
    }
  });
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
