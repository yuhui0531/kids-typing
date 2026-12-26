// 「领航员路书」地图构建、逐行轨迹追踪与家庭共享快照校验。by AI.Coding
import { seeded } from '../../content/lessons';
import { ahead, DIRECTIONS, parseProgram, turn, type Pose } from '../maze/commands';
import { walkable, type Island } from '../maze/logic';
import {
  ACTIVITY_MAX_MS,
  type Activity,
  type ActivityContext,
  type ActivityResult,
  type FamilyItem,
} from '../types';

export type RouteMapKind = 'starter' | 'turn' | 'fix-xiaoba';
export type RouteBookMode = 'author' | 'repair';
export type RouteStepStatus = 'ok' | 'deviated' | 'syntax-error' | 'skipped';

export const ROUTE_RULES_VER = 1 as const;
export const ROUTE_MAX_LINES = 16;
export const ROUTE_MAX_LINE_CHARS = 48;
export const ROUTE_MAX_TITLE_CHARS = 30;
export const ROUTE_MAX_NOTE_CHARS = 60;
export const ROUTE_MAX_ITEMS = 100;
export const ROUTE_RECEIPT_MAX_ITEMS = 160;

const ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const VALID_MAP_KINDS = new Set<string>(['starter', 'turn', 'fix-xiaoba']);
const ROUTEBOOK_KEYS = new Set([
  'kind',
  'rootId',
  'rev',
  'mapSeed',
  'mapKind',
  'rulesVer',
  'title',
  'lines',
  'mode',
  'repairedFrom',
  'targetMemberId',
  'outcome',
]);
const RECEIPT_KEYS = new Set([
  'kind',
  'routeItemId',
  'rootId',
  'routeRev',
  'authorId',
  'followedLines',
  'reachedGoal',
  'reachedStep',
  'note',
]);

export interface XiaobaBrokenRoute {
  readonly id: string;
  readonly mapSeed: number;
  readonly title: string;
  readonly hint: string;
  readonly size: number;
  readonly start: Pose;
  readonly exit: readonly [number, number];
  readonly floorCoords: readonly (readonly [number, number])[];
  readonly brokenLines: readonly [string, string, string, string];
  readonly solutionLines: readonly [string, string, string, string];
}

/** 小八预先画错的 4 条指令草稿：恰有 1 条转弯或步数写错，改对这一条就能同起点到港。 */
export const XIAOBA_BROKEN_ROUTES: readonly XiaobaBrokenRoute[] = [
  {
    id: 'xiaoba-turn-1',
    mapSeed: 0,
    title: '小八的海湾拐弯路书',
    hint: '小八本来要左转进北边港口，第 3 条转弯好像画反啦。',
    size: 6,
    start: { x: 1, y: 3, facing: 0 },
    exit: [4, 0],
    floorCoords: [
      [1, 3],
      [2, 3],
      [3, 3],
      [4, 3],
      [4, 4],
      [4, 2],
      [4, 1],
      [4, 0],
    ],
    brokenLines: ['turn right', 'go 3', 'turn right', 'go 3'],
    solutionLines: ['turn right', 'go 3', 'turn left', 'go 3'],
  },
  {
    id: 'xiaoba-steps-1',
    mapSeed: 1,
    title: '小八的礁石直行路书',
    hint: '第 1 条步数写多啦，小八走过路口撞上礁石了。',
    size: 6,
    start: { x: 1, y: 5, facing: 0 },
    exit: [5, 3],
    floorCoords: [
      [1, 5],
      [1, 4],
      [1, 3],
      [1, 2],
      [2, 3],
      [3, 3],
      [4, 3],
      [5, 3],
    ],
    brokenLines: ['go 4', 'turn right', 'go 3', 'go 1'],
    solutionLines: ['go 2', 'turn right', 'go 3', 'go 1'],
  },
  {
    id: 'xiaoba-turn-2',
    mapSeed: 2,
    title: '小八的珊瑚湾路书',
    hint: '第 3 条转弯方向搞错，小八顺着南边死胡同开进海里了。',
    size: 6,
    start: { x: 4, y: 3, facing: 0 },
    exit: [1, 0],
    floorCoords: [
      [4, 3],
      [3, 3],
      [2, 3],
      [1, 3],
      [1, 4],
      [1, 2],
      [1, 1],
      [1, 0],
    ],
    brokenLines: ['turn left', 'go 3', 'turn left', 'go 3'],
    solutionLines: ['turn left', 'go 3', 'turn right', 'go 3'],
  },
  {
    id: 'xiaoba-steps-2',
    mapSeed: 3,
    title: '小八的浅滩跳跃路书',
    hint: '港口前有一格浅滩要靠 jump 跳过，第 3 条先停在岸边吧。',
    size: 6,
    start: { x: 0, y: 4, facing: 1 },
    exit: [2, 0],
    floorCoords: [
      [0, 4],
      [1, 4],
      [2, 4],
      [2, 3],
      [2, 2],
      [2, 0],
    ],
    brokenLines: ['go 2', 'turn left', 'go 3', 'jump'],
    solutionLines: ['go 2', 'turn left', 'go 2', 'jump'],
  },
];

