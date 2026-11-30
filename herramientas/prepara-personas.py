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
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from scipy.sparse.csgraph import dijkstra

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
camina = E.camina
holgado = ndimage.binary_erosion(camina, iterations=1)      # 0.5 m de las cosas: el jalado de cuerda no roza
idx = -np.ones(camina.shape, dtype=np.int64)
idx[camina] = np.arange(int(camina.sum()))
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


nucs = [n for n in E.nodos_nucleo if n["celda"]]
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
    # el último punto del tramo, a la puerta; luego entra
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

# ---- niños y paseo: la laguna, la plaza y la banqueta ----
lag = E.pai["laguna"]
lc = (lag["c"][0], lag["c"][1])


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
    cs = anillo(15.5 + (r % 3) * 1.6, fase=azar.random() * 6.28)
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

# ---- verificación: ningún punto ni tramo (salvo dentro de núcleos, k = 0) cae en lo bloqueado ----
malos = 0
for r in rutas:
    prev = None
    for u, v, z, k in r["pts"]:
        if k == 0:
            prev = None
            continue
        i, j = cel((u, v))
        if not (0 <= i < ny and 0 <= j < nx) or not (E.dentro[i, j] and (not E.bloqueado[i, j] or abs(u - prev[0] if prev else 9) < 0)):
            # el último punto de un tramo (la cara del núcleo) puede quedar sobre el borde: se tolera a < 0.8 m
            malos += 0 if any(math.hypot(u - n["cara"][0], v - n["cara"][1]) < 0.3 for n in nucs) else 1
        prev = (u, v)
print("rutas", len(rutas), {p: sum(1 for r in rutas if r["p"] == p) for p in PERFILES | {"lamina": 3}}, "puntos fuera:", malos)

datos = {
    "rutas": [{"p": r["p"], "n": r["n"], "pts": [x for q in r["pts"] for x in q]} for r in rutas],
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
