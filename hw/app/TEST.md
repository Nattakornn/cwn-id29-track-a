# CoolerCheck · ผลทดสอบ B13

ทดสอบวันที่ 19 ธันวาคม 2026 เวลาไทย ในโหมดจำลอง `hw-29a-9t631h` บน Docker 29.9.3, Compose 5.7.0, PostgreSQL 16, NGINX 1.27 และ Next.js 15.5.31
ใช้ Node.js 22.23.4 ฝั่งเครื่องทดสอบและ Node.js 20.20.2 ใน container

**ผ่านเกณฑ์ B13** ครบทั้งการเปิดระบบ ล็อกอิน ค่าขอบ กระจายงาน ลองซ้ำ และ Vitest ผลด้านล่างมาจากการส่ง HTTP จริงและอ่าน HTML ของหน้าเว็บ ไม่ได้วัด GPU หรือชุดข้อมูลลับ

## วิธีรันซ้ำจาก app/

ใช้ฐานข้อมูลทดสอบที่ล้างได้เท่านั้น สคริปต์เรียก `/api/test/reset` หลายครั้ง จึงลบรายการและภาพที่อัปโหลดไว้ในระบบจำลอง
ติดตั้ง dependency ของสคริปต์ด้วย `npm ci --prefix web` หากเครื่องยังไม่มี `web/node_modules` ตัวเว็บใน Docker ติดตั้ง dependency เอง

```bash
cp .env.example .env && docker compose -p coolercheck up -d --build
curl --retry 100 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:3430/api/health
node web/scripts/smoke.mjs
docker compose -p coolercheck exec -T web npm run typecheck
docker compose -p coolercheck exec -T db createdb -U coolercheck coolercheck_test
docker compose -p coolercheck exec -T web sh -c 'TEST_DATABASE_URL="${DATABASE_URL%/*}/coolercheck_test" npm test'
docker compose -p coolercheck stop mock-ai-1
sleep 10
node web/scripts/smoke.mjs --failover
tail -20 logs/nginx_access.log | cut -d'|' -f3,6 | sort | uniq -c
```

## ผลที่วัดได้