export interface RouteStepTrace {
  lineIndex: number;
  line: string;
  status: RouteStepStatus;
  startPose: Pose;
  endPose: Pose;
  points: Pose[];
  error?: string;
  deviatedPose?: Pose;
}

export interface RouteTraceResult {
  steps: RouteStepTrace[];
  path: Pose[];
  finalPose: Pose;
  reachedGoal: boolean;
  reachedStep: number;
  totalLines: number;
  deviatedLine: number | null;
  deviatedPose: Pose | null;
  error: string | null;
}

export interface RouteBookOutcome {
  reachedGoal: boolean;
  reachedStep: number;
  totalLines: number;
}

export interface RouteBookRecord {
  kind: 'routebook';
  rootId: string;
  rev: number;
  mapSeed: number;
  mapKind: RouteMapKind;
  rulesVer: 1;
  title: string;
  lines: string[];
  mode: RouteBookMode;
  repairedFrom?: string[];
  targetMemberId?: string;
  outcome: RouteBookOutcome;
}

export interface RouteBookReceiptRecord {
  kind: 'routebook-receipt';
  routeItemId: string;
  rootId: string;
  routeRev: number;
  authorId: string;
  followedLines: string[];
  reachedGoal: boolean;
  reachedStep: number;
  note: string;
}

/** 校对地图规格参数，保证外部输入在传给构建函数前完全安全。 */
export function isValidRouteMapSpec(
  mapSeed: unknown,
  mapKind: unknown,
  rulesVer: unknown = ROUTE_RULES_VER,
): mapKind is RouteMapKind {
  return (
    rulesVer === ROUTE_RULES_VER &&
    typeof mapSeed === 'number' &&
    Number.isInteger(mapSeed) &&
    mapSeed >= 0 &&
    mapSeed <= 0xffffffff &&
    typeof mapKind === 'string' &&
    VALID_MAP_KINDS.has(mapKind)
  );
}

/** 返回与固定种子对应的「帮小八修路书」草稿与背景信息。 */
export function getXiaobaDraft(mapSeed: number): XiaobaBrokenRoute {
  const index = (Math.trunc(mapSeed) >>> 0) % XIAOBA_BROKEN_ROUTES.length;
  return XIAOBA_BROKEN_ROUTES[index]!;
}

/** 只有预设错误仍是唯一差异时才推荐修改行。增删行或改动其他指令后仅展示实际轨迹。 */
export function repairHintLine(draft: XiaobaBrokenRoute, lines: readonly string[]): number | null {
  if (lines.length !== draft.solutionLines.length) return null;
  const index = draft.brokenLines.findIndex((line, i) => line !== draft.solutionLines[i]);
  if (index < 0 || lines[index] === draft.solutionLines[index]) return null;
  return lines.every((line, i) => i === index || line === draft.solutionLines[i]) ? index : null;
}

