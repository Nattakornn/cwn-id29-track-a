// global-setup: ตรวจ Entry Criteria ของ TEST-PLAN §6 ก่อนรัน
//  1. GET /api/health = 200 {"status":"ok"} (รอได้ถึง HEALTH_WAIT_MS · ค่าปริยาย 120 วินาที)
//  3. สร้าง fixtures ใหม่ทั้งหมดใน test/e2e/fixtures/img/ และตรวจขนาด 3 ไฟล์ G2
import fs from 'node:fs';
import { BASE_URL, RUN_DIR } from './env';
import { buildAll } from './fixtures';

async function waitHealth(timeoutMs: number): Promise<void> {
  const until = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < until) {
    try {
      const r = await fetch(BASE_URL + '/api/health', { cache: 'no-store' });
      const body = await r.text();
      if (r.status === 200 && JSON.parse(body).status === 'ok') return;
      last = `HTTP ${r.status} ${body.slice(0, 200)}`;
    } catch (e) {
      last = String(e);
    }
    await new Promise((res) => setTimeout(res, 2000));
  }
  throw new Error(
    `เว็บโหมดจำลองที่ ${BASE_URL} ยังไม่พร้อม (${last}) · เปิดด้วย: cd app && (test -f .env || cp .env.example .env) && ` +
      'WEB_PORT=3430 docker compose -p coolercheck up -d --build',
  );
}

export default async function globalSetup(): Promise<void> {
  await waitHealth(Number(process.env.HEALTH_WAIT_MS || 120_000));
  const lines = buildAll();
  fs.mkdirSync(RUN_DIR, { recursive: true });
  console.log(`[global-setup] ${BASE_URL}/api/health = ok · fixtures ${lines.length} ไฟล์ (ขนาด G2 ตรวจแล้ว)`);
}
