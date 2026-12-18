# Design · CoolerCheck (ข้อ 10 · แทร็ก A)

**เลขผู้สอบ:** 29 · **ป้ายเครื่อง:** `hw-29a-9t631h` · อ้างอิง: [REQUIREMENTS.md](REQUIREMENTS.md) · [USER-STORIES.md](USER-STORIES.md)

ระบบมี 2 ฝั่งที่คุยกันด้วย HTTP โดยตรง ไม่มีโบรกเกอร์ข้อความ: **เครื่องเรา** (เว็บ · PostgreSQL · Dispatcher) และ **เครื่องที่เช่า 1 โหนด × 2 GPU** (NGINX · โมเดล YOLO11s ที่ fine-tune เอง) · เครื่องที่เช่าเรียกกลับมาเครื่องเราไม่ได้ Dispatcher จึงเป็นฝ่ายเรียกเสมอ · กติกาสถานะคิดที่เว็บเท่านั้น

---

## 1. Architecture (Mermaid 1/4)

```mermaid
flowchart LR
    subgraph LOCAL["เครื่องเรา · docker compose"]
        B["เบราว์เซอร์<br/>staff · reviewer · admin"]
        W["web · Next.js :3430<br/>ตรวจ G1–G3 · G6 · คิดสถานะ R1–R4 · G7"]
        DB[("db · PostgreSQL<br/>items = Outbox")]
        D["Dispatcher<br/>G4 · G5 · 4 workers"]
        subgraph MOCK["โหมดจำลอง AI_MODE=mock"]
            NM["nginx :8080<br/>least_conn + failover"]
            M0["mock-ai-0 :8101"]
            M1["mock-ai-1 :8201"]
        end
    end
    subgraph RENT["เครื่องที่เช่า Vast.ai · AI_MODE=gpu · ป้าย hw-29a-9t631h"]
        NG["NGINX :8080<br/>ตรวจ API key · least_conn<br/>X-Upstream · X-Request-Id"]
        subgraph G0["กลุ่ม GPU 0 · CUDA_VISIBLE_DEVICES=0"]
            P0["FastAPI micro-batch<br/>127.0.0.1:8101–8104"]
        end
        subgraph G1["กลุ่ม GPU 1 · CUDA_VISIBLE_DEVICES=1"]
            P1["FastAPI micro-batch<br/>127.0.0.1:8201–8204"]
        end
    end
    B -->|HTTP| W
    W <--> DB
    D <-->|"FOR UPDATE SKIP LOCKED"| DB
    D -->|"POST /v1/detect<br/>Bearer AI_API_KEY"| NM
    NM --> M0
    NM --> M1
    D -->|"POST /v1/detect ผ่าน SSH tunnel หรือพอร์ต 8080<br/>Bearer AI_API_KEY"| NG
    NG --> P0
    NG --> P1
```

| ส่วน | เทคโนโลยี | หน้าที่ |
|---|---|---|
| `web` | Next.js (App Router) + TypeScript | หน้าจอทั้งหมด · API · ตรวจสิทธิ์และขนาดชุด · **คิดสถานะ** · รายงาน · `/telemetry` |
| Dispatcher | Node.js process ใน container `web` (เริ่มพร้อมเว็บ) | หยิบงานจาก Outbox ตาม G4 · ส่งไป NGINX · ลองซ้ำตาม G5 · บันทึกผล |
| `db` | PostgreSQL 16 | บัญชี · รายการ · ผลของโมเดล · ประวัติการแก้ผล · คิวงาน (Outbox) |
| `nginx` (โหมดจำลอง) | nginx 1.27 | `least_conn` + Passive Failover + รูปแบบล็อก `hw` เดียวกับโหมด GPU |
| `mock-ai-0` · `mock-ai-1` | Node.js | API contract เดียวกับฝั่ง GPU · ตอบจากชื่อไฟล์ |
| NGINX (โหมด GPU) | nginx ≥ 1.18 บนเครื่องที่เช่า | พอร์ต 8080 พอร์ตเดียวที่เปิดออกนอกเครื่อง |
| upstream (โหมด GPU) | FastAPI + Ultralytics YOLO11s | 1–4 process ต่อ GPU (จำนวนเท่ากันทั้ง 2 ใบ) · micro-batching (`MAX_BATCH=32` · รอ 5 ms) |

