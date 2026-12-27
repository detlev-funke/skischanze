"""Körper, Sprunganzug, Leibchen, Handschuhe und Sprungschuhe als Netze auf dem CC0-Grundkörper, dazu der Faltenwurf je Haltung."""
import json, numpy as np
from mh import *
import cloth as C
NV = 13380
def body(m, sex):
    X = {'m': 'male', 'w': 'female'}[sex]; U = f'macrodetails/universal-{X}-young-averagemuscle-'
    P = m.shape({f'macrodetails/caucasian-{X}-young': 1, U+'minweight': .45, U+'averageweight': .55, 'head/head-fat-decr': .35,
        **({'breast/female-young-averagemuscle-minweight-mincup-maxfirmness': .5, 'breast/female-young-averagemuscle-averageweight-mincup-maxfirmness': .4} if sex == 'w' else {'cheek/l-cheek-bones-incr': .3, 'cheek/r-cheek-bones-incr': .3, 'chin/chin-width-incr': .15})})
    yF = P[:NV, 1].min(); s = 1.76/(P[:NV, 1].max()-yF); c = lambda q: (q-[0, yF, 0])*s; J = {k: c(m.joint(P, v)) for k, v in BN.items()}
    return curl(m, c(P[:NV]), lambda b, e='head': c(m.joint(P, b, e))), J
def rot(axis, a):
    x, y, z = axis/np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3)+s*K+(1-c)*K@K
def curl(m, P, j):
    """Finger locker krümmen, damit die Hand nicht wie eine Schaufensterhand absteht."""
    A = {}
    for S in 'LR':
        w, k2, k5 = j(f'wrist.{S}'), j(f'finger2-1.{S}'), j(f'finger5-1.{S}'); n = np.cross(k2-w, k5-w); n /= np.linalg.norm(n); th = j(f'finger1-3.{S}', 'tail')-(w+k2)/2; n = n if n@th > 0 else -n  # n zeigt zur Innenhand
        flat = lambda v: (lambda q: q/np.linalg.norm(q))(v-n*(v@n)); D = {f: flat(j(f'finger{f}-2.{S}')-j(f'finger{f}-1.{S}')) for f in (2, 3, 4, 5)}; mid = D[3]; side = np.cross(n, mid)
        for f, an in ((2, (4, 10, 8)), (3, (6, 12, 8)), (4, (8, 13, 9)), (5, (9, 14, 10))):  # fast gestreckt, Finger geschlossen
            M = np.eye(4); d = j(f'finger{f}-2.{S}')-j(f'finger{f}-1.{S}'); sp = -np.degrees(np.arctan2(D[f]@side, D[f]@mid))*.88
            for i, a in enumerate(an, 1):
                o = j(f'finger{f}-{i}.{S}'); R = np.eye(4); R[:3, :3] = rot(np.cross(d, n), np.radians(a)); R[:3, 3] = o-R[:3, :3]@o
                if i == 1: Q = np.eye(4); Q[:3, :3] = rot(n, np.radians(sp)); Q[:3, 3] = o-Q[:3, :3]@o; R = R@Q
                M = M@R; A[f'finger{f}-{i}.{S}'] = M
        M = np.eye(4); o1 = j(f'finger1-2.{S}'); dt = j(f'finger1-3.{S}', 'tail')-o1; dt /= np.linalg.norm(dt)  # Daumen legt sich an den Zeigefinger
        for i, a in ((2, 20), (3, 14)):
            o = j(f'finger1-{i}.{S}'); R = np.eye(4); R[:3, :3] = rot(np.cross(dt, mid), np.radians(a)); R[:3, 3] = o-R[:3, :3]@o; M = M@R; A[f'finger1-{i}.{S}'] = M
    out = P.copy(); H = np.c_[P, np.ones(len(P))]
    for b, M in A.items(): w = m.W[:NV, m.bones.index(b)][:, None]; out += w*((H@M.T)[:, :3]-P)
    return out
