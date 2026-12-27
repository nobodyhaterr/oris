// Niveaux de qualité, choix automatique selon la carte graphique, et outils de géométrie compacte.
import * as THREE from 'three';

// plain : sans variation de matière.
// det : distance du décor détaillé (1 : simplifié au-delà de 42 m, petits objets cachés au-delà de 115 m).
// px : nombre maximal de pixels calculés. lod : distances (m) où les soldats passent au modèle suivant.
// cheap : matières simples et ombre du soleil précalculée. dyn : les soldats projettent leur ombre (sinon une tache douce au sol).
// ao : lectures pour l'occlusion de contact. rays : pas des rayons de soleil dans l'air. sharp : netteté.
export const QUALITY = {
  min: { n: 'Très bas', det: .45, tex: 512, shadow: 0, cheap: true, plain: true, low: true, lights: 1, px: 6.5e5, pr: 1, samples: 0, lod: [0, 14], pose: [12, 26] },
  low: { n: 'Bas', det: .65, tex: 512, shadow: 0, cheap: true, low: true, lights: 1, px: 1.05e6, pr: 1, samples: 0, lod: [6, 24], pose: [16, 34] },
  medium: { n: 'Moyen', det: 1, tex: 512, shadow: 1, dyn: true, lights: 2, px: 1.7e6, pr: 1, samples: 2, ao: 6, sharp: .35, lod: [14, 38], pose: [22, 45] },
  high: { n: 'Élevé', det: 1.6, tex: 1024, shadow: 2, dyn: true, soft: true, rmap: true, lights: 3, px: 3.4e6, pr: 1.25, samples: 4, ao: 10, rays: 10, sharp: .4, lod: [24, 60], pose: [45, 80] },
  ultra: { n: 'Ultra', det: 2.6, tex: 1024, shadow: 2, dyn: true, soft: true, rmap: true, lights: 3, px: 9e6, pr: 2, samples: 4, ao: 16, rays: 18, sharp: .4, lod: [40, 90], pose: [60, 100] },
};
export const LEVELS = Object.keys(QUALITY);

// Nom lisible de la carte utilisée par le navigateur.
export function gpuName(R) {
  const gl = R.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'), s = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const m = /ANGLE \([^,]+, (.+?)(?: Direct3D| \(0x|, | OpenGL|$)/.exec(s); return (m ? m[1] : s).trim();
}
export const software = g => /SwiftShader|Basic Render|llvmpipe|Software/i.test(g);
export const integrated = g => /Intel(?!.*Arc.*[AB]\d{3})|Radeon(\(TM\))? Graphics|Vega \d+\b|Radeon(\(TM\))? \d{3}M\b|Adreno|Mali/i.test(g);
export function pickLevel(g) {
  if (software(g)) return 'min';
  if (/Iris.*Xe|Arc|Radeon(\(TM\))? [678]\d0M/i.test(g) && integrated(g)) return 'medium';
  if (integrated(g)) return 'low';
  if (/GeForce (MX|[6-9]\d\d(?!\d)|GT )|Quadro [KMP]\d{3}\b|Radeon(\(TM\))? (R[579]|HD|5\d\dX?\b)/i.test(g)) return 'medium';
  return /Apple/.test(g) ? 'medium' : 'high';
}

// Fusionne les sommets identiques : la carte graphique calcule trois à cinq fois moins de sommets.
// list : [nom, tableau Float32Array, taille, pas d'arrondi].
export function weld(list, n) {
  for (const [, a, , q] of list) if (q) for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * q) / q + 0;
  const ints = list.map(([, a, s]) => [new Int32Array(a.buffer, a.byteOffset, a.length), s]); let cap = 1024; while (cap < n * 2) cap *= 2;
  const tab = new Int32Array(cap).fill(-1), keep = new Uint32Array(n), idx = new Uint32Array(n); let u = 0;
  for (let i = 0; i < n; i++) {
    let h = 2166136261; for (const [a, s] of ints) for (let j = i * s, e = j + s; j < e; j++) h = Math.imul(h ^ a[j] ^ (a[j] >>> 15), 16777619);
    let t = (h ^ (h >>> 13)) & (cap - 1);
    for (; ;) {
      const k = tab[t]; if (k < 0) { tab[t] = u; keep[u] = i; idx[i] = u++; break; }
      const o = keep[k]; let same = true; for (const [a, s] of ints) { for (let j = 0; j < s; j++) if (a[i * s + j] !== a[o * s + j]) { same = false; break; } if (!same) break; }
      if (same) { idx[i] = k; break; } t = (t + 1) & (cap - 1);
    }
  }
  const out = {}; for (const [name, a, s] of list) { const b = out[name] = new Float32Array(u * s); for (let i = 0; i < u; i++) for (let j = 0; j < s; j++) b[i * s + j] = a[keep[i] * s + j]; }
  return { index: u < 65536 ? new Uint16Array(idx) : idx, count: u, out };
}
export function weldGeometry(list, n) {
  const w = weld(list, n), g = new THREE.BufferGeometry(); for (const [name, , s] of list) g.setAttribute(name, new THREE.BufferAttribute(w.out[name], s)); g.setIndex(new THREE.BufferAttribute(w.index, 1)); return g;
}
