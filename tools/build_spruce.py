#!/usr/bin/env python3
"""Setzt aus den fotografierten Zweigen von Poly Haven "fir_tree_01" (CC0) ganze verschneite Fichtenaeste zusammen.
build_spruce.py <fir-ordner> <ziel>  ->  spruce.webp (Farbe, Alpha), spruce_n.webp (Normale xy, Schneehoehe)
Zellen (2 Spalten x 3 Zeilen, Ast laeuft nach rechts): 0-2 Ast von oben, 3-4 haengende Zweige von der Seite, 5 links Wipfel, 5 rechts Rinde."""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, rotate, zoom, distance_transform_edt, map_coordinates, label
src, out = sys.argv[1:3]; SS = 2; CW, CH = 1024 * SS, 341 * SS; M = 300 * SS   # Pixel je Meter
R = np.random.default_rng(11); T = src + '/textures/'
L = lambda f, m: np.asarray(Image.open(T + f).convert(m)).astype(np.float32) / 255
tw, ta, tn = L('fir_tree_01_twig_diff_1k.jpg', 'RGB'), L('twig_alpha.png', 'L'), L('fir_tree_01_twig_nor_gl_1k.jpg', 'RGB') * 2 - 1
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
SP = []
for x0, y0, x1, y1, bx, by in [(192, 42, 442, 322, 313, 318), (315, 408, 660, 797, 494, 793), (668, 38, 962, 380, 828, 376), (650, 463, 977, 852, 808, 849), (548, 98, 607, 237, 572, 233), (508, 263, 647, 411, 554, 408)]:
    p = 40; a = ta[y0:y1, x0:x1]; lb = label(gaussian_filter(a, 1.5) > .12)[0]; a = np.pad(a * (lb == np.bincount(lb[lb > 0]).argmax()), p); c = np.pad(tw[y0:y1, x0:x1], ((p, p), (p, p), (0, 0)), 'edge'); n = np.pad(tn[y0:y1, x0:x1], ((p, p), (p, p), (0, 0)), 'edge'); SP.append((c, a, n, bx - x0 + p, by - y0 + p, by - y0))
def noise(h, w, s): return zoom(R.random((int(h / s) + 3, int(w / s) + 3)), (s, s), order=3)[:h, :w].clip(0, 1).astype(np.float32)

class Cell:
    def __init__(s, w=CW, h=CH): s.w, s.h = w, h; s.c = np.zeros((h, w, 3), np.float32); s.a = np.zeros((h, w), np.float32); s.n = np.zeros((h, w, 2), np.float32)
    def put(s, c, a, n, x, y, sh=.5):
        h, w = a.shape; x, y = int(x), int(y); X0, Y0, X1, Y1 = max(0, x), max(0, y), min(s.w, x + w), min(s.h, y + h)
        if X1 <= X0 or Y1 <= Y0: return
        q = (slice(Y0 - y, Y1 - y), slice(X0 - x, X1 - x)); g = (slice(Y0, Y1), slice(X0, X1)); a, c, n = a[q], c[q], n[q]
        s.c[g] *= (1 - sh * gaussian_filter(a, 7 * SS / 2))[..., None]; k = a[..., None]
        s.c[g] = s.c[g] * (1 - k) + c * k; s.n[g] = s.n[g] * (1 - k) + n * k; s.a[g] = s.a[g] + a * (1 - s.a[g])
    def twig(s, x, y, ang, ln, lit=1., k=None):
        """Zweig mit Fusspunkt x,y; ang in Grad (0 = nach rechts, 90 = nach unten), ln in Metern."""
        c, a, n, bx, by, H = SP[R.integers(0, 4) if k is None else k]; f = ln * M / H; flip = R.random() < .5
        if flip: c, a, n, bx = c[:, ::-1], a[:, ::-1], n[:, ::-1] * np.array([-1, 1, 1]), a.shape[1] - bx
        th = np.radians(ang + 90); co, si = np.cos(th), np.sin(th); d = int((max(a.shape) * 1.45) * f); X, Y = np.meshgrid(np.arange(d) - d / 2, np.arange(d) - d / 2)
        u, v = (co * X + si * Y) / f + bx, (-si * X + co * Y) / f + by; lp = max(0, .5 / f - .4); pr = lambda z: map_coordinates(gaussian_filter(z, lp) if lp > .1 else z, [v, u], order=1, mode='constant')
        al = pr(a); cc = np.stack([pr(c[..., i] * a) for i in range(3)], -1) / np.maximum(al, .02)[..., None]; nx, ny = pr(n[..., 0] * a), -pr(n[..., 1] * a)
        s.put(cc * lit * R.uniform(.82, 1.14), np.clip(al * 1.25, 0, 1), np.stack([co * nx - si * ny, si * nx + co * ny], -1), x - d / 2, y - d / 2)
    def wood(s, P, r0, r1):
        P = np.array(P); yy, xx = np.mgrid[0:s.h, 0:s.w]
        for i in range(len(P) - 1):
            t = i / (len(P) - 1); r = (r0 + (r1 - r0) * t) * M; a, b = P[i], P[i + 1]; x0, x1, y0, y1 = [int(v) for v in (min(a[0], b[0]) - r - 3, max(a[0], b[0]) + r + 3, min(a[1], b[1]) - r - 3, max(a[1], b[1]) + r + 3)]; x0, y0 = max(0, x0), max(0, y0); X, Y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
            if not X.size: continue
            d = b - a; k = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1]) / (d @ d + 1e-6), 0, 1); q = np.hypot(X - a[0] - k * d[0], Y - a[1] - k * d[1]) / r; al = np.clip((1.05 - q) * r, 0, 1).astype(np.float32); sh = (1 - .6 * q * q).clip(.2, 1)
            s.put(np.stack([.21 * sh, .16 * sh, .12 * sh], -1).astype(np.float32), al, np.zeros(al.shape + (2,), np.float32), x0, y0, .2)

