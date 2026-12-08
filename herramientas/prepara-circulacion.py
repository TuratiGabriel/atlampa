"""La simulación de 3 meses de circulación → circulacion/circulacion.json (diagrama «Circulación» del visor).

    python herramientas/prepara-circulacion.py      (desde la raíz del repo; con numpy y scipy)

Lee la salida de ../simulacion/salida/tres_meses/ (python -m simulacion.tres_meses, desde la carpeta de Atlampa) y el
espacio de la simulación (../simulacion/salida/cache/espacio.pkl). Gabriel, 2026-12-08: la simulación vigente considera el
paisaje (Boceto 01d), el mercado v13, los límites y las entradas de los edificios, las circulaciones verticales y los
accesos del sitio; se muestra en el proyecto con un solo play (30 s = 13 semanas).

Qué sale (todo en el marco del visor, u v en m):
- rejilla: u0, v0, paso (1 m), nx, ny; mascara: celdas donde se puede gastar el piso (la PB caminable sin techo).
- semanas: el desgaste de cada semana (0…13) por celda, 0–255 (0 = intacto, 255 = pelado), sobre la máscara.
- final: el desgaste a 0.5 m al terminar (para el rojo del cierre), sobre su propia máscara.
- ejes: los recorridos más usados (esqueleto Zhang-Suen de lo pisado en 13 semanas) en 3 grosores: segmentos [u0, v0, u1, v1].
- gente: una muestra de los viajes (MUESTRA) [día, hora, ruta, ida/vuelta, perfil]; rutas: sus polilíneas (cm).
- puntos: accesos, entradas de los edificios y circulaciones verticales (núcleos y escaleras), para leer el plano.
- cifras: personas-viaje por día, pelado final, etc. (del reporte de la simulación).
"""
import json
import pickle
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage

AQUI = Path(__file__).resolve().parent.parent
SIM = AQUI.parent
sys.path.insert(0, str(SIM))
TM = SIM / "simulacion" / "salida" / "tres_meses"
CACHE = SIM / "simulacion" / "salida" / "cache" / "espacio.pkl"
SALIDA = AQUI / "circulacion" / "circulacion.json"

MUESTRA = 0.03          # fracción de viajes que se dibujan como gente (≈400 por día)
PASO = 1.0              # m de la rejilla de las semanas
UMBRALES = (0.35, 0.55, 0.75)   # desgaste final (0–1, a 1 m) desde el que una celda es eje fino / medio / grueso


def zhang_suen(b):
    """Esqueleto de una máscara booleana (Zhang-Suen, 1984)."""
    b = b.copy().astype(np.uint8)
    cambio = True
    while cambio:
        cambio = False
        for paso in (0, 1):
            p = np.pad(b, 1)
            P2, P3, P4, P5 = p[:-2, 1:-1], p[:-2, 2:], p[1:-1, 2:], p[2:, 2:]
            P6, P7, P8, P9 = p[2:, 1:-1], p[2:, :-2], p[1:-1, :-2], p[:-2, :-2]
            vec = [P2, P3, P4, P5, P6, P7, P8, P9, P2]
            B = sum(vec[:8])
            A = sum(((vec[k] == 0) & (vec[k + 1] == 1)).astype(np.uint8) for k in range(8))
            if paso == 0:
                c = (P2 * P4 * P6 == 0) & (P4 * P6 * P8 == 0)
            else:
                c = (P2 * P4 * P8 == 0) & (P2 * P6 * P8 == 0)
            quita = (b == 1) & (B >= 2) & (B <= 6) & (A == 1) & c
            if quita.any():
                b[quita] = 0
                cambio = True
    return b.astype(bool)


def segmentos(esq, u0, v0, paso):
    """Cada par de celdas vecinas del esqueleto → un segmento (sin repetir)."""
    out = []
    ii, jj = np.nonzero(esq)
    s = set(zip(ii.tolist(), jj.tolist()))
    for i, j in s:
        for di, dj in ((0, 1), (1, 0), (1, 1), (1, -1)):
            if (i + di, j + dj) in s:
                if di and dj and ((i + di, j) in s or (i, j + dj) in s):
                    continue        # la diagonal ya la cubre el codo
                out += [round(u0 + (j + 0.5) * paso, 1), round(v0 + (i + 0.5) * paso, 1),
                        round(u0 + (j + dj + 0.5) * paso, 1), round(v0 + (i + di + 0.5) * paso, 1)]
    return out


