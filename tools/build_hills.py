#!/usr/bin/env python3
"""Hoehenkarten und Haeuser einer Schanze. build_hills.py <id> <lat> <lon> <azimut> <hoehe> <dem-ordner mit wc.npy, wc.json> <osm.xml> <ziel>
Quellen: AWS Terrain Tiles, ESA WorldCover 2021 (CC BY 4.0), OpenStreetMap (ODbL). x = rechts der Sprungrichtung, s = Sprungrichtung, Hoehe relativ zur Tischkante."""
import sys, math, json, glob, os
import numpy as np
import xml.etree.ElementTree as ET
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
hid, la0, lo0, az, lip, dem, osm, out = sys.argv[1:9]; la0, lo0, az, lip = float(la0), float(lo0), math.radians(float(az)), float(lip)
UE, UN = math.sin(az), math.cos(az); RE, RN = UN, -UE; CL = 111320*math.cos(math.radians(la0))
wc = np.load(dem+'/wc.npy'); W0, S0, E0, N0 = json.load(open(dem+'/wc.json')); HH, WW = wc.shape
def ll(x, s): e = UE*s+RE*x; n = UN*s+RN*x; return la0+n/111180, lo0+e/CL
def wcs(a, la, lo): return map_coordinates(a, [(N0-la)/(N0-S0)*HH-.5, (lo-W0)/(E0-W0)*WW-.5], order=1, mode='nearest')
def mosaic(z):
    fs = [tuple(map(int, os.path.basename(f)[:-4].split('_'))) for f in glob.glob(f'{dem}/{z}_*.png')]
    x0, y0 = min(f[1] for f in fs), min(f[2] for f in fs); x1, y1 = max(f[1] for f in fs), max(f[2] for f in fs); a = np.zeros(((y1-y0+1)*256, (x1-x0+1)*256))
    for _, x, y in fs:
        p = np.asarray(Image.open(f'{dem}/{z}_{x}_{y}.png').convert('RGB')).astype(float); a[(y-y0)*256:(y-y0+1)*256, (x-x0)*256:(x-x0+1)*256] = p[..., 0]*256+p[..., 1]+p[..., 2]/256-32768
    return a, x0, y0
def heights(z, x, s, m):
    a, x0, y0 = m; la, lo = ll(x, s); k = 2**z*256; r = np.radians(la)
    return map_coordinates(a, [(1-np.arcsinh(np.tan(r))/math.pi)/2*k-y0*256-.5, (lo+180)/360*k-x0*256-.5], order=3, mode='nearest')-lip
M15 = mosaic(15); M15 = (gaussian_filter(M15[0], 1.6), M15[1], M15[2]); M12 = mosaic(12)
def grid(z, half, n, cs, m):
    g = (np.arange(n)/(n-1)*2-1)*half; X, S = np.meshgrid(g, g+cs); f = gaussian_filter((wc == 10).astype(np.float32), max(.7, half/n/8)); return heights(z, X, S, m), np.clip(wcs(f, *ll(X, S)), 0, 1)
def save(name, h, f):
    q = np.clip(np.round((h+1000)*16), 0, 65535).astype(np.uint16); Image.fromarray(np.dstack([q >> 8, q & 255, (f*255).astype(np.uint8)]).astype(np.uint8)).save(f'{out}/{name}.png', optimize=True); print(name, round(h.min()), round(h.max()), round(f.mean(), 2), os.path.getsize(f'{out}/{name}.png')//1024, 'kB')
if not os.environ.get('NUR_ORT'):  # NUR_ORT=1 erneuert nur die Haeuser
    h, f = grid(15, 1200, 448, 150, M15); save(hid+'_near', np.round(h*8)/8, f)
    h, f = grid(12, 20000, 768, 3000, M12); save(hid+'_far', np.round(h), np.round(f*32)/32)
# ---- Haeuser: OSM-Grundrisse nah, weiter weg zufaellig auf bebauten Flaechen (WorldCover)
t = ET.parse(osm).getroot(); nd = {n.get('id'): (float(n.get('lat')), float(n.get('lon'))) for n in t.iter('node')}; H = []; cov = np.zeros((160, 160), bool)
def loc(la, lo): e, n = (lo-lo0)*CL, (la-la0)*111180; return e*RE+n*RN, e*UE+n*UN
for w in t.iter('way'):
    tg = {k.get('k'): k.get('v') for k in w.iter('tag')}
    if 'building' not in tg or tg.get('building') in ('ski_jump', 'roof', 'grandstand'): continue
    p = np.array([loc(*nd[r.get('ref')]) for r in w.iter('nd') if r.get('ref') in nd])
    if len(p) < 4: continue
    c = p.mean(0); best = None
    if abs(c[0]) < 62 and -160 < c[1] < 420: continue  # Bereich der Schanze selbst baut das Spiel
    for i in range(len(p)-1):
        d = p[i+1]-p[i]; l = np.hypot(*d)
        if l < 2: continue
        a = math.atan2(d[1], d[0]); R = np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]]); q = p@R.T; lo_, hi = q.min(0), q.max(0); A = np.prod(hi-lo_)
        if best is None or A < best[0]: best = (A, a, hi-lo_, (lo_+hi)/2@R)
    if best is None or not 25 < best[0] < 6000: continue
    A, a, (l, b), c = best; lv = tg.get('building:levels'); hgt = float(lv)*3 if lv and lv.replace('.', '').isdigit() else (3.2 if A < 60 else 6.2 if A < 450 else 9)
    H.append([c[0], c[1], l, b, a, hgt]); cov[min(159, max(0, int((c[1]+1000)/25))), min(159, max(0, int((c[0]+2000)/25)))] = True
