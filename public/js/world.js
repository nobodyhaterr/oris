// Assemble une map : géométrie fusionnée par matière, lumière précalculée, ciel photographié et soleil.
import { Grass } from './grass.js';
import * as THREE from 'three';
import { Physics } from './physics.js';
import { PropKit } from './props.js';
import { pbr, preload, scaleOf, noiseMap } from './textures.js';
import { Lots, Grow, split, pack } from './lots.js';
import { land } from './light.js';
import { horizon } from './horizon.js';
import { terrain } from './terrain.js';
import { loadModels, modelNames, model } from './models.js';
import { liquid, field, screens } from './zone51.js';

// Le décor ne bouge pas : son ombre est calculée une fois puis recopiée, seuls les soldats sont redessinés.
export function shadowCache(R, world) {
  const clear = R.clear; R.clear = (a, b, c) => { const w = world(), t = R.getRenderTarget(); if (w?.cache && t && t === w.sun.shadow.map) w.blit(w.cache, t); else clear.call(R, a, b, c); };
}

// disc : direction du soleil dans la photo. sun : celle de la lumière (un peu relevée quand il est bas). k : luminance maximale de la photo.
// base souterraine : pas de ciel ni de soleil, seulement des lampes. key : lampe d'appoint sur l'arme en main.
// open : lumière reçue du ciel dégagé. floor : couleur du sol vue dans les reflets.
export const SKIES = {
  desert: { img: 'desert', disc: [.5704, .7419, .3526], sun: [.5704, .7419, .3526], k: 2.9897, sunCol: '#ffe3bd', sunPow: 4.6, fog: ['#c3c4c4', .0021], exposure: .86, open: .4, floor: '#b89468', lamp: 2.6, glare: 1 },
  night: { img: 'night', disc: [-.4674, .788, -.4007], sun: [-.4674, .788, -.4007], k: .1397, sunCol: '#8fb2dc', sunPow: .42, fog: ['#1b2733', .0085], exposure: 2.6, open: .032, floor: '#0c1014', lamp: 1.5, glare: 0 },
  arctic: { img: 'arctic', disc: [.7614, .2079, -.614], sun: [.72, .40, -.567], k: 3.7346, sunCol: '#ffd2a2', sunPow: 3.9, fog: ['#b4c3d6', .0023], exposure: .8, open: .4, floor: '#c8d2e0', lamp: 2, glare: 1 },
  island: { img: 'island', disc: [.7466, .2221, .6271], sun: [.69, .44, .578], k: 3.8047, sunCol: '#ffdcae', sunPow: 4.4, fog: ['#b4c4d2', .0021], exposure: .82, open: .42, floor: '#5d6a3f', lamp: 2.6, glare: 1 },
  base: { img: '', disc: [0, 1, 0], sun: [.25, .93, .26], k: 0, sunCol: '#eef4f2', sunPow: .001, key: 1.1, fog: ['#0c1214', .0075], exposure: 1.42, open: .30, floor: '#2c3234', lamp: 1.5, glare: 0 },
};
const TOP = 100;                                                       // degrés de ciel dans la photo, depuis le zénith

