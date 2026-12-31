// 注册时机、离线入口标记与安全更新状态。by AI.Coding
import { afterEach, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { checkOfflineUpdate, offlineStatus, registerOffline } from './register';

afterEach(() => vi.unstubAllGlobals());

/** 用同一注册实例模拟安装、接管和待更新事件。 */
function setup(readyState: DocumentReadyState, fallback = false) {
  const win = new EventTarget();
  const reg = Object.assign(new EventTarget(), {
    installing: null as EventTarget | null,
    active: null as EventTarget | null,
    waiting: null as EventTarget | null,
    update: vi.fn(async () => {}),
  });
  const register = vi.fn(async () => reg);
  const sw = Object.assign(new EventTarget(), {
    register,
    controller: null as EventTarget | null,
  });
  const entry = { src: 'https://island.test/kids-typing/assets/index.js' };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', {
    readyState,
    documentElement: { dataset: { offlineShell: fallback ? 'true' : undefined } },
    querySelector: () => entry,
  });
  vi.stubGlobal('navigator', { serviceWorker: sw });
  return { win, register, reg, sw, entry };
}

it('电脑在首屏加载后仅注册一次，安装路径与应用目录一致', () => {
  const { win, register } = setup('interactive');
  registerOffline();
  expect(register).not.toHaveBeenCalled();
  win.dispatchEvent(new Event('load'));
  win.dispatchEvent(new Event('load'));
  expect(register).toHaveBeenCalledTimes(1);
  const base = import.meta.env.BASE_URL;
  expect(register).toHaveBeenCalledWith(base + 'app-sw.js', { scope: base });
});

it('首访窄窗后再放大时，不等待已经结束的 load 事件', () => {
  const { register } = setup('complete');
  registerOffline();
  expect(register).toHaveBeenCalledTimes(1);
});

it('浏览器禁用离线缓存或拒绝注册时返回未就绪状态', async () => {
  const { register } = setup('complete');
  register.mockRejectedValueOnce(new Error('registration failed'));
  registerOffline();
  expect(register).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(get(offlineStatus).phase).toBe('failed'));
  vi.stubGlobal('navigator', {});
  registerOffline();
  expect(get(offlineStatus).phase).toBe('failed');
});

it('受控入口确定已缓存才就绪，候选更新不向旧 Worker 请求强制接管', async () => {
  const { reg, sw, entry } = setup('complete', true);
  const reply = vi.fn((_: unknown, [port]: [MessagePort]) => {
    port.postMessage(true);
    port.close();
  });
  const worker = Object.assign(new EventTarget(), { postMessage: reply });
  reg.active = worker;
  sw.controller = worker;
  registerOffline();
  await vi.waitFor(() => expect(get(offlineStatus)).toEqual({ phase: 'ready', fallback: true }));
  expect(reply).toHaveBeenCalledWith(
    { type: 'offline-shell-check', entry: entry.src },
    expect.any(Array),
  );

  reg.waiting = new EventTarget();
  reg.dispatchEvent(new Event('updatefound'));
  expect(get(offlineStatus)).toEqual({ phase: 'waiting', fallback: true });
  await checkOfflineUpdate();
  expect(reg.update).toHaveBeenCalledOnce();
  expect(reply).toHaveBeenCalledOnce();
});

it('当前版本拒绝确认入口缓存时，提示当前页面离线资源未就绪', async () => {
  const { reg, sw } = setup('complete');
  const worker = Object.assign(new EventTarget(), {
    postMessage: (_: unknown, [port]: [MessagePort]) => {
      port.postMessage(false);
      port.close();
    },
  });
  reg.active = worker;
  sw.controller = worker;
  registerOffline();
  await vi.waitFor(() =>
    expect(get(offlineStatus)).toEqual({ phase: 'unverified', fallback: false }),
  );
});
