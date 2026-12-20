import { rows } from './layout';

export const individualKeycapGroups = [
  '国潮古风',
  '海岛自然',
  '星际未来',
  '甜点萌物',
  '复古像素',
  '亮彩拼色',
] as const;

export const individualKeycaps = [
  { id: 'red-lantern', name: '朱灯迎春', price: 70, group: 0 },
  { id: 'blue-porcelain', name: '青花折枝', price: 95, group: 0 },
  { id: 'ink-mountain', name: '水墨远山', price: 80, group: 0 },
  { id: 'jade-koi', name: '翡翠锦鲤', price: 125, group: 0 },
  { id: 'dunhuang', name: '敦煌莲轮', price: 160, group: 0 },
  { id: 'gold-dragon', name: '鎏金盘龙', price: 220, group: 0 },
  { id: 'sea-shell', name: '金砂贝壳', price: 55, group: 1 },
  { id: 'coral-reef', name: '珊瑚小径', price: 100, group: 1 },
  { id: 'ocean-wave', name: '青潮卷浪', price: 95, group: 1 },
  { id: 'fern-leaf', name: '雨后蕨叶', price: 75, group: 1 },
  { id: 'amber-beetle', name: '蜜蜡金龟', price: 150, group: 1 },
  { id: 'crystal-snow', name: '冰岛雪晶', price: 130, group: 1 },
  { id: 'ring-planet', name: '土星光环', price: 115, group: 2 },
  { id: 'moon-rocket', name: '月面火箭', price: 120, group: 2 },
  { id: 'neon-chip', name: '霓虹芯片', price: 140, group: 2 },
  { id: 'galaxy-portal', name: '星云之门', price: 230, group: 2 },
  { id: 'radar', name: '深空雷达', price: 100, group: 2 },
  { id: 'lunar-phases', name: '月相图鉴', price: 175, group: 2 },
  { id: 'strawberry-tart', name: '莓莓挞', price: 85, group: 3 },
  { id: 'caramel-pudding', name: '焦糖布丁', price: 65, group: 3 },
  { id: 'matcha-roll', name: '抹茶卷卷', price: 70, group: 3 },
  { id: 'paw-print', name: '奶油猫爪', price: 60, group: 3 },
  { id: 'peach-fizz', name: '蜜桃汽水', price: 110, group: 3 },
  { id: 'sugar-unicorn', name: '彩糖独角兽', price: 155, group: 3 },
  { id: 'pixel-heart', name: '像素爱心', price: 50, group: 4 },
  { id: 'arcade-stick', name: '街机摇杆', price: 95, group: 4 },
  { id: 'cassette', name: '复古磁带', price: 90, group: 4 },
  { id: 'color-tv', name: '雪花电视', price: 135, group: 4 },
  { id: 'camera', name: '胶片相机', price: 160, group: 4 },
  { id: 'pixel-treasure', name: '像素宝箱', price: 145, group: 4 },
  { id: 'tangerine-bolt', name: '橘光闪电', price: 80, group: 5 },
  { id: 'rainbow-pinwheel', name: '彩虹风车', price: 105, group: 5 },
  { id: 'lime-dice', name: '青柠骰子', price: 65, group: 5 },
  { id: 'berry-roller', name: '莓红轮滑', price: 130, group: 5 },
  { id: 'turquoise-splash', name: '碧蓝水花', price: 95, group: 5 },
] as const;

export type IndividualKeycap = (typeof individualKeycaps)[number];
export type KeycapId = IndividualKeycap['id'];
export type KeycapStates = Record<string, { design: KeycapId | null; at: number }>;

const byId = new Map<string, IndividualKeycap>(individualKeycaps.map((item) => [item.id, item]));
const physicalKeys = new Set(
  [...rows('mac').flat(), ...rows('win').flat()].map(({ code }) => code),
);

export const keycapItem = (design: unknown) =>
  typeof design === 'string' ? byId.get(design) : undefined;
export const isKeycapCode = (code: string) => physicalKeys.has(code);
export const keycapBadge = (code: string, design: KeycapId) => `own:key-art:${code}:${design}`;

/** Purchase identity includes the physical key so retries cannot bill the same design and key twice. */
export function keycapPurchaseItem(badge: string) {
  if (!badge.startsWith('own:key-art:')) return;
  const [, , code, design, extra] = badge.split(':');
  if (code && extra === undefined && isKeycapCode(code)) return keycapItem(design);
}

export function normalizeKeycaps(raw: unknown): KeycapStates {
  const states: KeycapStates = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return states;
  for (const [code, state] of Object.entries(raw)) {
    if (!isKeycapCode(code) || !Number.isSafeInteger(state?.at) || state.at <= 0) continue;
    const design = state.design === null ? null : keycapItem(state.design)?.id;
    if (design !== undefined) states[code] = { design, at: state.at };
  }
  return states;
}
