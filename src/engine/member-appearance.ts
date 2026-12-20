// 家庭成员外观选项，供成员表单、显示和家庭接口校验共用。by AI.Coding
export const MAX_NICKNAME_LENGTH = 10;
export const SHOWCASE_LIMIT = 5;

export const nicknameColors = {
  default: { label: '默认', value: 'var(--ink)' },
  coral: { label: '珊瑚红', value: '#ad363d' },
  emerald: { label: '海藻绿', value: '#106749' },
  ocean: { label: '海湾蓝', value: '#215ca4' },
  grape: { label: '葡萄紫', value: '#70389a' },
  amber: { label: '琥珀棕', value: '#88500f' },
  'sunset-silk': {
    label: '霞染织金',
    value: '#963d41',
    gradient: '#9c2f56, #a04b1b, #704287, #9c2f56',
  },
  'tidal-jade': {
    label: '潮汐琉璃',
    value: '#16675d',
    gradient: '#126859, #235ba5, #6845a0, #126859',
  },
  'nebula-ink': {
    label: '星河幻紫',
    value: '#633c9a',
    gradient: '#603799, #9a326d, #2d53a1, #603799',
  },
  'spring-rain': {
    label: '春雨飞虹',
    value: '#40703b',
    gradient: '#386c3d, #8e481c, #a23561, #386c3d',
  },
  'peach-sorbet': {
    label: '蜜桃冰沙',
    value: '#883e60',
    gradient: '#f6a9c9, #ffc38b, #e88cae, #f6a9c9',
    outline: '#883e60',
  },
  'mint-soda': {
    label: '薄荷汽水',
    value: '#286b68',
    gradient: '#91e5bd, #aceda6, #80cddd, #91e5bd',
    outline: '#286b68',
  },
  'lavender-candy': {
    label: '薰衣草糖',
    value: '#634a8e',
    gradient: '#c8b2ff, #f3b6e6, #a8c8ff, #c8b2ff',
    outline: '#634a8e',
  },
  'lemon-sun': {
    label: '柠檬晴光',
    value: '#805019',
    gradient: '#ffe08a, #ffb873, #f49f99, #ffe08a',
    outline: '#805019',
  },
  'sky-jelly': {
    label: '晴空果冻',
    value: '#355c91',
    gradient: '#8bdaf3, #a5c4fb, #d3b7fc, #8bdaf3',
    outline: '#355c91',
  },
} as const;

export type NicknameColor = keyof typeof nicknameColors;

export const animatedAvatarIds = [
  'sky-dragon',
  'bubble-jelly',
  'star-ray',
  'lantern-moth',
  'flame-phoenix',
  'moon-rabbit',
  'reef-turtle',
  'sprout-robot',
  'snow-ermine',
  'whale-mail',
  'dandelion-hedgehog',
  'paperboat-crab',
  'stardust-puppy',
  'peach-cloud-bee',
  'mint-seahorse',
  'berry-butterfly',
  'silk-betta',
  'gold-koi',
  'bubble-puffer',
  'silver-flyfish',
  'teal-kingfisher',
  'rosy-robin',
  'sun-crown-hoopoe',
  'lime-parrot',
  'reef-clownfish',
  'blue-lanternfish',
  'kelp-ribbon-eel',
  'paperwing-swallow',
  'orange-hummingbird',
  'indigo-tit',
  'mist-pine-island',
  'sunset-sail-cove',
  'moonlit-snow-ridge',
  'blossom-stone-bridge',
  'rainy-lighthouse',
  'aurora-ice-lake',
  'golden-wind-hill',
  'starlit-dunes',
  'moss-waterfall',
  'coral-sea-window',
] as const;

export const memberAvatarIds = [
  'bear',
  'cat',
  'fox',
  'koala',
  'rabbit',
  'panda',
  'penguin',
  'axolotl',
  'owl',
  'seal',
  ...animatedAvatarIds,
] as const;

