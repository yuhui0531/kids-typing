// 家庭成员外观选项，供成员表单、显示和家庭接口校验共用。by AI.Coding
export const nicknameColors = {
  default: { label: '默认', value: 'var(--ink)' },
  coral: { label: '珊瑚红', value: '#ad363d' },
  emerald: { label: '海藻绿', value: '#106749' },
  ocean: { label: '海湾蓝', value: '#215ca4' },
  grape: { label: '葡萄紫', value: '#70389a' },
  amber: { label: '琥珀棕', value: '#88500f' },
} as const;

export type NicknameColor = keyof typeof nicknameColors;

export const animatedAvatarIds = [
  'sky-dragon',
  'bubble-jelly',
  'star-ray',
  'lantern-moth',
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
