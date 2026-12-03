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
    // 慢网也等本次导航的在线页面，只有网络请求失败才打开离线首页。
    try {
      return await fetch(index, { cache: 'no-store' });
    } catch {
      return (await matchPrecache(index.href)) ?? Response.error();
    }
  },
);

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
// 已打开的练习继续使用当前版本及其资源。所有旧标签关闭后，再激活待更新版本。
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
