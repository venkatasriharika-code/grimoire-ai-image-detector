import io, os, base64, unittest, tempfile
from pathlib import Path
from unittest.mock import patch
import numpy as np
import torch
from PIL import Image
from fastapi import FastAPI
from fastapi.testclient import TestClient
from backend.grimoire_localization import TinyUNet
from backend import grimoire_forensics as local

class LocalizerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(2)
        cls.temp=tempfile.TemporaryDirectory()
        path=Path(cls.temp.name)/'localizer.pt'
        torch.save({'state_dict':TinyUNet().state_dict(),'size':96,'scope':'unit test'},path)
        cls.env=patch.dict(os.environ,{'GRIMOIRE_LOCALIZER_PATH':str(path)})
        cls.env.start()
        app=FastAPI(); app.include_router(local.router); cls.client=TestClient(app)
    @classmethod
    def tearDownClass(cls):
        local.get_localizer.cache_clear(); cls.env.stop(); cls.temp.cleanup()
    def upload(self,image):
        buf=io.BytesIO(); image.save(buf,format='PNG')
        return self.client.post('/api/localize',files={'file':('image.png',buf.getvalue(),'image/png')})
    def test_health(self):
        self.assertTrue(self.client.get('/api/localizer-health').json()['checkpoint_present'])
    def test_invalid_image(self):
        r=self.client.post('/api/localize',files={'file':('bad.png',b'not an image','image/png')})
        self.assertEqual(r.status_code,400)
    def test_oversized(self):
        r=self.client.post('/api/localize',files={'file':('large.png',b'x'*(local.MAX_BYTES+1),'image/png')})
        self.assertEqual(r.status_code,413)
    def test_round_trip_and_preview_bound(self):
        r=self.upload(Image.new('RGB',(1200,600),(80,130,160)))
        self.assertEqual(r.status_code,200,r.text[:200]); out=r.json()
        self.assertEqual((out['width'],out['height']),(1200,600))
        self.assertEqual((out['preview_width'],out['preview_height']),(1024,512))
        heat=Image.open(io.BytesIO(base64.b64decode(out['heatmap_png'])))
        self.assertEqual(heat.size,(1024,512)); self.assertIn(out['status'],('uncalibrated','abstained','regions_flagged'))
    def test_no_calibration_abstains(self):
        with patch.object(local,'calibration_path',return_value=Path(self.temp.name)/'missing.json'):
            self.assertEqual(local.decision_threshold(),1.0)
            self.assertEqual(self.upload(Image.new('RGB',(64,64))).json()['status'],'uncalibrated')
    def test_mask_suppression(self):
        a=np.zeros((10,10),dtype=np.uint8); a[0,0]=255
        mask,fraction=local.region_mask(Image.fromarray(a),.8)
        self.assertFalse(mask.any()); self.assertAlmostEqual(fraction,.01)
        a[0,1]=255; mask,_=local.region_mask(Image.fromarray(a),.8); self.assertTrue(mask.any())
    def test_busy(self):
        local.INFERENCE_SLOT.acquire()
        try: self.assertEqual(self.upload(Image.new('RGB',(32,32))).status_code,429)
        finally: local.INFERENCE_SLOT.release()
    def test_copy_move_route(self):
        with patch.object(local,'analyze_copy',return_value={'status':'similar_regions','inliers':8}) as analyze:
            r=self.client.post('/api/copy-move',files={'file':('image.png',b'example','image/png')})
            self.assertEqual(r.status_code,200); self.assertEqual(r.json()['inliers'],8)
            analyze.assert_called_once_with(b'example')
    def test_copy_move_size_limit(self):
        r=self.client.post('/api/copy-move',files={'file':('large.png',b'x'*(local.MAX_BYTES+1),'image/png')})
        self.assertEqual(r.status_code,413)
    def test_viewer(self):
        self.assertIn('Region overlay',self.client.get('/forensics').text)

if __name__=='__main__': unittest.main(verbosity=2)
