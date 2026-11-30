"""Ventanas v7 de la vivienda y su control solar → atlampa-ventanas.js.

    python herramientas/prepara-ventanas.py [archivo.3dm]        (desde diagrama/)

Lee con rhino3dm (sin abrir Rhino) «forrevit 002 - ventanas v7 control solar.3dm» (v7 + 499 módulos CS_, hecho por
analisis/vanos/control_solar_v7/construye_v7.py el 28-nov-2026). El archivo (145 MB) no va al repo: se busca junto a la
carpeta del visor (Atlampa/) o se pasa la ruta. Nunca se escribe.

Qué se guarda (no triángulos: el visor los arma):
  - cada cancel (bloque CANCEL_<tipo>_<w>x<h>, anidado en los bloques de fachada FO_/FS_/FN_/FC_/FE_): su tipo, su
    fachada, su departamento (grupo DEPA_), su origen y sus ejes. El marco y el vidrio de cada tipo salen de las aristas de
    sus polisuperficies (capas canceleria y vidrio).
  - cada módulo de control solar (bloques CS_<fachada>_900_<alto>[_sin<i|s>] en CONTROL_SOLAR_laminas::Oeste/Sur): su
    origen, ejes, alto y qué tapas lleva. El perfil de las dos láminas (verano r = 0.75R, invierno r = 0.5R) y el de la
    tapa salen de las aristas curvas de sus polisuperficies lisas. Las láminas perforadas (Perforado_render, ocultas en
    Rhino, ~2,000 caras cada una) NO se leen: el visor dibuja la lámina lisa y los perforados en el sombreador, sólo de
    cerca (LOD), con el paso y las proporciones de modulo.py.

Marco: el archivo está en METROS y en el marco del coordinado de Revit (el mismo de atlampa-revit.js):
  u = x + 447.963, v = y + 322.265, z = z (medido 2026-11-30: las losas de Revit quedan a 10.643, 13.943 … y los antepechos
  de v7 a 10.64313; los módulos CS quedan con los muros de Revit simétricos a ±0.075 en las dos fachadas).
OJO (medido): los muros de ARQ_VIVIENDA en el visor están 7.5 cm hacia afuera del paño de Rhino (su eje es el paño
exterior de Rhino), y sus vanos son de una versión anterior: no coinciden con v7. Ver DESPLAZA_REVIT y mide_contra_revit().
"""
import hashlib
import json
import math
import os
import re
import sys
from collections import Counter, defaultdict

import rhino3dm as r

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
SALIDA = os.path.join(RAIZ, 'atlampa-ventanas.js')

# ============================ PROPUESTA — todo editable ============================
# fuente: v7 + control solar (construye_v7.py, 28-nov-2026); se busca en Atlampa/ (junto a diagrama/)
NOMBRE = 'forrevit 002 - ventanas v7 control solar.3dm'
# marco del coordinado (preparar_visor.py ORIGIN = atlampa-revit.js «origen»): forrevit 002 está en esas coordenadas
ORIGEN = [447.963, 322.265, 0.0]
# muros de Revit vs. Rhino (medido 2026-11-30 con mide_contra_revit): Revit 7.5 cm hacia afuera. El visor recorre
# ventanas y control solar esa distancia hacia afuera para que guarden con los muros de Revit la misma relación que en
# Rhino (opción calce: 'revit', por omisión). Con calce: 'rhino' quedan exactos como en el .3dm.
DESPLAZA_REVIT = 0.075
# fachada por prefijo del bloque que contiene al cancel (FC_ y FE_: nombres de bloque de Rhino, sin confirmar su lectura)
FACHADAS = {'FO_': 'O', 'FS_': 'S', 'FN_': 'N', 'FC_': 'C', 'FE_': 'E'}
# segmentos con que se dibuja el arco de cada lámina y de cada tapa (≈ 1 cm de flecha máx.)
SEG_LAMINA = 10
SEG_TAPA = 12
# perforado (modulo.py, versión 18-nov): paso de la retícula hexagonal y proporción perforada en cada extremo del arco
# (lam_specs: verano .05 → .225, invierno .225 → .40; el primer valor va en el ángulo mayor b, el segundo en a)
PASO = 0.020
PERFORADO = {'verano': (0.05, 0.225), 'invierno': (0.225, 0.40)}
MARGEN_S, MARGEN_Z = 0.015, 0.025           # modulo.py: sin hoyos a 1.5 cm de los cantos y 2.5 cm de las tapas
# radio de la circunferencia del módulo (modulo.py radios(c), c = 0.90): sólo para comprobar el perfil leído
ANCHO_CS = 0.90
# LOD de los perforados (distancia de cámara en m; entre los dos, se desvanecen). Si atlampa-geo.js trae G.LOD.perforado, manda ese.
LOD_PERFORADO = [35, 60]
# colores (sRGB, tal cual en pantalla). Bases de las capturas de control_solar_v7/ver.py (COL) y de las capas de construye_v7.py;
# los de programa, mezclados al 34 % con su gris (regla del visor: ≤ 34 %)
MEZCLA = 0.34
GRIS_VERANO = (150, 152, 155)    # capa Lamina_verano
GRIS_INVIERNO = (175, 178, 182)  # capa Lamina_invierno
NARANJA = (214, 120, 40)         # ver.py «ver»
AZUL = (30, 70, 200)             # ver.py «inv»
COLOR_TAPA = (110, 112, 115)     # capa Tapas
COLOR_MARCO = (60, 60, 60)       # ver.py «can»: gris oscuro
COLOR_VIDRIO = (205, 225, 232)   # ver.py «vid»: claro y opaco (sin transparencia)
# ===================================================================================


