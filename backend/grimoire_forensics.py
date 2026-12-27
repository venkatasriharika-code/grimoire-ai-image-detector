"""Experimental region analysis with bounded responses and explicit abstention."""
import os, io, base64, json, math, threading
from functools import lru_cache
from pathlib import Path
from fastapi import APIRouter, File, UploadFile, HTTPException
from fastapi.responses import HTMLResponse
from starlette.concurrency import run_in_threadpool
from PIL import Image, ImageOps, UnidentifiedImageError
import numpy as np
if __package__:
    from .grimoire_localization import load_model, localize
else:
    from grimoire_localization import load_model, localize

router=APIRouter()
MAX_BYTES=8*1024*1024
MAX_PIXELS=20_000_000
PREVIEW_SIDE=1024
INFERENCE_SLOT=threading.BoundedSemaphore(1)

def checkpoint():
    return Path(os.environ.get('GRIMOIRE_LOCALIZER_PATH',str(Path(__file__).parent/'model'/'grimoire_localizer.npz.b64')))

def calibration_path():
    return Path(__file__).parent/'model'/'localizer_calibration.json'

def decision_threshold():
    # Without a validated threshold the viewer abstains from marking regions.
    if not calibration_path().is_file(): return 1.0
    try:
        threshold=float(json.loads(calibration_path().read_text())['threshold'])
        if not math.isfinite(threshold) or not 0.5<=threshold<=1.0: raise ValueError()
        return threshold
    except (ValueError,KeyError,TypeError,OSError) as exc:
        raise HTTPException(503,'Localization calibration is invalid.') from exc

@lru_cache(maxsize=1)
def get_localizer():
    path=checkpoint()
    if not path.is_file(): raise HTTPException(503,'Localization checkpoint is not installed.')
    try:
        return load_model(path)
    except Exception as exc:
        raise HTTPException(503,'Localization checkpoint could not be loaded.') from exc

def decode_image(data):
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.format not in ('JPEG','PNG','WEBP'): raise HTTPException(415,'Use JPEG, PNG or WebP.')
            if im.width*im.height>MAX_PIXELS: raise HTTPException(413,'Image exceeds pixel limit.')
            return ImageOps.exif_transpose(im).convert('RGB')
    except HTTPException: raise
    except (UnidentifiedImageError,OSError,ValueError,Image.DecompressionBombError) as exc:
        raise HTTPException(400,'Invalid image.') from exc

def render_overlay(image,heat,mask):
    a=np.asarray(image.convert('RGB'),dtype=np.float32)
    h=np.asarray(heat,dtype=np.float32)/255.
    alpha=(.55*h*mask)[...,None]
    rgb=a*(1-alpha)+np.array([255,45,45],dtype=np.float32)*alpha
    return Image.fromarray(np.uint8(np.clip(rgb,0,255)))

def region_mask(heat,threshold):
    values=np.asarray(heat,dtype=np.float32)/255.
    mask=(values>=threshold) if threshold<1.0 else np.zeros(values.shape,dtype=bool)
    fraction=float(mask.mean())
    # Small isolated predictions are suppressed in the displayed overlay.
    if fraction<=.01: mask=np.zeros_like(mask)
    return mask,fraction

def png64(image):
    buf=io.BytesIO(); image.save(buf,format='PNG'); return base64.b64encode(buf.getvalue()).decode('ascii')

def analyze(data):
    if not INFERENCE_SLOT.acquire(blocking=False): raise HTTPException(429,'Localizer is busy. Try again shortly.')
    try:
        image=decode_image(data); original_size=image.size
        image.thumbnail((PREVIEW_SIDE,PREVIEW_SIDE),Image.Resampling.LANCZOS)
        model,meta=get_localizer(); threshold=decision_threshold()
        heat=localize(image,model,int(meta['size']))
        mask,fraction=region_mask(heat,threshold); overlay=render_overlay(image,heat,mask)
        return {'heatmap_png':png64(heat),'overlay_png':png64(overlay),'width':original_size[0],'height':original_size[1],
                'preview_width':image.width,'preview_height':image.height,'threshold':threshold,'flagged_fraction':fraction,
                'status':'uncalibrated' if threshold>=1.0 else ('regions_flagged' if mask.any() else 'abstained'),'scope':meta.get('scope','unknown'),
                'warning':'Experimental synthetic-splice signal. A highlight does not prove manipulation.'}
    finally:
        INFERENCE_SLOT.release()

@router.get('/api/localizer-health')
def localizer_health():
    return {'checkpoint_present':checkpoint().is_file(),'calibration_present':calibration_path().is_file(),'scope':'synthetic-splice research prototype'}

@router.post('/api/localize')
async def localize_upload(file:UploadFile=File(...)):
    data=await file.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES: raise HTTPException(413,'Maximum upload size is 8 MB.')
    return await run_in_threadpool(analyze,data)

@router.get('/forensics',response_class=HTMLResponse)
def forensics_view():
    return Path(__file__).with_name('forensics.html').read_text(encoding='utf-8')

@router.get('/api/localizer-evaluation')
def localizer_evaluation():
    path=Path(__file__).resolve().parents[1]/'docs'/'grimoire_eval.json'
    if not path.is_file(): raise HTTPException(503,'Evaluation report is unavailable.')
    report=json.loads(path.read_text(encoding='utf-8'))
    result={k:report[k] for k in ('scope','portable_test','all_zero_baseline','history','notes','sources')}
    if calibration_path().is_file(): result['calibration']=json.loads(calibration_path().read_text())
    audit=Path(__file__).resolve().parents[1]/'docs'/'coverage_audit.json'
    if audit.is_file(): result['coverage_audit']=json.loads(audit.read_text())
    return result


def analyze_copy(data):
    if not INFERENCE_SLOT.acquire(blocking=False): raise HTTPException(429,'Localizer is busy. Try again shortly.')
    try:
        try:
            if __package__:
                from .grimoire_copy_move import copy_move_regions
            else:
                from grimoire_copy_move import copy_move_regions
        except ImportError as exc:
            raise HTTPException(503,'Copy-move research mode requires OpenCV.') from exc
        image=decode_image(data); original_size=image.size
        image.thumbnail((PREVIEW_SIDE,PREVIEW_SIDE),Image.Resampling.LANCZOS)
        mask,count=copy_move_regions(image)
        overlay=render_overlay(image,mask,np.ones((image.height,image.width),dtype=bool))
        return {'mask_png':png64(mask),'overlay_png':png64(overlay),'width':original_size[0],'height':original_size[1],
                'preview_width':image.width,'preview_height':image.height,'inliers':count,
                'status':'similar_regions' if count else 'no_correspondence',
                'warning':'Research-only copy-move matching. Both similar regions are marked. The method cannot identify which was edited and can flag natural repetition.'}
    finally:
        INFERENCE_SLOT.release()

@router.post('/api/copy-move')
async def copy_move_upload(file:UploadFile=File(...)):
    data=await file.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES: raise HTTPException(413,'Maximum upload size is 8 MB.')
    return await run_in_threadpool(analyze_copy,data)
