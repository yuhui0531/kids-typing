// 课后提醒、家长优先和手指加练的共用规则。by AI.Coding
import { expect, it } from 'vitest';
import { earnedBadges, type BadgeSession } from './badges';
import { buildFingerDrill, fingeringTip, fingeringWeek, suggestedFinger } from './fingering';
import { dayStart } from '../engine/time';
import type { Posture } from '../engine/posture';

const now = Date.UTC(2026, 10, 30, 3);
const practice = (i: number, flag: Posture['flag'], slowFinger?: Posture['slowFinger']) => ({
  complete: true,
  startedAt: now + i * 60000,
  posture: {
    v: 1,
    flag,
    slowFinger,
    pairs: 40,
    altRatio: 1.1,
    distRatio: 1.4,
    rollover: 0,
    wordStartRatio: 1.6,
    shiftWrongSide: 1,
  } satisfies Posture,
});

it('最近三条有结论的完整记录一致才提醒，家长周报照常统计', () => {
  const history = [
    practice(0, 'ok'),
    practice(1, 'hunt'),
    practice(2, 'unknown'),
    practice(3, 'hunt'),
    practice(4, 'hunt'),
    { ...practice(5, 'peek'), complete: false },
  ];
  expect(fingeringTip(history)).toBe('hunt');
  expect(fingeringTip([...history, practice(6, 'ok')])).toBeUndefined();
  expect(fingeringTip([practice(0, 'peek'), practice(1, 'peek'), practice(2, 'peek')])).toBe(
    'peek',
  );
  expect(
    fingeringWeek([{ ...practice(0, 'peek'), startedAt: dayStart(now) - 1 }, ...history], now),
  ).toMatchObject({ hunt: 3, peek: 0, ok: 1, shiftWrongSide: 5 });
});

it('家长看到的漏用手指优先，其次是最近五局中至少三局偏慢的已学手指', () => {
  const history = Array.from({ length: 6 }, (_, i) =>
    practice(i, 'ok', i < 4 ? 'R:ring' : undefined),
  );
  expect(suggestedFinger(history, [...'frjl'])).toBe('R:ring');
  expect(suggestedFinger([...history, practice(6, 'ok')], [...'frjl'])).toBeUndefined();
  expect(suggestedFinger(history, [...'frjl'], ['R:ring', 'R:index'])).toBe('L:index');
  expect(suggestedFinger(history, [...'frj'], ['L:index', 'R:index'])).toBeUndefined();
});

it('加练只使用已学键，且主要练目标手指；拇指练短词间空格', () => {
  const learned = [...'abcdefghijklmnopqrstuvwxyz '];
  const { text, weak } = buildFingerDrill('R:ring', learned, {}, []);
  const letters = text.replaceAll(' ', '');
  expect([...letters].every((key) => learned.includes(key))).toBe(true);
  expect(letters.replace(/[^ol]/g, '').length).toBeGreaterThanOrEqual(letters.length / 2);
  expect(weak).toEqual(['l', 'o']);
  const thumb = buildFingerDrill('R:thumb', [...'fj '], {}, []);
  expect(thumb.text).toMatch(/^[fj](?: [fj])+$/);
  expect(thumb.weak).toEqual([' ']);
});

it('十指小骑士要求连续三局且每局文本覆盖至少四指', () => {
  const run = (i: number, flag: Posture['flag'], keys: string): BadgeSession => ({
    ...practice(i, flag),
    kind: 'lesson',
    refId: '2-1',
    durationMs: 60000,
    maxCombo: 40,
    targetChars: 60,
    wpm: 12,
    perKey: Object.fromEntries([...keys].map((key) => [key, { n: 1 }])),
  });
  const runs = [
    run(0, 'ok', 'asjk'),
    run(1, 'ok', 'aj'),
    run(2, 'ok', 'asjk'),
    run(3, 'ok', 'asjk'),
  ];
  const ids = (sessions: readonly BadgeSession[]) =>
    earnedBadges({ sessions, progress: {}, games: {} }).map((badge) => badge.id);
  expect(ids(runs)).not.toContain('ten-finger-knight');
  expect(ids([...runs, run(4, 'peek', 'asjk')])).not.toContain('ten-finger-knight');
  expect(ids([...runs, run(4, 'ok', 'asjk')])).toContain('ten-finger-knight');
});
