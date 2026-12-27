from io import BytesIO
from pathlib import Path
import time
import threading
import json
import hashlib
import sqlite3
import os
from datetime import datetime, timezone

import joblib
import numpy as np
import torch
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, ExifTags
from torchvision.transforms import CenterCrop, Compose, Normalize, ToTensor

BACKEND_DIR = Path(__file__).resolve().parent
ROOT = BACKEND_DIR.parent
MODEL_PATH = BACKEND_DIR / "model" / "best_model.joblib"
CLIP_PATH = BACKEND_DIR / "model" / "ViT-L-14.pt"
DATA_DIR = BACKEND_DIR / "data"
DATABASE_PATH = DATA_DIR / "cases.sqlite3"
MAX_BYTES = 8 * 1024 * 1024
HF_ZERO_GPU = bool(os.environ.get("SPACE_ID"))
DEVICE = "cuda" if HF_ZERO_GPU else torch.device("cpu")
DEVICE_TYPE = "cuda" if HF_ZERO_GPU else "cpu"
CLIP_DEVICE = torch.device("cpu") if HF_ZERO_GPU else DEVICE
MODEL = joblib.load(MODEL_PATH)
MODEL_ERROR = None
try:
    # Keep the frozen CLIP visual encoder on CPU in Spaces.
    _clip = torch.jit.load(
        str(CLIP_PATH), map_location=CLIP_DEVICE
    ).to(CLIP_DEVICE).eval()
    _device_holder = torch.jit.trace(lambda: torch.ones([]).to(CLIP_DEVICE), example_inputs=[])
    _device_node = [n for n in _device_holder.graph.findAllNodes("prim::Constant") if "Device" in repr(n)][-1]
    def _node_value(node, key):
        return getattr(node, node.kindOf(key))(key)
    def _patch_device(module):
        try: graphs = [module.graph] if hasattr(module, "graph") else []
        except RuntimeError: graphs = []
        if hasattr(module, "forward1"): graphs.append(module.forward1.graph)
        for graph in graphs:
            for node in graph.findAllNodes("prim::Constant"):
                if "value" in node.attributeNames() and str(_node_value(node, "value")).startswith("cuda"):
                    node.copyAttributes(_device_node)
    _clip.apply(_patch_device)
    _patch_device(_clip.visual)
    _float_holder = torch.jit.trace(lambda: torch.ones([]).float(), example_inputs=[])
    _float_node = list(_float_holder.graph.findNode("aten::to").inputs())[1].node()
    def _patch_float(module):
        try: graphs = [module.graph] if hasattr(module, "graph") else []
        except RuntimeError: graphs = []
        if hasattr(module, "forward1"): graphs.append(module.forward1.graph)
        for graph in graphs:
            for node in graph.findAllNodes("aten::to"):
                inputs = list(node.inputs())
                for index in (1, 2):
                    if _node_value(inputs[index].node(), "value") == 5:
                        inputs[index].node().copyAttributes(_float_node)
    _clip.apply(_patch_float)
    _patch_float(_clip.visual)
    CLIP = _clip.visual.float().eval()
    del _clip
except Exception as exc:
    CLIP = None
    MODEL_ERROR = str(exc)
PREP = Compose([CenterCrop(224), ToTensor(), Normalize([0.4815, 0.4578, 0.4082], [0.2686, 0.2613, 0.2758])])
LOCK = threading.Lock()

app = FastAPI(title="Grimoire")
app.add_middleware(CORSMiddleware, allow_origins=["http://127.0.0.1:8765", "http://localhost:8765", "http://127.0.0.1:8000", "http://localhost:8000", "http://127.0.0.1:8899", "http://localhost:8899"], allow_methods=["*"], allow_headers=["*"])

def db():
    DATA_DIR.mkdir(exist_ok=True)
    conn = sqlite3.connect(DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("""CREATE TABLE IF NOT EXISTS cases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sha256 TEXT NOT NULL,
        filename TEXT NOT NULL,
        content_type TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        exif_fields INTEGER NOT NULL,
        c2pa_hint INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        base_probability REAL NOT NULL,
        variants_json TEXT NOT NULL
    )""")
    conn.commit()
    return conn

db().close()

def jpeg_roundtrip(image: Image.Image, quality: int) -> Image.Image:
    buf = BytesIO(); image.convert("RGB").save(buf, format="JPEG", quality=quality); buf.seek(0)
    return Image.open(buf).convert("RGB")

def prepare_for_model(image: Image.Image) -> Image.Image:
    """Canonical inference preprocessing, in the requested fixed order."""
    image = ImageOps.exif_transpose(image).convert("RGB")
    image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    image = jpeg_roundtrip(image, 90)
    return jpeg_roundtrip(image, 65)

def whatsapp(image: Image.Image) -> Image.Image:
    image = image.convert("RGB")
    scale = min(1.0, 1600 / max(image.size))
    if scale < 1: image = image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.BILINEAR)
    return jpeg_roundtrip(image, 65)

