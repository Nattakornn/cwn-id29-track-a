// สร้างภาพทดสอบตามชื่อไฟล์ใน docs/TEST-DATA.md (หัวข้อ 1 · 2 · 5) · TEST-PLAN §2.2
//
//  - ภาพจริงที่เปิดได้: JPEG/PNG 640 × 360 สีเรียบ (สีตามชื่อไฟล์) พร้อมชื่อไฟล์บนภาพ · สร้างด้วย ffmpeg
//    (ห้ามใช้ไฟล์ที่มีแค่ magic bytes: เว็บรับแต่ mock ตอบ 400 → ERROR · ข้อสังเกต S3)
//  - ผลของ mock มาจาก "ชื่อไฟล์" เท่านั้น เช่น a3_f3_s3.jpg → cola 3 · fanta 3 · sprite 3
//  - ไฟล์ขนาดพอดีตาม G2: JPEG จริงแล้วเติมไบต์ 0x00 ท้ายไฟล์ (หลัง FF D9) จนได้ขนาด แล้ว assert ด้วย fs.statSync
//  - a9_f7_s5.gif = GIF จริง · *_fake.jpg = ไฟล์ข้อความนามสกุล .jpg (ตั้งใจให้ถูกปฏิเสธใน TC-G2-3)
//  - สร้างใหม่ทุกครั้งที่รัน (global-setup ล้างโฟลเดอร์ก่อน) · ไม่ commit ไฟล์ 5 MB
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FIXTURE_DIR } from './env';

/** G2: ขนาดสูงสุดต่อภาพ = 5 MB = 5,242,880 ไบต์ */
export const G2_LIMIT = 5 * 1024 * 1024;

/** TEST-DATA §2 · ไฟล์ค่าขอบ R1–R4 · G7 · MOCK (21 ไฟล์) + a4_f3_s2.jpg ของ TC-PRI-3 (D03-06) */
export const EDGE_FILES = [
  'a3_f3_s3.jpg', 'a4_f3_s3.jpg', 'a5_f3_s3.jpg', 'a7_f6_s6.jpg', 'a8_f6_s6.jpg', 'a9_f6_s6.jpg',
  'a12_f12_s0.jpg', 'a12_f12_s1.jpg', 'a12_f12_s2.jpg', 'a12_f12_s3.jpg', 'a12_f12_s4.jpg',
  'a0_f0_s0.jpg', 'a1_f0_s0.jpg', 'a1_f1_s0.jpg', 'a20_f18_s6.jpg', 'a20_f19_s6.jpg', 'a20_f20_s6.jpg',
  'a0_f0_s0_p.jpg', 'a30_f15_s1.jpg', 'a3_f3_s3_p.jpg', 'cooler.jpg', 'a4_f3_s2.jpg',
] as const;

/** TEST-DATA §3 (G2) · ไฟล์ที่ต้องมีขนาดพอดี (ไบต์) */
export const SIZE_FILES: Record<string, number> = {
  'a9_f7_s5_5mbm1.jpg': G2_LIMIT - 1, // 5,242,879 → รับ
  'a9_f7_s5_5mb.jpg': G2_LIMIT, //       5,242,880 → รับ
  'a9_f7_s5_5mbp1.jpg': G2_LIMIT + 1, // 5,242,881 → ปฏิเสธทั้งชุด
};

/** ไฟล์อื่นที่ global-setup สร้างไว้ล่วงหน้า (ชนิดไฟล์ของ G2) */
export const TYPE_FILES = ['a9_f7_s5.png', 'a9_f7_s5.gif', 'a9_f7_s5_fake.jpg'] as const;

export type FilePayload = { name: string; mimeType: string; buffer: Buffer };

const FONT_CANDIDATES = [
  '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
];

