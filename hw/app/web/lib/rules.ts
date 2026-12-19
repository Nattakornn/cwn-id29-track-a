// CoolerCheck · กติกา R1–R4 และ G1–G12 (โค้ดชุดเดียวทั้งโหมดจำลองและโหมด GPU)
// ไฟล์นี้เป็นที่เดียวที่อ่าน BUG_MODE · ไม่มี dependency ภายนอก ใช้ได้ทั้ง Node และ Edge runtime

export type Status = 'QUEUED' | 'PROCESSING' | 'OK' | 'WARN' | 'ALERT' | 'INVALID' | 'ERROR';
export type FinalStatus = 'OK' | 'WARN' | 'ALERT' | 'INVALID' | 'ERROR';
export type OverrideStatus = 'OK' | 'WARN' | 'ALERT' | 'INVALID';
export type Counts = { cola: number; fanta: number; sprite: number };

const BUG = process.env.BUG_MODE?.trim() === '1' ? 1 : 0;

// ---------------------------------------------------------------------------
// R1–R4 · G7
// ---------------------------------------------------------------------------

/** R1 · T ≥ ค่านี้ → OK (เมื่อไม่เข้ากติกาอื่น) */
export const OK_MIN_TOTAL = 20 + BUG;
/** R4 · T > ค่านี้ → INVALID */
export const MAX_VALID_TOTAL = 45 - BUG;
/** R1 · T < ค่านี้ → ALERT */
export const ALERT_BELOW_TOTAL = 10;
/** R3 · 1 ≤ N ≤ ค่านี้ → อย่างน้อย WARN */
export const LOW_STOCK_MAX = 2;

/** ลำดับความสำคัญตาม G7 (มากไปน้อย) */
export const STATUS_PRIORITY: readonly OverrideStatus[] = ['INVALID', 'ALERT', 'WARN', 'OK'];

export function totalOf(c: Counts): number {
  return c.cola + c.fanta + c.sprite;
}

export function minOf(c: Counts): number {
  return Math.min(c.cola, c.fanta, c.sprite);
}

/** คิดสถานะจากจำนวนขวด · ลำดับ return คือ G7 (INVALID > ALERT > WARN > OK) */
export function evaluate(c: Counts): OverrideStatus {
  const T = totalOf(c);
  const N = minOf(c);
  if (T === 0 || T > MAX_VALID_TOTAL) return 'INVALID'; // R4
  if (T < ALERT_BELOW_TOTAL || N === 0) return 'ALERT'; // R1 · R2
  if (T < OK_MIN_TOTAL || N <= LOW_STOCK_MAX) return 'WARN'; // R1 · R3
  return 'OK';
}

// ---------------------------------------------------------------------------
// FR-06 · นับ answer จากคำตอบของโมเดล (DESIGN หัวข้อ 5.3)
// ---------------------------------------------------------------------------

export const DEFAULT_CONF_THRESHOLD = 0.25;

const CLASS_MAP: Record<string, keyof Counts> = {
  'coca-cola': 'cola',
  cocacola: 'cola',
  coca_cola: 'cola',
  cola: 'cola',
  fanta: 'fanta',
  sprite: 'sprite',
};

export type DetectBox = { cls: string; conf: number; xyxy: [number, number, number, number] };
export type DetectResponse = {
  model: string;
  imgsz: number;
  conf_threshold: number;
  width: number;
  height: number;
  boxes: DetectBox[];
  infer_ms: number;
};

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isPositiveInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

