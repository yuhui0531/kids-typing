// 首页导航用同一版本的离线壳，并区分故障回退和站点拒绝。by AI.Coding
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isAppAssetResponse,
  isCurrentAppShell,
  isOfflineShellReady,
  offlineCodeURLs,
  serveAppShell,
} from './navigation';

const index = new URL('https://island.test/kids-typing/index.html');
const oldHtml = '<!doctype html><html lang="zh-CN"><script src="./assets/old.js"></script>';
const newHtml = '<!doctype html><html lang="zh-CN"><script src="./assets/new.js"></script>';
/** 模拟 Workbox 当前版本的预缓存响应。 */
const shell = () => new Response(oldHtml, { headers: { 'Content-Type': 'text/html' } });

afterEach(() => vi.useRealTimers());

it('安装核对脚本、样式和预加载引用，拒绝同 JS 不同 CSS 的旧首页', () => {
  const knows = (url: string) =>
    ['main.js', 'main.css'].some((file) => url === new URL(`./assets/${file}`, index).href);
  const css = '<link rel="stylesheet" crossorigin href="./assets/main.css">';
  expect(
    isCurrentAppShell(
      '<script type="module" crossorigin src="./assets/main.js"></script>' + css,
      index,
      knows,
    ),
  ).toBe(true);
  expect(
    isCurrentAppShell(
      css + '<script src="/kids-typing/assets/main.js" type="module"></script>',
      index,
      knows,
    ),
  ).toBe(true);
  for (const invalid of [
    oldHtml,
    '<title>服务暂不可用</title>',
    css + '<script type="module" src="https://elsewhere.test/main.js"></script>',
    '<script type="module" src="./assets/main.js"></script>',
    '<script type="module" src="./assets/main.js"></script>' + css.replace('main.css', 'old.css'),
    '<script type="module" src="./assets/main.js"></script>' +
      css +
      '<link href="./assets/old.js" rel="modulepreload">',
  ]) {
    expect(isCurrentAppShell(invalid, index, knows)).toBe(false);
  }
});

it.each([
  ['main.js', 'text/javascript; charset=utf-8'],
  ['main.js', 'application/javascript'],
  ['main.css', 'text/css'],
] as const)('安装拒绝以 200 HTML 或部分响应替代 %s', (asset, mime) => {
  const resource = new URL(`./assets/${asset}`, index);
  expect(
    isAppAssetResponse(resource, new Response('', { headers: { 'Content-Type': mime } })),
  ).toBe(true);
  expect(isAppAssetResponse(resource, shell())).toBe(false);
  expect(
    isAppAssetResponse(
      resource,
      new Response('', { status: 206, headers: { 'Content-Type': mime } }),
    ),
  ).toBe(false);
});

describe('离线就绪核查', () => {
  const home = new URL('./', index);
  const entry = new URL('assets/main.js', home).href;
  const app = new URL('assets/App-dynamic.js', home).href;
  const css = new URL('assets/App-dynamic.css', home).href;
  const code = offlineCodeURLs(
    [
      { url: 'index.html', revision: '1' },
      'assets/main.js',
      { url: 'assets/App-dynamic.js', revision: '2' },
      'assets/App-dynamic.css',
      'icon.svg',
    ],
    home,
  );

  function cache() {
    const js = () => new Response('', { headers: { 'Content-Type': 'text/javascript' } });
    const files = new Map([
      [index.href, shell()],
      [entry, js()],
      [app, js()],
      [css, new Response('', { headers: { 'Content-Type': 'text/css' } })],
    ]);
    return { files, read: vi.fn(async (url: string) => files.get(url)) };
  }

  it('所有同版动态分片齐备才就绪，核查不读取正文', async () => {
    const { files, read } = cache();
    const dynamicScript = files.get(app)!;
    expect(await isOfflineShellReady(index, entry, code, read)).toBe(true);
    expect(read.mock.calls.map(([url]) => url)).toEqual([index.href, entry, app, css]);
    expect([...files.values()].every((response) => !response.bodyUsed)).toBe(true);
    files.delete(app);
    expect(await isOfflineShellReady(index, entry, code, read)).toBe(false);
    files.set(app, dynamicScript);
    files.set(css, shell());
    expect(await isOfflineShellReady(index, entry, code, read)).toBe(false);
  });

  it('旧入口、缺失首页和缓存读取失败都不报告就绪', async () => {
    const { files, read } = cache();
    const oldEntry = new URL('assets/old.js', home).href;
    files.set(oldEntry, files.get(entry)!);
    expect(await isOfflineShellReady(index, oldEntry, code, read)).toBe(false);
    expect(read).not.toHaveBeenCalled();
    files.delete(index.href);
    expect(await isOfflineShellReady(index, entry, code, read)).toBe(false);
    files.set(index.href, shell());
    read.mockRejectedValueOnce(new Error('cache unavailable'));
    expect(await isOfflineShellReady(index, entry, code, read)).toBe(false);
  });
});

describe('首页离线壳', () => {
  it('当前 Worker 控制的窗口保持同版分片，首次无缓存使用在线入口', async () => {
    const network = async () => new Response(newHtml);
    expect(await (await serveAppShell(index, shell(), network)).text()).toBe(oldHtml);
    expect(await (await serveAppShell(index, undefined, network)).text()).toBe(newHtml);
  });

  it.each([500, 502, 503, 504])('HTTP %i 带回退标记，首次无缓存保留原响应', async (status) => {
    const network = async () => new Response('unavailable', { status });
    const cached = await serveAppShell(index, shell(), network);
    expect(cached.status).toBe(200);
    expect(await cached.text()).toContain('data-offline-shell="true"');
    const uncached = await serveAppShell(index, undefined, network);
    expect(uncached.status).toBe(status);
  });

  it.each([401, 403, 404, 429, 501])('HTTP %i 保留站点原响应', async (status) => {
    const network = async () => new Response('rejected', { status });
    const response = await serveAppShell(index, shell(), network);
    expect(response.status).toBe(status);
    expect(await response.text()).toBe('rejected');
  });

  it('断网回退，无可用离线壳时返回网络失败', async () => {
    const network = async () => {
      throw new TypeError('offline');
    };
    expect(await (await serveAppShell(index, shell(), network)).text()).toContain('old.js');
    expect((await serveAppShell(index, undefined, network)).type).toBe('error');
  });

  it('在线连接迟迟不返回时有截止时间，并中止该网络请求', async () => {
    vi.useFakeTimers();
    const network = vi.fn<typeof fetch>(() => new Promise(() => {}));
    const response = serveAppShell(index, shell(), network);
    await vi.advanceTimersByTimeAsync(2200);
    expect(network.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(await (await response).text()).toContain('data-offline-shell="true"');
  });
});
