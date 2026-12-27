// Soldats : corps à peau continue (SkinnedMesh), équipement au choix, animation par cinématique inverse.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { camo, CAMOS } from './textures.js';
import { lit, probe as light } from './light.js';
import { buildGun, gunMaterials, gunMono } from './guns.js';
import { weldGeometry } from './quality.js';
import { dancePose, AT } from './dances.js';

const P = Math.PI, Q = P / 2, V3 = THREE.Vector3;
export const LOOK = {
  camo: CAMOS.map(c => c[0]),
  skin: ['#f0c8a8', '#dba982', '#c08a60', '#95613f', '#6b432b', '#472c1e'],
  head: ['Casque', 'Casque et vision nocturne', 'Casquette', 'Béret', 'Chapeau de brousse', 'Tête nue'],
  face: ['Cagoule', 'Lunettes balistiques', 'Masque à gaz', 'Foulard', 'Visage nu', 'Barbe'],
  vest: ['Gilet lourd', 'Gilet léger', 'Harnais'],
  gear: [['Sable', '#a58f68'], ['Olive', '#565c3d'], ['Noir', '#232527'], ['Gris', '#6d7275'], ['Coyote', '#7d5f3d']],
  pack: ['Sans sac', 'Sac à dos'],
};
export const DEFAULT_LOOK = { camo: 5, skin: 1, head: 0, face: 1, vest: 0, gear: 4, pack: 0 };

// nom, parent, position au repos
const BONES = [
  ['hips', -1, 0, .95, 0], ['spine', 0, 0, 1.08, 0], ['chest', 1, 0, 1.25, 0], ['neck', 2, 0, 1.49, 0], ['head', 3, 0, 1.57, -.01],
  ['uaR', 2, .195, 1.42, 0], ['faR', 5, .195, 1.14, 0], ['haR', 6, .195, .88, 0], ['uaL', 2, -.195, 1.42, 0], ['faL', 8, -.195, 1.14, 0], ['haL', 9, -.195, .88, 0],
  ['thR', 0, .1, .92, 0], ['shR', 11, .1, .49, 0], ['foR', 12, .1, .08, 0], ['thL', 0, -.1, .92, 0], ['shL', 14, -.1, .49, 0], ['foL', 15, -.1, .08, 0],
];
const B = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

// q : 0 = menu, 1 = de près, 2 = à mi-distance, 3 = au loin.
const less = (n, q, lo) => Math.max(lo, Math.round(n * [1, .75, .5, .34][q]));
class Skin {
  constructor(q = 0) { this.q = q; this.g = [this.empty(), this.empty()]; }           // 0 : tissu camouflé, 1 : équipement et peau
  empty() { return { p: [], n: [], u: [], c: [], si: [], sw: [] }; }
  // Pièce rigide attachée à un os.
  add(g, bone, m, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const q = g.index ? g.toNonIndexed() : g.clone(), t = this.g[m], c = new THREE.Color(color);
    q.applyMatrix4(new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz)));
    const a = q.attributes.position, n = q.attributes.normal;
    for (let i = 0; i < a.count; i++) {
      t.p.push(a.getX(i), a.getY(i), a.getZ(i)); t.n.push(n.getX(i), n.getY(i), n.getZ(i)); t.c.push(c.r, c.g, c.b); t.si.push(bone, 0, 0, 0); t.sw.push(1, 0, 0, 0);
      t.u.push(a.getX(i) * 2.4 + a.getZ(i) * 2.4, a.getY(i) * 2.4);
    }
  }
  rbox(bone, m, color, x, y, z, w, h, d, r = .012, rx = 0, ry = 0, rz = 0) { const q = this.q; if (q > 1) { if (w * h * d < (q > 2 ? 1.6e-4 : 1.2e-5)) return; return this.add(new THREE.BoxGeometry(w, h, d), bone, m, color, x, y, z, rx, ry, rz); } this.add(new RoundedBoxGeometry(w, h, d, q ? 1 : 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), bone, m, color, x, y, z, rx, ry, rz); }
  ball(bone, m, color, x, y, z, r, sx = 1, sy = 1, sz = 1, a = 16, b = 12) { if (this.q > 1 && r < .03) return; this.add(new THREE.SphereGeometry(r, less(a, this.q, 5), less(b, this.q, 4)), bone, m, color, x, y, z, 0, 0, 0, sx, sy, sz); }
  cyl(bone, m, color, x, y, z, r0, r1, h, rx = 0, ry = 0, rz = 0, n = 14) { if (this.q > 2 && Math.max(r0, r1) < .025) return; this.add(new THREE.CylinderGeometry(r1, r0, h, less(n, this.q, 5)), bone, m, color, x, y, z, rx, ry, rz); }
  // Tube aux anneaux pondérés entre deux os : la peau se plie sans cassure.
  tube(rings, m, color, seg = 16, pow = 1) {
    seg = less(seg, this.q, 5);
    const t = this.g[m], c = new THREE.Color(color), pts = [];
    for (const r of rings) { const row = []; for (let i = 0; i <= seg; i++) { const a = i / seg * P * 2, ca = Math.cos(a), sa = Math.sin(a), f = pow === 1 ? 1 : Math.pow(Math.pow(Math.abs(ca), pow) + Math.pow(Math.abs(sa), pow), -1 / pow); row.push([r.x + ca * f * r.rx, r.y, r.z + sa * f * r.rz, ca, sa]); } pts.push(row); }
    const put = (j, i) => {
      const q = pts[j][i], r = rings[j], a = pts[Math.max(0, j - 1)][i], b = pts[Math.min(pts.length - 1, j + 1)][i];
      const dr = Math.hypot(b[0] - rings[Math.min(pts.length - 1, j + 1)].x, b[2] - rings[Math.min(pts.length - 1, j + 1)].z) - Math.hypot(a[0] - rings[Math.max(0, j - 1)].x, a[2] - rings[Math.max(0, j - 1)].z), dy = b[1] - a[1] || 1e-3;
      const n = new V3(q[3], -dr / dy, q[4]).normalize(); t.p.push(q[0], q[1], q[2]); t.n.push(n.x, n.y, n.z); t.c.push(c.r, c.g, c.b); t.u.push(i / seg * (r.rx * 14), r.y * 2.4); t.si.push(r.b[0], r.b[1] ?? 0, 0, 0); t.sw.push(r.w ?? 1, 1 - (r.w ?? 1), 0, 0);
    };
    for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < seg; i++) { const up = pts[j + 1][0][1] > pts[j][0][1]; for (const [a, b] of up ? [[j, i], [j + 1, i], [j, i + 1], [j, i + 1], [j + 1, i], [j + 1, i + 1]] : [[j, i], [j, i + 1], [j + 1, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]]) put(a, b); }
  }
  build() {
    // un seul objet : `cl` vaut 1 sur le tissu camouflé, 0 sur l'équipement et la peau
    const [A, B] = this.g, na = A.p.length / 3, nb = B.p.length / 3, n = na + nb, both = k => { const f = new Float32Array(A[k].length + B[k].length); f.set(A[k]); f.set(B[k], A[k].length); return f; };
    const g = weldGeometry([['position', both('p'), 3, 8192], ['normal', both('n'), 3, 128], ['uv', both('u'), 2, 512], ['color', both('c'), 3, 256], ['si', both('si'), 4, 0], ['skinWeight', both('sw'), 4, 256], ['cl', new Float32Array(n).fill(1, 0, na), 1, 0]], n);
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(g.attributes.si.array), 4)); g.deleteAttribute('si'); return g;
  }
}

