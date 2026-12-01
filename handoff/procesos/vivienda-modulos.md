# Vivienda modular

- Fuente: `Rhino/nuevos bloques.3dm` (sólo en la máquina de Gabriel; los datos ya generados vienen en el repo). Capa padre `Módulos` con `44SOC`, `modulos44/66/88`, `modulosamenidades` y `modulosextra`.
  Son 917 cajas exactas de 5.5×4×3 a −10°, 8 niveles. Las posiciones finales se toman de los gemelos en `Contexto.3dm`.
- 8 bloques independientes (B1–B4 norte, B5–B8 sur) con juntas de 1 m. B1 tenía 33 módulos corridos 1 m y ya se corrigió.
- `herramientas/prepara-modulos.py` genera `atlampa-modulos.js`: el shell, la visibilidad precalculada y las juntas sólo donde cambia el departamento.
- `herramientas/departamentos.py` saca los departamentos (A, B, C, D, amenidades, extras) de las plantas del artifact
  "Atlampa Vivienda Modular" y los escribe en `departamentos.json`. Los grupos de Rhino no sirven para esto.
- 85 módulos se quitaron porque estorbaban el aro; 17 junto al aro pasan a comercio (`modcom`).
- En el visor: botón Módulos en Capas; no se ocultan en los apartados. Gabriel no quiere tipologías como botones.
- **Edificio en el visor (2026-11-30):** el modelo de Rhino `forrevit 002 - ventanas v7 control solar.3dm` reemplaza la vivienda del
  Revit (con los núcleos del Revit). Cómo regenerarlo: `herramientas/revit-extractor/LEEME.md`, sección «La vivienda sale de Rhino».
