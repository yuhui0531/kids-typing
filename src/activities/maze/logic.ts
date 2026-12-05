// 三座由种子生成的岛，用实际提交的指令重放通关。by AI.Coding
import { seeded } from '../../content/lessons';
import type { Activity, ActivityResult } from '../types';
import { ahead, DIRECTIONS, parseProgram, turn, type Pose } from './commands';

export const MAZE_MS = 180_000;
export const MAX_PROGRAMS = 36;
const MS_PER_CHAR = 50;

export interface Island {
  size: number;
  floor: boolean[];
  start: Pose;
  stars: number[];
  exit: number;
}
export interface MazeTask {
  islands: Island[];
}
export interface Walk {
  pose: Pose;
  collected: number[];
  arrived: boolean;
}
export type Programs = [at: number, code: string][];

/** 保留整条折返小路，再在空位随机开出不会切断主路的岔口。 */
export function buildMaze(seed: number, params: unknown): MazeTask | null {
  if (params !== null) return null;
  const rng = seeded(seed);
  const islands = [5, 6, 7].map((size, level): Island => {
    const floor = Array<boolean>(size * size).fill(false);
    const rotations = Math.floor(rng() * 4);
    const mirror = rng() < 0.5;
    const west = rng() < 0.5 ? 0 : 1;
    const east = rng() < 0.5 ? size - 1 : size - 2;
    const shape = (x: number, y: number) => {
      if (mirror) x = size - 1 - x;
      for (let i = 0; i < rotations; i++) [x, y] = [size - 1 - y, x];
      return { x, y };
    };
    const cell = (x: number, y: number) => {
      const point = shape(x, y);
      const index = point.y * size + point.x;
      floor[index] = true;
      return index;
    };
    const start = { ...shape(west, 0), facing: ((mirror ? 3 : 1) + rotations) % 4 };
    const stars: number[] = [];
    let exit = 0;
    for (let row = 0; row < level + 2; row++) {
      const end = row % 2 === 0 ? east : west;
      for (let x = west; x <= east; x++) cell(x, row * 2);
      exit = cell(end, row * 2);
      if (row < level + 1) {
        if (row === 0 || row === level) stars.push(exit);
        cell(end, row * 2 + 1);
      }
    }
    const openings = floor.map((_, i) => ({ i, order: rng() })).sort((a, b) => a.order - b.order);
    for (const { i } of openings.slice(0, size * 3)) {
      if (floor[i]) continue;
      const x = i % size;
      const y = Math.floor(i / size);
      const neighbors = DIRECTIONS.filter(({ dx, dy }) => {
        const nx = x + dx;
        const ny = y + dy;
        return nx >= 0 && nx < size && ny >= 0 && ny < size && floor[ny * size + nx];
      });
      if (neighbors.length === 1) floor[i] = true;
    }
    return { size, floor, start, stars, exit };
  });
  return { islands };
}

/** 每座岛的起点、方向及星星都来自本局任务。 */
export function startWalk(island: Island): Walk {
  return { pose: island.start, collected: [], arrived: false };
}

/** 边界以外和水格都不可落脚。 */
export function walkable(island: Island, { x, y }: Pose) {
  return (
    x >= 0 && x < island.size && y >= 0 && y < island.size && island.floor[y * island.size + x]
  );
}

/** 一段指令全部走得通才执行，冲出格子会保留原位置。 */
export function walkProgram(island: Island, walk: Walk, code: string, legacy = false) {
  const parsed = parseProgram(code, false, legacy);
  if ('error' in parsed) return parsed;
  let pose = walk.pose;
  const collected = new Set(walk.collected);
  for (const command of parsed.commands) {
    if (command.kind === 'turn') {
      pose = turn(pose, command.by);
      continue;
    }
    const jump = command.kind === 'jump';
    const steps = command.kind === 'go' ? command.steps : 1;
    for (let step = 0; step < steps; step++) {
      const next = ahead(pose, jump ? 2 : 1);
      if (!walkable(island, next))
        return { error: jump ? '跳的前面要有一块落脚地。' : '前面是海水，少走几格或转个弯。' };
      pose = next;
      const tile = pose.y * island.size + pose.x;
      if (island.stars.includes(tile)) collected.add(tile);
    }
  }
  const atExit = pose.y * island.size + pose.x === island.exit;
  return {
    chars: parsed.chars,
    walk: {
      pose,
      collected: [...collected],
      arrived: atExit && collected.size === island.stars.length,
    },
  };
}

