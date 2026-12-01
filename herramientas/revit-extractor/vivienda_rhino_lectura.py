# -*- coding: utf-8 -*-
"""Vivienda de Rhino (forrevit 002 - ventanas v7 control solar.3dm) → lectura .jsonl.gz para actualiza_vinculo.py.

Corre DENTRO de Rhino 8 (run_python / EditPythonScript): lee el .3dm con File3dm.Read (no lo abre ni lo toca), malla
cada polisuperficie (también dentro de los bloques, con su transformación) y escribe los renglones con el mismo formato
que exportar.py (kind, source, category, id, family, bbox, triangles), en metros del marco interno del coordinado
(el .3dm ya está en ese marco: u = x + 447.963, v = y + 322.265; ver prepara-ventanas.py).

Gabriel (2026-11-30): «la versión más nueva de la vivienda, con las nuevas tipologías del piso 4, las ventanas nuevas y el
control solar … en la textura y color de vivienda». Los cambios del piso 4 ya están en este archivo. Las ventanas (cancelería
y vidrio) y el control solar NO van aquí: los dibuja atlampa-ventanas.js (prepara-ventanas.py) desde el mismo archivo.

    exec(open(r'...\\vivienda_rhino_lectura.py').read())     con ENTRADA y SALIDA definidas antes, o los de abajo.
"""
import gzip
import json
import Rhino
import Rhino.Geometry as G

try:
    ENTRADA
except NameError:
    ENTRADA = r'C:\Users\gablu\Documents\Escuela\Uni\7mo Sem\Atlampa\forrevit 002 - ventanas v7 control solar.3dm'
try:
    SALIDA
except NameError:
    SALIDA = r'C:\Users\gablu\Documents\Escuela\Uni\7mo Sem\Atlampa\analisis\vivienda_rhino_v7.jsonl.gz'

# capa (sin el padre Módulos) → categoría del visor. Lo demás (cancelería, vidrio, control solar, estructura V4,
# diagramas, sitio) no entra.
CATEGORIA = {
    '44m2Muros': 'walls', '66m2Muros': 'walls', '88m2Muros': 'walls', 'loft44m2Muros': 'walls',
    'alucobond': 'walls', 'modulosamenidades': 'walls',
    'moduloscomercio': 'walls',    # cajas de comercio junto al aro: actualiza_vinculo.py saca de ellas el subuso comercio
    'modulosdecirculaci\u00f3n': 'walls',
    'losas y entrepisos': 'floors', 'puertas': 'doors',
}

f = Rhino.FileIO.File3dm.Read(ENTRADA)
capas = {}
for l in f.AllLayers:
    capas[l.Index] = l.FullPath
defs = {}
for d in f.AllInstanceDefinitions:
    defs[d.Id] = d
objs = {}
for o in f.Objects:
    objs[o.Id] = o
en_def = set()
for d in defs.values():
    for i in d.GetObjectIds():
        en_def.add(i)

mp = G.MeshingParameters.QualityRenderMesh
mp.SimplePlanes = True


def categoria(o):
    p = capas.get(o.Attributes.LayerIndex, '')
    if not p.startswith('M'):
        return None, p
    return CATEGORIA.get(p.split('::')[-1]), p


def triangulos(geo):
    if isinstance(geo, G.Extrusion):
        geo = geo.ToBrep()
    if isinstance(geo, G.Brep):
        ms = G.Mesh.CreateFromBrep(geo, mp)
        if not ms:
            return None
        m = G.Mesh()
        for x in ms:
            m.Append(x)
    elif isinstance(geo, G.Mesh):
        m = geo.DuplicateMesh()
    else:
        return []
    m.Faces.ConvertQuadsToTriangles()
    v = m.Vertices
    out = []
    for i in range(m.Faces.Count):
        fc = m.Faces[i]
        t = []
        for k in (fc.A, fc.B, fc.C):
            p = v[k]
            t.extend([round(p.X, 4), round(p.Y, 4), round(p.Z, 4)])
        out.append(t)
    return out


filas, sin_malla, n = [], [], [0]


def recorre(o, xf, raiz):
    geo = o.Geometry
    if isinstance(geo, G.InstanceReferenceGeometry):
        d = defs.get(geo.ParentIdefId)
        if d is None:
            return
        x2 = xf * geo.Xform
        for i in d.GetObjectIds():
            hijo = objs.get(i)
            if hijo is not None:
                recorre(hijo, x2, raiz)
        return
    cat, capa = categoria(o)
    if cat is None:
        return
    g = geo.Duplicate()
    if not xf.IsIdentity:
        g.Transform(xf)
    tris = triangulos(g)
    if tris is None:
        sin_malla.append(str(o.Id))
        return
    if not tris:
        return
    n[0] += 1
    xs = [t[k] for t in tris for k in (0, 3, 6)]
    ys = [t[k] for t in tris for k in (1, 4, 7)]
    zs = [t[k] for t in tris for k in (2, 5, 8)]
    filas.append({'kind': 'element', 'source': 'Rhino/ARQ_VIVIENDA.rvt', 'category': cat,
                  'id': '%s-%d' % (raiz, n[0]), 'family': capa.split('::')[-1],
                  'bbox': [[min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)]], 'triangles': tris})


for o in f.Objects:
    if o.Id in en_def:
        continue
    recorre(o, G.Transform.Identity, str(o.Id)[:8])

with gzip.open(SALIDA, 'wt') as s:
    for r in filas:
        s.write(json.dumps(r, separators=(',', ':')) + '\n')
    s.write(json.dumps({'kind': 'summary', 'errorCount': len(sin_malla), 'elements': len(filas),
                        'fuente': ENTRADA}) + '\n')
from collections import Counter
print(len(filas), sum(len(r['triangles']) for r in filas), Counter(r['category'] for r in filas), 'sin malla', len(sin_malla))
