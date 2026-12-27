import io, os, base64, unittest, tempfile, torch
from backend.grimoire_localization import TinyUNet
from PIL import Image
from fastapi import FastAPI
from fastapi.testclient import TestClient
from backend.grimoire_forensics import router, get_localizer, MAX_BYTES

class LocalizerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory()
        path=os.path.join(cls.temp.name,'localizer.pt')
        torch.save({'state_dict':TinyUNet().state_dict(),'size':96,'scope':'unit test'},path)
        os.environ['GRIMOIRE_LOCALIZER_PATH']=path
        app=FastAPI(); app.include_router(router); cls.client=TestClient(app)
    @classmethod
    def tearDownClass(cls):
        get_localizer.cache_clear()
        cls.temp.cleanup()
    def test_health(self):
        self.assertTrue(self.client.get('/api/localizer-health').json()['checkpoint_present'])
    def test_invalid_image(self):
        r=self.client.post('/api/localize',files={'file':('bad.png',b'not an image','image/png')})
        self.assertEqual(r.status_code,400)
    def test_oversized(self):
        r=self.client.post('/api/localize',files={'file':('large.png',b'x'*(MAX_BYTES+1),'image/png')})
        self.assertEqual(r.status_code,413)
    def test_round_trip(self):
        buf=io.BytesIO(); Image.new('RGB',(128,96),(80,130,160)).save(buf,format='PNG')
        r=self.client.post('/api/localize',files={'file':('image.png',buf.getvalue(),'image/png')})
        self.assertEqual(r.status_code,200,r.text[:200]); out=r.json()
        self.assertEqual((out['width'],out['height']),(128,96))
        heat=Image.open(io.BytesIO(base64.b64decode(out['heatmap_png'])))
        self.assertEqual(heat.size,(128,96))
    def test_viewer(self):
        self.assertIn('Analyze regions',self.client.get('/forensics').text)

if __name__=='__main__': unittest.main(verbosity=2)
