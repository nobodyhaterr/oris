// Lumière : ombres douces, brume teintée par le soleil, rendu des couleurs, et éclairage indirect précalculé.
import * as THREE from 'three';
import { noiseMap } from './textures.js';

const C = THREE.ShaderChunk;

// Ombres légères (qualité moyenne) : 4 lectures de texture au lieu de 17.
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(/(#if defined\( SHADOWMAP_TYPE_PCF \))[\s\S]*?(#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \))/, (m, a, b) => `${a}
      vec2 tx = 1.0 / shadowMapSize, sq = shadowCoord.xy * shadowMapSize - 0.5, sf = fract( sq ), sb = ( floor( sq ) + 0.5 ) * tx;
      shadow = mix( mix( texture2DCompare( shadowMap, sb, shadowCoord.z ), texture2DCompare( shadowMap, sb + vec2( tx.x, 0.0 ), shadowCoord.z ), sf.x ), mix( texture2DCompare( shadowMap, sb + vec2( 0.0, tx.y ), shadowCoord.z ), texture2DCompare( shadowMap, sb + tx, shadowCoord.z ), sf.x ), sf.y );
    ${b}`);

// Courbe de rendu partagée par toutes les qualités : film ACES, puis léger contraste et couleurs plus franches.
export const GRADE = `vec3 orisGrade( vec3 c ) { c = clamp( c, 0.0, 1.0 ); float l = dot( c, vec3( .2126, .7152, .0722 ) ); c = mix( vec3( l ), c, 1.02 ); c = mix( c, c * c * ( 3.0 - 2.0 * c ), .16 ); return clamp( c, 0.0, 1.0 ); }`;
C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, `${GRADE}\nvec3 CustomToneMapping( vec3 color ) { return orisGrade( ACESFilmicToneMapping( color ) ); }`);

// Brume calculée avant le rendu des couleurs, plus claire et plus chaude vers le soleil.
C.tonemapping_fragment = `
#ifdef USE_FOG
  float fogK = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth ); vec3 fogC = fogColor;
  #if defined( TONE_MAPPING )
    fogC = fogC * ( fogC * ( fogC * 0.305306011 + 0.682171111 ) + 0.012522878 );
  #endif
  #if NUM_DIR_LIGHTS > 0 && ( defined( STANDARD ) || defined( LAMBERT ) )
    float fogS = max( 0.0, dot( - normalize( vViewPosition ), directionalLights[ 0 ].direction ) ); float fog4 = fogS * fogS; fog4 *= fog4; float fog8 = fog4 * fog4; fogC += directionalLights[ 0 ].color * ( .05 * fog4 * fogS + .08 * fog8 * fog8 * fog8 );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogC, fogK );
#endif
${C.tonemapping_fragment}`;
C.fog_fragment = '';

export const IBL = `#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( STANDARD )
  radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
#endif`;
const only = (a, b) => (x => x === C.lights_fragment_begin ? (() => { throw new Error('three.js : éclairage inattendu'); })() : x)(C.lights_fragment_begin.replaceAll(a, b));

