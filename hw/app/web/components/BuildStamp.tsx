// build-stamp ท้ายหน้า = STUDENT_TAG · AI_MODE · commit สั้น · เวลา UTC ของเซิร์ฟเวอร์ · (โหมด GPU) instance id
import { shortCommit } from '../lib/git-commit';
export default function BuildStamp() {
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
