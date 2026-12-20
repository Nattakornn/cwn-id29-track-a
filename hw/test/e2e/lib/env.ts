// ค่ากลางของชุดทดสอบ (ใช้ร่วมกันระหว่าง playwright.config.ts · global-setup · helpers)
// ทุกค่าเป็นค่าของโหมดจำลองที่เปิดเผยใน .env.example / README-final (ไม่มีความลับจริง)
import path from 'node:path';

/** URL ของเว็บโหมดจำลอง · เปลี่ยนได้ด้วย env BASE_URL */
export const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3430').replace(/\/+$/, '');
/** header X-Test-Key ของ /api/test/* (ค่าจำลองจาก .env.example) */
export const TEST_KEY = process.env.TEST_KEY || 'hw-test-key';
/** รหัสผ่านบัญชีทดสอบโหมดจำลอง (README-final หัวข้อ 2) */
export const PASSWORD = process.env.TEST_PASSWORD || 'Hw-test-pass';

/** ขนาดวิดีโอ = ขนาดหน้าจอ (1:1 ไม่ย่อ) เพื่อให้ GIF 960 px อ่านตัวอักษรได้ชัด */
export const VIDEO_SIZE = { width: 960, height: 540 } as const;
export const VIEWPORT = { width: 960, height: 540 } as const;

/** โฟลเดอร์ test/e2e */
export const E2E_DIR = path.resolve(__dirname, '..');
/** โฟลเดอร์ test/ */
export const TEST_DIR = path.resolve(E2E_DIR, '..');
/** ผลรัน (results.json · log · notes) */
export const RUN_DIR = path.join(TEST_DIR, 'evidence', 'run');
/** ภาพทดสอบที่สร้างใหม่ทุกครั้งก่อนรัน (ไม่ commit) */
export const FIXTURE_DIR = path.join(E2E_DIR, 'fixtures', 'img');
/** โฟลเดอร์ app/ ของแผน (ใช้กับ docker compose -p coolercheck ในข้อที่ต้องหยุด/เปิด service) */
export const APP_DIR = path.resolve(TEST_DIR, '..', 'app');
export const COMPOSE_PROJECT = process.env.COMPOSE_PROJECT || 'coolercheck';