def compact(F): u, ix = np.unique(F, return_inverse=True); return u, ix.reshape(F.shape)
def faces(m):
    k = m.F.max(1) < NV; F = m.F[k]; R = m.A['regions'][F]; return F, m.FT[k], np.array([np.bincount(x, minlength=10)[:10].argmax() for x in R])
def suit_mask(P, J, F, fm):
    y = P[F][:, :, 1]; return np.isin(fm, [2, 3, 4, 5, 7]) | ((fm == 1) & (y.mean(1) < J['neck'][1]+.045)) | ((fm == 8) & (y.min(1) > .125))
def calm(m, P, J, F):
    """Brust ohne Hautdetails: der Stoff soll darüber glatt liegen."""
    R = m.A['regions'][:NV]
    for sx in (-1, 1):
        q = P[(R == 2) & (P[:, 0]*sx > .03)]; f = q[(q[:, 1] > J['chest'][1]-.10) & (q[:, 1] < J['neck'][1]-.08)]; c = f[f[:, 2].argmax()]; P = smooth(P, F, 60, .5, np.linalg.norm(P-c, axis=1) < .05)
    return P
def cut(m, P, J, F):
    """Schnitt: Körper aufweiten und glätten, im Schritt tiefer, an Knien und Waden weiter."""
    R = m.A['regions'][:NV]; P = calm(m, P, J, F); N = normals(P, F); V = smooth(P+N*.010, F, 14, .5, np.isin(R, [2, 3, 7])); V = smooth(V, F, 5, .5, np.isin(R, [1, 4, 5, 8])); n = normals(V, F)
    y = P[:, 1]; hip = J['thighL'][1]; kn = J['shinL'][1]; g = lambda c, w: np.exp(-((y-c)/w)**2); leg = np.isin(R, [7, 8, 3]) | ((R == 2) & (y < hip+.02))
    off = np.where(R == 1, .004, .008)+np.where(leg, .005+.007*g(kn, .14)+.018*np.clip((.33-y)/.12, 0, 1), 0)+np.where(R == 4, .004, 0)+np.where(R == 5, .003, 0)+np.where(R == 2, .003*g(1.02, .12), 0)
    V = V+n*off[:, None]; cr = leg*np.exp(-(P[:, 0]/.055)**2)*g(hip-.075, .05); V[:, 1] -= cr*.028; return smooth(V, F, 3, .4, np.isin(R, [2, 3, 7, 8, 4, 5]))
def lbs(M, W, P): return np.einsum('vb,bij,vj->vi', W, M, np.c_[P, np.ones(len(P))])[:, :3]
def unlbs(M, W, X): A = np.einsum('vb,bij->vij', W, M); return np.linalg.solve(A, np.c_[X, np.ones(len(X))][..., None])[:, :3, 0]
def mats(poses, k): return np.array([np.array(poses[k][b]).reshape(4, 4).T for b in names])

