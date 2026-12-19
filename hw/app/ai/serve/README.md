# CoolerCheck · Serving แทร็ก A · hw-29a-9t631h

รันคำสั่งใน `app/ai/serve` ด้วย Bash สิทธิ์ root บน Ubuntu เครื่องเช่า 2 GPU ใช้ Python 3.11 และ PyTorch CUDA ชุดเดียวกับตอนเทรน เก็บ environment เดิมไว้เพื่อให้ Ultralytics อ่าน checkpoint ได้ตรงรุ่น

| แบบ | GPU 0 | GPU 1 | MAX_BATCH | MAX_WAIT_MS | ไฟล์สำหรับ NGINX |
|---|---|---|---:|---:|---|
| c1 | 8101 | ปิด | 1 | 0 | nginx_c1.conf |
| c2 | 8101 | ปิด | 32 | 5 | nginx_c2.conf |
| c3 | 8101–8104 | 8201–8204 | 32 | 5 | nginx.conf |

แต่ละพอร์ตเป็น Uvicorn 1 worker บน `127.0.0.1` เลือก GPU ด้วย `CUDA_VISIBLE_DEVICES` และใช้ `cuda:0` ภายใน process มีคิวแยกสำหรับ trained และ baseline ใช้ NGINX พอร์ต 8080 เป็นทางเข้าร่วม จำกัดพอร์ตจากภายนอกและใช้ SSH tunnel เพื่อป้องกัน Bearer token บน HTTP

## ตรวจบน CPU

ไม่ต้องมี CUDA, weights, key หรือแพ็กเกจ Python เพิ่ม คำสั่งนี้แสดงแผนโดยไม่เปิดพอร์ต เขียนไฟล์ หรือส่งสัญญาณให้ process

```bash
python3 server.py --help
python3 server.py --dry-run
./make_api_key_conf.sh --dry-run
for cfg in c1 c2 c3; do
    "./start_${cfg}.sh" --dry-run
    ./switch_config.sh "$cfg" --dry-run
done
./stop_all.sh --dry-run
```

## ตั้งค่าครั้งแรกบนเครื่องเช่า

```bash
apt-get update
apt-get install -y nginx curl util-linux libgl1 libglib2.0-0
python3 -m pip install -r requirements.txt
python3 -c 'import torch; assert torch.cuda.is_available() and torch.cuda.device_count() == 2'
read -rsp 'AI_API_KEY ' AI_API_KEY && echo
export AI_API_KEY
./make_api_key_conf.sh
```

ใช้ key สุ่มแบบ hex หรือ Bearer token เดียวกับที่เว็บและ loadgen ส่งมา สคริปต์จะสร้าง `/etc/nginx/hw_api_key.conf` สิทธิ์ 0600 เก็บแยกจาก repository ห้ามส่งไฟล์นี้หรือผล `nginx -T` ขึ้น Git เมื่อเปลี่ยน key ให้รัน make_api_key_conf แล้ว switch_config ซ้ำ

ใช้ NGINX ≥ 1.18 ของ Ubuntu ที่ include `/etc/nginx/conf.d/*.conf` ในบล็อก `http` ไฟล์ทั้งสามเป็นส่วนประกอบของบล็อกนี้ ปิดไซต์เริ่มต้นพอร์ต 80 ถ้าเปิดอยู่บนเครื่องเช่าเฉพาะงานนี้ และอย่าเปิดพอร์ต upstream ต่ออินเทอร์เน็ต

ก่อนเริ่มต้องมี `/root/hw/results/train/train-config.json` หลังเลือก threshold และ `weights/{best,baseline}.pt` ข้างไฟล์นี้ กำหนด `TRAIN_CONFIG` และ `WEIGHTS_DIR` เป็น absolute path ได้ ใช้ `PYTHON` เลือก interpreter ถ้าไม่ใช่ `python3` ส่วน `HW_ROOT` เปลี่ยนฐาน path ของ worker สำหรับทดสอบได้ งานจริงใช้ `/root/hw` ตาม path ที่กำหนดใน NGINX

## เปิดระบบช่วง eval และ serve

```bash
./start_c3.sh && ./switch_config.sh c3
printf 'header = "Authorization: Bearer %s"\n' "$AI_API_KEY" | curl -fsSi -K - http://127.0.0.1:8080/health
```

start รอ `/health` ทุกพอร์ตหลังโหลดและ warm-up ทั้งสองโมเดล กำหนดเวลารวมด้วย `HEALTH_TIMEOUT` ค่าเริ่มต้น 300 วินาที ถ้าเริ่มไม่ครบจะหยุดกลุ่มที่เพิ่งเปิด ตรวจ `/root/hw/results/serving/server_<port>.log` สำหรับสาเหตุ PID อยู่ที่ `/root/hw/run/serve/server_<port>.pid`

switch ติดตั้ง `/etc/nginx/conf.d/coolercheck.conf` ตรวจด้วย `nginx -t` แล้วใช้ `nginx -s reload` หรือเริ่ม NGINX เมื่อยังไม่มี master จากนั้นเก็บสำเนา config ที่ใช้ใน `/root/hw/results/serving/` ตรวจว่าได้ HTTP 200 พร้อม `X-Request-Id` และ `X-Upstream` ทั้ง `GET /health` และ `POST /v1/detect` ต้องใช้ Bearer token

## วัดโหลดและ failover

หลังตั้ง phase เป็น `load` และติดตั้ง dependency ของ loadgen แล้ว รันตามลำดับครั้งเดียวบนเครื่องเช่า โดยหยุด upstream เก่าก่อนเปลี่ยน batch แม้ c1 และ c2 ใช้พอร์ตเดียวกัน

```bash
(
    set -e
    for cfg in c1 c2 c3; do
        ./stop_all.sh
        "./start_${cfg}.sh"
        ./switch_config.sh "$cfg"
        python3 ../loadgen/loadgen.py --config "$cfg"
    done
)
```

คง c3 ไว้ตลอด phase `failover` ใช้คำสั่งต่อไปนี้จากตัวควบคุมเวลาทดสอบที่บันทึก timeline เพื่อให้ยิงโหลดต่อได้ระหว่างรอ worker หยุด (ตัวควบคุมนี้คือ `python3 ../loadgen/failover.py` ซึ่งเรียกทั้ง 2 คำสั่งเองและเขียน `failover_timeline.json` จากนั้นรัน `python3 ../loadgen/summarize.py` ดู `../eval/README.md`)

- ที่วินาที 30 เรียก `./stop_all.sh --gpu1` เพื่อหยุดพร้อมกันเฉพาะ 8201–8204
- เมื่อครบ 90 วินาทีจึงเรียก `./start_c3.sh --gpu1` เพื่อเปิดกลุ่มเดิมกลับและรอ health ทั้งสี่พอร์ต
- ห้าม reload หรือลบ upstream ระหว่างการวัด ให้ NGINX ใช้ `least_conn`, `max_fails=1 fail_timeout=30s` และ `proxy_next_upstream error timeout non_idempotent` สำหรับ POST โดยส่ง HTTP 500 กลับถึงผู้เรียกโดยตรง

`nginx_access.log` และ `nginx_error.log` อยู่ใน `/root/hw/results/serving/` ต้องเก็บต่อเนื่องตั้งแต่คำขอแรกจนจบ failover ห้ามตัดหรือหมุนล็อก เก็บค่า `X-Upstream` ทั้งสตริงเมื่อมีหลายที่อยู่ หลังจบงานใช้ `./stop_all.sh` ปิดเฉพาะ worker ของชุดนี้ โดย NGINX ยังทำงานอยู่
