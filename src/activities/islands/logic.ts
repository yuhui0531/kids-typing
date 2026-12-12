// 海岛闯关与家庭接力共用的题面、草稿恢复和成绩重放。by AI.Coding
import { accuracy } from '../../engine/scoring';
import { ACTIVITY_MAX_MS, ISLAND_MAX_MS, type Activity, type ActivityReplay } from '../types';
import { challengeTracks } from './challenges';
export { ISLAND_MAX_MS } from '../types';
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
export function readParams(value: unknown, version?: number): IslandParams | null {
  if (version !== undefined && version !== 1 && version !== 2) return null;
  if (!isObject(value) || Object.keys(value).some((key) => !PARAMS.includes(key))) return null;
  const { island, level, difficulty, review, relay } = value;
  if (!isIndex(island) || !isIndex(level) || !isIndex(difficulty)) return null;
  const question = tracks[difficulty]?.[island]?.levels[level];
  if (!question) return null;
  const params = { island, level, difficulty };
  if ('review' in value) {
    const texts = [
      ...(version === 2 ? [] : [question[1]]),
      ...(version === 1 ? [] : [challengeTracks[difficulty]![island]!.levels[level]![1]]),
    ];
    if (
      'relay' in value ||
      typeof review !== 'string' ||
      !review.length ||
      review.length > 41 ||
      new Set(review).size !== review.length ||
      !texts.some((text) => [...review].every((key) => text.includes(key)))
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

/** 命中率按实际按键计，同一位置连错几次就记几次。 */
export function hitRate(correct: number, errors: number) {
  return correct ? Math.floor((100 * correct) / (correct + errors)) : 0;
}

/** 每四座岛提高要求，每组收尾是综合关，最后一关要求最高。 */
export function passTarget(params: IslandParams) {
  if (params.review) return 0;
  const milestone = params.level === 11 ? 2 : params.level % 4 === 3 ? 1 : 0;
  return Math.min(
    params.difficulty ? 97 : 94,
    (params.difficulty ? 94 : 90) + Math.floor(params.island / 4) + milestone,
  );
}

export function segmentTarget(params: IslandParams) {
  return Math.max(0, passTarget(params) - 5);
}

/** 仅为已过线的有效个人成绩评星。 */
export function starsFor(score: number, params: IslandParams) {
  if (params.review || params.relay || score < passTarget(params)) return 0;
  if (score === 100) return 3;
  return score >= Math.ceil((100 + passTarget(params)) / 2) ? 2 : 1;
}

/** 分段按目标位置切分，重复敲错仍落在当前段。界面与结算使用相同的边界。 */
export function islandSegments(text: string, payload: unknown) {
  const parts = Array.from({ length: 4 }, (_, i) => ({
    size: Math.ceil(((i + 1) * text.length) / 4) - Math.ceil((i * text.length) / 4),
    correct: 0,
    errors: 0,
    rate: 0,
  }));
  let pos = 0;
  if (Array.isArray(payload)) {
    for (const entry of payload) {
      if (pos >= text.length || !Array.isArray(entry)) break;
      const part = parts[Math.floor((pos * 4) / text.length)]!;
      if (entry[1] === text[pos]) {
        part.correct++;
        pos++;
      } else part.errors++;
    }
  }
  for (const part of parts) part.rate = hitRate(part.correct, part.errors);
  return parts;
}

/** 观测为 [活跃毫秒, 实际按键]。错键不跳字，按完最后一个目标后不能再追加事件。 */
function readKeys(text: string, payload: unknown, elapsedMs: number) {
  if (!text || !Number.isInteger(elapsedMs) || elapsedMs < 0 || elapsedMs > ISLAND_MAX_MS)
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

/** 旧题、旧判分只用于已有记录和存档。新版必须打完整关、总命中达标且四段都稳定。 */
function replay(version: 1 | 2): ActivityReplay<IslandTask> {
  const book = version === 1 ? tracks : challengeTracks;
  const limit = version === 1 ? ACTIVITY_MAX_MS : ISLAND_MAX_MS;
  return {
    build(_seed, value) {
      const params = readParams(value, version);
      if (!params) return null;
      const [title, text, tip] = book[params.difficulty]![params.island]!.levels[params.level]!;
      return { ...params, title, text: params.review?.repeat(2) ?? text, tip };
    },
    verify(task, payload, elapsedMs) {
      const result = readKeys(task.text, payload, elapsedMs);
      if (!result || elapsedMs > limit) return null;
      const { pos, errors, firstTryCorrect } = result;
      const complete = pos === task.text.length;
      if (!complete && elapsedMs < limit && pos + errors < MAX_ISLAND_KEYS) return null;
      const score = Math.floor((100 * pos) / (task.text.length + errors));
      const passed =
        complete &&
        (version === 1 ||
          !!task.review ||
          (pos >= 100 &&
            score >= passTarget(task) &&
            islandSegments(task.text, payload).every((part) => part.rate >= segmentTarget(task))));
      return {
        passed,
        chars: pos,
        score,
        typing: {
          firstTryCorrect,
          extraErrors: errors - (pos - firstTryCorrect),
          accuracy: accuracy(firstTryCorrect, pos),
        },
      };
    },
  };
}

export const activity: Activity<IslandTask> = {
  id: 'islands',
  version: 2,
  title: '海岛闯关',
  icon: '🏝️',
  desc: '每关上百键，四段都练稳。挑战三星，攒贝壳币换主题！',
  category: 'play',
  unlock: (ctx) => ctx.cleared('1-1'),
  unlockHint: '通关 1-1 后开放',
  scoring: 'replay',
  evidenceFields: { 1: { params: PARAMS }, 2: { params: PARAMS } },
  params: () => ({ island: 0, level: 0, difficulty: 0 }),
  uploadParams(value, ctx) {
    const params = readParams(value);
    if (!params) return false;
    const { relay } = params;
    return !relay || relay.members[relay.leg] === ctx.identity?.memberId;
  },
  replay: replay(2),
  versions: { 1: replay(1) },
  coins: {
    perRun: ({ passed, chars, score }) =>
      passed && chars >= 100 ? (chars >= 140 ? 9 : 6) + (score === 100 ? 3 : 0) : 0,
    dailyFullCap: 10,
  },
  ranked: false,
  restartMode: 'round',
  hasMeaningfulAction: (payload) => Array.isArray(payload) && payload.length > 0,
};
