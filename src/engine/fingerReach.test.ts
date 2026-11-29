import { describe, expect, it } from 'vitest';
import { rows } from './layout';
import {
  FINGER_REACH,
  FINGER_SWING,
  fingerReach,
  handPose,
  HAND_HEIGHT,
  HAND_WIDTH,
  PALM_TURN,
  PRESS_END,
  REST_TIP,
  REST_TOUCH,
  isHolding,
  pressEnd,
  TRAVEL,
  releaseHold,
  scheduleStroke,
  retreat,
  shiftCombo,
  startStroke,
  STROKE,
  STROKE_MS,
  strokeEnd,
  strokePosition,
  tipOf,
  type Box,
  type FingerStroke,
  type Point,
} from './fingerReach';
import type { FingerKind, Hand } from './fingers';

// 与 Hands.svelte 手绘路径一致的指根 → 静止指尖。
const axes = new Map<FingerKind, Point>([
  ['pinky', { x: 20.5, y: -92 }],
  ['ring', { x: 37, y: -84.5 }],
  ['middle', { x: 44.5, y: -87.5 }],
  ['index', { x: 66.5, y: -125.5 }],
  ['thumb', { x: 83.5, y: -72.5 }],
]);

/** 按 app.css 的规则排出整块键盘（flex / grid 按 w 分配宽度），返回键帽矩形和两只手的绘图框。 */
function layout(width: number, kh: number, gap: number) {
  const keys = new Map<string, Box>();
  const rowStep = kh + gap;
  rows('win').forEach((row, r) => {
    const total = row.reduce((s, k) => s + k.w, 0);
    const unit = (width - gap * (row.length - 1)) / total;
    let left = 0;
    for (const k of row) {
      keys.set(k.code, { left, top: r * rowStep, width: k.w * unit, height: kh });
      left += k.w * unit + gap;
    }
  });
  const frame = (first: string, last: string): Box => {
    const a = keys.get(first)!;
    const b = keys.get(last)!;
    return {
      left: a.left - gap / 2,
      top: a.top + 0.68 * kh,
      width: b.left + b.width - a.left + gap,
      height: 5 * rowStep,
    };
  };
  return { keys, frames: { L: frame('KeyA', 'KeyF'), R: frame('KeyJ', 'Semicolon') } };
}

const LAYOUTS = [
  ['1280×720', 1200, 47, 7],
  ['1920×1080', 1240, 70, 10],
  ['手机横屏', 780, 46, 7],
  ['150% 缩放', 900, 60, 9],
] as const;

function aspectOf(frame: Box) {
  return frame.width / HAND_WIDTH / (frame.height / HAND_HEIGHT);
}

/** 绘图坐标 → 屏幕坐标 */
function toScreen(p: Point, hand: Hand, frame: Box): Point {
  const x = hand === 'R' ? HAND_WIDTH - p.x : p.x;
  return {
    x: frame.left + (x * frame.width) / HAND_WIDTH,
    y: frame.top + (p.y * frame.height) / HAND_HEIGHT,
  };
}

const single = (code: string, to: Point): FingerStroke => ({
  start: 0,
  from: REST_TOUCH,
  to,
  code,
  hold: 0,
  scale: 1,
  reach: STROKE.reach,
  back: STROKE.back,
});

