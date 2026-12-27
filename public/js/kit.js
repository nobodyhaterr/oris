// Objets du Battle Royale modelés en code : une géométrie, une couleur par sommet, un rendu léger commun.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), P = Math.PI;

export class Kit {
  constructor() { this.l = []; }
  add(color, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, glow = 0) {
    g = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), Array.isArray(s) ? S.set(...s) : S.set(s, s, s)));
    const n = g.attributes.position.count, c = new THREE.Color(color), C = new Float32Array(n * 3), G = new Float32Array(n).fill(glow); for (let i = 0; i < n; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('glow', new THREE.BufferAttribute(G, 1)); this.l.push(g); return this;
  }
  box(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, glow = 0) { return this.add(c, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz, 1, glow); }
  // axe : 'y' (vertical), 'x' ou 'z'
  cyl(c, x, y, z, r, h, axe = 'y', r2 = r, n = 14, glow = 0, open = false) { return this.add(c, new THREE.CylinderGeometry(r, r2, h, n, 1, open), x, y, z, axe === 'z' ? P / 2 : 0, 0, axe === 'x' ? P / 2 : 0, 1, glow); }
  ball(c, x, y, z, r, s = 1, glow = 0, n = 14) { return this.add(c, new THREE.SphereGeometry(r, n, Math.max(6, n * .7 | 0)), x, y, z, 0, 0, 0, s, glow); }
  ring(c, x, y, z, R, r, rx = P / 2, glow = 0, n = 28, ry = 0) { return this.add(c, new THREE.TorusGeometry(R, r, 7, n), x, y, z, rx, ry, 0, 1, glow); }
  // Tube entre deux points.
  rod(c, a, b, r, r2 = r, glow = 0, n = 7) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), g = new THREE.CylinderGeometry(r2, r, L, n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return this.add(c, g, ...A.add(B).multiplyScalar(.5).toArray(), 0, 0, 0, 1, glow); }
  // Profil (z, y) extrudé en largeur.
  prof(c, pts, w, x = 0, y = 0, z = 0, bevel = .03, glow = 0) { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), b = Math.min(bevel, w * .3), g = new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -(w / 2 - b)); g.rotateY(-P / 2); return this.add(c, g, x, y, z, 0, 0, 0, 1, glow); }
  build() { const g = mergeGeometries(this.l); this.l = []; return g; }
}

