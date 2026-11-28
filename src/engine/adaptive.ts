// 逐键 EMA 统计与弱项加练选题（MVP 只看错误率）。

import { fingerFor, keyFor } from './fingers';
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

/** 用一次观测更新 EMA。样本少于窗口时用 1/(n+1)（即累计平均），之后按固定系数衰减。 */
export function updateKeyStat(prev: KeyStat | undefined, o: KeyObservation, now: number): KeyStat {
  const s: KeyStat = prev
    ? { ...prev, confusions: { ...prev.confusions } }
    : { emaErr: 0, emaMs: 0, n: 0, confusions: {}, updatedAt: now };
  const a = Math.max(ALPHA, 1 / (s.n + 1));
  s.emaErr += a * ((o.err ? 1 : 0) - s.emaErr);
  if (o.ms !== undefined)
    s.emaMs = s.n === 0 || s.emaMs === 0 ? o.ms : s.emaMs + a * (o.ms - s.emaMs);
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

/** 弱键：只在已学过的键里选，按错误率从高到低，忽略从没错过的键 */
export function weakKeys(
  stats: Readonly<Record<string, KeyStat>>,
  learned: Iterable<string>,
  k = 3,
): string[] {
  return [...new Set(learned)]
    .filter((key) => key !== ' ' && (stats[key]?.emaErr ?? 0) > 0)
    .sort((a, b) => stats[b]!.emaErr - stats[a]!.emaErr)
    .slice(0, k);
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
): { text: string; weak: string[] } {
  const learnedSet = new Set(learned);
  const weak = weakKeys(stats, learned);
  if (weak.length === 0) return { text: '', weak };
  const weight = (w: string) =>
    [...w].reduce((s, c) => s + (weak.includes(c) ? (stats[c]?.emaErr ?? 0) : 0), 0);
  const items = pool
    .filter((w) => w.length > 0 && [...w].every((c) => learnedSet.has(c)))
    .map((w) => ({ w, wt: weight(w) }))
    .filter((x) => x.wt > 0);

  const words: string[] = [];
  let len = 0;
  const push = (w: string) => {
    words.push(w);
    len += w.length + 1;
  };
  if (items.length >= 3) {
    const total = items.reduce((s, x) => s + x.wt, 0);
    while (len < targetLen) {
      let r = rng() * total;
      push((items.find((x) => (r -= x.wt) < 0) ?? items[items.length - 1]!).w);
    }
  } else {
    // 降级：弱键和同手食指基准键往返
    for (let i = 0; len < targetLen; i++) {
      const c = weak[i % weak.length]!;
      const home = fingerFor(keyFor(c)?.code ?? '')?.hand === 'L' ? 'f' : 'j';
      push(c === home ? `${c}${c}${c}` : `${c}${home}${c}`);
    }
  }
  return { text: words.join(' '), weak };
}
