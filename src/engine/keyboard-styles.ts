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
  { id: 'keyboard-enamel', name: '珐琅花窗', slot: 'keyboard', price: 180, design: 'enamel' },
  { id: 'keyboard-aurora', name: '极光冰原', slot: 'keyboard', price: 200, design: 'aurora' },
  { id: 'keyboard-forest', name: '森林苔影', slot: 'keyboard', price: 150, design: 'forest' },
  { id: 'keyboard-arcade', name: '像素街机', slot: 'keyboard', price: 190, design: 'arcade' },
] as const;

export const styledKeycaps = [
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
  { id: 'keycap-enamel', name: '琉璃花格', slot: 'keycap', price: 120, design: 'enamel' },
  { id: 'keycap-aurora', name: '冰晶极光', slot: 'keycap', price: 140, design: 'aurora' },
  { id: 'keycap-forest', name: '苔绿叶脉', slot: 'keycap', price: 80, design: 'forest' },
  { id: 'keycap-arcade', name: '霓虹像素', slot: 'keycap', price: 130, design: 'arcade' },
] as const;

export type KeyboardDesign = (typeof keyboardSkins)[number]['design'];
