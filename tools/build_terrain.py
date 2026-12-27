#!/usr/bin/env python3
"""Erzeugt die Hoehenkarten fuer das Spiel aus freien Geodaten.

Quellen: AWS Terrain Tiles (Terrarium, u.a. SRTM/EU-DEM) und ESA WorldCover 2021 (CC BY 4.0).
Aufruf:  build_terrain.py <dem-Ordner mit z_x_y.png> <worldcover.npy> <Zielordner>
Koordinaten: x = rechts der Sprungrichtung, s = Sprungrichtung, Hoehe relativ zur Tischkante (994 m).
"""
import sys, math, glob, os
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
dem, wcf, out = sys.argv[1:4]
LA0, LO0 = 47.3751, 10.2700
TE, TN = -138.0, 132.0                      # Schanzentisch (OSM) in m Ost/Nord vom Referenzpunkt
UE, UN = 244/333.94, -228/333.94            # Sprungrichtung (OSM piste:type=ski_jump)
RE, RN = UN, -UE
LIP = 994.0
def mosaic(z):
    fs = [tuple(map(int, os.path.basename(f)[:-4].split('_'))) for f in glob.glob(f'{dem}/{z}_*.png')]
    x0, y0 = min(f[1] for f in fs), min(f[2] for f in fs)
    x1, y1 = max(f[1] for f in fs), max(f[2] for f in fs)
    a = np.zeros(((y1-y0+1)*256, (x1-x0+1)*256))
    for _, x, y in fs:
        p = np.asarray(Image.open(f'{dem}/{z}_{x}_{y}.png').convert('RGB')).astype(float)
        a[(y-y0)*256:(y-y0+1)*256, (x-x0)*256:(x-x0+1)*256] = p[..., 0]*256+p[..., 1]+p[..., 2]/256-32768
    return a, x0, y0
wc = np.load(wcf); WN, WW, WS, WE = 47.58, 9.96, 47.17, 10.58
def sample(z, half, n, cs):
    a, x0, y0 = mosaic(z)
    g = (np.arange(n)/(n-1)*2-1)*half
    X, S = np.meshgrid(g, g+cs)             # Zeilen = s aufsteigend
    e = TE+UE*S+RE*X; nn = TN+UN*S+RN*X
    la = LA0+nn/111180; lo = LO0+e/(111320*math.cos(math.radians(LA0)))
    k = 2**z*256
    px = (lo+180)/360*k-x0*256-.5
    r = np.radians(la); py = (1-np.arcsinh(np.tan(r))/math.pi)/2*k-y0*256-.5
    if z == 15: a = gaussian_filter(a, 1.6)
    h = map_coordinates(a, [py, px], order=3, mode='nearest')-LIP
    H, W = wc.shape
    f = gaussian_filter((wc == 10).astype(float), max(.7, half/n/8))
    fo = map_coordinates(f, [(WN-la)/(WN-WS)*H-.5, (lo-WW)/(WE-WW)*W-.5], order=1, mode='nearest')
    return h, np.clip(fo, 0, 1)
def save(name, h, f):
    q = np.clip(np.round((h+400)*16), 0, 65535).astype(np.uint16)   # 1/16 m, Offset 400 m
    Image.fromarray(np.dstack([q >> 8, q & 255, (f*255).astype(np.uint8)]).astype(np.uint8)).save(f'{out}/{name}.png', optimize=True)
    print(name, h.min(), h.max(), f.mean())
save('terrain_near', *sample(15, 1200, 512, 150))
h, f = sample(12, 20000, 1024, 3000); save('terrain_far', np.round(h*2)/2, f)
