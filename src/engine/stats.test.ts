// 周报分类、日历和按键证据的展示口径。by AI.Coding
import { describe, expect, it } from 'vitest';
import {
  calendar,
  countStreak,
  detectWeakHand,
  findConqueredPair,
  fingerStats,
  formatPracticeTime,
  keyHeat,
  minutesByKind,
  practiceDay,
  progressHighlights,
  progressHistory,
  streak,
  weekReport,
  weeklyConfusion,
} from './stats';
import { DAY, weekday, weekStart } from './time';
import { POSTCARD } from './postcard';
import { imeCpm } from './metrics';

const at = (y: number, m: number, d: number, h = 10) => Date.UTC(y, m - 1, d, h - 8); // UTC+8;
const s = (
  ts: number,
  min = 5,
  kind: 'lesson' | 'drill' | 'game' | 'activity' = 'lesson',
  accuracy = 0.9,
) => ({
  kind,
  refId: kind === 'game' ? 'rain:letters' : '1-1',
  startedAt: ts,
  durationMs: min * 60000,
  complete: true,
  accuracy,
  targetChars: 100,
  firstTryCorrect: Math.round(accuracy * 100),
  extraErrors: 0,
  wpm: 10,
  cpm: 50,
});

describe('stats', () => {
  const now = at(2026, 11, 26, 18); // 周四

  it('按物理位置合并大小写和上档符号，提示保留实际目标字符，交换录入顺序不改变结果', () => {
    const hard = (other: string) => ({
      n: 20,
      emaErr: 0.6,
      emaMs: 600,
      confusions: { [other]: 12 },
      updatedAt: now,
    });
    const easy = { n: 100, emaErr: 0, emaMs: 400, confusions: {}, updatedAt: now };
    for (const [base, shifted, code] of [
      ['d', 'D', 'KeyD'],
      ['1', '!', 'Digit1'],
    ] as const) {
      const stats = { [base]: easy, [shifted]: hard(base) };
      const reverse = { [shifted]: hard(base), [base]: easy };
      const tied = { [base]: hard(shifted), [shifted]: hard(base) };
      expect(progressHighlights(tied, [])).toEqual(
        progressHighlights({ [shifted]: hard(base), [base]: hard(shifted) }, []),
      );
      expect(
        progressHighlights(
          { [base]: { ...hard(shifted), confusions: { [shifted]: 4, x: 4 } } },
          [],
        ),
      ).toEqual(
        progressHighlights(
          { [base]: { ...hard(shifted), confusions: { x: 4, [shifted]: 4 } } },
          [],
        ),
      );
      expect(keyHeat(stats)[code]).toBeCloseTo(1 / 3);
      expect(keyHeat(reverse)).toEqual(keyHeat(stats));
      expect(progressHighlights(stats, [])).toEqual(progressHighlights(reverse, []));
      expect(progressHighlights(stats, []).at(-1)?.text).toContain('按住 Shift');
      expect(progressHighlights({ [base]: hard(shifted) }, []).at(-1)?.text).toContain(
        '松开 Shift',
      );
    }
  });

  it('长历史沿用有效练习、日期和时长口径，速度保留最近 20 条有效键盘课', () => {
    const start = weekStart(now) - 28 * DAY;
    const rows = [
      ...Array.from({ length: 40 }, (_, i) => s(now - (40 - i) * DAY)),
      s(now, 1, 'game'),
      s(now, 2, 'activity'),
      s(now, 1, 'drill'),
      ...['0-1', '10-1', POSTCARD].map((refId) => ({ ...s(now), refId })),
      { ...s(now), suspicious: true },
      { ...s(now), complete: false, durationMs: 1000 },
    ];
    const summary = progressHistory(rows, now);
    expect(summary.kinds).toEqual(minutesByKind(rows));
    expect(countStreak(summary.days, now)).toBe(streak(rows, now));
    expect(countStreak(summary.days, now + DAY)).toBe(streak(rows, now + DAY));
    expect(summary.trend).toEqual([...rows.slice(21, 40), rows[42]]);
    expect(summary.activities).toEqual([rows[41]]);
    expect(summary.recent).toEqual(rows.filter((r) => r.startedAt >= start));
    expect(calendar(summary.recent, now)).toEqual(calendar(rows, now));
    expect(progressHistory([s(start - 1), s(start)], now).recent).toEqual([s(start)]);
  });

  it('周报区分无记录、入门、游戏、短练、历史进度和有效练习', () => {
    const game = s(now, 1, 'game');
    const guides = ['0-1', '0-2', '0-3'].map((refId) => ({ ...s(now, 0.2), refId }));
    const short = { ...s(now), complete: false, durationMs: 29000 };
    expect(weekReport([], {}, 0, now).stage).toBe('empty');
    expect(weekReport([game], {}, 0, now).onlyGames).toBe(true);
    expect(weekReport(guides.slice(0, 1), {}, 0, now).stage).toBe('intro');
    expect(weekReport([...guides, game], {}, 0, now)).toMatchObject({
      stage: 'introDone',
      onlyGames: false,
      accuracy: null,
      days: 0,
    });
    expect(weekReport([game, short], {}, 0, now).stage).toBe('short');
    expect(weekReport([{ ...short, durationMs: 30000 }], {}, 0, now)).toMatchObject({
      stage: 'effective',
      accuracy: null,
      days: 1,
    });
    expect(weekReport([s(now, 0.1)], {}, 1, now).stage).toBe('effective');
    expect(weekReport([], {}, 2, now).stage).toBe('archive');
    expect(weekReport([], {}, 0, now, { guides: 3 }).stage).toBe('introDone');
  });

  it('日期按 UTC+8 切分，短时长按秒显示，游戏不计入合计', () => {
    const rows = [
      s(now, 1 / 3),
      s(now, 1 / 3, 'drill'),
      s(now, 1, 'game'),
      { ...s(now, 1 / 3), complete: false },
      s(now + 86400000, 5),
    ];
    const day = practiceDay(rows, now);
    expect(day.rows).toHaveLength(4);
    expect(formatPracticeTime(day.minutes)).toBe('40 秒');
    expect(formatPracticeTime(day.kinds.lesson)).toBe('20 秒');
    expect(formatPracticeTime(day.kinds.drill)).toBe('20 秒');
    expect(formatPracticeTime(day.kinds.game)).toBe('1 分钟');
    expect(formatPracticeTime(0)).toBe('0 秒');
    expect(formatPracticeTime(0.0001)).toBe('不足 1 秒');
    expect(formatPracticeTime(61.25)).toBe('1 小时 1 分 15 秒');
  });

  it('推荐错键只引用本周已学且样本充分的练习，排除可疑、未完成、过期记录', () => {
    const pair = {
      ...s(now),
      perKey: { d: { n: 10, err: 3 } },
      sessionConfusions: { d: { k: 3 } },
    };
    const learned = ['d', 'k'];
    expect(weeklyConfusion([pair], now, learned)).toEqual({ key: 'd', other: 'k', count: 3 });
    const allCorrect = { ...s(now), perKey: { d: { n: 28, err: 0 } } };
    expect(weeklyConfusion([pair, allCorrect], now, learned)).toBeNull();
    const missingEvidence = { ...s(now), perKey: { d: { n: 28, err: 1 } } };
    expect(weeklyConfusion([pair, missingEvidence], now, learned)).toEqual({
      key: 'd',
      other: 'k',
      count: 3,
    });
    expect(weeklyConfusion([pair], now, ['d'])).toBeNull();
    expect(
      weeklyConfusion([{ ...pair, sessionConfusions: { d: { D: 3 } } }], now, ['d', 'D']),
    ).toBeNull();
    for (const row of [
      { ...pair, complete: false },
      { ...pair, suspicious: true },
      { ...pair, syncRejection: 'rejected' },
      { ...pair, startedAt: now - 7 * 86400000 },
      { ...pair, perKey: { d: { n: 9, err: 3 } } },
      { ...pair, sessionConfusions: { d: { k: 1 } } },
      { ...pair, refId: '0-2' },
    ])
      expect(weeklyConfusion([row], now, learned)).toBeNull();
  });

  it('有效的单次中文上屏计作练了一天，零时长不参与速度', () => {
    const now = at(2026, 11, 26, 20);
    const complete = { ...s(now), refId: '10-1', durationMs: 0, cpm: 0 };
    const report = weekReport([complete], {}, 1, now);
    expect(report.days).toBe(1);
    expect(report.minutes).toBe(0);
    expect(imeCpm([complete])).toBeNull();
  });

  it('连续天数：今天没练从昨天数，断一天就停', () => {
    expect(streak([s(at(2026, 11, 25)), s(at(2026, 11, 24)), s(at(2026, 11, 22))], now)).toBe(2);
    expect(streak([s(at(2026, 11, 26)), s(at(2026, 11, 25))], now)).toBe(2);
    expect(streak([s(at(2026, 11, 23))], now)).toBe(0);
    expect(streak([s(at(2026, 11, 25), 5, 'game')], now)).toBe(0);
  });

  it('日历：从周一排起，今天以后为 null，分钟数落在对的格子', () => {
    const cells = calendar([s(at(2026, 11, 26, 8), 12), s(at(2026, 10, 1), 9)], now, 2);
    expect(cells).toHaveLength(14);
    expect(weekday(cells[0]!.day)).toBe(0);
    expect(cells[10]!.minutes).toBe(12);
    expect(cells[11]!.minutes).toBeNull();
    expect(cells.reduce((a, c) => a + (c.minutes ?? 0), 0)).toBe(12);
  });

  it('分类分钟数：上课加练只算有效练习', () => {
    expect(
      minutesByKind([s(now, 3), s(now, 4, 'game'), s(now, 0.4, 'drill'), s(now, 0.5, 'activity')]),
    ).toEqual({
      lesson: 3,
      drill: 0.4,
      game: 4,
      activity: 0.5,
    });
    expect(minutesByKind([{ ...s(now, 0.4, 'drill'), complete: false }]).drill).toBe(0);
  });

  it('手指统计按练习次数加权', () => {
    const k = (emaErr: number, n: number) => ({
      emaErr,
      emaMs: 500,
      n,
      confusions: {},
      updatedAt: 0,
    });
    const f = fingerStats({ f: k(0.1, 30), g: k(0.4, 10), ' ': k(0, 5) });
    const leftIndex = f.find((x) => x.name === '左食指')!;
    expect(leftIndex.n).toBe(40);
    expect(leftIndex.accuracy).toBeCloseTo(1 - (0.1 * 30 + 0.4 * 10) / 40);
    expect(f.find((x) => x.name === '拇指')!.n).toBe(5);
    expect(f.find((x) => x.name === '右小指')!.accuracy).toBeNull();
  });

  it('周报：引导课不算练习，弱键按错误率排、练得太少不算', () => {
    const k = (emaErr: number, n: number) => ({
      emaErr,
      emaMs: 500,
      n,
      confusions: {},
      updatedAt: 0,
    });
    const r = weekReport(
      [
        { ...s(at(2026, 11, 26, 8), 6, 'lesson', 0.5), refId: '0-2' },
        { ...s(at(2026, 11, 24), 4, 'lesson', 0.9), refId: '1-1' },
        { ...s(at(2026, 11, 25), 9, 'game') },
      ],
      { a: k(0.1, 30), s: k(0.3, 20), d: k(0.5, 3), f: k(0.02, 50) },
      3,
      now,
    );
    expect(r.minutes).toBe(4);
    expect(r.days).toBe(1);
    expect(r.accuracy).toBeCloseTo(0.9);
    expect(r.wpm).toBe(10);
    expect(r.weak).toEqual(['s', 'a']);
    expect(r.lastAt).toBe(at(2026, 11, 24));
  });
});

