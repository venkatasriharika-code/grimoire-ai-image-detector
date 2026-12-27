"""Experimental NGIML adapter. Requires the pinned upstream checkout and trusted weights.

This adapter produces a raw probability map. It has no calibrated decision rule.
"""
from pathlib import Path
import importlib
import sys
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

UPSTREAM_REVISION = '9cf1535e050e97490e11634ae2faa6ae55c8611d'
CHECKPOINT = 'CASIA2-EffNet+Noise-42.pt'

class NGIMLAdapter:
    def __init__(self, upstream_root, checkpoint, device='cpu'):
        root = Path(upstream_root).resolve()
        checkpoint = Path(checkpoint).resolve()
        if not (root / 'src' / 'runtime.py').is_file() or not checkpoint.is_file():
            raise FileNotFoundError('Provide the upstream checkout and trusted checkpoint.')
        sys.path.insert(0, str(root))
        try:
            runtime = importlib.import_module('src.runtime')
        finally:
            sys.path.remove(str(root))
        if not Path(runtime.__file__).resolve().is_relative_to(root):
            raise RuntimeError('The imported runtime is outside the supplied checkout.')
        self.runtime = runtime
        self.model, self.device, self.info = runtime.load_model_from_checkpoint(
            checkpoint, device=torch.device(device))
        for key in ('missing_keys', 'unexpected_keys', 'skipped_mismatched_keys'):
            if self.info.get(key, 0):
                raise ValueError(f'Checkpoint mismatch: {key}={self.info[key]}')
        self.mode = runtime.resolve_normalization_mode_for_inference(
            checkpoint_train_config=self.info.get('train_config'))
        self.size = runtime.resolve_center_crop_size(self.info)

    @torch.inference_mode()
    def predict(self, image):
        # Fit the entire image into a square without cropping. Replicate edges
        # for padding, then remove padding before restoring original coordinates.
        image = image.convert('RGB')
        w, h = image.size
        scale = self.size / max(w, h)
        nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
        arr = np.asarray(image.resize((nw, nh), Image.Resampling.BICUBIC), dtype=np.float32).copy() / 255
        x = torch.from_numpy(arr).permute(2, 0, 1).contiguous()
        left, top = (self.size-nw)//2, (self.size-nh)//2
        x = F.pad(x[None], (left, self.size-nw-left, top, self.size-nh-top), mode='replicate')[0]
        p = self.runtime.predict_probability_map(self.model, x, self.device, normalization_mode=self.mode)
        if tuple(p.shape) != (self.size, self.size) or not torch.isfinite(p).all():
            raise ValueError('Invalid model probability map')
        p = p[top:top+nh, left:left+nw]
        return F.interpolate(p[None,None], size=(h,w), mode='bilinear', align_corners=False)[0,0].clamp(0,1).numpy()