describe('落点与关节约束', () => {
  it.each(LAYOUTS)('%s：每个键的指尖都落在键帽内，手指不拉长不反折', (_, width, kh, gap) => {
    const { keys, frames } = layout(width, kh, gap);
    for (const [code, key] of keys) {
      const reach = fingerReach(code, key, frames);
      if (!reach) continue;
      const aspect = aspectOf(frames[reach.hand]);
      const strokes = new Map([[reach.kind, single(code, reach.offset)]]);
      const contact = STROKE.prepare + STROKE.reach;
      for (const t of [contact, PRESS_END - 1, PRESS_END]) {
        const { palm, fingers } = handPose(strokes, t, axes, aspect);
        const finger = fingers[reach.kind]!;
        const tip = toScreen(
          tipOf(reach.kind, axes.get(reach.kind)!, palm, finger, aspect),
          reach.hand,
          frames[reach.hand],
        );
        if (t === PRESS_END) {
          expect(tip.x, code).toBeGreaterThan(key.left);
          expect(tip.x, code).toBeLessThan(key.left + key.width);
          expect(tip.y, code).toBeGreaterThan(key.top);
          expect(tip.y, code).toBeLessThan(key.top + key.height);
        }
        expect(finger.angle, code).toBeLessThanOrEqual(FINGER_SWING[reach.kind].max + 1e-9);
        expect(finger.angle, code).toBeGreaterThanOrEqual(FINGER_SWING[reach.kind].min - 1e-9);
        expect(finger.scale, code).toBeGreaterThanOrEqual(FINGER_REACH.min - 1e-9);
        expect(finger.scale, code).toBeLessThanOrEqual(FINGER_REACH.max + 1e-9);
        expect(Math.abs(palm.angle), code).toBeLessThanOrEqual(PALM_TURN + 1e-9);
      }
    }
  });

  it.each(LAYOUTS)('%s：基准键和空格只动手指，手掌不动', (_, width, kh, gap) => {
    const { keys, frames } = layout(width, kh, gap);
    for (const code of [
      'KeyA',
      'KeyS',
      'KeyD',
      'KeyF',
      'KeyJ',
      'KeyK',
      'KeyL',
      'Semicolon',
      'Space',
    ]) {
      const reach = fingerReach(code, keys.get(code)!, frames)!;
      const strokes = new Map([[reach.kind, single(code, reach.offset)]]);
      const { palm } = handPose(strokes, PRESS_END, axes, aspectOf(frames[reach.hand]));
      // 允许不到 1 个绘图单位（约 1px）的随动
      expect(Math.hypot(palm.x, palm.y), code).toBeLessThan(1);
      expect(Math.abs(palm.angle), code).toBeLessThan(0.002);
    }
  });

  it('数字排和 Backspace 由手掌按距离平移，越远动得越多', () => {
    const { keys, frames } = layout(1200, 47, 7);
    const palmOf = (code: string) => {
      const reach = fingerReach(code, keys.get(code)!, frames)!;
      const strokes = new Map([[reach.kind, single(code, reach.offset)]]);
      return handPose(strokes, PRESS_END, axes, aspectOf(frames[reach.hand])).palm;
    };
    expect(Math.hypot(palmOf('KeyP').x, palmOf('KeyP').y)).toBeLessThan(
      Math.hypot(palmOf('Minus').x, palmOf('Minus').y),
    );
    expect(Math.hypot(palmOf('Minus').x, palmOf('Minus').y)).toBeLessThan(
      Math.hypot(palmOf('Backspace').x, palmOf('Backspace').y),
    );
    expect(palmOf('Digit5').y).toBeLessThan(0);
  });

  it('相邻手指不交叉：落键时各指尖左右顺序不变', () => {
    const { keys, frames } = layout(1200, 47, 7);
    const order: FingerKind[] = ['pinky', 'ring', 'middle', 'index'];
    for (const [code, key] of keys) {
      const reach = fingerReach(code, key, frames);
      if (!reach || reach.kind === 'thumb') continue;
      const aspect = aspectOf(frames[reach.hand]);
      const strokes = new Map([[reach.kind, single(code, reach.offset)]]);
      const { palm, fingers } = handPose(strokes, PRESS_END, axes, aspect);
      const xs = order.map(
        (k) => tipOf(k, axes.get(k)!, palm, fingers[k] ?? { angle: 0, scale: 1 }, aspect).x,
      );
      for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!, code).toBeGreaterThan(20);
    }
  });
});

