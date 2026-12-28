# Visor 3D (`diagrama/`, repo github.com/TuratiGabriel/atlampa)

## Archivos
| Archivo | Qué es |
|---|---|
| `atlampa-3d.js` | Motor Three.js 0.170 (de `lib/`, por importmap). Arma piezas, estilos, apartados, aislar y diagramas. |
| `atlampa-geo.js` | Geometría compartida: predio, aro, `G.pares`, recortes. |
| `atlampa-pagina.js` | Tablero. Cambia de apartado sin recargar (pushState) y conserva las capas en sessionStorage. |
| `herramientas/paginas.py` | Genera `index.html` y cada apartado (ficha: título, desc, datos). No edites los HTML a mano. Tiene `V`, la versión que hay que subir. |
| `herramientas/servidor.py` | Servidor local sin caché, puerto 8130 (`.claude/launch.json`). |
| `herramientas/ramas.py` | Estado de las ramas, ver cualquier rama (o todas mezcladas) en local y mezclar sin pelear con `V` ni las páginas. Ver `ramas-y-version-local.md`. |
| `herramientas/revisa.py` | Revisión antes de subir (< 1 s): conflictos, sintaxis, páginas al día, archivos que pide el sitio, `programa/` y, con `--base origin/master`, que `V` haya subido. Corre sola en cada PR (`.github/workflows/revisa.yml`). |
| `lib/` | Three.js 0.170.0 y los complementos que se usan, copiados del paquete de npm. El sitio no depende de ningún CDN. |

Three.js va en `lib/` (2026-10-13): el sitio funciona sin internet. Si un script necesita otro complemento (`three/addons/…`), cópialo de
`three@0.170.0/examples/jsm/` a `lib/three-0.170.0-addons/` con la misma ruta; `revisa.py` avisa si falta.
Vercel no publica `*.3dm`, `herramientas/`, `handoff/` ni `.github/` (`.vercelignore`).

## Tablero (igual en todas las páginas)
- El modelo ocupa la pantalla completa.
- Menús arriba a la derecha:
  - **Propuesto:** inspeccionar u ocultar cada parte.
  - **Capas:** paisaje, sol, contexto, módulos, estructura.
  - **Diagramas:** Nolli, esquema compositivo, corte a 1.75.
  - **Vista:** Color, y Resaltar uno a la vez (público/privado, vivienda, comercio, cultura, industria).
  - **Apartados** y **Leyenda**.
- Minimapa y zoom en la esquina; ficha del apartado a la izquierda.
- Cambiar de apartado sólo cambia la ruta y la ficha: **no** cambia la configuración del usuario.
- Cámara libre como en Rhino: orbitar, mover sin topes y zoom hacia el cursor.
- **Aislar** (doble clic): cada parte es una pieza suelta. Clic la selecciona (velo rojo), TransformControls la mueve, H la oculta y Esc la suelta.
  No se guarda nada.

## Cómo entra un programa
1. Su script genera `window.ATLAMPA_<PROG>`.
2. En `atlampa-3d.js`: `const X = DATOS` (en todas las escenas, con todo su detalle; no lo condiciones a `ESC`). Arma con `pieza('<prog>-<parte>', '<programa>', orden)`
   y registra partes con `parte(...)`. Modelo a seguir: bloque `if (MERCADO)`.
3. En `paginas.py` añade el script y la ficha, y sube `V`.

## Estilo (no inventes otro)
**Ojo (2026-10-13):** con `interfaz-ux` («Renueva visor con estilo clay editorial») el tablero pasó a fondo claro y volúmenes con color.
Lo de abajo es el estilo anterior y está por actualizar: antes de tocar el estilo, mira `atlampa.css` y la paleta de `atlampa-3d.js`.

