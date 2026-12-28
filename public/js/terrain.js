// Relief de la grande map : sol mélangé (herbe, sable, neige, cendre, falaise, routes), lave et eau.
import * as THREE from 'three';
import { noiseMap, scaleOf } from './textures.js';
import { IBL } from './light.js';

const LAY = ['grass', 'sand', 'snow', 'gravel', 'cliff', 'asphalt', 'dirt', 'paving'], PART = 16;      // 16 cases par morceau : 40 m
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Toutes les matières du sol dans deux textures empilées : une seule passe, sans dépasser la limite de textures.
const store = new Map();
async function stack(n, kind) {
  const id = kind + n; if (store.has(id)) return store.get(id);
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(n * n * 4 * LAY.length);
  const img = await Promise.all(LAY.map(k => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('matière absente : ' + k)); i.src = `/tex/${k}_${kind}${kind !== 'f' && n > 512 ? 1 : ''}.${kind === 'n' ? 'jpg' : 'webp'}`; })));
  img.forEach((i, k) => { x.drawImage(i, 0, 0, n, n); data.set(x.getImageData(0, 0, n, n).data, k * n * n * 4); });
  const t = new THREE.DataArrayTexture(data, n, n, LAY.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = kind === 'f' ? 2 : 6; if (kind !== 'n') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  store.set(id, t); return t;
}

