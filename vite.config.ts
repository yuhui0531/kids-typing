import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

declare const process: { env: Record<string, string | undefined> };

// GitHub Pages 部署在 /<仓库名>/ 下；用 BASE 环境变量覆盖
export default defineConfig({
  base: process.env.BASE ?? '/kids-typing/',
  plugins: [svelte()],
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
