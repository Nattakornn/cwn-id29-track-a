// CoolerCheck · migration + seed ตอน container web เริ่ม (เรียกจาก scripts/start.sh)
//   1) รัน db/schema.sql (idempotent)
//   2) โหมดจำลอง: seed บัญชี staff1 · staff2 · reviewer1 · admin1 รหัสผ่าน Hw-test-pass (DESIGN §7 ส่วนที่ 2)
//      โหมดอื่น: seed เฉพาะเมื่อมี SEED_PASSWORD ใน env (ไม่เก็บรหัสผ่านจริงในไฟล์)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const MOCK_PASSWORD = 'Hw-test-pass';

function isMock(): boolean {
  const m = (process.env.AI_MODE ?? '').trim().toLowerCase();
  return m === '' || m === 'mock';
}

async function main(): Promise<void> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock(424242)');
    await client.query(readFileSync(path.join(here, 'schema.sql'), 'utf8'));
    const password = isMock() ? MOCK_PASSWORD : process.env.SEED_PASSWORD;
    if (password) {
      const hash = await bcrypt.hash(password, 10);
      await client.query('SELECT seed_mock_accounts($1)', [hash]);
      console.log('[migrate] schema applied · accounts seeded');
    } else {
      console.log('[migrate] schema applied · no SEED_PASSWORD, accounts not seeded');
    }
    await client.query('SELECT pg_advisory_unlock(424242)');
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('[migrate] failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