// Détail fin calculé sur l'objet, sans image dédiée. metal, poly : grain, traces et arêtes usées. cloth, glove : trame et plis.
const GRAIN = {
  metal: `diffuseColor.rgb *= .80 + .40 * g1.r; roughnessFactor = clamp( roughnessFactor + ( g1.g - .5 ) * .34 + ( g2.b - .5 ) * .10, .12, 1.0 ); gH = ( g2.b * .00006 + g3.r * .00004 ) * gF;
    float gW = smoothstep( .46, .82, vWear * .52 + ( g2.a - .5 ) * .55 + ( g3.g - .5 ) * .45 + ( g1.r - .5 ) * .25 ) * .75; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .42, .41, .40 ), gW ); metalnessFactor = mix( metalnessFactor, .95, gW ); roughnessFactor = mix( roughnessFactor, .34, gW );`,
  poly: `diffuseColor.rgb *= .84 + .32 * g1.r; roughnessFactor = clamp( roughnessFactor + ( g1.g - .5 ) * .22, .2, 1.0 ); gH = g3.b * .00016 * gF; float gW = smoothstep( .55, .8, vWear * .6 + ( g1.a - .5 ) * .5 ); diffuseColor.rgb += .035 * gW; roughnessFactor -= .18 * gW;`,
  // arme : mat et doux, arêtes éclaircies par l'usage, ombre et crasse dans les creux (lues dans le relief de l'arme)
  arme: `vec2 rl = texture( uRl, ( vOP + vON * .0014 - uRlo ) * uRls ).rg; float rE = smoothstep( .27, .14, rl.r ), rC = smoothstep( .44, .68, rl.r ), rA = 1.0 - .72 * smoothstep( .46, .88, rl.g );
    float gN = g1.r * .5 + g2.g * .5, gW = clamp( vWear * smoothstep( .30, .58, gN ) * .72 + rE * smoothstep( .50, .72, gN ) * .45, 0.0, 1.0 ) * uWr;
    diffuseColor.rgb *= ( .86 + .28 * g1.r ) * ( .92 + .16 * g2.b ); diffuseColor.rgb *= mix( 1.0, .42, rC ); diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.6 + vec3( .13, .127, .12 ), gW );
    roughnessFactor = clamp( roughnessFactor + ( g1.g - .5 ) * .26 + rC * .2 - gW * .16, .16, 1.0 ); metalnessFactor = mix( metalnessFactor, .55, gW ); gH = ( g2.b * .00005 + g3.r * .00003 ) * gF; gOcc = rA;`,
  bois: `vec2 rl = texture( uRl, ( vOP + vON * .0014 - uRlo ) * uRls ).rg; float rC = smoothstep( .44, .68, rl.r ), rA = 1.0 - .66 * smoothstep( .46, .88, rl.g );
    float gV = texture2D( uNoise, vec2( gq.x * 2.3 + g1.g * .06, gq.y * 26.0 ) ).r * .6 + texture2D( uNoise, vec2( gq.x * 6.0, gq.y * 90.0 + g1.r * .3 ) ).g * .4; diffuseColor.rgb *= mix( vec3( .55, .50, .46 ), vec3( 1.15, 1.12, 1.06 ), smoothstep( .22, .75, gV ) ) * ( .84 + .32 * g1.r ); diffuseColor.rgb *= mix( 1.0, .40, rC );
    float gW = vWear * smoothstep( .36, .62, g1.g * .5 + g2.r * .5 ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .36, .24, .15 ), gW * .5 ); roughnessFactor = clamp( roughnessFactor + ( gV - .5 ) * .3 + rC * .2, .2, 1.0 ); gH = gV * .00022 * gF; gOcc = rA;`,
  // gant : cuir mat à grain fin, plis souples, coques polies par l'usage
  gant: `float gP = g2.r * .55 + g1.b * .45; diffuseColor.rgb *= .72 + .56 * g1.r; roughnessFactor = clamp( roughnessFactor + ( g1.g - .5 ) * .3 - vWear * .16, .22, 1.0 ); diffuseColor.rgb += vec3( .012 ) * smoothstep( .5, .8, g1.a ) * ( 1.0 + vWear ); gH = ( gP * .0010 + g3.r * .00022 + g3.b * .00012 ) * ( 1.0 - .7 * vWear );`,
  cloth: `vec2 gT = sin( gq * 5200.0 ); float gS = clamp( 1.6 - length( fwidth( gq ) ) * 1700.0, 0.0, 1.0 ); diffuseColor.rgb *= ( .78 + .44 * g1.r ) * ( 1.0 + .16 * gT.x * gT.y * gS ); gH = g1.r * .010 + g2.r * .0016 + gT.x * gT.y * .00010 * gS;`,
  body: `float gS = clamp( 1.6 - length( fwidth( gq ) ) * 900.0, 0.0, 1.0 ); vec2 gT = sin( gq * 2600.0 ); float gL = dot( diffuseColor.rgb, vec3( .333 ) ), gK = 1.0 - smoothstep( .22, .4, gL ) * .6; diffuseColor.rgb *= mix( 1.0, ( .74 + .52 * g1.r ) * ( 1.0 + .2 * gT.x * gT.y * gS ), gK ); gH = ( g1.r * .012 + g2.r * .0022 + gT.x * gT.y * .0002 * gS ) * gK;`,
};
const GRAIN_FN = `#include <normal_fragment_maps>
  { vec3 gA = abs( vON ); vec2 gq = gA.x > gA.y && gA.x > gA.z ? vOP.zy : gA.y > gA.z ? vOP.xz : vOP.xy; float gH = 0.0, gF = clamp( 1.4 - length( fwidth( gq ) ) * 1500.0, 0.0, 1.0 ); vec4 g1 = texture2D( uNoise, gq * GSC ), g2 = texture2D( uNoise, gq * GSC * 5.3 + .31 ), g3 = texture2D( uNoise, gq * GSC * 17.0 );
    GRAINS
    vec3 gX = dFdx( - vViewPosition ), gY = dFdy( - vViewPosition ), g4 = cross( gY, normal ), g5 = cross( normal, gX ); float gD = dot( gX, g4 ) * faceDirection; vec3 gB = vec3( max( gA.x, max( gA.y, gA.z ) ) ) - gA; float gM = min( max( gB.x, gB.y ), min( max( gB.y, gB.z ), max( gB.x, gB.z ) ) ); vec3 gN2 = abs( gD ) * normal - sign( gD ) * smoothstep( .015, .07, gM ) * ( dFdx( gH ) * g4 + dFdy( gH ) * g5 ); float gL2 = dot( gN2, gN2 ); if ( gL2 > 1e-26 ) normal = gN2 * inversesqrt( gL2 ); }`;

