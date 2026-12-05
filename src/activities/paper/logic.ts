// 群岛小报 / 故事卡片的每日命题、作品校验与家庭墙转换纯函数。
import { seeded } from '../../content/lessons';
import {
  PAPER_WHAT,
  PAPER_WHERE,
  PAPER_WHO,
  type PromptWord,
} from '../../content/packs/paper-prompts';
import { parseYmd, ymd } from '../../engine/time';
import {
  ACTIVITY_MAX_MS,
  type Activity,
  type ActivityResult,
  type FamilyItem,
  type Json,
} from '../types';

export const PAPER_MIN_CHARS = 30;
export const PAPER_MAX_CHARS = 150;
export const PAPER_MAX_TITLE = 24;
export const PAPER_MAX_STICKERS = 4;
export const PAPER_MIN_UNIQUE = 4;
export const PAPER_COINS = 10;

export const PAPER_FRAMES = [
  { id: 'wave', name: '碧海浪花', bg: '#e8f8fd', border: '#2e88b8', accent: '#3a9bef' },
  { id: 'coral', name: '珊瑚暖阳', bg: '#fff1ed', border: '#d95d4c', accent: '#ff7b6b' },
  { id: 'star', name: '星光夜湾', bg: '#f2edff', border: '#6c56b5', accent: '#ae95f0' },
  { id: 'post', name: '海岛航邮', bg: '#fff9e6', border: '#c9881b', accent: '#ffbe2e' },
  { id: 'forest', name: '椰风海藻', bg: '#ebf9f0', border: '#288f5e', accent: '#3fbf84' },
] as const;

export const PAPER_STAMPS = [
  { id: 'harbor', name: '群岛总邮局', mark: 'HARBOR POST', color: '#2b6cb0' },
  { id: 'sun', name: '晴空快报', mark: 'SUNNY EXPRESS', color: '#c46b14' },
  { id: 'wave', name: '潮汐特刊', mark: 'TIDE EDITION', color: '#1f8a70' },
  { id: 'octo', name: '小八监制', mark: 'OCTO PRESS', color: '#b8425e' },
] as const;

export const PAPER_STICKERS = [
  { id: 'octo', name: '小八' },
  { id: 'starfish', name: '海星' },
  { id: 'shell', name: '贝壳' },
  { id: 'lighthouse', name: '灯塔' },
  { id: 'boat', name: '小船' },
  { id: 'whale', name: '鲸鱼' },
  { id: 'crab', name: '螃蟹' },
  { id: 'palm', name: '椰树' },
  { id: 'rainbow', name: '彩虹' },
  { id: 'lantern', name: '星灯' },
] as const;

export type PaperFrameId = (typeof PAPER_FRAMES)[number]['id'];
export type PaperStampId = (typeof PAPER_STAMPS)[number]['id'];
export type PaperStickerId = (typeof PAPER_STICKERS)[number]['id'];

const FRAME_IDS = new Set<string>(PAPER_FRAMES.map((f) => f.id));
const STAMP_IDS = new Set<string>(PAPER_STAMPS.map((s) => s.id));
const STICKER_IDS = new Set<string>(PAPER_STICKERS.map((s) => s.id));

export interface PaperDraft {
  date: string;
  title: string;
  text: string;
  frame: PaperFrameId;
  stamp: PaperStampId;
  stickers: PaperStickerId[];
}

export interface PaperCreation extends PaperDraft {
  kind: 'paper';
  words: [string, string, string];
  shared: boolean;
  authorName: string;
}

export interface PaperCardItem {
  id: string;
  memberId: string;
  createdAt: number;
  updatedAt: number;
  data: PaperCreation;
}

