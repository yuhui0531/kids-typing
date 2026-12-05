// 自绘 SVG（沿用原型）：小八、头像、星星。返回 SVG 内部片段。

import type { Wear } from '../engine/combo';

const ARM_COLORS = ['pinky', 'ring', 'middle', 'index', 'index', 'middle', 'ring', 'pinky'];
export const holdingArm = ARM_COLORS.length - 1;

// 右触手抬起尖端拿道具；每条触手以身体上的起点为转轴。
export const mascotArms = ARM_COLORS.map((color, index) => {
  const rootX = 30 + index * 8.6;
  const armOffset = index - 3.5;
  const curve =
    index === holdingArm ? 'Q113 106 112 91' : `q${armOffset * 4} 22 ${armOffset * 7} 38`;
  return { rootX, color, path: `M${rootX} 70 ${curve}` };
});

export const mascotPalettes: Record<NonNullable<Wear['color']>, { body: string; arm: string }> = {
  'mint-green': { body: '#8be8c6', arm: '#44c9ab' },
  'starry-purple': { body: '#bfa5f4', arm: '#9577dd' },
  'lemon-yellow': { body: '#ffdf77', arm: '#f5b848' },
};

// 头像和整身共用同一张脸，主题只更换身体与触手的颜色。
export const mascotFaceSvg = `
  <ellipse cx="60" cy="52" rx="38" ry="34" fill="var(--mascot-body, #ff9f8a)" stroke="var(--ink)" stroke-width="3"/>
  <ellipse cx="46" cy="50" rx="7" ry="9" fill="#fff" stroke="var(--ink)" stroke-width="2.5"/><circle cx="47" cy="52" r="3.5" fill="var(--ink)"/>
  <ellipse cx="74" cy="50" rx="7" ry="9" fill="#fff" stroke="var(--ink)" stroke-width="2.5"/><circle cx="75" cy="52" r="3.5" fill="var(--ink)"/>
  <path d="M52 66 q8 7 16 0" stroke="var(--ink)" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="38" cy="63" r="5" fill="#FF6F7D" opacity=".5"/><circle cx="82" cy="63" r="5" fill="#FF6F7D" opacity=".5"/>`;

interface AvatarStyle {
  label: string;
  shape: 'bear' | 'cat';
  face: string;
  bg: string;
  nose: string;
}
export const AVATARS: Record<string, AvatarStyle> = {
  bear: { label: '小熊', shape: 'bear', face: '#D9A066', bg: 'var(--sea)', nose: '#F3D7B5' },
  cat: { label: '小猫', shape: 'cat', face: '#FFC94D', bg: '#FFE3DD', nose: '#FF8C7A' },
  fox: { label: '小狐狸', shape: 'cat', face: '#FF9F5A', bg: '#FFF0C9', nose: '#2A2838' },
  koala: { label: '考拉', shape: 'bear', face: '#B8B4C8', bg: '#DDF3E4', nose: '#6B6880' },
};

export function avatarSvg(name: string): string {
  const a = AVATARS[name] ?? AVATARS.bear!;
  const bear = a.shape === 'bear';
  const ears = bear
    ? `<circle cx="28" cy="28" r="14" fill="${a.face}" stroke="var(--ink)" stroke-width="3"/><circle cx="82" cy="28" r="14" fill="${a.face}" stroke="var(--ink)" stroke-width="3"/>`
    : `<path d="M20 40 L26 8 L48 28Z M90 40 L84 8 L62 28Z" fill="${a.face}" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>`;
  return `<circle cx="55" cy="55" r="52" fill="${a.bg}"/>${ears}
  <circle cx="55" cy="60" r="34" fill="${a.face}" stroke="var(--ink)" stroke-width="3"/>
  <circle cx="43" cy="56" r="4" fill="var(--ink)"/><circle cx="67" cy="56" r="4" fill="var(--ink)"/>
  <ellipse cx="55" cy="70" rx="${bear ? 10 : 6}" ry="${bear ? 7 : 4}" fill="${a.nose}" stroke="var(--ink)" stroke-width="2"/>`;
}

export const STAR_PATH =
  '<path d="M48 6l12.6 26 28.4 4-20.5 20 4.9 28.2L48 70.8 22.6 84.2l4.9-28.2L7 36l28.4-4z" fill="#FFC93C" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/>';
