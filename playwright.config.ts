import { defineConfig, devices } from '@playwright/test';

declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:4174/kids-typing/', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'npm run build && npx vite preview --port 4174 --strictPort',
    url: 'http://localhost:4174/kids-typing/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