export function mimeOf(name: string): string {
  const ext = path.extname(name).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

function formatOf(name: string): 'jpg' | 'png' | 'gif' {
  const ext = path.extname(name).toLowerCase();
  if (ext === '.png') return 'png';
  if (ext === '.gif') return 'gif';
  return 'jpg';
}

/** สีพื้นต่อชื่อไฟล์ (เข้มพอให้อ่านตัวอักษรสีขาว) */
function colorFor(name: string): string {
  const h = crypto.createHash('md5').update(name).digest();
  return '0x' + [h[0], h[1], h[2]].map((b) => (b & 0x7f).toString(16).padStart(2, '0')).join('');
}

function ffmpeg(args: string[]): void {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
}

/** วาดภาพ 640 × 360 พร้อมข้อความ label · ถ้า drawtext ใช้ไม่ได้ใช้ภาพสีเรียบแทน (ยังเป็นภาพจริง) */
function render(out: string, label: string, fmt: 'jpg' | 'png' | 'gif'): void {
  const src = `color=c=${colorFor(label)}:s=640x360`;
  const textFile = out + '.label.txt';
  fs.writeFileSync(textFile, label);
  const font = FONT_CANDIDATES.find((f) => fs.existsSync(f));
  const draw =
    `drawtext=${font ? `fontfile=${font}:` : ''}textfile=${textFile}` +
    ':fontcolor=white:fontsize=30:x=(w-text_w)/2:y=(h-text_h)/2';
  const q = fmt === 'jpg' ? ['-q:v', '4'] : [];
  try {
    ffmpeg(['-f', 'lavfi', '-i', src, '-vf', draw, '-frames:v', '1', ...q, out]);
  } catch {
    ffmpeg(['-f', 'lavfi', '-i', src, '-frames:v', '1', ...q, out]);
  } finally {
    fs.rmSync(textFile, { force: true });
  }
}

export type ImgOptions = {
  /** ขนาดไฟล์พอดี (ไบต์) · ค่าปริยายจาก SIZE_FILES ตามชื่อ */
  size?: number;
  /** 'text' = ไฟล์ข้อความ (ไม่ใช่ภาพ) · ค่าปริยาย: ชื่อลงท้าย _fake.<ext> เป็น text นอกนั้นเป็นภาพ */
  kind?: 'image' | 'text';
};

/**
 * คืน path ของภาพทดสอบชื่อ `name` (สร้างถ้ายังไม่มี) ไว้ใน test/e2e/fixtures/img/
 * ชื่อไฟล์คือสิ่งที่ mock ใช้คิดผล ดังนั้นใช้ชื่อตาม TEST-DATA.md ตรงตัว
 */
export function img(name: string, opts: ImgOptions = {}): string {
  if (name !== path.basename(name)) throw new Error(`ชื่อไฟล์ต้องไม่มี path: ${name}`);
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  const out = path.join(FIXTURE_DIR, name);
  const size = opts.size ?? SIZE_FILES[name];
  const kind = opts.kind ?? (/_fake\.[a-z]+$/i.test(name) ? 'text' : 'image');
  if (fs.existsSync(out) && (size === undefined || fs.statSync(out).size === size)) return out;

  if (kind === 'text') {
    fs.writeFileSync(out, `this is not an image (${name})\n`);
  } else {
    render(out, name, formatOf(name));
    if (size !== undefined) {
      const real = fs.statSync(out).size;
      if (real > size) throw new Error(`ภาพตั้งต้นของ ${name} ใหญ่ ${real} ไบต์ เกินขนาดที่ต้องการ ${size}`);
      fs.truncateSync(out, size); // ขยายไฟล์ด้วย 0x00 ท้าย marker FF D9
    }
  }
  if (size !== undefined) {
    const got = fs.statSync(out).size;
    if (got !== size) throw new Error(`ขนาด ${name} = ${got} ไม่ตรง ${size}`);
  }
  return out;
}

/** payload สำหรับ setInputFiles / multipart ({name, mimeType, buffer}) จากภาพของชื่อนั้น */
export function payload(name: string, opts: ImgOptions = {}): FilePayload {
  return { name, mimeType: mimeOf(name), buffer: fs.readFileSync(img(name, opts)) };
}

let baseJpeg: Buffer | null = null;
/**
 * ข้อมูลจำนวนมาก (G6 · G10 · RES-1): ใช้ JPEG จริงก้อนเดียวกันตั้งชื่อต่างกัน (TEST-PLAN §2.2)
 * เร็วกว่าการวาดทีละไฟล์ · ผลของ mock ยังมาจากชื่อไฟล์
 */
export function bulk(names: string[]): FilePayload[] {
  if (!baseJpeg) baseJpeg = fs.readFileSync(img('bulk_base_a9_f7_s5.jpg'));
  return names.map((name) => ({ name, mimeType: mimeOf(name), buffer: baseJpeg as Buffer }));
}

/** สร้างไฟล์ตั้งต้นทั้งหมดและคืนบรรทัด manifest (ชื่อ · ขนาด) · ใช้ใน global-setup (Entry Criteria ข้อ 3) */
export function buildAll(): string[] {
  fs.rmSync(FIXTURE_DIR, { recursive: true, force: true });
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  const names = [...EDGE_FILES, ...Object.keys(SIZE_FILES), ...TYPE_FILES];
  const lines: string[] = [];
  for (const n of names) {
    const p = img(n);
    lines.push(`${n}\t${fs.statSync(p).size}`);
  }
  for (const [n, size] of Object.entries(SIZE_FILES)) {
    const got = fs.statSync(path.join(FIXTURE_DIR, n)).size;
    if (got !== size) throw new Error(`fixture ${n}: ${got} ≠ ${size}`);
  }
  fs.writeFileSync(path.join(FIXTURE_DIR, 'MANIFEST.tsv'), 'name\tbytes\n' + lines.join('\n') + '\n');
  return lines;
}