near = len(H); rg = np.random.default_rng(7); bu = gaussian_filter((wc == 50).astype(np.float32), 1.2)
bd = t.find('bounds'); bd = [float(bd.get(k)) for k in ('minlat', 'maxlat', 'minlon', 'maxlon')]   # nur hier liegen echte Grundrisse vor
def bebaut(x, s): return float(wcs(bu, *ll(np.array([x]), np.array([s])))[0])
def frei(x, s): la, lo = ll(x, s); return not (bd[0] < la < bd[1] and bd[2] < lo < bd[3]) and not (abs(x) < 80 and -200 < s < 480) and math.hypot(x, s) < 3600
if hid == 'innsbruck':  # geschlossene Blockraender aus Mietshaeusern, am Rand Einzelhaeuser
    r0 = .12
    for bu_ in np.arange(-3600, 3600, 92):
        for bv in np.arange(-3600, 3600, 74):
            W2, D2 = 33+rg.uniform(-5, 4), 26+rg.uniform(-4, 3); hb = rg.uniform(11.5, 15.5); cx, cs = bu_+rg.uniform(-3, 3), bv+rg.uniform(-3, 3); wx = 70*math.sin(cs/520)+26*math.sin(cs/170+2); wy = 60*math.sin(cx/610+1); r1 = r0-.13*math.cos(cs/520)+.09*math.cos(cx/610+1)+rg.normal(0, .02); cr, sr = math.cos(r1), math.sin(r1); px, ps = (cx+wx)*math.cos(r0)-(cs+wy)*math.sin(r0), (cx+wx)*math.sin(r0)+(cs+wy)*math.cos(r0); weit = math.hypot(px, ps) > 1250; d = bebaut(px, ps)
            if d < .45 or ps < 200 or math.hypot(px, ps) > 3500: continue
            dicht = rg.random() < 1.25-math.hypot(px+100, ps-1300)/2600
            for (u0, v0, u1, v1) in ((-W2, -D2, W2, -D2), (W2, D2, -W2, D2), (W2, -D2+13, W2, D2-13), (-W2, D2-13, -W2, -D2+13)):
                l = math.hypot(u1-u0, v1-v0); n = max(1, round(l/(34 if weit and dicht else 21)))
                for i in range(n):
                    if rg.random() < (.07 if dicht else .38): continue
                    f = (i+.5)/n; u, v = u0+(u1-u0)*f, v0+(v1-v0)*f; x, s = px+u*cr-v*sr, ps+u*sr+v*cr
                    if not frei(x, s) or bebaut(x, s) < .4: continue
                    H.append([x, s, l/n+.1 if dicht else l/n*.62, 12.5 if dicht else 11, r1+math.atan2(v1-v0, u1-u0), (hb if dicht else 8)+rg.uniform(-1.2, 1.6)])
else:
    G = 27; gx = np.arange(-3600, 3600, G); gs = np.arange(-900, 3600, G); X, S = np.meshgrid(gx, gs); X = X+rg.uniform(-5, 5, X.shape); S = S+rg.uniform(-5, 5, X.shape); D = wcs(bu, *ll(X, S))
    for x, s, d in zip(X.ravel(), S.ravel(), D.ravel()):
        if d < .5 or rg.random() > d*.8 or not frei(x, s): continue
        a = .5*math.sin(x/420)+.4*math.cos(s/380)+rg.normal(0, .08)+(math.pi/2 if rg.random() < .5 else 0); big = rg.random() < .12; H.append([x, s, rg.uniform(20, 34) if big else rg.uniform(10, 16), rg.uniform(12, 16) if big else rg.uniform(8, 12), a, rg.uniform(10, 18) if big else rg.uniform(5.5, 9)])
H = np.array(H) if H else np.zeros((0, 6)); d = np.hypot(H[:, 0], H[:, 1]-150); H = H[np.argsort(d)][:5200]; y = np.where(np.maximum(abs(H[:, 0]), abs(H[:, 1]-150)) < 1100, heights(15, H[:, 0], H[:, 1], M15), heights(12, H[:, 0], H[:, 1], M12))
Q = np.column_stack([H[:, 0]*2, H[:, 1]*2, y*8, H[:, 2]*8, H[:, 3]*8, (H[:, 4] % math.pi)*1000, H[:, 5]*16]); np.clip(np.round(Q), -32768, 32767).astype('<i2').tofile(f'{out}/{hid}_town.bin'); print(hid, 'Haeuser', near, 'OSM,', len(H), 'gesamt', os.path.getsize(f'{out}/{hid}_town.bin')//1024, 'kB')
