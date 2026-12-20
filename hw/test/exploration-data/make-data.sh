#!/usr/bin/env bash
# สร้างภาพทดสอบสำหรับการสำรวจ D1 (โหมดจำลอง) · ใช้ ffmpeg สร้างภาพจริง 320x180
set -euo pipefail
OUT="${1:-$(dirname "$0")/files}"
mkdir -p "$OUT"/{edge,b30,b31,size,type,urgent5,urgent6,seq,retry,lb,fo,report,perm}
cd "$OUT"
ffmpeg -loglevel error -y -f lavfi -i color=c=0x3366aa:s=320x180 -frames:v 1 base.jpg
ffmpeg -loglevel error -y -f lavfi -i color=c=0xaa6633:s=320x180 -frames:v 1 base.png
ffmpeg -loglevel error -y -f lavfi -i color=c=0x33aa66:s=320x180 -frames:v 1 base.gif
mk(){ cp base.jpg "$1"; }
for n in a3_f3_s3 a4_f3_s3 a5_f3_s3 a7_f6_s6 a8_f6_s6 a9_f6_s6 a12_f12_s0 a12_f12_s1 a12_f12_s2 a12_f12_s3 a12_f12_s4 \
         a0_f0_s0 a1_f0_s0 a1_f1_s0 a20_f18_s6 a20_f19_s6 a20_f20_s6 a0_f0_s0_p a30_f15_s1 a3_f3_s3_p cooler; do mk edge/$n.jpg; done
for i in $(seq -w 1 30); do mk b30/a9_f7_s5_$i.jpg; done
for i in $(seq -w 1 31); do mk b31/a9_f7_s5_x$i.jpg; done
# ขนาดไฟล์: เติมไบต์ศูนย์ท้าย JPEG ให้ได้ขนาดพอดี
pad(){ cp base.jpg "$1"; truncate -s "$2" "$1"; }
pad size/a9_f7_s5_5mb.jpg 5242880
pad size/a9_f7_s5_5mbm1.jpg 5242879
pad size/a9_f7_s5_5mbp1.jpg 5242881
mk size/a9_f7_s5_s1.jpg; mk size/a9_f7_s5_s2.jpg
cp base.gif type/a9_f7_s5.gif
cp base.png type/a9_f7_s5_png.png
printf 'this is not an image\n' > type/a9_f7_s5_fake.jpg
cp base.gif type/a9_f7_s5_gifasjpg.jpg
for i in 1 2 3 4 5; do mk urgent5/a9_f7_s5_u$i.jpg; done
for i in 1 2 3 4 5 6; do mk urgent6/a9_f7_s5_v$i.jpg; done
mkdir -p seq/normal seq/ua seq/ub
for i in $(seq -w 1 10); do mk seq/normal/a9_f7_s5_n$i.jpg; done
for i in 1 2 3 4 5; do mk seq/ua/a9_f7_s5_ua$i.jpg; mk seq/ub/a9_f7_s5_ub$i.jpg; done
mk retry/a9_f7_s5_fail2.jpg; mk retry/poison_1.jpg; mk retry/a9_f7_s5_ok.jpg
for i in $(seq -w 1 30); do mk lb/a9_f7_s5_lb$i.jpg; done
for i in $(seq -w 1 20); do mk fo/a9_f7_s5_fo$i.jpg; done
for i in 1 2 3; do mk report/a8_f6_s6_r$i.jpg; done
for i in 1 2; do mk report/a7_f6_s6_r$i.jpg; done
mk report/a0_f0_s0_r1.jpg
mk perm/a9_f7_s5_u1only.jpg; mk perm/a12_f12_s0_u2only.jpg
rm -f base.jpg base.png base.gif
echo "done: $OUT"
