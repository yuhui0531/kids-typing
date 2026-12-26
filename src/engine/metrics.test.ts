import { describe, expect, it } from 'vitest';
import {
  accuracy,
  activeDays,
  errorKeys,
  imeCpm,
  inRange,
  isEffective,
  isSample,
  leaderboard,
  lessonBests,
  lessonBestsById,
  lessonBoard,
  lessonTopRuns,
  practiceTotals,
  unitCleared,
  wpm,
  type RecLite,
} from './metrics';
import { dayStart, monthStart, nextMonthStart, parseYmd, weekStart, weekday, ymd } from './time';
import { POSTCARD } from './postcard';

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

it('周榜候场只用完成样本，邮局和中文课各自说明没有 WPM 的原因', () => {
  const members = ['incomplete', 'mail', 'ime', 'both'].map((id) => ({ id, avatar: 'cat' }));
  const mail = r({ kind: 'drill', refId: POSTCARD });
  const ime = r({ refId: '10-1' });
  const runs = [
    ...Array.from({ length: 3 }, () => ({ ...r({ complete: false }), memberId: 'incomplete' })),
    ...Array.from({ length: 3 }, () => ({ ...mail, memberId: 'mail' })),
    ...Array.from({ length: 3 }, () => ({ ...ime, memberId: 'ime' })),
    ...[ime, ime, mail].map((run) => ({ ...run, memberId: 'both' })),
  ];
  const board = leaderboard(members, runs, monEarly);
  expect(board.speed).toMatchObject([
    { memberId: 'incomplete', sampleCount: 0, count: 3, need: 3, value: null },
    { memberId: 'mail', sampleCount: 3, speedSource: 'postcard', need: null, value: null },
    { memberId: 'ime', sampleCount: 3, speedSource: 'ime', need: null, value: null },
    { memberId: 'both', sampleCount: 3, speedSource: 'both', need: null, value: null },
  ]);
  expect(board.accuracy.find((row) => row.memberId === 'incomplete')).toMatchObject({
    sampleCount: 0,
    need: 3,
  });
});

it('短课上榜按目标字符累计，不能把估算的练习次数当成硬性要求', () => {
  const runs = Array.from({ length: 3 }, () => ({
    ...r({ refId: '10-2', targetChars: 16, firstTryCorrect: 13 }),
    memberId: 'child',
  }));
  const board = leaderboard([{ id: 'child', avatar: 'cat' }], runs, monEarly);
  expect(board.speed[0]).toMatchObject({
    sampleCount: 3,
    sampleChars: 48,
    chars: 39,
    need: 16,
    value: null,
  });
});