def read_metadata(image: Image.Image, original_bytes: int, original_format: str | None):
    exif = image.getexif() if hasattr(image, "getexif") else {}
    def clean(value):
        if value is None: return None
        if isinstance(value, bytes):
            try: value = value.decode("utf-8", "replace").strip("\x00 ")
            except Exception: return None
        if isinstance(value, (tuple, list)):
            return ", ".join(str(x) for x in value)
        return str(value).strip() or None
    camera = " ".join(x for x in (clean(exif.get(271)), clean(exif.get(272))) if x)
    date_taken = clean(exif.get(36867) or exif.get(306))
    gps = None
    try:
        gps_ifd = exif.get_ifd(ExifTags.IFD.GPSInfo)
        lat, lon = gps_ifd.get(2), gps_ifd.get(4)
        def decimal(parts, ref):
            val = float(parts[0]) + float(parts[1])/60 + float(parts[2])/3600
            return -val if ref in ("S", "W") else val
        if lat and lon: gps = f"{decimal(lat,gps_ifd.get(1)):.5f}, {decimal(lon,gps_ifd.get(3)):.5f}"
    except Exception:
        pass
    return {"format": (original_format or "").upper() or None,
            "dimensions": {"width": image.width, "height": image.height},
            "file_size_bytes": original_bytes, "camera": camera or None,
            "date_taken": date_taken, "gps": gps}

@app.post("/api/origin")
def inspect_origin(file: UploadFile = File(...)):
    from c2pa import Context, Reader, C2paError

    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Maximum file size is 8 MB")
    try:
        with Image.open(BytesIO(data)) as image:
            mime = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}.get(image.format)
            metadata = read_metadata(image, len(data), image.format)
    except (ValueError, OSError) as exc:
        raise HTTPException(400, "Invalid image") from exc
    if not mime:
        raise HTTPException(415, "Only JPG, PNG and WebP are accepted")
    try:
        with Context.from_dict({"verify": {"remote_manifest_fetch": False, "ocsp_fetch": False}}) as context:
            with Reader(mime, BytesIO(data), context=context) as reader:
                store = json.loads(reader.json())
        active = store.get("manifests", {}).get(store.get("active_manifest"))
        if active:
            signature = active.get("signature_info") or {}
            return {"status": "found", "metadata": metadata, "title": active.get("title"),
                    "issuer": signature.get("issuer"), "validation": store.get("validation_state")}
        return {"status": "absent", "metadata": metadata}
    except C2paError.ManifestNotFound:
        return {"status": "absent", "metadata": metadata}
    except C2paError:
        return {"status": "unreadable", "metadata": metadata}


def feature_batch(images):
    if CLIP is None:
        raise RuntimeError("The CLIP model weights are unavailable")
    visual = CLIP
    tensors = torch.stack([PREP(im) for im in images]).to(device=CLIP_DEVICE, dtype=visual.conv1.weight.dtype)
    with torch.inference_mode():
        x = visual.conv1(tensors)
        x = x.reshape(x.shape[0], x.shape[1], -1).permute(2, 0, 1)
        cls = visual.class_embedding.to(x.dtype) + torch.zeros(x.shape[1], 1, x.shape[-1], device=x.device, dtype=x.dtype)
        x = torch.cat([cls, x.permute(1, 0, 2)], dim=1) + visual.positional_embedding.to(x.dtype)
        x = visual.ln_pre(x).permute(1, 0, 2)
        blocks = dict(visual.transformer.resblocks.named_children())
        layer_features = []
        for layer_index in range(1, 25):
            x = blocks[str(layer_index - 1)](x)
            if layer_index in (12, 16, 20, 24):
                layer_features.append(x[0].float())
        features = torch.cat(layer_features, dim=1).cpu().numpy()
    return features

def verdict(probability):
    probability = float(probability)
    if probability < 0.4:
        return "No strong AI signs found. It could still be AI."
    if probability <= 0.6:
        return "Unsure"
    return "Looks AI to this model"

@app.get("/api/health")
def health():
    ready = CLIP is not None
    return {"status": "ready" if ready else "unavailable", "device": DEVICE_TYPE,
            "inference_transport": "gradio-client" if HF_ZERO_GPU else "fastapi",
            "model_loaded": ready, "model_error": MODEL_ERROR}

