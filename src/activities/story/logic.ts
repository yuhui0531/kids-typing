// 海岛电台故事的任务构建、步骤重放与结局收藏纯逻辑。
import { STORY_SCRIPTS as LEGACY_SCRIPTS } from './legacy-v1';
import { seeded } from '../../content/lessons';
import {
  STORY_BY_ID,
  STORY_ENDINGS,
  STORY_SCRIPTS,
  type SceneMood,
  type ScriptId,
  type StoryEventTemplate,
  type StoryNodeDef,
} from '../../content/packs/stories';
import {
  ACTIVITY_MAX_MS,
  type Activity,
  type ActivityEvidence,
  type ActivityResult,
} from '../types';

export const STORY_MS = ACTIVITY_MAX_MS;
export const STORY_MIN_STEP_GAP_MS = 120;
export const STORY_MAX_STEPS = 40;
export const STORY_MIN_TIMEOUT_STEPS = 3;

export interface BuiltChoice {
  label: string;
  en: string;
  zh: string;
  to: string;
}

export interface BuiltNode {
  id: string;
  title: string;
  mood: SceneMood;
  text: string;
  choices: BuiltChoice[];
  ending?: NonNullable<StoryNodeDef['ending']>;
}

export interface BuiltScript {
  id: ScriptId;
  title: string;
  freq: string;
  tagline: string;
  color: string;
  start: string;
  event: StoryEventTemplate;
  nodes: Record<string, BuiltNode>;
}

export interface StoryTask {
  defaultScript: ScriptId;
  legacy?: boolean;
  scripts: Record<ScriptId, BuiltScript>;
}

export interface StoryPayload {
  scriptId: ScriptId;
  steps: [number, string][];
}

export interface StoryReplayState {
  script: BuiltScript;
  currentNode: BuiltNode;
  trail: string[];
  chars: number;
  score: number;
  ended: boolean;
  endingId?: string;
}

const SCRIPT_IDS = new Set<string>(STORY_SCRIPTS.map((s) => s.id));

function fillTemplate(raw: string, event: StoryEventTemplate): string {
  return raw
    .replaceAll('{weather}', event.weather)
    .replaceAll('{itemZh}', event.itemZh)
    .replaceAll('{codeWord}', event.codeWord);
}

