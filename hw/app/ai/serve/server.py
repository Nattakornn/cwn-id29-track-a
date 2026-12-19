"""CoolerCheck GPU upstream. Run one worker per loopback port behind NGINX.

Example: CUDA_VISIBLE_DEVICES=1 PORT=8201 python server.py
NGINX verifies the Bearer token and supplies X-Upstream and X-Request-Id.
"""

import asyncio
import base64
import binascii
import json
import logging
import math
import os
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

LOG = logging.getLogger("uvicorn.error")
MAX_BYTES = 5 * 1024 * 1024
MAX_BATCH = int(os.getenv("MAX_BATCH", "32"))
MAX_WAIT_MS = float(os.getenv("MAX_WAIT_MS", "5"))
if MAX_BATCH < 1 or not math.isfinite(MAX_WAIT_MS) or MAX_WAIT_MS < 0:
    raise ValueError("MAX_BATCH must be positive and MAX_WAIT_MS finite and nonnegative")

TRAIN_DIR = Path(os.getenv("HW_ROOT", "/root/hw")) / "results" / "train"
TRAIN_CONFIG = Path(os.getenv("TRAIN_CONFIG", TRAIN_DIR / "train-config.json"))
WEIGHTS_DIR = Path(os.getenv("WEIGHTS_DIR", TRAIN_CONFIG.parent / "weights"))
CHECKPOINTS = {"trained": "best.pt", "baseline": "baseline.pt"}
CLASSES = {"coca-cola", "fanta", "sprite"}
MIN_CONF = 0.10

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true",
                        help="Show worker settings without importing ML packages or opening a port")
    if parser.parse_args().dry_run:
        print(f"CUDA_VISIBLE_DEVICES={os.getenv('CUDA_VISIBLE_DEVICES', '0')} "
              f"PORT={int(os.getenv('PORT', '8101'))} workers=1 "
              f"MAX_BATCH={MAX_BATCH} MAX_WAIT_MS={MAX_WAIT_MS:g} "
              f"TRAIN_CONFIG={TRAIN_CONFIG} WEIGHTS_DIR={WEIGHTS_DIR}")
        raise SystemExit(0)

# Keep CLI inspection available on a CPU host before dependency installation.
import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, StrictStr, conint


class DetectionRequest(BaseModel):
    item_id: StrictStr
    filename: StrictStr
    attempt: conint(strict=True, ge=1, le=3)
    model: Literal["trained", "baseline"] = "trained"
    image_b64: StrictStr


