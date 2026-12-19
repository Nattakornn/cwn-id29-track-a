// mock-ai · API contract เดียวกับฝั่ง GPU (DESIGN.md §5 · §7 ส่วนที่ 3) · ไม่มี dependency ภายนอก
//   POST /v1/detect  {item_id, filename, attempt, model, image_b64}
//   GET  /health
// คำตอบมาจากชื่อไฟล์ (ตัดพาธ · ไม่สนตัวพิมพ์):
//   poison → 500 ทุกครั้ง · fail2 และ attempt ≤ 2 → 500 · a<c>_f<f>_s<s>[_x].(jpg|jpeg|png) → ตามเลข · อื่น ๆ → a8_f8_s8
import http from 'node:http';

const PORT = Number(process.env.PORT || 8101);
const API_KEY = process.env.AI_API_KEY || '';
const DELAY_MS = Math.max(0, Number(process.env.MOCK_DELAY_MS ?? 200) || 0);
const GPU = PORT >= 8200 ? 1 : 0;
const NAME_RE = /^a(\d+)_f(\d+)_s(\d+)(_[^.]*)?\.(jpe?g|png)$/;
const CLASSES = [['coca-cola', 'cola'], ['fanta', 'fanta'], ['sprite', 'sprite']];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function send(res, status, body) {
  const s = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(s) });
  res.end(s);
}

/** ขนาดภาพจริงจาก header ของ PNG / JPEG (SOFn) · อ่านไม่ได้ → null */
export function imageSize(buf) {
  if (buf.length >= 24 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  return null;
}

/** ตัดสินคำตอบจากชื่อไฟล์ · คืน {fail:true} หรือ {counts} */
export function decide(filename, attempt) {
  const base = String(filename || '').split(/[\\/]/).pop().toLowerCase();
  if (base.includes('poison')) return { fail: true };
  if (base.includes('fail2') && attempt <= 2) return { fail: true };
  const m = NAME_RE.exec(base);
  if (m) return { counts: [Number(m[1]), Number(m[2]), Number(m[3])] };
  return { counts: [8, 8, 8] };
}

function makeBoxes(counts, width, height) {
  const boxes = [];
  const w = Math.max(1, Math.floor(width / 20));
  const h = Math.max(1, Math.floor(height / 6));
  counts.forEach((n, ci) => {
    for (let k = 0; k < n; k++) {
      const x1 = Math.min(width - w, (k % 20) * w);
      const y1 = Math.min(height - h, (ci * 2 + Math.floor(k / 20)) * h);
      boxes.push({ cls: CLASSES[ci][0], conf: 0.9, xyxy: [x1, y1, x1 + w, y1 + h] });
    }
  });
  return boxes;
}

function authorized(req) {
  return req.headers.authorization === `Bearer ${API_KEY}`;
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      if (!authorized(req)) return send(res, 401, { error: 'unauthorized' });
      return send(res, 200, { status: 'ok', gpu: GPU, model: 'trained' });
    }
    if (req.method === 'POST' && url.pathname === '/v1/detect') {
      if (!authorized(req)) return send(res, 401, { error: 'unauthorized' });
      const t0 = Date.now();
      let body;
      try {
        body = JSON.parse((await readBody(req)).toString('utf8'));
      } catch {
        return send(res, 400, { error: 'bad json' });
      }
      const attempt = Number(body.attempt ?? req.headers['x-attempt'] ?? 1) || 1;
      if (DELAY_MS) await sleep(DELAY_MS);
      const d = decide(body.filename, attempt);
      console.log(`[mock-ai:${PORT}] item=${body.item_id} file=${body.filename} attempt=${attempt} -> ${d.fail ? 500 : 200}`);
      if (d.fail) return send(res, 500, { error: 'mock failure' });
      const img = Buffer.from(String(body.image_b64 || ''), 'base64');
      const size = imageSize(img);
      if (!size) return send(res, 400, { error: 'cannot open image' });
      return send(res, 200, {
        model: body.model === 'baseline' ? 'baseline' : 'trained',
        imgsz: 640,
        conf_threshold: 0.25,
        width: size.width,
        height: size.height,
        boxes: makeBoxes(d.counts, size.width, size.height),
        infer_ms: Date.now() - t0,
      });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'internal' });
  }
});

server.listen(PORT, '0.0.0.0', () => console.log(`[mock-ai] listening on :${PORT} delay=${DELAY_MS}ms`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
