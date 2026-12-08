"""Rutas de las personas del visor → atlampa-personas-datos.js

    python herramientas/prepara-personas.py      (desde diagrama/)

Lee la retícula de navegación de la simulación de circulación de Gabriel
(../simulacion/salida/cache/espacio.pkl: columnas, núcleos, laguna, agua, helicoidales,
muros de las naves con puertas, accesos P1–P5; no se regenera) y traza, con Dijkstra
sobre esa retícula (0.5 m) y jalado de cuerda (línea de vista con 0.5 m de holgura), las
rutas de cada perfil: residente (acceso → núcleo de vivienda, escalera o elevador),
comprador del mercado (acceso → puerta de la nave → adentro), visitante de cultura,
trabajador de industria, niños y paseo (laguna, banqueta) y las circulaciones peatonales
de la lámina. Nada atraviesa columnas, núcleos, laguna, agua ni muros: se verifica al final.

Cada ruta: {"p": perfil, "pts": [u, v, z, k, …]} con k = 1 a la vista, 0 dentro de un núcleo
(escalera o elevador: la persona sólo se ve si ese elemento se está mostrando).
SUPUESTOS (editables aquí): niveles a los que suben los residentes, puertas de las naves
(las provisionales de la simulación), industria y cultura abiertas por todos lados.
"""
import json
import math
import pickle
import random
import re
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.sparse.csgraph import dijkstra
from shapely.geometry import Point, Polygon

AQUI = Path(__file__).resolve().parent.parent
SIM = AQUI.parent
sys.path.insert(0, str(SIM))
CACHE = SIM / "simulacion" / "salida" / "cache" / "espacio.pkl"
SALIDA = AQUI / "atlampa-personas-datos.js"

Z0 = 0.25               # altura a la que se camina en planta baja (como el visor)
NIVEL0, ENTREPISO = 10.6431, 3.3   # primer nivel de vivienda y entrepiso (historia: estacionamiento, elevadores)
PERFILES = {            # perfil → cuántas rutas se trazan
    "residente": 22, "comprador": 22, "cultura": 10, "industria": 8, "ninos": 8, "paseo": 6,
}
azar = random.Random(2026113)


def carga():
    with open(CACHE, "rb") as f:
        return pickle.load(f)


E = carga()
RES = 0.5
ny, nx = E.camina.shape
# ---- mobiliario del mercado (2026-11-30, Gabriel: «que no puedan pasar por encima de nada, ni bancas») ----
# La simulación no trae el mobiliario: se rasteriza aquí de atlampa-mercado.js (bancas, mesas, puestos, arriates,
# humedales, plataformas, escaleras, tanques, jardineras…). Cuenta todo lo que tenga algo entre 0.45 y 2.0 m de alto
# (de la rodilla a la cabeza): lo de la planta alta (≥ 4.28) y los pisos no estorban.
MER = json.loads(re.search(r"=\s*(\{.*\})\s*;?\s*$", (AQUI / "atlampa-mercado.js").read_text(encoding="utf8"), re.M).group(1))
BANDA = (0.45, 2.0)


def raster_tris(arr, M):
    a = np.asarray(arr, float).reshape(-1, 3, 3)
    for A, B, C in a:
        L = max(np.linalg.norm(B - A), np.linalg.norm(C - A), np.linalg.norm(C - B))
        n = max(1, int(math.ceil(L / 0.2)))
        i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1)); k = (i + j) <= n
        P = A + np.outer(i[k] / n, B - A) + np.outer(j[k] / n, C - A)
        P = P[(P[:, 2] > BANDA[0]) & (P[:, 2] < BANDA[1])]
        if not len(P):
            continue
        jj = ((P[:, 0] - E.u0) / RES).astype(int); ii = ((P[:, 1] - E.v0) / RES).astype(int)
        ok = (ii >= 0) & (ii < ny) & (jj >= 0) & (jj < nx)
        M[ii[ok], jj[ok]] = True
    return M


MUEBLE = np.zeros((ny, nx), bool)
for k in ("plataforma", "escalera", "local", "banca", "humedal", "agua_p", "arriate"):
    raster_tris(MER["paso3"][k], MUEBLE)
MESAS = raster_tris(MER["paso3"]["mesa"], np.zeros((ny, nx), bool)) | raster_tris(MER["sur"]["mesa_pb"], np.zeros((ny, nx), bool))
MUEBLE |= MESAS
for k in ("tanque", "cama", "columna", "escalera", "cubo", "local_pb", "jardinera"):
    raster_tris(MER["sur"][k], MUEBLE)
# el paisaje del Modo historia (Boceto 01d, atlampa-historia-paisaje.js): arbustivas, jardín inundable, agua y troncos.
# Los cubresuelos de pasto y pétreo sí se pisan. (La simulación sólo trae el paisaje viejo: laguna, estanques y filtros.)
HP = json.loads(re.search(r"=\s*(\{.*\})\s*;?\s*$", (AQUI / "atlampa-historia-paisaje.js").read_text(encoding="utf8"), re.M).group(1))