def decode_image(encoded: str) -> np.ndarray:
    if len(encoded) > 4 * ((MAX_BYTES + 2) // 3):
        raise HTTPException(400, "Image exceeds 5 MB")
    try:
        data = base64.b64decode(encoded, validate=True)
        if len(data) > MAX_BYTES or not data.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")):
            raise ValueError
        image = cv2.imdecode(
            np.frombuffer(data, dtype=np.uint8),
            cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION,
        )
        if image is None:
            raise ValueError
        return image
    except (ValueError, binascii.Error, cv2.error) as exc:
        raise HTTPException(400, "Invalid JPEG or PNG image") from exc


def load_models():
    # Never let a missing local checkpoint trigger a model download.
    os.environ["YOLO_OFFLINE"] = "true"
    paths = {key: WEIGHTS_DIR / name for key, name in CHECKPOINTS.items()}
    for path in paths.values():
        if not path.is_file():
            raise FileNotFoundError(path)
    import torch
    from ultralytics import YOLO

    if not torch.cuda.is_available():
        raise RuntimeError("A visible CUDA GPU is required")
    torch.set_num_threads(1)
    models = {}
    for key, path in paths.items():
        model = YOLO(str(path), task="detect")
        if set(model.names.values()) != CLASSES:
            raise ValueError(f"Unexpected class names in {path}: {model.names}")
        # CUDA_VISIBLE_DEVICES maps the selected physical GPU to local index 0.
        models[key] = model.to("cuda:0")
    return models


def predict(model, images, imgsz):
    start = time.perf_counter()
    # Ultralytics uses a strict > cutoff. Include exactly 0.10, then filter
    # before rounding. Results.boxes.xyxy already uses original image pixels.
    results = model.predict(
        source=images, device=0, imgsz=imgsz, conf=MIN_CONF - 1e-7,
        max_det=3000, verbose=False, save=False,
    )
    outputs = []
    for result in results:
        boxes = []
        for x1, y1, x2, y2, conf, cls in result.boxes.data.cpu().tolist():
            if conf >= MIN_CONF:
                boxes.append({
                    "cls": result.names[int(cls)],
                    "conf": round(conf, 4),
                    "xyxy": [round(v) for v in (x1, y1, x2, y2)],
                })
        outputs.append(boxes)
    if len(outputs) != len(images):
        raise RuntimeError("Prediction count does not match batch size")
    return outputs, round((time.perf_counter() - start) * 1000)


async def batch_worker(queue, model, imgsz, executor):
    """Collect requests for one model. Both queues share one CUDA thread."""
    loop = asyncio.get_running_loop()
    while True:
        first = await queue.get()
        batch = [first]
        deadline = first[0] + MAX_WAIT_MS / 1000
        while len(batch) < MAX_BATCH:
            try:
                batch.append(queue.get_nowait())
            except asyncio.QueueEmpty:
                remaining = deadline - loop.time()
                if remaining <= 0:
                    break
                try:
                    batch.append(await asyncio.wait_for(queue.get(), remaining))
                except asyncio.TimeoutError:
                    break
        images = [image for _, image, _ in batch]
        try:
            outputs, elapsed = await loop.run_in_executor(executor, predict, model, images, imgsz)
        except Exception:
            LOG.exception("Inference failed for %d images", len(images))
            for _, _, future in batch:
                if not future.done():
                    future.set_exception(HTTPException(500, "Inference failed"))
        else:
            for (_, _, future), boxes in zip(batch, outputs):
                if not future.done():
                    future.set_result((boxes, elapsed))
        finally:
            for _ in batch:
                queue.task_done()
            del batch, first, images


@asynccontextmanager
async def lifespan(app: FastAPI):
    config = json.loads(TRAIN_CONFIG.read_text(encoding="utf-8"))
    state = app.state
    state.imgsz = config.get("imgsz", config.get("image_size"))
    state.threshold = float(config["conf_threshold"])
    if type(state.imgsz) is not int or state.imgsz <= 0 or not MIN_CONF <= state.threshold <= 0.90:
        raise ValueError("Invalid imgsz/image_size or conf_threshold in train-config.json")
    state.gpu = int(os.getenv("CUDA_VISIBLE_DEVICES", "0").split(",")[0])
    cv2.setNumThreads(1)
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor(max_workers=1, thread_name_prefix="cuda") as executor:
        models = await loop.run_in_executor(executor, load_models)
        # Initialize both predictors before Uvicorn can return a healthy status.
        warmup = np.zeros((state.imgsz, state.imgsz, 3), dtype=np.uint8)
        for model in models.values():
            await loop.run_in_executor(executor, predict, model, [warmup], state.imgsz)
        state.queues = {key: asyncio.Queue() for key in models}
        # Bound decoded frames in memory while keeping the next batch ready.
        state.slots = asyncio.Semaphore(2 * MAX_BATCH)
        state.workers = [
            asyncio.create_task(batch_worker(state.queues[key], model, state.imgsz, executor))
            for key, model in models.items()
        ]
        try:
            yield
        finally:
            for worker in state.workers:
                worker.cancel()
            await asyncio.gather(*state.workers, return_exceptions=True)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
async def health(request: Request):
    state = request.app.state
    if any(worker.done() for worker in state.workers):
        raise HTTPException(500, "Batch worker unavailable")
    return {"status": "ok", "gpu": state.gpu, "model": "trained"}


@app.post("/v1/detect")
async def detect(body: DetectionRequest, request: Request):
    state = request.app.state
    loop = asyncio.get_running_loop()
    async with state.slots:
        image = await asyncio.to_thread(decode_image, body.image_b64)
        height, width = image.shape[:2]
        future = loop.create_future()
        state.queues[body.model].put_nowait((loop.time(), image, future))
        boxes, elapsed = await future
    LOG.info("item_id=%r attempt=%d model=%s infer_ms=%d",
             body.item_id, body.attempt, body.model, elapsed)
    return {
        "model": body.model,
        "imgsz": state.imgsz,
        "conf_threshold": state.threshold,
        "width": width,
        "height": height,
        "boxes": boxes,
        "infer_ms": elapsed,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "8101")), workers=1)
