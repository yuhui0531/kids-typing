// 潮汐杂货铺：4 档货架商品表、海岛顾客表与数量词。
export type ShelfTier = 1 | 2 | 3 | 4;

export interface ShelfDef {
  readonly tier: ShelfTier;
  readonly name: string;
  readonly unlockRep: number;
  readonly color: string;
  readonly desc: string;
}

export interface GroceryItem {
  readonly id: string;
  readonly tier: ShelfTier;
  readonly zh: string;
  readonly pinyin: string;
  readonly en: string;
  readonly unit: string;
  readonly points: number;
  readonly accent: string;
}

export interface CustomerDef {
  readonly id: string;
  readonly name: string;
  readonly greeting: string;
  readonly thanks: string;
}

export const SHELVES: readonly ShelfDef[] = [
  { tier: 1, name: '海岛果蔬架', unlockRep: 0, color: '#ffbe2e', desc: '开店就有！新鲜果蔬' },
  { tier: 2, name: '渔港鲜货架', unlockRep: 2, color: '#3a9bef', desc: '口碑 2 颗星解锁' },
  { tier: 3, name: '暖炉烘焙架', unlockRep: 4, color: '#ff7b6b', desc: '口碑 4 颗星解锁' },
  { tier: 4, name: '灯塔珍品架', unlockRep: 6, color: '#ae95f0', desc: '口碑 6 颗星解锁' },
];

export const GROCERY_ITEMS: readonly GroceryItem[] = [
  // 1 档：海岛果蔬架（7）
  {
    id: 'apple',
    tier: 1,
    zh: '苹果',
    pinyin: 'pingguo',
    en: 'apple',
    unit: '个',
    points: 20,
    accent: '#ff6b6b',
  },
  {
    id: 'pear',
    tier: 1,
    zh: '梨子',
    pinyin: 'lizi',
    en: 'pear',
    unit: '个',
    points: 20,
    accent: '#9bd84b',
  },
  {
    id: 'banana',
    tier: 1,
    zh: '香蕉',
    pinyin: 'xiangjiao',
    en: 'banana',
    unit: '根',
    points: 22,
    accent: '#ffd43b',
  },
  {
    id: 'corn',
    tier: 1,
    zh: '玉米',
    pinyin: 'yumi',
    en: 'corn',
    unit: '根',
    points: 20,
    accent: '#fab005',
  },
  {
    id: 'tomato',
    tier: 1,
    zh: '番茄',
    pinyin: 'fanqie',
    en: 'tomato',
    unit: '个',
    points: 22,
    accent: '#ff5252',
  },
  {
    id: 'melon',
    tier: 1,
    zh: '西瓜',
    pinyin: 'xigua',
    en: 'melon',
    unit: '个',
    points: 22,
    accent: '#3fbf84',
  },
  {
    id: 'carrot',
    tier: 1,
    zh: '萝卜',
    pinyin: 'luobo',
    en: 'carrot',
    unit: '根',
    points: 22,
    accent: '#ff922b',
  },

  // 2 档：渔港鲜货架（7）
  {
    id: 'fish',
    tier: 2,
    zh: '小鱼',
    pinyin: 'xiaoyu',
    en: 'fish',
    unit: '条',
    points: 28,
    accent: '#3a9bef',
  },
  {
    id: 'shrimp',
    tier: 2,
    zh: '海虾',
    pinyin: 'haixia',
    en: 'shrimp',
    unit: '只',
    points: 30,
    accent: '#ff8787',
  },
  {
    id: 'crab',
    tier: 2,
    zh: '螃蟹',
    pinyin: 'pangxie',
    en: 'crab',
    unit: '只',
    points: 30,
    accent: '#fa5252',
  },
  {
    id: 'shell',
    tier: 2,
    zh: '贝壳',
    pinyin: 'beike',
    en: 'shell',
    unit: '枚',
    points: 28,
    accent: '#ffc078',
  },
  {
    id: 'kelp',
    tier: 2,
    zh: '海带',
    pinyin: 'haidai',
    en: 'kelp',
    unit: '束',
    points: 28,
    accent: '#2b8a3e',
  },
  {
    id: 'squid',
    tier: 2,
    zh: '鱿鱼',
    pinyin: 'youyu',
    en: 'squid',
    unit: '条',
    points: 30,
    accent: '#e599f7',
  },
  {
    id: 'clam',
    tier: 2,
    zh: '花蛤',
    pinyin: 'huage',
    en: 'clam',
    unit: '份',
    points: 28,
    accent: '#74c0fc',
  },

  // 3 档：暖炉烘焙架（7）
  {
    id: 'bread',
    tier: 3,
    zh: '面包',
    pinyin: 'mianbao',
    en: 'bread',
    unit: '个',
    points: 36,
    accent: '#e8a85b',
  },
  {
    id: 'cake',
    tier: 3,
    zh: '蛋糕',
    pinyin: 'dangao',
    en: 'cake',
    unit: '块',
    points: 36,
    accent: '#ff85a2',
  },
  {
    id: 'milk',
    tier: 3,
    zh: '牛奶',
    pinyin: 'niunai',
    en: 'milk',
    unit: '盒',
    points: 35,
    accent: '#74c0fc',
  },
  {
    id: 'egg',
    tier: 3,
    zh: '鸡蛋',
    pinyin: 'jidan',
    en: 'egg',
    unit: '枚',
    points: 34,
    accent: '#ffe066',
  },
  {
    id: 'cookie',
    tier: 3,
    zh: '饼干',
    pinyin: 'binggan',
    en: 'cookie',
    unit: '包',
    points: 38,
    accent: '#d98a4a',
  },
  {
    id: 'honey',
    tier: 3,
    zh: '蜂蜜',
    pinyin: 'fengmi',
    en: 'honey',
    unit: '罐',
    points: 38,
    accent: '#fcc419',
  },
  {
    id: 'jam',
    tier: 3,
    zh: '果酱',
    pinyin: 'guojiang',
    en: 'jam',
    unit: '瓶',
    points: 36,
    accent: '#e64980',
  },

  // 4 档：灯塔珍品架（7）
  {
    id: 'pearl',
    tier: 4,
    zh: '珍珠',
    pinyin: 'zhenzhu',
    en: 'pearl',
    unit: '颗',
    points: 46,
    accent: '#d0bfff',
  },
  {
    id: 'star',
    tier: 4,
    zh: '海星',
    pinyin: 'haixing',
    en: 'star',
    unit: '只',
    points: 45,
    accent: '#ff922b',
  },
  {
    id: 'coral',
    tier: 4,
    zh: '珊瑚',
    pinyin: 'shanhu',
    en: 'coral',
    unit: '枝',
    points: 46,
    accent: '#ff6b6b',
  },
  {
    id: 'lamp',
    tier: 4,
    zh: '提灯',
    pinyin: 'tideng',
    en: 'lamp',
    unit: '盏',
    points: 45,
    accent: '#ffd43b',
  },
  {
    id: 'bell',
    tier: 4,
    zh: '风铃',
    pinyin: 'fengling',
    en: 'bell',
    unit: '串',
    points: 46,
    accent: '#63e6be',
  },
  {
    id: 'map',
    tier: 4,
    zh: '海图',
    pinyin: 'haitu',
    en: 'map',
    unit: '张',
    points: 45,
    accent: '#c0a070',
  },
  {
    id: 'coin',
    tier: 4,
    zh: '贝币',
    pinyin: 'beibi',
    en: 'coin',
    unit: '袋',
    points: 48,
    accent: '#fcc419',
  },
];

