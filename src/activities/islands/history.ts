// 从家庭库中的有效成绩还原进度，避免给成员维护两套可合并的存档。by AI.Coding
import type { Profile, SessionRec } from '../../store/db';
import type { Repo } from '../../store/repo';
import type { Route } from '../../ui/state.svelte';
import { islandNames } from './content';
import { readParams, starsFor, type IslandParams } from './logic';

type Member = Pick<Profile, 'id' | 'name'> & Partial<Pick<Profile, 'createdAt'>>;
export function memberLabel(profile: Member, members: readonly Member[]) {
  const name = profile.name?.trim();
  // 拉取后的存储顺序和创建时的顺序可能不同，同名成员按加入时间编号。
  const position =
    [...members]
      .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id))
      .findIndex((m) => m.id === profile.id) + 1;
  if (!name) return '小船员 ' + position;
  return members.some((m) => m.id !== profile.id && m.name?.trim() === name)
    ? name + ' · ' + position
    : name;
}

function passed(row: SessionRec) {
  if (
    row.kind !== 'activity' ||
    row.refId !== 'islands' ||
    !row.complete ||
    !row.activityPassed ||
    row.suspicious ||
    row.syncRejection
  )
    return null;
  return readParams(row.activity?.params, row.activity?.activityVer);
}

export function soloMasks(rows: readonly SessionRec[], profileId: string, difficulty: number) {
  const masks: number[] = islandNames.map(() => 0);
  for (const row of rows) {
    if (row.profileId !== profileId) continue;
    const p = passed(row);
    if (p && !p.relay && !p.review && p.difficulty === difficulty)
      masks[p.island] = masks[p.island]! | (1 << p.level);
  }
  return masks;
}

/** 旧版贴纸单独保留。百键航线按最高星数逐关开放，乱序同步到达时不能跳过缺口。 */
export function voyageProgress(rows: readonly SessionRec[], profileId: string, difficulty: number) {
  const best = Array<number>(islandNames.length * 12).fill(0);
  for (const row of rows) {
    if (row.profileId !== profileId || row.activity?.activityVer !== 2 || row.score == null)
      continue;
    const params = passed(row);
    if (!params || params.review || params.relay || params.difficulty !== difficulty) continue;
    const index = params.island * 12 + params.level;
    best[index] = Math.max(best[index]!, starsFor(row.score, params));
  }
  const first = best.indexOf(0);
  const completed = first < 0 ? best.length : first;
  best.fill(0, completed);
  const masks = islandNames.map((_, i) => (1 << Math.max(0, Math.min(12, completed - i * 12))) - 1);
  const frontier = Math.min(completed, best.length - 1);
  return { best, masks, completed, frontier, totalStars: best.reduce((a, b) => a + b, 0) };
}

export async function readIslandHistory(repo: Repo, profileId: string, difficulty: number) {
  return soloMasks(await repo.listScoredActivities(profileId, 'islands'), profileId, difficulty);
}

export const earned = (mask: number, group: number) => ((mask >> (4 * group)) & 15) === 15;
export function nextStop(mask: number) {
  for (let i = 0; i < 12; i++) if (!(mask & (1 << i))) return i;
  return 0;
}

// 每个岛一颗家庭星，允许不同成员选不同难度，重复提交同一棒只计一次。
export function familyStars(rows: readonly SessionRec[], memberIds: readonly string[]) {
  const teams = new Map<string, number>();
  const stars = new Set<number>();
  for (const row of rows) {
    const params = passed(row);
    if (!params?.relay) continue;
    const { members, leg, id } = params.relay;
    if (members[leg] !== row.profileId || !members.every((m) => memberIds.includes(m))) continue;
    const key = JSON.stringify([id, members, params.island, params.level]);
    const mask = (teams.get(key) ?? 0) | (1 << leg);
    teams.set(key, mask);
    if (mask === (1 << members.length) - 1) stars.add(params.island);
  }
  return stars;
}

export type IslandRoute = Extract<Route, { name: 'islands' }>;
/** 暂停与结算都返回当前航线。接力换回首位成员时跟随本人的难度。 */
export function islandHome(params: IslandParams, from: IslandRoute['from']): IslandRoute {
  return {
    name: 'islands',
    from,
    island: params.island,
    difficulty: params.relay ? undefined : params.difficulty,
  };
}

export function islandRoute(
  params: IslandParams,
  from: IslandRoute['from'],
  resumeRunId?: string,
): Route {
  return {
    name: 'activity',
    id: 'islands',
    params,
    resume: true,
    resumeRunId,
    back: {
      label: '海岛',
      route: islandHome(params, from),
    },
  };
}
