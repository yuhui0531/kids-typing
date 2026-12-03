// 老版本固定注册 sw.js，新页面只注册 app-sw.js。旧地址负责这一次交接。
self.importScripts('./app-sw.js');

let openingWindow;
const home = new URL(self.registration.scope);
const index = new URL('index.html', home);
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // 下载期间即使用户切了标签，也不要把后来聚焦的另一个页面重新打开。
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      openingWindow = windows.find((client) => {
        const url = new URL(client.url);
        return (
          client.visibilityState === 'visible' &&
          client.frameType !== 'nested' &&
          url.origin === home.origin &&
          (url.pathname === home.pathname || url.pathname === index.pathname)
        );
      })?.id;
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      if (!openingWindow) return;
      const client = await self.clients.get(openingWindow);
      // 导航提交要等 activate 完成；后台标签在下次打开时会走新版导航策略。
      if (client?.visibilityState === 'visible') void client.navigate(client.url).catch(() => {});
    })(),
  );
});
