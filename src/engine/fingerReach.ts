import { fingerFor, type Finger, type FingerKind, type Hand } from './fingers';

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const HAND_WIDTH = 240;
export const HAND_HEIGHT = 300;
// 指甲中心在左手绘图坐标系中的位置，右手共用镜像后的图形。
export const REST_TIP: Record<FingerKind, Point> = {
  pinky: { x: 30, y: 0 },
  ring: { x: 90, y: -2 },
  middle: { x: 150, y: -2 },
  index: { x: 210, y: 1 },
  thumb: { x: 242, y: 120 },
};

// ---------- 关节约束 ----------
const deg = (d: number) => (d * Math.PI) / 180;
/**
 * 掌指关节左右摆动范围（弧度，左手绘图坐标，正值指尖向右）。
 * 朝相邻手指一侧只给很小的角度，避免指身交叠；向外侧（食指向拇指、小指向外）活动范围大。
 */
export const FINGER_SWING: Record<FingerKind, { min: number; max: number }> = {
  pinky: { min: deg(-20), max: deg(3) },
  ring: { min: deg(-3), max: deg(3) },
  middle: { min: deg(-3), max: deg(3) },
  index: { min: deg(-3), max: deg(20) },
  thumb: { min: deg(-10), max: deg(10) },
};
/** 手指屈伸带来的可见长度变化（相对静止指长），整体不超过 ±5%。 */
export const FINGER_REACH = { min: 0.96, max: 1.025 };
/** 手掌绕腕部的小角度旋转上限，以及每单位横向位移转多少。 */
export const PALM_TURN = (6 * Math.PI) / 180;
export const PALM_TURN_GAIN = PALM_TURN / 120;
/** 手掌旋转中心（腕部，绘图坐标）。 */
export const WRIST: Point = { x: 60, y: 250 };

export interface FingerReach extends Finger {
  /** 指尖相对静止位置的位移（绘图坐标，右手已镜像） */
  offset: Point;
}

/** 将键帽内的触点换算为相对指尖的 SVG 位移。所有矩形都使用同一个屏幕坐标系。 */
export function fingerReach(
  code: string,
  key: Box,
  frames: Record<Hand, Box>,
): FingerReach | undefined {
  const finger = fingerFor(code);
  if (!finger) return;
  const frame = frames[finger.hand];
  if (!frame.width || !frame.height || !key.width || !key.height) return;
  const sx = frame.width / HAND_WIDTH;
  const sy = frame.height / HAND_HEIGHT;
  const tip = REST_TIP[finger.kind];
  const right = finger.hand === 'R';
  const restX = frame.left + (right ? HAND_WIDTH - tip.x : tip.x) * sx;
  // 普通键按中间，宽键按靠近手指的一侧。拇指已经搭在空格上时就地按下。
  const inset = Math.min(key.width / 2, 30 * sx);
  const x = Math.max(key.left + inset, Math.min(restX, key.left + key.width - inset));
  const y = key.top + key.height * 0.68;
  return {
    ...finger,
    offset: { x: ((x - restX) / sx) * (right ? -1 : 1), y: (y - frame.top) / sy - tip.y },
  };
}

// ---------- 敲击时序 ----------
/**
 * 一次完整敲击：准备（指尖微抬）→ 移向目标 → 按下（键帽同步下压）→ 保持 → 释放（键帽回弹）→ 回到基准位。
 * 单位毫秒，演示时整体乘以倍率。
 */
// 真实输入按 10 键/秒设计：100ms 内完成接触和下压，下一下可以从回程中接续。
export const STROKE = { prepare: 15, reach: 55, press: 30, release: 30, back: 110 } as const;
/** 远处的键移动得久一些（每个绘图单位加多少毫秒、最长多少），免得一帧跨出一大段。 */
export const TRAVEL = { perUnit: 0.3, reachMax: 150, backMax: 230 } as const;
/** 近处键（基准时长）按下段结束的时刻（相对动作开始，未乘倍率）。 */
export const PRESS_END = STROKE.prepare + STROKE.reach + STROKE.press;
export const STROKE_MS = PRESS_END + STROKE.release + STROKE.back;
/** 抬指高度（绘图坐标，向屏幕上方）。 */
export const LIFT = 5;
/** 演示速度倍率：越大越慢。慢速一次完整敲击约 1.7 秒，便于孩子看清。 */
export const DEMO_SPEED = { slow: 7, mid: 4.5, fast: 3 } as const;
export type DemoSpeed = keyof typeof DEMO_SPEED;
/** 目标出现后多久没按键开始演示、之后多久重复一次。 */
export const DEMO_DELAY_MS = 900;
export const DEMO_REPEAT_MS = 4000;

