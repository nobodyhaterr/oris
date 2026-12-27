// Décor groupé. Un seul jeu de sommets par matière, découpé en morceaux : à chaque image, seuls les morceaux visibles partent
// à la carte graphique, du plus proche au plus loin, en une ou deux commandes par matière au lieu de plusieurs centaines.
// Chaque morceau a trois niveaux de détail : complet, allégé (arbres, rochers, voitures) et lointain (sans les petits objets).
import * as THREE from 'three';

const NEAR = 34, FAR1 = 42, FAR2 = 115, BINS = 256;                   // mètres : séparation proche/loin, passage aux niveaux 1 et 2
let turn = null;                                                       // lot en cours de dessin

// Dessin groupé : remplace la commande que Three.js s'apprête à envoyer.
function multi(gl) {
  if (gl.grouped) return; gl.grouped = true; const ext = gl.getExtension('WEBGL_multi_draw'), one = gl.drawElements.bind(gl);
  gl.drawElements = (mode, n, type, at) => { const l = turn; if (!l) return one(mode, n, type, at); turn = null; if (ext) ext.multiDrawElementsWEBGL(mode, l.c, 0, type, l.s, 0, l.n); else for (let i = 0; i < l.n; i++) one(mode, l.c[i], type, l.s[i]); };
}
const drop = function () { this.array = null; };                       // une fois sur la carte graphique, la copie ne sert plus

export class Lots {
  constructor(world) { this.w = world; this.l = []; this.chunks = []; this.full = false; this.M = new THREE.Matrix4(); this.F = new THREE.Frustum(); this.fwd = new THREE.Vector3(); if (world.renderer) multi(world.renderer.getContext()); }

