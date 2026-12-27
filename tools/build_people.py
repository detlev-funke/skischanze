#!/usr/bin/env python3
"""Zuschauer: zehn schlichte 3D-Figuren in Winterkleidung aus dem CC0-Grundkörper, vier Haltungen als Knochenmatrizen. Das Spiel rendert daraus beim Laden
auch die Fernbilder. build_people.py <ara3d-data/assets> <zielordner>  ->  crowd.glb, crowd.webp (Gesichter)"""
import sys, json, struct, os
from PIL import Image
from mh import *
root, out = sys.argv[1:3]; m = MH(root); ni = names.index
SK = ['young_caucasian_male2', 'middleage_caucasian_male', 'young_caucasian_female2', 'middleage_caucasian_female', 'old_caucasian_male', 'old_caucasian_female', 'young_asian_male', 'young_african_female']
SKIN, JACKET, HAT, PANTS, DARK, HAIR, PACK, SCARF, EYE = range(9)  # wie cloth() in crowd.ts
# Geschlecht, Alter, Herkunft, Gewicht, Größe, Haut, Jackenlänge unter Hüfte, Bausch, Mütze, Schal, Rucksack, Haar, Kopf
T = [dict(s='male', a='young', k=0, h=1.80, lo=.10, p=.030, hat='bommel'), dict(s='male', a='young', old=.5, w=.7, k=1, h=1.76, lo=.24, p=.034, hat='kappe'),
     dict(s='female', a='young', k=2, h=1.68, lo=.07, p=.036, hat='bommel', hair='lang'), dict(s='female', a='young', old=.4, k=3, h=1.65, lo=.36, p=.026, hat='band', hair='bob', scarf=1),
     dict(s='male', a='child', k=0, h=1.22, lo=.08, p=.030, hat='bommel', scarf=1), dict(s='female', a='child', k=2, h=1.34, lo=.10, p=.030, hat='muetze', hair='lang'),
     dict(s='male', a='old', w=.5, k=4, h=1.73, lo=.26, p=.030, hat='muetze', scarf=1), dict(s='female', a='old', w=.4, k=5, h=1.60, lo=.40, p=.028, hat='muetze', scarf=1),
     dict(s='male', a='young', r='asian', k=6, h=1.75, lo=.12, p=.032, hat='kapuze', pack=1), dict(s='female', a='young', r='african', k=7, h=1.70, lo=.10, p=.034, hat='muetze', pack=1, hair='bob')]
im = Image.new('RGB', (128*len(SK), 256)); U0, U1, V0, V1 = .640, .992, .148, .826
for i, k in enumerate(SK): t = Image.open(f'{root}/textures/skin_{k}.jpg').convert('RGB'); z = t.size[0]; im.paste(t.crop((int(U0*z), int((1-V1)*z), int(U1*z), int((1-V0)*z))).resize((128, 256), Image.LANCZOS), (i*128, 0))
im.save(out+'/crowd.webp', quality=80, method=6)
def quat(a, b):
    a, b = a/np.linalg.norm(a), b/np.linalg.norm(b); v = np.cross(a, b); c = a@b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3)+K+K@K/(1+c+1e-9)
def pose(J, arms, lean=0):
    """Matrizen (Ruhelage -> Haltung): Beine senkrecht, Arme nach Richtungen."""
    G = {}; R = {k: np.eye(3) for k in names}; c, s = np.cos(lean), np.sin(lean); L = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    for k in ('spine', 'chest', 'neck', 'head', 'clavL', 'clavR'): R[k] = L
    for S, x in (('L', 1), ('R', -1)):
        R['thigh'+S] = quat(J['shin'+S]-J['thigh'+S], np.array([.035*x, -1, .03])); R['shin'+S] = quat(J['foot'+S]-J['shin'+S], np.array([.0*x, -1, -.05])); a, f = arms['LR'.index(S)]
        R['arm'+S] = L@quat(J['fore'+S]-J['arm'+S], np.array(a)*[x, 1, 1]); R['fore'+S] = L@quat(J['hand'+S]-J['fore'+S], np.array(f)*[x, 1, 1]); R['hand'+S] = R['fore'+S]
    P = {'hips': J['hips'].copy()}; 
    for k in names[1:]:
        p = PAR[k]; P[k] = P[p]+R[p]@(J[k]-J[p])
    drop = J['footL'][1]-P['footL'][1]
    return np.stack([np.c_[R[k], P[k]-R[k]@J[k]+[0, drop, 0]] for k in names])
