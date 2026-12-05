// 指法观察只在练习页内存配对，结算只带走汇总。by AI.Coding
import { fingerFor, fingerIdFor, keyFor, type FingerId } from './fingers';
import { KEY_CENTERS } from './layout';
import { median } from './scoring';

export const POSTURE = {
  maxGapMs: 3000,
  maxHoldMs: 2000,
  minPairs: 35,
  minAlternating: 15,
  minSameHand: 10,
  near: 2,
  far: 5,
  rollover: 0.08,
  altRatio: 1.08,
  distRatio: 1.35,
  distanceGapMs: 120,
  wordStartRatio: 1.6,
  slowFingerRatio: 2.2,
  minFingerSamples: 8,
} as const;

export const POSTURE_FLAGS = ['ok', 'peek', 'hunt', 'unknown'] as const;

export interface Posture {
  v: 1;
  pairs: number;
  altRatio: number;
  distRatio: number;
  rollover: number;
  wordStartRatio: number;
  slowFinger?: FingerId;
  shiftWrongSide: number;
  flag: (typeof POSTURE_FLAGS)[number];
}

export interface PostureCheck {
  at: number;
  lookedDown: boolean;
  fingers: FingerId[];
}

export const MAX_POSTURE_CHECKS = 10;

interface Stroke {
  code: string;
  down: number;
  up?: number;
}

interface Pair {
  previous: Stroke;
  next: Stroke;
}

const geometry = new Map(
  [...KEY_CENTERS].flatMap(([code, point]) => {
    const finger = fingerFor(code);
    const id = fingerIdFor(code);
    return finger && id ? [[code, { ...point, ...finger, id }] as const] : [];
  }),
);

/** 缺少对照时使用中性比值；计算时以 1ms 为时间精度下限。 */
const ratio = (a?: number, b?: number) =>
  a === undefined || b === undefined ? 1 : a / Math.max(1, b);

/** 用标准键位对应的手指估算节奏，缺少松键的样本无法判断交叠。 */
export function summarizePosture(pairs: readonly Pair[], shiftWrongSide = 0): Posture {
  const alt: number[] = [];
  const same: number[] = [];
  const far: number[] = [];
  const near: number[] = [];
  const starts: number[] = [];
  const inside: number[] = [];
  const fingers = new Map<FingerId, number[]>();
  let sampled = 0;
  let overlap = 0;
  let overlapPairs = 0;
  for (const { previous, next } of pairs) {
    if (previous.up === undefined) continue;
    const from = geometry.get(previous.code)!;
    const to = geometry.get(next.code)!;
    const iki = next.down - previous.down;
    const alternates = from.hand !== to.hand;
    const distance = Math.hypot(from.x - to.x, from.y - to.y);
    sampled++;
    if (from.id !== to.id) {
      overlapPairs++;
      if (next.down < previous.up) overlap++;
      (alternates ? alt : same).push(iki);
    }
    if (alternates && distance >= POSTURE.far) far.push(iki);
    if (distance <= POSTURE.near) near.push(iki);
    if (next.code !== 'Space') (previous.code === 'Space' ? starts : inside).push(iki);
    const times = fingers.get(to.id) ?? [];
    times.push(iki);
    fingers.set(to.id, times);
  }

  let slowFinger: FingerId | undefined;
  let slowRatio: number = POSTURE.slowFingerRatio;
  for (const [id, times] of fingers) {
    if (times.length < POSTURE.minFingerSamples || id.endsWith(':index')) continue;
    const index = fingers.get(id.startsWith('L:') ? 'L:index' : 'R:index');
    const speed = ratio(median(times), median(index ?? []));
    if (speed > slowRatio) {
      slowFinger = id;
      slowRatio = speed;
    }
  }

  const altRatio = ratio(median(alt), median(same));
  const farMs = median(far);
  const nearMs = median(near);
  const distRatio = ratio(farMs, nearMs);
  const rollover = overlapPairs ? overlap / overlapPairs : 0;
  const wordStartRatio = ratio(median(starts), median(inside));
  let flag: Posture['flag'] = 'ok';
  if (
    sampled < POSTURE.minPairs ||
    alt.length < POSTURE.minAlternating ||
    same.length < POSTURE.minSameHand
  )
    flag = 'unknown';
  else if (rollover <= POSTURE.rollover) {
    if (
      altRatio > POSTURE.altRatio &&
      distRatio > POSTURE.distRatio &&
      farMs !== undefined &&
      nearMs !== undefined &&
      farMs - nearMs > POSTURE.distanceGapMs
    )
      flag = 'hunt';
    else if (wordStartRatio > POSTURE.wordStartRatio) flag = 'peek';
  }
  return {
    v: 1,
    pairs: sampled,
    altRatio,
    distRatio,
    rollover,
    wordStartRatio,
    ...(slowFinger && { slowFinger }),
    shiftWrongSide,
    flag,
  };
}

/** 统计文本覆盖的标准手指，按主键映射，包含空格拇指。 */
export function fingerCoverage(keys: Iterable<string>): number {
  return new Set(
    [...keys].flatMap((key) => {
      const id = fingerIdFor(keyFor(key)?.code ?? '');
      return id ? [id] : [];
    }),
  ).size;
}

/** 只接收 Session 首次按对的字符，订正或暂停时由调用方切断相邻关系。 */
export class PostureTracker {
  private readonly held = new Map<string, Stroke>();
  private readonly pairs: Pair[] = [];
  private previous?: Stroke;
  shiftWrongSide = 0;

  /** 清掉丢失 keyup 的按住状态，已确认的样本仍可用于整局统计。 */
  private expire(t: number) {
    for (const [code, stroke] of this.held)
      if (t - stroke.down > POSTURE.maxHoldMs) this.held.delete(code);
  }

  /** 记录一次合格的字符键按下；重复的物理键和过长间隔不组成样本。 */
  down(code: string, t: number) {
    this.expire(t);
    const previous = this.previous;
    if (!geometry.has(code)) {
      this.breakPair();
      return;
    }
    const next = { code, down: t };
    this.held.set(code, next);
    this.previous = next;
    if (!previous || previous.code === code) return;
    const gap = t - previous.down;
    if (gap > 0 && gap < POSTURE.maxGapMs) this.pairs.push({ previous, next });
  }

  /** 按物理键匹配松键；被过滤的键没有对应样本。 */
  up(code: string, t: number) {
    this.expire(t);
    const stroke = this.held.get(code);
    if (!stroke || t < stroke.down) return;
    stroke.up = t;
    this.held.delete(code);
  }

  /** 订正和其他中断不能把前后的首次按对字符拼成键对。 */
  breakPair() {
    this.previous = undefined;
  }

  /** 暂停、失焦或输入法切换后必须重新配对。 */
  reset() {
    this.held.clear();
    this.breakPair();
  }

  /** 只返回汇总值，不保存按键序列或时间戳。 */
  summary(): Posture {
    return summarizePosture(this.pairs, this.shiftWrongSide);
  }
}