- Fondo negro. Volúmenes negros **sin relleno**, sólo aristas a mano (el trazo se pasa de las esquinas). Blanco a .72.
- Jerarquía por línea: el proyecto grueso, lo que acompaña gris y delgado, el contexto más delgado.
- **Nada transparente:** lo ajeno va opaco y apagado. Resaltar deja lo demás al 15 %.
- Colores de programa, siempre ≤ 34 % mezclados con el gris:

  | Programa | Color |
  |---|---|
  | vivienda | `#ff5cb0` |
  | comercio | `#8a98ff` |
  | industria | `#d2d4d8` |
  | cultura | `#c9a6ff` |
  | público | `#ff6f63` |
  | verde | `#a8e063` |
  | agua | `#8fd0ff` |
  | aro | `#f2c14e` (nunca se apaga) |

- La industria y la vivienda son espacio privado; lo demás es público.
- Sin rótulos dentro del predio; las cotas van en cortes.
- Árboles y personas son croquis existentes (siluetas distintas entre sí). Usa los que hay.
- Esquema compositivo: sólo líneas 2D blancas, un acento rojo y el modelo muy tenue.

## Rendimiento
El SVG daba 10–15 fps; por eso se migró a WebGL. Para que la carga se sienta ligera, el contexto se arma en tandas y las piezas se guardan en caché.

## Salud del visor (2026-12-01)
Lo que evita que el visor quede a medias o cambiado sin que nadie lo note (`atlampa-pagina.js`, bloque «Salud del visor»):
- **Carga:** los `.bin` se piden hasta 3 veces (el 2.º y 3.º sin caché), se revisa su tamaño y se ve una barra de avance.
  Si no bajan, o el navegador no tiene WebGL, la pantalla lo dice con «Reintentar».
- **Fallas:** un módulo que no carga, una tarea de fondo que truena (la cola sigue), un error de script: aviso abajo a la
  izquierda con «Recargar». En el motor, `falla(donde, e)` las manda a la página; úsalo en código nuevo en vez de `console.warn`.
- **Tarjeta de video:** si suelta el contexto WebGL (suspender, cambio de GPU con batería), la escena se vuelve a armar sola.
- **Armado trabado:** si la animación de armar no acaba en 8 s, se completa de golpe (`dib.completa()`) y se sueltan los controles.
- **Vista cambiada:** si algo está oculto o apagado (vivienda, paisaje, color, resaltado, corte), un aviso lo dice con
  «Restablecer» (también en Vista → «Restablecer como al abrir»). Recargar ya no conserva cortes ni cámara: sólo pasan de un
  apartado a otro. La capa «Módulos» se llama ahora **Vivienda** (apaga toda la vivienda).
- **Antes de presentar:** al entrar al modo presentación se avisa si hubo fallas o si la vista está cambiada.
- **Prueba:** `python herramientas/prueba-visor.py [URL] --fallas` abre el visor en Edge sin ventana y revisa
  `body[data-visor-estado]` (`listo` / `falla`); con `--fallas` simula `?falla=fondo` y `?falla=bin`. Córrela antes de una entrega.

## Guía de entrada, «Ver renders» y renders en el celular (2026-12-10)
- **«Ver renders»** (`atlampa-guia.js` / `.css`): botón blanco con miniaturas, siempre a la vista en la general (celular: al centro
  sobre la barra; escritorio: abajo a la izquierda). Prende el render y vuela a la vista 26; se esconde con el render prendido.
- **Guía de entrada:** sólo la primera vez en ese navegador (`localStorage` `atlampa-guia-vista`), `?intro` la fuerza y «?» la
  repite. Sin HUD, 4 pasos con barra tipo historias: contexto urbano → predio → corte hasta el nivel 4 → personas y circulación →
  una pista sobre el botón. Tocar el modelo, Esc o «Saltar» la terminan y dejan todo como estaba. No corre con movimiento
  reducido, con `#…` en la dirección (capturas) ni fuera de la general.
- **Renders en pantallas angostas** (`atlampa-vistas-ia.js`, `muestraFoto`): ya armado el render, la misma imagen se pone como foto
  completa (del tamaño de la toma se encoge hasta verse entera, con fondo difuminado). Deslizar = otra vista, tocar = ampliar y
  recorrer, deslizar abajo = volver al modelo. En horizontal queda la toma a pantalla completa. El rótulo trae ‹ › en todas las pantallas.