ค่าที่เว็บอ่านจาก `.env`: `AI_MODE` · `AI_BASE_URL` · `AI_API_KEY` · `STUDENT_TAG` · `BUG_MODE` · `ENABLE_TEST_API` · `TEST_KEY` · `MOCK_DELAY_MS` · (โหมด GPU) `VAST_INSTANCE_ID`

## 2. ER Diagram (Mermaid 2/4)

```mermaid
erDiagram
    units ||--o{ users : "สังกัด"
    units ||--o{ batches : "เป็นของ"
    users ||--o{ batches : "ส่ง"
    batches ||--|{ items : "มี 1-30"
    items ||--o{ item_attempts : "ส่งไป AI"
    items ||--o{ overrides : "ถูกแก้"
    users ||--o{ overrides : "แก้"

    units {
        text id PK "U1 หรือ U2"
        text name "เขตเหนือ หรือ เขตใต้"
    }
    users {
        int id PK
        text username UK
        text password_hash "bcrypt"
        text role "staff reviewer admin"
        text unit_id FK "null สำหรับ reviewer admin"
    }
    batches {
        int id PK
        int user_id FK
        text unit_id FK
        bool urgent
        int item_count
        timestamptz received_at
    }
    items {
        bigint id PK
        int batch_id FK
        text unit_id FK
        bool urgent
        text filename "ค่า data-item"
        text file_path
        int size_bytes
        timestamptz received_at
        text status "QUEUED PROCESSING OK WARN ALERT INVALID ERROR"
        text original_status "สถานะที่ระบบคิด"
        int seq "data-seq ว่างจนถูกหยิบครั้งแรก"
        int attempts "0-3"
        timestamptz next_attempt_at
        text upstream "X-Upstream ล่าสุด"
        text request_id "X-Request-Id ล่าสุด"
        int cola
        int fanta
        int sprite
        jsonb raw "boxes conf_threshold imgsz"
        text error
        timestamptz finished_at
    }
    item_attempts {
        bigint id PK
        bigint item_id FK
        int attempt_no "1-3"
        text upstream
        text request_id
        int http_status "0 เมื่อ timeout"
        int latency_ms
        text error
        timestamptz at
    }
    overrides {
        bigint id PK
        bigint item_id FK
        int user_id FK
        text old_status
        text new_status
        text reason "10 ตัวอักษรขึ้นไป"
        timestamptz created_at
    }
    dispatcher_state {
        int id PK "แถวเดียว id 1"
        bool paused
        int consecutive_urgent "ด่วนติดกันล่าสุด"
        int next_seq
    }
    upstream_stats {
        text upstream PK "ค่าเดียวกับ X-Upstream"
        int count "คำตอบสำเร็จตั้งแต่ reset"
        bool last_ok
        timestamptz last_ok_at
        timestamptz last_fail_at
    }
```

ดัชนีหลัก: `items (status, urgent, received_at, id)` สำหรับการหยิบงาน · `items (unit_id, received_at DESC)` สำหรับ `/results` · `items ((received_at AT TIME ZONE 'Asia/Bangkok')::date, unit_id)` สำหรับรายงาน

## 3. Sequence (Mermaid 3/4)

```mermaid
sequenceDiagram
    actor S as ผู้ส่งงาน staff1
    participant W as web :3430
    participant DB as PostgreSQL Outbox
    participant D as Dispatcher
    participant N as NGINX :8080
    participant U as upstream GPU0 หรือ GPU1
    S->>W: POST /api/submit ภาพ 1-30 ไฟล์ + urgent
    W->>W: ตรวจ G1 G2 G3
    W->>DB: BEGIN · advisory lock · นับ P (G6)
    alt ผิด G1-G3 หรือ P + n เกิน 200
        W-->>S: 400 หรือ 429 + Retry-After · submit-error · ไม่บันทึก
    else ผ่าน
        W->>DB: INSERT batch + items สถานะ QUEUED · COMMIT
        W-->>S: 201 รับแล้ว
    end
    loop จนคิวว่าง (4 workers)
        D->>DB: claim ตาม G4 · ตั้ง seq · PROCESSING · attempts + 1
        D->>N: POST /v1/detect · Bearer key · X-Attempt
        N->>U: least_conn (ล้มเหลวด้วย error หรือ timeout ส่งต่ออีก upstream)
        U-->>N: boxes · conf_threshold · imgsz
        N-->>D: 200 + X-Upstream + X-Request-Id
        alt HTTP 200
            D->>DB: บันทึก raw · นับกรอบที่ conf ถึง conf_threshold · คิด R1-R4 + G7 · สถานะสุดท้าย
        else ไม่ใช่ 200 หรือเกิน 60 วินาที
            D->>DB: attempts < 3 → QUEUED อีกครั้ง · attempts = 3 → ERROR
        end
    end
    S->>W: เปิด /results (poll ทุก 2 วินาที)
    W->>DB: SELECT ตามสิทธิ์ G12
    W-->>S: result-row พร้อม data-status data-seq data-attempts
```

