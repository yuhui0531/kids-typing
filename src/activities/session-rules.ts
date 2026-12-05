// 共用活动外壳的取时和浏览存档规则。by AI.Coding
import type { Json } from './types';

/** 用单调时钟在两个界面刷新之间取按键时刻。 */
export function activityTime(elapsed: number, lastTick: number, now: number, limit: number) {
  return Math.min(limit, elapsed + Math.floor(Math.max(0, Math.min(1000, now - lastTick))));
}

/** 空闲浏览退出时无需恢复；有正文的草稿允许续写。 */
export function shouldSaveActivityDraft(id: string | undefined, payload: Json) {
  const data = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
  if (id === 'notes')
    return ['write', 'copy', 'reply'].includes(String(data?.mode)) && Boolean(data?.text);
  if (id === 'relay') return data?.writing === true && Boolean(data.text);
  return id !== 'lighthouse';
}
