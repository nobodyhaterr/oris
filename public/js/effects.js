// Particules, impacts, traçantes, douilles, explosions, fumigènes et météo.
import * as THREE from 'three';
import { sprite } from './textures.js';
import { SKINS } from './skins.js';
import { Finishers } from './finish.js';

const rand = (a, b) => a + Math.random() * (b - a), V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);

const puffTex = () => sprite(128, (c, n) => {
  for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, d = Math.random() * n * .24, r = n * rand(.1, .24), x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.26)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }
});
const dotTex = () => sprite(64, (c, n) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, '#fff'); g.addColorStop(.3, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); });
export const flashTex = () => sprite(128, (c, n) => {
  c.translate(n / 2, n / 2); const g = c.createRadialGradient(0, 0, 0, 0, 0, n / 2); g.addColorStop(0, '#fffbe8'); g.addColorStop(.25, 'rgba(255,196,96,.95)'); g.addColorStop(.6, 'rgba(255,120,30,.3)'); g.addColorStop(1, 'rgba(255,90,10,0)'); c.fillStyle = g;
  for (let i = 0; i < 9; i++) { c.save(); c.rotate(i / 9 * 6.283 + rand(-.2, .2)); c.beginPath(); c.moveTo(0, -n * .07); c.quadraticCurveTo(n * .2, -n * .03, n * rand(.28, .5), 0); c.quadraticCurveTo(n * .2, n * .03, 0, n * .07); c.fill(); c.restore(); } c.beginPath(); c.arc(0, 0, n * .2, 0, 7); c.fill();
});

