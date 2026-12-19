// CoolerCheck · รายงานรายวัน (G9 · G10 · G11) ตามวันของ Asia/Bangkok
import { alertColor, formatRate10, rate10 } from './rules';

export const REPORT_TZ = 'Asia/Bangkok';
/** Asia/Bangkok = UTC+7 ตลอดปี (ไม่มีเวลาออมแสง) */
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const CSV_HEADER = 'date,unit,total,ok,warn,alert,invalid,error,ok_rate';
export const DEFAULT_UNITS: readonly string[] = ['U1', 'U2'];

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** วันที่ (YYYY-MM-DD) ตามเวลาไทยของเวลา d */
export function bangkokDate(d: Date | string | number = new Date()): string {
  const t = new Date(d).getTime();
  return new Date(t + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** ช่วงเวลา UTC [start, end) ของวันตามเวลาไทย · ใช้กับ WHERE received_at >= $1 AND received_at < $2 */
export function bangkokDayRange(date: string): { start: Date; end: Date } {
  if (!isValidDate(date)) throw new RangeError('invalid date');
  const start = new Date(Date.parse(`${date}T00:00:00Z`) - BANGKOK_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

export type StatusCounts = { ok: number; warn: number; alert: number; invalid: number; error: number };

export type ReportRow = StatusCounts & {
  date: string;
  unit: string;
  total: number;
  /** อัตราปกติหน่วย 0.1 (667 = 66.7%) · null เมื่อตัวหารเป็น 0 */
  rate10: number | null;
  /** "66.7" หรือ "NA" (ค่าของ data-ok-rate และคอลัมน์ ok_rate) */
  okRate: string;
  /** ค่าของ data-alert */
  alert_color: 'red' | 'none';
};

const EMPTY: StatusCounts = { ok: 0, warn: 0, alert: 0, invalid: 0, error: 0 };

/** สร้างแถวรายงานจากจำนวนแต่ละสถานะ · total ไม่นับ QUEUED/PROCESSING */
export function buildRow(date: string, unit: string, c: Partial<StatusCounts>): ReportRow {
  const n: StatusCounts = { ...EMPTY };
  for (const k of Object.keys(EMPTY) as (keyof StatusCounts)[]) {
    const v = Number(c[k] ?? 0);
    n[k] = Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0;
  }
  const r = rate10(n.ok, n.warn, n.alert);
  return {
    date,
    unit,
    ...n,
    total: n.ok + n.warn + n.alert + n.invalid + n.error,
    rate10: r,
    okRate: formatRate10(r),
    alert_color: alertColor(r),
  };
}

export type ReportItem = { unit_id: string; status: string; received_at: Date | string | number };

/**
 * รวมรายการเป็นรายงานของวัน date (เวลาไทย ตาม received_at) · ใช้ status ปัจจุบัน (หลังแก้ผล)
 * คืน 1 แถวต่อเขตใน units (เขตที่ไม่มีรายการได้แถวศูนย์) และเขตอื่นที่พบในข้อมูล
 */
export function buildReport(
  items: readonly ReportItem[],
  date: string,
  units: readonly string[] = DEFAULT_UNITS,
): ReportRow[] {
  const acc = new Map<string, StatusCounts>();
  for (const u of units) acc.set(u, { ...EMPTY });
  for (const it of items) {
    if (bangkokDate(it.received_at) !== date) continue;
    const key = String(it.status).toLowerCase() as keyof StatusCounts;
    if (!(key in EMPTY)) continue; // QUEUED · PROCESSING ไม่นับ
    const c = acc.get(it.unit_id) ?? { ...EMPTY };
    c[key] += 1;
    acc.set(it.unit_id, c);
  }
  return [...acc.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((u) => buildRow(date, u, acc.get(u)!));
}

/** SQL ที่ให้ผลตรงกับ buildReport (พารามิเตอร์ $1 = วันที่ YYYY-MM-DD) */
export const REPORT_SQL = `
SELECT unit_id AS unit,
       count(*) FILTER (WHERE status = 'OK')::int      AS ok,
       count(*) FILTER (WHERE status = 'WARN')::int    AS warn,
       count(*) FILTER (WHERE status = 'ALERT')::int   AS alert,
       count(*) FILTER (WHERE status = 'INVALID')::int AS invalid,
       count(*) FILTER (WHERE status = 'ERROR')::int   AS error
  FROM items
 WHERE (received_at AT TIME ZONE 'Asia/Bangkok')::date = $1::date
 GROUP BY unit_id`;

/** รวมผลของ REPORT_SQL ให้มี 1 แถวต่อเขตเรียงตามรหัส */
export function rowsFromCounts(
  date: string,
  counts: readonly (Partial<StatusCounts> & { unit: string })[],
  units: readonly string[] = DEFAULT_UNITS,
): ReportRow[] {
  const map = new Map<string, Partial<StatusCounts>>();
  for (const u of units) map.set(u, {});
  for (const c of counts) map.set(c.unit, c);
  return [...map.keys()].sort((a, b) => a.localeCompare(b)).map((u) => buildRow(date, u, map.get(u)!));
}

function csvField(v: string | number): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** G11 · CSV หัว date,unit,total,ok,warn,alert,invalid,error,ok_rate · 1 แถวต่อเขต */
export function toCsv(rows: readonly ReportRow[]): string {
  const lines = [CSV_HEADER];
  for (const r of rows) {
    lines.push(
      [r.date, r.unit, r.total, r.ok, r.warn, r.alert, r.invalid, r.error, r.okRate].map(csvField).join(','),
    );
  }
  return lines.join('\n') + '\n';
}

export function csvFilename(date: string): string {
  return `report_${date}.csv`;
}
