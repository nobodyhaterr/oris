// Assemble une map : géométrie fusionnée par matière, éclairage précalculé, ciel et soleil.
import * as THREE from 'three';
import { Physics } from './physics.js';
import { PropKit } from './props.js';
import { pbr, scaleOf, sprite } from './textures.js';
import { weldGeometry } from './quality.js';

// Ombres légères (qualités basses et moyenne) : 4 lectures de texture au lieu de 17.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/(#if defined\( SHADOWMAP_TYPE_PCF \))[\s\S]*?(#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \))/, (m, a, b) => `${a}
      vec2 tx = 1.0 / shadowMapSize, sq = shadowCoord.xy * shadowMapSize - 0.5, sf = fract( sq ), sb = ( floor( sq ) + 0.5 ) * tx;
      shadow = mix( mix( texture2DCompare( shadowMap, sb, shadowCoord.z ), texture2DCompare( shadowMap, sb + vec2( tx.x, 0.0 ), shadowCoord.z ), sf.x ), mix( texture2DCompare( shadowMap, sb + vec2( 0.0, tx.y ), shadowCoord.z ), texture2DCompare( shadowMap, sb + tx, shadowCoord.z ), sf.x ), sf.y );
    ${b}`);

// Le décor ne bouge pas : son ombre est calculée une fois puis recopiée, seuls les soldats sont redessinés.
export function shadowCache(R, world) {
  const clear = R.clear; R.clear = (a, b, c) => { const w = world(), t = R.getRenderTarget(); if (w?.cache && t && t === w.sun.shadow.map) w.blit(w.cache, t); else clear.call(R, a, b, c); };
}

export const SKIES = {
  desert: {
    sun: [.55, .78, .34], sunCol: '#ffe2b8', sunPow: 4.2, hemi: ['#a9c8ea', '#b58e5e', 1.15], fog: ['#dcc9a6', .0062], exposure: .82, env: .55,
    top: '#2f6fb4', mid: '#8fb8d8', low: '#ecd7b2', cloud: '#fff6e6', cover: .42, glow: '#ffdca0', lamp: 2.6, probe: '#e8d2ae', fill: .95,
  },
  night: {
    sun: [-.42, .8, -.36], sunCol: '#8fb2dc', sunPow: 1.25, hemi: ['#56738f', '#2b3238', 1.5], fog: ['#141d26', .0125], exposure: 1.2, env: .7,
    top: '#070c14', mid: '#121d2b', low: '#2b3a48', cloud: '#2a3644', cover: .8, glow: '#39495c', lamp: 3.4, probe: '#5d7590', fill: 1,
  },
  arctic: {
    sun: [.62, .36, -.5], sunCol: '#ffd9b8', sunPow: 3.0, hemi: ['#a9c4ee', '#c3cbdb', 1.1], fog: ['#c2cfe2', .0082], exposure: .74, env: .6,
    top: '#2d5488', mid: '#8aa9d2', low: '#f1cfc0', cloud: '#ffe9de', cover: .5, glow: '#ffc7a2', lamp: 2, probe: '#c9d6ea', fill: 1.2, aurora: 1,
  },
};

// Ajoute aux matières la lumière précalculée : bake.rgb = lampes, bake.a = ouverture sur le ciel.
export function lit(mat, uniforms) {
  mat.onBeforeCompile = sh => {
    if (uniforms) {
      Object.assign(sh.uniforms, uniforms);
      sh.fragmentShader = 'uniform vec4 uProbe;\n' + sh.fragmentShader.replace('#include <aomap_fragment>',
        'reflectedLight.indirectDiffuse *= uProbe.a; reflectedLight.indirectSpecular *= uProbe.a; reflectedLight.indirectDiffuse += diffuseColor.rgb * uProbe.rgb;');
      return;
    }
    sh.vertexShader = 'attribute vec4 bake; varying vec4 vBake;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = bake;');
    sh.fragmentShader = 'varying vec4 vBake;\n' + sh.fragmentShader.replace('#include <aomap_fragment>',
      'reflectedLight.indirectDiffuse *= vBake.a; reflectedLight.indirectSpecular *= vBake.a * vBake.a; reflectedLight.indirectDiffuse += diffuseColor.rgb * vBake.rgb;');
  };
  mat.customProgramCacheKey = () => uniforms ? 'probe' : 'bake';
  return mat;
}

const SKY_VERT = 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }';
const SKY_FRAG = `
varying vec3 vD; uniform vec3 top, mid, low, cloud, glow, sunC, sunD; uniform float cover, time, aurora, night;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*n(p); p = p*2.03 + 7.1; a *= .5; } return s; }
void main(){
  vec3 d = normalize(vD); float y = max(d.y, 0.0);
  vec3 c = mix(low, mid, smoothstep(0.0, .22, y)); c = mix(c, top, smoothstep(.12, .8, y));
  float s = max(dot(d, sunD), 0.0);
  c += glow * (pow(s, 6.0) * .22 + pow(s, 60.0) * .5);
  if(aurora > 0.5 && d.y > 0.02){
    vec2 q = d.xz / (d.y + .35); float b = fbm(q * vec2(1.1, .5) + time * .012);
    float band = smoothstep(.09, .0, abs(b - .5)) * smoothstep(.1, .4, d.y) * smoothstep(-.1, -.8, dot(normalize(d.xz), normalize(sunD.xz)));
    c += mix(vec3(.12, .8, .5), vec3(.35, .3, .85), smoothstep(.25, .8, d.y)) * band * .34;
  }
  if(d.y > 0.0){
    vec2 q = d.xz / (d.y + .12) * 1.1 + time * .004; float f = fbm(q), g = fbm(q * 1.02 - sunD.xz * .09);
    float m = smoothstep(1.0 - cover, 1.32 - cover, f) * smoothstep(.0, .16, d.y);
    vec3 cc = mix(cloud * .72, cloud * (1.0 + pow(s, 8.0) * .5), clamp((f - g) * 6. + .5, 0., 1.)); c = mix(c, cc, m * .82);
    if(night > .5){ vec2 st = floor(d.xz / (d.y + .3) * 190.); c += step(.9975, h(st)) * (1. - m) * h(st + 3.) * .8 * smoothstep(.1, .5, d.y); }
    c += sunC * smoothstep(night > .5 ? .9992 : .99965, night > .5 ? .9994 : .9999, s) * (night > .5 ? 1.6 : 14.) * (1. - m * .8);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const lin = h => new THREE.Color(h);
const wait = () => new Promise(r => setTimeout(r));

const SKY_STILL = 'varying vec3 vD; uniform samplerCube sky; void main(){ gl_FragColor = vec4(textureCube(sky, vD).rgb, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

export class World {
  constructor(renderer, map, opt) {
    this.renderer = renderer; this.map = map; this.opt = opt;
    this.scene = new THREE.Scene(); this.physics = new Physics(map); this.sky = SKIES[map.sky];
    this.buf = new Map(); this.disposables = []; this.land = []; this.cache = null;
    // murs pleins seulement : sert à ne pas dessiner les soldats entièrement cachés
    this.occ = new Physics({ hx: map.hx, hz: map.hz, boxes: [...map.boxes.filter(b => (b[9] & 3) === 3 && b[7] !== 'glass' && b[4] > .5 && Math.max(b[3], b[5]) > .7), ...map.props.filter(p => p.k === 'container' && !p.hollow).map(p => [p.x, p.y, p.z, 2.4, 2.6, 6, p.r, 'metal', '', 3])] });
  }

  static async load(renderer, id, opt, progress = () => { }) {
    const map = await (await fetch(`/maps/${id}.json`)).json(), w = new World(renderer, map, opt);
    progress(.05); await wait();
    w.makeSky();
    w.gather(); progress(.2); await wait();
    await w.light(p => progress(.2 + p * .5));
    await w.finish(p => progress(.7 + p * .3));
    return w;
  }

  makeSky() {
    const k = this.sky, u = { top: { value: lin(k.top) }, mid: { value: lin(k.mid) }, low: { value: lin(k.low) }, cloud: { value: lin(k.cloud) }, glow: { value: lin(k.glow) }, sunC: { value: lin(k.sunCol) }, sunD: { value: new THREE.Vector3(...k.sun).normalize() }, cover: { value: k.cover }, time: { value: 0 }, aurora: { value: k.aurora || 0 }, night: { value: this.map.sky === 'night' ? 1 : 0 } };
    this.sunDir = u.sunD.value; this.skyU = u;
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 20), m); dome.frustumCulled = false; dome.renderOrder = 10; this.dome = dome; this.domeLive = m; this.stillSky();
    const env = new THREE.Scene(); dome.material = m; env.add(dome);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(300, 24), new THREE.MeshBasicMaterial({ color: lin(k.hemi[1]).multiplyScalar(this.map.sky === 'night' ? .3 : .8) })); floor.rotation.x = -Math.PI / 2; floor.position.y = -8; env.add(floor);
    if (this.map.sky === 'night') for (let i = 0; i < 8; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 6, 7) })); q.position.set(Math.cos(i * .785) * 110, 34, Math.sin(i * .785) * 110); env.add(q); }
    const pm = new THREE.PMREMGenerator(this.renderer); this.env = pm.fromScene(env, .02, 1, 900).texture; pm.dispose();
    this.scene.add(dome); if (this.domeStill) dome.material = this.domeStill; this.scene.environment = this.env; this.scene.environmentIntensity = k.env;
    this.scene.fog = new THREE.FogExp2(k.fog[0], k.fog[1]);
    const h = new THREE.HemisphereLight(k.hemi[0], k.hemi[1], k.hemi[2]); this.scene.add(h); this.hemi = h;
    const s = new THREE.DirectionalLight(k.sunCol, k.sunPow), R = Math.hypot(this.map.hx, this.map.hz) + 2;
    s.position.copy(this.sunDir).multiplyScalar(90); s.target.position.set(0, 0, 0);
    this.fill = new THREE.AmbientLight('#fff', 0); this.scene.add(this.fill); this.sun = s; this.balance();
    { Object.assign(s.shadow.camera, { left: -R, right: R, top: R * .82, bottom: -R * .82, near: 10, far: 170 }); s.shadow.bias = -.0009; s.shadow.normalBias = .075; s.shadow.radius = 2.2; }
    this.scene.add(s, s.target); this.sun = s;
  }

  // Matières simples : pas de reflets du ciel, donc un appoint de lumière ambiante équivalent.
  balance() { const k = this.sky; this.fill.color.set(k.probe); this.fill.intensity = this.opt.cheap ? k.fill : 0; this.sun.intensity = k.sunPow * (this.opt.shadow ? 1 : .72); }

  // Ciel figé dans une texture cube : un accès texture au lieu de quinze octaves de bruit par pixel.
  stillSky() {
    this.domeStill?.dispose(); this.domeStill = null; this.skyMap?.dispose(); this.skyMap = null; if (!this.opt.sky) return;
    const R = this.renderer, a = R.autoClear, s = new THREE.Scene(), par = this.dome.parent, t = this.skyMap = new THREE.WebGLCubeRenderTarget(this.opt.sky, { type: THREE.HalfFloatType });
    this.dome.material = this.domeLive; s.add(this.dome); R.autoClear = true; new THREE.CubeCamera(.1, 1000, t).update(R, s); R.autoClear = a; s.remove(this.dome); par?.add(this.dome);
    this.domeStill = new THREE.ShaderMaterial({ uniforms: { sky: { value: t.texture } }, vertexShader: SKY_VERT, fragmentShader: SKY_STILL, side: THREE.BackSide, depthWrite: false, fog: false });
  }

  blit(from, to) {
    const R = this.renderer, gl = R.getContext(), S = R.state, P = R.properties, n = from.width; S.setScissorTest(false);
    S.bindFramebuffer(gl.READ_FRAMEBUFFER, P.get(from).__webglFramebuffer); S.bindFramebuffer(gl.DRAW_FRAMEBUFFER, P.get(to).__webglFramebuffer);
    gl.blitFramebuffer(0, 0, n, n, 0, 0, n, n, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); S.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }

  // Ombre du décor seul, calculée une fois. `moving(true)` ajoute ensuite les soldats à chaque image.
  bakeShadow() {
    const R = this.renderer, s = this.sun, sh = s.shadow, size = [0, 2048, 4096][this.opt.shadow] || 0; this.cache?.dispose(); this.cache = null; sh.map?.dispose(); sh.map = null; s.castShadow = !!size; if (!size) return;
    sh.mapSize.set(size, size); sh.autoUpdate = false; sh.needsUpdate = true; for (const m of this.land) m.castShadow = m.userData.cast;
    const hide = this.scene.children.filter(o => o.visible && o.userData.moving); for (const o of hide) o.visible = false;
    const t = new THREE.WebGLRenderTarget(1, 1), c = new THREE.PerspectiveCamera(1, 1, .01, .02), en = R.shadowMap.enabled, old = R.getRenderTarget(); c.position.y = 900; c.updateMatrixWorld();
    R.shadowMap.enabled = true; R.setRenderTarget(t); R.render(this.scene, c); R.setRenderTarget(old); t.dispose(); R.shadowMap.enabled = en; for (const o of hide) o.visible = true; for (const m of this.land) m.castShadow = false;
    const k = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); R.initRenderTarget(k); this.blit(sh.map, k); this.cache = k; this.moving(this.opt.dyn);
  }
  moving(v) { if (!this.cache) return; const sh = this.sun.shadow; if (sh.autoUpdate && !v) this.blit(this.cache, sh.map); sh.autoUpdate = !!v; }

  // Change de niveau de qualité sans recharger la map.
  restyle(opt) {
    this.opt = opt; for (const m of this.land) { const old = m.material; m.material = this.material(m.name); const i = this.disposables.indexOf(old); if (i >= 0) this.disposables.splice(i, 1); old.dispose(); this.disposables.push(m.material); m.receiveShadow = m.name !== 'glow'; }
    this.stillSky(); this.dome.material = this.domeStill || this.domeLive; this.balance(); this.bakeShadow();
  }

  bucket(m) { return this.buf.get(m) || this.buf.set(m, { p: [], n: [], u: [], c: [], own: [] }).get(m); }

  gather() {
    const map = this.map;
    // sol, étendu au-delà des limites jouables
    const g = this.bucket(this.matName(map.ground.m)), gx = map.hx + 26, gz = map.hz + 26, white = [1, 1, 1];
    // maille fine dans la zone jouable, large au-delà (l'éclairage y est uniforme)
    const st = Math.max(1.25, this.opt.st), k = 1 / scaleOf(this.matName(map.ground.m)), zEnd = map.sky === 'night' ? 28 : gz, cut = (a, b, h) => { const l = []; for (let v = a; v < b - 1e-6;) { const s = Math.abs(v + .5) > h + 1 ? 6.5 : st, e = Math.min(b, v < -h - 2 ? Math.min(v + s, -h - 2) : v + s); l.push([v, e]); v = e; } return l; };
    for (const [x0, x1] of cut(-gx, gx, map.hx)) for (const [z0, z1] of cut(-gz, zEnd, map.hz)) this.quad(g, [x0, 0, z0], [0, 0, z1 - z0], [x1 - x0, 0, 0], [0, 1, 0], white, k, x0, z0);
    for (const [x, y, z, w, h, d, r, m, t, fl] of map.boxes) if (fl & 2) this.addBox(x, y, z, w, h, d, r, this.matName(m), t);
    const nm = new THREE.Matrix3(), W = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3(), l = new THREE.Vector3(), ln = new THREE.Vector3(), lm = new THREE.Matrix3();
    const kit = new PropKit((mat, geo, local, base, tint) => {
      const q = geo.index ? geo.toNonIndexed() : geo, P = q.attributes.position, N = q.attributes.normal, U = q.attributes.uv, b = this.bucket(this.matName(mat)), c = lin(tint);
      const scale = mat === 'palm' ? 0 : 1 / scaleOf(this.matName(mat));
      W.multiplyMatrices(base, local); nm.getNormalMatrix(W); lm.getNormalMatrix(local);
      for (let i = 0; i < P.count; i++) {
        l.fromBufferAttribute(P, i).applyMatrix4(local); v.fromBufferAttribute(P, i).applyMatrix4(W); n.fromBufferAttribute(N, i);
        ln.copy(n).applyMatrix3(lm); n.applyMatrix3(nm).normalize();
        const ax = Math.abs(ln.x), ay = Math.abs(ln.y), az = Math.abs(ln.z);
        b.p.push(v.x, v.y, v.z); b.n.push(n.x, n.y, n.z); b.c.push(c.r, c.g, c.b);
        if (!scale) b.u.push(U.getX(i), U.getY(i)); else if (ay > ax && ay > az) b.u.push(l.x * scale, l.z * scale); else if (ax > az) b.u.push(l.z * scale, l.y * scale); else b.u.push(l.x * scale, l.y * scale);
        b.own.push(1);
      }
    });
    for (const p of map.props) kit.build(p);
  }

  matName(m) { return m === 'asphalt' && this.map.sky === 'night' ? 'wet' : m; }

  // Quadrilatère o + s·a + t·b, enregistré en deux triangles.
  quad(b, o, a, e, n, c, k, u0, v0, ua = 0, va = 1, ue = 1, ve = 0) {
    const L = Math.hypot(...a), M = Math.hypot(...e);
    const put = (s, t) => { b.p.push(o[0] + a[0] * s + e[0] * t, o[1] + a[1] * s + e[1] * t, o[2] + a[2] * s + e[2] * t); b.n.push(n[0], n[1], n[2]); b.c.push(c[0], c[1], c[2]); b.u.push((u0 + ua * L * s + ue * M * t) * k, (v0 + va * L * s + ve * M * t) * k); b.own.push(0); };
    put(0, 0); put(1, 0); put(0, 1); put(1, 0); put(1, 1); put(0, 1);
  }

  addBox(x, y, z, w, h, d, r, m, t) {
    const b = this.bucket(m), q = lin(t || '#ffffff'), c = [q.r, q.g, q.b], co = Math.cos(r), si = Math.sin(r), k = 1 / scaleOf(m), ST = this.opt.st;
    const R = (lx, ly, lz) => [x + lx * co + lz * si, y + ly, z - lx * si + lz * co], D = (lx, ly, lz) => [lx * co + lz * si, ly, -lx * si + lz * co];
    // chaque face : origine, premier axe, second axe, normale (sens anti-horaire)
    const F = [
      [[-w / 2, 0, d / 2], [w, 0, 0], [0, h, 0], [0, 0, 1], x, y], [[w / 2, 0, -d / 2], [-w, 0, 0], [0, h, 0], [0, 0, -1], x + 3.3, y],
      [[w / 2, 0, d / 2], [0, 0, -d], [0, h, 0], [1, 0, 0], z + 1.7, y], [[-w / 2, 0, -d / 2], [0, 0, d], [0, h, 0], [-1, 0, 0], z + 5.1, y],
      [[-w / 2, h, d / 2], [w, 0, 0], [0, 0, -d], [0, 1, 0], x, z],
    ];
    if (y > .01) F.push([[-w / 2, 0, -d / 2], [w, 0, 0], [0, 0, d], [0, -1, 0], x, z]);
    for (const [o, a, e, n, u0, v0] of F) {
      const L = Math.hypot(...a), H = Math.hypot(...e), nx = Math.max(1, Math.round(L / ST)), ny = Math.max(1, Math.round(H / ST)), N = D(...n);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const s = i / nx, t2 = j / ny, p = R(o[0] + a[0] * s + e[0] * t2, o[1] + a[1] * s + e[1] * t2, o[2] + a[2] * s + e[2] * t2);
        const A = D(a[0] / nx, a[1] / nx, a[2] / nx), E = D(e[0] / ny, e[1] / ny, e[2] / ny);
        this.quad(b, p, A, E, N, c, k, u0 + L * s, v0 + H * t2, 1, 0, 0, 1);
      }
    }
  }

  // Occlusion et lampes, par sommet, avec cache spatial.
  async light(progress) {
    const ph = this.physics, dirs = [], LA = this.sky.lamp, lamps = this.map.lights.map(([x, y, z, c, p, d]) => { const q = lin(c); return { x, y, z, r: q.r * p * LA, g: q.g * p * LA, b: q.b * p * LA, d }; });
    const N = this.opt.rays;
    for (let i = 0; i < N; i++) { const u = (i + .5) / N, a = i * 2.399963; dirs.push([Math.sqrt(u) * Math.cos(a), Math.sqrt(1 - u), Math.sqrt(u) * Math.sin(a)]); }
    const cache = new Map(), out = [0, 0, 0, 0, 0];
    const sample = (x, y, z, nx, ny, nz) => {
      const ox = x + nx * .06, oy = Math.max(.03, y + ny * .06), oz = z + nz * .06;
      let sky = 0, near = 0, tx = 1, ty = 0, tz = 0; if (Math.abs(nx) > .8) { tx = 0; tz = 1; }
      let bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx; const l = Math.hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l;
      tx = by * nz - bz * ny; ty = bz * nx - bx * nz; tz = bx * ny - by * nx;
      for (const [a, b, c] of dirs) {
        const dx = tx * a + nx * b + bx * c, dy = ty * a + ny * b + by * c, dz = tz * a + nz * b + bz * c, t = ph.ray(ox, oy, oz, dx, dy, dz, 16, true).t;
        near += Math.min(1, t / 2.2); if (t >= 16) sky += 1; else sky += .32 * Math.min(1, t / 7);
      }
      let r = 0, g = 0, bb = 0;
      for (const L of lamps) {
        const dx = L.x - ox, dy = L.y - oy, dz = L.z - oz, d = Math.hypot(dx, dy, dz); if (d > L.d) continue;
        const nl = (dx * nx + dy * ny + dz * nz) / d; if (nl <= -.15) continue;
        if (ph.ray(ox, oy, oz, dx / d, dy / d, dz / d, d - .35, true).t < d - .36) continue;
        const f = 1 - (d / L.d) ** 2, k = (Math.max(0, nl) * .85 + .15) * f * f / (1.2 + d * d) * .55; r += L.r * k; g += L.g * k; bb += L.b * k;
      }
      out[0] = r; out[1] = g; out[2] = bb; out[3] = .24 + .8 * sky / N; out[4] = .5 + .5 * near / N;
      return out;
    };
    this.sample = sample;
    let done = 0, total = 0, t0 = performance.now(); for (const b of this.buf.values()) total += b.p.length / 3;
    for (const [name, b] of this.buf) {
      const n = b.p.length / 3; b.b = new Float32Array(n * 4);
      if (name === 'glow') { for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) b.c[i * 3 + j] *= 3.2; done += n; continue; }
      for (let i = 0; i < n; i++) {
        const x = b.p[i * 3], y = b.p[i * 3 + 1], z = b.p[i * 3 + 2], nx = b.n[i * 3], ny = b.n[i * 3 + 1], nz = b.n[i * 3 + 2];
        const q = b.own[i] ? 2.2 : 20, ax = Math.round(nx * 2) + 2, ay = Math.round(ny * 2) + 2, az = Math.round(nz * 2) + 2;
        const id = ((Math.round(x * q) + 4096) * 8192 + Math.round(z * q) + 4096) * 1024 + (Math.round(y * q) & 1023) + (ax * 25 + ay * 5 + az) * 1e11 * (b.own[i] ? -1 : 1);
        let v = cache.get(id); if (!v) { v = Float32Array.from(sample(x, y, z, nx, ny, nz)); cache.set(id, v); }
        b.b[i * 4] = v[0]; b.b[i * 4 + 1] = v[1]; b.b[i * 4 + 2] = v[2]; b.b[i * 4 + 3] = v[3];
        const mv = v[4] * (.94 + .06 * (Math.sin(x * .31 + z * .23) + Math.sin(z * .41 - x * .17 + y * .6))); b.c[i * 3] *= mv; b.c[i * 3 + 1] *= mv; b.c[i * 3 + 2] *= mv;
        if (!(++done & 511) && performance.now() - t0 > 40) { progress(done / total); await wait(); t0 = performance.now(); }
      }
    }
  }

  async finish(progress) {
    let i = 0;
    for (const [name, b] of this.buf) {
      // découpe en dalles de 24 m : ce qui est hors champ n'est pas dessiné
      const m = this.material(name), cells = new Map(), T = b.p.length / 9, one = T < 900; this.disposables.push(m);
      for (let t = 0; t < T; t++) { const q = t * 9, id = one ? 0 : Math.floor((b.p[q] + b.p[q + 3] + b.p[q + 6]) / 72 + 50) * 1000 + Math.floor((b.p[q + 2] + b.p[q + 5] + b.p[q + 8]) / 72 + 50); const c = cells.get(id); if (c) c.push(t); else cells.set(id, [t]); }
      for (const list of cells.values()) {
        const n = list.length * 3, take = (src, s) => { const a = new Float32Array(n * s); let o = 0; for (const t of list) for (let j = t * 3 * s, e = j + 3 * s; j < e; j++) a[o++] = src[j]; return a; };
        const g = weldGeometry([['position', take(b.p, 3), 3, 2048], ['normal', take(b.n, 3), 3, 256], ['uv', take(b.u, 2), 2, 4096], ['color', take(b.c, 3), 3, 256], ['bake', take(b.b, 4), 4, 256]], n), mesh = new THREE.Mesh(g, m); mesh.name = name;
        mesh.userData.cast = !['glow', 'water', 'paint', this.matName(this.map.ground.m)].includes(name); mesh.receiveShadow = name !== 'glow'; mesh.matrixAutoUpdate = false; this.scene.add(mesh); this.land.push(mesh); this.disposables.push(g);
      }
      progress(++i / this.buf.size); await wait();
    }
    this.buf.clear(); this.backdrop(); this.bakeShadow();
  }

  material(name) {
    const { cheap, tex, rmap } = this.opt, S = p => { if (!cheap) return lit(new THREE.MeshStandardMaterial({ vertexColors: true, ...p })); const { map = null, side = THREE.FrontSide, alphaTest = 0, polygonOffset = false, polygonOffsetFactor = 0 } = p; return lit(new THREE.MeshLambertMaterial({ vertexColors: true, map, side, alphaTest, polygonOffset, polygonOffsetFactor })); };
    if (name === 'glow') return new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
    if (name === 'glass') return S({ roughness: .08, metalness: .4, envMapIntensity: 1.6 });
    if (name === 'water') return S({ roughness: .06, metalness: .1, normalMap: cheap ? null : pbr('sand', tex).normalMap, normalScale: new THREE.Vector2(.25, .25) });
    if (name === 'paint') return S({ roughness: .8, polygonOffset: true, polygonOffsetFactor: -2 });
    if (name === 'leaf') return S({ roughness: .95, side: THREE.DoubleSide });
    if (name === 'hull') { const t = pbr('panel', tex, !!cheap); return S({ map: t.map, normalMap: t.normalMap, roughness: .42, metalness: .35, side: THREE.DoubleSide }); }
    if (name === 'palm') return S({
      roughness: .8, side: THREE.DoubleSide, alphaTest: .4, map: sprite(256, (c, n) => {
        c.clearRect(0, 0, n, n); c.lineWidth = 6; c.strokeStyle = '#e9e4b8'; c.beginPath(); c.moveTo(n / 2, n); c.lineTo(n / 2, 0); c.stroke();
        for (let i = 0; i < 46; i++) for (const s of [-1, 1]) { const y = n - 8 - i * 5.2, L = Math.sin(Math.min(1, (i + 4) / 20) * 1.57) * (1 - Math.max(0, i - 26) / 24) * n * .47; c.lineWidth = 4.2; c.strokeStyle = ['#ffffff', '#dfe6c4', '#cfd8ae'][i % 3]; c.beginPath(); c.moveTo(n / 2, y); c.quadraticCurveTo(n / 2 + s * L * .6, y - 14, n / 2 + s * L, y - 30); c.stroke(); }
      }),
    });
    const t = pbr(name, tex, !!cheap), rm = rmap || ['wet', 'tile', 'metal'].includes(name), metal = { metal: .55, corrugated: .35, panel: .15, wet: .1 }[name] || 0;
    return S({ map: t.map, normalMap: t.normalMap, roughnessMap: rm ? t.roughnessMap : null, roughness: rm ? 1 : .88, metalness: metal, side: name === 'cloth' ? THREE.DoubleSide : THREE.FrontSide });
  }

  // Horizon lointain, sans collision.
  backdrop() {
    const k = this.map.sky, far = [], pts = [], add = (g, c, y = 0) => { const m = new THREE.Object3D(); m.g = g; m.c = lin(c); m.position.y = y; far.push(m); return m; };
    const ridge = (R, H, seg, f, seed) => { const p = [], ix = []; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, h = H * (.35 + .65 * Math.abs(Math.sin(a * f + seed) * .6 + Math.sin(a * f * 3 + seed * 3) * .3 + Math.sin(a * f * 7 + seed) * .16)); for (const [r, y] of [[R, 0], [R * 1.16, h * .55], [R * 1.3, h], [R * 1.7, 0]]) p.push(Math.cos(a) * r, y - 1, Math.sin(a) * r); if (i < seg) for (let j = 0; j < 3; j++) { const q = i * 4 + j; ix.push(q, q + 1, q + 4, q + 1, q + 5, q + 4); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
    if (k === 'desert') {
      add(ridge(120, 16, 90, 3, 1), '#d3b482'); add(ridge(170, 34, 80, 2, 4), '#c2a077');
      const r = (i, s) => Math.abs(Math.sin(i * 12.9898 + s) * 43758.5453) % 1, c = ['#e2c7a0', '#efe3cf', '#d9a48c', '#d9a86c'];
      for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283, R = 56 + r(i, 1) * 26, h = 6 + r(i, 2) * 9, g = new THREE.BoxGeometry(7 + r(i, 3) * 8, h, 7 + r(i, 4) * 8); g.rotateY(r(i, 5)); const m = add(g, c[i % 4], h / 2); m.position.x = Math.cos(a) * R * 1.12; m.position.z = Math.sin(a) * R; m.updateMatrix(); }
      for (const [x, z] of [[-58, -48], [62, 44]]) { let m = add(new THREE.CylinderGeometry(1.8, 2.3, 24, 12), '#efe3cf', 12); m.position.x = x; m.position.z = z; m = add(new THREE.CylinderGeometry(2.8, 2.6, 1, 12), '#d9a86c', 20); m.position.x = x; m.position.z = z; m = add(new THREE.SphereGeometry(1.9, 14, 8, 0, 6.3, 0, 1.6), '#3f7f8f', 24); m.position.x = x; m.position.z = z; }
    } else if (k === 'arctic') { add(ridge(105, 30, 70, 3, 2), '#dfe8f4'); add(ridge(170, 66, 60, 2, 5), '#b9c9e2'); }
    else for (let i = 0; i < 40; i++) {
      const r = s => Math.abs(Math.sin(i * 7.13 + s) * 4375.85) % 1, h = 14 + r(1) * 40, x = -150 + i * 7.7, m = add(new THREE.BoxGeometry(8 + r(2) * 5, h, 8), '#0c1218', h / 2); m.position.x = x; m.position.z = -95 - r(3) * 45;
      const n = 14, p = []; for (let j = 0; j < n; j++) p.push(x + (r(j + 5) - .5) * 7, 3 + r(j + 9) * (h - 5), m.position.z + 4.2);
      pts.push(...p);
    }
    if (pts.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); const m = new THREE.PointsMaterial({ color: '#ffcf86', size: .9, fog: false, transparent: true, opacity: .55 }); this.scene.add(new THREE.Points(g, m)); this.disposables.push(g, m); }
    const P = [], N = [], C = []; for (const m of far) { m.updateMatrix(); const g = m.g.index ? m.g.toNonIndexed() : m.g; g.applyMatrix4(m.matrix); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) C.push(m.c.r, m.c.g, m.c.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: k === 'arctic' }), o = new THREE.Mesh(g, m); o.renderOrder = 5; this.scene.add(o); this.disposables.push(g, m);
  }

  // Lumière ambiante à un endroit, pour les personnages et l'arme en main.
  probe(x, y, z, out) {
    const s = this.sample(x, y, z, 0, 1, 0), a = s[3], r = s[0], g = s[1], b = s[2], t = this.sample(x, y, z, 0, 0, 1);
    return out.set((r + t[0]) * .7, (g + t[1]) * .7, (b + t[2]) * .7, (a + t[3]) * .55);
  }

  update(t) { this.skyU.time.value = t; }

  dispose() { for (const d of this.disposables) d.dispose(); this.env.dispose(); this.sun.shadow.map?.dispose(); this.cache?.dispose(); this.skyMap?.dispose(); this.domeStill?.dispose(); this.domeLive.dispose(); }
}