// Main gantée refermée sur un cylindre vertical (axe y, rayon ~18 mm) placé à l'origine ; poignet vers +z.
export function handGeometry(put, side, glove, tips, q = 0) {
  const s = side;
  put(new RoundedBoxGeometry(.034, .086, .062, q ? 1 : 3, .014), glove, s * .031, -.004, .012, 0, s * .32, 0);
  put(new THREE.SphereGeometry(.03, 12, 10), glove, s * .03, -.006, .045, 0, 0, 0, .8, 1.15, .9);
  for (let i = 0; i < 4; i++) {
    const y = .029 - i * .0205, R = [.03, .032, .0315, .029][i], r = [.0098, .0102, .0098, .0088][i];
    const g = new THREE.TorusGeometry(R, r, q ? 5 : 8, q ? 7 : 14, 3.5); g.rotateX(Q); if (s < 0) g.scale(-1, 1, 1);
    const f = s < 0 ? flip(g) : g; put(f, glove, 0, y, 0, 0, s * .55, 0);
    put(q ? new THREE.BoxGeometry(.012, .017, .022) : new RoundedBoxGeometry(.012, .017, .022, 2, .005), tips, s * .038, y, -.012, 0, s * .5, 0);
  }
  const t = new THREE.CapsuleGeometry(.0112, .036, 4, 8); put(t, glove, s * .004, .046, .026, 1.25, s * .5, s * .75); put(new THREE.CapsuleGeometry(.0104, .022, 4, 8), glove, s * -.021, .043, .001, 1.45, s * .1, s * .15);
}
function flip(g) { const n = g.index ? g.toNonIndexed() : g, a = n.attributes; for (const k of ['position', 'normal', 'uv']) { const q = a[k], z = q.itemSize; for (let i = 0; i < q.count; i += 3) for (let j = 0; j < z; j++) { const t = q.array[(i + 1) * z + j]; q.array[(i + 1) * z + j] = q.array[(i + 2) * z + j]; q.array[(i + 2) * z + j] = t; } } return n; }