## 4. State ของรายการ (Mermaid 4/4)

```mermaid
stateDiagram-v2
    [*] --> QUEUED: ชุดผ่าน G1 G2 G3 G6
    QUEUED --> PROCESSING: Dispatcher หยิบตาม G4 (attempts + 1)
    PROCESSING --> QUEUED: ไม่สำเร็จ และ attempts น้อยกว่า 3
    PROCESSING --> ERROR: ไม่สำเร็จครบ 3 ครั้ง
    PROCESSING --> INVALID: R4 (T = 0 หรือ T เกิน 45)
    PROCESSING --> ALERT: R1 T ต่ำกว่า 10 หรือ R2 N = 0
    PROCESSING --> WARN: R1 10-19 หรือ R3 N = 1-2
    PROCESSING --> OK: ไม่เข้ากติกาใด
    OK --> Overridden: ผู้ตรวจทานแก้ผล (G8)
    WARN --> Overridden: ผู้ตรวจทานแก้ผล (G8)
    ALERT --> Overridden: ผู้ตรวจทานแก้ผล (G8)
    INVALID --> Overridden: ผู้ตรวจทานแก้ผล (G8)
    ERROR --> Overridden: ผู้ตรวจทานแก้ผล (G8)
    Overridden --> Overridden: แก้ซ้ำ
    OK --> [*]
    WARN --> [*]
    ALERT --> [*]
    INVALID --> [*]
    ERROR --> [*]
    Overridden --> [*]
```

`Overridden` ไม่ใช่ค่าใหม่ของ `status`: `status` เปลี่ยนเป็นค่าที่ผู้ตรวจทานเลือก (`OK` · `WARN` · `ALERT` · `INVALID`) ส่วน `original_status` คงค่าที่ระบบคิด และประวัติอยู่ใน `overrides` · รายการ `ERROR` ส่งใหม่ได้โดยผู้ส่งงานส่งภาพนั้นเป็นชุดใหม่

### ฟังก์ชันคิดสถานะ (โค้ดชุดเดียวทั้ง 2 โหมด · `web/lib/rules.ts`)

```ts
export function evaluate(c: { cola: number; fanta: number; sprite: number }): Status {
  const T = c.cola + c.fanta + c.sprite;
  const N = Math.min(c.cola, c.fanta, c.sprite);
  if (T === 0 || T > 45) return 'INVALID';            // R4 (สำคัญสุดตาม G7)
  if (T < 10 || N === 0) return 'ALERT';              // R1 · R2
  if (T <= 19 || N <= 2) return 'WARN';               // R1 · R3
  return 'OK';
}
```

ลำดับ `return` คือ G7 (`INVALID` > `ALERT` > `WARN` > `OK`) · ค่าคงที่ 45 · 10 · 19 · 2 ประกาศเป็นตัวแปรเดียวที่ `BUG_MODE` แก้ได้ (ดู `BUGS-SECRET.md`)

## 5. API contract ระหว่าง Dispatcher กับ NGINX

ใช้เหมือนกันทั้งโหมดจำลอง (`mock-ai-*`) และโหมด GPU · Dispatcher เรียก `${AI_BASE_URL}` (โหมดจำลอง `http://nginx:8080` · โหมด GPU ที่อยู่ของเครื่องที่เช่า)

### 5.1 Endpoints

