"""Calibrate on validation sources and audit on separate source images."""
import argparse, json, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import numpy as np
import torch
from PIL import Image
from skimage import data
from backend.grimoire_localization import Splices, load_model, predict_set, metrics

def sources(names):
    out=[]
    for name in names:
        im=Image.fromarray(getattr(data,name)()).convert('RGB')
        out.append((name,im))
    return out

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--output',type=Path); args=ap.parse_args()
    torch.set_num_threads(2)
    report=json.loads((ROOT/'docs/grimoire_eval.json').read_text())
    validation=report['sources'][1]
    fresh=['eagle','grass','cell']
    assert not set(fresh).intersection(sum(report['sources'],[]))
    model,_=load_model(ROOT/'backend/model/grimoire_localizer.npz.b64')
    pv,yv=predict_set(model,Splices(sources(validation),80,20000),'cpu')
    grid=[round(float(t),2) for t in np.arange(.50,1.001,.01)]
    scores=[(t,metrics(pv,yv,t)) for t in grid]
    eligible=[(t,m) for t,m in scores if m['clean_image_flag_rate']<=.10]
    if eligible:
        threshold,chosen=max(eligible,key=lambda pair:(pair[1]['edited_mean_iou'],-pair[1]['clean_image_flag_rate'],pair[0]))
    else:
        threshold,chosen=1.0,metrics(pv,yv,1.0)
    pf,yf=predict_set(model,Splices(sources(fresh),120,40000),'cpu')
    result={'threshold':threshold,'selection':'maximize validation edited IoU subject to clean image flag rate <= 0.10',
            'validation_sources':validation,'fresh_sources':fresh,'validation':chosen,
            'fresh_calibrated':metrics(pf,yf,threshold),'fresh_at_0_5':metrics(pf,yf,.5),
            'scope':'synthetic rectangular splices only; fresh source images, not real manipulation data'}
    text=json.dumps(result,indent=2); print('CALIBRATION_REPORT\n'+text,flush=True)
    if args.output: args.output.write_text(text+'\n')
if __name__=='__main__': main()