function buildTransformedIsland(
  size: number,
  coords: readonly (readonly [number, number])[],
  rawStart: Pose,
  rawExit: readonly [number, number],
  rotations: number,
  mirror: boolean,
  deadEnd?: readonly [number, number],
): Island {
  const floor = Array<boolean>(size * size).fill(false);
  const shape = (x: number, y: number) => {
    let nx = mirror ? size - 1 - x : x;
    let ny = y;
    for (let i = 0; i < rotations; i++) [nx, ny] = [size - 1 - ny, nx];
    return { x: nx, y: ny };
  };
  const mark = (x: number, y: number) => {
    const p = shape(x, y);
    const index = p.y * size + p.x;
    floor[index] = true;
    return index;
  };
  for (const [x, y] of coords) mark(x, y);
  if (deadEnd) mark(deadEnd[0], deadEnd[1]);
  const exit = mark(rawExit[0], rawExit[1]);
  const startPos = shape(rawStart.x, rawStart.y);
  const mirroredFacing =
    mirror && rawStart.facing % 2 === 1 ? (rawStart.facing + 2) % 4 : rawStart.facing;
  const facing = (mirroredFacing + rotations) % 4;
  return {
    size,
    floor,
    start: { x: startPos.x, y: startPos.y, facing },
    stars: [],
    exit,
  };
}

/** 按确定性种子和航线类型生成可解的海岛航图。 */
export function buildRouteMap(
  mapSeed: number,
  mapKind: RouteMapKind,
  rulesVer: number = ROUTE_RULES_VER,
): Island {
  if (!isValidRouteMapSpec(mapSeed, mapKind, rulesVer)) {
    throw new RangeError('Invalid route-book map spec');
  }
  const seed = mapSeed >>> 0;

  if (mapKind === 'fix-xiaoba') {
    const route = getXiaobaDraft(seed);
    const floor = Array<boolean>(route.size * route.size).fill(false);
    for (const [x, y] of route.floorCoords) {
      floor[y * route.size + x] = true;
    }
    const exit = route.exit[1] * route.size + route.exit[0];
    floor[exit] = true;
    return {
      size: route.size,
      floor,
      start: { ...route.start },
      stars: [],
      exit,
    };
  }

  if (mapKind === 'starter') {
    const rng = seeded(seed ^ 0x51a7e1);
    const rotations = Math.floor(rng() * 4);
    const mirror = rng() < 0.5;
    const straight = seed % 3 === 0;
    if (straight) {
      return buildTransformedIsland(
        5,
        [
          [0, 2],
          [1, 2],
          [2, 2],
          [3, 2],
          [4, 2],
        ],
        { x: 0, y: 2, facing: 1 },
        [4, 2],
        rotations,
        mirror,
      );
    }
    return buildTransformedIsland(
      5,
      [
        [1, 1],
        [2, 1],
        [3, 1],
        [3, 2],
        [3, 3],
      ],
      { x: 1, y: 1, facing: 1 },
      [3, 3],
      rotations,
      mirror,
    );
  }

  // 'turn': 6×6 需要 2–3 次转向的航线
  const rng = seeded(seed ^ 0x7a2b9d);
  const rotations = Math.floor(rng() * 4);
  const mirror = rng() < 0.5;
  const variant = Math.floor(rng() * 3);
  if (variant === 0) {
    // Z 字形 3 次转向 + 1 个安全死胡同 (4, 1)
    return buildTransformedIsland(
      6,
      [
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 1],
        [3, 2],
        [3, 3],
        [4, 3],
        [5, 3],
        [5, 4],
        [5, 5],
      ],
      { x: 0, y: 1, facing: 1 },
      [5, 5],
      rotations,
      mirror,
      [4, 1],
    );
  }
  if (variant === 1) {
    // U 形 2 次转向 + 1 个安全死胡同 (5, 1)
    return buildTransformedIsland(
      6,
      [
        [1, 1],
        [2, 1],
        [3, 1],
        [4, 1],
        [4, 2],
        [4, 3],
        [4, 4],
        [3, 4],
        [2, 4],
        [1, 4],
      ],
      { x: 1, y: 1, facing: 1 },
      [1, 4],
      rotations,
      mirror,
      [5, 1],
    );
  }
  // 阶梯形 3 次转向 + 1 个安全死胡同 (0, 1)
  return buildTransformedIsland(
    6,
    [
      [0, 4],
      [0, 3],
      [0, 2],
      [1, 2],
      [2, 2],
      [2, 1],
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
    ],
    { x: 0, y: 4, facing: 0 },
    [5, 0],
    rotations,
    mirror,
    [0, 1],
  );
}