def mezcla(gris, color, k):
    return '#%02x%02x%02x' % tuple(round(g * (1 - k) + c * k) for g, c in zip(gris, color))


def hexa(c):
    return '#%02x%02x%02x' % c


def busca_fuente(arg):
    for ruta in ([arg] if arg else []) + [os.path.join(os.path.dirname(RAIZ), NOMBRE), os.path.join(RAIZ, 'modelo', NOMBRE)]:
        if ruta and os.path.exists(ruta):
            return ruta
    sys.exit('No encuentro «%s»: pásalo como argumento.' % NOMBRE)


def mul(A, B):
    T = r.Transform(0.0)
    for i in range(4):
        for j in range(4):
            setattr(T, 'M%d%d' % (i, j), sum(getattr(A, 'M%d%d' % (i, k)) * getattr(B, 'M%d%d' % (k, j)) for k in range(4)))
    return T


def marco(X):
    """origen, eje hacia adentro (x local) y lateral (y local) de una transformación de giro en z (con o sin espejo)."""
    assert abs(X.M20) < 1e-6 and abs(X.M21) < 1e-6 and abs(X.M22 - 1) < 1e-6, 'bloque no vertical'
    det = X.M00 * X.M11 - X.M01 * X.M10
    assert abs(abs(det) - 1) < 1e-6, 'bloque escalado'
    return (X.M03, X.M13, X.M23), (X.M00, X.M10), (X.M01, X.M11)