it('家庭挑战榜只排 UTC+8 当天每人最高过关分，珊瑚题不进入周榜', () => {
  const members = [
    { id: 'a', avatar: 'cat' },
    { id: 'b', avatar: 'bear' },
    { id: 'c', avatar: 'fox' },
  ];
  const drill = (memberId: string, o: Partial<RecLite>) => ({
    memberId,
    ...r({ kind: 'drill', refId: 'challenge', ...o }),
  });
  const rows = [
    drill('a', { score: 1200 }),
    drill('a', { score: 1500 }),
    drill('a', { score: 5000, startedAt: sunLate }),
    drill('a', { score: 4000, suspicious: true }),
    drill('a', { score: 3000, firstTryCorrect: 89 }),
    drill('b', { score: 1400 }),
    drill('c', { score: 3500 }),
    drill('b', { score: 3500, refId: '1-1', coral: true }),
  ];
  const today = inRange(rows, dayStart(monEarly), dayStart(monEarly + 86400000));
  const ranks = lessonBoard(members, today, 'challenge');
  expect(ranks.map((row) => [row.memberId, row.value, row.rank])).toEqual([
    ['c', 3500, 1],
    ['a', 1500, 2],
    ['b', 1400, 3],
  ]);
  expect(
    leaderboard(members, today, monEarly).effort.find((row) => row.memberId === 'b')?.count,
  ).toBe(1);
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
    { id: 'a', avatar: 'a' },
    { id: 'b', avatar: 'b' },
    { id: 'c', avatar: 'c' },
  ];
  const rec = (memberId: string, o: Partial<RecLite> = {}) => ({ memberId, ...r(o) });
  it('门槛、并列、可疑、跨周', () => {
    const recs = [
      ...[1, 2, 3].map(() => rec('a', { wpm: 20.2 })),
      ...[1, 2, 3].map(() => rec('b', { wpm: 19.6 })),
      rec('b', { suspicious: true, wpm: 300 }),
      rec('c'),
      rec('c', { startedAt: sunLate }), // 上周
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

  it('新周榜按每课最佳、单局最长和周前历史计算，仅纳入通关的可信分数', () => {
    const b = leaderboard(
      members,
      [
        rec('a', { score: 1100, maxCombo: 50 }),
        rec('a', { score: 1000, maxCombo: 60 }),
        rec('a', { score: 900, maxCombo: 100, refId: '1-2' }),
        rec('a', { score: 10000, maxCombo: 999, suspicious: true }),
        rec('a', { score: 10000, maxCombo: 999, firstTryCorrect: 50 }),
        rec('a', { score: 10000, maxCombo: 999, refId: '1-7', medianMs: 1201 }),
        rec('a', { score: 10000, maxCombo: 999, complete: false }),
        rec('a', { score: 10000, maxCombo: 999, kind: 'drill', refId: '1-1' }),
        rec('a', { score: 10000, maxCombo: 999, startedAt: monEarly + 7 * 24 * H }),
        rec('a', { score: 950, startedAt: sunLate }),
        rec('a', { score: 800, startedAt: sunLate - 24 * H }),
        rec('a', { score: 9999, refId: '1-2', startedAt: sunLate, suspicious: true }),
        rec('b', { score: 1999, maxCombo: 100 }),
        rec('b', { score: 2000, startedAt: sunLate }),
        rec('c', { score: null, maxCombo: 999 }),
      ],
      monEarly,
    );
    expect(b.score.map((x) => [x.memberId, x.value, x.rank])).toEqual([
      ['a', 2000, 1],
      ['b', 1999, 2],
      ['c', null, null],
    ]);
    expect(b.combo.map((x) => [x.memberId, x.value, x.rank])).toEqual([
      ['a', 100, 1],
      ['b', 100, 1],
      ['c', null, null],
    ]);
    expect(b.progress.map((x) => [x.memberId, x.value, x.rank])).toEqual([
      ['a', 150, 1],
      ['b', null, null],
      ['c', null, null],
    ]);
  });

  it('每关榜独立排名，支持并列且全家成员都在榜', () => {
    expect(
      lessonBoard(
        members,
        [
          rec('a', { score: 300 }),
          rec('b', { score: 300 }),
          rec('c', { score: null }),
          rec('c', { score: 1000, refId: '1-2' }),
        ],
        '1-1',
      ).map((x) => [x.memberId, x.value, x.rank]),
    ).toEqual([
      ['a', 300, 1],
      ['b', 300, 1],
      ['c', null, null],
    ]);
  });

  it('最佳分和有效用时取同一局，最长连击独立；排除旧记录和不合格局', () => {
    const rows = [
      rec('a', { score: 500, maxCombo: 40, startedAt: 3, durationMs: 700 }),
      rec('a', { score: 500, maxCombo: 30, startedAt: 1, durationMs: 900 }),
      rec('a', { score: 400, maxCombo: 50, startedAt: 2, durationMs: 600 }),
      rec('a', { score: 600, maxCombo: 999, suspicious: true }),
      rec('a', { score: 600, maxCombo: 999, firstTryCorrect: 10 }),
      rec('a', { score: 600, maxCombo: 999, kind: 'drill' }),
      rec('a', { score: 600, maxCombo: 999, complete: false }),
      rec('c', { maxCombo: 999 }),
      { profileId: 'b', ...r({ score: 0, maxCombo: 1, startedAt: 4, durationMs: 0 }) },
    ];
    const expected = new Map([
      ['a', { score: 500, maxCombo: 50, startedAt: 1, activeMs: 900 }],
      ['b', { score: 0, maxCombo: 1, startedAt: 4, activeMs: 0 }],
    ]);
    expect(lessonBests(rows, '1-1')).toEqual(expected);
    expect(lessonBests(rows.toReversed(), '1-1')).toEqual(expected);
  });

  it('个人前三局限定成员和课程，先比得分，再按 UTC 时间取最早', () => {
    const latest = rec('a', { score: 500, startedAt: 3 });
    const earliest = { profileId: 'a', ...r({ score: 500, startedAt: 1 }) };
    const second = rec('a', { score: 500, startedAt: 2 });
    const zero = rec('a', { score: 0, refId: '1-2' });
    const rows = [
      latest,
      earliest,
      second,
      zero,
      rec('a', { score: 20 }),
      rec('b', { score: 750 }),
      rec('a', { score: 900, suspicious: true }),
      rec('a', { score: 900, complete: false }),
      rec('a', { score: 900, firstTryCorrect: 0 }),
      rec('a', { score: 900, kind: 'drill' }),
      rec('a', { score: NaN }),
      rec('a', { score: null }),
    ];
    expect(lessonTopRuns(rows, '1-1', 'a')).toEqual([earliest, second, latest]);
    expect(lessonTopRuns(rows, '1-2', 'a')).toEqual([zero]);
    expect(lessonTopRuns(rows, '1-1', 'missing')).toEqual([]);
    expect(lessonBestsById(rows, 'a')).toEqual(
      new Map([
        ['1-1', lessonBests(rows, '1-1').get('a')],
        ['1-2', lessonBests(rows, '1-2').get('a')],
      ]),
    );
  });

  it('预聚合周前最高分和从完整记录推导的结果相同', () => {
    const current = [rec('a', { score: 500 }), rec('a', { score: 300, refId: '1-2' })];
    const history = [
      rec('a', { score: 200, startedAt: sunLate }),
      rec('a', { score: 150, startedAt: sunLate - H }),
      rec('a', { score: 400, startedAt: sunLate - H, suspicious: true }),
      rec('b', { score: 400, startedAt: sunLate }),
    ];
    expect(
      leaderboard(members, current, monEarly, [
        { memberId: 'a', refId: '1-1', score: 200 },
        { memberId: 'b', refId: '1-1', score: 400 },
      ]),
    ).toEqual(leaderboard(members, [...current, ...history], monEarly));
    expect(
      leaderboard(members, [...current, ...history], monEarly, []).progress[0]!.value,
    ).toBeNull();
  });
});
