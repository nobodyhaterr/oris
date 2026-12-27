// Mains gantées de la vue à la première personne : gants tactiques, chaque doigt articulé, manches de veste.
// Repère de la main (droite) : origine au poignet, doigts vers -z, côté de l'index vers +y, paume tournée vers -x. La gauche est son miroir.
import * as THREE from 'three';
import { smin, capsule, slab, skin } from './volume.js';
import { lit } from './light.js';
import { camo } from './textures.js';
import { OUTFITS } from './tenue.js';

const V3 = THREE.Vector3, L0 = .26;
// doigt : articulation de départ [x, y, z], longueurs des trois phalanges, rayons
const FING = [[[0, .0305, -.090], [.044, .027, .023], [.0112, .0104, .0098, .0086]], [[.001, .0105, -.095], [.049, .031, .024], [.0114, .0106, .0100, .0088]], [[0, -.0100, -.091], [.045, .029, .023], [.0110, .0102, .0096, .0084]], [[-.002, -.0295, -.083], [.035, .022, .020], [.0100, .0092, .0086, .0076]]];
const FAN = [.20, .055, -.085, -.25], CA = FAN.map(Math.cos), SA = FAN.map(Math.sin);       // doigts modelés écartés, pour que rien ne les relie
const TH = { o: [-.007, .022, -.022], d: new V3(-.42, .62, -.66).normalize(), l: [.044, .034, .027], r: [.0150, .0128, .0116, .0100] };
const TA = new V3().crossVectors(TH.d, new V3(-.25, -1, -.15)).normalize();                     // axe de pliure du pouce

// Poses : quatre doigts [base, milieu, bout, écart] en radians, puis pouce [avant, vers la paume, vrille, pli, bout].
export const POSES = {
  open: { f: [[.10, .20, .14, .22], [.02, .16, .12, .06], [.08, .22, .14, -.10], [.18, .30, .18, -.30]], t: [-.10, -.30, 0, -.10, -.08] },
  grip: { f: [[1.12, 1.35, .75, .02], [1.12, 1.42, .8, 0], [1.14, 1.42, .8, 0], [1.16, 1.4, .8, .02]], t: [.62, .22, 0, .16, .14] },
  tir: { f: [[.30, .62, .42, .06], [1.12, 1.42, .8, 0], [1.14, 1.42, .8, 0], [1.16, 1.4, .8, .02]], t: [.66, .20, 0, .12, .10] },
  garde: { f: [[.62, .92, .5, .05], [.60, .95, .52, .02], [.62, .95, .52, -.02], [.66, .92, .5, -.05]], t: [.30, -.20, 0, .10, .12] },
  charg: { f: [[.86, .86, .5, .03], [.86, .9, .5, .01], [.88, .9, .5, -.01], [.92, .88, .5, -.03]], t: [.42, .10, 0, .2, .2] },
  poing: { f: [[1.2, 1.5, .9, .02], [1.2, 1.55, .9, 0], [1.22, 1.55, .9, 0], [1.26, 1.5, .9, .02]], t: [.95, .42, .1, .5, .45] },
  couteau: { f: [[1.18, 1.42, .82, .03], [1.16, 1.5, .86, 0], [1.2, 1.52, .86, -.01], [1.26, 1.46, .82, -.03]], t: [1.55, .82, .16, -.35, -.2] },      // prise en marteau : le pouce se referme sur l'index
  appui: { f: [[.95, .85, .45, .02], [.98, .9, .5, 0], [1.0, .9, .5, 0], [1.05, .9, .5, .02]], t: [.62, -.05, 0, .06, .06] },
};

