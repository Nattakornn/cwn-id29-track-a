// Dispatcher · G4 ลำดับ 4:1 (กรณี V9) · G5 ลองซ้ำ · upstream_stats
// - ส่วนแรกรันเสมอ: จำลองการหยิบด้วยฟังก์ชันเดียวกับ dispatcher (wantUrgent + nextState)
// - ส่วนที่สองรันเมื่อมี TEST_DATABASE_URL (ฐานข้อมูลทิ้งได้ · เทสต์จะล้างตาราง) ใช้ SQL จริงของ claimNext
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import { wantUrgent } from '../lib/rules';
import {
  claimNext,
  loadConfig,
  nextState,
  parseUpstreams,
  processItem,
  upstreamOutcomes,
  sweepStuck,
  type DispatcherConfig,
  type DispatcherState,
} from '../dispatcher/index';

// V9: ปกติ 10 + ด่วน 5 + ด่วน 5 (ส่งตามลำดับนี้ขณะหยุด dispatcher แล้วเปิด)
const V9_EXPECTED = 'UUUUNUUUUNUUNNNNNNNN';

type SimItem = { id: number; urgent: boolean; receivedAt: number; seq: number | null; queued: boolean };

function v9Items(): SimItem[] {
  const items: SimItem[] = [];
  let id = 0;
  const batch = (n: number, urgent: boolean, receivedAt: number) => {
    for (let i = 0; i < n; i++) items.push({ id: ++id, urgent, receivedAt, seq: null, queued: true });
  };
  batch(10, false, 1);
  batch(5, true, 2);
  batch(5, true, 3);
  return items;
}

/** เลียนแบบ claim SQL หัวข้อ 6.2 ด้วยฟังก์ชันของ dispatcher */
function simulateClaim(state: DispatcherState, items: SimItem[]): { state: DispatcherState; item: SimItem } | null {
  const normalWaiting = items.some((i) => i.queued && !i.urgent && i.seq === null);
  const want = wantUrgent(normalWaiting, state.consecutive_urgent);
  const cand = items
    .filter((i) => i.queued)
    .sort((a, b) => Number(b.urgent === want) - Number(a.urgent === want) || a.receivedAt - b.receivedAt || a.id - b.id);
  if (!cand.length) return null;
  const item = cand[0];
  const ns = nextState(state, item);
  item.seq = ns.seq;
  item.queued = false;
  return { state: ns.state, item };
}