| Method · Path | ใช้ทำอะไร | ผ่าน API key |
|---|---|---|
| `POST /v1/detect` | ตรวจจับขวดในภาพ 1 ภาพ (1 คำขอต่อ 1 รายการ) | ต้องมี |
| `GET /health` | upstream พร้อมหรือไม่ · ตอบ `{"status":"ok","gpu":0,"model":"trained"}` | ต้องมี |

### 5.2 Request

```http
POST /v1/detect HTTP/1.1
Authorization: Bearer <AI_API_KEY>
Content-Type: application/json
X-Attempt: 2

{"item_id": "1842", "filename": "a9_f7_s5.jpg", "attempt": 2, "model": "trained",
 "image_b64": "<base64 ของไฟล์ต้นฉบับ ไม่ย่อก่อนส่ง>"}
```

| ช่อง | ชนิด | ความหมาย |
|---|---|---|
| `item_id` | string | รหัสรายการในฐานข้อมูล (ใช้ในล็อกของ upstream เท่านั้น) |
| `filename` | string | ชื่อไฟล์เดิม · mock ใช้ตัดสินคำตอบ · upstream จริงไม่ใช้ |
| `attempt` | int 1–3 | ครั้งที่ส่งของรายการนี้ (ซ้ำกับ header `X-Attempt`) · mock ใช้ทำ `fail2` แบบไม่เก็บสถานะ จึงถูกต้องแม้ครั้งถัดไปไปตก upstream อีกตัว |
| `model` | `trained` \| `baseline` | ค่าเริ่มต้น `trained` · สคริปต์วัดผลใช้ `baseline` ในรอบ Baseline |
| `image_b64` | string | ภาพ ≤ 5 MB เข้ารหัส base64 (≈ 6.7 MB) · NGINX ตั้ง `client_max_body_size 32m` |

### 5.3 Response

`200 OK` + header ที่ NGINX แนบ: `X-Upstream: 127.0.0.1:8201` · `X-Request-Id: 5b1e0c7a9d2f4e6b8a1c3d5e7f901234`

```json
{"model": "trained", "imgsz": 640, "conf_threshold": 0.25, "width": 1920, "height": 1080,
 "boxes": [{"cls": "coca-cola", "conf": 0.9134, "xyxy": [12, 40, 118, 96]},
           {"cls": "sprite", "conf": 0.2210, "xyxy": [300, 210, 420, 330]}],
 "infer_ms": 14}
```

- `boxes` มีทุกกรอบที่ `conf` ≥ 0.10 · `conf` ทศนิยม 4 ตำแหน่ง · `xyxy` เป็นพิกเซลของภาพต้นฉบับ · `cls` เป็นชื่อคลาสดิบ `coca-cola` · `fanta` · `sprite`
- `conf_threshold` เป็นค่าเดียวที่เลือกจาก validation และใช้ตลอด (บันทึกใน `train-config.json`)
- **เว็บคิด `answer` เอง**: นับกรอบที่ `conf` ≥ `conf_threshold` ต่อคลาส (`coca-cola` → `cola`) แล้วเก็บ `raw` ทั้งก้อน · ตัวอย่างข้างบนได้ `{"cola": 1, "fanta": 0, "sprite": 0}`
- ข้อผิดพลาด: `401` key ผิด (NGINX ตอบเอง ไม่ส่งต่อ) · `400` ภาพเปิดไม่ได้ · `500` upstream ผิดพลาด · `502`/`504` NGINX ต่อ upstream ไม่ได้ · ทุกกรณีที่ไม่ใช่ 200 นับเป็นไม่สำเร็จตาม G5

### 5.4 NGINX (ทั้ง 2 โหมด)

