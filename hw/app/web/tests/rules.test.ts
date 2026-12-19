// unit tests · ค่าขอบทุกจุดของ TEST-DATA.md หัวข้อ 2–3 · รันทั้ง BUG_MODE=0 และ BUG_MODE=1
import { afterAll, describe, expect, it, vi } from 'vitest';

type RulesModule = typeof import('../lib/rules');
type ReportModule = typeof import('../lib/report');
type AccessModule = typeof import('../lib/access');
type AuthModule = typeof import('../lib/auth');

const ORIGINAL_BUG_MODE = process.env.BUG_MODE;
afterAll(() => {
  if (ORIGINAL_BUG_MODE === undefined) delete process.env.BUG_MODE;
  else process.env.BUG_MODE = ORIGINAL_BUG_MODE;
});

async function load(mode: '0' | '1') {
  process.env.BUG_MODE = mode;
  vi.resetModules();
  const rules: RulesModule = await import('../lib/rules');
  const report: ReportModule = await import('../lib/report');
  const access: AccessModule = await import('../lib/access');
  const auth: AuthModule = await import('../lib/auth');
  return { rules, report, access, auth };
}

/** ตัวแปลงชื่อไฟล์แบบเดียวกับ mock-ai (DESIGN หัวข้อ 7 ส่วนที่ 3) */
function mockCounts(filename: string) {
  const m = /^a(\d+)_f(\d+)_s(\d+)(_[^.]*)?\.(jpe?g|png)$/i.exec(filename);
  if (!m) return { cola: 8, fanta: 8, sprite: 8 };
  return { cola: Number(m[1]), fanta: Number(m[2]), sprite: Number(m[3]) };
}

/** คำตอบแบบ mock: ทุกกรอบ conf 0.9 · conf_threshold 0.25 */
function mockRaw(c: { cola: number; fanta: number; sprite: number }) {
  const boxes: { cls: string; conf: number; xyxy: number[] }[] = [];
  const add = (cls: string, n: number) => {
    for (let i = 0; i < n; i++) boxes.push({ cls, conf: 0.9, xyxy: [0, 0, 10, 10] });
  };
  add('coca-cola', c.cola);
  add('fanta', c.fanta);
  add('sprite', c.sprite);
  return { model: 'trained', imgsz: 640, conf_threshold: 0.25, width: 640, height: 360, boxes, infer_ms: 1 };
}

const JPG_HEAD = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEAD = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const GIF_HEAD = new TextEncoder().encode('GIF89a');
const TEXT_HEAD = new TextEncoder().encode('this is not an image');
const jpg = (name: string, size = 30_000) => ({ name, size, head: JPG_HEAD });
const batch = (n: number, prefix = 'a9_f7_s5') =>
  Array.from({ length: n }, (_, i) => jpg(`${prefix}_${String(i + 1).padStart(2, '0')}.jpg`));

// TEST-DATA หัวข้อ 2 · [รหัส, ไฟล์, T, N, สถานะเมื่อ BUG_MODE=0, สถานะเมื่อ BUG_MODE=1]
const BOUNDARY: [string, string, number, number, string, string][] = [
  ['TC-R1-1', 'a3_f3_s3.jpg', 9, 3, 'ALERT', 'ALERT'],
  ['TC-R1-2', 'a4_f3_s3.jpg', 10, 3, 'WARN', 'WARN'],
  ['TC-R1-3', 'a5_f3_s3.jpg', 11, 3, 'WARN', 'WARN'],
  ['TC-R1-4', 'a7_f6_s6.jpg', 19, 6, 'WARN', 'WARN'],
  ['TC-R1-5', 'a8_f6_s6.jpg', 20, 6, 'OK', 'WARN'],
  ['TC-R1-6', 'a9_f6_s6.jpg', 21, 6, 'OK', 'OK'],
  ['TC-R2-1', 'a12_f12_s0.jpg', 24, 0, 'ALERT', 'ALERT'],
  ['TC-R3-1', 'a12_f12_s1.jpg', 25, 1, 'WARN', 'WARN'],
  ['TC-R3-2', 'a12_f12_s2.jpg', 26, 2, 'WARN', 'WARN'],
  ['TC-R3-3', 'a12_f12_s3.jpg', 27, 3, 'OK', 'OK'],
  ['TC-R3-4', 'a12_f12_s4.jpg', 28, 4, 'OK', 'OK'],
  ['TC-R4-1', 'a0_f0_s0.jpg', 0, 0, 'INVALID', 'INVALID'],
  ['TC-R4-2', 'a1_f0_s0.jpg', 1, 0, 'ALERT', 'ALERT'],
  ['TC-R4-3', 'a1_f1_s0.jpg', 2, 0, 'ALERT', 'ALERT'],
  ['TC-R4-4', 'a20_f18_s6.jpg', 44, 6, 'OK', 'OK'],
  ['TC-R4-5', 'a20_f19_s6.jpg', 45, 6, 'OK', 'INVALID'],
  ['TC-R4-6', 'a20_f20_s6.jpg', 46, 6, 'INVALID', 'INVALID'],
  ['TC-PRI-1', 'a0_f0_s0_p.jpg', 0, 0, 'INVALID', 'INVALID'],
  ['TC-PRI-2', 'a30_f15_s1.jpg', 46, 1, 'INVALID', 'INVALID'],
  ['TC-PRI-3', 'a3_f3_s3_p.jpg', 9, 3, 'ALERT', 'ALERT'],
  ['TC-MOCK-1', 'cooler.jpg', 24, 8, 'OK', 'OK'],
];