const smooth = (t: number) => t * t * (3 - 2 * t);
export const EASE = {
  prepare: smooth,
  reach: smooth,
  press: (t: number) => t * t,
  release: (t: number) => 1 - (1 - t) ** 2,
  back: smooth,
};

export const REST = { x: 0, y: 0 };
// contact：手掌对这根手指的"投入程度"，基准位 0，到达目标上方后为 1。
export const REST_TOUCH = { ...REST, contact: 0 };
export type TipState = typeof REST_TOUCH;

export interface FingerStroke {
  start: number;
  from: TipState;
  to: Point;
  code: string;
  /** 按下后保持的时长（未乘倍率），Shift 用；Infinity 表示等待配对 */
  hold: number;
  /** 时间倍率，演示 > 1 */
  scale: number;
  /** 被打断的上一个动作压着的键，在准备段里回弹 */
  release?: { code: string; down: number };
  demo?: boolean;
  /** 被同手新动作抢占或演示被取消：从当前位置直接回基准位 */
  returning?: boolean;
  /** 本次移向目标、回到基准位的时长（未乘倍率），按距离算 */
  reach: number;
  back: number;
}

const travel = (base: number, max: number, a: Point, b: Point) =>
  Math.min(max, base + TRAVEL.perUnit * Math.max(0, Math.hypot(b.x - a.x, b.y - a.y) - 20));

/** 按下段结束的时刻（相对动作开始，未乘倍率）。 */
export const pressEnd = (s: FingerStroke) => STROKE.prepare + s.reach + STROKE.press;

export interface StrokeSample extends TipState {
  /** 键帽下压量 0~1 */
  keys: { code: string; down: number }[];
}

/** 动作结束时刻；按住不放（hold=Infinity）的动作没有结束时刻，等松键。 */
export const strokeEnd = (s: FingerStroke) =>
  s.start + s.scale * (s.returning ? s.back : pressEnd(s) + s.hold + STROKE.release + s.back);

/** 已经按到底、正在等松键：画面静止，可以停掉 rAF。 */
export const isHolding = (s: FingerStroke, now: number) =>
  !Number.isFinite(s.hold) && !s.returning && now >= s.start + s.scale * pressEnd(s);

/** 从上一个动作此刻的位置转向新键，不积压动作。 */
export function strokePosition(stroke: FingerStroke, now: number): StrokeSample {
  const { from, to, scale } = stroke;
  let t = Math.max(0, now - stroke.start) / scale;
  const keys: StrokeSample['keys'] = [];
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const phase = (ms: number) => {
    const p = t >= ms - 1e-6 ? 1 : t / ms;
    t -= ms;
    return p;
  };
  if (stroke.returning) {
    const back = EASE.back(Math.min(1, t / stroke.back));
    if (stroke.release)
      keys.push({
        code: stroke.release.code,
        down: stroke.release.down * (1 - Math.min(1, t / STROKE.release)),
      });
    if (back >= 1) return { ...REST_TOUCH, keys };
    return {
      x: lerp(from.x, 0, back),
      y: lerp(from.y, 0, back),
      contact: from.contact * (1 - back),
      keys,
    };
  }
  const prep = EASE.prepare(phase(STROKE.prepare));
  if (stroke.release)
    keys.push({ code: stroke.release.code, down: stroke.release.down * (1 - prep) });
  if (t < 0) return { x: from.x, y: from.y - LIFT * prep, contact: from.contact, keys };
  const reach = EASE.reach(phase(stroke.reach));
  if (t < 0) {
    // 沿途略微抬高，连续敲同一键也有清楚的起落。
    const arc = 3 * Math.sin(Math.PI * reach);
    return {
      x: lerp(from.x, to.x, reach),
      y: lerp(from.y - LIFT, to.y - LIFT, reach) - arc,
      contact: lerp(from.contact, 1, reach),
      keys,
    };
  }
  const press = EASE.press(phase(STROKE.press));
  if (t < 0 || !Number.isFinite(stroke.hold)) {
    keys.push({ code: stroke.code, down: press });
    return { x: to.x, y: to.y - LIFT * (1 - press), contact: 1, keys };
  }
  t -= stroke.hold;
  if (t < 0) {
    keys.push({ code: stroke.code, down: 1 });
    return { ...to, contact: 1, keys };
  }
  const release = EASE.release(phase(STROKE.release));
  if (t < 0) {
    keys.push({ code: stroke.code, down: 1 - release });
    return { x: to.x, y: to.y - LIFT * release, contact: 1, keys };
  }
  const back = EASE.back(phase(stroke.back));
  if (t < 0)
    return { x: lerp(to.x, 0, back), y: lerp(to.y - LIFT, 0, back), contact: 1 - back, keys };
  return { ...REST_TOUCH, keys };
}

