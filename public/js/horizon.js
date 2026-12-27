// Lointain de chaque map : dunes, montagnes, ville. Sans collision.
import * as THREE from 'three';
import { layer, pbr, noiseMap, sprite } from './textures.js';

const lin = h => new THREE.Color(h), rnd = s => () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; };
let N; const noise = (x, z) => { N ||= layer(256, 8, 3, 401); const f = v => { v = ((v % 1) + 1) % 1 * 256; const i = v | 0; return [i, (i + 1) & 255, v - i]; }, [a, b, u] = f(x), [c, d, v] = f(z); return (N[c * 256 + a] * (1 - u) + N[c * 256 + b] * u) * (1 - v) + (N[d * 256 + a] * (1 - u) + N[d * 256 + b] * u) * v; };
const ridge = (x, z, o = 5) => { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { const n = 1 - Math.abs(noise(x + i * .37, z + i * .71) * 2 - 1), k = n * n * w; s += k * a; w = Math.min(1, k * 1.8); a *= .5; x *= 2.07; z *= 2.07; } return s; };
const fbm = (x, z, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += noise(x + i * .31, z + i * .17) * a; a *= .5; x *= 2.03; z *= 2.03; } return s; };
const step = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

// Anneau de terrain autour de la map. h(x, z, r) : hauteur ; deux matières mélangées selon la pente et l'altitude.
function terrain(W, { r0, r1, na, nr, h, a, b, sa, sb, ta, tb, w }) {
  const P = [], X = [], U = [], K = [], C = []; for (let j = 0; j <= nr; j++) { const r = r0 * (r1 / r0) ** (j / nr); for (let i = 0; i <= na; i++) { const t = i / na * Math.PI * 2, x = Math.cos(t) * r, z = Math.sin(t) * r; P.push(x, h(x, z, r), z); U.push(x, z); if (i < na && j < nr) { const q = j * (na + 1) + i; X.push(q, q + 1, q + na + 1, q + 1, q + na + 2, q + na + 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(X); g.computeVertexNormals(); const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) K.push(w(n.getY(i), P[i * 3 + 1], P[i * 3], P[i * 3 + 2])); g.setAttribute('kw', new THREE.Float32BufferAttribute(K, 1));
  const flat = !!W.opt.cheap, m = new THREE.MeshStandardMaterial({ roughness: .95, map: pbr(a, W.opt.tex, flat).map }), u = { tB: { value: pbr(b, W.opt.tex, flat).map }, uNoise: { value: noiseMap() }, cA: { value: lin(ta) }, cB: { value: lin(tb) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = 'attribute float kw; varying float vKw;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKw = kw;');
    s.fragmentShader = 'varying float vKw; uniform sampler2D tB, uNoise; uniform vec3 cA, cB;\n' + s.fragmentShader.replace('#include <map_fragment>', `vec4 nA = texture2D( uNoise, vMapUv * .006 ), nB = texture2D( uNoise, vMapUv * .045 ); float kq = smoothstep( .3, .7, vKw + ( nB.r - .5 ) * .7 );
      vec3 qA = texture2D( map, vMapUv * ${(1 / sa).toFixed(4)} ).rgb * cA, qB = mix( texture2D( tB, vMapUv * ${(1 / sb).toFixed(4)} ).rgb, texture2D( tB, vMapUv * ${(1 / sb / 5.3).toFixed(4)} ).rgb, .55 ) * cB; diffuseColor.rgb = mix( qA, qB, kq ) * ( .72 + .56 * nA.r );`);
  };
  const o = new THREE.Mesh(g, m); o.renderOrder = 5; o.matrixAutoUpdate = false; o.frustumCulled = false; W.scene.add(o); W.disposables.push(g, m); return o;
}

export const horizon = {
  names: sky => ({ desert: ['sand', 'cliff'], arctic: ['snow', 'rock'], island: ['grass', 'cliff'] })[sky] || [],

  // Maisons lointaines : vraies boîtes, éclairées comme le reste.
  boxes(W) {
    if (W.map.sky !== 'desert') return; const r = rnd(41), q = v => Math.round(v * 100) / 100, col = ['#e2c7a0', '#efe3cf', '#d9a48c', '#d9a86c', '#e8d6b6'];
    for (let i = 0; i < 58; i++) {
      const a = i / 58 * 6.283 + r() * .08, R = 57 + r() * 34, x = q(Math.cos(a) * R * 1.14), z = q(Math.sin(a) * R), w = q(7 + r() * 8), h = q(4.5 + r() * r() * 11), d = q(7 + r() * 8), y = q(r() * .5); if (Math.abs(x) - w / 2 < W.map.hx + 5 && Math.abs(z) - d / 2 < W.map.hz + 5) continue;
      const t = col[i % 5]; W.addBox(x, 0, z, w, h, d, 0, 'plaster', t, 1); W.addBox(x, h, z, w + .3, .3, d + .3, 0, 'plaster', t, .6);
      const s = Math.abs(x) / W.map.hx > Math.abs(z) / W.map.hz, f = s ? -Math.sign(x) : -Math.sign(z), L = s ? d : w; for (let e = 1.2; e < h - 1.6; e += 3.1) for (let p = -L / 2 + 1.4; p < L / 2 - 1; p += 2.4 + y) { if (r() < .3) continue; if (s) W.addBox(q(x + f * w / 2), q(e), q(z + p), .12, 1.3, .9, 0, 'wood', '#3a2c20', 1); else W.addBox(q(x + p), q(e), q(z + f * d / 2), .9, 1.3, .12, 0, 'wood', '#3a2c20', 1); }
    }
    for (const [x, z] of [[-62, -52], [66, 47]]) { W.addBox(x, 0, z, 4.4, 21, 4.4, 0, 'plaster', '#efe3cf', 1.5); W.addBox(x, 21, z, 5.2, .5, 5.2, 0, 'plaster', '#d9a86c', 1); W.addBox(x, 21.5, z, 2.6, 4.2, 2.6, 0, 'plaster', '#efe3cf', 1.5); W.addBox(x, 25.7, z, 1.6, 1.1, 1.6, 0, 'corrugated', '#3f7f8f', 1); }
  },

  build(W) {
    const k = W.map.sky, R = Math.min(W.map.hx, W.map.hz) + 14, lo = !!W.opt.cheap;
    if (k === 'desert') terrain(W, { r0: R, r1: 900, na: lo ? 150 : 260, nr: lo ? 26 : 44, a: 'sand', b: 'cliff', sa: 5, sb: 22, ta: '#f6e6d2', tb: '#ffd9b0', h: (x, z, r) => -.06 + step(80, 190, r) * (fbm(x * .0011, z * .0011) * 24 - 5) + step(230, 640, r) * (Math.round(ridge(x * .00021 + .2, z * .00021, 4) * 9 + fbm(x * .002, z * .002) * 1.2) * 9 + ridge(x * .00021 + .2, z * .00021, 5) * 70), w: (n, y) => step(.96, .8, n) + step(24, 60, y) * .5 });
    else if (k === 'arctic') terrain(W, { r0: R, r1: 1100, na: lo ? 170 : 300, nr: lo ? 30 : 56, a: 'snow', b: 'rock', sa: 9, sb: 26, ta: '#ffffff', tb: '#8f93a0', h: (x, z, r) => -.06 + step(62, 130, r) * (fbm(x * .0016, z * .0016) * 14 - 3) + step(110, 420, r) * ridge(x * .00034 + .4, z * .00034 + .1, 7) * 330, w: (n, y) => step(.86, .62, n) * (.75 + step(20, 90, y) * .4) });
    else if (k === 'night') {
      const r = rnd(77), P = [], U = [], C = [], X = [], quad = (p, u, c) => { const b = P.length / 3; P.push(...p); U.push(...u); for (let i = 0; i < 4; i++) C.push(c.r, c.g, c.b); X.push(b, b + 1, b + 2, b, b + 2, b + 3); };
      for (let i = 0; i < 150; i++) {
        const a = -Math.PI * (r() * 1.24 - .12), D = 92 + r() * 170, w = 8 + r() * 11, h = 10 + r() * r() * 74, x = Math.cos(a) * D, z = Math.sin(a) * D, c = lin(['#3a4654', '#46505c', '#2e3a48', '#4a4a50'][i & 3]), u = Math.floor(r() * 16) / 16, v = Math.floor(r() * 32) / 32, m = w / 2, su = Math.round(w / 2.6) / 16, sv = Math.round(h / 3.1) / 32;
        for (const [ax, az, bx, bz] of [[-m, m, m, m], [m, -m, -m, -m], [m, m, m, -m], [-m, -m, -m, m]]) quad([x + ax, 0, z + az, x + bx, 0, z + bz, x + bx, h, z + bz, x + ax, h, z + az], [u, v, u + su, v, u + su, v + sv, u, v + sv], c); quad([x - m, h, z + m, x + m, h, z + m, x + m, h, z - m, x - m, h, z - m], [0, 0, 0, 0, 0, 0, 0, 0], c);
      }
      const t = sprite(512, (c, n) => { const q = rnd(9); c.fillStyle = '#10161d'; c.fillRect(0, 0, n, n); for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) { const l = q(), cw = n / 16, ch = n / 32; c.fillStyle = l < .13 ? ['#ffd79a', '#ffe9c4', '#cfe2ff', '#ffb865'][q() * 4 | 0] : l < .3 ? '#2b3642' : '#18212b'; if (x || y) c.fillRect(x * cw + 7, y * ch + 4, cw - 14, ch - 8); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(X); const m = new THREE.MeshBasicMaterial({ map: t, vertexColors: true }), o = new THREE.Mesh(g, m); m.color.setScalar(1.6); o.renderOrder = 5; o.matrixAutoUpdate = false; W.scene.add(o); W.disposables.push(g, m, t);
    }
  },
};
