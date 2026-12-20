// เทียบรหัส TC ใน test/TEST-PLAN.md กับชื่อ test ของ Playwright แบบ 1:1 แล้วเขียน test/evidence/run/coverage.txt
// ใช้: node tools/coverage.mjs [results.json]
//   - รหัสในแผน: แถวตาราง §3 (`| TC-…`) + หัวข้อ §4 (`#### TC-…`) และตรวจกับรหัสไม่ซ้ำทั้งไฟล์
//   - ชื่อ test: จาก `npx playwright test --list --reporter=json` (รหัส = คำแรกของชื่อ test)
//   - ถ้าให้ results.json จะใส่ผลรัน (passed/failed) ของแต่ละรหัสด้วย
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const E2E = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAN = path.resolve(E2E, '..', 'TEST-PLAN.md');
const OUT = path.resolve(E2E, '..', 'evidence', 'run', 'coverage.txt');
const CODE = /TC-[A-Z0-9]+-\d+/;

const plan = fs.readFileSync(PLAN, 'utf8');
const planRows = [...plan.matchAll(/^\| (TC-[A-Z0-9]+-\d+) \|/gm)].map((m) => m[1]);
const planHeads = [...plan.matchAll(/^#### (TC-[A-Z0-9]+-\d+) /gm)].map((m) => m[1]);
const planCodes = [...planRows, ...planHeads];
const anyCodes = [...new Set(plan.match(new RegExp(CODE.source, 'g')))];

const listJson = execFileSync('npx', ['playwright', 'test', '--list', '--reporter=json'], {
  cwd: E2E,
  encoding: 'utf8',
  env: { ...process.env, RESULTS_JSON: path.join(E2E, '.debug', 'list.json') },
  stdio: ['ignore', 'pipe', 'ignore'],
});
const list = JSON.parse(listJson.slice(listJson.indexOf('{')));
const tests = [];
const walk = (s, file) => {
  for (const spec of s.specs ?? []) tests.push({ file: spec.file ?? file, title: spec.title, tags: spec.tags ?? [] });
  for (const c of s.suites ?? []) walk(c, s.file ?? file);
};
for (const s of list.suites) walk(s, s.file);
const testCodes = tests.map((t) => (t.title.match(/^(TC-[A-Z0-9]+-\d+)\b/) ?? [])[1] ?? null);

// ผลรัน (ถ้ามี)
const outcome = {};
const resultsPath = process.argv[2];
if (resultsPath && fs.existsSync(resultsPath)) {
  const res = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
  const walkR = (s) => {
    for (const spec of s.specs ?? []) {
      const code = (spec.title.match(/^(TC-[A-Z0-9]+-\d+)\b/) ?? [])[1];
      const r = spec.tests?.[0]?.results?.at(-1);
      if (code) outcome[code] = r ? `${r.status} ${(r.duration / 1000).toFixed(1)}s` : 'not run';
    }
    for (const c of s.suites ?? []) walkR(c);
  };
  for (const s of res.suites) walkR(s);
}

const count = (arr) => arr.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
const pc = count(planCodes);
const tc = count(testCodes.filter(Boolean));
const missing = [...pc.keys()].filter((c) => !tc.has(c));
const extra = [...tc.keys()].filter((c) => !pc.has(c));
const dupPlan = [...pc].filter(([, n]) => n > 1).map(([c]) => c);
const dupTest = [...tc].filter(([, n]) => n > 1).map(([c]) => c);
const noCode = tests.filter((_, i) => !testCodes[i]).map((t) => t.title);
const ok = missing.length + extra.length + dupPlan.length + dupTest.length + noCode.length === 0 && planCodes.length === anyCodes.length;

const lines = [];
lines.push('# coverage · รหัส TC ใน test/TEST-PLAN.md เทียบกับชื่อ test ของ Playwright (1:1)');
lines.push(`# สร้างโดย test/e2e/tools/coverage.mjs · ${new Date().toISOString()}`);
lines.push(`# results: ${resultsPath ? path.relative(path.resolve(E2E, '..'), path.resolve(resultsPath)) : '(ไม่ระบุ)'}`);
lines.push('');
lines.push(`TEST-PLAN.md · รหัสในตาราง §3 = ${planRows.length} · หัวข้อ §4 = ${planHeads.length} · รวม = ${planCodes.length} · รหัสไม่ซ้ำทั้งไฟล์ = ${anyCodes.length}`);
lines.push(`Playwright · test ทั้งหมด = ${tests.length} · @g1 = ${tests.filter((t) => t.tags.some((g) => g.replace('@', '') === 'g1')).length} · @g2 = ${tests.filter((t) => t.tags.some((g) => g.replace('@', '') === 'g2')).length}`);
lines.push(`ขาด (มีในแผน ไม่มี test) = ${missing.length}${missing.length ? ' · ' + missing.join(' ') : ''}`);
lines.push(`เกิน (มี test ไม่มีในแผน) = ${extra.length}${extra.length ? ' · ' + extra.join(' ') : ''}`);
lines.push(`ซ้ำในแผน = ${dupPlan.length}${dupPlan.length ? ' · ' + dupPlan.join(' ') : ''} · ซ้ำใน test = ${dupTest.length}${dupTest.length ? ' · ' + dupTest.join(' ') : ''} · test ไม่มีรหัส = ${noCode.length}`);
lines.push(`ผลการเทียบ: ${ok ? `ตรงกัน 1:1 ครบ ${planCodes.length}/${planCodes.length}` : 'ไม่ตรง'}`);
lines.push('');
lines.push('ลำดับ | รหัส | กลุ่ม | ไฟล์ spec | ผลรัน | ชื่อ test');
planCodes.forEach((c, i) => {
  const j = testCodes.indexOf(c);
  const t = tests[j];
  lines.push(
    [String(i + 1).padStart(2, '0'), c, t ? t.tags.join(',') : '-', t ? path.basename(t.file) : 'ไม่มี', outcome[c] ?? '-', t ? t.title : '-'].join(' | '),
  );
});
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.slice(0, 10).join('\n'));
process.exit(ok ? 0 : 1);
