// Tenues des soldats : modèles réalistes découpés en pièces (corps, tête, coiffure…), assemblés en un seul objet par joueur.
// Toutes les images sont rangées dans trois piles (couleur, relief, zones) : un seul appel de dessin par soldat, quelle que soit la tenue.
import * as THREE from 'three';
import { camo, CAMOS } from './textures.js';
import { lit } from './light.js';

const LAYERS = ['lourd', 'leger', 'harnais', 'poches', 'tete', 't0', 't1', 't2', 't3', 't4', 't5', 'cagoule', 'barbe', 'toile'], POS = 1 / 16000;
export const LOOK = {
  camo: CAMOS.map(c => c[0]),
  skin: ['#f0c8a8', '#dba982', '#c08a60', '#95613f', '#6b432b', '#472c1e'],
  head: ['Casque', 'Casque et vision nocturne', 'Casquette', 'Béret', 'Chapeau de brousse', 'Tête nue'],
  face: ['Cagoule', 'Lunettes balistiques', 'Masque à gaz', 'Foulard', 'Visage nu', 'Barbe'],
  vest: ['Gilet lourd', 'Gilet léger', 'Harnais'],
  gear: [['Sable', '#a58f68'], ['Olive', '#565c3d'], ['Noir', '#232527'], ['Gris', '#6d7275'], ['Coyote', '#7d5f3d']],
  pack: ['Sans sac', 'Sac à dos'],
};
export const DEFAULT_LOOK = { camo: 5, skin: 1, head: 0, face: 1, vest: 0, gear: 4, pack: 0 };
// Peau des bras, accordée au visage de chaque teint (valeurs linéaires).
const SKIN = [[.56, .275, .17], [.48, .21, .12], [.41, .17, .073], [.245, .098, .046], [.104, .037, .019], [.082, .03, .015]].map(c => new THREE.Vector3(...c));

let kit = null; const T = { c: null, n: null, m: null };

