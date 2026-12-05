// 画图是单独的创作入口，复用迷宫的指令语法。by AI.Coding
import type { Activity, ActivityContext, ActivityResult } from '../types';
import { ahead, codeSize, parseProgram, turn, type Pose } from '../maze/commands';

export const DRAW_SIZE = 9;
export const DRAW_MS = 120_000;
export const PATTERN_TYPE = 'maze-pattern';
export const PATTERN_CAP = 120;
export const DAILY_DRAWINGS = 1;

/** 画纸中央为起点，开笔后经过的格子会着色。 */
export function drawPattern(code: string, legacy = false) {
  const parsed = parseProgram(code, true, legacy);
  if ('error' in parsed) return parsed;
  let pose: Pose = { x: 4, y: 4, facing: 1 };
  let pen = false;
  const points = new Set<number>();
  for (const command of parsed.commands) {
    if (command.kind === 'turn') {
      pose = turn(pose, command.by);
    } else if (command.kind === 'paint') {
      pen = !pen;
      if (pen) points.add(pose.y * DRAW_SIZE + pose.x);
    } else {
      const steps = command.kind === 'go' ? command.steps : 1;
      for (let i = 0; i < steps; i++) {
        pose = ahead(pose, command.kind === 'jump' ? 2 : 1);
        if (pose.x < 0 || pose.x >= DRAW_SIZE || pose.y < 0 || pose.y >= DRAW_SIZE)
          return { error: '快走出画纸啦，少走几格或转个弯。' };
        if (pen) points.add(pose.y * DRAW_SIZE + pose.x);
      }
    }
  }
  return { points: [...points], chars: parsed.chars, pose };
}

/** 只收一个有颜色的图案，在服务端检查字段、大小和指令结构。 */
export function decodePattern(payload: unknown, legacy = false) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const { code } = payload as Record<string, unknown>;
  if (Object.keys(payload).length !== 1 || !codeSize(code)) return null;
  const pattern = drawPattern(code, legacy);
  return 'error' in pattern || !pattern.points.length ? null : { code, ...pattern };
}

/** 同一组着色格代表同一幅作品，书写格式和走法不影响判重。 */
export function patternKey(pattern: { points: readonly number[] }) {
  return [...pattern.points].sort((a, b) => a - b).join(',');
}

/** 创作只记有效指令字数，成绩列不参与榜单。 */
function validateCreation(payload: unknown): ActivityResult | null {
  const pattern = decodePattern(payload, true);
  return pattern ? { score: 0, chars: pattern.chars, passed: true } : null;
}

/** 只用本局新保存且着色至少四格的作品领币。 */
function validateNewDrawing(payload: unknown, ctx: ActivityContext): ActivityResult | null {
  const drawing = decodePattern(payload);
  const item = ctx.identity && ctx.familyItem(ctx.identity.runId);
  if (
    !drawing ||
    drawing.points.length < 4 ||
    item?.type !== PATTERN_TYPE ||
    item.deleted ||
    item.memberId !== ctx.identity?.memberId ||
    decodePattern(item.json)?.code !== drawing.code
  )
    return null;
  return { score: 0, chars: drawing.chars, passed: true };
}

export const activity: Activity = {
  id: 'maze-draw',
  version: 2,
  evidenceFields: { 1: { payload: ['code'] }, 2: { payload: ['code'] } },
  creativeVersions: { 1: validateCreation },
  title: '小八自由画图',
  icon: '🎨',
  desc: '用迷宫指令画一幅图，放进自己的图册。',
  category: 'create',
  unlock: (ctx) => ctx.cleared('5-5'),
  legacyUnlock: (ctx) => ctx.cleared('4-1'),
  unlockHint: '通关 5-5 后开放',
  scoring: 'creative',
  ranked: false,
  durationMs: DRAW_MS,
  dailyLimit: DAILY_DRAWINGS,
  validateCreation: validateNewDrawing,
  coins: { perRun: ({ passed }) => (passed ? 3 : 0), dailyFullCap: 1 },
  familyItems: {
    [PATTERN_TYPE]: {
      access: 'member',
      maxItems: PATTERN_CAP,
      maxBytes: 768,
      validate: (json) => decodePattern(json) !== null,
    },
  },
};
