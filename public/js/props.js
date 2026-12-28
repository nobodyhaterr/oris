// Objets du décor, modelés en code et fusionnés dans la géométrie de la map.
import * as THREE from 'three';
import { BASE } from './zone51.js';

const P = Math.PI, Q = P / 2;
const rnd = s => () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; };
const M = new THREE.Matrix4(), E = new THREE.Euler(), QT = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();

export class PropKit {
  constructor(sink) { this.sink = sink; this.base = new THREE.Matrix4(); }
  at(p) { this.base.compose(V.set(p.x, p.y, p.z), QT.setFromEuler(E.set(0, p.r, 0)), S.setScalar(1)); }
  geo(mat, g, x = 0, y = 0, z = 0, t = '#ffffff', rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    M.compose(V.set(x, y, z), QT.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz));
    this.sink(mat, g, M, this.base, t);
  }
  box(mat, x, y, z, w, h, d, t, rx, ry, rz) { this.geo(mat, new THREE.BoxGeometry(w, h, d), x, y, z, t, rx, ry, rz); }
  cyl(mat, x, y, z, r0, r1, h, t, rx, ry, rz, n = 14, open = false) { this.geo(mat, new THREE.CylinderGeometry(r1, r0, h, n, 1, open), x, y, z, t, rx, ry, rz); }
  ball(mat, x, y, z, r, t, sx = 1, sy = 1, sz = 1, n = 12) { this.geo(mat, new THREE.SphereGeometry(r, n, Math.max(6, n * .6 | 0)), x, y, z, t, 0, 0, 0, sx, sy, sz); }
  build(p) { this.at(p); (PROPS[p.k] || (() => console.warn('objet inconnu', p.k)))(this, p); }
}

function wheel(k, x, y, z, r, w, flat = 0) {
  k.cyl('cloth', x, y, z, r, r, w, '#1d1d1f', 0, 0, Q, 18);
  k.cyl('metal', x, y, z, r * .56, r * .56, w + .02, '#8b9093', 0, 0, Q, 12);
  if (flat) return;
  k.cyl('metal', x, y, z, r * .16, r * .16, w + .05, '#4a4e50', 0, 0, Q, 8);
}

// Carrosserie : profil latéral extrudé, coordonnées (longueur, hauteur).
function hull(k, mat, pts, w, y, t, bevel = .05) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -(w / 2 - bevel)); g.rotateY(Q);
  k.geo(mat, g, 0, y, 0, t);
}

