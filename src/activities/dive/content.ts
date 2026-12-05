// 潜艇航线上的词、事件和鱼类收藏。by AI.Coding
export const DIVE_WORDS = [
  'hai',
  'dao',
  'shui',
  'yu',
  'sha',
  'tu',
  'qi',
  'lu',
  'dai',
  'die',
  'dou',
  'piao',
  're',
  'qiu',
  'you',
  'qiao',
  'wo',
  'hua',
  'huo',
  'ye',
  'wai',
  'tao',
  'sui',
  'jie',
] as const;

export const EVENTS = [
  { id: 'current', label: '暖洋流', hint: '搭上洋流，多补一口氧气。', oxygen: 5000, multiplier: 1 },
  {
    id: 'pearls',
    label: '珍珠潮',
    hint: '打完这组词，下个宝箱给双倍珍珠。',
    oxygen: 0,
    multiplier: 2,
  },
] as const;

export const FISH = [
  { id: 'lantern', label: '灯笼鱼', color: '#fbbf45' },
  { id: 'clown', label: '小丑鱼', color: '#ff7b6b' },
  { id: 'butterfly', label: '蝴蝶鱼', color: '#ae95f0' },
  { id: 'puffer', label: '小河豚', color: '#71d9ab' },
  { id: 'seahorse', label: '小海马', color: '#90d1fb' },
] as const;