// Pile d'images remplie directement sur la carte graphique, sans copie en mémoire.
function stack(R, tex, size, srgb, imgs) {
  const gl = R.getContext(), t = gl.createTexture(), lv = Math.log2(size) + 1; R.state.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  for (const k of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(k, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, size, size, LAYERS.length); imgs.forEach((b, i) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); }); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  const P = gl.TEXTURE_2D_ARRAY; gl.texParameteri(P, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(P, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(P, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(P, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(P, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(size > 512 ? 8 : 2, R.capabilities.getMaxAnisotropy())); R.state.unbindTexture();
  const p = R.properties.get(tex); if (p.__webglTexture) gl.deleteTexture(p.__webglTexture); p.__webglTexture = t; p.__webglInit = true; p.__version = tex.version;
}
const pics = (k, ext) => Promise.all(LAYERS.map(async l => createImageBitmap(await (await fetch(`/tex/soldat/${l}_${k}.${ext}`)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })));

async function pieces() {
  const b = await (await fetch('/mdl/soldat.bin')).arrayBuffer(), n = new DataView(b).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let o = 4 + n; const out = {};
  for (const h of H) {
    const v = { raw: new Uint32Array(b, o, h.nv * 8), nv: h.nv, nvs: h.nvs }; o += h.nv * 32; v.f = h.f.map(k => { const a = new Uint16Array(b, o, k); o += Math.ceil(k / 2) * 4; return a; }); out[h.n] = v;
  }
  out.bind = H[0].m; return out;
}

// Charge les modèles une fois, et les images à la finesse voulue. À rappeler quand la qualité change.
let level = '', busy = Promise.resolve();
export function loadKit(R, q) {
  return busy = busy.then(async () => {
    const hi = q.tex > 512, flat = !!q.cheap, want = (hi ? 'h' : 'b') + (flat ? 'f' : ''); if (want === level) return; for (const k of 'cnm') T[k] ||= Object.assign(new THREE.DataArrayTexture(null, 1, 1, 1), { version: 0 });
    const [k, c, m, r] = await Promise.all([kit || pieces(), pics(hi ? 'ch' : 'cb', 'webp'), level ? null : pics('m', 'webp'), flat ? null : pics(hi ? 'nh' : 'nb', 'jpg')]);
    kit = k; stack(R, T.c, hi ? 1024 : 512, true, c); if (m) stack(R, T.m, 512, false, m); if (r) stack(R, T.n, hi ? 1024 : 512, false, r); level = want;
  });
}

// Pièces portées pour une apparence donnée.
function worn(L) {
  const F = L.face % 6, H = L.head % 6, l = ['corps' + L.vest % 3, F ? 'tete' + L.skin % 6 : 'cagoule'];
  if (F === 1 || !F && H === 5) l.push('lunettes'); if (F === 2) l.push('masque'); if (F === 3) l.push('foulard'); if (F === 5) l.push('barbe');
  l.push(...[['casque', 'micro'], ['casque', 'vision', 'micro'], ['casquette', 'micro'], ['beret'], ['chapeau'], []][H]); if (L.pack % 2) l.push('sac'); return l.filter(k => kit[k]);
}

// Un jeu de sommets par tenue, partagé par ses quatre niveaux de détail.
function assemble(names) {
  const P = names.map(n => kit[n]), nv = P.reduce((s, p) => s + p.nv, 0), raw = new Uint32Array(nv * 8), at = []; let o = 0; for (const p of P) { at.push(o); raw.set(p.raw, o * 8); o += p.nv; }
  const pos = new Int16Array(nv * 4), nor = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), cu = new Int16Array(nv * 2), si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), tin = new Uint8Array(nv * 4), p32 = new Uint32Array(pos.buffer), n32 = new Uint32Array(nor.buffer), u32 = new Uint32Array(uv.buffer), c32 = new Uint32Array(cu.buffer), s32 = new Uint32Array(si.buffer), w32 = new Uint32Array(sw.buffer), t32 = new Uint32Array(tin.buffer);
  for (let i = 0, j = 0; i < nv; i++, j += 8) { p32[i * 2] = raw[j]; p32[i * 2 + 1] = raw[j + 1]; n32[i] = raw[j + 2]; u32[i] = raw[j + 3]; c32[i] = raw[j + 4]; s32[i] = raw[j + 5]; w32[i] = raw[j + 6]; t32[i] = raw[j + 7]; tin[i * 4 + 3] = pos[i * 4 + 3]; }
  const A = { position: new THREE.BufferAttribute(pos, 4), normal: new THREE.BufferAttribute(nor, 4, true), uv: new THREE.BufferAttribute(uv, 2), cu: new THREE.BufferAttribute(cu, 2), skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4, true), tin: new THREE.BufferAttribute(tin, 4) };
  return [0, 1, 2, 3].map(q => { const g = new THREE.BufferGeometry(); for (const k in A) g.setAttribute(k, A[k]); const n = P.reduce((s, p) => s + p.f[q].length, 0), I = new Uint16Array(n); let k = 0; P.forEach((p, i) => { for (const v of p.f[q]) I[k++] = v + at[i]; }); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); return g; });
}
// Les tenues déjà assemblées sont gardées ; au-delà de 90, la plus ancienne est libérée (recréée au besoin par Three.js).
const made = new Map(), get = n => { const k = n.join(); let g = made.get(k); if (g) made.delete(k); else g = assemble(n); made.set(k, g); if (made.size > 90) { const o = made.keys().next().value; for (const x of made.get(o)) x.dispose(); made.delete(o); } return g; };
export const outfit = (L, q = 0) => get(worn(L))[q];
export const arms = L => get(['bras' + L.vest % 3])[0];

// Matrices de repos : la pose bras écartés du modèle, ramenée au squelette du jeu.
export function binds(rest) { return rest.map((r, i) => { const m = kit.bind[i]; return new THREE.Matrix4().set(m[0], m[3], m[6], m[9] - r[0], m[1], m[4], m[7], m[10] - r[1], m[2], m[5], m[8], m[11] - r[2], 0, 0, 0, 1).multiply(new THREE.Matrix4().makeScale(POS, POS, POS)); }); }

