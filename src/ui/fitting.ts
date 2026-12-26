// 试穿只合并本次操作过的部位。与档案库共用商品、价格和穿戴规则。by AI.Coding
import { normalizeWear, ownsShopItem, SHOP, type Wear } from '../engine/combo';
import { missingThemes, themePrices, type IslandStyle } from '../engine/island-style';
import type { Profile } from '../store/db';
import type { FittingChanges } from '../store/repo';

export type Outfit = Omit<IslandStyle, 'difficulty'>;
export type Item = (typeof SHOP)[number];
export type AccessoryPatch = FittingChanges['wear'];

/** 免费套装与已购套装均可以在收藏中查看。 */
export function ownsTheme(profile: Pick<Profile, 'badges'>, index: number) {
  return themePrices[index] === 0 || profile.badges?.[`own:theme-${index}`] !== undefined;
}

/** 原配跟随套装部件更换，独立的手持、姿势、音效和背景特效继续沿用。 */
export function uncover(wear: Wear, patch: Outfit, clearAll = false): AccessoryPatch {
  const changes: AccessoryPatch = {};
  for (const slot of Object.keys(wear) as (keyof Wear)[]) {
    const switching =
      slot === 'keycap' || slot === 'keyboard'
        ? patch.keyboard !== undefined
        : ['head', 'face', 'neck', 'color'].includes(slot) && patch.mascot !== undefined;
    if (clearAll || switching) changes[slot] = null;
  }
  return changes;
}

export function tryOn(saved: Wear | undefined, patch: AccessoryPatch): Wear {
  return normalizeWear({ ...saved, ...patch });
}

/** 撤销正在试听的音效时回到已保存的选择。摘下已经应用的音效则恢复默认。 */
export function removeSound(patch: AccessoryPatch): AccessoryPatch {
  const next = { ...patch };
  if (next.sound) delete next.sound;
  else next.sound = null;
  return next;
}

export function quote(profile: Pick<Profile, 'islandStyle' | 'badges'>, style: Outfit, wear: Wear) {
  const themes = missingThemes(style, profile.badges, profile.islandStyle);
  const items = SHOP.filter(
    (item) => wear[item.slot] === item.id && !ownsShopItem(item.id, profile.badges, themes),
  );
  const total =
    themes.reduce((sum, i) => sum + themePrices[i]!, 0) +
    items.reduce((sum, item) => sum + item.price, 0);
  return { themes, items, total };
}

export const keys = [
  '风帆白',
  '冰晶蓝',
  '榉木圆键',
  '星轨靛',
  '樱花瓷',
  '恐龙蛋',
  '奶油糖',
  '月球银',
  '深海墨',
  '月光紫',
  '竞速橙',
  '炫光钛',
];
export const mascots = [
  '小船长',
  '雪地向导',
  '果园小八',
  '观星师',
  '花信使',
  '小角龙',
  '甜点师',
  '宇航员',
  '听歌客',
  '蝶语师',
  '领航员',
  '机械师',
];
