// Une partie : entités distantes, armes, dégâts et réactions aux messages du serveur.
import * as THREE from 'three';
import { Body, FL } from './player.js';
import { Soldier } from './soldier.js';
import { Effects } from './effects.js';
import { OPTICS } from './guns.js';
import { DANCE } from './dances.js';
import { Royale, optic } from './royale.js';
import { shot as skinShot, kill as skinKill, draw as skinDraw } from './skinsound.js';

const V3 = THREE.Vector3, rad = THREE.MathUtils.degToRad, wrap = a => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ro = new V3(), rd = new V3(), tmp = new V3(), nor = new V3(), ball = new THREE.Sphere(new V3(), 1.5), proj = new THREE.Matrix4();

class Entity {
  constructor(info, game) { this.id = info.id; this.g = game; this.buf = []; this.alive = false; this.pos = new V3(); this.vel = new V3(); this.yaw = this.pitch = 0; this.fl = 0; this.w = info.lo.p; this.stepN = 0; this.visT = this.visAt = 0; this.skip = 0; this.vis = false; this.probeAt = Math.random() * .3; this.seen = 0; this.set(info); if (info.em) this.dance(info.em[0], info.em[1]); }
  dance(id, since = 0) { this.em = id && DANCE[id] ? { id, at: performance.now() / 1000 - since } : null; this.tune?.stop(); this.tune = null; }
  set(info) { this.info = info; if (this.sol) this.sol.setLook(info.look); }
  ensure() { if (!this.sol) { this.sol = new Soldier(this.info.look, { low: true, cheap: this.g.app.q.cheap }); this.g.world.scene.add(this.sol.root); } return this.sol; }
  gun(w) { if (this.g.br) { this.w = w; return this.ensure().setGun(w, optic(this.g.app.W, w), 0, 0, this.info.sk?.[w]); } const lo = this.info.lo, main = w === lo.p; this.w = w; this.ensure().setGun(w, w === 'knife' ? 'iron' : main ? lo.po : lo.so, w === 'knife' ? 0 : lo.sup, lo.fin, this.info.sk?.[w]); }
  spawn(m) { this.info.lo = m.lo; this.buf.length = 0; this.alive = true; this.dance(); this.ensure().revive(); this.g.fx.fin.forget(this.sol); this.gun(m.lo.p); this.pos.set(m.x, m.y, m.z); this.yaw = m.yaw; this.sol.root.visible = true; this.sol.root.position.copy(this.pos); }
  // Vrai si au moins un point autour du soldat est visible depuis la caméra (marge de 0,75 m).
  peek(c) {
    const p = this.pos, dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1, sx = -dz / l * .75, sz = dx / l * .75, o = this.g.world.occ;
    for (const y of [1.7, .95, .2]) for (const k of [0, 1, -1]) if (o.clear(c.x, c.y, c.z, p.x + sx * k, p.y + y, p.z + sz * k, .2)) return true; return false;
  }
  // Faut-il le dessiner ? Hors champ ou entièrement caché par un mur : non.
  see(dt, c, d) {
    if (this.far) return false; const q = this.g.app.q; if (d < (q.dyn ? 16 : 6)) return true; ball.center.set(this.pos.x, this.pos.y + .9, this.pos.z);
    if (!this.g.frus.intersectsSphere(ball)) { this.visT = this.visAt = 0; return false; }
    this.visT -= dt; if ((this.visAt -= dt) <= 0) { this.visAt = .07; if (this.peek(c)) this.visT = .4; } return this.visT > 0;
  }
  show(v) { const r = this.sol.root; if (v === (r.parent !== null)) return; if (v) this.g.world.scene.add(r); else r.removeFromParent(); }
  update(dt, t, cam) {
    const S = this.sol; if (!S) return; if (this.g.br && this.alive && performance.now() / 1000 - (this.at || 0) > .9) { this.show(false); this.vis = false; return; }
    if (!this.alive) { this.show(true); if (S.dead && S.dead < 14) { if (S.dead < 1.2) S.pose(dt, { mx: 0, mz: 0, pitch: 0 }); else S.dead += dt; const g = this.g.world.physics.ground(this.pos.x, this.pos.z, this.pos.y + .3); this.pos.y += (g - this.pos.y) * Math.min(1, dt * 8); S.root.position.copy(this.pos); } else S.root.visible = false; return; }
    const b = this.buf; while (b.length > 2 && b[1][0] <= t) b.shift(); if (!b.length) return;
    const a = b[0], c = b[1] || a, k = c === a ? 1 : clamp((t - a[0]) / (c[0] - a[0]), 0, 1.25); let px = this.pos.x, pz = this.pos.z;
    this.pos.set(a[1] + (c[1] - a[1]) * k, a[2] + (c[2] - a[2]) * k, a[3] + (c[3] - a[3]) * k); this.yaw = a[4] + wrap(c[4] - a[4]) * k; this.pitch = a[5] + (c[5] - a[5]) * k; this.fl = c[6]; this.air = c[8]; if (c[7] !== this.w) this.gun(c[7]); const on = this.g.br?.sites.ride(this, t); if (on) { px = on.x; pz = on.z; }
    if (dt > 0) { const f = Math.min(1, dt * 12); this.vel.x += ((this.pos.x - px) / dt - this.vel.x) * f; this.vel.z += ((this.pos.z - pz) / dt - this.vel.z) * f; if (this.vel.lengthSq() > 150) this.vel.set(0, 0, 0); }
    const seat = this.g.br?.gear.place(this); S.root.position.copy(this.pos); if (seat) this.g.br.gear.quat(seat.c, S.root.quaternion); else S.root.rotation.set(0, this.yaw, 0); if (seat) { this.vel.set(0, 0, 0); if (seat.n) S.root.quaternion.multiply(turn.setFromAxisAngle(YAX, wrap(this.yaw - seat.c.yaw))); } const s = Math.sin(this.yaw), o = Math.cos(this.yaw), d = cam.distanceTo(this.pos);
    const q = this.g.app.q, vis = this.see(dt, cam, d), z = d * this.g.zoomK, sp = Math.hypot(this.vel.x, this.vel.z); this.show(vis); this.vis = vis; this.rl -= dt;
    const every = z < q.pose[0] ? 1 : z < q.pose[1] ? 2 : 3, late = (this.skipDt || 0) + dt;
    if (this.em) { const e = this.em, since = performance.now() / 1000 - e.at; if (d < 45 && !this.tune) this.tune = this.g.app.audio.music(e.id, { x: this.pos.x, y: this.pos.y + 1.2, z: this.pos.z }, since); else if (d > 55 && this.tune) { this.tune.stop(); this.tune = null; } if (vis) { S.detail(z < q.lod[0] ? 1 : z < q.lod[1] ? 2 : 3); S.dance(e.id, since); this.skipDt = 9; } }
    else if (!vis) { S.idle(dt, sp); this.skipDt = 9; this.skip = 0; }
    else { S.detail(z < q.lod[0] ? 1 : z < q.lod[1] ? 2 : 3); if (++this.skip < every && this.skipDt < 9) this.skipDt = late; else { this.skip = 0; this.skipDt = 0; S.pose(Math.min(late, .1), { ride: seat && { k: seat.c.k, drv: !seat.n }, steer: seat?.c.st, mx: this.vel.x * o - this.vel.z * s, mz: -this.vel.x * s - this.vel.z * o, pitch: this.pitch, crouch: this.fl & FL.CROUCH, sprint: this.fl & FL.SPRINT, air: this.fl & FL.AIR, slide: this.fl & FL.SLIDE, sky: this.air > 1 ? this.air - 1 : 0, ads: this.fl & FL.ADS, reload: this.fl & FL.RELOAD || this.rl > 0, lean: this.fl & FL.LEANL ? -1 : this.fl & FL.LEANR ? 1 : 0 }); } }
    if (!(this.fl & FL.SLIDE)) this.slid = false; else if (!this.slid) { this.slid = true; if (d < 26) this.g.app.audio.slide(this.g.floor(this.pos), this.pos); }
    const n = Math.floor(S.phase * 2); if (n !== this.stepN) { this.stepN = n; if (!seat && S.spd > 2.6 && !(this.fl & (FL.AIR | FL.SLIDE)) && d < 26) this.g.app.audio.step(this.g.floor(this.pos), this.pos, this.fl & FL.CROUCH ? .25 : S.spd > 5 ? 1.7 : 1.1); }
    if (vis && (this.probeAt -= dt) < 0) { this.probeAt = .22; this.g.world.probe(this.pos.x, this.pos.y + 1.1, this.pos.z, S.probe.value); }
    if (this.g.therm) { const v = S.probe.value; v.fill(0); v[0] = v[1] = v[2] = 14; this.probeAt = 0; }
  }
  dispose() { this.tune?.stop(); this.sol?.dispose(); }
}

