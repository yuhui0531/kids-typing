import { render } from 'svelte/server';
import { afterEach, expect, it, vi } from 'vitest';
import DesktopGate from './DesktopGate.svelte';
import StartupStatus from './StartupStatus.svelte';
import PageLoad from './ui/components/PageLoad.svelte';
import { app } from './ui/state.svelte';

afterEach(() => {
  vi.unstubAllGlobals();
  app.profile = null;
});

it.each([
  ['Mobile', false, '请用电脑打开'],
  ['iPad', true, '请用电脑打开'],
  ['Macintosh', false, '请放大浏览器窗口'],
] as const)('在 %s 设备或窄窗中只展示适用的设备提示', (userAgent, matches, title) => {
  vi.stubGlobal('navigator', { userAgent, platform: '', maxTouchPoints: 0 });
  vi.stubGlobal('window', { matchMedia: () => ({ matches }) });
  const { body } = render(DesktopGate);
  expect(body).toContain(title);
  expect(body).not.toContain('正在打开打字岛');
  expect(body).not.toContain('重新加载');
});

it('正常加载先不闪现提示，主分片失败时立即提供联网提示和重载按钮', () => {
  expect(render(StartupStatus).body).not.toContain('正在打开打字岛');
  const { body } = render(StartupStatus, { props: { failed: true } });
  expect(body).toContain('role="alert"');
  expect(body).toContain('检查网络连接');
  expect(body).toMatch(/<button[^>]*>\s*重新加载\s*<\/button>/);
});

it('有档案但地图分片不可用时，保留选人页退路并可刷新', () => {
  app.profile = {
    id: 'child',
    avatar: 'bear',
    createdAt: 1,
    settings: { sound: false, voice: false, animations: true },
  };
  const { body } = render(PageLoad, { props: { failed: true, backToProfiles: true } });
  expect(body).toContain('返回选人');
  expect(body).toContain('刷新应用');
  expect(body).not.toContain('回地图');
  expect(render(PageLoad, { props: { failed: true } }).body).toContain('回地图');
});
