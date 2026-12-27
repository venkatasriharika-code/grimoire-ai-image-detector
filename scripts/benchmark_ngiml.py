"""Independent research benchmark for the optional NGIML checkpoint.
No threshold is selected using the external audit set.
"""
import argparse
import json
import subprocess
from pathlib import Path
import sys
import numpy as np
import torch
from PIL import Image
from huggingface_hub import HfApi, hf_hub_download
from datasets import load_dataset
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.grimoire_ngiml import NGIMLAdapter, UPSTREAM_REVISION, CHECKPOINT
from backend.grimoire_localization import metrics
from scripts.audit_coverage import DATASET, REVISION

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--upstream', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--checkpoint-revision', default='main')
    parser.add_argument('--smoke', action='store_true')
    args = parser.parse_args()
    torch.set_num_threads(2)
    revision = subprocess.check_output(['git', '-C', str(args.upstream), 'rev-parse', 'HEAD'], text=True).strip()
    if revision != UPSTREAM_REVISION:
        raise ValueError('Unexpected upstream revision: ' + revision)
    model_revision = HfApi().model_info('juhenes/ngiml', revision=args.checkpoint_revision).sha
    checkpoint = hf_hub_download('juhenes/ngiml', CHECKPOINT, revision=model_revision, token=False)
    model = NGIMLAdapter(args.upstream, checkpoint)
    if args.smoke:
        p = model.predict(Image.new('RGB', (320, 200), (80, 120, 160)))
        assert p.shape == (200, 320) and np.isfinite(p).all()
        print('Pretrained inference smoke test passed', flush=True)
        return
    ds = load_dataset(DATASET, name='coverage', split='full', revision=REVISION)
    probs, masks, ids = [], [], set()
    for row in ds:
        sid = row['sample_id']
        if sid in ids: raise ValueError('Duplicate sample ID')
        ids.add(sid)
        image = row['image'].convert('RGB')
        label = int(row['label'])
        if label not in (0, 1): raise ValueError('Unexpected label')
        if label:
            mask = row['mask']
            if mask is None or mask.size != image.size: raise ValueError('Unaligned mask')
            y = (np.asarray(mask.convert('L').resize((96,96), Image.Resampling.NEAREST)) >= 128).astype(np.float32)
            if not y.any(): raise ValueError('Empty manipulated mask')
        else:
            y = np.zeros((96,96), dtype=np.float32)
        p = model.predict(image)
        p = np.asarray(Image.fromarray(p.astype(np.float32)).resize((96,96), Image.Resampling.BILINEAR))
        probs.append(p[None]); masks.append(y[None])
        if len(ids) % 25 == 0: print('Evaluated', len(ids), flush=True)
    p, y = np.stack(probs), np.stack(masks)
    if len(ds) != 200 or int((y.sum((1,2,3)) > 0).sum()) != 100:
        raise ValueError('Unexpected dataset composition')
    report = {'model': 'NGIML EffNet+Noise', 'upstream_revision': revision,
              'checkpoint': CHECKPOINT, 'checkpoint_revision': model_revision,
              'dataset': DATASET, 'dataset_revision': REVISION, 'samples': len(ds),
              'preprocessing': 'Whole image letterboxed to checkpoint input size; maps reduced to 96x96 for comparison',
              'threshold': 0.5, 'metrics': metrics(p,y,0.5),
              'limitations': 'Research only. COVERAGE has published mask alignment issues in some distributions. No threshold tuning or deployment approval.'}
    args.output.write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2), flush=True)

if __name__ == '__main__': main()
