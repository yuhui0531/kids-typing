import { describe, expect, it } from 'vitest';
import { LESSONS, materialFor, seeded } from '../content/lessons';
import { applyObservations, buildDrill, updateKeyStat, weakKeys, type KeyStat } from './adaptive';
import { handCounts } from './hand-balance';
import { hintLevel, shouldHighlight } from './mastery';

const obs = (key: string, err: boolean, ms = 500) => ({
  key,
  err,
  ms,
  confusions: err ? ['x'] : [],
});
const stat = (emaErr: number, n = 100, emaMs = 500): KeyStat => ({
  emaErr,
  emaMs,
  n,
  confusions: {},
  updatedAt: 0,
});

describe('adaptive', () => {
  it('EMA：样本少时是累计平均，之后按约 200 次窗口衰减', () => {
    let s = updateKeyStat(undefined, obs('f', true), 1);
    expect(s.emaErr).toBe(1);
    s = updateKeyStat(s, obs('f', false), 2);
    expect(s.emaErr).toBe(0.5);
    expect(s.confusions).toEqual({ x: 1 });
    for (let i = 0; i < 1000; i++) s = updateKeyStat(s, obs('f', false), 3);
    expect(s.emaErr).toBeLessThan(0.001);
    const before = s.emaErr;
    s = updateKeyStat(s, obs('f', true), 4);
    expect(s.emaErr - before).toBeCloseTo(2 / 201, 5);
  });

  it('不修改原对象', () => {
    const stats = { f: stat(0.5) };
    const out = applyObservations(stats, [obs('f', false)], 1);
    expect(stats.f.emaErr).toBe(0.5);
    expect(out.f!.emaErr).toBeLessThan(0.5);
  });

  it('离屏等待只给逐键耗时 EMA 输入 10 秒，仍累计该次错键', () => {
    const long = obs('f', true, 3600000);
    expect(updateKeyStat(undefined, long, 1)).toMatchObject({ emaMs: 10000, n: 1 });
    const next = updateKeyStat(stat(0, 200, 400), long, 2);
    expect(next.emaMs).toBeCloseTo(400 + (2 / 201) * (10000 - 400));
    expect(next).toMatchObject({ n: 201, confusions: { x: 1 } });
    expect(long.ms).toBe(3600000);
  });

  it('弱键只从已学过的键里选', () => {
    const stats = { f: stat(0.3), g: stat(0.5), q: stat(0.9), j: stat(0) };
    expect(weakKeys(stats, ['f', 'g', 'j'])).toEqual(['g', 'f']);
  });

  it('加练只用已学键，且包含弱键', () => {
    const stats = { g: stat(0.5) };
    const learned = [...'asdfghjkl'];
    const pool = ['ga', 'ha', 'gal', 'gas', 'qi', 'fa'];
    const { text, weak } = buildDrill(stats, learned, pool, 40, () => 0.5);
    expect(weak).toEqual(['g']);
    expect(text.length).toBeGreaterThanOrEqual(39);
    for (const w of text.split(' ')) {
      expect([...w].every((c) => learned.includes(c))).toBe(true);
      expect(w).toContain('g');
    }
  });

  it('素材不够时降级为弱键往返练习', () => {
    const { text } = buildDrill({ g: stat(0.5), k: stat(0.4) }, ['g', 'k', 'f', 'j'], [], 10);
    expect(text).toBe('gfg kjk gfg');
  });

  it('弱手加练保留错键和已学键，两侧都能倾斜到六成', () => {
    const learned = [...'asdfghjkl '];
    for (const weakHand of ['L', 'R'] as const) {
      const { text, weak } = buildDrill({ g: stat(0.4) }, learned, [], 90, () => 0.5, { weakHand });
      const counts = handCounts(text);
      expect(weak).toEqual(['g']);
      expect(text).toContain('g');
      expect([...text].every((key) => learned.includes(key))).toBe(true);
      expect(counts[weakHand] / (counts.L + counts.R)).toBeCloseTo(0.6, 1);
    }
  });

  it.each([
    { lessonId: '1-7', keys: 'as', weakHand: 'R' as const },
    { lessonId: '6-3', keys: ':-', weakHand: 'L' as const },
  ])('$lessonId 弱手加练保留配比，避免连续重复和孤立键', ({ lessonId, keys, weakHand }) => {
    const { learned } = LESSONS.find((lesson) => lesson.id === lessonId)!;
    const stats = Object.fromEntries([...keys].map((key) => [key, stat(0.5)]));
    const { text } = buildDrill(stats, learned, materialFor(learned), 90, seeded(1), { weakHand });
    const words = text.split(' ');
    expect(words.every((word) => word.length >= 2)).toBe(true);
    expect(text).not.toMatch(/(?:^| )(\S+)(?: \1){3}(?: |$)/);
    for (const key of keys) expect(text).toContain(key);
    const hand = handCounts(text);
    expect(Math.abs(hand[weakHand] / (hand.L + hand.R) - 0.6)).toBeLessThanOrEqual(0.05);
  });

  it('没有弱键时不出题', () => {
    expect(buildDrill({}, ['f'], ['ff'], 10).text).toBe('');
  });
});

describe('mastery', () => {
  it('三档提示', () => {
    expect(hintLevel(undefined)).toBe('strong');
    expect(hintLevel(stat(0, 5))).toBe('strong');
    expect(hintLevel(stat(0.3, 100))).toBe('strong');
    expect(hintLevel(stat(0.1, 30, 700))).toBe('medium');
    expect(hintLevel(stat(0.1, 30, 900))).toBe('strong'); // 还要 0.9 秒才找到键：继续马上提示
    expect(hintLevel(stat(0.02, 60, 400))).toBe('weak');
  });

  it('何时高亮', () => {
    expect(shouldHighlight('strong', 0, 0)).toBe(true);
    expect(shouldHighlight('medium', 799, 0)).toBe(false);
    expect(shouldHighlight('medium', 800, 0)).toBe(true);
    expect(shouldHighlight('weak', 99999, 1)).toBe(false);
    expect(shouldHighlight('weak', 0, 2)).toBe(true);
  });
});
