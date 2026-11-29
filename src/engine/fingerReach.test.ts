import { describe, expect, it } from 'vitest';
import {
  fingerReach,
  handPose,
  REACH_MS,
  REST,
  REST_TOUCH,
  STROKE_MS,
  strokePosition,
  type FingerStroke,
  type Point,
} from './fingerReach';
import type { FingerKind } from './fingers';

const frames = {
  L: { left: 20, top: 200, width: 480, height: 300 },
  R: { left: 620, top: 200, width: 480, height: 300 },
};
const keyAt = (x: number, y: number) => ({ left: x - 50, top: y - 34, width: 100, height: 50 });
const axes = new Map<FingerKind, Point>([
  ['pinky', { x: 20.5, y: -92 }],
  ['index', { x: 66.5, y: -125.5 }],
  ['thumb', { x: 83.5, y: -72.5 }],
]);

function checkLength(kind: FingerKind, offset: Point, aspect: number) {
  const axis = axes.get(kind)!;
  const length = Math.hypot((axis.x + offset.x) * aspect, axis.y + offset.y);
  expect(length / Math.hypot(axis.x * aspect, axis.y)).toBeLessThanOrEqual(1.25 + 1e-10);
}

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

  it.each([
    ['KeyF', 440, 200],
    ['KeyN', 650, 260],
    ['Space', 504, 320],
  ] as const)('%s 在手指够得着时保持手掌原位', (code, x, y) => {
    const { kind, offset } = fingerReach(code, keyAt(x, y), frames)!;
    const strokes = new Map([[kind, { start: 0, from: REST_TOUCH, to: offset }]]);
    const { palm, fingers } = handPose(strokes, REACH_MS, axes, 2);
    expect(palm).toEqual(REST);
    expect(fingers[kind]).toEqual(offset);
  });

  it.each([
    ['KeyT', 500, 140],
    ['Digit5', 500, 80],
    ['Backspace', 1490, 80],
  ] as const)('%s 由手掌带动，指长全程不超过基准的 125%%', (code, x, y) => {
    const { kind, offset } = fingerReach(code, keyAt(x, y), frames)!;
    const strokes = new Map([[kind, { start: 0, from: REST_TOUCH, to: offset }]]);
    for (const aspect of [0.8, 1, 2]) {
      for (let t = 0; t <= STROKE_MS; t++) {
        checkLength(kind, handPose(strokes, t, axes, aspect).fingers[kind]!, aspect);
      }
    }
    const { palm, fingers } = handPose(strokes, REACH_MS, axes, 2);
    expect(palm.y).toBeLessThan(0);
    expect(fingers[kind]!.y).toBeGreaterThan(offset.y);
    expect(palm.x + fingers[kind]!.x).toBeCloseTo(offset.x);
    expect(palm.y + fingers[kind]!.y).toBeCloseTo(offset.y);
    expect(Object.keys(fingers)).toEqual([kind]);
    expect(handPose(strokes, STROKE_MS, axes, 2)).toEqual({
      palm: REST,
      fingers: { [kind]: REST },
    });
  });

  it('同手连按时手掌平滑接续，两根手指各自落键再回位', () => {
    const first = { start: 0, from: REST_TOUCH, to: { x: 30, y: -117 } };
    const strokes = new Map<FingerKind, FingerStroke>([['index', first]]);
    const before = handPose(strokes, 80, axes, 2);
    strokes.set('pinky', { start: 80, from: REST_TOUCH, to: { x: -8, y: -56 } });
    const after = handPose(strokes, 80, axes, 2);
    expect(after.palm).toEqual(before.palm);
    expect(after.fingers.index).toEqual(before.fingers.index);
    expect(after.fingers.pinky).toEqual(REST);
    for (const [kind, stroke] of strokes) {
      const { palm, fingers } = handPose(strokes, stroke.start + REACH_MS, axes, 2);
      expect(palm.x + fingers[kind]!.x).toBeCloseTo(stroke.to.x);
      expect(palm.y + fingers[kind]!.y).toBeCloseTo(stroke.to.y);
    }
    const turn = REACH_MS + 45;
    const returning = handPose(strokes, turn, axes, 2);
    strokes.set('index', { start: turn, from: strokePosition(first, turn), to: { x: -15, y: 63 } });
    expect(handPose(strokes, turn, axes, 2)).toEqual(returning);
    expect(handPose(strokes, turn + STROKE_MS, axes, 2)).toEqual({
      palm: REST,
      fingers: { index: REST, pinky: REST },
    });
  });
});
