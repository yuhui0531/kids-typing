import { describe, expect, it } from 'vitest';
import { FINGER_REACH, FINGER_SWING, REST_TIP } from '../../engine/fingerReach';
import { FINGER_ART } from './handArt';
import { prepareFingerShape } from './fingerShape';

const pts = (d: string) =>
  Array.from(d.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g), ([, x, y]) => ({
    x: +x!,
    y: +y!,
  }));

/** 在等比空间（x 乘 aspect，即屏幕比例）里量折线长度 */
const arc = (d: string, a: number) =>
  pts(d).reduce(
    (s, p, i, all) => (i ? s + Math.hypot((p.x - all[i - 1]!.x) * a, p.y - all[i - 1]!.y) : 0),
    0,
  );

describe('手指形状只转动不拉伸', () => {
  for (const f of FINGER_ART) {
    it(`${f.kind}：关节约束范围内轮廓长度变化 ≤5%，指根不动`, () => {
      const shape = prepareFingerShape(f, REST_TIP[f.kind]);
      const swing = FINGER_SWING[f.kind];
      for (const aspect of [0.8, 1, 1.5, 2])
        for (const angle of [swing.min, 0, swing.max])
          for (const scale of [FINGER_REACH.min, 1, FINGER_REACH.max]) {
            const posed = shape.poseAt({ angle, scale }, aspect);
            const rest = arc(f.contour, aspect);
            expect(Math.abs(arc(posed.contour, aspect) / rest - 1)).toBeLessThan(0.05);
            const [a0, b0] = [pts(f.contour)[0]!, pts(f.contour).at(-1)!];
            const [a1, b1] = [pts(posed.contour)[0]!, pts(posed.contour).at(-1)!];
            expect(a1.x).toBeCloseTo(a0.x, 1);
            expect(a1.y).toBeCloseTo(a0.y, 1);
            expect(b1.x).toBeCloseTo(b0.x, 1);
            expect(b1.y).toBeCloseTo(b0.y, 1);
          }
    });
  }

  it('指甲变换在屏幕上是刚体（等比空间里纯旋转+平移）', () => {
    const f = FINGER_ART.find((x) => x.kind === 'index')!;
    const { padTransform } = prepareFingerShape(f, REST_TIP.index).poseAt(
      { angle: 0.3, scale: 1.02 },
      1.5,
    );
    expect(padTransform).toMatch(
      /^scale\(0\.6+\d* 1\) translate\(.+\) rotate\(17\.18.*\) translate\(.+\) scale\(1\.5 1\)$/,
    );
  });

  /** 把 M/L/Q/C 路径按真实曲线采样成折线 */
  const sample = (d: string) => {
    const cmds = Array.from(
      d.matchAll(/([MLQC])((?:\s*-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?)+)/g),
      ([, c, nums]) => ({ c: c!, p: pts(nums!) }),
    );
    const out: { x: number; y: number }[] = [];
    let cur = { x: 0, y: 0 };
    for (const { c, p } of cmds) {
      if (c === 'M' || c === 'L') for (const q of p) out.push((cur = q));
      else {
        const n = c === 'Q' ? 2 : 3;
        for (let k = 0; k + n <= p.length; k += n) {
          const [c1, c2, end] =
            c === 'Q' ? [p[k]!, p[k]!, p[k + 1]!] : [p[k]!, p[k + 1]!, p[k + 2]!];
          for (let t = 0.1; t <= 1.001; t += 0.1) {
            const u = 1 - t;
            const at = (a: number, b: number, cc: number, e: number) =>
              c === 'Q'
                ? u * u * a + 2 * u * t * b + t * t * e
                : u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * cc + t ** 3 * e;
            out.push({ x: at(cur.x, c1.x, c2.x, end.x), y: at(cur.y, c1.y, c2.y, end.y) });
          }
          cur = end;
        }
      }
    }
    return out;
  };

  /** 点在多边形内（射线法） */
  const inside = (p: { x: number; y: number }, poly: { x: number; y: number }[]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i]!;
      const b = poly[j]!;
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
        hit = !hit;
    }
    return hit;
  };

  it('朝相邻手指摆到极限时，指身不会伸进邻指的轮廓', () => {
    const order = ['pinky', 'ring', 'middle', 'index'] as const;
    for (const aspect of [0.8, 1, 1.5, 2])
      for (let i = 0; i < order.length; i++) {
        const f = FINGER_ART.find((x) => x.kind === order[i])!;
        const shape = prepareFingerShape(f, REST_TIP[f.kind]);
        const { min, max } = FINGER_SWING[f.kind];
        for (const [angle, side] of [
          [min, i - 1],
          [max, i + 1],
        ] as const) {
          const n = FINGER_ART.find((x) => x.kind === order[side]);
          if (!n) continue;
          const neighbour = sample(n.contour);
          const overlap = (d: string) =>
            // 去掉与手背相连的两端（指根本来就挨着）
            sample(d)
              .slice(12, -12)
              .filter((p) => inside(p, neighbour)).length;
          const rest = overlap(f.contour);
          for (const scale of [FINGER_REACH.min, FINGER_REACH.max])
            expect(
              overlap(shape.poseAt({ angle, scale }, aspect).contour),
              `${f.kind}→${n.kind}@${aspect}`,
            ).toBeLessThanOrEqual(rest);
        }
      }
  });
});
