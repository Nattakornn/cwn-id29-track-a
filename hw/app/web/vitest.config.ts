import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // เทสต์ DB (TEST_DATABASE_URL) ล้างตารางร่วมกัน จึงรันไฟล์ทีละไฟล์
    fileParallelism: false,
  },
});
