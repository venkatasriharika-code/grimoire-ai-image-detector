"""Research-only external audit on COVERAGE. No dataset images are committed."""
import argparse, json, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import numpy as np
import torch
from datasets import load_dataset
from huggingface_hub import HfApi
from backend.grimoire_localization import load_model, tensor_image, metrics

DATASET='ThaneJoss/COVERAGE'
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--revision'); ap.add_argument('--output',type=Path); args=ap.parse_args()
    torch.set_num_threads(2)
    revision=args.revision or HfApi().dataset_info(DATASET).sha
    ds=load_dataset(DATASET,name='coverage',split='full',revision=revision)
    model,_=load_model(ROOT/'backend/model/grimoire_localizer.npz.b64')
    probs=[]; masks=[]; ids=set()
    with torch.inference_mode():
        for row in ds:
            sid=row['sample_id']
            if sid in ids: raise ValueError('Duplicate sample ID '+sid)
            ids.add(sid); im=row['image'].convert('RGB'); mask=row['mask']; label=int(row['label'])
            if label not in (0,1): raise ValueError('Unexpected label')
            if label and mask is None: raise ValueError('Missing forged mask')
            if not label:
                y=np.zeros((96,96),dtype=np.float32)
            else:
                if mask.size!=im.size: raise ValueError('Image-mask size mismatch')
                y=(np.asarray(mask.convert('L').resize((96,96),resample=0))>=128).astype(np.float32)
                if not y.any(): raise ValueError('Empty forged mask')
            p=model(tensor_image(im)[None]).sigmoid()[0].cpu().numpy()
            probs.append(p); masks.append(y[None])
    p=np.stack(probs); y=np.stack(masks)
    assert len(ds)==200 and int((y.sum((1,2,3))>0).sum())==100
    report={'dataset':DATASET,'revision':revision,'scope':'COVERAGE copy-move external research audit; no training or threshold selection on this set',
            'samples':len(ds),'diagnostic_at_0_5':metrics(p,y,.5),
            'license_note':'Original COVERAGE terms restrict use to non-commercial research. No images are redistributed.'}
    text=json.dumps(report,indent=2); print('REAL_AUDIT_BEGIN'); print(text); print('REAL_AUDIT_END',flush=True)
    if args.output: args.output.write_text(text+'\n')
if __name__=='__main__': main()
