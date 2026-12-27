// Soldats : modèle assemblé selon la tenue (tenue.js), animation par cinématique inverse.
import * as THREE from 'three';
import { camo } from './textures.js';
import { LOOK, DEFAULT_LOOK, outfit, suit, binds } from './tenue.js';
import { lit, probe as light } from './light.js';
import { buildGun, gunMaterials, gunMono } from './guns.js';
import { SKINS, skinMat, skinMaterials } from './skins.js';
import { dancePose, AT } from './dances.js';

const P = Math.PI, Q = P / 2, V3 = THREE.Vector3, st = v => (v = Math.max(0, Math.min(1, v)), v * v * (3 - 2 * v));
export { LOOK, DEFAULT_LOOK };

// nom, parent, position au repos
export const BONES = [
  ['hips', -1, 0, .95, 0], ['spine', 0, 0, 1.08, 0], ['chest', 1, 0, 1.25, 0], ['neck', 2, 0, 1.49, 0], ['head', 3, 0, 1.57, -.01],
  ['uaR', 2, .195, 1.42, 0], ['faR', 5, .195, 1.14, 0], ['haR', 6, .195, .88, 0], ['uaL', 2, -.195, 1.42, 0], ['faL', 8, -.195, 1.14, 0], ['haL', 9, -.195, .88, 0],
  ['thR', 0, .1, .92, 0], ['shR', 11, .1, .49, 0], ['foR', 12, .1, .08, 0], ['thL', 0, -.1, .92, 0], ['shL', 14, -.1, .49, 0], ['foL', 15, -.1, .08, 0],
];
const B = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

// q : 0 = menu, 1 = de près, 2 = à mi-distance, 3 = au loin.
// Prépare à l'avance les modèles d'un joueur, pour éviter un à-coup quand il apparaît.
export function prepare(look, lo, sk) { const L = { ...DEFAULT_LOOK, ...look }; outfit(L, 1); camo(L.camo); if (lo) for (const [w, o] of [[lo.p, lo.po], [lo.s, lo.so], ['knife', 'iron']]) for (const q of [1, 2]) gunMono(w, o, w === 'knife' ? 0 : lo.sup, lo.fin, q, SKINS[sk?.[w]] ? sk[w] : ''); }

const gunSkin = (probe, cheap) => lit(cheap ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .45, roughness: .55 }), { uProbe: probe, cheap, grain: 'metal', scale: 5 });

