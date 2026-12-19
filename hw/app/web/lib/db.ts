// CoolerCheck · pg Pool ตัวเดียวต่อ process (ใช้ร่วมกับ submit/route.ts และ results/page.tsx ผ่าน globalThis)
import { Pool } from 'pg';

const g = globalThis as unknown as { __coolercheckPgPool?: Pool };

export function pool(): Pool {
  if (!g.__coolercheckPgPool) {
    g.__coolercheckPgPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  }
  return g.__coolercheckPgPool;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}