// Personnages et armes : lumière ambiante lue dans le volume de sondes. 4 vec4 : moyenne puis variation selon x, y, z (a : reflets, soleil).
export const FLAT = new THREE.Data3DTexture(new Uint8Array([128, 100]), 1, 1, 1); FLAT.format = THREE.RGFormat; FLAT.unpackAlignment = 1; FLAT.needsUpdate = true;
export function lit(mat, { uProbe, cheap, grain = null, scale = 4, wear = 1, occ = false }) {
  if (cheap) grain = null; const deep = grain === 'arme' || grain === 'bois'; if (deep) mat.userData.rel = { uRl: { value: FLAT }, uRlo: { value: new THREE.Vector3() }, uRls: { value: new THREE.Vector3() }, uWr: { value: wear } };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uSH = uProbe;
    sh.fragmentShader = 'uniform vec4 uSH[4];\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>', IBL).replace('#include <aomap_fragment>',
      `vec3 wN = inverseTransformDirection( normal, viewMatrix ); reflectedLight.indirectDiffuse = material.diffuseColor * max( vec3( 0.0 ), uSH[0].rgb + uSH[1].rgb * wN.x + uSH[2].rgb * wN.y + uSH[3].rgb * wN.z );
       reflectedLight.indirectSpecular *= uSH[0].a;${deep || occ ? ' reflectedLight.indirectDiffuse *= gOcc; reflectedLight.indirectSpecular *= gOcc * gOcc; reflectedLight.directDiffuse *= .45 + .55 * gOcc; reflectedLight.directSpecular *= gOcc;' : ''}`);
    if (deep) Object.assign(sh.uniforms, mat.userData.rel);
    if (grain) {
      sh.uniforms.uNoise = { value: noiseMap() }; sh.vertexShader = 'attribute float wear; varying float vWear; varying vec3 vOP, vON;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal; vWear = wear;');
      sh.fragmentShader = (deep ? 'uniform highp sampler3D uRl; uniform vec3 uRlo, uRls; uniform float uWr; float gOcc = 1.0;\n' : '') + 'uniform sampler2D uNoise; varying float vWear; varying vec3 vOP, vON;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', GRAIN_FN.replace(/GSC/g, scale.toFixed(1)).replace('GRAINS', GRAIN[grain]));
    }
    if (cheap) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', only('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= uSH[1].a;'));
  };
  mat.customProgramCacheKey = () => 'probe' + !!cheap + grain + scale;
  return mat;
}
export const probe = () => ({ value: new Float32Array(16).fill(.3) });