function isUnitInterval(v: unknown): v is number {
  return isFiniteNumber(v) && v >= 0 && v <= 1;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** กรอบ 1 กรอบ: cls string · conf 0–1 · xyxy = [x1, y1, x2, y2] ตัวเลขจำกัด 4 ค่า โดย x1 ≤ x2 และ y1 ≤ y2 */
export function isDetectBox(b: unknown): b is DetectBox {
  if (!isRecord(b)) return false;
  if (typeof b.cls !== 'string' || b.cls.length === 0) return false;
  if (!isUnitInterval(b.conf)) return false;
  const xy = b.xyxy;
  if (!Array.isArray(xy) || xy.length !== 4 || !xy.every(isFiniteNumber)) return false;
  return xy[0] <= xy[2] && xy[1] <= xy[3];
}

/** ตรวจว่าคำตอบตรง schema ของ POST /v1/detect (DESIGN หัวข้อ 5.3 · ใช้ตัดสิน "สำเร็จ" ตาม G5) */
export function isDetectResponse(raw: unknown): raw is DetectResponse {
  if (!isRecord(raw)) return false;
  if (typeof raw.model !== 'string' || raw.model.length === 0) return false;
  if (!isPositiveInt(raw.imgsz)) return false;
  if (!isUnitInterval(raw.conf_threshold)) return false;
  if (!isPositiveInt(raw.width) || !isPositiveInt(raw.height)) return false;
  if (!isFiniteNumber(raw.infer_ms) || raw.infer_ms < 0) return false;
  if (!Array.isArray(raw.boxes)) return false;
  return raw.boxes.every(isDetectBox);
}

/** นับกรอบที่ conf ≥ conf_threshold แยกตามคลาส · coca-cola → cola · คลาสอื่นไม่นับ */
export function countAnswer(raw: unknown): Counts {
  const out: Counts = { cola: 0, fanta: 0, sprite: 0 };
  if (!isRecord(raw)) return out;
  const thr = isFiniteNumber(raw.conf_threshold) ? raw.conf_threshold : DEFAULT_CONF_THRESHOLD;
  const boxes = Array.isArray(raw.boxes) ? raw.boxes : [];
  for (const b of boxes) {
    if (!isRecord(b)) continue;
    const { cls, conf } = b;
    if (typeof cls !== 'string' || !isFiniteNumber(conf)) continue;
    const key = CLASS_MAP[cls.trim().toLowerCase()];
    if (!key) continue;
    if (conf >= thr) out[key] += 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
// G1 · G2 · G3 · G6 · ตรวจชุดก่อนบันทึก (ลำดับ G1 → G2 → G3 → G6)
// ---------------------------------------------------------------------------

export const MIN_BATCH = 1;
export const MAX_BATCH = 30;
export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5,242,880
export const MAX_URGENT = 5;
/** G6 · ชุดปกติรับเมื่อ P + n ≤ ค่านี้ */
export const QUEUE_CAP = 200 - BUG;
/** G6 · ฐานที่ใช้คิด Retry-After */
export const QUEUE_LIMIT = 200;
export const RETRY_AFTER_MIN_SECONDS = 60;
export const RETRY_AFTER_DRAIN_PER_MINUTE = 8;

export type ImageKind = 'jpeg' | 'png';

/** อ่าน magic bytes: JPG = FF D8 FF · PNG = 89 50 4E 47 */
export function detectImageKind(bytes: Uint8Array | ArrayLike<number> | null | undefined): ImageKind | null {
  if (!bytes || bytes.length < 3) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  return null;
}

export type CheckResult =
  | { ok: true }
  | { ok: false; httpStatus: 400 | 403 | 429; rule: string; error: string; retryAfter?: number };

const PASS: CheckResult = { ok: true };

export const MESSAGES = {
  batchSize: `เลือกภาพได้ ${MIN_BATCH}–${MAX_BATCH} ภาพต่อชุด`,
  fileType: (name: string) => `รับเฉพาะภาพ JPG หรือ PNG: ${name}`,
  fileSize: (name: string) => `ไฟล์ใหญ่เกิน 5 MB: ${name}`,
  urgent: `ชุดด่วนมีได้ไม่เกิน ${MAX_URGENT} รายการ`,
  queueFull: (sec: number) => `คิวเต็ม ลองใหม่ใน ${sec} วินาที`,
  reason: 'เหตุผลต้องยาวอย่างน้อย 10 ตัวอักษร',
  overrideStatus: 'สถานะที่เลือกไม่ถูกต้อง',
  forbidden: 'ไม่มีสิทธิ์',
} as const;

/** G1 · จำนวนภาพในชุด 1–30 */
export function checkBatchSize(n: number): CheckResult {
  if (!Number.isInteger(n) || n < MIN_BATCH || n > MAX_BATCH) {
    return { ok: false, httpStatus: 400, rule: 'G1', error: MESSAGES.batchSize };
  }
  return PASS;
}

export type FileInfo = { name: string; size: number; head: Uint8Array | ArrayLike<number> | null };

/** G2 · ไฟล์เดียว: JPG/PNG ตาม magic bytes และขนาด ≤ 5,242,880 ไบต์ */
export function checkFile(f: FileInfo): CheckResult {
  if (!Number.isFinite(f.size) || f.size > MAX_FILE_BYTES) {
    return { ok: false, httpStatus: 400, rule: 'G2', error: MESSAGES.fileSize(f.name) };
  }
  if (f.size <= 0 || detectImageKind(f.head) === null) {
    return { ok: false, httpStatus: 400, rule: 'G2', error: MESSAGES.fileType(f.name) };
  }
  return PASS;
}

/** G2 · ทั้งชุด: มีไฟล์ใดผิด ปฏิเสธทั้งชุด */
export function checkFiles(files: FileInfo[]): CheckResult {
  for (const f of files) {
    const r = checkFile(f);
    if (!r.ok) return r;
  }
  return PASS;
}

/** G3 · ชุดด่วน ≤ 5 รายการ */
export function checkUrgent(n: number, urgent: boolean): CheckResult {
  if (urgent && n > MAX_URGENT) {
    return { ok: false, httpStatus: 400, rule: 'G3', error: MESSAGES.urgent };
  }
  return PASS;
}

/** G6 · Retry-After = max(60, ⌈(P + n − 200) ÷ 8⌉ × 60) วินาที */
export function retryAfterSeconds(pending: number, n: number): number {
  const over = pending + n - QUEUE_LIMIT;
  return Math.max(
    RETRY_AFTER_MIN_SECONDS,
    Math.ceil(over / RETRY_AFTER_DRAIN_PER_MINUTE) * 60,
  );
}

/** G6 · ชุดปกติรับเมื่อ P + n ≤ 200 · ชุดด่วนไม่ถูกตรวจ */
export function checkQueue(pending: number, n: number, urgent: boolean): CheckResult {
  if (urgent) return PASS;
  if (pending + n <= QUEUE_CAP) return PASS;
  const sec = retryAfterSeconds(pending, n);
  return { ok: false, httpStatus: 429, rule: 'G6', error: MESSAGES.queueFull(sec), retryAfter: sec };
}

/** G1 → G2 → G3 (ไม่ต้องใช้ฐานข้อมูล) · เรียกก่อนเปิด transaction */
export function validateBatch(files: FileInfo[], urgent: boolean): CheckResult {
  const g1 = checkBatchSize(files.length);
  if (!g1.ok) return g1;
  const g2 = checkFiles(files);
  if (!g2.ok) return g2;
  return checkUrgent(files.length, urgent);
}

/** G1 → G2 → G3 → G6 รวมกัน (P = จำนวนรายการปกติที่ QUEUED + PROCESSING) */
export function validateSubmission(files: FileInfo[], urgent: boolean, pending: number): CheckResult {
  const r = validateBatch(files, urgent);
  if (!r.ok) return r;
  return checkQueue(pending, files.length, urgent);
}

// ---------------------------------------------------------------------------
// G4 · G5 · Dispatcher
// ---------------------------------------------------------------------------

export const MAX_CONSECUTIVE_URGENT = 4;
export const MAX_ATTEMPTS = 3;
export const REQUEST_TIMEOUT_MS = 60_000;
export const STUCK_PROCESSING_MS = 70_000;
export const RETRY_DELAY_MS = 1_000;

/** G4 · ต้องการหยิบงานด่วนหรือไม่ (ถ้าไม่มีงานกลุ่มที่ต้องการ ให้หยิบอีกกลุ่ม) */
export function wantUrgent(normalWaiting: boolean, consecutiveUrgent: number): boolean {
  return !(normalWaiting && consecutiveUrgent >= MAX_CONSECUTIVE_URGENT);
}

/** G5 · สถานะหลังส่งไม่สำเร็จ โดย attempts = จำนวนครั้งที่ส่งไปแล้ว (รวมครั้งนี้) */
export function statusAfterFailure(attempts: number): 'QUEUED' | 'ERROR' {
  return attempts >= MAX_ATTEMPTS ? 'ERROR' : 'QUEUED';
}

/** G5 · สำเร็จ = HTTP 200 และ JSON ตรง schema */
export function isSuccessfulResponse(httpStatus: number, body: unknown): boolean {
  return httpStatus === 200 && isDetectResponse(body);
}

// ---------------------------------------------------------------------------
// G8 · แก้ผล
// ---------------------------------------------------------------------------

export const MIN_REASON_CODEPOINTS = 10;
export const OVERRIDE_STATUSES: readonly OverrideStatus[] = ['OK', 'WARN', 'ALERT', 'INVALID'];

/** จำนวน Unicode code point หลังตัดช่องว่างหัวท้าย */
export function reasonLength(reason: unknown): number {
  if (typeof reason !== 'string') return 0;
  return [...reason.trim()].length;
}

export function isOverrideStatus(s: unknown): s is OverrideStatus {
  return typeof s === 'string' && (OVERRIDE_STATUSES as readonly string[]).includes(s);
}

/** G8 · ตรวจคำขอแก้ผล (สิทธิ์ผู้ตรวจทานเท่านั้น · เหตุผล ≥ 10 code point) */
export function validateOverride(input: { role: string | null | undefined; status: unknown; reason: unknown }): CheckResult {
  if (input.role !== 'reviewer') {
    return { ok: false, httpStatus: 403, rule: 'G8', error: MESSAGES.forbidden };
  }
  if (!isOverrideStatus(input.status)) {
    return { ok: false, httpStatus: 400, rule: 'G8', error: MESSAGES.overrideStatus };
  }
  if (reasonLength(input.reason) < MIN_REASON_CODEPOINTS) {
    return { ok: false, httpStatus: 400, rule: 'G8', error: MESSAGES.reason };
  }
  return PASS;
}

// ---------------------------------------------------------------------------
// G9 · G10 · อัตราปกติแบบจำนวนเต็มหน่วย 0.1
// ---------------------------------------------------------------------------

export const RED_BELOW_RATE10 = 600;

/** rate10 = floor((2000 × ok + den) / (2 × den)) · den = OK + WARN + ALERT · den = 0 → null */
export function rate10(ok: number, warn: number, alert: number): number | null {
  const den = ok + warn + alert;
  if (den <= 0) return null;
  return Math.floor((2000 * ok + den) / (2 * den));
}

/** 667 → "66.7" · null → "NA" */
export function formatRate10(r: number | null): string {
  if (r === null) return 'NA';
  return `${Math.floor(r / 10)}.${r % 10}`;
}

/** G10 · ต่ำกว่า 60.0 → red · NA → none */
export function alertColor(r: number | null): 'red' | 'none' {
  return r !== null && r < RED_BELOW_RATE10 ? 'red' : 'none';
}
