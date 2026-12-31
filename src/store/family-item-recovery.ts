import type { FamilyItem } from '../activities/types';

/** 回执和每周灯塔纪念绑定原件，另建条目不能恢复其凭证。 */
export function canCopyRejectedFamilyItem(item: FamilyItem) {
  const data = item.json;
  if (item.deleted || !data || typeof data !== 'object' || Array.isArray(data)) return false;
  switch (item.type) {
    case 'pack':
    case 'creation':
    case 'relay':
    case 'maze-pattern':
      return true;
    case 'note':
      return data.replyTo === undefined && data.mode === undefined;
    case 'memory':
      return data.week === undefined;
    default:
      return false;
  }
}