// Décor : lumière indirecte lue dans l'image précalculée (surfaces planes) ou par sommet (objets).
// macro : casse la répétition. patch : l'enduit laisse voir la brique par endroits. sun : ombre du soleil précalculée.
// bob : [x0, z0, x1, z1] où les modèles flottent doucement (cuves). leaf : feuillage (vent, lumière au travers). snow : neige déposée sur le dessus.
export function land(mat, U, { macro = 0, amp = 1, patch = null, fine = false, sun = false, leaf = 0, snow = false, rust = 0, zone = false, bob = null } = {}) {
  const D = (macro ? `#define MACRO ${amp.toFixed(2)}\n` : '') + (patch ? '#define PATCH\n' : '') + (fine ? '#define FINE\n' : '') + (sun ? '#define BAKED_SUN\n' : '') + (leaf ? '#define LEAF\n' : '') + (snow ? '#define SNOWY\n' : '') + (zone ? '#define ZONE\n' : '') + (rust ? `#define RUST ${rust.toFixed(3)}\n` : '') + (bob ? '#define BOB\n' : ''), M = { value: new THREE.Vector4(macro / 11.3, macro / 3.1, macro / .47, patch ? patch.k : 1) };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { uMac: M }); if (patch) Object.assign(sh.uniforms, { uPc: { value: patch.map }, uPn: { value: patch.nr } });
    sh.vertexShader = `attribute vec2 lm; attribute vec4 bake; varying vec2 vLm; varying vec4 vBk; uniform float uBk, uTime;${zone ? ' varying vec2 vZo;' : ''}\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${zone ? 'vZo = position.xz;' : ''} vLm = lm; vBk = vec4( bake.rgb * bake.rgb * uBk, bake.a );${leaf ? ` { float wk = min( 1.0, length( uv - vec2( .5, 0.0 ) ) ) * ${leaf.toFixed(3)}, wt = uTime * 1.6 + position.x * .45 + position.z * .37; transformed += vec3( sin( wt ), sin( wt * 1.7 + 1.0 ) * .5, cos( wt * 1.13 ) ) * wk + vec3( .4, 0.0, .3 ) * sin( uTime * 5.3 + position.y * 3.0 + position.x * 5.0 ) * wk * .3; }` : ''}${bob ? ` if ( position.x > ${bob[0].toFixed(1)} && position.z > ${bob[1].toFixed(1)} && position.x < ${bob[2].toFixed(1)} && position.z < ${bob[3].toFixed(1)} ) transformed += vec3( sin( uTime * .8 + position.y * 1.7 + position.z ) * .022, sin( uTime * .62 + position.x * .7 + position.z * .5 ) * .04, sin( uTime * .7 + position.y * 2.1 + position.x ) * .022 );` : ''}`);
    let f = sh.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 tC = texture2D( map, vMapUv );
  #ifdef LEAF
    if ( uNear > .0 ) { float nd = length( vViewPosition ); if ( nd < uNear && fract( dot( floor( gl_FragCoord.xy ), vec2( .7548777, .5698403 ) ) ) > ( nd - uNear * .62 ) / ( uNear * .38 ) ) discard; }
    { vec2 lx = dFdx( vMapUv ) * 512.0, ly = dFdy( vMapUv ) * 512.0; tC.a *= 1.0 + max( 0.0, .5 * log2( max( dot( lx, lx ), dot( ly, ly ) ) ) ) * .3; }
  #endif
  #ifdef USE_NORMALMAP
    vec4 tN = texture2D( normalMap, vNormalMapUv );
  #endif
  #ifdef MACRO
    vec4 mA = texture2D( uNoise, vMapUv * uMac.x ), mB = texture2D( uNoise, vMapUv * uMac.y + .37 );
    #ifdef PATCH
      float pq = mA.a * .8 + mB.g * .2, pk = smoothstep( .795, .812, pq ), pe = smoothstep( .74, .795, pq ) * ( 1.0 - pk ); vec4 pC = texture2D( uPc, vMapUv * uMac.w );
      tC.rgb = mix( tC.rgb * ( 1.0 - pe * .28 ), pC.rgb * .74, pk );
      #ifdef USE_NORMALMAP
        tN = mix( tN, texture2D( uPn, vMapUv * uMac.w ), pk );
      #endif
    #endif
    tC.rgb *= 1.0 + MACRO * ( .30 * mA.r + .18 * mB.g - .24 );
    #ifdef RUST
      float ru = mA.a * .62 + mB.g * .16 + texture2D( uNoise, vMapUv * vec2( .9, .11 ) ).g * .30, rk = smoothstep( RUST, RUST + .05, ru ), rs = smoothstep( RUST - .10, RUST + .02, ru ) * .4; tC.rgb = mix( tC.rgb * ( 1.0 - rs * vec3( .25, .5, .7 ) ), vec3( .20, .085, .038 ) * ( .55 + .9 * mB.b ), rk );
    #endif
    #ifdef FINE
      tC.rgb *= .87 + .26 * texture2D( uNoise, vMapUv * uMac.z ).b;
    #endif
  #endif
  #ifdef SNOWY
    float sn = smoothstep( .5, .72, inverseTransformDirection( normalize( vNormal ), viewMatrix ).y * .8 + ( texture2D( uNoise, vMapUv * 1.7 ).g + texture2D( uNoise, vMapUv * .31 ).r ) * .22 );
    #ifdef ZONE
      sn *= smoothstep( 1.1, .88, length( ( vZo - uIce.xy ) / uIce.zw ) );
      #ifdef LEAF
        sn *= .30 + .55 * smoothstep( .35, .6, tC.g + texture2D( uNoise, vZo * .9 + vMapUv ).b * .5 );
      #endif
    #endif
    tC.rgb = mix( tC.rgb, vec3( .80, .85, .93 ) / max( vColor.rgb, vec3( .05 ) ), sn );
  #endif
  diffuseColor *= tC;
