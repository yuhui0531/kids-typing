import { describe, expect, it } from 'vitest';
import { fingerReach, REST, STROKE_MS, strokePosition } from './fingerReach';

const frames = {
  L: { left: 20, top: 200, width: 480, height: 300 },
  R: { left: 620, top: 200, width: 480, height: 300 },
};
const keyAt = (x: number, y: number) => ({ left: x - 50, top: y - 34, width: 100, height: 50 });

describe('物理键到指尖', () => {
  it('左食指从 F 伸向数字排，右食指按下排时使用镜像坐标', () => {
    expect(fingerReach('Digit5', keyAt(500, 80), frames)).toEqual({
      hand: 'L',
      kind: 'index',
      offset: { x: 30, y: -117 },
    });
    expect(fingerReach('KeyN', keyAt(650, 260), frames)).toEqual({
      hand: 'R',
      kind: 'index',
      offset: { x: 15, y: 63 },
    });
  });

  it('基准键原地按下，空格由左拇指在当前位置轻点', () => {
    expect(fingerReach('KeyF', keyAt(440, 200), frames)?.offset).toEqual({ x: 0, y: 3 });
    expect(fingerReach('Space', { left: 420, top: 286, width: 450, height: 50 }, frames)).toEqual({
      hand: 'L',
      kind: 'thumb',
      offset: { x: 0, y: 4 },
    });
    expect(fingerReach('ArrowLeft', keyAt(0, 0), frames)).toBeUndefined();
  });

  it('同指快速转向时接续当前位置，落到新键后准确回到基准位', () => {
    const first = { start: 0, from: REST, to: { x: 30, y: -60 } };
    const from = strokePosition(first, 80);
    expect(from.y).toBeLessThan(0);
    const next = { start: 80, from, to: { x: -15, y: 60 } };
    expect(strokePosition(next, 80)).toEqual(from);
    expect(strokePosition(next, 80 + 145)).toEqual(next.to);
    expect(strokePosition(next, 80 + STROKE_MS)).toEqual(REST);
  });
});
