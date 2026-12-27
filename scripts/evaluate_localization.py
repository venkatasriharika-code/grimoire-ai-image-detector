"""Evaluate the packaged localizer on the frozen synthetic test split."""
import argparse, json, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import torch
from skimage import data
from PIL import Image
from backend.grimoire_localization import Splices, load_model, predict_set, metrics

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=Path)
    args=parser.parse_args()
    torch.set_num_threads(2)
    report=json.loads((ROOT/'docs/grimoire_eval.json').read_text())
    names=report['sources'][2]
    sources=[]
    for name in names:
        sources.append((name,Image.fromarray(getattr(data,name)()).convert('RGB')))
    model,_=load_model(ROOT/'backend/model/grimoire_localizer.npz.b64')
    p,y=predict_set(model,Splices(sources,96,30000),'cpu')
    result=metrics(p,y,.5)
    passed=result['edited_mean_iou']>=.20 and result['clean_image_flag_rate']<=.75
    payload={'scope':'synthetic source-disjoint test only','metrics':result,'gates':{'min_iou':.20,'max_clean_image_flag_rate':.75},'passed':passed}
    text=json.dumps(payload,indent=2); print(text)
    if args.output: args.output.write_text(text+'\n')
    return 0 if passed else 1
if __name__=='__main__': raise SystemExit(main())
