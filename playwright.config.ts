import { defineConfig, devices } from '@playwright/test';

declare const process: { env: Record<string, string | undefined> };

// 孩子端必须登录家庭账户：先起一个临时库的接口服务，再起指向它的孩子端
const API = 'http://localhost:8788';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:4174/kids-typing/', ...devices['Desktop Chrome'] },
  webServer: [
    {
      command: `rm -rf test-results/e2e-data && npm run build:server && DATA_DIR=test-results/e2e-data PORT=8788 REG_PER_DAY=50 node dist-server/server.mjs`,
      url: `${API}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `VITE_SYNC_URL=${API} npm run build && npx vite preview --port 4174 --strictPort`,
      url: 'http://localhost:4174/kids-typing/',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
