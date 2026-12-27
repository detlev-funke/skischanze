"""Anzugstoff: legt einen etwas zu weiten Anzug je Haltung über den Körper und lässt ihn fallen (Positionsverfahren, implizit gedämpft).
Ergebnis sind echte Falten an Knien, Schritt, Ellbogen und Achseln, die als Verschiebung und Normalenkarte ins Modell wandern."""
import numpy as np
from scipy.sparse import csr_matrix
from scipy.spatial import cKDTree

def subdivide(F, attrs, FT=None, uv=None):
    """Vierecke einmal teilen; alte Punkte behalten ihre Nummer. attrs: Liste von Punktfeldern."""
    def split(F, A, n):
        e = np.concatenate([F[:, [i, (i+1) % 4]] for i in range(4)]); k = np.sort(e, 1); u, ix = np.unique(k, axis=0, return_inverse=True); ix = ix.reshape(4, -1).T+n
        c = np.arange(len(F))+n+len(u); B = [np.concatenate([a, (a[u[:, 0]]+a[u[:, 1]])/2, a[F].mean(1)]) for a in A]
        return np.concatenate([np.stack([F[:, i], ix[:, i], c, ix[:, i-1]], 1) for i in range(4)]), B
    G, A = split(F, attrs, len(attrs[0]))
    if FT is None: return G, A
    GT, U = split(FT, [uv], len(uv)); return G, A, GT, U[0]
tris = lambda F: np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
def vnorm(P, T):
    n = np.cross(P[T[:, 1]]-P[T[:, 0]], P[T[:, 2]]-P[T[:, 0]]); N = np.stack([np.bincount(T.ravel(), np.repeat(n[:, k], 3), len(P)) for k in range(3)], 1)
    return N/np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True))
def edges(F):
    e = np.unique(np.sort(np.concatenate([F[:, [i, (i+1) % 4]] for i in range(4)]), 1), axis=0); return e[e[:, 0] != e[:, 1]]