/** 从 island.start 严格逐行执行指令，定位首个偏航行号、偏航坐标与完整轨迹。 */
export function traceRouteBook(island: Island, lines: readonly string[]): RouteTraceResult {
  let pose: Pose = { ...island.start };
  const path: Pose[] = [{ ...pose }];
  const steps: RouteStepTrace[] = [];
  let deviatedLine: number | null = null;
  let deviatedPose: Pose | null = null;
  let error: string | null = null;
  let reachedStep = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex] ?? '';
    if (deviatedLine !== null) {
      steps.push({
        lineIndex,
        line,
        status: 'skipped',
        startPose: { ...pose },
        endPose: { ...pose },
        points: [],
      });
      continue;
    }

    const startPose: Pose = { ...pose };
    if (/[\r\n]/.test(line) || line.length > ROUTE_MAX_LINE_CHARS) {
      deviatedLine = lineIndex;
      deviatedPose = { ...pose };
      error = '这一行指令太长或换行了，改成一行短指令吧。';
      steps.push({
        lineIndex,
        line,
        status: 'syntax-error',
        startPose,
        endPose: { ...pose },
        points: [],
        error,
        deviatedPose,
      });
      continue;
    }

    const parsed = parseProgram(line, false, false);
    if ('error' in parsed) {
      deviatedLine = lineIndex;
      deviatedPose = { ...pose };
      error = parsed.error;
      steps.push({
        lineIndex,
        line,
        status: 'syntax-error',
        startPose,
        endPose: { ...pose },
        points: [],
        error,
        deviatedPose,
      });
      continue;
    }

    const points: Pose[] = [];
    let stepErr: string | undefined;
    let stepDeviatedPose: Pose | undefined;

    for (const command of parsed.commands) {
      if (command.kind === 'turn') {
        pose = turn(pose, command.by);
        points.push({ ...pose });
        path.push({ ...pose });
        continue;
      }
      const jump = command.kind === 'jump';
      const count = command.kind === 'go' ? command.steps : 1;
      for (let s = 0; s < count; s++) {
        const next = ahead(pose, jump ? 2 : 1);
        if (!walkable(island, next)) {
          const dirLabel = DIRECTIONS[pose.facing]?.label ?? '';
          stepErr = jump
            ? `向${dirLabel}跳的前面要有一块落脚地。`
            : `向${dirLabel}前面是海水或礁石，少走几格或转个弯。`;
          stepDeviatedPose = next;
          break;
        }
        pose = next;
        points.push({ ...pose });
        path.push({ ...pose });
      }
      if (stepErr) break;
    }

    if (stepErr) {
      deviatedLine = lineIndex;
      deviatedPose = stepDeviatedPose!;
      error = stepErr;
      steps.push({
        lineIndex,
        line,
        status: 'deviated',
        startPose,
        endPose: { ...pose },
        points,
        error: stepErr,
        deviatedPose,
      });
    } else {
      reachedStep = lineIndex + 1;
      steps.push({
        lineIndex,
        line,
        status: 'ok',
        startPose,
        endPose: { ...pose },
        points,
      });
    }
  }

  const finalTile = pose.y * island.size + pose.x;
  const reachedGoal =
    deviatedLine === null &&
    lines.length > 0 &&
    Boolean(walkable(island, pose)) &&
    finalTile === island.exit;

  return {
    steps,
    path,
    finalPose: pose,
    reachedGoal,
    reachedStep,
    totalLines: lines.length,
    deviatedLine,
    deviatedPose,
    error,
  };
}

