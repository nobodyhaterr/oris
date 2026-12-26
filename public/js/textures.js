// Textures PBR générées : couleur, relief et rugosité, toutes raccordables.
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
  const col = new Uint8Array(n * n * 4), nor = new Uint8Array(n * n * 4), rgh = new Uint8Array(n * n * 4), H = new Float32Array(n * n);
  const o = { r: 1, g: 1, b: 1, h: 0, k: .9 };
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    fn(x / n, y / n, i, o);
    col[i * 4] = clamp(o.r) * 255; col[i * 4 + 1] = clamp(o.g) * 255; col[i * 4 + 2] = clamp(o.b) * 255; col[i * 4 + 3] = 255;
    rgh[i * 4] = 255; rgh[i * 4 + 1] = clamp(o.k) * 255; rgh[i * 4 + 2] = 255; rgh[i * 4 + 3] = 255;
    H[i] = o.h;
  }
  const s = bump * n / 512;
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const dx = (H[y * n + (x + n - 1) % n] - H[y * n + (x + 1) % n]) * s, dy = (H[((y + n - 1) % n) * n + x] - H[((y + 1) % n) * n + x]) * s;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    if (flat) { const k = clamp(1 + ((dx * .5 + dy * .5 + .7) * l - .7) * .8, .55, 1.3); for (let c = 0; c < 3; c++) col[i * 4 + c] = Math.min(255, col[i * 4 + c] * k); continue; }
    nor[i * 4] = (dx * l * .5 + .5) * 255; nor[i * 4 + 1] = (dy * l * .5 + .5) * 255; nor[i * 4 + 2] = (l * .5 + .5) * 255; nor[i * 4 + 3] = 255;
  }
  if (flat) return { map: tex(n, col, true, 2) };
  return { map: tex(n, col, true), normalMap: tex(n, nor, false, 4), roughnessMap: tex(n, rgh, false, 2) };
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
  plaster: [6.4, 4, n => {
    const a = layer(n, 4, 6, 1), b = layer(n, 24, 4, 2), c = layer(n, 6, 5, 3);
    return (u, v, i, o) => {
      const br = cell(u, v, 16, 32, .5, .12), bare = smooth(.8, .815, c[i]);
      const s = .84 + a[i] * .16 - smooth(.6, 1, b[i]) * .06, crack = smooth(.012, 0, Math.abs(a[i] - .5)) * smooth(.45, .6, c[i]);
      o.r = mix(s, .62 + br.id * .16, bare) - crack * .22; o.g = mix(s * .985, .47 + br.id * .1, bare) - crack * .22; o.b = mix(s * .965, .36 + br.id * .06, bare) - crack * .22;
      o.h = a[i] * .5 + b[i] * .35 - bare * .75 + bare * br.e * .4 - crack * .5; o.k = .93;
    };
  }],
  concrete: [3.4, 3.4, n => {
    const a = layer(n, 3, 6, 11), b = layer(n, 48, 3, 12), c = layer(n, 10, 4, 13);
    return (u, v, i, o) => {
      const seam = Math.min(Math.abs(u - .5), u, 1 - u, Math.abs(v - .5), v, 1 - v), e = smooth(.002, .007, seam);
      const pit = smooth(.78, .88, b[i]), hole = Math.hypot(((u * 2) % 1) - .15, ((v * 2) % 1) - .15) < .016 ? 1 : 0;
      grey(o, (.66 + a[i] * .24 - pit * .1 - smooth(.55, .9, c[i]) * .1) * (.72 + .28 * e) * (1 - hole * .5));
      o.b *= .975; o.h = a[i] * .3 - pit * .4 + e * .5 - hole; o.k = .82 + b[i] * .12;
    };
  }],
  asphalt: [4.5, 3, n => {
    const a = layer(n, 2, 5, 21), b = layer(n, 128, 2, 22), c = layer(n, 6, 5, 23);
    return (u, v, i, o) => {
      const crack = smooth(.014, 0, Math.abs(c[i] - .5)) * smooth(.5, .62, a[i]);
      grey(o, .29 + b[i] * .15 + a[i] * .08 - crack * .16); o.b *= 1.03;
      o.h = b[i] * .6 - crack; o.k = .95;
    };
  }],
  wet: [6, 2.4, n => {
    const a = layer(n, 2, 5, 21), b = layer(n, 128, 2, 22), c = layer(n, 6, 5, 23);
    return (u, v, i, o) => {
      const p = smooth(.5, .62, a[i]), crack = smooth(.014, 0, Math.abs(c[i] - .5)) * (1 - p);
      grey(o, (.26 + b[i] * .13 - crack * .1) * (1 - p * .45)); o.b *= 1.05;
      o.h = (b[i] * .6 - crack) * (1 - p * .95); o.k = mix(.42 + b[i] * .2, .05, p);
    };
  }],
  sand: [5, 4.5, n => {
    const a = layer(n, 3, 5, 31), b = layer(n, 96, 2, 32), c = layer(n, 12, 3, 33);
    return (u, v, i, o) => {
      const w = Math.sin((v * 22 + a[i] * 5) * Math.PI * 2) * .5 + .5, s = .8 + a[i] * .14 + b[i] * .07 + w * .025, peb = smooth(.86, .9, c[i]) * smooth(.5, .8, b[i]);
      o.r = s * .97 - peb * .2; o.g = s * .82 - peb * .15; o.b = s * .61 - peb * .06; o.h = w * .22 + a[i] * .5 + b[i] * .3 + peb * .5; o.k = .97;
    };
  }],
  paving: [2.4, 6, n => {
    const a = layer(n, 4, 5, 41), b = layer(n, 48, 3, 42);
    return (u, v, i, o) => {
      const c = cell(u + a[i] * .012, v + b[i] * .008, 6, 6, .5, .085), s = (.68 + c.id * .16 + b[i] * .12) * (.66 + .34 * c.e);
      o.r = s; o.g = s * .92; o.b = s * .8; o.h = c.e * 1.1 + b[i] * .25 + c.id * .2; o.k = .88 - c.e * .1;
    };
  }],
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
  brick: [2, 6, n => {
    const a = layer(n, 4, 5, 61), b = layer(n, 64, 3, 62);
    return (u, v, i, o) => {
      const c = cell(u, v, 8, 16, .5, .12), s = .72 + c.id * .22 + b[i] * .1 - a[i] * .1;
      o.r = mix(.72, s, c.e); o.g = mix(.68, s * .86, c.e); o.b = mix(.62, s * .74, c.e); o.h = c.e + b[i] * .35; o.k = .93;
    };
  }],
  wood: [1.6, 4, n => {
    const a = layer(n, 8, 5, 71), b = layer(n, 4, 5, 72);
    return (u, v, i, o) => {
      const p = u * 8, ip = Math.floor(p), f = p - ip, id = hash(ip, 3, 9), e = smooth(.02, .06, Math.min(f, 1 - f)) * smooth(.002, .006, Math.abs(((v + id) % 1) - .5));
      const g = Math.sin((f * 5 + b[i] * 6 + id * 9 + Math.sin(v * 6.283 + id * 20) * .5) * 6.283) * .5 + .5;
      const s = (.82 + id * .16 + g * .07 + a[i] * .08) * (.55 + .45 * e);
      o.r = s; o.g = s * .9; o.b = s * .78; o.h = e + g * .14 + a[i] * .1; o.k = .78 + g * .1;
    };
  }],
  corrugated: [3.6, 7, n => {
    const a = layer(n, 4, 5, 81), b = layer(n, 24, 4, 82);
    return (u, v, i, o) => {
      const w = Math.sin(u * Math.PI * 36), h = clamp(w * 1.5 * .5 + .5), rust = smooth(.74, .9, a[i] * .7 + b[i] * .3);
      const s = .82 + b[i] * .1 - (1 - h) * .16;
      o.r = mix(s, .42, rust); o.g = mix(s, .25, rust); o.b = mix(s, .15, rust); o.h = h * 1.2 + rust * .1; o.k = mix(.48, .9, rust);
    };
  }],
  metal: [4.4, 2, n => {
    const a = layer(n, 4, 6, 91), b = layer(n, 64, 3, 92);
    return (u, v, i, o) => {
      const rust = smooth(.76, .92, a[i]), sc = smooth(.9, 1, b[i]), s = .82 + a[i] * .1 + sc * .1;
      o.r = mix(s, .4, rust * .8); o.g = mix(s, .24, rust * .8); o.b = mix(s, .15, rust * .8); o.h = rust * .4 + b[i] * .12; o.k = mix(.42 + b[i] * .12, .92, rust);
    };
  }],
  panel: [2.4, 4, n => {
    const a = layer(n, 4, 5, 95), b = layer(n, 32, 3, 96);
    return (u, v, i, o) => {
      const d = Math.min((u * 2) % 1, 1 - (u * 2) % 1) / 2, e = smooth(.004, .012, d), rib = Math.sin(v * Math.PI * 24) > .92 ? 1 : 0;
      const dirt = smooth(.55, .95, a[i]) * .14; grey(o, (.9 - dirt - rib * .05 + b[i] * .03) * (.55 + .45 * e)); o.h = e - rib * .3; o.k = .46 + dirt * 2;
    };
  }],
  snow: [6, 4, n => {
    const a = layer(n, 3, 6, 101), b = layer(n, 160, 1, 102);
    return (u, v, i, o) => {
      const s = .86 + a[i] * .1 + b[i] * .04; o.r = s * .965; o.g = s * .985; o.b = s * 1.03; o.h = a[i] * 1.5 + b[i] * .1; o.k = .72 - (b[i] > .93 ? .4 : 0);
    };
  }],
  rock: [3.5, 8, n => {
    const a = layer(n, 3, 6, 111), b = layer(n, 12, 5, 112);
    return (u, v, i, o) => {
      const st = Math.sin((v * 7 + a[i] * 2.4) * 6.283) * .5 + .5, s = .5 + b[i] * .3 + st * .08; o.r = s * .98; o.g = s * .97; o.b = s; o.h = b[i] + st * .3 + a[i]; o.k = .94;
    };
  }],
  cloth: [.8, 2.4, n => {
    const a = layer(n, 4, 5, 121);
    return (u, v, i, o) => {
      const w = (Math.sin(u * 6.283 * 64) * Math.sin(v * 6.283 * 64)) * .5 + .5; grey(o, .8 + a[i] * .14 + w * .07); o.h = w * .4 + a[i] * .8; o.k = .96;
    };
  }],
};

const cache = new Map();
export const scaleOf = name => (DEFS[name] || DEFS.concrete)[0];
export function pbr(name, n = 512, flat = false) {
  if (n <= 512 && (name === 'plaster' || name === 'corrugated')) n *= 2;
  const id = name + n + flat;
  if (!cache.has(id)) {
    const [scale, bump, make] = DEFS[name] || DEFS.concrete;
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