/** 将文本规范化（去首尾空白、折叠连续空白）后统计字符数。 */
export function normalizePaperText(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function countPaperChars(text: string): number {
  const normalized = normalizePaperText(text);
  return normalized ? [...normalized].length : 0;
}

export function countUniquePaperChars(text: string): number {
  const compact = text.replace(/\s+/g, '').toLowerCase();
  return new Set([...compact]).size;
}

/** 按 UTC+8 日期确定性组合每日三词命题（角色 × 地点 × 趣物）。 */
export function dailyPrompts(dateYmd: string): [PromptWord, PromptWord, PromptWord] {
  const safeDate = parseYmd(dateYmd) !== null ? dateYmd : '2026-12-06';
  let hash = 2166136261;
  for (const ch of safeDate) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const rng = seeded(hash);
  const who = PAPER_WHO[Math.floor(rng() * PAPER_WHO.length)]!;
  const where = PAPER_WHERE[Math.floor(rng() * PAPER_WHERE.length)]!;
  const what = PAPER_WHAT[Math.floor(rng() * PAPER_WHAT.length)]!;
  return [who, where, what];
}

/** 检查正文和标题中用到了哪几个今日灵感词（中英文皆可点亮）。 */
export function matchPromptWords(
  title: string,
  text: string,
  prompts: readonly PromptWord[],
): boolean[] {
  const haystack = `${title} ${text}`.toLowerCase();
  return prompts.map(
    (word) => haystack.includes(word.zh.toLowerCase()) || haystack.includes(word.en.toLowerCase()),
  );
}

/** 创建默认草稿。 */
export function emptyPaperDraft(dateYmd: string): PaperDraft {
  return {
    date: parseYmd(dateYmd) !== null ? dateYmd : ymd(Date.now()),
    title: '',
    text: '',
    frame: 'wave',
    stamp: 'harbor',
    stickers: ['octo'],
  };
}

/** 从 checkpoint 恢复草稿，字段不合法时回退到默认值。 */
export function restorePaperDraft(raw: unknown, fallbackDate: string): PaperDraft {
  const base = emptyPaperDraft(fallbackDate);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  const date = typeof obj.date === 'string' && parseYmd(obj.date) !== null ? obj.date : base.date;
  const title = typeof obj.title === 'string' ? obj.title.slice(0, PAPER_MAX_TITLE) : '';
  const text = typeof obj.text === 'string' ? obj.text.slice(0, 400) : '';
  const frame =
    typeof obj.frame === 'string' && FRAME_IDS.has(obj.frame)
      ? (obj.frame as PaperFrameId)
      : base.frame;
  const stamp =
    typeof obj.stamp === 'string' && STAMP_IDS.has(obj.stamp)
      ? (obj.stamp as PaperStampId)
      : base.stamp;
  const stickers = Array.isArray(obj.stickers)
    ? ([
        ...new Set(
          obj.stickers.filter(
            (id): id is PaperStickerId => typeof id === 'string' && STICKER_IDS.has(id),
          ),
        ),
      ].slice(0, PAPER_MAX_STICKERS) as PaperStickerId[])
    : base.stickers;
  return { date, title, text, frame, stamp, stickers };
}

/** 校验群岛小报作品结构与字数，供客户端和服务端共用。 */
export function validatePaperPayload(payload: unknown): ActivityResult | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const obj = payload as Record<string, unknown>;
  if (typeof obj.date !== 'string' || parseYmd(obj.date) === null) return null;
  if (typeof obj.title !== 'string') return null;
  const title = normalizePaperText(obj.title);
  if (!title || [...title].length > PAPER_MAX_TITLE) return null;
  if (typeof obj.text !== 'string') return null;
  const chars = countPaperChars(obj.text);
  if (chars < PAPER_MIN_CHARS || chars > PAPER_MAX_CHARS) return null;
  if (countUniquePaperChars(obj.text) < PAPER_MIN_UNIQUE) return null;
  if (typeof obj.frame !== 'string' || !FRAME_IDS.has(obj.frame)) return null;
  if (typeof obj.stamp !== 'string' || !STAMP_IDS.has(obj.stamp)) return null;
  if (!Array.isArray(obj.stickers) || obj.stickers.length > PAPER_MAX_STICKERS) return null;
  const uniqueStickers = new Set<string>();
  for (const sticker of obj.stickers) {
    if (typeof sticker !== 'string' || !STICKER_IDS.has(sticker) || uniqueStickers.has(sticker))
      return null;
    uniqueStickers.add(sticker);
  }
  return { score: 0, chars, passed: true };
}

/** 打包为存入 family_items(creation) 的纯 JSON 对象。 */
export function toPaperCreation(
  draft: PaperDraft,
  shared: boolean,
  authorName: string,
): PaperCreation & Record<string, Json> {
  const prompts = dailyPrompts(draft.date);
  return {
    kind: 'paper',
    date: draft.date,
    title: normalizePaperText(draft.title),
    text: normalizePaperText(draft.text),
    words: [prompts[0].zh, prompts[1].zh, prompts[2].zh],
    frame: draft.frame,
    stamp: draft.stamp,
    stickers: [...draft.stickers],
    shared,
    authorName: authorName.trim().slice(0, 24) || '小岛作者',
  };
}

/** 从 family_items(creation) 安全解析出群岛小报作品，忽略非小报条目。 */
export function parsePaperCreation(item: FamilyItem): PaperCardItem | null {
  if (item.deleted || item.type !== 'creation') return null;
  const json = item.json;
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const obj = json as Record<string, unknown>;
  if (obj.kind !== 'paper') return null;
  if (!validatePaperPayload(obj)) return null;
  const date = obj.date as string;
  const fallbackWords = dailyPrompts(date).map((w) => w.zh) as [string, string, string];
  const words =
    Array.isArray(obj.words) &&
    obj.words.length === 3 &&
    obj.words.every((w) => typeof w === 'string' && w.length > 0 && w.length <= 20)
      ? (obj.words as [string, string, string])
      : fallbackWords;
  return {
    id: item.id,
    memberId: item.memberId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    data: {
      kind: 'paper',
      date,
      title: normalizePaperText(obj.title as string),
      text: normalizePaperText(obj.text as string),
      words,
      frame: obj.frame as PaperFrameId,
      stamp: obj.stamp as PaperStampId,
      stickers: [...(obj.stickers as PaperStickerId[])],
      shared: obj.shared === true,
      authorName:
        typeof obj.authorName === 'string' && obj.authorName.trim()
          ? obj.authorName.trim().slice(0, 24)
          : '小岛作者',
    },
  };
}

export const paper: Activity<null> = {
  id: 'paper',
  version: 1,
  evidenceFields: { 1: { payload: ['date', 'title', 'text', 'frame', 'stamp', 'stickers'] } },
  title: '群岛小报',
  icon: '🗞️',
  desc: '用今日三个灵感词，写一张带邮戳的故事卡片。',
  category: 'create',
  unlock: (ctx) => ctx.cleared('6-4'),
  unlockHint: '通关 6-4 后开放',
  scoring: 'creative',
  durationMs: ACTIVITY_MAX_MS,
  dailyLimit: 1,
  validateCreation: (payload) => validatePaperPayload(payload),
  coins: {
    perRun: (result) => (result.passed ? PAPER_COINS : 0),
    dailyFullCap: 1,
  },
  ranked: false,
  params: () => ymd(Date.now()),
  harborPriority: (ctx) => (ctx.cleared('6-4') ? 20 : 0),
};

export { paper as activity };
