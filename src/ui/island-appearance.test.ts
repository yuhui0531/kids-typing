// 按真实档案渲染共享组件，检查默认搭配和孩子各自的选择。by AI.Coding
import { render } from 'svelte/server';
import { afterEach, expect, it } from 'vitest';
import { SHOP } from '../engine/combo';
import { costumeItems } from '../engine/costume-items';
import type { Profile } from '../store/db';
import { islandCostumes } from './art/island-mascots';
import Keyboard from './components/Keyboard.svelte';
import Mascot from './components/Mascot.svelte';
import WearIcon, { wearViewBoxes } from './components/WearIcon.svelte';
import { islandAppearance } from './island-appearance';
import { app } from './state.svelte';

const child: Profile = {
  id: 'child',
  avatar: 'octopus',
  createdAt: 1,
  settings: { sound: true, voice: false, animations: true },
};
const keyboard = () => render(Keyboard, { props: { platform: 'win' } }).body;
const captain = islandCostumes[0]!;

afterEach(() => {
  app.profile = null;
});

it('仅未设置时提供默认套装，已保存的零号、原装和部分选择都原样保留', () => {
  expect(islandAppearance(undefined)).toEqual({ keyboard: 0, island: 0, mascot: 0 });
  for (const style of [{}, { difficulty: 1 }, { keyboard: 0 }, { island: 9, sound: 2 }]) {
    expect(islandAppearance(style)).toBe(style);
  }
});

it('恢复原装后单独换一个部位，其他部位仍与试装间展示的原装一致', () => {
  app.profile = { ...child, islandStyle: { mascot: 0 } };
  expect(keyboard()).not.toContain('data-mechanical=');
  expect(render(Mascot).body).toContain(captain.head);
  app.profile = { ...child, islandStyle: { keyboard: 0 } };
  expect(keyboard()).toContain('data-mechanical="0"');
  expect(render(Mascot).body).not.toContain(captain.head);
});

it('没有搭配字段的档案直接显示风帆白与小船长，切换孩子不会沿用前一个人的选择', () => {
  app.profile = { ...child, id: 'other', islandStyle: { keyboard: 8, mascot: 3 } };
  expect(keyboard()).toContain('data-mechanical="8"');
  expect(render(Mascot).body).toContain(islandCostumes[3]!.head);
  app.profile = { ...child };
  expect(keyboard()).toContain('data-mechanical="0"');
  expect(render(Mascot).body).toContain(captain.head);
  expect(app.profile).not.toHaveProperty('islandStyle');
});

it('恢复原装后保留经典键盘和小八，包含保留进阶难度的情况', () => {
  for (const islandStyle of [{}, { difficulty: 1 }]) {
    app.profile = { ...child, islandStyle };
    expect(keyboard()).not.toContain('data-mechanical=');
    expect(render(Mascot).body).not.toContain(captain.head);
  }
});

it('热力图、原装试穿和不带装扮的小八不套用默认皮肤', () => {
  app.profile = { ...child };
  for (const props of [{ heat: { KeyF: 0 } }, { stylePreview: {} }]) {
    expect(render(Keyboard, { props: { platform: 'mac', ...props } }).body).not.toContain(
      'data-mechanical=',
    );
  }
  expect(render(Mascot, { props: { dressed: false } }).body).not.toContain(captain.head);
  expect(render(Mascot, { props: { mascotPreview: -1 } }).body).not.toContain(captain.head);
});

it('单件装扮只覆盖已穿戴的部位，试穿键盘仍优先显示', () => {
  app.profile = {
    ...child,
    settings: { ...child.settings, wear: { keycap: 'coral-pink', head: 'pirate-hat' } },
  };
  expect(keyboard()).toContain('data-keycap="coral-pink"');
  expect(keyboard()).toContain('data-mechanical="0"');
  const preview = render(Keyboard, { props: { platform: 'win', stylePreview: { keyboard: 0 } } });
  expect(preview.body).toContain('data-mechanical="0"');
  expect(preview.body).not.toContain('data-keycap=');
  const mascot = render(Mascot).body;
  expect(mascot).not.toContain(captain.head);
  expect(mascot).toContain(captain.neck);
});

it('套装饰品用原画独立展示，套装体色可与其他造型混搭', () => {
  for (const item of costumeItems) {
    const original = islandCostumes[item.themeIndex];
    if (item.slot === 'color') {
      const { body } = render(Mascot, {
        props: { mascotPreview: -1, previewWear: { color: item.id } },
      });
      expect(body).toContain(`--mascot-body: ${original.body}`);
      continue;
    }
    expect(wearViewBoxes[item.id]).toMatch(/^[-\d ]+$/);
    const { body } = render(WearIcon, { props: { id: item.id, slot: item.slot, shelf: true } });
    expect(body).toContain(`data-${item.slot}="${item.id}"`);
    const art =
      item.slot === 'face' ? ('face' in original ? original.face : undefined) : original[item.slot];
    expect(art).toBeTruthy();
    expect(body).toContain(art);
  }
});

it.each(SHOP.filter((item) => item.slot === 'keycap'))(
  '$name 键帽保留机械键盘，试穿与正式练习显示相同的组合',
  ({ id }) => {
    const style = { keyboard: 11, tone: 2 };
    app.profile = {
      ...child,
      islandStyle: style,
      settings: { ...child.settings, wear: { keycap: id } },
    };
    const actual = keyboard();
    expect(actual).toContain('data-mechanical="11"');
    expect(actual).toContain(`data-keycap="${id}"`);
    const props = { platform: 'win', stylePreview: style, previewKeycap: id } as const;
    expect(render(Keyboard, { props }).body).toBe(actual);
    const heat = render(Keyboard, { props: { ...props, heat: { KeyF: 0.5 } } }).body;
    expect(heat).not.toContain('data-keycap=');
    expect(heat).not.toContain('data-mechanical=');
    app.profile.islandStyle = {};
    expect(keyboard()).toContain(`data-keycap="${id}"`);
    expect(keyboard()).not.toContain('data-mechanical=');
    // 换到没有穿戴的档案，显式试穿的款式和颜色仍应保持一致。
    app.profile = { ...child };
    expect(render(Keyboard, { props }).body).toBe(actual);
  },
);
