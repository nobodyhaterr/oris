// Battle Royale côté joueur : bus, chute, parachute, butin, inventaire, orage, projectiles et mode spectateur.
import * as THREE from 'three';
import { Kit, kitMat, busGeometry, rotorGeometry, chuteGeometry, chestGeometry } from './kit.js';
import { gunMono } from './guns.js';
import { Soldier } from './soldier.js';
import { Hud } from './brhud.js';
import { Voltar, BOSS } from './voltar.js';
import { Gear } from './engins.js';
import { Sites } from './sites.js';

const V3 = THREE.Vector3, P2 = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), T = () => performance.now() / 1000;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), A = new V3(), B = new V3(), S = new V3(), Z = new V3(0, 0, -1);

export const QUAL = [['Brute', '#d3ccba'], ['Réglée', '#57c7a0'], ['Affûtée', '#57a8ff'], ['Prototype', '#ffb43c']];
export const AMMO = { l: 'Munitions légères', m: 'Munitions moyennes', c: 'Cartouches', p: 'Munitions lourdes', f: 'Flèches', o: 'Obus' };
export const HEAL = { ban: 2.6, kit: 5.5 };
const FULL = { l: 270, m: 240, c: 48, p: 40, f: 24, o: 10 };
// Objets tenus en main sans être des armes : même structure que weapons.json pour partager le reste du code.
const item = (name, info) => ({ name, info, cls: 'Objet', slot: 9, item: 1, dmg: 0, head: 1, rpm: 60, auto: 0, mag: 1, reserve: 0, reload: 0, reloadEmpty: 0, hip: 2, ads: 2, kick: 0, side: 0, range: [1, 2, 0], adsTime: .2, move: 1.04, pellets: 1, optics: [] });
export const ITEMS = { ban: item('Bandage', 'Clic : rend 25 points de vie'), kit: item('Trousse de soins', 'Clic : rend toute la vie'), frag: item('Grenade', 'Clic : lancer'), smoke: item('Fumigène', 'Clic : lancer'), trap: item('Piège à ours', 'Clic : poser au sol'), bomb: item('Bombe', 'Clic : coller à un mur, 5 secondes'), grap: item('Grappin', 'Clic : tirer le câble'), jet: item('Jetpack', 'Espace en l’air') };
for (const [k, n] of Object.entries(AMMO)) ITEMS['a_' + k] = item(n, '');
export const optic = (W, w) => { const o = W[w]?.optics[0]; return o === 'scope' || o === 'thermal' ? o : 'iron'; };

const FAR = 74, CAP = 56, SIZE = { ban: 2.6, kit: 1.5, frag: 2.6, smoke: 2.3, trap: 1.7, bomb: 2.3, grap: 1.6, jet: 1.05 }, LOW = { ban: .2, kit: .18, frag: .2, smoke: .22 };