def spray(C, x, y, ang, ln, lit):
    """Seitentrieb: Kette von Zweigen mit kurzen Nebentrieben."""
    n = max(1, round(ln / .13))
    for i in range(n):
        t = i / n; a = ang + R.normal(0, 5); px, py = x + np.cos(np.radians(a)) * ln * M * t, y + np.sin(np.radians(a)) * ln * M * t; z = min(.30, max(.13, ln * (1 - t) * .75 + .07))
        if i and ln > .22:
            for sd in (-1, 1): C.twig(px, py, a + sd * R.uniform(35, 55), z * R.uniform(.6, .85), lit * .85)
        C.twig(px, py, a, z * 1.05, lit)

def finish(C, B):
    """Schnee als Hoehenfeld B: fuellt Luecken zwischen den Nadeln und bekommt eigene Normalen."""
    sn = ss(.44, .56, B); A = np.maximum(C.a, sn); hh = gaussian_filter(np.clip(B - .35, 0, .5), 2.2 * SS / 2) * 26 * SS / 2; gy, gx = np.gradient(hh); k = ss(.4, .6, B)[..., None]
    n = C.n * (1 - k) * .8 + np.stack([-gx, -gy], -1) * k; col = np.where(C.a[..., None] > .1, C.c, C.c)
    i = distance_transform_edt(C.a < .35, return_distances=False, return_indices=True); col = np.where((C.a < .35)[..., None], col[i[0], i[1]], col); return col, A, n, B

def top(seed):
    global R; R = np.random.default_rng(seed); C = Cell(); cy = CH / 2; wob = R.uniform(0, 6); ax = lambda t: (t * CW * .93, cy + np.sin(t * 5 + wob) * 7 * SS * t)
    sh = lambda t: np.interp(t, [0, .12, .38, .7, .92, 1], [.35, .72, 1, .74, .34, .16]) * .56
    C.wood([ax(t) for t in np.linspace(0, .9, 20)], .016, .004)
    for lay, lit, N in ((0, .5, 15), (1, .78, 13), (2, 1., 11)):
        ts = np.linspace(.03, .97, N) + R.normal(0, .012, N); R.shuffle(ts)
        for t in ts.clip(.01, .98):
            for sd in (-1, 1):
                x, y = ax(t); l = sh(t) * R.uniform(.72, 1.06) * (1.04 if lay == 0 else .9 if lay == 1 else .62); spray(C, x, y, sd * (np.interp(t, [0, 1], [68, 32]) + R.normal(0, 7)), l, lit * R.uniform(.85, 1.1))
    for t in np.linspace(.1, .93, 11): C.twig(*ax(t), R.normal(0, 8), .27, 1.02)
    C.twig(*ax(.95), 0, .2, 1.05); y = np.abs(np.arange(CH) - cy)[:, None] / (CH / 2)
    D = gaussian_filter(C.a, 2.6 * SS); D2 = gaussian_filter(C.a, 8 * SS); nz = .62 * noise(CH, CW, 34 * SS) + .28 * noise(CH, CW, 11 * SS) + .10 * noise(CH, CW, 4 * SS)
    return finish(C, np.clip((D * .72 + D2 * .30) * (.14 + 1.04 * nz) - .05 * y, 0, 1))
