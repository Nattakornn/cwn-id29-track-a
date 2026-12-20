// Playwright config · CoolerCheck ระยะ D (โหมดจำลอง) · TEST-PLAN §1 · §2.3
//  - baseURL จาก env BASE_URL (ค่าปริยาย http://127.0.0.1:3430)
//  - workers 1 · fullyParallel false: ทุกข้อใช้ฐานข้อมูลและ Dispatcher ร่วมกัน และ reset ก่อนทุกข้อ
//  - video: 'on' ขนาด 960x540 ทุก test (D07 แปลงเป็น evidence/gif/TC-<รหัส>.gif)
//  - reporter: list (หน้าจอ) + json → test/evidence/run/results.json
import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { BASE_URL, RUN_DIR, VIDEO_SIZE, VIEWPORT } from './lib/env';

export default defineConfig({
  testDir: './tests',
  globalSetup: './lib/global-setup.ts',
  outputDir: './test-results',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: true,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['json', { outputFile: process.env.RESULTS_JSON || path.join(RUN_DIR, 'results.json') }],
  ],
  use: {
    baseURL: BASE_URL,
    viewport: VIEWPORT,
    // video: 'on' · 960x540
    video: { mode: 'on', size: VIDEO_SIZE },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: VIEWPORT, deviceScaleFactor: 1 },
    },
  ],
});
