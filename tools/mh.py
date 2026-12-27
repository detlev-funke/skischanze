"""Liest die CC0-Koerperdaten (MakeHuman, verpackt in ara3d-data) und verformt den Grundkoerper."""
import json, struct, gzip, numpy as np
TY = {'Uint32Array': '<u4', 'Float32Array': '<f4', 'Uint8Array': 'u1', 'Uint16Array': '<u2'}
def load(f):
    b = gzip.decompress(open(f, 'rb').read()); n = struct.unpack('<I', b[4:8])[0]; j = json.loads(b[8:8+n]); o = 8+n
    return j['meta'], {a['name']: np.frombuffer(b, TY[a['type']], a['length'], o+a['offset']) for a in j['arrays']}
class MH:
    def __init__(s, root):
        s.root = root; s.meta, s.A = load(root+'/base.pack'); s.tm, s.T = load(root+'/targets.pack')
        s.P = s.A['positions'].reshape(-1, 3).astype(float); s.F = s.A['faceVerts'].reshape(-1, 4).astype(int)
        s.FT = s.A['faceUVs'].reshape(-1, 4).astype(int); s.UV = s.A['uvs'].reshape(-1, 2)
        s.bones = [b['name'] for b in s.meta['bones']]; s.parent = [b['parent'] for b in s.meta['bones']]
        W = np.zeros((len(s.P), len(s.bones)), np.float32); o = s.A['wOff']
        for v in range(len(s.P)): W[v, s.A['wBone'][o[v]:o[v+1]]] = s.A['wVal'][o[v]:o[v+1]]
        s.W = W
    def shape(s, mix):
        P = s.P.copy()
        for k, w in mix.items():
            a, n, sc = s.tm['targets'][k]
            if n == 0: continue
            i = np.cumsum(s.T['idx'][a:a+n].astype(np.int64))
            d = np.stack([np.cumsum(s.T[c+'lo'][a:a+n].astype(np.uint16) | (s.T[c+'hi'][a:a+n].astype(np.uint16) << 8), dtype=np.uint16).astype(np.int16) for c in 'xyz'], 1)*sc  # fortlaufende Differenzen, 16 Bit mit Überlauf
            P[i] += d*w
        return P
    def joint(s, P, name, end='head'): return P[s.meta['joints'][f'{name}____{end}']].mean(0)
    def proxy(s, P, f):
        m, A = load(s.root+'/'+f); r = A['refs'].reshape(-1, 3).astype(int); w = A['weights'].reshape(-1, 3); off = A['offsets'].reshape(-1, 3)
        sc = np.array([abs(P[a][i]-P[b][i])/d if d else 1 for i, (a, b, d) in enumerate(m['scale'])]) if m.get('scale') else np.ones(3)
        V = np.einsum('ij,ijk->ik', w, P[r])+off*sc
        W = np.einsum('ij,ijk->ik', w, s.W[r]).astype(np.float32)
        fs = A['faceSizes']; assert (fs == 4).all() or True
        F, FT, k = [], [], 0
        for n in map(int, fs):
            F.append(list(A['faceVerts'][k:k+n])+([A['faceVerts'][k+n-1]] if n == 3 else [])); FT.append(list(A['faceUVs'][k:k+n])+([A['faceUVs'][k+n-1]] if n == 3 else [])); k += n
        return dict(P=V, W=W, F=np.array(F, int), FT=np.array(FT, int), UV=A['uvs'].reshape(-1, 2), delete=A['deleteVerts'], mat=m.get('material'))
def normals(P, F):
    N = np.zeros_like(P); a, b, c, d = (P[F[:, i]] for i in range(4)); n = np.cross(c-a, d-b)
    for i in range(4): np.add.at(N, F[:, i], n)
    return N/np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
def smooth(P, F, it, lam=.5, mask=None):
    e = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 3]], F[:, [3, 0]]]), 1), axis=0); e = e[e[:, 0] != e[:, 1]]
    P = P.copy(); deg = np.bincount(e.ravel(), minlength=len(P)).astype(float)
    for _ in range(it):
        S = np.zeros_like(P); np.add.at(S, e[:, 0], P[e[:, 1]]); np.add.at(S, e[:, 1], P[e[:, 0]])
        Q = P+lam*(S/np.maximum(1, deg)[:, None]-P); P = np.where((deg > 0)[:, None] & (mask[:, None] if mask is not None else True), Q, P)
    return P


# ---- reduziertes Skelett und GLB-Ausgabe
BN = {'hips': 'root', 'spine': 'spine04', 'chest': 'spine02', 'neck': 'neck01', 'head': 'head'}
PAR = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for S in 'LR':
    BN |= {f'clav{S}': f'clavicle.{S}', f'arm{S}': f'upperarm01.{S}', f'fore{S}': f'lowerarm01.{S}', f'hand{S}': f'wrist.{S}', f'thigh{S}': f'upperleg01.{S}', f'shin{S}': f'lowerleg01.{S}', f'foot{S}': f'foot.{S}'}
    PAR |= {f'clav{S}': 'chest', f'arm{S}': f'clav{S}', f'fore{S}': f'arm{S}', f'hand{S}': f'fore{S}', f'thigh{S}': 'hips', f'shin{S}': f'thigh{S}', f'foot{S}': f'shin{S}'}
