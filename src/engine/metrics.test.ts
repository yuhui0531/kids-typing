import { describe, expect, it } from 'vitest';
import {
  accuracy,
  activeDays,
  errorKeys,
  imeCpm,
  isEffective,
  isSample,
  leaderboard,
  practiceTotals,
  unitCleared,
  wpm,
  type RecLite,
} from './metrics';
import { dayStart, monthStart, nextMonthStart, parseYmd, weekStart, weekday, ymd } from './time';

const H = 3600000;
// 2026-11-29 是周日；上海 2026-11-29 23:30 = UTC 15:30
const sunLate = Date.UTC(2026, 10, 29, 15, 30);
const monEarly = Date.UTC(2026, 10, 29, 16, 30); // 上海 11-30 周一 00:30

describe('time (UTC+8)', () => {
  it('上海周日到周一跨周', () => {
    expect(weekday(sunLate)).toBe(6);
    expect(weekday(monEarly)).toBe(0);
    expect(weekStart(monEarly)).toBe(Date.UTC(2026, 10, 29, 16));
    expect(weekStart(sunLate)).toBe(Date.UTC(2026, 10, 22, 16));
    expect(ymd(monEarly)).toBe('2026-11-30');
  });
  it('日和月边界，与设备时区无关', () => {
    expect(dayStart(sunLate)).toBe(Date.UTC(2026, 10, 28, 16));
    const endOfMonth = Date.UTC(2026, 10, 30, 15, 59); // 上海 11-30 23:59
    expect(monthStart(endOfMonth)).toBe(Date.UTC(2026, 9, 31, 16));
    expect(nextMonthStart(endOfMonth)).toBe(Date.UTC(2026, 10, 30, 16));
    expect(monthStart(endOfMonth + 2 * 60000)).toBe(Date.UTC(2026, 10, 30, 16));
  });
  it('parseYmd', () => {
    expect(parseYmd('2026-11-30')).toBe(Date.UTC(2026, 10, 29, 16));
    expect(parseYmd('2026-02-30')).toBeNull();
    expect(parseYmd('x')).toBeNull();
  });
});

const r = (o: Partial<RecLite>): RecLite => ({
  kind: 'lesson',
  refId: '1-1',
  startedAt: monEarly,
  durationMs: 60000,
  complete: true,
  targetChars: 100,
  firstTryCorrect: 90,
  extraErrors: 2,
  wpm: 20,
  cpm: 100,
  ...o,
});