/** 归一化指令：去首尾空格、折叠内部空白并转小写，中英文都适用。 */
export function normalizeStoryCommand(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** 用同一个 seed 确定性实例化全部 3 个剧本的事件模板。 */
export function buildStory(seed: number, params: unknown, legacy = false): StoryTask | null {
  let defaultScript: ScriptId = STORY_SCRIPTS[seed % STORY_SCRIPTS.length]!.id;
  if (params !== null && params !== undefined) {
    if (typeof params !== 'string' || !SCRIPT_IDS.has(params)) return null;
    defaultScript = params as ScriptId;
  }
  const rng = seeded(seed);
  const scripts = {} as Record<ScriptId, BuiltScript>;
  for (const def of legacy ? LEGACY_SCRIPTS : STORY_SCRIPTS) {
    const event = def.events[Math.floor(rng() * def.events.length)]!;
    const nodes: Record<string, BuiltNode> = {};
    for (const [id, node] of Object.entries(def.nodes)) {
      nodes[id] = {
        id: node.id,
        title: node.title,
        mood: node.mood,
        text: fillTemplate(node.text, event),
        choices: (node.choices ?? []).map((choice) => ({
          label: choice.label,
          en: fillTemplate(choice.en, event).toLowerCase(),
          zh: fillTemplate(choice.zh, event),
          to: choice.to,
        })),
        ...(node.ending && {
          ending: {
            ...node.ending,
            epilogue: fillTemplate(node.ending.epilogue, event),
          },
        }),
      };
    }
    scripts[def.id] = {
      id: def.id,
      title: def.title,
      freq: def.freq,
      tagline: def.tagline,
      color: def.color,
      start: def.start,
      event,
      nodes,
    };
  }
  return { defaultScript, scripts, legacy };
}

/** 匹配当前节点的候选行动（支持英文短指令或中文行动词）。 */
export function matchStoryChoice(node: BuiltNode, rawInput: string): BuiltChoice | undefined {
  const cmd = normalizeStoryCommand(rawInput);
  if (!cmd) return undefined;
  return node.choices.find(
    (choice) =>
      normalizeStoryCommand(choice.en) === cmd || normalizeStoryCommand(choice.zh) === cmd,
  );
}

/** 重放一条完整或进行中的电台故事路径，无效观测返回 null。 */
export function replayStory(
  task: StoryTask,
  payload: unknown,
  elapsedMs: number,
): StoryReplayState | null {
  if (
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    elapsedMs > STORY_MS ||
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  )
    return null;
  const { scriptId, steps } = payload as Record<string, unknown>;
  if (typeof scriptId !== 'string' || !SCRIPT_IDS.has(scriptId)) return null;
  if (!Array.isArray(steps) || steps.length > STORY_MAX_STEPS) return null;

  const script = task.scripts[scriptId as ScriptId];
  let current = script.nodes[script.start]!;
  const trail: string[] = [current.id];
  const visited = new Set<string>([current.id]);
  let lastAt = -STORY_MIN_STEP_GAP_MS;
  let chars = 0;
  let score = 0;

  for (const step of steps) {
    if (!Array.isArray(step) || step.length !== 2) return null;
    const [at, rawCmd] = step;
    if (
      !Number.isInteger(at) ||
      at < 0 ||
      at < lastAt + STORY_MIN_STEP_GAP_MS ||
      at > elapsedMs ||
      typeof rawCmd !== 'string' ||
      rawCmd.length > 60 ||
      current.ending
    )
      return null;
    const choice = matchStoryChoice(current, rawCmd);
    if (!choice) return null;
    const next = script.nodes[choice.to];
    if (!next) return null;
    const clean = normalizeStoryCommand(rawCmd);
    lastAt = at;
    chars += [...clean].length;
    score += visited.has(next.id) ? 5 : 25;
    visited.add(next.id);
    trail.push(next.id);
    current = next;
  }

  const ended = Boolean(current.ending);
  if (ended) {
    const speedBonus = Math.max(
      0,
      Math.floor((STORY_MS - (task.legacy ? elapsedMs : lastAt)) / 3000),
    );
    if (!task.legacy) score = 125;
    score += 100 + speedBonus;
  }

  return {
    script,
    currentNode: current,
    trail,
    chars,
    score,
    ended,
    endingId: current.ending?.id,
  };
}

/** 走到结局或时间耗尽都可结算，短失败局不记分。 */
export function verifyStory(
  task: StoryTask,
  payload: unknown,
  elapsedMs: number,
): ActivityResult | null {
  const replayed = replayStory(task, payload, elapsedMs);
  if (!replayed) return null;
  const stepsCount = replayed.trail.length - 1;
  if (!replayed.ended && elapsedMs < STORY_MS) return null;
  return {
    score: !replayed.ended && stepsCount < STORY_MIN_TIMEOUT_STEPS ? 0 : replayed.score,
    chars: replayed.chars,
    passed: replayed.ended,
  };
}

/** 从已重放的活动证据中提取抵达的结局 ID。 */
function storyEndingBadges(evidence: ActivityEvidence, result: ActivityResult): string[] {
  if (!result.passed) return [];
  const task = buildStory(evidence.seed, evidence.params, evidence.activityVer === 1);
  if (!task) return [];
  const replayed = replayStory(task, evidence.payload, STORY_MS);
  return replayed?.ended && replayed.endingId ? [replayed.endingId] : [];
}

/** 从 checkpoint 安全恢复当前进度。 */
export function restoreStoryPayload(checkpoint: unknown, fallbackScript: ScriptId): StoryPayload {
  if (!checkpoint || typeof checkpoint !== 'object' || Array.isArray(checkpoint)) {
    return { scriptId: fallbackScript, steps: [] };
  }
  const obj = checkpoint as Record<string, unknown>;
  const scriptId =
    typeof obj.scriptId === 'string' && SCRIPT_IDS.has(obj.scriptId)
      ? (obj.scriptId as ScriptId)
      : fallbackScript;
  const steps: [number, string][] = Array.isArray(obj.steps)
    ? obj.steps.filter(
        (s): s is [number, string] =>
          Array.isArray(s) && s.length === 2 && Number.isInteger(s[0]) && typeof s[1] === 'string',
      )
    : [];
  return { scriptId, steps };
}

export const story: Activity<StoryTask> = {
  id: 'story',
  version: 2,
  evidenceFields: { 1: { payload: ['scriptId', 'steps'] }, 2: { payload: ['scriptId', 'steps'] } },
  versions: { 1: { build: (seed, params) => buildStory(seed, params, true), verify: verifyStory } },
  title: '海岛电台故事',
  icon: '📻',
  desc: '收听海岛电台，打出行动指令决定故事结局。',
  category: 'play',
  unlock: (ctx) => ctx.cleared('6-4'),
  unlockHint: '通关 6-4 后开放',
  scoring: 'replay',
  durationMs: STORY_MS,
  replay: {
    build: (seed, params) => buildStory(seed, params),
    verify: verifyStory,
  },
  params: () => null,
  coins: {
    perRun: (result) => (result.passed ? 8 + Math.floor(result.score / 80) : 0),
    dailyFullCap: 2,
  },
  ranked: true,
  collections: {
    story: {
      label: (id) => STORY_ENDINGS.get(id)?.badgeTitle ?? `海岛结局 ${id}`,
      earn: storyEndingBadges,
      accepts: (id) => STORY_ENDINGS.has(id),
    },
  },
  harborPriority: (ctx) => (ctx.cleared('6-4') ? 25 : 0),
};

export { STORY_BY_ID, STORY_ENDINGS, STORY_SCRIPTS, story as activity };
export type { ScriptId };
