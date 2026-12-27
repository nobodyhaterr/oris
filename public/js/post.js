// Image finale : occlusion de contact, rayons de soleil, halo, exposition de l'œil et étalonnage.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GRADE } from './light.js';

const V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const mat = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), vertexShader: V, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });

export class Post {
  constructor(R) {
    this.R = R; this.q = new FullScreenQuad(); this.size = new THREE.Vector2(); this.eye = 1;
    this.ao = mat({ tD: null, tS: null, px: new THREE.Vector2(), pr: new THREE.Vector4(), nf: new THREE.Vector2(), inv: new THREE.Matrix4(), sm: new THREE.Matrix4(), cam: new THREE.Vector3(), sun: new THREE.Vector3(), rayC: new THREE.Vector3(), dens: 0 }, `
varying vec2 vUv; uniform highp sampler2D tD; uniform highp sampler2D tS; uniform vec2 px, nf; uniform vec4 pr; uniform mat4 inv, sm; uniform vec3 cam, sun, rayC; uniform float dens;
float dz(vec2 u){ float d = textureLod(tD, u, 0.0).r; return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
vec3 at(vec2 u, float z){ return vec3((u * 2.0 - 1.0) * pr.xy * z, -z); }
void main(){
  float z = dz(vUv), n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec3 p = at(vUv, z); float ao = 0.0;
  if (z < 60.0) {
    vec3 a = at(vUv + vec2(px.x, 0.0), dz(vUv + vec2(px.x, 0.0))) - p, b = p - at(vUv - vec2(px.x, 0.0), dz(vUv - vec2(px.x, 0.0))), c = at(vUv + vec2(0.0, px.y), dz(vUv + vec2(0.0, px.y))) - p, d = p - at(vUv - vec2(0.0, px.y), dz(vUv - vec2(0.0, px.y)));
    vec3 N = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d)); float R = .75, rs = min(.16, R / (pr.y * z * 2.0)), asp = px.x / px.y;
    for (int i = 0; i < TAPS; i++) { float r = (float(i) + n) / float(TAPS), t = float(i) * 2.39996 + n * 6.2831853; vec2 u = vUv + vec2(cos(t) * asp, sin(t)) * rs * r * r + vec2(cos(t), sin(t)) * px * .8; vec3 q = at(u, dz(u)) - p; float l = dot(q, q); ao += max(0.0, dot(q, N) - .012 * z * .2 - .008) / (l + .018) * smoothstep(R * R, 0.0, l); }
    ao = max(.32, 1.0 - ao * AOK / float(TAPS)); ao = mix(ao, 1.0, smoothstep(35.0, 60.0, z));
  } else ao = 1.0;
  float s = 0.0;
#ifdef RAYS
  vec3 w = (inv * vec4(p * min(1.0, 34.0 / z), 1.0)).xyz - cam; float L = length(w), T = min(L, 34.0); vec3 st = w / float(RAYS);
  for (int i = 0; i < RAYS; i++) { vec4 q = sm * vec4(cam + st * (float(i) + n), 1.0); vec3 e = q.xyz / q.w; if (e.x > 0.0 && e.x < 1.0 && e.y > 0.0 && e.y < 1.0) s += step(e.z, unpackRGBAToDepth(texture2D(tS, e.xy))); else s += 1.0; }
  float g = max(0.0, dot(w / max(L, .001), sun)); s = s / float(RAYS) * T * (.1 + .9 * g * g * g * g) * dens;
#endif
  gl_FragColor = vec4(s, z * .01, 0.0, ao);
}`.replace('float dz(', '#include <packing>\nfloat dz('));
    this.blur = mat({ t: null, d: new THREE.Vector2() }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 d;
void main(){ vec4 c = texture2D(t, vUv); vec2 s = c.ra * .22; float w = .22; for (int i = 1; i < 4; i++) for (int j = -1; j < 2; j += 2) { vec4 q = texture2D(t, vUv + d * float(i * j)); float k = exp(-abs(q.g - c.g) / (c.g * .05 + .0004)) * (.26 - .05 * float(i)); s += q.ra * k; w += k; } gl_FragColor = vec4(s.x / w, c.g, 0.0, s.y / w); }`);
    // appliqué avant l'arme en main : assombrit les creux, ajoute la lumière des rayons
    this.mix = mat({ t: null, c: new THREE.Vector3() }, 'varying vec2 vUv; uniform sampler2D t; uniform vec3 c; void main(){ vec4 q = texture2D(t, vUv); gl_FragColor = vec4(c * q.r, q.a); }', { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.down = mat({ t: null, px: new THREE.Vector2(), k: 0 }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; vec3 s(float x, float y){ return min(texture2D(t, vUv + px * vec2(x, y)).rgb, vec3(30.0)); }
void main(){ vec3 a = s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.), b = s(-2., -2.) + s(2., -2.) + s(-2., 2.) + s(2., 2.), c = s(-2., 0.) + s(2., 0.) + s(0., -2.) + s(0., 2.), m = s(0., 0.); vec3 q = a * .125 + b * .03125 + c * .0625 + m * .125; if (k > 0.0) { float l = max(q.r, max(q.g, q.b)); q *= smoothstep(k * .6, k * 1.8, l) * .9 + .1; } gl_FragColor = vec4(q, 1.0); }`);
    this.up = mat({ t: null, px: new THREE.Vector2(), a: 1 }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float a; vec3 s(float x, float y){ return texture2D(t, vUv + px * vec2(x, y)).rgb; }
void main(){ gl_FragColor = vec4(((s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2.0 + s(0., 0.) * 4.0) * .0625 * a, 1.0); }`, { transparent: true, blending: THREE.AdditiveBlending });
    this.out = mat({ t: null, b: null, px: new THREE.Vector2(), bk: .1, sharp: .3, time: 0, toneMappingExposure: 1, tint: new THREE.Vector3(1, 1, 1), shade: new THREE.Vector3() }, `
#include <common>
varying vec2 vUv; uniform sampler2D t, b; uniform vec2 px; uniform float bk, sharp, time; uniform vec3 tint, shade;
${THREE.ShaderChunk.tonemapping_pars_fragment.replace('#ifndef saturate', '#define TONE_MAPPING\n#ifndef saturate')}
vec3 tone(vec3 c){ return CustomToneMapping(c); }
void main(){
  vec3 c = texture2D(t, vUv).rgb; 
#ifdef SHARP
  vec3 e = texture2D(t, vUv + vec2(px.x, 0.)).rgb + texture2D(t, vUv - vec2(px.x, 0.)).rgb + texture2D(t, vUv + vec2(0., px.y)).rgb + texture2D(t, vUv - vec2(0., px.y)).rgb; float lc = dot(c, vec3(.33)) + .02, le = dot(e, vec3(.0825)) + .02; c = max(vec3(0.0), c * (1.0 + clamp((lc - le) / (lc + le) * 2.0, -.35, .35) * sharp));
#endif
  c = mix(c, texture2D(b, vUv).rgb, bk); vec2 q = vUv - .5; c *= 1.0 - dot(q, q) * .55; c = tone(c); float l = dot(c, vec3(.2126, .7152, .0722)); c = c * mix(vec3(1.0), tint, l) + shade * (1.0 - l) * (1.0 - l);
  gl_FragColor = sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0)); float g = fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor.rgb += (g - .5) * .014;
}`);
  }

  setup(w, h, q) {
    const k = [w, h, q.samples, q.ao, q.rays].join(); if (k === this.k) return; this.free(); this.k = k; this.w = w; this.h = h; this.lv = q;
    this.main = target(w, h, { samples: q.samples, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    const s = q.aoHalf || 2; this.a = target(w / s, h / s); this.b2 = target(w / s, h / s); this.ao.defines = { TAPS: q.ao || 8, AOK: '1.25', ...(q.rays ? { RAYS: q.rays } : {}) }; this.ao.needsUpdate = true; this.mips = []; let x = w, y = h; for (let i = 0; i < 6 && Math.min(x, y) > 24; i++) { x /= 2; y /= 2; this.mips.push(target(x, y)); }
    this.out.defines = q.sharp ? { SHARP: 1 } : {}; this.out.needsUpdate = true;
  }
  free() { this.k = ''; this.main?.depthTexture.dispose(); this.main?.dispose(); this.a?.dispose(); this.b2?.dispose(); for (const m of this.mips || []) m.dispose(); this.mips = []; this.main = null; }

  pass(m, to) { this.q.material = m; this.R.setRenderTarget(to); this.q.render(this.R); }

  render(world, cam, vm, exposure, t) {
    const R = this.R, S = world.sky, M = this.main, q = this.lv, u = this.ao.uniforms; R.setRenderTarget(M); R.clear(); R.render(world.scene, cam);
    if (q.ao && world.sun) {
      const s = world.sun.shadow, x = this.a.width, y = this.a.height; u.tD.value = M.depthTexture; u.px.value.set(1 / x, 1 / y); u.nf.value.set(cam.near, cam.far); u.pr.value.set(cam.projectionMatrixInverse.elements[0], cam.projectionMatrixInverse.elements[5], 0, 0); u.inv.value.copy(cam.matrixWorld); u.cam.value.setFromMatrixPosition(cam.matrixWorld); u.sun.value.copy(world.sunDir); u.sm.value.copy(s.matrix); u.tS.value = s.map?.texture || null; u.dens.value = s.map ? S.rays ?? .0045 : 0;
      this.pass(this.ao, this.a); for (const [d, a, b] of [[[1.3 / x, 0], this.a, this.b2], [[0, 1.3 / y], this.b2, this.a]]) { this.blur.uniforms.t.value = a.texture; this.blur.uniforms.d.value.set(...d); this.pass(this.blur, b); }
      this.mix.uniforms.t.value = this.a.texture; this.mix.uniforms.c.value.set(world.sun.color.r, world.sun.color.g, world.sun.color.b).multiplyScalar(S.sunPow / Math.PI); this.pass(this.mix, M);
    }
    if (vm) { R.setRenderTarget(M); R.clearDepth(); R.render(vm.scene, vm.cam); }
    let src = M.texture, w = this.w, h = this.h; const D = this.down.uniforms, U = this.up.uniforms, m = this.mips, th = 1.1 / exposure;
    for (let i = 0; i < m.length; i++) { D.t.value = src; D.px.value.set(1 / w, 1 / h); D.k.value = i ? 0 : th; this.pass(this.down, m[i]); src = m[i].texture; w = m[i].width; h = m[i].height; }
    for (let i = m.length - 1; i > 0; i--) { U.t.value = m[i].texture; U.px.value.set(1 / m[i].width, 1 / m[i].height); U.a.value = .85; this.pass(this.up, m[i - 1]); }
    const O = this.out.uniforms, g = S.grade || {}; O.t.value = M.texture; O.b.value = m[0].texture; O.px.value.set(1 / this.w, 1 / this.h); O.bk.value = g.bloom ?? .07; O.sharp.value = q.sharp || 0; O.time.value = t % 7; O.toneMappingExposure.value = exposure; O.tint.value.set(...(g.tint || [1, 1, 1])); O.shade.value.set(...(g.shade || [0, 0, 0])); this.pass(this.out, null);
  }
}
