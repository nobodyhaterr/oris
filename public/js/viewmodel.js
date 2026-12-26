// Arme et bras à la première personne : visée, recul, rechargement, changement d'arme.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildGun, gunMaterials, reticleTexture, FINISHES } from './guns.js';
import { handGeometry, reach, LOOK } from './soldier.js';
import { camo } from './textures.js';
import { lit } from './world.js';
import { flashTex } from './effects.js';

const V3 = THREE.Vector3, P = Math.PI, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = v => (v = clamp(v), v * v * (3 - 2 * v)), seg = (t, a, b) => ease((t - a) / (b - a));
const E = new THREE.Euler(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), YAX = new V3(0, 1, 0);

function sleeve(r0, r1, L) { const p = []; for (let i = 0; i <= 22; i++) { const t = i / 22; p.push(new THREE.Vector2(r0 + (r1 - r0) * t + Math.sin(t * 24 + Math.sin(t * 9) * 2) * .0016 * (1 - t * .4), -L * t)); } const g = new THREE.LatheGeometry(p.reverse(), 22), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * .8, u.getY(i) * .7); return g; }

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(56, 1, .008, 12); this.scene.add(this.cam);
    this.probe = { value: new THREE.Vector4(0, 0, 0, 1) }; this.root = new THREE.Group(); this.scene.add(this.root); this.gunPos = new THREE.Group(); this.root.add(this.gunPos);
    this.sun = new THREE.DirectionalLight('#fff', 1); this.hemi = new THREE.HemisphereLight('#fff', '#888', 1); this.scene.add(this.sun, this.sun.target, this.hemi); this.fl = new THREE.PointLight('#ffb765', 0, 2, 1.5); this.scene.add(this.fl);
    this.cloth = lit(new THREE.MeshStandardMaterial({ roughness: .95 }), { uProbe: this.probe }); this.glove = lit(new THREE.MeshStandardMaterial({ roughness: .85, vertexColors: true }), { uProbe: this.probe });
    this.arms = [1, -1].map(s => {
      const u = new THREE.Mesh(sleeve(.062, .05, .3), this.cloth), f = new THREE.Mesh(sleeve(.05, .034, .245), this.cloth), l = [];
      handGeometry((g, c, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const q = g.index ? g.toNonIndexed() : g.clone(); q.applyMatrix4(M.compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(E.set(rx, ry, rz)), new V3(sx, sy, sz))); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); q.tip = c === 'tip'; l.push(q); }, s, 'glove', 'tip');
      const cuff = new THREE.CylinderGeometry(.036, .032, .05, 18).toNonIndexed(); cuff.rotateX(P / 2); cuff.translate(s * .03, -.008, .078); cuff.tip = false; l.push(cuff);
      for (const q of l) q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3).fill(q.tip ? .32 : 1), 3));
      const h = new THREE.Mesh(mergeGeometries(l), this.glove); for (const m of [u, f, h]) { m.frustumCulled = false; this.root.add(m); } return { s, u, f, h };
    });
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: flashTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(3, 2.5, 1.9) })); this.flash.visible = false; this.gunPos.add(this.flash);
    this.ret = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); this.ret.renderOrder = 20; this.gunPos.add(this.ret);
    this.ads = 0; this.kz = this.kx = this.ky = this.vkz = this.vkx = 0; this.sx = this.sy = 0; this.sp = 0; this.bob = 0; this.eq = 0; this.bolt = 0; this.t = 0; this.land = 0; this.slide = 0; this.guns = new Map(); this.mg = {}; this.muzzle = new V3(); this.throwT = 9; this.stab = 9; this.cycle = 9;
  }

  attach(world) {                                                       // reprend la lumière de la map
    const k = world.sky; this.world = world; this.scene.environment = world.env; const n = world.map.sky === 'night' ? .6 : 1; this.scene.environmentIntensity = k.env * 1.25 * n; this.sun.color.set(k.sunCol); this.sunPow = k.sunPow; this.sun.position.copy(world.sunDir); this.hemi.color.set(k.hemi[0]); this.hemi.groundColor.set(k.hemi[1]); this.hemi.intensity = k.hemi[2] * 1.15 * n;
  }
  setLook(l) { this.cloth.map = camo(l.camo); this.cloth.needsUpdate = true; this.glove.color.set(LOOK.gear[l.gear % 5][1]).multiplyScalar(.62); }

  setGun(id, optic, sup, fin, ret, retColor) {
    const k = [id, optic, sup, fin].join('|');
    if (!this.guns.has(k)) { fin %= FINISHES.length; this.mg[fin] ||= gunMaterials(this.probe, fin); this.guns.set(k, buildGun(id, { optic, sup, mats: this.mg[fin], shadow: false })); }
    if (this.gun) this.gunPos.remove(this.gun.root); this.gun = this.guns.get(k); this.gunPos.add(this.gun.root); this.eq = 0; this.reload = null; this.cycle = 9;
    const s = this.gun.info.sight, dot = s && ['reddot', 'holo'].includes(optic); this.ret.visible = !!dot; if (dot) { this.ret.material.map = reticleTexture(ret, retColor); this.ret.material.needsUpdate = true; this.ret.position.set(0, s[1], -s[0] + .004); this.ret.scale.setScalar(s[2] * (optic === 'holo' ? 2 : 1.7)); }
  }

  fire(w) { const k = Math.min(1.6, .55 + w.kick * .32); this.vkz += .55 * k; this.vkx += 1.5 * k * (this.ads > .5 ? .35 : 1); this.ky = (Math.random() - .5) * .03 * k; this.bolt = 1; if (this.gun.info.boltAction || this.gun.info.pump) this.cycle = 0; if (!this.gun.info.knife) { this.flash.visible = true; this.flash.rotation.z = Math.random() * 6; this.flT = .035; this.fl.intensity = 3; } }
  startReload(d, empty, shell) { this.reload = { t: 0, d, empty, shell }; }

  update(dt, o) {
    this.t += dt; const g = this.gun; if (!g) return; const I = g.info, lerp = (n, v, s) => { this[n] += (v - this[n]) * Math.min(1, dt * s); };
    this.eq = Math.min(1, this.eq + dt * 3.4); this.ads += clamp((o.ads ? 1 : 0) - this.ads, -dt / o.adsTime, dt / o.adsTime); lerp('sp', o.sprint ? 1 : 0, 9); lerp('slide', o.slide ? 1 : 0, 10); lerp('sx', clamp(-o.dx * .0011, -.06, .06), 11); lerp('sy', clamp(-o.dy * .0011, -.06, .06), 11); lerp('land', 0, 9);
    this.vkz += (-this.kz * 420 - this.vkz * 26) * dt; this.kz += this.vkz * dt; this.vkx += (-this.kx * 330 - this.vkx * 24) * dt; this.kx += this.vkx * dt; this.ky *= Math.exp(-dt * 14); this.bolt *= Math.exp(-dt * 24); this.cycle += dt; this.throwT += dt; this.stab += dt;
    const A = ease(this.ads), h = 1 - A, sp = o.speed; this.bob += dt * (o.ground ? sp : 0) * 1.72; const amp = Math.min(1, sp / 5) * (.12 + h * .88) * (o.ground ? 1 : .2), bx = Math.sin(this.bob) * .0085 * amp, by = -Math.abs(Math.cos(this.bob)) * .009 * amp, br = Math.sin(this.t * 1.3) * .0011 * (.25 + h);
    const eq = 1 - ease(this.eq), R = this.reload; let r = 0, off = new V3(), rot = new V3();
    if (R) { R.t += dt; if (R.t >= R.d) this.reload = null; r = clamp(R.t / R.d); }

    const pistol = I.pistol, hip = I.knife ? [.13, -.14, -.3] : pistol ? [.1, -.125, -.38] : [.112, -.158, -.315], az = pistol ? -.36 : g.id === 'ak47' ? -.115 : I.sight ? I.sight[0] - .2 : -.17; const fv = 56 - 11 * A; if (Math.abs(this.cam.fov - fv) > .05) { this.cam.fov = fv; this.cam.updateProjectionMatrix(); }
    const tilt = R ? Math.sin(clamp(r / .82) * P) ** .7 : 0, thr = this.throwT < .7 ? Math.sin(this.throwT / .7 * P) : 0, S = this.sp * h * (1 - tilt);
    off.set(hip[0] * h + bx + this.sx * .35 * h, hip[1] * h - I.eye * A + by + br + this.sy * .3 * h, hip[2] * h + az * A);
    off.y -= eq * .22 + this.land * .05 + thr * .1; off.z += this.kz * (h * .6 + .4);
    rot.set(this.kx * (h * .7 + .3) + this.sy * .8 * (h + .12) - eq * .7 - thr * .3, this.sx * 1.1 * (h + .12) + this.ky * h + .02 * h, this.sx * -.9 * h - bx * 1.6);
    off.x += S * (pistol ? -.02 : -.05); off.y -= S * (pistol ? .05 : .035); off.z += S * .04; rot.x += S * (pistol ? .5 : -.22); rot.y += S * (pistol ? .1 : .82); rot.z += S * (pistol ? 0 : .3) + this.slide * .35 * h; rot.z += (o.lean || 0) * -.1;
    if (R) { off.x -= tilt * .02; off.y += tilt * .025; rot.x += tilt * .3; rot.z -= tilt * (R.shell ? -.35 : .38); rot.y += tilt * .16; }
    if (I.knife && this.stab < .42) { const k = Math.sin(clamp(this.stab / .42) * P); off.z -= k * .24; off.x -= k * .1; off.y += k * .06; rot.y += k * .7; rot.z += k * .9; }

    // culasse, pompe, verrou
    let hold = new V3(0, I.lh[1], -I.lh[0]), trig = null, boltZ = 0;
    if (I.pump) { const c = seg(this.cycle, .16, .34) - seg(this.cycle, .36, .55); boltZ = c * .085; hold.z += boltZ; rot.x += c * .05; rot.z += c * .06; }
    else if (I.boltAction) { const a = seg(this.cycle, .2, .32) - seg(this.cycle, .78, .92), c = seg(this.cycle, .34, .5) - seg(this.cycle, .56, .74); g.bolt.rotation.z = 0; g.bolt.position.set(0, 0, c * .075); g.bolt.position.y = 0; const up = a * .95; g.bolt.position.y = Math.sin(up) * -.0 + .058 * (1 - Math.cos(up)); g.bolt.position.x = -Math.sin(up) * .058 * -1 * 0; g.bolt.quaternion.setFromAxisAngle(new V3(0, 0, 1), up); g.bolt.position.x = .058 * Math.sin(up); trig = a; rot.z += a * .1 * (1 - A * .6); rot.x -= a * .02; if (a > .01) trig = { k: a, p: new V3(.05 + .0 * a, .05 + up * .02, .048 + c * .075) }; else trig = null; }
    else boltZ = this.bolt * (pistol ? .034 : .04) + (o.empty && pistol && !R ? .03 : 0);
    if (g.bolt && !I.boltAction) g.bolt.position.z = boltZ;

    // rechargement : la main gauche retire puis remet le chargeur
    let lhRot = pistol ? [.3, -.55, 0] : [P / 2 + .15, 0, 1.35], magOff = 0, hand = 0;
    if (R && g.mag) {
      if (R.shell) { const k = r, q = seg(k, 0, .35), b = seg(k, .72, 1); hold.lerp(new V3(-.02, -.12, -.08), q * (1 - b)); const u = seg(k, .35, .7) * (1 - b); hold.lerp(new V3(0, -.03, -.09), u); hand = q * (1 - b); }
      else { const out = seg(r, .17, .33), inn = seg(r, .46, .64), grab = seg(r, .02, .17) * (1 - seg(r, .68, .82)); magOff = out * (1 - inn); const m = new V3(0, I.magAt[1] - (pistol ? .02 : .05), -I.magAt[0]); hand = grab; hold.lerp(m, grab); hold.y -= magOff * .3; hold.x -= magOff * .1; hold.z += magOff * .06; g.mag.position.set(-magOff * .1, -magOff * .3, magOff * .06); g.mag.rotation.set(magOff * .3, 0, magOff * .4); if (R.empty && !I.boltAction) { const c = seg(r, .82, .88) * (1 - seg(r, .92, .97)); if (g.bolt) g.bolt.position.z = c * .045; rot.x += c * .06; hold.lerp(new V3(-.02, .06, .02), seg(r, .74, .84) * (1 - seg(r, .92, 1)) * (pistol ? 1 : .8)); } if (r > .6 && r < .72) rot.x += Math.sin((r - .6) / .12 * P) * .05; }
    } else if (g.mag) { g.mag.position.set(0, 0, 0); g.mag.rotation.set(0, 0, 0); }

    const gp = this.gunPos; gp.position.copy(off); gp.quaternion.setFromEuler(E.set(rot.x, rot.y, rot.z, 'YXZ')); gp.updateMatrix();
    this.root.quaternion.copy(o.quat); this.cam.quaternion.copy(o.quat); this.cam.rotation.z = this.cam.rotation.z;

    // bras
    for (const a of this.arms) {
      const s = a.s, left = s < 0, hq = Q2; let p;
      if (!left) { p = new V3(0, I.knife ? 0 : -.042, I.knife ? 0 : .012); hq.setFromEuler(E.set(I.knife ? P / 2 : .28, .12, 0, 'XYZ')); if (trig) { p.lerp(trig.p, trig.k); } }
      else { p = hold; if (I.knife) { a.h.visible = a.f.visible = a.u.visible = false; continue; } hq.setFromEuler(E.set(lhRot[0] * (1 - hand * .75), lhRot[1], 0, 'YXZ')); hq.multiply(Q1.setFromAxisAngle(YAX, lhRot[2] * (1 - hand * .6))); }
      a.h.visible = a.f.visible = a.u.visible = true; const wp = p.clone().applyQuaternion(gp.quaternion).add(gp.position); if (left && thr > 0) { const c = clamp(this.throwT / .7), z = seg(c, .3, .55); wp.lerp(new V3(-.17 + z * .08, .02 + Math.sin(c * P) * .07 - z * .05, -.24 - z * .22), Math.min(1, thr * 1.4)); } const wq = hq.clone().premultiply(gp.quaternion); a.h.position.copy(wp); a.h.quaternion.copy(wq);
      const wr = new V3(s * .03, -.008, .085).applyQuaternion(wq).add(wp), sh = new V3(s * .19, -.27 - this.sp * .02, .12), el = new V3(), pole = new V3(s * .7, -1, .15), end = reach(sh, wr, pole, .31, .285, el).clone();
      const put = (m, from, to) => { m.position.copy(from); m.quaternion.setFromUnitVectors(new V3(0, -1, 0), to.clone().sub(from).normalize()); }; put(a.u, sh, el); put(a.f, el, wr); a.f.scale.y = el.distanceTo(wr) / .245;
    }

    // lumière
    if (this.flash.visible) { this.flash.position.set(0, I.muzzle[1], -I.muzzle[0] - .03); this.flash.scale.setScalar((pistol ? .15 : .21) * (o.sup ? .25 : 1) * (1 - A * .5)); if ((this.flT -= dt) < 0) this.flash.visible = false; } this.fl.intensity *= Math.exp(-dt * 40);
    gp.updateMatrixWorld(); this.root.updateMatrixWorld(true); this.muzzle.set(0, I.muzzle[1], -I.muzzle[0]).applyMatrix4(gp.matrixWorld); this.fl.position.copy(this.muzzle); this.eject = new V3(I.eject[2], I.eject[1], -I.eject[0]).applyMatrix4(gp.matrixWorld);
    this.sun.intensity += (this.sunPow * (o.shade ? .04 : 1) - this.sun.intensity) * Math.min(1, dt * 8);
  }
}