/** 当前被压下最深的键（动作被打断时由下一个动作负责回弹）。 */
function pressedKey(sample: StrokeSample) {
  let best: StrokeSample['keys'][number] | undefined;
  for (const k of sample.keys) if (k.down > 0 && (!best || k.down > best.down)) best = k;
  return best;
}

/** 新动作从上一个动作此刻的位置出发；delay 让动作稍后开始（组合键的第二段）。 */
export function startStroke(
  prev: FingerStroke | undefined,
  now: number,
  code: string,
  to: Point,
  opts: { hold?: number; scale?: number; delay?: number; demo?: boolean; from?: TipState } = {},
): FingerStroke {
  const cur = prev ? strokePosition(prev, now) : undefined;
  const from = cur ? { x: cur.x, y: cur.y, contact: cur.contact } : (opts.from ?? REST_TOUCH);
  return {
    start: now + (opts.delay ?? 0),
    from,
    to,
    reach: travel(STROKE.reach, TRAVEL.reachMax, from, to),
    back: travel(STROKE.back, TRAVEL.backMax, to, REST),
    code,
    hold: opts.hold ?? 0,
    scale: opts.scale ?? 1,
    release: cur && pressedKey(cur),
    demo: opts.demo,
  };
}

/** 从当前位置直接回基准位（被抢占、演示取消）。 */
export function retreat(prev: FingerStroke, now: number): FingerStroke {
  const cur = strokePosition(prev, now);
  return {
    start: now,
    from: { x: cur.x, y: cur.y, contact: cur.contact },
    to: REST,
    reach: STROKE.reach,
    back: travel(STROKE.back, TRAVEL.backMax, cur, REST),
    code: '',
    hold: 0,
    scale: 1,
    release: pressedKey(cur),
    demo: prev.demo,
    returning: true,
  };
}

/** 按住的键（Shift）从现在起松开；还没按到底时按到底就松开。 */
export function releaseHold(stroke: FingerStroke, now: number): FingerStroke {
  const held = Math.max(0, (now - stroke.start) / stroke.scale - pressEnd(stroke));
  return Number.isFinite(stroke.hold) && stroke.hold <= held ? stroke : { ...stroke, hold: held };
}

/**
 * 演示 Shift 组合：Shift 先按到底，目标键再开始，两键在同一时刻开始释放。
 * 传入已经排好的 Shift 动作和目标键动作（目标键 delay 由前者决定），返回调整好保持时长的 Shift。
 */
export function shiftCombo(shift: FingerStroke, target: FingerStroke): FingerStroke {
  const releaseAt = target.start + target.scale * pressEnd(target);
  return { ...shift, hold: (releaseAt - shift.start) / shift.scale - pressEnd(shift) };
}

// ---------- 手部 IK ----------
// 在"等比空间"里求解：x 乘以 aspect（屏幕上横纵比例），使旋转在屏幕上保持刚体。

export interface PalmPose {
  /** 平移（绘图坐标） */
  x: number;
  y: number;
  /** 绕 WRIST 的旋转（弧度，等比空间，顺时针为正） */
  angle: number;
}
export interface FingerPose {
  /** 绕指根的摆动（弧度，等比空间） */
  angle: number;
  /** 可见长度 / 静止长度 */
  scale: number;
}
export const REST_PALM: PalmPose = { x: 0, y: 0, angle: 0 };
export const REST_FINGER: FingerPose = { angle: 0, scale: 1 };

const rotate = (p: Point, a: number): Point => ({
  x: p.x * Math.cos(a) - p.y * Math.sin(a),
  y: p.x * Math.sin(a) + p.y * Math.cos(a),
});
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 绘图坐标的点经手掌变换后的位置（等比空间）。 */
function palmApply(p: Point, palm: PalmPose, aspect: number): Point {
  const r = rotate({ x: (p.x - WRIST.x) * aspect, y: p.y - WRIST.y }, palm.angle);
  return { x: WRIST.x * aspect + r.x + palm.x * aspect, y: WRIST.y + r.y + palm.y };
}

/** 手指在给定手掌转角下够向 target（绘图坐标），返回关节约束内的手指姿态和需要的手掌平移。 */
function reachWith(kind: FingerKind, axis: Point, target: Point, angle: number, aspect: number) {
  const tip = REST_TIP[kind];
  const base = palmApply({ x: tip.x - axis.x, y: tip.y - axis.y }, { ...REST_PALM, angle }, aspect);
  const dir = rotate({ x: axis.x * aspect, y: axis.y }, angle);
  const length = Math.hypot(dir.x, dir.y);
  const v = { x: target.x * aspect - base.x, y: target.y - base.y };
  const swing = FINGER_SWING[kind];
  const finger = {
    angle: clamp(wrap(Math.atan2(v.y, v.x) - Math.atan2(dir.y, dir.x)), swing.min, swing.max),
    scale: clamp(Math.hypot(v.x, v.y) / length, FINGER_REACH.min, FINGER_REACH.max),
  };
  const f = rotate({ x: dir.x * finger.scale, y: dir.y * finger.scale }, finger.angle);
  return { finger, palm: { x: (v.x - f.x) / aspect, y: v.y - f.y, angle } };
}

