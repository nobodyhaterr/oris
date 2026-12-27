// Contrôle du joueur local : clavier, souris, déplacements et recul.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), R = .32, G = 15;
export const FL = { CROUCH: 1, SPRINT: 2, ADS: 4, AIR: 8, SLIDE: 16, RELOAD: 32, LEANL: 64, LEANR: 128, JET: 256 };

const RUN = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'];

export class Input {
  constructor(canvas) {
    this.k = new Set(); this.hit = new Set(); this.dx = this.dy = 0; this.mouse = [false, false, false]; this.click = [false, false, false]; this.wheel = 0; this.canvas = canvas; this.free = false; this.auto = new Set(); this.aimT = false; this.turnT = 0; this.wheelAt = 0; this.fire = this.tap = this.aim = false;
    addEventListener('keydown', e => { if (!this.on) return; if (['Tab', 'Space', 'AltLeft', 'F3'].includes(e.code) || (e.ctrlKey && !e.metaKey)) e.preventDefault(); if (!e.repeat) { this.k.add(e.code); this.hit.add(e.code); } });
    addEventListener('keyup', e => { this.k.delete(e.code); }); addEventListener('blur', () => this.clear());
    addEventListener('mousemove', e => { if (this.on && this.locked) { this.dx += clamp(e.movementX, -400, 400); this.dy += clamp(e.movementY, -400, 400); } });
    addEventListener('mousedown', e => { if (this.on && this.locked) { this.mouse[e.button] = this.click[e.button] = true; e.preventDefault(); } }); addEventListener('mouseup', e => { this.mouse[e.button] = false; });
    addEventListener('wheel', e => { if (!this.on || !this.locked || this.pad || Math.abs(e.deltaY) < 4 || e.timeStamp - this.wheelAt < 90) return; this.wheelAt = e.timeStamp; this.wheel += Math.sign(e.deltaY); }, { passive: true }); addEventListener('contextmenu', e => { if (this.on) e.preventDefault(); });
  }
  get locked() { return this.free || document.pointerLockElement === this.canvas; }
  // Le navigateur refuse de reprendre la souris juste après Échap : on réessaie un court instant.
  async lock() {
    const turn = this.turn = (this.turn || 0) + 1;
    for (let i = 0; i < 6 && !this.locked && turn === this.turn; i++) {
      try { await this.canvas.requestPointerLock(this.pad ? undefined : { unadjustedMovement: true }); } catch { try { await this.canvas.requestPointerLock(); } catch { /* nouvel essai plus bas */ } }
      await new Promise(r => setTimeout(r, 300));
    }
  }
  unlock() { this.turn = (this.turn || 0) + 1; document.exitPointerLock?.(); }
  down(c) { return this.auto.size && RUN.includes(c) ? this.auto.has(c) || !this.toggle && this.k.has(c) : this.toggle && RUN.includes(c) ? false : this.k.has(c); }