// Distances aux routes et coulées, dessinées une fois dans une image de 0,5 m par point. r : asphalte, v : terre, b : lave, a : dallage.
function mask(map) {
  const n = 840, k = n / (map.hx * 2), d = new Uint8Array(n * n * 4), at = v => v * k + n / 2, M = 5;
  const put = (ch, x0, z0, x1, z1, f) => { for (let j = Math.max(0, at(z0 - M) | 0); j < Math.min(n, at(z1 + M)); j++) for (let i = Math.max(0, at(x0 - M) | 0); i < Math.min(n, at(x1 + M)); i++) { const o = (j * n + i) * 4 + ch, v = clamp(.5 - f((i + .5 - n / 2) / k, (j + .5 - n / 2) / k) / 9, 0, 1) * 255; if (v > d[o]) d[o] = v; } };
  const line = (ch, pts, w) => { for (let q = 1; q < pts.length; q++) { const [ax, az] = pts[q - 1], [bx, bz] = pts[q], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, h = w / 2; put(ch, Math.min(ax, bx) - h, Math.min(az, bz) - h, Math.max(ax, bx) + h, Math.max(az, bz) + h, (x, z) => { const t = clamp(((x - ax) * dx + (z - az) * dz) / l, 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t) - h; }); } };
  for (const [p, w, t] of map.roads) line(t === 'a' ? 0 : 1, p, w); for (const [p, w] of map.lava.flows) line(2, p, w * 1.05);
  for (const [x0, z0, x1, z1] of map.paved) put(3, x0, z0, x1, z1, (x, z) => Math.max(x0 - x, x - x1, z0 - z, z - z1));
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

const LAVA = `vec3 lava( vec2 p, float t ) { vec4 a = texture2D( uNoise, p * .034 + vec2( t * .0021, t * .0013 ) ), b = texture2D( uNoise, p * .11 - vec2( t * .0032, t * .0011 ) + a.rg * .12 ); float k = smoothstep( .40, .74, a.r * .55 + b.a * .55 ), v = smoothstep( .085, .0, abs( b.g - .5 ) ); return vec3( .030, .012, .008 ) + vec3( 3.4, .62, .055 ) * ( k * .95 + v * .55 ) + vec3( 2.2, 1.5, .35 ) * k * k * k; }`;

// Cascade de lave de la grotte.
const fallMat = U => new THREE.ShaderMaterial({ uniforms: { uNoise: U.uNoise, uTime: U.uTime }, side: THREE.DoubleSide, vertexShader: 'varying vec2 vP; uniform float uTime; void main() { vP = vec2( uv.x * 3.4, position.y ); vec3 p = position; p.xz *= 1.0 + .10 * sin( position.y * 1.7 + uTime * 5.0 ) + .07 * sin( position.y * 4.1 + uTime * 9.0 ); gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }', fragmentShader: `varying vec2 vP; uniform sampler2D uNoise; uniform float uTime; ${LAVA} void main() { float n = texture2D( uNoise, vec2( vP.x * .22, vP.y * .035 + uTime * .16 ) ).r; vec3 c = lava( vec2( vP.x * 1.6, vP.y * .5 + uTime * 2.6 ), uTime ) * .8 + vec3( 2.1, .55, .06 ) * smoothstep( .35, .75, n ); gl_FragColor = vec4( c, 1.0 );
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });

export const terrain = {
  layers: LAY,
  async load(W) { const lo = !!W.opt.cheap, n = lo ? 512 : W.opt.tex; W.ground = { c: await stack(n, lo ? 'f' : 'c'), n: lo ? null : await stack(n, 'n'), mask: W.ground?.mask || mask(W.map) }; for (const [id, t] of store) if (t !== W.ground.c && t !== W.ground.n) { t.dispose(); store.delete(id); } },

  // Sommets du relief : la lumière précalculée est lue par sommet. Lignes blanches au milieu des routes.
  gather(W) {
    const R = W.physics.relief, { n, m, s, hx, hz, raw } = R, h = (i, j) => raw[clamp(j, 0, m - 1) * n + clamp(i, 0, n - 1)], b = W.bucket('~sol'), base = W.nv, C = [[.09, .12, .05], [.55, .42, .27], [.78, .82, .88], [.05, .045, .042]], z = W.map.relief.z, N = W.gn = new Float32Array(n * m * 3); W.gb = base; W.nv += n * m;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const x = (h(i - 1, j) - h(i + 1, j)) / (2 * s), q = (h(i, j - 1) - h(i, j + 1)) / (2 * s), l = Math.hypot(x, 1, q), o = (j * n + i) * 3; N[o] = x / l; N[o + 1] = 1 / l; N[o + 2] = q / l; }
    const put = (i, j) => { const o = j * n + i, a = z.charCodeAt(o * 3) / 9 - 48 / 9, e = z.charCodeAt(o * 3 + 1) / 9 - 48 / 9, d = z.charCodeAt(o * 3 + 2) / 9 - 48 / 9, g = Math.max(0, 1 - a - e - d); b.p.push(i * s - hx, raw[o], j * s - hz); b.n.push(N[o * 3], N[o * 3 + 1], N[o * 3 + 2]); for (let q = 0; q < 3; q++) b.c.push(C[0][q] * g + C[1][q] * a + C[2][q] * e + C[3][q] * d); b.u.push(0, 0); b.l.push(-1); b.q.push(0, 0); b.v.push(base + o); };
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) { if (R.void((i + .5) * s - hx, (j + .5) * s - hz, R.holes)) continue; put(i, j); put(i, j + 1); put(i + 1, j); put(i + 1, j); put(i, j + 1); put(i + 1, j + 1); }
    const P = W.bucket('paint'), H = (x, z) => R.h(x, z, raw) + .045;
    for (const [pts, w, t] of W.map.roads) if (t === 'a') for (let q = 1; q < pts.length; q++) {
      const [ax, az] = pts[q - 1], [bx, bz] = pts[q], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L; for (let d = 4; d < L - 5; d += 5.5) {
        const v = [[0, -.08], [0, .08], [2.4, -.08], [2.4, .08]].map(([e, f]) => { const x = ax + ux * (d + e) - uz * f, y = az + uz * (d + e) + ux * f; return [x, H(x, y), y]; }), k = W.nv; W.nv += 4;
        for (const i of [0, 1, 2, 2, 1, 3]) { P.p.push(...v[i]); P.n.push(0, 1, 0); P.c.push(.62, .60, .54); P.u.push(0, 0); P.l.push(-1); P.q.push(0, 0); P.v.push(k + i); }
      }
    }
  },

  build(W, bake) {
    const R = W.physics.relief, { n, m, s, hx, hz, raw } = R, z = W.map.relief.z, mat = this.material(W), dk = Math.sqrt(W.sky.open * .7) * 255; W.disposables.push(mat); const PP = [], NN = [], KK = [], BB = [], parts = []; let base = 0; const G = W.groundGI = bake ? new Uint8Array(n * m * 4) : null;             // lumière du sol, relue par l'herbe
    for (let J = 0; J < m - 1; J += PART) for (let I = 0; I < n - 1; I += PART) {
      const w = Math.min(PART, n - 1 - I) + 1, d = Math.min(PART, m - 1 - J) + 1, p = new Float32Array(w * d * 3), N = new Int8Array(w * d * 4), k = new Uint8Array(w * d * 4), b = new Uint8Array(w * d * 4), X = []; let top = -9;
      for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
        const o = (J + j) * n + I + i, q = j * w + i; p.set([(I + i) * s - hx, raw[o], (J + j) * s - hz], q * 3); top = Math.max(top, raw[o]); for (let c = 0; c < 3; c++) { N[q * 4 + c] = W.gn[o * 3 + c] * 127; k[q * 4 + c] = (z.charCodeAt(o * 3 + c) - 48) * 28.33; }
        for (let c = 0; c < 4; c++) b[q * 4 + c] = bake ? bake[(W.gb + o) * 4 + c] : c < 3 ? dk : 255;
        if (G) for (let c = 0; c < 4; c++) G[o * 4 + c] = b[q * 4 + c];
        if (i < w - 1 && j < d - 1 && !R.void((I + i + .5) * s - hx, (J + j + .5) * s - hz, R.holes)) X.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
      }
      if (top < W.map.water - 2.5) continue;
      const x0 = I * s - hx, z0 = J * s - hz; let low = 1e9; for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]); const l = X.map(v => v + base); parts.push({ box: [x0, low, z0, x0 + (w - 1) * s, top, z0 + (d - 1) * s], i: [l, l, l] }); PP.push(p); NN.push(N); KK.push(k); BB.push(b); base += w * d;
    }
    const join = (l, T) => { const o = new T(l.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of l) { o.set(a, i); i += a.length; } return o; };
    W.lots.add('~sol', mat, { position: [join(PP, Float32Array), 3], normal: [join(NN, Int8Array), 4, true], kw: [join(KK, Uint8Array), 4, true], bake: [join(BB, Uint8Array), 4, true] }, base, parts, { order: 1 });
    this.water(W); this.crater(W); W.gn = null;
  },

  material(W) {
    const lo = !!W.opt.cheap, G = W.ground, m = lo ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), sc = LAY.map(k => 1 / scaleOf(k)), S = i => sc[i].toFixed(4);
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, W.U, { uC: { value: G.c }, uN: { value: G.n }, uMask: { value: G.mask } });
      sh.vertexShader = 'attribute vec4 kw, bake; varying vec4 vKw, vBk; varying vec3 vWp, vNw; uniform float uBk;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position; vNw = normal; vKw = kw; vBk = vec4( bake.rgb * bake.rgb * uBk, bake.a );');
      let f = sh.fragmentShader.replace('#include <map_fragment>', `
  vec2 gp = vWp.xz; vec3 gN = normalize( vNw ); vec4 nA = texture2D( uNoise, gp * .0043 ), nB = texture2D( uNoise, gp * .031 ), nC = texture2D( uNoise, gp * .21 ), mk = texture2D( uMask, gp * ${(0.5 / W.map.hx).toFixed(6)} + .5 );
  float jag = ( nC.r - .5 ) * .035 + ( nB.g - .5 ) * .03, mix1 = ( nB.r - .5 ) * .55 + ( nC.g - .5 ) * .3, sl = 1.0 - gN.y;
  float kSand = smoothstep( .36, .64, vKw.x + mix1 ), kSnow = smoothstep( .40, .60, vKw.y + mix1 * .8 ), kAsh = smoothstep( .32, .62, vKw.z + mix1 * .8 ), beach = smoothstep( .35, -.25, vWp.y + mix1 * .7 );
  float w[ 8 ]; float rem = 1.0; w[ 5 ] = smoothstep( .487, .503, mk.r + jag * .25 ); rem -= w[ 5 ]; w[ 7 ] = rem * smoothstep( .495, .505, mk.a ); rem -= w[ 7 ]; w[ 6 ] = rem * smoothstep( .45, .53, mk.g + jag * 1.6 ) * ( 1.0 - kSnow * .55 ); rem -= w[ 6 ];
  w[ 4 ] = rem * smoothstep( .13, .24, sl + mix1 * .09 - kSand * .16 - kSnow * .05 - kAsh * .03 ); rem -= w[ 4 ]; w[ 2 ] = rem * kSnow; rem -= w[ 2 ]; w[ 3 ] = rem * kAsh; rem -= w[ 3 ]; w[ 1 ] = rem * max( kSand, beach ); rem -= w[ 1 ]; w[ 0 ] = rem;
  vec3 tC = vec3( 0.0 ), tint; vec4 tN = vec4( 0.0 ); vec2 gx = dFdx( gp ), gy = dFdy( gp );
  #define COUCHE( I, K, T ) if ( w[ I ] > .015 ) { tC += w[ I ] * ( T ) * textureGrad( uC, vec3( gp * K, float( I ) ), gx * K, gy * K ).rgb; NRM( I, K ) }
  ${lo ? '#define NRM( I, K )' : '#define NRM( I, K ) tN += w[ I ] * textureGrad( uN, vec3( gp * K, float( I ) ), gx * K, gy * K );'}
  COUCHE( 0, ${S(0)}, mix( mix( mix( vec3( .88, 1.0, .72 ), vec3( 1.22, 1.08, .70 ), nA.g ), vec3( .74, .86, .62 ), smoothstep( .52, .78, nB.b ) * .7 ), vec3( 1.28, 1.10, .74 ), smoothstep( .58, .82, nB.a + nA.r * .3 ) * .55 ) )
  COUCHE( 1, ${S(1)}, mix( vec3( .98, .90, .80 ), vec3( .42, .38, .36 ), kAsh ) )
  COUCHE( 2, ${S(2)}, vec3( 1.0 ) )
  COUCHE( 3, ${S(3)}, vec3( .27, .245, .24 ) )
  COUCHE( 4, ${S(4)}, mix( mix( vec3( .95 ), vec3( 1.25, .93, .66 ), kSand ), vec3( .34, .30, .29 ), kAsh ) )
  COUCHE( 5, ${S(5)}, vec3( .92 ) )
  COUCHE( 6, ${S(6)}, mix( mix( vec3( 1.0 ), vec3( 1.25, 1.12, .92 ), kSand ), vec3( .42 ), kAsh ) )
  COUCHE( 7, ${S(7)}, vec3( .95 ) )
  tC *= 1.0 + ( .34 * nA.r + .24 * nB.g + .16 * nC.b - .37 ); float wet = smoothstep( .15, -.45, vWp.y ) * ( 1.0 - w[ 2 ] ); tC *= 1.0 - .45 * wet;
  float kLava = smoothstep( .485, .535, mk.b + jag * 2.2 ); tC = mix( tC, vec3( .02 ), kLava ); diffuseColor.rgb = tC;`)
        .replace('#include <emissivemap_fragment>', 'float heat = smoothstep( .28, .5, mk.b ) * ( 1.0 - kLava ); if ( mk.b > .25 ) totalEmissiveRadiance += kLava * lava( gp, uTime ) + vec3( .9, .13, .012 ) * heat * heat * ( .25 + nC.r * .5 );')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( tN.b, .08, 1.0 ) * ( 1.0 - .55 * wet );')
        .replace('#include <normal_fragment_maps>', lo ? '' : 'vec2 nn = ( tN.xy * 2.0 - ( 1.0 - kLava ) ) * ( 1.0 - kLava ) * 1.15; vec3 nW = normalize( gN + vec3( nn.x, 0.0, nn.y ) ); normal = normalize( ( viewMatrix * vec4( nW, 0.0 ) ).xyz );')
        .replace('#include <lights_fragment_maps>', IBL)
        .replace('#include <aomap_fragment>', 'vec3 gi = max( vBk.rgb, vec3( uFloor ) ); gi += uLift * exp( - gi / uLift ); reflectedLight.indirectDiffuse = diffuseColor.rgb * gi; reflectedLight.indirectSpecular *= min( 1.0, dot( gi, vec3( .3333 ) ) * uOpen );');
      if (lo) f = f.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replaceAll('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= vBk.a;'));
      sh.fragmentShader = `varying vec4 vKw, vBk; varying vec3 vWp, vNw; uniform mediump sampler2DArray uC, uN; uniform sampler2D uMask, uNoise; uniform float uTime, uOpen, uFloor, uLift;\n${LAVA}\n` + f;
    };
    m.customProgramCacheKey = () => 'sol' + lo; return m;
  },

  // Mer et lac : une seule nappe, transparente près des rives, écume calculée avec la profondeur.
  water(W) {
    const R = W.physics.relief, lo = !!W.opt.cheap, d = new Float32Array(R.n * R.m); for (let i = 0; i < d.length; i++) d[i] = R.raw[i];
    const H = new THREE.DataTexture(d, R.n, R.m, THREE.RedFormat, THREE.FloatType); H.magFilter = H.minFilter = THREE.NearestFilter; H.needsUpdate = true; W.U.uDeep = { value: H };
    const g = new THREE.CircleGeometry(1300, 48); g.rotateX(-Math.PI / 2); const m = lo ? new THREE.MeshLambertMaterial({ transparent: true, color: '#1c4a58' }) : new THREE.MeshStandardMaterial({ transparent: true, color: '#0d3a48', roughness: .07, metalness: .02 }); m.depthWrite = false;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, W.U); sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvWp = position + vec3( 0.0, ${W.map.water.toFixed(2)}, 0.0 );`);
      let f = sh.fragmentShader.replace('#include <map_fragment>', `
  vec2 p = vWp.xz, q = ( p + vec2( ${W.map.hx.toFixed(1)}, ${W.map.hz.toFixed(1)} ) ) * ${(1 / R.s).toFixed(5)}, iq = clamp( floor( q ), vec2( 0.0 ), vec2( ${R.n - 2}.0, ${R.m - 2}.0 ) ), fq = clamp( q - iq, 0.0, 1.0 ); ivec2 e = ivec2( iq );
  float deep = ${W.map.water.toFixed(2)} - mix( mix( texelFetch( uDeep, e, 0 ).r, texelFetch( uDeep, e + ivec2( 1, 0 ), 0 ).r, fq.x ), mix( texelFetch( uDeep, e + ivec2( 0, 1 ), 0 ).r, texelFetch( uDeep, e + ivec2( 1, 1 ), 0 ).r, fq.x ), fq.y );
  if ( deep < -.4 ) discard;
  vec4 a1 = texture2D( uNoise, p * .021 + uTime * vec2( .0050, .0032 ) ), a2 = texture2D( uNoise, p * .083 - uTime * vec2( .0085, .0040 ) ), a3 = texture2D( uNoise, p * .33 + uTime * vec2( .013, -.017 ) );
  float surf = smoothstep( .55, .9, length( p ) / ${(Math.max(W.map.hx, W.map.hz) * .86).toFixed(1)} ), foam = smoothstep( mix( .16, .40, surf ) + .14 * sin( uTime * .8 + a1.r * 9.0 ), .0, deep - a3.r * .22 ) * smoothstep( mix( .52, .30, surf ), .66, a2.g + a3.r * .35 ) * mix( .45, .9, surf );                 // vagues au large, simple liseré au bord du lac diffuseColor.rgb = mix( mix( vec3( .050, .205, .205 ), diffuseColor.rgb, smoothstep( .3, 3.2, deep ) ), vec3( .74, .78, .78 ), foam ); diffuseColor.a = max( smoothstep( -.05, 3.5, deep ) * .95 + .05, foam * .9 );`)
        .replace('#include <normal_fragment_maps>', 'vec2 wv = ( a1.rg - .5 ) * .20 + ( a2.rg - .5 ) * .16 + ( a3.rg - .5 ) * .10; float far = 1.0 / ( 1.0 + length( vViewPosition ) * .012 ); normal = normalize( ( viewMatrix * vec4( normalize( vec3( wv.x * far, 1.0, wv.y * far ) ), 0.0 ) ).xyz );')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( .07, .7, foam );');
      sh.fragmentShader = 'varying vec3 vWp; uniform sampler2D uNoise; uniform highp sampler2D uDeep; uniform float uTime;\n' + f;
    };
    m.customProgramCacheKey = () => 'mer' + lo; const o = new THREE.Mesh(g, m); o.name = '~mer'; o.position.y = W.map.water; o.updateMatrix(); o.matrixAutoUpdate = false; o.frustumCulled = false; o.receiveShadow = !lo; o.renderOrder = 4; W.scene.add(o); W.sea = o; W.disposables.push(g, m, H);
  },

  crater(W) {
    if (!(W.map.lava?.r > 0) && !W.map.lava?.pools?.length) return;           // pas de volcan sur cette map
    const l = W.map.lava, m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = sh => { Object.assign(sh.uniforms, W.U); sh.vertexShader = 'varying vec2 vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xz;'); sh.fragmentShader = `varying vec2 vP; uniform sampler2D uNoise; uniform float uTime;\n${LAVA}\n` + sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb = lava( vP * .8, uTime * 1.6 ) * 1.15;'); };
    m.customProgramCacheKey = () => 'lave'; W.disposables.push(m);
    for (const [x, y, z, r, fall] of [[l.x, l.y, l.z, l.r + 1.4, 0], ...l.pools.map(p => [...p, 13.2])]) {
      const g = new THREE.CircleGeometry(r, 40); g.rotateX(-Math.PI / 2); const o = new THREE.Mesh(g, m); o.name = '~lave'; o.position.set(x, y, z); o.updateMatrix(); o.matrixAutoUpdate = false; W.scene.add(o); W.disposables.push(g);
      if (fall) { const c = new THREE.CylinderGeometry(.55, 1.15, fall, 14, 8, true), f = fallMat(W.U), q = new THREE.Mesh(c, f); q.name = '~chute'; q.position.set(x, y + fall / 2, z); q.updateMatrix(); q.matrixAutoUpdate = false; W.scene.add(q); W.disposables.push(c, f); }
    }
  },

  // Changement de qualité en jeu.
  restyle(W) { const m = this.material(W); W.disposables.push(m); W.lots.skin('~sol', m); W.scene.remove(W.sea); this.water(W); },
};
