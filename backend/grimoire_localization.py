"""Grimoire localization research prototype. Synthetic splice supervision only."""
import random
import numpy as np
import torch
from torch import nn
import torch.nn.functional as F
from PIL import Image, ImageOps

class Block(nn.Module):
    def __init__(self, a, b):
        super().__init__()
        self.net = nn.Sequential(nn.Conv2d(a,b,3,padding=1),nn.GroupNorm(4,b),nn.ReLU(),nn.Conv2d(b,b,3,padding=1),nn.GroupNorm(4,b),nn.ReLU())
    def forward(self,x): return self.net(x)

class TinyUNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.a=Block(3,16); self.b=Block(16,32); self.c=Block(32,64)
        self.d=Block(96,32); self.e=Block(48,16); self.out=nn.Conv2d(16,1,1)
    def forward(self,x):
        a=self.a(x); b=self.b(F.max_pool2d(a,2)); c=self.c(F.max_pool2d(b,2))
        d=self.d(torch.cat([F.interpolate(c,size=b.shape[-2:],mode='bilinear',align_corners=False),b],1))
        e=self.e(torch.cat([F.interpolate(d,size=a.shape[-2:],mode='bilinear',align_corners=False),a],1))
        return self.out(e)

def tensor_image(image, size=96):
    im=ImageOps.exif_transpose(image).convert('RGB').resize((size,size),Image.Resampling.BILINEAR)
    return torch.from_numpy(np.array(im,dtype=np.float32).copy().transpose(2,0,1)/255.)

def load_sources():
    from skimage import data
    names=['astronaut','camera','coffee','chelsea','rocket','coins','moon','page','clock','hubble_deep_field','immunohistochemistry','retina']
    out=[]
    for name in names:
        try:
            a=getattr(data,name)()
            if a.ndim==2: a=np.repeat(a[:,:,None],3,axis=2)
            out.append((name,Image.fromarray(a).convert('RGB')))
        except Exception as e: print('Skipped source',name,type(e).__name__)
    if len(out)<8: raise RuntimeError('Need at least 8 source photos for disjoint splits')
    return out

