import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', workers: 1, timeout: 60000,
  use: { baseURL: 'http://127.0.0.1:4178', viewport: { width: 1280, height: 800 }, launchOptions: { args: ['--enable-unsafe-swiftshader'], ...(process.env.VIPER_BROWSER_BIN ? { executablePath: process.env.VIPER_BROWSER_BIN } : {}) } },
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 4178 --strictPort', url: 'http://127.0.0.1:4178', reuseExistingServer: true },
});