export class Game {
  constructor(app) { this.app = app; this.body = new Body(); this.ents = new Map(); this.nades = new Map(); this.alive = false; this.fov = 80; this.shake = 0; this.spread = 0; this.frus = new THREE.Frustum(); this.zoomK = 1; }

  enter(room, you, world) {
    this.fx?.dispose(); this.world = world; this.room = room; this.you = you; this.fx = new Effects(world, this.app.q); this.fx.onShell = p => this.app.audio.casing(p);
    this.app.pr.begin(room); this.body.endur = room.mode === 'br' ? 24 : 10; this.body.souffle = 1; this.body.tired = false; this.ents.clear(); for (const n of this.nades.values()) n.parent?.remove(n); this.nades.clear(); this.alive = false; this.state = room.state; this.endAt = performance.now() / 1000 + room.left; this.scores = room.scores; this.pts = room.pts; this.me = null; this.killer = null; this.off = null;
    for (const p of room.players) this.join(p); for (const s of room.smokes || []) this.fx.smoke(new V3(s[0], s[1], s[2]), s[3]); this.app.vm.attach(world); this.app.vm.setLook(this.app.S.look); this.alive0 = false; this.orbit = null; if (room.mode === 'br') this.br = new Royale(this, room); this.app.ui.hud(this); this.deadAt = performance.now() / 1000; this.view = this.app.spot(world.map.id);
  }
  leave() { this.br?.dispose(); this.br = null; this.setTherm(false); for (const n of this.nades.values()) n.parent?.remove(n); this.nades.clear(); this.tasks = null; for (const e of this.ents.values()) e.dispose(); this.ents.clear(); this.corpse?.dispose(); this.corpse = null; this.stopDance(true); this.alive = false; }
  join(p) { if (p.id === this.you) { this.me = p; return; } this.ents.get(p.id)?.dispose(); this.ents.set(p.id, new Entity(p, this)); }
  foe(i) { return i.tm !== this.me.tm; }
  info(id) { return id === this.you ? this.me : this.ents.get(id)?.info; }
  players() { return [this.me, ...[...this.ents.values()].map(e => e.info)].filter(Boolean); }
  floor(p) { const m = this.world.physics.ray(p.x, p.y + .4, p.z, 0, -1, 0, 1.2).m; return m === 'ground' || !m ? this.surface(p.x, p.z) : ['plaster', 'brick', 'rock', 'tile', 'paving'].includes(m) ? 'concrete' : m; }
  surface(x, z) { if (this.world.map.relief) return this.ground(x, z); const f = this.world.floors ||= this.world.map.boxes.filter(b => !(b[9] & 1) && b[4] <= .06 && b[1] < .1); for (const b of f) if (Math.abs(x - b[0]) < b[3] / 2 && Math.abs(z - b[2]) < b[5] / 2) return ['tile', 'paving', 'asphalt'].includes(b[7]) ? 'concrete' : b[7]; const g = this.world.map.ground.m; return g === 'asphalt' ? 'wet' : g; }

  // Grande map : matière du sol sous un point (route, sable, neige, cendre, herbe).
  ground(x, z) {
    const W = this.world, R = W.physics.relief, m = W.ground?.mask?.image, r = W.map.relief, i = clamp(Math.round((x + R.hx) / R.s), 0, R.n - 1), j = clamp(Math.round((z + R.hz) / R.s), 0, R.m - 1), o = (j * R.n + i) * 3, k = n => r.z.charCodeAt(o + n) - 48; if (R.h(x, z) < W.map.water - .1) return 'water';
    if (m) { const q = m.width / (R.hx * 2), u = clamp((x + R.hx) * q | 0, 0, m.width - 1), v = clamp(z * q + m.height / 2 | 0, 0, m.height - 1), e = (v * m.width + u) * 4; if (m.data[e] > 126 || m.data[e + 3] > 126) return 'concrete'; } return k(1) > 4 ? 'snow' : k(0) > 4 || k(2) > 5 || R.h(x, z) < .1 ? 'sand' : 'grass';
  }
  setTherm(v) { v = !!v; if (v === !!this.therm) return; this.therm = v; this.app.R.domElement.style.filter = v ? 'grayscale(1) contrast(1.25)' : ''; }

