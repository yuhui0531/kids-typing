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

/** 同一份素材的手别和长度可跨挑战快照复用。 */
export function partCounts(text: string) {
  const { L, R } = handCounts(text);
  return { text, left: L, total: L + R, len: text ? text.length + 1 : 0 };
}

/** 按本局弱键顺序记录各键命中数。 */
export function partHits(part: ReturnType<typeof partCounts>, keys: readonly string[]) {
  const { text, left, total, len } = part;
  return { text, left, total, len, hits: keys.map((key) => text.split(key).length - 1) };
}

type BalancePart = ReturnType<typeof partHits>;
type BalancePool = (missing: readonly number[]) => readonly BalancePart[];

/** 同一组缺键约束可跨位置和多次尝试复用，只保留每种配比和长度的第一项。 */
export function indexBalancePool(parts: readonly BalancePart[]): BalancePool {
  const byMissing = new Map<string, BalancePart[]>();
  const entries = parts.map((part) => ({
    part,
    signature: `${part.left},${part.total},${part.len}`,
  }));
  return (missing) => {
    const key = missing.join(',');
    const cached = byMissing.get(key);
    if (cached) return cached;
    const matching = new Map<string, BalancePart>();
    for (const { part, signature } of entries) {
      if (!matching.has(signature) && missing.every((n, i) => n <= part.hits[i]!))
        matching.set(signature, part);
    }
    const candidates = [...matching.values()];
    byMissing.set(key, candidates);
    return candidates;
  };
}

/** 只增删或替换完整素材，保留热身和指定键的最低出现次数。 */
export function balanceParts(
  parts: readonly string[],
  pool: readonly string[] | BalancePool,
  options: {
    weakHand?: Hand;
    minLength: number;
    maxLength: number;
    required?: Readonly<Record<string, number>>;
    warmup?: string;
    fixedCount?: boolean;
    partKeys?: readonly string[];
    preferVariety?: boolean;
  },
): string[] {
  const target = leftTarget(options.weakHand);
  const required = Object.entries(options.required ?? {});
  const keys = required.map(([key]) => key);
  const count = (text: string) => partHits(partCounts(text), keys);
  const initial = count([options.warmup, ...parts].filter(Boolean).join(' '));
  let { left, total, len, hits } = initial;
  if (inHandRange(left / total, target) || !total) return [...parts];

  const out = parts.map(count);
  const empty = count('');
  const indexed = typeof pool === 'function';
  const candidates = indexed ? [] : [...new Set(pool)].map(count);
  // 拼接和移除也按替换一组素材来计算，始终保留整组词。
  if (!indexed && !options.fixedCount) candidates.push(empty);
  const byKey = new Map(
    [...new Set(options.partKeys)].map((key) => [
      key,
      candidates.filter((part) => part.text.includes(key)),
    ]),
  );
  for (let step = 0; step < 20 && !inHandRange(left / total, target); step++) {
    const currentDistance = Math.abs(left / total - target);
    let best = currentDistance;
    let choice: { i: number; add: typeof empty } | undefined;
    const used = new Map<string, number>();
    const seen = new Set<string>();
    if (options.preferVariety)
      for (const { text } of out) used.set(text, (used.get(text) ?? 0) + 1);
    for (let i = 0; i < out.length + Number(!options.fixedCount); i++) {
      const remove = out[i] ?? empty;
      const key = options.partKeys?.[i];
      // 移除相同的词时，配比、命中数和重复惩罚相同，保留靠前的位置。
      const removal = key ? key + ' ' + remove.text : remove.text;
      if (seen.has(removal)) continue;
      seen.add(removal);
      const baseLength = len - remove.len - 1;
      const baseTotal = total - remove.total;
      const baseLeft = left - remove.left;
      const eligible = indexed
        ? pool(required.map(([, n], j) => Math.max(0, n - hits[j]! + remove.hits[j]!)))
        : key
          ? byKey.get(key)!
          : candidates;
      for (const add of eligible) {
        const length = baseLength + add.len;
        if (length < options.minLength || length > options.maxLength) continue;
        const distance = Math.abs((baseLeft + add.left) / (baseTotal + add.total) - target);
        if (!(distance < best - Number.EPSILON)) continue;
        // 配比仍须改善；近似同样好的替换优先选较少出现的词。
        const repeats = options.preferVariety ? (used.get(add.text) ?? 0) : 0;
        const rank = distance + Math.max(0, repeats - 1) * 0.002;
        if (!(rank < best - Number.EPSILON)) continue;
        if (!indexed && required.some(([, n], j) => hits[j]! + add.hits[j]! - remove.hits[j]! < n))
          continue;
        best = rank;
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