describe('metrics 口径', () => {
  it('有效练习：30 秒门槛、引导课、游戏', () => {
    expect(isEffective(r({ complete: false, durationMs: 29999 }))).toBe(false);
    expect(isEffective(r({ complete: false, durationMs: 30000 }))).toBe(true);
    expect(isEffective(r({ refId: '0-2' }))).toBe(false);
    expect(isEffective(r({ kind: 'game', refId: 'rain:letters' }))).toBe(false);
    expect(isEffective(r({ kind: 'drill', refId: 'daily' }))).toBe(true);
    expect(isEffective(r({ targetChars: 0 }))).toBe(false);
    expect(isSample(r({ complete: false, durationMs: 40000 }))).toBe(false);
    expect(isSample(r({ suspicious: true }))).toBe(false);
  });
  it('准确率和速度按字符加权，速度排除中文课', () => {
    const xs = [
      r({ targetChars: 100, firstTryCorrect: 100, wpm: 10 }),
      r({ targetChars: 300, firstTryCorrect: 150, wpm: 30 }),
      r({ refId: '10-1', targetChars: 1000, firstTryCorrect: 0, wpm: 999 }),
    ];
    expect(accuracy(xs.slice(0, 2))).toBe(250 / 400);
    expect(wpm(xs)).toBe((10 * 100 + 30 * 300) / 400);
    expect(accuracy([])).toBeNull();
    expect(wpm([])).toBeNull();
  });
  it('错键数、次数时长、活跃日', () => {
    expect(errorKeys(r({}))).toBe(12);
    expect(errorKeys(r({ complete: false }))).toBe(0);
    expect(practiceTotals([r({}), r({ kind: 'game', refId: 'rain:x' })])).toEqual({
      count: 1,
      ms: 60000,
    });
    expect(activeDays([r({ startedAt: sunLate }), r({ startedAt: monEarly })]).size).toBe(2);
  });
  it('同一中文课的历史英文加练与新错词加练按各自单位汇总', () => {
    const legacy = r({ kind: 'drill', refId: '10-1', wpm: 31, cpm: 155 });
    const chinese = r({ kind: 'drill', refId: 'ime:10-1', wpm: 6, cpm: 30 });
    expect(wpm([legacy, chinese])).toBe(31);
    expect(imeCpm([legacy, chinese])).toBe(30);
    expect(practiceTotals([legacy, chinese]).count).toBe(2);
  });
  it('单元达标不含待回炉', () => {
    const lessons = [
      { id: '1-1', unit: 1, kind: 'lesson' as const },
      { id: '1-7', unit: 1, kind: 'quiz' as const },
    ];
    const p = (stars: number, provisional = false, firstPassedAt?: number) => ({
      stars,
      bestAccuracy: 0,
      bestWpm: 0,
      attempts: 1,
      failStreak: 0,
      provisional,
      ...(firstPassedAt !== undefined && { firstPassedAt }),
    });
    expect(unitCleared(1, lessons, { '1-1': p(1, false, 100) })).toBe(true);
    expect(unitCleared(1, lessons, { '1-1': p(1, false, 100) }, 100)).toBe(false);
    expect(unitCleared(1, lessons, { '1-1': p(0, true) })).toBe(false);
    expect(unitCleared(0, [{ id: '0-1', unit: 0, kind: 'guide' }], {})).toBe(false);
  });
});

describe('leaderboard', () => {
  const members = [
    { id: 'a', avatar: 'a', inBoard: true },
    { id: 'b', avatar: 'b', inBoard: true },
    { id: 'c', avatar: 'c', inBoard: true },
    { id: 'd', avatar: 'd', inBoard: false },
  ];
  const rec = (memberId: string, o: Partial<RecLite> = {}) => ({ memberId, ...r(o) });
  it('门槛、并列、参与开关、可疑、跨周', () => {
    const recs = [
      ...[1, 2, 3].map(() => rec('a', { wpm: 20.2 })),
      ...[1, 2, 3].map(() => rec('b', { wpm: 19.6 })),
      rec('b', { suspicious: true, wpm: 300 }),
      rec('c'),
      rec('c', { startedAt: sunLate }), // 上周
      ...[1, 2, 3].map(() => rec('d')),
    ];
    const b = leaderboard(members, recs, monEarly + 5 * H);
    expect(b.speed.map((x) => [x.memberId, x.rank])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', null],
    ]);
    expect(b.speed.find((x) => x.memberId === 'c')!.need).toBe(2);
    expect(b.accuracy[0]!.value).toBeCloseTo(0.9);
    expect(b.speed.find((x) => x.memberId === 'b')!.count).toBe(4);
  });
  it('字符数不够也不上榜', () => {
    const recs = [1, 2, 3].map(() => rec('a', { targetChars: 50, firstTryCorrect: 50 }));
    const row = leaderboard(members, recs, monEarly).accuracy[0]!;
    expect(row.value).toBeNull();
    expect(row.need).toBe(3);
  });
  it('勤奋榜不设门槛，并统计每天节数、时长、打对字数', () => {
    const recs = [rec('a'), rec('a'), rec('c')];
    const b = leaderboard(members, recs, monEarly);
    expect(b.effort.map((x) => [x.memberId, x.rank, x.value])).toEqual([
      ['a', 1, 2],
      ['c', 2, 1],
      ['b', null, null],
    ]);
    const a = b.effort[0]!;
    expect(a.days![0]).toBe(2);
    expect(a.chars).toBe(recs[0]!.firstTryCorrect * 2);
    expect(a.minutes).toBe(Math.round((recs[0]!.durationMs * 2) / 60000));
  });
});
