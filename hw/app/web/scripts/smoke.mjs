// Run from the host against the local mock Compose stack. Resets its test data.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import sharp from 'sharp';

const base = 'http://127.0.0.1:3430';
const log = new URL('../../logs/nginx_access.log', import.meta.url);
const sessions = new Map();
const edges = [
  ['a3_f3_s3.jpg', 'ALERT'], ['a4_f3_s3.jpg', 'WARN'], ['a5_f3_s3.jpg', 'WARN'],
  ['a7_f6_s6.jpg', 'WARN'], ['a8_f6_s6.jpg', 'OK'], ['a9_f6_s6.jpg', 'OK'],
  ['a12_f12_s0.jpg', 'ALERT'], ['a12_f12_s1.jpg', 'WARN'], ['a12_f12_s2.jpg', 'WARN'],
  ['a12_f12_s3.jpg', 'OK'], ['a12_f12_s4.jpg', 'OK'], ['a0_f0_s0.jpg', 'INVALID'],
  ['a1_f0_s0.jpg', 'ALERT'], ['a1_f1_s0.jpg', 'ALERT'], ['a20_f18_s6.jpg', 'OK'],
  ['a20_f19_s6.jpg', 'OK'], ['a20_f20_s6.jpg', 'INVALID'], ['a0_f0_s0_p.jpg', 'INVALID'],
  ['a30_f15_s1.jpg', 'INVALID'], ['a3_f3_s3_p.jpg', 'ALERT'], ['cooler.jpg', 'OK'],
];

async function request(path, user, expected = 200, body, headers = {}) {
  if (user) headers.cookie = sessions.get(user);
  if (body && !(body instanceof FormData)) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET', headers, body, redirect: 'manual', signal: AbortSignal.timeout(10000),
  });
  if (res.status !== expected) assert.fail(path + ' expected ' + expected + ', got ' + res.status + ' ' + (await res.text()).slice(0, 250));
  return res;
}
async function page(path, user) {
  const html = await (await request(path, user)).text();
  assert.match(html, /data-testid="build-stamp"[^>]*data-ai-mode="mock"/);
  return html;
}
function rows(html, type = 'result') {
  return [...html.matchAll(/<tr\b[^>]*>/g)].map(([tag]) =>
    Object.fromEntries([...tag.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))
  ).filter(row => row.testid === type + '-row');
}
async function testAPI(name, data = {}) {
  return (await request('/api/test/' + name, null, 200, data, { 'x-test-key': 'hw-test-key' })).json();
}
const reset = () => testAPI('reset');
const pause = paused => testAPI('dispatcher', { paused });
const names = (prefix, n, first = 1) => Array.from({ length: n }, (_, i) =>
  'a9_f7_s5_' + prefix + String(i + first).padStart(2, '0') + '.jpg');

async function jpeg(name) {
  const svg = '<svg width="640" height="360" xmlns="http://www.w3.org/2000/svg">' +
    '<rect width="100%" height="100%" fill="#e3f2fa"/><text x="40" y="182" font-size="24">' + name + '</text></svg>';
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}
async function submit(files, { urgent = false, expected = 201, user = 'staff1', sizes = {} } = {}) {
  const form = new FormData();
  form.set('urgent', String(urgent));
  for (const name of files) {
    let data = await jpeg(name);
    if (sizes[name]) data = Buffer.concat([data, Buffer.alloc(sizes[name] - data.length)]);
    form.append('files', new Blob([data], { type: 'image/jpeg' }), name);
  }
  const res = await request('/api/submit', user, expected, form);
  if (expected !== 201) return res;
  const batch = await res.json();
  assert.equal(batch.count, files.length);
  assert.deepEqual(batch.items.map(i => i.filename), files);
  return batch.items;
}
async function finished(items, start = performance.now()) {
  while (performance.now() - start < 60000) {
    const results = rows(await page('/results', 'staff1'));
    const found = items.map(i => results.find(r => r.id === String(i.id) && r.item === i.filename));
    if (found.every(r => r && ['OK','WARN','ALERT','INVALID','ERROR'].includes(r.status))) {
      assert.ok(performance.now() - start <= 60000);
      return found;
    }
    await sleep(200);
  }
  assert.fail('Timed out waiting for ' + items.length + ' results');
}
async function login() {
  assert.deepEqual(await (await request('/api/health')).json(), { status: 'ok' });
  assert.match(await page('/login'), /data-testid="login-submit"/);
  await request('/api/login', null, 401, { username: 'staff1', password: 'incorrect' });
  for (const [username, role, unit] of [['staff1','staff','U1'], ['staff2','staff','U2'], ['reviewer1','reviewer',null], ['admin1','admin',null]]) {
    const res = await request('/api/login', null, 200, { username, password: 'Hw-test-pass' });
    const { user, redirect } = await res.json();
    assert.deepEqual([user.username, user.role, user.unit], [username, role, unit]);
    sessions.set(username, res.headers.get('set-cookie').split(';')[0]);
    await page(redirect, username);
  }
  console.log('health 200, login 4/4, wrong password 401');
}
async function boundary() {
  await reset();
  const result = await finished(await submit(edges.map(([name]) => name)));
  for (const [i, [name, expected]] of edges.entries()) {
    const row = result[i];
    assert.equal(row.status, expected, name);
    assert.equal(row.attempts, '1');
    const counts = name.match(/^a(\d+)_f(\d+)_s(\d+)/)?.slice(1) ?? ['8','8','8'];
    assert.deepEqual([row.cola,row.fanta,row.sprite], counts, name);
    console.log(name, row.status);
  }
  assert.equal(result.length, 21);
  assert.equal(rows(await page('/results','staff2')).length, 0);
  assert.equal(rows(await page('/results','reviewer1')).length, 21);
  assert.equal((await request('/telemetry','staff1',307)).headers.get('location'), '/login');
  await submit(['cooler.jpg'], { user: 'admin1', expected: 403 });
  console.log('boundaries 21/21, scopes and role checks passed');
}
async function load() {
  await reset();
  const start = performance.now();
  const result = await finished(await submit(names('lb', 30)), start);
  const elapsed = Math.round(performance.now() - start);
  const ids = new Set(result.map(r => r['request-id']));
  assert.equal(ids.size, 30);
  const lines = (await readFile(log,'utf8')).split('\n').map(line => line.split('|')).filter(l => ids.has(l[0]));
  assert.equal(lines.length, 30);
  for (const row of result) {
    assert.equal(row.status, 'OK');
    const entry = lines.find(l => l[0] === row['request-id']);
    assert.equal(entry[2], row.upstream);
    assert.deepEqual(entry.slice(5), ['200','POST','/v1/detect','hw-29a-9t631h']);
  }
  const upstreams = rows(await page('/telemetry','admin1'), 'upstream');
  assert.equal(upstreams.length, 2);
  for (const u of upstreams) {
    assert.equal(u.state, 'up');
    assert.ok(+u.count > 0);
    assert.equal(lines.filter(l => l[2] === u.upstream).length, +u.count);
  }
  assert.equal(new Set(lines.map(l => l[2])).size, 2);
  console.log('30/30 OK', elapsed + 'ms', upstreams.map(u => [u.upstream, u.count]));
}
async function retry() {
  const result = await finished(await submit(['a9_f7_s5_fail2.jpg','poison_1.jpg','a9_f7_s5_ok.jpg']));
  const outcomes = result.map(r => [r.status, +r.attempts]);
  assert.deepEqual(outcomes, [['OK',3],['ERROR',3],['OK',1]]);
  console.log('fail2, poison, control', outcomes);
}

