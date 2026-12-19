// CoolerCheck · Outbox Dispatcher (DESIGN.md หัวข้อ 3 · 5 · 6)
// - รันเป็น process แยกใน container web:  tsx dispatcher/index.ts  (หรือ node dist/dispatcher/index.js)
// - G4  หยิบงานตาม claim transaction หัวข้อ 6.2 (ล็อก dispatcher_state · seq เฉพาะครั้งแรก · ด่วนติดกัน ≤ 4 ขณะมีปกติรอ)
// - G5  ลองซ้ำไม่เกิน 3 ครั้ง · timeout 60 วินาที · PROCESSING ค้างเกิน 70 วินาที = ไม่สำเร็จ 1 ครั้ง
// - 6.5 upstream_stats จาก X-Upstream (หลายค่าคั่นด้วยจุลภาค: ตัวก่อนหน้าล้มเหลว ตัวสุดท้ายเป็นผล)
// ใช้ได้ทั้งโหมดจำลองและโหมด GPU โดยเปลี่ยนแค่ AI_BASE_URL / AI_API_KEY ใน env (ไม่แก้โค้ด)

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import {
  MAX_ATTEMPTS,
  REQUEST_TIMEOUT_MS,
  RETRY_DELAY_MS,
  STUCK_PROCESSING_MS,
  countAnswer,
  evaluate,
  isSuccessfulResponse,
  statusAfterFailure,
  wantUrgent,
} from '../lib/rules';

// ---------------------------------------------------------------------------
// การตั้งค่า
// ---------------------------------------------------------------------------

export type DispatcherConfig = {
  databaseUrl: string;
  baseUrl: string;
  apiKey: string;
  workers: number;
  timeoutMs: number;
  retryDelayMs: number;
  stuckMs: number;
  pausedPollMs: number;
  idlePollMs: number;
  sweepEveryMs: number;
  uploadDir: string;
  model: 'trained' | 'baseline';
};

export function loadConfig(env: Record<string, string | undefined> = process.env): DispatcherConfig {
  const num = (v: string | undefined, d: number) => {
    const n = Number(v);
    return v !== undefined && v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : d;
  };
  return {
    databaseUrl: env.DATABASE_URL ?? '',
    baseUrl: (env.AI_BASE_URL ?? 'http://nginx:8080').trim().replace(/\/+$/, ''),
    apiKey: env.AI_API_KEY ?? '',
    workers: Math.max(1, Math.floor(num(env.DISPATCHER_WORKERS, 4))),
    timeoutMs: REQUEST_TIMEOUT_MS,
    retryDelayMs: RETRY_DELAY_MS,
    stuckMs: STUCK_PROCESSING_MS,
    pausedPollMs: 200,
    idlePollMs: num(env.DISPATCHER_IDLE_MS, 100),
    sweepEveryMs: 5_000,
    uploadDir: env.UPLOAD_DIR ?? process.cwd(),
    model: env.AI_MODEL === 'baseline' ? 'baseline' : 'trained',
  };
}

// ---------------------------------------------------------------------------
// log สั้นทาง stdout (ข้อความผิดพลาดเดิมซ้ำจะไม่พิมพ์ซ้ำ)
// ---------------------------------------------------------------------------

let lastErr = '';
export function log(msg: string): void {
  process.stdout.write(`[dispatcher] ${msg}\n`);
}
function logErr(where: string, e: unknown): void {
  const m = `${where}: ${e instanceof Error ? e.message : String(e)}`;
  if (m === lastErr) return;
  lastErr = m;
  log(`ERR ${m}`);
}

// ---------------------------------------------------------------------------
// G4 · claim (DESIGN หัวข้อ 6.2)
// ---------------------------------------------------------------------------

export type DispatcherState = { paused: boolean; consecutive_urgent: number; next_seq: number };

export type ClaimedItem = {
  id: string;
  filename: string;
  file_path: string;
  urgent: boolean;
  seq: number;
  attempts: number; // ครั้งที่กำลังส่ง (1–3)
  firstPick: boolean;
};

export type ClaimResult = { kind: 'paused' } | { kind: 'empty' } | { kind: 'item'; item: ClaimedItem };

/**
 * สถานะ dispatcher_state หลังหยิบรายการ 1 รายการ
 * - seq ตั้งเฉพาะครั้งแรก (seq เดิมเป็น null) · การหยิบซ้ำตาม G5 ไม่เปลี่ยน seq และไม่นับ consecutive_urgent
 */