def side(seed):
    global R; R = np.random.default_rng(seed); C = Cell(); ax = lambda t: (t * CW * .94, CH * (.13 + .07 * np.sin(t * 3.1)) + 3 * SS * np.sin(t * 17)); sh = lambda t: np.interp(t, [0, .15, .45, .8, 1], [.45, .8, 1, .6, .2]) * .72
    C.wood([ax(t) for t in np.linspace(0, .9, 20)], .02, .004)
    for lit, N in ((.42, 22), (.66, 19), (.95, 15)):
        ts = np.linspace(.02, .97, N) + R.normal(0, .015, N); R.shuffle(ts)
        for t in ts.clip(.01, .98): x, y = ax(t); spray(C, x, y, np.interp(t, [0, 1], [96, 40]) + R.normal(0, 12), sh(t) * R.uniform(.4, 1.05) * (1.05 - .2 * lit), lit)
    for t in np.linspace(.05, .95, 13): C.twig(*ax(t), R.normal(6, 10), .24, 1.)
    y = (np.arange(CH) / CH)[:, None]; D = gaussian_filter(C.a, 3.6 * SS); nz = .6 * noise(CH, CW, 30 * SS) + .4 * noise(CH, CW, 9 * SS)
    return finish(C, np.clip(D * (.24 + .9 * nz) * np.interp(y, [0, .2, .34, .7, 1], [1.12, 1.04, .72, .5, .36]), 0, 1))
def tip(seed):
    global R; R = np.random.default_rng(seed); C = Cell(CW // 2); cy = CH / 2; ax = lambda t: (t * CW * .47, cy + np.sin(t * 9) * 2 * SS)
    C.wood([ax(t) for t in np.linspace(0, .97, 14)], .018, .005)
    for lit, N in ((.5, 12), (.75, 12), (1., 10)):
        for t in np.linspace(.0, .9, N) + R.normal(0, .015, N):
            for sd in (-1, 1): x, y = ax(max(0, t)); spray(C, x, y, sd * (np.interp(t, [0, 1], [82, 40]) + R.normal(0, 7)), np.interp(t, [0, .5, 1], [.54, .30, .08]) * R.uniform(.75, 1.05), lit)
    for t in np.linspace(.05, .9, 9): C.twig(*ax(t), R.normal(0, 5), .16, 1.)
    D = gaussian_filter(C.a, 3.6 * SS); nz = .6 * noise(CH, CW // 2, 26 * SS) + .4 * noise(CH, CW // 2, 8 * SS); return finish(C, np.clip(D * (.2 + .92 * nz), 0, 1))
def bark():
    b = np.asarray(Image.open(T + 'fir_tree_01_bark_diff_1k.jpg').convert('RGB').resize((CW // 2, CW // 2), Image.LANCZOS)).astype(np.float32)[:CH] / 255; l = b.mean(-1); gy, gx = np.gradient(gaussian_filter(l, 1.) * 14)
    return b * np.array([.92, .84, .8]) * (.55 + l[..., None] * 1.4), np.ones((CH, CW // 2), np.float32), np.stack([-gx, -gy], -1), (.42 * noise(CH, CW // 2, 40 * SS) + .26 * noise(CH, CW // 2, 10 * SS))
cells = [top(3), top(8), top(21), side(5), side(14), [np.concatenate(z, 1) for z in zip(tip(4), bark())]]
W, H = 2048, 1024; col = np.zeros((H, W, 3), np.float32); al = np.zeros((H, W), np.float32); nn = np.zeros((H, W, 3), np.float32)
def down(z): h, w = z.shape[:2]; return z.reshape(h // SS, SS, w // SS, SS, -1).mean((1, 3))
for i, (c, a, n, b) in enumerate(cells):
    p = 3; e = np.ones_like(a)
    if i < 5: e[:p * SS] = e[-p * SS:] = 0; e[:, -p * SS:] = 0
    else: e[:, CW // 2 - p * SS:CW // 2] = 0; e[:p * SS, :CW // 2] = 0; e[-p * SS:, :CW // 2] = 0
    a = a * e; x, y = (i % 2) * 1024, (i // 2) * 341; A = down(a); q = (slice(y, y + 341), slice(x, x + 1024)); g = lambda z: down(z * a[..., None]) / np.maximum(A, .003)
    col[q] = g(c); al[q] = A[..., 0]; nn[q] = np.concatenate([g(n), down(b[..., None])], -1)
i = distance_transform_edt(al < .12, return_distances=False, return_indices=True); col = col[i[0], i[1]]; nn[..., :2] = nn[..., :2][i[0], i[1]]
g = col.mean(-1, keepdims=True); col = (g + (col - g) * .82) * np.array([.86, 1., .94]); u8 = lambda z: (np.clip(z, 0, 1) * 255 + .5).astype(np.uint8)
Image.fromarray(np.dstack([u8(col), u8(al)]), 'RGBA').save(out + '/spruce.webp', quality=80, alpha_quality=80, method=6, exact=True)
nx = np.clip(nn[..., :2], -1, 1) * .5 + .5; Image.fromarray(u8(np.dstack([nx, nn[..., 2]]))).save(out + '/spruce_n.webp', quality=76, method=6)
