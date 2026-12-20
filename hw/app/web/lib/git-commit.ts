import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// commit แบบสั้นสำหรับ build-stamp (FR-13)
// 1) ค่า GIT_COMMIT ใน env (ตั้งตอนเปิดระบบได้) 2) อ่านจากโฟลเดอร์ .git ของ repository ที่ docker-compose mount ไว้ที่ /repo-git
// ทำให้ clone ใหม่แล้วรัน 3 คำสั่งตาม README ได้ commit จริงโดยไม่ต้องตั้งค่าเพิ่ม
const GIT_DIR = process.env.REPO_GIT_DIR || '/repo-git';

function read(p: string): string | null {
  try {
    return readFileSync(p, 'utf8').trim();
  } catch {
    return null;
  }
}

function fromGitDir(dir: string): string | null {
  const head = read(join(dir, 'HEAD'));
  if (!head) return null;
  if (/^[0-9a-f]{40}$/.test(head)) return head; // detached HEAD เช่น checkout ที่ tag
  const m = head.match(/^ref:\s*(\S+)$/);
  if (!m) return null;
  const loose = read(join(dir, m[1]));
  if (loose && /^[0-9a-f]{40}$/.test(loose)) return loose;
  const packed = read(join(dir, 'packed-refs'));
  if (packed) {
    for (const line of packed.split('\n')) {
      const [sha, ref] = line.trim().split(' ');
      if (ref === m[1] && /^[0-9a-f]{40}$/.test(sha)) return sha;
    }
  }
  return null;
}

export function shortCommit(fallback: string): string {
  const env = (process.env.GIT_COMMIT || '').trim();
  if (env) return env.slice(0, 7);
  const sha = fromGitDir(GIT_DIR);
  return sha ? sha.slice(0, 7) : fallback;
}
