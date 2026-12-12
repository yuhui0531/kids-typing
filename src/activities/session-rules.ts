// 共用活动外壳的取时和浏览存档规则。by AI.Coding
import { getXiaobaDraft } from './route-book/logic';
import type { Json } from './types';

/** 用单调时钟在两个界面刷新之间取按键时刻。 */
export function activityTime(elapsed: number, lastTick: number, now: number, limit: number) {
  return Math.min(limit, elapsed + Math.floor(Math.max(0, Math.min(1000, now - lastTick))));
}

function isPlainObj(value: Json | undefined): value is Record<string, Json> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sameStringList(a: unknown, b: unknown): boolean {
  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((item, i) => typeof item === 'string' && item === b[i])
  );
}

function hasRouteBookDraftEdits(data: Record<string, Json>): boolean {
  if (typeof data.receiptNote === 'string' && data.receiptNote.trim().length > 0) return true;

  const repair = isPlainObj(data.repair) ? data.repair : null;
  if (repair) {
    const seed = typeof repair.mapSeed === 'number' ? repair.mapSeed : 0;
    const baseline = getXiaobaDraft(seed);
    const lines = Array.isArray(repair.lines) ? repair.lines : [];
    const repairedFrom = Array.isArray(repair.repairedFrom)
      ? repair.repairedFrom
      : [...baseline.brokenLines];
    if (!sameStringList(lines, repairedFrom)) return true;
    if (typeof repair.title === 'string' && repair.title.trim() !== baseline.title) return true;
    if (repair.mapKind !== undefined && repair.mapKind !== 'fix-xiaoba') return true;
  }

  const author = isPlainObj(data.author) ? data.author : null;
  if (author) {
    if (typeof author.rev === 'number' && author.rev > 1) return true;
    const lines = Array.isArray(author.lines) ? author.lines : [];
    const untouchedLines = lines.length === 1 && (lines[0] === 'go 2' || lines[0] === 'go 1');
    if (!untouchedLines) return true;
    const title = typeof author.title === 'string' ? author.title.trim() : '';
    const defaultTitle = author.mapKind === 'turn' ? '海湾绕礁航线' : '我的海岛小路书';
    if (title !== defaultTitle) return true;
  }

  return false;
}

/** 空闲浏览退出时无需恢复；有正文的草稿允许续写。 */
export function shouldSaveActivityDraft(id: string | undefined, payload: Json) {
  if (id === 'islands') return Array.isArray(payload) && payload.length > 0;
  const data = isPlainObj(payload) ? payload : null;
  if (id === 'notes')
    return ['write', 'copy', 'reply'].includes(String(data?.mode)) && Boolean(data?.text);
  if (id === 'relay') return data?.writing === true && Boolean(data.text);
  if (id === 'route-book') return data ? hasRouteBookDraftEdits(data) : false;
  return id !== 'lighthouse';
}