```nginx
log_format hw '$request_id|$msec|$upstream_addr|$upstream_response_time|$request_time|$status|$request_method|$uri|hw-29a-9t631h';

upstream gpu_pool {
    least_conn;
    server 127.0.0.1:8101 max_fails=1 fail_timeout=10s;   # กลุ่ม GPU 0 (โหมดจำลอง: mock-ai-0:8101)
    server 127.0.0.1:8201 max_fails=1 fail_timeout=10s;   # กลุ่ม GPU 1 (โหมดจำลอง: mock-ai-1:8201)
    # จำนวน process ต่อ GPU เท่ากันทั้ง 2 ใบ: 8102–8104 และ 8202–8204
}
server {
    listen 8080;
    access_log /root/hw/results/serving/nginx_access.log hw;   # โหมดจำลอง: /var/log/hw/nginx_access.log → hw/app/logs/
    error_log  /root/hw/results/serving/nginx_error.log warn;
    client_max_body_size 32m;
    include /etc/nginx/hw_api_key.conf;        # set $ai_key "<AI_API_KEY>"; ไม่ commit
    location / {
        if ($http_authorization != "Bearer $ai_key") { return 401; }
        proxy_pass http://gpu_pool;
        proxy_next_upstream error timeout non_idempotent;
        proxy_read_timeout 60s;
        proxy_set_header X-Request-Id $request_id;
        add_header X-Request-Id $request_id always;
        add_header X-Upstream   $upstream_addr always;
    }
}
```

`proxy_next_upstream` ไม่รวม `http_500` เพื่อให้ `poison` และ `fail2` กลับมาถึง Dispatcher แล้วถูกนับตาม G5 · ไฟล์ที่ commit แทนค่า key ด้วย `<AI_API_KEY>`

## 6. Outbox และ Dispatcher (G3 · G4 · G5 · G6)

### 6.1 G3 · ชุดด่วน ≤ 5 รายการ
- `POST /api/submit` ตรวจตามลำดับ G1 → G2 → G3 → G6 ก่อนเปิด transaction เขียนข้อมูล · ชุดที่ `urgent=true` และ n > `MAX_URGENT` (5) → `400` + `submit-error` "ชุดด่วนมีได้ไม่เกิน 5 รายการ" · ไม่บันทึกรายการใด
- ทุกรายการของชุดได้ `urgent` เดียวกับชุด → `data-urgent`

### 6.2 G4 · หยิบงานลำดับ 4 : 1 และ `data-seq`
หยิบงานทีละรายการใน transaction เดียว โดยล็อกแถว `dispatcher_state` ให้การหยิบเรียงกันแม้มี 4 worker:

```sql
BEGIN;
SELECT paused, consecutive_urgent, next_seq FROM dispatcher_state WHERE id = 1 FOR UPDATE;
-- paused = true → ROLLBACK แล้วรอ 200 ms
-- normal_waiting = EXISTS (SELECT 1 FROM items WHERE status = 'QUEUED' AND NOT urgent AND seq IS NULL)
-- want_urgent    = NOT (normal_waiting AND consecutive_urgent >= 4)
SELECT * FROM items
 WHERE status = 'QUEUED' AND next_attempt_at <= now()
 ORDER BY (urgent = :want_urgent) DESC, received_at, id
 LIMIT 1 FOR UPDATE SKIP LOCKED;
-- ถ้ารายการยังไม่มี seq: seq = next_seq + 1 · next_seq += 1
--                        consecutive_urgent = urgent ? consecutive_urgent + 1 : 0
UPDATE items SET status = 'PROCESSING', attempts = attempts + 1 WHERE id = :id;
COMMIT;
```

- `data-seq` ตั้งครั้งแรกที่ถูกหยิบเท่านั้น · การหยิบซ้ำตาม G5 ไม่เปลี่ยน `seq` และไม่นับใน `consecutive_urgent`
- `received_at` ของทุกรายการในชุดเท่ากัน จึงใช้ `id` (ลำดับในชุด) ตัดสินลำดับภายในกลุ่ม
- ตรวจกับ V9: ปกติ 10 + ด่วน 5 + 5 → ลำดับ `ด ด ด ด ป ด ด ด ด ป ด ด ป ป …` ด่วนทั้ง 10 ถูกหยิบก่อนปกติรายการที่ 3

### 6.3 G5 · ลองซ้ำไม่เกิน 3 ครั้ง
- ทุกคำขอมี timeout 60 วินาที (`AbortController`) · สำเร็จ = HTTP 200 และ JSON ตรง schema
- ไม่สำเร็จ: บันทึก `item_attempts` · ถ้า `attempts` < 3 → `status = 'QUEUED'` และ `next_attempt_at = now() + 1s` · ถ้า `attempts` = 3 → `status = original_status = 'ERROR'` · ไม่มีครั้งที่ 4
- `attempts` เพิ่มตอนหยิบ จึงไม่เกิน 3 เสมอ · `data-attempts` อ่านจากคอลัมน์นี้
- รายการที่ค้าง `PROCESSING` เกิน 70 วินาที (เช่น Dispatcher ถูกปิดกลางทาง) นับเป็นไม่สำเร็จ 1 ครั้งตามกติกาเดียวกัน
- การลองซ้ำของ NGINX (`proxy_next_upstream`) อยู่ภายในคำขอเดียว ไม่นับเป็นครั้งใหม่