await login();
if (process.argv.includes('--failover')) {
  await reset();
  const result = await finished(await submit(names('fo', 20)));
  assert.ok(result.every(r => r.status === 'OK' && r.upstream.endsWith(':8101')));
  console.log('failover 20/20 OK on port 8101');
} else {
  await boundary();
  await load();
  await retry();
  await reporting();
  await queue();
}

async function reporting() {
  await reset();
  const items = await submit(['a9_f7_s5_a.jpg','a9_f7_s5_b.jpg','a7_f6_s6.jpg','a0_f0_s0.jpg']);
  await finished(items);
  const report = async () => rows(await page('/report', 'reviewer1'), 'report').find(r => r.unit === 'U1');
  const before = await report();
  assert.deepEqual([before.total, before['ok-rate'], before.alert], ['4','66.7','none']);
  const csv = await (await request('/api/report/csv','reviewer1')).text();
  const [header, u1] = csv.trim().split('\n');
  assert.equal(header,'date,unit,total,ok,warn,alert,invalid,error,ok_rate');
  assert.equal(u1.slice(10), ',U1,4,2,1,0,1,0,66.7');
  const path = '/api/items/' + items[2].id + '/override';
  for (const user of ['staff1','admin1']) await request(path,user,403,{status:'OK',reason:'1234567890'});
  await request(path,'reviewer1',400,{status:'OK',reason:'123456789'});
  await request(path,'reviewer1',200,{status:'OK',reason:'1234567890'});
  assert.equal((await report())['ok-rate'], '100.0');
  await request(path,'reviewer1',200,{status:'ALERT',reason:'12345678901'});
  const changed = rows(await page('/results','reviewer1')).find(r => r.item === 'a7_f6_s6.jpg');
  assert.deepEqual([changed.status, changed['original-status']], ['ALERT','WARN']);
  console.log('report 66.7 -> 100.0, CSV, override permissions, 9/10/11 chars and original status passed');
}
async function queue() {
  await reset();
  await request('/api/test/dispatcher', null, 403, {paused:true});
  await pause(true);
  await submit(names('',31), {expected:400});
  await submit(names('u',6), {urgent:true, expected:400});
  const big = 'a9_f7_s5_5mbp1.jpg';
  await submit([...names('',2), big], {sizes:{[big]:5242881}, expected:400});
  assert.equal(rows(await page('/results','staff1')).length, 0);
  const max = 'a9_f7_s5_5mb.jpg';
  const accepted = await submit([max], {sizes:{[max]:5242880}});
  await pause(false);
  assert.equal((await finished(accepted))[0].status, 'OK');
  await reset();
  await pause(true);
  const normal = await submit(names('n',10));
  const urgent = [...await submit(names('u',5), {urgent:true}), ...await submit(names('u',5,6), {urgent:true})];
  await pause(false);
  const all = await finished([...normal, ...urgent]);
  assert.ok(all.every(r => r.status === 'OK'));
  const order = all.sort((a,b) => +a.seq - +b.seq).map(r => r.urgent === 'true' ? 'U' : 'N').join('');
  assert.equal(order, 'UUUUNUUUUNUUNNNNNNNN');
  await reset();
  await pause(true);
  try {
    for (let i = 0; i < 6; i++) await submit(names('q',30,i*30+1));
    await submit(names('q',20,181));
    const rejected = await submit(names('q',1,201), {expected:429});
    assert.equal(rejected.headers.get('retry-after'),'60');
    await submit(names('u',5), {urgent:true});
    assert.match(await page('/telemetry','admin1'), /data-testid="telemetry-pending">200</);
    assert.equal(rows(await page('/results','staff1')).length, 205);
  } finally {
    await reset();
  }
  console.log('31 files, 5 MiB limit, urgent 5/6, order ' + order + ', 200/201 with Retry-After 60 and urgent bypass passed');
}
