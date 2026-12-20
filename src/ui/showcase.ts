import { COLLECTIONS } from '../activities/index';
import { BADGES } from '../content/badges';
import { getBadgeStory, ISLAND_BADGE_SET } from '../content/island-badges';
import { SHOWCASE_LIMIT } from '../engine/member-appearance';

export interface ShowcaseItem {
  id: string;
  title: string;
  icon: string;
  story: string;
  isIslandBadge: boolean;
  collectionInfo?: string;
}

/** Both showcase editors use the same owned badges and qualifying collection pieces. */
export function ownedShowcaseItems(owned: Readonly<Record<string, number>> = {}) {
  const items = new Map<string, ShowcaseItem>();
  for (const badge of BADGES) {
    if (!Object.hasOwn(owned, badge.id)) continue;
    items.set(badge.id, {
      id: badge.id,
      title: badge.title,
      icon: badge.icon,
      story: getBadgeStory(badge.id),
      isIslandBadge: ISLAND_BADGE_SET.has(badge.id),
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
      isIslandBadge: false,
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
