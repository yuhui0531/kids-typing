// 展示板共用的展品选择与排序规则。by AI.Coding
import { COLLECTIONS } from '../activities/index';
import { BADGES } from '../content/badges';
import { getBadgeStory } from '../content/island-badges';
import { SHOWCASE_LIMIT } from '../engine/member-appearance';

export interface ShowcaseItem {
  id: string;
  title: string;
  icon: string;
  story: string;
  collectionInfo?: string;
}

/** 两处展示板共用当前成员已获得的徽章和符合条件的图鉴藏品。 */
export function ownedShowcaseItems(owned: Readonly<Record<string, number>> = {}) {
  const items = new Map<string, ShowcaseItem>();
  for (const badge of BADGES) {
    if (!Object.hasOwn(owned, badge.id)) continue;
    items.set(badge.id, {
      id: badge.id,
      title: badge.title,
      icon: badge.icon,
      story: getBadgeStory(badge.id),
    });
  }
  for (const key of Object.keys(owned)) {
    const [namespace, id, extra] = key.split(':');
    const entry = namespace && COLLECTIONS.get(namespace);
    if (!entry || !id || extra !== undefined || entry.rule.accepts?.(id) === false) continue;
    items.set(key, {
      id: key,
      title: entry.rule.label(id),
      icon: entry.activity.icon,
      story: getBadgeStory(key),
      collectionInfo: '出海图鉴',
    });
  }
  return items;
}

export function selectedShowcaseItems(
  owned: ReadonlyMap<string, ShowcaseItem>,
  selected: readonly string[] = [],
) {
  return selected.flatMap((key) => owned.get(key) ?? []).slice(0, SHOWCASE_LIMIT);
}

/** 将指定徽章放到目标位置，中间的徽章依次顺移。无效位置不触发写入。 */
export function moveShowcaseItem(ids: readonly string[], from: number, to: number) {
  const id = ids[from];
  if (!id || !ids[to] || from === to) return;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}
