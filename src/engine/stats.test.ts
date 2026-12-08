import { describe, expect, it } from 'vitest';
import {
  calendar,
  detectWeakHand,
  fingerStats,
  minutesByKind,
  progressHighlights,
  streak,
  weekReport,
} from './stats';
import { weekday } from './time';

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

it('具体能力进步叙事：样本不足留空，有盲打/易混突破/出海实战时生成摘要', () => {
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

  const highlights = progressHighlights(
    {
      f: k(60, 0.02, 420),
      j: k(55, 0.03, 450),
      d: k(40, 0.04, 520, { s: 4 }),
      ' ': k(80, 0, 300),
    },
    [{ kind: 'activity', complete: true }],
  );
  expect(highlights.map((h) => h.text)).toEqual([
    '不用提示也能稳稳盲打：F、J',
    '以前常把 D 按成 S，现在已经能稳稳分清啦',
    '已在出海任务里实战练习 1 局，把学过的键真正用起来啦',
  ]);
});

it('周报同步返回盲打键数与已克服的混淆键对', () => {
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
    [s(now, 5)],
    {
      f: k(60, 0.02, 400),
      j: k(50, 0.03, 450),
      d: k(35, 0.04, 600, { s: 3 }),
    },
    4,
    now,
  );
  expect(report.blindCount).toBe(2);
  expect(report.conqueredPair).toEqual({ key: 'd', other: 's' });
});
