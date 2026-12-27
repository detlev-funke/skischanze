#!/usr/bin/env python3
"""Springer und Springerin als eine GLB: gleiches Netz, zwei Körper, vier Haltungen des Anzugs als Verschiebung und Normalenkarte.
build_athlete.py <ara3d-data/assets> <zielordner> <haltungen.json von tools/figur.mjs dump> [--neu]"""
import sys, json, struct, os, hashlib
from PIL import Image
from garment import *
root, out, pj = sys.argv[1:4]; m = MH(root); W = reduce_weights(m)[:NV].astype(float); F, FT, fm = faces(m); R = m.A['regions'][:NV]
POS = ['stand', 'crouchLow', 'flug', 'telemark']; Bd = {s: body(m, s) for s in 'mw'}; P, J = Bd['m']; SCALE = 2.0; DM = .06
# ---- Anzug
k = suit_mask(P, J, F, fm); u, G0 = compact(F[k]); X0 = {s: C.hem(G0, cut(m, *Bd[s], F)[u], 30) for s in 'mw'}; L0 = C.lap(G0, len(u)); w0 = W[u]
for _ in range(4): w0 = .5*w0+.5*(L0@w0)
sub = lambda G, A, FT_, UV: C.subdivide(G, A, FT_, UV); ut, T0 = compact(FT[k]); uv0 = m.UV[ut].astype(float)
G1, (Xm, Xw, w1), T1, uv1 = sub(G0, [X0['m'], X0['w'], w0], T0, uv0); n1 = len(Xm); r1 = np.zeros(n1); r1[C.rim(G1, n1).ravel()] = 1; L1 = C.lap(G1, n1); sm = lambda X: X+(.5*(L1@X-X))*(1-r1)[:, None]; Xm, Xw = sm(Xm), sm(Xw)
G2, (X2, w2), T2, uv2 = sub(G1, [Xm, w1], T1, uv1); n2 = len(X2); r2 = np.zeros(n2); r2[C.rim(G2, n2).ravel()] = 1; L2 = C.lap(G2, n2); X2 = X2+(.5*(L2@X2-X2))*(1-r2)[:, None]
# ---- Faltenwurf (dauert etwa eine Minute, wird zwischengespeichert)
def sims():
    poses = json.load(open(pj))['m']; key = hashlib.sha1(open(pj, 'rb').read()+open(os.path.dirname(__file__)+'/cloth.py', 'rb').read()+open(os.path.dirname(__file__)+'/garment.py', 'rb').read()).hexdigest()[:10]; f = f'{os.path.dirname(pj)}/falten_{key}.npz'
    if os.path.exists(f): z = np.load(f); return {q: z[q] for q in POS}, poses
    bk = np.isin(fm, [1, 2, 3, 4, 5, 7, 8, 9]); Pc = calm(m, P, J, F); bu, BG = compact(F[bk]); BG, (BP, BW) = C.subdivide(BG, [Pc[bu], W[bu]]); BT = C.tris(BG); res = {}; sh = [boot(J, S) for S in 'LR']  # die Schäfte halten das Hosenbein auf Abstand
    for bv, bf_, _, bw, _ in sh: BT = np.concatenate([BT, C.tris(bf_)+len(BP)]); BP = np.concatenate([BP, bv+normals(bv, bf_)*.002]); BW = np.concatenate([BW, bw])
    for q in POS:
        s = {'stand': [1.015, 1.03, 1.015], 'flug': [1.0, 1.012, 1.0], 'crouchLow': [1.015, 1.03, 1.015], 'telemark': [1.015, 1.03, 1.015]}[q]; wd = np.array([0, .45, -1.])*22 if q == 'flug' else None; c1 = C.Cloth(G1, Xm*s, r1); c2 = C.Cloth(G2, X2*s, r2)
        M = mats(poses, q); b = lbs(M, BW, BP); bn = C.vnorm(b, BT); x = lbs(M, w1, Xm); dm = .024 if q == 'flug' else .04; y = c1.run(x, b, bn, 50, wd, it=10, log=q, dmax=dm); _, (D2,) = C.subdivide(G1, [y-x]); res[q] = c2.run(lbs(M, w2, X2)+D2, b, bn, 30, wd, it=10, log=q, dmax=dm)
    np.savez(f, **res); return res, poses