function glove(h) {
  const joints = FING.map(([o, l]) => { let z = o[2]; const j = [[...o]]; for (const v of l) j.push([o[0], o[1], z -= v]); return j; }), tj = [[...TH.o]]; for (const l of TH.l) { const p = tj.at(-1); tj.push([p[0] + TH.d.x * l, p[1] + TH.d.y * l, p[2] + TH.d.z * l]); }
  const turn = (i, y, z) => { const o = FING[i][0], a = y - o[1], b = z - o[2]; return [o[1] + a * CA[i] + b * SA[i], o[2] - a * SA[i] + b * CA[i]]; };     // point ramené dans l'axe du doigt
  const back = (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) { const [o] = FING[i]; d = Math.min(d, slab(x - o[0] - .0128, y - o[1], z - o[2] - .003, .0052, .0082, .0115, .0048)); } return Math.min(d, slab(x - .0128, y - .0005, z + .078, .0040, .0355, .0085, .0038)); };          // coque des articulations
  const pads = (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) { const [o, l, r] = FING[i], [v, w] = turn(i, y, z); d = Math.min(d, slab(x - o[0] - r[1] * .86, v - o[1], w - o[2] + l[0] * .55, .0030, .0068, l[0] * .27, .0028), slab(x - o[0] - r[2] * .86, v - o[1], w - o[2] + l[0] + l[1] * .52, .0026, .0058, l[1] * .27, .0024)); } return d; };
  const finger = (i, x, yy, zz) => { const [y, z] = turn(i, yy, zz), j = joints[i], r = FING[i][2]; let d = capsule(x, y, z, j[0], j[1], r[0], r[1]); d = smin(d, capsule(x, y, z, j[1], j[2], r[1], r[2]), .004); d = smin(d, capsule(x, y, z, j[2], j[3], r[2], r[3]), .004); for (let k = 1; k < 3; k++) { const q = z - j[k][2]; d += .0010 * Math.exp(-q * q / 7e-6) - .0005 * Math.exp(-((Math.abs(q) - .006) ** 2) / 9e-6); } return d; };
  const thumb = (x, y, z) => { let d = capsule(x, y, z, tj[0], tj[1], TH.r[0], TH.r[1]); d = smin(d, capsule(x, y, z, tj[1], tj[2], TH.r[1], TH.r[2]), .005); return smin(d, capsule(x, y, z, tj[2], tj[3], TH.r[2], TH.r[3]), .004); };
  const palm = (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) { const o = FING[i][0]; d = smin(d, capsule(x, y, z, [.001, o[1] * .62, -.004], o, .0155, .0126), .013); } d = smin(d, capsule(x, y, z, [-.007, .018, -.020], [-.009, .027, -.062], .0145, .0105), .012); return smin(d, capsule(x, y, z, [-.007, -.020, -.018], [-.007, -.026, -.066], .0130, .0100), .012); };
  const cuff = (x, y, z) => { const r = Math.hypot(x / .0255, y / .0315), k = z < .012 ? 0 : 1; let d = Math.max((r - 1) * .027, -z - .012, z - .062); const st = Math.max((Math.hypot(x / .0278, y / .0338) - 1) * .029, Math.abs(z - .020) - .0135); return smin(d, st, .002) + (z > .036 ? .0007 * Math.sin(z * 1500) : 0) * k; };
  const tab = (x, y, z) => slab(x - .0275, y - .004, z - .020, .0030, .0165, .0115, .0022);
  const F = (x, y, z) => { let d = palm(x, y, z); if (z < -.055) { let e = 9; for (let i = 0; i < 4; i++) e = Math.min(e, finger(i, x, y, z)); d = smin(d, e, .008); } d = smin(d, thumb(x, y, z), .010); d = smin(d, cuff(x, y, z), .010); d = Math.min(d, tab(x, y, z)); d = smin(d, back(x, y, z), .0016); return smin(d, pads(x, y, z), .0012); };
  const s = skin(F, [-.070, -.084, -.206], [.036, .102, .068], h), nv = s.p.length / 3, si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), col = new Float32Array(nv * 3), wear = new Float32Array(nv);
  // os : 0 avant-bras, 1 main, 2-13 doigts, 14-16 pouce
  for (let v = 0; v < nv; v++) {
    const x = s.p[v * 3], y = s.p[v * 3 + 1], z = s.p[v * 3 + 2]; let best = palm(x, y, z) - .001, who = -1; for (let i = 0; i < 4; i++) { const d = finger(i, x, y, z); if (d < best) { best = d; who = i; } } if (thumb(x, y, z) < best) who = 4;
    const put = (a, b, t) => { si[v * 4] = a; si[v * 4 + 1] = b; sw[v * 4] = 1 - t; sw[v * 4 + 1] = t; }, S = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    if (who === 4) { const q = (x - TH.o[0]) * TH.d.x + (y - TH.o[1]) * TH.d.y + (z - TH.o[2]) * TH.d.z, [a, b] = [TH.l[0], TH.l[0] + TH.l[1]]; q < a - .009 ? put(1, 14, S((q + .004) / .024)) : q < a + .009 ? put(14, 15, S((q - a + .009) / .018)) : q < b - .008 ? put(15, 15, 0) : put(15, 16, S((q - b + .008) / .016)); }
    else { let i = who; if (i < 0 && z < -.07) { i = 0; for (let k = 1; k < 4; k++) if (Math.abs(y - FING[k][0][1]) < Math.abs(y - FING[i][0][1])) i = k; }
      if (i < 0) z > -.012 ? put(1, 0, S((z + .012) / .034)) : put(1, 1, 0); else { const [o, l] = FING[i], q = o[2] - turn(i, y, z)[1], b0 = 2 + i * 3, a = l[0], b = l[0] + l[1]; q < .013 ? put(1, b0, S((q + .013) / .026)) : q < a - .008 ? put(b0, b0, 0) : q < a + .008 ? put(b0, b0 + 1, S((q - a + .008) / .016)) : q < b - .007 ? put(b0 + 1, b0 + 1, 0) : put(b0 + 1, b0 + 2, S((q - b + .007) / .014)); } }
    // couleurs : cuir noir, renforts de paume gris, coques satinées, coutures
    const hard = back(x, y, z) < .0010, pad = pads(x, y, z) < .0008, tb = tab(x, y, z) < .0008, cf = z > .003; let c = [.018, .019, .021], w = 0; if (s.n[v * 3] < -.45 && z < -.018 && !cf) c = [.034, .034, .036]; if (hard) { c = [.012, .0125, .0135]; w = 1; } else if (pad) { c = [.026, .027, .030]; w = .5; } else if (tb) c = [.040, .041, .044]; else if (cf) c = z > .036 ? [.014, .0145, .016] : [.024, .025, .027];
    const seam = !hard && !pad && !cf && who >= 0 && who < 4 ? Math.exp(-(((turn(who, y, z)[0] - FING[who][0][1]) ** 2) / 1.2e-6)) * (s.n[v * 3] < 0 ? 1 : 0) : 0; for (let k = 0; k < 3; k++) col[v * 3 + k] = c[k] * (1 - .45 * seam); wear[v] = w;
  }
  return { s, si, sw, col, wear, nv };
}