def split_sources(sources):
    rng=random.Random(41); ids=list(range(len(sources))); rng.shuffle(ids)
    n=len(ids); k=max(2,n//5)
    return [[sources[i] for i in part] for part in (ids[2*k:],ids[k:2*k],ids[:k])]

class Splices(torch.utils.data.Dataset):
    def __init__(self,sources,n,seed,size=96): self.sources=sources; self.n=n; self.seed=seed; self.size=size
    def __len__(self): return self.n
    def patch(self,im,rng):
        w,h=im.size; side=min(w,h); crop=max(8,int(side*rng.uniform(.38,.95)))
        x=rng.randint(0,w-crop); y=rng.randint(0,h-crop)
        im=im.crop((x,y,x+crop,y+crop)).resize((self.size,self.size),Image.Resampling.BILINEAR)
        if rng.random()<.5: im=ImageOps.mirror(im)
        return np.array(im).copy()
    def __getitem__(self,i):
        rng=random.Random(self.seed+int(i)); base=rng.randrange(len(self.sources))
        a=self.patch(self.sources[base][1],rng); mask=np.zeros((self.size,self.size),np.float32)
        if i%4!=0:
            donor=(base+rng.randrange(1,len(self.sources)))%len(self.sources)
            b=self.patch(self.sources[donor][1],rng)
            w=rng.randint(self.size//5,self.size//2); h=rng.randint(self.size//5,self.size//2)
            x=rng.randint(0,self.size-w); y=rng.randint(0,self.size-h)
            a[y:y+h,x:x+w]=b[y:y+h,x:x+w]; mask[y:y+h,x:x+w]=1
        return torch.from_numpy(a.transpose(2,0,1).copy()).float()/255.,torch.from_numpy(mask[None])

def metrics(probs,truth,threshold=.5):
    p=np.asarray(probs)>=threshold; y=np.asarray(truth)>0.5
    axes=tuple(range(1,p.ndim)); tp=(p&y).sum(axis=axes); fp=(p&~y).sum(axis=axes); fn=(~p&y).sum(axis=axes)
    edited=y.sum(axis=axes)>0; clean=~edited
    iou=tp/(tp+fp+fn+1e-9); dice=2*tp/(2*tp+fp+fn+1e-9)
    return {'edited_mean_iou':float(iou[edited].mean()) if edited.any() else None,'edited_mean_dice':float(dice[edited].mean()) if edited.any() else None,'clean_pixel_fpr':float(p[clean].mean()) if clean.any() else None,'clean_image_flag_rate':float((p[clean].reshape(clean.sum(),-1).mean(1)>.01).mean()) if clean.any() else None,'edited_images':int(edited.sum()),'clean_images':int(clean.sum())}

@torch.no_grad()
def predict_set(model,ds,device):
    model.eval(); ps=[]; ys=[]
    for x,y in torch.utils.data.DataLoader(ds,batch_size=16):
        ps.append(model(x.to(device)).sigmoid().cpu().numpy()); ys.append(y.numpy())
    return np.concatenate(ps),np.concatenate(ys)

def train(epochs=6):
    import json, time
    torch.manual_seed(41); np.random.seed(41); random.seed(41); torch.set_num_threads(2)
    device='cuda' if torch.cuda.is_available() else 'cpu'
    sources=load_sources(); tr,va,te=split_sources(sources)
    print('Source split',[[n for n,_ in s] for s in (tr,va,te)],'device',device)
    trainset=Splices(tr,320,10000); val=Splices(va,80,20000); test=Splices(te,96,30000)
    model=TinyUNet().to(device); opt=torch.optim.AdamW(model.parameters(),lr=.001)
    best=-1.; best_state=None; history=[]; start=time.time()
    for epoch in range(epochs):
        model.train(); losses=[]
        for x,y in torch.utils.data.DataLoader(trainset,batch_size=16,shuffle=True,generator=torch.Generator().manual_seed(41+epoch)):
            x=x.to(device); y=y.to(device); logits=model(x); p=logits.sigmoid()
            loss=F.binary_cross_entropy_with_logits(logits,y)+(1-(2*(p*y).sum()+1)/(p.sum()+y.sum()+1))
            opt.zero_grad(); loss.backward(); opt.step(); losses.append(float(loss.detach().cpu()))
        pv,yv=predict_set(model,val,device); m=metrics(pv,yv); history.append({'epoch':epoch+1,'loss':float(np.mean(losses)),**m})
        score=m['edited_mean_iou']-m['clean_pixel_fpr']
        if score>best:
            best=score; best_state={k:v.detach().cpu().clone() for k,v in model.state_dict().items()}
        print('Epoch',epoch+1,history[-1],flush=True)
    model.load_state_dict(best_state); pt,yt=predict_set(model,test,device)
    report={'scope':'synthetic splices, source-disjoint photos; not validated for real edits','threshold':.5,'selection':'validation IoU minus clean pixel FPR','sources':[[n for n,_ in s] for s in (tr,va,te)],'test':metrics(pt,yt,.5),'all_zero_baseline':metrics(np.zeros_like(pt),yt,.5),'history':history,'seconds':round(time.time()-start,1)}
    torch.save({'state_dict':best_state,'size':96,'threshold':.5,'scope':report['scope']},'/content/grimoire_localizer.pt')
    with open('/content/grimoire_eval.json','w') as f: json.dump(report,f,indent=2)
    return model,report,(test,pt,yt)

def load_model(path,device='cpu'):
    from pathlib import Path
    import base64, io
    path=Path(path)
    if path.suffix=='.b64':
        raw=base64.b64decode(b''.join(path.read_bytes().split()),validate=True)
        with np.load(io.BytesIO(raw),allow_pickle=False) as arrays:
            state={'state_dict':{k:torch.from_numpy(arrays[k].copy()).float() for k in arrays.files},'size':96,'threshold':.5,'scope':'synthetic-splice research prototype'}
    else:
        state=torch.load(path,map_location=device,weights_only=True)
    model=TinyUNet().to(device); model.load_state_dict(state['state_dict']); return model.eval(),state

@torch.no_grad()
def localize(image,model,size=96):
    device=next(model.parameters()).device
    p=model(tensor_image(image,size)[None].to(device)).sigmoid()[0,0].cpu().numpy()
    return Image.fromarray(np.uint8(np.clip(p,0,1)*255)).resize(ImageOps.exif_transpose(image).size,Image.Resampling.BILINEAR)