  // at : { nom: [tableau, taille, normalisé] } ; list : morceaux { box: [x0, y0, z0, x1, y1, z1], i: [liste, liste allégée, liste lointaine], work }.
  add(name, mat, at, count, list, { cast = true, receive = true, order = 0 } = {}) {
    const g = new THREE.BufferGeometry(); let n = 0; for (const c of list) for (const [k, l] of c.i.entries()) if (!c.i.slice(0, k).includes(l)) n += l.length;
    const I = new (count > 65535 ? Uint32Array : Uint16Array)(n), by = I.BYTES_PER_ELEMENT, id = this.l.length, all = new THREE.Box3(); n = 0;
    for (const c of list) { const at = [], len = []; for (const [k, l] of c.i.entries()) { const j = c.i.indexOf(l); if (j < k) { at[k] = at[j]; len[k] = len[j]; continue; } I.set(l, n); at[k] = n * by; len[k] = l.length; n += l.length; } this.chunks.push({ lot: id, box: c.box, at, len, work: c.work ?? -1, src: c.work >= 0 ? c.src : null }); all.expandByPoint(this.fwd.set(...c.box.slice(0, 3))).expandByPoint(this.fwd.set(...c.box.slice(3))); }
    for (const [k, [a, s, norm]] of Object.entries(at)) g.setAttribute(k, new THREE.BufferAttribute(a, s, !!norm).onUpload(drop)); g.setIndex(new THREE.BufferAttribute(I, 1).onUpload(drop)); g.boundingSphere = all.getBoundingSphere(new THREE.Sphere());
    const part = far => { const o = new THREE.Mesh(g, mat), l = { s: new Int32Array(list.length), c: new Int32Array(list.length), n: 0, sum: 0, d: 0 }; o.name = name; o.matrixAutoUpdate = false; o.receiveShadow = receive; o.renderOrder = order; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); o.userData.cast = cast && !far;
      const go = o.onBeforeRender = () => { g.setDrawRange(0, l.sum); turn = l; }; o.onBeforeShadow = go; o.onAfterRender = o.onAfterShadow = () => { turn = null; }; this.w.scene.add(o); return { o, l }; };
    this.l.push({ name, g, a: part(false), b: part(true), whole: g.boundingSphere, tris: n / 3, bytes: count * Object.values(at).reduce((v, [a, s]) => v + s * a.BYTES_PER_ELEMENT, 0) + n * by, verts: count }); this.w.disposables.push(g); return this.l.at(-1);
  }

  // Tout est là : tableaux plats, relus à chaque image.
  close() {
    const C = this.chunks, n = C.length; this.B = new Float32Array(n * 6); this.S = new Int32Array(n * 6); this.K = new Uint16Array(n); this.dead = new Uint8Array(n); this.lv = new Uint8Array(n); this.D = new Float32Array(n); this.bin = new Uint8Array(n); this.ord = new Uint32Array(n); this.cnt = new Uint32Array(BINS + 1);
    C.forEach((c, i) => { this.B.set(c.box, i * 6); for (let k = 0; k < 3; k++) { this.S[i * 6 + k * 2] = c.at[k]; this.S[i * 6 + k * 2 + 1] = c.len[k]; } this.K[i] = c.lot; });
  }
  meshes() { return this.l.flatMap(l => [l.a.o, l.b.o]); }
  skin(name, mat) { for (const l of this.l) if (l.name === name) l.a.o.material = l.b.o.material = mat; }

  // Constructions effondrées : morceaux retirés puis remis.
  cut(work, off) { this.chunks.forEach((c, i) => { if (c.work === work) this.dead[i] = off ? 1 : 0; }); }
  mend() { let any = false; for (let i = 0; i < this.dead.length; i++) if (this.dead[i]) { this.dead[i] = 0; any = true; } return any; }
  pieces(work) { return this.chunks.filter(c => c.work === work && c.src).map(c => ({ ...c.src, o: this.l[c.lot].a.o })); }

  // Choix des morceaux pour cette caméra. detail : multiplie les distances des niveaux.
  cull(cam, detail) {
    const { B, S, K, D, bin, ord, cnt, dead, lv } = this, n = K.length, L = this.l; for (const { a, b } of L) { a.l.n = a.l.sum = b.l.n = b.l.sum = 0; }
    if (this.full) { for (let i = 0; i < n; i++) if (!dead[i]) { const l = L[K[i]].a.l; l.s[l.n] = S[i * 6]; l.sum += l.c[l.n++] = S[i * 6 + 1]; } for (const { a, b, whole } of L) { a.o.visible = a.l.n > 0; b.o.visible = false; a.o.frustumCulled = true; a.o.boundingSphere.copy(whole); } return; }
    const m = cam.matrixWorld.elements, x = m[12], y = m[13], z = m[14], flat = cam.isOrthographicCamera, k = flat ? 1e6 : detail * Math.max(.6, cam.projectionMatrix.elements[5] / 1.19), d1 = FAR1 * k, d2 = FAR2 * k, P = this.P ||= new Float64Array(24); this.F.setFromProjectionMatrix(this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).planes.forEach((p, i) => { P[i * 4] = p.normal.x; P[i * 4 + 1] = p.normal.y; P[i * 4 + 2] = p.normal.z; P[i * 4 + 3] = p.constant; });
    cnt.fill(0); for (let i = 0, o = 0; i < n; i++, o += 6) { const dx = Math.max(B[o] - x, 0, x - B[o + 3]), dy = Math.max(B[o + 1] - y, 0, y - B[o + 4]), dz = Math.max(B[o + 2] - z, 0, z - B[o + 5]), d = D[i] = Math.sqrt(dx * dx + dy * dy + dz * dz), q = bin[i] = d < 64 ? d * 2 | 0 : Math.min(BINS - 1, 128 + (d - 64) / 4 | 0); cnt[q + 1]++; }
    for (let i = 1; i <= BINS; i++) cnt[i] += cnt[i - 1]; for (let i = 0; i < n; i++) ord[cnt[bin[i]]++] = i;
    let seen = 0; for (let j = 0; j < n; j++) {
      const i = ord[j], o = i * 6; if (dead[i]) continue; const d = D[i];
      if (d > 0) { let out = false; for (let q = 0; q < 24; q += 4) { const a = P[q], b = P[q + 1], c = P[q + 2]; if (a * B[a > 0 ? o + 3 : o] + b * B[b > 0 ? o + 4 : o + 1] + c * B[c > 0 ? o + 5 : o + 2] + P[q + 3] < 0) { out = true; break; } } if (out) continue; }
      let q = lv[i]; const a = q === 0 ? d1 * 1.06 : d1 * .96, b = q === 2 ? d2 * .96 : d2 * 1.04; lv[i] = q = d < a ? 0 : d < b ? 1 : 2; const c = S[o + q * 2 + 1]; if (!c) continue;
      const T = L[K[i]], l = (d < NEAR ? T.a : T.b).l; if (!l.n) l.d = d; l.s[l.n] = S[o + q * 2]; l.c[l.n++] = c; l.sum += c; seen++;
    }
    this.seen = seen; const f = cam.getWorldDirection(this.fwd); for (const T of L) for (const { o, l } of [T.a, T.b]) if (o.visible = l.n > 0) { o.frustumCulled = false; o.boundingSphere.center.set(x + f.x * (l.d + 1), y + f.y * (l.d + 1), z + f.z * (l.d + 1)); }
  }
  stat() { return { lots: this.l.length, morceaux: this.chunks.length, vus: this.seen, sommets: this.l.reduce((n, l) => n + l.verts, 0), tri: this.chunks.reduce((n, c) => n + c.len[0] / 3, 0), Mo: +(this.l.reduce((n, l) => n + l.bytes, 0) / 1e6).toFixed(1) }; }
}

