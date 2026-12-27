#!/usr/bin/env python3
"""Springer als GLB: Kopf, Anzug, Handschuhe, Schuhe mit reduziertem Skelett. build_athlete.py <ara3d-data/assets> <ziel.glb> [w]"""
import sys, json, struct, numpy as np
from mh import *
root, out = sys.argv[1:3]; X = 'female' if sys.argv[3:] == ['w'] else 'male'; m = MH(root); T = m.tm['targets']
P = m.shape({f'macrodetails/caucasian-{X}-young': 1, f'macrodetails/universal-{X}-young-averagemuscle-minweight': .62, f'macrodetails/universal-{X}-young-averagemuscle-averageweight': .38,
             **({'breast/female-young-averagemuscle-minweight-mincup-maxfirmness': .62, 'breast/female-young-averagemuscle-averageweight-mincup-maxfirmness': .38} if X == 'female' else {})})
W = reduce_weights(m)
R = m.A['regions']; F = m.F
fr = R[F]; fmaj = np.array([np.bincount(x, minlength=256).argmax() for x in fr])
nv = 13380; P0 = P[:nv]; N0 = normals(P0, F)
# Gelenke
J = {k: m.joint(P, v) for k, v in BN.items()}; tip = {S: m.joint(P, f'foot.{S}', 'tail') for S in 'LR'}
yF = P0[:, 1].min()
SC = 1.76/(P0[:, 1].max()-yF)
# Anzug: aufgeblasen und geglaettet, Schnitt am Hals/Handgelenk/Schaft
isH = np.isin(R[:nv], [6]); isFoot = np.isin(R[:nv], [9])
suitV = smooth(P0+N0*.10, F, 14, .5, np.isin(R[:nv], [2, 3, 7, 1]) ); suitV = smooth(suitV, F, 5, .5, np.isin(R[:nv], [4, 5, 8]))
Ns = normals(suitV, F); suitV = suitV+Ns*np.where(np.isin(R[:nv], [1]), .03, .10)[:, None]
suitF = np.isin(fmaj, [2, 3, 4, 5, 7, 8]) | ((fmaj == 1) & (P0[F][:, :, 1].mean(1) < J['neck'][1]+.52))
wr = {S: J[f'hand{S}'] for S in 'LR'}
headF = (fmaj == 0) | (fmaj == 1)
glV = smooth(P0+N0*.055, F, 2, .5, isH); d = np.minimum(*(np.linalg.norm(P0-wr[S], axis=1) for S in 'LR'))
gloveF = (fmaj == 6) | ((fmaj == 5) & (d[F].min(1) < .75)); glV = np.where((R[:nv] == 5)[:, None], suitV+Ns*.06, glV)
shaft = yF+2.25                      # Schafthoehe ~ 22 cm
boot = (P0[:, 1] < shaft+.9) & np.isin(R[:nv], [8, 9]); th = np.where(R[:nv] == 9, .17, .24)
boV = smooth(P0+N0*th[:, None], F, 12, .55, boot); boV[:, 1] = np.where(P0[:, 1] < yF+.35, np.minimum(boV[:, 1], yF-.02), boV[:, 1])
bootF = np.isin(fmaj, [9]) | ((fmaj == 8) & (P0[F][:, :, 1].max(1) < shaft+.35)); suitF &= ~((fmaj == 8) & (P0[F][:, :, 1].max(1) < shaft-.25))
parts = {'skin': (P0, headF), 'suit': (suitV, suitF), 'glove': (glV, gloveF), 'boot': (boV, bootF)}
write_glb(out, m, F, parts, W, J, tip, yF, SC)