### 6.4 G6 · เพดาน 200 และ HTTP 429

```sql
BEGIN;
SELECT pg_advisory_xact_lock(6);           -- ให้การนับ P กับการ INSERT ไม่แข่งกัน
SELECT count(*) AS p FROM items WHERE NOT urgent AND status IN ('QUEUED', 'PROCESSING');
-- ชุดปกติ: p + n > 200 → ROLLBACK · 429 · Retry-After = max(60, ceil((p + n - 200) / 8) * 60)
INSERT INTO batches … ; INSERT INTO items … ;
COMMIT;
```

- ชุดด่วนข้ามการตรวจนี้ และรายการด่วนไม่ถูกนับใน P
- หน้า `/submit` แสดงข้อความใน `submit-error` เช่น "คิวเต็ม ลองใหม่ใน 60 วินาที" · `telemetry-pending` แสดงค่า P เดียวกัน

### 6.5 `upstream-row` บน `/telemetry`
- ทุกครั้งที่ Dispatcher ได้คำตอบ: อัปเดต `upstream_stats` ของที่อยู่ใน `X-Upstream` (ถ้ามีหลายที่อยู่คั่นด้วยจุลภาค ที่อยู่ก่อนหน้าถือว่าล้มเหลว ที่อยู่สุดท้ายเป็นผลของคำขอ)
- `data-count` = จำนวนคำตอบสำเร็จตั้งแต่ reset
- `data-state` = `down` เมื่อคำขอล่าสุดไป upstream นี้ล้มเหลว **หรือ** ไม่มีคำตอบจาก upstream นี้ใน 30 วินาทีล่าสุดขณะที่ upstream อื่นมี · นอกนั้น `up`
- แถวของ upstream แสดงตั้งแต่มีการติดต่อครั้งแรก

## 7. ข้อกำหนดของเว็บเพื่อการตรวจ (ครบ 5 ส่วน)

### ส่วนที่ 1 · การเปิดระบบ

```bash
cd hw/app
cp .env.example .env
docker compose up -d --build
```

- หลังคำสั่งที่ 3 `GET http://127.0.0.1:3430/api/health` ตอบ 200 `{"status":"ok"}` ภายใน 600 วินาที โดยไม่แก้ไฟล์ใด (container `web` รัน migration และ seed บัญชีเองตอนเริ่ม)
- `.env.example`: `AI_MODE=mock` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `BUG_MODE=0` · `MOCK_DELAY_MS=200` · `STUDENT_TAG=hw-29a-9t631h`
- service ใน `docker-compose.yml`: `web` · `db` · `nginx` · `mock-ai-0` · `mock-ai-1`
- NGINX โหมดจำลองใช้ `least_conn` + Failover และรูปแบบล็อก `hw` เขียนที่ `hw/app/logs/nginx_access.log` (mount ออกนอก container)
- ชุด 30 รายการได้สถานะสุดท้ายครบภายใน 60 วินาที (4 worker × 200 ms → ประมาณ 2 วินาที)

### ส่วนที่ 2 · บัญชีทดสอบ (รหัสผ่าน `Hw-test-pass` เฉพาะโหมดจำลอง)

| ชื่อผู้ใช้ | บทบาท | หน่วยงาน |
|---|---|---|
| `staff1` | ผู้ส่งงาน | `U1` เขตเหนือ |
| `staff2` | ผู้ส่งงาน | `U2` เขตใต้ |
| `reviewer1` | ผู้ตรวจทาน | ทุกหน่วยงาน |
| `admin1` | ผู้ดูแลระบบ | — |

### ส่วนที่ 3 · ตัวประมวลผลจำลองและ API สำหรับทดสอบ