// Matière commune : zones de tissu, d'équipement et de peau colorées selon le joueur.
export function suit(probe, cheap) {
  cheap ||= level.endsWith('f');                                         // relief non chargé à ce niveau
  const m = cheap ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ roughness: 1 }), U = { tA: { value: T.c }, tM: { value: T.m }, tN: { value: T.n }, uCam: { value: null }, uGear: { value: new THREE.Color() }, uSkin: { value: SKIN[0] } }, FX = m.fx = { uFx: { value: new THREE.Vector2() }, uFxT: { value: new THREE.Vector3(1, 1, 1) }, uFxE: { value: new THREE.Vector3() }, uFxB: { value: 0 } }; lit(m, { uProbe: probe, cheap }); const base = m.onBeforeCompile;
  m.onBeforeCompile = sh => {
    base(sh); Object.assign(sh.uniforms, U, FX); sh.vertexShader = 'attribute vec2 uv, cu; attribute vec4 tin; varying vec4 vUC; varying vec4 vTin; varying vec3 vFx;\n'.replace('uv, ', '') + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvUC = vec4( uv / 16000.0, cu / 8000.0 ); vTin = vec4( tin.xyz / 255.0, tin.w ); vFx = position * ' + POS.toFixed(8) + ';');
    sh.fragmentShader = `uniform highp sampler2DArray tA, tM; ${cheap ? '' : 'uniform highp sampler2DArray tN;'} uniform sampler2D uCam; uniform vec3 uGear, uSkin; varying vec4 vUC, vTin; varying vec3 vFx; uniform vec2 uFx; uniform vec3 uFxT, uFxE; uniform float uFxB; vec3 fxE;
float fxH( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
float fxN( vec3 p ) { vec3 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); vec2 e = vec2( 0.0, 1.0 ); return mix( mix( mix( fxH( i ), fxH( i + e.yxx ), f.x ), mix( fxH( i + e.xyx ), fxH( i + e.yyx ), f.x ), f.y ), mix( mix( fxH( i + e.xxy ), fxH( i + e.yxy ), f.x ), mix( fxH( i + e.xyy ), fxH( i + e.yyy ), f.x ), f.y ), f.z ); }
` + sh.fragmentShader.replace('#include <map_fragment>', `
      float lay = floor( vTin.w + .5 ); vec3 sU = vec3( vUC.xy, lay ); vec4 sA = texture( tA, sU ), sM = texture( tM, sU ); if ( lay == 12.0 ) { vec2 hB = floor( vUC.xy * vec2( 2400.0, 760.0 ) ); if ( sM.b < .12 + .62 * fract( sin( dot( hB, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) ) discard; sM = vec4( 0.0 ); }
      vec3 sW = vec3( sM.r + sM.g * vTin.x, sM.g * ( 1.0 - vTin.x ), sM.b );
      diffuseColor.rgb = sA.rgb * ( max( 0.0, 1.0 - sW.x - sW.y - sW.z ) + 2.0 * ( sW.x * texture2D( uCam, vUC.zw * 1.8 ).rgb + sW.y * uGear + sW.z * uSkin ) ) * vTin.z; fxE = vec3( 0.0 );
      if ( uFx.x + uFx.y > 0.0 ) { float fL = dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ), fn = uFxB > .5 && uFxB < 1.5 ? fxH( floor( vFx * 24.0 ) ) : fxN( vFx * 9.0 ) * .68 + fxN( vFx * 27.0 ) * .32; diffuseColor.rgb = mix( diffuseColor.rgb, uFxT * ( .35 + fL * 1.3 ), uFx.x );
        if ( uFxB > 1.5 ) fxE += uFxE * smoothstep( .035, .0, abs( fxN( vFx * 7.0 + 3.0 ) - .5 ) ) * uFx.x * .8;
        float fd = fn - uFx.y * 1.06; if ( uFx.y > 0.0 ) { if ( fd < 0.0 ) discard; fxE += uFxE * smoothstep( .11, .0, fd ) * 1.6; } }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fxE;');
    if (!cheap) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nvec4 sN = texture( tN, sU ); roughnessFactor = clamp( sN.b, .08, 1.0 );').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 nT = vec3( sN.xy * 2.0 - 1.0, 0.0 ); float sF = sW.x + sW.y, sK = clamp( 1.5 - length( fwidth( vUC.zw ) ) * 900.0, 0.0, 1.0 ) * sF; vec2 sT = vUC.zw * 3600.0; nT.xy = nT.xy * 1.15 + vec2( cos( sT.x ) * sin( sT.y ), sin( sT.x ) * cos( sT.y ) ) * .16 * sK; nT.z = sqrt( max( .05, 1.0 - dot( nT.xy, nT.xy ) ) );
        vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vUC.xy ), s1 = dFdy( vUC.xy ); vec3 c1 = cross( q1, normal ), c0 = cross( normal, q0 ), tX = c1 * s0.x + c0 * s1.x, tY = c1 * s0.y + c0 * s1.y; float dt = max( dot( tX, tX ), dot( tY, tY ) ), sc = dt == 0.0 ? 0.0 : inversesqrt( dt ); normal = normalize( mat3( tX * sc, tY * sc, normal ) * nT ); }`);
  };
  m.customProgramCacheKey = () => 'tenue' + !!cheap; m.dress = L => { U.uCam.value = camo(L.camo); const g = U.uGear.value.set(LOOK.gear[L.gear % 5][1]), y = g.r * .3 + g.g * .59 + g.b * .11; g.lerp(new THREE.Color(y, y, y), .16); U.uSkin.value = SKIN[L.skin % 6]; }; return m;
}
