"""Optional Grimoire FastAPI router. Requires a trained localizer checkpoint."""
import os, io, base64
from functools import lru_cache
from pathlib import Path
from fastapi import APIRouter, File, UploadFile, HTTPException
from fastapi.responses import HTMLResponse
from PIL import Image, ImageOps, UnidentifiedImageError
if __package__:
    from .grimoire_localization import load_model, localize
else:
    from grimoire_localization import load_model, localize
import numpy as np

router=APIRouter()
MAX_BYTES=8*1024*1024
MAX_PIXELS=20_000_000

def checkpoint():
    return Path(os.environ.get('GRIMOIRE_LOCALIZER_PATH',str(Path(__file__).parent/'model'/'grimoire_localizer.npz.b64')))

@lru_cache(maxsize=1)
def get_localizer():
    path=checkpoint()
    if not path.is_file(): raise HTTPException(503,'Localization checkpoint is not installed.')
    try:
        model,meta=load_model(path)
    except Exception as exc:
        raise HTTPException(503,'Localization checkpoint could not be loaded.') from exc
    return model,meta

def decode_image(data):
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.format not in ('JPEG','PNG','WEBP'): raise HTTPException(415,'Use JPEG, PNG or WebP.')
            if im.width*im.height>MAX_PIXELS: raise HTTPException(413,'Image exceeds pixel limit.')
            return ImageOps.exif_transpose(im).convert('RGB')
    except HTTPException: raise
    except (UnidentifiedImageError,OSError,ValueError,Image.DecompressionBombError) as exc:
        raise HTTPException(400,'Invalid image.') from exc

def render_overlay(image,heat):
    a=np.asarray(image.convert('RGB'),dtype=np.float32)
    h=np.asarray(heat,dtype=np.float32)/255.
    alpha=(.55*h)[...,None]
    rgb=a*(1-alpha)+np.array([255,45,45],dtype=np.float32)*alpha
    return Image.fromarray(np.uint8(np.clip(rgb,0,255)))

def png64(image):
    buf=io.BytesIO(); image.save(buf,format='PNG'); return base64.b64encode(buf.getvalue()).decode('ascii')

@router.get('/api/localizer-health')
def localizer_health():
    return {'checkpoint_present':checkpoint().is_file(),'scope':'synthetic-splice research prototype'}

@router.post('/api/localize')
async def localize_upload(file:UploadFile=File(...)):
    data=await file.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES: raise HTTPException(413,'Maximum upload size is 8 MB.')
    image=decode_image(data); model,meta=get_localizer()
    heat=localize(image,model,int(meta['size'])); overlay=render_overlay(image,heat)
    return {'heatmap_png':png64(heat),'overlay_png':png64(overlay),'width':image.width,'height':image.height,'scope':meta.get('scope','unknown'),'warning':'Experimental signal. Highlighted regions do not prove manipulation.'}

@router.get('/forensics',response_class=HTMLResponse)
def forensics_view():
    return Path(__file__).with_name('forensics.html').read_text(encoding='utf-8')

@router.get('/api/localizer-evaluation')
def localizer_evaluation():
    import json
    path=Path(__file__).resolve().parents[1]/'docs'/'grimoire_eval.json'
    if not path.is_file(): raise HTTPException(503,'Evaluation report is unavailable.')
    report=json.loads(path.read_text(encoding='utf-8'))
    return {k:report[k] for k in ('scope','portable_test','all_zero_baseline','history','notes','sources')}
