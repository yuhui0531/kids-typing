import { afterEach, expect, it, vi } from 'vitest';
import { registerOffline } from './register';

afterEach(() => vi.unstubAllGlobals());

function setup(readyState: DocumentReadyState) {
  const win = new EventTarget();
  const register = vi.fn(async () => undefined);
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', { readyState });
  vi.stubGlobal('navigator', { serviceWorker: { register } });
  return { win, register };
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

it('浏览器禁用离线缓存或拒绝注册时不阻塞应用', () => {
  const { register } = setup('complete');
  register.mockRejectedValueOnce(new Error('registration failed'));
  registerOffline();
  expect(register).toHaveBeenCalledTimes(1);
  vi.stubGlobal('navigator', {});
  registerOffline();
});