// Lueur au sol sous chaque objet, teintée selon la qualité.
function glowMat(U) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: U.uTime },
    vertexShader: 'attribute vec4 iC; varying vec2 vU; varying vec4 vC; varying float vD; void main() { vU = uv; vC = iC; vec4 v = viewMatrix * instanceMatrix * vec4(position, 1.); vD = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: 'varying vec2 vU; varying vec4 vC; varying float vD; uniform float uTime; void main() { float a = vU.x > 1.5 ? smoothstep(1., .55, vU.y) * .5 * smoothstep(.2, .62, vU.y) + .22 * smoothstep(1., .0, vU.y) : pow(1. - vU.y, 2.2) * (.38 + .08 * sin(uTime * 2. + vU.y * 9.)); gl_FragColor = vec4(vC.rgb * a * vC.a * .6, 1.); }',
  });
}
function glowGeometry() {
  const p = [], u = [], X = [], n = 14; for (let i = 0; i <= n; i++) { const a = i / n * P2, c = Math.cos(a), s = Math.sin(a); p.push(c * .3, 0, s * .3, c * .36, .95, s * .36); u.push(0, 0, 0, 1); if (i < n) X.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); }
  const o = p.length / 3; p.push(0, .02, 0); u.push(2, 0); for (let i = 0; i <= n; i++) { const a = i / n * P2; p.push(Math.cos(a) * .55, .02, Math.sin(a) * .55); u.push(2, 1); if (i < n) X.push(o, o + i + 1, o + i + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(X); return g;
}
// Mur d'orage : nappes sombres qui montent, filets électriques, éclairs brefs.
function stormMat(U, sea = -50) {
  return new THREE.ShaderMaterial({
    defines: { SEA: sea.toFixed(2) }, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uNoise: U.uNoise, uR: { value: 100 }, uTurn: { value: 20 }, uC: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform sampler2D uNoise; uniform float uTime, uR, uTurn; uniform vec2 uC;
      void main() { vec2 d = vW.xz - uC; float a = atan(d.y, d.x) / 6.2831853, t = uTime, D = distance(cameraPosition, vW); vec2 p = vec2(a * uTurn, vW.y * .010);
        float n1 = texture2D(uNoise, p + vec2(t * .010, -t * .030)).r, n2 = texture2D(uNoise, p * vec2(3., 2.4) + vec2(-t * .02, -t * .07) + n1 * .25).a, n3 = texture2D(uNoise, p * vec2(2., .7) + vec2(t * .015, t * .02) + n2 * .10).g;
        float vein = smoothstep(.055, .0, abs(n3 - .5)) * smoothstep(.45, .75, n1), body = smoothstep(.25, .8, n1 * .6 + n2 * .55), top = smoothstep(150., 50., vW.y); if (vW.y < SEA) discard;
        float beat = fract(sin(floor(t * 1.3) * 91.7) * 4375.5), fl = step(.72, beat) * exp(-fract(t * 1.3) * 7.) * smoothstep(.12, .0, abs(fract(a + beat * 7.) - .5));
        vec3 c = mix(vec3(.030, .022, .085), vec3(.16, .12, .42), body) + vec3(.55, .50, 1.9) * vein * 1.1 + vec3(1.2, 1.1, 2.4) * fl * (.3 + body);
        float al = (.30 + .42 * body + vein * .35 + fl * .4) * top * smoothstep(.4, 5., D) * mix(1., .42, smoothstep(60., 360., D)); gl_FragColor = vec4(c, min(.94, al));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
// Colonnes d'air ascendantes devant les tours.
function liftMat(U) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uNoise: U.uNoise },
    vertexShader: 'varying vec2 vU; varying vec3 vW; varying vec3 vN; void main() { vU = uv; vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vU; varying vec3 vW, vN; uniform sampler2D uNoise; uniform float uTime; void main() { float f = 1. - abs(dot(normalize(vN), normalize(cameraPosition - vW))), a = texture2D(uNoise, vec2(vU.x * 2., vW.y * .02 - uTime * .16)).r, b = fract(vW.y * .16 - uTime * .55); float k = (smoothstep(.45, .8, a) * .5 + smoothstep(.08, .0, abs(b - .5)) * .55) * (.25 + f) * smoothstep(1., .92, vU.y); k *= smoothstep(140., 60., distance(cameraPosition, vW)); gl_FragColor = vec4(vec3(.35, .85, 1.) * k * .75, 1.); }',
  });
}

export class Royale {
  constructor(g, room) {
    const w = this.w = g.world; this.g = g; this.a = g.app; this.map = w.map; this.squad = room.squad || 1; this.off = []; this.slots = Array(5).fill(null); this.am = { l: 0, m: 0, c: 0, p: 0, f: 0, o: 0 }; this.sel = -1; this.air = 0; this.place = 0; this.spec = null; this.al = [room.count, room.count]; this.items = new Map(); this.opened = new Set(); this.anim = new Map(); this.shots = new Map(); this.stuck = []; this.pools = {}; this.v = new V3(); this.orbit = { yaw: 0, pitch: -.25, d: 6 }; this.refAt = this.specAt = 0; this.chuteK = 0; this.storm = 0; this.boxes = [];
    const G = this.root = new THREE.Group(); w.scene.add(G); this.mat = kitMat(w); this.imat = kitMat(w, { inst: true }); this.keep(this.mat, this.imat);
    // bus et ses quatre turbines
    this.bus = new THREE.Group(); const hull = new THREE.Mesh(this.keep(busGeometry()), this.mat); this.bus.add(hull); const rot = this.inst(rotorGeometry(), this.imat, 4, this.bus); [[-2.75, -3.3], [2.75, -3.3], [-2.75, 3.3], [2.75, 3.3]].forEach(([x, z], i) => { rot.setMatrixAt(i, M.makeTranslation(x, .95, z)); this.sky(rot, i); rot.iP.setXYZW(i, i, i % 2 ? 34 : -34, 1, 0); }); rot.count = 4; this.bus.visible = false; G.add(this.bus);
    this.chutes = this.inst(chuteGeometry(), kitMat(w, { inst: true, side: THREE.DoubleSide, gloss: .1 }), 48); this.keep(this.chutes.material);
    this.glow = this.inst(glowGeometry(), this.keep(glowMat(w.U)), 220); this.glow.renderOrder = 5;
    this.wall = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(1, 1, 170, 96, 1, true)), this.keep(stormMat(w.U, w.map.water))); this.wall.frustumCulled = false; this.wall.renderOrder = 8; this.wall.visible = false; G.add(this.wall);
    { const l = this.map.lifts || [], gs = l.map(([x, z, r, a, b]) => { const c = new THREE.CylinderGeometry(r, r, b - a, 20, 1, true); c.translate(x, (a + b) / 2, z); return c; }); this.lifts = gs.map(c => { const m = new THREE.Mesh(this.keep(c), this.liftM ||= this.keep(liftMat(w.U))); m.renderOrder = 6; G.add(m); return m; }); }
    this.chest = [1, 2, 3].map(k => chestGeometry(k).map(q => this.inst(q, this.imat, 128)));
    { const k = new Kit(); k.cyl('#a87a48', 0, 0, .36, .006, .72, 'z', .006, 6).cyl('#c9ced2', 0, 0, -.035, .003, .07, 'z', .013, 6); for (let i = 0; i < 3; i++) { const a = i / 3 * P2; k.box('#c43324', Math.sin(a) * .022, Math.cos(a) * .022, .64, .003, .04, .11, 0, 0, -a); } this.arrow = this.inst(k.build(), this.imat, 40); const q = new Kit(); q.ball('#c07a2e', 0, 0, 0, .05, [1, 1, 1.5], .3, 10); this.shell = this.inst(q.build(), this.imat, 12); }
    for (const [i, l] of this.map.loot.entries()) if (l[3]) this.boxes.push({ c: i, x: l[0], y: l[1], z: l[2], k: l[3], r: l[4], open: 0, vis: false });
    this.warm = Object.keys(this.a.W).filter(k => !ITEMS[k]).flatMap(k => [1, 2].map(q => () => gunMono(k, optic(this.a.W, k), 0, 0, q)));
    this.gear = new Gear(this); this.sites = new Sites(this); this.begin(room.b, room); this.hud = new Hud(this);
  }
  keep(...l) { this.off.push(...l); return l[0]; }
  dispose() { this.root.removeFromParent(); for (const o of this.off) o.dispose(); for (const p of Object.values(this.pools)) p.geometry.dispose(); this.actor?.dispose(); this.volt?.dispose(); this.gear.dispose(); this.w.physics.dyn = null; this.hud.dispose(); this.a.audio.beds?.(); }

  // Objet répété : position, lumière (iL) et animation (iP) par exemplaire.
  inst(g, mat, n, parent = this.root) {
    const q = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(g.attributes)) q.setAttribute(k, v); q.setIndex(g.index); const iL = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), iP = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    if (mat.uniforms.uNoise === undefined && !mat.defines?.INST) q.setAttribute('iC', iL); else { q.setAttribute('iL', iL); q.setAttribute('iP', iP); } const o = new THREE.InstancedMesh(q, mat, n); o.iL = iL; o.iP = iP; o.count = 0; o.frustumCulled = false; o.castShadow = o.receiveShadow = false; parent.add(o); this.off.push(q); return o;
  }
  sky(o, i) { const k = this.w.sky.open; o.iL.setXYZW(i, k * .8, k * .85, k * .95, 1); }
  flush(o, n) { o.count = n; o.visible = n > 0; if (n) { o.instanceMatrix.needsUpdate = o.iL.needsUpdate = o.iP.needsUpdate = true; } }

  // ---- manche --------------------------------------------------------------
  begin(b, room) {
    const now = T(); this.ph = b.ph; this.items.clear(); this.opened = new Set(b.open); for (const c of this.boxes) c.open = this.opened.has(c.c) ? 1 : 0; for (const i of b.loot) this.add(i); this.startAt = now + b.left; if (room) this.al = b.al[0] ? b.al : [room.count, room.count]; this.setBus(b.bus); this.setZone(b.zn); this.setBoss(b.v); this.gear.load(b); this.sites.load(b); this.refAt = 0;
  }
  setBoss(v) { this.volt?.dispose(); this.volt = v ? new Voltar(this, v) : null; }
  // Tir contre ce qui n'est pas un joueur.
  hit(o, d, max) { const q = this.volt?.hit(o, d, max), c = this.gear.hit(o, d, q ? q.t : max); return c || q && { ...q, ent: { id: BOSS, metal: 1 } }; }
  struck(e) { if (e.id === BOSS) this.volt.flash = 1; }
  setBus(b) { this.path = b && { ax: b.a[0], az: b.a[1], bx: b.b[0], bz: b.b[1], h: b.h, at: T() - b.t, dur: b.dur }; if (b) { this.path.yaw = Math.atan2(-(b.b[0] - b.a[0]), -(b.b[1] - b.a[1])); } }
  setZone(z) { const now = T(); this.zone = z && { n: z.n, a: z.a, b: z.b, s: now + z.s, e: now + z.e, d: z.d }; }
  circle(now) { const z = this.zone; if (!z) return null; const k = clamp((now - z.s) / (z.e - z.s), 0, 1); return z.a.map((v, i) => v + (z.b[i] - v) * k); }
  add(q) { const [i, w, n, k, x, y, z] = q, o = { i, w, n, q: k, x, y, z, vis: false }; this.items.set(i, o); return o; }

  // ---- inventaire ------------------------------------------------------------
  gun() { const s = this.slots[this.sel]; return s && !ITEMS[s[0]] ? s : null; }
  optic() { const s = this.gun(); return this.g.cur === 'knife' || !s ? 'iron' : s[3] || 'iron'; }
  sync() { const s = this.gun(), a = s && this.g.ammo[s[0]]; if (a) { s[1] = a[0]; this.am[this.a.W[s[0]].ammo] = a[1]; } this.hud.inv(); }
  // Met en main l'emplacement k (-1 : couteau).
  select(k, force) {
    const g = this.g, s = this.slots[k]; if (!s) k = -1; if (k === this.sel && !force && (k >= 0 || g.cur === 'knife')) return; this.stopHeal(); this.sel = k; g.ammo = {}; g.lo = { ...g.lo, sup: s?.[4] || 0, fin: 0 };
    if (s && !ITEMS[s[0]]) g.ammo[s[0]] = [s[1], this.am[this.a.W[s[0]].ammo]]; g.cur = null; g.equip(s ? s[0] : 'knife'); this.hud.inv();
  }
  setInv(m) {
    const g = this.g, old = this.slots, o = old[this.sel], sum = l => l.reduce((n, s) => n + (s ? ITEMS[s[0]] ? s[1] : 100 : 0), 0), more = sum(m.s) > sum(old) || Object.keys(m.a).some(k => m.a[k] > this.am[k]); this.slots = m.s; this.am = m.a; let k = m.k ?? this.sel; const s = m.s[k];
    if (more && !this.quiet) { this.a.audio.click(1900, .24); this.a.audio.tick({ f: 700, f1: 1500, d: .09, g: .16, q: 1.4, at: .03 }); }
    if (k !== this.sel || o?.[0] !== s?.[0]) return this.select(k, true);
    if (s && !ITEMS[s[0]]) { const a = g.ammo[s[0]], w = this.a.W[s[0]]; if (a && s[1] - a[0] > 0 && s[1] - a[0] <= 4 && T() - (g.shotAt || 0) < .5) s[1] = a[0]; g.ammo[s[0]] = [s[1], m.a[w.ammo]]; this.a.ui.weapon(g); if (!s[1] && m.a[w.ammo] && g.reload <= 0) g.later(.1, () => g.alive && g.startReload()); } else if (s) this.a.ui.weapon(g);
    this.hud.inv();
  }
  stopHeal(quiet) { if (!this.heal) return; this.heal = null; if (!quiet) this.a.net.send({ t: 'ux' }); }
  // Clic avec un objet en main.
  use() {
    const g = this.g, s = this.slots[this.sel], A = this.a; if (!s) return; const w = s[0], b = g.body;
    if (w === 'trap' || w === 'bomb' || w === 'grap') return this.gear.use(w);
    if (HEAL[w]) { if (this.heal) return; if (g.hp >= 100) return this.hud.note('Tu es déjà en pleine forme'); this.heal = { t: 0, d: HEAL[w], w }; A.net.send({ t: 'us', k: this.sel }); A.audio.tick({ f: 1800, f1: 700, d: .35, g: .2, q: .7 }); return; }
    if (A.vm.throwT < .9) return; A.vm.throwT = 0; A.audio.pin(); g.ready = Math.max(g.ready, .55); g.later(.26, () => { if (!g.alive || this.slots[this.sel]?.[0] !== w) return; const v = b.dir.clone().multiplyScalar(17); v.y += 3.4; v.x += b.v.x * .5; v.z += b.v.z * .5; A.net.send({ t: 'g', o: b.cam.clone().addScaledVector(b.dir, .35).toArray(), v: v.toArray() }); });
  }
  // Arc et lance-grenades : le serveur fait voler le projectile.
  launch(w, id) {
    const g = this.g, A = this.a, b = g.body, a = g.ammo[id]; if (!A.adm.amm) a[0]--; g.cd += 60 / w.rpm; A.net.send({ t: 'f', w: id, o: b.cam.clone().addScaledVector(b.dir, .3).toArray().map(v => +v.toFixed(3)), d: b.dir.toArray().map(v => +v.toFixed(4)) }); b.kick(w.kick * .0175, w.side * .0175 * (Math.random() - .5)); A.vm.fire(w); A.audio.shot(id, null, 0); this.sync(); A.ui.weapon(g); if (a[1] > 0) g.later(.24, () => g.alive && g.startReload());
  }
  keys(inp) {
    const g = this.g; for (let i = 0; i < 5; i++) if (inp.hit.has('Digit' + (i + 1)) && this.slots[i]) this.select(i); if (inp.hit.has('Digit6')) this.select(-1);
    if (inp.wheel) { const l = [-1, ...this.slots.map((s, i) => s ? i : -9).filter(i => i >= 0)], i = Math.max(0, l.indexOf(this.sel)); this.select(l[(i + (inp.wheel > 0 ? 1 : l.length - 1)) % l.length]); }
    const t = this.aimed, act = inp.hit.has('KeyE') || !inp.pad && inp.hit.has('KeyF');
    if (act && this.gear.mine) { inp.k.delete('KeyE'); this.a.net.send({ t: 'ex' }); }
    else if (act && t) { inp.k.delete('KeyE'); if (t.car) this.a.net.send({ t: 'en', i: t.car.i }); else if (t.c !== undefined) { this.a.net.send({ t: 'op', c: t.c }); this.unlock(t.c); } else { this.a.net.send({ t: 'pk', i: t.i }); t.gone = T(); } this.aimed = null; }
    else if (inp.hit.has('KeyV') || !inp.pad && inp.hit.has('KeyF')) g.quickKnife();
    if (inp.hit.has('KeyR') && this.gun()) g.startReload(); if (inp.hit.has('KeyG')) { const i = this.slots.findIndex(s => s && (s[0] === 'frag' || s[0] === 'smoke')); if (i >= 0) this.select(i); else this.hud.note('Aucune grenade'); }
    if (inp.hit.has('KeyH')) { const i = this.slots.findIndex(s => s?.[0] === 'ban') , j = this.slots.findIndex(s => s?.[0] === 'kit'), k = g.hp <= 50 && j >= 0 ? j : i >= 0 ? i : j; if (k >= 0) { this.select(k); this.use(); } else this.hud.note('Aucun soin'); }
    if (inp.hit.has('KeyN') && this.sel >= 0) this.a.net.send({ t: 'dr', k: this.sel });
  }
  unlock(c) { const b = this.boxes.find(q => q.c === c); if (!b || this.opened.has(c)) return; this.opened.add(c); this.anim.set(c, b); const p = { x: b.x, y: b.y + .4, z: b.z }; if (Math.hypot(b.x - this.a.cam.position.x, b.z - this.a.cam.position.z) < 40) { this.a.audio.tick({ f: 260, f1: 520, d: .3, g: .8, q: 3, pos: p }); this.a.audio.tone(b.k === 3 ? 523 : 392, .5, .22, { pos: p, type: 'triangle', at: .1 }); this.a.audio.tone(b.k === 3 ? 784 : 588, .6, .18, { pos: p, type: 'triangle', at: .2 }); } }

  // Objet ou coffre visé, à portée de main.
  aim() {
    const b = this.g.body, e = b.cam, d = b.dir; let best = null, bs = 1; const now = T();
    const test = (o, x, y, z, k) => { A.set(x - e.x, y - e.y, z - e.z); const L = A.length(), h = Math.hypot(x - b.p.x, z - b.p.z); if (h > 2.5 || Math.abs(y - b.p.y - .6) > 1.9) return; const a = Math.acos(clamp(A.dot(d) / (L || 1), -1, 1)), s = a / k + h * .12; if (a < k && s < bs) { bs = s; best = o; } };
    for (const c of this.boxes) if (!c.lost && !this.opened.has(c.c) && Math.abs(c.x - b.p.x) < 3 && Math.abs(c.z - b.p.z) < 3) test(c, c.x, c.y + .3, c.z, .75);
    for (const o of this.items.values()) if (Math.abs(o.x - b.p.x) < 3 && Math.abs(o.z - b.p.z) < 3 && !(o.gone && now - o.gone < .6)) test(o, o.x, o.y + .3, o.z, .62); if (this.gear.mine) best = null; else if (!best) { const c = this.gear.nearest(b.p); if (c) best = this.carAt = { car: c }; } this.aimed = best;
  }

  // ---- boucle : objets de la map -----------------------------------------------
  scene(dt, cam, now) {
    const c = cam.position, W = this.w, low = this.a.q.low; if (this.warm.length && this.ph !== 'fight') this.warm.pop()();
    for (const [k, b] of this.anim) { b.open = Math.min(1, b.open + dt * 3.2); this.refAt = 0; if (b.open >= 1) this.anim.delete(k); }
    // tout ce qui est derrière un mur est ignoré : quelques vérifications par image suffisent
    const L = this.close || []; for (let n = Math.min(low ? 5 : 10, L.length); n > 0; n--) { const o = L[this.ci = ((this.ci || 0) + 1) % L.length]; if (!o.lit) { o.lit = W.probe(o.x, o.y + .5, o.z, new Float32Array(16)); } const v = Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 9 || W.occ.clear(c.x, c.y, c.z, o.x, o.y + .5, o.z, .3); if (v !== o.vis) { o.vis = v; this.refAt = Math.min(this.refAt, now + .05); } }
    if (now >= this.refAt) { this.refAt = now + .28; this.refill(c, low ? FAR * .7 : FAR); }
    // projectiles
    for (const s of this.shots.values()) { s.v.y -= s.g * dt; s.p.addScaledVector(s.v, dt); s.t += dt; if (s.w === 'gl' && (s.puff = (s.puff || 0) - dt) < 0) { s.puff = .02; this.g.fx.puff.add(s.p.x, s.p.y, s.p.z, 0, .2, 0, .5, .06, .3, .5, .5, .5, .4, 0, 1); } if (s.t > 6) this.shots.delete(s.n); }
    this.stuck = this.stuck.filter(s => s.end > now); { let a = 0, q = 0; const put = (o, i, p, v) => { o.setMatrixAt(i, M.compose(p, Q.setFromUnitVectors(Z, B.copy(v).normalize()), S.set(1, 1, 1))); this.sky(o, i); o.iP.setXYZW(i, 0, 0, 1, 0); }; for (const s of [...this.shots.values(), ...this.stuck]) s.w === 'gl' ? q < 12 && put(this.shell, q++, s.p, s.v) : a < 40 && put(this.arrow, a++, s.p, s.v); this.flush(this.arrow, a); this.flush(this.shell, q); }
    // bus
    const b = this.path, k = b ? (now - b.at) / b.dur : 2; this.bus.visible = !!b && k < 1.12; if (this.bus.visible) { this.bus.position.set(b.ax + (b.bx - b.ax) * k, b.h + Math.sin(now * .9) * .5, b.az + (b.bz - b.az) * k); this.bus.rotation.set(Math.sin(now * .7) * .02 - .05, b.yaw, Math.sin(now * .53) * .035, 'YXZ'); } const bd = this.bus.visible ? this.bus.position.distanceTo(c) : 999; this.a.audio.bed('bus', bd < 160 ? .22 * Math.exp(-bd / 38) : 0, 170 + Math.sin(now * 3) * 8, 'lowpass', 2.5);
    // parachutes
    { let n = 0; const put = (p, yaw, s) => { this.chutes.setMatrixAt(n, M.compose(A.set(p.x, p.y, p.z), Q.setFromEuler(E.set(Math.sin(now * 1.1 + p.x) * .04, yaw, Math.sin(now * .8 + p.z) * .06, 'YXZ')), S.set(s, .35 + .65 * s, s))); this.sky(this.chutes, n); this.chutes.iP.setXYZW(n++, 0, 0, 1, 0); }; for (const e of this.g.ents.values()) { e.chute = e.alive && e.air === 3 ? Math.min(1, (e.chute || 0) + dt * 2.4) : 0; if (e.chute > 0 && n < 47 && now - e.at < .9) put(e.pos, e.yaw, e.chute); } if (this.air === 3 && this.actor) { this.chuteK = Math.min(1, this.chuteK + dt * 2.4); put(this.g.body.p, this.g.body.yaw, this.chuteK); } this.flush(this.chutes, n); }
    this.gear.update(dt, now, now + (this.g.off || 0) - .17, cam); this.sites.update(dt, now, cam);
    this.volt?.update(dt, now, now + (this.g.off || 0) - .17, cam);
    // orage
    const z = this.circle(now); this.wall.visible = !!z && this.ph !== 'wait'; if (z) { const r = Math.max(.05, z[2]), u = this.wall.material.uniforms; this.wall.position.set(z[0], 62, z[1]); this.wall.scale.set(r, 1, r); u.uC.value.set(z[0], z[1]); u.uR.value = r; u.uTurn.value = Math.max(3, Math.round(r * .07)); }
    const out = z && this.ph !== 'wait' && this.air !== 1 && Math.hypot(c.x - z[0], c.z - z[1]) > z[2] ? 1 : 0; this.storm += (out - this.storm) * Math.min(1, dt * 3); this.isOut = !!out; const F = W.scene.fog, f0 = this.fog0 ||= { d: F.density, c: F.color.clone() }; F.density = f0.d * (1 + this.storm * 2.6) + this.sites.fog * .03; F.color.copy(f0.c); if (this.sites.mistC) F.color.lerp(this.sites.mistC, this.sites.fog); F.color.lerp(STORM, this.storm * .8); for (const m of [this.mat, this.imat, this.chutes.material]) m.uniforms.fogDensity.value = F.density; this.a.audio.bed('storm', this.storm * .13, 420 + Math.sin(now * 1.3) * 160, 'bandpass', .8);
  }
  refill(c, R) {
    const by = {}, r2 = R * R, L = this.close = []; let g = 0; const now = T();
    for (const o of this.items.values()) { const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > r2 || Math.abs(o.y - c.y) > 34) { o.vis = false; continue; } L.push(o); if (o.vis && o.lit && !(o.gone && now - o.gone < .6)) (by[o.w] ||= []).push(o); }
    for (const [w, p] of Object.entries(this.pools)) if (!by[w]) this.flush(p, 0);
    for (const [w, l] of Object.entries(by)) {
      let p = this.pools[w]; if (!p) { const G = gunMono(w, optic(this.a.W, w), 0, 0, 2).g.clone(); G.computeBoundingBox(); const b = G.boundingBox; G.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2); p = this.pools[w] = this.inst(G, this.imat, CAP); p.k = SIZE[w] || (w[1] === '_' ? 1.9 : w === 'bow' ? 1.05 : this.a.W[w].slot === 2 ? 1.75 : 1.3); p.up = LOW[w] || (w[1] === '_' ? .13 : .4); }
      const n = Math.min(CAP, l.length); for (let i = 0; i < n; i++) { const o = l[i]; p.setMatrixAt(i, M.compose(A.set(o.x, o.y + p.up, o.z), Q.setFromEuler(E.set(0, 0, w[1] === '_' ? 0 : .22)), S.setScalar(p.k))); p.iL.setXYZW(i, o.lit[0], o.lit[1], o.lit[2], o.lit[7]); p.iP.setXYZW(i, o.i * 1.7 % 6.28, w[1] === '_' ? 1e-4 : .7, p.k, 0); if (w[1] !== '_' && g < 220) { const q = COL[ITEMS[w] ? 4 : o.q]; this.glow.setMatrixAt(g, M.makeTranslation(o.x, o.y, o.z)); this.glow.iL.setXYZW(g++, q.r, q.g, q.b, ITEMS[w] ? .5 : .75 + o.q * .3); } } this.flush(p, n);
    }
    const n = [0, 0, 0]; for (const b of this.boxes) { if (b.lost) continue; const dx = b.x - c.x, dz = b.z - c.z; if (dx * dx + dz * dz > r2 * 1.4 || Math.abs(b.y - c.y) > 34) { b.vis = false; continue; } L.push(b); if (!b.vis || !b.lit) continue; const k = b.k - 1, i = n[k]++, [o, t] = this.chest[k], h = k === 1 ? .4 : .455, d = k === 1 ? -.25 : -.29; Q.setFromEuler(E.set(0, b.r, 0)); o.setMatrixAt(i, M.compose(A.set(b.x, b.y, b.z), Q, S.setScalar(1))); B.set(0, h, d).applyQuaternion(Q).add(A); const e = b.open * b.open * (3 - 2 * b.open); t.setMatrixAt(i, M.compose(B, Q.multiply(QX.setFromAxisAngle(AX, -1.95 * e)), S)); for (const q of [o, t]) { q.iL.setXYZW(i, b.lit[0], b.lit[1], b.lit[2], b.lit[7]); q.iP.setXYZW(i, 0, 0, 1, 0); } if (!this.opened.has(b.c) && g < 220 && k !== 1) { const q = k === 2 ? COL[2] : COL[3]; this.glow.setMatrixAt(g, M.compose(A, Q.identity(), S.set(1.7, 1.2, 1.7))); this.glow.iL.setXYZW(g++, q.r, q.g, q.b, .8); } }
    n.forEach((v, k) => { this.flush(this.chest[k][0], v); this.flush(this.chest[k][1], v); }); this.flush(this.glow, g);
  }

  // ---- caméra et pilotage hors du sol ---------------------------------------------
  // Renvoie vrai quand le mode s'occupe de la caméra (bus, chute, spectateur, victoire).
  frame(dt, cam, inp, now) {
    const drv = this.g.alive && this.g.state === 'play' && this.gear.driver; if (drv) this.gear.drive(dt, cam, inp.on && inp.locked ? inp : null, now);
    this.scene(dt, cam, now); if (drv) { this.a.audio.bed('wind', Math.min(.16, Math.abs(this.gear.mine?.c.v || 0) * .006), 700, 'bandpass', .5); return true; } const g = this.g, S = this.a.S, on = inp.on && inp.locked, play = g.state === 'play', o = this.orbit, k = .0022 * S.sens; this.a.audio.bed('wind', this.air > 1 ? this.air === 2 ? .2 + Math.min(.16, -this.v.y * .005) : .06 : 0, this.air === 2 ? 620 + -this.v.y * 14 : 420, 'bandpass', .5);
    if (g.alive && play && this.air === 1) {
      if (on) { o.yaw -= inp.dx * k; o.pitch = clamp(o.pitch - inp.dy * k * (S.inv ? -1 : 1), -1.25, .6); } const p = this.bus.position; g.outside(cam, p.x, p.y + 1.4, p.z, o.yaw, o.pitch, 15, dt); if (on && (inp.hit.has('Space') || inp.hit.has('KeyE')) && now - this.path.at > this.path.dur * .06) this.a.net.send({ t: 'j' }); return true;
    }
    if (g.alive && play && this.air > 1) { this.dive(dt, cam, on ? inp : null, now); return true; }
    if (this.party && g.state === 'end') { const p = this.party, s = p.sol; if (s) { s.dance('floss', now - p.at); s.root.position.copy(p.p); } else if (p.e) p.p.copy(p.e.pos); o.yaw += dt * .32; g.outside(cam, p.p.x, p.p.y + 1.1, p.p.z, o.yaw, -.1, 3.6, dt); return true; }
    if (g.alive || this.ph === 'wait') return false;
    if (g.corpse && now - g.deadAt < 2.6 && !(on && inp.click[0])) return false;
    // spectateur
    if (on && play) { o.yaw -= inp.dx * k; o.pitch = clamp(o.pitch - inp.dy * k * (S.inv ? -1 : 1), -1.2, .5); if (Math.abs(inp.dx) + Math.abs(inp.dy) > 1) this.freeAt = now + 2.5; if (now - g.deadAt > .8 && (inp.click[0] || inp.click[2])) this.next(inp.click[2] ? -1 : 1); if (inp.hit.has('Space') && this.place && !this.again) { this.again = true; this.a.net.send({ t: 'again' }); } }
    const e = g.ents.get(this.spec); if (e && !(e.info.al === 0)) { const far = now - (e.at || 0) > 1.2 && this.bus.visible; const p = far ? this.bus.position : e.pos; if (now > (this.freeAt || 0) && !far) { const d = ((e.yaw - o.yaw + Math.PI) % P2 + P2) % P2 - Math.PI; o.yaw += d * Math.min(1, dt * 4); o.pitch += (clamp(e.pitch * .5 - .16, -.6, .3) - o.pitch) * Math.min(1, dt * 3); } if (far || e.at) { this.sp ||= new V3().copy(p); this.sp.lerp(p, this.sp.distanceTo(p) > 25 ? 1 : Math.min(1, dt * 14)); g.outside(cam, this.sp.x, this.sp.y + (far ? 1.4 : 1.75), this.sp.z, o.yaw, o.pitch, far ? 15 : 3.3, dt); } } else if (play && now - this.specAt > 1) { this.specAt = now; this.next(1); }
    return true;
  }
  next(d) { const g = this.g, all = [...g.ents.values()].filter(e => e.info.al !== 0), team = all.filter(e => e.info.tm === g.me.tm), l = (team.length ? team : all).sort((a, b) => a.id - b.id); if (!l.length) return; const i = l.findIndex(e => e.id === this.spec), e = l[((i < 0 ? 0 : i + d) + l.length) % l.length]; this.watch(e.id); this.a.net.send({ t: 'spec', id: e.id }); }
  watch(id) { this.spec = id; this.sp = null; this.freeAt = 0; const e = this.g.ents.get(id); if (e) this.orbit.yaw = e.yaw; }
  body() { if (this.actor) return this.actor; const s = this.actor = new Soldier(this.a.S.look, { low: true, cheap: this.a.q.cheap }); s.detail(1); this.w.scene.add(s.root); return s; }
  open() { this.air = 3; this.chuteK = 0; this.a.audio.tick({ f: 300, f1: 900, d: .5, g: .7, q: .6 }); this.a.audio.tick({ f: 160, d: .3, g: .8, type: 'lowpass', at: .1 }); }
  dive(dt, cam, inp, now) {
    const g = this.g, b = g.body, p = b.p, v = this.v, ph = this.w.physics, S = this.a.S, K = c => inp && inp.down(c); if (inp) b.look(inp, S.sens, 1, S.inv); const f = (K('KeyW') ? 1 : 0) - (K('KeyS') ? 1 : 0), s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0), l = Math.hypot(f, s) || 1, sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), chute = this.air === 3;
    const dv = chute ? 0 : clamp((-b.pitch - .4) / .8, 0, 1) * (f > 0 ? 1 : 0), sp = chute ? 10.5 : 14.5 * (1 - dv * .5), q = Math.min(1, dt * (chute ? 1.7 : 1.4)); v.x += ((-sn * f + cs * s) / l * sp - v.x) * q; v.z += ((-cs * f - sn * s) / l * sp - v.z) * q; v.y += ((chute ? f < 0 ? -5 : f > 0 ? -7.2 : -6.3 : -23 - dv * 14) - v.y) * Math.min(1, dt * (chute ? 2.6 : 1.1));
    const G = ph.ground(p.x, p.z, p.y + .6, .16); p.x += v.x * dt; p.z += v.z * dt; ph.push(p, .4, 1.8, 0); if (!chute && (p.y - G < 36 && v.y < -4 || inp?.hit.has('Space') && now - this.jumpAt > .7)) this.open(); p.y += v.y * dt;
    const a = this.body(), gr = Math.max(G, ph.ground(p.x, p.z, p.y + .6, .16)); a.root.position.set(p.x, p.y, p.z); a.root.rotation.y = b.yaw; a.pose(dt, { mx: 0, mz: 0, pitch: 0, sky: chute ? 2 : 1 }); this.w.probe(p.x, p.y + 1, p.z, a.probe.value);
    const o = g.orbit ||= { d: 5 }; void o; g.outside(cam, p.x, p.y + (chute ? 2.2 : 1), p.z, b.yaw, clamp(b.pitch - .12, -1.35, .8), chute ? 7 : 4.6, dt);
    if (p.y <= gr) { p.y = gr; this.land(); } if ((this.sendAt = (this.sendAt || 0) - dt) <= 0 || !this.air) { this.sendAt = .05; this.a.net.send({ t: 's', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +b.yaw.toFixed(3), pitch: +b.pitch.toFixed(3), fl: this.air ? 8 : 0, w: 'knife', a: this.air, k: -1 }); }
  }
  land() { const g = this.g, b = g.body; this.air = 0; this.actor?.dispose(); this.actor = null; g.orbit = null; const pt = clamp(b.pitch, -.5, .5); b.spawn(b.p.x, b.p.y, b.p.z, b.yaw); b.pitch = pt; this.a.vm.land = 1.2; this.a.audio.step(g.floor(b.p), null, 1.4); g.cur = null; g.equip('knife'); this.hud.area(true); }

  // Aides au déplacement : ascenseurs d'air et eau.
  move() { const p = this.g.body.p; let lift = null; for (const [x, z, r, a, b] of this.map.lifts || []) if (!(this.sites.down.size && this.sites.dead([x, z])) && Math.hypot(p.x - x, p.z - z) < r + .25 && p.y > a - 1 && p.y < b + 1.6) lift = b; const wet = this.map.water !== undefined && p.y < this.map.water - .45; return this.gear.help({ lift, wet, slow: (this.heal ? .55 : 1) * (wet ? .62 : 1) }); }
  tick(dt, now) { if (this.heal && (this.heal.t += dt) > this.heal.d + 1) this.heal = null; if (now > (this.aimAt || 0)) { this.aimAt = now + .05; this.aim(); } }

  // ---- messages --------------------------------------------------------------------
  // Renvoie vrai si le message est entièrement traité ici.
  on(m) {
    const g = this.g, A = this.a, now = T(); if (this.volt?.on(m) || this.gear.on(m) || this.sites.on(m)) return true;
    switch (m.t) {
      case 's': if (m.i) { for (const q of m.i[0]) this.add(q); for (const i of m.i[1]) this.items.delete(i); for (const c of m.i[2]) this.unlock(c); this.refAt = 0; } return false;
      case 'wt': this.startAt = now + m.left; return true;
      case 'go': {
        const tm = new Map(m.tm); for (const p of g.players()) { p.tm = tm.get(p.id) ?? p.tm; p.al = 1; } for (const e of g.ents.values()) { e.alive = false; e.buf.length = 0; e.air = 0; e.at = 0; e.dance(); if (e.sol) { e.sol.dead = 0; e.sol.root.visible = false; } }
        g.stopDance(true); this.items.clear(); for (const i of m.loot) this.add(i); this.opened.clear(); for (const c of this.boxes) c.open = 0; this.setBus(m.bus); this.setZone(m.zn); this.setBoss(m.v); this.gear.load(m); this.sites.load(m); this.al = m.al; this.ph = 'fly'; this.refAt = 0; this.slots.fill(null); this.sel = -1; for (const k in this.am) this.am[k] = 0;
        if (tm.has(g.you)) { g.alive = true; g.hp = 100; this.air = 1; g.orbit = null; this.orbit = { yaw: this.path.yaw + .5, pitch: -.32 }; this.place = 0; A.ui.hp(100); } this.hud.inv(); A.audio.cap(true); this.hud.go(); return true;
      }
      case 'jp': { const b = g.body; b.spawn(m.x, m.y, m.z, this.orbit.yaw); b.pitch = clamp(this.orbit.pitch, -.9, -.2); this.air = 2; this.jumpAt = now; g.orbit = null; const y = this.path?.yaw || 0; this.v.set(-Math.sin(y) * 12, -4, -Math.cos(y) * 12); A.audio.tick({ f: 500, f1: 1500, d: .6, g: .5, q: .5 }); return true; }
      case 'vd': { this.volt?.die(m.p); const me = m.id === g.you; if (me) A.pr.gain('VOLTAR vaincu', 800); A.ui.say(me ? 'Tu as vaincu VOLTAR' : `${g.info(m.id)?.n || 'Quelqu’un'} a vaincu VOLTAR`, true); if (me) A.audio.cap(true); return true; }
      case 'pu': { const b = g.body; b.v.x += m.v[0]; b.v.z += m.v[2]; b.v.y = Math.max(b.v.y, m.v[1]); b.ground = false; return true; }
      case 'inv': this.setInv(m); return true;
      case 'no': this.hud.note(m.s); return true;
      case 'ux': { const h = this.heal; this.heal = null; if (m.ok && h) A.audio.tone(660, .18, .12, { type: 'triangle' }); return true; }
      case 'zn': this.setZone(m.zn); this.hud.zone(true); return true;
      case 'al': this.al = m.al; return true;
      case 'out': if (m.place) this.place = m.place; if (m.spec) this.watch(m.spec); if (!g.corpse && !g.alive) g.deadAt = 0; this.hud.out(); return true;
      case 'spec': this.watch(m.id); return true;
      case 'gt': { const e = g.ents.get(m.id); if (e?.vis) A.audio.pin(e.pos); return true; }
      case 'ar': { const w = m.w; this.shots.set(m.n, { n: m.n, w, p: new V3(...m.o), v: new V3(...m.v), g: w === 'bow' ? 9.8 : 13, t: 0 }); const e = g.ents.get(m.id); if (e) { e.sol?.shot(); e.shotAt = now; A.audio.shot(w, { x: m.o[0], y: m.o[1], z: m.o[2] }, 0); } return true; }
      case 'ax': { const s = this.shots.get(m.n); this.shots.delete(m.n); const p = new V3(...m.p); if (!s || s.w === 'gl') return true; const d = s.v.clone().normalize(); if (m.h) { g.fx.blood(p, d); return true; } const h = this.w.physics.ray(p.x - d.x, p.y - d.y, p.z - d.z, d.x, d.y, d.z, 2); if (h.any) { g.fx.impact(p, new V3(h.nx, h.ny, h.nz), h.m === 'ground' ? g.surface(p.x, p.z) : h.m, true); A.audio.impact('wood', p); this.stuck.push({ w: 'bow', p: p.addScaledVector(d, .06 - .0), v: s.v, end: now + 14 }); if (this.stuck.length > 26) this.stuck.shift(); } return true; }
    }
    return false;
  }
  killed(m) { const me = m.v === this.g.you; if (me) { this.stopHeal(true); this.air = 0; this.gear.mine = this.gear.hook = null; this.actor?.dispose(); this.actor = null; this.again = false; this.slots.fill(null); this.sel = -1; } if (this.spec === m.v && !me) this.specAt = T() + 1; }
  end(m) {
    const g = this.g, w = m.board.filter(p => p.pl === 1), me = w.find(p => p.id === g.you), b = g.body; this.air = 0; this.actor?.dispose(); this.actor = null; this.stopHeal(true); this.path = null; this.gear.mine = this.gear.hook = null; if (me) this.place = 1;
    if (me && g.alive0) { const s = this.body(); s.setGun('knife', 'iron', 0, 0); this.w.probe(b.p.x, b.p.y + 1, b.p.z, s.probe.value); s.root.rotation.y = b.yaw; this.party = { sol: s, p: new V3(b.p.x, b.p.y, b.p.z), at: T() }; } else { const e = w.map(p => g.ents.get(p.id)).find(e => e && e.sol && e.at); if (e) { this.party = { e, p: e.pos.clone() }; e.dance('floss'); } } this.orbit = { yaw: b.yaw + Math.PI, pitch: -.1 };
  }
}
const COL = [...QUAL.map(q => new THREE.Color(q[1])), new THREE.Color('#f2efe6')], STORM = new THREE.Color('#2a2348'), QX = new THREE.Quaternion(), AX = new V3(1, 0, 0);
