// /results · CoolerCheck (DESIGN.md §4 · §7 ส่วนที่ 4)
//   - result-row 1 แถวต่อรายการ · ไม่แบ่งหน้า · ใหม่อยู่บน · poll ทุก 2 วินาที
//   - แสดง cola · fanta · sprite · สถานะ (OK เขียว · WARN เหลือง · ALERT แดง · INVALID เทา · ERROR ม่วง)
//   - ปุ่ม override-open เฉพาะผู้ตรวจทาน → กล่องแก้ผล override-status/override-reason/override-submit/override-error
//   - build-stamp ท้ายหน้า
// สถานะทุกค่ามาจากฐานข้อมูล (Dispatcher คิดด้วย lib/rules.ts) · หน้านี้ไม่คำนวณกติกาใด
// สิทธิ์ (G12): staff เห็นเขตตัวเอง · reviewer เห็นทุกเขต · อื่น ๆ → redirect /login

import { shortCommit } from '../../lib/git-commit';
import type { CSSProperties } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Pool } from 'pg';
import { resultScope, type SessionUser } from '../../lib/access';
import { getSessionUser } from '../../lib/auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const runtime = 'nodejs';

// ---------------------------------------------------------------------------
// DB pool (ใช้ตัวเดียวกับ route อื่นใน process)
// ---------------------------------------------------------------------------
const g = globalThis as unknown as { __coolercheckPgPool?: Pool };
function pool(): Pool {
  if (!g.__coolercheckPgPool) {
    g.__coolercheckPgPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  }
  return g.__coolercheckPgPool;
}

type Row = {
  id: string;
  filename: string;
  unit_id: string;
  unit_name: string | null;
  urgent: boolean;
  status: string;
  original_status: string | null;
  seq: number | null;
  attempts: number;
  upstream: string | null;
  request_id: string | null;
  cola: number | null;
  fanta: number | null;
  sprite: number | null;
  error: string | null;
  received_at: Date;
  finished_at: Date | null;
  override_count: number;
};

async function loadRows(user: SessionUser): Promise<Row[]> {
  const scope = resultScope(user);
  if (!scope) return [];
  const where = scope.all ? '' : 'WHERE i.unit_id = ANY($1::text[])';
  const params = scope.all ? [] : [scope.units];
  const { rows } = await pool().query<Row>(
    `SELECT i.id::text AS id, i.filename, i.unit_id, u.name AS unit_name, i.urgent, i.status,
            i.original_status, i.seq, i.attempts, i.upstream, i.request_id,
            i.cola, i.fanta, i.sprite, i.error, i.received_at, i.finished_at,
            (SELECT count(*)::int FROM overrides o WHERE o.item_id = i.id) AS override_count
       FROM items i
       LEFT JOIN units u ON u.id = i.unit_id
       ${where}
      ORDER BY i.received_at DESC, i.id DESC`,
    params,
  );
  return rows;
}

// ---------------------------------------------------------------------------
// การแสดงผล
// ---------------------------------------------------------------------------
const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  OK: { bg: '#dcfce7', fg: '#166534', label: 'ปกติ' },
  WARN: { bg: '#fef9c3', fg: '#854d0e', label: 'เฝ้าระวัง' },
  ALERT: { bg: '#fee2e2', fg: '#b91c1c', label: 'แจ้งเตือน' },
  INVALID: { bg: '#e5e7eb', fg: '#374151', label: 'ภาพใช้ไม่ได้' },
  ERROR: { bg: '#f3e8ff', fg: '#7e22ce', label: 'ประมวลผลไม่สำเร็จ' },
  QUEUED: { bg: '#f1f5f9', fg: '#475569', label: 'รอคิว' },
  PROCESSING: { bg: '#e0f2fe', fg: '#0369a1', label: 'กำลังประมวลผล' },
};

const ROLE_LABEL: Record<string, string> = { staff: 'ผู้ส่งงาน', reviewer: 'ผู้ตรวจทาน', admin: 'ผู้ดูแลระบบ' };

