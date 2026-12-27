#!/usr/bin/env python3
"""Packt gerenderte Zuschauer in einen WebP-Atlas. pack_atlas.py <crowd.png> <ziel>"""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
crowd, out = sys.argv[1:3]
def bleed(im):                                   # Farbe in transparente Flaechen ziehen, gegen helle Raender in Mipmaps
    a = np.asarray(im.convert('RGBA')).copy(); m = a[..., 3] < 40
    i = distance_transform_edt(m, return_distances=False, return_indices=True); a[..., :3] = a[..., :3][i[0], i[1]]; return Image.fromarray(a)
bleed(Image.open(crowd)).save(f'{out}/crowd.webp', quality=86, method=6, exact=True)
