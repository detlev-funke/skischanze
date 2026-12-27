#!/usr/bin/env python3
"""HDRIs von Poly Haven (CC0) -> Himmelskarten des Spiels.
build_sky.py wolken <kloofendal_38d_partly_cloudy_puresky_4k.hdr> clouds.webp    freigestellte Wolken: R = Deckung, G = Helligkeit, B = Mittel; Blickhöhe 0..90 Grad
build_sky.py decke  <kloofendal_overcast_puresky_4k.hdr> sky_cloud.webp          geschlossene Wolkendecke: Wert = sqrt(L / 2,2), Median auf 0,55
build_sky.py decke  <overcast_soil_puresky_4k.hdr> sky_storm.webp"""
import sys
import cv2, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, percentile_filter
mode, src, dst = sys.argv[1:4]
im = cv2.imread(src, cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float32); H, W, _ = im.shape; LUM = np.array([.2126, .7152, .0722], np.float32); rng = np.random.default_rng(1)
sm = lambda x, p, q: np.clip((x - p) / (q - p), 0, 1) ** 2 * (3 - 2 * np.clip((x - p) / (q - p), 0, 1))
if mode == 'decke':
    med = np.median(im[:H//2] @ LUM); im = im[:H//2 + H//32] * (.55 / med); im = cv2.resize(im, (2048, 2048 * im.shape[0] // W), interpolation=cv2.INTER_AREA); im = (im @ LUM)[..., None] * .5 + im * .5
    x = np.clip(im / 2.2, 0, 1) ** .5 * 255 + rng.normal(0, .6, im.shape[:2])[..., None]; Image.fromarray(np.clip(x + .5, 0, 255).astype(np.uint8)).save(dst, quality=94, method=6); sys.exit()
up = im[:H//2]; r, b = np.maximum(up[..., 0], 1e-4), np.maximum(up[..., 2], 1e-4); L = up @ LUM; h = H//2
wrap = lambda a, p=80: np.concatenate([a[:, -p:], a, a[:, :p]], 1); tiny = lambda a: cv2.resize(a, (W//8, h//8), interpolation=cv2.INTER_AREA); big = lambda a: cv2.resize(a, (W, h), interpolation=cv2.INTER_LINEAR)
# Deckung: Rot/Blau-Verhältnis gegen das des klaren Himmels ringsum
rb = np.clip(r / b, 0, 1.2); clear = np.minimum(big(gaussian_filter(percentile_filter(wrap(tiny(rb)), 4, size=(21, 61), mode='nearest'), (5, 12), mode='nearest')[:, 80:-80]), .72)
a = np.clip((rb - clear - .035) / (.9 - clear), 0, 1); hi = big(gaussian_filter(percentile_filter(wrap(tiny(L)), 92, size=(17, 45), mode='nearest'), (6, 14), mode='nearest')[:, 80:-80]); G = np.clip(L / hi * .8, 0, 1)
# Sonne der Aufnahme mit Nachbarwolken überdecken
g = cv2.GaussianBlur(L, (0, 0), 6); y, x = np.unravel_index(g.argmax(), g.shape); el = np.radians(90 - (np.arange(h) + .5) / H * 180); az = ((np.arange(W) + .5) - x) / W * 2 * np.pi; E, A = np.meshgrid(el, az, indexing='ij'); se = np.radians(90 - y / H * 180)
sd = np.degrees(np.arccos(np.clip(np.sin(E) * np.sin(se) + np.cos(E) * np.cos(se) * np.cos(A), -1, 1))); w = 1 - sm(sd, 7, 16); a = a * (1 - w) + np.roll(a, -330, 1) * w * .9; G = G * (1 - w) + np.roll(G, -330, 1) * w
d = np.degrees(el); a *= (sm(d, .6, 5) * (1 - sm(d, 84, 90)))[:, None]; k = np.clip(a * 8, 0, 1); G = G * k + np.clip(gaussian_filter(G * a, 24) / (gaussian_filter(a, 24) + 1e-3), .3, 1) * (1 - k); G = sm(G, .12, .98) ** .8 * .9 + .1 * G
f = lambda v: np.clip(v * 255 + rng.random(v.shape), 0, 255).astype(np.uint8); Image.fromarray(np.dstack([f(a), f(G), f((a + G) / 2)])).save(dst, quality=84, method=6)