def poli(pol):
    out = []
    for p in pol:
        anillos = [[(r[i], r[i + 1]) for i in range(0, len(r) - 1, 2)] for r in p]
        g = Polygon(anillos[0], [a for a in anillos[1:] if len(a) >= 3]).buffer(0)
        if not g.is_empty:
            out.append(g)
    return out


PAISAJE = np.zeros((ny, nx), bool)
for m in HP["manchas"]:
    if m["cat"] in ("Arbustiva", "Jardín inundable"):
        for g in poli(m["pol"]):
            PAISAJE |= E.raster(g)
for a in HP["agua"]:
    for g in poli(a["pol"]):
        PAISAJE |= E.raster(g)
for t in HP["arboles"]:
    PAISAJE |= (E.X - t["c"][0]) ** 2 + (E.Y - t["c"][1]) ** 2 < 0.6 ** 2
MUEBLE |= PAISAJE
print("paisaje de historia: m2 bloqueados", PAISAJE.sum() * RES * RES)
LIBRE0 = E.camina & ~MUEBLE                                   # sin holgura: para hallar el adentro de los puestos
lab0, nl0 = ndimage.label(LIBRE0, structure=np.ones((3, 3)))
area0 = ndimage.sum(np.ones_like(lab0), lab0, index=np.arange(1, nl0 + 1)) * RES * RES
PRINCIPAL0 = lab0 == 1 + int(np.argmax(area0))
BLOQ_M = ndimage.binary_dilation(MUEBLE, iterations=1)        # 0.5 m de holgura alrededor de cada mueble
# el muro de fachada de las naves ya lo pone la simulación (con sus puertas provisionales): lo que el modelo del mercado
# dibuja a ≤ 1.2 m del perímetro (sus propias fachadas y cortinas) no cuenta, para que esas puertas no se cierren
for _nv in E.naves:
    _franja = E.raster(_nv["huella"].exterior.buffer(1.2))
    MUEBLE &= ~_franja
    BLOQ_M &= ~_franja
camina = E.camina & ~BLOQ_M

# ---- estaciones de Ecobici dentro del predio (sólo se ven con el proyecto completo; aquí ya estorban) ----
# SUPUESTO: 10 anclajes (8 o 6 si no cabe) a 0.85 m + tótem, 2.2 m de fondo, a cielo abierto, a 2.6–8.2 m del borde del predio y paralelas a él, a ≥ 3 m
# de un acceso y a ≥ 40 m entre sí; se buscan en las orillas de BUSCA_ECOBICI (la poniente no tiene lugar: todo es techo o acceso).
N_ANCLA, PASO_ANCLA, FONDO = 10, 0.85, 2.2
LARGO_EST = N_ANCLA * PASO_ANCLA + 1.4
pred = E.s["pred"]