function outfit(L, lod) {
  const k = new Skin(lod), sg = (a, b) => [less(a, lod, 6), less(b, lod, 5)], skin = LOOK.skin[L.skin % 6], gear = LOOK.gear[L.gear % 5][1], w = '#ffffff', dark = '#1b1c1e';
  const shade = (h, f) => new THREE.Color(h).multiplyScalar(f), gd = shade(gear, .72), lite = shade(gear, 1.25);
  const R = (x, y, z, rx, rz, b, w) => ({ x, y, z, rx, rz, b, w });
  // torse, bassin
  k.tube([R(0, .84, 0, .13, .1, [B.hips]), R(0, .89, 0, .165, .118, [B.hips]), R(0, .96, 0, .168, .12, [B.hips]), R(0, 1.05, 0, .152, .108, [B.hips, B.spine], .4), R(0, 1.15, 0, .16, .115, [B.spine]), R(0, 1.24, -.003, .176, .124, [B.spine, B.chest], .4), R(0, 1.33, -.004, .186, .126, [B.chest]), R(0, 1.41, 0, .186, .115, [B.chest]), R(0, 1.46, 0, .145, .092, [B.chest]), R(0, 1.49, 0, .085, .074, [B.chest, B.neck], .6), R(0, 1.505, 0, .074, .07, [B.neck])], 0, w, 22, 2.4);
  // bras
  for (const s of [1, -1]) {
    const u = s > 0 ? B.uaR : B.uaL, f = u + 1, h = u + 2, x = s * .195;
    k.tube([R(x - s * .045, 1.462, 0, .03, .05, [B.chest]), R(x - s * .016, 1.452, 0, .06, .062, [u, B.chest], .55), R(x, 1.41, 0, .064, .066, [u]), R(x, 1.33, 0, .059, .061, [u]), R(x, 1.22, 0, .052, .054, [u]), R(x, 1.165, 0, .05, .053, [u, f], .7), R(x, 1.14, 0, .049, .053, [u, f], .5), R(x, 1.11, 0, .048, .05, [u, f], .25), R(x, 1.04, 0, .046, .047, [f]), R(x, .95, 0, .038, .038, [f]), R(x, .915, 0, .036, .036, [f])].reverse(), 0, w, 14);
    k.cyl(f, 1, dark, x, .905, 0, .033, .037, .035);
    k.rbox(f, 1, gd, x, 1.135, .036, .088, .09, .05, .02);                        // coudière
    k.rbox(u, 0, w, x + s * .056, 1.33, 0, .02, .1, .075, .008); k.rbox(u, 1, lite, x + s * .068, 1.335, 0, .004, .045, .05, .002);
    const T = new THREE.Matrix4().makeRotationX(-Q).setPosition(x, .815, 0), glove = shade(gear, .55), put = (g, c, px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const q = g.clone(); q.applyMatrix4(new THREE.Matrix4().compose(new V3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz))); q.applyMatrix4(T); k.add(q, h, 1, c); };
    if (lod > 1) k.rbox(h, 1, glove, x + s * .03, .8, -.01, .05, .095, .075); else handGeometry(put, s, glove, dark, lod);
  }
  // jambes, genouillères, bottes
  for (const s of [1, -1]) {
    const t = s > 0 ? B.thR : B.thL, h = t + 1, f = t + 2, x = s * .1;
    k.tube([R(x * .92, .95, 0, .088, .108, [B.hips, t], .7), R(x, .88, 0, .094, .106, [t, B.hips], .7), R(x, .76, 0, .088, .097, [t]), R(x, .62, 0, .077, .084, [t]), R(x, .535, 0, .069, .075, [t, h], .75), R(x, .49, 0, .067, .073, [t, h], .5), R(x, .445, 0, .066, .072, [t, h], .25), R(x, .36, .008, .068, .074, [h]), R(x, .26, .008, .062, .066, [h]), R(x, .2, .004, .064, .066, [h])].reverse(), 0, w, 16);
    k.tube([R(x, .06, .012, .044, .056, [f]), R(x, .1, .008, .047, .056, [f, h], .7), R(x, .16, .006, .053, .06, [h]), R(x, .235, .006, .057, .063, [h])], 1, '#2f2a24', 14);
    k.rbox(f, 1, '#2f2a24', x, .055, -.055, .094, .085, .24, .036); k.rbox(f, 1, '#141414', x, .014, -.052, .1, .028, .262, .012); k.rbox(f, 1, '#3c352d', x, .1, -.02, .062, .03, .09, .012, .35);
    k.rbox(h, 1, gd, x, .49, -.062, .108, .13, .04, .02, .08); k.rbox(h, 1, dark, x, .49, .0, .146, .022, .156, .008); k.rbox(t, 0, w, x + s * .092, .72, .004, .03, .15, .12, .012); k.rbox(t, 0, w, x + s * .1, .79, .004, .026, .035, .125, .008);
  }
  // ceinture, étui
  k.tube([R(0, .945, 0, .176, .128, [B.hips]), R(0, .99, 0, .173, .125, [B.hips])], 1, gd, 22, 2.4); k.rbox(B.hips, 1, dark, 0, .967, -.13, .05, .042, .014, .004); k.rbox(B.thR, 1, dark, .205, .82, -.005, .036, .17, .07, .012); k.rbox(B.thR, 1, '#222426', .212, .915, .02, .026, .07, .045, .008, -.2);
  for (const x of [-.13, .12]) k.rbox(B.hips, 1, gear, x, .925, .115, .09, .1, .05, .014); k.rbox(B.hips, 1, gear, -.165, .92, -.03, .045, .1, .09, .014);
  // gilet
  const v = L.vest % 3;
  if (v < 2) {
    const t = v === 0 ? 1 : .72;
    k.rbox(B.chest, 1, gear, 0, 1.27, -.128 - .006 * t, .29, .33, .052 * t, .022); k.rbox(B.chest, 1, gear, 0, 1.28, .126 + .006 * t, .29, .34, .05 * t, .022);
    for (const s of [-1, 1]) { k.rbox(B.chest, 1, gear, s * .118, 1.445, 0, .058, .034, .27, .014); k.rbox(B.spine, 1, gd, s * .176, 1.18, 0, .03, .13, .22, .012); if (v === 0) k.ball(s > 0 ? B.uaR : B.uaL, 1, gear, s * .222, 1.405, 0, .088, .55, 1.02, .92, 16, 12); }
    for (let y = 0; y < 5; y++) k.rbox(B.chest, 1, gd, 0, 1.14 + y * .052, -.156 * (v ? .97 : 1.03), .27, .011, .008, .003);
    for (let i = 0; i < 3; i++) { k.rbox(B.spine, 1, gear, (i - 1) * .088, 1.13, -.178, .078, .135, .042, .01); k.rbox(B.spine, 1, '#26282b', (i - 1) * .088, 1.205, -.178, .056, .035, .026, .005); k.rbox(B.spine, 1, gd, (i - 1) * .088, 1.165, -.2, .022, .07, .006, .002); }
    k.rbox(B.chest, 1, gd, .085, 1.365, -.17, .085, .06, .028, .01); k.rbox(B.chest, 1, dark, -.105, 1.33, -.172, .045, .1, .032, .008); k.cyl(B.chest, 1, dark, -.118, 1.45, -.16, .004, .003, .16);
  } else { for (const s of [-1, 1]) { k.rbox(B.chest, 1, gear, s * .1, 1.32, -.128, .045, .3, .016, .006, 0, 0, s * .1); k.rbox(B.chest, 1, gear, s * .1, 1.32, .125, .045, .3, .016, .006, 0, 0, -s * .1); k.rbox(B.chest, 1, gear, s * .115, 1.462, 0, .045, .016, .24, .006); } k.tube([R(0, 1.09, 0, .172, .127, [B.spine]), R(0, 1.17, 0, .176, .13, [B.spine])], 1, gear, 22, 2.4); for (let i = 0; i < 4; i++) k.rbox(B.spine, 1, gd, (i - 1.5) * .078, 1.13, -.15, .066, .12, .044, .01); }
  if (L.pack % 2) { k.rbox(B.chest, 0, w, 0, 1.24, .235, .29, .4, .16, .05); k.rbox(B.chest, 0, w, 0, 1.16, .33, .21, .19, .06, .025); k.rbox(B.chest, 1, gd, 0, 1.46, .22, .2, .04, .14, .015); for (const s of [-1, 1]) k.rbox(B.chest, 1, gd, s * .075, 1.24, .318, .022, .39, .012, .004); k.cyl(B.chest, 0, w, 0, 1.0, .225, .05, .05, .3, 0, 0, Q); }
  else k.rbox(B.chest, 1, gd, 0, 1.25, .17, .17, .2, .05, .02);
  // tête
  const F = L.face % 6, H = L.head % 6, bala = F === 0, Y = 1.655, face = bala ? shade(gear, .5) : skin;
  k.tube([R(0, 1.47, .002, .062, .064, [B.neck]), R(0, 1.52, .002, .056, .06, [B.neck]), R(0, 1.58, -.004, .056, .062, [B.head])], 1, bala || F === 3 ? shade(gear, .5) : skin, 14);
  { const g = new THREE.SphereGeometry(1, ...sg(26, 20)), a = g.attributes.position; for (let i = 0; i < a.count; i++) { let x = a.getX(i), y = a.getY(i), z = a.getZ(i); const jaw = Math.max(0, -y); x *= .076 * (1 - jaw * .3); const yy = y > 0 ? y * .102 : y * .112; let zz = z * .094 * (1 - jaw * .16); if (z < -.2 && y < .1) zz -= .006 * jaw; if (z < 0) zz *= .96; a.setXYZ(i, x, yy, zz); } g.computeVertexNormals(); k.add(g, B.head, 1, face, 0, Y, -.004); }
  k.add(new THREE.ConeGeometry(.0165, .046, 5), B.head, 1, face, 0, 1.647, -.094, -.42, .3, 0); k.rbox(B.head, 1, face, 0, 1.684, -.082, .098, .016, .022, .007);
  if (bala) k.rbox(B.head, 1, skin, 0, 1.664, -.0855, .096, .032, .012, .006);
  for (const s of [-1, 1]) { k.ball(B.head, 1, skin, s * .078, 1.65, .004, .02, .45, 1.3, .9, 8, 7); k.ball(B.head, 1, '#e9e5dd', s * .03, 1.663, -.0805, .0112, 1.15, .5, .8, 10, 8); k.ball(B.head, 1, '#1d130c', s * .03, 1.663, -.0878, .0052, 1, .95, .6, 8, 6); if (!bala) k.rbox(B.head, 1, '#2f2018', s * .031, 1.683, -.0915, .036, .007, .008, .003, 0, 0, s * -.08); }
  if (!bala && F !== 2 && F !== 3) k.rbox(B.head, 1, shade(skin, .72), 0, 1.604, -.088, .042, .009, .01, .004);
  if (F === 5) { const g = new THREE.SphereGeometry(1, ...sg(20, 14), 0, P * 2, P * .56, P * .4); k.add(g, B.head, 1, '#33241a', 0, 1.652, -.01, 0, 0, 0, .078, .122, .1); k.rbox(B.head, 1, '#33241a', 0, 1.618, -.093, .05, .012, .012, .005); }
  if (F === 1 || F === 0 && H === 5) { k.rbox(B.head, 1, '#15181a', 0, 1.664, -.094, .142, .046, .03, .014); for (const s of [-1, 1]) k.rbox(B.head, 1, '#3f5c66', s * .034, 1.664, -.1085, .056, .034, .006, .008, 0, -s * .16); k.tube([R(0, 1.654, 0, .083, .097, [B.head]), R(0, 1.676, 0, .083, .097, [B.head])], 1, dark, 18); }
  if (F === 2) { k.ball(B.head, 1, '#24272a', 0, 1.64, -.03, .092, .96, 1.12, .98); for (const s of [-1, 1]) { k.cyl(B.head, 1, '#111315', s * .036, 1.666, -.112, .03, .03, .02, Q, 0, s * .2); k.cyl(B.head, 1, '#7b8f8a', s * .036, 1.666, -.123, .024, .024, .006, Q, 0, s * .2); k.cyl(B.head, 1, '#3a4036', s * .056, 1.587, -.108, .032, .032, .05, Q, 0, s * .6); } k.cyl(B.head, 1, '#111315', 0, 1.6, -.128, .02, .024, .03, Q); }
  if (F === 3) { k.tube([R(0, 1.5, -.004, .084, .086, [B.neck]), R(0, 1.545, -.004, .088, .092, [B.neck, B.head], .5), R(0, 1.6, -.008, .078, .098, [B.head]), R(0, 1.645, -.008, .08, .102, [B.head])], 0, w, 18); k.rbox(B.neck, 0, w, 0, 1.485, -.095, .14, .09, .02, .008, .3); }
  const cap = (r, y, sx, sy, sz, m, c, cut = .56) => { const g = new THREE.SphereGeometry(r, ...sg(26, 14), 0, P * 2, 0, P * cut); k.add(g, B.head, m, c, 0, y, .004, 0, 0, 0, sx, sy, sz); };
  if (H < 2) {
    cap(.112, 1.672, .97, 1.04, 1.12, 0, w, .54); k.tube([R(0, 1.655, .004, .1105, .1275, [B.head]), R(0, 1.672, .004, .1105, .1275, [B.head])], 1, gd, 24); for (const s of [-1, 1]) { k.rbox(B.head, 1, dark, s * .109, 1.69, .01, .014, .028, .1, .005); k.rbox(B.head, 1, '#26282b', s * .098, 1.635, .012, .034, .062, .052, .014); k.rbox(B.head, 1, dark, s * .07, 1.6, -.035, .008, .1, .012, .003, .5); }
    k.rbox(B.head, 1, dark, 0, 1.712, -.122, .038, .046, .012, .004, -.25); k.rbox(B.head, 1, lite, 0, 1.768, .05, .05, .004, .07, .002, .35);
    if (H === 1) { k.rbox(B.head, 1, '#1f2224', 0, 1.752, -.148, .03, .03, .06, .006); for (const s of [-1, 1]) { k.cyl(B.head, 1, '#1f2224', s * .032, 1.762, -.185, .019, .017, .08, Q); k.cyl(B.head, 1, '#3f8f62', s * .032, 1.762, -.226, .015, .015, .004, Q); } }
  } else if (H === 2) { cap(.1, 1.678, .96, .92, 1.08, 0, w, .5); k.rbox(B.head, 0, w, 0, 1.69, -.142, .135, .011, .09, .005, .16); for (const s of [-1, 1]) k.rbox(B.head, 1, '#26282b', s * .094, 1.645, .008, .03, .066, .056, .014); k.tube([R(0, 1.728, 0, .1, .108, [B.head]), R(0, 1.74, 0, .098, .106, [B.head])], 1, dark, 20); }
  else if (H === 3) { cap(.104, 1.7, 1.02, .6, 1.1, 1, '#7c2c25', .5); k.ball(B.head, 1, '#7c2c25', .045, 1.72, .01, .085, 1, .42, 1.05); k.tube([R(0, 1.692, .002, .0985, .109, [B.head]), R(0, 1.71, .002, .0985, .109, [B.head])], 1, dark, 22); k.rbox(B.head, 1, '#d8b04a', -.045, 1.722, -.1, .02, .024, .006, .003, 0, .3); }
  else if (H === 4) { cap(.1, 1.69, .98, .86, 1.08, 0, w, .5); k.add(new THREE.CylinderGeometry(.103, .172, .035, 26, 1, true), B.head, 0, w, 0, 1.686, 0); k.add(flip(new THREE.CylinderGeometry(.103, .172, .035, 26, 1, true)), B.head, 0, w, 0, 1.684, 0); k.tube([R(0, 1.7, 0, .1, .11, [B.head]), R(0, 1.722, 0, .098, .108, [B.head])], 1, gd, 20); }
  else if (!bala) { cap(.1, 1.675, .81, .93, 1.0, 1, '#2f2018', .46); }
  return k.build();
}