def boot(J, S):
    """Sprungschuh: hoher, nach vorn geneigter Schaft, kräftige Sohle mit Keil. Strahlen aus einer Mittellinie auf eine weiche Vereinigung einfacher Körper."""
    sg = 1 if S == 'L' else -1; ank, kn = J[f'foot{S}'], J[f'shin{S}']; ax = kn-ank; ax /= np.linalg.norm(ax)
    fd = np.array([sg*.17, 0, 1.]); fd /= np.linalg.norm(fd); sd = np.cross([0, 1, 0], fd); loc = lambda x, y, z: np.array([ank[0], 0, ank[2]])+sd*(x*sg)+np.array([0, y, 0])+fd*z
    el = lambda c, r: ('e', loc(*c), np.array(r)); cap = lambda a, b, r0, r1: ('c', a, b, r0, r1); an = loc(0, ank[1]+.02, -.012); top = an+ax*.20
    parts = [cap(loc(0, .014, -.042), loc(-.002, .014, .145), .041, .0465), el((0, .036, .125), (.050, .040, .082)), el((-.004, .034, .155), (.045, .034, .058)), el((0, .046, -.045), (.040, .056, .046)), cap(loc(0, .052, .10), loc(0, .10, .015), .043, .052), cap(loc(0, .05, -.03), an, .043, .049), cap(an, top, .049, .056)]
    B = np.stack([sd*sg, [0, 1, 0], fd])
    def sdf(p):
        d = None
        for q in parts:
            if q[0] == 'e': l = (p-q[1])@B.T; k0 = np.linalg.norm(l/q[2], axis=-1); k1 = np.linalg.norm(l/q[2]**2, axis=-1); e = k0*(k0-1)/np.maximum(k1, 1e-6)
            else: ab = q[2]-q[1]; t = np.clip(((p-q[1])@ab)/(ab@ab), 0, 1); e = np.linalg.norm(p-q[1]-t[..., None]*ab, axis=-1)-(q[3]+(q[4]-q[3])*t)
            if d is None: d = e
            else: h = np.clip(.5+.5*(d-e)/.022, 0, 1); d = d*(1-h)+e*h-.022*h*(1-h)
        return np.maximum(d, -(p[..., 1]-.002))
    ctl = np.array([top-ax*.004, an+ax*.10, an+ax*.03, loc(0, .062, .012), loc(0, .045, .06), loc(0, .034, .115), loc(0, .032, .165)]); tt = np.linspace(0, 1, 60); seg = np.linspace(0, 1, len(ctl))
    cv = np.stack([np.interp(tt, seg, ctl[:, i]) for i in range(3)], 1)
    for _ in range(40): cv[1:-1] = cv[1:-1]*.5+(cv[:-2]+cv[2:])*.25
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(cv, axis=0), axis=1))]; n1 = 34; cv = np.stack([np.interp(np.linspace(0, L[-1], n1), L, cv[:, i]) for i in range(3)], 1); tg = np.gradient(cv, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True)
    na = 32; O, D = [], []
    for i in range(n1+9):
        c = cv[min(i, n1-1)]; t = tg[min(i, n1-1)]; u = np.cross(t, sd*sg); u /= np.linalg.norm(u); w = np.cross(u, t); b = max(0, i-n1+1)/9*np.pi/2
        for a in np.arange(na)/na*2*np.pi: O.append(c); D.append((np.cos(a)*u+np.sin(a)*w)*np.cos(b)+t*np.sin(b))
    O, D = np.array(O), np.array(D); lo, hi = np.zeros(len(O)), np.full(len(O), .16)
    for _ in range(26): mid = (lo+hi)/2; i = sdf(O+D*mid[:, None]) < 0; lo = np.where(i, mid, lo); hi = np.where(i, hi, mid)
    V = O+D*lo[:, None]; nr = n1+9; V = np.concatenate([V[:na]*.0+V[:na].mean(0)+(V[:na]-V[:na].mean(0))*.80-ax*.012, V[:na]+(V[:na]-V[:na].mean(0))*.03, V[na:]]); nr += 1
    F = np.array([[i*na+a, i*na+(a+1) % na, (i+1)*na+(a+1) % na, (i+1)*na+a] for i in range(nr-1) for a in range(na)]); F = F if sg < 0 else F[:, ::-1]
    uv = np.array([[a/na, i/(nr-1)] for i in range(nr) for a in range(na)]); W = np.zeros((len(V), len(names))); k = np.clip((((V-an)@ax)+.005)/.075, 0, 1); k = k*k*(3-2*k); W[:, names.index(f'shin{S}')] = k; W[:, names.index(f'foot{S}')] = 1-k
    q = (V-loc(0, 0, 0)); info = np.stack([q@sd*sg, q[:, 1], q@fd, (V-an)@ax], 1); return V, F, uv, W, info  # info: seitlich, Höhe, längs, Schafthöhe
