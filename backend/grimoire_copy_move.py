"""Conservative copy-move correspondence baseline. Marks both matched regions."""
import cv2
import numpy as np
from PIL import Image, ImageOps


def copy_move_regions(image):
    image=ImageOps.exif_transpose(image).convert('RGB')
    w,h=image.size
    scale=min(1.,640/max(w,h))
    size=(max(1,round(w*scale)),max(1,round(h*scale)))
    small=image.resize(size,Image.Resampling.LANCZOS)
    gray=cv2.cvtColor(np.asarray(small),cv2.COLOR_RGB2GRAY)
    blank=np.zeros(gray.shape,dtype=np.uint8)
    if min(size)<32: return Image.fromarray(blank).resize((w,h)),0
    detector=cv2.SIFT_create(nfeatures=1200)
    points,desc=detector.detectAndCompute(gray,None)
    if desc is None or len(points)<12: return Image.fromarray(blank).resize((w,h)),0
    matches=cv2.BFMatcher(cv2.NORM_L2).knnMatch(desc,desc,k=min(12,len(points)))
    best={}
    for i,neighbors in enumerate(matches):
        p=np.array(points[i].pt)
        far=[m for m in neighbors if m.trainIdx!=i and np.linalg.norm(p-np.array(points[m.trainIdx].pt))>=24]
        if len(far)>=2 and far[0].distance<.75*far[1].distance:
            best[i]=far[0].trainIdx
    pairs=[]
    for i,j in best.items():
        if i>=j or best.get(j)!=i: continue
        a,b=points[i].pt,points[j].pt
        if (a[0],a[1])>(b[0],b[1]): a,b=b,a
        pairs.append((a,b))
    if len(pairs)<10: return Image.fromarray(blank).resize((w,h)),0
    src=np.float32([p[0] for p in pairs]); dst=np.float32([p[1] for p in pairs])
    transform,inlier=cv2.estimateAffinePartial2D(src,dst,method=cv2.RANSAC,ransacReprojThreshold=3.,maxIters=2000,confidence=.99,refineIters=10)
    if transform is None or inlier is None: return Image.fromarray(blank).resize((w,h)),0
    keep=inlier.ravel().astype(bool); count=int(keep.sum())
    zoom=float(np.hypot(transform[0,0],transform[1,0]))
    if count<10 or not .6<=zoom<=1.6: return Image.fromarray(blank).resize((w,h)),0
    for coords in (src[keep],dst[keep]):
        hull=cv2.convexHull(coords.astype(np.float32))
        if cv2.contourArea(hull)<64: return Image.fromarray(blank).resize((w,h)),0
        cv2.fillConvexPoly(blank,np.round(hull).astype(np.int32),255)
    mask=Image.fromarray(blank).resize((w,h),Image.Resampling.NEAREST)
    return mask,count