it('弱手只比较满 30 次的双手样本，达到准确率或速度阈值时才提示', () => {
  const k = (n: number, emaErr: number, emaMs: number) => ({
    n,
    emaErr,
    emaMs,
    confusions: {},
    updatedAt: 0,
  });
  expect(
    detectWeakHand({ f: k(29, 0.5, 900), j: k(30, 0, 500), ' ': k(500, 0, 500) }),
  ).toBeUndefined();
  expect(detectWeakHand({ f: k(30, 0.06, 500), j: k(30, 0.03, 575) })).toEqual({
    hand: 'L',
    reason: 'accuracy',
  });
  expect(detectWeakHand({ f: k(30, 0.05, 500), K: k(30, 0.03, 575) })).toEqual({
    hand: 'R',
    reason: 'speed',
  });
  expect(detectWeakHand({ f: k(30, 0.05, 500), j: k(30, 0.03, 574) })).toBeUndefined();
  expect(detectWeakHand({ f: k(30, 0, 500), j: k(29, 0, 650), k: k(1, 0, 0) })).toBeUndefined();
});

it('具体能力进步叙事：无真实无提示证据不夸大盲打，alwaysHint 开启时不计入无提示完成', () => {
  const k = (
    n: number,
    emaErr: number,
    emaMs: number,
    confusions: Record<string, number> = {},
  ) => ({
    n,
    emaErr,
    emaMs,
    confusions,
    updatedAt: 0,
  });

  expect(progressHighlights({ f: k(5, 0, 400) }, [])).toEqual([]);

  // 1) 无 unhintedKeys 证据且无分段混淆记录时，绝不说“盲打”或“以前常混现在分清”
  const noDirectEvidence = progressHighlights(
    {
      f: k(60, 0.02, 420),
      j: k(55, 0.03, 450),
      d: k(40, 0.04, 520, { s: 4 }),
      ' ': k(80, 0, 300),
    },
    [{ kind: 'activity', complete: true }],
  );
  expect(noDirectEvidence.map((h) => h.text)).toEqual([
    '最近 F、J 按得又快又准，可以试试少一点提示',
    '已在出海任务里实战练习 1 局，把学过的键真正用起来啦',
  ]);
  expect(noDirectEvidence.some((h) => h.text.includes('盲打'))).toBe(false);

  // 2) 开启 alwaysHint 时，即使携带 unhintedKeys 也不能算成无提示完成
  const withAlwaysHint = progressHighlights({ f: k(60, 0.02, 420), j: k(55, 0.03, 450) }, [
    { kind: 'lesson', complete: true, alwaysHint: true, unhintedKeys: { f: 20, j: 20 } },
  ]);
  expect(withAlwaysHint[0]?.text).toBe('最近 F、J 按得又快又准，可以试试少一点提示');

  // 3) 有真实无提示证据时，只说“没用屏幕提示就按对了”（不推断孩子没低头看键盘）
  const withRealUnhinted = progressHighlights({ f: k(60, 0.02, 420), j: k(55, 0.03, 450) }, [
    {
      kind: 'lesson',
      startedAt: 1000,
      complete: true,
      alwaysHint: false,
      unhintedKeys: { f: 14, j: 12 },
      perKey: { d: { n: 15, err: 4 } },
      sessionConfusions: { d: { s: 4 } },
    },
    {
      kind: 'lesson',
      startedAt: 2000,
      complete: true,
      alwaysHint: false,
      unhintedKeys: { f: 10, j: 10 },
      perKey: { d: { n: 16, err: 0 } },
      sessionConfusions: {},
    },
  ]);
  expect(withRealUnhinted.map((h) => h.text)).toEqual([
    '最近 F、J 没用屏幕提示就按对了',
    '以前常把 D 按成 S，现在已经能分清啦',
  ]);
});

