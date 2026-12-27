#!/usr/bin/env python3
"""Zuschauer in Winterkleidung (nur Zwischenschritt fuer den Publikums-Atlas). build_people.py <ara3d-data/assets> <zielordner>"""
import sys
from mh import *
root, out = sys.argv[1:3]; m = MH(root); W = reduce_weights(m); F = m.F; nv = 13380; R = m.A['regions'][:nv]
fmaj = np.array([np.bincount(x, minlength=256).argmax() for x in R[F]])
for sex in ('male', 'female'):
    P = m.shape({f'macrodetails/caucasian-{sex}-young': 1, f'macrodetails/universal-{sex}-young-averagemuscle-averageweight': .8, f'macrodetails/universal-{sex}-young-averagemuscle-maxweight': .2})
    J = {k: m.joint(P, v) for k, v in BN.items()}; tip = {S: m.joint(P, f'foot.{S}', 'tail') for S in 'LR'}
    P0 = P[:nv]; N0 = normals(P0, F); yF = P0[:, 1].min(); top = P0[:, 1].max(); SC = (1.8 if sex == 'male' else 1.68)/(top-yF)
    jk = np.isin(R, [2, 3, 4, 5, 1]); V = smooth(P0+N0*.26, F, 24, .5, jk & ~np.isin(R, [1])); V = V+normals(V, F)*(.24+.05*np.sin(P0[:, 1]*9))[:, None]*np.where(R == 1, .5, 1)[:, None]
    hem = J['hips'][1]-1.25; arm = np.isin(R, [4, 5]); near = np.minimum(*(np.linalg.norm(P0-J[f'hand{S}'], axis=1) for S in 'LR')) < 1.0; jackF = np.isin(fmaj, [2, 4, 5]) | (np.isin(fmaj, [3, 7]) & (P0[F][:, :, 1].max(1) > hem)) | ((fmaj == 1) & (P0[F][:, :, 1].mean(1) < J['neck'][1]+.7))
    hv = np.isin(R, [3, 7]); hipP = smooth(P0+N0*.5, F, 40, .5, hv | (R == 2)); V = np.where(hv[:, None], hipP+normals(hipP, F)*.16, V); V[hv, 1] = np.maximum(V[hv, 1], hem)
    T = smooth(P0+N0*.14, F, 16, .5, np.isin(R, [3, 7, 8])); T = T+normals(T, F)*.12; trF = np.isin(fmaj, [3, 7, 8]) 
    G = smooth(P0+N0*.12, F, 5, .5, R == 6); G = np.where(((R == 5) & near)[:, None], V+normals(V, F)*.05, G); gloF = (fmaj == 6) | ((fmaj == 5) & near[F].all(1)); bo = smooth(P0+N0*.2, F, 9, .5, np.isin(R, [8, 9])); bo[:, 1] = np.maximum(bo[:, 1], yF-.1)
    H = P0[R == 0]; eye = top-(top-H[:, 1].min())*.46
    hc = smooth(P0+N0*.42, F, 14, .5, R == 0); line = eye+.2-np.clip(-(P0[:, 2]-J['head'][2]-.3), 0, 1)*.75
    hatF = (fmaj == 0) & ((P0[:, 1] > line)[F].all(1)); parts = {'skin': (P0, np.isin(fmaj, [0, 1])), 'jacket': (V, jackF), 'pants': (T, trF), 'glove': (G, gloF), 'boot': (bo, np.isin(fmaj, [9]) | ((fmaj == 8) & (P0[F][:, :, 1].max(1) < yF+1.6))), 'hat': (hc, hatF)}
    write_glb(f'{out}/{sex}.glb', m, F, parts, W, J, tip, yF, SC)
