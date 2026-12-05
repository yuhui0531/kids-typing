// 独立章节按页归档，并发续写都能留下。by AI.Coding
import { ACTIVITY_MAX_MS, type Activity, type FamilyItem } from '../types';

export const CHAPTER_MIN = 20;
export const CHAPTER_MAX = 120;
const ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
export const STARTERS = [
  '小八发现海边有一串发光的脚印。',
  '一艘纸船送来了没有署名的地图。',
  '今天，岛上的贝壳都会说悄悄话。',
];

/** 以 Unicode 字符计数，忽略首尾空白。 */
export function chapterLength(text: string) {
  return [...text.trim()].length;
}

/** 保持 thread/text 基本格式，page 给同时写的一页保留多个章节。 */
export function readChapter(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const { thread, text, page = 1 } = value as Record<string, unknown>;
  if (
    typeof thread !== 'string' ||
    !ID.test(thread) ||
    typeof text !== 'string' ||
    typeof page !== 'number' ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 160
  )
    return;
  const length = chapterLength(text);
  if (length >= CHAPTER_MIN && length <= CHAPTER_MAX && text.length <= 2 * CHAPTER_MAX)
    return { thread, text, page };
}

/** 页码相同的独立章节用 ID 稳定排序，服务器调整时间戳也不会换页。 */
export function books(items: readonly FamilyItem[]) {
  const groups = new Map<string, { id: string; memberId: string; text: string; page: number }[]>();
  for (const item of items) {
    if (item.deleted || item.type !== 'relay') continue;
    const chapter = readChapter(item.json);
    if (!chapter) continue;
    const pages = groups.get(chapter.thread) ?? [];
    pages.push({ id: item.id, memberId: item.memberId, text: chapter.text, page: chapter.page });
    groups.set(chapter.thread, pages);
  }
  return new Map(
    [...groups].map(([thread, pages]) => [
      thread,
      pages.sort((a, b) => a.page - b.page || a.id.localeCompare(b.id)),
    ]),
  );
}

export const activity: Activity = {
  id: 'relay',
  version: 1,
  title: '接力故事册',
  icon: '📖',
  desc: '写一小段，把故事交给下一位家人。',
  category: 'family',
  unlock: (ctx) => ctx.cleared('6-4'),
  unlockHint: '通关 6-4 后开放',
  scoring: 'creative',
  durationMs: ACTIVITY_MAX_MS,
  dailyLimit: 160,
  ranked: false,
  coins: { perRun: ({ passed }) => (passed ? 3 : 0), dailyFullCap: 1 },
  familyItems: {
    relay: {
      access: 'member',
      maxItems: 160,
      validate: (json, ctx) => !ctx.previous && !!readChapter(json),
    },
  },
  validateCreation(payload, ctx) {
    if (!ctx.identity || payload !== ctx.identity.runId || !ID.test(ctx.identity.runId))
      return null;
    const item = ctx.familyItem(payload);
    if (!item || item.type !== 'relay' || item.deleted || item.memberId !== ctx.identity.memberId)
      return null;
    const chapter = readChapter(item.json);
    return chapter ? { score: 0, chars: chapterLength(chapter.text), passed: true } : null;
  },
};