- `window.AtlampaPagina` (en `atlampa-pagina.js`): render, contexto, capas, corte y encuadre para la guía; no toca el motor.
- Vista previa del link (Open Graph, en `paginas.py`): render 26 + una línea. `URL_SITIO` es la dirección pública.

### Ronda 2 (2026-12-10)
- **Pantalla de carga** (`atlampa-guia.js`): la elevación larga de la vivienda (en el cel, un volumen arriba del otro); un haz
  recorre los módulos capa por capa, de atrás hacia adelante, y lo recorrido se apaga poco a poco. Mínimo una vuelta (2.6 s).
- **Guía** (~12 s, sin botón para repetirla; `?intro` la fuerza): contexto de afuera hacia adentro → predio → corte rápido →
  zoom a una persona y la sigue (`dib.personaGuia()`, `flota.ubica/elige` en `atlampa-personas.js`) → se aleja a la circulación.
- **Circulación:** pasa sola a planta (y regresa al apagarla) y deja todo el modelo tenue (`tenueCirc` en `atlampa-3d.js`);
  ya no apaga la vivienda.
- **Minimapa:** chico y tenue; tocarlo lo abre (fachadas y zoom) y se cierra a los 3.5 s. Con el render: sólo norte y cámara, mínimo.
- **Carrete de vistas:** sin «Vistas FR» ni flechas; miniaturas chicas y translúcidas; se apaga si no se toca.
- **Foto en el celular:** ya no se encoge; va a ~40 mm (LENTE 1.15 sobre la toma) y el giroscopio mueve el punto de mira
  (iOS pide permiso al tocar «Ver imágenes objetivo», una miniatura o ‹ ›). Sin giroscopio se arrastra; tocar = completa.
- Teclas (Esc, ayuda de ratón) ocultas en pantallas táctiles.
- Boceto aparte (no está en master): rama `claude/boceto-historias`, `planeacion/boceto-historias-destacadas.html`.

## Ronda 3 (2026-12-10): un solo menú, sin giroscopio, carga en todo

Gabriel, después de probar el preview:
- **Un solo menú con y sin render.** El carrete de las vistas está siempre (también sin el render y en los apartados);
  tocar una miniatura prende el render y vuela a ella. Abajo va el rótulo: dónde estás (texto libre, sin número:
  `LUGAR` en `atlampa-vistas-ia.js`; sin vista, «El predio en 3D · elige una imagen…» o el apartado), ‹ › y
  «Volver al modelo» con una vista, «Quitar render» sin vista, y «Herramientas», que abre la barra de menús de siempre
  (`body.menu-simple` / `body.menu-abierto`, en `atlampa-guia.css`). En aislado sigue su barra con Salir. Ya no hay
  botón «Ver imágenes objetivo»: la pista final señala el carrete.
- El nombre de la vista sale ya con el render armado (no mientras vuela o carga).
- **Botones con las proporciones del carrete** en todos los modos: 30 px de alto (28 en el celular), translúcidos,
  borde fino, letra de 12 px (`atlampa-guia.css`, «todos los botones»).
- **Sin giroscopio** (no le gustó, y sólo respondía en la primera imagen): en el celular la foto se arrastra.
- **Pantalla de carga más chica**: un tramo de 9 módulos del primer volumen. Es la misma para todo lo que carga
  después: `window.AtlampaCarga.pon(clave, texto)` / `quita(clave)`; sale sólo si tarda más de 350 ms y se queda al
  menos 700 ms. La usan: la imagen de una vista (se baja mientras la cámara vuela), el contexto, la circulación y el
  salto a otro apartado (ese, de inmediato). En la guía no sale.
- **Guía: del contexto al corte sin «recargar».** El contexto ya no se apaga al acercarse (eso rehacía el encuadre):
  la cámara baja al encuadre del predio con el contexto puesto y el contexto se va cuando la cámara está encima de la
  persona. El toque que corta la guía ya no entra al edificio de abajo; y cortarla justo al aparecer las personas
  ya no deja el aviso «una parte del modelo no se armó bien».
