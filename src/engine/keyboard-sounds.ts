// 键盘音效商品与档案里的旧轴音编号共用这一份目录。by AI.Coding
export const freeKeyboardSounds = [
  { id: 'sound-original', name: '原音', slot: 'sound', price: 0, tone: 0 },
  { id: 'sound-cream', name: '奶油轴', slot: 'sound', price: 0, tone: 1 },
  { id: 'sound-blue', name: '青轴', slot: 'sound', price: 0, tone: 2 },
  { id: 'sound-red', name: '红轴', slot: 'sound', price: 0, tone: 3 },
] as const;

const premiumKeyboardSounds = [
  { id: 'sound-wood', name: '木质敲击', slot: 'sound', price: 100, tone: 4 },
  { id: 'sound-bubble', name: '泡泡轻弹', slot: 'sound', price: 150, tone: 5 },
  { id: 'sound-ceramic', name: '海盐陶瓷', slot: 'sound', price: 200, tone: 6 },
  { id: 'sound-tide-drum', name: '潮汐鼓', slot: 'sound', price: 250, tone: 7 },
  { id: 'sound-crystal', name: '水晶铃音', slot: 'sound', price: 300, tone: 8 },
] as const;

export const keyboardSounds = [...freeKeyboardSounds, ...premiumKeyboardSounds] as const;
export type KeyboardSoundId = (typeof keyboardSounds)[number]['id'];
export type PremiumSoundTone = (typeof premiumKeyboardSounds)[number]['tone'];

/** 装备的音效优先，未换过音效的旧档案仍使用原来选的轴音。 */
export function keyboardSound(id?: KeyboardSoundId, legacyTone?: number) {
  return (
    keyboardSounds.find((item) => item.id === id) ??
    freeKeyboardSounds.find((item) => item.tone === legacyTone) ??
    freeKeyboardSounds[0]
  );
}