it('混淆突破真实性：必须有足够早期与近期分段样本且错率显著下降，老记录不伪造突破', () => {
  // 老记录无 sessionConfusions -> null
  expect(
    findConqueredPair([
      { kind: 'lesson', startedAt: 1000, complete: true, perKey: { d: { n: 20, err: 5 } } },
      { kind: 'lesson', startedAt: 2000, complete: true, perKey: { d: { n: 20, err: 0 } } },
    ]),
  ).toBeNull();

  // 早期样本不足（< 10）-> null
  expect(
    findConqueredPair([
      {
        kind: 'lesson',
        startedAt: 1000,
        complete: true,
        perKey: { d: { n: 5, err: 3 } },
        sessionConfusions: { d: { s: 3 } },
      },
      {
        kind: 'lesson',
        startedAt: 2000,
        complete: true,
        perKey: { d: { n: 20, err: 0 } },
        sessionConfusions: {},
      },
    ]),
  ).toBeNull();

  // 近期仍然常混 -> null
  expect(
    findConqueredPair([
      {
        kind: 'lesson',
        startedAt: 1000,
        complete: true,
        perKey: { d: { n: 15, err: 4 } },
        sessionConfusions: { d: { s: 4 } },
      },
      {
        kind: 'lesson',
        startedAt: 2000,
        complete: true,
        perKey: { d: { n: 15, err: 3 } },
        sessionConfusions: { d: { s: 3 } },
      },
    ]),
  ).toBeNull();

  // 早期和近期均有足够样本且显著下降 -> { key: 'd', other: 's' }
  expect(
    findConqueredPair([
      {
        kind: 'lesson',
        startedAt: 1000,
        complete: true,
        perKey: { d: { n: 14, err: 4 } },
        sessionConfusions: { d: { s: 4 } },
      },
      {
        kind: 'lesson',
        startedAt: 2000,
        complete: true,
        perKey: { d: { n: 16, err: 0 } },
        sessionConfusions: {},
      },
    ]),
  ).toEqual({ key: 'd', other: 's' });
});