// ---- préparation --------------------------------------------------------------------------------
// Tableau qui grandit tout seul, sans nombres en double précision : deux fois moins de mémoire que les listes ordinaires.
export class Grow {
  constructor(T) { this.T = T; this.a = new T(3072); this.length = 0; }
  push(a, b, c, d) { const n = arguments.length, l = this.length; if (l + n > this.a.length) { const o = this.a; this.a = new this.T(o.length * 2); this.a.set(o); } const t = this.a; t[l] = a; if (n > 1) { t[l + 1] = b; if (n > 2) { t[l + 2] = c; if (n > 3) t[l + 3] = d; } } this.length = l + n; }
  seal() { return this.a.subarray(0, this.length); }
}

// Range les triangles en morceaux : par construction destructible, puis par dalles de plus en plus petites tant qu'il y en a trop.
export function split(T, X, Y, Z, work, cap = 420) {
  const out = [], go = (l, x, z, s) => {
    if (l.length <= cap || s <= 15) { if (l.length <= cap * 3 || s < 0) { out.push(l); return; } const by = new Map(); for (const t of l) { const k = Math.floor(Y[t] / 9); (by.get(k) || by.set(k, []).get(k)).push(t); } out.push(...by.values()); return; }
    const h = s / 2, q = [[], [], [], []]; for (const t of l) q[(X[t] >= x + h) + 2 * (Z[t] >= z + h)].push(t); q.forEach((l, i) => l.length && go(l, x + (i & 1) * h, z + (i >> 1) * h, h));
  }, groups = new Map(); for (let t = 0; t < T; t++) { const w = work ? work[t] : -1; (groups.get(w) || groups.set(w, []).get(w)).push(t); }
  for (const [w, l] of groups) { const a = out.length; go(l, -512, -512, 1024); for (let i = a; i < out.length; i++) out[i].work = w; } return out;
}

// Sommets d'une matière : 40 octets chacun, identiques fusionnés dans un même morceau (leur lumière est moyennée). `word` : 10 entiers par coin de triangle.
export function pack(word, chunks, glow) {
  const N = word.length / 10, idx = new Uint32Array(N), keep = new Uint32Array(N), sum = new Uint32Array(N * 5), c = new Uint8Array(word.buffer); let u = 0, tab = new Int32Array(4096);
  for (const l of chunks) {
    let cap = 1024; while (cap < l.length * 6) cap *= 2; if (tab.length < cap) tab = new Int32Array(cap); tab.fill(-1, 0, cap);
    for (const t of l) for (let i = t * 3; i < t * 3 + 3; i++) {
      const a = i * 10; let h = 2166136261; for (let j = a; j < a + 9; j++) h = Math.imul(h ^ word[j] ^ (word[j] >>> 15), 16777619); let q = (h ^ (h >>> 13)) & (cap - 1);
      for (; ;) { const k = tab[q]; if (k < 0) { tab[q] = u; keep[u] = i; idx[i] = u++; break; } const b = keep[k] * 10; let j = 0; while (j < 9 && word[a + j] === word[b + j]) j++; if (j === 9) { idx[i] = k; break; } q = (q + 1) & (cap - 1); }
      const e = idx[i] * 5; for (let j = 0; j < 4; j++) sum[e + j] += c[a * 4 + 36 + j]; sum[e + 4]++;
    }
  }
  const f = new Float32Array(word.buffer), b = new Int8Array(word.buffer), s = new Uint16Array(word.buffer), P = new Float32Array(u * 3), U = new Float32Array(u * 2), Q = new Int8Array(u * 4), C = glow ? new Float32Array(u * 3) : new Uint16Array(u * 4), L = new Uint16Array(u * 2), K = new Uint8Array(u * 4);
  for (let i = 0; i < u; i++) { const w = keep[i] * 10; for (let j = 0; j < 3; j++) P[i * 3 + j] = f[w + j]; U[i * 2] = f[w + 3]; U[i * 2 + 1] = f[w + 4]; for (let j = 0; j < 4; j++) { Q[i * 4 + j] = b[w * 4 + 20 + j]; K[i * 4 + j] = sum[i * 5 + j] / sum[i * 5 + 4] + .5; if (!glow) C[i * 4 + j] = s[w * 2 + 12 + j]; } if (glow) for (let j = 0; j < 3; j++) C[i * 3 + j] = s[w * 2 + 12 + j] / 65535 * glow; L[i * 2] = s[w * 2 + 16]; L[i * 2 + 1] = s[w * 2 + 17]; }
  return { idx, count: u, P, at: { position: [P, 3], normal: [Q, 4, true], uv: [U, 2], color: [C, glow ? 3 : 4, true], lm: [L, 2, true], bake: [K, 4, true] } };
}
