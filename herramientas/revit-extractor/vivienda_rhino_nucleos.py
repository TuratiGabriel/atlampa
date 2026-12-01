"""Suma a la lectura de Rhino (vivienda_rhino_lectura.py) los núcleos de la vivienda que sólo están en el Revit.

    python herramientas/revit-extractor/vivienda_rhino_nucleos.py <lectura_rhino.jsonl.gz> <salida.jsonl.gz>
    python herramientas/revit-extractor/actualiza_vinculo.py vivienda <salida.jsonl.gz>

El .3dm (forrevit 002 - ventanas v7 control solar) no trae los seis núcleos (escaleras y elevadores, de la planta baja a
la azotea). Se toman de la vivienda que hoy tiene atlampa-revit.bin (CORRER ANTES de actualiza_vinculo.py, que la
reemplaza; si ya se reemplazó, sale del commit anterior con git show): sus muros de la planta baja (z < 10) que no
tienen nada de Rhino a menos de 1 m dan las cajas de los núcleos; se conservan todos los triángulos del Revit cuyo
centro cae dentro de esas cajas (+0.4 m), a cualquier altura.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely.geometry import MultiPoint, Point
from shapely.prepared import prep

VIEWER = Path(__file__).resolve().parents[2]


def revit_vivienda():
    meta = json.loads((VIEWER / 'atlampa-revit.js').read_text(encoding='utf-8')
                      .split('window.ATLAMPA_REVIT = ', 1)[1].strip().rstrip(';'))
    if meta.get('viviendaFuente') == 'rhino':
        raise SystemExit('atlampa-revit.bin ya tiene la vivienda de Rhino: sacar el .bin/.js del commit anterior')
    buf = (VIEWER / 'atlampa-revit.bin').read_bytes()
    return [(g, np.frombuffer(buf, '<f4', g['floats'], g['offset']).reshape(-1, 3, 3))
            for g in meta['grupos'] if g['programa'] == 'vivienda']


def main(entrada, salida):
    filas = [json.loads(l) for l in gzip.open(entrada, 'rt', encoding='utf-8')]
    rh = np.concatenate([np.array(r['triangles'], float).reshape(-1, 3, 3) for r in filas if r['kind'] == 'element'])
    arbol = cKDTree(np.concatenate([rh.mean(1), rh.reshape(-1, 3)]))
    rv = revit_vivienda()
    muros = np.concatenate([a for g, a in rv if g['categoria'] == 'walls'])
    c = muros.mean(1)
    lejos = c[(arbol.query(c)[0] > 1.0) & (c[:, 2] < 10)]
    # agrupa en celdas de 1 m
    ij = np.floor(lejos[:, :2]).astype(int)
    o = ij.min(0)
    M = np.zeros(tuple(ij.max(0) - o + 1), bool)
    M[tuple((ij - o).T)] = True
    lab, n = ndimage.label(ndimage.binary_dilation(M, iterations=2))
    cajas = []
    for k in range(1, n + 1):
        pts = lejos[lab[tuple((ij - o).T)] == k][:, :2]
        if len(pts) < 20:
            continue
        cajas.append(MultiPoint([tuple(p) for p in pts]).convex_hull.buffer(0.4))
    print('núcleos', len(cajas), [round(b.area, 1) for b in cajas])
    if len(cajas) != 6:
        raise SystemExit('se esperaban 6 núcleos')
    dentro = [prep(b) for b in cajas]
    sumados = 0
    for g, a in rv:
        cen = a.mean(1)
        sel = np.array([any(d.contains(Point(x, y)) for d in dentro) for x, y, _ in cen])
        if not sel.any():
            continue
        t = a[sel].astype(float)
        p = t.reshape(-1, 3)
        filas.insert(-1, {'kind': 'element', 'source': 'Revit/ARQ_VIVIENDA.rvt', 'category': g['categoria'],
                          'id': 'nucleo-%s-%d' % (g['categoria'], g['nivel']), 'family': 'nucleo (Revit 19-nov)',
                          # nivel: el mismo del grupo del Revit (actualiza_vinculo.py lo saca de la z mínima)
                          'bbox': [[float(p[:, 0].min()), float(p[:, 1].min()), 10.6431 + 3.3 * g['nivel']],
                                   [float(p[:, 0].max()), float(p[:, 1].max()), float(p[:, 2].max())]],
                          'triangles': np.round(t.reshape(-1, 9), 4).tolist()})
        sumados += int(sel.sum())
    assert filas[-1]['kind'] == 'summary'
    with gzip.open(salida, 'wt', encoding='utf-8') as s:
        for r in filas:
            s.write(json.dumps(r, separators=(',', ':')) + '\n')
    print('triángulos de núcleos del Revit', sumados)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