// Matière commune : ambiance et soleil lus dans les sondes de la map, brume, reflets simples. `inst` : une lumière et une rotation par exemplaire.
export function kitMat(world, { inst = false, gloss = .3, side = THREE.FrontSide } = {}) {
  const s = world.sky, f = world.scene.fog, u = { uSun: { value: new THREE.Color(s.sunCol).multiplyScalar(s.sunPow / P) }, uDir: { value: world.sunDir }, uGloss: { value: gloss }, uTime: world.U.uTime, uL: { value: new THREE.Vector4(s.open * .8, s.open * .85, s.open * .95, 1) }, uTint: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: 0 }, fogColor: { value: f.color }, fogDensity: { value: f.density }, fogNear: { value: 1 }, fogFar: { value: 2 } };
  return new THREE.ShaderMaterial({
    uniforms: u, fog: true, side, defines: inst ? { INST: 1 } : {},
    vertexShader: `attribute vec3 color; attribute float glow; varying vec3 vC, vN, vW; varying vec4 vL; varying float vG; uniform float uTime;
      #include <fog_pars_vertex>
      #ifdef INST
      attribute vec4 iL; attribute vec4 iP;
      #else
      uniform vec4 uL;
      #endif
      void main() { vec3 p = position, n = normal; vC = color; vG = glow;
      #ifdef INST
        if (iP.y != 0.) { float a = iP.x + uTime * iP.y, c = cos(a), s = sin(a); mat2 R = mat2(c, -s, s, c); p.xz = R * p.xz; n.xz = R * n.xz; p.y += sin(uTime * 1.7 + iP.x) * .04 / max(.2, iP.z); }
        vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); vN = mat3(modelMatrix) * mat3(instanceMatrix) * n; vL = iL;
      #else
        vec4 w = modelMatrix * vec4(p, 1.); vN = mat3(modelMatrix) * n; vL = uL;
      #endif
        vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vC, vN, vW; varying vec4 vL; varying float vG; uniform vec3 uSun, uDir, uTint; uniform float uGloss, uFlash;
      #include <common>
      #include <fog_pars_fragment>
      void main() { vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 v = normalize(cameraPosition - vW); float d = max(0., dot(N, uDir)), up = N.y * .5 + .5; vec3 b = vC * uTint;
        vec3 c = b * (vL.rgb * mix(.5, 1.1, up) + uSun * vL.a * d); float h = max(0., dot(N, normalize(v + uDir))), fr = pow(1. - max(0., dot(N, v)), 4.);
        c += uGloss * (uSun * vL.a * pow(h, 48.) * .5 + vL.rgb * fr * .7); c += vC * vG * 4. + vec3(uFlash); gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ---- modèles ---------------------------------------------------------------
const BONE = '#e9e2d2', RED = '#c43324', INK = '#17191c', STEEL = '#7c8388', GLASS = '#22323d', LAMP = '#ffd88a', BLUE = '#59c9ff';

// Autocar volant ORIS : caisse d'os et bande rouge, quatre turbines carénées. L'avant regarde vers -z.
export function busGeometry() {
  const k = new Kit(); k.prof(BONE, [[-5.1, -.9], [-5.35, .1], [-5.2, 1.0], [-4.7, 1.75], [4.9, 1.8], [5.2, 1.5], [5.25, -.9], [4.8, -1.15], [-4.7, -1.15]], 2.5, 0, 0, 0, .16);
  k.box(RED, 0, -.28, 0, 2.54, .42, 10.3).box(RED, 0, 1.5, .2, 2.53, .1, 9.4).box(INK, 0, -1.18, 0, 2.2, .16, 9);
  for (let i = 0; i < 7; i++) k.box(GLASS, 0, .72, -3.6 + i * 1.28, 2.55, .95, 1.06); k.box(GLASS, 0, .82, -5.02, 2.1, 1.25, .5, .28); k.box(GLASS, 0, .8, 5.2, 1.9, .9, .12);
  for (const s of [-1, 1]) { k.ball(LAMP, s * .86, -.45, -5.22, .2, [1, 1, .5], 1.4).box('#ff3b2e', s * .95, -.1, 5.27, .26, .4, .05, 0, 0, 0, 1.1).box(STEEL, s * .8, 1.92, 0, .06, .16, 7.6); for (let i = 0; i < 4; i++) k.box(STEEL, 0, 1.95, -3.3 + i * 2.2, 1.7, .05, .06); k.box('#8a5a34', s * .3, 2.14, -1.3 + s * 1.4, .9, .42, 1.2).box('#4a5b3a', s * .25, 2.1, 1.6 + s * .5, 1.0, .34, .9); }
  k.box(INK, 0, -.62, -5.2, 2.2, .22, .3).box(STEEL, 0, -.9, 5.2, 2.2, .18, .3);
  for (const x of [-1, 1]) for (const z of [-3.3, 3.3]) { const X = x * 2.75, Y = .95; k.rod(STEEL, [x * 1.1, .5, z - .5], [X, Y - .1, z], .11).rod(STEEL, [x * 1.1, .5, z + .5], [X, Y - .1, z], .11); k.add(BONE, new THREE.CylinderGeometry(1.28, 1.18, .62, 28, 1, true), X, Y, z).add(INK, new THREE.CylinderGeometry(1.2, 1.12, .6, 28, 1, true).scale(-1, 1, 1), X, Y, z).ring(RED, X, Y + .31, z, 1.25, .06).ring(STEEL, X, Y - .31, z, 1.16, .05).cyl(STEEL, X, Y - .02, z, .2, .5).ball(RED, X, Y + .25, z, .2, [1, .7, 1]); for (let i = 0; i < 3; i++) k.box(STEEL, X, Y - .24, z, 2.3, .05, .08, 0, i * P / 3); }
  return k.build();
}
export function rotorGeometry() { const k = new Kit(); for (let i = 0; i < 5; i++) { const a = i / 5 * P * 2; k.add('#2b2f33', new THREE.BoxGeometry(.95, .025, .24), Math.cos(a) * .62, 0, -Math.sin(a) * .62, .35, a, 0); } return k.build(); }

// Voile rectangulaire à caissons : bandes os et rouge, suspentes jusqu'aux épaules.
export function chuteGeometry() {
  const k = new Kit(), n = 9, W = 5.6, R = 4.1, C = 2.3, at = (u, v, t) => { const a = (u - .5) * W / R; return [Math.sin(a) * (R + t), Math.cos(a) * (R + t) - R + 5.1 - v * v * .18, (v - .42) * C]; }, top = v => .34 * Math.sqrt(Math.max(0, v)) * (1.15 - v) * 1.9;
  for (let i = 0; i < n; i++) { const pos = [], c = i % 2 ? RED : i === 4 ? INK : BONE, q = (a, b, d, e) => pos.push(...a, ...b, ...d, ...a, ...d, ...e); for (let j = 0; j < 8; j++) { const v0 = j / 8, v1 = (j + 1) / 8; for (let s = 0; s < 4; s++) { const f = x => Math.sin(x * P) * .09, u0 = (i + s / 4) / n, u1 = (i + (s + 1) / 4) / n, b0 = f(s / 4), b1 = f((s + 1) / 4); q(at(u0, v0, top(v0) + b0), at(u0, v1, top(v1) + b0), at(u1, v1, top(v1) + b1), at(u1, v0, top(v0) + b1)); q(at(u0, v0, -b0 * .5), at(u1, v0, -b1 * .5), at(u1, v1, -b1 * .5), at(u0, v1, -b0 * .5)); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); k.add(c, g); }
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) for (const v of [.05, .5, .92]) k.rod('#d9d4c6', [s * .2, 1.52, .02 + (v - .5) * .12], at(.5 + s * (.06 + i * .11), v, 0), .006, .006, 0, 3);
  return k.build();
}

// Coffres : [socle, couvercle]. 1 : coffre de terrain, 2 : caisse de munitions, 3 : coffre rare.
export function chestGeometry(kind) {
  const a = new Kit(), b = new Kit();
  if (kind === 2) { a.box('#4b5636', 0, .2, 0, .82, .4, .5).box('#39422a', 0, .03, 0, .86, .06, .54).box('#d9ac2e', 0, .24, .252, .4, .08, .004).box('#d9ac2e', 0, .24, -.252, .4, .08, .004); for (const s of [-1, 1]) a.box('#2c3320', s * .3, .2, 0, .05, .42, .52).box(INK, s * .43, .26, 0, .03, .05, .2); b.box('#566240', 0, .035, .25, .84, .07, .52).box('#2c3320', -.3, .04, .25, .05, .08, .53).box('#2c3320', .3, .04, .25, .05, .08, .53); return [a.build(), b.build()]; }
  const [m, t, g] = kind === 3 ? ['#1c2127', '#3a444d', BLUE] : ['#7a4b26', '#c9a35a', '#ffc95e'];
  a.box(m, 0, .24, 0, .96, .42, .58).box(t, 0, .05, 0, 1.0, .08, .62).box(t, 0, .42, 0, 1.0, .07, .62).box('#120c08', 0, .458, 0, .88, .012, .5).box(g, 0, .466, 0, .74, .008, .36, 0, 0, 0, .22); for (const s of [-1, 1]) a.box(t, s * .36, .24, 0, .08, .4, .61).box(INK, s * .49, .28, 0, .03, .07, .24); a.box(t, 0, .4, .305, .16, .16, .03).box(g, 0, .4, .322, .05, .07, .012, 0, 0, 0, 1);
  // couvercle bombé, charnière à l'arrière (z = 0)
  const c = new THREE.CylinderGeometry(.29, .29, .96, 14, 1, false, 0, P); c.rotateZ(P / 2); c.scale(1, .72, 1); b.add(m, c, 0, .02, .29); for (const s of [-1, 0, 1]) { const q = new THREE.CylinderGeometry(.302, .302, .09, 14, 1, false, 0, P); q.rotateZ(P / 2); q.scale(1, .74, 1); b.add(t, q, s * .36, .02, .29); } b.box(t, 0, .03, .29, 1.0, .05, .62);
  return [a.build(), b.build()];
}
