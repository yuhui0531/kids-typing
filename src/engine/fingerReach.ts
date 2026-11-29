import { fingerFor, type Finger, type FingerKind, type Hand } from './fingers';

export interface Point {
  x: number;
  y: number;
}

interface Box {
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

export interface FingerReach extends Finger {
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
  const y = key.top + key.height * 0.68 + 4 * sy;
  return {
    ...finger,
    offset: { x: ((x - restX) / sx) * (right ? -1 : 1), y: (y - frame.top) / sy - tip.y },
  };
}

export const REST = { x: 0, y: 0 };
export const REACH_MS = 145;
export const STROKE_MS = REACH_MS + 135;

// contact 从基准位的 0 变为指尖落键时的 1。
export const REST_TOUCH = { ...REST, contact: 0 };
export interface FingerStroke {
  start: number;
  from: typeof REST_TOUCH;
  to: Point;
}

/** 同指连按时，从上一个动作此刻的位置转向新键，不积压动作。 */
export function strokePosition(stroke: FingerStroke, now: number) {
  const elapsed = Math.max(0, now - stroke.start);
  if (elapsed >= STROKE_MS) return REST_TOUCH;
  const going = elapsed < REACH_MS;
  const from = going ? stroke.from : stroke.to;
  const to = going ? stroke.to : REST;
  const t = going ? elapsed / REACH_MS : (elapsed - REACH_MS) / (STROKE_MS - REACH_MS);
  const eased = t * t * (3 - 2 * t);
  // 先略微抬指，再落到键面。连续敲同一键也有清楚的起落。
  const lift = going ? 4 * Math.sin(Math.PI * t) ** 2 : 0;
  return {
    x: from.x + (to.x - from.x) * eased,
    y: from.y + (to.y - from.y) * eased - lift,
    contact: going ? stroke.from.contact + (1 - stroke.from.contact) * eased : 1 - eased,
  };
}

// axis 从指根指向静止的指甲中心。按屏幕上实际的横纵比例计算指长。
function limitExtension(axis: Point, offset: Point, aspect: number): Point {
  const x = axis.x + offset.x;
  const y = axis.y + offset.y;
  const length = Math.hypot(x * aspect, y);
  const maxLength = 1.25 * Math.hypot(axis.x * aspect, axis.y);
  if (length <= maxLength) return offset;
  const scale = maxLength / length;
  return { x: x * scale - axis.x, y: y * scale - axis.y };
}

export function handPose(
  strokes: ReadonlyMap<FingerKind, FingerStroke>,
  now: number,
  axes: ReadonlyMap<FingerKind, Point>,
  aspect: number,
) {
  const fingers: Partial<Record<FingerKind, Point>> = {};
  const samples = Array.from(strokes, ([kind, stroke]) => {
    const tip = strokePosition(stroke, now);
    const axis = axes.get(kind)!;
    // 原地轻点时手掌静止。向上一排时手掌分担六成位移，超出指长上限的部分也由手掌补足。
    const share = 0.6 * Math.min(1, Math.max(0, (-tip.y - 6) / 54));
    const local = limitExtension(axis, { x: tip.x * (1 - share), y: tip.y * (1 - share) }, aspect);
    return { kind, axis, tip, palmX: tip.x - local.x, palmY: tip.y - local.y };
  });

  // 同手连打时，离落键时刻越近的手指权重越大。到达键面时采用该手指需要的掌位。
  const landing = samples.filter(({ tip }) => tip.contact === 1);
  const palm = { x: 0, y: 0 };
  let total = 0;
  for (const { tip, palmX, palmY } of landing.length ? landing : samples) {
    const weight = landing.length ? 1 : tip.contact / (1 - tip.contact);
    palm.x += weight * palmX;
    palm.y += weight * palmY;
    total += weight;
  }
  if (total) {
    palm.x /= total;
    palm.y /= total;
  }
  for (const { kind, axis, tip } of samples) {
    // 触键时指尖对准键面，回位后指尖随手掌移动。
    fingers[kind] = limitExtension(
      axis,
      {
        x: tip.x - palm.x * tip.contact,
        y: tip.y - palm.y * tip.contact,
      },
      aspect,
    );
  }
  return { palm, fingers };
}