export function nextState(
  s: DispatcherState,
  item: { urgent: boolean; seq: number | null },
): { state: DispatcherState; seq: number; firstPick: boolean } {
  if (item.seq !== null && item.seq !== undefined) return { state: s, seq: item.seq, firstPick: false };
  const seq = s.next_seq + 1;
  return {
    state: {
      paused: s.paused,
      next_seq: seq,
      consecutive_urgent: item.urgent ? s.consecutive_urgent + 1 : 0,
    },
    seq,
    firstPick: true,
  };
}

const SQL_LOCK_STATE =
  'SELECT paused, consecutive_urgent, next_seq FROM dispatcher_state WHERE id = 1 FOR UPDATE';
const SQL_NORMAL_WAITING =
  "SELECT EXISTS (SELECT 1 FROM items WHERE status = 'QUEUED' AND NOT urgent AND seq IS NULL) AS w";
const SQL_PICK = `
SELECT id, filename, file_path, urgent, seq
  FROM items
 WHERE status = 'QUEUED' AND next_attempt_at <= now()
 ORDER BY (urgent = $1) DESC, received_at, id
 LIMIT 1
   FOR UPDATE SKIP LOCKED`;
const SQL_MARK = `
UPDATE items
   SET status = 'PROCESSING', attempts = attempts + 1, seq = $2, processing_at = now()
 WHERE id = $1
RETURNING attempts`;
const SQL_SAVE_STATE = 'UPDATE dispatcher_state SET consecutive_urgent = $1, next_seq = $2 WHERE id = 1';

/** หยิบงาน 1 รายการใน transaction เดียว · การล็อกแถว dispatcher_state ทำให้ 4 worker หยิบเรียงกัน */
export async function claimNext(pool: pg.Pool): Promise<ClaimResult> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const st = await c.query(SQL_LOCK_STATE);
    if (st.rowCount === 0) throw new Error('dispatcher_state id=1 missing');
    const s: DispatcherState = {
      paused: st.rows[0].paused === true,
      consecutive_urgent: Number(st.rows[0].consecutive_urgent),
      next_seq: Number(st.rows[0].next_seq),
    };
    if (s.paused) {
      await c.query('ROLLBACK');
      return { kind: 'paused' };
    }
    const nw = await c.query(SQL_NORMAL_WAITING);
    const want = wantUrgent(nw.rows[0].w === true, s.consecutive_urgent);
    const pick = await c.query(SQL_PICK, [want]);
    if (pick.rowCount === 0) {
      await c.query('ROLLBACK');
      return { kind: 'empty' };
    }
    const row = pick.rows[0];
    const ns = nextState(s, { urgent: row.urgent === true, seq: row.seq === null ? null : Number(row.seq) });
    const upd = await c.query(SQL_MARK, [row.id, ns.seq]);
    if (ns.firstPick) await c.query(SQL_SAVE_STATE, [ns.state.consecutive_urgent, ns.state.next_seq]);
    await c.query('COMMIT');
    return {
      kind: 'item',
      item: {
        id: String(row.id),
        filename: String(row.filename),
        file_path: String(row.file_path),
        urgent: row.urgent === true,
        seq: ns.seq,
        attempts: Number(upd.rows[0].attempts),
        firstPick: ns.firstPick,
      },
    };
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

// ---------------------------------------------------------------------------
// 6.5 · X-Upstream และ upstream_stats
// ---------------------------------------------------------------------------

/**
 * แยก X-Upstream ($upstream_addr ของ NGINX) เป็นรายการที่อยู่ตามลำดับที่ติดต่อ
 * nginx คั่นด้วย ", " และใช้ " : " เมื่อมี internal redirect · ค่าว่างหรือ "-" ไม่นับ
 */
export function parseUpstreams(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(/,|\s:\s/)
    .map((s) => s.trim())
    .filter((s) => s !== '' && s !== '-');
}

// 1 คำสั่งต่อที่อยู่: บันทึกทั้งความล้มเหลว (last_fail_at) และความสำเร็จ (count · last_ok_at) ของคำขอเดียวกันได้
// เช่น "A, B, A" ที่ครั้งสุดท้ายสำเร็จ → A: last_fail_at = now() และ count + 1 · last_ok = true
const SQL_UPSTREAM = `
INSERT INTO upstream_stats AS s (upstream, count, last_ok, last_ok_at, last_fail_at)
VALUES ($1, CASE WHEN $2::boolean THEN 1 ELSE 0 END, $2::boolean,
        CASE WHEN $2::boolean THEN now() END, CASE WHEN $3::boolean THEN now() END)
ON CONFLICT (upstream) DO UPDATE
   SET count = s.count + EXCLUDED.count,
       last_ok = EXCLUDED.last_ok,
       last_ok_at = COALESCE(EXCLUDED.last_ok_at, s.last_ok_at),
       last_fail_at = COALESCE(EXCLUDED.last_fail_at, s.last_fail_at)`;