describe('G4 · ลำดับการหยิบ (จำลอง)', () => {
  it('V9: ปกติ 10 + ด่วน 5 + 5 → ด ด ด ด ป ด ด ด ด ป ด ด ป ป …', () => {
    const items = v9Items();
    let state: DispatcherState = { paused: false, consecutive_urgent: 0, next_seq: 0 };
    let order = '';
    for (;;) {
      const r = simulateClaim(state, items);
      if (!r) break;
      state = r.state;
      order += r.item.urgent ? 'U' : 'N';
    }
    expect(order).toBe(V9_EXPECTED);
    // ด่วนทั้ง 10 ถูกหยิบก่อนรายการปกติที่ 3
    const normal3 = items.filter((i) => !i.urgent).sort((a, b) => a.id - b.id)[2];
    expect(items.filter((i) => i.urgent).every((u) => u.seq! < normal3.seq!)).toBe(true);
    expect(items.map((i) => i.seq).sort((a, b) => a! - b!)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('ไม่มีปกติรอ → หยิบด่วนต่อได้เกิน 4', () => {
    let s: DispatcherState = { paused: false, consecutive_urgent: 0, next_seq: 0 };
    for (let i = 0; i < 6; i++) {
      expect(wantUrgent(false, s.consecutive_urgent)).toBe(true);
      s = nextState(s, { urgent: true, seq: null }).state;
    }
    expect(s.consecutive_urgent).toBe(6);
  });

  it('หยิบซ้ำ (G5) ไม่เปลี่ยน seq และไม่นับ consecutive_urgent', () => {
    const s: DispatcherState = { paused: false, consecutive_urgent: 3, next_seq: 7 };
    const r = nextState(s, { urgent: true, seq: 2 });
    expect(r).toEqual({ state: s, seq: 2, firstPick: false });
    const n = nextState(s, { urgent: false, seq: null });
    expect(n.seq).toBe(8);
    expect(n.state).toEqual({ paused: false, consecutive_urgent: 0, next_seq: 8 });
  });
});

describe('X-Upstream', () => {
  it('หลายที่อยู่คั่นด้วยจุลภาค · ค่าว่างไม่นับ', () => {
    expect(parseUpstreams('127.0.0.1:8201')).toEqual(['127.0.0.1:8201']);
    expect(parseUpstreams('10.0.0.2:8101, 10.0.0.3:8201')).toEqual(['10.0.0.2:8101', '10.0.0.3:8201']);
    expect(parseUpstreams('a:1, b:2 : c:3')).toEqual(['a:1', 'b:2', 'c:3']);
    expect(parseUpstreams('')).toEqual([]);
    expect(parseUpstreams(null)).toEqual([]);
    expect(parseUpstreams('-')).toEqual([]);
  });

  it('ที่อยู่ซ้ำ "A, B, A" · เก็บทั้งความล้มเหลวและผลสุดท้าย · เรียงตามชื่อ', () => {
    expect(upstreamOutcomes(['u-b:1', 'u-a:1', 'u-b:1'], true)).toEqual([
      { upstream: 'u-a:1', ok: false, failed: true },
      { upstream: 'u-b:1', ok: true, failed: true },
    ]);
    expect(upstreamOutcomes(['u-a:1', 'u-b:1'], true)).toEqual([
      { upstream: 'u-a:1', ok: false, failed: true },
      { upstream: 'u-b:1', ok: true, failed: false },
    ]);
    expect(upstreamOutcomes(['u-a:1'], false)).toEqual([{ upstream: 'u-a:1', ok: false, failed: true }]);
  });

  it('ไม่ต้องแก้โค้ดเพื่อเปลี่ยนเป็นโหมด GPU', () => {
    const c = loadConfig({ AI_BASE_URL: 'http://203.0.113.5:8080/', AI_API_KEY: 'k', DATABASE_URL: 'x' });
    expect(c.baseUrl).toBe('http://203.0.113.5:8080');
    expect(c.workers).toBe(4);
    expect(c.timeoutMs).toBe(60_000);
    expect(c.stuckMs).toBe(70_000);
  });
});

// ---------------------------------------------------------------------------
// ฐานข้อมูลจริง
// ---------------------------------------------------------------------------

const DB_URL = process.env.TEST_DATABASE_URL;
const dbDescribe = DB_URL ? describe : describe.skip;

dbDescribe('Dispatcher กับ PostgreSQL จริง', () => {
  let pool: pg.Pool;
  let server: Server;
  let cfg: DispatcherConfig;
  let userId: number;
  const dir = mkdtempSync(path.join(tmpdir(), 'cc-disp-'));
  const seen: { filename: string; attempt: number; xAttempt: string | null; auth: string | null; len: number }[] = [];

  // mock-ai ย่อ: ตอบตามชื่อไฟล์ และจำลอง X-Upstream แบบ NGINX (ลองตัวแรกล้มก่อนสำหรับชื่อที่มี "hop")
  const respond = (filename: string, attempt: number) => {
    if (/poison/i.test(filename)) return { status: 500, body: { error: 'poison' } };
    if (/fail2/i.test(filename) && attempt <= 2) return { status: 500, body: { error: 'fail2' } };
    const m = /^a(\d+)_f(\d+)_s(\d+)/i.exec(filename);
    const [a, f, s] = m ? [+m[1], +m[2], +m[3]] : [8, 8, 8];
    const box = (cls: string) => ({ cls, conf: 0.9, xyxy: [1, 1, 5, 5] });
    const boxes = [
      ...Array.from({ length: a }, () => box('coca-cola')),
      ...Array.from({ length: f }, () => box('fanta')),
      ...Array.from({ length: s }, () => box('sprite')),
      { cls: 'sprite', conf: 0.2, xyxy: [0, 0, 1, 1] }, // ต่ำกว่า conf_threshold ไม่นับ
    ];
    return {
      status: 200,
      body: { model: 'trained', imgsz: 640, conf_threshold: 0.25, width: 10, height: 10, boxes, infer_ms: 1 },
    };
  };

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: DB_URL, max: 8 });
    await pool.query(readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
    const u = await pool.query(
      `INSERT INTO users (username, password_hash, role, unit_id) VALUES ('disp_test', 'x', 'staff', 'U1')
       ON CONFLICT (username) DO UPDATE SET username = EXCLUDED.username RETURNING id`,
    );
    userId = u.rows[0].id;
    server = createServer((req, res) => {
      let data = '';
      req.on('data', (d) => (data += d));
      req.on('end', () => {
        const b = JSON.parse(data);
        seen.push({
          filename: b.filename,
          attempt: b.attempt,
          xAttempt: (req.headers['x-attempt'] as string) ?? null,
          auth: req.headers.authorization ?? null,
          len: Buffer.from(b.image_b64, 'base64').length,
        });
        const r = respond(b.filename, b.attempt);
        const up = /aba/.test(b.filename) ? 'u-a:8101, u-b:8201, u-a:8101' : /hop/.test(b.filename) ? 'u-a:8101, u-b:8201' : b.attempt % 2 ? 'u-a:8101' : 'u-b:8201';
        res.writeHead(r.status, { 'Content-Type': 'application/json', 'X-Upstream': up, 'X-Request-Id': `rid-${b.item_id}-${b.attempt}` });
        res.end(JSON.stringify(r.body));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;
    cfg = { ...loadConfig({ AI_BASE_URL: `http://127.0.0.1:${port}`, AI_API_KEY: 'test-key', DATABASE_URL: DB_URL }), retryDelayMs: 0, uploadDir: dir };
  });

  afterAll(async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await pool?.end();
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE items, batches, item_attempts, overrides, upstream_stats RESTART IDENTITY CASCADE');
    await pool.query('UPDATE dispatcher_state SET paused = false, consecutive_urgent = 0, next_seq = 0 WHERE id = 1');
    seen.length = 0;
  });

  async function addBatch(names: string[], urgent: boolean): Promise<void> {
    const b = await pool.query(
      `INSERT INTO batches (user_id, unit_id, urgent, item_count, received_at)
       VALUES ($1, 'U1', $2, $3, clock_timestamp()) RETURNING id, received_at`,
      [userId, urgent, names.length],
    );
    for (const n of names) {
      const p = path.join(dir, n);
      writeFileSync(p, Buffer.from(`img:${n}`));
      await pool.query(
        `INSERT INTO items (batch_id, unit_id, urgent, filename, file_path, size_bytes, received_at)
         VALUES ($1, 'U1', $2, $3, $4, 1, $5)`,
        [b.rows[0].id, urgent, n, p, b.rows[0].received_at],
      );
    }
  }

  it('V9 ด้วย SQL จริง · 4 worker หยิบพร้อมกัน', async () => {
    await pool.query('UPDATE dispatcher_state SET paused = true WHERE id = 1');
    await addBatch(Array.from({ length: 10 }, (_, i) => `n${i}.jpg`), false);
    await addBatch(Array.from({ length: 5 }, (_, i) => `u${i}.jpg`), true);
    await addBatch(Array.from({ length: 5 }, (_, i) => `v${i}.jpg`), true);
    expect((await claimNext(pool)).kind).toBe('paused');
    await pool.query('UPDATE dispatcher_state SET paused = false WHERE id = 1');

    const worker = async () => {
      for (;;) {
        const r = await claimNext(pool);
        if (r.kind !== 'item') return;
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const rows = (await pool.query('SELECT urgent, seq, attempts, status FROM items ORDER BY seq')).rows;
    expect(rows.map((r) => (r.urgent ? 'U' : 'N')).join('')).toBe(V9_EXPECTED);
    expect(rows.map((r) => r.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(rows.every((r) => r.attempts === 1 && r.status === 'PROCESSING')).toBe(true);
  });

  it('G5 · fail2 → ผลปกติ attempts 3 · poison → ERROR attempts 3 · seq ไม่เปลี่ยน · upstream_stats', async () => {
    await addBatch(['a9_f7_s5_fail2.jpg', 'poison.jpg', 'a0_f0_s0.jpg', 'a8_f8_s8_hop.jpg'], false);
    for (let guard = 0; guard < 50; guard++) {
      const r = await claimNext(pool);
      if (r.kind !== 'item') {
        const left = await pool.query("SELECT 1 FROM items WHERE status IN ('QUEUED','PROCESSING')");
        if (left.rowCount === 0) break;
        await new Promise((res) => setTimeout(res, 20));
        continue;
      }
      await processItem(pool, r.item, cfg);
    }
    const items = (
      await pool.query('SELECT filename, status, original_status, attempts, seq, cola, fanta, sprite, upstream, request_id, raw FROM items ORDER BY id')
    ).rows;
    const by = Object.fromEntries(items.map((i) => [i.filename, i]));
    // a9_f7_s5 → T=21, N=5 → OK
    expect(by['a9_f7_s5_fail2.jpg']).toMatchObject({ status: 'OK', original_status: 'OK', attempts: 3, seq: 1, cola: 9, fanta: 7, sprite: 5 });
    expect(by['a9_f7_s5_fail2.jpg'].raw.boxes.length).toBe(22);
    expect(by['a9_f7_s5_fail2.jpg'].request_id).toMatch(/^rid-\d+-3$/);
    expect(by['poison.jpg']).toMatchObject({ status: 'ERROR', original_status: 'ERROR', attempts: 3, seq: 2 });
    expect(by['a0_f0_s0.jpg']).toMatchObject({ status: 'INVALID', attempts: 1 });
    expect(by['a8_f8_s8_hop.jpg']).toMatchObject({ status: 'OK', attempts: 1, upstream: 'u-b:8201' });

    const att = (await pool.query('SELECT i.filename, a.attempt_no, a.http_status FROM item_attempts a JOIN items i ON i.id = a.item_id ORDER BY a.item_id, a.attempt_no')).rows;
    expect(att.filter((a) => a.filename === 'poison.jpg').map((a) => a.http_status)).toEqual([500, 500, 500]);
    expect(att.filter((a) => a.filename === 'a9_f7_s5_fail2.jpg').map((a) => a.http_status)).toEqual([500, 500, 200]);

    // ไม่มีครั้งที่ 4 · attempt ใน body ตรงกับ X-Attempt · Bearer · ภาพต้นฉบับครบไบต์
    expect(seen.filter((s) => s.filename === 'poison.jpg').map((s) => s.attempt)).toEqual([1, 2, 3]);
    expect(seen.every((s) => String(s.attempt) === s.xAttempt && s.auth === 'Bearer test-key')).toBe(true);
    expect(seen.every((s) => s.len === Buffer.byteLength(`img:${s.filename}`))).toBe(true);

    const stats = Object.fromEntries((await pool.query('SELECT * FROM upstream_stats')).rows.map((r) => [r.upstream, r]));
    // ok ครั้งสุดท้าย: fail2 a3 → u-a · a0 a1 → u-a · hop → u-b (u-a ก่อนหน้าล้มเหลว)
    expect(stats['u-a:8101'].count).toBe(2);
    expect(stats['u-a:8101'].last_ok).toBe(false); // hop: u-a ถูกนับว่าล้มเหลวทีหลังสุด
    expect(stats['u-b:8201'].count).toBe(1);
    expect(stats['u-b:8201'].last_ok).toBe(true);
  });

  it('X-Upstream "A, B, A" สำเร็จ → A มีทั้ง last_fail_at และ last_ok_at · count + 1', async () => {
    await addBatch(['a8_f8_s8_aba.jpg'], false);
    const r = await claimNext(pool);
    expect(r.kind).toBe('item');
    if (r.kind === 'item') await processItem(pool, r.item, cfg);
    const stats = Object.fromEntries((await pool.query('SELECT * FROM upstream_stats')).rows.map((x) => [x.upstream, x]));
    expect(stats['u-a:8101']).toMatchObject({ count: 1, last_ok: true });
    expect(stats['u-a:8101'].last_ok_at).not.toBeNull();
    expect(stats['u-a:8101'].last_fail_at).not.toBeNull();
    expect(stats['u-b:8201']).toMatchObject({ count: 0, last_ok: false, last_ok_at: null });
    expect(stats['u-b:8201'].last_fail_at).not.toBeNull();
    const it1 = (await pool.query('SELECT status, upstream FROM items')).rows[0];
    expect(it1).toMatchObject({ status: 'OK', upstream: 'u-a:8101' });
  });

  it('PROCESSING ค้างเกิน 70 วินาที = ไม่สำเร็จ 1 ครั้ง', async () => {
    await addBatch(['x1.jpg', 'x2.jpg'], false);
    await claimNext(pool);
    await claimNext(pool);
    await pool.query("UPDATE items SET processing_at = now() - interval '71 seconds' WHERE filename = 'x1.jpg'");
    await pool.query("UPDATE items SET attempts = 3, processing_at = now() - interval '71 seconds' WHERE filename = 'x2.jpg'");
    expect(await sweepStuck(pool, cfg)).toBe(2);
    const rows = Object.fromEntries((await pool.query('SELECT filename, status, original_status, attempts FROM items')).rows.map((r) => [r.filename, r]));
    expect(rows['x1.jpg']).toMatchObject({ status: 'QUEUED', attempts: 1 });
    expect(rows['x2.jpg']).toMatchObject({ status: 'ERROR', original_status: 'ERROR', attempts: 3 });
    const n = await pool.query('SELECT count(*)::int AS n FROM item_attempts');
    expect(n.rows[0].n).toBe(2);
  });
});
