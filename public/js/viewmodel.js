// Arme et bras à la première personne : visée, recul, rechargement, changement d'arme.
import * as THREE from 'three';
import { buildGun, gunMaterials, reticleTexture, FINISHES } from './guns.js';
import { SKINS, skinMaterials } from './skins.js';
import { reach, UNDER, ONMAG } from './soldier.js';
import { Mains } from './mains.js';
import { probe as light } from './light.js';
import { flashTex } from './effects.js';

const V3 = THREE.Vector3, P = Math.PI, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ease = v => (v = clamp(v), v * v * (3 - 2 * v)), seg = (t, a, b) => ease((t - a) / (b - a));
const LREST = new THREE.Vector3(-.22, -.42, -.12), KGRIP = new THREE.Vector3(-.004, .004, .012);      // poignet : le manche du couteau passe dans le creux du poing
                 // main gauche au repos, sous le champ
const back = v => (v = clamp(v) - 1, 1 + 2.1 * v * v * v + 1.1 * v * v);                // arrive avec un petit dépassement, puis se pose
const E = new THREE.Euler(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), YAX = new V3(0, 1, 0), XAX = new V3(1, 0, 0);

// Place un os du bras (repos : pointe vers -y) entre deux points, `up` fixant le côté du pouce.
const LW = new V3(), LQ = new THREE.Quaternion();
function put(b, from, to, up, L) { const y = new V3().subVectors(from, to), d = y.length(); y.divideScalar(d); const x = new V3().crossVectors(y, up).normalize().negate(), z = new V3().crossVectors(x, y); b.position.copy(from); b.quaternion.setFromRotationMatrix(M.makeBasis(x, y, z)); b.scale.set(1, d / L, 1); }

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(56, 1, .008, 12); this.scene.add(this.cam);
    this.probe = light(); this.root = new THREE.Group(); this.scene.add(this.root); this.gunPos = new THREE.Group(); this.root.add(this.gunPos);
    this.sun = new THREE.DirectionalLight('#fff', 1); this.scene.add(this.sun, this.sun.target); this.fill = new THREE.DirectionalLight('#dfe6f0', 1); this.rim = new THREE.DirectionalLight('#fff1dc', 1); this.scene.add(this.fill, this.rim); this.fl = new THREE.PointLight('#ffb765', 0, 2, 1.5); this.scene.add(this.fl);
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: flashTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(3, 2.5, 1.9) })); this.flash.visible = false; this.gunPos.add(this.flash);
    this.ret = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(2.2, 2.2, 2.2) })); this.ret.renderOrder = 20; this.gunPos.add(this.ret);
    this.ads = 0; this.kz = this.kx = this.ky = this.vkz = this.vkx = 0; this.sx = this.sy = 0; this.sp = 0; this.bob = 0; this.eq = 0; this.bolt = 0; this.t = 0; this.land = 0; this.slide = 0; this.guns = new Map(); this.mg = {}; this.muzzle = new V3(); this.throwT = 9; this.stab = 9; this.cycle = 9; this.pulse = { value: 0 }; this.insp = 0; this.deb = 9; this.jolt = 0; this.ready = 0; this.fam = null; this.kk = { kick: 0, ads: 0, eq: 1, sway: [0, 0] };
  }

  attach(world) {                                                       // reprend la lumière de la map
    const k = world.sky; this.world = world; this.scene.environment = world.env; this.scene.environmentIntensity = 1.1; this.sun.color.set(k.sunCol); this.sunPow = k.key || k.sunPow; this.shut = !!world.map.closed; this.sun.position.copy(world.sunDir); this.rim.color.set(k.sunCol).lerp(new THREE.Color('#ffffff'), .4); this.fillPow = k.open * (world.map.sky === 'night' ? 5.2 : 3.1);
  }
  setLook(l, cheap = this.low) {
    this.look = l; if (!this.hands || !!cheap !== !!this.low) { this.low = cheap; if (this.hands) this.root.remove(this.hands.group); this.hands = new Mains(this.probe, cheap); this.arms = this.hands.arms; this.root.add(this.hands.group); } this.hands.dress(l);
  }

  setGun(id, optic, sup, fin, ret, retColor, skin = '') {
    if (!SKINS[skin]) skin = ''; const k = [id, optic, sup, skin || fin, skin && this.low].join('|');
    if (!this.guns.has(k)) { fin %= FINISHES.length; let m = this.mg[fin] ||= gunMaterials(this.probe, fin); if (skin) m = this.mg[skin + !!this.low] ||= skinMaterials(skin, this.probe, m, this.pulse, this.low); if (this.guns.size > 40) this.guns.clear(); this.guns.set(k, buildGun(id, { optic, sup, mats: m, shadow: false, skin })); }
    if (this.gun) this.gunPos.remove(this.gun.root); this.gun = this.guns.get(k); this.gunPos.add(this.gun.root); this.eq = 0; this.fam = SKINS[skin] || null; this.insp = 0; this.deb = this.fam?.r > 1 ? 0 : 9; this.pulse.value = skin ? .8 : 0; { const g = this.fam?.glow; this.flash.material.color.setRGB(...(g ? g.map(v => v * 3.2 + .35) : [3, 2.5, 1.9])); this.fl.color.setRGB(...(g || [1, .47, .13])); } this.reload = null; this.cycle = 9;
    const s = this.gun.info.sight, dot = s && ['reddot', 'holo'].includes(optic); this.ret.visible = !!dot; if (dot) { this.ret.material.map = reticleTexture(ret, retColor); this.ret.material.needsUpdate = true; this.ret.position.set(0, s[1], -s[0] + .004); this.ret.scale.setScalar(s[2] * (optic === 'holo' ? 2 : 1.7)); }
  }

  // Prendre l'arme en main pour l'admirer (Y).
  inspect() { if (this.insp || this.reload || this.ads > .1) return false; this.insp = 1e-3; this.pulse.value = Math.max(this.pulse.value, .5); return true; }
  fire(w) { this.insp = 0; this.deb = 9; this.pulse.value = 1; this.jolt = 1; const k = Math.min(1.6, .55 + w.kick * .32); this.vkz += .55 * k; this.vkx += 1.5 * k * (this.ads > .5 ? .35 : 1); this.ky = (Math.random() - .5) * .03 * k; this.bolt = 1; if (this.gun.info.boltAction || this.gun.info.pump) this.cycle = 0; if (!this.gun.info.knife && !this.gun.info.bow) { this.flash.visible = true; this.flash.rotation.z = Math.random() * 6; this.flT = .035; this.fl.intensity = 3; } }
  startReload(d, empty, shell) { this.insp = 0; this.deb = 9; this.pulse.value = Math.max(this.pulse.value, .45); this.reload = { t: 0, d, empty, shell }; }

  update(dt, o) {
    this.t += dt; const g = this.gun; if (!g) return; const I = g.info, lerp = (n, v, s) => { this[n] += (v - this[n]) * Math.min(1, dt * s); };
    this.eq = Math.min(1, this.eq + dt * 2.7); this.ads += clamp((o.ads ? 1 : 0) - this.ads, -dt / o.adsTime, dt / o.adsTime); lerp('sp', o.sprint ? 1 : 0, 9); lerp('slide', o.slide ? 1 : 0, 10); lerp('sx', clamp(-o.dx * .0011, -.06, .06), 11); lerp('sy', clamp(-o.dy * .0011, -.06, .06), 11); lerp('land', 0, 9);
    this.vkz += (-this.kz * 420 - this.vkz * 26) * dt; this.kz += this.vkz * dt; this.vkx += (-this.kx * 330 - this.vkx * 24) * dt; this.kx += this.vkx * dt; this.ky *= Math.exp(-dt * 14); this.bolt *= Math.exp(-dt * 24); this.cycle += dt; this.throwT += dt; this.stab += dt; this.pulse.value *= Math.exp(-dt * 6); this.jolt *= Math.exp(-dt * 8); this.deb += dt; if (this.insp && ((this.insp += dt) > 4.2 || o.ads || o.sprint || this.throwT < .5)) this.insp = 0; this.ins = (this.ins || 0) + ((this.insp ? 1 : 0) - (this.ins || 0)) * Math.min(1, dt * 7);
    const A = ease(this.ads), h = 1 - A, sp = o.speed; this.bob += dt * (o.ground ? sp : 0) * 1.72; const amp = Math.min(1, sp / 5) * (.12 + h * .88) * (o.ground ? 1 : .2), bx = Math.sin(this.bob) * .0085 * amp, by = -Math.abs(Math.cos(this.bob)) * .009 * amp, br = Math.sin(this.t * 1.3) * .0011 * (.25 + h);
    const eq = 1 - back(this.eq), R = this.reload; let r = 0, off = new V3(), rot = new V3();
    if (R) { R.t += dt; if (R.t >= R.d) this.reload = null; r = clamp(R.t / R.d); }

    const pistol = I.pistol, hip = I.knife ? [.125, -.118, -.31] : I.item && !pistol ? [.12, -.12, -.36] : I.bow ? [.07, -.1, -.2] : pistol ? [.1, -.125, -.38]  : I.sight && I.sight[0] - .2 > .1 || I.boltAction ? [.118, -.158, -.300] : [.104, -.150, -.245], az = pistol ? -.36 : g.id === 'ak47' ? -.115 : I.sight ? I.sight[0] - .2 : -.17; const fv = 56 - 11 * A; if (Math.abs(this.cam.fov - fv) > .05) { this.cam.fov = fv; this.cam.updateProjectionMatrix(); }
    const tilt = R ? Math.sin(clamp(r / .82) * P) ** .7 : 0, thr = this.throwT < .7 ? Math.sin(this.throwT / .7 * P) : 0, S = this.sp * h * (1 - tilt);
    off.set(hip[0] * h + bx + this.sx * .35 * h, hip[1] * h - I.eye * A + by + br + this.sy * .3 * h, hip[2] * h + az * A);
    off.y -= eq * (I.knife ? .16 : .19) + this.land * .05 + thr * .1; off.x += eq * .045; off.z += eq * .05; off.z += this.kz * (h * .6 + .4);
    rot.set(Math.cos(this.bob * 2) * .007 * amp * h + this.kx * (h * .7 + .3) + this.sy * .8 * (h + .12) - eq * (I.knife ? .35 : .6) - thr * .3, this.sx * 1.1 * (h + .12) + this.ky * h + .02 * h - eq * .22, this.sx * -.9 * h - bx * 1.6 + Math.sin(this.bob) * .014 * amp * h + eq * (I.knife ? .7 : .5));
    if (I.bow) { off.x += .052 * A; rot.z -= .30 * A; }                 // l'arc se penche : la cible reste dégagée
    off.x += S * (pistol ? -.02 : -.05); off.y -= S * (pistol ? .05 : .035); off.z += S * .04; rot.x += S * (pistol ? .5 : -.22); rot.y += S * (pistol ? .1 : .82); rot.z += S * (pistol ? 0 : .3) + this.slide * .35 * h; rot.z += (o.lean || 0) * -.1;
    if (R) { off.x -= tilt * (pistol ? .035 : .02); off.y += tilt * (pistol ? .05 : .045); off.z -= tilt * .03; rot.x += tilt * (pistol ? .34 : .42); rot.z -= tilt * (R.shell ? -.35 : .40); rot.y += tilt * (R.shell ? .16 : .30); }
    // Inspection (Y), 4,2 s. Arme : flanc gauche, puis flanc droit et dessus, l'arme poussée devant pour que la crosse reste loin.
    let twirl = 0, rel = 0;
    if (this.ins > .002 && !I.knife) {
      const n = this.ins, t = this.insp || 4.2, L = Math.max(.12, (I.muzzle[0] - I.stock) / 2), a = seg(t, .05, .75) * (1 - seg(t, 1.75, 2.45)), b = seg(t, 1.85, 2.6) * (1 - seg(t, 3.45, 4.15)), w = Math.sin(t * 1.9) * .025, k = pistol ? .7 : 1;
      rot.y += n * (a * .92 * k - b * (pistol ? .95 : .88)); rot.z += n * (a * -.28 + b * .22 + w); rot.x += n * (a * .08 + b * .06 + Math.sin(t * 1.3) * .015);
      off.x += n * (a * -.055 + b * (pistol ? -.01 : .01)); off.y += n * (a * .035 + b * .04 + Math.sin(t * 2.4) * .004); off.z -= n * (a * (.05 + L * (pistol ? .2 : .32)) + b * (pistol ? .06 + L * .3 : .12 + L * .62));
      rel = n * seg(t, 1.8, 2.3) * (1 - seg(t, 3.4, 3.9));             // la main gauche lâche la garde pendant que l'arme montre son flanc droit
    }
    if (I.knife && this.ins > .002) {
      const n = this.ins, t = this.insp || 4.2, a = seg(t, .05, .65), c = seg(t, 2.45, 3.05) * (1 - seg(t, 3.5, 4.15)), K = [-.12 - c * .3, 1.48 - c * .22, P], O = [.03, -.06 + c * .015, -.33 - c * .02];
      twirl = (P * 2 * ease(clamp((t - 1.35) / .85)) + c * P / 2) * a;               // la lame tourne entre les doigts, la main ne bouge pas
      const m = n * a; rot.x = rot.x * (1 - m) + (K[0] + 1.16 * 0) * m; rot.y = rot.y * (1 - m) + K[1] * m; rot.z = rot.z * (1 - m) + K[2] * m; off.x = off.x * (1 - m) + O[0] * m; off.y = off.y * (1 - m) + (O[1] + Math.sin(t * 2.2) * .004) * m; off.z = off.z * (1 - m) + O[2] * m;
      rot.x += (1 - m) * 1.16; rot.y += (1 - m) * 1.02;
    }
    if (I.knife && this.ins <= .002) { rot.x += 1.16; rot.y += 1.02; if (this.stab < .5) { const t = this.stab / .5, a = seg(t, 0, .2) * (1 - seg(t, .2, .4)), k = seg(t, .16, .44) * (1 - seg(t, .56, 1)); off.x += a * .06 - k * .17; off.y += a * .05 + k * .02; off.z += a * .03 - k * .11; rot.x += a * .2 - k * .92; rot.y += a * -.5 + k * .42; rot.z += k * -.35; } }
    if (I.knife) g.root.rotation.z = twirl;

    // culasse, pompe, verrou
    let hold = new V3(0, I.lh[1], -I.lh[0]), trig = null, boltZ = 0;
    if (I.pump) { const c = seg(this.cycle, .16, .34) - seg(this.cycle, .36, .55); boltZ = c * .085; hold.z += boltZ; rot.x += c * .05; rot.z += c * .06; }
    else if (I.boltAction) { const a = seg(this.cycle, .2, .32) - seg(this.cycle, .78, .92), c = seg(this.cycle, .34, .5) - seg(this.cycle, .56, .74); g.bolt.rotation.z = 0; g.bolt.position.set(0, 0, c * .075); g.bolt.position.y = 0; const up = a * .95; g.bolt.position.y = Math.sin(up) * -.0 + .058 * (1 - Math.cos(up)); g.bolt.position.x = -Math.sin(up) * .058 * -1 * 0; g.bolt.quaternion.setFromAxisAngle(new V3(0, 0, 1), up); g.bolt.position.x = .058 * Math.sin(up); trig = a; rot.z += a * .1 * (1 - A * .6); rot.x -= a * .02; if (a > .01) trig = { k: a, p: new V3(.05 + .0 * a, .05 + up * .02, .048 + c * .075) }; else trig = null; }
    else boltZ = this.bolt * (pistol ? .034 : .04) + (o.empty && pistol && !R ? .03 : 0);
    if (g.bolt && !I.boltAction) g.bolt.position.z = boltZ;

    // rechargement : la main gauche retire puis remet le chargeur
    let magOff = 0, hand = 0, open = 0, free = 0;
    if (R && g.mag) {
      if (R.shell) { const k = r, q = seg(k, 0, .35), b = seg(k, .72, 1); hold.lerp(new V3(-.02, -.12, -.08), q * (1 - b)); const u = seg(k, .35, .7) * (1 - b); hold.lerp(new V3(0, -.03, -.09), u); hand = q * (1 - b); }
      else { const out = seg(r, .17, .33), inn = seg(r, .46, .64), grab = seg(r, .02, .17) * (1 - seg(r, .68, .82)); magOff = out * (1 - inn); const m = new V3(0, I.magAt[1] - (pistol ? .02 : .035), -I.magAt[0]); hand = grab; open = Math.max(Math.sin(seg(r, .0, .15) * P), Math.sin(seg(r, .66, .90) * P)); free = r > .5 ? 1 : .45; hold.lerp(m, grab); hold.y -= magOff * .3; hold.x -= magOff * .1; hold.z += magOff * .06; g.mag.position.set(-magOff * .1, -magOff * .3, magOff * .06); g.mag.rotation.set(magOff * .3, 0, magOff * .4); if (R.empty && !I.boltAction) { const c = seg(r, .82, .88) * (1 - seg(r, .92, .97)); if (g.bolt) g.bolt.position.z = c * .045; rot.x += c * .06; hold.lerp(new V3(-.02, .06, .02), seg(r, .74, .84) * (1 - seg(r, .92, 1)) * (pistol ? 1 : .8)); } if (r > .6 && r < .72) rot.x += Math.sin((r - .6) / .12 * P) * .05; }
    } else if (g.mag) { g.mag.position.set(0, 0, 0); g.mag.rotation.set(0, 0, 0); }

    if (g.tick) { const k = this.kk; k.kick = this.jolt; k.ads = A; k.eq = ease(this.deb / .8); k.sway[0] = this.sx; k.sway[1] = this.sy; g.tick(this.t, k); if (g.motes) g.motes.visible = A < .6; }
    const gp = this.gunPos; gp.position.copy(off); gp.quaternion.setFromEuler(E.set(rot.x, rot.y, rot.z, 'YXZ')); gp.updateMatrix();
    this.root.quaternion.copy(o.quat); this.cam.quaternion.copy(o.quat); this.cam.rotation.z = this.cam.rotation.z;

    // bras : [pose des doigts, décalage du poignet dans le repère de la main]
    const H = this.hands, kf = 1 - Math.exp(-dt * 22), knife = I.knife, held = I.item && !pistol;
    for (const a of this.arms) {
      const s = a.s, left = s < 0, hq = Q2; let p, w = [.031, -.004, .080], name = 'tir', to = null, tk = 0;
      if (!left) {
        p = knife ? KGRIP.clone() : new V3(0, held ? 0 : -.044, held ? 0 : .013); hq.setFromEuler(E.set(knife ? -P / 2 : held ? -.2 : .26, knife ? 0 : .10, 0, 'XYZ')); if (knife) { name = 'couteau'; w = [.030, .004, .078]; } else if (held) name = 'grip'; else if (I.bow) name = 'grip'; else if (this.ready > 0) name = 'tir';
        if (trig) { p.lerp(trig.p, trig.k); to = 'charg'; tk = trig.k; }
      } else {
        p = hold; const off2 = (knife || held) && !(thr > 0) || rel > .7; H.show(a, !off2); if (off2) continue;
        if (I.bow) { hq.setFromEuler(E.set(.2, -.15, 0, 'YXZ')); name = 'grip'; } else if (pistol) { hq.setFromEuler(E.set(.22, -.62, 0, 'YXZ')); name = 'appui'; w = [.046, -.012, .082]; } else { hq.copy(UNDER); name = 'garde'; w = [.018, -.004, .066]; }
        if (hand > 0) { hq.slerp(LQ.copy(ONMAG), hand); w = w.map((v, i) => v + ([.026, .0, .074][i] - v) * hand); to = 'charg'; tk = hand; } if (open > 0) { to = 'open'; tk = open; } if (thr > 0) { to = this.throwT < .26 ? 'poing' : 'open'; tk = 1; }
      }
      H.pose(a, name, kf, to, tk);
      const wp = p.clone().applyQuaternion(gp.quaternion).add(gp.position); if (left && open > 0) wp.addScaledVector(LW.set(-.075, .035, .02), Math.sin(open * P * .5) * free); if (left && rel > 0) wp.lerp(LREST, ease(rel / .7)); if (left && thr > 0) { const c = clamp(this.throwT / .7), z = seg(c, .3, .55); wp.lerp(new V3(-.17 + z * .08, .02 + Math.sin(c * P) * .07 - z * .05, -.24 - z * .22), Math.min(1, thr * 1.4)); } const wq = hq.clone().premultiply(gp.quaternion);
      const wr = new V3(s * w[0], w[1], w[2]).applyQuaternion(wq).add(wp), sh = new V3(s * .21, -.30 - this.sp * .02, .10), el = new V3(), pole = new V3(s * .8, -1, .1), end = reach(sh, wr, pole, .32, .29, el).clone(), up = new V3(0, 1, 0).applyQuaternion(wq);
      a.h.position.copy(wr); a.h.quaternion.copy(wq); put(a.u, sh, el, up, .28); put(a.f, el, wr, up, .26);
    }

    // lumière
    if (this.flash.visible) { this.flash.position.set(0, I.muzzle[1], -I.muzzle[0] - .03); this.flash.scale.setScalar((pistol ? .15 : .21) * (o.sup ? .25 : 1) * (1 - A * .5)); if ((this.flT -= dt) < 0) this.flash.visible = false; } this.fl.intensity *= Math.exp(-dt * 40);
    gp.updateMatrixWorld(); this.root.updateMatrixWorld(true); this.muzzle.set(0, I.muzzle[1], -I.muzzle[0]).applyMatrix4(gp.matrixWorld); this.fl.position.copy(this.muzzle); this.eject = new V3(I.eject[2], I.eject[1], -I.eject[0]).applyMatrix4(gp.matrixWorld);
    this.sun.intensity += (this.sunPow * (o.shade && !this.shut ? .04 : 1) - this.sun.intensity) * Math.min(1, dt * 8);
    { const s = 1 - this.sun.intensity / this.sunPow * .55; this.fill.intensity = this.fillPow * s; this.rim.intensity = this.fillPow * 1.5 * s; this.fill.position.set(-.75, .55, .6).applyQuaternion(this.cam.quaternion); this.rim.position.set(.35, .85, -.55).applyQuaternion(this.cam.quaternion); }      // appoint : les reliefs restent lisibles à l'ombre
  }
}