def lap(F, n):
    e = edges(F); A = csr_matrix((np.ones(2*len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)); d = np.maximum(1, np.asarray(A.sum(1)).ravel()); return csr_matrix((1/d, (range(n), range(n))), (n, n))@A
def bends(F, n):
    """Gegenüberliegende Nachbarn eines Punktes mit vier Vierecken: hält den dicken Stoff glatt."""
    e = np.concatenate([np.stack([F[:, i], F[:, (i+1) % 4], np.arange(len(F))], 1) for i in range(4)]); e = np.concatenate([e, e[:, [1, 0, 2]]]); o = np.argsort(e[:, 0], kind='stable'); e = e[o]
    st = np.searchsorted(e[:, 0], np.arange(n+1)); out = []
    for v in range(n):
        q = e[st[v]:st[v+1]]; nb = {}
        for _, b, f in q: nb.setdefault(b, set()).add(f)
        if len(nb) != 4: continue
        k = list(nb)
        for i in range(4):
            for j in range(i+1, 4):
                if not nb[k[i]] & nb[k[j]]: out.append((k[i], k[j], v))
    return np.array(out)

def rim(F, n):
    e = np.sort(np.concatenate([F[:, [i, (i+1) % 4]] for i in range(4)]), 1); q, c = np.unique(e, axis=0, return_counts=True); return q[c == 1]
def hem(F, X, it):
    """Säume begradigen: nur entlang der offenen Ränder glätten."""
    e = rim(F, len(X)); n = len(X); A = csr_matrix((np.ones(2*len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)); d = np.asarray(A.sum(1)).ravel(); k = d > 0; A = csr_matrix((1/np.maximum(d, 1), (range(n), range(n))), (n, n))@A; X = X.copy()
    for i in range(it): X[k] += .5*((A@X)[k]-X[k])
    return X
class Cloth:
    def __init__(s, F, rest, pin):
        s.F, s.T, s.n, s.pin = F, tris(F), len(rest), pin; e = edges(F); d = np.concatenate([F[:, [0, 2]], F[:, [1, 3]]]); b = bends(F, s.n)
        s.C = np.concatenate([e, d, b[:, :2]]); L = lambda c: np.linalg.norm(rest[c[:, 0]]-rest[c[:, 1]], axis=1)
        s.L = L(s.C); s.k = np.r_[np.full(len(e), 1.), np.full(len(d), .30), np.full(len(b), .42)]; m = len(s.C);
        w = s.k; i, j = np.r_[s.C[:, 0], s.C[:, 1]], np.r_[np.arange(m), np.arange(m)]; s.S = csr_matrix((np.r_[w, -w], (i, j)), (s.n, m)); s.d = np.bincount(i, np.r_[w, w], s.n)
        s.Lp = lap(F, s.n)
    def run(s, x, body, bn, steps, wind=None, g=3., it=8, log='', vmax=.4, dmax=.04):
        x = x.copy(); v = np.zeros_like(x); p0 = x.copy(); dt = 1/90; T = cKDTree(body); C = s.C; free = (1-s.pin)[:, None]
        for q in range(steps):
            n = vnorm(x, s.T); a = np.zeros_like(x); a[:, 1] = -g
            if wind is not None: c = n@wind; a += n*np.where(c < 0, c, .4*np.linalg.norm(wind))[:, None]  # Staudruck vorn, Sog im Rücken
            y = x+(v*.96+a*dt)*dt*free
            if q % 2 == 0:
                D, I = T.query(y, 6, workers=-1); ok = (bn[I]*n[:, None]).sum(2) > .25; D = np.where(ok, D, D+.05); j = np.argmin(D, 1); near = I[np.arange(s.n), j]; hit = D[np.arange(s.n), j] < .035
            for r in range(it):
                d = y[C[:, 0]]-y[C[:, 1]]; l = np.maximum(1e-9, np.linalg.norm(d, axis=1)); c = (l-s.L)/l*.5; y -= (s.S@(d*c[:, None]))/s.d[:, None]*1.55*free
                b = body[near]; m = bn[near]; h = ((y-b)*m).sum(1); f = np.where(hit & (h < .0035), np.minimum(.0035-h, .002), 0); y += m*f[:, None]; y = y*free+p0*(1-free)
            d = y-p0; w = np.linalg.norm(d, axis=1); y = p0+d*np.minimum(1, dmax/np.maximum(w, 1e-9))[:, None]*.997  # Reibung am Körper
            v = (y-x)/dt; v *= np.minimum(1, vmax/np.maximum(1e-9, np.linalg.norm(v, axis=1)))[:, None]; x = y
        print(log, 'Dehnung', round(float(np.mean(np.abs(l/s.L-1)[:len(s.L)//3])), 4), 'Tempo', round(float(np.abs(v).mean()), 4), flush=True)
        return x+.35*(s.Lp@x-x)*free

def bake(size, uv, FT, V, dilate=10):
    """Punktwerte V über die UV-Fläche auftragen."""
    T = tris(FT); P = uv[T]*size-.5; V = V[:, :] ; lo = np.floor(P.min(1)).astype(int); hi = np.ceil(P.max(1)).astype(int); out = np.zeros((size, size, V.shape[2])); mask = np.zeros((size, size), bool)
    a, b, c = P[:, 0], P[:, 1], P[:, 2]; den = (b[:, 1]-c[:, 1])*(a[:, 0]-c[:, 0])+(c[:, 0]-b[:, 0])*(a[:, 1]-c[:, 1]); den = np.where(abs(den) < 1e-9, 1e-9, den); W = hi-lo
    for i in range(int(min(60, W[:, 0].max()+1))):
        for j in range(int(min(60, W[:, 1].max()+1))):
            x, y = lo[:, 0]+i, lo[:, 1]+j; w0 = ((b[:, 1]-c[:, 1])*(x-c[:, 0])+(c[:, 0]-b[:, 0])*(y-c[:, 1]))/den; w1 = ((c[:, 1]-a[:, 1])*(x-c[:, 0])+(a[:, 0]-c[:, 0])*(y-c[:, 1]))/den; w2 = 1-w0-w1
            k = (w0 > -.02) & (w1 > -.02) & (w2 > -.02) & (x >= 0) & (y >= 0) & (x < size) & (y < size)
            if k.any(): out[y[k], x[k]] = V[k, 0]*w0[k, None]+V[k, 1]*w1[k, None]+V[k, 2]*w2[k, None]; mask[y[k], x[k]] = True
    for _ in range(dilate):
        s = np.zeros_like(out); c = np.zeros((size, size))
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)): s += np.roll(out*mask[..., None], d, ax); c += np.roll(mask, d, ax)
        f = ~mask & (c > 0); out[f] = s[f]/c[f, None]; mask |= f
    return out, mask