  // Prépare tir, visée et regard de l'image. En mode pavé tactile, tout est aussi faisable au clavier.
  tick(dt, S, g) {
    this.pad = !!S.pad; this.toggle = this.pad && !!S.run; const K = c => this.k.has(c), H = c => this.hit.has(c);
    if (!this.pad) { this.fire = this.mouse[0]; this.tap = this.click[0]; this.aim = this.mouse[2]; if (this.auto.size) this.auto.clear(); return; }
    this.fire = this.mouse[0] || K('KeyF') || K('KeyO'); this.tap = this.click[0] || H('KeyF') || H('KeyO');
    if (this.click[2] || H('KeyX') || H('KeyU')) this.aimT = !this.aimT; if (!g.alive || g.cur === 'knife') this.aimT = false; this.aim = this.aimT;
    if (this.toggle) {                                                   // un appui lance le mouvement, un second l'arrête : aucune touche à garder enfoncée
      for (const [c, o] of [['KeyW', 'KeyS'], ['KeyS', 'KeyW'], ['KeyA', 'KeyD'], ['KeyD', 'KeyA']]) if (H(c)) { if (this.auto.has(o)) this.auto.delete(o); else if (this.auto.has(c)) this.auto.delete(c); else this.auto.add(c); }
      if (H('ShiftLeft')) this.auto.has('ShiftLeft') ? this.auto.delete('ShiftLeft') : this.auto.add('ShiftLeft'); if (!this.auto.has('KeyW')) this.auto.delete('ShiftLeft'); if (!g.alive) this.auto.clear();
    } else if (this.auto.size) this.auto.clear();
    this.dx *= S.padSens; this.dy *= S.padSens;
    const x = (K('ArrowRight') || K('KeyL') ? 1 : 0) - (K('ArrowLeft') || K('KeyJ') ? 1 : 0), y = (K('ArrowDown') || K('KeyK') ? 1 : 0) - (K('ArrowUp') || K('KeyI') ? 1 : 0);
    if (!x && !y) { this.turnT = 0; return; }
    this.turnT = Math.min(1, this.turnT + dt / .4); const v = (.55 + 2.6 * this.turnT ** 2) * S.keySens * (g.near ? .45 : 1) * dt / (.0022 * S.sens);      // rad/s : lent au premier appui, puis rapide
    this.dx += x * v; this.dy += y * v * .55 * (S.inv ? -1 : 1);
  }
  clear() { this.auto.clear(); this.aimT = false; this.k.clear(); this.hit.clear(); this.mouse.fill(false); this.click.fill(false); this.dx = this.dy = this.wheel = 0; }
  end() { this.hit.clear(); this.click.fill(false); this.dx = this.dy = this.wheel = 0; }
}

export class Body {
  constructor() { this.p = { x: 0, y: 0, z: 0 }; this.v = { x: 0, y: 0, z: 0 }; this.yaw = this.pitch = 0; this.rp = this.ry = 0; this.trp = this.try = 0; this.eye = 1.62; this.lean = 0; this.reset(); this.cam = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.dir = new THREE.Vector3(); }
  reset() { this.ground = true; this.crouch = this.sprint = false; this.slide = 0; this.slideCd = 0; this.slideK = 0; this.slideAsk = 0; this.mantle = null; this.v.x = this.v.y = this.v.z = 0; this.stepY = 0; this.dist = 0; this.speed = 0; this.trp = this.rp = this.try = this.ry = 0; this.shotAt = 9; }
  spawn(x, y, z, yaw) { this.reset(); Object.assign(this.p, { x, y, z }); this.yaw = yaw; this.pitch = 0; this.eye = 1.62; }

  look(inp, sens, zoom, inv) { const k = .0022 * sens * zoom; this.yaw -= inp.dx * k; this.pitch = clamp(this.pitch - inp.dy * k * (inv ? -1 : 1), -1.53, 1.53); }

  kick(up, side) { this.trp += up; this.try += side; this.shotAt = 0; }