| รายการ | ผล |
|---|---|
| Compose และ health | เริ่มครบ 5 services บน volume ใหม่ ใช้เวลา 48.449 วินาทีตั้งแต่ก่อนคัดลอก .env จน HTTP 200 พร้อม `{"status":"ok"}` หรือ 1.340 วินาทีหลังคำสั่ง up จบ ตรวจทุก 1 วินาที มี Docker build cache บางส่วน |
| Web | Migration และ seed เสร็จก่อนเริ่ม Next.js พอร์ต 3430 กับ Dispatcher 4 workers รอบแรกพบ web รีสตาร์ตระหว่างรัน Vitest จึงเพิ่ม `init: true` รอบตรวจซ้ำ `RestartCount=0` ตลอดการทดสอบ |
| บัญชีและสิทธิ์ | staff1/U1, staff2/U2, reviewer1 และ admin1 ได้ cookie และเปิดหน้าแรกตามบทบาทได้ รหัสผิดได้ 401, staff2 ไม่เห็นภาพ U1, reviewer1 เห็นครบ 21 ภาพ, staff1 เข้า telemetry ได้ 307 ไป login และ admin1 ส่งงานได้ 403 |
| ค่าขอบ | 21/21 ตรงทั้งสถานะ จำนวนทั้ง 3 ประเภทและ attempts = 1 ตรวจรายการชื่อและผลคาดหวังในสคริปต์เทียบกับ TEST-DATA.md §2 ครบ 21 คู่ |
| ชุด 30 ภาพ | `a9_f7_s5_lb01.jpg` ถึง `a9_f7_s5_lb30.jpg` ได้ OK ทั้งหมดใน 1.999 และ 2.033 วินาทีจากการรันสองรอบ รวมเวลาสร้างภาพ ส่งชุด และรอหน้า results เกณฑ์ 60 วินาที |
| กระจายงาน | ทั้งสองรอบจับคู่ data-request-id กับ 30 บรรทัดใน logs/nginx_access.log ได้ครบ HTTP 200 ทุกบรรทัด `172.19.0.3:8101` และ `172.19.0.4:8201` ฝั่งละ 15 ตรงกับ telemetry ทั้ง 2 แถว สถานะ up |
| ลองซ้ำ | ตาราง item_attempts ยืนยัน `a9_f7_s5_fail2.jpg` ได้ 500,500,200 → OK ครั้งที่ 3 · `poison_1.jpg` ได้ 500,500,500 → ERROR ครั้งที่ 3 · `a9_f7_s5_ok.jpg` ได้ 200 → OK ครั้งแรก |
| Failover | หยุด mock-ai-1 แล้วรอ 10 วินาที ชุด fo01–fo20 ได้ OK ครบ 20 ภาพ ล็อกมี 18 คำขอไป 8101 โดยตรง อีก 2 คำขอไป 8201 แล้วส่งต่อไป 8101 สำเร็จทั้งหมด |
| ขนาดและคิว | ปฏิเสธทั้งชุดเมื่อส่ง 31 ภาพ ด่วน 6 ภาพ หรือมีไฟล์ 5,242,881 ไบต์ รับ 5,242,880 ไบต์ คิวปกติ 200 รับ รายการที่ 201 ได้ 429 และ Retry-After 60 ด่วนอีก 5 ภาพยังรับได้ telemetry แสดง 200 และ results 205 แถว |
| ลำดับหยิบ | หยุด Dispatcher ส่งปกติ 10 และด่วน 5 + 5 แล้วเปิด เรียง data-seq ได้ `UUUUNUUUUNUUNNNNNNNN` โดย U คือด่วนและ N คือปกติ |
| แก้ผลและรายงาน | staff1/admin1 แก้ผลได้ 403 เหตุผล 9 ตัวอักษรได้ 400 ส่วน 10 และ 11 ผ่าน เปลี่ยน WARN → OK → ALERT และยังเก็บ original_status เป็น WARN รายงาน U1 รวม 4 ภาพ อัตรา 66.7% → 100.0% เมื่อเปลี่ยน WARN เป็น OK หัว CSV 9 ช่องและค่า U1 ตรงก่อนแก้ |
| ตรวจโค้ด | `tsc --noEmit` ผ่าน Vitest 3.2.7 ผ่าน 218/218 ไม่มีข้าม แบ่งเป็นกติกา 208 และ Dispatcher 10 ใช้ฐานข้อมูลแยก coolercheck_test |
| ตรวจข้อมูลลับ | ใช้ `rg --hidden` ตรวจจุดกำหนดรหัสผ่าน คีย์ token, Bearer, URL และรูปแบบ private key พร้อมตรวจชื่อไฟล์ใน app/ เว้น dependency และไฟล์ build ไม่พบค่าจริงในต้นฉบับ พบเฉพาะค่าจำลอง ค่าทดสอบและการอ่านจาก environment โฟลเดอร์นี้ไม่มีประวัติ Git ให้ตรวจ |

### ผลรายไฟล์ตาม TEST-DATA.md §2

สคริปต์ใช้ sharp สร้าง JPEG ขนาด 640 × 360 ในหน่วยความจำ ส่งชุดเดียวผ่าน multipart แล้วตรวจ data-item, data-status และจำนวนขวดในผลของแต่ละแถว

| สถานะคาดหวังและที่ได้รับ | ไฟล์ |
|---|---|
| OK · 7 | a8_f6_s6.jpg, a9_f6_s6.jpg, a12_f12_s3.jpg, a12_f12_s4.jpg, a20_f18_s6.jpg, a20_f19_s6.jpg, cooler.jpg |
| WARN · 5 | a4_f3_s3.jpg, a5_f3_s3.jpg, a7_f6_s6.jpg, a12_f12_s1.jpg, a12_f12_s2.jpg |
| ALERT · 5 | a3_f3_s3.jpg, a12_f12_s0.jpg, a1_f0_s0.jpg, a1_f1_s0.jpg, a3_f3_s3_p.jpg |
| INVALID · 4 | a0_f0_s0.jpg, a20_f20_s6.jpg, a0_f0_s0_p.jpg, a30_f15_s1.jpg |

## ปิดระบบหลังทดสอบ

```bash
docker compose -p coolercheck down -v
docker compose -p coolercheck ps -a -q
docker volume ls -q --filter label=com.docker.compose.project=coolercheck
docker network ls -q --filter label=com.docker.compose.project=coolercheck
cmp -s .env.example .env && rm .env
```

ผลหลังปิดระบบ ไม่มี container, volume หรือ network ของโปรเจกต์ coolercheck เหลืออยู่ ลบ .env จำลองแล้วและเก็บล็อกไว้ใน logs/
