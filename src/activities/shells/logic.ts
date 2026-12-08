// 贝壳辨键的开局参数和成绩重放。by AI.Coding
import { seeded } from '../../content/lessons';
import type { Activity, ActivityEvidence, ActivityResult, Json } from '../types';

export const SHELL_MS = 30_000;
const BOX_SIZE = 10;
const LETTER = /^[a-z]$/;
export interface ShellTask {
  keys: [string, string];
  targets: string[];
}

/** 用同一个种子混排两盒，每盒十枚。 */
export function buildShells(
  seed: number,
  params: unknown,
  learned: readonly string[],
): ShellTask | null {
  if (!Array.isArray(params) || params.length !== 2) return null;
  const [a, b] = params;
  if (
    typeof a !== 'string' ||
    typeof b !== 'string' ||
    a === b ||
    ![a, b].every((key) => LETTER.test(key) && learned.includes(key))
  )
    return null;
  const rng = seeded(seed);
  const targets = [...Array<string>(BOX_SIZE).fill(a), ...Array<string>(BOX_SIZE).fill(b)];
  for (let i = targets.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [targets[i], targets[j]] = [targets[j]!, targets[i]!];
  }
  return { keys: [a, b], targets };
}

/** 观测为 [活跃毫秒, 实际按键]；错键不移动下一枚。 */
export function sortShells(task: ShellTask, evidence: unknown, elapsedMs: number) {
  if (!Array.isArray(evidence) || evidence.length > 250 || elapsedMs > SHELL_MS) return null;
  let index = 0;
  let last = -40;
  let wrong = 0;
  const boxes = new Map(task.keys.map((key) => [key, 0]));
  for (const event of evidence) {
    if (!Array.isArray(event) || event.length !== 2) return null;
    const [at, key] = event;
    if (
      !Number.isInteger(at) ||
      at < last + 40 ||
      at > elapsedMs ||
      typeof key !== 'string' ||
      !LETTER.test(key) ||
      index === task.targets.length
    )
      return null;
    last = at;
    if (key !== task.targets[index]) {
      wrong++;
      continue;
    }
    index++;
    boxes.set(key, boxes.get(key)! + 1);
  }
  return { index, boxes, wrong };
}

/** 只结算时间用完或贝壳收完的完整回合。 */
export function verifyShells(
  task: ShellTask,
  evidence: unknown,
  elapsedMs: number,
): ActivityResult | null {
  const sorted = sortShells(task, evidence, elapsedMs);
  if (!sorted || (elapsedMs < SHELL_MS && sorted.index < task.targets.length)) return null;
  return {
    score: Math.max(0, sorted.index * 10 - sorted.wrong * 2),
    chars: sorted.index,
    passed: [...sorted.boxes.values()].some((count) => count === BOX_SIZE),
  };
}

/** 一盒集齐后收藏该键对应的贝壳。 */
function shellBadges(record: ActivityEvidence, result: ActivityResult): string[] {
  if (!result.passed || !Array.isArray(record.params)) return [];
  const task = buildShells(record.seed, record.params, record.params as string[]);
  return task
    ? [...(sortShells(task, record.payload, SHELL_MS)?.boxes ?? [])]
        .filter(([, count]) => count === BOX_SIZE)
        .map(([key]) => key)
    : [];
}

export const shells: Activity<ShellTask> = {
  id: 'shells',
  version: 2,
  versions: {
    1: {
      build: (seed, params, ctx) => buildShells(seed, params, ctx.learnedKeys),
      verify: verifyShells,
    },
  },
  title: '贝壳辨键',
  icon: '🐚',
  desc: '看字母，把贝壳放进对应的盒子。',
  category: 'learn',
  unlock: (ctx) => ctx.cleared('1-3'),
  unlockHint: '通关 1-3 后开放',
  harborPriority: (ctx) => (ctx.cleared('1-3') ? 10 : 0),
  scoring: 'replay',
  durationMs: SHELL_MS,
  replay: {
    build: (seed, params, ctx) => buildShells(seed, params, ctx.learnedKeys),
    verify: verifyShells,
  },
  params(ctx, stats) {
    const letters = ctx.learnedKeys.filter((key) => LETTER.test(key));
    const pairs = letters
      .filter((key) => (stats[key]?.n ?? 0) >= 10)
      .flatMap((key) =>
        letters
          .filter((other) => key !== other)
          .map((other) => ({
            key,
            other,
            count: stats[key]?.confusions[other] ?? 0,
          })),
      )
      .sort((a, b) => b.count - a.count);
    const top = pairs[0];
    const weak = letters
      .filter((key) => (stats[key]?.n ?? 0) >= 10)
      .sort((a, b) => (stats[b]?.emaErr ?? 0) - (stats[a]?.emaErr ?? 0));
    return top && top.count >= 3
      ? [top.key, top.other]
      : weak.length >= 2
        ? weak.slice(0, 2)
        : letters.slice(-2);
  },
  coins: {
    perRun: (result) => (result.passed ? 5 + Math.floor(result.score / 40) : 0),
    dailyFullCap: 2,
  },
  ranked: true,
  collections: {
    shell: {
      label: (id) => `${id.toUpperCase()} 贝壳`,
      earn: shellBadges,
      accepts: (id) => LETTER.test(id),
    },
  },
  suggest(ctx) {
    const pair = ctx.confusions.find(
      ({ key, pressed }) =>
        key !== pressed &&
        [key, pressed].every((c) => LETTER.test(c) && ctx.learnedKeys.includes(c)),
    );
    if (!pair) return;
    const params: Json = [pair.key, pair.pressed];
    return {
      text: `${pair.key.toUpperCase()} 有 ${pair.count} 次按成 ${pair.pressed.toUpperCase()}，试试 30 秒辨键。`,
      label: '去辨认贝壳',
      params,
    };
  },
};

export { shells as activity };