  move(dt, inp, ph, o) {
    const K = c => inp.down(c), A = c => !inp.pad && inp.k.has(c), f = (K('KeyW') || A('ArrowUp') ? 1 : 0) - (K('KeyS') || A('ArrowDown') ? 1 : 0), s = (K('KeyD') || A('ArrowRight') ? 1 : 0) - (K('KeyA') || A('ArrowLeft') ? 1 : 0), p = this.p, v = this.v;
    if (o.fly) {                                                    // panneau secret : vol libre, à travers les murs
      const up = (K('Space') ? 1 : 0) - (K('KeyC') || K('ControlLeft') ? 1 : 0), q = (K('ShiftLeft') ? 22 : 9) * Math.max(1, o.mult), e = 1 - Math.exp(-dt * 9), cp = Math.cos(this.pitch); this.fv ||= new THREE.Vector3(); this.fv.x += ((-Math.sin(this.yaw) * cp * f + Math.cos(this.yaw) * s) * q - this.fv.x) * e; this.fv.z += ((-Math.cos(this.yaw) * cp * f - Math.sin(this.yaw) * s) * q - this.fv.z) * e; this.fv.y += ((Math.sin(this.pitch) * f + up) * q - this.fv.y) * e;
      p.x += this.fv.x * dt; p.z += this.fv.z * dt; p.y = clamp(p.y + this.fv.y * dt, -4, 120); v.x = v.y = v.z = 0; this.ground = this.crouch = this.sprint = false; this.slide = this.slideAsk = 0; this.landed = 0; this.jumped = false; this.mantle = null; this.airT = 0; this.speed = this.fv.length(); return this.eyes(dt, ph, 0);
    }
    if (o.hold) return o.hold(this, dt, ph); if (o.hook) return this.pull(dt, inp, ph, o);
    this.landed = 0; this.jumped = false; if (!o.mult) { this.slide = this.slideAsk = 0; } this.slideK += ((this.slide > 0 ? 1 : 0) - this.slideK) * Math.min(1, dt * 9);
    if (this.mantle) {                                              // franchissement d'un obstacle
      const m = this.mantle; m.t += dt / .34; const k = Math.min(1, m.t), a = Math.min(1, k * 1.5), b = Math.max(0, k * 1.6 - .6); p.y = m.a.y + (m.b.y - m.a.y) * a; p.x = m.a.x + (m.b.x - m.a.x) * b; p.z = m.a.z + (m.b.z - m.a.z) * b; if (k >= 1) { this.mantle = null; this.ground = true; v.y = 0; v.x *= .4; v.z *= .4; } this.eyes(dt, ph, 0); return;
    }
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), l = Math.hypot(f, s) || 1, wx = (-sn * f + cs * s) / l, wz = (-cs * f - sn * s) / l, moving = f || s;
    const wantC = K('KeyC') || K('ControlLeft'), hspd = Math.hypot(v.x, v.z); this.slideCd -= dt;
    // Endurance : une dizaine de secondes de sprint, vite récupérée.
    if (this.sprint) { this.souffle = Math.max(0, (this.souffle ?? 1) - dt / (this.endur || 10)); this.repos = .5; if (this.souffle <= 0) this.tired = true; } else if ((this.repos -= dt) <= 0 || !(this.repos > 0)) { this.souffle = Math.min(1, (this.souffle ?? 1) + dt / 3.5); if (this.souffle > .3) this.tired = false; }
    this.sprint = !this.tired && moving && f > 0 && K('ShiftLeft') && !o.wet && !wantC && !o.ads && !o.busy && this.slide <= 0;
    // glissade : un appui sur C en courant suffit ; C pressé en l'air la déclenche à l'atterrissage
    if (inp.hit.has('KeyC')) this.slideAsk = this.ground ? .12 : 1.2; else if (this.slideAsk > 0 && (this.slideAsk -= dt) < 0 || !this.ground && !K('KeyC')) this.slideAsk = 0;
    if (this.slideAsk > 0 && this.ground && f > 0 && hspd > 4.6 && this.slide <= 0 && this.slideCd < 0) { this.slide = 1; this.slideAsk = 0; this.slideCd = 1.5; const k = (Math.max(6.4, hspd) + 2.3) / hspd; v.x *= k; v.z *= k; o.onSlide?.(); }
    if (this.slide > 0) { this.slide -= dt; if (!this.ground || hspd < 2.4) this.slide = 0; }
    const low = ph.ceiling(p.x, p.z, p.y + 1, R * .8) < p.y + 1.8; this.crouch = wantC || this.slide > 0 || (this.crouch && low);
    const max = (this.crouch ? 2.3 : this.sprint ? 6.7 : 4.5) * o.mult * (o.ads ? .58 : 1) * (f < 0 ? .85 : 1), acc = this.ground ? (this.slide > 0 ? .95 : moving ? 11 : 13) : 1.6, k = 1 - Math.exp(-acc * dt), t = this.slide > 0 ? 2.9 : max;
    if (moving || this.ground) { v.x += (wx * (moving ? t : 0) - v.x) * k; v.z += (wz * (moving ? t : 0) - v.z) * k; }

