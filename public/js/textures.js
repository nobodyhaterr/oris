// Matières : photos libres de droits (dossier tex, voir CREDITS.md) et quelques motifs générés.
// Chacune a une image de couleur et une image « nr » : relief x, relief y, rugosité.
import * as THREE from 'three';

const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// Bruit de valeur périodique, plusieurs octaves, ramené entre 0 et 1.
const layers = new Map();
export function layer(n, period, oct, seed) {
  const id = `${n},${period},${oct},${seed}`;
  if (layers.has(id)) return layers.get(id);
  const out = new Float32Array(n * n);
  let amp = 1;
  for (let o = 0; o < oct; o++, amp *= .5) {
    const p = period << o;
    const lat = new Float32Array(p * p);
    for (let y = 0; y < p; y++) for (let x = 0; x < p; x++) lat[y * p + x] = hash(x, y, seed + o * 17);
    for (let y = 0; y < n; y++) {
      const fy = y / n * p, iy = fy | 0; let ty = fy - iy; ty = ty * ty * (3 - 2 * ty);
      const a = iy * p, b = ((iy + 1) % p) * p;
      for (let x = 0; x < n; x++) {
        const fx = x / n * p, ix = fx | 0; let tx = fx - ix; tx = tx * tx * (3 - 2 * tx);
        const jx = (ix + 1) % p;
        const u = lat[a + ix] + (lat[a + jx] - lat[a + ix]) * tx, v = lat[b + ix] + (lat[b + jx] - lat[b + ix]) * tx;
        out[y * n + x] += (u + (v - u) * ty) * amp;
      }
    }
  }
  let lo = 1e9, hi = -1e9;
  for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  layers.set(id, out);
  return out;
}

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;

function tex(n, data, srgb, aniso = 8) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// `flat` : pas de carte de relief, l'ombrage du relief est peint dans la couleur (bien moins cher à afficher).
function bake(n, bump, fn, flat) {
  const col = new Uint8Array(n * n * 4), nor = new Uint8Array(n * n * 4), H = new Float32Array(n * n);
  const o = { r: 1, g: 1, b: 1, h: 0, k: .9 };
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    fn(x / n, y / n, i, o);
    col[i * 4] = clamp(o.r) * 255; col[i * 4 + 1] = clamp(o.g) * 255; col[i * 4 + 2] = clamp(o.b) * 255; col[i * 4 + 3] = 255;
    nor[i * 4 + 2] = clamp(o.k) * 255; nor[i * 4 + 3] = 255;
    H[i] = o.h;
  }
  const s = bump * n / 512;
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const dx = (H[y * n + (x + n - 1) % n] - H[y * n + (x + 1) % n]) * s, dy = (H[((y + n - 1) % n) * n + x] - H[((y + 1) % n) * n + x]) * s;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    if (flat) { const k = clamp(1 + ((dx * .5 + dy * .5 + .7) * l - .7) * .8, .55, 1.3); for (let c = 0; c < 3; c++) col[i * 4 + c] = Math.min(255, col[i * 4 + c] * k); continue; }
    nor[i * 4] = (dx * l * .5 + .5) * 255; nor[i * 4 + 1] = (dy * l * .5 + .5) * 255;
  }
  if (flat) return { map: tex(n, col, true, 2) };
  return { map: tex(n, col, true), nr: tex(n, nor, false, 4) };
}

// Distance au joint d'un appareillage (briques, pavés, dalles).
function cell(u, v, nx, ny, off, gap) {
  const y = v * ny, iy = Math.floor(y), x = u * nx + (iy % 2 ? off : 0), ix = Math.floor(x);
  const fx = x - ix, fy = y - iy, d = Math.min(Math.min(fx, 1 - fx) * ny / nx * (nx / ny) , Math.min(fy, 1 - fy) * (nx / ny));
  return { id: hash(((ix % nx) + nx) % nx, iy, 5), e: smooth(gap * .4, gap, d), fx, fy };
}

const grey = (o, v) => { o.r = o.g = o.b = v; };