  // ---- danses ------------------------------------------------------------
  startDance(id) {
    const b = this.body, A = this.app; if (!this.alive || !b.ground || b.mantle || b.slide > 0) return; this.stopDance(true); A.ui.target(''); A.input.auto.clear(); this.reload = 0; A.vm.reload = null; this.ads = false; b.v.x = b.v.z = 0;
    const s = this.actor = new Soldier(A.S.look, { low: true, cheap: A.q.cheap }), now = performance.now() / 1000; s.detail(1); s.root.position.set(b.p.x, b.p.y, b.p.z); s.root.rotation.y = b.yaw; this.world.scene.add(s.root); this.world.probe(b.p.x, b.p.y + 1.1, b.p.z, s.probe.value);
    this.em = { id, at: now }; this.orbit = { yaw: b.yaw + Math.PI, pitch: -.12, d: .6 }; this.tune = A.audio.music(id, { x: b.p.x, y: b.p.y + 1.2, z: b.p.z }, 0); A.net.send({ t: 'em', d: id });
  }
  stopDance(silent) { if (!this.em) return; this.em = null; this.tune?.stop(); this.tune = null; this.actor?.dispose(); this.actor = null; if (!silent) this.app.net.send({ t: 'em', d: '' }); }
  // Caméra extérieure autour d'un point, qui se rapproche devant un mur.
  outside(cam, x, y, z, yaw, pitch, dist, dt) {
    const o = this.orbit ||= { d: dist }, c = Math.cos(pitch), bx = Math.sin(yaw) * c, by = -Math.sin(pitch), bz = Math.cos(yaw) * c, free = Math.max(.35, Math.min(dist, this.world.physics.ray(x, y, z, bx, by, bz, dist + .35).t - .3));
    o.d += (free - o.d) * (free < o.d ? 1 : Math.min(1, dt * 7)); cam.position.set(x + bx * o.d, Math.max(.2, y + by * o.d), z + bz * o.d); cam.rotation.set(pitch, yaw, 0, 'YXZ'); this.world.U.uNear.value = o.d + 1.2;             // les feuilles entre la caméra et le personnage s'effacent
  }
  // Roue des danses : B ouvre, la souris choisit, un clic (ou relâcher B) valide.
  wheel(inp) {
    const ui = this.app.ui, w = this.pick; if (inp.hit.has('KeyB')) { if (w) return this.closeWheel(); this.pick = { x: 0, y: 0, at: performance.now(), i: -1 }; ui.wheel(true); return; }
    if (!w) return; const L = Math.hypot(w.x += inp.dx, w.y += inp.dy), n = ui.dances.length; if (L > 110) { w.x *= 110 / L; w.y *= 110 / L; } if (L > 34) w.i = Math.round((Math.atan2(w.x, -w.y) / (2 * Math.PI) + 1) * n) % n; for (let i = 0; i < n; i++) if (inp.hit.has('Digit' + (i + 1))) { w.i = i; w.go = true; } ui.wheelAt(w.i, w.x, w.y);
    const held = performance.now() - w.at > 260; if (inp.click[0] || inp.tap || w.go || w.held && !inp.k.has('KeyB')) { const d = ui.dances[w.i]; this.closeWheel(); if (d) this.startDance(d.id); } else if (inp.click[2] || inp.hit.has('Escape')) this.closeWheel(); w.held = held && inp.k.has('KeyB');
    inp.dx = inp.dy = inp.wheel = 0; inp.fire = inp.tap = inp.aim = false; for (let i = 1; i <= 9; i++) inp.hit.delete('Digit' + i);
  }
  closeWheel() { this.pick = null; this.app.ui.wheel(false); }

  // ---- armes -----------------------------------------------------------
  get wd() { return this.app.W[this.cur]; }
  optic() { if (this.br) return this.br.optic(); const l = this.lo; return this.cur === 'knife' ? 'iron' : this.cur === l.p ? l.po : l.so; }
  equip(id) { if (id === this.cur || !this.app.W[id]) return; this.prev = this.cur; this.cur = id; this.reload = 0; this.ready = .3; this.ads = false; this.app.vm.setGun(id, this.optic(), id === 'knife' ? 0 : this.lo.sup, this.lo.fin, this.app.S.ret, this.app.S.retc, this.app.skinOf(id)); this.app.audio.click(1500, .2); skinDraw(this.app.audio, this.app.skinOf(id)); this.app.ui.weapon(this); }
  spawnMe(m) {
    const S = this.app.S; this.me.lo = this.lo = m.lo; this.me.al = 1; this.body.spawn(m.x, m.y, m.z, m.yaw); this.alive = true; this.hp = 100; this.nade = 2; this.cur = null; this.cd = 0; this.killer = null; this.corpse?.dispose(); this.corpse = null; this.burst = 0;
    this.ammo = {}; for (const w of [m.lo.p, m.lo.s]) if (w !== 'knife') this.ammo[w] = [this.app.W[w].mag, this.app.W[w].reserve]; this.app.vm.setLook(S.look); this.equip(m.lo.p); this.app.ui.spawned(this); this.app.input.clear();
  }

  startReload() { const a = this.ammo[this.cur], w = this.wd; if (!a || this.reload > 0 || a[0] >= w.mag || a[1] <= 0) return; const d = a[0] ? w.reload : w.reloadEmpty; this.reload = this.reloadD = d; this.emptied = !a[0]; this.app.vm.startReload(d, !a[0], w.shell); this.app.net.send({ t: 'rl' }); const A = this.app.audio, id = this.cur; if (w.shell) A.mech(id, 1, d * .5); else { A.mech(id, 0, d * .16); A.mech(id, 1, d * .56); if (!a[0]) A.mech(id, 2, d * .84); } }
  finishReload() { const a = this.ammo[this.cur], w = this.wd; if (!a) return; if (this.br) { this.app.net.send({ t: 'rd' }); this.later(0, () => this.br?.sync()); } if (w.shell) { a[0]++; a[1]--; this.app.ui.weapon(this); if (a[0] < w.mag && a[1] > 0 && !this.app.input.fire) { this.reload = this.reloadD = w.reload; this.app.vm.startReload(w.reload, false, 1); this.app.audio.mech(this.cur, 1, w.reload * .5); } else if (this.emptied) this.app.audio.mech(this.cur, 2, .05); } else { const n = Math.min(w.mag - a[0], a[1]); a[0] += n; a[1] -= n; this.app.ui.weapon(this); } }