it('周报返回真实无提示键数、快准键数与分段证实的混淆突破', () => {
  const k = (
    n: number,
    emaErr: number,
    emaMs: number,
    confusions: Record<string, number> = {},
  ) => ({
    n,
    emaErr,
    emaMs,
    confusions,
    updatedAt: 0,
  });
  const now = at(2026, 11, 26, 18);
  const report = weekReport(
    [
      {
        ...s(now - 86400000, 5),
        perKey: { d: { n: 12, err: 3 } },
        sessionConfusions: { d: { s: 3 } },
      },
      {
        ...s(now, 5),
        alwaysHint: false,
        unhintedKeys: { f: 12 },
        perKey: { d: { n: 14, err: 0 } },
        sessionConfusions: {},
      },
    ],
    {
      f: k(60, 0.02, 400),
      j: k(50, 0.03, 450),
      d: k(35, 0.04, 600, { s: 3 }),
    },
    4,
    now,
  );
  expect(report.fastAccurateCount).toBe(2);
  expect(report.unhintedCount).toBe(1);
  expect(report.conqueredPair).toEqual({ key: 'd', other: 's' });

  // 家长开启 alwaysHint 时，周报也不能算成无提示完成
  const alwaysHintReport = weekReport(
    [
      {
        ...s(now, 5),
        alwaysHint: false,
        unhintedKeys: { f: 12 },
      },
    ],
    { f: k(60, 0.02, 400) },
    4,
    now,
    { alwaysHint: true },
  );
  expect(alwaysHintReport.unhintedCount).toBe(0);
  expect(alwaysHintReport.fastAccurateCount).toBe(1);
});