/** 用 BFS 计算当前地图从起点到终点的最短参考指令，用于提示与自动可解验证。 */
export function suggestRouteLines(island: Island): string[] {
  const { size, start, exit } = island;
  const key = (p: Pose) => `${p.x},${p.y},${p.facing}`;
  const queue: { pose: Pose; cmds: string[] }[] = [{ pose: start, cmds: [] }];
  const seen = new Set([key(start)]);
  const candidates: { label: string; next: (p: Pose) => Pose | null }[] = [
    {
      label: 'go 1',
      next: (p) => {
        const n = ahead(p, 1);
        return walkable(island, n) ? n : null;
      },
    },
    {
      label: 'jump',
      next: (p) => {
        const n = ahead(p, 2);
        return walkable(island, n) ? n : null;
      },
    },
    { label: 'turn left', next: (p) => turn(p, -1) },
    { label: 'turn right', next: (p) => turn(p, 1) },
    { label: 'turn back', next: (p) => turn(p, 2) },
  ];

  for (const current of queue) {
    if (current.pose.y * size + current.pose.x === exit) {
      // 把连续的 go 1 合并成 go N，使参考指令更简洁自然。
      const merged: string[] = [];
      for (const cmd of current.cmds) {
        const prev = merged.at(-1);
        if (cmd === 'go 1' && prev?.startsWith('go ')) {
          const n = Number(prev.slice(3));
          if (n < 9) {
            merged[merged.length - 1] = `go ${n + 1}`;
            continue;
          }
        }
        merged.push(cmd);
      }
      return merged;
    }
    for (const c of candidates) {
      const next = c.next(current.pose);
      if (!next) continue;
      const k = key(next);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ pose: next, cmds: [...current.cmds, c.label] });
    }
  }
  return [];
}

function normalizeCmdLine(line: string): string {
  return line.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** 计算两份指令列表的行级编辑距离，用于验证 repair 只改了 1–2 行。 */
export function lineEditDistance(a: readonly string[], b: readonly string[]): number {
  const left = a.map(normalizeCmdLine);
  const right = b.map(normalizeCmdLine);
  const dp = Array.from({ length: left.length + 1 }, () => Array<number>(right.length + 1).fill(0));
  for (let i = 0; i <= left.length; i++) dp[i]![0] = i;
  for (let j = 0; j <= right.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= left.length; i++) {
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
    }
  }
  return dp[left.length]![right.length]!;
}

function validLinesArray(value: unknown, requireExecutable: boolean): value is string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > ROUTE_MAX_LINES) return false;
  for (const line of value) {
    if (
      typeof line !== 'string' ||
      line.length > ROUTE_MAX_LINE_CHARS ||
      /[\r\n]/.test(line) ||
      !line.trim()
    )
      return false;
    if (requireExecutable) {
      const parsed = parseProgram(line, false, false);
      if ('error' in parsed) return false;
    }
  }
  return true;
}

function hasOnlyKeys(obj: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(obj).every((k) => allowed.has(k));
}