  // Rayon contre le décor puis les adversaires.
  trace(o, d, max) { const h = this.world.physics.ray(o.x, o.y, o.z, d.x, d.y, d.z, max), r = { t: h.t, any: h.any, m: h.m, n: new V3(h.nx, h.ny, h.nz) }; for (const e of this.ents.values()) if (e.alive && e.sol && this.foe(e.info)) { tmp.copy(e.pos).sub(o); const k = tmp.dot(d); if (k < -2 || k > r.t + 2 || tmp.lengthSq() - k * k > 6) continue; const q = e.sol.hit(o, d, r.t); if (q) { r.t = q.t; r.ent = e; r.part = q.part; } } const q = this.br?.hit(o, d, r.t); if (q) { r.t = q.t; r.ent = q.ent; r.part = q.part; } return r; }

  wound(e, p, d) { if (!e.metal) return this.fx.blood(p, d); this.br.struck(e); this.fx.impact(p, d.clone().negate(), 'metal', true); this.app.audio.impact('metal', p); }

  shoot() {
    const w = this.wd, id = this.cur, A = this.app, vm = A.vm, b = this.body, ads = vm.ads > .75, a = this.ammo[id];
    if (id === 'knife') return this.stab(); if (a[0] <= 0) { A.audio.dry(id); this.cd = .25; if (a[1] > 0) this.startReload(); return; }
    this.shotAt = performance.now() / 1000; if (w.proj) return this.br?.launch(w, id);
    if (!A.adm.amm) a[0]--; this.br?.sync(); this.cd += 60 / w.rpm; this.burst++; const skin = A.skinOf(id), ends = [], hits = [], mv = Math.min(1, b.speed / 5), base = ads ? w.ads + mv * .5 : w.hip * (b.crouch ? .72 : 1) * (1 + mv * .55 + (b.ground ? 0 : 1.1)) + this.spread, sp = rad(base) * (w.pellets > 1 && !ads ? 1 : .8);
    ro.copy(b.cam); const X = new V3(1, 0, 0).applyQuaternion(b.quat), Y = new V3(0, 1, 0).applyQuaternion(b.quat), mz = this.scoped ? b.cam.clone().addScaledVector(b.dir, 4).addScaledVector(Y, -.12) : this.muzzle();
    for (let i = 0; i < w.pellets; i++) {
      const q = Math.random() * 6.283, s = Math.tan(sp) * Math.sqrt(Math.random()); rd.copy(b.dir).addScaledVector(X, Math.cos(q) * s).addScaledVector(Y, Math.sin(q) * s).normalize(); const r = this.trace(ro, rd, 220), p = new V3().copy(ro).addScaledVector(rd, r.t); ends.push([+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]);
      if (r.ent) { hits.push([r.ent.id, r.part, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]); this.wound(r.ent, p, rd); } else if (r.any) { const m = r.m === 'ground' ? this.surface(p.x, p.z) : r.m; this.fx.impact(p, r.n, m, false, skin); if (i < 2) A.audio.impact(m, p); } if (i % 3 === 0 && this.burst % (w.auto ? 2 : 1) === 0 || w.pellets > 1) this.fx.tracer(mz, p, skin);
    }
    A.net.send({ t: 'f', w: id, o: [+ro.x.toFixed(3), +ro.y.toFixed(3), +ro.z.toFixed(3)], e: ends, h: hits });
    const k = (ads ? 1 : .8) * (b.crouch ? .78 : 1), grow = w.auto ? Math.min(1.25, .7 + this.burst * .07) : 1; if (!A.adm.ch.has('calm')) b.kick(rad(w.kick) * k * grow, rad(w.side) * k * (Math.sin(this.burst * .9 + 1) * .9 + (Math.random() - .5)));
    this.spread = Math.min(w.hip * .9, this.spread + w.hip * .16); vm.fire(w); this.shake = Math.max(this.shake, w.kick * .06); A.audio.shot(id, null, this.lo.sup && id !== 'm870'); skinShot(A.audio, skin, null, this.lo.sup); if (!this.lo.sup) this.fx.light(mz.clone().addScaledVector(b.dir, .4), 9, 10); const bolt = w.bolt || w.pump; if (bolt) A.audio.mech(id, 2, w.bolt ? .3 : .2);
    this.later(bolt ? .3 : 0, () => { if (!vm.eject || this.scoped) return; const p = vm.eject.clone().add(b.cam).addScaledVector(b.dir, .22).addScaledVector(X, vm.ads * .09); this.fx.shell(p, new V3().copy(X).multiplyScalar(rnd(1.4, 2.6)).addScaledVector(Y, rnd(1, 2.2)).addScaledVector(b.dir, rnd(-.6, .2))); }); A.ui.weapon(this);
    if (a[0] === 0 && a[1] > 0) this.later(.28, () => this.alive && this.startReload());
  }
  muzzle() { const b = this.body, q = b.quat.clone().invert(), m = this.app.vm.muzzle.clone().applyQuaternion(q), k = Math.tan(rad(this.fov / 2)) / Math.tan(rad(this.app.vm.cam.fov / 2)); m.x *= k; m.y *= k; return m.applyQuaternion(b.quat).add(b.cam); }
  stab() { if (this.app.vm.stab < .55) return; this.app.vm.stab = 0; this.cd = .7; this.app.audio.tick({ f: 900, f1: 2400, d: .14, g: .3, q: 1 }); this.later(.13, () => { if (!this.alive) return; const b = this.body, r = this.trace(b.cam, b.dir, 2.5); let h = []; if (r.ent) { const p = new V3().copy(b.cam).addScaledVector(b.dir, r.t); h = [[r.ent.id, 'b', p.x, p.y, p.z]]; this.wound(r.ent, p, b.dir); this.app.audio.tick({ f: 420, d: .1, g: .6, type: 'lowpass' }); } else if (r.t < 2.4) { const p = new V3().copy(b.cam).addScaledVector(b.dir, r.t); this.fx.impact(p, r.n, r.m, true); this.app.audio.impact(r.m, p); } this.app.net.send({ t: 'f', w: 'knife', o: b.cam.toArray(), e: [], h }); }); }
  quickKnife() { if (this.cur === 'knife') return this.stab(); const back = this.cur; this.equip('knife'); this.app.vm.eq = .8; this.ready = 0; this.stab(); this.later(.62, () => this.alive && this.cur === 'knife' && this.equip(back)); }
  toss() { if (this.nade <= 0 || this.reload > 0 || this.app.vm.throwT < .9) return; this.nade--; this.app.vm.throwT = 0; this.app.audio.pin(); this.ready = Math.max(this.ready, .55); this.later(.26, () => { if (!this.alive) return; const b = this.body, v = b.dir.clone().multiplyScalar(16); v.y += 3.4; v.x += b.v.x * .5; v.z += b.v.z * .5; const o = b.cam.clone().addScaledVector(b.dir, .35); this.app.net.send({ t: 'g', o: o.toArray(), v: v.toArray() }); }); this.app.ui.weapon(this); }
  later(s, f) { (this.tasks ||= []).push([s, f]); }

