/* atlampa-aristas-hilo.js — las aristas de un grupo del Revit, fuera del hilo de la página (2026-12-14).
   Recibe { id, pos (Float32Array xyz), idx (Uint32Array o null), ang } y devuelve { id, out } con los segmentos de
   THREE.EdgesGeometry(geo, ang): lo mismo que se calculaba antes en atlampa-3d.js (lineasRevit), sin trabar la página. */
import { BufferGeometry, BufferAttribute, EdgesGeometry } from './lib/three-0.170.0.module.min.js';

self.onmessage = ({ data: { id, pos, idx, ang } }) => {
  let out = null;
  try {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    if (idx) g.setIndex(new BufferAttribute(idx, 1));
    out = new EdgesGeometry(g, ang).attributes.position.array;
  } catch (e) { out = null; }
  self.postMessage({ id, out }, out ? [out.buffer] : []);
};