const made = {};
function geometry(side, fine) {
  const key = side + (fine ? 'f' : ''); if (made[key]) return made[key]; const G = made[fine ? 'raw' : 'low'] ||= glove(fine ? .0020 : .0030), g = new THREE.BufferGeometry(), m = side < 0, p = G.s.p.slice(), n = G.s.n.slice(), idx = G.s.i.slice(); if (m) { for (let i = 0; i < p.length; i += 3) { p[i] *= -1; n[i] *= -1; } for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('color', new THREE.BufferAttribute(G.col, 3)); g.setAttribute('wear', new THREE.BufferAttribute(G.wear, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(G.si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(G.sw, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return made[key] = g;
}

// Manche : tube de tissu plissé, plus ample au coude, ourlet au poignet. Repos : du coude (y = 0) au poignet (y = -len).
function sleeve(len, r0, r1, cuffed, seed) {
  const nu = 40, nv = 46, p = [], uv = [], idx = [], S = Math.sin; for (let j = 0; j <= nv; j++) { const t = j / nv, y = .03 - t * (len + .03 - (cuffed ? .012 : -.03)); for (let i = 0; i <= nu; i++) { const a = i / nu * Math.PI * 2, e = cuffed ? Math.exp(-(((t - .97) / .05) ** 2)) : 0, k = S(a * 2 + t * 21 + seed) * S(t * 34 + S(a + seed) * 2.1) * .5 + S(a * 3 - t * 13 + seed * 2) * .28 + S(t * 58 + a * 1.5) * .22 * (1 - e), r = r0 + (r1 - r0) * t ** .8 + k * (.0042 * (1 - e) * (.55 + .45 * Math.abs(S(t * 5)))) + e * .0016; p.push(Math.cos(a) * r, y, Math.sin(a) * r * 1.08); uv.push(i / nu * .55, t * .8); } }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  if (cuffed) { const o = nv * (nu + 1), k = p.length / 3; for (let i = 0; i <= nu; i++) { p.push(p[(o + i) * 3] * .80, p[(o + i) * 3 + 1] + .001, p[(o + i) * 3 + 2] * .80); uv.push(i / nu * .55, .84); } for (let i = 0; i < nu; i++) idx.push(o + i, o + i + 1, k + i, k + i, o + i + 1, k + i + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('wear', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3), 1)); return g;
}

const Y = new V3(0, 1, 0), X = new V3(1, 0, 0), Zx = new V3(0, 0, 1), q = new THREE.Quaternion();
// Deux bras complets. `arms[0]` : droit, `arms[1]` : gauche ; u (bras), f (avant-bras), h (main) reçoivent leur place de viewmodel.js.
export class Mains {
  constructor(probe, cheap) {
    this.group = new THREE.Group(); const P = (o, g, s) => lit(cheap ? new THREE.MeshLambertMaterial({ vertexColors: o.vertexColors, color: o.color, map: o.map }) : new THREE.MeshStandardMaterial(o), { uProbe: probe, cheap, grain: g, scale: s });
    this.gmat = P({ vertexColors: true, roughness: .58, metalness: .02 }, 'gant', 9); this.smat = P({ color: '#646464', roughness: .93 }, 'cloth', 5);
    this.arms = [1, -1].map(s => {
      const u = new THREE.Bone(), f = new THREE.Bone(), h = new THREE.Bone(), fb = [], tb = []; FING.forEach(([o, l], n) => { let par = h, off = new V3(o[0] * s, o[1], o[2]); for (let k = 0; k < 3; k++) { const b = new THREE.Bone(); b.position.copy(off); if (!k) b.quaternion.setFromAxisAngle(X, FAN[n]); par.add(b); fb.push(b); par = b; off = new V3(0, 0, -l[k]); } }); { let par = h, off = new V3(TH.o[0] * s, TH.o[1], TH.o[2]); for (let k = 0; k < 3; k++) { const b = new THREE.Bone(); b.position.copy(off); par.add(b); tb.push(b); par = b; off = TH.d.clone().multiplyScalar(TH.l[k]); off.x *= s; } }
      const g = geometry(s, !cheap), m = new THREE.SkinnedMesh(g, this.gmat), F = new THREE.Matrix4().makeBasis(X, Zx, new V3(0, -1, 0)).setPosition(0, 0, L0); f.matrixWorld.copy(F); h.matrixWorld.identity(); const all = [f, h, ...fb, ...tb], inv = all.map((b, i) => { if (!i) return F.clone().invert(); const w = new THREE.Matrix4(); for (let c = b; c !== h; c = c.parent) { c.updateMatrix(); w.premultiply(c.matrix); } return w.invert(); }); m.bind(new THREE.Skeleton(all, inv), new THREE.Matrix4()); m.frustumCulled = false;
      const fs = new THREE.Mesh(sleeve(L0, .058, .0365, true, s * 2 + 3), this.smat), us = new THREE.Mesh(sleeve(.28, .066, .060, false, s + 5), this.smat); fs.frustumCulled = us.frustumCulled = false; f.add(fs); u.add(us); this.group.add(u, f, h, m); const a = { s, u, f, h, fb, tb, m, cur: null }; this.pose(a, 'open', 1); return a;
    });
  }
  // Rapproche la main de la pose voulue ; k = 1 : immédiat. `mixTo` et `t` mélangent deux poses.
  pose(a, name, k = 1, mixTo, t = 0) {
    const A = POSES[name], B = mixTo && POSES[mixTo], w = [...A.f.flat(), ...A.t], v = B ? [...B.f.flat(), ...B.t] : w; a.cur ||= w.slice(); for (let i = 0; i < w.length; i++) a.cur[i] += (w[i] + (v[i] - w[i]) * t - a.cur[i]) * k; const c = a.cur, s = a.s;
    for (let i = 0; i < 4; i++) { const b = a.fb, j = i * 3, o = i * 4; b[j].quaternion.setFromAxisAngle(X, c[o + 3]).multiply(q.setFromAxisAngle(Y, c[o] * s)); b[j + 1].quaternion.setFromAxisAngle(Y, c[o + 1] * s); b[j + 2].quaternion.setFromAxisAngle(Y, c[o + 2] * s); }
    const ax = TA.clone(); ax.y *= s; ax.z *= s; const [b0, b1, b2] = a.tb; b0.quaternion.setFromAxisAngle(X, -c[16]).multiply(q.setFromAxisAngle(Y, c[17] * s)).multiply(q.setFromAxisAngle(Zx, c[18] * s)); b1.quaternion.setFromAxisAngle(ax, c[19]); b2.quaternion.setFromAxisAngle(ax, c[20]);
  }
  dress(L) { const h = OUTFITS[L.out]?.haut, m = this.smat; if (typeof h === 'string') { m.map = null; m.color.set(h).multiplyScalar(.62); } else { m.map = camo(h ?? L.camo); m.color.set('#646464'); } m.needsUpdate = true; }      // manches de la tenue portée
  show(a, on) { for (const o of [a.u, a.f, a.m]) o.visible = on; }
}