  // ---- boucle ------------------------------------------------------------
  update(dt, cam) {
    const A = this.app, S = A.S, inp = A.input, b = this.body, ph = this.world.physics, now = performance.now() / 1000; if (!this.me) return;
    if (this.tasks) { const due = []; this.tasks = this.tasks.filter(t => (t[0] -= dt) > 0 || (due.push(t), false)); for (const t of due) t[1](); }
    const play = this.alive && this.state === 'play'; let zoom = 1; const want = S.fov;
    if (this.pick && !(play && inp.locked && inp.on)) this.closeWheel(); if (play && inp.on && inp.locked && !this.br?.air && !this.br?.gear.mine) this.wheel(inp); if (this.em && (!play || !this.pick && (inp.tap || inp.click[2] || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'KeyG', 'KeyV', 'KeyR', 'KeyQ', 'KeyE'].some(k => inp.hit.has(k))))) { this.stopDance(); inp.fire = inp.tap = false; inp.click.fill(false); }
    const away = this.br?.frame(dt, cam, inp, now); this.third = !!this.em || !!away; if (away) { this.scoped = false; this.setTherm(false); } else if (play && this.em) this.danceFrame(dt, cam, inp);
    else if (play) {
      const w = this.wd, op = this.optic(), active = inp.on && inp.locked; this.br?.sites.carry(b); const help = this.br?.move(); this.br?.tick(dt, now); this.ready -= dt; this.cd = Math.max(this.cd - dt, -.02);
      this.ads = active && inp.aim && this.cur !== 'knife' && !w.item && this.reload <= 0 && !b.mantle && this.ready < .1; const z = OPTICS[op][1], big = op === 'acog' || op === 'scope' || op === 'thermal'; zoom = 1 + (z - 1) * Math.pow(A.vm.ads, 1.5); if (big && A.vm.ads < .82) zoom = 1 + A.vm.ads * .25;
      const fovR = Math.tan(rad(this.fov / 2)) / Math.tan(rad(want / 2)); if (active) b.look(inp, S.sens, zoom > 1.1 ? fovR * S.adsSens : 1, S.inv);
      A.adm.frame(this, dt, active); if (A.adm.speed > 1 || A.adm.ch.has('fly')) b.souffle = 1;
      b.move(dt, inp, ph, { fly: A.adm.ch.has('fly') && !help?.hold, ads: this.ads, busy: this.reload > 0 && !w.shell || inp.fire && this.cd > 0, mult: w.move * (help?.slow ?? 1) * A.adm.speed, lift: help?.lift ?? null, wet: help?.wet, hold: help?.hold, hook: help?.hook, jump: help?.jump, jet: help?.jet, onSlide: () => A.audio.slide(this.floor(b.p)), onMantle: () => A.audio.tick({ f: 500, f1: 900, d: .22, g: .22, q: .7 }) });
      if (b.landed > 3) { A.vm.land = Math.min(1.6, b.landed / 6); A.audio.step(this.floor(b.p), null, 1.3); this.shake = Math.max(this.shake, b.landed * .02); } if (b.jumped) A.audio.step(this.floor(b.p), null, .7);
      const st = Math.floor(b.dist / (b.sprint ? 2.15 : 1.65)); if (st !== this.stp) { this.stp = st; if (b.speed > 1) A.audio.step(this.floor(b.p), null, b.crouch ? .16 : b.sprint ? .85 : .5); }
      if (active) {
        if (this.br) this.br.keys(inp); else { if (inp.hit.has('Digit1')) this.equip(this.lo.p); if (inp.hit.has('Digit2')) this.equip(this.lo.s); if (inp.hit.has('Digit3')) this.equip('knife'); if (inp.wheel) { const l = [this.lo.p, this.lo.s, 'knife'], i = l.indexOf(this.cur); this.equip(l[(i + (inp.wheel > 0 ? 1 : 2)) % 3]); } if (inp.hit.has('KeyR')) this.startReload(); if (inp.hit.has('KeyG')) this.toss(); if (inp.hit.has('KeyV') || !inp.pad && inp.hit.has('KeyF')) this.quickKnife(); }
        if (inp.hit.has('KeyY') && this.ready <= 0 && this.reload <= 0) A.vm.inspect();
        const obj = this.wd.item; if (obj && inp.tap && this.ready <= 0) this.br.use(); const fire = !obj && (this.wd.auto ? inp.fire : inp.tap); if (!inp.fire) this.burst = 0; if (fire && this.reload > 0 && this.wd.shell && this.ammo[this.cur][0] > 0) { this.reload = 0; A.vm.reload = null; }
        if (fire) this.queue = .12; this.queue -= dt; if ((this.wd.auto ? fire : this.queue > 0) && this.cd <= 0 && this.ready <= 0 && this.reload <= 0 && !b.mantle && (!b.sprint || A.vm.sp < .35)) { this.queue = 0; let n = 0; do this.shoot(); while (this.wd.auto && this.cd <= 0 && this.reload <= 0 && this.ammo[this.cur]?.[0] > 0 && ++n < 3); }
      }
      if (this.reload > 0 && (this.reload -= dt) <= 0) this.finishReload(); this.spread *= Math.exp(-dt * 5);
      const br = A.vm.ads > .8 && zoom > 2.5 ? (inp.k.has('ShiftLeft') ? .08 : 1) * (b.crouch ? .6 : 1) * .0016 : 0; b.view(dt); if (br) { b.quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(now * 1.7) * br, Math.sin(now * 1.1 + 1) * br * 1.3, 0))); b.dir.set(0, 0, -1).applyQuaternion(b.quat); }
      cam.position.copy(b.cam); cam.quaternion.copy(b.quat);
      if ((this.sendAt = (this.sendAt || 0) - dt) <= 0) { this.sendAt = 1 / 30; A.net.send({ t: 's', x: +b.p.x.toFixed(3), y: +b.p.y.toFixed(3), z: +b.p.z.toFixed(3), yaw: +b.yaw.toFixed(4), pitch: +b.pitch.toFixed(4), fl: b.flags({ ads: this.ads, reload: this.reload > 0 }), w: this.cur, ...(this.br && { a: 0, k: this.br.sel, ...this.br.sites.tag(b.p) }) }); }
      if ((this.probeAt = (this.probeAt || 0) - dt) <= 0) { this.probeAt = .1; this.world.probe(b.cam.x, b.cam.y - .2, b.cam.z, this.pv ||= new Float32Array(16)); const s = this.world.sunDir; const roof = ph.ray(b.cam.x, b.cam.y, b.cam.z, 0, 1, 0, 11).any; A.audio.room += ((roof || this.world.map.closed ? 1 : 0) - A.audio.room) * .5; this.shade = ph.ray(b.cam.x, b.cam.y, b.cam.z, s.x, s.y, s.z, 80).any; this.look(); } { const v = A.vm.probe.value, k = Math.min(1, dt * 7); for (let i = 0; i < 16; i++) v[i] += (this.pv[i] - v[i]) * k; }
      A.vm.update(dt, { ads: this.ads, adsTime: w.adsTime, sprint: b.sprint || !!b.mantle, slide: b.slide > 0, dx: inp.dx, dy: inp.dy, speed: b.speed, ground: b.ground, quat: b.quat, lean: b.lean, shade: this.shade, sup: this.lo.sup, empty: this.ammo[this.cur]?.[0] === 0 }); this.scoped = big && A.vm.ads > .82; this.setTherm(this.scoped && op === 'thermal'); zoom = this.scoped ? z : zoom; if (this.scoped && !this.wasSc) this.fov = want / z * 1.2; this.wasSc = this.scoped;
    } else {
      this.scoped = false; this.setTherm(false); if (this.state === 'end' || !this.corpse) { const v = this.view, a = v[3] + Math.sin(now * .12) * .16; cam.position.set(v[0], v[1] + .5, v[2]); cam.rotation.set(-.03, a, 0, 'YXZ'); }
      else { this.corpse.pose(dt, { mx: 0, mz: 0, pitch: 0 }); const k = this.killer && this.ents.get(this.killer), p = b.p, t = now - this.deadAt; const back = new V3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), D = Math.min(2.6, t * 3), r = ph.ray(p.x, p.y + 1.5, p.z, back.x, .22, back.z, D + .3).t - .3; tmp.set(p.x + back.x * r, p.y + 1.55 + r * .22, p.z + back.z * r); if (this.camIn) { this.camIn = false; cam.position.lerp(tmp, .45); } cam.position.lerp(tmp, Math.min(1, dt * 6)); const l = k && t > .7 ? k.pos.clone().setY(k.pos.y + 1.3) : new V3(p.x, p.y + .4, p.z); const m = new THREE.Matrix4().lookAt(cam.position, l, new V3(0, 1, 0)); cam.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), Math.min(1, dt * 5)); if (k && t > .9) zoom = 1.5; }
    }
    this.fov += (2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(rad((want + (b.sprint && play ? 4 : 0) + (play ? b.slideK * 9 : 0)) / 2)) / zoom)) - this.fov) * Math.min(1, dt * (this.scoped ? 30 : 14)); if (Math.abs(cam.fov - this.fov) > .01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    if (this.fx.boom) { const s = 1; this.shake = Math.max(this.shake, this.boomK || 0); this.fx.boom = 0; this.boomK = 0; void s; } if (this.shake > .002) { const s = this.shake * .02; cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - .5) * s, (Math.random() - .5) * s, (Math.random() - .5) * s))); this.shake *= Math.exp(-dt * 9); }
    const t = this.off === null ? 0 : now + this.off - (this.br ? .17 : .1); cam.updateMatrixWorld(); this.frus.setFromProjectionMatrix(proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.zoomK = Math.tan(rad(this.fov / 2)) / .84;
    if (this.ents.size > 16 && (this.capAt = (this.capAt || 0) - dt) <= 0) this.cap(cam.position);
    for (const e of this.ents.values()) e.update(dt, t, cam.position);
    // visée au clavier : la rotation ralentit près d'un adversaire visible
    this.near = false; if (inp.pad && play) for (const e of this.ents.values()) if (e.alive && e.vis && this.foe(e.info)) { tmp.copy(e.pos).sub(cam.position); tmp.y += 1.1; const d = tmp.length(); if (d < 70 && tmp.dot(b.dir) / d > Math.cos(Math.min(.12, 1.1 / d + .012)) && e.sol && this.world.physics.clear(cam.position.x, cam.position.y, cam.position.z, e.pos.x, e.pos.y + 1.3, e.pos.z, .3)) { this.near = true; break; } }
    if (!A.q.dyn || this.world.map.closed) { const l = this.blobs ||= []; l.length = 0; for (const e of this.ents.values()) if (e.alive && e.vis && e.pos.distanceToSquared(cam.position) < 2500) l.push({ x: e.pos.x, y: ph.ground(e.pos.x, e.pos.z, e.pos.y + .3), z: e.pos.z }); this.fx.blobs(l); }
    for (const n of this.nades.values()) { n.position.lerp(n.to, Math.min(1, dt * 22)); n.rotation.x += dt * 9; }
    A.audio.ear = cam.position; A.audio.listen(cam.position, new V3(0, 0, -1).applyQuaternion(cam.quaternion));
  }
  danceFrame(dt, cam, inp) {
    const b = this.body, S = this.app.S, o = this.orbit, now = performance.now() / 1000, k = .0022 * S.sens; o.yaw -= inp.dx * k; o.pitch = clamp(o.pitch - inp.dy * k * (S.inv ? -1 : 1), -1.1, .35); b.move(dt, STILL, this.world.physics, { mult: 1 }); b.view(dt);
    const s = this.actor; s.root.position.set(b.p.x, b.p.y, b.p.z); s.dance(this.em.id, now - this.em.at); this.outside(cam, b.p.x, b.p.y + 1.15, b.p.z, o.yaw, o.pitch, 2.7, dt); this.scoped = false;
    if ((this.sendAt = (this.sendAt || 0) - dt) <= 0) { this.sendAt = 1 / 15; this.app.net.send({ t: 's', x: +b.p.x.toFixed(3), y: +b.p.y.toFixed(3), z: +b.p.z.toFixed(3), yaw: +b.yaw.toFixed(4), pitch: 0, fl: 0, w: this.cur }); }
  }
  // Beaucoup de monde au même endroit : seuls les plus proches sont dessinés.
  cap(c) { this.capAt = .25; const max = this.app.q.low ? 16 : this.app.q.soft ? 40 : 26, l = this.capL ||= []; l.length = 0; for (const e of this.ents.values()) { e.far = false; if (e.alive) { e.rank = e.pos.distanceToSquared(c); l.push(e); } } if (l.length > max) { l.sort((a, b) => a.rank - b.rank); for (let i = max; i < l.length; i++) l[i].far = true; } }
  look() { if (this.br) return this.app.ui.target(''); const r = this.trace(this.body.cam, this.body.dir, 60); this.app.ui.target(r.ent && !this.app.vm.reload ? r.ent.info.n : ''); }

  // ---- messages ----------------------------------------------------------
  on(m) {
    const A = this.app, ui = A.ui, now = performance.now() / 1000; if (this.br?.on(m)) return;
    switch (m.t) {
      case 's': { const o = m.n - now; this.off = this.off === null ? o : o > this.off ? this.off + (o - this.off) * .3 : this.off - .0004; for (const p of m.p) { if (p[0] === this.you) continue; const e = this.ents.get(p[0]); if (e) { if (!e.alive) { e.alive = true; e.ensure().revive(); e.sol.root.visible = true; e.gun(p[7]); } if (now - (e.at || 0) > .8) e.buf.length = 0; e.at = now; e.buf.push([m.n, p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8] || 0]); if (e.buf.length > 20) e.buf.shift(); } }
        const seen = new Set(); for (const [id, k, x, y, z] of m.g || []) { seen.add(id); let n = this.nades.get(id); if (!n) { n = nadeMesh(k); n.position.set(x, y, z); n.to = new V3(); this.world.scene.add(n); this.nades.set(id, n); } n.to.set(x, y, z); } for (const [id, n] of this.nades) if (!seen.has(id)) { n.parent.remove(n); this.nades.delete(id); } if (m.d) this.pts = m.d; break; }
      case 'sp': if (m.id === this.you) this.spawnMe(m); else { const e = this.ents.get(m.id); if (e) { e.info.al = 1; e.at = now; e.air = 0; e.spawn(m); } } break;
      case 'f': { const e = this.ents.get(m.id); if (!e?.sol || !e.alive) break; if (m.w !== e.w) e.gun(m.w); e.sol.shot(); e.shotAt = now; const w = m.w, z = e.sol.muzzle.clone(), sup = e.info.lo.sup && w !== 'knife', c = A.cam.position; if (w === 'knife') break; if (z.lengthSq() < .01 || !e.vis) z.set(e.pos.x - Math.sin(e.yaw) * .7, e.pos.y + (e.fl & FL.CROUCH ? 1 : 1.4), e.pos.z - Math.cos(e.yaw) * .7);
        const solid = !this.world.physics.clear(c.x, c.y, c.z, z.x, z.y, z.z, .5); A.audio.shot(w, z, sup, solid); const skin = e.info.sk?.[w]; skinShot(A.audio, skin, z, sup, solid); if (!sup) { this.fx.flash(z, .5, false); this.fx.light(new V3(z.x - Math.sin(e.yaw) * .8, z.y + .15, z.z - Math.cos(e.yaw) * .8), 8); } m.e.forEach((q, i) => { const p = new V3(...q); this.fx.tracer(z, p, skin); rd.copy(p).sub(z); const L = rd.length(); rd.divideScalar(L || 1); const h = this.world.physics.ray(z.x, z.y, z.z, rd.x, rd.y, rd.z, L + .3); if (h.any && Math.abs(h.t - L) < .4) { const mt = h.m === 'ground' ? this.surface(p.x, p.z) : h.m; nor.set(h.nx, h.ny, h.nz); this.fx.impact(p, nor, mt, false, skin); if (i < 2 && p.distanceTo(c) < 22) A.audio.impact(mt, p); } const k = clamp(tmp.copy(c).sub(z).dot(rd), 0, L), cl = z.clone().addScaledVector(rd, k); if (i < 2 && k > 4 && this.foe(e.info) && cl.distanceTo(c) < 2.2) A.audio.whiz(cl); }); break; }
      case 'hurt': this.hp = m.hp; A.audio.hurt(); if (m.by === this.you) { ui.hurt(null, m.d); ui.hp(m.hp); this.shake = Math.max(this.shake, .4); break; } ui.hurt(Math.atan2(-(m.x - this.body.p.x), -(m.z - this.body.p.z)), m.d); this.shake = Math.max(this.shake, .5 + m.d * .012); ui.hp(m.hp); break;
      case 'hp': this.hp = m.hp; ui.hp(m.hp); break;
      case 'hit': A.audio.hit(m.h, m.k); ui.hit(m.h, m.k); break;
      case 'pts': ui.points(m.n, m.why); A.pr.gain(m.why === 'Assistance' ? 'Assistances' : 'Zones capturées', m.n > 100 ? 100 : 50); break;
      case 'kill': this.killed(m); break;
      case 'sc': this.scores = m.sc; break;
      case 'ex': { const p = new V3(m.x, m.y, m.z), d = p.distanceTo(A.cam.position); this.fx.explode(p); if (m.b) { this.fx.explode(p.clone().add(new V3(rnd(-1, 1), 1.4, rnd(-1, 1))));  } this.boomK = clamp((m.b ? 8 : 5) - d * .22, 0, m.b ? 6 : 4); A.audio.boom(p, m.b ? 1.4 : 1, !this.world.physics.clear(A.cam.position.x, A.cam.position.y, A.cam.position.z, m.x, m.y + .5, m.z, .4)); break; }
      case 'smk': { const p = new V3(m.x, m.y, m.z); this.fx.smoke(p); A.audio.tick({ f: 2600, f1: 900, d: 1.6, g: .5, q: .6, pos: p, ref: 4 }); break; }
      case 'rl': { const e = this.ents.get(m.id); if (e) { e.rl = 1.6; if (e.pos.distanceTo(A.cam.position) < 18) { const p = e.pos.clone(); A.audio.mech(e.w, 0, .1, p); A.audio.mech(e.w, 1, .9, p); } } break; }
      case 'cap': { const good = m.o >= 0 ? m.o === this.me.tm : m.by === this.me.tm; ui.say(m.o < 0 ? `Zone ${m.n} neutralisée` : good ? `Zone ${m.n} capturée` : `Zone ${m.n} perdue`, good); A.audio.cap(good); break; }
      case 'pj': this.join(m.p); if (!m.p.bot) ui.feedText(`${m.p.n} rejoint la partie`); break;
      case 'pl': { const e = this.ents.get(m.id); if (e) { if (!e.info.bot) ui.feedText(`${e.info.n} a quitté la partie`); e.dispose(); this.ents.delete(m.id); } break; }
      case 'pi': if (m.p.id === this.you) { const al = this.me.al; this.me = { ...m.p, al, lo: this.alive ? this.lo : m.p.lo }; } else { const e = this.ents.get(m.p.id); if (e) e.set({ ...m.p, lo: e.alive ? e.info.lo : m.p.lo }); } break;
      case 'em': this.ents.get(m.id)?.dance(m.d); break;
      case 'say': ui.chat(this.info(m.id), m.s); break;
      case 'ann': ui.say(m.s, true); break;
      case 'arm': { if (!this.alive) break; this.lo = this.me.lo = m.lo; const w = m.lo.p; this.ammo[w] = [A.W[w].mag, A.W[w].reserve]; this.cur = null; this.equip(w); break; }
      case 'tp': this.body.p.x = m.x; this.body.p.y = m.y; this.body.p.z = m.z; if (this.br?.air > 1) this.br.land(); break;
      case 'end': this.alive0 = this.alive; this.stopDance(true); for (const e of this.ents.values()) e.dance(); this.state = 'end'; this.scores = m.sc; this.alive = false; this.br?.end(m); ui.end(this, m); break;
    }
  }
  // Applique un nouveau niveau de qualité aux soldats présents.
  restyle() { for (const e of this.ents.values()) e.sol?.cheap(!!this.app.q.cheap); this.corpse?.cheap(!!this.app.q.cheap); this.fx?.blobs([]); }
  killed(m) {
    const v = this.info(m.v), by = this.info(m.by), A = this.app; if (!v || !by) return; v.d++; v.al = 0; this.scores = m.sc; if (m.v !== m.by) { by.k++; by.s += m.pts; } this.br?.killed(m); A.ui.feed(v, by, m, this);
    if (m.v === this.you) { this.stopDance(true); this.alive = false; this.deadAt = performance.now() / 1000; this.camIn = true; this.killer = m.by !== this.you ? m.by : null; this.reload = 0; A.vm.reload = null; const s = this.corpse = new Soldier(this.app.S.look, { low: true, cheap: this.app.q.cheap }); s.detail(1); s.root.position.set(this.body.p.x, this.world.physics.ground(this.body.p.x, this.body.p.z, this.body.p.y + .3), this.body.p.z); s.root.rotation.y = this.body.yaw; s.setGun(this.cur || this.lo.p, 'iron', 0, this.lo.fin); this.world.scene.add(s.root); s.pose(.01, { mx: 0, mz: 0, pitch: 0 }); this.die(s, m, this.body.yaw); this.world.probe(this.body.p.x, this.body.p.y + 1, this.body.p.z, s.probe.value); A.ui.dead(by, m, this); }
    else { const e = this.ents.get(m.v); if (e) e.dance(); if (e?.sol) { e.alive = false; e.sol.dead || this.die(e.sol, m, e.yaw); } }
    if (m.by === this.you && m.v !== this.you) { const now = performance.now() / 1000; this.multi = now - (this.lastK || -9) < 4.5 ? (this.multi || 1) + 1 : 1; this.lastK = now; A.pr.kill(m, this.multi); A.ui.kill(v, m, this.multi); }
  }
  die(s, m, yaw) { const l = Math.hypot(m.x, m.z) || 1, x = m.x / l, z = m.z / l, sk = m.v === m.by ? '' : m.by === this.you ? this.app.skinOf(m.w) : this.info(m.by)?.sk?.[m.w]; if (sk && this.app.W[m.w]) { const p = s.root.position.clone(), me = m.by === this.you, far = p.distanceTo(this.app.cam.position); if (far < 90) { this.fx.fin.play(sk, s, p, { x, z }); if (me || far < 40) skinKill(this.app.audio, sk, me && far < 12 ? null : p); } } const c = Math.cos(yaw), n = Math.sin(yaw); s.die(x * c - z * n || .01, x * n + z * c); }
}
const STILL = { down: () => false, k: new Set(), hit: new Set(), pad: false };
const rnd = (a, b) => a + Math.random() * (b - a), turn = new THREE.Quaternion(), YAX = new V3(0, 1, 0);
const NM = new THREE.MeshStandardMaterial({ color: '#3f4a30', roughness: .7 }), SM = new THREE.MeshStandardMaterial({ color: '#7d8488', roughness: .6 });
function nadeMesh(k) { const m = k === 'smoke' ? new THREE.Mesh(new THREE.CylinderGeometry(.032, .032, .13, 12), SM) : new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 10), NM), c = new THREE.Mesh(new THREE.CylinderGeometry(.014, .018, .035, 8), SM); c.position.y = k === 'smoke' ? .08 : .055; m.add(c); m.castShadow = true; return m; }
