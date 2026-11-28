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
const REACH_MS = 145;
export const STROKE_MS = REACH_MS + 135;

export interface FingerStroke {
  start: number;
  from: Point;
  to: Point;
}

/** 同指连按时，从上一个动作此刻的位置转向新键，不积压动作。 */
export function strokePosition(stroke: FingerStroke, now: number): Point {
  const elapsed = Math.max(0, now - stroke.start);
  if (elapsed >= STROKE_MS) return REST;
  const going = elapsed < REACH_MS;
  const from = going ? stroke.from : stroke.to;
  const to = going ? stroke.to : REST;
  const t = going ? elapsed / REACH_MS : (elapsed - REACH_MS) / (STROKE_MS - REACH_MS);
  const eased = t * t * (3 - 2 * t);
  // 先略微抬指，再落到键面。连续敲同一键也有清楚的起落。
  const lift = going ? 4 * Math.sin(Math.PI * t) ** 2 : 0;
  return { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased - lift };
}
