// สรุป results.json ของรอบจริง → ตารางผลรายข้อ (stdout · markdown) + แผนที่ TC → วิดีโอ (videos-full.tsv)
// ใช้: node tools/summarize.mjs ../evidence/run/results.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const E2E = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUN = path.resolve(E2E, '..', 'evidence', 'run');
const file = process.argv[2] || path.join(RUN, 'results.json');
const res = JSON.parse(fs.readFileSync(file, 'utf8'));

const rows = [];
const walk = (s) => {
  for (const spec of s.specs ?? []) {
    const code = (spec.title.match(/^(TC-[A-Z0-9]+-\d+)\b/) ?? [])[1] ?? '?';
    const t = spec.tests?.[0];
    const r = t?.results?.at(-1);
    const videos = (r?.attachments ?? [])
      .filter((a) => a.contentType === 'video/webm' && a.path)
      .map((a) => `${a.name}=${path.relative(E2E, a.path)}`);
    const errors = (r?.errors ?? []).map((e) => (e.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n')[0]);
    rows.push({ code, file: path.basename(spec.file), tags: (spec.tags ?? []).join(','), status: r?.status ?? 'not run', sec: r ? (r.duration / 1000).toFixed(1) : '-', videos, errors, title: spec.title });
  }
  for (const c of s.suites ?? []) walk(c);
};
for (const s of res.suites) walk(s);

const tsv = ['code\tstatus\tduration_s\tvideo(s)', ...rows.map((r) => [r.code, r.status, r.sec, r.videos.join(' ; ')].join('\t'))];
fs.writeFileSync(path.join(RUN, 'videos-full.tsv'), tsv.join('\n') + '\n');

const st = res.stats ?? {};
console.log(`start ${st.startTime} · duration ${((st.duration ?? 0) / 1000).toFixed(1)} s · expected ${st.expected} · unexpected ${st.unexpected} · flaky ${st.flaky} · skipped ${st.skipped}`);
console.log('| รหัส | กลุ่ม | ไฟล์ | ผล | วินาที | วิดีโอ | ข้อผิดพลาดแรก |');
console.log('|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.code} | ${r.tags} | ${r.file} | ${r.status} | ${r.sec} | ${r.videos.length} | ${r.errors[0] ?? ''} |`);
