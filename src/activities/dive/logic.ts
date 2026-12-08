// 海底航线、漏氧和宝箱都从同一份按键证据重放。by AI.Coding
import { seeded } from '../../content/lessons';
import type { Activity, ActivityEvidence, ActivityResult } from '../types';
import { DIVE_WORDS, EVENTS, FISH } from './content';

export const DIVE_MS = 120_000;
export const MAX_OXYGEN = 60_000;
export const DIVE_MAX_KEYS = 480;
export const DIVE_KEY_GAP = 40;
const BASE_KEYS = 'asdfghjklqwertyuiop';
const NEW_KEYS = ['q', 'p'];
const KEY = /^[a-z]$/;
const AIR_PER_WORD = 6500;

type SeaEvent = (typeof EVENTS)[number];
type Fish = (typeof FISH)[number];
type Prompt =
  | { word: string; kind: 'air' }
  | { word: string; kind: 'reef' | 'ink' }
  | { word: string; kind: 'event'; event: SeaEvent }
  | { word: string; kind: 'chest'; fish: Fish };
export interface DiveTask {
  prompts: Prompt[];
}
export type DiveKeys = [at: number, key: string][];

interface DiveState {
  index: number;
  offset: number;
  chars: number;
  oxygen: number;
  pearls: number;
  fish: string[];
  done: boolean;
}

/** 每段航线依次补气、遇事件、过障碍、开宝箱。 */
export function buildDive(
  seed: number,
  weak: unknown,
  learned: readonly string[],
): DiveTask | null {
  if (
    typeof weak !== 'string' ||
    !KEY.test(weak) ||
    !learned.includes(weak) ||
    ![...BASE_KEYS].every((key) => learned.includes(key))
  )
    return null;
  const rng = seeded(seed);
  const pick = <T>(items: readonly T[]) => items[Math.floor(rng() * items.length)]!;
  const words = DIVE_WORDS.filter((word) => [...word].every((key) => BASE_KEYS.includes(key)));
  const fishOrder = [...FISH];
  for (let i = fishOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [fishOrder[i], fishOrder[j]] = [fishOrder[j]!, fishOrder[i]!];
  }
  const prompts = Array.from({ length: 42 }, (_, index): Prompt[] => {
    const focus = index % 2 === 0 ? weak : NEW_KEYS[index % 4 === 1 ? 0 : 1]!;
    // 已学弱键没有合适拼音时，仍可用同一键位做一次往返。
    const focused = words.filter((word) => word.includes(focus));
    return [
      { kind: 'air', word: pick(words) },
      { kind: 'air', word: pick(words) },
      { kind: 'event', word: pick(words), event: pick(EVENTS) },
      { kind: 'air', word: pick(words) },
      {
        kind: rng() < 0.5 ? 'reef' : 'ink',
        word: focused.length ? pick(focused) : `${focus}f${focus}`,
      },
      { kind: 'chest', word: pick(words), fish: fishOrder[index % FISH.length]! },
    ];
  }).flat();
  return { prompts };
}

/** 只在时间流逝时漏氧，错键不耗额外氧气，也不会跳过字母。 */
export function readDive(task: DiveTask, evidence: unknown, ms: number): DiveState | null {
  if (
    !Number.isFinite(ms) ||
    ms < 0 ||
    ms > DIVE_MS ||
    !Array.isArray(evidence) ||
    evidence.length > DIVE_MAX_KEYS
  )
    return null;
  let index = 0;
  let offset = 0;
  let chars = 0;
  let oxygen = MAX_OXYGEN;
  let pearls = 0;
  let multiplier = 1;
  let last = -DIVE_KEY_GAP;
  const fish = new Set<string>();
  for (const event of evidence) {
    if (!Array.isArray(event) || event.length !== 2) return null;
    const [at, key] = event;
    const prompt = task.prompts[index];
    if (
      !prompt ||
      !Number.isInteger(at) ||
      at < last + DIVE_KEY_GAP ||
      at > ms ||
      at >= DIVE_MS ||
      typeof key !== 'string' ||
      !KEY.test(key)
    )
      return null;
    oxygen -= at - Math.max(0, last);
    if (oxygen <= 0) return null;
    last = at;
    if (key !== prompt.word[offset]) continue;
    chars++;
    offset++;
    if (offset < prompt.word.length) continue;
    oxygen = Math.min(MAX_OXYGEN, oxygen + AIR_PER_WORD);
    if (prompt.kind === 'event') {
      oxygen = Math.min(MAX_OXYGEN, oxygen + prompt.event.oxygen);
      multiplier = prompt.event.multiplier;
    } else if (prompt.kind === 'chest') {
      fish.add(prompt.fish.id);
      pearls += 5 * multiplier;
      multiplier = 1;
    }
    index++;
    offset = 0;
  }
  oxygen = Math.max(0, oxygen - (ms - Math.max(0, last)));
  return {
    index,
    offset,
    chars,
    oxygen,
    pearls,
    fish: [...fish],
    done: oxygen === 0 || ms === DIVE_MS,
  };
}

/** 下潜结束后才结算，捞到第一只宝箱即可通过。 */
function verifyDive(task: DiveTask, evidence: unknown, ms: number): ActivityResult | null {
  const result = readDive(task, evidence, ms);
  if (!result || (!result.done && (!Array.isArray(evidence) || evidence.length !== DIVE_MAX_KEYS)))
    return null;
  return {
    score: result.chars + result.pearls * 5,
    chars: result.chars,
    passed: result.pearls > 0,
  };
}

/** 收藏从已验过的航线和开箱记录派生。 */
function earnedFish(record: ActivityEvidence, result: ActivityResult): string[] {
  if (!result.passed || typeof record.params !== 'string') return [];
  const task = buildDive(record.seed, record.params, [...BASE_KEYS, record.params]);
  return task ? (readDive(task, record.payload, DIVE_MS)?.fish ?? []) : [];
}

export const activity: Activity<DiveTask> = {
  id: 'dive',
  version: 2,
  versions: {
    1: {
      build: (seed, params, ctx) => buildDive(seed, params, ctx.learnedKeys),
      verify: verifyDive,
    },
  },
  title: '海底寻宝',
  icon: '🤿',
  desc: '打词给潜艇充氧，打开宝箱认识海里的鱼。',
  category: 'play',
  unlock: (ctx) => ctx.cleared('2-7'),
  unlockHint: '通关 2-7 后开放',
  harborPriority: (ctx) => (ctx.cleared('2-7') ? 14 : 0),
  scoring: 'replay',
  durationMs: DIVE_MS,
  ranked: true,
  params(ctx, stats) {
    return (
      ctx.learnedKeys
        .filter(
          (key) => KEY.test(key) && (stats[key]?.n ?? 0) >= 10 && (stats[key]?.emaErr ?? 0) > 0,
        )
        .sort((a, b) => stats[b]!.emaErr - stats[a]!.emaErr)[0] ?? 'p'
    );
  },
  replay: {
    build: (seed, params, ctx) => buildDive(seed, params, ctx.learnedKeys),
    verify: verifyDive,
  },
  coins: {
    perRun: ({ score, passed }) => (passed ? Math.min(12, 4 + Math.floor(score / 30)) : 0),
    dailyFullCap: 2,
  },
  collections: {
    fish: {
      label: (id) => FISH.find((fish) => fish.id === id)?.label ?? id,
      earn: earnedFish,
      accepts: (id) => FISH.some((fish) => fish.id === id),
    },
  },
};
