import { describe, expect, it } from 'vitest';
import { daysPracticed, today, weekMinutes, weekStart, type SessionLite } from './goal';

const at = (y: number, m: number, d: number, h = 10) => Date.UTC(y, m - 1, d, h - 8); // UTC+8;
const s = (
  startedAt: number,
  min: number,
  kind: SessionLite['kind'] = 'lesson',
  complete = true,
) => ({
  kind,
  refId: kind === 'game' ? 'rain:letters' : '1-1',
  targetChars: 100,
  startedAt,
  durationMs: min * 60000,
  complete,
});

describe('goal', () => {
  const now = at(2026, 11, 26, 20); // 周四
  it('周一为一周开始', () => {
    expect(weekStart(now)).toBe(at(2026, 11, 23, 0));
  });
  it('完成 1 节课即达成', () => {
    expect(today([s(at(2026, 11, 26), 3)], now).met).toBe(true);
  });
  it('一次上屏完成的中文课达标，取消或空局不计', () => {
    const completed = { ...s(now, 0), refId: '10-1' };
    expect(today([completed], now)).toEqual({ minutes: 0, lessons: 1, met: true });
    for (const row of [
      { ...completed, complete: false },
      { ...completed, targetChars: 0 },
    ])
      expect(today([row], now)).toEqual({ minutes: 0, lessons: 0, met: false });
  });
  it('没完成课，练满 10 分钟也达成；游戏不算', () => {
    const t = (xs: SessionLite[]) => today(xs, now);
    expect(t([s(at(2026, 11, 26), 6, 'lesson', false)]).met).toBe(false);
    expect(t([s(at(2026, 11, 26), 6, 'lesson', false), s(at(2026, 11, 26), 4, 'drill')]).met).toBe(
      true,
    );
    expect(t([s(at(2026, 11, 26), 30, 'game')]).met).toBe(false);
    expect(t([s(at(2026, 11, 25), 30)]).met).toBe(false);
  });
  it('本周练了几天', () => {
    const mins = weekMinutes(
      [
        s(at(2026, 11, 22), 5),
        s(at(2026, 11, 23), 5),
        s(at(2026, 11, 23, 21), 2),
        s(at(2026, 11, 26), 3),
      ],
      now,
    );
    expect(mins).toEqual([7, 0, 0, 3, 0, 0, 0]);
    expect(daysPracticed(mins)).toBe(2);
  });
});
