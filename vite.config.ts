import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

declare const process: { env: Record<string, string | undefined> };

// GitHub Pages 部署在 /<仓库名>/ 下；用 BASE 环境变量覆盖
export default defineConfig({
  base: process.env.BASE ?? '/kids-typing/',
  build: {
    rolldownOptions: {
      output: {
        // 活动校验和出题共用的静态题库单独缓存。仅修改界面时无需重新下载整套题。
        codeSplitting: {
          groups: [
            {
              name: 'practice-content',
              test: /\/src\/(?:content\/(?:packs\/[^/]+|words)|activities\/islands\/(?:content|challenges))\.ts$/,
            },
          ],
        },
      },
    },
  },
  plugins: [
    svelte(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'app-sw.js',
      registerType: 'autoUpdate',
      // 主程序在电脑端成功加载后才注册，手机和平板只使用轻量提示页。
      injectRegister: false,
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
      injectManifest: {
        rollupFormat: 'iife',
        globPatterns: ['**/*.{js,css,html,svg,webp,woff2}'],
        globIgnores: ['sw.js'],
      },
    }),
  ],
  // 开发时把接口转给本机服务（npm run server）
  // 保留浏览器的 Host：服务端 CSRF 要求 Origin 和 Host 一致（线上 Caddy 也是原样转发）
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: false },
    },
  },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'server/**/*.test.mjs'] },
});