const PROPS = {
  ...BASE,
  crate(k, p) {
    const s = p.s, t = p.t || '#c19a63', f = s * .09;
    k.box('wood', 0, s / 2, 0, s - .06, s - .06, s - .06, t);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const o = s / 2 - f / 2;
      k.box('wood', a * o, s / 2, b * o, f, s, f, '#9d7746'); k.box('wood', a * o, s / 2 + b * o, 0, f, f, s - f * 2, '#a98250'); k.box('wood', 0, s / 2 + b * o, a * o, s - f * 2, f, f, '#a98250');
    }
    for (const a of [-1, 1]) { k.box('wood', 0, s / 2, a * (s / 2 - .022), .09, s * 1.18, .03, '#a98250', 0, 0, .78); k.box('wood', a * (s / 2 - .022), s / 2, 0, .03, s * 1.18, .09, '#a98250', .78); }
  },
  barrel(k, p) { const n = (p.x * 7 + p.z * 13 | 0) & 1; k.model(n ? 'barrel_03' : 'Barrel_01', 0, 0, 0, p.x * 5 + p.z * 3, n ? [.9, .95, .9] : 1, '#ffffff', n ? 0 : .35); },
  sandbags(k, p) {
    const r = rnd((p.x * 71 + p.z * 13 | 0) + 999), rows = Math.round(p.h / .2), n = Math.round(p.L / .5);
    for (let y = 0; y < rows; y++) for (let i = 0; i < n + (y % 2 ? -1 : 0); i++) for (const z of y < rows - 1 ? [-.13, .13] : [0]) {
      const g = new THREE.SphereGeometry(1, 9, 6), a = g.attributes.position;
      for (let j = 0; j < a.count; j++) { const f = 1 / Math.pow(Math.pow(Math.abs(a.getX(j)), 3) + Math.pow(Math.abs(a.getY(j)), 3) + Math.pow(Math.abs(a.getZ(j)), 3) + 1e-6, 1 / 3); a.setXYZ(j, a.getX(j) * f, a.getY(j) * f, a.getZ(j) * f); }
      g.computeVertexNormals();
      k.geo('cloth', g, (i - (n - 1) / 2 + (y % 2 ? .5 : 0)) * p.L / n, y * .2 + .1, z + (r() - .5) * .05, ['#b59f77', '#a8926b', '#c0aa82'][r() * 3 | 0], (r() - .5) * .1, (r() - .5) * .2, 0, p.L / n * .53, .108, .16);
    }
  },
  barrier(k, p) { k.model('concrete_road_barrier', 0, 0, 0, 0, [1.3, 1.15, .8], p.t ? new THREE.Color(p.t).lerp(new THREE.Color('#ffffff'), .4).getStyle() : '#ffffff'); },
  car(k) { k.model('covered_car', 0, 0, 0, 0, 1); },
  truck(k, p) {
    k.box('metal', 0, .62, 0, 1.0, .22, 5.4, '#3b4042');
    hull(k, 'metal', [[1.0, .6], [2.75, .6], [2.75, 1.25], [2.35, 1.3], [1.95, 2.0], [.72, 2.02], [.66, .9]], 1.9, 0, p.t, .06);
    hull(k, 'glass', [[1.2, 1.3], [2.2, 1.3], [1.88, 1.9], [1.2, 1.9]], 1.93, 0, '#2c3437', .01); k.box('glass', 0, 1.62, -2.17, 1.55, .5, .03, '#2c3437', -.52);
    k.box('wood', 0, .98, 1.1, 2.06, .1, 3.3, '#8a6d47');
    for (const x of [-1, 1]) { k.box('wood', x, 1.2, 1.1, .06, .36, 3.3, '#94764e'); for (const z of [-1.95, 1.1, 1.95]) wheel(k, x * .86, .42, z, .42, .26); k.box('glass', x * .68, .92, -2.8, .26, .2, .05, '#e6ebeb'); }
    k.box('wood', 0, 1.2, 2.74, 2.06, .36, .06, '#94764e'); k.box('metal', 0, .58, -2.82, 1.9, .24, .1, '#4b5153'); k.box('metal', 0, .95, -2.8, .9, .3, .04, '#24282a');
  },
  snowcat(k, p) {
    k.box('metal', 0, .95, 0, 1.7, .7, 3.8, p.t); hull(k, 'metal', [[-.2, 1.3], [1.6, 1.3], [1.2, 2.3], [-.2, 2.3]], 1.6, 0, p.t, .06);
    hull(k, 'glass', [[0, 1.45], [1.45, 1.45], [1.14, 2.16], [0, 2.16]], 1.63, 0, '#26343a', .01); k.box('glass', 0, 1.84, -1.44, 1.35, .62, .03, '#26343a', -.38);
    for (const x of [-1, 1]) { k.box('cloth', x * 1.02, .42, 0, .5, .78, 3.9, '#202224'); for (const z of [-1.4, -.5, .5, 1.4]) k.cyl('metal', x * 1.29, .4, z, .26, .26, .04, '#8b9093', 0, 0, Q); }
    k.box('metal', 0, .6, -2.4, 2.8, .8, .1, '#b8412f', .18); k.box('metal', 0, 1.42, 1.1, 1.5, .24, 1.3, '#3c4143');
  },
  stall(k, p) {
    k.box('wood', 0, .82, 0, 2.6, .08, 1, '#a57c4d'); k.box('wood', 0, .45, .44, 2.5, .7, .05, '#8e683e');
    for (const x of [-1.22, 1.22]) for (const z of [-.44, .44]) k.box('wood', x, 1.15, z, .08, 2.3 + (z < 0 ? .2 : 0), .08, '#7d5a35');
    for (let i = 0; i < 8; i++) k.box('cloth', (i - 3.5) * .37, 2.34, 0, .37, .025, 1.7, i % 2 ? '#efe2c8' : p.t, .2);
    for (let i = 0; i < 8; i++) k.box('cloth', (i - 3.5) * .37, 2.05, .85, .35, .24, .02, i % 2 ? '#efe2c8' : p.t);
    const r = rnd(p.x * 97 + 500 | 0), c = [['#c8622b', '#d98a35'], ['#7c2b2b', '#a83c33'], ['#7d9440', '#a9b356'], ['#d9b44a', '#c49a34']];
    for (let i = 0; i < 4; i++) { k.box('wood', (i - 1.5) * .62, .92, 0, .54, .12, .76, '#c39a62'); for (let j = 0; j < 12; j++) k.ball('cloth', (i - 1.5) * .62 + (r() - .5) * .4, .99 + r() * .05, (r() - .5) * .6, .06, c[i][j % 2], 1, .9, 1, 7); }
  },
  rock(k, p) { const n = p.seed % 3, [m, w, h, d] = [['namaqualand_boulder_04', 2.51, 1.88, 2.46], ['boulder_01', 1.24, .99, 1.8], ['namaqualand_boulder_02', 2.48, .86, 1.22]][n]; k.model(m, 0, -.08 * p.h, 0, (p.seed >> 2 & 1) * P, [p.w * 1.16 / w, p.h * 1.12 / h, p.d * 1.16 / d], p.look === 'ash' ? '#5a4f4b' : k.sky === 'arctic' || p.look ? '#e4ecff' : '#ffffff', k.sky === 'arctic' || p.look ? .85 : .3); },
  palm(k, p) {
    const r = rnd(p.seed), H = 5.4 * p.s, lx = (r() - .5) * 1.2, lz = (r() - .5) * 1.2, n = 9; let px = 0, pz = 0;
    for (let i = 0; i < n; i++) { const f = i / n, x = lx * f * f, z = lz * f * f; k.cyl('palmbark', x, H * (f + .5 / n), z, .21 - f * .07, .19 - f * .065, H / n + .04, i % 2 ? '#e6d8c6' : '#d5c4ae', (z - pz) * 1.1, i, -(x - px) * 1.1, 11, true); px = x; pz = z; }
    k.ball('palmbark', lx, H + .02, lz, .24, '#a98f6a', 1, 1.5, 1, 10);
    for (let i = 0; i < 34; i++) {
      const t = i / 34, dead = i < 5, L = (dead ? 1.9 : 2.5 + r() * .7) * p.s, up = dead ? -.9 : -.25 + t * 1.25, dr = dead ? .55 : 1.15 - t * .35, a = i * 2.39996 + r() * .3, g = new THREE.PlaneGeometry(.62 * p.s, L, 2, 7), q = g.attributes.position, m = g.attributes.normal;
      for (let j = 0; j < q.count; j++) { const v = q.getY(j) / L + .5, x = q.getX(j); q.setXYZ(j, x * (1 - v * .1), Math.sin(up) * L * v - dr * v * v * L * .62 - Math.abs(x) * .5, Math.cos(up) * L * (v - v * v * .16) + .1); }
      g.computeVertexNormals(); for (let j = 0; j < q.count; j++) { const y = m.getY(j) < 0 ? -1 : 1; m.setXYZ(j, m.getX(j) * y * .6, Math.abs(m.getY(j)) + .5, m.getZ(j) * y + .3); }
      g.far = [0, 9, 2, 9, 11, 2, 9, 15, 11, 15, 17, 11, 15, 21, 17, 21, 23, 17]; k.geo('frond', g, lx, H + .05 + t * .12, lz, dead ? ['#8a6a3c', '#a5834e'][i & 1] : ['#ffffff', '#e9f0d2', '#d8e2bd'][i % 3], 0, a, 0);
    }
  },
  pine(k, p) {
    const s = p.s, r = rnd(p.seed), H = 6.6 * s; k.cyl('bark', 0, H * .46, 0, .16 * s, .035 * s, H * .92, '#ffffff', 0, 0, 0, 9, true);
    for (let i = 0; i < 15; i++) {
      const f = i / 15, y = (.95 + f * 5.35) * s, R = (1.95 * (1 - f) ** .8 + .28) * s, n = i < 11 ? 6 : 4;
      for (let j = 0; j < n; j++) {
        const L = R * (.85 + r() * .3), g = new THREE.PlaneGeometry(L * .95, L, 2, 2), q = g.attributes.position, m = g.attributes.normal, dr = .3 + (1 - f) * .28;
        for (let e = 0; e < q.count; e++) { const v = q.getY(e) / L + .5, x = q.getX(e); q.setXYZ(e, x, -v * v * L * dr + v * L * f * .55 - Math.abs(x) * .28, v * L); } for (let e = 0; e < q.count; e++) m.setXYZ(e, q.getX(e) / L * .8, .75, q.getZ(e) / L * .8);
        g.far = [0, 6, 1, 6, 7, 1, 1, 7, 2, 7, 8, 2]; g.last = [0, 6, 2, 6, 8, 2]; k.geo('fir', g, 0, y + r() * .12, 0, ['#ffffff', '#dfe8d8', '#cfdccb'][(i + j) % 3], 0, (j + (i % 2) * .5) / n * P * 2 + r() * .35, 0);
      }
    }
  },
  // Arbre feuillu : tronc, branches et touffes tournées vers l'extérieur de la couronne.
  // Feuillu : plusieurs touffes de feuillage de tailles différentes au bout de branches, pour une silhouette irrégulière.
  tree(k, p) {
    const s = p.s, r = rnd(p.seed), H = (2.5 + r() * .7) * s, R = (1.9 + r() * .4) * s, t = p.t || '#ffffff', up = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), D = new THREE.Vector3(); k.cyl('bark', 0, H * .5, 0, .24 * s, .15 * s, H, '#e2d6c8', 0, 0, 0, 10, true);
    const L = [[(r() - .5) * .3 * s, H + R * .78, (r() - .5) * .3 * s, R * (.56 + r() * .1)]], nl = 4 + Math.floor(r() * 3), a0 = r() * 6.28;
    for (let i = 0; i < nl; i++) { const a = a0 + i * 6.283 / nl + (r() - .5) * .9, d = R * (.46 + r() * .26), rr = R * (.36 + r() * .2); L.push([Math.cos(a) * d, H + R * (.2 + r() * .62), Math.sin(a) * d, rr]); }
    for (const [x, y, z, rr] of L.slice(1)) { const b0 = H * (.72 + r() * .2), e = new THREE.Vector3(x * .78, y - rr * .3, z * .78), l = Math.hypot(e.x, e.y - b0, e.z), g = new THREE.CylinderGeometry(.035 * s, .1 * s, l, 6, 1, true); D.set(e.x, e.y - b0, e.z).normalize(); g.applyQuaternion(Q.setFromUnitVectors(up, D)); g.near = true; k.geo('bark', g, e.x / 2, (b0 + e.y) / 2, e.z / 2, '#e2d6c8'); }
    const area = L.reduce((n, l) => n + l[3] * l[3], 0), c = new THREE.Vector3();
    for (const [lx, ly, lz, rr] of L) {
      const n = Math.max(9, Math.round(66 * rr * rr / area)), sz = 1.5 * s * Math.sqrt(rr / (R * .5)) * .82;
      for (let i = 0; i < n; i++) {
        const y = 1 - 2 * (i + .5) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996 + r() * .6, d = rr * (.66 + r() * .38); c.set(q * Math.cos(a), y * .8, q * Math.sin(a));
        if (y < -.55 && r() < .6) continue;                                                       // dessous plus clairsemé : on voit les branches
        const g = new THREE.PlaneGeometry(sz, sz), m = g.attributes.normal, o = g.attributes.position, rx = -(y * .8) + (r() - .5) * .9, ry = Math.atan2(c.x, c.z) + (r() - .5) * .9; g.rotateZ(r() * 6); g.rotateX(rx); g.rotateY(ry);
        const X = lx + c.x * d, Y = ly + c.y * d, Z = lz + c.z * d;
        for (let j = 0; j < 4; j++) { const v = new THREE.Vector3(o.getX(j) * .5 + X * .75, o.getY(j) * .5 + Y - H - R * .35, o.getZ(j) * .5 + Z * .75).normalize(); m.setXYZ(j, v.x, v.y, v.z); }
        const sun = Math.min(1, (Y - H) / (R * 1.5)) * .2 + (y * .5 + .5) * .22;
        k.geo('foliage', g, X, Y, Z, new THREE.Color(t).multiplyScalar(.6 + sun + r() * .1).offsetHSL((r() - .5) * .02, 0, 0).getStyle());
      }
    }
  },
  bush(k, p) {
    const s = p.s, r = rnd(p.seed), n = 13; for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), d = Math.sqrt(i / n) * .62 * s, y = (.34 + (1 - i / n) * .34) * s, g = new THREE.PlaneGeometry(1.05 * s, 1.05 * s), m = g.attributes.normal; g.rotateX(-.35 - r() * .7); g.rotateY(a + (r() - .5)); for (let j = 0; j < 4; j++) m.setXYZ(j, Math.sin(a) * .55, .8, Math.cos(a) * .55); k.geo('foliage', g, Math.sin(a) * d, y, Math.cos(a) * d, new THREE.Color(p.t || '#ffffff').multiplyScalar(.68 + r() * .3).getStyle()); }
  },
  mdl(k, p) { k.model(p.n, 0, 0, 0, 0, p.s, p.t || '#ffffff'); },
  // ---- L'Île -------------------------------------------------------------
  roof(k, p) {
    const { L, W, h } = p, m = p.m || 'roof'; if (p.hip) return k.geo(m, new THREE.ConeGeometry(W * .7071, h, 4, 1), 0, h / 2, 0, p.t, 0, P / 4);
    const a = Math.atan2(h, W / 2), l = Math.hypot(h, W / 2) + .12; for (const s of [-1, 1]) k.box(m, 0, h / 2, s * W / 4, L, .13, l, p.t, s * a);
    const x = L / 2 - .42, w = W / 2 - .3, y = h * w * 2 / W, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x, 0, w, x, 0, -w, x, y, 0, -x, 0, -w, -x, 0, w, -x, y, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); g.computeVertexNormals(); k.geo(p.gm || 'plaster', g, 0, 0, 0, p.g);
    k.box(m, 0, h + .05, 0, L, .12, .34, p.t);
  },
  lift(k, p) { k.cyl('metal', 0, .05, 0, 1.15, 1.05, .1, '#3a4148', 0, 0, 0, 24); k.geo('glow', new THREE.TorusGeometry(1.0, .035, 6, 32), 0, .12, 0, '#4fc3ff', Q); for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; k.box('glow', Math.cos(a) * 1.02, p.h / 2, Math.sin(a) * 1.02, .035, p.h, .035, '#3aa8e6'); } },
  // Panneau de gare (le texte est ajouté par ouvrages.js).
  panneau(k) { k.box('metal', 0, 0, 0, 4.6, .74, .08, '#16202a'); for (const y of [-.36, .36]) k.box('glow', 0, y, .02, 4.6, .035, .08, '#ffcf6a'); for (const x of [-1.9, 1.9]) k.box('metal', x, .5, 0, .05, .4, .05, '#3b434a'); },
  // Garde-corps d'escalier, en pente. l : longueur au sol, h : hauteur descendue, w : largeur.
  rampe(k, p) { const L = Math.hypot(p.l, p.h), a = -Math.atan2(p.h, p.l), n = Math.max(1, Math.round(p.l / 1.3)); for (const s of [-1, 1]) { const z = s * (p.w / 2 - .03); for (const [y, h, c] of [[.98, .07, '#b9c2c8'], [.55, .035, '#4a545b'], [.2, .035, '#4a545b']]) k.box('metal', p.l / 2, y - p.h / 2, z, L, h, .05, c, 0, 0, a); for (let i = 0; i <= n; i++) { const x = .04 + (p.l - .08) * i / n; k.box('metal', x, .46 - p.h * x / p.l, z, .05, 1.06, .05, '#3b434a'); } } },
  // Lanterne de phare.
  phare(k, p) { k.cyl('metal', 0, .1, 0, 1.7, 1.7, .2, '#3b434a', 0, 0, 0, 18); k.cyl('glow', 0, .95, 0, .42, .42, 1.2, '#ffe2a0', 0, 0, 0, 12); for (let i = 0; i < 8; i++) { const a = i / 8 * P * 2; k.box('metal', Math.cos(a) * 1.35, .95, Math.sin(a) * 1.35, .07, 1.5, .07, '#3b434a'); } for (const y of [.55, 1.05]) k.geo('metal', new THREE.TorusGeometry(1.35, .03, 5, 24), 0, y, 0, '#3b434a', Q); k.cyl('metal', 0, 2.2, 0, 1.75, .25, 1.0, p.t || '#b8412f', 0, 0, 0, 18); k.ball('metal', 0, 2.85, 0, .22, '#c9d0d2'); k.cyl('metal', 0, 3.4, 0, .03, .02, 1.1, '#3b434a', 0, 0, 0, 5); },
  // Cristaux de lave : prismes inclinés qui luisent.
  crystal(k, p) { const r = rnd((p.x * 31 + p.z * 17 | 0) + 5000), s = p.s; for (let i = 0; i < 7; i++) { const a = r() * 6.28, h = s * (.5 + r() * 1.1) * (i ? .8 : 1.35), t = i ? .25 + r() * .35 : .06, d = i ? s * .32 : 0, w = s * (.09 + r() * .07); k.geo('glow', new THREE.CylinderGeometry(w * .75, w, h, 5), Math.cos(a) * d, h * .42, Math.sin(a) * d, i % 3 ? '#5a1f0c' : p.t, Math.sin(a) * t, a, -Math.cos(a) * t); k.geo('glow', new THREE.ConeGeometry(w * .75, w * 1.8, 5), Math.cos(a) * d + Math.cos(a) * Math.sin(t) * h * .5 , h * .42 + Math.cos(t) * h * .5 + w * .85, Math.sin(a) * d + Math.sin(a) * Math.sin(t) * h * .5, p.t, Math.sin(a) * t, a, -Math.cos(a) * t); } },
  // Voûte de la grotte, vue de l'intérieur. doors : [x, z, demi-largeur, hauteur] par rapport au centre.
  cavern(k, p) {
    const { R, h, doors } = p, r = rnd(p.seed * 991), TAU = P * 2, N = 60, ang = Array.from({ length: N }, (_, i) => ({ a: i / N * TAU, e: false })), hs = [0, .9, 1.8, ...doors.map(d => d[3]), 5.6, 6.8, 8, 9.2, 10.3, 11.3, 12.1, 12.8, 13.2, h].sort((a, b) => a - b);
    const side = doors.map(([x, z, w, H]) => { const s = Math.abs(z) > Math.abs(x), lo = (s ? x : z) - w, hi = (s ? x : z) + w, at = v => { const o = Math.sqrt(R * R - v * v) * Math.sign(s ? z : x); return (Math.atan2(s ? o : v, s ? v : o) + TAU) % TAU; }, a = at(lo), b = at(hi); let d = b - a; d -= Math.round(d / TAU) * TAU; return { m: a + d / 2, d: Math.abs(d) / 2, H, e: [a, b] }; });
    for (const s of side) for (const e of s.e) { const i = ang.reduce((m, q, j) => { const c = v => Math.abs(((v.a - e) % TAU + TAU * 1.5) % TAU - P); return c(q) < c(ang[m]) ? j : m; }, 0); ang[i] = { a: e, e: true }; }
    const n1 = Array.from({ length: 400 }, r), vn = (u, v) => { const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (x, y) => n1[((x % 20 + 20) % 20) + ((y % 20 + 20) % 20) * 20]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g; };
    const pt = (q, y) => { const t = y / h, base = R * Math.pow(Math.max(0, 1 - Math.pow(t, 2.6)), .4545), u = q.a / TAU * 20, w = (q.e && y < 5) || y === 0 ? 0 : (vn(u, y * .55) - .5) * 2.0 + (vn(u * 2, y * 1.3 + 7) - .5) * .9, c = Math.max(0, base - (y > 5 ? .3 : 0) + w * Math.min(1, base / 6)); return [Math.cos(q.a) * c, y + (y > 9 ? (vn(u + 3, y * .7) - .5) * 1.2 : 0), Math.sin(q.a) * c]; };
    const pos = [], open = (i, y) => side.some(s => { const a = ang[i].a, b = ang[(i + 1) % N].a; let m = b - a; m -= Math.round(m / TAU) * TAU; let d = a + m / 2 - s.m; d -= Math.round(d / TAU) * TAU; return Math.abs(d) < s.d && y < s.H - .01; });
    for (let j = 0; j < hs.length - 1; j++) for (let i = 0; i < N; i++) { if (open(i, hs[j])) continue; const a = pt(ang[i], hs[j]), b = pt(ang[(i + 1) % N], hs[j]), c = pt(ang[i], hs[j + 1]), d = pt(ang[(i + 1) % N], hs[j + 1]); pos.push(...a, ...b, ...c, ...b, ...d, ...c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); k.geo('cliff', g, 0, 0, 0, p.t || '#6d625c');
    for (let i = 0; i < 26; i++) { const a = r() * TAU, d = 4 + r() * 8.5, l = .8 + r() * 2.6, y = h * Math.pow(Math.max(0, 1 - Math.pow(d / R, 2.2)), .385) + .35, c = new THREE.ConeGeometry(.16 + l * .13, l, 6); k.geo('cliff', c, Math.cos(a) * d, y - l / 2, Math.sin(a) * d, '#5d534e', P, a, 0); }
  },
  spire(k) {
    k.cyl('panel', 0, 1, 0, 3.4, 1.5, 2, '#2b3138', 0, 0, 0, 8); k.cyl('metal', 0, 8, 0, .62, .16, 14, '#7d8890', 0, 0, 0, 10); k.ball('glow', 0, 15.3, 0, .34, '#7fd8ff');
    for (let i = 0; i < 4; i++) { const a = i * Q; k.box('panel', Math.cos(a) * 1.5, 3.4, Math.sin(a) * 1.5, 2.6, 4.6, .22, '#2b3138', 0, -a, .34); } for (let i = 0; i < 3; i++) k.geo('glow', new THREE.TorusGeometry(1.5 - i * .38, .06, 6, 28), 0, 5.6 + i * 2.7, 0, '#4fc3ff', Q);
  },
  // Enseigne « ORIS »
  sign(k) {
    const c = '#4fc3ff', r = .30, b = (x, y, w, h, z = 0) => k.box('glow', x, y, 0, w, h, .3, c, 0, 0, z), arc = (x, y, R, a0, a, sy = 1) => k.geo('glow', new THREE.TorusGeometry(R, r / 2, 6, 26, a), x, y, 0, c, 0, 0, a0, 1, sy, 1);
    arc(-6.2, 0, 1.75, 0, P * 2, 1.12); b(-2.6, 0, r, 4.2); arc(-2.0, 1.08, 1.0, -Q, P); b(-2.3, 2.08, .7, r); b(-2.3, .08, .7, r); b(-1.55, -1.0, r, 2.5, .52); b(.9, 0, r, 4.2);
    arc(4.0, 1.02, 1.0, .5, P * 1.5 - .5); arc(4.0, -1.02, 1.0, P + .5, P * 1.5 - .5); for (const x of [-6.2, -2, .9, 4]) for (const y of [-1.5, 1.5]) k.box('metal', x, y, -.35, .12, .12, .6, '#3a4148');
  },
  // Statue de VOLTAR, gardien de l'orage : casque facetté sans visage, deux bobines dans le dos, cape de plaques et grand diapason.
  statue(k, p) {
    const s = p.s, D = '#262c33', A = '#d8d2c2', C = '#59ccff', B = (m, x, y, z, w, h, d, t, a, b, c) => k.box(m, x * s, y * s, z * s, w * s, h * s, d * s, t, a, b, c), Y = (m, x, y, z, a, b, h, t, rx, ry, rz, n = 8) => k.cyl(m, x * s, y * s, z * s, a * s, b * s, h * s, t, rx, ry, rz, n);
    for (const x of [-1, 1]) {
      B('metal', x * .17, .06, .06, .19, .12, .38, D); Y('metal', x * .16, .30, 0, .115, .085, .40, D, 0, .39, 0, 6); Y('metal', x * .15, .53, .02, .10, .10, .09, A, 0, 0, 0, 6); Y('metal', x * .13, .72, 0, .10, .135, .34, D, 0, .39, x * -.05, 6);
      B('metal', x * .34, 1.40, 0, .30, .11, .34, A, 0, 0, x * -.30); B('metal', x * .37, 1.31, 0, .24, .09, .30, D, 0, 0, x * -.36); Y('metal', x * .19, 1.62, -.23, .055, .055, .74, D, -.16, 0, x * -.10, 10); for (let i = 0; i < 6; i++) k.geo('metal', new THREE.TorusGeometry(.082 * s, .017 * s, 6, 16), x * (.17 + i * .008) * s, (1.42 + i * .085) * s, (-.20 - i * .013) * s, '#b0703a', Q - .16); k.ball('glow', x * .235 * s, 2.03 * s, -.30 * s, .072 * s, C);
    }
    Y('metal', 0, .95, 0, .19, .17, .20, D, 0, .39, 0, 8); Y('metal', 0, 1.21, 0, .17, .27, .38, D, 0, .39, 0, 8); for (let i = 0; i < 4; i++) B('metal', 0, 1.06 + i * .085, .195 + i * .017, .20 + i * .06, .05, .04, A, -.18); for (const x of [-1, 1]) B('glow', x * .10, 1.27, .262, .018, .24, .012, C, -.2, 0, x * .5);
    for (let i = 0; i < 7; i++) { const a = (i - 3) * .30; B('metal', Math.sin(a) * .30, .72, -.10 - Math.cos(a) * .20, .13, 1.12, .03, i % 2 ? '#323a43' : '#1f242a', .13, a, 0); }
    Y('metal', 0, 1.47, 0, .08, .07, .10, D); Y('metal', 0, 1.60, .0, .105, .14, .19, D, 0, .52, 0, 6); Y('metal', 0, 1.75, 0, .14, .035, .13, A, 0, .52, 0, 6); B('glow', 0, 1.60, .128, .022, .20, .02, C, .12); for (const x of [-1, 1]) B('metal', x * .09, 1.60, .098, .10, .19, .03, A, .1, x * .5, 0);
    Y('metal', .41, 1.20, .07, .06, .075, .32, D, -.45, 0, .12, 7); Y('metal', .44, 1.03, .24, .075, .055, .30, A, -1.2, 0, 0, 7); B('metal', .45, 1.0, .40, .11, .11, .12, D); Y('metal', -.40, 1.17, 0, .06, .075, .34, D, 0, 0, -.12, 7); Y('metal', -.44, .88, .03, .055, .075, .30, A, -.15, 0, 0, 7); B('metal', -.45, .70, .05, .10, .13, .12, D);
    Y('metal', .45, 1.0, .42, .028, .028, 2.0, '#8b949b', 0, 0, 0, 8); B('metal', .45, 2.02, .42, .30, .05, .06, A); for (const x of [-1, 1]) { B('metal', .45 + x * .13, 2.30, .42, .045, .58, .06, A); B('glow', .45 + x * .103, 2.30, .42, .012, .50, .03, C); } k.ball('glow', .45 * s, 2.12 * s, .42 * s, .045 * s, C);
  },
  planter(k) { k.box('concrete', 0, .3, 0, 2.4, .6, 2.4, '#b9bfc4'); k.box('soil', 0, .6, 0, 2.1, .04, 2.1, '#8d7a62'); },
  quaycrane(k) {
    const y = '#d9a02c'; for (const x of [-2.6, 2.6]) for (const z of [-5, 5]) { k.box('metal', x, 6, z, .7, 12, .7, y); k.box('metal', x, .3, z, 1.1, .6, 1.8, '#2c3134'); } for (const z of [-5, 5]) k.box('metal', 0, 11.6, z, 6, .8, .7, y); for (const x of [-2.6, 2.6]) { k.box('metal', x, 11.6, 0, .7, .8, 10.6, y); k.box('metal', x, 6.4, 0, .28, .28, 14, y, .86); }
    for (const z of [-1.3, 1.3]) { k.box('metal', -4, 13.2, z, 27, .7, .34, y); k.box('metal', -4, 15.2, z, 27, .2, .2, y); for (let i = 0; i < 13; i++) k.box('metal', -16.5 + i * 2.08, 14.2, z, .14, 2.7, .14, y, 0, 0, i % 2 ? .8 : -.8); } k.box('panel', 7.4, 13.9, 0, 4, 2.6, 3.4, '#e4e7e6'); k.box('glass', -2.2, 12.1, 0, 1.6, 1.6, 1.8, '#20303a'); for (const z of [-.7, .7]) k.cyl('metal', -11, 9.6, z, .03, .03, 7, '#1d2022', 0, 0, 0, 5); k.box('metal', -11, 6.1, 0, 2.2, .24, 2.2, '#c0392b');
    k.box('metal', 0, 17, 0, .4, 4.4, .4, y);
  },
  // Bateau pirate : coque courbe, deux mâts, voiles gonflées, gréement, canons et lanternes.
  pirate(k) {
    const N = 26, J = 9, wd = x => x < 8 ? 3.75 - Math.max(0, -8 - x) * .13 : 3.75 * Math.sqrt(Math.max(0, 1 - ((x - 8) / 8.1) ** 1.9)), hi = x => 3.95 + Math.max(0, x - 6) ** 1.5 * .035 + (x < -5.4 ? 2.2 : 0), lo = x => -1.5 + Math.max(0, x - 8) ** 1.6 * .07;
    const side = (s, i, off, m, t) => { const p = [], u = [], q = (a, b) => { const x = -11.5 + a / N * 27.5, f = b / J, y = lo(x) + (hi(x) - lo(x)) * f, w = Math.max(.05, wd(x) * (.30 + .70 * Math.min(1, f * 2.1) ** .55) * (1 - .05 * f) - off); p.push(x, y, s * w); u.push(x * .4, y * .4); }; for (let a = 0; a < N; a++) for (let b = 0; b < J; b++) { const c = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b], [a + 1, b + 1], [a, b + 1]]; for (const e of s * i > 0 ? c : [c[0], c[2], c[1], c[3], c[5], c[4]]) q(...e); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); k.geo(m, g, 0, 0, 0, t); };
    for (const s of [-1, 1]) { side(s, 1, 0, 'planks', '#8b5e3a'); side(s, -1, .16, 'planks', '#a5774c'); for (let i = 0; i < 12; i++) { const x = -5 + i, w = wd(x) - .06; k.box('wood', x, hi(x) + .04, s * w, 1.05, .14, .32, '#4b3322', 0, i > 9 ? s * .12 * (i - 9) : 0); } k.box('wood', -8.4, 6.18, s * 3.62, 6, .16, .32, '#c49a3f'); k.box('wood', -1.6, 2.55, s * 3.86, 19, .16, .12, '#c49a3f'); for (const x of [-4, -1, 2, 5]) { k.cyl('metal', x, 3.45, s * 3.5, .17, .13, 1.6, '#25282b', s * Q, 0, 0, 12); k.box('wood', x, 3.25, s * 3.0, .5, .3, .8, '#5a3d27'); } }
    k.box('planks', -11.5, 2.6, 0, .2, 7, 7.1, '#7a5230'); k.box('wood', -11.66, 5.0, 0, .1, .2, 7.2, '#c49a3f'); k.box('wood', -11.66, 3.0, 0, .1, .2, 6.8, '#c49a3f'); for (const z of [-2.1, 0, 2.1]) k.box('glow', -11.64, 4.0, z, .06, 1.1, 1.1, '#ffb45a');
    k.cyl('wood', 18.2, 5.9, 0, .17, .07, 7.4, '#5a3d27', 0, 0, -1.22, 10);
    for (const [x, H, w] of [[-3.2, 15.6, 7.4], [5.2, 17, 8.6]]) {
      k.cyl('wood', x, H / 2, 0, .3, .13, H, '#6b4a2f', 0, 0, 0, 12); for (const [y, l] of [[H * .52, w], [H * .85, w * .72]]) k.cyl('wood', x + .3, y, 0, .1, .1, l, '#5a3d27', Q, 0, 0, 8);
      const S = (y0, y1, a, b) => { const g = new THREE.PlaneGeometry(1, 1, 10, 6), o = g.attributes.position; for (let i = 0; i < o.count; i++) { const u = o.getX(i), v = o.getY(i) + .5, l = b + (a - b) * v; o.setXYZ(i, x + .35 + Math.sin(v * P) * Math.cos(u * P) * 1.25, y0 + (y1 - y0) * v, u * l); } g.computeVertexNormals(); k.geo('cloth', g, 0, 0, 0, '#3a2428'); }; S(H * .30, H * .51, w * .94, w * .9); S(H * .55, H * .84, w * .68, w * .9);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const z0 = s * 3.55, y0 = 3.9, dx = (i - 1) * 1.1, dy = H * .8 - y0, l = Math.hypot(z0, dy, dx); k.cyl('cloth', x + dx / 2, y0 + dy / 2, z0 / 2, .022, .022, l, '#2a241d', -Math.atan2(z0, dy), 0, Math.atan2(dx, dy), 4); }
    }
    k.cyl('wood', 5.2, 13.4, 0, .95, 1.15, 1.0, '#6b4a2f', 0, 0, 0, 14, true); k.box('cloth', 4.2, 16.5, 0, 1.7, 1.0, .03, '#16171a'); k.ball('cloth', 4.2, 16.58, .02, .2, '#e8e2d2', 1, 1, .2, 8); for (const r of [-.7, .7]) k.box('cloth', 4.2, 16.34, .02, .72, .07, .05, '#e8e2d2', 0, 0, r);
    k.geo('wood', new THREE.TorusGeometry(.5, .05, 8, 20), -9.05, 6.85, 0, '#8b6844', 0, Q); for (let i = 0; i < 4; i++) k.cyl('wood', -9.05, 6.85, 0, .025, .025, 1.3, '#8b6844', i * .785, 0, 0, 5); k.box('wood', -9.3, 6.3, 0, .24, 1.1, .3, '#5a3d27');
    for (const z of [-3, 3]) { k.box('metal', -11.6, 7.1, z, .1, 1.3, .1, '#2d2a26'); k.box('glow', -11.6, 7.8, z, .3, .4, .3, '#ffb45a'); }
  },
  ice(k, p) { const g = new THREE.CircleGeometry(1, 56); k.geo('glass', g, 0, 0, 0, '#b7dcea', -Q, 0, 0, p.a, p.b, 1); },
  silo(k) { k.cyl('corrugated', 0, 4.4, 0, 1.7, 1.7, 8.8, '#c9d0d2', 0, 0, 0, 22, true); k.cyl('metal', 0, 9.3, 0, 1.78, .25, 1.1, '#aab3b6', 0, 0, 0, 22); for (let i = 0; i < 5; i++) k.geo('metal', new THREE.TorusGeometry(1.72, .035, 5, 26), 0, 1 + i * 1.8, 0, '#8d989c', Q); },
  burnt(k, p) {
    const r = rnd(p.seed), H = (4 + r() * 2.4) * p.s, a = r() * .16 - .08, c = '#2a2523'; k.cyl('bark', 0, H / 2, 0, .24 * p.s, .07, H, c, a, 0, a, 8, true); for (let i = 0; i < 6; i++) { const y = H * (.38 + i * .1), l = (1.6 - i * .18) * p.s, t = r() * 6.28; k.cyl('bark', Math.cos(t) * l * .4 - a * (y - H / 2), y + l * .3, Math.sin(t) * l * .4 + a * (y - H / 2), .055, .012, l, c, Math.sin(t) * .95, 0, -Math.cos(t) * .95, 5, true); }
    for (let i = 0; i < 3; i++) { const t = r() * 6.28; k.box('glow', Math.cos(t) * .19 * p.s, .3 + r() * 1.4, Math.sin(t) * .19 * p.s, .05, .3 + r() * .4, .05, '#ff5a14', 0, -t); }
  },
  container(k, p) {
    const L = 6.06, W = 2.44, H = 2.6, t = p.t, d = new THREE.Color(t).multiplyScalar(.78).getStyle();
    for (const x of [-1, 1]) { k.box('corrugated', x * (W / 2 - .05), H / 2, 0, .06, H - .24, L - .2, t); for (const z of [-1, 1]) k.box('metal', x * (W / 2 - .06), H / 2, z * (L / 2 - .06), .13, H, .13, d); for (const y of [.08, H - .06]) k.box('metal', x * (W / 2 - .05), y, 0, .11, .13, L, d); }
    k.box('corrugated', 0, H - .05, 0, W - .1, .06, L - .1, t); k.box('wood', 0, .07, 0, W - .1, .06, L - .1, '#9b8059');
    for (const z of [-1, 1]) for (const y of [.08, H - .06]) k.box('metal', 0, y, z * (L / 2 - .06), W, .13, .12, d);
    if (p.hollow) { for (const x of [-1, 1]) k.box('corrugated', x * (W / 2 + .06), H / 2, L / 2 + .52, .06, H - .3, 1.12, t); return; }
    k.box('corrugated', 0, H / 2, -(L / 2 - .07), W - .2, H - .24, .06, t);
    for (const x of [-1, 1]) { k.box('metal', x * .57, H / 2, L / 2 - .06, 1.1, H - .26, .06, t); for (const q of [.3, .82]) k.cyl('metal', x * q, H / 2, L / 2, .022, .022, H - .3, '#c4c9ca', 0, 0, 0, 7); k.box('metal', x * .55, 1.15, L / 2 + .01, .5, .05, .04, '#c4c9ca'); }
    k.box('metal', .62, 2.05, L / 2 - .02, .6, .3, .02, '#e8e6df');
  },
  fakewin(k, p) {
    k.box('glass', 0, .6, .02, 1.0, 1.2, .05, '#1c2224'); k.box('wood', 0, .6, .05, .05, 1.2, .05, p.t); k.box('wood', 0, .6, .05, 1, .05, .05, p.t);
    k.box('plaster', 0, -.06, .1, 1.35, .12, .24, '#efe3cf'); k.box('plaster', 0, 1.27, .08, 1.35, .14, .18, '#efe3cf');
    for (const x of [-1, 1]) { k.box('wood', x * .78, .6, .06, .5, 1.24, .05, p.t); for (let i = 0; i < 6; i++) k.box('wood', x * .78, .14 + i * .19, .095, .42, .05, .03, p.t); }
  },
  fakedoor(k, p) {
    k.box('wood', 0, 1.1, .05, 1.15, 2.2, .1, p.t); for (const x of [-.28, .28]) for (const y of [.55, 1.45]) k.box('wood', x, y, .11, .4, .7, .03, p.t);
    for (const x of [-.68, .68]) k.box('plaster', x, 1.15, .08, .2, 2.3, .2, '#efe3cf'); k.box('plaster', 0, 2.4, .08, 1.56, .22, .22, '#efe3cf'); k.ball('metal', .42, 1.05, .14, .04, '#d8b04a'); k.box('concrete', 0, .05, .25, 1.6, .1, .5, '#cfc4b0');
  },
  lantern(k) { k.cyl('metal', 0, .4, 0, .008, .008, .5, '#2d2a26', 0, 0, 0, 5); k.cyl('metal', 0, .17, 0, .13, .02, .1, '#6b4a2a', 0, 0, 0, 8); k.cyl('glow', 0, 0, 0, .09, .11, .24, '#ffb45a', 0, 0, 0, 8); k.cyl('metal', 0, -.14, 0, .06, .1, .05, '#6b4a2a', 0, 0, 0, 8); },
  rug(k, p) {
    k.box('cloth', 0, 0, 0, 3, .02, 1.9, p.t); k.box('cloth', 0, .004, 0, 2.7, .02, 1.6, '#e3cfa4'); k.box('cloth', 0, .008, 0, 2.55, .02, 1.45, p.t);
    for (const x of [-.8, 0, .8]) { k.box('cloth', x, .012, 0, .5, .02, .5, '#e3cfa4', 0, .785); k.box('cloth', x, .016, 0, .3, .02, .3, '#2c3c42', 0, .785); }
  },
  table(k) { k.box('wood', 0, .75, 0, 1.6, .06, .9, '#a57c4d'); for (const x of [-.72, .72]) for (const z of [-.38, .38]) k.box('wood', x, .36, z, .07, .72, .07, '#7d5a35'); k.cyl('metal', .3, .86, .1, .07, .09, .16, '#b98a3d'); k.box('cloth', -.35, .79, -.05, .36, .02, .5, '#e9e2d2', 0, .2); k.box('metal', -.05, .81, .2, .24, .06, .16, '#4b5a3c', 0, .5); },
  acunit(k) { k.box('metal', 0, .45, 0, 1, .85, .8, '#c8ccc9'); k.cyl('metal', 0, .45, .41, .32, .32, .02, '#2a2d2e', Q, 0, 0, 20); for (let i = 0; i < 5; i++) k.box('metal', 0, .22 + i * .115, .43, .66, .015, .01, '#8c9190'); },
  awning(k, p) { const n = Math.round(p.L / .4); for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * p.L / n; k.box('cloth', x, .18, .62, p.L / n, .02, 1.36, i % 2 ? '#efe2c8' : p.t, .32); k.box('cloth', x, -.12, 1.26, p.L / n, .2, .02, i % 2 ? '#efe2c8' : p.t); } for (const s of [-1, 1]) k.cyl('metal', s * p.L * .46, .02, .62, .015, .015, 1.3, '#4a3c2e', 1.2, 0, 0, 6); },
  laundry(k, p) {
    const r = rnd(p.x * 31 + p.z * 7 + 900 | 0), c = ['#efe3cf', '#b5483a', '#3f7f8f', '#d9a441', '#c9b7a0', '#6d7f5a'], n = Math.round(p.L / .85);
    k.cyl('metal', 0, 0, 0, .01, .01, p.L, '#3a342c', 0, 0, Q, 5); for (let i = 0; i < n; i++) if (r() < .72) { const h = .5 + r() * .6; k.box('cloth', (i - (n - 1) / 2) * p.L / n, -h / 2, 0, .45 + r() * .3, h, .015, c[r() * 6 | 0], (r() - .5) * .25); }
  },
  rubble(k, p) { const r = rnd(p.x * 53 + 700 | 0); for (let i = 0; i < 34; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 1.5 * p.s, s = .1 + r() * .24; k.box(r() < .6 ? 'brick' : 'plaster', Math.cos(a) * d, s * .3 + (1.5 - d) * .1, Math.sin(a) * d, s * 1.5, s, s, '#d0a884', r() * 3, r() * 3, r() * 3); } },
  fountain(k) {
    k.cyl('concrete', 0, .1, 0, 2.05, 2.0, .2, '#d8c7a8', 0, 0, 0, 8); k.cyl('tile', 0, .42, 0, 1.78, 1.78, .7, '#ffffff', 0, P / 8, 0, 8, true); k.cyl('tile', 0, .42, 0, 1.5, 1.5, .7, '#ffffff', 0, P / 8, 0, 8, true);
    for (let i = 0; i < 8; i++) { const a = i * P / 4; k.box('concrete', Math.sin(a) * 1.52, .8, Math.cos(a) * 1.52, 1.4, .1, .36, '#e6d6b8', 0, a); }
    k.cyl('water', 0, .62, 0, 1.45, 1.45, .02, '#4f8e94', 0, 0, 0, 24); k.cyl('concrete', 0, 1.0, 0, .3, .2, 1.3, '#e6d6b8', 0, 0, 0, 12); k.cyl('concrete', 0, 1.66, 0, .22, .8, .18, '#e6d6b8', 0, 0, 0, 20); k.cyl('water', 0, 1.75, 0, .72, .72, .02, '#4f8e94', 0, 0, 0, 20); k.cyl('concrete', 0, 2.0, 0, .12, .08, .55, '#e6d6b8', 0, 0, 0, 10); k.ball('concrete', 0, 2.32, 0, .14, '#e6d6b8');
  },
  cart(k) { k.box('wood', 0, .72, 0, 1.2, .08, 2, '#9a7345'); for (const x of [-.6, .6]) { k.box('wood', x, .92, 0, .05, .34, 2, '#87633a'); k.cyl('wood', x * 1.22, .48, .1, .48, .48, .07, '#6f4f2e', 0, 0, Q, 16); k.box('wood', x * .7, .7, -1.7, .07, .07, 1.6, '#87633a', -.1); } k.box('cloth', 0, .98, .1, .9, .4, 1.2, '#c9b48a'); k.box('cloth', .1, 1.2, .3, .6, .24, .7, '#b59f77', 0, .3); },
  bollard(k) { k.cyl('metal', 0, .2, 0, .2, .16, .4, '#2c3134'); k.cyl('metal', 0, .44, 0, .26, .24, .1, '#2c3134'); },
  quay(k) { k.box('water', 0, -1.2, 70, 260, .1, 140, '#0d2029'); for (let i = 0; i < 16; i++) k.cyl('cloth', (i - 7.5) * 5, -.1, .2, .4, .4, .3, '#17191a', Q, 0, 0, 14); },
  ship(k) {
    hull2(k); const c = ['#2f5d7c', '#9c3b2e', '#c07a2c', '#4c6b4a', '#7f8a90', '#7a2f45'], r = rnd(77);
    for (let x = -8; x < 6; x++) for (let z = 0; z < 4; z++) { const h = 1 + r() * 4 | 0; for (let y = 0; y < h; y++) k.box('corrugated', x * 6.4 - 4, 9.4 + y * 2.6, (z - 1.5) * 2.7, 6, 2.55, 2.4, c[r() * 6 | 0]); }
    k.box('panel', 41, 16, 0, 9, 16, 13, '#dfe3e2'); k.box('panel', 40, 25.5, 0, 6, 3, 17, '#dfe3e2'); for (let y = 0; y < 5; y++) for (let z = -2; z < 3; z++) k.box('glow', 36.45, 11 + y * 2.7, z * 2.3, .1, .8, 1, (y * 3 + z) % 4 ? '#ffcf86' : '#2b2a26'); k.cyl('metal', 45, 28, 0, 1.6, 1.4, 7, '#9c3b2e');
    function hull2(k) { const s = new THREE.Shape([[-56, 9], [-50, 0], [48, 0], [52, 9]].map(a => new THREE.Vector2(...a))), g = new THREE.ExtrudeGeometry(s, { depth: 14, bevelSize: .5, bevelThickness: .8, bevelSegments: 2 }); g.translate(0, 0, -7); k.geo('metal', g, 0, 0, 0, '#5a2a26'); k.box('metal', -2, 8.4, 0, 106, .8, 15.8, '#24333c'); }
  },
  shelf(k, p) {
    const r = rnd(p.x * 41 + p.z * 17 + 800 | 0), c = ['#c19a63', '#a8834f', '#6f8590', '#9c5a3c', '#d0b27c'];
    for (const x of [-1.76, 0, 1.76]) for (const z of [-.46, .46]) k.box('metal', x, 1.25, z, .07, 2.5, .07, '#2f5d8a'); for (const y of [.14, .96, 1.78]) { for (const z of [-.46, .46]) k.box('metal', 0, y, z, 3.6, .1, .05, '#d0702a'); k.box('wood', 0, y + .06, 0, 3.5, .03, .9, '#a88a5e'); for (let i = 0; i < 6; i++) { const h = .3 + r() * .32; k.box(r() < .7 ? 'wood' : 'metal', (i - 2.5) * .58, y + .08 + h / 2, (r() - .5) * .14, .46 + r() * .08, h, .66, c[r() * 5 | 0]); } } k.box('metal', 0, 2.48, 0, 3.6, .04, .98, '#d0702a');
  },
  forklift(k) { k.box('metal', 0, .62, .2, 1.05, .6, 1.6, '#d9a02c'); k.box('metal', 0, 1.0, .85, 1, .5, .5, '#2f3436'); k.box('cloth', 0, 1.02, .25, .5, .12, .5, '#1f2122'); for (const x of [-.46, .46]) { k.box('metal', x, 1.35, -.45, .05, 1.2, .05, '#2f3436', .15); k.box('metal', x, 1.45, .8, .05, 1, .05, '#2f3436'); k.box('metal', x * .7, 1.05, -.72, .1, 2, .09, '#3b4143'); k.box('metal', x * .6, .1, -1.2, .12, .05, 1, '#6c7173'); wheel(k, x * 1.05, .25, -.35, .25, .18); wheel(k, x * 1.05, .22, .8, .22, .18); } k.box('metal', 0, 1.95, .2, 1.05, .05, 1.3, '#2f3436'); },
  pallets(k) { for (let i = 0; i < 6; i++) { for (let j = 0; j < 5; j++) k.box('wood', (j - 2) * .27, i * .15 + .14, 0, .2, .025, 1.1, '#b8986a', 0, i * .03); for (const z of [-.46, 0, .46]) k.box('wood', 0, i * .15 + .07, z, 1.28, .1, .08, '#9c7d52', 0, i * .03); } },
  hanglamp(k) { k.cyl('metal', 0, .3, 0, .012, .012, .7, '#24282a', 0, 0, 0, 5); k.cyl('metal', 0, .02, 0, .34, .08, .22, '#3f4a44', 0, 0, 0, 16, true); k.cyl('glow', 0, -.04, 0, .2, .2, .04, '#ffe0a8', 0, 0, 0, 12); },
  mast(k) { k.cyl('metal', 0, 4, 0, .13, .08, 8, '#596266', 0, 0, 0, 10); k.box('metal', 0, 8, 0, 1.7, .1, .1, '#596266'); for (const x of [-.6, 0, .6]) { k.box('metal', x, 8.18, .1, .46, .32, .16, '#2c3134', .5); k.box('glow', x, 8.13, .19, .4, .26, .02, '#e4f0ff', .5); } k.box('concrete', 0, .2, 0, .6, .4, .6, '#b5b9b8'); },
  crane(k) {
    const y = '#c99a2e'; for (const x of [-11.6, 11.6]) { for (const z of [-8, 6.2]) { k.box('metal', x, 7, z, .8, 14, .8, y); k.box('cloth', x, .4, z, 1, .8, 1.6, '#24282a'); } k.box('metal', x, 3.8, -.9, .4, .5, 14, y); k.box('metal', x, 13.8, -.9, .9, 1, 16, y); k.box('metal', x, 8.6, -.9, .3, .3, 16.6, y, .62); }
    k.box('metal', 0, 14.4, -4, 26, 1.1, .9, y); k.box('metal', 0, 14.4, 2, 26, 1.1, .9, y); for (let i = 0; i < 12; i++) k.box('metal', (i - 5.5) * 2.1, 14.4, -1, .2, .2, 6, y); k.box('metal', 3, 15.4, -1, 3, 1.6, 5, '#d8dbd8'); k.box('glass', 3, 13, -1, 2, 1.6, 2, '#33464d'); for (const z of [-1.8, -.2]) k.cyl('metal', -4, 11, z, .03, .03, 6, '#24282a'); k.box('metal', -4, 8, -1, 2.4, .3, 6, y); k.box('glow', 0, 13.75, -4, 1.2, .12, .5, '#e4f0ff');
  },
  console(k) { k.box('metal', 0, .45, 0, 2, .9, .8, '#c5ced1'); k.box('metal', 0, .95, .1, 2, .1, .7, '#7d898e', .25); for (let i = 0; i < 3; i++) { k.box('metal', (i - 1) * .64, 1.3, -.24, .58, .42, .06, '#1b2022', -.1); k.box('glow', (i - 1) * .64, 1.3, -.205, .5, .34, .01, ['#2f8f9f', '#3f9f6a', '#a8662a'][i], -.1); } },
  striplight(k) { k.box('metal', 0, .08, 0, 1.4, .06, .2, '#dfe5e6'); k.box('glow', 0, .03, 0, 1.3, .04, .12, '#eaf6ff'); },
  dome(k) { k.cyl('panel', 0, .7, 0, 2.6, 2.5, 1.4, '#dfe5e6', 0, 0, 0, 24); k.geo('panel', new THREE.IcosahedronGeometry(2.9, 2), 0, 3.1, 0, '#f2f5f5'); k.cyl('metal', 0, 1.42, 0, 2.7, 2.7, .12, '#b8412f', 0, 0, 0, 24); },
  antenna(k) { for (const [x, z] of [[-.4, -.3], [.4, -.3], [0, .45]]) k.cyl('metal', x * .6, 4, z * .6, .035, .035, 8, '#b8412f', z * .08, 0, -x * .08, 6); for (let i = 0; i < 9; i++) k.box('metal', 0, .6 + i * .85, 0, .6 - i * .03, .03, .5 - i * .03, i % 2 ? '#e8ebeb' : '#b8412f'); k.ball('glow', 0, 8.1, 0, .1, '#ff4a30'); k.geo('panel', new THREE.SphereGeometry(.9, 18, 8, 0, P * 2, 0, 1), .3, 5, 1.05, '#eef1f1', 1.9 + P); },
  bunk(k) { for (const x of [-.46, .46]) for (const z of [-.95, .95]) k.box('metal', x, .85, z, .05, 1.7, .05, '#5b666b'); for (const y of [.4, 1.25]) { k.box('metal', 0, y, 0, .95, .06, 1.95, '#5b666b'); k.box('cloth', 0, y + .11, 0, .88, .16, 1.88, '#6d7f5a'); k.box('cloth', 0, y + .22, -.72, .6, .1, .34, '#e6e6e0'); } },
  plane(k) {
    const w = '#e4e7e6', g = new THREE.CylinderGeometry(1.9, 1.9, 15, 28, 10, true); g.rotateX(Q); const cut = g.attributes.position; for (let i = 0; i < cut.count; i++) { const z = cut.getZ(i); if (Math.abs(z) > 7) cut.setZ(i, z + Math.sin(cut.getX(i) * 5 + cut.getY(i) * 7) * .35); if (cut.getY(i) < -1.35) cut.setY(i, -1.35); }
    // porte latérale : on retire les facettes entre les deux parois de collision
    const ix = g.toNonIndexed(), a = ix.attributes.position; for (let i = 0; i < a.count; i += 3) { const x = (a.getX(i) + a.getX(i + 1) + a.getX(i + 2)) / 3, y = (a.getY(i) + a.getY(i + 1) + a.getY(i + 2)) / 3, z = (a.getZ(i) + a.getZ(i + 1) + a.getZ(i + 2)) / 3; if (x > 1.2 && z > .3 && z < 2.9 && y < .9) for (let j = i; j < i + 3; j++) a.setXYZ(j, 0, 0, 0); }
    k.geo('hull', ix, 0, 1.35, 0, w); for (let i = 0; i < 9; i++) { if (i === 5) continue; k.geo('metal', new THREE.TorusGeometry(1.84, .05, 5, 24, P * 1.3), 0, 1.35, -6.8 + i * 1.7, '#8b9497', 0, 0, -P * .15); }
    for (let i = 0; i < 10; i++) if (i !== 5 && i !== 6) for (const s of [-1, 1]) k.geo('glass', new THREE.CircleGeometry(.17, 12), s * 1.905, 1.7, -6.2 + i * 1.35, '#22303a', 0, s * Q);
    k.box('hull', -1.88, 2.1, 0, .1, .3, 14, '#b8412f'); k.box('hull', 1.88, 2.1, 0, .1, .3, 14, '#b8412f');
    k.box('metal', 0, .02, 0, 3.3, .05, 14.6, '#7f898c'); hull(k, 'hull', [[-6.2, 0], [0, .0], [0, .5], [-6.2, .22]], 4, .1, w, .06); k.box('hull', 6.1, .45, 2, 6.4, .5, 3.7, w, .02, .12, .05); k.cyl('metal', 6.8, .55, .2, .6, .75, 2.4, '#8b9497', Q, 0, 0, 18); k.box('snow', 0, .1, 8.6, 4, .5, 2, '#ffffff', .2);
  },
  helipad(k) { const y = '#e9d9a0'; k.geo('paint', new THREE.RingGeometry(3.3, 3.65, 48), 0, 0, 0, y, -Q); for (const x of [-1, 1]) k.box('paint', x * .95, 0, 0, .4, .01, 3.4, '#f2f2ee'); k.box('paint', 0, 0, 0, 1.6, .01, .4, '#f2f2ee'); for (let i = 0; i < 12; i++) k.ball('glow', Math.cos(i * P / 6) * 4.2, .03, Math.sin(i * P / 6) * 4.2, .06, '#ffb060', 1, .6, 1, 7); },
  tank(k) { k.cyl('metal', 0, 1.8, 0, 2.15, 2.15, 3.6, '#dfe5e6', 0, 0, 0, 28); k.geo('metal', new THREE.SphereGeometry(2.7, 24, 6, 0, P * 2, 0, .92), 0, 1.98, 0, '#dfe5e6'); k.cyl('metal', 0, 2.6, 0, 2.17, 2.17, .5, '#b8412f', 0, 0, 0, 28); for (const x of [-.2, .2]) k.cyl('metal', x, 1.9, 2.3, .02, .02, 3.8, '#5b666b', 0, 0, 0, 5); for (let i = 0; i < 11; i++) k.box('metal', 0, .3 + i * .33, 2.3, .4, .03, .03, '#5b666b'); },
};
