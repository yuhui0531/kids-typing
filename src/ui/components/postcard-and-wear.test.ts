import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import { POSTCARD } from '../../engine/postcard';
import type { Wear } from '../../engine/combo';
import type { SessionRec } from '../../store/db';
import { mascotPalettes } from '../art';
import Mascot from './Mascot.svelte';
import ProgressView from './ProgressView.svelte';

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
