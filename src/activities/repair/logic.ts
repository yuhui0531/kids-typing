// 港口报修：设备 × 故障 × 编号模板生成与按键/对侧 Shift 重放校验。
import { seeded } from '../../content/lessons';
import {
  FACILITIES,
  REPAIR_ENDINGS,
  REPAIR_SEPS,
  type FacilityId,
} from '../../content/packs/repair';
import { keyFor } from '../../engine/fingers';
import type { Activity, ActivityContext, ActivityResult, Json } from '../types';

export const REPAIR_MS = 120_000;
export const REPAIR_COUNT = 6;
const MAX_EVENTS = 320;
const MIN_GAP_MS = 35;

const DIGIT_ORDER = '0123456789';
const ALLOWED_SEPS = new Set<string>(REPAIR_SEPS);
const ALLOWED_ENDINGS = new Set<string>(REPAIR_ENDINGS);

export interface RepairParams {
  digits: string;
  seps: string;
  endings: string;
}

export interface RepairTicket {
  facilityId: FacilityId;
  name: string;
  symptom: string;
  code: string;
}

export interface RepairTask {
  tickets: RepairTicket[];
}

/** 观测元组：[活跃毫秒, 录入字符, Shift 状态(0无 1左 2右 3双)] */
export type RepairKeyEvent = [number, string, 0 | 1 | 2 | 3];

export interface RepairReplayState {
  ticketIndex: number;
  charIndex: number;
  repaired: number;
  chars: number;
  wrong: number;
  goodShifts: number;
  wrongShifts: number;
  score: number;
  done: boolean;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function uniqueChars(s: string): string {
  return [...new Set(s)].join('');
}

/** 根据当前已学键计算本局可用的数字、分隔符和结尾标点快照。 */
export function repairParamsFor(learnedKeys: readonly string[]): RepairParams {
  const learned = new Set(learnedKeys);
  const digits = [...DIGIT_ORDER].filter((d) => learned.has(d)).join('');
  const seps = REPAIR_SEPS.filter((s) => learned.has(s)).join('');
  const endings = REPAIR_ENDINGS.filter((e) => learned.has(e)).join('');
  return { digits, seps: seps || ' ', endings };
}

/** 校验开局参数均在已学键内，并用确定性种子生成 6 张港口报修工单。 */
export function buildRepair(
  seed: number,
  params: unknown,
  ctx: ActivityContext,
): RepairTask | null {
  if (!isObject(params)) return null;
  const { digits, seps, endings } = params;
  if (typeof digits !== 'string' || typeof seps !== 'string' || typeof endings !== 'string') {
    return null;
  }
  const learned = new Set(ctx.learnedKeys);
  const dChars = [...uniqueChars(digits)];
  const sChars = [...uniqueChars(seps)];
  const eChars = [...uniqueChars(endings)];
  if (
    dChars.length < 4 ||
    dChars.length > 10 ||
    !dChars.every((c) => c >= '0' && c <= '9' && learned.has(c)) ||
    sChars.length < 1 ||
    sChars.length > REPAIR_SEPS.length ||
    !sChars.every((c) => ALLOWED_SEPS.has(c) && learned.has(c)) ||
    eChars.length > REPAIR_ENDINGS.length ||
    !eChars.every((c) => ALLOWED_ENDINGS.has(c) && learned.has(c))
  ) {
    return null;
  }

  // 确认至少学过大写字母（4-1 已覆盖全部 A-Z）
  const hasUpper = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].every((c) => learned.has(c));
  if (!hasUpper) return null;

  const rng = seeded(seed);
  const pool = [...FACILITIES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }

  // 优先使用非空格标点分隔符，让孩子真正练到标点
  const preferredSeps = sChars.filter((c) => c !== ' ');
  const sepPool = preferredSeps.length ? preferredSeps : sChars;

  const tickets: RepairTicket[] = pool.slice(0, REPAIR_COUNT).map((fac, idx) => {
    const prefix = fac.codePrefix[Math.floor(rng() * fac.codePrefix.length)]!;
    const fault = fac.faults[Math.floor(rng() * fac.faults.length)]!;
    const status = fault.status[Math.floor(rng() * fault.status.length)]!;
    const digitLen = idx >= 3 ? 3 : 2;
    let num = '';
    for (let k = 0; k < digitLen; k++) {
      num += dChars[Math.floor(rng() * dChars.length)]!;
    }
    const sep = sepPool[Math.floor(rng() * sepPool.length)]!;
    const ending =
      eChars.length > 0 && (idx % 2 === 1 || idx === REPAIR_COUNT - 1)
        ? eChars[Math.floor(rng() * eChars.length)]!
        : '';
    const code = `${prefix}${num}${sep}${status}${ending}`;
    return {
      facilityId: fac.id,
      name: fac.name,
      symptom: fault.symptom,
      code,
    };
  });

