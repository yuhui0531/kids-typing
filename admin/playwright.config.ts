// 单独运行后台本地验收，复用已启动的临时后端与 Vite。by AI.Coding
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '../e2e',
  testMatch: 'admin.spec.ts',
  outputDir: '../test-results/admin',
  use: { browserName: 'chromium' },
});