describe('敲击时序', () => {
  const to = { x: 30, y: -117 };

  it('键帽下压与指尖接触同一帧开始，释放后回到基准位', () => {
    const stroke = single('Digit5', to);
    const touch = STROKE.prepare + STROKE.reach;
    const downAt = (t: number) => strokePosition(stroke, t).keys.find((k) => k.code === 'Digit5');
    expect(downAt(touch - 0.01)).toBeUndefined();
    expect(downAt(touch)!.down).toBe(0);
    expect(strokePosition(stroke, touch + 1).keys[0]!.down).toBeGreaterThan(0);
    expect(strokePosition(stroke, PRESS_END)).toMatchObject({ ...to, contact: 1 });
    expect(strokePosition(stroke, PRESS_END).keys[0]!.down).toBe(1);
    expect(strokePosition(stroke, STROKE_MS)).toEqual({ ...REST_TOUCH, keys: [] });
    expect(strokeEnd(stroke)).toBe(STROKE_MS);
  });

  it('演示倍率整体放慢', () => {
    const slow = { ...single('KeyR', to), scale: 2.8 };
    expect(strokePosition(slow, PRESS_END * 2.8)).toMatchObject({ ...to, contact: 1 });
    expect(strokeEnd(slow)).toBeCloseTo(STROKE_MS * 2.8);
  });

  it('Shift 保持到配对键释放；Infinity 表示等待配对', () => {
    const shift = { ...single('ShiftLeft', { x: -20, y: 120 }), hold: Infinity };
    expect(strokePosition(shift, 5000).keys[0]!.down).toBe(1);
    const held = { ...shift, hold: 200 };
    expect(strokePosition(held, PRESS_END + 199).keys[0]!.down).toBe(1);
    expect(strokePosition(held, PRESS_END + 200 + STROKE.release / 2).keys[0]!.down).toBeLessThan(
      1,
    );
  });

  it('10 键/秒连敲、同键连按、跨手交替：每帧位移连续，没有跳变', () => {
    const { keys, frames } = layout(1200, 47, 7);
    const seq =
      'KeyF KeyJ KeyF KeyF KeyD KeyK KeyQ KeyP KeyA Semicolon Digit5 Backspace KeyR KeyU'.split(
        ' ',
      );
    const strokes = {
      L: new Map<FingerKind, FingerStroke>(),
      R: new Map<FingerKind, FingerStroke>(),
    };
    const tipAt = (hand: Hand, kind: FingerKind, t: number) => {
      const aspect = aspectOf(frames[hand]);
      const pose = handPose(strokes[hand], t, axes, aspect);
      return toScreen(
        tipOf(
          kind,
          axes.get(kind)!,
          pose.palm,
          pose.fingers[kind] ?? { angle: 0, scale: 1 },
          aspect,
        ),
        hand,
        frames[hand],
      );
    };
    let last: Record<string, Point> = {};
    const end = seq.length * 100 + STROKE_MS;
    for (let t = 0; t <= end; t += 4) {
      const i = t / 100;
      if (Number.isInteger(i) && seq[i]) {
        const code = seq[i]!;
        const reach = fingerReach(code, keys.get(code)!, frames)!;
        const prev = strokes[reach.hand].get(reach.kind);
        strokes[reach.hand].set(reach.kind, {
          ...single(code, reach.offset),
          start: t,
          from: prev ? strokePosition(prev, t) : REST_TOUCH,
        });
      }
      const now: Record<string, Point> = {};
      for (const hand of ['L', 'R'] as const)
        for (const kind of ['pinky', 'ring', 'middle', 'index'] as const) {
          const p = tipAt(hand, kind, t);
          now[hand + kind] = p;
          const q = last[hand + kind];
          // 4ms 一帧，指尖移动不超过半个键宽
          if (q) expect(Math.hypot(p.x - q.x, p.y - q.y), `${hand}${kind}@${t}`).toBeLessThan(45);
        }
      last = now;
    }
  });
});

describe('组合键与打断', () => {
  it('演示 Shift：Shift 按到底后目标键才开始，两键同时开始释放', () => {
    const scale = 7;
    let shift = startStroke(
      undefined,
      0,
      'ShiftLeft',
      { x: -20, y: 120 },
      { hold: Infinity, scale },
    );
    const targetDelay = scale * pressEnd(shift);
    const key = startStroke(undefined, 0, 'KeyP', { x: 0, y: -60 }, { scale, delay: targetDelay });
    shift = shiftCombo(shift, key);
    const down = (s: FingerStroke, t: number) =>
      strokePosition(s, t).keys.find((k) => k.code === s.code)?.down ?? 0;
    expect(down(shift, targetDelay)).toBeCloseTo(1);
    expect(down(key, targetDelay + scale * (STROKE.prepare + key.reach))).toBe(0);
    const releaseAt = targetDelay + scale * pressEnd(key);
    expect(down(shift, releaseAt - 1)).toBeCloseTo(1);
    expect(down(key, releaseAt)).toBeCloseTo(1);
    expect(down(shift, releaseAt + 10)).toBeLessThan(1);
    expect(down(key, releaseAt + 10)).toBeLessThan(1);
    expect(strokeEnd(shift)).toBeCloseTo(strokeEnd(key) + scale * (shift.back - key.back));
  });

  it('远处的键移动更久，单帧位移不会过大', () => {
    const near = startStroke(undefined, 0, 'KeyF', { x: 0, y: 2 });
    const far = startStroke(undefined, 0, 'Backspace', { x: -230, y: -120 });
    expect(near.reach).toBe(STROKE.reach);
    expect(far.reach).toBeGreaterThan(near.reach);
    expect(far.reach).toBeLessThanOrEqual(TRAVEL.reachMax);
    let last = strokePosition(far, 0);
    for (let t = 4; t <= pressEnd(far); t += 4) {
      const p = strokePosition(far, t);
      expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(25);
      last = p;
    }
  });

  it('真实 Shift：按住时一直压着，松开后才释放', () => {
    const held = startStroke(undefined, 0, 'ShiftLeft', { x: -20, y: 120 }, { hold: Infinity });
    expect(strokePosition(held, 3000).keys[0]!.down).toBe(1);
    const up = releaseHold(held, 3000);
    expect(strokePosition(up, 3000).keys[0]!.down).toBe(1);
    expect(strokePosition(up, 3000 + STROKE.release / 2).keys[0]!.down).toBeLessThan(1);
    expect(strokeEnd(up)).toBe(3000 + STROKE.release + up.back);
    expect(strokeEnd(held)).toBe(Infinity);
    expect(isHolding(held, pressEnd(held) - 1)).toBe(false);
    expect(isHolding(held, pressEnd(held))).toBe(true);
    expect(isHolding(up, 5000)).toBe(false);
    // 还没按到底就松开：按到底再弹起
    const quick = releaseHold(held, 10);
    expect(strokePosition(quick, pressEnd(quick)).keys[0]!.down).toBe(1);
    expect(strokeEnd(quick)).toBe(pressEnd(quick) + STROKE.release + quick.back);
  });

  it('被打断时从当前位置接续，压着的键交给下一个动作回弹', () => {
    const first = startStroke(undefined, 0, 'KeyF', { x: 0, y: 3 });
    const t = PRESS_END - 5;
    const before = strokePosition(first, t);
    const again = startStroke(first, t, 'KeyF', { x: 0, y: 3 });
    const after = strokePosition(again, t);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(after.keys[0]!.down).toBeCloseTo(before.keys[0]!.down);
    expect(strokePosition(again, t + STROKE.prepare).keys[0]!.down).toBe(0);
    const back = retreat(first, t);
    expect(strokePosition(back, t)).toMatchObject({
      x: before.x,
      y: before.y,
      contact: before.contact,
    });
    expect(strokePosition(back, t + STROKE.back)).toEqual({
      ...REST_TOUCH,
      keys: [{ code: 'KeyF', down: 0 }],
    });
    expect(strokeEnd(back)).toBe(t + STROKE.back);
  });
});

