#!/usr/bin/env python3
"""D07 · แปลงวิดีโอ Playwright ของรอบเต็ม (videos-full.tsv) เป็น GIF ต่อ Test Case

- 1 วิดีโอ: ffmpeg ตามสูตรของงาน (fps=10, scale=960, palettegen max_colors=64 stats_mode=diff, dither=none)
- หลายวิดีโอ (หลายบัญชีใน test เดียว): ต่อกันตามลำดับ attachment (concat) และติดป้ายชื่อบัญชีมุมล่างขวา
- ถ้ารวมแล้ว > 19.5 วินาที: เร่งด้วย setpts=PTS/k ให้เหลือ 19.5 วินาที (บันทึกค่า k ใน gif-build.tsv)
- ถ้าไฟล์ > 3 MB: ลด max_colors 64 → 48 → 32 แล้วจึงลด fps (ไม่เกิดในรอบนี้ถ้า gif-build.tsv ไม่มีบันทึก)

ใช้: python3 -I make-gifs.py  (รันจากที่ใดก็ได้)
"""
import os, subprocess, sys

BASE = '/workspace/plans/coolercheck'
E2E = f'{BASE}/test/e2e'
TSV = f'{BASE}/test/evidence/run/videos-full.tsv'
OUT = f'{BASE}/evidence/gif'
LOG = f'{BASE}/test/evidence/run/gif-build.tsv'
FONT = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf'
MAX_LEN = 19.5
MAX_BYTES = 3 * 1024 * 1024


def dur(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                        '-of', 'csv=p=0', path], capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def label(text):
    t = text.replace(':', r'\:').replace("'", '')
    return (f"drawtext=fontfile={FONT}:text='{t}':fontsize=16:fontcolor=white:"
            f"box=1:boxcolor=black@0.65:boxborderw=5:x=(w-tw)/2:y=6")


def build(tc, status, vids, colors=64, fps=10):
    """vids = [(name, path)] · คืน (speed, total_src)"""
    total = sum(dur(p) for _, p in vids)
    speed = total / MAX_LEN if total > MAX_LEN else 1.0
    args = ['ffmpeg', '-v', 'error', '-y']
    for _, p in vids:
        args += ['-i', p]
    tag = 'PASS' if status == 'passed' else 'FAIL'
    chains = []
    for i, (name, _) in enumerate(vids):
        acct = name.replace('video-', '').rstrip('-0123456789') if name != 'video' else 'page'
        if name.startswith('video-'):
            acct = name[len('video-'):]
            # ตัดเลขลำดับท้าย เช่น staff1-1 → staff1
            parts = acct.rsplit('-', 1)
            if len(parts) == 2 and parts[1].isdigit():
                acct = parts[0]
        txt = f'{tc} | {tag}' + (f' | {i+1}/{len(vids)} {acct}' if len(vids) > 1 else '')
        chains.append(f'[{i}:v]setpts=PTS-STARTPTS,scale=960:-2:flags=lanczos,'
                      f'fps={fps},{label(txt)}[v{i}]')
    if len(vids) > 1:
        chains.append(''.join(f'[v{i}]' for i in range(len(vids))) +
                      f'concat=n={len(vids)}:v=1:a=0[c]')
        src = '[c]'
    else:
        src = '[v0]'
    tail = f'{src}'
    if speed > 1.0:
        tail += f'setpts=PTS/{speed:.4f},'
    else:
        tail += 'null,'
    tail += (f'fps={fps},scale=960:-1:flags=lanczos,split[a][b];'
             f'[a]palettegen=max_colors={colors}:stats_mode=diff[p];'
             f'[b][p]paletteuse=dither=none')
    chains.append(tail)
    out = f'{OUT}/TC-{tc[3:]}.gif' if tc.startswith('TC-') else f'{OUT}/{tc}.gif'
    args += ['-filter_complex', ';'.join(chains), '-loop', '0', out]
    subprocess.run(args, check=True)
    return out, speed, total


def main():
    os.makedirs(OUT, exist_ok=True)
    rows = open(TSV, encoding='utf-8').read().splitlines()[1:]
    log = ['code\tstatus\tvideos\tsrc_total_s\tspeed\tmax_colors\tfps\tbytes']
    only = set(sys.argv[1:])
    for r in rows:
        tc, status, _, v = r.split('\t')
        if only and tc not in only:
            continue
        vids = []
        for part in v.split(' ; '):
            name, path = part.strip().split('=', 1)
            vids.append((name, os.path.join(E2E, path)))
        colors, fps = 64, 10
        while True:
            out, speed, total = build(tc, status, vids, colors, fps)
            size = os.path.getsize(out)
            if size <= MAX_BYTES:
                break
            if colors > 32:
                colors -= 16
            elif fps > 6:
                fps -= 2
            else:
                break
        log.append(f'{tc}\t{status}\t{len(vids)}\t{total:.2f}\t{speed:.3f}\t{colors}\t{fps}\t{size}')
        print(log[-1], flush=True)
    if not only:
        open(LOG, 'w', encoding='utf-8').write('\n'.join(log) + '\n')


if __name__ == '__main__':
    main()