def main():
    meta = json.loads((TM / "meta.json").read_text(encoding="utf8"))
    rep = json.loads((TM / "reporte.json").read_text(encoding="utf8"))
    E = pickle.load(open(CACHE, "rb"))
    ext, res, nx, ny = meta["ext"], meta["res"], meta["nx"], meta["ny"]
    idx = np.array(meta["idx"])
    est = np.fromfile(TM / "pasto.bin", dtype=np.uint8).reshape(-1, len(idx))     # 1 + 91 días, h 0–255
    mask = np.zeros(nx * ny, bool)
    mask[idx] = True
    mask = mask.reshape(ny, nx)

    def plano(h):
        g = np.ones(nx * ny, np.float32)
        g[idx] = h / 255.0
        return g.reshape(ny, nx)

    # rejilla de 1 m (promedio de 2×2 celdas de 0.5 m)
    f = int(round(PASO / res))
    ny2, nx2 = ny // f, nx // f

    def baja(a):
        return a[:ny2 * f, :nx2 * f].reshape(ny2, f, nx2, f).mean(axis=(1, 3))
    m2 = baja(mask.astype(np.float32)) >= 0.5
    semanas = []
    for w in range(0, 14):
        d = min(w * 7, est.shape[0] - 1)
        g = 1 - baja(plano(est[d].astype(np.float32)))
        semanas.append(np.clip(np.round(g[m2] * 255), 0, 255).astype(int).tolist())
    fin = 1 - plano(est[-1].astype(np.float32))
    fin2 = 1 - baja(plano(est[-1].astype(np.float32)))

    # ejes: esqueleto de lo gastado, en 3 grosores
    ejes = []
    for k, umb in enumerate(UMBRALES):
        b = ndimage.binary_opening((fin2 >= umb) & m2, iterations=1)
        b = ndimage.binary_closing(b, iterations=1)
        lab, n = ndimage.label(b)
        if n:
            tam = ndimage.sum(b, lab, range(1, n + 1))
            b &= np.isin(lab, 1 + np.flatnonzero(tam >= 12))
        ejes.append(segmentos(zhang_suen(b), ext[0], ext[2], PASO))

    # gente: muestra de los viajes de cada día
    rng = np.random.default_rng(20261208)
    rutas_todas = json.loads((TM / "rutas.json").read_text(encoding="utf8"))
    gente, usadas = [], {}
    for d in range(1, meta["dias"] + 1):
        D = json.loads((TM / "dias" / f"d{d:02d}.json").read_text(encoding="utf8"))
        for t, r, i, p, n in zip(D["t"], D["r"], D["i"], D["p"], D["n"]):
            if rng.random() < MUESTRA:
                k = usadas.setdefault(r, len(usadas))
                gente.append([d - 1, round(t / 3600, 3), k, i, p])
    rutas = [None] * len(usadas)
    for r, k in usadas.items():
        xy = np.array(rutas_todas[r]).reshape(-1, 2) / 10.0 + [ext[0], ext[2]]
        xy = xy[::2] if len(xy) > 40 else xy            # a 1 m basta para la gente
        rutas[k] = np.round(xy, 1).ravel().tolist()

    puntos = dict(
        accesos=[dict(id=a["id"], v=a["tipo"] == "vehicular", p=[round(a["banqueta"][0], 2), round(a["banqueta"][1], 2)])
                 for a in E.accesos],
        entradas=[dict(z=k, p=[round(x, 2), round(y, 2)]) for k, v in E.entradas.items() for x, y in v],
        verticales=[dict(t="núcleo " + n["bloque"] + ("-E" if n["tipo"] == "elevadores" else "-S"),
                         p=[round(n["nodo"][0], 2), round(n["nodo"][1], 2)]) for n in E.nodos_nucleo]
                   + [dict(t="escalera " + e["programa"], p=[round(e["pie"][0], 2), round(e["pie"][1], 2)])
                      for e in E.escaleras],
    )
    cal = meta["calendario"]
    datos = dict(
        nota="Generado por herramientas/prepara-circulacion.py desde ../simulacion/salida/tres_meses (2026-12-08): "
             "paisaje Boceto 01d, mercado v13, límites y entradas de los edificios (Revit), circulaciones verticales, "
             "accesos P1–P5 y V1–V3. Población y rutinas: supuestos de la simulación.",
        rejilla=dict(u0=ext[0], v0=ext[2], paso=PASO, nx=nx2, ny=ny2,
                     mascara=np.flatnonzero(m2.ravel()).tolist()),
        semanas=semanas,
        final=dict(u0=ext[0], v0=ext[2], paso=res, nx=nx, ny=ny, idx=idx.tolist(),
                   v=np.clip(np.round(fin.ravel()[idx] * 255), 0, 255).astype(int).tolist()),
        ejes=ejes, gente=gente, rutas=rutas, perfiles=meta["perfiles"], colores=meta["colores"],
        dias=[dict(s=c["semana"], n=c["nombre"], p=c["personas"], ll=bool(c["lluvia"]), ev=c["eventos"],
                   um=c.get("uso_mercado"), uc=c.get("uso_cultura")) for c in cal],
        puntos=puntos,
        cifras=dict(personas_dia=round(sum(c["personas"] for c in cal) / len(cal)),
                    pelado_m2=cal[-1]["pelado"], caminable_m2=round(float(E.camina.sum()) * res ** 2),
                    rutas=len(rutas_todas), muestra=MUESTRA, reporte=rep.get("resumen", {})),
    )
    SALIDA.parent.mkdir(exist_ok=True)
    SALIDA.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(SALIDA, f"{SALIDA.stat().st_size / 1e6:.2f} MB · {len(gente)} personas · {len(rutas)} rutas · ejes",
          [len(e) // 4 for e in ejes])


if __name__ == "__main__":
    main()