#endif`).replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
#ifdef USE_NORMALMAP
  roughnessFactor *= tN.b;
  #ifdef MACRO
    roughnessFactor = clamp( roughnessFactor + ( mB.r - .5 ) * .14, .04, 1.0 );
    #ifdef RUST
      roughnessFactor = mix( roughnessFactor, .95, rk );
    #endif
  #endif
#endif`).replace('#include <normal_fragment_maps>', `
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = vec3( tN.xy * 2.0 - 1.0, 0.0 ); mapN.z = sqrt( max( .06, 1.0 - dot( mapN.xy, mapN.xy ) ) ); mapN.xy *= normalScale; normal = normalize( tbn * mapN );
#endif`).replace('#include <lights_fragment_maps>', IBL).replace('#include <aomap_fragment>', `
  vec3 gi = texture2D( uLm, vLm ).rgb; gi = max( gi * gi * uLk + vBk.rgb, vec3( uFloor ) ); gi += uLift * exp( - gi / uLift );
#ifdef USE_NORMALMAP
  gi *= ( 1.0 + .62 * dot( inverseTransformDirection( normal, viewMatrix ), uDom ) ) / ( 1.0 + .62 * dot( inverseTransformDirection( nonPerturbedNormal, viewMatrix ), uDom ) );
#endif
#if defined( LEAF ) && NUM_DIR_LIGHTS > 0
  float lt = max( 0.0, dot( - geometryViewDir, directionalLights[ 0 ].direction ) ); reflectedLight.directDiffuse += material.diffuseColor * vec3( 1.1, 1.15, .5 ) * directionalLights[ 0 ].color * vBk.a * ( .05 + .16 * lt * lt * lt );
#endif
  reflectedLight.indirectDiffuse = material.diffuseColor * gi; reflectedLight.indirectSpecular *= min( 1.0, dot( gi, vec3( .3333 ) ) * uOpen );`);
    if (leaf) f = f.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
    if (sun) f = f.replace('#include <lights_fragment_begin>', 'float bSun = vBk.a * texture2D( uSunMap, vLm ).r;\n' + only('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= bSun;'));
    else f = f.replace('#include <lights_fragment_begin>', 'float bSun = min( 1.0, vBk.a * texture2D( uSunMap, vLm ).r * 5.0 );\n' + only('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= bSun;'));   // un point à l'ombre dans la lumière précalculée ne reçoit jamais le soleil : pas de fuite dans les angles
    sh.fragmentShader = D + (zone ? 'varying vec2 vZo; uniform vec4 uIce;\n' : '') + 'varying vec2 vLm; varying vec4 vBk; uniform sampler2D uLm, uNoise, uSunMap, uPc, uPn; uniform float uLk, uOpen, uFloor, uLift, uNear; uniform vec3 uDom; uniform vec4 uMac;\n' + f;
  };
  mat.customProgramCacheKey = () => 'land' + D;
  return mat;
}
