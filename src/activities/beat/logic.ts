// 节拍时间轴、宽松判定及乐器解锁。by AI.Coding
import { seeded } from '../../content/lessons';
import type { Activity, ActivityResult } from '../types';
import { BEAT_WORDS, TEMPOS, TONES, type Tempo } from './content';

export const BEAT_MS = 75_000;
export const BEAT_WINDOW = 300;
export const BEAT_KEY_GAP = 45;
export const BEAT_MAX_KEYS = 450;
const KEY = /^[a-z]$/;

export interface BeatTask {
  words: string[];
  notes: string[];
}
export interface BeatTake {
  tempo: Tempo;
  start: number;
  hits: [at: number, key: string][];
}

/** 按种子抽出基准键节奏词，复习时仍用同一份曲谱。 */
export function buildBeat(
  seed: number,
  params: unknown,
  learned: readonly string[],
): BeatTask | null {
  if (params !== null) return null;
  const words = BEAT_WORDS.filter((word) => [...word].every((key) => learned.includes(key)));
  // 曲谱由 1-7 的基准键固定，稍后解锁的键不会改变旧存档。
  if (words.length !== BEAT_WORDS.length) return null;
  const rng = seeded(seed);
  const chart = Array.from({ length: 256 }, () => words[Math.floor(rng() * words.length)]!);
  return { words: chart, notes: [...chart.join('')] };
}

/** 慢拍仍得基础分，并将下一拍对齐到孩子刚才的节奏。 */
export function readBeat(task: BeatTask, evidence: unknown, ms: number, legacy = false) {
  if (!Number.isInteger(ms) || ms < 0 || ms > BEAT_MS) return null;
  if (evidence === null)
    return { chars: 0, score: 0, wordIndex: 0, offset: 0, next: null, streak: 0 };
  if (!evidence || typeof evidence !== 'object') return null;
  const { tempo, start, hits } = evidence as Record<string, unknown>;
  const period = TEMPOS.find((item) => item.id === tempo)?.period;
  if (
    !period ||
    typeof start !== 'number' ||
    !Number.isInteger(start) ||
    start < 0 ||
    start > ms ||
    start >= BEAT_MS ||
    !Array.isArray(hits) ||
    hits.length > BEAT_MAX_KEYS
  )
    return null;
  const maxNotes = Math.floor((BEAT_MS - start) / period);
  let chars = 0;
  let wordIndex = 0;
  let offset = 0;
  let score = 0;
  let next = start + period;
  let last = start - BEAT_KEY_GAP;
  let lastCorrect: number | undefined;
  let interval: number | undefined;
  let streak = 0;
  for (const event of hits) {
    if (!Array.isArray(event) || event.length !== 2) return null;
    const [at, key] = event;
    if (
      !Number.isInteger(at) ||
      at < last + BEAT_KEY_GAP ||
      at > ms ||
      at >= BEAT_MS ||
      typeof key !== 'string' ||
      !KEY.test(key)
    )
      return null;
    last = at;
    if (key !== task.notes[chars] || (!legacy && chars >= maxNotes)) continue;
    // 漏拍时沿曲谱前进；抢拍不能消耗一个尚未开始的拍点。
    if (!legacy && (at < next - BEAT_WINDOW || next > BEAT_MS)) continue;
    const aligned = legacy ? next : alignBeat(next, at, period);
    const onBeat = Math.abs(at - aligned) <= BEAT_WINDOW;
    const gap = lastCorrect === undefined ? undefined : at - lastCorrect;
    // 平稳的慢节奏也能拿稳定分，连打抢拍则始终只给基础分。
    const steady =
      gap !== undefined &&
      gap >= period - BEAT_WINDOW &&
      interval !== undefined &&
      Math.abs(gap - interval) <= BEAT_WINDOW;
    score += 5 + (onBeat ? 3 : 0) + (steady ? 3 : 0);
    streak = onBeat || steady ? streak + 1 : 0;
    next = legacy ? (onBeat ? next : at) + period : aligned + (onBeat ? period : 0);
    lastCorrect = at;
    interval = gap;
    chars++;
    if (++offset === task.words[wordIndex]?.length) {
      wordIndex++;
      offset = 0;
    }
  }
  return { chars, score, wordIndex, offset, next, streak };
}

/** 跳过已经错过的拍点，跟灯光使用同一条等间隔时间轴。 */
export function alignBeat(next: number, at: number, period: number) {
  return next + Math.max(0, Math.ceil((at - next - BEAT_WINDOW) / period)) * period;
}

/** 曲目计时结束或证据达到上限时结算。 */
function verifyBeat(
  task: BeatTask,
  evidence: unknown,
  ms: number,
  legacy = false,
): ActivityResult | null {
  const result = readBeat(task, evidence, ms, legacy);
  const full = (evidence as BeatTake | null)?.hits?.length === BEAT_MAX_KEYS;
  return (ms === BEAT_MS || full) && result
    ? { score: result.score, chars: result.chars, passed: result.chars >= 16 }
    : null;
}

/** 同一套判定决定界面乐器和可同步的收藏。 */
function earnedTones(result: ActivityResult): string[] {
  if (!result.passed) return [];
  return result.chars >= 24 && result.score >= result.chars * 8 ? ['wood', 'bass'] : ['wood'];
}

export const activity: Activity<BeatTask> = {
  id: 'beat',
  version: 2,
  evidenceFields: {
    1: { payload: ['tempo', 'start', 'hits'] },
    2: { payload: ['tempo', 'start', 'hits'] },
  },
  versions: {
    1: {
      build: (seed, params, ctx) => buildBeat(seed, params, ctx.learnedKeys),
      verify: (task, evidence, ms) => verifyBeat(task, evidence, ms, true),
    },
  },
  title: '潮汐节拍乐队',
  icon: '🥁',
  desc: '跟着灯光打字，敲出你自己的节拍。',
  category: 'play',
  unlock: (ctx) => ctx.cleared('1-7'),
  unlockHint: '通关 1-7 后开放',
  harborPriority: (ctx) => (ctx.cleared('1-7') ? 12 : 0),
  scoring: 'replay',
  durationMs: BEAT_MS,
  ranked: true,
  replay: {
    build: (seed, params, ctx) => buildBeat(seed, params, ctx.learnedKeys),
    verify: verifyBeat,
  },
  coins: {
    perRun: ({ score, passed }) => (passed ? Math.min(12, 4 + Math.floor(score / 70)) : 0),
    dailyFullCap: 2,
  },
  collections: {
    'beat-tone': {
      label: (id) => TONES.find((tone) => tone.id === id)?.label ?? id,
      earn: (_, result) => earnedTones(result),
      accepts: (id) => TONES.some((tone) => tone.id === id),
    },
  },
};
