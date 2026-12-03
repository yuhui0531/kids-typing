// 先处理打开应用的导航，再注册 Workbox 的预缓存路由。
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';

const home = new URL(self.registration.scope);
const index = new URL('index.html', home);

registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    url.origin === home.origin &&
    (url.pathname === home.pathname || url.pathname === index.pathname),
  async () => {
    // 首次在线打开也要检查最新 HTML；断网或网络迟迟无响应时仍能练习。
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(index, { cache: 'no-store', signal: controller.signal });
      if (response.ok) return response;
    } catch {
      // 使用当前已完整安装的一套离线资源。
    } finally {
      clearTimeout(timer);
    }
    return (await matchPrecache(index.href)) ?? Response.error();
  },
);

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