export const GROCERY_BY_ID = new Map<string, GroceryItem>(GROCERY_ITEMS.map((g) => [g.id, g]));

export const CUSTOMERS: readonly CustomerDef[] = [
  {
    id: 'gull',
    name: '海鸥阿白',
    greeting: '刚飞过灯塔，来买点补给！',
    thanks: '装得真整齐，谢谢小老板！',
  },
  {
    id: 'turtle',
    name: '慢吞吞海龟',
    greeting: '不着急，按单子装袋就好～',
    thanks: '太棒啦，下次还来光顾！',
  },
  {
    id: 'seal',
    name: '小海豹波波',
    greeting: '咕噜咕噜，肚子有点饿啦！',
    thanks: '哇，打包得又快又准！',
  },
  {
    id: 'crab',
    name: '钳子蟹大叔',
    greeting: '给我按清单装好，别漏啦！',
    thanks: '口碑真好，给你点大赞！',
  },
  {
    id: 'otter',
    name: '海獭邮差',
    greeting: '送信路过，顺便带点货！',
    thanks: '效率一流，小店越来越火！',
  },
  {
    id: 'penguin',
    name: '企鹅船长',
    greeting: '船队靠岸，准备采购啦！',
    thanks: '船员们肯定超喜欢！',
  },
];

/** 未学数字键（4-1..4-3 阶段）时的文字数量词映射。 */
export const QTY_WORDS: Readonly<Record<number, { pinyin: string; en: string }>> = {
  1: { pinyin: 'yi', en: 'one' },
  2: { pinyin: 'er', en: 'two' },
  3: { pinyin: 'san', en: 'three' },
  4: { pinyin: 'si', en: 'four' },
  5: { pinyin: 'wu', en: 'five' },
};