// Taille d'un carreau en mètres, relief, puis peinture du pixel.
const DEFS = {
  tile: [1.6, 3, n => {
    const a = layer(n, 4, 5, 51);
    return (u, v, i, o) => {
      const x = (u * 4) % 1 - .5, y = (v * 4) % 1 - .5, d = Math.abs(x) + Math.abs(y), r = Math.hypot(x, y), e = smooth(.47, .455, Math.max(Math.abs(x), Math.abs(y)));
      const star = Math.max(Math.abs(x) + Math.abs(y) * .5, Math.abs(y) + Math.abs(x) * .5) < .24, ring = Math.abs(d - .42) < .035;
      const w = .92 - a[i] * .2;
      o.r = w; o.g = w * .95; o.b = w * .85;
      if (star) { o.r = .23 * w; o.g = .47 * w; o.b = .52 * w; } else if (ring) { o.r = .66 * w; o.g = .35 * w; o.b = .22 * w; }
      if (r < .07) { o.r = .85 * w; o.g = .7 * w; o.b = .42 * w; }
      o.r *= .55 + .45 * e; o.g *= .55 + .45 * e; o.b *= .55 + .45 * e; o.h = e + a[i] * .1; o.k = .38 + a[i] * .35;
    };
  }],
  panel: [2.4, 4, n => {
    const a = layer(n, 4, 5, 95), b = layer(n, 32, 3, 96);
    return (u, v, i, o) => {
      const d = Math.min((u * 2) % 1, 1 - (u * 2) % 1) / 2, e = smooth(.004, .012, d), rib = Math.sin(v * Math.PI * 24) > .92 ? 1 : 0;
      const dirt = smooth(.45, .95, a[i]) * .05; grey(o, (.9 - dirt - rib * .05 + b[i] * .03) * (.55 + .45 * e)); o.h = e - rib * .3; o.k = .5 + dirt;
    };
  }],
  // façade de verre : 4 vitres et 2 étages par carreau, chaque vitre légèrement inclinée pour des reflets vivants
  facade: [7, 6, n => {
    const a = layer(n, 4, 5, 141);
    return (u, v, i, o) => {
      const x = u * 4, y = v * 2, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, r = hash(ix, iy, 9), q = hash(ix, iy, 10), bar = Math.min(fx, 1 - fx) * 1.75 < .045, slab = fy < .17, rim = fy < .20 || fy > .985;
      const g = .50 + r * .20 + fy * .16; o.r = g * .82; o.g = g * .95; o.b = g * 1.08; o.k = .07 + a[i] * .06; o.h = (fx * (r - .5) + fy * (q - .5)) * .5;
      if (q > .86 && fy > .55) { o.r = o.g = o.b = .55; o.k = .5; }
      if (slab) { o.r = o.g = o.b = .46 - a[i] * .1; o.k = .42; o.h = .3; } if (bar || rim && !slab) { o.r = o.g = o.b = .62; o.k = .35; o.h = .45; }
    };
  }],
  water: [7, 3, n => {
    const a = layer(n, 4, 4, 131), b = layer(n, 11, 4, 132);
    return (u, v, i, o) => { o.r = .82; o.g = .95; o.b = 1; o.h = a[i] * 2.2 + b[i] * .8; o.k = .06; };
  }],
};
// Matières photographiées : taille réelle d'un carreau, en mètres.
const PHOTO = {
  plaster: 3.2, concrete: 3.4, floor: 3, asphalt: 3.6, wet: 4.8, sand: 3.4, dirt: 3.2, paving: 3, brick: 2.1, wood: 2, planks: 2.4, corrugated: 2.6, metal: 2.6, snow: 4.2, rock: 3.6, cliff: 4, cloth: .5,
  grass: 3.4, forest: 3.6, gravel: 2.4, soil: 3, roof: 2.6, bark: 1.6, palmbark: 1.6,
};
// Feuillages : cartes transparentes composées de vraies feuilles (tools/foliage.py).
const LEAVES = ['fir', 'foliage', 'frond', 'blade'];
const photo = new Map(), loader = new THREE.TextureLoader(), key = (k, n, flat) => k + (flat ? 'f' : n > 512 ? 1 : 0);
// Charge les images nécessaires et libère la mémoire graphique des autres.
export async function preload(names, n, flat) {
  const get = async (f, srgb, an) => { const t = await loader.loadAsync('/tex/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = an; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }, want = new Set(), s = n > 512 ? '1' : '';
  await Promise.all([...names].filter(k => PHOTO[k] || LEAVES.includes(k) || k[0] === '@').map(async k => { const id = key(k, n, flat); want.add(id); if (photo.has(id)) return; const [map, nr] = await Promise.all(LEAVES.includes(k) ? [get(`${k}.webp`, true, 4)] : k[0] === '@' ? [get(`../mdl/${k.slice(1)}_c.webp`, true, 4), flat ? null : get(`../mdl/${k.slice(1)}_n.jpg`, false, 4)] : flat ? [get(`${k}_f.webp`, true, 4)] : [get(`${k}_c${s}.webp`, true, 8), get(`${k}_n${s}.jpg`, false, 4)]); photo.set(id, { map, nr }); }));
  for (const [id, t] of photo) if (!want.has(id)) { t.map.dispose(); t.nr?.dispose(); }
}
// Bruit doux partagé : casse la répétition des matières sur les grandes surfaces.
let grain; export function noiseMap() {
  if (grain) return grain; const n = 256, a = layer(n, 3, 6, 301), b = layer(n, 7, 5, 302), c = layer(n, 60, 2, 303), e = layer(n, 5, 6, 304), d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = e[i] * 255; } return grain = tex(n, d, false, 4);
}

const cache = new Map();
export const scaleOf = name => PHOTO[name] || (DEFS[name] || DEFS.panel)[0];
export function pbr(name, n = 512, flat = false) {
  if (PHOTO[name] || LEAVES.includes(name) || name[0] === '@') return photo.get(key(name, n, flat)) || { map: null, nr: null };
  const id = name + n + flat;
  if (!cache.has(id)) {
    const [scale, bump, make] = DEFS[name] || DEFS.panel;
    cache.set(id, { ...bake(n, bump, make(n), flat), scale });
  }
  return cache.get(id);
}

// ---- camouflages ---------------------------------------------------------
export const CAMOS = [
  ['Désert', ['#b9a07a', '#9a7f58', '#cdb892', '#7a6446'], 0], ['Forêt', ['#4e5a36', '#2f3a24', '#6b6a42', '#1f241a'], 0],
  ['Urbain', ['#7c8084', '#54585c', '#a4a7a9', '#34373a'], 1], ['Neige', ['#e3e7ea', '#c2c9ce', '#f3f5f6', '#98a2a9'], 0],
  ['Nuit', ['#24282c', '#16191c', '#33383d', '#0f1113'], 0], ['Multi', ['#8c8059', '#5d6440', '#a8966c', '#4a3b2a'], 0],
  ['Tigre', ['#6d6a3c', '#1d1f18', '#8b8450', '#2d3322'], 2], ['Corail', ['#b5483a', '#7c2c25', '#d06a52', '#3a1f1d'], 1],
];
const camoCache = new Map();
export function camo(i) {
  i %= CAMOS.length;
  if (camoCache.has(i)) return camoCache.get(i);
  const n = 256, [, pal, kind] = CAMOS[i], c = pal.map(h => { const k = new THREE.Color(h); return [k.r, k.g, k.b].map(v => Math.pow(v, 1 / 2.2)); });
  const a = layer(n, 6, 3, 200 + i), b = layer(n, 8, 3, 230 + i), d = layer(n, 10, 3, 260 + i), w = layer(n, 64, 2, 7), data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let j = y * n + x;
    if (kind === 1) j = (y >> 2 << 2) * n + (x >> 2 << 2);                     // pixels
    let k = 0;
    if (kind === 2) k = Math.abs(((y / n * 9 + a[j] * 2.6) % 1) - .5) < .13 + b[j] * .08 ? 1 : d[j] > .58 ? 2 : 0;
    else k = a[j] > .6 ? 1 : b[j] > .62 ? 2 : d[j] > .7 ? 3 : 0;
    const s = .9 + w[y * n + x] * .14, q = (y * n + x) * 4;
    data[q] = clamp(c[k][0] * s) * 255; data[q + 1] = clamp(c[k][1] * s) * 255; data[q + 2] = clamp(c[k][2] * s) * 255; data[q + 3] = 255;
  }
  const t = tex(n, data, true);
  camoCache.set(i, t);
  return t;
}

// ---- petites images ------------------------------------------------------
export function sprite(n, draw) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  draw(c.getContext('2d'), n);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