/** 单根手指需要的手掌姿态：手指够得着时手掌不动，否则先小角度转向，再平移补足。 */
export function palmFor(kind: FingerKind, axis: Point, target: Point, aspect: number): PalmPose {
  const still = reachWith(kind, axis, target, 0, aspect).palm;
  if (Math.hypot(still.x, still.y) < 1e-6) return REST_PALM;
  const angle = clamp(PALM_TURN_GAIN * still.x * aspect, -PALM_TURN, PALM_TURN);
  return reachWith(kind, axis, target, angle, aspect).palm;
}

/** 已知手掌姿态时，手指在约束内尽量对准 target。 */
export function fingerToward(
  kind: FingerKind,
  axis: Point,
  target: Point,
  palm: PalmPose,
  aspect: number,
): FingerPose {
  const shifted = { x: target.x - palm.x, y: target.y - palm.y };
  return reachWith(kind, axis, shifted, palm.angle, aspect).finger;
}

/** 手指姿态下的指尖位置（绘图坐标），用于测试和引导。 */
export function tipOf(
  kind: FingerKind,
  axis: Point,
  palm: PalmPose,
  finger: FingerPose,
  aspect: number,
): Point {
  const tip = REST_TIP[kind];
  const base = palmApply({ x: tip.x - axis.x, y: tip.y - axis.y }, palm, aspect);
  const f = rotate({ x: axis.x * aspect, y: axis.y }, palm.angle + finger.angle);
  return {
    x: (base.x + f.x * finger.scale) / aspect,
    y: base.y + f.y * finger.scale,
  };
}

/**
 * 一只手的姿态。axes：指根 → 静止指尖（绘图坐标）。
 * 落键的手指精确对准，其余手指随手掌刚性移动。
 */
export function handPose(
  strokes: ReadonlyMap<FingerKind, FingerStroke>,
  now: number,
  axes: ReadonlyMap<FingerKind, Point>,
  aspect: number,
) {
  const samples = Array.from(strokes, ([kind, stroke]) => {
    const tip = strokePosition(stroke, now);
    const axis = axes.get(kind)!;
    const target = { x: REST_TIP[kind].x + tip.x, y: REST_TIP[kind].y + tip.y };
    return { kind, tip, axis, target, palm: palmFor(kind, axis, target, aspect) };
  });

  // 同手连打时，越接近落键的手指权重越大；已经到位的手指完全决定掌位。
  const landing = samples.filter(({ tip }) => tip.contact >= 1);
  const palm = { ...REST_PALM };
  let total = 0;
  for (const s of landing.length ? landing : samples) {
    const w = landing.length ? 1 : s.tip.contact / (1 - s.tip.contact);
    palm.x += w * s.palm.x;
    palm.y += w * s.palm.y;
    palm.angle += w * s.palm.angle;
    total += w;
  }
  if (total) {
    palm.x /= total;
    palm.y /= total;
    palm.angle /= total;
  }
  const fingers: Partial<Record<FingerKind, FingerPose>> = {};
  const keys: StrokeSample['keys'] = [];
  for (const s of samples) {
    fingers[s.kind] = fingerToward(s.kind, s.axis, s.target, palm, aspect);
    keys.push(...s.tip.keys);
  }
  return { palm, fingers, keys };
}

/**
 * 在一只手上安排新动作：同手其余还在路上的手指从当前位置回位（不抢掌位），
 * 没有动作、只是随手掌移动的手指从它此刻实际所在的位置出发，避免瞬移。
 */
export function scheduleStroke(
  strokes: Map<FingerKind, FingerStroke>,
  kind: FingerKind,
  now: number,
  code: string,
  to: Point,
  axes: ReadonlyMap<FingerKind, Point>,
  aspect: number,
  opts: { hold?: number; scale?: number; delay?: number; demo?: boolean } = {},
) {
  const prev = strokes.get(kind);
  let from: TipState | undefined;
  if (!prev && strokes.size) {
    const pose = handPose(strokes, now, axes, aspect);
    const tip = tipOf(kind, axes.get(kind)!, pose.palm, REST_FINGER, aspect);
    from = { x: tip.x - REST_TIP[kind].x, y: tip.y - REST_TIP[kind].y, contact: 0 };
  }
  for (const [other, s] of strokes)
    if (other !== kind && !s.returning) {
      if (s.start > now) strokes.delete(other);
      else strokes.set(other, retreat(s, now));
    }
  strokes.set(kind, startStroke(prev, now, code, to, { ...opts, from }));
}
