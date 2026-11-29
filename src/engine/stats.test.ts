import { describe, expect, it } from 'vitest';
import { avgAccuracy, calendar, fingerStats, minutesByKind, streak } from './stats';

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();
const s = (ts: number, min = 5, kind: 'lesson' | 'drill' | 'game' = 'lesson', accuracy = 0.9) => ({
  kind,
  startedAt: ts,
  durationMs: min * 60000,
  complete: true,
  accuracy,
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
    expect(new Date(cells[0]!.day).getDay()).toBe(1);
    expect(cells[10]!.minutes).toBe(12);
    expect(cells[11]!.minutes).toBeNull();
    expect(cells.reduce((a, c) => a + (c.minutes ?? 0), 0)).toBe(12);
  });

  it('分类分钟数、平均准确率', () => {
    expect(minutesByKind([s(now, 3), s(now, 4, 'game')])).toEqual({ lesson: 3, drill: 0, game: 4 });
    expect(avgAccuracy([s(now, 1, 'lesson', 0.8), s(now, 1, 'lesson', 1)], 0, now + 1)).toBeCloseTo(
      0.9,
    );
    expect(avgAccuracy([s(now)], now + 1, now + 2)).toBeNull();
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
});