export type MemberAvatarId = (typeof memberAvatarIds)[number];

/** 自助换头像只能选择内置头像。 */
export function isMemberAvatar(value: unknown): value is MemberAvatarId {
  return memberAvatarIds.some((id) => id === value);
}

/** 旧档案可能保留已下架样式，显示时会回落到小熊。 */
export function visibleMemberAvatar(value: unknown): MemberAvatarId {
  return isMemberAvatar(value) ? value : 'bear';
}

export const animatedAvatarFrames = {
  'orbit-stars': '流星轨道',
  'bubble-glass': '气泡琉璃',
  'petal-breeze': '花瓣微风',
  'aurora-glow': '极光流光',
  'lantern-festival': '朱灯游园',
  'lotus-ripples': '浮莲涟漪',
  'snow-prism': '冰晶棱光',
  'reef-lights': '珊瑚浮灯',
  clockwork: '发条齿轮',
  'kite-breeze': '纸鸢风铃',
  'honeycomb-glow': '蜜光蜂巢',
  'moon-chart': '月潮航图',
  'berry-fireflies': '萤火莓藤',
} as const;

export const avatarFrames = {
  none: '无头像框',
  'shell-gold': '金贝航徽',
  'pearl-tide': '珍珠潮环',
  'coral-bloom': '珊瑚花冠',
  'star-compass': '星夜罗盘',
  ...animatedAvatarFrames,
} as const;

export type AvatarFrame = keyof typeof avatarFrames;

export interface MemberAppearancePatch {
  avatar?: string;
  nickname?: string;
  nicknameColor?: NicknameColor;
  avatarFrame?: AvatarFrame;
}

type MemberAppearance = {
  id: string;
  avatar: string;
  settings: Pick<MemberAppearancePatch, 'avatarFrame' | 'nicknameColor'>;
};

/** 默认文字与无头像框表示没有自定义，因此不会被占用。 */
export function occupiedAppearance(members: readonly MemberAppearance[], memberId?: string) {
  const avatar = new Set<string>();
  const avatarFrame = new Set<AvatarFrame>();
  const nicknameColor = new Set<NicknameColor>();
  for (const member of members) {
    if (member.id === memberId) continue;
    avatar.add(visibleMemberAvatar(member.avatar));
    const { avatarFrame: frame, nicknameColor: color } = member.settings;
    if (frame && frame !== 'none') avatarFrame.add(frame);
    if (color && color !== 'default') nicknameColor.add(color);
  }
  return { avatar, avatarFrame, nicknameColor };
}

/** 档案中的颜色只接受目录中的标识。 */
export function isNicknameColor(value: unknown): value is NicknameColor {
  return typeof value === 'string' && Object.hasOwn(nicknameColors, value);
}

/** 只保存目录中有对应图案的头像框。 */
export function isAvatarFrame(value: unknown): value is AvatarFrame {
  return typeof value === 'string' && Object.hasOwn(avatarFrames, value);
}

/** 旧档案没有颜色偏好时使用主题文字颜色。 */
export function memberNameColor(value: unknown) {
  return nicknameColors[isNicknameColor(value) ? value : 'default'].value;
}

export function memberNameGradient(value: unknown) {
  const tone = nicknameColors[isNicknameColor(value) ? value : 'default'];
  return 'gradient' in tone ? `linear-gradient(105deg, ${tone.gradient})` : undefined;
}

export function memberNameOutline(value: unknown) {
  const tone = nicknameColors[isNicknameColor(value) ? value : 'default'];
  return 'outline' in tone ? `0.65px ${tone.outline}` : undefined;
}

/** 收起时保留当前选项，其他位置沿用目录前几项。 */
export function featuredAppearance<T>(options: readonly T[], selected: T) {
  const featured = options.slice(0, 3);
  if (!featured.includes(selected) && options.includes(selected)) featured[2] = selected;
  return featured;
}