def rect_celdas(c, t, largo, fondo, margen):
    """Celdas del rectángulo centrado en c, eje largo t, con margen."""
    n = (-t[1], t[0])
    hl, hf = largo / 2 + margen, fondo / 2 + margen
    poly = Polygon([(c[0] + t[0] * a * hl + n[0] * b * hf, c[1] + t[1] * a * hl + n[1] * b * hf) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return E.raster(poly)


ECOBICI = []
# bajo techo: la caja de cada edificio de planta baja (industria, cultura, naves) con 3 m de alero; ahí no van
TECHADO = np.zeros((ny, nx), bool)
for _z in ("industria", "cultura", "mercado norte", "mercado sur"):
    TECHADO |= E.raster(E.zonas[_z].envelope.buffer(3.0))
_borde = pred.exterior
# SUPUESTO: dónde se buscan (orillas del predio que quedan a cielo abierto en «El proyecto», vistas desde arriba: la
# vivienda cubre buena parte del predio): norte (Eulalia Guzmán), poniente (Fresno) y sur (Clavel).
BUSCA_ECOBICI = [("norte", (488.0, 488.3)), ("poniente", (448.0, 412.0)), ("sur", (485.0, 322.2))]
def busca_estacion(ap, nA):
    largo = nA * PASO_ANCLA + 1.4
    for d in np.arange(0.0, 60.0, 1.0):
        for sg in (1, -1):
            s0 = _borde.project(Point(ap)) + sg * d          # a lo largo del borde
            q = _borde.interpolate(s0 % _borde.length); q2 = _borde.interpolate((s0 + 0.5) % _borde.length)
            t = (q2.x - q.x, q2.y - q.y); lt = math.hypot(*t) or 1; t = (t[0] / lt, t[1] / lt)
            n = (-t[1], t[0])
            for off in np.arange(2.6, 9.0, 0.8):
                c = (q.x + n[0] * off, q.y + n[1] * off)
                if not pred.contains(Point(c)):
                    c = (q.x - n[0] * off, q.y - n[1] * off)
                if not pred.contains(Point(c)) or any(math.hypot(c[0] - e["c"][0], c[1] - e["c"][1]) < 40 for e in ECOBICI):
                    continue
                if any(math.hypot(c[0] - b["punto"][0], c[1] - b["punto"][1]) < 3 + largo / 2 for b in E.accesos):
                    continue
                R = rect_celdas(c, t, largo, FONDO, 0.6)
                if R.sum() and (camina[R] & E.en_predio[R] & (E.zona_id[R] == 0) & ~TECHADO[R]).all():   # a cielo abierto
                    # la bici asoma hacia el lado del predio (por donde se toma)
                    mira = (n[0], n[1]) if pred.contains(Point(c[0] + n[0] * 3, c[1] + n[1] * 3)) else (-n[0], -n[1])
                    return dict(c=(float(c[0]), float(c[1])), t=t, mira=mira, n=nA, largo=largo)
    return None


for nombre_eb, ap in BUSCA_ECOBICI:
    for nA in (N_ANCLA, 8, 6):         # si no cabe la de 10 anclajes, una más corta
        mejor = busca_estacion(ap, nA)
        if mejor:
            mejor["acceso"] = nombre_eb
            ECOBICI.append(mejor)
            camina = camina & ~rect_celdas(mejor["c"], mejor["t"], mejor["largo"], FONDO, 0.5)
            break
print("ecobici", [(e["acceso"], e["n"], [round(x, 1) for x in e["c"]]) for e in ECOBICI])

# ---- dónde atienden y dónde se sientan (se eligen antes del grafo: el asiento también estorba) ----
azar_e = random.Random(20261130)
_dt, (_ii, _jj) = ndimage.distance_transform_edt(~PRINCIPAL0, return_indices=True)
PUESTOS = []     # (celda, (fu, fv) hacia el pasillo, celdas del puesto)
for l, a in enumerate(area0, start=1):
    if not (1.0 <= a <= 12.0):
        continue
    cs = np.argwhere(lab0 == l)
    if PRINCIPAL0[cs[0][0], cs[0][1]] or not E.en_predio[cs[0][0], cs[0][1]]:
        continue
    cen = cs.mean(axis=0)
    c = tuple(int(x) for x in cs[np.argmin(((cs - cen) ** 2).sum(axis=1))])
    if _dt[c] * RES > 3.0:        # sin pasillo cerca: no es un puesto (bodega, hueco)
        continue
    m = (_ii[c], _jj[c]); fu, fv = m[1] - c[1], m[0] - c[0]; lf = math.hypot(fu, fv) or 1
    PUESTOS.append((c, (fu / lf, fv / lf), set(map(tuple, cs.tolist()))))
labM, nM = ndimage.label(MESAS, structure=np.ones((3, 3)))
ASIENTOS = []    # (celda, (fu, fv) hacia la mesa o al frente de la banca, tipo)
OCUPA = np.zeros((ny, nx), bool)
for l in range(1, nM + 1):
    sel = labM == l
    cs = np.argwhere(sel)
    if len(cs) < 2:
        continue
    cen = cs.mean(axis=0)
    anillo = ndimage.binary_dilation(sel, iterations=2) & ~ndimage.binary_dilation(sel, iterations=1) & camina
    cand = [tuple(int(x) for x in q) for q in np.argwhere(anillo)]
    azar_e.shuffle(cand)
    cuantos, puestos_m = azar_e.choice((1, 2, 2, 3)), []
    for q in cand:
        if len(puestos_m) >= cuantos:
            break
        if any(abs(q[0] - p[0]) + abs(q[1] - p[1]) < 3 for p in puestos_m):
            continue
        puestos_m.append(q)
    for q in puestos_m:
        fu, fv = cen[1] - q[1], cen[0] - q[0]; lf = math.hypot(fu, fv) or 1
        ASIENTOS.append((q, (fu / lf, fv / lf), "mesa"))
        OCUPA[q] = True
for b in MER.get("bancas_patio", []):
    c = E.celda((b[0], b[1]))
    if not (0 <= c[0] < ny and 0 <= c[1] < nx):
        continue
    m = (_ii[c], _jj[c]); fu, fv = m[1] - c[1], m[0] - c[0]; lf = math.hypot(fu, fv) or 1   # al lado libre más cercano
    ASIENTOS.append((c, (fu / lf, fv / lf), "banca"))
camina = camina & ~OCUPA
print("puestos", len(PUESTOS), "asientos", len(ASIENTOS))

_lab, _n = ndimage.label(camina, structure=np.ones((3, 3)))
_ar = ndimage.sum(np.ones_like(_lab), _lab, index=np.arange(1, _n + 1)) * RES * RES
camina = _lab == 1 + int(np.argmax(_ar))       # sólo lo que se alcanza desde los accesos (ni el adentro de los puestos ni lo cercado por jardineras)
print("caminable: componentes", _n, "m2 de la principal", round(float(_ar.max())), "(las demás quedan fuera)")
E.camina = camina
holgado = ndimage.binary_erosion(camina, iterations=1)      # 0.5 m de las cosas: el jalado de cuerda no roza
G, idx = E.grafo()


def cel(p):
    return E.celda(p)


def libre(p, rmax=6.0):
    i, j = cel(p)
    if 0 <= i < ny and 0 <= j < nx and camina[i, j]:
        return (i, j)
    return E._mas_cercana_libre(p, rmax)


def pt(c):
    return E.punto(*c)


def cuerda(celdas):
    """Jalado de cuerda: lo más recto que dejen la retícula y 0.5 m de holgura."""
    pts = [pt(c) for c in celdas]

    def vista(a, b):
        n = int(math.hypot(b[0] - a[0], b[1] - a[1]) / (RES * 0.5)) + 1
        for k in range(n + 1):
            u = a[0] + (b[0] - a[0]) * k / n
            v = a[1] + (b[1] - a[1]) * k / n
            i, j = cel((u, v))
            if not (0 <= i < ny and 0 <= j < nx) or not holgado[i, j]:
                return False
        return True
    out, a = [pts[0]], 0
    while a < len(pts) - 1:
        b = len(pts) - 1
        while b > a + 1 and not vista(pts[a], pts[b]):
            b -= 1
        out.append(pts[b]); a = b
    return out


_cache = {}


def desde(c):
    if c not in _cache:
        d, pre = dijkstra(G, directed=False, indices=int(idx[c]), return_predecessors=True)
        _cache[c] = (d, pre)
    return _cache[c]


inv = np.argwhere(camina)   # k → (i, j)


def camino(a, b):
    """Celdas de a a b (desde b hacia atrás por los predecesores de a)."""
    if a == b:
        return [a]
    if a is None or b is None or idx[a] < 0 or idx[b] < 0:     # una celda que el mobiliario tapó: no hay camino
        return None
    d, pre = desde(a)
    s = int(idx[a]); k = int(idx[b])
    if not np.isfinite(d[k]):
        return None
    out = []
    while k != s and k >= 0:
        out.append(tuple(inv[k])); k = int(pre[k])
    out.append(a)
    return out[::-1]


def tramo(a, b):
    c = camino(a, b)
    return cuerda(c) if c else None


def une(*tr):
    """Une tramos de puntos (quita el punto repetido) y vuelve a jalar la cuerda."""
    out = []
    for t in tr:
        if not t:
            return None
        out += t[1:] if out and math.hypot(out[-1][0] - t[0][0], out[-1][1] - t[0][1]) < 0.3 else t
    return out


def lista(p, k=1):
    return [(round(q[0], 2), round(q[1], 2), Z0, k) for q in p]


def puntos_en(zona, n, minsep=0.0):
    zid = E.zona_nombres.index(zona)
    ok = np.argwhere((E.zona_id == zid) & holgado & E.en_predio)
    if len(ok) < n:      # la zona quedó cercada (el pasto de cultura rodeado de arbustivas): a su orilla, por fuera
        ok = np.argwhere(ndimage.binary_dilation(E.zona_id == zid, iterations=16) & holgado & E.en_predio)
    azar.shuffle(ok.tolist())
    ls = ok.tolist(); azar.shuffle(ls)
    return [tuple(c) for c in ls[:n]]


rutas = []
accesos = [a for a in E.accesos if a["tipo"] == "peatonal"]
acc_cel = {a["id"]: libre(a["punto"]) for a in accesos}


def acc_pt(a):
    return pt(acc_cel[a["id"]])


def agrega(perfil, puntos_ruta, nombre=""):
    if puntos_ruta and len(puntos_ruta) >= 2:
        rutas.append({"p": perfil, "pts": puntos_ruta, "n": nombre})


# ---- residentes: acceso → puerta de un núcleo → (dentro del núcleo: sube) ----
def sube_nucleo(nuc):
    """Dentro del núcleo (k = 0): el elevador sube recto; la escalera, en zigzag de tramos de media planta."""
    h = next(c for c in E.cubos if c["bloque"] == nuc["bloque"] and c["tipo"] == nuc["tipo"])["huella"]
    cx, cy = nuc["centro"]
    minx, miny, maxx, maxy = h.bounds
    nivel = azar.choice([1, 1, 2, 3, 4, 5, 6])
    zt = NIVEL0 + ENTREPISO * nivel
    cara = nuc["cara"]
    d = math.hypot(cx - cara[0], cy - cara[1]) or 1
    ux, uy = (cx - cara[0]) / d, (cy - cara[1]) / d
    ent = (cara[0] + ux * 0.6, cara[1] + uy * 0.6)     # un paso adentro
    if nuc["tipo"] == "elevadores":
        return [(round(ent[0], 2), round(ent[1], 2), Z0, 0), (round(cx, 2), round(cy, 2), Z0, 0), (round(cx, 2), round(cy, 2), round(zt, 2), 0)]
    # escalera: dos tramos que suben ida y vuelta por la dimensión larga del núcleo
    L = max(maxx - minx, maxy - miny)
    ax = (1, 0) if maxx - minx >= maxy - miny else (0, 1)
    p0 = (cx - ax[0] * L * 0.25, cy - ax[1] * L * 0.25); p1 = (cx + ax[0] * L * 0.25, cy + ax[1] * L * 0.25)
    out = [(round(ent[0], 2), round(ent[1], 2), Z0, 0)]
    z = Z0
    cur, nxt = p0, p1
    out.append((round(cur[0], 2), round(cur[1], 2), Z0, 0))
    while z < zt - 0.01:
        z = min(zt, z + ENTREPISO / 2)
        out.append((round(nxt[0], 2), round(nxt[1], 2), round(z, 2), 0))
        cur, nxt = nxt, cur
    return out


CUBOS_R = np.zeros((ny, nx), bool)
for _c in E.cubos:
    CUBOS_R |= E.raster(_c["huella"])


def hasta_puerta(nuc):
    """De la celda libre frente al núcleo a 0.3 m de su puerta, sin pisar mobiliario ni el cubo (búsqueda en anchura en la
    retícula, sin la holgura de 0.5 m: junto a la puerta se puede pasar pegado a una banca). Puntos jalados con cuerda
    contra el mobiliario. None si la puerta queda encerrada."""
    from collections import deque
    cx, cy = nuc["centro"]; cara = nuc["cara"]
    ini = nuc["celda"]
    # junto a la puerta (1.2 m) se camina también la holgura del cubo; nunca el mobiliario ni el cubo
    cerca = (E.X - cara[0]) ** 2 + (E.Y - cara[1]) ** 2 < 1.2 ** 2
    pasa = E.dentro & ~MUEBLE & ~CUBOS_R & (~E.bloqueado | cerca)
    pasa[ini] = True
    # la meta: la celda libre más cercana a la puerta (a ≤ 1.2 m)
    cand = np.argwhere(pasa & cerca)
    if not len(cand):
        return None
    dd = (E.X[cand[:, 0], cand[:, 1]] - cara[0]) ** 2 + (E.Y[cand[:, 0], cand[:, 1]] - cara[1]) ** 2
    meta = tuple(cand[int(np.argmin(dd))])
    if ini == meta:
        return [pt(ini)]
    prev = {ini: None}; q = deque([ini])
    while q:
        c = q.popleft()
        if c == meta:
            break
        if abs(c[0] - ini[0]) + abs(c[1] - ini[1]) > 60:
            continue
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                n2 = (c[0] + di, c[1] + dj)
                if (di or dj) and 0 <= n2[0] < ny and 0 <= n2[1] < nx and pasa[n2] and n2 not in prev                         and (not (di and dj) or (pasa[c[0] + di, c[1]] and pasa[c[0], c[1] + dj])):
                    prev[n2] = c; q.append(n2)
    if meta not in prev:
        return None
    cs = []; c = meta
    while c is not None:
        cs.append(c); c = prev[c]
    pts = [pt(c) for c in cs[::-1]]

    def ve(a, b):
        n = int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1) + 1
        return all(not MUEBLE[cel((a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n))] for k in range(n + 1))
    out, a = [pts[0]], 0
    while a < len(pts) - 1:
        b = len(pts) - 1
        while b > a + 1 and not ve(pts[a], pts[b]):
            b -= 1
        out.append(pts[b]); a = b
    return out


nucs = [n for n in E.nodos_nucleo if n["celda"]]
for n in nucs:      # la celda frente a la puerta del núcleo, otra vez sobre lo caminable (el mobiliario pudo taparla)
    n["celda"] = libre(n["nodo"], 4.0)
nucs = [n for n in nucs if n["celda"]]
dos = list(range(len(accesos)))
for r in range(PERFILES["residente"]):
    nuc = nucs[r % len(nucs)]
    a = accesos[azar.choice(dos)]
    if r < len(nucs):    # cada núcleo con su acceso más cercano
        a = min(accesos, key=lambda q: math.hypot(acc_pt(q)[0] - nuc["nodo"][0], acc_pt(q)[1] - nuc["nodo"][1]))
    t = tramo(acc_cel[a["id"]], nuc["celda"])
    if not t:
        continue
    cara = nuc["cara"]
    # el último paso, a la puerta, rodeando el mobiliario (antes era una recta desde la celda libre, que podía quedar a
    # 4 m de la puerta, y cruzaba bancas y mesas: 2026-12-08); luego entra
    fin = hasta_puerta(nuc)
    if fin is None:      # puerta encerrada (humedal, arbustivas): el otro núcleo del mismo bloque, si lo hay
        otros = [o for o in nucs if o["bloque"] == nuc["bloque"] and o is not nuc and hasta_puerta(o) is not None]
        print("  OJO: la puerta del núcleo", nuc["bloque"], nuc["tipo"], "queda encerrada por mobiliario o paisaje;",
              ("entra por " + otros[0]["tipo"]) if otros else "su bloque no tiene otra puerta libre: no se dibuja esa ruta")
        if not otros:
            continue
        nuc = otros[0]; cara = nuc["cara"]
        t = tramo(acc_cel[a["id"]], nuc["celda"])
        fin = hasta_puerta(nuc)
        if not t or fin is None:
            continue
    t = une(t, fin)
    # hasta la cara de la puerta sólo si esa recta no pisa mobiliario (si no, entra al núcleo desde la meta)
    _a = t[-1]; _n = int(math.hypot(cara[0] - _a[0], cara[1] - _a[1]) / 0.1) + 1
    if all(not MUEBLE[cel((_a[0] + (cara[0] - _a[0]) * k / _n, _a[1] + (cara[1] - _a[1]) * k / _n))] for k in range(_n + 1)):
        t = t + [(cara[0], cara[1])]
    agrega("residente", lista(t) + sube_nucleo(nuc), nuc["bloque"] + " " + nuc["tipo"])

# ---- compradores: acceso → puerta de la nave → adentro ----
puertas = []
for n in E.naves:
    for p in n["puertas"]:
        puertas.append((n["nombre"], (p.x, p.y)))
for r in range(PERFILES["comprador"]):
    nombre, p = azar.choice(puertas)
    # afuera de la puerta (a 1.2 m) y adentro, hacia el centro de la nave
    nave = next(n for n in E.naves if n["nombre"] == nombre)
    cn = nave["huella"].centroid
    d = math.hypot(cn.x - p[0], cn.y - p[1]) or 1
    dentro_p = libre((p[0] + (cn.x - p[0]) / d * 4, p[1] + (cn.y - p[1]) / d * 4))
    fuera_p = libre((p[0] - (cn.x - p[0]) / d * 2.5, p[1] - (cn.y - p[1]) / d * 2.5))
    a = accesos[azar.choice(dos)]
    meta = puntos_en(nombre, 1)
    if not meta or not dentro_p or not fuera_p:
        print("  comprador sin puerta", nombre, bool(meta), dentro_p, fuera_p)
        continue
    t = une(tramo(acc_cel[a["id"]], fuera_p), tramo(fuera_p, dentro_p), tramo(dentro_p, meta[0]))
    agrega("comprador", lista(t) if t else None, nombre)

# ---- cultura, industria: a puntos dentro de la zona (abiertas: se entra por cualquier lado) ----
for perfil, zona in (("cultura", "cultura"), ("industria", "industria")):
    metas = puntos_en(zona, PERFILES[perfil] * 2)
    for r in range(PERFILES[perfil]):
        a = accesos[azar.choice(dos)]
        m = metas[r]
        t = une(tramo(acc_cel[a["id"]], m), tramo(m, metas[r + PERFILES[perfil]]))
        agrega(perfil, lista(t) if t else None, zona)

# ---- niños y paseo: la laguna (o el jardín mayor del Boceto 01d), la plaza y la banqueta ----
if "laguna" in E.pai:
    lag = E.pai["laguna"]
    lc = (lag["c"][0], lag["c"][1])
    R_VUELTA = 15.5
else:   # simulación vigente (2026-12-08): Boceto 01d, sin laguna; la vuelta es al jardín mayor, a ~5 m de su orilla
    _jm = max(E.pai["contornos"], key=lambda g: g.area)
    lc = (_jm.centroid.x, _jm.centroid.y)
    lag = dict(c=lc, r=round(math.sqrt(_jm.area / math.pi), 2))
    R_VUELTA = lag["r"] + 5.0


def anillo(r, n=28, fase=0.0):
    """Puntos de una vuelta a la laguna a radio r (los que cayeron en lo no caminable se saltan por la ruta más corta)."""
    celdas = []
    for k in range(n):
        th = fase + 2 * math.pi * k / n
        c = libre((lc[0] + r * math.cos(th), lc[1] + r * math.sin(th)), 3.0)
        if c and holgado[c]:
            celdas.append(c)
    return celdas


for r in range(PERFILES["ninos"]):
    cs = anillo(R_VUELTA + (r % 3) * 1.6, fase=azar.random() * 6.28)
    if len(cs) < 6:
        continue
    a = accesos[azar.choice(dos)]
    t = tramo(acc_cel[a["id"]], cs[0])
    parts = [t]
    for u, v in zip(cs[:-1], cs[1:]):
        parts.append(tramo(u, v))
    parts.append(tramo(cs[-1], cs[0]))
    t = une(*parts)
    agrega("ninos", lista(t) if t else None, "laguna")

# paseo: vuelta por la banqueta (esquinas del predio)
GUP = E.s["gup"]
ring = ((E.dentro) & ~E.en_predio) & holgado
esq = []
for q in [(446.8, 321.0), (560.0, 321.2), (560.0, 489.6), (446.8, 489.6)]:
    esq.append(libre(q, 4.0))
for r in range(PERFILES["paseo"]):
    ini = r % 4
    cs = [esq[(ini + k) % 4] for k in range(5)]
    parts = [tramo(a, b) for a, b in zip(cs[:-1], cs[1:])]
    t = une(*parts)
    agrega("paseo", lista(t) if t else None, "banqueta")

# ---- las circulaciones peatonales de la lámina (marco x 543–677, y 121–322), por la retícula ----
PB = dict(u0=448.02, u1=558.946, v0=322.228, v1=488.265)
R3 = [543, 121, 677, 322]


def img(x, y):
    return (PB["u0"] + (x - R3[0]) / (R3[2] - R3[0]) * (PB["u1"] - PB["u0"]), PB["v1"] - (y - R3[1]) / (R3[3] - R3[1]) * (PB["v1"] - PB["v0"]))


LAMINA = [[[527, 140], [548, 138], [575, 140], [600, 150], [622, 165], [640, 185], [658, 205], [678, 216], [702, 219]],
          [[625, 106], [624, 130], [622, 160], [616, 200], [612, 230], [610, 255], [600, 280], [580, 295], [560, 308], [552, 330], [551, 355]],
          [[556, 210], [575, 205], [592, 190], [605, 170], [620, 160], [632, 158]]]
for k, p in enumerate(LAMINA):
    cs = []
    for q in p:
        u, v = img(*q)
        u = min(max(u, 446.8), 560.0); v = min(max(v, 321.0), 489.6)
        c = libre((u, v), 6.0)
        if c and (not cs or c != cs[-1]):
            cs.append(c)
    t = une(*[tramo(a, b) for a, b in zip(cs[:-1], cs[1:])])
    agrega("lamina", lista(t) if t else None, "lámina %d" % (k + 1))

# ---- estancias (2026-11-30): quien atiende los puestos y quien se sienta (bancas y mesas); algunos se paran y se van ----
# Cada ruta con "e": [pausa al inicio (s), pausa al final (s), modo (1 sentado al inicio, 2 atiende), fu, fv (a dónde mira
# en las pausas)]. El visor hace el ciclo: pausa 0 → camina → pausa 1 → regresa. SUPUESTOS editables: 3 de cada 4 puestos
# atendidos; la mitad de los sentados no se para; los que se paran van a un acceso o a una puerta de las naves.
def r2(x):
    return round(float(x), 2)


for c, (fu, fv), cs in PUESTOS:
    if azar_e.random() > 0.75:
        continue
    p = pt(c)
    pts = [(r2(p[0]), r2(p[1]), Z0, 1)]
    ok = False
    for sgn in (1, -1):        # se mueve a lo largo del mostrador (perpendicular a donde mira), si cabe
        q = (p[0] - fv * 0.8 * sgn, p[1] + fu * 0.8 * sgn)
        if E.celda(q) in cs:
            pts.append((r2(q[0]), r2(q[1]), Z0, 1)); ok = True
            break
    if not ok:
        pts.append((r2(p[0] + fu * 0.15), r2(p[1] + fv * 0.15), Z0, 1))
    rutas.append({"p": "sirve", "pts": pts, "n": "puesto", "e": [r2(4 + azar_e.random() * 10), r2(4 + azar_e.random() * 10), 2, r2(fu), r2(fv)]})

destinos = [acc_cel[a["id"]] for a in accesos] + [c for c in (libre(p, 4.0) for _, p in puertas) if c]
for c, (fu, fv), tp in ASIENTOS:
    p = pt(c)
    asiento = (r2(p[0]), r2(p[1]), Z0, 1)
    se_va = azar_e.random() < 0.5
    t = None
    if se_va:
        ini = libre((p[0] - fu * 0.8, p[1] - fv * 0.8), 3.0) if tp == "mesa" else libre((p[0] + fu * 0.8, p[1] + fv * 0.8), 3.0)
        dest = azar_e.choice(destinos)
        t = tramo(ini, dest) if ini else None
    if t:
        rutas.append({"p": "sienta", "pts": [asiento] + lista(t), "n": tp,
                      "e": [r2(20 + azar_e.random() * 45), r2(1 + azar_e.random() * 4), 1, r2(fu), r2(fv)]})
    else:
        rutas.append({"p": "sienta", "pts": [asiento, (r2(p[0] + fu * 0.2), r2(p[1] + fv * 0.2), Z0, 1)], "n": tp,
                      "e": [99999, 0, 1, r2(fu), r2(fv)]})

# ---- las rutas de «El proyecto» del Modo historia (andadores del Boceto 01d): eran rectas de punta a punta y cruzaban
# puestos y jardineras; aquí se trazan por la retícula. Las de los pisos altos (rutasAlto) se quedan como están.
HIST = []
for r in HP["rutas"]:
    a0, b0 = libre((r[0], r[1]), 4.0), libre((r[2], r[3]), 4.0)
    t = tramo(a0, b0) if a0 and b0 else None
    if t and len(t) >= 2:
        HIST.append([x for q in t for x in (round(q[0], 2), round(q[1], 2))])
print("rutas de historia", len(HIST), "de", len(HP["rutas"]))

# ---- verificación: ningún punto ni tramo (salvo dentro de núcleos, k = 0) cae en lo bloqueado ----
malos = 0
for r in rutas:
    if "e" in r:          # estancias: el asiento y el puesto están dentro del mueble a propósito
        continue
    prev = None
    for u, v, z, k in r["pts"]:
        if k == 0:
            prev = None
            continue
        i, j = cel((u, v))
        if not (0 <= i < ny and 0 <= j < nx) or not (E.dentro[i, j] and (not E.bloqueado[i, j] or abs(u - prev[0] if prev else 9) < 0)):
            # el último punto de un tramo (la cara del núcleo) puede quedar sobre el borde: se tolera a < 0.8 m
            malos += 0 if any(math.hypot(u - n["cara"][0], v - n["cara"][1]) < 1.25 for n in nucs) else 1   # (la holgura junto a la puerta se camina)
        prev = (u, v)
# y nada cruza el mobiliario (muestreo cada 0.1 m; las estancias, desde que salen del asiento o del puesto)
cruces = 0
for r in rutas:
    P = r["pts"][1:] if "e" in r else r["pts"]
    for (u0, v0, z0, k0), (u1, v1, z1, k1) in zip(P[:-1], P[1:]):
        if k0 == 0 or k1 == 0:
            continue
        n = int(math.hypot(u1 - u0, v1 - v0) / 0.1) + 1
        for q in range(n + 1):
            i, j = cel((u0 + (u1 - u0) * q / n, v0 + (v1 - v0) * q / n))
            if 0 <= i < ny and 0 <= j < nx and MUEBLE[i, j]:
                cruces += 1
                print("  cruza", r["p"], r["n"], round(u0, 1), round(v0, 1), "->", round(u1, 1), round(v1, 1))
                break
print("tramos que cruzan mobiliario:", cruces)
print("rutas", len(rutas), {p: sum(1 for r in rutas if r["p"] == p) for p in PERFILES | {"lamina": 3, "sirve": 0, "sienta": 0}}, "puntos fuera:", malos)

datos = {
    "rutas": [dict({"p": r["p"], "n": r["n"], "pts": [x for q in r["pts"] for x in q]}, **({"e": r["e"]} if "e" in r else {})) for r in rutas],
    # estaciones de Ecobici: [u, v, tu, tv (eje largo), mu, mv (hacia donde asoman las bicis), anclajes]
    "historia": HIST,
    "ecobici": [[r2(e["c"][0]), r2(e["c"][1]), r2(e["t"][0]), r2(e["t"][1]), r2(e["mira"][0]), r2(e["mira"][1]), e["n"]] for e in ECOBICI],
    "laguna": [round(lc[0], 2), round(lc[1], 2), lag["r"]],
    "nave_puertas": [{"n": n, "p": [round(p[0], 2), round(p[1], 2)]} for n, p in puertas],
    "accesos": [{"id": a["id"], "p": [round(acc_pt(a)[0], 2), round(acc_pt(a)[1], 2)]} for a in accesos],
}
SALIDA.write_text(
    "/* Rutas de las personas. Generado por herramientas/prepara-personas.py: no editar a mano.\n"
    "   Retícula de navegación (0.5 m) de la simulación de circulación (columnas, núcleos, laguna, agua, helicoidales,\n"
    "   muros con puertas de las naves), Dijkstra y jalado de cuerda. rutas[i].pts = [u, v, z, k, …] (k 0: dentro de\n"
    "   un núcleo, sólo se ve si el núcleo se muestra). Marco del diagrama, metros. */\n"
    "export default " + json.dumps(datos, separators=(",", ":")) + ";\n", encoding="utf8")
print("escrito", SALIDA, SALIDA.stat().st_size // 1024, "KB")