describe.each(['0', '1'] as const)('BUG_MODE=%s', (mode) => {
  const bug = mode === '1';

  describe('ค่าคงที่', () => {
    it('OK_MIN_TOTAL · MAX_VALID_TOTAL · QUEUE_CAP', async () => {
      const { rules } = await load(mode);
      expect(rules.OK_MIN_TOTAL).toBe(bug ? 21 : 20);
      expect(rules.MAX_VALID_TOTAL).toBe(bug ? 44 : 45);
      expect(rules.QUEUE_CAP).toBe(bug ? 199 : 200);
      // ค่าที่ไม่เกี่ยวข้องไม่เปลี่ยนตามโหมด
      expect(rules.ALERT_BELOW_TOTAL).toBe(10);
      expect(rules.LOW_STOCK_MAX).toBe(2);
      expect(rules.MAX_BATCH).toBe(30);
      expect(rules.MAX_FILE_BYTES).toBe(5_242_880);
      expect(rules.MAX_URGENT).toBe(5);
      expect(rules.MIN_REASON_CODEPOINTS).toBe(10);
      expect(rules.MAX_ATTEMPTS).toBe(3);
    });
  });

  describe('R1–R4 · G7 (TEST-DATA หัวข้อ 2)', () => {
    it.each(BOUNDARY)('%s %s → T %i · N %i', async (_id, file, T, N, normal, withBug) => {
      const { rules } = await load(mode);
      const c = rules.countAnswer(mockRaw(mockCounts(file)));
      expect(rules.totalOf(c)).toBe(T);
      expect(rules.minOf(c)).toBe(N);
      expect(rules.evaluate(c)).toBe(bug ? withBug : normal);
    });

    it('ทั้ง 21 ไฟล์ส่งเป็นชุดเดียวได้ (≤ 30)', async () => {
      const { rules } = await load(mode);
      const files = BOUNDARY.map(([, f]) => jpg(f));
      expect(rules.validateSubmission(files, false, 0)).toEqual({ ok: true });
    });
  });

  describe('countAnswer', () => {
    it('นับเฉพาะ conf >= conf_threshold และแปลง coca-cola → cola', async () => {
      const { rules } = await load(mode);
      const raw = {
        conf_threshold: 0.25,
        boxes: [
          { cls: 'coca-cola', conf: 0.9134, xyxy: [12, 40, 118, 96] },
          { cls: 'sprite', conf: 0.221, xyxy: [300, 210, 420, 330] },
        ],
      };
      expect(rules.countAnswer(raw)).toEqual({ cola: 1, fanta: 0, sprite: 0 });
    });

    it('conf เท่ากับ threshold พอดีนับ · ต่ำกว่า 0.0001 ไม่นับ', async () => {
      const { rules } = await load(mode);
      const raw = {
        conf_threshold: 0.3,
        boxes: [
          { cls: 'fanta', conf: 0.3 },
          { cls: 'fanta', conf: 0.1 + 0.2 }, // 0.30000000000000004
          { cls: 'fanta', conf: 0.2999 },
          { cls: 'sprite', conf: 0.3001 },
        ],
      };
      expect(rules.countAnswer(raw)).toEqual({ cola: 0, fanta: 2, sprite: 1 });
    });

    it('คลาสอื่นและกรอบเสียไม่นับ · ไม่มี conf_threshold ใช้ 0.25', async () => {
      const { rules } = await load(mode);
      const raw = {
        boxes: [{ cls: 'pepsi', conf: 0.99 }, { cls: 'coca-cola' }, null, { cls: 'cola', conf: 0.25 }, { cls: 'sprite', conf: 0.24 }],
      };
      expect(rules.countAnswer(raw)).toEqual({ cola: 1, fanta: 0, sprite: 0 });
      expect(rules.countAnswer(null)).toEqual({ cola: 0, fanta: 0, sprite: 0 });
    });

    it('ตรวจ schema คำตอบตาม G5', async () => {
      const { rules } = await load(mode);
      expect(rules.isSuccessfulResponse(200, mockRaw({ cola: 1, fanta: 1, sprite: 1 }))).toBe(true);
      expect(rules.isSuccessfulResponse(500, mockRaw({ cola: 1, fanta: 1, sprite: 1 }))).toBe(false);
      expect(rules.isSuccessfulResponse(200, { boxes: [] })).toBe(false);
      expect(rules.isSuccessfulResponse(200, { conf_threshold: 0.25, boxes: [{ cls: 1 }] })).toBe(false);
      expect(rules.isSuccessfulResponse(200, 'oops')).toBe(false);
    });

    it('เทียบ conf กับ conf_threshold ตรง ๆ ไม่ปัดก่อน: 0.25 < 0.25001 ไม่นับ', async () => {
      const { rules } = await load(mode);
      const raw = {
        conf_threshold: 0.25001,
        boxes: [
          { cls: 'coca-cola', conf: 0.25, xyxy: [0, 0, 1, 1] },
          { cls: 'coca-cola', conf: 0.25001, xyxy: [0, 0, 1, 1] },
          { cls: 'fanta', conf: 0.25002, xyxy: [0, 0, 1, 1] },
          { cls: 'sprite', conf: 0.250009, xyxy: [0, 0, 1, 1] },
        ],
      };
      expect(rules.countAnswer(raw)).toEqual({ cola: 1, fanta: 1, sprite: 0 });
      // ตัวอย่างใน DESIGN หัวข้อ 5.3
      const example = {
        model: 'trained', imgsz: 640, conf_threshold: 0.25, width: 1920, height: 1080,
        boxes: [
          { cls: 'coca-cola', conf: 0.9134, xyxy: [12, 40, 118, 96] },
          { cls: 'sprite', conf: 0.221, xyxy: [300, 210, 420, 330] },
        ],
        infer_ms: 14,
      };
      expect(rules.isDetectResponse(example)).toBe(true);
      expect(rules.countAnswer(example)).toEqual({ cola: 1, fanta: 0, sprite: 0 });
    });

    it('schema DESIGN หัวข้อ 5.3: xyxy ต้องเป็นตัวเลข 4 ค่า · ทุกช่องต้องมีและชนิดถูก', async () => {
      const { rules } = await load(mode);
      const base = mockRaw({ cola: 1, fanta: 0, sprite: 0 });
      const withBox = (xyxy: unknown, extra: Record<string, unknown> = {}) => ({
        ...base,
        boxes: [{ cls: 'coca-cola', conf: 0.9, xyxy, ...extra }],
      });
      expect(rules.isDetectResponse(base)).toBe(true);
      expect(rules.isDetectResponse(withBox([1.5, 2, 30.25, 40]))).toBe(true);
      expect(rules.isDetectResponse(withBox([12, 40, 118, 96]))).toBe(true);
      // xyxy ผิดชนิด
      expect(rules.isDetectResponse(withBox(undefined))).toBe(false);
      expect(rules.isDetectResponse(withBox('12,40,118,96'))).toBe(false);
      expect(rules.isDetectResponse(withBox(['12', '40', '118', '96']))).toBe(false);
      expect(rules.isDetectResponse(withBox([12, 40, 118]))).toBe(false);
      expect(rules.isDetectResponse(withBox([12, 40, 118, 96, 5]))).toBe(false);
      expect(rules.isDetectResponse(withBox([12, null, 118, 96]))).toBe(false);
      expect(rules.isDetectResponse(withBox([12, 40, Number.NaN, 96]))).toBe(false);
      expect(rules.isDetectResponse(withBox([12, 40, Infinity, 96]))).toBe(false);
      expect(rules.isDetectResponse(withBox({ 0: 12, 1: 40, 2: 118, 3: 96, length: 4 }))).toBe(false);
      expect(rules.isDetectResponse(withBox([118, 40, 12, 96]))).toBe(false);
      // cls · conf ของกรอบ
      expect(rules.isDetectResponse(withBox([0, 0, 1, 1], { conf: '0.9' }))).toBe(false);
      expect(rules.isDetectResponse(withBox([0, 0, 1, 1], { conf: 1.2 }))).toBe(false);
      expect(rules.isDetectResponse(withBox([0, 0, 1, 1], { cls: '' }))).toBe(false);
      expect(rules.isDetectResponse({ ...base, boxes: [null] })).toBe(false);
      expect(rules.isDetectResponse({ ...base, boxes: [[0, 0.9]] })).toBe(false);
      // ช่องระดับบน
      for (const key of ['model', 'imgsz', 'conf_threshold', 'width', 'height', 'boxes', 'infer_ms']) {
        const copy: Record<string, unknown> = { ...base };
        delete copy[key];
        expect(rules.isDetectResponse(copy)).toBe(false);
      }
      expect(rules.isDetectResponse({ ...base, model: 1 })).toBe(false);
      expect(rules.isDetectResponse({ ...base, imgsz: '640' })).toBe(false);
      expect(rules.isDetectResponse({ ...base, imgsz: 640.5 })).toBe(false);
      expect(rules.isDetectResponse({ ...base, conf_threshold: '0.25' })).toBe(false);
      expect(rules.isDetectResponse({ ...base, conf_threshold: 1.5 })).toBe(false);
      expect(rules.isDetectResponse({ ...base, width: 0 })).toBe(false);
      expect(rules.isDetectResponse({ ...base, height: -1 })).toBe(false);
      expect(rules.isDetectResponse({ ...base, infer_ms: -1 })).toBe(false);
      expect(rules.isDetectResponse({ ...base, boxes: {} })).toBe(false);
      expect(rules.isDetectResponse([base])).toBe(false);
      expect(rules.isDetectResponse({ ...base, boxes: [] })).toBe(true);
      expect(rules.isSuccessfulResponse(200, withBox(['a', 'b', 'c', 'd']))).toBe(false);
    });
  });

  describe('G1 · ขนาดชุด', () => {
    it.each([
      [0, false],
      [1, true],
      [30, true],
      [31, false],
    ])('%i ภาพ → รับ %s', async (n, ok) => {
      const { rules } = await load(mode);
      expect(rules.checkBatchSize(n).ok).toBe(ok);
      const r = rules.validateSubmission(batch(n), false, 0);
      expect(r.ok).toBe(ok);
      if (!r.ok) {
        expect(r.httpStatus).toBe(400);
        expect(r.rule).toBe('G1');
      }
    });
  });

  describe('G2 · ชนิดและขนาดไฟล์', () => {
    it.each([
      ['a9_f7_s5_5mb.jpg', 5_242_880, true],
      ['a9_f7_s5_5mbm1.jpg', 5_242_879, true],
      ['a9_f7_s5_5mbp1.jpg', 5_242_881, false],
    ])('%s ขนาด %i → รับ %s', async (name, size, ok) => {
      const { rules } = await load(mode);
      expect(rules.checkFile({ name, size, head: JPG_HEAD }).ok).toBe(ok);
    });

    it('5,242,881 ไบต์ในชุดเดียวกับภาพปกติ 2 ภาพ → ปฏิเสธทั้งชุด', async () => {
      const { rules } = await load(mode);
      const files = [jpg('a9_f7_s5_1.jpg'), jpg('a9_f7_s5_5mbp1.jpg', 5_242_881), jpg('a9_f7_s5_2.jpg')];
      const r = rules.validateSubmission(files, false, 0);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.rule).toBe('G2');
        expect(r.httpStatus).toBe(400);
      }
    });

    it('magic bytes: GIF และไฟล์ข้อความ .jpg ปฏิเสธ · PNG และ JPG รับ', async () => {
      const { rules } = await load(mode);
      expect(rules.detectImageKind(JPG_HEAD)).toBe('jpeg');
      expect(rules.detectImageKind(PNG_HEAD)).toBe('png');
      expect(rules.detectImageKind(GIF_HEAD)).toBeNull();
      expect(rules.detectImageKind(TEXT_HEAD)).toBeNull();
      expect(rules.detectImageKind(new Uint8Array([0xff, 0xd8]))).toBeNull();
      // JPEG ที่ส่ง magic bytes มาครบ 3 ไบต์พอดีต้องรับ · PNG ต้องครบ 4 ไบต์
      expect(rules.detectImageKind(new Uint8Array([0xff, 0xd8, 0xff]))).toBe('jpeg');
      expect(rules.detectImageKind([0xff, 0xd8, 0xff])).toBe('jpeg');
      expect(rules.detectImageKind(new Uint8Array([0x89, 0x50, 0x4e]))).toBeNull();
      expect(rules.checkFile({ name: 'a9_f7_s5_3b.jpg', size: 3, head: new Uint8Array([0xff, 0xd8, 0xff]) }).ok).toBe(true);
      expect(rules.checkFile({ name: 'a9_f7_s5.png', size: 1000, head: PNG_HEAD }).ok).toBe(true);
      expect(rules.checkFile({ name: 'a9_f7_s5.gif', size: 1000, head: GIF_HEAD }).ok).toBe(false);
      expect(rules.checkFile({ name: 'a9_f7_s5_fake.jpg', size: 20, head: TEXT_HEAD }).ok).toBe(false);
      expect(rules.checkFile({ name: 'empty.jpg', size: 0, head: new Uint8Array() }).ok).toBe(false);
      const r = rules.validateSubmission([jpg('a9_f7_s5.jpg'), { name: 'a9_f7_s5.gif', size: 1000, head: GIF_HEAD }], false, 0);
      expect(r.ok).toBe(false);
    });
  });

  describe('G3 · ชุดด่วน', () => {
    it.each([
      [4, true],
      [5, true],
      [6, false],
    ])('ด่วน %i ภาพ → รับ %s', async (n, ok) => {
      const { rules } = await load(mode);
      const r = rules.validateSubmission(batch(n), true, 0);
      expect(r.ok).toBe(ok);
      if (!r.ok) {
        expect(r.rule).toBe('G3');
        expect(r.error).toBe('ชุดด่วนมีได้ไม่เกิน 5 รายการ');
      }
      // ชุดปกติขนาดเดียวกันไม่ติด G3
      expect(rules.checkUrgent(n, false).ok).toBe(true);
    });
  });

  describe('G4 · ลำดับ 4 : 1', () => {
    it('ด่วนติดกัน 3 → ด่วนได้ · 4 → ต้องปกติ · ไม่มีปกติรอ → ด่วนต่อได้', async () => {
      const { rules } = await load(mode);
      expect(rules.wantUrgent(true, 3)).toBe(true);
      expect(rules.wantUrgent(true, 4)).toBe(false);
      expect(rules.wantUrgent(false, 4)).toBe(true);
      expect(rules.wantUrgent(false, 8)).toBe(true);
    });

    it('จำลอง: ปกติ 10 + ด่วน 10 → ด ด ด ด ป ด ด ด ด ป ด ด ป ป …', async () => {
      const { rules } = await load(mode);
      const normal = Array.from({ length: 10 }, (_, i) => `n${i + 1}`);
      const urgent = Array.from({ length: 10 }, (_, i) => `u${i + 1}`);
      const order: string[] = [];
      let consecutive = 0;
      while (normal.length || urgent.length) {
        const want = rules.wantUrgent(normal.length > 0, consecutive);
        const takeUrgent = want ? urgent.length > 0 : normal.length === 0;
        const id = takeUrgent ? urgent.shift()! : normal.shift()!;
        consecutive = takeUrgent ? consecutive + 1 : 0;
        order.push(id);
      }
      expect(order.slice(0, 14).map((x) => (x[0] === 'u' ? 'ด' : 'ป')).join(' ')).toBe('ด ด ด ด ป ด ด ด ด ป ด ด ป ป');
      const lastUrgent = Math.max(...order.map((x, i) => (x[0] === 'u' ? i : -1)));
      expect(lastUrgent).toBeLessThan(order.indexOf('n3'));
    });
  });

  describe('G5 · ลองซ้ำ', () => {
    it('ล้มเหลวครั้งที่ 1–2 → QUEUED · ครั้งที่ 3 → ERROR', async () => {
      const { rules } = await load(mode);
      expect(rules.statusAfterFailure(1)).toBe('QUEUED');
      expect(rules.statusAfterFailure(2)).toBe('QUEUED');
      expect(rules.statusAfterFailure(3)).toBe('ERROR');
      expect(rules.MAX_ATTEMPTS).toBe(3);
      expect(rules.REQUEST_TIMEOUT_MS).toBe(60_000);
      expect(rules.STUCK_PROCESSING_MS).toBe(70_000);
    });

    it('สำเร็จ = HTTP 200 และ schema ถูก · 400 401 500 502 504 หรือ 200 ที่ schema ผิด = ไม่สำเร็จ', async () => {
      const { rules } = await load(mode);
      const good = mockRaw({ cola: 9, fanta: 7, sprite: 5 });
      expect(rules.isSuccessfulResponse(200, good)).toBe(true);
      for (const code of [201, 400, 401, 500, 502, 504]) {
        expect(rules.isSuccessfulResponse(code, good)).toBe(false);
      }
      expect(rules.isSuccessfulResponse(200, null)).toBe(false);
      expect(rules.isSuccessfulResponse(200, { detail: 'error' })).toBe(false);
    });

    /** จำลอง mock-ai ตาม TEST-DATA หัวข้อ 1: poison → 500 ทุกครั้ง · fail2 → 500 ใน 2 ครั้งแรก */
    function mockAi(filename: string, attempt: number): { status: number; body: unknown } {
      if (filename.includes('poison')) return { status: 500, body: { detail: 'upstream error' } };
      if (filename.includes('fail2') && attempt <= 2) return { status: 500, body: { detail: 'upstream error' } };
      return { status: 200, body: mockRaw(mockCounts(filename)) };
    }

    /** จำลอง Dispatcher ตาม DESIGN 6.3: attempts เพิ่มตอนหยิบ · ไม่สำเร็จ → statusAfterFailure */
    function dispatch(rules: RulesModule, filename: string) {
      let attempts = 0;
      let status: string = 'QUEUED';
      while (status === 'QUEUED') {
        attempts += 1; // QUEUED → PROCESSING
        expect(attempts).toBeLessThanOrEqual(rules.MAX_ATTEMPTS);
        const res = mockAi(filename, attempts);
        status = rules.isSuccessfulResponse(res.status, res.body)
          ? rules.evaluate(rules.countAnswer(res.body))
          : rules.statusAfterFailure(attempts);
      }
      return { status, attempts };
    }

    it.each([
      ['a9_f7_s5_fail2.jpg', 'OK', 3],
      ['poison_1.jpg', 'ERROR', 3],
      ['a9_f7_s5_ok.jpg', 'OK', 1],
    ])('ชุด 3 ภาพ (TEST-DATA หัวข้อ 3): %s → %s · attempts %i', async (file, status, attempts) => {
      const { rules } = await load(mode);
      expect(rules.validateSubmission(['a9_f7_s5_fail2.jpg', 'poison_1.jpg', 'a9_f7_s5_ok.jpg'].map((f) => jpg(f)), false, 0)).toEqual({ ok: true });
      expect(dispatch(rules, file)).toEqual({ status, attempts });
    });
  });

  describe('G6 · เพดาน 200', () => {
    it('P 199 + 1 = 200 → รับ (BUG_MODE=1 → 429)', async () => {
      const { rules } = await load(mode);
      const r = rules.checkQueue(199, 1, false);
      if (bug) {
        expect(r).toMatchObject({ ok: false, httpStatus: 429, retryAfter: 60 });
      } else {
        expect(r).toEqual({ ok: true });
      }
    });

    it('P + n = 199 → รับ', async () => {
      const { rules } = await load(mode);
      expect(rules.checkQueue(180, 19, false)).toEqual({ ok: true });
      expect(rules.checkQueue(198, 1, false)).toEqual({ ok: true });
    });

    it('P + n = 201 → 429 · Retry-After 60', async () => {
      const { rules } = await load(mode);
      const r = rules.checkQueue(200, 1, false);
      expect(r).toMatchObject({ ok: false, httpStatus: 429, rule: 'G6', retryAfter: 60 });
      if (!r.ok) expect(r.error).toBe('คิวเต็ม ลองใหม่ใน 60 วินาที');
    });

    it('P 180 + 29 = 209 → 429 · Retry-After 120', async () => {
      const { rules } = await load(mode);
      expect(rules.checkQueue(180, 29, false)).toMatchObject({ ok: false, httpStatus: 429, retryAfter: 120 });
      expect(rules.retryAfterSeconds(180, 29)).toBe(120);
      expect(rules.retryAfterSeconds(200, 8)).toBe(60);
      expect(rules.retryAfterSeconds(200, 9)).toBe(120);
      expect(rules.retryAfterSeconds(199, 1)).toBe(60);
    });

    it('คิวเต็มแล้วชุดด่วน 5 ยังรับ', async () => {
      const { rules } = await load(mode);
      expect(rules.checkQueue(209, 5, true)).toEqual({ ok: true });
      expect(rules.validateSubmission(batch(5), true, 500)).toEqual({ ok: true });
    });

    it('ลำดับตรวจ G1 → G2 → G3 → G6', async () => {
      const { rules } = await load(mode);
      expect(rules.validateSubmission(batch(31), false, 500)).toMatchObject({ rule: 'G1' });
      expect(rules.validateSubmission([{ name: 'x.gif', size: 10, head: GIF_HEAD }], true, 500)).toMatchObject({ rule: 'G2' });
      expect(rules.validateSubmission(batch(6), true, 500)).toMatchObject({ rule: 'G3' });
      expect(rules.validateSubmission(batch(6), false, 500)).toMatchObject({ rule: 'G6' });
    });
  });

  describe('G8 · แก้ผล', () => {
    it.each([
      ['123456789', false],
      ['1234567890', true],
      ['12345678901', true],
      ['ภาพมืดนับขาด', true],
      ['   123456789   ', false],
      ['  1234567890  ', true],
    ])('เหตุผล "%s" → รับ %s', async (reason, ok) => {
      const { rules } = await load(mode);
      const r = rules.validateOverride({ role: 'reviewer', status: 'OK', reason });
      expect(r.ok).toBe(ok);
      if (!r.ok) expect(r.httpStatus).toBe(400);
    });

    it('นับเป็น code point: ภาพมืดนับขาด = 12 · emoji 1 ตัว = 1', async () => {
      const { rules } = await load(mode);
      expect(rules.reasonLength('ภาพมืดนับขาด')).toBe(12);
      expect(rules.reasonLength('😀😀😀😀😀😀😀😀😀')).toBe(9);
      expect(rules.validateOverride({ role: 'reviewer', status: 'WARN', reason: '😀😀😀😀😀😀😀😀😀' }).ok).toBe(false);
    });

    it('staff1 · admin1 แก้ผล → 403 · สถานะต้องอยู่ใน OK WARN ALERT INVALID', async () => {
      const { rules } = await load(mode);
      for (const role of ['staff', 'admin', null]) {
        expect(rules.validateOverride({ role, status: 'OK', reason: '1234567890' })).toMatchObject({ ok: false, httpStatus: 403 });
      }
      expect(rules.validateOverride({ role: 'reviewer', status: 'ERROR', reason: '1234567890' })).toMatchObject({ ok: false, httpStatus: 400 });
      expect(rules.validateOverride({ role: 'reviewer', status: 'INVALID', reason: '1234567890' }).ok).toBe(true);
    });
  });

  describe('G9 · G10 · อัตราปกติ', () => {
    it.each([
      [2, 1, 0, '66.7', 'none'],
      [1, 15, 0, '6.3', 'red'],
      [0, 0, 0, 'NA', 'none'],
      [3, 0, 0, '100.0', 'none'],
      [82, 55, 0, '59.9', 'red'],
      [3, 2, 0, '60.0', 'none'],
      [83, 55, 0, '60.1', 'none'],
      [1, 0, 1, '50.0', 'red'],
    ])('OK %i · WARN %i · ALERT %i → %s · %s', async (ok, warn, alert, rate, color) => {
      const { rules } = await load(mode);
      const r = rules.rate10(ok, warn, alert);
      expect(rules.formatRate10(r)).toBe(rate);
      expect(rules.alertColor(r)).toBe(color);
    });
  });

  describe('รายงานรายวัน (report.ts)', () => {
    it('G9 ตัวอย่าง U1: OK 2 · WARN 1 · INVALID 1 → 66.7 · total 4 · แก้ WARN → OK → 100.0', async () => {
      const { report } = await load(mode);
      const at = '2026-12-18T05:00:00Z';
      const items = [
        { unit_id: 'U1', status: 'OK', received_at: at },
        { unit_id: 'U1', status: 'OK', received_at: at },
        { unit_id: 'U1', status: 'WARN', received_at: at },
        { unit_id: 'U1', status: 'INVALID', received_at: at },
        { unit_id: 'U1', status: 'QUEUED', received_at: at },
        { unit_id: 'U1', status: 'PROCESSING', received_at: at },
      ];
      const [u1, u2] = report.buildReport(items, '2026-12-18');
      expect(u1).toMatchObject({ unit: 'U1', total: 4, ok: 2, warn: 1, invalid: 1, okRate: '66.7', alert_color: 'none' });
      expect(u2).toMatchObject({ unit: 'U2', total: 0, okRate: 'NA', alert_color: 'none' });
      items[2].status = 'OK';
      expect(report.buildReport(items, '2026-12-18')[0].okRate).toBe('100.0');
    });

    it('มีเฉพาะ INVALID หรือ ERROR → NA', async () => {
      const { report } = await load(mode);
      const row = report.buildRow('2026-12-18', 'U1', { invalid: 2, error: 3 });
      expect(row).toMatchObject({ total: 5, okRate: 'NA', alert_color: 'none' });
    });

    it('วันตามเวลาไทย: 23:59:59 กับ 00:00:00 อยู่คนละวัน', async () => {
      const { report } = await load(mode);
      expect(report.bangkokDate('2026-12-18T16:59:59Z')).toBe('2026-12-18'); // 23:59:59 ไทย
      expect(report.bangkokDate('2026-12-18T17:00:00Z')).toBe('2026-12-19'); // 00:00:00 ไทย
      const items = [
        { unit_id: 'U1', status: 'OK', received_at: '2026-12-18T16:59:59Z' },
        { unit_id: 'U1', status: 'WARN', received_at: '2026-12-18T17:00:00Z' },
      ];
      expect(report.buildReport(items, '2026-12-18')[0]).toMatchObject({ ok: 1, warn: 0, total: 1 });
      expect(report.buildReport(items, '2026-12-19')[0]).toMatchObject({ ok: 0, warn: 1, total: 1 });
      const { start, end } = report.bangkokDayRange('2026-12-19');
      expect(start.toISOString()).toBe('2026-12-18T17:00:00.000Z');
      expect(end.toISOString()).toBe('2026-12-19T17:00:00.000Z');
      expect(report.isValidDate('2026-02-30')).toBe(false);
      expect(() => report.bangkokDayRange('bad')).toThrow();
    });

    it('G11 · CSV หัว 9 คอลัมน์ · แถวตรงกับ report-row', async () => {
      const { report } = await load(mode);
      const rows = report.rowsFromCounts('2026-12-18', [{ unit: 'U1', ok: 2, warn: 1, invalid: 1 }]);
      const csv = report.toCsv(rows);
      const lines = csv.trim().split('\n');
      expect(lines[0]).toBe('date,unit,total,ok,warn,alert,invalid,error,ok_rate');
      expect(lines[0].split(',')).toHaveLength(9);
      expect(lines[1]).toBe('2026-12-18,U1,4,2,1,0,1,0,66.7');
      expect(lines[2]).toBe('2026-12-18,U2,0,0,0,0,0,0,NA');
      expect(lines).toHaveLength(3);
    });
  });

  describe('G12 · สิทธิ์ (access.ts)', () => {
    const staff1 = { id: 1, username: 'staff1', role: 'staff' as const, unit: 'U1' };
    const staff2 = { id: 2, username: 'staff2', role: 'staff' as const, unit: 'U2' };
    const reviewer1 = { id: 3, username: 'reviewer1', role: 'reviewer' as const, unit: null };
    const admin1 = { id: 4, username: 'admin1', role: 'admin' as const, unit: null };

    it('staff2 ไม่เห็น U1 · reviewer เห็นทุกเขต · admin ไม่เห็นผล', async () => {
      const { access } = await load(mode);
      expect(access.canSeeUnit(staff2, 'U1')).toBe(false);
      expect(access.canSeeUnit(staff2, 'U2')).toBe(true);
      expect(access.canSeeUnit(staff1, 'U1')).toBe(true);
      expect(access.canSeeUnit(reviewer1, 'U1')).toBe(true);
      expect(access.canSeeUnit(reviewer1, 'U2')).toBe(true);
      expect(access.canSeeUnit(admin1, 'U1')).toBe(false);
      expect(access.resultScope(staff2)).toEqual({ all: false, units: ['U2'] });
      expect(access.resultScope(admin1)).toBeNull();
    });

    it('admin1 ส่งงานและแก้ผลไม่ได้ · staff1 เปิด /telemetry ไม่ได้', async () => {
      const { access } = await load(mode);
      expect(access.can(admin1, 'submit')).toBe(false);
      expect(access.can(admin1, 'override')).toBe(false);
      expect(access.can(admin1, 'view_telemetry')).toBe(true);
      expect(access.can(staff1, 'view_telemetry')).toBe(false);
      expect(access.can(staff1, 'override')).toBe(false);
      expect(access.can(staff1, 'view_report')).toBe(false);
      expect(access.can(reviewer1, 'override')).toBe(true);
      expect(access.can(reviewer1, 'view_report')).toBe(true);
      expect(access.can(reviewer1, 'submit')).toBe(false);
      expect(access.submitUnit(staff1)).toBe('U1');
      expect(access.submitUnit(admin1)).toBeNull();
    });

    it.each([
      ['/submit', 'GET', 'admin', { allow: false, status: 307, redirect: '/login' }],
      ['/telemetry', 'GET', 'staff', { allow: false, status: 307, redirect: '/login' }],
      ['/report', 'GET', 'staff', { allow: false, status: 307, redirect: '/login' }],
      ['/results', 'GET', 'admin', { allow: false, status: 307, redirect: '/login' }],
      ['/results', 'GET', null, { allow: false, status: 307, redirect: '/login' }],
      ['/api/submit', 'POST', 'admin', { allow: false, status: 403, redirect: null }],
      ['/api/items/12/override', 'POST', 'staff', { allow: false, status: 403, redirect: null }],
      ['/api/items/12/override', 'POST', 'admin', { allow: false, status: 403, redirect: null }],
      ['/api/override', 'POST', 'staff', { allow: false, status: 403, redirect: null }],
      ['/api/report/csv', 'GET', 'staff', { allow: false, status: 403, redirect: null }],
      ['/api/telemetry', 'GET', 'reviewer', { allow: false, status: 403, redirect: null }],
      ['/api/results', 'GET', null, { allow: false, status: 403, redirect: null }],
      ['/submit', 'GET', 'staff', { allow: true }],
      ['/results', 'GET', 'staff', { allow: true }],
      ['/results', 'GET', 'reviewer', { allow: true }],
      ['/report', 'GET', 'reviewer', { allow: true }],
      ['/api/report/csv', 'GET', 'reviewer', { allow: true }],
      ['/api/items/12/override', 'POST', 'reviewer', { allow: true }],
      ['/telemetry', 'GET', 'admin', { allow: true }],
      ['/login', 'GET', null, { allow: true }],
      ['/api/health', 'GET', null, { allow: true }],
      ['/api/test/reset', 'POST', null, { allow: true }],
      ['/', 'GET', null, { allow: false, status: 307, redirect: '/login' }],
      ['/', 'GET', 'admin', { allow: true }],
    ] as const)('%s %s โดย %s', async (path, method, role, expected) => {
      const { access } = await load(mode);
      const user = role ? { staff: staff1, reviewer: reviewer1, admin: admin1 }[role] : null;
      expect(access.checkAccess(path, method, user)).toEqual(expected);
    });

    it('homePath ตามบทบาท', async () => {
      const { access } = await load(mode);
      expect(access.homePath('staff')).toBe('/submit');
      expect(access.homePath('reviewer')).toBe('/results');
      expect(access.homePath('admin')).toBe('/telemetry');
    });
  });

  describe('session (auth.ts)', () => {
    const user = { id: 7, username: 'staff1', role: 'staff' as const, unit: 'U1' };

    it('สร้างแล้วตรวจกลับได้ · ลายมือชื่อผิดหรือหมดอายุ → null', async () => {
      const { auth } = await load(mode);
      const token = await auth.createSessionToken(user, { secret: 's1' });
      expect(await auth.verifySessionToken(token, { secret: 's1' })).toEqual(user);
      expect(await auth.verifySessionToken(token, { secret: 's2' })).toBeNull();
      const [body, sig] = token.split('.');
      const forged = btoa(JSON.stringify({ ...user, role: 'reviewer', exp: 9_999_999_999 })).replace(/=+$/, '');
      expect(await auth.verifySessionToken(`${forged}.${sig}`, { secret: 's1' })).toBeNull();
      expect(await auth.verifySessionToken(`${body}.`, { secret: 's1' })).toBeNull();
      const old = await auth.createSessionToken(user, { secret: 's1', now: Date.now() - 13 * 3600_000 });
      expect(await auth.verifySessionToken(old, { secret: 's1' })).toBeNull();
      expect(await auth.verifySessionToken('garbage', { secret: 's1' })).toBeNull();
      expect(await auth.verifySessionToken(undefined)).toBeNull();
    });

    it('session secret: ค่าสำรองใช้ได้เฉพาะโหมด mock · โหมด gpu ต้องมี SESSION_SECRET', async () => {
      const { auth } = await load(mode);
      expect(auth.isMockMode({})).toBe(true);
      expect(auth.isMockMode({ AI_MODE: 'mock' })).toBe(true);
      expect(auth.isMockMode({ AI_MODE: 'gpu' })).toBe(false);
      expect(auth.resolveSessionSecret({ SESSION_SECRET: 'abc' })).toBe('abc');
      expect(auth.resolveSessionSecret({ AI_MODE: 'gpu', SESSION_SECRET: 'abc' })).toBe('abc');
      expect(auth.resolveSessionSecret({ AI_MODE: 'mock', STUDENT_TAG: 'hw-29a-9t631h' })).toContain('hw-29a-9t631h');
      expect(() => auth.resolveSessionSecret({ AI_MODE: 'gpu' })).toThrow();
      expect(() => auth.resolveSessionSecret({ AI_MODE: 'gpu', SESSION_SECRET: '' })).toThrow();

      const saved = { AI_MODE: process.env.AI_MODE, SESSION_SECRET: process.env.SESSION_SECRET };
      try {
        process.env.AI_MODE = 'gpu';
        delete process.env.SESSION_SECRET;
        await expect(auth.createSessionToken(user)).rejects.toThrow();
        const t = await auth.createSessionToken(user, { secret: 'x' });
        expect(await auth.verifySessionToken(t)).toBeNull(); // fail-closed
        process.env.SESSION_SECRET = 'gpu-secret';
        const t2 = await auth.createSessionToken(user);
        expect(await auth.verifySessionToken(t2)).toEqual(user);
      } finally {
        for (const [k, v] of Object.entries(saved)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }
    });

    it('อ่าน cookie จาก Request และตัดสินใน guardRequest / requireAction', async () => {
      const { auth } = await load(mode);
      const token = await auth.createSessionToken(user);
      const cookie = `foo=1; ${auth.SESSION_COOKIE}=${encodeURIComponent(token)}`;
      const req = (path: string, method = 'GET') =>
        new Request(`http://localhost:3430${path}`, { method, headers: { cookie } });
      expect(await auth.getSessionUser(req('/submit'))).toEqual(user);
      expect(await auth.guardRequest(req('/submit'))).toBeNull();
      const redirect = await auth.guardRequest(req('/telemetry'));
      expect(redirect?.status).toBe(307);
      expect(redirect?.headers.get('location')).toBe('http://localhost:3430/login');
      const denied = await auth.guardRequest(req('/api/items/3/override', 'POST'));
      expect(denied?.status).toBe(403);
      const r = await auth.requireAction(req('/api/override', 'POST'), 'override');
      expect(r).toBeInstanceOf(Response);
      expect((r as Response).status).toBe(403);
      expect(await auth.requireAction(req('/api/submit', 'POST'), 'submit')).toEqual(user);
      expect(auth.sessionCookieHeader(token)).toContain('HttpOnly');
      expect(auth.clearSessionCookieHeader()).toContain('Max-Age=0');
    });
  });
});
