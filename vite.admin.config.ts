import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// 管理后台：独立入口 admin/，产物 dist-admin/，路径 /admin/。不注册孩子端 Service Worker，不加载孩子端字体和音效。
// 路径相对于 root（admin/）。
export default defineConfig({
  root: 'admin',
  base: '/admin/',
  publicDir: false,
  plugins: [svelte({ configFile: '../svelte.config.js' })],
  build: { outDir: '../dist-admin', emptyOutDir: true },
  server: {
    port: 5174,
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false } },
  },
});