Y, poses = sims(); n0 = C.vnorm(Xm, C.tris(G1)); D = {}; TILE = 1024; tiles = []
UVR = [uv1[:, 0].min()-.004, uv1[:, 0].max()+.004, uv1[:, 1].min()-.004, uv1[:, 1].max()+.004]; cu = lambda t: np.stack([(t[:, 0]-UVR[0])/(UVR[1]-UVR[0]), (t[:, 1]-UVR[2])/(UVR[3]-UVR[2])], 1); cv1, cv2 = cu(uv1), cu(uv2)
N0s = n0.copy()
for _ in range(3): N0s = N0s+L1@N0s; N0s /= np.linalg.norm(N0s, axis=1, keepdims=True)
_, (N02,) = C.subdivide(G1, [N0s]); t2g = np.zeros(len(uv2), int); t2g[T2.ravel()] = G2.ravel()
for q in POS:
    M = mats(poses, q); y = Y[q]; X = unlbs(M, w2, y); D[q] = X[:n1]-Xm; A = np.einsum('vb,bij->vij', w2, M)[:, :3, :3]; nb = np.einsum('vij,vj->vi', A, N02); nb /= np.linalg.norm(nb, axis=1, keepdims=True); nf = C.vnorm(y, C.tris(G2)); base = lbs(M, w2, X2)
    for _ in range(3): base = L2@base
    tr, tt = C.tris(G2), C.tris(T2); e1, e2 = base[tr[:, 1]]-base[tr[:, 0]], base[tr[:, 2]]-base[tr[:, 0]]; d1, d2 = cv2[tt[:, 1]]-cv2[tt[:, 0]], cv2[tt[:, 2]]-cv2[tt[:, 0]]; det = d1[:, 0]*d2[:, 1]-d2[:, 0]*d1[:, 1]
    gu = (e1*d2[:, 1:2]-e2*d1[:, 1:2])*np.sign(det)[:, None]; gv = (e2*d1[:, 0:1]-e1*d2[:, 0:1])*np.sign(det)[:, None]; acc = lambda g: np.stack([np.bincount(tt.ravel(), np.repeat(g[:, i], 3), len(cv2)) for i in range(3)], 1)
    nn = nb[t2g]; ortho = lambda v: (lambda w: w/np.maximum(1e-12, np.linalg.norm(w, axis=1, keepdims=True)))(v-nn*(v*nn).sum(1, keepdims=True)); Tu, Tv = ortho(acc(gu)), ortho(acc(gv)); ff = nf[t2g]
    cav = np.zeros(n2); z = y.copy()
    for _ in range(14): z = L2@z
    cav = np.clip(.5+((y-z)*nf).sum(1)/.010, 0, 1)
    img, mk = C.bake(TILE, cv2, T2, np.stack([(ff*Tu).sum(1), (ff*Tv).sum(1), cav[t2g]*2-1], 1)[C.tris(T2)]); img[~mk] = 0; tiles.append(np.clip(img*127.5+127.5, 0, 255).astype(np.uint8))
    print(q, 'Verschiebung bis', np.abs(D[q]).max().round(3), 'Normalen', np.abs(img[mk][:, :2]).mean().round(3))
atlas = np.concatenate([np.concatenate(tiles[:2], 1), np.concatenate(tiles[2:], 1)]); Image.fromarray(atlas).save(out+'/suit_n.webp', quality=80, method=6)  # oben: Stand, Hocke; unten: Flug, Telemark; v läuft je Kachel nach unten
Xm = Xm+D['stand']; Xw = Xw+D['stand']; DD = [D[q]-D['stand'] for q in POS[1:]]
# ---- Leibchen: eigene Lage über dem Rumpf, darunter weicht der Anzug zurück
y0, ax0, ar = X0['m'][:, 1], abs(X0['m'][:, 0]), w0[:, [names.index(b+S) for b in ('arm', 'fore', 'hand') for S in 'LR']].sum(1) > .5
inb = (y0 > 1.055) & ~ar & (ax0 < np.interp(y0, [1.20, 1.30, 1.38, 1.60], [.40, .172, .146, .140])) & ~((np.hypot(ax0, (X0['m'][:, 2]-J['neck'][2]-.01)*.9) < .073) & (y0 > 1.40)) & (y0 < np.interp(ax0, [.03, .07], [1.475, 1.7]))
bf0 = inb[G0].all(1); nf0 = len(G0); bf = np.tile(bf0, 4); ub, GB = compact(G1[bf]); bn = {}
hull = lambda X: C.hem(GB, X[ub]+C.vnorm(X, C.tris(G1))[ub]*.0085, 16); LB = C.lap(GB, len(ub)); rb = np.zeros(len(ub), bool); rb[C.rim(GB, len(ub)).ravel()] = True
def soft(X, it):
    for _ in range(it): X = np.where(rb[:, None], X, .5*X+.5*(LB@X))
    return X