function fmtBangkok(d: Date | null): string {
  if (!d) return '–';
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'short',
    timeStyle: 'medium',
    hour12: false,
  }).format(d);
}

function num(v: number | null): string {
  return v === null || v === undefined ? '–' : String(v);
}

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? { bg: '#f1f5f9', fg: '#334155', label: status };
  return (
    <span
      data-testid="result-status"
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: 999,
        background: s.bg,
        color: s.fg,
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {status} · {s.label}
    </span>
  );
}

function BuildStamp() {
  const tag = process.env.STUDENT_TAG || 'hw-29a-9t631h';
  const mode = (process.env.AI_MODE || 'mock').trim();
  const commit = shortCommit('unknown');
  const utc = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const parts = [tag, mode, commit, utc];
  if (mode.toLowerCase() === 'gpu') parts.push(process.env.VAST_INSTANCE_ID || 'unknown-instance');
  return (
    <footer
      data-testid="build-stamp"
      data-student-tag={tag}
      data-ai-mode={mode}
      data-commit={commit}
      style={{ marginTop: 32, padding: '12px 0', borderTop: '1px solid #e2e8f0', color: '#64748b', fontSize: 13 }}
    >
      {parts.join(' · ')}
    </footer>
  );
}

function ResultRow({ r, reviewer }: { r: Row; reviewer: boolean }) {
  const cell: CSSProperties = { padding: '8px 10px', borderBottom: '1px solid #e2e8f0', verticalAlign: 'middle' };
  const numCell: CSSProperties = { ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
  return (
    <tr
      data-testid="result-row"
      data-id={r.id}
      data-item={r.filename}
      data-unit={r.unit_id}
      data-urgent={r.urgent ? 'true' : 'false'}
      data-status={r.status}
      data-original-status={r.original_status ?? ''}
      data-seq={r.seq === null || r.seq === undefined ? '' : String(r.seq)}
      data-attempts={String(r.attempts ?? 0)}
      data-upstream={r.upstream ?? ''}
      data-request-id={r.request_id ?? ''}
      data-cola={r.cola ?? ''}
      data-fanta={r.fanta ?? ''}
      data-sprite={r.sprite ?? ''}
    >
      <td style={{ ...cell, fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>
        {r.filename}
        {r.urgent ? (
          <span style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 4, background: '#fb923c', color: '#fff', fontSize: 12 }}>
            ด่วน
          </span>
        ) : null}
      </td>
      <td style={cell}>
        {r.unit_id}
        {r.unit_name ? <span style={{ color: '#64748b' }}> {r.unit_name}</span> : null}
      </td>
      <td style={cell}>
        <StatusBadge status={r.status} />
        {r.original_status && r.original_status !== r.status ? (
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            ระบบคิด: {r.original_status}
            {r.override_count > 0 ? ` · แก้แล้ว ${r.override_count} ครั้ง` : ''}
          </div>
        ) : r.override_count > 0 ? (
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>แก้แล้ว {r.override_count} ครั้ง</div>
        ) : null}
        {r.status === 'ERROR' && r.error ? (
          <div style={{ fontSize: 12, color: '#7e22ce', marginTop: 2 }}>{r.error}</div>
        ) : null}
      </td>
      <td data-testid="result-cola" style={numCell}>{num(r.cola)}</td>
      <td data-testid="result-fanta" style={numCell}>{num(r.fanta)}</td>
      <td data-testid="result-sprite" style={numCell}>{num(r.sprite)}</td>
      <td style={numCell}>{r.seq ?? '–'}</td>
      <td style={numCell}>{r.attempts ?? 0}</td>
      <td style={{ ...cell, fontSize: 12, color: '#475569', wordBreak: 'break-all' }}>{r.upstream || '–'}</td>
      <td style={{ ...cell, fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>{fmtBangkok(r.received_at)}</td>
      {reviewer ? (
        <td style={cell}>
          {r.status === 'QUEUED' || r.status === 'PROCESSING' ? (
            <span style={{ color: '#94a3b8', fontSize: 12 }}>รอผล</span>
          ) : (
            <button
              type="button"
              data-testid="override-open"
              data-id={r.id}
              data-item={r.filename}
              data-status={r.status}
              style={{
                padding: '4px 12px',
                borderRadius: 6,
                border: '1px solid #2563eb',
                background: '#fff',
                color: '#2563eb',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              แก้ผล
            </button>
          )}
        </td>
      ) : null}
    </tr>
  );
}

// ---------------------------------------------------------------------------
// สคริปต์ฝั่งเบราว์เซอร์ (ไม่มีกติกาใด): poll ทุก 2 วินาที + กล่องแก้ผล
//   poll: ดึง HTML ของ /results เอง แล้วแทนที่ tbody (ข้อมูลชุดเดียวกับที่เซิร์ฟเวอร์คิด)
//   แก้ผล: POST /api/items/:id/override {status, reason} · ข้อความ error จาก API แสดงใน override-error
// ---------------------------------------------------------------------------
const CLIENT_SCRIPT = `
(function () {
  var POLL_MS = 2000;
  var busy = false;
  function $(id) { return document.querySelector('[data-testid="' + id + '"]'); }

  function poll() {
    if (busy || document.hidden) return;
    busy = true;
    fetch(location.pathname + location.search, { cache: 'no-store', credentials: 'same-origin', headers: { 'x-results-poll': '1' } })
      .then(function (res) {
        if (res.redirected && /\\/login(?:$|[?#])/.test(new URL(res.url).pathname)) { location.href = '/login'; return null; }
        if (!res.ok) return null;
        return res.text();
      })
      .then(function (html) {
        if (!html) return;
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var nb = doc.querySelector('[data-testid="results-body"]');
        var ob = $('results-body');
        if (nb && ob && nb.innerHTML !== ob.innerHTML) ob.innerHTML = nb.innerHTML;
        var nc = doc.querySelector('[data-testid="results-count"]');
        var oc = $('results-count');
        if (nc && oc) oc.textContent = nc.textContent;
        var ns = doc.querySelector('[data-testid="build-stamp"]');
        var os = $('build-stamp');
        if (ns && os) os.textContent = ns.textContent;
        var lu = $('results-updated');
        if (lu) lu.textContent = new Date().toLocaleTimeString('th-TH', { hour12: false });
      })
      .catch(function () {})
      .then(function () { busy = false; });
  }

  var current = null;
  function openDialog(btn) {
    current = btn.getAttribute('data-id');
    var box = $('override-dialog');
    if (!box) return;
    $('override-item').textContent = btn.getAttribute('data-item') || '';
    $('override-current').textContent = btn.getAttribute('data-status') || '';
    var sel = $('override-status');
    var st = btn.getAttribute('data-status');
    sel.value = ['OK', 'WARN', 'ALERT', 'INVALID'].indexOf(st) >= 0 ? st : 'OK';
    $('override-reason').value = '';
    var err = $('override-error');
    err.textContent = ''; err.hidden = true;
    $('override-submit').disabled = false;
    box.hidden = false;
    $('override-reason').focus();
  }
  function closeDialog() {
    var box = $('override-dialog');
    if (box) box.hidden = true;
    current = null;
  }
  function showError(msg) {
    var err = $('override-error');
    err.textContent = msg; err.hidden = false;
  }

  function post(url, body) {
    return fetch(url, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
  }

  function submitOverride() {
    if (!current) return;
    var id = current;
    var body = { status: $('override-status').value, reason: $('override-reason').value };
    var btn = $('override-submit');
    btn.disabled = true;
    var urls = [
      '/api/items/' + encodeURIComponent(id) + '/override',
      '/api/results/' + encodeURIComponent(id) + '/override',
      '/api/override'
    ];
    var payload = { id: Number(id), itemId: Number(id), status: body.status, reason: body.reason };
    function attempt(i) {
      return post(urls[i], i === urls.length - 1 ? payload : body).then(function (res) {
        if ((res.status === 404 || res.status === 405) && i < urls.length - 1) return attempt(i + 1);
        return res;
      });
    }
    attempt(0)
      .then(function (res) {
        return res.text().then(function (t) {
          var data = null;
          try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
          if (res.ok) { closeDialog(); poll(); return; }
          var msg = (data && (data.error || data.message)) ||
            (res.status === 403 ? 'ไม่มีสิทธิ์แก้ผล' : 'แก้ผลไม่สำเร็จ (HTTP ' + res.status + ')');
          showError(String(msg));
        });
      })
      .catch(function () { showError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง'); })
      .then(function () { btn.disabled = false; });
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!(t instanceof Element)) return;
    var open = t.closest('[data-testid="override-open"]');
    if (open) { e.preventDefault(); openDialog(open); return; }
    if (t.closest('[data-testid="override-cancel"]')) { e.preventDefault(); closeDialog(); return; }
    if (t.closest('[data-testid="override-submit"]')) { e.preventDefault(); submitOverride(); return; }
    if (t.getAttribute('data-testid') === 'override-dialog') closeDialog();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDialog();
  });

  function start() { setInterval(poll, POLL_MS); }
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
`;

// ---------------------------------------------------------------------------
// หน้า
// ---------------------------------------------------------------------------
export default async function ResultsPage() {
  const cookieStore = await cookies();
  const user = await getSessionUser({ cookies: cookieStore });
  const scope = resultScope(user);
  if (!user || !scope) redirect('/login');

  const reviewer = user.role === 'reviewer';
  let rows: Row[] = [];
  let loadError: string | null = null;
  try {
    rows = await loadRows(user);
  } catch (err) {
    console.error('[results] query failed', err);
    loadError = 'อ่านข้อมูลผลไม่สำเร็จ กำลังลองใหม่อัตโนมัติ';
  }

  const th: CSSProperties = {
    padding: '8px 10px',
    textAlign: 'left',
    background: '#f8fafc',
    borderBottom: '2px solid #cbd5e1',
    position: 'sticky',
    top: 0,
    whiteSpace: 'nowrap',
    fontSize: 14,
  };
  const thNum: CSSProperties = { ...th, textAlign: 'right' };

  return (
    <main
      style={{
        maxWidth: 1280,
        margin: '0 auto',
        padding: '16px 20px',
        fontFamily: '"Sarabun", "Noto Sans Thai", system-ui, sans-serif',
        color: '#0f172a',
        lineHeight: 1.5,
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
        <a href="/results" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: 'inherit' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="CoolerCheck" width={44} height={44} style={{ borderRadius: 8 }} />
          <strong style={{ fontSize: 20 }}>CoolerCheck</strong>
        </a>
        <nav style={{ display: 'flex', gap: 12, fontSize: 15 }}>
          {user.role === 'staff' ? <a href="/submit">ส่งงาน</a> : null}
          <a href="/results" aria-current="page" style={{ fontWeight: 700 }}>ผลตรวจ</a>
          {reviewer ? <a href="/report">รายงานรายวัน</a> : null}
        </nav>
        <div style={{ marginLeft: 'auto', fontSize: 14, color: '#475569' }}>
          {user.username} ({ROLE_LABEL[user.role] ?? user.role}
          {user.unit ? ` · ${user.unit}` : ' · ทุกเขต'}) ·{' '}
          <a href="/logout">ออกจากระบบ</a>
        </div>
      </header>

      <h1 style={{ fontSize: 24, margin: '0 0 4px' }}>ผลการตรวจตู้แช่</h1>
      <p style={{ margin: '0 0 12px', color: '#475569', fontSize: 14 }}>
        ทั้งหมด <span data-testid="results-count">{rows.length}</span> รายการ · รายการใหม่อยู่บนสุด · อัปเดตอัตโนมัติทุก 2 วินาที
        (ล่าสุด <span data-testid="results-updated">{fmtBangkok(new Date())}</span>)
      </p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, fontSize: 13 }}>
        {['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'].map((s) => (
          <StatusBadge key={s} status={s} />
        ))}
      </div>

      {loadError ? (
        <p role="alert" style={{ color: '#b91c1c' }}>{loadError}</p>
      ) : null}

      <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
        <table data-testid="results-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 15 }}>
          <thead>
            <tr>
              <th style={th}>ไฟล์ภาพ</th>
              <th style={th}>เขต</th>
              <th style={th}>สถานะ</th>
              <th style={thNum}>cola</th>
              <th style={thNum}>fanta</th>
              <th style={thNum}>sprite</th>
              <th style={thNum}>ลำดับหยิบ</th>
              <th style={thNum}>ครั้งที่ส่ง</th>
              <th style={th}>upstream</th>
              <th style={th}>เวลารับ (ไทย)</th>
              {reviewer ? <th style={th}>แก้ผล</th> : null}
            </tr>
          </thead>
          <tbody data-testid="results-body">
            {rows.length === 0 ? (
              <tr data-testid="results-empty">
                <td colSpan={reviewer ? 11 : 10} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>
                  ยังไม่มีรายการ
                </td>
              </tr>
            ) : (
              rows.map((r) => <ResultRow key={r.id} r={r} reviewer={reviewer} />)
            )}
          </tbody>
        </table>
      </div>

      {reviewer ? (
        <div
          data-testid="override-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-title"
          hidden
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            zIndex: 50,
          }}
        >
          <div
            style={{
              maxWidth: 460,
              margin: '10vh auto 0',
              background: '#fff',
              borderRadius: 12,
              padding: 20,
              boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
            }}
          >
            <h2 id="override-title" style={{ fontSize: 20, margin: '0 0 8px' }}>แก้ผลการตรวจ</h2>
            <p style={{ margin: '0 0 12px', fontSize: 14, color: '#475569' }}>
              ไฟล์ <code data-testid="override-item" /> · สถานะปัจจุบัน <strong data-testid="override-current" />
            </p>
            <label style={{ display: 'block', fontSize: 14, marginBottom: 4 }} htmlFor="override-status">
              สถานะใหม่
            </label>
            <select
              id="override-status"
              data-testid="override-status"
              defaultValue="OK"
              style={{ width: '100%', padding: 8, fontSize: 16, marginBottom: 12 }}
            >
              <option value="OK">OK · ปกติ</option>
              <option value="WARN">WARN · เฝ้าระวัง</option>
              <option value="ALERT">ALERT · แจ้งเตือน</option>
              <option value="INVALID">INVALID · ภาพใช้ไม่ได้</option>
            </select>
            <label style={{ display: 'block', fontSize: 14, marginBottom: 4 }} htmlFor="override-reason">
              เหตุผล
            </label>
            <textarea
              id="override-reason"
              data-testid="override-reason"
              rows={3}
              placeholder="ระบุเหตุผลในการแก้ผล"
              style={{ width: '100%', padding: 8, fontSize: 16, boxSizing: 'border-box', marginBottom: 8 }}
            />
            <p
              data-testid="override-error"
              role="alert"
              hidden
              style={{ color: '#b91c1c', background: '#fee2e2', padding: '6px 10px', borderRadius: 6, margin: '0 0 8px' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                data-testid="override-cancel"
                style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
              >
                ยกเลิก
              </button>
              <button
                type="button"
                data-testid="override-submit"
                style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer' }}
              >
                บันทึกการแก้ผล
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <BuildStamp />

      <script dangerouslySetInnerHTML={{ __html: CLIENT_SCRIPT }} />
    </main>
  );
}
