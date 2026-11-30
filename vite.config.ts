import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

declare const process: { env: Record<string, string | undefined> };

// GitHub Pages 部署在 /<仓库名>/ 下；用 BASE 环境变量覆盖
export default defineConfig({
  base: process.env.BASE ?? '/kids-typing/',
  plugins: [
    svelte(),
    VitePWA({
      // 静默更新：新版本下次打开时生效，不弹窗
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icon.svg'],
      manifest: {
        name: '小八打字岛',
        short_name: '小八打字',
        lang: 'zh-CN',
        display: 'standalone',
        background_color: '#FFF7E8',
        theme_color: '#FFF7E8',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // 接口和管理后台不走离线页兜底（后台是另一份构建，不在预缓存里）
        navigateFallbackDenylist: [/^\/api\//, /^\/v1\//, /^\/admin(\/|$)/],
      },
    }),
  ],
  // 开发时把接口转给本机服务（npm run server）
  // 保留浏览器的 Host：服务端 CSRF 要求 Origin 和 Host 一致（线上 Caddy 也是原样转发）
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: false },
      '/v1': { target: 'http://localhost:8787', changeOrigin: false },
    },
  },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'server/**/*.test.mjs'] },
});