/** 严格解析并验证一份不可变路书快照，不依赖外部状态，供共享存储与结算共用。 */
export function readRouteBook(value: unknown): RouteBookRecord | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const obj = value as Record<string, unknown>;
  if (!hasOnlyKeys(obj, ROUTEBOOK_KEYS)) return;
  const {
    kind,
    rootId,
    rev,
    mapSeed,
    mapKind,
    rulesVer,
    title,
    lines,
    mode,
    repairedFrom,
    targetMemberId,
    outcome,
  } = obj;

  if (kind !== 'routebook') return;
  if (typeof rootId !== 'string' || !ID.test(rootId)) return;
  if (typeof rev !== 'number' || !Number.isInteger(rev) || rev < 1 || rev > 1000) return;
  if (!isValidRouteMapSpec(mapSeed, mapKind, rulesVer)) return;
  if (typeof title !== 'string' || title.length > ROUTE_MAX_TITLE_CHARS * 2) return;
  const trimmedTitle = title.trim();
  if (!trimmedTitle || [...trimmedTitle].length > ROUTE_MAX_TITLE_CHARS) return;
  if (!validLinesArray(lines, true)) return;
  if (mode !== 'author' && mode !== 'repair') return;
  if (
    targetMemberId !== undefined &&
    (typeof targetMemberId !== 'string' || !ID.test(targetMemberId))
  )
    return;
  if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)) return;
  const { reachedGoal, reachedStep, totalLines } = outcome as Record<string, unknown>;
  if (
    typeof reachedGoal !== 'boolean' ||
    typeof reachedStep !== 'number' ||
    !Number.isInteger(reachedStep) ||
    reachedStep < 0 ||
    typeof totalLines !== 'number' ||
    totalLines !== lines.length
  )
    return;

  if (mode === 'author') {
    if (repairedFrom !== undefined) return;
  } else {
    if (!validLinesArray(repairedFrom, false)) return;
  }

  const island = buildRouteMap(mapSeed as number, mapKind, rulesVer as number);
  const traced = traceRouteBook(island, lines);
  if (
    traced.reachedGoal !== reachedGoal ||
    traced.reachedStep !== reachedStep ||
    traced.totalLines !== totalLines
  )
    return;

  if (mode === 'repair') {
    const before = traceRouteBook(island, repairedFrom as string[]);
    if (before.reachedGoal || !traced.reachedGoal) return;
    const diff = lineEditDistance(repairedFrom as string[], lines);
    if (diff < 1 || diff > 2) return;
  }

  return {
    kind: 'routebook',
    rootId,
    rev,
    mapSeed: mapSeed as number,
    mapKind,
    rulesVer: 1,
    title: trimmedTitle,
    lines: [...lines],
    mode,
    ...(repairedFrom !== undefined && { repairedFrom: [...(repairedFrom as string[])] }),
    ...(targetMemberId !== undefined && { targetMemberId }),
    outcome: { reachedGoal, reachedStep, totalLines },
  };
}

/** 严格解析并验证一份路书重走回执。 */
export function readRouteBookReceipt(value: unknown): RouteBookReceiptRecord | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const obj = value as Record<string, unknown>;
  if (!hasOnlyKeys(obj, RECEIPT_KEYS)) return;
  const {
    kind,
    routeItemId,
    rootId,
    routeRev,
    authorId,
    followedLines,
    reachedGoal,
    reachedStep,
    note,
  } = obj;

  if (kind !== 'routebook-receipt') return;
  if (typeof routeItemId !== 'string' || !ID.test(routeItemId)) return;
  if (typeof rootId !== 'string' || !ID.test(rootId)) return;
  if (
    typeof routeRev !== 'number' ||
    !Number.isInteger(routeRev) ||
    routeRev < 1 ||
    routeRev > 1000
  )
    return;
  if (typeof authorId !== 'string' || !ID.test(authorId)) return;
  if (!validLinesArray(followedLines, true)) return;
  if (typeof reachedGoal !== 'boolean') return;
  if (typeof reachedStep !== 'number' || !Number.isInteger(reachedStep) || reachedStep < 0) return;
  if (typeof note !== 'string' || note.length > ROUTE_MAX_NOTE_CHARS * 2) return;
  const trimmedNote = note.trim();
  if ([...trimmedNote].length > ROUTE_MAX_NOTE_CHARS) return;

  return {
    kind: 'routebook-receipt',
    routeItemId,
    rootId,
    routeRev,
    authorId,
    followedLines: [...followedLines],
    reachedGoal,
    reachedStep,
    note: trimmedNote,
  };
}

