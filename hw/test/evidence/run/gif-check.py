#!/usr/bin/env python3
"""D07 · ตรวจ GIF ทุก Test Case ด้วย ffprobe แล้วเขียน gif-check.txt

เกณฑ์: 10 fps · กว้าง 960 px · ≤ 3 MB (3,145,728 ไบต์) · ≤ 20 วินาที · ครบทุก TC ใน results.json
ใช้: python3 -I gif-check.py
"""
import json, os, subprocess, datetime

BASE = '/workspace/plans/coolercheck'
RES = f'{BASE}/test/evidence/run/results.json'
GIF = f'{BASE}/evidence/gif'
OUT = f'{BASE}/test/evidence/run/gif-check.txt'
MAX_BYTES = 3 * 1024 * 1024


def tcs():
    d = json.load(open(RES, encoding='utf-8'))
    out = []
    def walk(s):
        for sp in s.get('specs', []):
            out.append(sp['title'].split(' ')[0])
        for c in s.get('suites', []):
            walk(c)
    for s in d['suites']:
        walk(s)
    return out


def probe(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v:0',
                        '-show_entries', 'stream=codec_name,width,height,r_frame_rate,nb_read_frames:format=duration,size',
                        '-of', 'json', p], capture_output=True, text=True, check=True)
    j = json.loads(r.stdout)
    s, f = j['streams'][0], j['format']
    num, den = s['r_frame_rate'].split('/')
    return dict(codec=s['codec_name'], w=int(s['width']), h=int(s['height']),
                fps=float(num) / float(den), frames=int(s['nb_read_frames']),
                dur=float(f['duration']), size=int(f['size']))


def main():
    codes = tcs()
    lines = []
    ok_all = 0
    hdr = f"{'code':<14} {'codec':<5} {'w':>4} {'h':>4} {'fps':>5} {'frames':>6} {'dur_s':>6} {'bytes':>9} {'MB':>5}  result"
    lines.append(hdr)
    lines.append('-' * len(hdr))
    for c in codes:
        p = f'{GIF}/{c}.gif'
        if not os.path.exists(p):
            lines.append(f'{c:<14} MISSING  FAIL')
            continue
        m = probe(p)
        bad = []
        if m['codec'] != 'gif': bad.append('codec')
        if m['w'] != 960: bad.append('width')
        if abs(m['fps'] - 10) > 0.01: bad.append('fps')
        if m['size'] > MAX_BYTES: bad.append('size')
        if m['dur'] > 20.0: bad.append('duration')
        res = 'OK' if not bad else 'FAIL(' + ','.join(bad) + ')'
        ok_all += not bad
        lines.append(f"{c:<14} {m['codec']:<5} {m['w']:>4} {m['h']:>4} {m['fps']:>5.1f} {m['frames']:>6} "
                     f"{m['dur']:>6.2f} {m['size']:>9} {m['size']/1048576:>5.2f}  {res}")
    extra = sorted(set(f[:-4] for f in os.listdir(GIF) if f.endswith('.gif')) - set(codes))
    now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    head = [
        f'# gif-check · D07 · {now}',
        f'# ที่มา: ffprobe -count_frames ของ evidence/gif/TC-<รหัส>.gif · รายชื่อ TC จาก test/evidence/run/results.json',
        f'# เกณฑ์: codec gif · กว้าง 960 px · 10 fps · ≤ 3,145,728 ไบต์ (3 MB) · ≤ 20.00 วินาที',
        f'# สรุป: ผ่านเกณฑ์ {ok_all}/{len(codes)} · ไฟล์ GIF ทั้งหมดในโฟลเดอร์ {len(os.listdir(GIF))} · ไฟล์เกินที่ไม่ตรง TC: {extra or "ไม่มี"}',
        '',
    ]
    open(OUT, 'w', encoding='utf-8').write('\n'.join(head + lines) + '\n')
    print('\n'.join(head))


if __name__ == '__main__':
    main()