  return { tickets };
}

/** 按物理 Shift 侧检查是否符合对侧 Shift 规范。 */
export function shiftMatch(
  expectedChar: string,
  shiftCode: 0 | 1 | 2 | 3,
): 'none' | 'ok' | 'wrong' {
  const target = keyFor(expectedChar);
  if (!target?.shift) return 'none';
  if (target.shift === 'ShiftLeft' && shiftCode === 1) return 'ok';
  if (target.shift === 'ShiftRight' && shiftCode === 2) return 'ok';
  if (shiftCode === 0) return 'none';
  return 'wrong';
}

/** 逐步重放按键记录，返回当前报修进度与得分。 */
export function replayRepair(
  task: RepairTask,
  evidence: unknown,
  elapsedMs: number,
  legacy = false,
): RepairReplayState | null {
  if (!Array.isArray(evidence) || evidence.length > MAX_EVENTS || elapsedMs > REPAIR_MS) {
    return null;
  }
  let ticketIndex = 0;
  let charIndex = 0;
  const gap = legacy ? MIN_GAP_MS : 0;
  let last = -gap;
  let chars = 0;
  let wrong = 0;
  let goodShifts = 0;
  let wrongShifts = 0;
  let score = 0;

  for (const ev of evidence) {
    if (!Array.isArray(ev) || ev.length !== 3) return null;
    const [at, key, shift] = ev;
    if (
      !Number.isInteger(at) ||
      at < last + gap ||
      at > elapsedMs ||
      typeof key !== 'string' ||
      key.length !== 1 ||
      (shift !== 0 && shift !== 1 && shift !== 2 && shift !== 3) ||
      ticketIndex >= task.tickets.length
    ) {
      return null;
    }
    last = at;
    const ticket = task.tickets[ticketIndex]!;
    const expected = ticket.code[charIndex]!;
    if (key !== expected) {
      wrong++;
      score = Math.max(0, score - 2);
      continue;
    }
    chars++;
    score += 10;
    const sm = shiftMatch(expected, shift);
    if (sm === 'ok') {
      goodShifts++;
      score += 4;
    } else if (sm === 'wrong') {
      wrongShifts++;
    }
    charIndex++;
    if (charIndex === ticket.code.length) {
      ticketIndex++;
      charIndex = 0;
      score += 30;
    }
  }

  return {
    ticketIndex,
    charIndex,
    repaired: ticketIndex,
    chars,
    wrong,
    goodShifts,
    wrongShifts,
    score,
    done: ticketIndex === task.tickets.length,
  };
}

/** 结算完整回合（修完全部 6 台或时间到）。至少修好 3 台即通过。 */
export function verifyRepair(
  task: RepairTask,
  evidence: unknown,
  elapsedMs: number,
  legacy = false,
): ActivityResult | null {
  const state = replayRepair(task, evidence, elapsedMs, legacy);
  if (!state) return null;
  if (!state.done && elapsedMs < REPAIR_MS) return null;
  const passed = state.repaired >= 3;
  const timeBonus =
    state.done && passed ? Math.min(60, Math.floor((REPAIR_MS - elapsedMs) / 2000)) : 0;
  return {
    score: state.score + timeBonus,
    chars: state.chars,
    passed,
  };
}

export const repairActivity: Activity<RepairTask> = {
  id: 'repair',
  version: 2,
  evidenceFields: {
    1: { params: ['digits', 'seps', 'endings'] },
    2: { params: ['digits', 'seps', 'endings'] },
  },
  versions: {
    1: {
      build: buildRepair,
      verify: (task, evidence, ms) => verifyRepair(task, evidence, ms, true),
    },
  },
  uploadParams: (params, ctx) => {
    const expected = repairParamsFor(ctx.learnedKeys);
    return (
      isObject(params) &&
      params.digits === expected.digits &&
      params.seps === expected.seps &&
      params.endings === expected.endings
    );
  },
  title: '港口报修',
  icon: '🔧',
  desc: '看故障牌录入设备编号和状态，一盏盏点亮港口设施！',
  category: 'learn',
  unlock: (ctx) => ctx.cleared('5-1'),
  unlockHint: '通关 5-1 后开放',
  scoring: 'replay',
  durationMs: REPAIR_MS,
  replay: {
    build: buildRepair,
    verify: verifyRepair,
  },
  params(ctx): Json {
    return repairParamsFor(ctx.learnedKeys) as unknown as Json;
  },
  coins: {
    perRun: (result) => (result.passed ? 6 + Math.min(6, Math.floor(result.score / 80)) : 0),
    dailyFullCap: 3,
  },
  ranked: true,
  harborPriority: (ctx) => (ctx.cleared('5-1') ? 15 : 0),
};

export { repairActivity as activity };