export type UpstreamOutcome = {
  upstream: string;
  ok: boolean; // ผลของการติดต่อครั้งหลังสุดไปที่อยู่นี้ในคำขอนี้ (→ last_ok · count · last_ok_at)
  failed: boolean; // มีการติดต่อที่ล้มเหลวอย่างน้อย 1 ครั้งในคำขอนี้ (→ last_fail_at)
};

/**
 * ผลต่อที่อยู่จาก X-Upstream 1 ค่า: ที่อยู่ก่อนหน้าล้มเหลว · ที่อยู่สุดท้ายตามผลของคำขอ
 * ที่อยู่ซ้ำ (เช่น "A, B, A") รวมเป็นรายการเดียว: ok ตามครั้งหลังสุด · failed ถ้าเคยล้มเหลวครั้งใดก็ตาม
 * คืนเรียงตามชื่อที่อยู่ (ลำดับคงที่) เพื่อให้ทุก worker ล็อกแถว upstream_stats ลำดับเดียวกัน
 * กัน deadlock เมื่อคำขอหนึ่งได้ "A, B" และอีกคำขอได้ "B, A" พร้อมกัน
 */
export function upstreamOutcomes(upstreams: string[], success: boolean): UpstreamOutcome[] {
  const m = new Map<string, UpstreamOutcome>();
  upstreams.forEach((u, i) => {
    const ok = i === upstreams.length - 1 && success;
    const prev = m.get(u);
    m.set(u, { upstream: u, ok, failed: (prev?.failed ?? false) || !ok });
  });
  return [...m.values()].sort((a, b) => (a.upstream < b.upstream ? -1 : a.upstream > b.upstream ? 1 : 0));
}

/** อัปเดต upstream_stats ตามคำตอบ 1 ครั้ง (1 คำสั่งต่อที่อยู่ · ล็อกแถวเรียงตามชื่อที่อยู่) */
export async function updateUpstreamStats(
  q: pg.Pool | pg.PoolClient,
  upstreams: string[],
  success: boolean,
): Promise<void> {
  for (const o of upstreamOutcomes(upstreams, success)) {
    await q.query(SQL_UPSTREAM, [o.upstream, o.ok, o.failed]);
  }
}

// ---------------------------------------------------------------------------
// ส่งคำขอ POST /v1/detect (DESIGN หัวข้อ 5.2)
// ---------------------------------------------------------------------------

export type CallOutcome = {
  httpStatus: number; // 0 = ไม่ได้คำตอบ HTTP (timeout · ต่อไม่ได้ · อ่านไฟล์ไม่ได้)
  body: unknown;
  upstreamHeader: string | null;
  requestId: string | null;
  latencyMs: number;
  error: string | null;
};

export function resolveImagePath(filePath: string, uploadDir: string): string {
  return path.isAbsolute(filePath) ? filePath : path.resolve(uploadDir, filePath);
}