- El color de la vivienda: medido contra la versión de antes de la ronda 1 (a4a072f), en el modelo normal y en el
  render el color es el mismo, pixel por pixel; lo único tenue a propósito es la planta de la circulación.

## Ronda 4 (2026-12-11): escritorio, una sola jerarquía Predio → Uso → Imagen

Criterio de Gabriel: nada por tenerlo; sólo lo que funcione, haga más intuitiva la experiencia, quede bien en conjunto
y se vea profesional. Todo sale de las piezas que ya había (carrete, rótulo, etiqueta del ratón, ficha de datos):
- **El carrete va por uso** (Vivienda, Mercado, Industria, Arte y cultura, Aro: `USOS` y `usoDe` en
  `atlampa-vistas-ia.js`). En el predio, todas con un separador entre usos y, en escritorio, el nombre del uso sobre la
  primera de cada grupo. En un apartado (industria.html…) o con un uso aislado (la vivienda), sólo las de ese uso; ‹ ›
  y las flechas recorren lo que se ve. Elegir una desde el aislado sale del aislado y vuela.
- **Volver** (y Esc) regresa a donde se estaba antes de la primera imagen, con la misma cámara, y si el render lo
  prendió el carrete, lo apaga: todo queda como estaba. Arrastrar sobre la imagen sigue soltando la cámara ahí
  («Explorando desde la imagen», con Volver).
- **Datos** en el rótulo: el mismo panel del punto blanco (que ya no va suelto), con los datos de donde se está
  (predio, vivienda, industria…). La línea gris de atajos tampoco: los atajos van en los botones (Esc en Volver).
- **Rótulo sin imagen:** «El predio · 18 imágenes objetivo», «Vivienda · 6 imágenes objetivo».
- **Al pasar el ratón** sobre la vivienda también sale su etiqueta («Vivienda →»), con el estilo de los botones.
- **Escritorio:** el carrete casi entero mientras se ve el modelo (es la navegación principal) y tenue sólo sobre una
  imagen; miniaturas de 60×34 (84×47 desde 1700 px) para que las 18 quepan sin desplazarse en 1440; los menús de
  Herramientas con su texto; sobre la imagen, el lugar como pie de foto.
- **Más rápido:** al detener el ratón sobre una miniatura, la imagen se empieza a bajar; con ‹ ›, la siguiente también.
- Se dejaron fuera, a propósito: comparador modelo ↔ render (la transición ya hace ese trabajo), hoja de atajos «?» y
  cambiar el encuadre del motor.

## Ronda 5 (2026-12-13): celular, carga e intro
Gabriel: la carga hacía todo más tardado, la intro con textos y pasos se trababa, en el cel los botones se enciman.
- **Pantalla de carga:** 6 × 3 módulos, una sola capa, sólo CSS (animaciones de opacidad, no usa el hilo principal).
  Sin vuelta mínima: se va en cuanto el modelo está listo (antes esperaba al menos 2.6 s).
- **Intro = video de 10 s sin texto** (`intro/intro-movil.mp4` vertical 540×1168, `intro-escritorio.mp4` 1280×720, con su
  `.jpg` de póster). Corre mientras el modelo carga detrás; tocar o Esc la salta (ese toque no llega al modelo); si
  termina antes que el modelo queda la carga. Misma regla de antes: primera vez en ese navegador, `?intro` la fuerza.
  Se graba con `herramientas/graba-intro.js` (reloj falso de Playwright, 1/30 s por cuadro): contexto → predio →
  corte al nivel 4 y de regreso → una persona en el aro → el encuadre con que abre el visor. Regrabar si cambia el modelo.
  Se quitó la guía en vivo (5 pasos con texto y barras). La pista final («Toca una imagen…») sigue.