const SKY_VERT = 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }';
const SKY_FRAG = `
varying vec3 vD; uniform sampler2D sky; uniform vec3 sunC, disc, fogC; uniform float k, glare, haze;
void main(){
  vec3 d = normalize(vD); float v = acos(clamp(d.y, -1.0, 1.0)) * ${(180 / Math.PI / TOP).toFixed(6)}, s = max(dot(d, disc), 0.0);
  vec3 c = textureLod(sky, vec2(atan(d.x, -d.z) * .15915494, min(v, .895)), 0.0).rgb; c = c * c * k;
  float s4 = s * s; s4 *= s4; float s8 = s4 * s4, s24 = s8 * s8 * s8;
  if (s > .9) c += sunC * glare * (smoothstep(.99965, .99992, s) * 9.0 + pow(s, 900.0) * .9 + s24 * s24 * s8 * s4 * .10);
  vec3 f = fogC + sunC * (.14 * s4 + .28 * s24) * glare; c = mix(c, f, haze * smoothstep(.13, -.02, d.y));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const lin = h => new THREE.Color(h);
// Teinte d'une matière photographiée : couleurs de la map adoucies, un vrai mur n'est jamais orange vif.
const SOFT = { plaster: .45, wood: .3, planks: .3, brick: .4, panel: .12, corrugated: .1 };
const tone = (m, h) => { const c = lin(h), s = SOFT[m] || 0, l = c.r * .2126 + c.g * .7152 + c.b * .0722; return s ? c.lerp(new THREE.Color(l, l, l), s) : c; };
const wait = () => new Promise(r => setTimeout(r));
const image = (u, srgb = false) => new THREE.TextureLoader().loadAsync(u).then(t => { t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });

// Densité de l'image de lumière, en points par mètre, et largeur de cette image.
export const LM = { dens: 7, wide: 2048 };

// Feuillages et amplitude du vent, en mètres.
const LEAF = { fir: .035, foliage: .05, frond: .11, blade: .07 };

// Faces entièrement plaquées contre un autre bloc plein : jamais visibles, et leur bord dessinait un trait fin entre deux morceaux d'un même mur.
const ALL = [[0, 1]];
function covers(map) {
  const C = 4, G = new Map(), off = new Set(); for (const w of map.works || []) for (let i = w.b[0]; i < w.b[1]; i++) off.add(i);           // un bloc destructible ne cache rien : il peut disparaître
  map.boxes.forEach((b, i) => { if (!(b[9] & 2) || off.has(i) || b[7] === 'glass') return; const R = Math.hypot(b[3], b[5]) / 2, o = [...b.slice(0, 7), Math.cos(b[6]), Math.sin(b[6])]; for (let u = Math.floor((b[0] - R) / C); u <= Math.floor((b[0] + R) / C); u++) for (let v = Math.floor((b[2] - R) / C); v <= Math.floor((b[2] + R) / C); v++) { const k = u * 4096 + v; (G.get(k) || G.set(k, []).get(k)).push(o); } });
  const near = (x, z) => G.get(Math.floor(x / C) * 4096 + Math.floor(z / C)) || [], over = (b, x, z) => { const dx = x - b[0], dz = z - b[2]; return Math.abs(dx * b[7] - dz * b[8]) <= b[3] / 2 && Math.abs(dx * b[8] + dz * b[7]) <= b[5] / 2; }, full = (x, y, z) => near(x, z).some(b => y >= b[1] && y <= b[1] + b[4] && over(b, x, z));
  // Rend les morceaux visibles de la face, du bas vers le haut (0 à 1) : aucun si elle est cachée, l'ouverture seule pour un bout de mur à côté d'une fenêtre.
  return (O, A, E, N, L, H) => { const n = Math.ceil(L / .3) + 1, m = Math.ceil(H / .3) + 1, a = Math.min(.4, .006 / L), e = Math.min(.4, .006 / H), at = (s, t) => { s = a + s * (1 - 2 * a); t = e + t * (1 - 2 * e); return full(O[0] + A[0] * s + E[0] * t + N[0] * .005, O[1] + A[1] * s + E[1] * t + N[1] * .005, O[2] + A[2] * s + E[2] * t + N[2] * .005); };
    if (!N[1] && L < .7 && H > .5) { const X = s => O[0] + A[0] * s + N[0] * .005, Z = s => O[2] + A[2] * s + N[2] * .005, out = []; let y = O[1]; for (const b of near(X(.5), Z(.5)).filter(b => [a, .5, 1 - a].every(s => over(b, X(s), Z(s)))).sort((p, q) => p[1] - q[1])) { if (b[1] > y + .02 && y < O[1] + H) out.push([(y - O[1]) / H, Math.min(1, (b[1] - O[1]) / H)]); y = Math.max(y, b[1] + b[4]); } if (y < O[1] + H - .02) out.push([(y - O[1]) / H, 1]); return out; }
    if (!at(.5, .5) || !at(0, 0) || !at(1, 1) || !at(0, 1) || !at(1, 0)) return ALL; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (!at(i / (n - 1), j / (m - 1))) return ALL; return []; };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export class World {
  constructor(renderer, map, opt) {
    this.renderer = renderer; this.map = map; this.opt = opt;
    this.scene = new THREE.Scene(); this.physics = new Physics(map); this.sky = SKIES[map.sky];
    this.buf = new Map(); this.disposables = []; this.land = []; this.lots = new Lots(this); this.cache = null; this.charts = []; this.nv = 0;
    this.sunDir = new THREE.Vector3(...this.sky.sun).normalize();
    // murs pleins seulement : sert à ne pas dessiner les soldats entièrement cachés
    this.occ = new Physics({ hx: map.hx, hz: map.hz, boxes: [...map.boxes.map(b => (b[9] & 3) === 3 && b[7] !== 'glass' && b[4] > .5 && Math.max(b[3], b[5]) > .7 ? b : null), ...map.props.filter(p => p.k === 'container' && !p.hollow).map(p => [p.x, p.y, p.z, 2.4, 2.6, 6, p.r, 'metal', '', 3])] });
  }

  static async load(renderer, id, opt, progress = () => { }) {
    const map = await (await fetch(`/maps/${id}.json`)).json(), w = new World(renderer, map, opt); progress(.08);
    const light = w.fetchLight(id), sky = w.makeSky(); await Promise.all([loadModels(modelNames(map)), map.relief && terrain.load(w)]); w.gather(); progress(.25); await wait();
    await sky; progress(.4); await preload(w.names(), opt.tex, !!opt.cheap); progress(.62); await light; progress(.7);
    await w.finish(p => progress(.7 + p * .3));
    return w;
  }
  names() { const l = new Set([...this.buf.keys()].filter(k => k[0] !== '~')); if (l.has('hull')) l.add('panel'); if (l.has('plaster')) l.add('brick'); if (this.map.relief) l.add('blade'); for (const k of horizon.names(this.map.sky)) l.add(k); return l; }

  // Lumière précalculée (tools/bake.mjs) : image pour les surfaces planes, valeurs par sommet pour les objets, volume de sondes pour les soldats.
  async fetchLight(id) {
    this.U = { uNear: { value: 0 }, uLm: { value: null }, uSunMap: { value: null }, uLk: { value: 1 }, uBk: { value: 1 }, uOpen: { value: 1 / this.sky.open }, uLift: { value: this.map.relief ? this.sky.open * .5 : 1e-4 }, uFloor: { value: this.sky.open * (this.map.sky === 'night' ? .55 : this.map.closed ? .10 : .03) }, uNoise: { value: noiseMap() }, uTime: { value: 0 }, uIce: { value: new THREE.Vector4(...(this.map.ice || [0, 0, 1, 1])) }, uDom: { value: new THREE.Vector3(this.sunDir.x * .35, .7, this.sunDir.z * .35) } };
    try {
      const [b, lm, sm] = await Promise.all([fetch(`/lm/${id}.bin`).then(r => { if (!r.ok) throw new Error('lumière absente'); return r.arrayBuffer(); }), image(`/lm/${id}.webp`), image(`/lm/${id}_s.webp`)]), d = new DataView(b), n = d.getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let o = 4 + n;
      this.L = { ...h, prop: new Uint8Array(b, o, h.nv * 4), vol: this.unroll(new Uint8Array(b, o + h.nv * 4), h.vol0) }; this.U.uLm.value = lm; this.U.uSunMap.value = sm; this.U.uLk.value = h.k; this.U.uBk.value = h.pk; this.disposables.push(lm, sm);
    } catch (e) { console.warn(e.message); }
  }

  // Sondes : rangées par grandeur, en différences le long de x (fichier deux fois plus léger).
  unroll(a, [, , , , , , nx, ny, nz]) { const G = nx * ny * nz, o = new Uint8Array(G * 14); for (let c = 0, i = 0; c < 14; c++) for (let r = 0, j = c; r < ny * nz; r++) { let v = 0; for (let x = 0; x < nx; x++, j += 14) o[j] = v = v + a[i++] & 255; } return o; }

  async makeSky() {
    const k = this.sky, u = this.skyU = { sky: { value: null }, k: { value: k.k }, glare: { value: k.glare }, haze: { value: 1 }, sunC: { value: lin(k.sunCol).multiplyScalar(k.sunPow / Math.PI) }, disc: { value: new THREE.Vector3(...k.disc).normalize() }, fogC: { value: lin(k.fog[0]) } };
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false }), dome = this.dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), m); dome.frustumCulled = false; dome.renderOrder = 10; this.disposables.push(m, dome.geometry);
    this.scene.fog = new THREE.FogExp2(k.fog[0], k.fog[1]);
    const s = this.sun = new THREE.DirectionalLight(k.sunCol, k.sunPow), R = Math.hypot(this.map.hx, this.map.hz) + 2, far = Math.max(90, R + 30); s.position.copy(this.sunDir).multiplyScalar(far); s.target.position.set(0, 0, 0);
    Object.assign(s.shadow.camera, { left: -R, right: R, top: R * .82, bottom: -R * .82, near: 10, far: far * 1.9 }); s.shadow.bias = -.0006; s.shadow.normalBias = .05; s.shadow.radius = 2.4; if (this.map.closed) return this.makeRoom(); this.scene.add(s, s.target);
    await this.skyImage();
    const env = new THREE.Scene(), floor = new THREE.Mesh(new THREE.CircleGeometry(300, 24), new THREE.MeshBasicMaterial({ color: lin(k.floor).multiplyScalar(k.open + k.sunPow * this.sunDir.y / Math.PI) })); floor.rotation.x = -Math.PI / 2; floor.position.y = -8; env.add(dome, floor); u.glare.value *= .35;
    if (this.map.sky === 'night') for (let i = 0; i < 8; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.8, 2) })); q.position.set(Math.cos(i * .785) * 110, 34, Math.sin(i * .785) * 110); env.add(q); }
    const pm = new THREE.PMREMGenerator(this.renderer); this.env = pm.fromScene(env, .02, 1, 900).texture; pm.dispose(); u.glare.value = k.glare; this.scene.add(dome); this.scene.environment = this.env; this.scene.environmentIntensity = 1;
  }
  // Base souterraine : les reflets viennent d'une salle type, murs sombres et rampes de néons.
  makeRoom() {
    const e = new THREE.Scene(), b = (r, g, l, x, y, z, w, h, d) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, l), side: THREE.DoubleSide })); q.position.set(x, y, z); e.add(q); return q; }; b(.10, .115, .12, 0, 6, 0, 60, 20, 60); b(.055, .06, .062, 0, -3.9, 0, 59, .1, 59);
    for (const x of [-18, -6, 6, 18]) for (const z of [-14, 4, 20]) b(3.4, 3.7, 3.8, x, 13, z, 1.6, .2, 9); for (const [x, z, r, g, l] of [[-29, 0, .5, 1.6, 1.8], [29, -8, 1.7, 1.1, .5], [8, -29, .5, 1.7, .7], [-8, 29, .6, 1.4, 1.7]]) b(r, g, l, x, 4, z, x % 29 ? 9 : .2, 1.4, z % 29 ? 9 : .2);
    const pm = new THREE.PMREMGenerator(this.renderer); this.env = pm.fromScene(e, .02, 1, 200).texture; pm.dispose(); e.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.scene.environment = this.env; this.scene.environmentIntensity = 1;
  }
  // Photo du ciel, en deux tailles selon la qualité.
  async skyImage() { if (this.map.closed) return; const f = `/sky/${this.sky.img}${this.opt.cheap ? '_s' : ''}.webp`; if (this.skyF === f) return; this.skyF = f; const t = await image(f); t.wrapS = THREE.RepeatWrapping; this.skyU.sky.value?.dispose(); this.skyU.sky.value = t; }

  blit(from, to) {
    const R = this.renderer, gl = R.getContext(), S = R.state, P = R.properties, n = from.width; S.setScissorTest(false);
    S.bindFramebuffer(gl.READ_FRAMEBUFFER, P.get(from).__webglFramebuffer); S.bindFramebuffer(gl.DRAW_FRAMEBUFFER, P.get(to).__webglFramebuffer);
    gl.blitFramebuffer(0, 0, n, n, 0, 0, n, n, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); S.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }

  // Ombre du décor seul, calculée une fois. `moving(true)` ajoute ensuite les soldats à chaque image.
  bakeShadow() {
    const R = this.renderer, s = this.sun, sh = s.shadow, size = [0, 2048, 4096][this.opt.shadow] || 0; this.cache?.dispose(); this.cache = null; sh.map?.dispose(); sh.map = null; s.castShadow = !!size; if (!size || this.map.closed) return;
    sh.mapSize.set(size, size); sh.autoUpdate = false; sh.needsUpdate = true; for (const m of this.land) m.castShadow = m.userData.cast;
    const hide = this.scene.children.filter(o => o.visible && o.userData.moving); for (const o of hide) o.visible = false;
    const t = new THREE.WebGLRenderTarget(1, 1), c = new THREE.PerspectiveCamera(1, 1, .01, .02), en = R.shadowMap.enabled, old = R.getRenderTarget(); c.position.y = 900; c.updateMatrixWorld();
    this.lots.full = true; R.shadowMap.enabled = true; R.setRenderTarget(t); R.render(this.scene, c); R.setRenderTarget(old); this.lots.full = false; t.dispose(); R.shadowMap.enabled = en; for (const o of hide) o.visible = true; for (const m of this.land) m.castShadow = false;
    const k = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); R.initRenderTarget(k); this.blit(sh.map, k); this.cache = k; this.moving(this.opt.dyn);
  }
  moving(v) { if (!this.cache) return; const sh = this.sun.shadow; if (sh.autoUpdate && !v) this.blit(this.cache, sh.map); sh.autoUpdate = !!v; }

  // Change de niveau de qualité sans recharger la map.
  async restyle(opt) {
    this.opt = opt; await Promise.all([preload(this.used, opt.tex, !!opt.cheap), this.skyImage(), this.map.relief && terrain.load(this)]); if (this.opt !== opt || this.gone) return; if (this.map.relief) terrain.restyle(this);
    for (const { name, a } of this.lots.l) if (name[0] !== '~') { const old = a.o.material, m = this.material(name), i = this.disposables.indexOf(old); this.lots.skin(name, m); if (i >= 0) this.disposables.splice(i, 1); old.dispose(); this.disposables.push(m); }
    this.grow(); this.bakeShadow();
  }
  // Herbe en touffes autour du joueur (maps à relief, qualité moyenne et plus).
  grow() { this.grass?.dispose(); this.grass = Grass.wanted(this) ? new Grass(this) : null; }

  // p : positions, n : normales, u : matière, c : couleur, l : surface éclairée, q : place dans cette surface, v : sommet éclairé.
  // seg : [début, fin, x, y, z] triangles d'un même objet ; mask : [début, fin, niveaux où ils se voient] ; far : triangles allégés (trois coins existants et niveaux).
  bucket(m) { return this.buf.get(m) || this.buf.set(m, { p: new Grow(Float32Array), n: new Grow(Float32Array), u: new Grow(Float32Array), c: new Grow(Float32Array), l: new Grow(Int32Array), q: new Grow(Float32Array), v: new Grow(Int32Array), far: new Grow(Int32Array), seg: [], mask: [] }).get(m); }

  // Surface plane à éclairer : origine, axes, normale, taille en points dans l'image de lumière.
  chart(o, a, e, n, L, H, dens) { const c = { o, a, e, n, w: Math.max(2, Math.ceil(L * dens - 1e-4) + 1), h: Math.max(2, Math.ceil(H * dens - 1e-4) + 1), x: 0, y: 0 }; this.charts.push(c); return this.charts.length - 1; }

  // Range toutes les surfaces dans une seule image, de la plus haute à la plus basse.
  pack() {
    const W = LM.wide, l = this.charts.map((c, i) => i).sort((a, b) => this.charts[b].h - this.charts[a].h || this.charts[b].w - this.charts[a].w || a - b); let x = 8, y = 0, row = 8, hash = 7;
    for (const i of l) { const c = this.charts[i]; if (x + c.w > W) { x = 0; y += row; row = 0; } c.x = x; c.y = y; x += c.w; row = Math.max(row, c.h); hash = (Math.imul(hash, 31) + c.w * 5 + c.h * 3 + i) | 0; }
    return this.atlas = { w: W, h: Math.ceil((y + row) / 16) * 16, hash: (Math.imul(hash, 31) + this.nv) | 0 };
  }

  gather() {
    const map = this.map, white = [1, 1, 1], G = this.matName(map.ground.m), D = this.dens = map.lm || LM.dens;
    // sol : la zone jouable, puis une bordure au-delà des limites (moins de points de lumière)
    const cx = map.hx + 3, cz = map.hz + 3, gx = map.hx + (map.closed ? 4 : 26), gz = map.hz + (map.closed ? 4 : 26), zEnd = map.sky === 'night' ? 28 : gz, xs = [-gx, -cx, 0, cx, gx], zs = [-gz, -cz, 0, Math.min(cz, zEnd), zEnd].filter((v, i, l) => !i || v > l[i - 1]), g = this.bucket(G), k = 1 / scaleOf(G); if (map.relief) terrain.gather(this); else
    for (let i = 0; i < 4; i++) for (let j = 0; j < zs.length - 1; j++) { const x0 = xs[i], z0 = zs[j], w = xs[i + 1] - x0, d = zs[j + 1] - z0, mid = (i === 1 || i === 2) && (j === 1 || j === 2), o = [x0, 0, z0], a = [0, 0, d], e = [w, 0, 0]; this.quad(g, o, a, e, [0, 1, 0], white, k, x0, z0, this.chart(o, a, e, [0, 1, 0], d, w, mid ? D : D / 5)); }
    // constructions destructibles : triangles de chacune repérés pour pouvoir les retirer plus tard
    const cut = (l, one) => { const at = new Map(), end = new Map(); (map.works || []).forEach((w, k) => { const r = w[l === map.boxes ? 'b' : 'p']; if (r[1] > r[0]) { at.set(r[0], k); end.set(r[1] - 1, k); } }); let mark; l.forEach((o, i) => { if (at.has(i)) mark = new Map([...this.buf].map(([n, b]) => [n, b.l.length / 3])); one(o); if (end.has(i)) for (const [n, b] of this.buf) { const a = mark.get(n) || 0, e = b.l.length / 3; if (e > a) (b.tags ||= []).push([a, e, end.get(i)]); } }); };
    const F = this.physics, inside = (x, y, z) => F.ray(x, y, z, 0, 1, 0, 70, true).any && F.ray(x, y, z, 1, 0, 0, 9, true).any && F.ray(x, y, z, -1, 0, 0, 9, true).any && F.ray(x, y, z, 0, 0, 1, 9, true).any && F.ray(x, y, z, 0, 0, -1, 9, true).any;    // enfermé dans une pièce : invisible de loin
    this.hidden = covers(map); cut(map.boxes, ([x, y, z, w, h, d, r, m, t, fl]) => { if (!(fl & 2)) return; const big = Math.max(w, h, d); this.addBox(x, y, z, w, h, d, r, this.matName(m), t, this.dens, big < .7 || big < 2.6 && inside(x, y + h + .05, z) ? 3 : 7, fl === 2 ? .008 : [...m + t].reduce((s, c) => s * 31 + c.charCodeAt() | 0, 7) % 4 * .0007 + .0021); });
    this.hidden = null; horizon.boxes(this);
    const nm = new THREE.Matrix3(), W = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3(), l = new THREE.Vector3(), ln = new THREE.Vector3(), lm = new THREE.Matrix3();
    const kit = new PropKit((mat, geo, local, base, tint) => {
      if (geo.type === 'BoxGeometry' && mat !== 'glow') return this.propBox(this.matName(mat), geo, W.multiplyMatrices(base, local), local, tone(mat, tint));
      const X = geo.index?.array, q = X ? geo.toNonIndexed() : geo, P = q.attributes.position, N = q.attributes.normal, U = q.attributes.uv, b = this.bucket(this.matName(mat)), c = tone(mat, tint);
      const size = scaleOf(this.matName(mat)), scale = LEAF[mat] || mat === 'ecran' ? 0 : 1 / size, C = geo.type === 'CylinderGeometry' ? geo.parameters : null, cu = C && Math.max(1, Math.round(Math.PI * (C.radiusTop + C.radiusBottom) / size)), cv = C && C.height / size;
      W.multiplyMatrices(base, local); nm.getNormalMatrix(W); lm.getNormalMatrix(local);
      // version allégée : coins déjà présents, reliés autrement
      const T0 = b.l.length; if (geo.far) { const I = geo.index.array, at = new Map(); for (let i = 0; i < I.length; i++) if (!at.has(I[i])) at.set(I[i], T0 + i); b.mask.push([T0 / 3, (T0 + P.count) / 3, 1]); for (const [l, k] of geo.last ? [[geo.far, 2], [geo.last, 4]] : [[geo.far, 6]]) for (let i = 0; i < l.length; i += 3) b.far.push(at.get(l[i]), at.get(l[i + 1]), at.get(l[i + 2]), k); } else if (geo.near) b.mask.push([T0 / 3, (T0 + P.count) / 3, 1]);
      for (let i = 0; i < P.count; i++) {
        l.fromBufferAttribute(P, i).applyMatrix4(local); v.fromBufferAttribute(P, i).applyMatrix4(W); n.fromBufferAttribute(N, i);
        ln.copy(n).applyMatrix3(lm); n.applyMatrix3(nm).normalize();
        const ax = Math.abs(ln.x), ay = Math.abs(ln.y), az = Math.abs(ln.z);
        b.p.push(v.x, v.y, v.z); b.n.push(n.x, n.y, n.z); b.c.push(c.r, c.g, c.b);
        if (!scale) b.u.push(U.getX(i), U.getY(i)); else if (C && Math.abs(N.getY(i)) < .9) b.u.push(U.getX(i) * cu, U.getY(i) * cv); else if (ay > ax && ay > az) b.u.push(l.x * scale, l.z * scale); else if (ax > az) b.u.push(l.z * scale, l.y * scale); else b.u.push(l.x * scale, l.y * scale);
        b.l.push(-1); b.q.push(0, 0); b.v.push(this.nv + (X ? X[i] : i));
      }
      this.nv += X ? geo.attributes.position.count : P.count;
    });
    kit.sky = map.sky; kit.model = (name, x, y, z, r, s, tint = '#ffffff', grey = 0) => {
      const m = model(name); if (!m) return; const c = lin(tint), [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s; W.compose(v.set(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r), l.set(sx, sy, sz)).premultiply(kit.base); nm.getNormalMatrix(W);
      for (const q of m.parts) { const e = (q.mean[0] + q.mean[1] + q.mean[2]) / 3, [gr, gg, gb] = q.mean.map(v => 1 + (Math.min(4, e / v) - 1) * grey), b = this.bucket('@' + q.id), V = [], M = [], base = this.nv; b.metal = q.metal; b.alpha = q.alpha; for (let i = 0; i < q.nv; i++) { V.push(new THREE.Vector3().fromArray(q.P, i * 3).applyMatrix4(W)); M.push(new THREE.Vector3().fromArray(q.N, i * 3).applyMatrix3(nm).normalize()); } this.nv += q.nv; const T0 = b.l.length; if (q.I1 !== q.I) { const at = new Int32Array(q.nv).fill(-1); q.I.forEach((v, i) => { if (at[v] < 0) at[v] = T0 + i; }); b.mask.push([T0 / 3, (T0 + q.I.length) / 3, 1]); for (const [l, k] of [[q.I1, 2], [q.I2, 4]]) for (let i = 0; i < l.length; i += 3) b.far.push(at[l[i]], at[l[i + 1]], at[l[i + 2]], k); } for (const i of q.I) { b.p.push(V[i].x, V[i].y, V[i].z); b.n.push(M[i].x, M[i].y, M[i].z); b.c.push(c.r * gr, c.g * gg, c.b * gb); b.u.push(q.U[i * 2], q.U[i * 2 + 1]); b.l.push(-1); b.q.push(0, 0); b.v.push(base + i); } }
    };
    const small = new THREE.Box3(); cut(map.props, p => {
      const at = new Map(); for (const [n, b] of this.buf) at.set(n, [b.l.length, b.far.length]); kit.build(p); small.makeEmpty(); const got = [];
      for (const [n, b] of this.buf) { const [a, f] = at.get(n) || [0, 0], e = b.l.length; if (e === a) continue; got.push([b, a / 3, e / 3, f]); for (let i = a * 3, q = b.p.a; i < e * 3; i += 3) small.expandByPoint(v.set(q[i], q[i + 1], q[i + 2])); }
      const d = small.min.distanceTo(small.max), c = small.getCenter(v), hide = d < 1.1 || d < 3.4 && inside(c.x, small.max.y + .05, c.z);
      for (const [b, a, e, f] of got) { b.seg.push([a, e, c.x, c.y, c.z]); if (hide) { b.mask.push([a, e, 3]); for (let i = f + 3; i < b.far.length; i += 4) b.far.a[i] &= 3; } }
    });
    for (const b of this.buf.values()) for (const k of ['p', 'n', 'u', 'c', 'l', 'q', 'v', 'far']) b[k] = b[k].seal();
    this.pack();
  }

  // Objet en forme de boîte : ses faces planes prennent leur lumière dans l'image, comme les murs.
  propBox(mat, geo, W, local, c) {
    const b = this.bucket(mat), P = geo.attributes.position, N = geo.attributes.normal, { width: w, height: h, depth: d } = geo.parameters, k = 1 / scaleOf(mat), v = [0, 1, 2, 3].map(() => new THREE.Vector3()), l = [0, 1, 2, 3].map(() => new THREE.Vector3()), n = new THREE.Vector3(), ln = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(W), lm = new THREE.Matrix3().getNormalMatrix(local), dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < 4; i++) { l[i].fromBufferAttribute(P, f * 4 + i).applyMatrix4(local); v[i].fromBufferAttribute(P, f * 4 + i).applyMatrix4(W); } n.fromBufferAttribute(N, f * 4); ln.copy(n).applyMatrix3(lm); n.applyMatrix3(nm).normalize(); if (n.y < -.9 && v[0].y < .02) continue;
      const ax = Math.abs(ln.x), ay = Math.abs(ln.y), az = Math.abs(ln.z), uv = q => ay > ax && ay > az ? [q.x * k, q.z * k] : ax > az ? [q.z * k, q.y * k] : [q.x * k, q.y * k], ci = this.chart(v[2].toArray(), v[3].clone().sub(v[2]).toArray(), v[0].clone().sub(v[2]).toArray(), n.toArray(), ...dim[f], this.dens);
      for (const i of [0, 2, 1, 2, 3, 1]) { b.p.push(v[i].x, v[i].y, v[i].z); b.n.push(n.x, n.y, n.z); b.c.push(c.r, c.g, c.b); b.u.push(...uv(l[i])); b.l.push(ci); b.q.push(i & 1, i < 2 ? 1 : 0); b.v.push(-1); }
    }
  }

  matName(m) { return m === 'asphalt' && this.map.sky === 'night' ? 'wet' : m; }

  // Quadrilatère o + s·a + t·b, enregistré en deux triangles. ci : surface correspondante dans l'image de lumière.
  quad(b, o, a, e, n, c, k, u0, v0, ci, ua = 0, va = 1, ue = 1, ve = 0) {
    const L = Math.hypot(...a), M = Math.hypot(...e);
    const put = (s, t) => { b.p.push(o[0] + a[0] * s + e[0] * t, o[1] + a[1] * s + e[1] * t, o[2] + a[2] * s + e[2] * t); b.n.push(n[0], n[1], n[2]); b.c.push(c[0], c[1], c[2]); b.u.push((u0 + ua * L * s + ue * M * t) * k, (v0 + va * L * s + ve * M * t) * k); b.l.push(ci); b.q.push(s, t); b.v.push(-1); };
    put(0, 0); put(1, 0); put(0, 1); put(1, 0); put(1, 1); put(0, 1);
  }

  // grow : léger débord qui évite le clignotement de deux faces confondues (encadrements de porte contre murs, dalles de teintes différentes)
  addBox(x, y, z, w, h, d, r, m, t, dens = this.dens, mask = 7, grow = 0) {
    const q = tone(m, t || '#ffffff'), c = [q.r, q.g, q.b], co = Math.cos(r), si = Math.sin(r);
    const R = (lx, ly, lz) => [x + lx * co + lz * si, y + ly, z - lx * si + lz * co], D = (lx, ly, lz) => [lx * co + lz * si, ly, -lx * si + lz * co];
    // chaque face : origine, premier axe, second axe, normale (sens anti-horaire), décalage de matière, dimensions ; la matière suit la position dans la map, sans saut entre deux morceaux d'un même mur
    const F = [
      [[-w / 2, 0, d / 2], [w, 0, 0], [0, h, 0], [0, 0, 1], 0, w, h], [[w / 2, 0, -d / 2], [-w, 0, 0], [0, h, 0], [0, 0, -1], 3.3, w, h],
      [[w / 2, 0, d / 2], [0, 0, -d], [0, h, 0], [1, 0, 0], 1.7, d, h], [[-w / 2, 0, -d / 2], [0, 0, d], [0, h, 0], [-1, 0, 0], 5.1, d, h],
      [[-w / 2, h, d / 2], [w, 0, 0], [0, 0, -d], [0, 1, 0], 0, w, d],
    ];
    if (y > .01 || y < -1.2 && this.physics.relief?.void(x, z, this.physics.relief.under) && this.physics.ground(x, z, y - .05) > -20) F.push([[-w / 2, 0, -d / 2], [w, 0, 0], [0, 0, d], [0, -1, 0], 0, w, d]);
    for (const [o, a, e, n, du, L, H] of F) {
      // sols intérieurs : béton lissé et parquet, plutôt que la matière des murs
      const f = n[1] > 0 && w * d > 5 ? { concrete: 'floor', wood: 'planks' }[m] || m : m, O = R(...o), A = D(...a), E = D(...e), N = D(...n);
      const B = this.bucket(f);
      const g = grow, ch = this.chart(g ? O.map((v, i) => v + N[i] * g) : O, A, E, N, L, H, dens), see = this.hidden ? this.hidden(O, A, E, N, L, H) : ALL; if (!see.length) continue;
      if (mask < 7) { const T = B.l.length / 3, e = B.mask.at(-1); if (e && e[1] === T && e[2] === mask) e[1] = T + 2 * see.length; else B.mask.push([T, T + 2 * see.length, mask]); }
      for (const [t0, t1] of see) {
        const k = t1 - t0, p = O.map((v, i) => v + E[i] * t0 + N[i] * g - A[i] / L * g - E[i] / H * g); this.quad(B, p, A.map(v => v * (1 + 2 * g / L)), E.map(v => v * (k + 2 * g / H)), N, c, 1 / scaleOf(f), dot(p, A) / L + du, dot(p, E) / H, ch, 1, 0, 0, 1);
        if (k < 1) for (let i = B.q.length - 11; i < B.q.length; i += 2) B.q.a[i] = t0 + B.q.a[i] * k;
      }
    }
  }

  async finish(progress) {
    const A = this.atlas, ok = this.L && this.L.hash === A.hash, P = ok ? this.L.prop : null; let i = 0; if (this.L && !ok) { console.warn('lumière précalculée périmée : relancer tools/bake.mjs'); this.L = null; this.U.uLm.value = null; }
    if (!ok) { this.U.uSunMap.value = null; }
    if (this.map.relief) { terrain.build(this, P); this.buf.delete('~sol'); }
    const dark = Math.round(Math.sqrt(this.sky.open * .7) * 255), S = 65535;
    for (const [name, b] of this.buf) {
      const N = b.l.length, T = N / 3, glow = name === 'glow'; if (!T) continue; let top = 1; for (const v of b.c) if (v > top) top = v; if (glow) top *= 3.2; const over = top > 1 || glow ? top : 0, tone = (glow ? 3.2 : 1) * S / (over || 1);
      const w = new Int32Array(N * 10), f = new Float32Array(w.buffer), n8 = new Int8Array(w.buffer), u16 = new Uint16Array(w.buffer), u8 = new Uint8Array(w.buffer);
      for (let j = 0; j < N; j++) {
        const o = j * 10; for (let q = 0; q < 3; q++) { f[o + q] = Math.round(b.p[j * 3 + q] * 2048) / 2048 + 0; n8[o * 4 + 20 + q] = Math.round(b.n[j * 3 + q] * 127); u16[o * 2 + 12 + q] = Math.round(b.c[j * 3 + q] * tone); } u16[o * 2 + 15] = S; f[o + 3] = Math.round(b.u[j * 2] * 4096) / 4096 + 0; f[o + 4] = Math.round(b.u[j * 2 + 1] * 4096) / 4096 + 0;
        const c = this.charts[b.l[j]]; let x = 3 / A.w, y = 3 / A.h; if (c) { x = (c.x + .5 + b.q[j * 2] * (c.w - 1)) / A.w; y = (c.y + .5 + b.q[j * 2 + 1] * (c.h - 1)) / A.h; if (!ok) u8.fill(dark, o * 4 + 36, o * 4 + 39); u8[o * 4 + 39] = 255; } else if (P) { const v = b.v[j] * 4; for (let q = 0; q < 4; q++) u8[o * 4 + 36 + q] = P[v + q]; } else { u8.fill(dark, o * 4 + 36, o * 4 + 39); u8[o * 4 + 39] = 255; }
        u16[o * 2 + 16] = Math.round(x * S); u16[o * 2 + 17] = Math.round(y * S);
      }
      // morceaux : un objet reste entier, une construction destructible a les siens
      const X = new Float32Array(T), Y = new Float32Array(T), Z = new Float32Array(T), K = new Uint8Array(T).fill(7), at = new Int32Array(T), wk = b.tags && new Int16Array(T).fill(-1);
      for (let t = 0; t < T; t++) { const q = t * 9; X[t] = (b.p[q] + b.p[q + 3] + b.p[q + 6]) / 3; Y[t] = (b.p[q + 1] + b.p[q + 4] + b.p[q + 7]) / 3; Z[t] = (b.p[q + 2] + b.p[q + 5] + b.p[q + 8]) / 3; }
      for (const [a, e, x, y, z] of b.seg) { X.fill(x, a, e); Y.fill(y, a, e); Z.fill(z, a, e); } for (const [a, e, k] of b.mask) for (let t = a; t < e; t++) K[t] &= k; for (const [a, e, k] of b.tags || []) wk.fill(k, a, e);
      const list = split(T, X, Y, Z, wk); list.forEach((l, k) => { for (const t of l) at[t] = k; }); const g = pack(w, list, over), far = list.map(() => null); for (let j = 0; j < b.far.length; j += 4) (far[at[b.far[j] / 3 | 0]] ||= []).push(j);
      const parts = list.map((l, k) => {
        const lv = [[], [], []], box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const t of l) for (let j = 0; j < 3; j++) { const v = g.idx[t * 3 + j]; for (let q = 0; q < 3; q++) if (K[t] >> q & 1) lv[q].push(v); for (let q = 0; q < 3; q++) { const e = g.P[v * 3 + q]; if (e < box[q]) box[q] = e; if (e > box[q + 3]) box[q + 3] = e; } }
        for (const j of far[k] || []) for (let q = 0; q < 3; q++) if (b.far[j + 3] >> q & 1) lv[q].push(g.idx[b.far[j]], g.idx[b.far[j + 1]], g.idx[b.far[j + 2]]);
        if (!far[k]) { if (lv[1].length === lv[0].length) lv[1] = lv[0]; if (lv[2].length === lv[1].length) lv[2] = lv[1]; } const work = l.work ?? -1; let src = null; if (work >= 0) { const C = new Float32Array(lv[0].length); for (let j = 0; j < C.length; j += 3) for (let q = 0; q < 3; q++) C[j + q] = (g.P[lv[0][j] * 3 + q] + g.P[lv[0][j + 1] * 3 + q] + g.P[lv[0][j + 2] * 3 + q]) / 3; src = { I: lv[0], C }; } return { box, i: lv, work, src };
      });
      (this.meta ||= {})[name] = { metal: b.metal, alpha: b.alpha }; const m = this.material(name); this.disposables.push(m); this.lots.add(name, m, g.at, g.count, parts, { cast: !['glow', 'water', 'paint', this.matName(this.map.ground.m)].includes(name), receive: !glow, order: LEAF[name] ? 2 : name === 'cuve' || name === 'champ' ? 4 : 0 }); this.buf.set(name, { l: [], far: [] });
      progress(++i / this.buf.size); await wait();
    }
    this.used = this.names(); this.buf.clear(); this.charts = []; this.lots.close(); this.lots.walls(this.map.boxes, this.map.works); this.land = this.lots.meshes(); this.grow(); this.scene.onBeforeRender = (R, s, cam) => { this.lots.cull(cam, this.opt.det || 1); this.grass?.update(cam); }; horizon.build(this); this.bakeShadow();
  }

  material(name) {
    const { cheap, tex, rmap } = this.opt, sun = !!cheap, U = this.U;
    const S = (p, o = {}) => { if (!cheap) return land(new THREE.MeshStandardMaterial({ vertexColors: true, ...p }), U, o); const { map = null, side = THREE.FrontSide, alphaTest = 0, alphaToCoverage = false, polygonOffset = false, polygonOffsetFactor = 0 } = p; return land(new THREE.MeshLambertMaterial({ vertexColors: true, map, side, alphaTest, alphaToCoverage, polygonOffset, polygonOffsetFactor }), U, { ...o, patch: null, fine: false, sun }); };
    if (name === 'glow') return new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
    if (name === 'cuve') return liquid(U); if (name === 'champ') return field(U); if (name === 'ecran') return screens(U);
    if (name === 'glass') return S({ roughness: .06, metalness: .4 });
    if (name === 'water') { const t = pbr('water', tex, sun); return S({ map: t.map, normalMap: t.nr, normalScale: new THREE.Vector2(.3, .3), metalness: .1 }); }
    if (name === 'paint') return S({ roughness: .8, polygonOffset: true, polygonOffsetFactor: -2 });
    const zone = !!this.map.relief, snow = this.map.sky === 'arctic' || zone, ms = { alphaTest: .42, alphaToCoverage: !!this.opt.samples, side: THREE.DoubleSide };
    if (LEAF[name]) return S({ map: pbr(name, tex, sun).map, roughness: .72, ...ms }, { leaf: LEAF[name], snow: snow && (!zone || name === 'fir'), zone: zone && name === 'fir' });
    if (name[0] === '@') { const t = pbr(name, tex, sun), o = this.meta[name]; return S({ map: t.map, normalMap: t.nr, roughness: 1, metalness: (o.metal || 0) * .6, ...(o.alpha ? ms : {}) }, { macro: 0, bob: /^@alien/.test(name) ? this.map.bob : null, snow: snow && /boulder|rock/.test(name), zone: zone && /boulder|rock/.test(name) }); }
    if (name === 'hull') { const t = pbr('metal', tex, sun); return S({ map: t.map, normalMap: t.nr, normalScale: new THREE.Vector2(.5, .5), roughness: .6, metalness: .35, side: THREE.DoubleSide }); }
    const t = pbr(name, tex, sun), metal = { facade: .62, metal: .5, corrugated: .35, panel: .1, wet: .05 }[name] || 0, b = name === 'plaster' && !cheap ? { ...pbr('brick', tex), k: scaleOf('plaster') / scaleOf('brick') } : null;
    return S({ map: t.map, normalMap: t.nr, roughness: 1, metalness: metal, side: name === 'cloth' ? THREE.DoubleSide : THREE.FrontSide }, { macro: name === 'cloth' || this.opt.plain ? 0 : scaleOf(name), amp: { panel: .22, metal: .45, corrugated: .4, snow: .3, concrete: .7, plaster: .7 }[name] || 1, rust: { corrugated: .70, metal: .73 }[name] || 0, patch: b, fine: !!rmap && name !== 'tile' });
  }

  // Lumière ambiante à un endroit, pour les personnages et l'arme en main (interpolée dans le volume de sondes).
  probe(x, y, z, out) {
    const L = this.L; if (this.physics.relief?.below(x, y, z) && (y < -.6 || !L)) { const k = this.sky.open; out.fill(0); out[0] = k * .30; out[1] = k * .25; out[2] = k * .19; out[4] = k * .12; out[5] = k * .10; out[6] = k * .07; out[3] = .3; return out; }
    if (!L || y > L.vol0[1] + L.vol0[4] * (L.vol0[7] - 1) + 3) { out.fill(0); out[0] = out[1] = out[2] = this.sky.open * .7; out[3] = out[7] = 1; return out; }
    const [x0, y0, z0, dx, dy, dz, nx, ny, nz] = L.vol0, f = (v, n) => { v = Math.max(0, Math.min(n - 1.001, v)); return [v | 0, v - (v | 0)]; }, [i, u] = f((x - x0) / dx, nx), [j, v] = f((y - y0) / dy, ny), [k, w] = f((z - z0) / dz, nz), q = L.vol, s = this.acc ||= new Float32Array(14); s.fill(0); let tot = 0;
    for (let c = 0; c < 8; c++) { const a = c & 1, b = c >> 1 & 1, e = c >> 2, o = ((k + e) * ny + j + b) * nx * 14 + (i + a) * 14, g = (a ? u : 1 - u) * (b ? v : 1 - v) * (e ? w : 1 - w) * (.002 + q[o + 12] / 255); tot += g; for (let n = 0; n < 3; n++) { const m = (q[o + n] / 255) ** 2 * L.vk; s[n] += m * g; for (let d = 1; d < 4; d++) s[d * 3 + n] += (q[o + d * 3 + n] / 127.5 - 1) * 2 * m * g; } s[13] += q[o + 13] / 255 * g; }
    for (let d = 0; d < 4; d++) for (let n = 0; n < 3; n++) out[d * 4 + n] = s[d * 3 + n] / tot; const lift = this.U.uLift.value; for (let n = 0; n < 3; n++) { out[n] = Math.max(out[n], this.U.uFloor.value); out[n] += lift * Math.exp(-out[n] / lift); }
    out[3] = Math.min(1, (out[0] + out[1] + out[2]) / 3 / this.sky.open); out[7] = s[13] / tot; return out;
  }

  update(t) { this.U.uTime.value = t % 600; this.U.uNear.value = 0; }

  dispose() { this.gone = true; for (const d of this.disposables) d.dispose(); this.env.dispose(); this.sun.shadow.map?.dispose(); this.cache?.dispose(); this.skyU.sky.value?.dispose(); }
}