@app.post("/api/stress")
async def stress(file: UploadFile = File(...)):
    if CLIP is None:
        raise HTTPException(503, "The image model is unavailable.")
    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(415, "Only JPG, PNG and WebP are accepted")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Maximum file size is 8 MB")
    try:
        source = Image.open(BytesIO(data))
        original_format = source.format
        metadata = read_metadata(source, len(data), original_format)
        source = ImageOps.exif_transpose(source)
        original_size = source.size
        exif_fields = len(source.getexif()) if hasattr(source, "getexif") else 0
        original = source.convert("RGB")
    except Exception as exc:
        raise HTTPException(400, "Invalid image") from exc
    model_input = prepare_for_model(original)
    short_side_warning = min(model_input.size) < 224
    started = time.perf_counter()
    with LOCK:
        probability = float(MODEL.predict_proba(feature_batch([model_input]))[0, 1])
    elapsed = time.perf_counter() - started
    rows = [{"name": "original", "verdict": verdict(probability),
             "short_side_below_224": short_side_warning}]
    sha256 = hashlib.sha256(data).hexdigest()
    c2pa_hint = int(any(marker in data.lower() for marker in (b"c2pa", b"jumbf", b"content credentials")))
    created = datetime.now(timezone.utc).isoformat()
    conn = db()
    cur = conn.execute("INSERT INTO cases (sha256,filename,content_type,bytes,width,height,exif_fields,c2pa_hint,created_at,base_probability,variants_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)", (sha256, file.filename or "upload", file.content_type, len(data), original_size[0], original_size[1], exif_fields, c2pa_hint, created, probability, json.dumps(rows)))
    conn.commit()
    case_id = cur.lastrowid
    conn.close()
    return {"case_id": case_id, "sha256": sha256,
            "dimensions": {"width": original_size[0], "height": original_size[1]},
            "metadata": metadata, "exif_fields": exif_fields,
            "c2pa_marker_hint": bool(c2pa_hint), "watermark_status": "manual verification required",
            "variants": rows, "verdict": rows[0]["verdict"],
            "probability": probability, "below_224_count": int(short_side_warning),
            "elapsed_seconds": elapsed, "checks_completed": 1}

@app.get("/api/cases")
def list_cases(limit: int = 20):
    limit = max(1, min(int(limit), 100))
    conn = db(); rows = [dict(r) for r in conn.execute("SELECT id,sha256,filename,content_type,bytes,width,height,exif_fields,c2pa_hint,created_at,variants_json FROM cases ORDER BY id DESC LIMIT ?", (limit,))]; conn.close()
    for row in rows:
        saved = json.loads(row.pop("variants_json") or "[]")
        first = saved[0] if saved else {}
        row["verdict"] = first.get("verdict", first.get("combined_verdict", "Decision unavailable"))
    return {"cases": rows}

@app.get("/api/cases/{case_id}")
def get_case(case_id: int):
    conn = db(); row = conn.execute("SELECT * FROM cases WHERE id=?", (case_id,)).fetchone(); conn.close()
    if row is None: raise HTTPException(404, "Case not found")
    out = dict(row); out.pop("base_probability", None)
    saved = json.loads(out.pop("variants_json"))
    out["variants"] = [{"name": item.get("name"),
                         "verdict": item.get("verdict", item.get("combined_verdict", "Check incomplete")),
                         "short_side_below_224": item.get("short_side_below_224")}
                        for item in saved]
    return out

@app.post("/api/score")
async def score(file: UploadFile = File(...)):
    if CLIP is None:
        raise HTTPException(503, "The image model is unavailable.")
    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(415, "Only JPG, PNG and WebP are accepted")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Maximum file size is 8 MB")
    try:
        source = Image.open(BytesIO(data))
        image = prepare_for_model(source)
    except Exception as exc:
        raise HTTPException(400, "Invalid image") from exc
    short_side_warning = min(image.size) < 224
    started = time.perf_counter()
    with LOCK:
        probability = float(MODEL.predict_proba(feature_batch([image]))[0, 1])
    return {"verdict": verdict(probability), "probability": probability,
            "warnings": (["short side below 224px; result may be unreliable"] if short_side_warning else []),
            "elapsed_seconds": time.perf_counter() - started, "checks_completed": 1}

# Mount the website last: Starlette otherwise lets this catch API paths first.
from .grimoire_forensics import router as forensics_router
app.include_router(forensics_router)

app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="site")
