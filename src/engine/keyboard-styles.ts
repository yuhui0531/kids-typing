// 独立键盘皮肤与键帽使用稳定商品 ID，购买和搭配随家庭同步。by AI.Coding
export const keyboardSkins = [
  { id: 'keyboard-red-cloud', name: '国潮祥云', slot: 'keyboard', price: 150, design: 'cloud' },
  { id: 'keyboard-ink-bamboo', name: '古风墨竹', slot: 'keyboard', price: 170, design: 'bamboo' },
  {
    id: 'keyboard-blue-porcelain',
    name: '青花海棠',
    slot: 'keyboard',
    price: 180,
    design: 'porcelain',
  },
  { id: 'keyboard-dunhuang', name: '敦煌飞天', slot: 'keyboard', price: 200, design: 'dunhuang' },
] as const;

export const heritageKeycaps = [
  { id: 'keycap-red-cloud', name: '朱金云纹', slot: 'keycap', price: 80, design: 'cloud' },
  { id: 'keycap-ink-bamboo', name: '竹影宣纸', slot: 'keycap', price: 90, design: 'bamboo' },
  {
    id: 'keycap-blue-porcelain',
    name: '青瓷花纹',
    slot: 'keycap',
    price: 120,
    design: 'porcelain',
  },
  { id: 'keycap-dunhuang', name: '飞天彩砂', slot: 'keycap', price: 140, design: 'dunhuang' },
] as const;

export type KeyboardDesign = (typeof keyboardSkins)[number]['design'];