class Cloud {
  constructor(scene, n, map, add) {
    this.n = n; this.i = 0; this.busy = 0; this.p = []; for (let i = 0; i < n; i++) this.p.push({ l: 0 });
    const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.siz = new Float32Array(n * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('siz', new THREE.BufferAttribute(this.siz, 2));
    this.m = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, h: { value: 800 }, fogC: { value: new THREE.Color() }, fogD: { value: 0 } }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute vec4 col; attribute vec2 siz; varying vec4 vC; varying float vR, vF; uniform float h, fogD; void main(){ vC = col; vR = siz.y; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = col.a <= 0. ? 0. : min(900., siz.x * h * projectionMatrix[1][1] / max(.05, -p.z)); vF = 1. - exp(-fogD * fogD * p.z * p.z); vC.a *= smoothstep(.15, .9, -p.z); }',
      fragmentShader: `uniform sampler2D map; uniform vec3 fogC; varying vec4 vC; varying float vR, vF; void main(){ vec2 q = gl_PointCoord - .5; float c = cos(vR), s = sin(vR); vec4 t = texture2D(map, mat2(c, -s, s, c) * q + .5); vec3 k = ${add ? 'vC.rgb * (1. - vF)' : 'mix(vC.rgb, fogC, vF)'}; gl_FragColor = vec4(k, t.a * vC.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    });
    const o = this.o = new THREE.Points(g, this.m); o.frustumCulled = false; o.renderOrder = add ? 6 : 5; scene.add(o);
  }
  add(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 0, floor = -1) { this.busy = 3; const p = this.p[this.i = (this.i + 1) % this.n]; Object.assign(p, { x, y, z, vx, vy, vz, l: life, m: life, s0, s1, r, g, b, a, grav, drag, floor, rot: Math.random() * 6.28, rs: rand(-.5, .5) }); }
  update(dt) {
    if (!(this.busy -= dt > 0 ? 1 : 0) || this.busy < 0) { this.busy = 0; this.o.visible = false; return; }
    this.o.visible = true; let live = 0;
    for (let i = 0; i < this.n; i++) {
      const p = this.p[i]; if (p.l > 0) live++; if (p.l <= 0) { this.col[i * 4 + 3] = 0; continue; } p.l -= dt; const k = 1 - Math.max(0, p.l) / p.m, d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.grav * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.floor >= 0 && p.y < p.floor) { p.y = p.floor; p.vy *= -.3; p.vx *= .5; p.vz *= .5; }
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z; this.col[i * 4] = p.r; this.col[i * 4 + 1] = p.g; this.col[i * 4 + 2] = p.b; this.col[i * 4 + 3] = p.a * Math.min(1, k * 9) * (1 - k) * (2 - (1 - k)); this.siz[i * 2] = p.s0 + (p.s1 - p.s0) * Math.sqrt(k); this.siz[i * 2 + 1] = p.rot += p.rs * dt;
    }
    if (live) this.busy = 3; for (const a of ['position', 'col', 'siz']) this.g.attributes[a].needsUpdate = true;
  }
}

// couleur de poussière par matière
const AMBER = new THREE.Color(5, 3.2, 1.3), DUST = { grass: [.3, .27, .17], water: [.75, .82, .86], sand: [.62, .5, .34], plaster: [.72, .64, .52], brick: [.5, .32, .22], concrete: [.5, .5, .48], snow: [.9, .94, 1], wood: [.4, .28, .16], rock: [.42, .43, .46], ground: [.6, .5, .36], paving: [.55, .5, .42], tile: [.6, .58, .52], asphalt: [.2, .2, .22] };

export class Effects {
  constructor(world, opt) {
    const s = this.scene = world.scene, n0 = s.children.length; this.world = world; this.ph = world.physics; this.sky = world.map.sky; const L = { night: .34, base: .5 }[this.sky] || 1; this.shade = L;
    this.puff = new Cloud(s, opt.low ? 500 : 1100, puffTex()); this.spark = new Cloud(s, 500, dotTex(), true);
    for (const c of [this.puff, this.spark]) { c.m.uniforms.fogC.value.copy(s.fog.color); c.m.uniforms.fogD.value = s.fog.density; }
    this.smokes = []; this.holes = this.inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, map: sprite(64, (c, n) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(8,7,6,1)'); g.addColorStop(.26, 'rgba(12,10,9,.95)'); g.addColorStop(.42, 'rgba(60,54,48,.5)'); g.addColorStop(1, 'rgba(90,84,76,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }) }), 240);
    this.scorch = this.inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, map: sprite(128, (c, n) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(6,5,5,.9)'); g.addColorStop(.5, 'rgba(14,12,11,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }) }), 16);
    const tg = new THREE.BoxGeometry(1, 1, 1); tg.translate(0, 0, .5); this.tr = this.inst(tg, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false }), 64); this.trs = [];
    this.sh = this.inst(new THREE.CylinderGeometry(.0055, .0055, .03, 7), new THREE.MeshStandardMaterial({ color: '#d2a24a', metalness: .9, roughness: .35 }), 48); this.shells = [];
    this.lights = Array.from({ length: opt.lights || 3 }, () => { const l = new THREE.PointLight('#ffb765', 0, 13, 1.8); s.add(l); return l; }); this.li = 0;
    const ft = this.ft = flashTex(); this.flashes = Array.from({ length: 10 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: ft, color: new THREE.Color(3, 2.6, 2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); m.visible = false; s.add(m); return m; }); this.fi = 0;
    // taches d'ombre sous les soldats quand les ombres animées sont coupées
    this.blob = this.inst(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, opacity: this.sky === 'night' ? .55 : .5, map: sprite(64, (c, n) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(.45, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }) }), 20); this.blob.count = 0;
    this.holes.count = this.scorch.count = 0; this.tr.visible = this.sh.visible = false;
    this.weather(opt); this.mine = s.children.slice(n0); this.fin = new Finishers(this);
  }
  dispose() { this.fin.dispose(); for (const o of this.mine) { const m = o.material; o.removeFromParent(); o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); m?.map?.dispose(); m?.uniforms?.map?.value?.dispose?.(); m?.dispose?.(); } this.wu.roof.value.dispose(); }

  blobs(list) { if (!list.length) { this.blob.count = 0; return; } Q.setFromUnitVectors(Z, UP); let i = 0; for (const p of list) if (i < 20) this.blob.setMatrixAt(i++, M.compose(V.set(p.x, p.y + .025, p.z), Q, S.setScalar(1.15))); this.blob.count = i; this.blob.instanceMatrix.needsUpdate = true; }

  inst(g, m, n) { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); M.makeScale(0, 0, 0); for (let i = 0; i < n; i++) o.setMatrixAt(i, M); o.k = 0; this.scene.add(o); return o; }

  light(p, power, dist = 13) { const l = this.lights[this.li = (this.li + 1) % this.lights.length]; if (this.lights.length < 3 && l.intensity > power) return; l.position.copy(p); l.intensity = power; l.distance = dist; }

  flash(p, size = .5, lit = true) { const f = this.flashes[this.fi = (this.fi + 1) % 10]; f.position.copy(p); f.scale.setScalar(size * rand(.8, 1.2)); f.material.rotation = Math.random() * 6; f.visible = true; f.life = .045; if (lit) this.light(p, 26 * (this.sky === 'night' ? 1 : .8)); }

  tracer(a, b, skin) { const d = a.distanceTo(b); if (d < 3) return; if (this.trs.length > 60) this.trs.shift(); this.trs.push({ c: this.tint(skin), a: a.clone(), d: V.copy(b).sub(a).normalize().clone(), L: d, t: Math.min(2, d * .1) }); }

  // Couleur lumineuse d'une collection : balles traçantes et étincelles d'impact.
  tint(skin) { const K = SKINS[skin]; if (!K || K.r < 2 && !K.glow.some(v => v > .1)) return AMBER; return K.ray ||= new THREE.Color(K.glow[0] * 5 + .15, K.glow[1] * 5 + .15, K.glow[2] * 5 + .15); }
  impact(p, n, m, quiet, skin) {
    if (skin && SKINS[skin]?.r > 1) { const c = this.tint(skin); for (let i = 0; i < 8; i++) this.spark.add(p.x + n.x * .03, p.y + n.y * .03, p.z + n.z * .03, n.x * rand(.5, 3.4) + rand(-1.6, 1.6), n.y * rand(.5, 3.4) + rand(-.6, 2.4), n.z * rand(.5, 3.4) + rand(-1.6, 1.6), rand(.2, .55), .045, .008, c.r, c.g, c.b, 1, 5, 1.5); this.spark.add(p.x + n.x * .05, p.y + n.y * .05, p.z + n.z * .05, 0, 0, 0, .16, .12, .5, c.r * .5, c.g * .5, c.b * .5, .8); }
    const met = ['metal', 'corrugated', 'panel', 'glass'].includes(m), c = DUST[m === 'ground' ? this.world.map.ground.m : m] || DUST.concrete, L = this.shade;
    if (met) for (let i = 0; i < 9; i++) this.spark.add(p.x, p.y, p.z, n.x * rand(1, 5) + rand(-2.4, 2.4), n.y * rand(1, 5) + rand(-1, 3.4), n.z * rand(1, 5) + rand(-2.4, 2.4), rand(.12, .4), .035, .01, 4, 2.4, .9, 1, 9);
    for (let i = 0; i < (met ? 2 : 5); i++) this.puff.add(p.x + n.x * .04, p.y + n.y * .04, p.z + n.z * .04, n.x * rand(.4, 2.2) + rand(-.4, .4), n.y * rand(.4, 2.2) + rand(0, .7), n.z * rand(.4, 2.2) + rand(-.4, .4), rand(.35, .9), .08, rand(.3, .7), c[0] * L, c[1] * L, c[2] * L, met ? .25 : .55, .6, 3);
    if (!met) for (let i = 0; i < 4; i++) this.puff.add(p.x, p.y, p.z, n.x * rand(1, 4) + rand(-1.4, 1.4), n.y * rand(1, 4) + rand(.5, 3), n.z * rand(1, 4) + rand(-1.4, 1.4), rand(.3, .6), .03, .025, c[0] * .6 * L, c[1] * .6 * L, c[2] * .6 * L, 1, 11);
    if (quiet) return; Q.setFromUnitVectors(Z, V.copy(n)); this.holes.setMatrixAt(this.holes.k = (this.holes.k + 1) % 240, M.compose(W.copy(p).addScaledVector(n, .006), Q, S.setScalar(rand(.09, .13)))); this.holes.count = Math.max(this.holes.count, this.holes.k + 1, this.holes.full ? 240 : 0); if (this.holes.k === 239) this.holes.full = true; this.holes.instanceMatrix.needsUpdate = true;
  }

  blood(p, d) { for (let i = 0; i < 9; i++) this.puff.add(p.x, p.y, p.z, d.x * rand(-1, 2.4) + rand(-.8, .8), rand(-.4, 1.4), d.z * rand(-1, 2.4) + rand(-.8, .8), rand(.25, .55), .05, rand(.12, .34), .3 * this.shade, .015, .012, .75, 4, 2); }

  shell(p, v) { if (this.shells.length > 46) this.shells.shift(); this.shells.push({ p: p.clone(), v: v.clone(), r: new THREE.Euler(rand(0, 6), rand(0, 6), 0), w: rand(8, 22), t: 2.4, n: 0 }); }

  explode(p) {
    const L = this.shade; this.light(p, 260, 26); this.flash(p, 5, false); this.boom = .5;
    for (let i = 0; i < 60; i++) { const a = rand(0, 6.28), u = rand(.1, 1), v = rand(4, 15); this.spark.add(p.x, p.y + .1, p.z, Math.cos(a) * v * (1 - u * .5), u * v, Math.sin(a) * v * (1 - u * .5), rand(.3, 1), .07, .015, 5, 2.6, .8, 1, 11, .6, .03); }
    for (let i = 0; i < 16; i++) this.spark.add(p.x + rand(-.5, .5), p.y + rand(.1, .9), p.z + rand(-.5, .5), rand(-3, 3), rand(.5, 4), rand(-3, 3), rand(.16, .34), .8, 2.4, 3, 1.3, .35, .8, 0, 4);
    for (let i = 0; i < 34; i++) { const a = rand(0, 6.28), v = rand(1, 7), g = rand(.09, .24) * L + .02; this.puff.add(p.x, p.y + .3, p.z, Math.cos(a) * v, rand(.6, 4), Math.sin(a) * v, rand(1.2, 3), .8, rand(2, 4), g, g * .94, g * .88, .6, -.3, 2.6); }
    const c = DUST[this.world.map.ground.m] || DUST.concrete; for (let i = 0; i < 22; i++) { const a = i / 22 * 6.28; this.puff.add(p.x, p.y + .15, p.z, Math.cos(a) * 9, rand(.1, .6), Math.sin(a) * 9, rand(.7, 1.3), .5, 2, c[0] * L, c[1] * L, c[2] * L, .42, 0, 4); }
    const h = this.ph.ray(p.x, p.y + .2, p.z, 0, -1, 0, 1.2); if (h.any) { Q.setFromUnitVectors(Z, UP); this.scorch.setMatrixAt(this.scorch.k = (this.scorch.k + 1) % 16, M.compose(V.set(p.x, p.y + .2 - h.t + .012, p.z), Q, S.setScalar(3.4))); this.scorch.count = 16; this.scorch.instanceMatrix.needsUpdate = true; }
  }

  smoke(p, left = 14) { this.smokes.push({ p: p.clone(), t: left, e: 0 }); }

  // Hauteur de toit par mètre carré : la pluie s'arrête aux toits. Sur l'île, seule la zone enneigée est relevée.
  roof(ice) {
    if (this.world.map.closed) { const t = new THREE.DataTexture(new Float32Array([-99]), 1, 1, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return { t, R: new THREE.Vector4(0, 0, 1, 1) }; }   // sous terre : la poussière flotte partout
    const m = this.world.map, [cx, cz, hx, hz] = ice ? [ice[0], ice[1], ice[2] * 1.16 + 2 | 0, ice[3] * 1.16 + 2 | 0] : [0, 0, m.hx + 14 | 0, m.hz + 14 | 0], k = ice ? 1 : 2, w = hx * 2 * k, h = hz * 2 * k, d = new Float32Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[j * w + i] = this.ph.ground(cx + (i + .5) / k - hx, cz + (j + .5) / k - hz, 60);
    const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return { t, R: new THREE.Vector4(cx, cz, hx, hz) };
  }

  weather(opt) {
    const ice = this.world.map.ice, k = ice ? 'arctic' : this.sky, rain = k === 'night', n = (rain ? 2600 : k === 'arctic' ? 1900 : 240) * (opt.low ? .4 : 1) | 0, B = rain ? 26 : 30, H = 15, g = new THREE.BufferGeometry(), a = [], e = [];
    for (let i = 0; i < n; i++) { const x = rand(0, B), y = rand(0, H), z = rand(0, B), s = Math.random(); a.push(x, y, z); e.push(s, 0); if (rain) { a.push(x, y, z); e.push(s, 1); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('e', new THREE.Float32BufferAttribute(e, 2)); const r = this.roof(ice);
    const u = this.wu = { t: { value: 0 }, c: { value: new THREE.Vector3() }, roof: { value: r.t }, R: { value: r.R }, h: { value: 800 }, ice: { value: new THREE.Vector4(...(ice || [0, 0, 1, 1])) } };
    const m = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 e; uniform float t, h; uniform vec3 c; uniform sampler2D roof; uniform vec4 R; uniform vec4 ice; varying float vA; void main(){ vec3 p = position; float B = ${B}., H = ${H}.;
        ${rain ? 'float sp = 13. + e.x * 4.; p.y = mod(p.y - t * sp, H); p.x += t * 1.4;' : k === 'arctic' ? 'float sp = 1. + e.x * .9; p.y = mod(p.y - t * sp, H); p.x += t * 2.6 + sin(t * .9 + e.x * 40.) * .5; p.z += t * .7 + cos(t * .7 + e.x * 60.) * .5;' : 'p.y = mod(p.y + sin(t * .3 + e.x * 30.) * .4, H) * .45; p.x += t * (.3 + e.x * .4);'}
        p.xz = c.xz + mod(p.xz - c.xz, B) - B * .5; p.y += max(0., c.y - 6.) - .2; ${rain ? 'if (e.y > .5) { p.y += .42; p.x -= .045; }' : ''}
        float rf = texture2D(roof, (p.xz - R.xy + R.zw) / (R.zw * 2.)).r; vA = p.y < rf ? 0. : 1.; vec4 q = viewMatrix * vec4(p, 1.); ${ice ? 'vA *= smoothstep(1.12, .9, length((p.xz - ice.xy) / ice.zw));' : ''} vA *= smoothstep(B * .5, B * .3, length(q.xyz)) * smoothstep(.3, 1.4, -q.z); gl_Position = projectionMatrix * q; if (vA <= 0.) gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = ${k === 'arctic' ? '(.022 + e.x * .03)' : '.014'} * h * projectionMatrix[1][1] / max(.2, -q.z); }`,
      fragmentShader: `varying float vA; void main(){ ${rain ? 'gl_FragColor = vec4(.62, .74, .88, vA * .24);' : `float d = length(gl_PointCoord - .5); gl_FragColor = vec4(${k === 'arctic' ? '1., 1., 1.' : '1., .9, .7'}, vA * smoothstep(.5, .15, d) * ${k === 'arctic' ? '.85' : '.4'});`} }`,
    });
    this.wm = rain ? new THREE.LineSegments(g, m) : new THREE.Points(g, m); this.wm.frustumCulled = false; this.wm.renderOrder = 7; this.scene.add(this.wm); if (this.world.map.lava?.r > 0) this.volcano(this.world.map.lava, opt);
  }
  // Volcan : panache de fumée au-dessus du cratère et braises le long des coulées, entièrement animés par la carte graphique.
  volcano(l, opt) {
    const u = this.vu = { t: this.wu.t, h: this.wu.h, map: { value: puffTex() }, fogC: { value: this.scene.fog.color }, fogD: { value: this.scene.fog.density } }, H = 'attribute vec4 e; uniform float t, h, fogD; varying float vA, vR, vG, vF;';
    const cloud = (n, at, vs, fs, add) => { const p = [], e = []; for (let i = 0; i < n; i++) { const q = at(i, n); p.push(q[0], q[1], q[2]); e.push(q[3] ?? Math.random(), Math.random(), Math.random(), Math.random()); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('e', new THREE.Float32BufferAttribute(e, 4)); const o = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, vertexShader: H + vs, fragmentShader: `uniform sampler2D map; uniform vec3 fogC; varying float vA, vR, vG, vF; void main(){ ${fs}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); o.frustumCulled = false; o.renderOrder = add ? 6 : 5; this.scene.add(o); return o; };
    this.plume = cloud(opt.low ? 34 : 84, (i, n) => [l.x, l.y, l.z, i / n], 'void main(){ float a = fract(e.x + t * .014), r = 2.5 + a * 15.; vec3 p = position + vec3(cos(e.y * 6.28) * r * e.z + a * a * 44., 1. + a * 74. + sin(t * .2 + e.w * 9.) * 1.5, sin(e.y * 6.28) * r * e.z - a * a * 20.); vec4 q = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; vR = e.w * 6.28 + t * .05 * (e.y - .5); vG = smoothstep(.16, 0., a); vA = smoothstep(0., .07, a) * smoothstep(1., .35, a) * .62 * smoothstep(3., 22., -q.z); vF = 1. - exp(-fogD * fogD * q.z * q.z * .3); gl_PointSize = vA <= 0. ? 0. : min(1000., (8. + a * 32.) * h * projectionMatrix[1][1] / max(1., -q.z)); }', 'vec2 q = gl_PointCoord - .5; float c = cos(vR), s = sin(vR); vec4 k = texture2D(map, mat2(c, -s, s, c) * q + .5); vec3 col = mix(vec3(.13, .115, .11) * (.75 + .6 * (.5 - q.y)), vec3(1.5, .42, .07), vG * .75); gl_FragColor = vec4(mix(col, fogC, vF), k.a * vA);');
    const seg = []; for (const [f, w] of l.flows) for (let i = 1; i < f.length; i++) seg.push([f[i - 1], f[i], w]);
    this.embers = cloud(opt.low ? 170 : 520, i => { if (i % 3 === 0 || !seg.length) { const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * l.r; return [l.x + Math.cos(a) * r, l.y, l.z + Math.sin(a) * r]; } const [a, b, w] = seg[i % seg.length], k = Math.random(), x = a[0] + (b[0] - a[0]) * k + rand(-.4, .4) * w, z = a[1] + (b[1] - a[1]) * k + rand(-.4, .4) * w; return [x, Math.max(-.4, this.ph.relief ? this.ph.relief.h(x, z) : 0), z]; }, 'void main(){ float a = fract(e.x + t * (.12 + e.y * .16)); vec3 p = position + vec3(sin(t * 1.3 + e.z * 20.) * .7 + a * 2.4, a * (4. + e.w * 9.), cos(t * 1.1 + e.y * 20.) * .7 - a); vec4 q = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; vR = 0.; vG = e.z; vF = 0.; vA = smoothstep(0., .08, a) * smoothstep(1., .5, a) * (.6 + .4 * sin(t * 9. + e.w * 40.)); gl_PointSize = min(40., (.05 + e.y * .07) * h * projectionMatrix[1][1] / max(.4, -q.z)); }', 'float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(5., 1.5 + vG, .22) * vA * smoothstep(.5, .1, d), 1.);', true);
  }

  update(dt, t, cam, h) {
    if (this.plume) { this.vu.fogD.value = this.scene.fog.density; const i = this.world.map.ice; if (i) this.wm.visible = Math.hypot((cam.position.x - i[0]) / i[2], (cam.position.z - i[1]) / i[3]) < 1.5; }
    this.wu.t.value = t; this.wu.c.value.copy(cam.position); this.wu.h.value = this.puff.m.uniforms.h.value = this.spark.m.uniforms.h.value = h * .5;
    for (const s of this.smokes) { s.t -= dt; s.e += dt; s.a = (s.a || 0) + dt * (s.e < 2.2 ? 34 : 11); while (s.a > 1 && s.t > 1.5) { s.a--; const R = Math.min(2.9, .5 + s.e * 1.3), a = rand(0, 6.28), r = Math.sqrt(Math.random()) * R, g = rand(.62, .78) * this.shade; this.puff.add(s.p.x + Math.cos(a) * r, s.p.y + rand(.1, 2.6) * Math.min(1, .3 + s.e * .4), s.p.z + Math.sin(a) * r, rand(-.16, .16), rand(.02, .22), rand(-.16, .16), rand(3, 4.6), 1.2, rand(2.6, 3.8), g, g, g * 1.02, .82, 0, .4); } }
    this.smokes = this.smokes.filter(s => s.t > 0); this.cam = cam; this.fin.update(dt, cam);
    this.puff.update(dt); this.spark.update(dt);
    for (const l of this.lights) l.intensity *= Math.exp(-dt * 20); for (const f of this.flashes) if (f.visible && (f.life -= dt) < 0) f.visible = false;
    this.trs = this.trs.filter(q => { q.t += dt * 260; return q.t < q.L + 6; }); this.tr.visible = this.trs.length > 0; if (this.tr.visible) for (let i = 0; i < 64; i++) { const q = this.trs[i]; if (!q) { M.makeScale(0, 0, 0); } else { const a = Math.max(0, q.t - 6), b = Math.min(q.L, q.t); V.copy(q.a).addScaledVector(q.d, a); Q.setFromUnitVectors(Z, q.d); const w = .012 + cam.position.distanceTo(V) * .0007; M.compose(V, Q, S.set(w, w, Math.max(.01, b - a))); } this.tr.setMatrixAt(i, M); if (q) this.tr.setColorAt(i, q.c); } if (this.tr.visible) { this.tr.instanceMatrix.needsUpdate = true; if (this.tr.instanceColor) this.tr.instanceColor.needsUpdate = true; }
    this.shells = this.shells.filter(s => (s.t -= dt) > 0); this.sh.visible = this.shells.length > 0; if (this.sh.visible) for (let i = 0; i < 48; i++) { const s = this.shells[i]; if (!s) M.makeScale(0, 0, 0); else { s.v.y -= 11 * dt; s.p.addScaledVector(s.v, dt); s.r.x += s.w * dt; const g = this.ph.ground(s.p.x, s.p.z, s.p.y + .3) + .008; if (s.p.y < g) { s.p.y = g; s.v.y *= -.36; s.v.x *= .5; s.v.z *= .5; s.w *= .4; if (!s.n++) this.onShell?.(s.p); } M.compose(s.p, Q.setFromEuler(s.r), S.setScalar(1)); } this.sh.setMatrixAt(i, M); } if (this.sh.visible) this.sh.instanceMatrix.needsUpdate = true;
  }
}
