# CoolerCheck · Live Training Dashboard

ใช้ Python 3.11 และ Git บนเครื่องเช่า ฝั่งเครื่องเราใช้ Node 20 ขึ้นไป, OpenSSH, FFmpeg ที่มี libx264 และ Chromium ของ Playwright ใช้เวลาระบบที่ sync แล้วทั้งสองเครื่อง เก็บ storage state ของบัญชีตัวเองนอก repository ด้วยสิทธิ์ 600 ห้าม commit หรือส่งขึ้น GPU

## 1. เครื่องเช่า

เปิด recorder ตามคู่มือก่อน จากโฟลเดอร์ app รันใน terminal แยก

```bash
python3 ai/gpu_agent.py --help
python3 ai/gpu_agent.py --dry-run
python3 ai/gpu_agent.py --results "$HOME/hw/results" --phase-file "$HOME/hw/PHASE" \
  --evidence "$HOME/evidence" --manifest "$HOME/hw/results/quality/manifest.csv"
```

ถ้า manifest อยู่ที่อื่นให้เปลี่ยน --manifest หรือระบุ --total ตามจำนวน id จริง Agent อ่าน train/{train-log,val-log}.csv และ quality/{baseline_predictions,predictions}.jsonl ใต้ results ทุกครั้งที่เรียก นับ status ต่างจาก 200 หรือ answer เป็น null เป็น error ข้ามบรรทัด JSON ที่ยังเขียนไม่ครบ ใช้ --dry-run --serve เพื่อดู UI บน CPU โดยไม่ส่งเฟรมหลักฐาน

## 2. เครื่องเรา

ตั้ง SSH_HOST (user@host), SSH_PORT, NONCE, STUDENT_TAG และ VAST_STORAGE_STATE (absolute path) ใน shell ที่เรียกใช้ ตรวจ host key กับผู้ให้บริการและตั้ง SSH key ให้เข้าได้แบบ BatchMode ก่อน เปิด tunnel ค้างไว้

```bash
ssh -N -o ExitOnForwardFailure=yes -L 9100:127.0.0.1:9100 -p "$SSH_PORT" "$SSH_HOST"
```

เปิด terminal ใหม่ที่ app/dashboard

```bash
npm install
npx playwright install --with-deps chromium
node server.mjs --nonce "$NONCE"
```

ตรวจ http://127.0.0.1:9200/ และ /agent แล้วรันจาก app/dashboard อีก terminal เมื่อ PHASE เป็น train หยุดด้วย Ctrl+C เมื่อเปลี่ยนช่วง แล้วเริ่มคำสั่ง eval เมื่อ PHASE ตรงกัน

```bash
node capture.mjs --phase train --storage-state "$VAST_STORAGE_STATE" --tag "$STUDENT_TAG"
node capture.mjs --phase eval --storage-state "$VAST_STORAGE_STATE" --tag "$STUDENT_TAG"
```

ใช้ --once เพื่อเก็บหนึ่งเฟรมจริง ภาพ Vast ที่ปิดข้อมูลแล้วเก็บใน RAM ที่ /vast.jpg จนกว่าจะส่งภาพใหม่หรือปิด server ตรวจภาพแรกว่าป้าย GPU uptime และราคาอ่านได้ เฟรม JPEG ทุก 20 วินาทีส่งไป ~/evidence/evidence/live/timelapse/frames ผ่าน scp (เปลี่ยน FRAMES_DIR เป็นพาธสัมพัทธ์จาก home ได้) สูงสุด 180 ภาพต่อช่วง ต้องมี SHA, GPU อย่างน้อยสองใบ และยอดรวมตอน eval

## 3. หลังลบเครื่องภายใน 60 นาที

ตั้ง BACKCHECK_OUT เป็นพาธไฟล์ใหม่ที่ลงท้ายด้วย evidence/live/vast_backcheck.mp4 และเตรียมโฟลเดอร์ปลายทางไว้ก่อน

```bash
node backcheck.mjs --state "$VAST_STORAGE_STATE" --nonce "$NONCE" --tag "$STUDENT_TAG" --out "$BACKCHECK_OUT"
ffprobe -v error -show_entries stream=codec_name,width,height,duration -show_entries format=size "$BACKCHECK_OUT"
```

ใช้ --billing-url ระบุหน้า cloud.vast.ai ที่กรองรายการไว้เมื่อจำเป็น ใช้ --empty ระบุ CSS ของข้อความยืนยันว่าไม่มีเครื่อง หากหน้าเว็บเปลี่ยน และ --mask ระบุ CSS เพิ่มสำหรับข้อมูลส่วนตัว ตรวจคลิปก่อนส่งว่ามีเวลาเริ่ม จบ ค่าเช่า ป้ายเครื่อง หน้าว่าง UTC และ nonce ครบ และไม่มีข้อมูลส่วนตัวหลงเหลือ โปรแกรมไม่เขียนทับคลิปเดิม
