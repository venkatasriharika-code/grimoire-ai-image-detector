import unittest
import numpy as np
from PIL import Image, ImageDraw
from backend.grimoire_copy_move import copy_move_regions

class CopyMoveTests(unittest.TestCase):
    def test_flat_image(self):
        mask,count=copy_move_regions(Image.new('RGB',(64,64),'white'))
        self.assertEqual(count,0); self.assertFalse(np.asarray(mask).any())
    def test_known_copy(self):
        rng=np.random.default_rng(19)
        a=rng.integers(0,256,(512,512,3),dtype=np.uint8)
        a[300:450,300:450]=a[40:190,40:190].copy()
        mask,count=copy_move_regions(Image.fromarray(a))
        self.assertGreaterEqual(count,10)
        m=np.asarray(mask); self.assertTrue(m[70:160,70:160].any()); self.assertTrue(m[330:420,330:420].any())

if __name__=='__main__': unittest.main(verbosity=2)
