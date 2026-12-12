// 海岛闯关与家庭接力共用的题面、草稿恢复和成绩重放。by AI.Coding
import { accuracy } from '../../engine/scoring';
import { ACTIVITY_MAX_MS, type Activity } from '../types';
import { tracks } from './content';

export type IslandParams = {
  island: number;
  level: number;
  difficulty: number;
  relay?: { id: string; members: string[]; leg: number };
  review?: string;
};
export type IslandTask = IslandParams & { title: string; text: string; tip: string };

export const MAX_ISLAND_KEYS = 480;
export const ISLAND_KEY = /^[a-z0-9;,. /]$/;
const PARAMS = ['island', 'level', 'difficulty', 'relay', 'review'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEMBER_ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** 接力固定本次出发顺序，错键回练只接受本关出现过的不重复目标键。 */
export function readParams(value: unknown): IslandParams | null {
  if (!isObject(value) || Object.keys(value).some((key) => !PARAMS.includes(key))) return null;
  const { island, level, difficulty, review, relay } = value;
  if (!isIndex(island) || !isIndex(level) || !isIndex(difficulty)) return null;
  const question = tracks[difficulty]?.[island]?.levels[level];
  if (!question) return null;
  const params = { island, level, difficulty };
  if ('review' in value) {
    const text = question[1];
    if (
      'relay' in value ||
      typeof review !== 'string' ||
      !review.length ||
      review.length > text.length ||
      new Set(review).size !== review.length ||
      [...review].some((key) => !text.includes(key))
    )
      return null;
    return { ...params, review };
  }
  if (!('relay' in value)) return params;
  if (!isObject(relay) || Object.keys(relay).length !== 3) return null;
  const { id, members, leg } = relay;
  if (
    typeof id !== 'string' ||
    !UUID.test(id) ||
    !Array.isArray(members) ||
    members.length < 2 ||
    members.length > 8 ||
    !isIndex(leg) ||
    leg >= members.length ||
    new Set(members).size !== members.length ||
    [...members].some((member) => typeof member !== 'string' || !MEMBER_ID.test(member))
  )
    return null;
  return { ...params, relay: { id, members: [...members], leg } };
}

/** 任务只从已登记的题库重建，回练将错键按第一次出错的顺序再敲两遍。 */
function buildTask(_seed: number, value: unknown): IslandTask | null {
  const params = readParams(value);
  if (!params) return null;
  const [title, text, tip] = tracks[params.difficulty]![params.island]!.levels[params.level]!;
  return { ...params, title, text: params.review?.repeat(2) ?? text, tip };
}

/** 观测为 [活跃毫秒, 实际按键]。错键不跳字，按完最后一个目标后不能再追加事件。 */
function readKeys(text: string, payload: unknown, elapsedMs: number) {
  if (!text || !Number.isInteger(elapsedMs) || elapsedMs < 0 || elapsedMs > ACTIVITY_MAX_MS)
    return null;
  const events = payload === null ? [] : payload;
  if (!Array.isArray(events) || events.length > MAX_ISLAND_KEYS) return null;
  let pos = 0;
  let last = 0;
  let errors = 0;
  let firstTryCorrect = 0;
  let retry = false;
  const missed = new Set<string>();
  for (const event of events) {
    if (!Array.isArray(event) || event.length !== 2 || pos === text.length) return null;
    const [at, key] = event;
    if (
      !Number.isInteger(at) ||
      at < last ||
      at > elapsedMs ||
      typeof key !== 'string' ||
      !ISLAND_KEY.test(key)
    )
      return null;
    last = at;
    const target = text[pos]!;
    if (target === key) {
      if (!retry) firstTryCorrect++;
      retry = false;
      pos++;
    } else {
      missed.add(target);
      retry = true;
      errors++;
    }
  }
  return { pos, missed: [...missed].join(''), errors, firstTryCorrect };
}

/** 练习页只需要当前位置和应回练的目标键。 */
export function replayKeys(text: string, payload: unknown, elapsedMs: number) {
  const result = readKeys(text, payload, elapsedMs);
  if (!result) return null;
  const { pos, missed, errors } = result;
  return { pos, missed, errors };
}

export const activity: Activity<IslandTask> = {
  id: 'islands',
  version: 1,
  title: '海岛闯关',
  icon: '🏝️',
  desc: '和小八穿过十二座岛，练指法、收贴纸，还能和家人接力。',
  category: 'play',
  unlock: (ctx) => ctx.cleared('1-1'),
  unlockHint: '通关 1-1 后开放',
  scoring: 'replay',
  evidenceFields: { 1: { params: PARAMS } },
  params: () => ({ island: 0, level: 0, difficulty: 0 }),
  uploadParams(value, ctx) {
    const params = readParams(value);
    if (!params) return false;
    const { relay } = params;
    return !relay || relay.members[relay.leg] === ctx.identity?.memberId;
  },
  replay: {
    build: buildTask,
    verify(task, payload, elapsedMs) {
      const result = readKeys(task.text, payload, elapsedMs);
      if (!result) return null;
      const { pos, errors, firstTryCorrect } = result;
      const passed = pos === task.text.length;
      if (!passed && elapsedMs < ACTIVITY_MAX_MS && pos + errors < MAX_ISLAND_KEYS) return null;
      return {
        passed,
        chars: pos,
        score: Math.floor((100 * pos) / (task.text.length + errors)),
        typing: {
          firstTryCorrect,
          // 已完成的每个错位已记一次失误，剩下的是重复敲错或超时时尚未改正的按键。
          extraErrors: errors - (pos - firstTryCorrect),
          accuracy: accuracy(firstTryCorrect, pos),
        },
      };
    },
  },
  coins: { perRun: () => 0, dailyFullCap: 0 },
  ranked: false,
  restartMode: 'round',
  hasMeaningfulAction: (payload) => Array.isArray(payload) && payload.length > 0,
};
