import { afterEach, expect, it, vi } from 'vitest';
import { canRunActivity, loadActivityPage, onActivityInterrupted } from './activity-window';
import { ActiveSample, AppRest } from '../engine/rest';

function setup() {
  const viewport = Object.assign(new EventTarget(), { matches: true });
  const win = Object.assign(new EventTarget(), { matchMedia: () => viewport });
  const doc = Object.assign(new EventTarget(), {
    hasFocus: (): boolean => true,
    visibilityState: 'visible',
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  return { win, viewport, doc };
}

afterEach(() => vi.unstubAllGlobals());

it('缩窗早于活动组件、加载期间暂时失焦或切到后台都要等手动继续', async () => {
  const { viewport, win, doc } = setup();
  const load = () => loadActivityPage(async () => 'activity');
  expect((await load()).interrupted).toBe(false);
  viewport.matches = false;
  const early = load();
  viewport.matches = true;
  expect((await early).interrupted).toBe(true);
  const narrow = load();
  viewport.matches = false;
  viewport.dispatchEvent(new Event('change'));
  viewport.matches = true;
  viewport.dispatchEvent(new Event('change'));
  expect((await narrow).interrupted).toBe(true);
  const blur = load();
  win.dispatchEvent(new Event('blur'));
  expect((await blur).interrupted).toBe(true);
  doc.hasFocus = () => false;
  expect(canRunActivity()).toBe(false);
  doc.hasFocus = () => true;
  const hidden = load();
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  expect(canRunActivity()).toBe(false);
  doc.visibilityState = 'visible';
  expect((await hidden).interrupted).toBe(true);
  expect((await load()).interrupted).toBe(false);
});

it('中断时停止采样，恢复宽度不自动累计活动或护眼时间，卸载时移除监听', () => {
  const { viewport, win } = setup();
  const active = new ActiveSample();
  const rest = new AppRest(60_000);
  const pause = vi.fn(() => active.sample(200, false));
  const detach = onActivityInterrupted(pause);
  active.sample(0, canRunActivity());
  rest.add(active.sample(200, true));
  viewport.matches = false;
  viewport.dispatchEvent(new Event('change'));
  viewport.matches = true;
  viewport.dispatchEvent(new Event('change'));
  rest.add(active.sample(10_200, canRunActivity()));
  expect(rest.elapsedMs).toBe(200);
  detach();
  win.dispatchEvent(new Event('blur'));
  expect(pause).toHaveBeenCalledTimes(1);
});