describe('同手换指', () => {
  it('Backspace 后 100ms 按 J：每根手指在换键瞬间位置连续，旧动作回位', () => {
    const { keys, frames } = layout(1200, 47, 7);
    const aspect = aspectOf(frames.R);
    const map = new Map<FingerKind, FingerStroke>();
    const at = (code: string) => fingerReach(code, keys.get(code)!, frames)!;
    const tips = (t: number) => {
      const pose = handPose(map, t, axes, aspect);
      return (['pinky', 'ring', 'middle', 'index'] as const).map((k) =>
        tipOf(k, axes.get(k)!, pose.palm, pose.fingers[k] ?? { angle: 0, scale: 1 }, aspect),
      );
    };
    scheduleStroke(map, 'pinky', 0, 'Backspace', at('Backspace').offset, axes, aspect);
    const before = tips(100);
    scheduleStroke(map, 'index', 100, 'KeyJ', at('KeyJ').offset, axes, aspect);
    const after = tips(100);
    before.forEach((p, i) => {
      expect(after[i]!.x).toBeCloseTo(p.x, 3);
      expect(after[i]!.y).toBeCloseTo(p.y, 3);
    });
    expect(map.get('pinky')!.returning).toBe(true);
    // 之后逐帧连续，J 最终落在键内
    let last = after;
    for (let t = 104; t <= 100 + PRESS_END; t += 4) {
      const now = tips(t);
      now.forEach((p, i) =>
        // 4ms 一帧不超过半个键距（与 10 键/秒的连续性检查一致）
        expect(Math.hypot(p.x - last[i]!.x, p.y - last[i]!.y), `${i}@${t}`).toBeLessThan(45),
      );
      last = now;
    }
  });

  it('演示里还没开始的第二段被新动作直接撤销', () => {
    const map = new Map<FingerKind, FingerStroke>();
    scheduleStroke(map, 'pinky', 0, 'ShiftLeft', { x: -20, y: 120 }, axes, 1, {
      delay: 500,
      demo: true,
    });
    scheduleStroke(map, 'index', 10, 'KeyF', { x: 0, y: 0 }, axes, 1);
    expect([...map.keys()]).toEqual(['index']);
  });
});

describe('静止姿态', () => {
  it('八指落在 ASDF / JKL;，拇指在空格上', () => {
    const { keys, frames } = layout(1200, 47, 7);
    const home: [string, Hand, FingerKind][] = [
      ['KeyA', 'L', 'pinky'],
      ['KeyS', 'L', 'ring'],
      ['KeyD', 'L', 'middle'],
      ['KeyF', 'L', 'index'],
      ['KeyJ', 'R', 'index'],
      ['KeyK', 'R', 'middle'],
      ['KeyL', 'R', 'ring'],
      ['Semicolon', 'R', 'pinky'],
      ['Space', 'L', 'thumb'],
      ['Space', 'R', 'thumb'],
    ];
    for (const [code, hand, kind] of home) {
      const key = keys.get(code)!;
      const tip = toScreen(REST_TIP[kind], hand, frames[hand]);
      expect(tip.x, code + hand).toBeGreaterThan(key.left);
      expect(tip.x, code + hand).toBeLessThan(key.left + key.width);
      expect(tip.y, code + hand).toBeGreaterThan(key.top - 2);
      expect(tip.y, code + hand).toBeLessThan(key.top + key.height);
    }
  });
});
