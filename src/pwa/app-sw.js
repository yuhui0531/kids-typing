// 先处理打开应用的导航，再注册 Workbox 的预缓存路由。by AI.Coding
import { cacheNames, setCacheNameDetails } from 'workbox-core';
import {
  addPlugins,
  cleanupOutdatedCaches,
  getCacheKeyForURL,
  matchPrecache,
  precacheAndRoute,
} from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import {
  isAppAssetResponse,
  isCurrentAppShell,
  isOfflineShellReady,
  offlineCodeURLs,
  serveAppShell,
} from './navigation';

const home = new URL(self.registration.scope);
const index = new URL('index.html', home);
// 旧缓存可能存着未核验的响应。保持旧 Worker 的资源，直到新版本安装成功并激活。
setCacheNameDetails({ precache: 'precache-verified-v1' });

registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    url.origin === home.origin &&
    (url.pathname === home.pathname || url.pathname === index.pathname),
  async () => serveAppShell(index, await matchPrecache(index.href)),
);

const manifest = self.__WB_MANIFEST;
precacheAndRoute(manifest);
const code = offlineCodeURLs(manifest, home);
addPlugins([
  {
    // 部署切换时若 CDN 返旧首页，拒绝安装这版，避免激活后清掉真正匹配的旧分片。
    async cacheWillUpdate({ request, response }) {
      if (!isAppAssetResponse(new URL(request.url), response)) return null;
      if (request.url !== index.href) return response;
      const html = await response.clone().text();
      return isCurrentAppShell(html, index, (url) => getCacheKeyForURL(url) !== undefined)
        ? response
        : null;
    },
  },
]);
cleanupOutdatedCaches();

async function offlineShellReady(entry) {
  const cache = await caches.open(cacheNames.precache);
  return isOfflineShellReady(index, entry, code, (url) => {
    const key = getCacheKeyForURL(url);
    return key ? cache.match(key) : Promise.resolve(undefined);
  });
}

// 当前首页与所有同版脚本和样式均可用才报告离线就绪，包含动态加载的分片。
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'offline-shell-check' || typeof event.data.entry !== 'string') return;
  const port = event.ports[0];
  if (!port) return;
  event.waitUntil(
    offlineShellReady(event.data.entry).then(
      (ready) => port.postMessage(ready),
      () => port.postMessage(false),
    ),
  );
});
// 已打开的练习继续使用当前版本及其资源。所有旧标签关闭后，再激活待更新版本。
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