    const h = this.crouch ? 1.2 : 1.76;
    if (inp.hit.has('Space') && o.mult) {
      let done = false; if (f > 0 || !this.ground) for (const d of [.55, .8]) { const x = p.x - sn * d, z = p.z - cs * d, g = ph.ground(x, z, p.y + 1.75), dy = g - p.y; if (dy > .5 && dy < 1.75 && !ph.blocked(x, z, g, .26, 1.3) && ph.ceiling(p.x, p.z, p.y + 1, .2) > g + 1.3) { this.mantle = { t: 0, a: { ...p }, b: { x, y: g, z } }; done = true; o.onMantle?.(); break; } }
      if (!done && this.ground && !low) { v.y = 5.25; this.ground = false; this.jumped = true; this.slide = 0; }
    }
    // horizontal, par petits pas
    const n = Math.max(1, Math.ceil(Math.hypot(v.x, v.z) * dt / .2)), bx = p.x, bz = p.z; for (let i = 0; i < n; i++) { p.x += v.x * dt / n; p.z += v.z * dt / n; ph.push(p, R, h, this.ground ? .46 : .12); }
    if (dt > 0) { const ax = (p.x - bx) / dt, az = (p.z - bz) / dt; if (Math.hypot(ax, az) < Math.hypot(v.x, v.z) - .05) { v.x = ax; v.z = az; } }
    // colonne d'air : Espace pour monter, sinon descente douce
    if (o.lift !== null && o.lift !== undefined && (K('Space') || !this.ground)) {
      const up = !K('Space') ? -4.5 : p.y < o.lift + .25 ? 9 : 0, c = ph.ceiling(p.x, p.z, p.y + h - .3, .2), gl = ph.ground(p.x, p.z, p.y + .12, .16); v.y += (up - v.y) * Math.min(1, dt * 6); this.ground = false; let ny = p.y + v.y * dt;
      if (ny + h > c) { ny = c - h; v.y = 0; } if (v.y <= 0 && ny <= gl) { ny = gl; v.y = 0; this.ground = true; } p.y = ny; this.eyes(dt, ph, 0); this.speed = Math.hypot(v.x, v.z); return;
    }
    // vertical
    const g = ph.ground(p.x, p.z, p.y + (this.ground ? .46 : .12), .16);
    if (this.ground) { if (g >= p.y - .48) { this.stepY += p.y - g; p.y = g; v.y = 0; } else this.ground = false; }
    this.airT = this.ground ? 0 : (this.airT || 0) + dt; this.jet = !!o.jet?.burn(dt, this.airT > .22 && K('Space'), this.ground);
    if (!this.ground) {
      if (this.jet) { v.y += (7.2 - v.y) * Math.min(1, dt * 3.4); if (moving) { const j = Math.min(1, dt * 2.2); v.x += (wx * 8 - v.x) * j; v.z += (wz * 8 - v.z) * j; } } else v.y -= G * dt; let ny = p.y + v.y * dt; if (v.y > 0) { const c = ph.ceiling(p.x, p.z, p.y + h - .3, .2); if (ny + h > c) { ny = c - h; v.y = 0; } }
      const g2 = ph.ground(p.x, p.z, p.y + .12, .16); if (v.y <= 0 && ny <= g2) { ny = g2; this.landed = -v.y; v.y = 0; this.ground = true; } p.y = ny;
    }
    this.eyes(dt, ph, (K('KeyE') ? 1 : 0) - (K('KeyQ') ? 1 : 0));
    this.speed = Math.hypot(v.x, v.z); if (this.ground && this.slide <= 0) this.dist += this.speed * dt;
  }

  // Grappin : le corps file vers le point d'accroche ; Espace, l'arrivée ou un obstacle décroche.
  pull(dt, inp, ph, o) {
    const h = o.hook, p = this.p, v = this.v, dx = h.p.x - p.x, dy = h.p.y + (h.flat ? .3 : -1.1) - p.y, dz = h.p.z - p.z, L = Math.hypot(dx, dy, dz) || 1, k = 1 - Math.exp(-dt * 5), sp = 22 * Math.min(1, .35 + L / 9), x0 = p.x, y0 = p.y, z0 = p.z; h.t = (h.t || 0) + dt;
    this.landed = 0; this.jumped = false; this.slide = 0; this.sprint = this.crouch = false; this.ground = false; this.mantle = null; this.airT = 0; v.x += (dx / L * sp - v.x) * k; v.y += (dy / L * sp - v.y) * k; v.z += (dz / L * sp - v.z) * k;
    const n = Math.max(1, Math.ceil(Math.hypot(v.x, v.z) * dt / .2)); for (let i = 0; i < n; i++) { p.x += v.x * dt / n; p.z += v.z * dt / n; ph.push(p, R, 1.76, .3); }
    let y = p.y + v.y * dt; const c = ph.ceiling(p.x, p.z, p.y + 1.3, .2), g = ph.ground(p.x, p.z, p.y + .5, .16); if (y + 1.8 > c) { y = c - 1.8; v.y = Math.min(0, v.y); } if (y < g) y = g; p.y = y; const gone = Math.hypot(p.x - x0, p.y - y0, p.z - z0) / Math.max(dt, .001); h.stall = h.t > .3 && gone < 5 ? (h.stall || 0) + dt : 0;
    if (L < 1.7 || h.stall > .12 || h.t > .2 && inp.hit.has('Space')) { o.jump?.(); v.x *= .5; v.z *= .5; v.y = Math.max(5.6, v.y * .45); inp.hit.delete('Space'); } this.eyes(dt, ph, 0); this.speed = 0;
  }

  eyes(dt, ph, lean) {
    const e = this.slide > 0 ? .7 : this.crouch ? 1.1 : 1.62; this.eye += (e - this.eye) * Math.min(1, dt * 12); this.stepY *= Math.exp(-dt * 13); this.stepY = clamp(this.stepY, -.6, .6);
    if (this.sprint) lean = 0; if (lean) { const x = Math.cos(this.yaw) * lean, z = -Math.sin(this.yaw) * lean, d = ph.ray(this.p.x, this.p.y + this.eye, this.p.z, x, 0, z, .75).t; lean *= clamp((d - .22) / .45, 0, 1); } this.lean += (lean - this.lean) * Math.min(1, dt * 10);
  }

  // Le recul monte vite puis redescend une fois le tir terminé.
  view(dt, roll = 0) {
    this.shotAt += dt; const rec = this.shotAt > .11 ? 7.5 : 1.2; this.trp *= Math.exp(-dt * rec); this.try *= Math.exp(-dt * rec); this.rp += (this.trp - this.rp) * Math.min(1, dt * 28); this.ry += (this.try - this.ry) * Math.min(1, dt * 28);
    const L = this.lean, off = L * .42; this.quat.setFromEuler(new THREE.Euler(clamp(this.pitch + this.rp, -1.55, 1.55), this.yaw + this.ry, -L * .16 + roll + this.slideK * .055, 'YXZ'));
    this.cam.set(this.p.x + Math.cos(this.yaw) * off, this.p.y + this.eye + this.stepY - Math.abs(L) * .05, this.p.z - Math.sin(this.yaw) * off); this.dir.set(0, 0, -1).applyQuaternion(this.quat);
  }
  flags(o) { return (this.crouch && this.slide <= 0 ? FL.CROUCH : 0) | (this.sprint ? FL.SPRINT : 0) | (o.ads ? FL.ADS : 0) | (this.ground ? 0 : FL.AIR) | (this.slide > 0 ? FL.SLIDE : 0) | (o.reload ? FL.RELOAD : 0) | (this.lean < -.3 ? FL.LEANL : 0) | (this.lean > .3 ? FL.LEANR : 0) | (this.jet ? FL.JET : 0); }
}