const a1 = new V3(), a2 = new V3(), a3 = new V3(), a4 = new V3(), a5 = new V3(), a6 = new V3(), m1 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler();
const YAX = new V3(0, 1, 0), XAX = new V3(1, 0, 0);
// Mains de soutien, dans le repère de l'arme (y : côté de l'index, z : vers le poignet) : sous le garde-main, puis sur le chargeur.
const grip = (y, z) => { const x = new V3().crossVectors(y, z).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new V3().crossVectors(z.normalize(), x), z)); };
export const UNDER = grip(new V3(0, .05, -1), new V3(-.86, -.40, .30)), ONMAG = grip(new V3(0, 1, 0), new V3(-.62, -.25, .74));
const BAR = [1, -1].map(s => grip(new V3(-s, .06, -.12), new V3(s * .12, .22, 1)));          // guidon de la moto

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
    this.root = new THREE.Group(); this.root.userData.moving = true; this.low = low; this.q = low ? 2 : 0; this.poseAt = new V3(); this.hw = new THREE.Quaternion(); this.probe = light();
    this.bones = BONES.map(([n]) => { const b = new THREE.Bone(); b.name = n; return b; });
    BONES.forEach(([, p, x, y, z], i) => { const b = this.bones[i]; if (p < 0) { b.position.set(x, y, z); return; } const q = BONES[p]; b.position.set(x - q[2], y - q[3], z - q[4]); this.bones[p].add(b); });
    this.plain = cheap; this.mat = suit(this.probe, cheap); this.gmat = low ? gunSkin(this.probe, cheap) : null;
    this.phase = 0; this.t = Math.random() * 9; this.lean = 0; this.hip = .93; this.spd = 0; this.dead = 0; this.side = 1; this.twist = 0; this.fall = 0; this.kick = 0; this.air = 0; this.sprint = 0; this.reload = 0; this.crouch = this.slideK = this.flyK = this.hangK = 0; this.mx = this.mz = 0; this.adsK = 0;
    this.gunRoot = new THREE.Group(); this.root.add(this.gunRoot); this.guns = new Map(); this.head = new V3(); this.pelvis = new V3(); this.neckP = new V3(); this.feet = [new V3(), new V3()]; this.knees = [new V3(), new V3()]; this.muzzle = new V3();
    this.setLook(look);
  }
  setLook(l) {
    this.look = { ...DEFAULT_LOOK, ...l };
    const g = outfit(this.look, this.q); this.mat.dress(this.look);
    if (this.mesh) { this.mesh.geometry = g; return; }
    this.mesh = new THREE.SkinnedMesh(g, this.mat); this.mesh.add(this.bones[0]); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.root.add(this.mesh);
    this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.bones, binds(BONES.map(b => b.slice(2)))), new THREE.Matrix4()); this.mesh.boundingSphere = new THREE.Sphere(new V3(0, 1, 0), 1.4);
  }
  setGun(id, optic = 'iron', sup = 0, fin = 0, skin = '') {
    if (!SKINS[skin]) skin = ''; const k = `${id}|${optic}|${sup}|${fin}|${skin}`; if (this.gunKey === k) return; this.gunKey = k;
    if (this.low) {
      this.gunLod = [1, 2].map(q => gunMono(id, optic, sup, fin, q, skin)); this.skin = skin; const M = skin ? (this.smats ||= new Map()).get(skin) || this.smats.set(skin, skinMat(skin, 0, this.probe, this.plain)).get(skin) : this.gmat; if (this.gunMesh) this.gunMesh.material = M; else { this.gunMesh = new THREE.Mesh(this.gunLod[0].g, M); this.gunMesh.castShadow = true; this.gunMesh.frustumCulled = false; this.gunRoot.add(this.gunMesh); }
      this.gun = this.gunLod[0]; this.gunMesh.geometry = this.gunLod[this.q > 2 ? 1 : 0].g; return;
    }
    if (this.gun) this.gunRoot.remove(this.gun.root);
    if (!this.guns.has(k)) { if (!this.gmats || this.gfin !== fin) { this.gmats = gunMaterials(this.probe, fin, true); this.gfin = fin; } this.guns.set(k, buildGun(id, { optic, sup, mats: skin ? skinMaterials(skin, this.probe, this.gmats) : this.gmats, skin })); }
    this.gun = this.guns.get(k); this.gunRoot.add(this.gun.root);
  }
  // Finesse du modèle selon la distance.
  detail(q) { if (q === this.q) return; this.q = q; this.mesh.geometry = outfit(this.look, q); if (this.gunMesh) this.gunMesh.geometry = this.gunLod[q > 2 ? 1 : 0].g; }
  cheap(v) { this.plain = v; this.smats?.clear(); this.mat.dispose(); this.gmat?.dispose(); this.mat = suit(this.probe, v); this.mat.dress(this.look); this.mesh.material = this.mat; if (this.gmat) { this.gmat = gunSkin(this.probe, v); if (this.gunMesh) { this.gunMesh.material = this.gmat; const k = this.gunKey?.split('|'); if (this.skin && k) { this.gunKey = ''; this.setGun(k[0], k[1], +k[2], +k[3], this.skin); } } } }
  // Avance l'animation sans la calculer (soldat hors de vue).
  idle(dt, sp) { this.t += dt; this.spd += (sp - this.spd) * Math.min(1, dt * 11); this.phase = (this.phase + dt * this.spd / (Math.min(1.5, .55 + this.spd * .16) * 1.35)) % 1; }
  shot() { this.kick = 1; }
  die(dx, dz) { this.dead = 1e-4; this.fall = Math.atan2(dx, dz); this.twist = (Math.random() - .5) * 1.2; this.side = Math.random() < .5 ? -1 : 1; }
  revive() { this.dead = 0; this.mesh.visible = true; this.mat.fx?.uFx.value.set(0, 0); this.root.scale.setScalar(1); }

  // o : vitesse locale mx (droite) / mz (avant), pitch, crouch, sprint, air, slide, ads, reload, lean
  pose(dt, o) {
    this.gunRoot.visible = true; this.t += dt; const b = this.bones, k = Math.min(1, dt * 11), g = this.gun?.info, sp = Math.hypot(o.mx, o.mz);
    const L = (n, v, s = k) => this[n] += (v - this[n]) * s;
    L('spd', sp); L('mx', o.mx); L('mz', o.mz); L('sprint', o.sprint && sp > 3 ? 1 : 0); L('crouch', o.crouch ? 1 : 0); L('slideK', o.slide ? 1 : 0); L('air', o.air ? 1 : 0); L('reload', o.reload ? 1 : 0, Math.min(1, dt * 7)); L('lean', o.lean || 0); L('adsK', o.ads ? 1 : 0); L('flyK', o.sky === 1 ? 1 : 0, Math.min(1, dt * 6)); L('hangK', o.sky === 2 ? 1 : 0, Math.min(1, dt * 6)); this.kick *= Math.exp(-dt * 16);
    const D = this.dead ? Math.min(1, (this.dead += dt) / .75) : 0, fall = D * D * (3 - 2 * D);
    const stride = Math.min(1.5, .55 + this.spd * .16); this.phase = (this.phase + dt * this.spd / (stride * 1.35)) % 1;
    // marche : le bassin monte sur la jambe d'appui ; course : il s'écrase à l'appui et remonte pendant la suspension
    const move = Math.min(1, this.spd / 1.2) * (1 - this.air) * (1 - fall), run = Math.min(1, Math.max(this.sprint, (this.spd - 3.4) / 2.2)) * (1 - this.crouch), sw = Math.abs(Math.sin(this.phase * P * 2)), bob = ((1 - sw) * .022 * (1 - run) + sw * .058 * run) * move, ph2 = this.phase * P * 2;
    const rd = fall ? null : o.ride, hipY = rd ? rd.k === 'planche' ? .8 : rd.k === 'moto' ? .74 : .62 : (.93 - this.crouch * .34 - this.slideK * .6 - bob + Math.sin(this.t * 1.7) * .004) * (1 - fall) + .13 * fall;
    const hips = b[B.hips], pitch = o.pitch * (1 - fall), lean = this.lean;
    hips.position.set(-lean * .1 + Math.sin(ph2) * .022 * move * (1 - run * .6) * (1 - this.crouch * .5), hipY, this.crouch * .06);
    e1.set(-this.mz * .012 - this.sprint * .2 - run * .04 - this.crouch * .1 + this.slideK * .62, Math.atan2(this.mx, Math.abs(this.mz) + 2.5) * -.35 * move + Math.cos(ph2) * (.09 + run * .05) * move, lean * .1 - this.slideK * .1 + Math.sin(ph2) * .035 * move * (1 - run), 'YXZ'); hips.quaternion.setFromEuler(e1);
    if (rd) this.seated(rd, hips, o.steer || 0);
    const F = this.flyK * (1 - fall), H = this.hangK * (1 - fall), FH = Math.max(F, H);           // chute libre, puis sous voile
    if (F > .01) hips.quaternion.multiply(q1.setFromAxisAngle(XAX, -1.32 * F)); if (H > .01) hips.quaternion.multiply(q1.setFromAxisAngle(XAX, -.16 * H));
    if (fall > 0) { a1.set(Math.sin(this.fall), 0, Math.cos(this.fall)); a2.crossVectors(YAX, a1).normalize(); q1.setFromAxisAngle(a2, fall * Q * .98); q2.setFromAxisAngle(YAX, this.twist * fall); hips.quaternion.premultiply(q2).premultiply(q1); hips.position.addScaledVector(a1, fall * .5); }
    const u = 1 - fall;
    b[B.spine].quaternion.setFromEuler(e1.set((pitch * .3 - this.sprint * .14 - this.crouch * .16 - this.slideK * .16) * u + fall * .1, -Math.cos(ph2) * (.05 + run * .03) * move * u, lean * .14 - Math.sin(ph2) * .02 * move * u)); b[B.chest].quaternion.setFromEuler(e1.set((pitch * .35 - .04 - this.crouch * .1 - this.slideK * .14 + Math.sin(this.t * 1.7) * .01) * u, -.46 * u * (g?.pistol || g?.knife ? 0 : 1) - Math.cos(ph2) * .04 * move * u, lean * .16)); b[B.neck].quaternion.setFromEuler(e1.set(fall * .2, .4 * u * (g?.pistol || g?.knife ? 0 : 1), 0));
    b[B.head].quaternion.setFromEuler(e1.set((pitch * .3 + this.sprint * .3 + this.crouch * .3 - this.slideK * .3 + this.mz * .01 + .02) * u + fall * .2 * this.side, (.03 - this.adsK * .02) * u + fall * .5 * this.side, -lean * .22 + this.adsK * -.1 * u));
    if (rd) this.sit(rd, o.steer || 0, pitch);
    this.poseAt.copy(this.root.position); this.root.updateMatrixWorld(true); const inv = m1.copy(this.root.matrixWorld).invert().clone();
    const at = (n, out) => out.setFromMatrixPosition(b[n].matrixWorld).applyMatrix4(inv), qOf = n => new THREE.Quaternion().setFromRotationMatrix(b[n].matrixWorld).premultiply(this.rootQi);
    (this.rootQ ||= new THREE.Quaternion()).copy(this.root.quaternion); (this.rootQi ||= new THREE.Quaternion()).copy(this.rootQ).invert();

    // jambes
    const hq = qOf(B.hips);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, th = i ? B.thL : B.thR, hip = at(th, new V3()), p = (this.phase + i * .5) % 1, A = Math.min(.52, .12 + this.spd * .07) * move, dir = Math.max(.01, this.spd);
      let f, lift = 0, w = 0; if (p < .5) f = 1 - p * 4; else { w = (p - .5) * 2; f = -Math.cos(Math.pow(w, 1 + run * .35) * P); lift = (Math.sin(Math.pow(w, .8 - run * .25) * P) * (.075 + this.spd * .024) + Math.sin(w * P) * run * .05) * move; }
      const foot = this.feet[i].set(s * (.1 + this.crouch * .03) + this.mx / dir * f * A, .08 + lift, -this.mz / dir * f * A + (i ? -.05 : .07) * (1 - move) * (1 + this.crouch * 2.6));
      if (this.slideK > .01) foot.lerp(a4.set(i ? -.2 : .12, i ? .09 : .13, i ? -.34 : -.86), this.slideK);
      foot.y += this.air * (i ? .26 : .12); foot.z += this.air * (i ? -.12 : .16);
      if (fall > 0) { const qd = a4.set(s * .14, -.78 + (i ? .12 : 0), s * .05).applyQuaternion(hq); foot.lerp(qd.add(hip).setY(Math.max(.07, qd.y)), fall); }
      if (FH > .01) { const w = Math.sin(this.t * 2.3 + i * 2) * .03; foot.lerp(a4.set(s * (.13 + F * .16), -.72 + F * .16 + w, F * .34 - H * (.1 + i * .08)).applyQuaternion(hq).add(hip), FH); }
      if (rd) { if (rd.k === 'planche') foot.set(i ? .02 : -.02, .1, i ? -.38 : .36); else if (rd.k === 'moto') foot.set(s * .25, .13, rd.drv ? -.02 : -.12); else foot.set(s * .13, .4, -.6); }
      const pole = new V3(s * (rd ? rd.k === 'planche' ? -.9 : rd.k === 'moto' ? .45 : .1 : .12), rd ? .8 : .1, -1).applyQuaternion(fall > .5 || FH > .5 ? hq : q1.identity()), kn = this.knees[i], end = reach(hip, foot, pole, .43, .41, kn).clone();
      aim(b[th], hip, kn, pole, hq); aim(b[th + 1], kn, end, pole, b[th].wq); q1.setFromEuler(e1.set((p < .5 ? .28 * (1 - st(p / .09)) - .6 * st((p - .32) / .18) : -.45 * Math.sin(w * P) * (1 - w * .6) + .25 * st((w - .78) / .22)) * move, 0, 0)); if (fall > .5 || FH > .5) q1.copy(hq); b[th + 2].quaternion.copy(q2.copy(b[th + 1].wq).invert().multiply(q1)); this.feet[i].copy(end);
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
        if (i && !g.pistol) { const m = Math.sin(this.t * 5) * .5 + .5; a2.set(0, g.lh[1], -g.lh[0] * .74); if (R > .01) a2.lerp(a3.set(0, g.magAt[1] - .07 * m, -g.magAt[0]), R); a2.y -= .012 * (1 - R); hq2.copy(UNDER).slerp(ONMAG, R); }
        else { a2.set(i ? -.014 : 0, i ? g.lh[1] - .01 : g.knife ? 0 : -.04, i ? -g.lh[0] : g.knife ? 0 : .012); hq2.setFromEuler(e1.set(g.knife ? Q : .3, i ? -.55 : .1, 0)); }
        w.copy(a2).applyQuaternion(gr.quaternion).add(gr.position); hq2.premultiply(gr.quaternion); w.add(a3.set(s * .03, -.008, .066).applyQuaternion(hq2));
      } else { w.set(s * .27, -.42, -.12).applyQuaternion(cq).add(sh); hq2.copy(cq).multiply(q1.setFromEuler(e1.set(Q, 0, 0))); }
      if (FH > .01) { a2.set(s * (F * .42 + H * .1), F * .26 + H * .46, F * .06 - H * .06).applyQuaternion(cq).add(sh); w.lerp(a2, FH); hq2.slerp(q1.copy(cq), FH); this.gunRoot.visible = FH < .5; }
      if (rd && (rd.drv || rd.k === 'planche')) { this.gunRoot.visible = false; const t = o.steer || 0; if (rd.k === 'moto') w.set(s * .36, .885 + s * t * .02, -.36 + s * t * .11); else if (rd.k === 'buggy') w.set(s * .15, .94 + s * t * .07, -.42); else w.set(i ? .2 + t * .1 : -.1 + t * .1, 1.18 + Math.sin(this.t * 2 + i) * .02, i ? -.62 : .6); if (rd.k === 'moto') { hq2.copy(BAR[i]); w.add(a3.set(s * .03, -.008, .05).applyQuaternion(hq2)); } else hq2.copy(cq).multiply(q1.setFromEuler(e1.set(rd.k === 'planche' ? 0 : 1.2, 0, 0))); }
      if (fall > 0) { a2.set(s * .32, i ? .28 : -.3, .06).applyQuaternion(cq).add(sh); a2.y = Math.max(.05, a2.y); w.lerp(a2, fall); }
      const pole = new V3(s * .55, -1, .35).applyQuaternion(cq), el = new V3(), end = reach(sh, w, pole, .28, .26, el).clone(); a5.copy(pole).negate().clone();
      // repos de la main : poignet vers +y, soit une rotation de -90° autour de x ; l'avant-bras suit la main, le bras à moitié
      const pn = new V3(0, 0, -1).applyQuaternion(cq), hand = fall > .5 || FH > .5; q1.copy(hq2).multiply(q2.setFromAxisAngle(XAX, Q)); const hw = this.hw.copy(q1), hu = hand ? pn : new V3(0, 0, -1).applyQuaternion(hw).lerp(pn, .15).normalize();
      aim(b[ua], sh, el, hu.clone().lerp(pn, .5).normalize(), cq); aim(b[ua + 1], el, end, hu, b[ua].wq); if (hand) hw.copy(b[ua + 1].wq); b[ua + 2].quaternion.copy(q2.copy(b[ua + 1].wq).invert().multiply(hw));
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