const outfits = new Map();
const key = L => ['camo', 'skin', 'head', 'face', 'vest', 'gear', 'pack'].map(k => L[k] | 0).join();
const geoFor = (L, q = 0) => { const k = key({ ...L, camo: 0 }) + '|' + q; if (!outfits.has(k)) outfits.set(k, outfit(L, q)); return outfits.get(k); };
// Prépare à l'avance les modèles d'un joueur, pour éviter un à-coup quand il apparaît.
export function prepare(look, lo) { const L = { ...DEFAULT_LOOK, ...look }; for (const q of [1, 2, 3]) geoFor(L, q); camo(L.camo); if (lo) for (const [w, o] of [[lo.p, lo.po], [lo.s, lo.so], ['knife', 'iron']]) for (const q of [1, 2]) gunMono(w, o, w === 'knife' ? 0 : lo.sup, lo.fin, q); }

// Matière unique d'un soldat : le camouflage ne s'applique qu'au tissu.
function suit(probe, cheap) {
  const m = cheap ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .87 }); lit(m, { uProbe: probe, cheap, grain: 'body', scale: 3 }); const base = m.onBeforeCompile;
  m.onBeforeCompile = sh => { base(sh); sh.vertexShader = 'attribute float cl; varying float vCl;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCl = cl;'); sh.fragmentShader = 'varying float vCl;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(1.0), texture2D(map, vMapUv).rgb, vCl);'); };
  m.customProgramCacheKey = () => 'suit' + !!cheap; return m;
}
const gunSkin = (probe, cheap) => lit(cheap ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .45, roughness: .55 }), { uProbe: probe, cheap, grain: 'metal', scale: 5 });