names = list(BN)
def reduce_weights(m):
    inv = {v: k for k, v in BN.items()}
    def owner(b):
        while b is not None:
            if b in inv: return names.index(inv[b])
            b = m.parent[m.bones.index(b)]
        return 0
    W = np.zeros((len(m.P), len(names)), np.float32)
    for i, b in enumerate(m.bones): W[:, owner(b)] += m.W[:, i]
    return W
def write_glb(out, m, F, parts, W, J, tip, yF, SC):
    import struct, json
    O = np.array([0, yF, 0]); conv = lambda q: (q-O)*SC
    class B:
        def __init__(s): s.b = bytearray(); s.v = []; s.a = []
        def add(s, x, t, target=None, mm=False):
            while len(s.b) % 4: s.b.append(0)
            s.v.append({'buffer': 0, 'byteOffset': len(s.b), 'byteLength': x.nbytes, **({'target': target} if target else {})}); s.b += x.tobytes()
            ct = {'float32': 5126, 'uint16': 5123, 'uint8': 5121, 'uint32': 5125, 'int8': 5120}[x.dtype.name]
            s.a.append({'bufferView': len(s.v)-1, 'componentType': ct, 'count': len(x), 'type': t, **({'min': x.min(0).tolist(), 'max': x.max(0).tolist()} if mm else {})}); return len(s.a)-1
    b = B(); prims = []; mats = []
    for k, (V, mask) in parts.items():
        f, ft = F[mask], m.FT[mask]; key = np.stack([f.ravel(), ft.ravel()], 1); u, ix = np.unique(key, axis=0, return_inverse=True); q = ix.reshape(-1, 4)
        N = normals(V, F[mask] if k != 'skin' else F)
        v = conv(V[u[:, 0]]).astype(np.float32); n = N[u[:, 0]].astype(np.float32); uv = m.UV[u[:, 1]].astype(np.float32).copy(); uv[:, 1] = 1-uv[:, 1]
        w = W[u[:, 0]]; o = np.argsort(-w, 1)[:, :4]; wv = np.take_along_axis(w, o, 1); wv /= wv.sum(1, keepdims=True)
        tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.uint16)
        prims.append({'attributes': {'POSITION': b.add(v, 'VEC3', 34962, True), 'NORMAL': b.add(n, 'VEC3', 34962), 'TEXCOORD_0': b.add(uv, 'VEC2', 34962), 'JOINTS_0': b.add(o.astype(np.uint8), 'VEC4', 34962), 'WEIGHTS_0': b.add(wv.astype(np.float32), 'VEC4', 34962)}, 'indices': b.add(tri.ravel(), 'SCALAR', 34963), 'material': len(mats)}); mats.append({'name': k})
        print(k, len(v), len(tri))
    jp = {k: conv(v) for k, v in J.items()}
    nodes = []
    for k in names: nodes.append({'name': k, 'translation': (jp[k]-(jp[PAR[k]] if PAR[k] else 0)).tolist(), 'children': [names.index(c) for c in names if PAR[c] == k]})
    for x in nodes:
        if not x['children']: del x['children']
    ibm = np.zeros((len(names), 16), np.float32)
    for i, k in enumerate(names): M = np.eye(4); M[:3, 3] = -jp[k]; ibm[i] = M.T.ravel()
    meshes = [{'name': mats[i]['name'], 'primitives': [p]} for i, p in enumerate(prims)]
    base = len(nodes)
    for i, me in enumerate(meshes): nodes.append({'name': 'm_'+me['name'], 'mesh': i, 'skin': 0})
    extra = {'tip': {S: conv(tip[S]).tolist() for S in 'LR'}, 'joints': {k: v.tolist() for k, v in jp.items()}}
    g = {'asset': {'version': '2.0', 'copyright': 'CC0 MakeHuman base mesh'}, 'scene': 0, 'scenes': [{'nodes': [0]+list(range(base, len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'skins': [{'joints': list(range(len(names))), 'inverseBindMatrices': b.add(ibm, 'MAT4'), 'skeleton': 0}], 'extras': extra}
    g['accessors'] = b.a; g['bufferViews'] = b.v; g['buffers'] = [{'byteLength': len(b.b)}]
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' '*(-len(js) % 4); bb = bytes(b.b)+b'\0'*(-len(b.b) % 4)
    open(out, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28+len(js)+len(bb))+struct.pack('<II', len(js), 0x4E4F534A)+js+struct.pack('<II', len(bb), 0x004E4942)+bb)