export async function callDetect(item: ClaimedItem, cfg: DispatcherConfig): Promise<CallOutcome> {
  const t0 = Date.now();
  let image: Buffer;
  try {
    image = await readFile(resolveImagePath(item.file_path, cfg.uploadDir)); // ส่งไฟล์ต้นฉบับ ไม่ย่อ
  } catch (e) {
    return {
      httpStatus: 0,
      body: null,
      upstreamHeader: null,
      requestId: null,
      latencyMs: Date.now() - t0,
      error: `read file: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500),
    };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), cfg.timeoutMs);
  // เก็บ header ไว้นอก try เพื่อไม่ให้หายเมื่อการเชื่อมต่อขาดหรือ timeout ระหว่างอ่าน body
  let httpStatus = 0;
  let upstreamHeader: string | null = null;
  let requestId: string | null = null;
  try {
    const res = await fetch(`${cfg.baseUrl}/v1/detect`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
        'X-Attempt': String(item.attempts),
      },
      body: JSON.stringify({
        item_id: item.id,
        filename: item.filename,
        attempt: item.attempts,
        model: cfg.model,
        image_b64: image.toString('base64'),
      }),
      // ไม่ตาม redirect: 3xx ต้องนับเป็นไม่สำเร็จตาม G5 (สำเร็จ = HTTP 200 จาก /v1/detect เท่านั้น)
      redirect: 'manual',
      signal: ac.signal,
    });
    httpStatus = res.status;
    upstreamHeader = res.headers.get('x-upstream');
    requestId = res.headers.get('x-request-id');
    const text = await res.text(); // ยังอยู่ใต้ timeout เดียวกัน
    let body: unknown = null;
    let parseErr: string | null = null;
    try {
      body = text === '' ? null : JSON.parse(text);
    } catch {
      parseErr = 'invalid JSON';
    }
    const ok = isSuccessfulResponse(res.status, body);
    return {
      httpStatus,
      body,
      upstreamHeader,
      requestId,
      latencyMs: Date.now() - t0,
      error: ok ? null : res.status !== 200 ? `HTTP ${res.status}` : parseErr ?? 'schema mismatch',
    };
  } catch (e) {
    const aborted = ac.signal.aborted;
    const msg = e instanceof Error ? ((e.cause as Error | undefined)?.message ?? e.message) : String(e);
    return {
      httpStatus, // 0 ถ้ายังไม่ได้ header · ถ้าได้แล้วแต่ body ขาดจะคงรหัสเดิมไว้ (ยังนับเป็นไม่สำเร็จเพราะ error ไม่ว่าง)
      body: null,
      upstreamHeader,
      requestId,
      latencyMs: Date.now() - t0,
      error: aborted
        ? `timeout ${Math.round(cfg.timeoutMs / 1000)}s`
        : `${httpStatus ? 'body' : 'fetch'}: ${msg}`.slice(0, 500),
    };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// บันทึกผล (G5 · หัวข้อ 6.3)
// ---------------------------------------------------------------------------

const SQL_ATTEMPT = `
INSERT INTO item_attempts (item_id, attempt_no, upstream, request_id, http_status, latency_ms, error)
VALUES ($1, $2, $3, $4, $5, $6, $7)
ON CONFLICT (item_id, attempt_no) DO NOTHING`;

// เงื่อนไข status/attempts กันไม่ให้เขียนทับรายการที่ถูกนับว่าค้างไปแล้ว
const SQL_SUCCESS = `
UPDATE items
   SET status = $3, original_status = $3, cola = $4, fanta = $5, sprite = $6, raw = $7::jsonb,
       upstream = $8, request_id = $9, error = NULL, processing_at = NULL, finished_at = now()
 WHERE id = $1 AND status = 'PROCESSING' AND attempts = $2`;
const SQL_FAILURE = `
UPDATE items
   SET status = $3,
       original_status = CASE WHEN $3 = 'ERROR' THEN 'ERROR' ELSE original_status END,
       next_attempt_at = now() + make_interval(secs => $4::double precision / 1000),
       upstream = COALESCE($5, upstream), request_id = COALESCE($6, request_id),
       error = $7, processing_at = NULL,
       finished_at = CASE WHEN $3 = 'ERROR' THEN now() ELSE NULL END
 WHERE id = $1 AND status = 'PROCESSING' AND attempts = $2`;

export type ProcessResult = { status: string; applied: boolean; outcome: CallOutcome };

/** ส่ง 1 รายการที่หยิบแล้วและบันทึกผล */
export async function processItem(pool: pg.Pool, item: ClaimedItem, cfg: DispatcherConfig): Promise<ProcessResult> {
  const out = await callDetect(item, cfg);
  const success = out.error === null && isSuccessfulResponse(out.httpStatus, out.body);
  const ups = parseUpstreams(out.upstreamHeader);
  const finalUpstream = ups.length ? ups[ups.length - 1] : null;

  const c = await pool.connect();
  let status: string;
  let applied = false;
  try {
    await c.query('BEGIN');
    await c.query(SQL_ATTEMPT, [
      item.id,
      item.attempts,
      out.upstreamHeader && out.upstreamHeader.trim() !== '' ? out.upstreamHeader.trim() : null,
      out.requestId,
      out.httpStatus,
      Math.max(0, Math.round(out.latencyMs)),
      out.error,
    ]);
    if (success) {
      const counts = countAnswer(out.body);
      status = evaluate(counts);
      const r = await c.query(SQL_SUCCESS, [
        item.id,
        item.attempts,
        status,
        counts.cola,
        counts.fanta,
        counts.sprite,
        JSON.stringify(out.body),
        finalUpstream,
        out.requestId,
      ]);
      applied = r.rowCount === 1;
    } else {
      status = statusAfterFailure(item.attempts);
      const r = await c.query(SQL_FAILURE, [
        item.id,
        item.attempts,
        status,
        cfg.retryDelayMs,
        finalUpstream,
        out.requestId,
        out.error,
      ]);
      applied = r.rowCount === 1;
    }
    await updateUpstreamStats(c, ups, success);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }

  log(
    `#${item.id} seq=${item.seq}${item.urgent ? ' U' : ''} a${item.attempts} ` +
      `${out.httpStatus || '-'} ${applied ? status : `${status}(stale)`}` +
      `${finalUpstream ? ` up=${finalUpstream}` : ''} ${out.latencyMs}ms${out.error ? ` ${out.error}` : ''}`,
  );
  return { status, applied, outcome: out };
}

/** รายการที่ค้าง PROCESSING เกิน stuckMs นับเป็นไม่สำเร็จ 1 ครั้งตามกติกาเดียวกัน */
export async function sweepStuck(pool: pg.Pool, cfg: DispatcherConfig): Promise<number> {
  const r = await pool.query(
    `
WITH stuck AS (
  SELECT id, attempts FROM items
   WHERE status = 'PROCESSING'
     AND COALESCE(processing_at, received_at) < now() - make_interval(secs => $1::double precision / 1000)
   FOR UPDATE SKIP LOCKED
), att AS (
  INSERT INTO item_attempts (item_id, attempt_no, http_status, latency_ms, error)
  SELECT id, attempts, 0, $1::int, 'stuck in PROCESSING' FROM stuck WHERE attempts BETWEEN 1 AND 3
  ON CONFLICT (item_id, attempt_no) DO NOTHING
)
UPDATE items i
   SET status = CASE WHEN s.attempts >= $2 THEN 'ERROR' ELSE 'QUEUED' END,
       original_status = CASE WHEN s.attempts >= $2 THEN 'ERROR' ELSE i.original_status END,
       next_attempt_at = now() + make_interval(secs => $3::double precision / 1000),
       error = 'stuck in PROCESSING', processing_at = NULL,
       finished_at = CASE WHEN s.attempts >= $2 THEN now() ELSE NULL END
  FROM stuck s
 WHERE i.id = s.id
RETURNING i.id, i.status, i.attempts`,
    [Math.round(cfg.stuckMs), MAX_ATTEMPTS, cfg.retryDelayMs],
  );
  for (const row of r.rows) log(`#${row.id} stuck a${row.attempts} -> ${row.status}`);
  return r.rowCount ?? 0;
}

// ---------------------------------------------------------------------------
// วงรอบ worker · หยุด/เปิดตาม dispatcher_state.paused
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type Dispatcher = { stop: () => Promise<void> };

export function startDispatcher(pool: pg.Pool, cfg: DispatcherConfig): Dispatcher {
  let running = true;
  let wasPaused: boolean | null = null;

  const worker = async (n: number) => {
    while (running) {
      try {
        const r = await claimNext(pool);
        if (r.kind === 'paused') {
          if (wasPaused !== true) log('paused');
          wasPaused = true;
          await sleep(cfg.pausedPollMs);
          continue;
        }
        if (wasPaused === true) log('resumed');
        wasPaused = false;
        if (r.kind === 'empty') {
          await sleep(cfg.idlePollMs);
          continue;
        }
        await processItem(pool, r.item, cfg);
        lastErr = '';
      } catch (e) {
        logErr(`w${n}`, e);
        await sleep(1_000);
      }
    }
  };

  const sweeper = async () => {
    while (running) {
      try {
        await sweepStuck(pool, cfg);
      } catch (e) {
        logErr('sweep', e);
      }
      for (let t = 0; running && t < cfg.sweepEveryMs; t += 100) await sleep(100);
    }
  };

  const loops = [sweeper(), ...Array.from({ length: cfg.workers }, (_, i) => worker(i + 1))];
  return {
    stop: async () => {
      running = false;
      await Promise.all(loops);
    },
  };
}

export async function main(): Promise<void> {
  const cfg = loadConfig();
  if (!cfg.databaseUrl) {
    log('ERR DATABASE_URL is not set');
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: cfg.databaseUrl, max: cfg.workers + 2 });
  pool.on('error', (e) => logErr('pool', e));
  log(`start workers=${cfg.workers} ai=${cfg.baseUrl} key=${cfg.apiKey ? 'set' : 'MISSING'}`);
  const d = startDispatcher(pool, cfg);

  let stopping = false;
  const shutdown = async (sig: string) => {
    if (stopping) return;
    stopping = true;
    log(`${sig} · stopping`);
    const force = setTimeout(() => process.exit(0), 8_000);
    await d.stop().catch(() => undefined);
    await pool.end().catch(() => undefined);
    clearTimeout(force);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

const entry = process.argv[1] ?? '';
if (/dispatcher[\\/]index\.(ts|js|mjs|cjs)$/.test(entry)) {
  main().catch((e) => {
    logErr('main', e);
    process.exit(1);
  });
}
