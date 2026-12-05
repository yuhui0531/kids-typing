// 逐键 EMA 统计与弱项加练选题。by AI.Coding

import type { Hand } from './fingers';
import { balanceParts, handOf } from './hand-balance';
import type { KeyObservation } from './session';

export interface KeyStat {
  emaErr: number;
  emaMs: number;
  n: number;
  confusions: Record<string, number>;
  updatedAt: number;
}

/** 约等于"最近 200 次"的 EMA 系数 */
export const EMA_WINDOW = 200;
const ALPHA = 2 / (EMA_WINDOW + 1);
const MAX_EMA_SAMPLE_MS = 10000;

/** 用一次观测更新 EMA。样本少于窗口时用 1/(n+1)（即累计平均），之后按固定系数衰减。 */
export function updateKeyStat(prev: KeyStat | undefined, o: KeyObservation, now: number): KeyStat {
  const s: KeyStat = prev
    ? { ...prev, confusions: { ...prev.confusions } }
    : { emaErr: 0, emaMs: 0, n: 0, confusions: {}, updatedAt: now };
  const a = Math.max(ALPHA, 1 / (s.n + 1));
  s.emaErr += a * ((o.err ? 1 : 0) - s.emaErr);
  if (o.ms !== undefined) {
    // 离屏等待只在 EMA 中限幅，原始观测仍用于记录和重放。
    const ms = Math.min(o.ms, MAX_EMA_SAMPLE_MS);
    s.emaMs = s.n === 0 || s.emaMs === 0 ? ms : s.emaMs + a * (ms - s.emaMs);
  }
  for (const c of o.confusions) s.confusions[c] = (s.confusions[c] ?? 0) + 1;
  s.n++;
  s.updatedAt = now;
  return s;
}

export function applyObservations(
  stats: Readonly<Record<string, KeyStat>>,
  obs: readonly KeyObservation[],
  now: number,
): Record<string, KeyStat> {
  const out = { ...stats };
  for (const o of obs) out[o.key] = updateKeyStat(out[o.key], o, now);
  return out;
}

/** 赏金和普通加练按错误率选键；挑战还考虑速度和样本量，平分时先练最近学的键。 */
export function weakKeys(
  stats: Readonly<Record<string, KeyStat>>,
  learned: Iterable<string>,
  k = 3,
  by: 'errors' | 'familiarity' = 'errors',
): string[] {
  const keys = [...new Set(learned)].filter((key) => handOf(key));
  const errors = (key: string) => stats[key]?.emaErr ?? 0;
  if (by === 'errors')
    return keys
      .filter((key) => errors(key) > 0)
      .sort((a, b) => errors(b) - errors(a))
      .slice(0, k);
  const difficulty = (key: string) => {
    const s = stats[key];
    const ms = s?.emaMs || 700;
    return 2 * errors(key) + ms / (ms + 700) + (1 - Math.min((s?.n ?? 0) / 20, 1)) / 2;
  };
  return keys
    .reverse()
    .sort((a, b) => difficulty(b) - difficulty(a))
    .slice(0, k);
}

/** 没有错键时，兜底加练保留课程重点，普通加练也可针对偏慢的一只手。 */
export function drillWeakKeys(
  stats: Readonly<Record<string, KeyStat>>,
  learned: readonly string[],
  weakHand?: Hand,
  fallback: readonly string[] = [],
): string[] {
  const missed = weakKeys(stats, learned);
  if (missed.length) return missed;
  if (fallback.length) return [...fallback];
  return weakHand
    ? weakKeys(
        stats,
        learned.filter((key) => handOf(key) === weakHand),
        3,
        'familiarity',
      )
    : [];
}

/**
 * 生成加练文本：从素材库里挑只含已学键、且含弱键的音节/单词，按弱键权重抽取。
 * 素材不够时降级为弱键 + 基准键的往返练习（如 gfg）。
 */
export function buildDrill(
  stats: Readonly<Record<string, KeyStat>>,
  learned: readonly string[],
  pool: readonly string[],
  targetLen: number,
  rng: () => number = Math.random,
  {
    weakHand,
    fallback,
    focusKeys,
  }: {
    weakHand?: Hand;
    fallback?: readonly string[];
    focusKeys?: readonly string[];
  } = {},
): { text: string; weak: string[] } {
  const learnedSet = new Set(learned);
  const weak = focusKeys ? [...focusKeys] : drillWeakKeys(stats, learned, weakHand, fallback);
  if (weak.length === 0) return { text: '', weak };
  const focusSpace = focusKeys?.includes(' ') ?? false;
  const weight = (w: string) =>
    focusSpace ? 1 : [...w].reduce((s, c) => s + (weak.includes(c) ? stats[c]?.emaErr || 1 : 0), 0);
  const material = pool.filter(
    (w) =>
      w.length > 0 &&
      [...w].every((c) => learnedSet.has(c)) &&
      (!focusKeys ||
        (!/\s/.test(w) &&
          (focusSpace
            ? w.length <= 3
            : [...w].filter((c) => weak.includes(c)).length * 2 >= w.length))) &&
      (!weakHand || (w.length >= 2 && !/\s/.test(w))),
  );
  const items = material.map((w) => ({ w, wt: weight(w) })).filter((x) => x.wt > 0);

  const words: string[] = [];
  let len = 0;
  const push = (w: string) => {
    words.push(w);
    len += w.length + 1;
  };
  if (items.length >= (focusSpace ? 1 : 3)) {
    const total = items.reduce((s, x) => s + x.wt, 0);
    while (len < targetLen) {
      let r = rng() * total;
      push((items.find((x) => (r -= x.wt) < 0) ?? items[items.length - 1]!).w);
    }
  } else {
    // 降级：弱键和同手食指基准键往返
    for (let i = 0; len < targetLen; i++) {
      const c = weak[i % weak.length]!;
      const home = handOf(c) === 'L' ? 'f' : 'j';
      const other = learnedSet.has(home) ? home : c;
      push(`${c}${other}${c}`);
    }
  }
  if (weakHand) {
    const practiceKeys = learned.filter((key) => handOf(key));
    const pairs = weak.flatMap((key) => practiceKeys.map((other) => other + key + other));
    const original = words.join(' ');
    const required = Object.fromEntries(weak.map((key) => [key, Number(original.includes(key))]));
    // 优先用已学整词配平，词表稀疏时才依靠往返组合补充配比。
    return {
      text: balanceParts(words, [...material, ...pairs], {
        weakHand,
        minLength: targetLen - 1,
        maxLength: Math.max(targetLen + 10, original.length),
        required,
        preferVariety: true,
      }).join(' '),
      weak,
    };
  }
  return { text: words.join(' '), weak };
}