/** 校验收件人回执是否忠实绑定某一不可变路书版本并符合同图同起点重放结果。 */
export function validateReceiptAgainstSource(
  receipt: RouteBookReceiptRecord,
  senderMemberId: string,
  sourceItem: FamilyItem | undefined,
  expectedFamilyId?: string,
): boolean {
  if (!sourceItem || sourceItem.deleted || sourceItem.type !== 'routebook') return false;
  if (expectedFamilyId !== undefined && sourceItem.familyId !== expectedFamilyId) return false;
  if (sourceItem.memberId !== receipt.authorId || receipt.authorId === senderMemberId) return false;
  const source = readRouteBook(sourceItem.json);
  if (!source) return false;
  if (source.targetMemberId !== undefined && source.targetMemberId !== senderMemberId) return false;
  if (source.rootId !== receipt.rootId || source.rev !== receipt.routeRev) return false;
  if (
    receipt.followedLines.length !== source.lines.length ||
    !receipt.followedLines.every((line, i) => line === source.lines[i])
  )
    return false;
  const island = buildRouteMap(source.mapSeed, source.mapKind, source.rulesVer);
  const traced = traceRouteBook(island, receipt.followedLines);
  return traced.reachedGoal === receipt.reachedGoal && traced.reachedStep === receipt.reachedStep;
}

function countRouteChars(lines: readonly string[], extra = ''): number {
  const cmdChars = lines.reduce((sum, line) => sum + [...line.replace(/\s/gu, '')].length, 0);
  const extraChars = [...extra.trim()].length;
  return Math.min(5000, Math.max(1, cmdChars + extraChars));
}

function validateRouteBookCreation(payload: unknown, ctx: ActivityContext): ActivityResult | null {
  if (!ctx.identity || payload !== ctx.identity.runId || !ID.test(ctx.identity.runId)) {
    return null;
  }
  const item = ctx.familyItem(ctx.identity.runId);
  if (!item || item.deleted || item.memberId !== ctx.identity.memberId) return null;

  if (item.type === 'routebook') {
    const book = readRouteBook(item.json);
    if (!book) return null;
    return {
      score: 0,
      chars: countRouteChars(book.lines),
      passed: book.outcome.reachedGoal,
    };
  }

  if (item.type === 'routebook-receipt') {
    const receipt = readRouteBookReceipt(item.json);
    if (!receipt) return null;
    const source = ctx.familyItem(receipt.routeItemId);
    if (!validateReceiptAgainstSource(receipt, ctx.identity.memberId, source, item.familyId)) {
      return null;
    }
    return {
      score: 0,
      chars: countRouteChars(receipt.followedLines, receipt.note),
      passed: receipt.reachedGoal,
    };
  }

  return null;
}

export const routeBook: Activity<null> = {
  id: 'route-book',
  version: 1,
  title: '领航员路书',
  icon: '🗺️',
  desc: '写一份小八能照着走的路书，也能帮小八修好画偏的航线或留给家人重走。',
  category: 'family',
  unlock: (ctx) => ctx.cleared('3-6'),
  unlockHint: '通关 3-6 后开放',
  scoring: 'creative',
  durationMs: ACTIVITY_MAX_MS,
  dailyLimit: 20,
  ranked: false,
  coins: { perRun: () => 0, dailyFullCap: 0 },
  validateCreation: validateRouteBookCreation,
  familyItems: {
    routebook: {
      access: 'member',
      maxItems: ROUTE_MAX_ITEMS,
      validate(value, ctx) {
        if (ctx.previous) return false;
        const book = readRouteBook(value);
        if (!book) return false;
        if (
          book.targetMemberId !== undefined &&
          (book.targetMemberId === ctx.memberId || !ctx.hasMember(book.targetMemberId))
        )
          return false;
        return true;
      },
    },
    'routebook-receipt': {
      access: 'member',
      maxItems: ROUTE_RECEIPT_MAX_ITEMS,
      validate(value, ctx) {
        if (ctx.previous) return false;
        const receipt = readRouteBookReceipt(value);
        if (!receipt) return false;
        return validateReceiptAgainstSource(
          receipt,
          ctx.memberId,
          ctx.familyItem(receipt.routeItemId),
          ctx.familyId,
        );
      },
    },
  },
  harborPriority: (ctx) => (ctx.cleared('3-6') ? 15 : 0),
};

export { routeBook as activity };
