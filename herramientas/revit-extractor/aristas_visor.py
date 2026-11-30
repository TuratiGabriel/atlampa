"""Aristas del coordinado Revit, ya calculadas para el visor (2026-11-30).

El visor dibujaba las aristas de Revit (THREE.EdgesGeometry a 35°) al abrir: ~1.3 millones de triángulos, varios
segundos de navegador trabado. Este script hace el mismo cálculo una vez y lo guarda:

    atlampa-revit.js + atlampa-revit.bin  →  atlampa-revit-aristas.js + atlampa-revit-aristas.bin

Correr después de preparar_visor.py (o de actualiza_vinculo.py), cada vez que cambie atlampa-revit.bin:

    python herramientas/revit-extractor/aristas_visor.py

El visor sólo usa estas aristas si `revitBytes` y `revitSha256` coinciden con el .bin de Revit; si no, las calcula él
(como antes, en el fondo). Mismo criterio que three.js r170 (EdgesGeometry): vértices unidos a 4 decimales, se
dibuja la arista si las caras que la comparten doblan más de UMBRAL grados o si sólo una cara la usa.
"""
import hashlib
import json
import math
from pathlib import Path

import numpy as np

# ---- PROPUESTA — todo editable ----
UMBRAL = 35.0          # grados: el mismo que pasa atlampa-3d.js a EdgesGeometry para Revit
PRECISION = 4          # decimales para unir vértices (EdgesGeometry: precisionPoints = 4)
CORTE_SUR_NORTE = 410  # v: en el nivel 4 (nivel 3) de vivienda el visor separa sur y norte por aquí (atlampa-3d.js)

RAIZ = Path(__file__).resolve().parents[2]
JS, BIN = RAIZ / 'atlampa-revit.js', RAIZ / 'atlampa-revit.bin'
JS_SAL, BIN_SAL = RAIZ / 'atlampa-revit-aristas.js', RAIZ / 'atlampa-revit-aristas.bin'


def lee_meta():
    t = JS.read_text(encoding='utf-8')
    i = t.index('window.ATLAMPA_REVIT = ') + len('window.ATLAMPA_REVIT = ')
    return json.JSONDecoder().raw_decode(t[i:])[0]


def aristas(tri):
    """tri: (n, 9) float32 en el sistema del visor (x, y arriba, z). Devuelve (m, 6) segmentos."""
    if not len(tri):
        return np.zeros((0, 6), np.float32)
    v = tri.reshape(-1, 3, 3).astype(np.float64)
    nrm = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0])
    ln = np.linalg.norm(nrm, axis=1)
    nrm = nrm / np.where(ln > 0, ln, 1)[:, None]
    k = np.floor(v * 10 ** PRECISION + 0.5).astype(np.int64)   # Math.round de JS
    llaves = [[tuple(k[f, j]) for j in range(3)] for f in range(len(k))]
    cos = math.cos(math.radians(UMBRAL))
    datos, sal = {}, []
    for f, h in enumerate(llaves):
        if h[0] == h[1] or h[1] == h[2] or h[2] == h[0]:
            continue
        for j in range(3):
            a, b = h[j], h[(j + 1) % 3]
            rev = (b, a)
            if rev in datos and datos[rev] is not None:
                if float(nrm[f] @ nrm[datos[rev][0]]) <= cos:
                    sal.append(np.concatenate([v[f, j], v[f, (j + 1) % 3]]))
                datos[rev] = None
            elif (a, b) not in datos:
                datos[(a, b)] = (f, j)
    for d in datos.values():
        if d is not None:
            f, j = d
            sal.append(np.concatenate([v[f, j], v[f, (j + 1) % 3]]))
    return np.array(sal, np.float32).reshape(-1, 6)


def main():
    meta = lee_meta()
    crudo = BIN.read_bytes()
    assert len(crudo) == meta['bytes'], 'atlampa-revit.bin no coincide con atlampa-revit.js'
    o = meta['origen']
    grupos, trozos, offset = {}, [], 0
    for r in meta['grupos']:
        src = np.frombuffer(crudo, np.float32, r['floats'], r['offset']).reshape(-1, 9)
        sectores = {'entero': src}
        if r['programa'] == 'vivienda' and r['nivel'] == 3:
            y = (src[:, 1] + src[:, 4] + src[:, 7]) / 3 + o[1]
            sectores = {'sur': src[y < CORTE_SUR_NORTE], 'norte': src[y >= CORTE_SUR_NORTE]}
        for sector, s in sectores.items():
            if not len(s):
                continue
            # al sistema del visor sin la traslación (que no cambia ángulos): x, z, −y
            p = s.reshape(-1, 3)
            vis = np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1).reshape(-1, 9)
            seg = aristas(vis).reshape(-1, 3)
            seg = np.stack([seg[:, 0], -seg[:, 2], seg[:, 1]], 1).astype(np.float32)   # de regreso a Revit (x, y, z)
            clave = f"revit-{r['programa']}-{r['categoria']}-{r['nivel']}-{sector}" + (f"-{r['piezaId']}" if r.get('piezaId') else '')
            b = seg.tobytes()
            grupos[clave] = [offset, seg.size]
            trozos.append(b)
            offset += len(b)
    datos = b''.join(trozos)
    BIN_SAL.write_bytes(datos)
    sal = {'schema': 1, 'archivo': BIN_SAL.name, 'bytes': len(datos), 'umbral': UMBRAL,
           'revitBytes': meta['bytes'], 'revitSha256': hashlib.sha256(crudo).hexdigest(), 'grupos': grupos}
    JS_SAL.write_text('// Aristas de Revit para el visor; generadas por herramientas/revit-extractor/aristas_visor.py (no editar)\n'
                      'window.ATLAMPA_REVIT_ARISTAS = ' + json.dumps(sal, separators=(',', ':')) + ';\n', encoding='utf-8')
    print(f'{len(grupos)} grupos, {offset / 24:,.0f} aristas, {len(datos) / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
