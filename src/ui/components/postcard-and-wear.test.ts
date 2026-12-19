import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import { POSTCARD } from '../../engine/postcard';
import type { Wear } from '../../engine/combo';
import type { SessionRec } from '../../store/db';
import { holdingArm, mascotArms, mascotPalettes } from '../art';
import { mascotPoses } from '../art/mascot-poses';
import { islandCostumes } from '../art/island-mascots';
import Mascot from './Mascot.svelte';
import ProgressView from './ProgressView.svelte';
import WearIcon from './WearIcon.svelte';

it('进步明细把漂流瓶送达时间显示成月日', () => {
  const part = { chars: 1, first: 1, extra: 0, ms: 1000, missed: '' };
  const session: SessionRec = {
    profileId: 'child',
    kind: 'drill',
    refId: POSTCARD,
    startedAt: Date.UTC(2026, 11, 4, 16),
    durationMs: 3000,
    complete: true,
    targetChars: 3,
    firstTryCorrect: 3,
    extraErrors: 0,
    accuracy: 1,
    cpm: 0,
    wpm: 0,
    maxCombo: 3,
    perKey: {},
    postcard: { seed: 1, choice: 0, parts: { english: part, pinyin: part, reply: part } },
  };
  const { body } = render(ProgressView, {
    props: { sessions: [session], keyStats: {}, progress: {} },
  });
  expect(body).toContain('12月5日 · ★★★');
  expect(body).not.toContain('[object Object]');
});

const colors = [undefined, ...(Object.keys(mascotPalettes) as NonNullable<Wear['color']>[])];
it.each(colors.map((color) => ({ color })))('泳圈和 $color 皮肤叠穿时保留红白条纹', ({ color }) => {
  const { body } = render(Mascot, {
    props: { previewWear: { color, neck: 'swim-ring' }, animated: false },
  });
  const ring = body.match(/<g[^>]*data-neck="swim-ring"[^>]*>[\s\S]*?<\/g>/)?.[0];
  expect(ring).toContain('fill="#be253d"');
  expect(ring).toContain('stroke="#fff"');
  if (color) expect(body).toContain(mascotPalettes[color].arm);
});

it('普通页面戴帽与手持道具共用等比例扩展的绘制区域', () => {
  for (const wear of [{}, { head: 'pirate-hat', hand: 'balloon' }] satisfies Wear[]) {
    const { body } = render(Mascot, {
      props: { size: 96, previewWear: wear, animated: false },
    });
    expect(body).toContain('viewBox="0 0 120 120"');
    expect(body).toContain('width: 96px');
    expect(body).toContain('<svg x="-12" y="-6" width="160" height="132" viewBox="0 0 160 132">');
    expect(body).not.toMatch(/class="[^"]*\bshelf\b/);
  }
});

it('领饰盖在头饰前面，手持饰品仍在最前层', () => {
  const { body } = render(Mascot, {
    props: {
      previewWear: {
        head: 'headphones',
        face: 'round-glasses',
        neck: 'swim-ring',
        hand: 'star-wand',
      },
      animated: false,
    },
  });
  // SVG 按文档顺序叠画，手持物必须在其他饰品之后输出。
  const layers = [...body.matchAll(/data-(neck|face|head|hand)="/g)].map(([, slot]) => slot);
  expect(layers).toEqual(['face', 'head', 'neck', 'hand']);
  const handOutline = body.indexOf(mascotArms[holdingArm]!.path);
  const grip = /d="(M108\.5 92\.5[^"]+)"[^>]+stroke="var\(--ink\)"/.exec(body);
  expect(handOutline).toBeGreaterThanOrEqual(0);
  expect(grip?.index).toBeGreaterThan(handOutline);
  expect(grip?.index).toBeLessThan(body.indexOf('data-neck="swim-ring"'));
  expect(body).toContain(`d="${grip?.[1]}" fill="#000" stroke="#000"`);
  expect(body).toMatch(/<mask id="([^"]+)"[^>]*>[\s\S]+?<g mask="url\(#\1\)">/);
});

it('套装领饰也盖在单件头饰前面', () => {
  const { body } = render(Mascot, {
    props: { mascotPreview: 7, previewWear: { head: 'astronaut-helmet' }, animated: false },
  });
  const helmet = body.indexOf(islandCostumes[7].head);
  expect(helmet).toBeGreaterThan(0);
  expect(body.indexOf(islandCostumes[7].neck)).toBeGreaterThan(helmet);
});

it('八爪起舞采用自身的触手姿势，抓握道具时使用原手的位置和遮罩', () => {
  const wear = { pose: 'pose-dance' } as const;
  const dancing = render(Mascot, { props: { previewWear: wear, animated: false } }).body;
  expect(dancing).toContain('data-pose="pose-dance"');
  expect(dancing).toContain('transform="rotate(8 60 70)"');
  expect(dancing).toContain(mascotPoses['pose-dance'].arms[holdingArm]!.path);
  const equipped = render(Mascot, {
    props: { previewWear: { ...wear, hand: 'star-wand' }, animated: false },
  }).body;
  expect(equipped).toContain(mascotArms[holdingArm]!.path);
  expect(equipped).toContain(mascotPoses['pose-dance'].arms[0]!.path);
  expect(equipped).toContain('data-hand="star-wand"');
  expect(equipped).toMatch(/<g mask="url\(#[^)]+\)">/);
});

it('只有货架大卡片启用固定描边，迷你格随图形等比缩放', () => {
  const props = { id: 'pearl-necklace' } as const;
  const shelfClass = /class="[^"]*\bshelf\b/;
  expect(render(WearIcon, { props: { ...props, shelf: true } }).body).toMatch(shelfClass);
  expect(render(WearIcon, { props }).body).not.toMatch(shelfClass);
});