Bm, Bw = soft(hull(Xm), 4), soft(hull(Xw), 4); BD = [soft(d[ub], 3) for d in DD]; cov = np.zeros(n1); cov[ub] = 1; ed = np.zeros(n1); ed[ub[rb]] = 1
ed = np.maximum(ed, (L1@ed > .3)*1.)
push = (cov*(1-ed))[:, None]*.009
# ---- Haut: Gesicht und Hals, der Rest steckt unter Helm und Brille
c = m.UV[FT].mean(1); ctr = P[F].mean(1); isl = (c[:, 0] > .75) & (c[:, 1] < .15) | (c[:, 0] < .16) & (abs(c[:, 1]-.59) < .06); back = ctr[:, 2] < J['head'][2]+.02
sk = np.isin(fm, [0, 1]) & ~isl & (ctr[:, 1] < np.where(back, 1.60, 1.672)) & ~((abs(ctr[:, 0]) > .072) & (ctr[:, 1] > 1.58))
# ---- Handschuhe
d = np.minimum(*(np.linalg.norm(P-J[f'hand{S}'], axis=1) for S in 'LR')); glF = (fm == 6) | ((fm == 5) & (d[F].min(1) < .055)); isH = R == 6
glove = lambda P: smooth(P+normals(P, F)*.0032, F, 2, .5, isH)
# ---- Ausgabe
class B:
    def __init__(s): s.b = bytearray(); s.v, s.a = [], []
    def add(s, x, t, tg=None, mm=False, nz=False):
        while len(s.b) % 4: s.b.append(0)
        pad = {('int8', 'VEC3'): 4, ('int16', 'VEC3'): 8}.get((x.dtype.name, t)); n = len(x)
        if pad: q = np.zeros((n, 4), x.dtype); q[:, :3] = x; raw = q
        else: raw = x
        s.v.append({'buffer': 0, 'byteOffset': len(s.b), 'byteLength': raw.nbytes, **({'target': tg} if tg else {}), **({'byteStride': pad} if pad else {})}); s.b += raw.tobytes()
        ct = {'float32': 5126, 'uint16': 5123, 'uint8': 5121, 'uint32': 5125, 'int8': 5120, 'int16': 5122}[x.dtype.name]; s.a.append({'bufferView': len(s.v)-1, 'componentType': ct, 'count': n, 'type': t, **({'normalized': True} if nz else {}), **({'min': x.min(0).tolist(), 'max': x.max(0).tolist()} if mm else {})}); return len(s.a)-1
b = B(); meshes = []; i16 = lambda X: np.round(X/SCALE*32767).astype(np.int16); i8 = lambda X: np.round(np.clip(X, -1, 1)*127).astype(np.int8)
def part(name, G, T, uvs, Pm, Pw, Nm, Nw, w, deltas=(), extra=None):
    key = np.stack([G.ravel(), T.ravel()], 1); q, ix = np.unique(key, axis=0, return_inverse=True); ix = ix.reshape(-1, 4); a, t = q[:, 0], q[:, 1]; w = w[a]; o = np.argsort(-w, 1)[:, :4]; wv = np.take_along_axis(w, o, 1); wv /= wv.sum(1, keepdims=True); wi = np.round(wv*255).astype(int); wi[:, 0] += 255-wi.sum(1)
    at = {'POSITION': b.add(i16(Pm[a]), 'VEC3', 34962, True, True), 'NORMAL': b.add(i8(Nm[a]), 'VEC3', 34962, nz=True), 'TEXCOORD_0': b.add(np.round(np.clip(uvs[t], 0, 1)*65535).astype(np.uint16), 'VEC2', 34962, nz=True), 'JOINTS_0': b.add(o.astype(np.uint8), 'VEC4', 34962), 'WEIGHTS_0': b.add(wi.astype(np.uint8), 'VEC4', 34962, nz=True), '_PW': b.add(i16(Pw[a]), 'VEC3', 34962, nz=True), '_NW': b.add(i8(Nw[a]), 'VEC3', 34962, nz=True)}
    for i, d in enumerate(deltas): at[f'_M{i+1}'] = b.add(i8(d[a]/DM), 'VEC3', 34962, nz=True)
    if extra is not None: at['_INFO'] = b.add(i16(extra[a]*4), 'VEC4', 34962, nz=True)
    tri = np.concatenate([ix[:, [0, 1, 2]], ix[:, [0, 2, 3]]]).astype(np.uint16); tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]; meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': b.add(tri.ravel(), 'SCALAR', 34963)}]}); print(name, len(a), 'Punkte', len(tri), 'Dreiecke')
nS = lambda X: (lambda n: n)(None)
def even(X, it=3):
    n = C.vnorm(X, C.tris(G1))
    for _ in range(it): n = n+L1@n; n /= np.linalg.norm(n, axis=1, keepdims=True)
    return n
