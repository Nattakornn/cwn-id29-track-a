// API ทดสอบ: เปิดเมื่อ ENABLE_TEST_API=1 · ต้องมี X-Test-Key ตรงกับ TEST_KEY ไม่ตรง → 403
import { json } from './db';

export function testApiGuard(req: Request): Response | null {
  if ((process.env.ENABLE_TEST_API ?? '').trim() !== '1') return json({ error: 'not found' }, 404);
  const key = process.env.TEST_KEY ?? '';
  if (!key || req.headers.get('x-test-key') !== key) return json({ error: 'forbidden' }, 403);
  return null;
}
