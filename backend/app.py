"""Hugging Face ZeroGPU entry point for Grimoire.

The existing FastAPI endpoints and static site are retained. GPU inference is
registered as a Gradio Server API so ZeroGPU can schedule it correctly.
"""

# ZeroGPU patches CUDA before any module imports torch.
import spaces

import base64
import binascii
import re
import sys
import time
from io import BytesIO
from pathlib import Path

from fastapi import Request
from fastapi.responses import FileResponse
from gradio import Server
from PIL import Image, UnidentifiedImageError
import torch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend import main as backend
MAX_BYTES = backend.MAX_BYTES
PUBLIC_SUFFIXES = {
    ".html", ".css", ".js", ".json", ".svg", ".png", ".jpg", ".jpeg",
    ".webp", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".webm", ".mp4",
}
server = Server(title="Grimoire")


@spaces.GPU(duration=15)
def _run_stress_gpu(image_data: str) -> dict:
    """Score the uploaded image with the frozen CLIP classifier."""
    if backend.CLIP is None:
        raise RuntimeError("The image model is unavailable.")
    if not isinstance(image_data, str):
        raise ValueError("Expected an image data URL.")
    match = re.fullmatch(r"data:image/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)", image_data)
    if not match:
        raise ValueError("Only JPG, PNG and WebP images are accepted.")
    try:
        data = base64.b64decode(match.group(1), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Invalid image encoding.") from exc
    if not data or len(data) > MAX_BYTES:
        raise ValueError("Image must be between 1 byte and 8 MB.")
    try:
        with Image.open(BytesIO(data)) as loaded:
            if loaded.format not in {"JPEG", "PNG", "WEBP"}:
                raise ValueError("Only JPG, PNG and WebP images are accepted.")
            source = backend.ImageOps.exif_transpose(loaded).convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("The uploaded file is not a readable image.") from exc

    prepared = backend.prepare_for_model(source)
    started = time.perf_counter()
    with backend.LOCK, torch.inference_mode():
        prob_a = float(backend.MODEL.predict_proba(
            backend.feature_batch([prepared])
        )[0, 1])
    elapsed = time.perf_counter() - started
    return {
        "dimensions": {"width": source.width, "height": source.height},
        "verdict": backend.verdict(prob_a),
        "probability": prob_a,
        "elapsed_seconds": elapsed,
        "checks_completed": 1,
    }


@server.api(name="stress", concurrency_limit=1, time_limit=60)
def stress(image_data: str) -> dict:
    """Queue one photo check and run inference through the ZeroGPU wrapper."""
    return _run_stress_gpu(image_data)


# Reuse the existing origin, health, and case routes. The ZeroGPU-scheduled
# /stress API above replaces the direct inference routes.
for route in backend.app.routes:
    if (getattr(route, "path", "").startswith("/api/") or getattr(route, "path", "") == "/forensics") and getattr(route, "path", "") not in {
        "/api/stress",
        "/api/score",
    }:
        server.router.routes.append(route)


@server.middleware("http")
async def serve_existing_site(request: Request, call_next):
    """Serve the current files without shadowing FastAPI or Gradio API paths."""
    path = request.url.path
    if path == "/forensics" or path.startswith(("/api/", "/gradio_api/", "/queue/", "/upload/", "/run/")):
        return await call_next(request)
    relative = path.lstrip("/") or "index.html"
    target = (ROOT / "frontend" / relative).resolve()
    if not target.is_file():
        asset_group = {".css": "styles", ".js": "scripts", ".json": "metadata"}.get(Path(relative).suffix.lower())
        if asset_group:
            target = (ROOT / "frontend" / asset_group / Path(relative).name).resolve()
    if target.is_relative_to(ROOT / "frontend") and target.is_file() and target.suffix.lower() in PUBLIC_SUFFIXES:
        return FileResponse(target)
    return await call_next(request)


if __name__ == "__main__":
    server.launch(server_name="0.0.0.0", server_port=7860)