const a1 = new V3(), a2 = new V3(), a3 = new V3(), a4 = new V3(), a5 = new V3(), a6 = new V3(), m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler();
const YAX = new V3(0, 1, 0), XAX = new V3(1, 0, 0);

// Oriente un os (repos : pointe vers -y) de `from` vers `to`, `pole` fixant le côté -z.
function aim(bone, from, to, pole, parentQ) {
  const y = a4.copy(from).sub(to).normalize(), x = a5.crossVectors(y, a3.copy(pole).negate()).normalize(), z = a3.crossVectors(x, y);
  m1.makeBasis(x, y, z); q1.setFromRotationMatrix(m1); bone.wq = (bone.wq || new THREE.Quaternion()).copy(q1); bone.quaternion.copy(q2.copy(parentQ).invert().multiply(q1));
}
// Deux os : épaule → cible, coude tiré vers `pole`.
export function reach(from, to, pole, l1, l2, elbow) {
  const d = a1.copy(to).sub(from), L = Math.min(d.length(), (l1 + l2) * .999); d.normalize();
  const c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), s = Math.sqrt(Math.max(0, 1 - c * c)), p = a2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  elbow.copy(from).addScaledVector(d, l1 * c).addScaledVector(p, l1 * s); return a3.copy(from).addScaledVector(d, L);
}

