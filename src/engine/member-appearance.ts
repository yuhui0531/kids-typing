// 家庭成员外观选项，供成员表单、显示和家庭接口校验共用。by AI.Coding
export const MAX_NICKNAME_LENGTH = 10;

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
