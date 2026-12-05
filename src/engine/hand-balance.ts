// 英文练习的左右手配比，按字符对应的主键计数。by AI.Coding
import { fingerFor, keyFor, type Hand } from './fingers';

/** 空格和没有物理键映射的字符不参与左右手配比。 */
export function handOf(char: string): Hand | undefined {
  if (char !== ' ') return fingerFor(keyFor(char)?.code ?? '')?.hand;
}

export function handCounts(text: Iterable<string>) {
  const counts = { L: 0, R: 0 };
  for (const char of text) {
    const hand = handOf(char);
    if (hand) counts[hand]++;
  }
  return counts;
}

/** 默认两手均分，弱手加练时给该手六成的字符。 */
export const leftTarget = (weakHand?: Hand) =>
  weakHand === 'L' ? 0.6 : weakHand === 'R' ? 0.4 : 0.5;
export const inHandRange = (ratio: number, target: number) =>
  Math.abs(ratio - target) <= 0.05 + Number.EPSILON;

/** 只增删或替换完整素材，保留热身和指定键的最低出现次数。 */
export function balanceParts(
  parts: readonly string[],
  pool: readonly string[],
  options: {
    weakHand?: Hand;
    minLength: number;
    maxLength: number;
    required?: Readonly<Record<string, number>>;
    warmup?: string;
    fixedCount?: boolean;
  },
): string[] {
  const target = leftTarget(options.weakHand);
  const required = Object.entries(options.required ?? {});
  const count = (text: string) => {
    const { L, R } = handCounts(text);
    return {
      text,
      left: L,
      total: L + R,
      len: text ? text.length + 1 : 0,
      hits: required.map(([key]) => text.split(key).length - 1),
    };
  };
  const out = parts.map(count);
  const initial = count([options.warmup, ...parts].filter(Boolean).join(' '));
  let { left, total, len, hits } = initial;
  if (inHandRange(left / total, target) || !total) return [...parts];

  const empty = count('');
  const candidates = [...new Set(pool)].map(count);
  // 拼接和移除也按替换一组素材来计算，始终保留整组词。
  if (!options.fixedCount) candidates.push(empty);
  for (let step = 0; step < 20 && !inHandRange(left / total, target); step++) {
    let improvement = Math.abs(left / total - target);
    let choice: { i: number; add: typeof empty } | undefined;
    for (let i = 0; i < out.length + Number(!options.fixedCount); i++) {
      const remove = out[i] ?? empty;
      for (const add of candidates) {
        const length = len + add.len - remove.len - 1;
        if (length < options.minLength || length > options.maxLength) continue;
        const nextTotal = total + add.total - remove.total;
        const distance = Math.abs((left + add.left - remove.left) / nextTotal - target);
        if (!(distance < improvement - Number.EPSILON)) continue;
        if (required.some(([, n], j) => hits[j]! + add.hits[j]! - remove.hits[j]! < n)) continue;
        improvement = distance;
        choice = { i, add };
      }
    }
    if (!choice) break;
    const { i, add } = choice;
    const remove = out[i] ?? empty;
    out.splice(i, 1, ...(add.text ? [add] : []));
    left += add.left - remove.left;
    total += add.total - remove.total;
    len += add.len - remove.len;
    hits = hits.map((n, j) => n + add.hits[j]! - remove.hits[j]!);
  }
  return out.map(({ text }) => text);
}