/** 用可走格子找到下一颗星星或出口，只建议下一条指令。 */
export function nextDirection(island: Island, walk: Walk): string {
  const goal = new Set(island.stars.filter((i) => !walk.collected.includes(i)));
  if (!goal.size) goal.add(island.exit);
  const { size } = island;
  const { pose } = walk;
  const queue = [{ ...pose, route: [] as number[] }];
  const seen = new Set([pose.y * size + pose.x]);
  for (const current of queue) {
    const tile = current.y * size + current.x;
    if (goal.has(tile) && current.route.length) {
      const facing = current.route[0]!;
      const diff = (facing - pose.facing + 4) % 4;
      if (diff) return diff === 3 ? 'turn left' : diff === 2 ? 'turn back' : 'turn right';
      const bend = current.route.findIndex((dir) => dir !== facing);
      return `go ${bend < 0 ? current.route.length : bend}`;
    }
    for (let facing = 0; facing < DIRECTIONS.length; facing++) {
      const next = ahead({ ...current, facing });
      const index = next.y * size + next.x;
      if (!walkable(island, next) || seen.has(index)) continue;
      seen.add(index);
      queue.push({ ...next, route: [...current.route, facing] });
    }
  }
  return '';
}

/** 分数只来自实际捡到的星星和出岛次数。 */
export function readMaze(task: MazeTask, evidence: unknown, ms: number, legacy = false) {
  if (
    !Array.isArray(evidence) ||
    evidence.length > MAX_PROGRAMS ||
    !Number.isFinite(ms) ||
    ms < 0 ||
    ms > MAZE_MS
  )
    return null;
  let level = 0;
  let walk = startWalk(task.islands[0]!);
  let chars = 0;
  let stars = 0;
  let last = 0;
  for (const event of evidence) {
    if (!Array.isArray(event) || event.length !== 2) return null;
    const [at, code] = event;
    const island = task.islands[level];
    if (!island || !Number.isInteger(at) || at > ms || at >= MAZE_MS || typeof code !== 'string')
      return null;
    const result = walkProgram(island, walk, code, legacy);
    if ('error' in result || at < last + result.chars * MS_PER_CHAR) return null;
    last = at;
    chars += result.chars;
    stars += result.walk.collected.length - walk.collected.length;
    walk = result.walk;
    if (walk.arrived) {
      level++;
      if (task.islands[level]) walk = startWalk(task.islands[level]!);
    }
  }
  return {
    level,
    walk,
    chars,
    score: 120 * level + 30 * stars,
    done: level === task.islands.length,
  };
}

/** 未走完全程时，等计时结束再按走过的岛结算。 */
function verifyMaze(
  task: MazeTask,
  evidence: unknown,
  ms: number,
  legacy = false,
): ActivityResult | null {
  const result = readMaze(task, evidence, ms, legacy);
  const full = Array.isArray(evidence) && evidence.length === MAX_PROGRAMS;
  if (!result || (!result.done && !full && ms !== MAZE_MS)) return null;
  return { score: result.score, chars: result.chars, passed: result.level > 0 };
}

export const activity: Activity<MazeTask> = {
  id: 'maze',
  version: 2,
  versions: {
    1: { build: buildMaze, verify: (task, evidence, ms) => verifyMaze(task, evidence, ms, true) },
  },
  title: '小八走迷宫',
  icon: '🧭',
  desc: '打指令带小八过三座岛，捡星星找出口。',
  category: 'play',
  unlock: (ctx) => ctx.cleared('5-5'),
  legacyUnlock: (ctx) => ctx.cleared('4-1'),
  unlockHint: '通关 5-5 后开放',
  scoring: 'replay',
  durationMs: MAZE_MS,
  ranked: true,
  replay: { build: buildMaze, verify: verifyMaze },
  coins: {
    perRun: ({ score, passed }) => (passed ? Math.min(12, 2 + Math.floor(score / 60)) : 0),
    dailyFullCap: 2,
  },
};