export class Soldier {
  constructor(look, { low = false, cheap = false } = {}) {
    this.root = new THREE.Group(); this.root.userData.moving = true; this.low = low; this.q = low ? 2 : 0; this.poseAt = new V3(); this.probe = light();
    this.bones = BONES.map(([n]) => { const b = new THREE.Bone(); b.name = n; return b; });
    BONES.forEach(([, p, x, y, z], i) => { const b = this.bones[i]; if (p < 0) { b.position.set(x, y, z); return; } const q = BONES[p]; b.position.set(x - q[2], y - q[3], z - q[4]); this.bones[p].add(b); });
    this.mat = suit(this.probe, cheap); this.gmat = low ? gunSkin(this.probe, cheap) : null;
    this.phase = 0; this.t = Math.random() * 9; this.lean = 0; this.hip = .93; this.spd = 0; this.dead = 0; this.side = 1; this.twist = 0; this.fall = 0; this.kick = 0; this.air = 0; this.sprint = 0; this.reload = 0; this.crouch = this.slideK = this.flyK = this.hangK = 0; this.mx = this.mz = 0; this.adsK = 0;
    this.gunRoot = new THREE.Group(); this.root.add(this.gunRoot); this.guns = new Map(); this.head = new V3(); this.pelvis = new V3(); this.neckP = new V3(); this.feet = [new V3(), new V3()]; this.knees = [new V3(), new V3()]; this.muzzle = new V3();
    this.setLook(look);
  }
  setLook(l) {
    this.look = { ...DEFAULT_LOOK, ...l };
    const g = geoFor(this.look, this.q), had = !!this.mat.map; this.mat.map = camo(this.look.camo); if (!had) this.mat.needsUpdate = true;
    if (this.mesh) { this.mesh.geometry = g; return; }
    this.mesh = new THREE.SkinnedMesh(g, this.mat); this.mesh.add(this.bones[0]); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.root.add(this.mesh);
    this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.bones));
  }
  setGun(id, optic = 'iron', sup = 0, fin = 0) {
    const k = `${id}|${optic}|${sup}|${fin}`; if (this.gunKey === k) return; this.gunKey = k;
    if (this.low) {
      this.gunLod = [1, 2].map(q => gunMono(id, optic, sup, fin, q)); if (!this.gunMesh) { this.gunMesh = new THREE.Mesh(this.gunLod[0].g, this.gmat); this.gunMesh.castShadow = true; this.gunMesh.frustumCulled = false; this.gunRoot.add(this.gunMesh); }
      this.gun = this.gunLod[0]; this.gunMesh.geometry = this.gunLod[this.q > 2 ? 1 : 0].g; return;
    }
    if (this.gun) this.gunRoot.remove(this.gun.root);
    if (!this.guns.has(k)) { if (!this.gmats || this.gfin !== fin) { this.gmats = gunMaterials(this.probe, fin, true); this.gfin = fin; } this.guns.set(k, buildGun(id, { optic, sup, mats: this.gmats })); }
    this.gun = this.guns.get(k); this.gunRoot.add(this.gun.root);
  }
  // Finesse du modèle selon la distance.
  detail(q) { if (q === this.q) return; this.q = q; this.mesh.geometry = geoFor(this.look, q); if (this.gunMesh) this.gunMesh.geometry = this.gunLod[q > 2 ? 1 : 0].g; }
  cheap(v) { const map = this.mat.map; this.mat.dispose(); this.gmat?.dispose(); this.mat = suit(this.probe, v); this.mat.map = map; this.mesh.material = this.mat; if (this.gmat) { this.gmat = gunSkin(this.probe, v); if (this.gunMesh) this.gunMesh.material = this.gmat; } }
  // Avance l'animation sans la calculer (soldat hors de vue).
  idle(dt, sp) { this.t += dt; this.spd += (sp - this.spd) * Math.min(1, dt * 11); this.phase = (this.phase + dt * this.spd / (Math.min(1.5, .55 + this.spd * .16) * 1.35)) % 1; }
  shot() { this.kick = 1; }
  die(dx, dz) { this.dead = 1e-4; this.fall = Math.atan2(dx, dz); this.twist = (Math.random() - .5) * 1.2; this.side = Math.random() < .5 ? -1 : 1; }
  revive() { this.dead = 0; }

  // o : vitesse locale mx (droite) / mz (avant), pitch, crouch, sprint, air, slide, ads, reload, lean
  pose(dt, o) {
    this.gunRoot.visible = true; this.t += dt; const b = this.bones, k = Math.min(1, dt * 11), g = this.gun?.info, sp = Math.hypot(o.mx, o.mz);
    const L = (n, v, s = k) => this[n] += (v - this[n]) * s;
    L('spd', sp); L('mx', o.mx); L('mz', o.mz); L('sprint', o.sprint && sp > 3 ? 1 : 0); L('crouch', o.crouch ? 1 : 0); L('slideK', o.slide ? 1 : 0); L('air', o.air ? 1 : 0); L('reload', o.reload ? 1 : 0, Math.min(1, dt * 7)); L('lean', o.lean || 0); L('adsK', o.ads ? 1 : 0); L('flyK', o.sky === 1 ? 1 : 0, Math.min(1, dt * 6)); L('hangK', o.sky === 2 ? 1 : 0, Math.min(1, dt * 6)); this.kick *= Math.exp(-dt * 16);
    const D = this.dead ? Math.min(1, (this.dead += dt) / .75) : 0, fall = D * D * (3 - 2 * D);
    const stride = Math.min(1.5, .55 + this.spd * .16); this.phase = (this.phase + dt * this.spd / (stride * 1.35)) % 1;
    const move = Math.min(1, this.spd / 1.2) * (1 - this.air) * (1 - fall), bob = Math.abs(Math.sin(this.phase * P * 2)) * .035 * move;
    const rd = fall ? null : o.ride, hipY = rd ? rd.k === 'planche' ? .8 : rd.k === 'moto' ? .74 : .62 : (.93 - this.crouch * .34 - this.slideK * .6 - bob + Math.sin(this.t * 1.7) * .004) * (1 - fall) + .13 * fall;
    const hips = b[B.hips], pitch = o.pitch * (1 - fall), lean = this.lean;
    hips.position.set(-lean * .1, hipY, this.crouch * .06);
    e1.set(-this.mz * .012 - this.sprint * .12 - this.crouch * .1 + this.slideK * .62, Math.atan2(this.mx, Math.abs(this.mz) + 2.5) * -.35 * move, lean * .1 - this.slideK * .1, 'YXZ'); hips.quaternion.setFromEuler(e1);
    if (rd) this.seated(rd, hips, o.steer || 0);
    const F = this.flyK * (1 - fall), H = this.hangK * (1 - fall), FH = Math.max(F, H);           // chute libre, puis sous voile
    if (F > .01) hips.quaternion.multiply(q1.setFromAxisAngle(XAX, -1.32 * F)); if (H > .01) hips.quaternion.multiply(q1.setFromAxisAngle(XAX, -.16 * H));
    if (fall > 0) { a1.set(Math.sin(this.fall), 0, Math.cos(this.fall)); a2.crossVectors(YAX, a1).normalize(); q1.setFromAxisAngle(a2, fall * Q * .98); q2.setFromAxisAngle(YAX, this.twist * fall); hips.quaternion.premultiply(q2).premultiply(q1); hips.position.addScaledVector(a1, fall * .5); }
    const u = 1 - fall;
    b[B.spine].quaternion.setFromEuler(e1.set((pitch * .3 - this.sprint * .1 - this.crouch * .16 - this.slideK * .16) * u + fall * .1, 0, lean * .14)); b[B.chest].quaternion.setFromEuler(e1.set((pitch * .35 - .04 - this.crouch * .1 - this.slideK * .14 + Math.sin(this.t * 1.7) * .01) * u, -.46 * u * (g?.pistol || g?.knife ? 0 : 1), lean * .16)); b[B.neck].quaternion.setFromEuler(e1.set(fall * .2, .4 * u * (g?.pistol || g?.knife ? 0 : 1), 0));
    b[B.head].quaternion.setFromEuler(e1.set((pitch * .3 + this.sprint * .2 + this.crouch * .3 - this.slideK * .3 + this.mz * .01 + .02) * u + fall * .2 * this.side, (.03 - this.adsK * .02) * u + fall * .5 * this.side, -lean * .22 + this.adsK * -.1 * u));
    if (rd) this.sit(rd, o.steer || 0, pitch);
    this.poseAt.copy(this.root.position); this.root.updateMatrixWorld(true); const inv = m1.copy(this.root.matrixWorld).invert().clone();
    const at = (n, out) => out.setFromMatrixPosition(b[n].matrixWorld).applyMatrix4(inv), qOf = n => new THREE.Quaternion().setFromRotationMatrix(b[n].matrixWorld).premultiply(this.rootQi);
    (this.rootQ ||= new THREE.Quaternion()).copy(this.root.quaternion); (this.rootQi ||= new THREE.Quaternion()).copy(this.rootQ).invert();

    // jambes
    const hq = qOf(B.hips);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, th = i ? B.thL : B.thR, hip = at(th, new V3()), p = (this.phase + i * .5) % 1, A = Math.min(.46, .1 + this.spd * .062) * move, dir = Math.max(.01, this.spd);
      let f, lift = 0; if (p < .5) f = 1 - p * 4; else { const w = (p - .5) * 2; f = -Math.cos(w * P); lift = Math.sin(w * P) * (.07 + this.spd * .022) * move; }
      const foot = this.feet[i].set(s * (.1 + this.crouch * .03) + this.mx / dir * f * A, .08 + lift, -this.mz / dir * f * A + (i ? -.05 : .07) * (1 - move) * (1 + this.crouch * 2.6));
      if (this.slideK > .01) foot.lerp(a4.set(i ? -.2 : .12, i ? .09 : .13, i ? -.34 : -.86), this.slideK);
      foot.y += this.air * (i ? .26 : .12); foot.z += this.air * (i ? -.12 : .16);
      if (fall > 0) { const qd = a4.set(s * .14, -.78 + (i ? .12 : 0), s * .05).applyQuaternion(hq); foot.lerp(qd.add(hip).setY(Math.max(.07, qd.y)), fall); }
      if (FH > .01) { const w = Math.sin(this.t * 2.3 + i * 2) * .03; foot.lerp(a4.set(s * (.13 + F * .16), -.72 + F * .16 + w, F * .34 - H * (.1 + i * .08)).applyQuaternion(hq).add(hip), FH); }
      if (rd) { if (rd.k === 'planche') foot.set(i ? .02 : -.02, .1, i ? -.38 : .36); else if (rd.k === 'moto') foot.set(s * .25, .13, rd.drv ? -.02 : -.12); else foot.set(s * .13, .4, -.6); }
      const pole = new V3(s * (rd ? rd.k === 'planche' ? -.9 : rd.k === 'moto' ? .45 : .1 : .12), rd ? .8 : .1, -1).applyQuaternion(fall > .5 || FH > .5 ? hq : q1.identity()), kn = this.knees[i], end = reach(hip, foot, pole, .43, .41, kn).clone();
      aim(b[th], hip, kn, pole, hq); aim(b[th + 1], kn, end, pole, b[th].wq); q1.setFromEuler(e1.set(lift > .01 ? -.35 * lift * 5 : 0, 0, 0)); if (fall > .5 || FH > .5) q1.copy(hq); b[th + 2].quaternion.copy(q2.copy(b[th + 1].wq).invert().multiply(q1)); this.feet[i].copy(end);
    }

    // arme, puis mains sur l'arme
    const cq = qOf(B.chest), chest = at(B.chest, new V3()), gr = this.gunRoot, R = this.reload, Sp = this.sprint;
    if (this.gun) {
      const piv = a1.set(.1, .17, -.03).applyQuaternion(cq).add(chest), off = g.knife ? a2.set(.1, -.16, -.34) : g.pistol ? a2.set(-.06, .03 + this.adsK * .03, -.46) : a2.set(-.015, -.035 + this.adsK * .035, -g.stock * .92 - .02);
      off.z += this.kick * .035; off.y -= Sp * .13 + this.crouch * 0; off.x -= Sp * .04; q1.setFromEuler(e1.set(pitch + this.kick * .05 - Sp * .25 - R * .12, Sp * .75 + R * .25, -Sp * .3 - R * .35 + lean * .3, 'YXZ'));
      gr.position.copy(off.applyQuaternion(q1.clone())).add(piv); gr.quaternion.copy(q1);
      if (fall > 0) { gr.position.lerp(a2.set(.35 * this.side, .06, -.3), fall); gr.quaternion.slerp(q2.setFromEuler(e1.set(0, 1.2, Q)), fall); }
      gr.updateMatrixWorld(true); this.muzzle.set(0, g.muzzle[1], -g.muzzle[0]).applyMatrix4(gr.matrixWorld);
    }
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ua = i ? B.uaL : B.uaR, sh = at(ua, new V3()), w = new V3(), hq2 = new THREE.Quaternion();
      if (g && !(i && g.knife)) {
        if (i && !g.pistol) { const m = Math.sin(this.t * 5) * .5 + .5; a2.set(0, g.lh[1], -g.lh[0] * .74); if (R > .01) a2.lerp(a3.set(0, g.magAt[1] - .07 * m, -g.magAt[0]), R); hq2.setFromEuler(e1.set(Q + .15, .0, 0, 'YXZ')); hq2.multiply(q1.setFromAxisAngle(YAX, 1.35)); }
        else { a2.set(i ? -.014 : 0, i ? g.lh[1] - .01 : g.knife ? 0 : -.04, i ? -g.lh[0] : g.knife ? 0 : .012); hq2.setFromEuler(e1.set(g.knife ? Q : .3, i ? -.55 : .1, 0)); }
        w.copy(a2).applyQuaternion(gr.quaternion).add(gr.position); hq2.premultiply(gr.quaternion); w.add(a3.set(s * .03, -.008, .066).applyQuaternion(hq2));
      } else { w.set(s * .27, -.42, -.12).applyQuaternion(cq).add(sh); hq2.copy(cq).multiply(q1.setFromEuler(e1.set(Q, 0, 0))); }
      if (FH > .01) { a2.set(s * (F * .42 + H * .1), F * .26 + H * .46, F * .06 - H * .06).applyQuaternion(cq).add(sh); w.lerp(a2, FH); hq2.slerp(q1.copy(cq), FH); this.gunRoot.visible = FH < .5; }
      if (rd && (rd.drv || rd.k === 'planche')) { this.gunRoot.visible = false; const t = o.steer || 0; if (rd.k === 'moto') w.set(s * .36, .885 + s * t * .02, -.36 + s * t * .11); else if (rd.k === 'buggy') w.set(s * .15, .94 + s * t * .07, -.42); else w.set(i ? .2 + t * .1 : -.1 + t * .1, 1.18 + Math.sin(this.t * 2 + i) * .02, i ? -.62 : .6); hq2.copy(cq).multiply(q1.setFromEuler(e1.set(rd.k === 'planche' ? 0 : 1.2, 0, 0))); }
      if (fall > 0) { a2.set(s * .32, i ? .28 : -.3, .06).applyQuaternion(cq).add(sh); a2.y = Math.max(.05, a2.y); w.lerp(a2, fall); }
      const pole = new V3(s * .55, -1, .35).applyQuaternion(cq), el = new V3(), end = reach(sh, w, pole, .28, .26, el).clone(); a5.copy(pole).negate().clone();
      const pn = new V3(0, 0, -1).applyQuaternion(cq); aim(b[ua], sh, el, pn, cq); aim(b[ua + 1], el, end, pn, b[ua].wq);
      // repos de la main : poignet vers +y, soit une rotation de -90° autour de x
      q1.copy(hq2).multiply(q2.setFromAxisAngle(XAX, Q)); if (fall > .5 || FH > .5) q1.copy(b[ua + 1].wq); b[ua + 2].quaternion.copy(q2.copy(b[ua + 1].wq).invert().multiply(q1));
    }
    hips.updateMatrixWorld(true); this.track();
  }

  // Assis sur un engin, ou debout sur la planche : bassin puis buste.
  seated(r, hips, st) { if (r.k === 'planche') { hips.position.set(0, .8 + Math.sin(this.t * 2.6) * .012, 0); hips.quaternion.setFromEuler(e1.set(0, -1.15, st * .12, 'YXZ')); } else { hips.position.set(0, hips.position.y, r.k === 'moto' ? .06 : .14); hips.quaternion.setFromEuler(e1.set(r.k === 'moto' ? r.drv ? -.42 : -.08 : .22, 0, 0, 'YXZ')); } }
  sit(r, st, pitch) {
    const b = this.bones, S = (n, x, y, z) => b[n].quaternion.setFromEuler(e1.set(x, y, z, 'YXZ')); if (r.k === 'planche') { S(B.spine, -.12, .2, 0); S(B.chest, -.1, .3, 0); S(B.neck, 0, .3, 0); S(B.head, 0, .32, 0); return; }
    if (r.drv) { const m = r.k === 'moto'; S(B.spine, m ? -.18 : -.06, 0, -st * .06); S(B.chest, m ? -.12 : -.1, 0, -st * .06); S(B.neck, m ? .25 : 0, 0, 0); S(B.head, m ? .35 : -.04, st * .25, 0); }
  }

  // Danse : `t` = secondes depuis le début. L'arme est rangée le temps de la danse.
  dance(id, t) {
    const v = dancePose(id, t), b = this.bones, rot = (n, o, k, y = 0) => b[n].quaternion.setFromEuler(e1.set(-v[o] * k, -v[o + 1] * k + y, -v[o + 2] * k, 'YXZ'));
    this.spd = this.mx = this.mz = this.crouch = this.slideK = this.sprint = this.air = this.reload = this.lean = 0; this.gunRoot.visible = false; this.poseAt.copy(this.root.position);
    const hips = b[B.hips]; hips.position.set(v[AT.h], .93 + v[AT.h + 1], -v[AT.h + 2]); rot(B.hips, AT.r, 1); rot(B.spine, AT.t, .5); rot(B.chest, AT.t, .5); rot(B.neck, AT.n, .4); rot(B.head, AT.n, .6);
    this.root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert(), at = n => new V3().setFromMatrixPosition(b[n].matrixWorld).applyMatrix4(inv), rq = new THREE.Quaternion().copy(this.root.quaternion).invert(), qOf = n => new THREE.Quaternion().setFromRotationMatrix(b[n].matrixWorld).premultiply(rq);
    const hq = qOf(B.hips), cq = qOf(B.chest), to = (o, s) => new V3(v[o] * s, v[o + 1], -v[o + 2]);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, th = i ? B.thL : B.thR, F = i ? AT.f : AT.F, hip = at(th), foot = to(F, s), pole = to(i ? AT.k : AT.K, s).normalize(), kn = this.knees[i]; foot.y += .08;
      const end = reach(hip, foot, pole, .43, .41, kn).clone(), front = pole.clone(); aim(b[th], hip, kn, front, hq); aim(b[th + 1], kn, end, front, b[th].wq);
      q1.setFromEuler(e1.set(-v[F + 3], -s * v[F + 4], 0, 'YXZ')); b[th + 2].quaternion.copy(q2.copy(b[th + 1].wq).invert().multiply(q1)); this.feet[i].copy(end);
      const ua = i ? B.uaL : B.uaR, sh = at(ua), hand = to(i ? AT.a : AT.A, s).applyQuaternion(cq).add(sh), ep = to(i ? AT.e : AT.E, s).applyQuaternion(cq).normalize(), el = new V3(), he = reach(sh, hand, ep, .28, .26, el).clone(), dir = he.clone().sub(sh).normalize();
      ep.addScaledVector(dir, -ep.dot(dir)).normalize().negate(); aim(b[ua], sh, el, ep, cq); aim(b[ua + 1], el, he, ep, b[ua].wq); b[ua + 2].quaternion.identity();
    }
    hips.updateMatrixWorld(true); this.track();
  }
  // Points utilisés pour les impacts.
  track() {
    const b = this.bones; this.head.setFromMatrixPosition(b[B.head].matrixWorld).add(a1.set(0, .085, 0).applyQuaternion(q1.setFromRotationMatrix(b[B.head].matrixWorld))); this.pelvis.setFromMatrixPosition(b[B.hips].matrixWorld); this.neckP.setFromMatrixPosition(b[B.neck].matrixWorld);
    for (const l of [this.feet, this.knees]) for (const v of l) v.applyMatrix4(this.root.matrixWorld);
  }

  // Impact d'un rayon : { t, part } ou null.
  hit(o, d, max) {
    o = a6.copy(o).sub(this.root.position).add(this.poseAt);              // l'animation peut dater d'une ou deux images
    let best = max, part = null; const sph = (c, r, p) => { a1.copy(c).sub(o); const b = a1.dot(d), h = a1.lengthSq() - b * b; if (h < r * r) { const t = b - Math.sqrt(r * r - h); if (t > 0 && t < best) { best = t; part = p; } } };
    const cap = (p, q, r, n) => { a2.copy(q).sub(p); a3.copy(o).sub(p); const dd = a2.lengthSq(), md = a3.dot(a2), nd = d.dot(a2), a = dd - nd * nd, k = a3.dot(a3) - r * r, c = dd * k - md * md, mn = a3.dot(d); if (Math.abs(a) < 1e-8) return; const b = dd * mn - nd * md, disc = b * b - a * c; if (disc < 0) return; const t = (-b - Math.sqrt(disc)) / a, s = (md + t * nd) / dd; if (t > 0 && t < best && s >= 0 && s <= 1) { best = t; part = n; } };
    sph(this.head, .135, 'h'); cap(this.pelvis, this.neckP, .205, 'b'); sph(this.pelvis, .19, 'b'); sph(this.neckP, .13, 'b');
    for (let i = 0; i < 2; i++) { cap(this.pelvis, this.knees[i], .1, 'l'); cap(this.knees[i], this.feet[i], .085, 'l'); sph(this.knees[i], .09, 'l'); }
    return part ? { t: best, part } : null;
  }
  dispose() { this.mat.dispose(); this.gmat?.dispose(); this.mesh.skeleton.dispose(); if (this.gmats) for (const m of Object.values(this.gmats)) m.dispose(); this.root.parent?.remove(this.root); }
}