def puntos_arista(e, n):
    d = e.Domain
    return [e.PointAt(d.T0 + (d.T1 - d.T0) * k / n) for k in range(n + 1)]


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    fuente = busca_fuente(sys.argv[1] if len(sys.argv) > 1 else None)
    with open(fuente, 'rb') as f:
        sha = hashlib.sha256(f.read()).hexdigest()
    m = r.File3dm.Read(fuente)
    assert str(m.Settings.ModelUnitSystem).endswith('Meters'), 'el archivo no está en metros'
    capas = m.Layers
    obj = {o.Attributes.Id: o for o in m.Objects}
    idf = {d.Id: d for d in m.InstanceDefinitions}
    en_def = {i for d in m.InstanceDefinitions for i in d.GetObjectIds()}
    grupos = {g.Index: g.Name for g in m.Groups}
    hijos = lambda d: [obj[i] for i in d.GetObjectIds() if i in obj]
    capa = lambda o: capas[o.Attributes.LayerIndex].FullPath

    # ---------- canceles ----------
    tipos, tipo_i = [], {}

    def tipo_cancel(d):
        if d.Name in tipo_i:
            return tipo_i[d.Name]
        mc = re.match(r'CANCEL_([A-Z]\d)_(\d+\.\d+)x(\d+\.\d+)$', d.Name)
        assert mc, d.Name
        caja = {}
        for o in hijos(d):
            parte = capa(o).split('::')[-1]
            xs, ys, zs = set(), set(), set()
            for e in o.Geometry.Edges:
                for p in (e.PointAtStart, e.PointAtEnd):
                    xs.add(round(p.X, 4)); ys.add(round(p.Y, 4)); zs.add(round(p.Z, 4))
            caja[parte] = (sorted(xs), sorted(ys), sorted(zs))
        xs, ys, zs = caja['canceleria']
        assert len(ys) == 4 and len(zs) == 4 and len(xs) == 2, (d.Name, caja['canceleria'])
        perfil = ys[1] - ys[0]
        assert abs((ys[3] - ys[2]) - perfil) < 1e-3 and abs((zs[1] - zs[0]) - perfil) < 1e-3 and abs((zs[3] - zs[2]) - perfil) < 1e-3, d.Name
        vx = caja['vidrio'][0]
        t = {'nombre': mc.group(1), 'bloque': d.Name, 'w': ys[3] - ys[0], 'h': zs[3] - zs[0], 'perfil': round(perfil, 4),
             'marco': [xs[0], xs[1]], 'vidrio': round((vx[0] + vx[-1]) / 2, 4)}
        assert abs(t['w'] - float(mc.group(2))) < 1e-3 and abs(t['h'] - float(mc.group(3))) < 1e-3, d.Name
        tipo_i[d.Name] = len(tipos); tipos.append(t)
        return tipo_i[d.Name]

    fachadas = sorted(set(FACHADAS.values()), key='OSNCE'.index)
    depas, depa_i = [], {}
    ventanas = []           # [tipo, fachada, depa, x, y, z, ix, iy, lx, ly]
    modulos = []            # (bloque, X, objeto de arriba)

    def baja(o, T, top, fac):
        g = o.Geometry
        if not isinstance(g, r.InstanceReference):
            return
        d = idf[g.ParentIdefId]; X = mul(T, g.Xform)
        if d.Name.startswith('CANCEL_'):
            gs = [grupos[k] for k in (top.Attributes.GetGroupList() or []) if grupos.get(k, '').startswith('DEPA')]
            nom = gs[0] if gs else ''
            if nom not in depa_i:
                depa_i[nom] = len(depas); depas.append(nom)
            (x, y, z), (ix, iy), (lx, ly) = marco(X)
            ventanas.append([tipo_cancel(d), fachadas.index(fac), depa_i[nom], x, y, z, ix, iy, lx, ly])
            return
        if d.Name.startswith('CS_'):
            modulos.append((d, X, top)); return
        if fac is None:
            fac = FACHADAS.get(d.Name[:3])
        for h in hijos(d):
            baja(h, X, top, fac)

    I = r.Transform.Identity()
    for o in m.Objects:
        if o.Attributes.Id in en_def or not isinstance(o.Geometry, r.InstanceReference):
            continue
        baja(o, I, o, None)

    # ---------- control solar ----------
    c = ANCHO_CS; dd = .4 / .9 * c; R = (dd * dd + (c / 2) ** 2) / (2 * dd); cy = dd - R   # modulo.py radios(c)
    centro = (-cy, 0.0)

    def perfil_lamina(b, rr):
        """el arco de la lámina (de su arista curva en z = 0 más cercana a rr), ordenado por ángulo."""
        arcos = [e for e in b.Edges if not e.IsLinear() and abs(e.PointAtStart.Z) < 1e-6 and abs(e.PointAtEnd.Z) < 1e-6]
        ps = lambda e: puntos_arista(e, SEG_LAMINA)
        rad = lambda p: math.hypot(p.X - centro[0], p.Y - centro[1])
        e = min(arcos, key=lambda e: abs(sum(rad(p) for p in ps(e)) / (SEG_LAMINA + 1) - rr))
        pts = ps(e)
        err = max(abs(rad(p) - rr) for p in pts)
        assert err < 0.003, ('perfil fuera del radio de modulo.py', err)
        ang = lambda p: math.degrees(math.atan2(p.Y, -p.X - cy))
        pts.sort(key=ang)
        return [[round(p.X, 5), round(p.Y, 5)] for p in pts], [round(ang(pts[0]), 2), round(ang(pts[-1]), 2)]

    def perfil_tapa(b):
        arcos = [e for e in b.Edges if not e.IsLinear()]
        e = max(arcos, key=lambda e: e.PointAtStart.Z)
        pts = puntos_arista(e, SEG_TAPA)
        err = max(abs(math.hypot(p.X - centro[0], p.Y) - R) for p in pts)
        assert err < 0.003, ('tapa fuera del radio de modulo.py', err)
        return [[round(p.X, 5), round(p.Y, 5)] for p in pts], [b.GetBoundingBox().Min.Z, b.GetBoundingBox().Max.Z]

    perfiles, tapa = {}, None
    cs_tipos, cs_i = [], {}
    cuenta = Counter()
    lista_cs = []
    for d, X, top in modulos:
        mc = re.match(r'CS_([OS])_(\d+)_(\d+)(?:_sin([is]+))?$', d.Name)
        assert mc, d.Name
        fac, alto, sin = mc.group(1), int(mc.group(3)) / 1000, mc.group(4) or ''
        lam = [h for h in hijos(d) if isinstance(h.Geometry, r.InstanceReference)]
        assert len(lam) == 1
        ldef = idf[lam[0].Geometry.ParentIdefId]
        if fac not in perfiles:
            pf = {}
            for h in hijos(ldef):
                nom = h.Attributes.Name
                if nom in ('Lamina_verano', 'Lamina_invierno'):
                    k = nom.split('_')[1]
                    pf[k], pf[k + 'Ang'] = perfil_lamina(h.Geometry, (0.75 if k == 'verano' else 0.5) * R)
            perfiles[fac] = pf
        if tapa is None:
            for h in hijos(d):
                if isinstance(h.Geometry, r.Brep) and capa(h).endswith('Tapas'):
                    tapa, _ = perfil_tapa(h.Geometry); break
        tapas = [h for h in hijos(d) if isinstance(h.Geometry, r.Brep) and capa(h).endswith('Tapas')]
        inf = any(h.Geometry.GetBoundingBox().Max.Z < 1e-3 for h in tapas)
        sup = any(h.Geometry.GetBoundingBox().Min.Z > alto - 1e-3 for h in tapas)
        assert inf == ('i' not in sin) and sup == ('s' not in sin), d.Name
        (x, y, z), (ix, iy), (lx, ly) = marco(X)
        esp = 1 if ix * ly - iy * lx > 0 else -1
        lista_cs.append([fac, alto, int(inf), int(sup), x, y, z, ix, iy, esp])
        cuenta[('modulos', fac)] += 1
        cuenta[('capa', capa(top).split('::')[-1])] += 1

    # ---------- salida ----------
    r5 = lambda v: round(v, 5)
    r4 = lambda v: round(v, 4)
    datos = {
        'schema': 1,
        'fuente': {'archivo': NOMBRE, 'sha256': sha, 'generado': 'herramientas/prepara-ventanas.py'},
        'origen': ORIGEN, 'desplazaRevit': DESPLAZA_REVIT, 'fachadas': fachadas, 'depas': depas,
        'tipos': [{k: (r4(v) if isinstance(v, float) else v) for k, v in t.items()} for t in tipos],
        'ventanas': [v[:3] + [r4(v[3]), r4(v[4]), r4(v[5]), r5(v[6]), r5(v[7]), r5(v[8]), r5(v[9])] for v in ventanas],
        'controlSolar': {
            'ancho': ANCHO_CS, 'R': r5(R), 'perfiles': perfiles, 'tapa': tapa, 'espesorTapa': 0.006,
            'perforado': {'paso': PASO, 'verano': PERFORADO['verano'], 'invierno': PERFORADO['invierno'], 'margenS': MARGEN_S, 'margenZ': MARGEN_Z},
            'lod': LOD_PERFORADO,
            # [fachada, alto, tapa inferior, tapa superior, x, y, z, ix, iy, espejo]
            'modulos': [[v[0], v[1], v[2], v[3], r4(v[4]), r4(v[5]), r4(v[6]), r5(v[7]), r5(v[8]), v[9]] for v in lista_cs]
        },
        'colores': {'marco': hexa(COLOR_MARCO), 'vidrio': hexa(COLOR_VIDRIO), 'tapa': hexa(COLOR_TAPA),
                    'verano': mezcla(GRIS_VERANO, NARANJA, MEZCLA), 'invierno': mezcla(GRIS_INVIERNO, AZUL, MEZCLA)}
    }
    calce = mide_contra_revit(datos)
    if calce:
        datos['calce'] = calce
    with open(SALIDA, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Ventanas v7 de la vivienda y su control solar; generado por herramientas/prepara-ventanas.py (no editar a mano)\n')
        f.write('window.ATLAMPA_VENTANAS = ' + json.dumps(datos, separators=(',', ':'), ensure_ascii=False) + ';\n')
        f.write(MONTA_JS)
    pf = Counter((fachadas[v[1]], tipos[v[0]]['nombre']) for v in ventanas)
    print('ventanas', len(ventanas), dict(Counter(fachadas[v[1]] for v in ventanas)))
    print('  por tipo', dict(sorted(pf.items())))
    print('control solar', len(lista_cs), dict(cuenta))
    print('depas', len(depas), '(sin grupo DEPA_: %d ventanas)' % sum(1 for v in ventanas if depas[v[2]] == ''))
    if calce:
        print('calce', json.dumps(calce, ensure_ascii=False))
    print('->', SALIDA, round(os.path.getsize(SALIDA) / 1024), 'KB')


def mide_contra_revit(datos):
    """Mide contra atlampa-revit.bin (si están numpy/scipy): dónde caen los muros de Revit respecto al paño de cada módulo
    CS y cuántas ventanas quedan detrás de un muro macizo de Revit (rayo desde afuera al vidrio, ya desplazado)."""
    try:
        import numpy as np
        from scipy.spatial import cKDTree
    except ImportError:
        print('(sin numpy/scipy: no se mide el calce)'); return None
    js = os.path.join(RAIZ, 'atlampa-revit.js'); bn = os.path.join(RAIZ, 'atlampa-revit.bin')
    if not (os.path.exists(js) and os.path.exists(bn)):
        return None
    t = open(js, encoding='utf-8').read(); R = json.loads(t[t.index('{'):t.rindex('}') + 1]); buf = open(bn, 'rb').read()
    assert R['origen'][:2] == ORIGEN[:2], 'el origen de Revit cambió'
    tri = np.vstack([np.frombuffer(buf, np.float32, g['floats'], g['offset']).reshape(-1, 3, 3) for g in R['grupos']
                     if g['programa'] == 'vivienda' and g['categoria'] == 'walls']).astype(np.float64)
    vert = tri.reshape(-1, 3); Tv = cKDTree(vert); Tc = cKDTree(tri.mean(1))
    # 1) paño de los módulos: muros de Revit a ±e/2 del origen (sin desplazar) = el paño de Rhino es el eje de Revit
    sd = []
    for f, alto, _, _, x, y, z, ix, iy, _ in datos['controlSolar']['modulos']:
        o = np.array([x, y, z]); n = np.array([ix, iy, 0.0])
        q = vert[Tv.query_ball_point(o + [0, 0, 0.5], 1.0)] - o
        s = q @ n; sd += list(s[np.abs(s) < 0.2])
    sd = np.round(np.array(sd), 3)
    fuera = -sd[sd < 0]
    pano = float(np.median(fuera)) if len(fuera) else None   # paño exterior de Revit, hacia afuera del origen del módulo
    # 2) ventanas tapadas: rayo de 1 m afuera al centro del vidrio (desplazado)
    def pega(Tr, o, dv):
        v0, v1, v2 = Tr[:, 0], Tr[:, 1], Tr[:, 2]; e1 = v1 - v0; e2 = v2 - v0; p = np.cross(dv, e2); det = (e1 * p).sum(1)
        ok = np.abs(det) > 1e-12; inv = np.where(ok, 1 / np.where(ok, det, 1), 0); s = o - v0
        u = (s * p).sum(1) * inv; qq = np.cross(s, e1); v = (qq * dv).sum(1) * inv; tt = (e2 * qq).sum(1) * inv
        return bool((ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (tt > 0) & (tt < 0.999)).any())
    tap = Counter(); tot = Counter()
    for tp, fi, _, x, y, z, ix, iy, lx, ly in datos['ventanas']:
        t_ = datos['tipos'][tp]; n = np.array([ix, iy, 0.0]); l = np.array([lx, ly, 0.0])
        c = np.array([x, y, z]) + n * (t_['vidrio'] - DESPLAZA_REVIT) + l * t_['w'] / 2 + [0, 0, t_['h'] / 2]
        idx = Tc.query_ball_point(c, 3.0); f = datos['fachadas'][fi]; tot[f] += 1
        if idx and pega(tri[idx], c - n, n):
            tap[f] += 1
    return {'panoRevitFuera': pano, 'nota': 'muros de Revit: paño exterior a %.3f m del paño de Rhino (por eso desplazaRevit)' % (pano or 0),
            'ventanasTapadasPorMuroRevit': {f: [tap[f], tot[f]] for f in tot}, 'medido': '2026-11-30'}


MONTA_JS = r"""
/* ATLAMPA_VENTANAS.monta(THREE, padre, opciones) → { grupo, ventanas, controlSolar, lod, umbrales, cifras, dispose }
   Autocontenido: sus propios materiales (sombreado plano con la luz del visor, sin transparencias ni luces de escena).
   opciones: CEN ([u, v] del visor; por omisión AtlampaGeo.CEN) · calce: 'revit' (por omisión; recorre DESPLAZA_REVIT hacia
   afuera para guardar con los muros de Revit la relación de Rhino) | 'rhino' (exacto) · corte: { uCortePos, uCorteAct,
   uCorteDir } (los uniforms del corte del visor, para que corten igual) · fachadas: ['O','S',…] (filtro) · luz: Vector3.
   Mundo del visor: x = u − CEN.u, y = z, z = −(v − CEN.v). */
(function () {
  var D = window.ATLAMPA_VENTANAS;
  if (!D) return;
  var VERT = [
    'varying vec3 vW;',
    '#ifdef LAMINA', 'attribute float aAlto; varying vec2 vS; varying float vAlto;', '#endif',
    'void main() {',
    '  vec4 p = vec4(position, 1.0);',
    '#ifdef USE_INSTANCING', '  p = instanceMatrix * p;', '#endif',
    '  vec4 w = modelMatrix * p; vW = w.xyz;',
    '#ifdef LAMINA', '  vS = vec2(uv.x, uv.y * aAlto); vAlto = aAlto;', '#endif',
    '  gl_Position = projectionMatrix * viewMatrix * w;',
    '}'].join('\n');
  var FRAG = [
    'uniform vec3 uColor; uniform vec3 uLuz; varying vec3 vW;',
    '#ifdef CORTE', 'uniform vec3 uCortePos; uniform vec3 uCorteAct; uniform vec3 uCorteDir;', '#endif',
    '#ifdef LAMINA', 'uniform float uPerf; uniform vec2 uLod; uniform vec4 uP; varying vec2 vS; varying float vAlto;', '#endif',
    'void main() {',
    '#ifdef CORTE',
    '  if ((uCorteAct.x > 0.5 && (vW.x - uCortePos.x) * uCorteDir.x > 0.0) || (uCorteAct.y > 0.5 && (vW.y - uCortePos.y) * uCorteDir.y > 0.0) ||',
    '      (uCorteAct.z > 0.5 && (vW.z - uCortePos.z) * uCorteDir.z > 0.0)) discard;',
    '#endif',
    '#ifdef LAMINA',
    // uP = (paso, proporción en s = 0, proporción en s = L, L); hoyos en tresbolillo como modulo.py (margen 1.5 cm / 2.5 cm)
    '  if (uPerf > 0.5) {',
    '    float paso = uP.x, dz = paso * 0.8660254;',
    '    float j = floor((vS.y - 0.025) / dz + 0.5);',
    '    float off = 0.015 + mod(j, 2.0) * paso * 0.5;',
    '    float k = floor((vS.x - off) / paso + 0.5);',
    '    vec2 c = vec2(off + k * paso, 0.025 + j * dz);',
    '    float rr = 0.5 * paso * sqrt(mix(uP.y, uP.z, clamp(c.x / uP.w, 0.0, 1.0)) / 0.9069);',
    '    float px = max(fwidth(vS.x), fwidth(vS.y));',
    '    float lejos = smoothstep(uLod.x, uLod.y, distance(cameraPosition, vW));',
    '    if (j >= 0.0 && c.y <= vAlto - 0.025 && c.x >= 0.015 && c.x <= uP.w - 0.015 && px < rr * 0.7 && lejos < 0.5 && distance(vS, c) < rr) discard;',
    '  }',
    '#endif',
    '  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));',
    '  if (dot(n, cameraPosition - vW) < 0.0) n = -n;',
    '  float lam = clamp(dot(n, uLuz) * 0.5 + 0.5, 0.0, 1.0);',
    '  gl_FragColor = vec4(uColor * mix(0.66, 1.06, lam), 1.0);',
    '}'].join('\n');

  D.monta = function (THREE, padre, op) {
    op = op || {};
    var G = window.AtlampaGeo || {};
    var CEN = op.CEN || G.CEN, O = D.origen, desp = op.calce === 'rhino' ? 0 : D.desplazaRevit;
    var fil = op.fachadas ? function (f) { return op.fachadas.indexOf(f) >= 0; } : function () { return true; };
    var luz = op.luz || new THREE.Vector3(-0.45, 0.8, 0.55).normalize();
    var lodU = { value: new THREE.Vector2(D.controlSolar.lod[0], D.controlSolar.lod[1]) };
    if (G.LOD && G.LOD.perforado) lodU.value.set(G.LOD.perforado[0], G.LOD.perforado[1]);
    var perfU = { value: 1 };
    var mats = [], geos = [];
    // colores sRGB tal cual en pantalla (el visor escribe el color sin conversión)
    function col(h) { var c = new THREE.Color(); var n = parseInt(h.slice(1), 16); return c.setRGB((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, THREE.LinearSRGBColorSpace); }
    function mat(h, lamina, P) {
      var def = {}, u = { uColor: { value: col(h) }, uLuz: { value: luz } };
      if (op.corte) { def.CORTE = ''; u.uCortePos = op.corte.uCortePos; u.uCorteAct = op.corte.uCorteAct; u.uCorteDir = op.corte.uCorteDir; }
      if (lamina) { def.LAMINA = ''; u.uPerf = perfU; u.uLod = lodU; u.uP = { value: new THREE.Vector4(P[0], P[1], P[2], P[3]) }; }
      var m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, defines: def, side: THREE.DoubleSide });
      m.userData.ventanas = true; mats.push(m); return m;
    }
    // local (x hacia adentro, y lateral, z arriba) → mundo
    function base(x, y, z, ix, iy, lx, ly) {
      return { o: [x - ix * desp + O[0] - CEN[0], z + O[2], CEN[1] - (y - iy * desp + O[1])], i: [ix, 0, -iy], l: [lx, 0, -ly] };
    }
    function pt(b, x, y, z) { return [b.o[0] + b.i[0] * x + b.l[0] * y, b.o[1] + z, b.o[2] + b.i[2] * x + b.l[2] * y]; }

    var grupo = new THREE.Group(); grupo.name = 'ventanas-v7';
    var gV = new THREE.Group(); gV.name = 'ventanas-v7-canceles';
    var gC = new THREE.Group(); gC.name = 'ventanas-v7-control-solar';
    grupo.add(gV); grupo.add(gC);

    /* ---- canceles: marco (anillo de perfil) y vidrio, fusionados por material: 2 llamadas ---- */
    var pm = [], pv = [], nV = 0;
    function quad(a, b, c, d, out) { out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]); }
    D.ventanas.forEach(function (v) {
      if (!fil(D.fachadas[v[1]])) return;
      var t = D.tipos[v[0]], b = base(v[3], v[4], v[5], v[6], v[7], v[8], v[9]), w = t.w, h = t.h, e = t.perfil, x0 = t.marco[0], x1 = t.marco[1];
      var P = function (x, y, z) { return pt(b, x, y, z); };
      var ex = [[0, 0], [w, 0], [w, h], [0, h]], in_ = [[e, e], [w - e, e], [w - e, h - e], [e, h - e]];
      for (var k = 0; k < 4; k++) {
        var a = ex[k], bb = ex[(k + 1) % 4], c = in_[(k + 1) % 4], d = in_[k];
        quad(P(x0, a[0], a[1]), P(x0, bb[0], bb[1]), P(x0, c[0], c[1]), P(x0, d[0], d[1]), pm);   // cara exterior del anillo
        quad(P(x1, a[0], a[1]), P(x1, bb[0], bb[1]), P(x1, c[0], c[1]), P(x1, d[0], d[1]), pm);   // cara interior
        quad(P(x0, a[0], a[1]), P(x0, bb[0], bb[1]), P(x1, bb[0], bb[1]), P(x1, a[0], a[1]), pm); // canto exterior
        quad(P(x0, d[0], d[1]), P(x0, c[0], c[1]), P(x1, c[0], c[1]), P(x1, d[0], d[1]), pm);     // canto del vano
      }
      quad(P(t.vidrio, e, e), P(t.vidrio, w - e, e), P(t.vidrio, w - e, h - e), P(t.vidrio, e, h - e), pv);
      nV++;
    });
    function malla(arr, m) {
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      g.computeBoundingSphere(); geos.push(g); return new THREE.Mesh(g, m);
    }
    var mMarco = malla(pm, mat(D.colores.marco)), mVidrio = malla(pv, mat(D.colores.vidrio));
    mMarco.name = 'ventanas-v7-marcos'; mVidrio.name = 'ventanas-v7-vidrios';
    gV.add(mMarco); gV.add(mVidrio);

    /* ---- control solar: una InstancedMesh por lámina y fachada, y una para todas las tapas ---- */
    var CS = D.controlSolar, mods = CS.modulos.filter(function (q) { return fil(q[0]); });
    function lamina(pf) {   // tira del arco, de z 0 a 1 (la instancia la escala al alto); uv = (m a lo largo del arco, z)
      var p = [], uv = [], s = [0];
      for (var k = 1; k < pf.length; k++) s.push(s[k - 1] + Math.hypot(pf[k][0] - pf[k - 1][0], pf[k][1] - pf[k - 1][1]));
      for (k = 0; k < pf.length - 1; k++) {
        var a = pf[k], b = pf[k + 1];
        p.push(a[0], a[1], 0, b[0], b[1], 0, b[0], b[1], 1, a[0], a[1], 0, b[0], b[1], 1, a[0], a[1], 1);
        uv.push(s[k], 0, s[k + 1], 0, s[k + 1], 1, s[k], 0, s[k + 1], 1, s[k], 1);
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geos.push(g); return { g: g, L: s[s.length - 1] };
    }
    function tapaGeo(pf) {   // la «D» de la tapa: abanico desde el centro de la cuerda (es convexa)
      var p = [], c = [(pf[0][0] + pf[pf.length - 1][0]) / 2, (pf[0][1] + pf[pf.length - 1][1]) / 2];
      for (var k = 0; k < pf.length - 1; k++) p.push(c[0], c[1], 0, pf[k][0], pf[k][1], 0, pf[k + 1][0], pf[k + 1][1], 0);
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geos.push(g); return g;
    }
    var M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), T = new THREE.Vector3();
    function matriz(q, z0, esc) {   // q: [fac, alto, inf, sup, x, y, z, ix, iy, espejo]
      var b = base(q[4], q[5], q[6], q[7], q[8], -q[8] * q[9], q[7] * q[9]);
      X.set(b.i[0], 0, b.i[2]); Y.set(b.l[0], 0, b.l[2]); Z.set(0, esc, 0); T.set(b.o[0], b.o[1] + z0, b.o[2]);
      return M.set(X.x, Y.x, Z.x, T.x, X.y, Y.y, Z.y, T.y, X.z, Y.z, Z.z, T.z, 0, 0, 0, 1);
    }
    var im = {};
    ['O', 'S'].forEach(function (f) {
      var lista = mods.filter(function (q) { return q[0] === f; });
      if (!lista.length || !CS.perfiles[f]) return;
      ['verano', 'invierno'].forEach(function (lam) {
        var L = lamina(CS.perfiles[f][lam]), pr = CS.perforado[lam];
        // s = 0 está en el ángulo menor a: ahí va la proporción mayor (modulo.py: q = (b − θ)/(b − a))
        var m = new THREE.InstancedMesh(L.g, mat(D.colores[lam], true, [CS.perforado.paso, pr[1], pr[0], L.L]), lista.length);
        var alto = new Float32Array(lista.length);
        lista.forEach(function (q, k) { m.setMatrixAt(k, matriz(q, 0, q[1])); alto[k] = q[1]; });
        L.g.setAttribute('aAlto', new THREE.InstancedBufferAttribute(alto, 1));
        m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); m.name = 'control-solar-' + lam + '-' + f;
        gC.add(m); im[lam + f] = m;
      });
    });
    var tps = [];
    mods.forEach(function (q) { if (q[2]) tps.push([q, -CS.espesorTapa / 2]); if (q[3]) tps.push([q, q[1] + CS.espesorTapa / 2]); });
    var mT = new THREE.InstancedMesh(tapaGeo(CS.tapa), mat(D.colores.tapa), tps.length);
    tps.forEach(function (t, k) { mT.setMatrixAt(k, matriz(t[0], t[1], 1)); });
    mT.instanceMatrix.needsUpdate = true; mT.computeBoundingSphere(); mT.name = 'control-solar-tapas';
    gC.add(mT);
    padre.add(grupo);

    var tri = 0, llamadas = 0;
    grupo.traverse(function (o) {
      if (!o.isMesh) return; llamadas++;
      tri += o.geometry.attributes.position.count / 3 * (o.isInstancedMesh ? o.count : 1);
    });
    var umbrales = { perforado: [lodU.value.x, lodU.value.y] };
    return {
      grupo: grupo, ventanas: gV, controlSolar: gC, umbrales: umbrales,
      cifras: { ventanas: nV, modulos: mods.length, tapas: tps.length, triangulos: tri, llamadas: llamadas,
        modulosPorFachada: mods.reduce(function (a, q) { a[q[0]] = (a[q[0]] || 0) + 1; return a; }, {}) },
      // distancia de cámara al objetivo (m): lejos, los perforados se apagan del todo (además, cada hoyo se desvanece
      // por su propia distancia y por su tamaño en pantalla, así sirve también con la cámara ortogonal)
      lod: function (d) { perfU.value = d < umbrales.perforado[1] ? 1 : 0; return perfU.value === 1; },
      dispose: function () { if (grupo.parent) grupo.parent.remove(grupo); geos.forEach(function (g) { g.dispose(); }); mats.forEach(function (m) { m.dispose(); }); }
    };
  };
})();
"""

if __name__ == '__main__':
    main()
