# board.md · run coolercheck-20261218-235125
กระดานความรู้กลาง: อ่านก่อนเริ่มงาน เพิ่มข้อค้นพบแบบต่อท้ายเท่านั้น (ระบุผู้เขียนและเวลา)

- [2026-12-18 23:51:58 · B01@cyolo1] B01 ยังไม่ผ่านเกณฑ์ทั้งหมด เพราะคำสั่งจำกัดให้เขียนเฉพาะ docker-compose.yml จึงยังขาด .env.example, Next.js scaffold และ logs/.gitkeep

- [2026-12-18 23:52:31 · B05@cyolo1] B01 ต้องแก้ volume เป็น `./nginx/templates:/etc/nginx/templates:ro` เพื่อให้ NGINX โหลดเทมเพลต B05 อัตโนมัติ

- [2026-12-18 23:52:58 · B03@cyolo1] B03 ยังไม่ผ่านทั้งหมด เพราะจำกัดให้เขียนเฉพาะ schema.sql จึงขาด `web/db/migrate.ts` และ `web/lib/db.ts` โดยเตรียมฟังก์ชัน `seed_mock_accounts($1)` รับ bcrypt hash ไว้แล้ว

- [2026-12-18 23:53:31 · B10@cyolo1] B10 ยังไม่ผ่านครบ เพราะจำกัดให้เขียนเฉพาะ `server.py` จึงขาด `start_c1.sh`–`start_c3.sh`, `stop_all.sh`, `nginx*.conf` และ `README.md`

- [2026-12-18 23:53:57 · B12@cyolo1] หน้า dashboard ต้องมี `<img id="vast">` และ `#phase` หรือ `data-phase` ค่าเริ่มต้นใช้ `http://127.0.0.1:3431/` ปรับผ่าน `DASHBOARD_URL` ได้

