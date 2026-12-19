# PROMPTS · cwn-id29-track-a (ข้อ 10 CoolerCheck)

พรอมต์ที่ใช้จริงทุกขั้น เรียงตามเวลา · คำตอบของ AI แต่ละขั้นอยู่ใน `results/answers/`

## A1–A4 · Requirement และ Design (2026-12-18)

**เครื่องมือ:** Claude Code (Claude Opus 5.5) บนเครื่องเรา · **คำตอบ:** [results/answers/A-requirement-design.md](results/answers/A-requirement-design.md)

```text
เริ่มร่างเอกสารระยะ A แทร็ก A เลย
```

บริบทที่ส่งให้ AI ก่อนพรอมต์นี้: README โจทย์กลาง (ระยะ A · กติกากลาง G1–G12 · ข้อกำหนดของเว็บเพื่อการตรวจ · เกณฑ์คะแนน A1–A4) และ `problems/10_coolercheck.md` ทั้งไฟล์ · เลขผู้สอบ 29 · ป้ายเครื่อง `hw-29a-9t631h` · ใช้รูปแบบเดียวกับข้อตัวอย่าง `example/A_sitefleet/docs/`

ผลที่ได้: `docs/USER-STORIES.md` · `docs/REQUIREMENTS.md` · `docs/DESIGN.md` · `docs/TEST-DATA.md` · `docs/BUGS-SECRET.md`

## B1–B3 · Planning และ Build (2026-12-18 ถึง 2026-12-19)

**เครื่องมือ:** Claude Code (Claude Opus 5.5) บนเครื่องเราเป็นผู้วางแผนและสั่งงาน · ทีมใน container `multi-account`: yolo1 · yolo2 (Claude) · cyolo1 (Codex) ผ่านสกิล `dag-planner` และ `agent-team` · **คำตอบ:** [results/answers/B-planning-build.md](results/answers/B-planning-build.md)

พรอมต์ของผู้สอบที่สั่งงานระยะนี้ (ตามลำดับเวลา)

```text
ทำต่อเลย
แบ่งให้ cyolo1 ทำเยอะๆหน่อย
มันสามารถ run พร้อมกันได้ไหม
using yolo2 his cut-off near 90%
go a head
ok stop tasks see you torrmorrow
ok continue tasks
```

คำสั่งที่ Claude Code รันจริงใน container (ค่า `goal` และ prompt ของทุกบล็อกอยู่ใน [plan/blocks.json](plan/blocks.json) และ [agent-team/state.json](agent-team/state.json))

```bash
S=/root/ai-accounts/.Claude/shared/skills/dag-planner/scripts/dagplan.py
T=/root/ai-accounts/.Claude/shared/skills/agent-team/scripts/team.py
python3 $S dag  coolercheck --blocks blocks.json
python3 $S plan coolercheck --accounts yolo1,yolo2,cyolo1
python3 $S plan coolercheck-whatif --blocks /workspace/plans/coolercheck/blocks.json --accounts <ดู plan/whatif/PLAN.md>
python3 $S export coolercheck && python3 $S run coolercheck --detach        # run_id coolercheck-20261218-235125
python3 $T run --resume coolercheck-20261218-235125 --set <บล็อก>.max_rounds=4 --set <บล็อก>.prompt=<prompt ที่แก้บรรทัดสิทธิ์เขียนไฟล์> ...
python3 $T run --resume coolercheck-20261218-235125 --workers yolo1,yolo2 --threshold 90 --set <บล็อก>.account=yolo ...   # ช่วง cyolo1 โควตาหมด
python3 $T run --resume coolercheck-20261218-235125 --workers yolo1,cyolo1,yolo2 --threshold 90 ...                       # 19 ธ.ค. 08:01
python3 $S report coolercheck
```

ผลที่ได้: `plan/` (blocks · PLAN · dag · gantt-plan · whatif · REPORT · gantt-actual · compare) · `agent-team/` (board · state · ledger) · `app/` (โค้ดทั้งระบบ + `TEST.md`)