- **Capas sin encimes:** la capa de Datos va en `body` (estaba dentro del tablero, detrás de la foto del render: en el
  cel se abría sin verse). Orden: modelo · foto · carrete/rótulo · Datos con su fondo · rótulo. Datos abre y cierra;
  con Datos abierto se van el carrete y el letrero del lugar; Herramientas y los demás botones del rótulo cierran Datos.
  `AtlampaPagina.datos(si)`.
- **Modo presentación sin teclado:** botón del ojo, tenue, arriba a la izquierda (sólo táctil / angosto); sale también
  del modo historia.

## Ronda 6 (2026-12-14/15): ciclo medir → mejorar → medir, en un cel simulado
Banco (en el scratchpad de la sesión, no en el repo): Edge sin ventana, 390×844 táctil, CPU 4× más lenta, red 4G 12 Mbps,
servidor con gzip (Vercel sirve Brotli). Mide carga, bloqueo del hilo, cuadros al girar, latencia de cada botón, encimes
y si cada flujo funciona; base y candidato intercalados (la máquina mete mucho ruido en la carga). Un cambio se queda
sólo si mejora y la escena sale idéntica (vértices y suma de control de todas las mallas y líneas).
- **cand-2:** las aristas del Revit (EdgesGeometry, ~5 s en cel) en otro hilo (`atlampa-aristas-hilo.js`); la cola de
  fondo espera mientras la mano toca/gira/hace zoom (`tMano`, `FONDO_QUIETO` 900 ms).
- **cand-3:** galería directa en el cel (táctil y angosto): tocar una miniatura abre la foto completa sin armar el
  render (armarlo costaba 14–18 s de página trabada). Con el render ya prendido sigue el camino de siempre.
- **cand-4:** acumuladores `Malla.tri`/`Lineas.seg` sin «...»; los resultados del hilo de aristas se arman en la cola
  (también esperan a la mano quieta); un solo reloj de fondo (`agendaFondo`).
Mediana de 3 pares master → cand-4: cuadro p95 al girar 617 → 51 ms; bloqueo durante el giro 7.0 → 0.45 s; abrir una
imagen 5.3 → 0.03 s; usable 19.6 → 17.2 s; botones tapados 17 → 3.
Pendiente: el armado inicial sigue siendo una tarea síncrona de ~10 s en cel (monta); `pivote()` (rayo al empezar el
gesto, ~350 ms en cel); `pinta` 50–80 ms por cuadro con 2336 objetos (fusionar geometrías).

## Ronda 7 (2026-12-15): el cel sin «Herramientas» y la historia en vertical (sólo ≤ 820 px; escritorio igual)
Gabriel, probando el PR #34 en su cel:
- **Sin «Herramientas»:** la barra va siempre a la vista sobre el rótulo: Capas, Vista, render, recorrido, historia y
  presentación. Fuera en el cel: el menú de las partes (Propuesto), «Vivienda» en Capas, y en Vista: Perspectiva, Planta y
  «Vista › Restablecer como al abrir»; también «Salir» del aislado (`atlampa-guia.css`, ronda 7).
- **Tocar una parte la aísla** (`celularUI()` en `suelta`, `atlampa-pagina.js`): la vivienda ahí mismo; los demás usos
  van a su apartado ya aislados (`aislar()` → `porAislar`). Bajo el carrete sale «‹ Nombre» (`.hud-regresa`,
  `ponRegresa()`): regresa a todo el proyecto (sale del aislado y vuelve a la general).
- **Historia en el cel** (`atlampa-historia.js`): la ficha no sale sola; «Datos» la abre como hoja abajo y la cierra (la
  elección se queda entre láminas; sin ficha, no hay botón). El encuadre ya no reserva lugar para la ficha; las vistas
  fijas (`centro`) se abren ×min(2.6, 1.1/aspecto) en vertical. Rótulos más chicos. La línea de tiempo va de orilla a
  orilla, se desliza, empieza en la 01 y se centra en la lámina actual (antes, centrada y desbordada, la 01–09 quedaba
  fuera de la pantalla).
- Corregido: entrar a la historia justo al terminar de cargar dejaba la pantalla de carga encima hasta 45 s.