A = {'ruhe': [([.20, -1, .10], [-.10, -.75, .62]), ([.22, -1, .04], [-.02, -1, .32])], 'klatsch': [([.32, -.72, .42], [-.52, .34, .92]), ([.32, -.72, .42], [-.52, .34, .92])], 'jubel': [([.50, .80, .16], [.10, 1, .22]), ([.42, .86, .10], [.20, 1, .10])], 'fahne': [([.22, -1, .06], [-.05, -.95, .4]), ([.36, .62, .42], [.10, 1, .36])]}
PO, IDX, MX, info = [], [], [], []; base = 0
for ti, t in enumerate(T):
    s, a = t['s'], t['a']; w = t.get('w', 0); R_ = t.get('r', 'caucasian'); o = t.get('old', 0); mix = {}
    for ag, f in ((a, 1-o), ('old', o)):
        if f: mix |= {f'macrodetails/{R_}-{s}-{ag}': f, f'macrodetails/universal-{s}-{ag}-averagemuscle-averageweight': f*(1-w), f'macrodetails/universal-{s}-{ag}-averagemuscle-maxweight': f*w}
    P = m.shape({k: v for k, v in mix.items() if v and k in m.tm['targets']}); q = m.proxy(P, 'proxies/body_proxy741.pack'); yF, top = q['P'][:, 1].min(), q['P'][:, 1].max(); SC = t['h']/(top-yF); cv = lambda x: (x-[0, yF, 0])*SC; V = cv(q['P']); J = {k: cv(m.joint(P, v)) for k, v in BN.items()}; F = q['F'].astype(int)
    inv = {v: k for k, v in BN.items()}
    def owner(b):
        while b is not None:
            if b in inv: return ni(inv[b])
            b = m.parent[m.bones.index(b)]
        return 0
    W = np.zeros((len(V), len(names)))
    for i, b in enumerate(m.bones): W[:, owner(b)] += q['W'][:, i]
    W /= W.sum(1, keepdims=True); own = W.argmax(1); g = lambda *k: np.isin(own, [ni(x) for x in k]); LR = lambda *k: g(*[x+S for x in k for S in 'LR']); hd = t['h']/1.76
    N = normals(V, F); arm = LR('arm', 'fore'); tor = g('hips', 'spine', 'chest') | LR('clav'); leg = LR('thigh', 'shin'); neck = g('neck'); hand = LR('hand'); ft = LR('foot'); puff = t['p']*hd
    J_ = smooth(V+N*puff*1.2, F, 5, .5, tor | arm | neck); nj = normals(J_, F); J_ += nj*puff*np.where(tor, .8, .45)[:, None]
    L_ = smooth(V+N*.02*hd, F, 3, .5, leg | g('hips')); L_ += normals(L_, F)*.012*hd; H_ = smooth(V+N*.022*hd, F, 1, .4, hand | arm); S_ = smooth(V+N*.018*hd, F, 2, .5, ft); S_[:, 1] = np.maximum(S_[:, 1], 0)
    for S in 'LR':  # Bündchen: Ärmel endet in einer Ebene vor dem Handgelenk, mit Spielraum
        el, b_ = J['fore'+S], J['hand'+S]; d = (b_-el)/np.linalg.norm(b_-el); q_ = (J_-el)@d/np.linalg.norm(b_-el); k = g('fore'+S, 'hand'+S) & (q_ > .86); ax_ = el+np.outer(q_, d)*np.linalg.norm(b_-el); J_[k] = (lambda v: v/np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)*.041*hd)(J_[k]-ax_[k])+el+d*np.linalg.norm(b_-el)*np.minimum(q_[k], .97)[:, None]
    fo = own[F]; mj = lambda *k: (np.isin(fo, [ni(x) for x in k]).sum(1) >= 2); L2 = lambda *k: [x+S for x in k for S in 'LR']; hipY = J['thighL'][1]
    fh = mj('head'); fn = ~fh & mj('neck'); fhand = mj(*L2('hand')); ffoot = mj(*L2('foot')); fleg = mj(*L2('thigh', 'shin')) | (mj('hips') & (V[F][:, :, 1].mean(1) < hipY+.02)); fj = ~(fh | fn | fhand | ffoot | fleg)
    parts = []; uv0 = (q['UV']-[U0, V0])/[U1-U0, V1-V0]; uvS = np.stack([(np.clip(uv0[:, 0], .01, .99)+t['k'])/len(SK), 1-np.clip(uv0[:, 1], .005, .995)], 1)
    def add(X, Fx, kind, Wx, uv=None, FTx=None, ao=None):
        X, Fx = np.asarray(X, float), np.asarray(Fx, int)
        if len(X) != len(V): c_ = X[Fx].mean(1); n_ = np.cross(X[Fx[:, 2]]-X[Fx[:, 0]], X[Fx[:, 3]]-X[Fx[:, 1]]); c0 = X.mean(0) if kind != SCARF or len(X) > 20 else X.mean(0)-[0, 0, 1]; Fx = Fx if (n_*(c_-c0)*[1, .3, 1]).sum() > 0 else Fx[:, ::-1]  # Außenseite nach außen
        parts.append((np.asarray(X, float), np.asarray(Fx, int), kind, np.asarray(Wx, float), uv, FTx, ao))
    one = lambda n, k: np.tile(np.eye(len(names))[ni(k)], (n, 1))
    def loft(rings, close=False):
        X = np.concatenate(rings); n = len(rings[0]); Fx = [[i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j] for i in range(len(rings)-1) for j in range(n)]; return X, np.array(Fx)
    an = np.arange(16)/16*2*np.pi; ring = lambda c, rx, rz, y, wob=0: np.stack([c[0]+np.sin(an)*rx*(1+wob*np.sin(an*3+ti)), np.full(16, y), c[1]+np.cos(an)*rz], 1)
    add(V, F[fh | fn], SKIN, W, uvS, q['FT'][fh | fn]); add(J_, F[fj | fn], JACKET, W)
    for S in 'LR':
        c = cv(m.joint(P, 'eye.'+S)); r_ = .0125*hd; rs = [np.stack([c[0]+np.cos(an[::2])*np.sin(e)*r_, c[1]+np.sin(an[::2])*np.sin(e)*r_, np.full(8, c[2]+np.cos(e)*r_)], 1) for e in (.02, .50, .52, 1.3)]; X, Fx = loft(rs); add(X, Fx, EYE, one(len(X), 'head'), ao=np.repeat([.12, .25, 1, .8], 8))
    add(L_, F[fleg | (mj('hips'))], PANTS, W); add(H_, F[fhand], DARK, W); add(S_, F[ffoot], DARK, W)
    # Jackensaum: Ring um Hüfte und Oberschenkel, je nach Länge
    wy = J['spine'][1]; body = J_[(abs(J_[:, 1]-wy) < .07*hd) & tor]; hb = L_[(abs(L_[:, 1]-hipY) < .10*hd) & (leg | g('hips'))]; cx = (0, (hb[:, 2].max()+hb[:, 2].min())/2); hx, hz = abs(hb[:, 0]).max()+.012, (hb[:, 2].max()-hb[:, 2].min())/2+.014; wx, wz = abs(body[:, 0]).max()*.99, (body[:, 2].max()-body[:, 2].min())/2*.99; cw = (0, (body[:, 2].max()+body[:, 2].min())/2)
    lo = t['lo']*hd; rs = [ring(cw, wx*.97, wz*.97, wy+.03*hd), ring(cx, hx*.98, hz*.98, hipY+.07*hd, .01), ring(cx, hx*1.02, hz*1.02, hipY-lo*.3, .015), ring(cx, hx*(1.03+lo*.25), hz*(1.05+lo*.35), hipY-lo, .03), ring(cx, hx*(.94+lo*.2), hz*(.95+lo*.3), hipY-lo+.004, .03)]
    X, Fx = loft(rs); w_ = one(len(X), 'hips'); fr = np.clip((hipY-X[:, 1])/.4, 0, .5); lw = np.clip(.5+X[:, 0]/.16, 0, 1); w_ = w_*(1-fr)[:, None]+np.eye(len(names))[ni('thighL')]*(fr*lw)[:, None]+np.eye(len(names))[ni('thighR')]*(fr*(1-lw))[:, None]; add(X, Fx[:, ::-1], JACKET, w_)
    # Kragen
    nk = V[neck]; nc = (0, nk[:, 2].mean()); nr = abs(nk[:, 0]).max()+.020*hd; ny = J['neck'][1]; X, Fx = loft([ring(nc, nr*1.30, nr*1.30, ny-.045*hd), ring(nc, nr*1.10, nr*1.12, ny+.02*hd), ring((0, nc[1]+.006), nr*1.10, nr*1.14, ny+.055*hd), ring((0, nc[1]+.006), nr*.96, nr*1.0, ny+.053*hd)]); add(X, Fx[:, ::-1], JACKET, one(len(X), 'neck')*.5+one(len(X), 'chest')*.5)
    if t.get('scarf'):
        X, Fx = loft([ring(nc, nr*r, nr*r*1.04, ny+y*hd, .03) for r, y in ((1.06, -.02), (1.40, -.012), (1.50, .018), (1.40, .048), (1.10, .056))]); add(X, Fx[:, ::-1], SCARF, one(len(X), 'neck')*.4+one(len(X), 'chest')*.6)
        z0 = J_[tor & (abs(J_[:, 0]) < .06)][:, 2].max(); e = [np.array([[x, y*hd+ny, z] for x in (.02*hd, .085*hd)]) for y, z in ((.0, nc[1]+nr*1.35), (-.09, z0+.012), (-.20, z0+.022), (-.30, z0+.016))]; X = np.concatenate(e); add(np.concatenate([X, X+[0, 0, -.012]]), [[0+i*2, 1+i*2, 3+i*2, 2+i*2] for i in range(3)], SCARF, one(16, 'chest'))
    # Kopfbedeckung
    hv = V[g('head')]; hc = np.array([0, 0, (hv[:, 2].max()*.80+hv[:, 2].min())/2]); r = np.array([abs(hv[hv[:, 1] > top*0+J['head'][1]+.07*hd][:, 0]).max(), 0, (hv[:, 2].max()*.86-hv[:, 2].min())/2]); ht = hv[:, 1].max(); brow = ht-.105*hd*(1.1 if a == 'child' else 1)
    def cap(y0, y1, k, front=0., sag=1., rows=6, tilt=.18):
        rs = []
        for i in range(rows+1): v = i/rows; e = np.cos(v*np.pi/2*.985)**.62; rs.append(np.stack([hc[0]+np.sin(an)*(r[0]+k)*e, y0+(y1-y0)*np.sin(v*np.pi/2)+np.cos(an)*front*(1-v), hc[2]+np.cos(an)*(r[2]+k)*e-tilt*v*.05], 1))
        return loft(rs)
    kind = t['hat']
    if kind in ('bommel', 'muetze', 'kappe'):
        X, Fx = cap(brow, ht+(.035 if kind != 'kappe' else .018)*hd, .010*hd, .012*hd); add(X, Fx[:, ::-1], HAT, one(len(X), 'head'))
        if kind != 'kappe': X, Fx = loft([ring((0, hc[2]), (r[0]+.012*hd), r[2]+.012*hd, brow-.004*hd), ring((0, hc[2]), r[0]+.020*hd, r[2]+.020*hd, brow+.004*hd), ring((0, hc[2]), r[0]+.020*hd, r[2]+.020*hd, brow+.036*hd), ring((0, hc[2]), r[0]+.008*hd, r[2]+.008*hd, brow+.042*hd)]); X[:, 1] += np.tile(np.cos(an), 4)*.012*hd; add(X, Fx[:, ::-1], HAT, one(len(X), 'head'))
        else: b_ = np.linspace(-1.05, 1.05, 9); X = np.concatenate([np.stack([np.sin(b_)*(r[0]+.012), np.full(9, brow+.012), hc[2]+np.cos(b_)*(r[2]+.012)], 1), np.stack([np.sin(b_)*(r[0]+.004), brow+.004-.02*np.cos(b_), hc[2]+np.cos(b_)*(r[2]+.012)+.065*np.cos(b_*1.35).clip(0)], 1)]); add(X, [[i, i+9, i+10, i+1] for i in range(8)], DARK, one(18, 'head'))
        if kind == 'bommel': c = np.array([0, ht+.060*hd, hc[2]-.012]); rs = [np.stack([c[0]+np.sin(an[::2])*.036*hd*np.cos(e), np.full(8, c[1]+.034*hd*np.sin(e)), c[2]+np.cos(an[::2])*.036*hd*np.cos(e)], 1) for e in np.linspace(-1.4, 1.5, 6)]; X, Fx = loft(rs); add(X, Fx[:, ::-1], SCARF, one(len(X), 'head'))
    if kind == 'band': X, Fx = loft([ring((0, hc[2]), r[0]+k*hd, r[2]+k*hd, brow+y*hd) for k, y in ((.006, -.01), (.016, 0), (.016, .05), (.006, .06))]); X[:, 1] += np.tile(np.cos(an), 4)*.014*hd; add(X, Fx[:, ::-1], HAT, one(len(X), 'head')); X, Fx = cap(brow+.02*hd, ht+.018*hd, .008*hd); add(X, Fx[:, ::-1], HAIR, one(len(X), 'head'))
    if kind == 'kapuze': # Kapuze: Schale um den Kopf, vorn offen
        rs = []
        for i in range(7):
            v = i/6; b_ = np.linspace(-2.25, 2.25, 16)+np.pi; e = -.72+v*2.25; rs.append(np.stack([np.sin(b_)*(r[0]+.040*hd)*np.cos(e), np.full(16, J['head'][1]+.075*hd+np.sin(e)*(.150*hd)), hc[2]-.012+np.cos(b_)*(r[2]+.030*hd)*np.cos(e)], 1))
        X = np.concatenate(rs); Fx = [[i*16+j, i*16+j+1, (i+1)*16+j+1, (i+1)*16+j] for i in range(6) for j in range(15)]; add(X, np.array(Fx)[:, ::-1], JACKET, one(len(X), 'head')); X, Fx = cap(brow+.015, ht+.008, .004); add(X, Fx[:, ::-1], HAIR, one(len(X), 'head'))
    if t.get('hair'):
        L = {'lang': .30, 'bob': .13}[t['hair']]*hd; b_ = np.linspace(-1.75, 1.75, 12)+np.pi; rs = [np.stack([np.sin(b_)*(r[0]+k*hd), np.full(12, brow+.03*hd-(.09*hd+L)*v), hc[2]+np.cos(b_)*(r[2]+k*hd)-z*hd], 1) for v, k, z in ((0, .004, 0), (.3, .016, 0), (.6, .020, .012), (.85, .010, .030), (1, -.012, .036))]
        X = np.concatenate(rs); Fx = [[i*12+j, i*12+j+1, (i+1)*12+j+1, (i+1)*12+j] for i in range(4) for j in range(11)]; add(X, np.array(Fx)[:, ::-1], HAIR, one(len(X), 'head')*.7+one(len(X), 'chest')*.3)
    if t.get('pack'):
        z0 = J_[tor & (abs(J_[:, 0]) < .1)][:, 2].min(); y1 = J['chest'][1]+.22*hd; an8 = np.arange(12)/12*2*np.pi; sq = lambda q_, p_=.5: np.sign(q_)*np.abs(q_)**p_; rs = [np.stack([sq(np.sin(an8))*.155*k, np.full(12, y1-y), z0-.055+sq(np.cos(an8))*.085*k], 1) for y, k in ((-.02, .3), (0, .8), (.05, 1), (.30, 1.06), (.40, .95), (.42, .4))]; X, Fx = loft(rs); add(X, Fx, PACK, one(len(X), 'chest'))
        for x in (-1, 1): e = []; [e.append(np.array([[x*(.115+d), y, z] for d in (-.022, .022)])) for y, z in ((y1-.02, z0-.02), (y1+.045, z0+.10), (y1+.03, z0+.20), (y1-.09, z0+.285), (y1-.26, z0+.27), (y1-.34, z0+.12))]; X = np.concatenate(e); fr_ = J_[tor]; X[:, 2] = np.where(np.arange(12) > 5, [fr_[np.argmin(np.hypot(fr_[:, 0]-p[0], fr_[:, 1]-p[1])+(fr_[:, 2] < J['chest'][2])*1)][2]+.012 for p in X], X[:, 2]); add(X, [[i*2, i*2+1, i*2+3, i*2+2] for i in range(5)], PACK, one(12, 'chest'))
    n0 = base
    for X, Fx, kind_, Wx, uv, FTx, ao in parts:
        key = np.stack([Fx.ravel(), (FTx if uv is not None else Fx).ravel()], 1); u, ix = np.unique(key, axis=0, return_inverse=True); ix = ix.reshape(-1, 4); Xv = X[u[:, 0]]; Wv = Wx[u[:, 0]]; oo = np.argsort(-Wv, 1)[:, :4]; wv = np.take_along_axis(Wv, oo, 1); wv = wv/wv.sum(1, keepdims=True); wi = np.round(wv*255).astype(int); wi[:, 0] += 255-wi.sum(1)
        uvv = uv[u[:, 1]] if uv is not None else np.zeros((len(Xv), 2)); y = Xv[:, 1]; under = 1-.35*np.clip((hipY+.02-y)/.2, 0, 1)*(kind_ == PANTS)*np.clip((y-hipY+.45)/.3, 0, 1) if kind_ == PANTS else np.ones(len(Xv)); under = under*np.where((kind_ == SKIN) & (Xv[:, 1] < J['head'][1]-.03*hd), .6, 1)
        under = under if ao is None else ao[u[:, 0]]; PO.append((Xv, oo.astype(np.uint8), wi.astype(np.uint8), uvv, np.stack([np.full(len(Xv), kind_), np.round(under*255)], 1).astype(np.uint8))); tr = np.concatenate([ix[:, [0, 1, 2]], ix[:, [0, 2, 3]]]); tr = tr[(tr[:, 0] != tr[:, 1]) & (tr[:, 1] != tr[:, 2]) & (tr[:, 0] != tr[:, 2])]; IDX.append(tr+base-n0); base += len(Xv)
    nt = sum(len(x) for x in IDX)*3-(sum(q_['nt'] for q_ in info)); info.append(dict(v0=n0, n=base-n0, i0=sum(q_['nt'] for q_ in info), nt=nt, h=t['h'], head=round(float(ht), 3), hand=[round(float(x), 3) for x in J['handR']])); print(ti, t['s'], t['a'], 'Punkte', base-n0, 'Dreiecke', nt//3)
    MX.append(np.stack([pose(J, A[k], l) for k, l in (('ruhe', .03), ('klatsch', .05), ('jubel', -.06), ('fahne', 0))]))
cat = lambda i: np.concatenate([p[i] for p in PO]); b = bytearray(); bv, ac = [], []
def put(x, t, nz=False):
    while len(b) % 4: b.append(0)
    raw = x; st = None
    if x.dtype == np.int16 and t == 'VEC3': raw = np.zeros((len(x), 4), np.int16); raw[:, :3] = x; st = 8
    if x.dtype == np.uint8 and t == 'VEC2': raw = np.zeros((len(x), 4), np.uint8); raw[:, :2] = x; st = 4
    bv.append({'buffer': 0, 'byteOffset': len(b), 'byteLength': raw.nbytes, **({'byteStride': st} if st else {})}); b.extend(raw.tobytes()); ac.append({'bufferView': len(bv)-1, 'componentType': {'float32': 5126, 'uint16': 5123, 'uint8': 5121, 'int16': 5122}[x.dtype.name], 'count': len(x), 'type': t, **({'normalized': True} if nz else {}), **({'min': x.min(0).tolist(), 'max': x.max(0).tolist()} if t == 'VEC3' else {})}); return len(ac)-1
at = {'POSITION': put(np.round(cat(0)/2*32767).astype(np.int16), 'VEC3', True), 'JOINTS_0': put(cat(1), 'VEC4'), 'WEIGHTS_0': put(cat(2), 'VEC4', True), 'TEXCOORD_0': put(np.round(np.clip(cat(3), 0, 1)*65535).astype(np.uint16), 'VEC2', True), '_KIND': put(cat(4), 'VEC2')}
ix = put(np.concatenate(IDX).astype(np.uint16).ravel(), 'SCALAR'); M = np.stack(MX).astype(np.float32); mx = put(M.reshape(-1, 4), 'VEC4')
g = {'asset': {'version': '2.0', 'copyright': 'CC0 MakeHuman base mesh'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}], 'meshes': [{'primitives': [{'attributes': at, 'indices': ix}]}], 'extras': {'types': info, 'poses': M.shape[1], 'bones': len(names), 'mx': mx}, 'accessors': ac, 'bufferViews': bv, 'buffers': [{'byteLength': len(b)}]}
js = json.dumps(g, separators=(',', ':')).encode(); js += b' '*(-len(js) % 4); bb = bytes(b)+b'\0'*(-len(b) % 4)
open(out+'/crowd.glb', 'wb').write(struct.pack('<III', 0x46546C67, 2, 28+len(js)+len(bb))+struct.pack('<II', len(js), 0x4E4F534A)+js+struct.pack('<II', len(bb), 0x004E4942)+bb); print({f: os.path.getsize(out+'/'+f) for f in ('crowd.glb', 'crowd.webp')})
if len(sys.argv) > 3:
    from sys import path; path.insert(0, sys.argv[3]); from view import render; ims = []; X, Jn, Wt, Kd = cat(0), cat(1), cat(2)/255, cat(4); I = np.concatenate(IDX)
    for ti, q in enumerate(info):
        sl = slice(q['v0'], q['v0']+q['n']); tr = I[q['i0']//3:(q['i0']+q['nt'])//3]
        for pz in (0, 2) if ti % 2 else (1, 3): MM = M[ti, pz][Jn[sl]]; y = np.einsum('vk,vkij,vj->vi', Wt[sl], MM, np.c_[X[sl], np.ones(q['n'])]); ims.append(render(y, tr, az=25 if pz != 3 else 160, el=5, c=(0, 1.1, 0), scale=170, size=400))
    Image.fromarray(np.concatenate([np.concatenate(ims[:10], 1), np.concatenate(ims[10:], 1)])).save(sys.argv[3]+'/people.png')
