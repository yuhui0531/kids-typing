import { describe, expect, it } from 'vitest';
import type { Wear } from '../engine/combo';
import { quote, tryOn, uncover } from './fitting';

const outfit: Wear = {
  head: 'straw-hat',
  face: 'goggles',
  neck: 'scarf',
  color: 'mint-green',
  hand: 'balloon',
  keycap: 'coral-pink',
  pose: 'pose-dance',
  sound: 'sound-crystal',
  effect: 'effect-snow',
};
describe('试衣间预览与报价', () => {
  it('换小八造型展示自带头饰、领饰和体色，保留键帽与手持，换岛和轴音不碰配饰', () => {
    const original = { ...outfit };
    const mascot = tryOn(original, uncover(original, { mascot: 1 }));
    expect(mascot).toEqual({
      hand: 'balloon',
      keycap: 'coral-pink',
      pose: 'pose-dance',
      sound: 'sound-crystal',
      effect: 'effect-snow',
    });
    expect(tryOn(mascot, { head: 'crown' })).toEqual({ ...mascot, head: 'crown' });
    expect(uncover(original, { island: 1, sound: 3, tone: 2 })).toEqual({});
    expect(original).toEqual(outfit);
  });
  it('换键盘只移除键帽，换整套保留手持，恢复原装才摘下全部', () => {
    const keyboard = tryOn(outfit, uncover(outfit, { keyboard: 0 }));
    expect(keyboard.keycap).toBeUndefined();
    expect(keyboard.head).toBe('straw-hat');
    expect(tryOn(outfit, uncover(outfit, { keyboard: 2, mascot: 2, island: 2 }))).toEqual({
      hand: 'balloon',
      pose: 'pose-dance',
      sound: 'sound-crystal',
      effect: 'effect-snow',
    });
    expect(tryOn(outfit, uncover(outfit, {}, true))).toEqual({});
  });

  it('免费姿势可直接应用，付费姿势按单件报价', () => {
    expect(quote({}, {}, { pose: 'pose-hello' }).total).toBe(0);
    expect(quote({}, {}, { pose: 'pose-dance' }).total).toBe(300);
    expect(quote({ badges: { 'own:pose-dance': 0 } }, {}, { pose: 'pose-dance' }).total).toBe(0);
  });
  it('背景特效可以单独摘下，单件音效和特效一起按实付报价', () => {
    const wear = { effect: 'effect-snow', sound: 'sound-wood' } as const;
    expect(quote({}, {}, wear).total).toBe(250);
    expect(quote({ badges: { 'own:effect-snow': 0 } }, {}, wear).total).toBe(100);
    expect(quote({}, {}, tryOn(wear, { effect: null, sound: 'sound-original' })).total).toBe(0);
  });
  it('独立键盘皮肤与键帽可混搭和独立报价，切回套装键盘展示原配', () => {
    const wear = { keyboard: 'keyboard-red-cloud', keycap: 'keycap-ink-bamboo' } as const;
    expect(quote({}, {}, wear)).toMatchObject({ total: 240, themes: [] });
    expect(quote({ badges: { 'own:keyboard-red-cloud': 0 } }, {}, wear).total).toBe(90);
    expect(tryOn(wear, uncover(wear, { island: 1 }))).toEqual(wear);
    expect(tryOn(wear, uncover(wear, { keyboard: 1 }))).toEqual({});
  });
  it('混搭只收未拥有的套装和单件，同一部位改选后只收最后试穿的那件', () => {
    const profile = { badges: { 'own:theme-3': 0, 'own:straw-hat': 0 } };
    const style = { keyboard: 2, island: 2, mascot: 3 };
    const wear = tryOn({ head: 'straw-hat', neck: 'scarf' }, { neck: 'swim-ring' });
    const order = quote(profile, style, wear);
    expect(order.themes).toEqual([2]);
    expect(order.items.map((i) => i.id)).toEqual(['swim-ring']);
    expect(order.total).toBe(240 + 70);
    expect(quote(profile, style, tryOn(wear, { neck: null })).total).toBe(240);
    expect(quote({ ...profile, islandStyle: style }, style, { head: 'straw-hat' }).total).toBe(0);
  });

  it('同一件套装配饰可单买，已解锁或同单购买来源套装时不另计费', () => {
    const wear = { head: 'astronaut-helmet', neck: 'captain-neckerchief' } as const;
    expect(quote({}, {}, wear)).toMatchObject({ total: 200, items: [{ id: 'astronaut-helmet' }] });
    expect(quote({}, { island: 7 }, wear)).toEqual({ total: 440, items: [], themes: [7] });
    expect(quote({ badges: { 'own:theme-7': 0 } }, {}, wear).total).toBe(0);
  });
});