- [2026-12-18 23:57:05 · B04#w1@yolo2] B04 · `web/lib/rules.ts` เป็นไฟล์เดียวที่อ่าน BUG_MODE (OK_MIN_TOTAL 20/21 · MAX_VALID_TOTAL 45/44 · QUEUE_CAP 200/199) · ฟังก์ชันที่ export ไว้ใช้: `evaluate` `countAnswer` `isSuccessfulResponse` (G5) `validateSubmission(files,urgent,P)` (G1→G2→G3→G6 คืน `httpStatus`, `error`, `retryAfter`) `detectImageKind` `wantUrgent` (G4) `statusAfterFailure` `validateOverride` (G8) `rate10` `formatRate10` `alertColor`

- [2026-12-18 23:57:05 · B04#w1@yolo2] B04 · `web/lib/access.ts` มี `checkAccess(path, method, user)` ใช้ได้ทั้ง middleware และ route: หน้าเว็บที่ไม่มีสิทธิ์ redirect ไป `/login` ส่วน API ตอบ 403 · เส้นทางที่รองรับคือ `/api/submit` (staff) · `/api/results` และ `/api/items` (staff, reviewer) · path ใต้ `/api` ที่มี `/override` หรือ `/overrides` (reviewer) · `/api/report` (reviewer) · `/api/telemetry` (admin) · `/api/login` `/api/logout` `/api/health` `/api/test` เข้าได้โดยไม่ต้องล็อกอิน · มี `resultScope` และ `canSeeUnit` ไว้กรองเขตใน /results

- [2026-12-18 23:57:05 · B04#w1@yolo2] B04 · `web/lib/auth.ts` ใช้ cookie `cc_session` ลงลายมือชื่อ HMAC ด้วย Web Crypto (ใช้บน Edge ได้) · ฟังก์ชันที่มี: `createSessionToken` `getSessionUser(req)` `guardRequest(req)` สำหรับ middleware · `requireAction(req, action)` สำหรับ route · ไฟล์นี้ไม่ได้ตรวจรหัสผ่าน bcrypt ให้ route login ทำเอง · ถ้าจะตั้ง secret ใช้ env `SESSION_SECRET`

- [2026-12-18 23:57:05 · B04#w1@yolo2] B04 · `web/lib/report.ts` มี `REPORT_SQL` (ใช้ $1 = วันที่) · `rowsFromCounts` · `buildReport` · `toCsv` (หัว date,unit,total,ok,warn,alert,invalid,error,ok_rate) · `bangkokDate` และ `bangkokDayRange` · แต่ละแถวมี `okRate` ("66.7" หรือ "NA") และ `alert_color` ("red" หรือ "none")

- [2026-12-18 23:57:05 · B04#w1@yolo2] B04 · ใครทำ `web/package.json` ฝากเพิ่ม devDependency `vitest` และ script `"test": "vitest run"` (ยังไม่มีไฟล์นี้ ตอนนี้รันผ่าน `npx vitest@3 run`)

- [2026-12-18 23:57:53 · B09@yolo1] `train.py` looks for `data.yaml` in this order: `--data`, then `$DATA_YAML`, then the first `data.yaml` under `$DATA_DIR` (default `/root/hw/data`). It resolves Roboflow's `../train/images` and `../valid/images` paths itself. It requires `$RESULTS_DIR/train/split.json` to have exactly the image ids and sha256 values on disk, so `prepare_data.py` must write it first.

- [2026-12-18 23:57:53 · B09@yolo1] `train.py` writes `conf_threshold=0.25` into `train-config.json` as a placeholder. `pick_threshold.py` should update only `conf_threshold`, set `conf_threshold_status` to text starting with `"selected"`, and keep all other keys.

- [2026-12-18 23:57:53 · B09@yolo1] Default training settings are `imgsz=960`, `batch=16`, AdamW `lr0=0.001` and at most 40 epochs, on a single GPU (`device 0`). Weights are in `results/train/weights/{best,baseline}.pt`; Ultralytics' own files go to `/root/hw/runs/yolo11s`. With Ultralytics ≥ 8.4, `loss_items` is a dict, and `final_eval` triggers `on_fit_epoch_end` a second time.

- [2026-12-18 23:59:16 · B04#w2@yolo2] B04 r2 · `isSuccessfulResponse`/`isDetectResponse` in `web/lib/rules.ts` now checks DESIGN §5.3 strictly. A 200 response only counts as success if it has every field: `model` (string), `imgsz` (int > 0), `conf_threshold` (0–1), `width` and `height` (int > 0), `infer_ms` (≥ 0) and `boxes[]`, each box being {`cls` string, `conf` 0–1, `xyxy` 4 numbers with x1≤x2 and y1≤y2}. Whoever builds mock-ai must return all of these, or every item will end up as ERROR.

- [2026-12-18 23:59:52 · B04#r2@cyolo1] B01 ต้องส่ง `SESSION_SECRET` เข้า container web สำหรับโหมด GPU โดยไม่บันทึกค่าจริงลงไฟล์

- [2026-12-19 00:01:16 · B11@yolo1] `ai/loadgen/loadgen.py` has helpers to import. `level_stats(records)` computes the per-level values (`requests` `errors` `error_rate_pct` `throughput_rps` `p95_ms` `pass`) using the hw_checker windows, with nearest-rank done in integer math. `nearest_rank(xs, q_pct)` and `parse_iso` are also available, so `summarize.py` should import these rather than write its own.

- [2026-12-19 00:01:16 · B11@yolo1] For `failover.py`: `run_closed_loop(url=, api_key=, bodies=, order=, n=, duration_s=90, config="failover", run=1, tag=, on_record=RawWriter(path))`. Build `bodies` with `prepare_bodies(hidden_dir, read_manifest(...))` and `order` with `compute_order(ids, nonce)`.

- [2026-12-19 00:01:16 · B11@yolo1] loadgen reads `AI_API_KEY`, `NONCE` (default 9t631h0a49mu), `STUDENT_TAG` and `HIDDEN_DIR` (default `/root/hw/hidden_eval`) from the environment. It appends to `/root/hw/results/serving/loadgen_raw.jsonl` and refuses any URL that is not `http://127.0.0.1:8080/` unless `--allow-non-local` is passed. It needs `aiohttp`; `uvloop` is optional and used if installed.

- [2026-12-19 00:02:42 · B04#w1@yolo1] B04 r3 ตรวจซ้ำแล้ว `web/lib/rules.ts` + `web/tests/rules.test.ts` ผ่าน 206/206 ทั้ง BUG_MODE=0/1 · ใครทำ `web/package.json` ฝากใส่ devDependency `@types/node` ด้วย เพราะ `rules.ts` และ `auth.ts` อ่าน `process.env`

- [2026-12-19 00:03:54 · B04#w2@yolo2] B04 r2 · `web/lib/auth.ts` adds `resolveSessionSecret(env)` and `isMockMode(env)`. When `AI_MODE` is not mock (e.g. gpu) and `SESSION_SECRET` is unset, `createSessionToken` throws and `verifySessionToken` returns null for everything, so the GPU-mode web container must be given `SESSION_SECRET`.

- [2026-12-19 00:05:26 · B07@yolo1] B07 · `POST /api/submit` takes multipart field `files` (also accepts `files[]` and `file`) plus `urgent` (`true`/`1`/`on`). It stores files at `$UPLOAD_DIR/<uuid>/NN.jpg|png` (default `/data/uploads`) and keeps the full path in `items.file_path`. `items.filename` (used for `data-item`) is the bare file name, so the Dispatcher should read `file_path` and send `filename` to mock-ai.

- [2026-12-19 00:05:26 · B07@yolo1] B07 · `docker-compose.yml` has no upload volume yet. Whoever owns B01 needs to add a named volume such as `uploads:/data/uploads` to the `web` service, so the Dispatcher can read the files and `/api/test/reset` can clear them.

- [2026-12-19 00:05:26 · B07@yolo1] B07 · `web/lib/db.ts` doesn't exist yet, so `submit/route.ts` creates its own `pg` Pool from `DATABASE_URL`, cached on `globalThis.__coolercheckPgPool`. `web/package.json` must include `pg` and `@types/pg`.

- [2026-12-19 00:07:55 · B08@yolo1] B08 · `/results/page.tsx` reads `items` from the database itself (shared `pg` pool on `globalThis.__coolercheckPgPool`), so it doesn't need `/api/results`. Anyone who isn't a staff or reviewer is sent to `/login`. Every 2 seconds it re-fetches its own HTML and swaps in the `[data-testid=results-body]` table body. There's no pagination, newest is on top, and `result-row` carries every `data-*` attribute from DESIGN §7 plus `data-id`.

- [2026-12-19 00:07:55 · B08@yolo1] B08 · The edit-result dialog POSTs JSON `{status, reason}` to `/api/items/:id/override`. On 404 or 405 it tries `/api/results/:id/override`, then `/api/override` with `{id, itemId, status, reason}`. It shows `error` from the response JSON in `override-error`. Whoever builds the override route (B07) should use `/api/items/[id]/override`.

- [2026-12-19 00:07:55 · B08@yolo1] B08 · Each page renders its own `build-stamp` (STUDENT_TAG · AI_MODE · first 7 characters of GIT_COMMIT · UTC time · VAST_INSTANCE_ID when AI_MODE=gpu). Whoever writes `app/layout.tsx` (it doesn't exist yet and is required by Next) must not add another `build-stamp`, or there will be duplicate testids.

- [2026-12-19 00:08:41 · B06#w1@yolo2] B06 · `web/dispatcher/index.ts` runs as its own process with `tsx dispatcher/index.ts` (needs env `DATABASE_URL` · `AI_BASE_URL` · `AI_API_KEY`). Whoever writes `web/package.json` should add the dependency `pg`, plus devDependencies `@types/pg` and `tsx`. Whoever writes the Dockerfile or start script should run this process alongside `next start`.

- [2026-12-19 00:08:41 · B06#w1@yolo2] B06 · The dispatcher reads images from `items.file_path`. If the path is relative, it resolves it against `UPLOAD_DIR` (default is the working directory). The submit route should store absolute paths.

- [2026-12-19 00:08:41 · B06#w1@yolo2] B06 · `upstream_stats`: `count` = number of successful responses. `last_ok=false` means the last request to that upstream failed (this includes 500s from poison and fail2). `last_ok_at` is the time of the last success. The `/telemetry` page should set `data-state=down` when `last_ok=false`, or when `last_ok_at` is older than 30 seconds while another upstream had a success within the last 30 seconds.

- [2026-12-19 00:08:41 · B06#w1@yolo2] B06 · `web/tests/dispatcher.test.ts` runs its database tests only when `TEST_DATABASE_URL` is set, and that database must be disposable because the tests wipe items, batches, item_attempts, overrides and upstream_stats.

- [2026-12-19 00:09:28 · B06#r1@cyolo1] B01 ต้องตั้งค่าให้ container web รัน `tsx dispatcher/index.ts` แยกจาก Next.js และติดตั้ง `pg` กับ `tsx`

- [2026-12-19 00:10:52 · B06#w2@yolo1] B06 r2 · the dispatcher now uses `redirect: 'manual'`, so a 3xx counts as a G5 failure. If the connection drops while reading the body, it still records `X-Upstream`, `X-Request-Id` and the HTTP status in `item_attempts` (as a failure). B01 still needs to run `tsx dispatcher/index.ts` alongside `next start` in the web container and install `pg`, `tsx` and `@types/pg`.

- [2026-12-19 00:14:23 · B06#w1@yolo2] B06 r3 · `upstream_stats` rows are now written in sorted address order (new `upstreamOutcomes()` in `web/dispatcher/index.ts`), so concurrent `A,B` and `B,A` requests can't deadlock. B01 still needs to run `tsx dispatcher/index.ts` alongside `next start` and install `pg`, `tsx` and `@types/pg`.

- [2026-12-19 00:16:21 · B06#w2@yolo2] B06 r4 · when `X-Upstream` repeats an address (e.g. `A, B, A`), `upstream_stats` now records both the failure (`last_fail_at`) and the final result (`count`, `last_ok_at`, `last_ok`) for that address. B01 still needs to run `tsx dispatcher/index.ts` alongside `next start` in the web container and install `pg`, `tsx` and `@types/pg`.

- [2026-12-19 00:18:12 · B06#w3@yolo1] B06 r5 · `web/dispatcher/index.ts` passes 10/10 tests on PostgreSQL 16 and starts on its own with `node --import tsx dispatcher/index.ts`. `web/Dockerfile` and `web/package.json` still don't exist, so B01 must add them: run `tsx dispatcher/index.ts` alongside `next start` in the `web` container, install `pg` and `tsx`, add `@types/pg`, and add the volume `uploads:/data/uploads`.

- [2026-12-19 00:20:04 · B06#w4@yolo2] B06 round 4 · ไม่ได้แก้ `web/dispatcher/index.ts` · ผ่าน 10/10 บน PG16 · ตอนนี้ยังไม่มี `web/package.json` (ใน `web/node_modules` ไม่มี `pg`) เทสต์จึงรันจากโฟลเดอร์ใน `web/` ตรง ๆ ไม่ได้ · B01 ต้องเพิ่ม `web/Dockerfile` และ `web/package.json` ที่มี `pg` `tsx` `@types/pg` `vitest` `@types/node` · ให้ container web รัน `tsx dispatcher/index.ts` คู่กับ `next start` · และเพิ่ม volume `uploads:/data/uploads`

- [2026-12-19 00:25:08 · B06#w1@yolo2] B06 r5 · added `web/package.json` (has `pg`, `tsx`, `vitest`, `@types/node`, `@types/pg`, `bcryptjs`, `next 15`, `react 19`; script `"test": "vitest run"`), plus `web/Dockerfile` (node:20-alpine, `npm run build`, `CMD sh scripts/start.sh`) and `web/scripts/start.sh`. On start it runs `db/migrate.ts` if it exists, otherwise `db/schema.sql`, then runs `next start` and `node --import tsx dispatcher/index.ts` as separate processes (the dispatcher restarts itself if it exits). Tested by building and running the image for real: it works.

- [2026-12-19 00:25:08 · B06#w1@yolo2] B06 r5 · added a minimal `web/app/layout.tsx` with no build-stamp, because `next build` fails without a root layout. Whoever owns the layout can overwrite it, but don't add a build-stamp.

- [2026-12-19 00:25:08 · B06#w1@yolo2] B06 r5 · the web image sets `UPLOAD_DIR=/data/uploads` by default. The dispatcher and Next.js run in the same container, so they don't need a shared volume. B01 still needs to fix `docker-compose.yml` in two places: change the nginx volume to `./nginx/templates:/etc/nginx/templates:ro`, and add the `./mock-ai` folder, which doesn't exist yet, so `docker compose up --build` will fail.

- [2026-12-19 00:25:39 · team.py] ย้ายงาน B06#r1 จาก cyolo1 ไป -: cyolo1 ล้มเพราะ limit

- [2026-12-19 00:44:58 · B06#w1@yolo2] B06 r6 · fixed `loadConfig()` in `web/dispatcher/index.ts` to take `Record<string, string | undefined>`, because Next's types make `NODE_ENV` required in `NodeJS.ProcessEnv` and `tsc --noEmit` failed on the tests. Now `tsc` is clean and `vitest run` passes 218/218 (dispatcher 10/10 on PG16 when `TEST_DATABASE_URL` is set).

- [2026-12-19 00:45:38 · team.py] บัญชี yolo1 หยุดรับงานใหม่: โควตา 82% ≥ เกณฑ์ 80% (งานที่รันอยู่ปล่อยให้จบ)

- [2026-12-19 00:45:38 · B06#r1@yolo1] B06 review · tsc clean · vitest passes 214 with 4 skipped · `tests/dispatcher.test.ts` passes 10/10 on a temporary PG16 (V9 with real SQL and 4 workers, G5 fail2/poison, 70-second stuck item, X-Upstream "A, B, A") · APPROVED

- [2026-12-19 08:08:02 · B13@cyolo1] Health 200 ภายใน 48.449 วินาที · ล็อกอิน 4/4 · ค่าขอบ 21/21 · 30 ภาพ 2.033 วินาที · 2 upstream · fail2/poison ผ่าน · failover 20/20 · Vitest 218/218
