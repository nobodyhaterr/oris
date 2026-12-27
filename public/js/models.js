// Objets scannés (dossier mdl, voir tools/models.mjs et CREDITS.md) : maillages compacts partagés par toutes les maps.
import * as THREE from 'three';

const cache = new Map();
// Modèles utilisés par chaque objet de map ; { k: 'mdl', n } en nomme un directement.
const USES = { barrel: ['Barrel_01', 'barrel_03'], barrier: ['concrete_road_barrier'], rock: ['namaqualand_boulder_04', 'boulder_01', 'namaqualand_boulder_02'], car: ['covered_car'], soucoupe: ['alien_assis'] };
export const modelNames = map => [...new Set(map.props.flatMap(p => p.k === 'mdl' || p.k === 'cuve' || p.k === 'examen' ? p.n ? [p.n] : [] : USES[p.k] || []))];

export function parseModel(name, buf) {
  const d = new DataView(buf), n = d.getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n;
  const parts = h.parts.map(p => {
    const P = new Float32Array(p.nv * 3), N = new Float32Array(p.nv * 3), U = new Float32Array(p.nv * 2); for (let i = 0; i < p.nv; i++) { const q = o + i * 14; P[i * 3] = d.getInt16(q, true) * h.s; P[i * 3 + 1] = d.getUint16(q + 2, true) * h.s; P[i * 3 + 2] = d.getInt16(q + 4, true) * h.s; for (let e = 0; e < 3; e++) N[i * 3 + e] = d.getInt8(q + 6 + e) / 127; U[i * 2] = d.getUint16(q + 10, true) / 65535 * p.us; U[i * 2 + 1] = d.getUint16(q + 12, true) / 65535 * p.us; }
    o += p.nv * 14 + (p.nv % 2 ? 2 : 0); const list = n => { const l = new Uint16Array(buf.slice(o, o + n * 2)); o += Math.ceil(n / 2) * 4; return l; }, I = list(p.ni), I1 = p.f1 ? list(p.f1) : I, I2 = p.f2 ? list(p.f2) : I1; return { ...p, P, N, U, I, I1, I2 };
  }), m = { name, box: h.box, parts }; cache.set(name, m); return m;
}
export const model = name => cache.get(name);
export const loadModels = names => Promise.all(names.filter(n => !cache.has(n)).map(async n => parseModel(n, await (await fetch(`/mdl/${n}.bin`)).arrayBuffer())));
// Géométrie autonome d'un modèle (coffres, objets animés).
export function modelGeometry(p) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(p.U, 2)); g.setIndex(new THREE.BufferAttribute(p.I, 1)); return g; }