Nm, Nw = N0s, even(Xw-D['stand']); part('suit', G1, T1, cv1, Xm-Nm*push, Xw-Nw*push, Nm, Nw, w1, DD); part('bib', GB, T1[bf], cv1, Bm, Bw, Nm[ub], Nw[ub], w1[ub], BD)
rect = []; tuv = m.UV.astype(float).copy(); fs = sk & (c[:, 0] > .62); ns = sk & ~fs; box = lambda f: (lambda q: [q[:, 0].min()-.003, q[:, 1].min()-.003, q[:, 0].max()+.003, q[:, 1].max()+.003])(m.UV[FT[f]].reshape(-1, 2)); bA, bB = box(fs), box(ns); hA = .82
tuv2 = np.concatenate([np.stack([(tuv[:, 1]-bA[1])/(bA[3]-bA[1]), (tuv[:, 0]-bA[0])/(bA[2]-bA[0])*hA], 1), np.stack([(tuv[:, 0]-bB[0])/(bB[2]-bB[0]), hA+(tuv[:, 1]-bB[1])/(bB[3]-bB[1])*(1-hA)], 1)]); FTs = np.where(fs[:, None], FT, FT+len(tuv))
for s, f in (('m', 'skin_young_caucasian_male2'), ('w', 'skin_young_caucasian_female2')):
    im = Image.open(f'{root}/textures/{f}.jpg').convert('RGB'); z = im.size[0]; cr = lambda q: im.crop((int(q[0]*z), int((1-q[3])*z), int(q[2]*z), int((1-q[1])*z))); SZ = 640
    a_ = cr(bA).transpose(Image.TRANSPOSE).transpose(Image.ROTATE_180).transpose(Image.FLIP_LEFT_RIGHT)  # Gesicht aufrecht: u = v der Vorlage, v = u der Vorlage
    a_ = Image.fromarray(np.asarray(cr(bA))[::-1].transpose(1, 0, 2)); o = Image.new('RGB', (SZ, SZ)); o.paste(a_.resize((SZ, round(SZ*hA)), Image.LANCZOS), (0, 0)); o.paste(Image.fromarray(np.asarray(cr(bB))[::-1]).resize((SZ, SZ-round(SZ*hA)), Image.LANCZOS), (0, round(SZ*hA))); o.save(f"{out}/skin{'_w' if s == 'w' else ''}.webp", quality=84, method=6)
Pw = Bd['w'][0]; part('skin', F[sk], FTs[sk], tuv2, P, Pw, normals(P, F), normals(Pw, F), W); gm, gw = glove(P), glove(Pw); part('glove', F[glF], FT[glF], m.UV, gm, gw, normals(gm, F), normals(gw, F), W)
bt = {s: [boot(Bd[s][1], S) for S in 'LR'] for s in 'mw'}; cat = lambda s, i: np.concatenate([bt[s][0][i], bt[s][1][i]]); nb = len(bt['m'][0][0]); FB = np.concatenate([bt['m'][0][1], bt['m'][1][1]+nb]); na = 32; T_ = FB.copy(); uvb = cat('m', 2); wrap = (np.ptp(uvb[FB][:, :, 0], axis=1) > .5); uvx = np.concatenate([uvb, uvb+[1, 0]]); T_[wrap] = np.where(uvb[FB[wrap]][:, :, 0] < .5, FB[wrap]+len(uvb), FB[wrap]); Vm, Vw = cat('m', 0), cat('w', 0)
def boot_nrm(V): return normals(V, FB)
part('boot', FB, T_, uvx*[.5, 1], Vm, Vw, boot_nrm(Vm), boot_nrm(Vw), cat('m', 3), extra=cat('m', 4))
nodes = [{'name': 'm_'+q['name'], 'mesh': i} for i, q in enumerate(meshes)]; jt = lambda s: {k_: v.round(5).tolist() for k_, v in Bd[s][1].items()}
g = {'asset': {'version': '2.0', 'copyright': 'CC0 MakeHuman base mesh'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'extras': {'scale': SCALE, 'morph': DM, 'm': jt('m'), 'w': jt('w')}, 'accessors': b.a, 'bufferViews': b.v, 'buffers': [{'byteLength': len(b.b)}]}
js = json.dumps(g, separators=(',', ':')).encode(); js += b' '*(-len(js) % 4); bb = bytes(b.b)+b'\0'*(-len(b.b) % 4)
open(out+'/athlete.glb', 'wb').write(struct.pack('<III', 0x46546C67, 2, 28+len(js)+len(bb))+struct.pack('<II', len(js), 0x4E4F534A)+js+struct.pack('<II', len(bb), 0x004E4942)+bb); print({f: os.path.getsize(out+'/'+f) for f in ('athlete.glb', 'suit_n.webp', 'skin.webp', 'skin_w.webp')})