- `mock-ai-0` และ `mock-ai-1` ใช้ API contract ในหัวข้อ 5 · ตรวจ `Authorization` · รอ `MOCK_DELAY_MS` ต่อรายการ
- คำตอบมาจากชื่อไฟล์ (ตัดพาธ · ไม่สนตัวพิมพ์):
  1. มีคำว่า `poison` → HTTP 500 ทุกครั้ง
  2. มีคำว่า `fail2` และ `attempt` ≤ 2 → HTTP 500 · ครั้งที่ 3 ตอบปกติ
  3. ตรง `^a(\d+)_f(\d+)_s(\d+)(_[^.]*)?\.(jpe?g|png)$` → จำนวน `cola` · `fanta` · `sprite` ตามเลข (มีข้อความต่อท้ายได้ เช่น `a9_f7_s5_a.jpg`)
  4. ชื่อแบบอื่น → `a8_f8_s8`
- mock สร้าง `boxes` จำนวนเท่ากับจำนวนที่ได้ ทุกกรอบ `conf` 0.9000 · คืน `conf_threshold` 0.25 · `imgsz` 640 · ขนาดภาพจริง
- API ทดสอบ (เปิดเมื่อ `ENABLE_TEST_API=1` · ต้องมี `X-Test-Key: hw-test-key` ไม่ตรง → 403):

| API | ผล |
|---|---|
| `POST /api/test/reset` | ล้าง `items` · `batches` · `item_attempts` · `overrides` · `upstream_stats` และไฟล์อัปโหลด · คงบัญชี · ตั้ง `dispatcher_state` = `paused false · consecutive_urgent 0 · next_seq 0` |
| `POST /api/test/dispatcher` body `{"paused": true}` หรือ `{"paused": false}` | หยุดหรือเปิดการหยิบงาน |

### ส่วนที่ 4 · หน้าเว็บและ `data-testid`

| หน้า | เส้นทาง | `data-testid` |
|---|---|---|
| เข้าสู่ระบบ | `/login` | `login-username` · `login-password` · `login-submit` · `login-error` |
| ส่งงาน | `/submit` | `submit-files` (`<input type="file" multiple accept="image/jpeg,image/png">`) · `submit-urgent` (checkbox) · `submit-send` · `submit-error` |
| ผล | `/results` | `result-row` 1 แถวต่อรายการ · ปุ่ม `override-open` ในแถว (เฉพาะผู้ตรวจทาน) · แสดง cola · fanta · sprite |
| แก้ผล | กล่องโต้ตอบ | `override-status` (select: OK · WARN · ALERT · INVALID) · `override-reason` · `override-submit` · `override-error` |
| รายงานรายวัน | `/report` | `report-date` (`<input type="date">`) · `report-row` 1 แถวต่อเขต · `report-export-csv` |
| สถานะระบบ | `/telemetry` | `telemetry-pending` · `upstream-row` 1 แถวต่อ upstream |
| ทุกหน้า | ท้ายหน้า | `build-stamp` = `STUDENT_TAG` · `AI_MODE` · commit แบบสั้น · เวลา UTC ของเซิร์ฟเวอร์ · (โหมด GPU) instance id |

| องค์ประกอบ | แอตทริบิวต์ |
|---|---|
| `result-row` | `data-item` (ชื่อไฟล์) · `data-unit` · `data-urgent` (`true`/`false`) · `data-status` · `data-original-status` · `data-seq` (ว่างเมื่อยังไม่ถูกหยิบ) · `data-attempts` (0–3) · `data-upstream` · `data-request-id` |
| `report-row` | `data-unit` · `data-ok-rate` (`66.7` หรือ `NA`) · `data-alert` (`red`/`none`) · `data-total` · `data-n-ok` · `data-n-warn` · `data-n-alert` · `data-n-invalid` · `data-n-error` |
| `upstream-row` | `data-upstream` · `data-state` (`up`/`down`) · `data-count` |

