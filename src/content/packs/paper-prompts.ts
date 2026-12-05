// 群岛小报的每日三词命题词库（角色 × 地点 × 趣物）。
export interface PromptWord {
  zh: string;
  en: string;
  tag: 'who' | 'where' | 'what';
}

export const PAPER_WHO: readonly PromptWord[] = [
  { zh: '小八', en: 'octopus', tag: 'who' },
  { zh: '海鸥邮差', en: 'seagull', tag: 'who' },
  { zh: '寄居蟹', en: 'crab', tag: 'who' },
  { zh: '小海豚', en: 'dolphin', tag: 'who' },
  { zh: '老海龟', en: 'turtle', tag: 'who' },
  { zh: '企鹅水手', en: 'penguin', tag: 'who' },
  { zh: '鲸鱼船长', en: 'whale', tag: 'who' },
  { zh: '水母舞者', en: 'jellyfish', tag: 'who' },
  { zh: '海獭木匠', en: 'otter', tag: 'who' },
  { zh: '海星精灵', en: 'starfish', tag: 'who' },
  { zh: '海马信使', en: 'seahorse', tag: 'who' },
  { zh: '灯塔爷爷', en: 'keeper', tag: 'who' },
  { zh: '鹦鹉播音员', en: 'parrot', tag: 'who' },
  { zh: '珊瑚画家', en: 'painter', tag: 'who' },
  { zh: '云朵旅人', en: 'traveler', tag: 'who' },
  { zh: '风筝男孩', en: 'boy', tag: 'who' },
  { zh: '贝壳女孩', en: 'girl', tag: 'who' },
  { zh: '小猫舵手', en: 'cat', tag: 'who' },
];

export const PAPER_WHERE: readonly PromptWord[] = [
  { zh: '彩虹码头', en: 'harbor', tag: 'where' },
  { zh: '月光灯塔', en: 'lighthouse', tag: 'where' },
  { zh: '珊瑚花园', en: 'reef', tag: 'where' },
  { zh: '贝壳沙滩', en: 'beach', tag: 'where' },
  { zh: '海风集市', en: 'market', tag: 'where' },
  { zh: '星光海湾', en: 'bay', tag: 'where' },
  { zh: '云端邮局', en: 'cloud', tag: 'where' },
  { zh: '沉船书屋', en: 'ship', tag: 'where' },
  { zh: '珍珠浅滩', en: 'lagoon', tag: 'where' },
  { zh: '海藻森林', en: 'forest', tag: 'where' },
  { zh: '椰树山坡', en: 'hill', tag: 'where' },
  { zh: '泡泡喷泉', en: 'fountain', tag: 'where' },
  { zh: '晚霞礁石', en: 'cliff', tag: 'where' },
  { zh: '晨雾小桥', en: 'bridge', tag: 'where' },
  { zh: '鲸歌海沟', en: 'trench', tag: 'where' },
  { zh: '风车草坪', en: 'meadow', tag: 'where' },
  { zh: '藏宝洞穴', en: 'cave', tag: 'where' },
  { zh: '玻璃温室', en: 'garden', tag: 'where' },
];

export const PAPER_WHAT: readonly PromptWord[] = [
  { zh: '漂流瓶', en: 'bottle', tag: 'what' },
  { zh: '星星地图', en: 'map', tag: 'what' },
  { zh: '发光贝壳', en: 'shell', tag: 'what' },
  { zh: '旧收音机', en: 'radio', tag: 'what' },
  { zh: '金色望远镜', en: 'spyglass', tag: 'what' },
  { zh: '纸风筝', en: 'kite', tag: 'what' },
  { zh: '彩虹风铃', en: 'chime', tag: 'what' },
  { zh: '小木船', en: 'boat', tag: 'what' },
  { zh: '秘密钥匙', en: 'key', tag: 'what' },
  { zh: '音乐海螺', en: 'conch', tag: 'what' },
  { zh: '热气球', en: 'balloon', tag: 'what' },
  { zh: '奶油蛋糕', en: 'cake', tag: 'what' },
  { zh: '荧光灯笼', en: 'lantern', tag: 'what' },
  { zh: '神奇画笔', en: 'brush', tag: 'what' },
  { zh: '指南针', en: 'compass', tag: 'what' },
  { zh: '珍珠项链', en: 'pearl', tag: 'what' },
  { zh: '小邮票', en: 'stamp', tag: 'what' },
  { zh: '幸运羽毛', en: 'feather', tag: 'what' },
];
