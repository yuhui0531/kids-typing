// 小岛特效是可以独立装备和购买的背景单件。by AI.Coding
export const backgroundEffects = [
  { id: 'effect-petals', name: '花瓣飘落', slot: 'effect', price: 100 },
  { id: 'effect-snow', name: '轻雪纷飞', slot: 'effect', price: 150 },
  { id: 'effect-bubbles', name: '海风泡泡', slot: 'effect', price: 200 },
  { id: 'effect-fireflies', name: '暮色萤火', slot: 'effect', price: 250 },
  { id: 'effect-stardust', name: '流星细雨', slot: 'effect', price: 300 },
] as const;

export type BackgroundEffectId = (typeof backgroundEffects)[number]['id'];