- `/results` ไม่แบ่งหน้า (≥ 300 แถว) ใหม่อยู่บน · poll ทุก 2 วินาที
- `/report` เปิดมาเป็นวันนี้ตาม Asia/Bangkok · `total` = OK + WARN + ALERT + INVALID + ERROR (ไม่นับ `QUEUED` `PROCESSING`) · อัตราคิดด้วยจำนวนเต็ม: `rate10 = floor((2000 × ok + den) / (2 × den))` (ปัดครึ่งขึ้นหน่วย 0.1) · แดงเมื่อ `rate10 < 600`
- คำขอที่ถูกปฏิเสธแสดงใน `submit-error` หรือ `override-error` และไม่บันทึกรายการใด · G6 ตอบ HTTP 429 + `Retry-After` ที่ `POST /api/submit`
- ผู้ไม่มีสิทธิ์: หน้าเว็บ redirect `/login` · API ตอบ 403 (ตรวจทั้ง middleware และทุก route)

### ส่วนที่ 5 · สิ่งที่ชุดทดสอบของผู้สอนตรวจ (หมวด V)

| รหัส | สิ่งที่ตรวจ | กลไกที่รองรับ |
|---|---|---|
| V1 | health · ล็อกอิน 4 บัญชี · รหัสผิด · รายการปกติได้ `OK` | seed ตอนเริ่ม · `cooler.jpg` → `a8_f8_s8` → `OK` |
| V2–V5 | ค่าขอบ R1–R4 ตามตารางโจทย์ | `evaluate()` ใน `web/lib/rules.ts` |
| V6 | G7 | ลำดับ `return` ใน `evaluate()` |
| V7 | G1 30/31 · G2 5,242,880 / 5,242,881 ไบต์ | ตรวจใน `POST /api/submit` ก่อน transaction |
| V8 | G3 5/6 · `data-urgent` | `MAX_URGENT` |
| V9 | G4 | claim transaction หัวข้อ 6.2 + `POST /api/test/dispatcher` |
| V10 | G5 `fail2` → ผลปกติ attempts 3 · `poison` → `ERROR` attempts 3 | `attempt` ใน body · หัวข้อ 6.3 |
| V11 | G6 200 รับ · 201 → 429 + `Retry-After: 60` · ด่วนยังรับ | หัวข้อ 6.4 |
| V12 | G8 สิทธิ์ · 9/10/11 ตัวอักษร · สถานะเดิมยังอยู่ | `[...reason.trim()].length >= 10` · `original_status` |
| V13 | G9 · G10 · G11 | `rate10` จำนวนเต็ม · `/api/report/csv` |
| V14 | G12 | `lib/access.ts` |
| V15 | 30 รายการ → 2 upstream `data-count` > 0 · ล็อกมี 2 ที่อยู่ | `least_conn` + `upstream_stats` |
| V16 | หยุด `mock-ai-1` → 20 รายการไม่มี `ERROR` | `proxy_next_upstream error timeout` + `max_fails=1 fail_timeout=10s` |
| V17 | `BUG_MODE=1` ผิด ≥ 3 กติกา | ตาม `BUGS-SECRET.md` |

## 8. โครงโค้ดเป้าหมายใต้ `hw/app/`

```text
hw/app/
├── docker-compose.yml      web (:3430) · db · nginx (:8080 ภายใน) · mock-ai-0 · mock-ai-1
├── .env.example            AI_MODE=mock · STUDENT_TAG=hw-29a-9t631h · TEST_KEY=hw-test-key · BUG_MODE=0
├── logs/                   nginx_access.log · nginx_error.log (โหมดจำลอง)
├── nginx/                  nginx.conf.template (โหมดจำลอง · key จาก env)
├── mock-ai/                server.js
├── web/                    Next.js + Dispatcher
│   ├── db/                 schema.sql · seed.ts
│   ├── lib/                rules.ts (กติกา + BUG_MODE) · report.ts · access.ts · auth.ts · db.ts
│   ├── dispatcher/         index.ts (G4 · G5 · upstream_stats)
│   └── app/                /login · /submit · /results · /report · /telemetry · /api/*
├── dashboard/              Live Training Dashboard 1280×720 + สคริปต์จับภาพทุก 20 วินาที
└── ai/
    ├── train/              prepare_data.py · train.py (เพดาน 60 นาที · บันทึก baseline.pt ที่ epoch 3) · eval_val.py
    ├── serve/              server.py (FastAPI micro-batch) · start_c1.sh · start_c2.sh · start_c3.sh · nginx*.conf
    ├── eval/               eval_hidden.py (ORDER · 4 คำขอพร้อมกัน · baseline แล้ว trained)
    └── loadgen/            loadgen.py · failover.py · summarize.py
```
