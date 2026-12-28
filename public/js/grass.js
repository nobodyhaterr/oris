// Herbe en touffes autour du joueur : brins texturés, éclairés comme le sol, agités par le vent, fondus au loin.
// Placement fixe dans le monde (une touffe par case, tirée au hasard selon la case) : rien ne saute quand on avance.
// Pas d'herbe sur le sable, les routes, les dallages, les pentes de roche, dans l'eau ni sous les bâtiments.
import * as THREE from 'three';
import { QUALITY } from './quality.js';

const level = opt => Object.keys(QUALITY).find(k => QUALITY[k] === opt);

const LEVELS = { medium: [20, .62], high: [30, .52], ultra: [40, .46] };     // rayon (m), écart entre touffes (m)
const STEP = 3.5;                                                             // on replace les touffes tous les 3,5 m parcourus

const hash = (i, j, k) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// Une touffe : trois plans croisés, normales vers le ciel pour prendre la même lumière que le sol.
function tuft() {
  const P = [], U = [], N = [], I = []; const w = .78, h = .42;
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI / 3 + .3, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, o = P.length / 3;
    P.push(-c, 0, -s, c, 0, s, c * .9, h, s * .9, -c * .9, h, -s * .9); U.push(0, 0, 1, 0, 1, 1, 0, 1); for (let q = 0; q < 4; q++) N.push(0, 1, 0);
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

export class Grass {
  static wanted(world) { return !!world.renderer && !!world.map.relief && !world.opt.cheap && !!LEVELS[level(world.opt)]; }

  constructor(world) {
    this.w = world; this.lv = level(world.opt); const [R, sp] = LEVELS[this.lv]; this.R = R; this.sp = sp; const side = Math.ceil(R * 2 / sp) + 1; this.max = Math.ceil(side * side * .8);
    this.cx = this.cz = 1e9; this.prep();
    const g = this.geo = tuft(), N = this.max;
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); this.bake = new THREE.InstancedBufferAttribute(new Uint8Array(N * 4), 4, true); this.lm = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
    g.setAttribute('color', this.col); g.setAttribute('bake', this.bake); g.setAttribute('lm', this.lm);
    const m = this.mat = world.material('blade'); m.roughness = 1; m.envMapIntensity = .35; const f = m.onBeforeCompile, U = this.fade = { value: R };
    m.onBeforeCompile = (sh, r) => { f(sh, r); sh.uniforms.uGR = U; sh.vertexShader = 'uniform float uGR;\n' + sh.vertexShader.replace('#include <project_vertex>', '{ vec4 gO = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); float gD = distance( gO.xz, cameraPosition.xz ); transformed *= smoothstep( uGR, uGR * .62, gD ); }\n#include <project_vertex>'); };
    m.customProgramCacheKey = () => 'herbe' + this.lv;
    const o = this.mesh = new THREE.InstancedMesh(g, m, N); o.name = '~herbe'; o.count = 0; o.frustumCulled = false; o.castShadow = false; o.receiveShadow = true; o.renderOrder = 2; world.scene.add(o);
    world.disposables.push(g, m);
  }

  // Ce qui ne bouge pas : sol bâti (1 m par case), routes et dallages, lumière du relief.
  prep() {
    const W = this.w, map = W.map, R = W.physics.relief, n = this.bn = Math.ceil(map.hx * 2), m = this.bm = Math.ceil(map.hz * 2), B = this.built = new Uint8Array(n * m);
    for (const [x, y, z, w, h, d, r] of map.boxes) {
      const g = R.h(x, z); if (y > g + .45 || y + h < g - .3 || w * d < .3) continue;
      const c = Math.cos(r), s = Math.sin(r), hw = w / 2 + .3, hd = d / 2 + .3, e = Math.abs(c) * hw + Math.abs(s) * hd, f = Math.abs(s) * hw + Math.abs(c) * hd;
      for (let j = Math.max(0, Math.floor(z - f + map.hz)); j <= Math.min(m - 1, Math.floor(z + f + map.hz)); j++) for (let i = Math.max(0, Math.floor(x - e + map.hx)); i <= Math.min(n - 1, Math.floor(x + e + map.hx)); i++) {
        const dx = i + .5 - map.hx - x, dz = j + .5 - map.hz - z, lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) B[j * n + i] = 1;
      }
    }
    for (const [x, , z] of map.loot || []) for (let j = Math.floor(z + map.hz) - 1; j <= Math.floor(z + map.hz) + 1; j++) for (let i = Math.floor(x + map.hx) - 1; i <= Math.floor(x + map.hx) + 1; i++) if (i >= 0 && j >= 0 && i < n && j < m) B[j * n + i] = 1;   // le butin reste visible
    this.mk = W.ground?.mask?.image; this.gi = W.groundGI || null; this.dark = Math.round(Math.sqrt(W.sky.open * .7) * 255);
  }

  ok(x, z, y) {
    const W = this.w, map = W.map, R = W.physics.relief;
    if (y < map.water + .25 || y < .45) return false;
    const i = Math.floor(x + map.hx), j = Math.floor(z + map.hz); if (i < 0 || j < 0 || i >= this.bn || j >= this.bm || this.built[j * this.bn + i]) return false;
    const gi = Math.round((x + R.hx) / R.s), gj = Math.round((z + R.hz) / R.s), sand = map.relief.z.charCodeAt((gj * R.n + gi) * 3) - 48; if (!(sand < 3)) return false;
    const dx = (R.h(x + 1, z) - R.h(x - 1, z)) / 2, dz = (R.h(x, z + 1) - R.h(x, z - 1)) / 2; if (1 - 1 / Math.hypot(dx, 1, dz) > .12) return false;
    const M = this.mk; if (M) { const k = M.width / (map.hx * 2), u = Math.floor(x * k + M.width / 2), v = Math.floor(z * k + M.height / 2), o = (v * M.width + u) * 4, D = M.data; if (D[o] > 118 || D[o + 1] > 110 || D[o + 3] > 120) return false; }
    return true;
  }

  // Lumière indirecte précalculée du sol à cet endroit (comme les sommets du relief).
  light(x, z, out, q) {
    const R = this.w.physics.relief, G = this.gi; if (!G) { out[q] = out[q + 1] = out[q + 2] = this.dark; out[q + 3] = 255; return; }
    const fx = Math.min(R.n - 1.001, Math.max(0, (x + R.hx) / R.s)), fz = Math.min(R.m - 1.001, Math.max(0, (z + R.hz) / R.s)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = (j * R.n + i) * 4, r = R.n * 4;
    for (let c = 0; c < 4; c++) out[q + c] = (G[k + c] * (1 - u) + G[k + 4 + c] * u) * (1 - v) + (G[k + r + c] * (1 - u) + G[k + r + 4 + c] * u) * v;
  }

  update(cam) {
    const p = cam.position, R = this.w.physics.relief; if (!R) return;
    const high = p.y - R.h(p.x, p.z) > 45; if (high) { this.mesh.count = 0; this.cx = 1e9; return; }
    const cx = Math.round(p.x / STEP) * STEP, cz = Math.round(p.z / STEP) * STEP; if (cx === this.cx && cz === this.cz) return; this.cx = cx; this.cz = cz;
    const sp = this.sp, r = this.R + STEP, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), T = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), mesh = this.mesh, col = this.col.array, bk = this.bake.array, lm = this.lm.array;
    const i0 = Math.floor((cx - r) / sp), i1 = Math.ceil((cx + r) / sp), j0 = Math.floor((cz - r) / sp), j1 = Math.ceil((cz + r) / sp); let n = 0;
    for (let j = j0; j <= j1 && n < this.max; j++) for (let i = i0; i <= i1 && n < this.max; i++) {
      const a = hash(i, j, 1), x = (i + hash(i, j, 2)) * sp, z = (j + hash(i, j, 3)) * sp; if ((x - cx) ** 2 + (z - cz) ** 2 > r * r) continue;
      const patch = Math.sin(x * .11 + Math.sin(z * .07) * 2.1) * Math.cos(z * .09 - x * .03) * .5 + .5; if (a > .74 + patch * .26) continue;     // clairières et touffes plus serrées
      const y = R.h(x, z); if (!this.ok(x, z, y)) continue;
      const s = .7 + hash(i, j, 4) * .55 + patch * .35; T.set(x, y - .03, z); Q.setFromAxisAngle(Y, hash(i, j, 5) * 6.283); S.set(s, s * (.8 + hash(i, j, 6) * .5), s); mesh.setMatrixAt(n, M.compose(T, Q, S));
      const d = hash(i, j, 7), dry = Math.max(0, patch - .55) * 1.4; col[n * 3] = .66 + d * .16 + dry * .22; col[n * 3 + 1] = .74 + d * .12 + dry * .06; col[n * 3 + 2] = .50 + d * .06 - dry * .08;
      this.light(x, z, bk, n * 4); lm[n * 2] = lm[n * 2 + 1] = 0; n++;
    }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true; this.col.needsUpdate = this.bake.needsUpdate = this.lm.needsUpdate = true;
    this.col.addUpdateRange(0, n * 3); this.bake.addUpdateRange(0, n * 4); this.lm.addUpdateRange(0, n * 2);
  }

  dispose() { const W = this.w; W.scene.remove(this.mesh); this.mesh.dispose(); for (const d of [this.geo, this.mat]) { d.dispose(); const i = W.disposables.indexOf(d); if (i >= 0) W.disposables.splice(i, 1); } }
}
