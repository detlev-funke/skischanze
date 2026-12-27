#!/usr/bin/env python3
"""Packt gerenderte Tannen und Zuschauer in WebP-Atlanten. pack_atlas.py <firout> <crowd.png> <ziel>"""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
fir, crowd, out = sys.argv[1:4]
def bleed(im):                                   # Farbe in transparente Flaechen ziehen, gegen helle Raender in Mipmaps
    a = np.asarray(im.convert('RGBA')).copy(); m = a[..., 3] < 40
    i = distance_transform_edt(m, return_distances=False, return_indices=True); a[..., :3] = a[..., :3][i[0], i[1]]; return Image.fromarray(a)
TW, TH = 256, 768
for k, name in enumerate(('fir', 'fir_n')):
    A = Image.new('RGBA', (TW*4, TH*3))
    for t in range(3):
        for c in range(4): A.paste(Image.open(f'{fir}/fir_{t}_{c}_{k}.png').convert('RGBA').resize((TW, TH), Image.LANCZOS), (c*TW, t*TH))
    A = bleed(A); (A if k == 0 else A.convert('RGB')).save(f'{out}/{name}.webp', quality=84 if k == 0 else 78, method=6, exact=True)
bleed(Image.open(crowd)).save(f'{out}/crowd.webp', quality=86, method=6, exact=True)
