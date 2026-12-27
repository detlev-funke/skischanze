#!/usr/bin/env python3
"""HDRI (Poly Haven, CC0) -> kompakte WebP-Himmelskarten: Wert = (L/8)^(1/2.2), Sonne gekappt. build_sky.py <in.hdr> <out.webp>"""
import sys, os
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np, math
from PIL import Image
im = cv2.imread(sys.argv[1], cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float32)
H, W, _ = im.shape
L = im @ np.array([.2126, .7152, .0722], np.float32)
up = L[:H//2]
b = cv2.GaussianBlur(up, (0, 0), 6); y, x = np.unravel_index(b.argmax(), b.shape)
med = np.median(up)
print(sys.argv[2], 'Sonne: u=%.4f elev=%.1f max=%.0f median=%.3f' % (x/W, 90-y/H*180, L.max(), med))
im = im[:H//2+H//32]*(0.55/med)
im = np.clip(im/8, 0, 1)**(1/2.2)*255+np.random.default_rng(1).random(im.shape)-.5
Image.fromarray(np.clip(im+.5, 0, 255).astype(np.uint8)).save(sys.argv[2], quality=88, method=6)
