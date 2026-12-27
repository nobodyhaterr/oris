// Skins d'armes : quinze collections originales. Matières animées calculées par la carte graphique, pièces 3D ajoutées à chaque arme, particules.
import * as THREE from 'three';
import { lit } from './light.js';
import { noiseMap } from './textures.js';

const V3 = THREE.Vector3, P = Math.PI;
export const RARITY = [['Commun', '#9fb0b8'], ['Rare', '#4aa8ff'], ['Épique', '#b565ff'], ['Légendaire', '#ffb02e'], ['Mythique', '#ff4b6b']];
export const TIME = { value: 0 }, VIEW_H = { value: 800 };

// ---- outils communs aux matières ------------------------------------------
// p : point sur l'arme (mètres, -z vers le canon). sC couleur, sE lumière émise, sR rugosité, sM métal, sH relief (mètres). uPw : 1 au moment du tir, puis retombe.
const LIB = `uniform sampler2D uNz; uniform float uT, uPw; varying vec3 vSP, vSN, vSV; varying float vRk; vec3 sC, sE; float sR, sM, sH;
vec2 Q2( vec3 p ) { vec3 a = abs( vSN ); return a.x > a.y && a.x > a.z ? p.zy : a.y > a.z ? p.zx : p.xy; }
#ifdef CHEAP
  vec4 T3( vec3 p ) { return texture2D( uNz, Q2( p ) ); }
#else
  vec4 T3( vec3 p ) { vec3 w = vSN * vSN; w *= w; w /= w.x + w.y + w.z; return texture2D( uNz, p.zy ) * w.x + texture2D( uNz, p.zx ) * w.y + texture2D( uNz, p.xy ) * w.z; }
#endif
vec3 H3( vec3 p ) { p = fract( p * vec3( .1031, .1030, .0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.xxy + p.yxx ) * p.zyx ); }
// Trois bruits doux et sans raccord.
vec3 N3( vec3 p ) { vec3 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); vec2 e = vec2( .0, 1.0 ); return mix( mix( mix( H3( i ), H3( i + e.yxx ), f.x ), mix( H3( i + e.xyx ), H3( i + e.yyx ), f.x ), f.y ), mix( mix( H3( i + e.xxy ), H3( i + e.yxy ), f.x ), mix( H3( i + e.xyy ), H3( i + e.yyy ), f.x ), f.y ), f.z ); }
// Cellules : distance au centre, distance au bord, deux nombres propres à la cellule.
vec4 VO( vec3 p ) {
  #ifdef CHEAP
    p -= .5;
  #endif
  vec3 b = floor( p ), f = p - b, id = b; float d1 = 9.0, d2 = 9.0;
  #ifdef CHEAP
    for ( int i = 0; i < 2; i ++ ) for ( int j = 0; j < 2; j ++ ) for ( int k = 0; k < 2; k ++ ) {
  #else
    for ( int i = -1; i < 2; i ++ ) for ( int j = -1; j < 2; j ++ ) for ( int k = -1; k < 2; k ++ ) {
  #endif
    vec3 g = vec3( float( i ), float( j ), float( k ) ), o = g + H3( b + g ) * .9 - f; float d = dot( o, o ); if ( d < d1 ) { d2 = d1; d1 = d; id = b + g; } else if ( d < d2 ) d2 = d; }
  return vec4( sqrt( d1 ), sqrt( d2 ) - sqrt( d1 ), H3( id ).xy );
}
float FR() { return pow( 1.0 - abs( dot( normalize( vSN ), normalize( vSV ) ) ), 3.0 ); }
vec3 IRI( float k ) { return .5 + .5 * cos( 6.2832 * ( k + vec3( .0, .33, .67 ) ) ); }
`;

// ---- les collections -------------------------------------------------------
// trim : métal des pièces (rouge, vert, bleu, métal, rugosité). glow : lumière des filets. shot : traçante. r : rareté (0 à 4). Commun et Rare : boutique. Épique, Légendaire et Mythique : pass de combat.
export const SKINS = {
  pixel: { n: 'Pixel', r: 0, by: 'Camouflage numérique marine', trim: [.10, .13, .17, .8, .4], glow: [.3, .7, 1], glsl: `
    vec2 c = floor( Q2( p ) * 120.0 ); float a = N3( vec3( c * .15, 1.0 ) ).x * .7 + H3( vec3( c, 5.0 ) ).x * .3, b = N3( vec3( c * .22, 9.0 ) ).y; sC = a > .56 ? vec3( .020, .045, .095 ) : b > .56 ? vec3( .16, .24, .32 ) : a < .34 ? vec3( .42, .50, .56 ) : vec3( .055, .115, .19 ); sR = .55; sM = .1; sH = step( .5, H3( vec3( c, 2.0 ) ).y ) * .00012;` },
  marbre: { n: 'Marbre noir', r: 0, by: 'Pierre polie, veines claires', trim: [.62, .60, .56, 1, .24], glow: [1, .9, .7], glsl: `
    vec3 n = N3( p * 11.0 ); float v = abs( N3( p * 16.0 + n * 2.2 ).x - .5 ), w = abs( N3( p * 34.0 + n * 3.0 ).y - .5 ); sC = mix( vec3( .012, .012, .014 ), vec3( .05, .052, .058 ), n.z ); sC = mix( sC, vec3( .70, .68, .64 ), ( 1.0 - smoothstep( .0, .018 + .03 * n.y, v ) ) * .9 ); sC = mix( sC, vec3( .40, .38, .36 ), ( 1.0 - smoothstep( .0, .02, w ) ) * .4 * n.x ); sR = .1; sM = .0;` },
  bonbon: { n: 'Bonbon', r: 0, by: 'Rayures acidulées', trim: [.85, .80, .74, .6, .25], glow: [1, .45, .7], glsl: `
    vec2 q = Q2( p ); float k = ( q.x + q.y * .8 ) * 26.0, e = fwidth( k ), i = mod( floor( k ), 4.0 ), f = smoothstep( .0, e + .01, fract( k ) ); vec3 a = i < .5 ? vec3( .86, .13, .33 ) : i < 1.5 ? vec3( .82, .76, .66 ) : i < 2.5 ? vec3( .08, .56, .50 ) : vec3( .82, .76, .66 ); sC = a * ( .85 + .15 * f ); sR = .16; sM = .0;` },
  carbone: { n: 'Carbone', r: 1, by: 'Fibre tissée, filets orange', trim: [.035, .036, .04, .9, .34], glow: [1, .34, .05], glsl: `
    vec2 q = Q2( p ) * 190.0, c = floor( q ), f = fract( q ) - .5; float w = step( mod( c.x + c.y, 4.0 ), 1.5 ), l = w > .5 ? f.y : f.x, sh = 1.0 - l * l * 3.4, ff = clamp( 1.5 - length( fwidth( q ) ) * 1.6, 0.0, 1.0 ); vec3 v = normalize( vSV ); float an = w > .5 ? v.z : v.y;
    sC = vec3( .020, .021, .024 ) * mix( 1.5, .35 + 2.6 * sh * ( .35 + .9 * abs( sin( an * 5.0 + .6 ) ) ), ff ); sR = .3; sM = .45; sH = ( w * .5 + sh * .5 ) * .00012 * ff;
    float d = mod( p.z + p.y * .7 + .02, .34 ), s = step( abs( fract( d * 24.0 ) - .5 ), .2 ) * step( d, .125 ) * step( .0, d ); sC = mix( sC, vec3( .9, .2, .02 ), s ); sE = vec3( 1.0, .24, .02 ) * s * ( .22 + 1.2 * exp( - abs( fract( d * 8.0 - uT * .7 ) - .5 ) * 9.0 ) + uPw * 2.0 ); sR = mix( sR, .4, s );` },
  relief: { n: 'Relief', r: 1, by: 'Carte de montagne, lignes vivantes', trim: [.09, .11, .1, .85, .38], glow: [.68, 1, .22], glsl: `
    float h = N3( p * vec3( 13.0, 13.0, 8.0 ) + 3.0 ).x * .74 + N3( p * 31.0 ).y * .2 + N3( p * 74.0 ).z * .06, k = h * 15.0, e = fwidth( k ) + .001, d = .5 - abs( fract( k ) - .5 ), ln = 1.0 - smoothstep( e * .5, e * 1.5 + .03, d ), big = step( mod( floor( k + .5 ), 4.0 ), .5 ), u = clamp( floor( k ) / 15.0, 0.0, 1.0 );
    sC = mix( vec3( .010, .034, .040 ), vec3( .055, .085, .045 ), smoothstep( .25, .50, u ) ); sC = mix( sC, vec3( .30, .27, .19 ), smoothstep( .50, .72, u ) ); sC *= .8 + .4 * fract( u * 7.5 ); sC = mix( sC, vec3( .16, .22, .10 ), ln * .5 ); float w = exp( - abs( fract( h * 1.1 - uT * .10 ) - .5 ) * 24.0 );
    sE = vec3( .34, .95, .06 ) * ln * ( big * .22 + w * 1.7 + uPw * 1.6 ); sR = .5; sM = .1; sH = floor( k ) * .00022;` },
  damas: { n: 'Damas', r: 1, by: 'Acier feuilleté, bleui à la flamme', trim: [.62, .42, .18, 1, .26], glow: [1, .62, .2], glsl: `
    vec3 n = N3( p * vec3( 15.0, 15.0, 9.0 ) ); float k = ( p.y * 128.0 + p.x * 80.0 + p.z * 12.0 + n.x * 9.0 + N3( p * 41.0 ).y * 1.8 ), e = fwidth( k ), b = smoothstep( .5 - .12 - e, .5 + .12 + e, abs( fract( k ) - .5 ) * 2.0 ); vec3 ht = IRI( n.y * .9 + p.z * 1.2 + .52 );
    sC = mix( vec3( .15, .16, .20 ), vec3( .58, .60, .65 ), b ) * mix( vec3( 1.0 ), ht * 1.7, .30 ); sM = 1.0; sR = mix( .46, .2, b ); sH = b * .00016; sE = mix( vec3( .2, .4, 1.0 ), vec3( 1.0, .45, .1 ), n.y ) * b * ( exp( - abs( fract( p.z * 1.3 + uT * .2 ) - .5 ) * 34.0 ) * .35 + uPw * .35 );` },
  kintsugi: { n: 'Kintsugi', r: 2, by: 'Porcelaine brisée, réparée à l’or', trim: [1, .60, .2, 1, .22], glow: [1, .66, .22], glsl: `
    vec4 V = VO( p * 23.0 + ( N3( p * 34.0 ) - .5 ) * 1.1 ); float ln = 1.0 - smoothstep( .028, .072, V.y ); vec2 q = Q2( p ) * 46.0; float dd = 1.0, r0 = floor( q.y * 2.0 );
    for ( int i = 0; i < 3; i ++ ) { float r = r0 - float( i ), o = mod( r, 2.0 ) * .5; vec2 c = vec2( floor( q.x - o + .5 ) + o, r * .5 ); float d = length( q - c ); if ( d < .54 ) { dd = d; break; } }
    float rg = abs( fract( dd * 4.6 + .25 ) - .5 ) * 2.0, e = fwidth( dd * 4.6 ) * 2.0, ink = step( .52, V.z ) * smoothstep( .5 - e, .5 + e, rg ); sC = mix( vec3( .60, .59, .56 ) * ( .92 + .14 * T3( p * 4.0 ).r ), vec3( .010, .040, .26 ), ink * .94 ); sR = .13; sM = 0.0; sH = ln * .0007;
    sC = mix( sC, vec3( 1.0, .56, .17 ), ln ); sM = ln; sR = mix( sR, .22, ln ); float w = pow( .5 + .5 * sin( p.z * 8.0 + uT * 1.5 ), 12.0 ); sE = vec3( 1.0, .42, .06 ) * ln * ( .06 + 1.2 * w + 3.0 * uPw );` },
  givre: { n: 'Givre', r: 2, by: 'Glace vive et cristaux', trim: [.58, .72, .84, 1, .16], glow: [.28, .8, 1], glsl: `
    vec3 v = normalize( vSV ); float fr = FR(); vec4 A = VO( ( p - v * .012 ) * 34.0 ), B = VO( ( p - v * .03 ) * 19.0 + 5.0 ); float cr = ( 1.0 - smoothstep( .0, .055, A.y ) ) * .55 + ( 1.0 - smoothstep( .0, .05, B.y ) ) * .55;
    float fg = smoothstep( .47, .74, T3( p * 5.0 ).r * .62 + T3( p * 27.0 ).b * .26 + max( 0.0, vSN.y ) * .3 ); sC = mix( vec3( .012, .075, .17 ), vec3( .10, .36, .60 ), B.z * .7 + fr * .4 ) + cr * vec3( .16, .32, .42 ); sC = mix( sC, vec3( .80, .89, .97 ), fg ); sR = mix( .05, .62, fg ); sM = 0.0; sH = fg * .0004;
    float au = pow( .5 + .5 * sin( p.z * 9.0 - uT * .8 + T3( p * 1.6 ).g * 7.0 ), 4.0 ); sE = ( vec3( .015, .13, .30 ) * ( .3 + B.w ) + cr * vec3( .10, .52, .95 ) * ( .32 + 2.4 * uPw ) + mix( vec3( .05, .8, .55 ), vec3( .35, .25, 1.0 ), B.z ) * au * .34 ) * ( 1.0 - fg ) + vec3( .1, .4, .7 ) * fr * .25;` },
  arcade: { n: 'Arcade', r: 2, by: 'Grille néon et pixels', trim: [.05, .03, .10, .95, .2], glow: [1, .08, .78], glsl: `
    vec2 q = Q2( p ), g = abs( fract( vec2( q.x * 40.0 + uT * .9, q.y * 40.0 + .2 ) ) - .5 ), e = fwidth( q * 40.0 ); float ln = max( smoothstep( .5 - .022 - e.x, .5 - e.x * .3, g.x ), smoothstep( .5 - .022 - e.y, .5 - e.y * .3, g.y ) ) * clamp( 1.3 - max( e.x, e.y ) * 1.6, .0, 1.0 ), gl = max( smoothstep( .25, .5, g.x ), smoothstep( .25, .5, g.y ) ); vec3 hu = mix( vec3( .01, .60, 1.0 ), vec3( 1.0, .015, .52 ), .5 + .5 * sin( q.x * 8.0 - uT * .9 ) );
    vec2 c = floor( q * 160.0 ); float px = step( .965, H3( vec3( c, floor( uT * 5.0 ) ) ).x ) * step( .5, H3( vec3( floor( q * 40.0 ), 3.0 ) ).y ), sw = exp( - abs( fract( q.x * 1.3 - uT * .33 ) - .5 ) * 34.0 ); sC = vec3( .010, .006, .030 ); sR = .2; sM = .65; sE = hu * ( ln * ( 1.0 + sw * 5.0 + uPw * 4.0 ) + gl * gl * ( .05 + sw * .5 + uPw * .3 ) + px * 1.3 );` },
  magma: { n: 'Magma', r: 3, by: 'Basalte fendu, lave en mouvement', trim: [.075, .05, .042, .9, .46], glow: [1, .32, .03], glsl: `
    vec3 w = N3( p * 30.0 ) - .5; vec4 V = VO( p * 21.0 + w * 1.3 ); float n = T3( p * 5.0 ).r, fl = N3( p * 12.0 + vec3( .0, uT * .10, uT * .22 ) ).y, ln = 1.0 - smoothstep( .0, .10 + .20 * fl, V.y ), co = 1.0 - smoothstep( .015, .055 + .05 * fl, V.y ), ht = .30 + 1.0 * fl + .25 * sin( uT * 1.7 + V.z * 6.28 ) + uPw * 1.9;
    sC = mix( vec3( .010, .009, .009 ), vec3( .070, .056, .050 ), n * n * 1.7 ) * ( 1.0 - ln * .7 ); sR = .92 - .35 * n; sM = .0; sE = ( vec3( 1.0, .060, .002 ) * ln * ln * 1.1 + vec3( 1.0, .24, .015 ) * co * 2.9 ) * ht; sH = smoothstep( .0, .24, V.y ) * .0015 + n * .0006;` },
  foudre: { n: 'Foudre', r: 3, by: 'Acier d’orage traversé d’arcs', trim: [.20, .23, .40, 1, .18], glow: [.42, .55, 1], glsl: `
    float br = texture2D( uNz, Q2( p ) * vec2( .9, 46.0 ) ).b, fr = FR(); sC = mix( vec3( .022, .034, .10 ), vec3( .085, .11, .26 ), br ) + vec3( .10, .12, .4 ) * fr; sM = .96; sR = .2 + .22 * br; sH = br * .00004; sE = vec3( .0 );
    for ( int i = 0; i < 2; i ++ ) { float fi = float( i ), tk = floor( uT * ( 9.0 + fi * 4.0 ) + fi * .5 ); vec3 o = H3( vec3( tk, 1.7 + fi, 2.3 ) ); float a = abs( T3( p * ( 1.9 + fi * 1.3 ) + o * 3.0 ).r - .5 + ( T3( p * 9.0 + o ).g - .5 ) * .10 ), gt = smoothstep( .50, .62, T3( p * .9 + o.yzx * 5.0 ).g + uPw * .3 ), fk = .45 + .55 * o.z; sE += ( vec3( .55, .68, 1.0 ) * ( 1.0 - smoothstep( .0, .010, a ) ) * 7.0 + vec3( .16, .22, 1.0 ) * ( 1.0 - smoothstep( .0, .075, a ) ) * .8 ) * gt * fk; } sE += vec3( .12, .2, 1.0 ) * pow( br, 6.0 ) * ( .5 + 5.0 * uPw );` },
  abysse: { n: 'Abysse', r: 3, by: 'Peau des grands fonds, lueurs vivantes', trim: [.03, .26, .29, 1, .18], glow: [.02, .92, .95], glsl: `
    float fr = FR(); vec3 m = N3( p * 17.0 + 4.0 ); vec2 q = Q2( p ) * 74.0, a = vec2( q.x, q.y * 1.1547 ); float od = mod( floor( a.y ), 2.0 ) * .5; vec2 h0 = vec2( floor( a.x - od ) + .5 + od, floor( a.y ) + .5 ), dv = ( a - h0 ) * vec2( 1.0, .866 ); float id = H3( vec3( h0, 2.0 ) ).x, sz = smoothstep( .40, .72, m.x ) * ( .55 + .45 * id ), dt = smoothstep( .40 * sz + .04, .22 * sz, length( dv ) ) * step( .02, sz );
    float wv = pow( .5 + .5 * sin( p.z * 17.0 + uT * 2.0 + m.y * 4.0 ), 3.0 ), c1 = N3( p * 15.0 + vec3( .0, uT * .24, uT * .16 ) ).x, c2 = N3( p * 19.0 - vec3( uT * .2, .0, uT * .24 ) ).y, ca = pow( clamp( 1.0 - abs( c1 - c2 ) * 2.4, .0, 1.0 ), 9.0 );
    sC = mix( vec3( .002, .009, .022 ), vec3( .0, .060, .085 ), m.z ) + IRI( fr * .9 + .45 ) * fr * .34; sR = .10 + .14 * m.y; sM = .25; sH = ( 1.0 - length( dv ) ) * .0005; sE = mix( vec3( .0, .50, .62 ), vec3( .42, .02, .85 ), smoothstep( .45, .7, m.y ) ) * dt * ( .16 + wv * 2.2 + uPw * 3.2 ) + vec3( .0, .30, .42 ) * ca * ( .35 + wv * .5 );` },
  nebuleuse: { n: 'Nébuleuse', r: 4, by: 'Un ciel profond enfermé dans l’arme', trim: [1, .56, .36, 1, .18], glow: [.66, .34, 1], glsl: `
    vec3 v = normalize( vSV ); float fr = FR(), n1 = T3( ( p - v * .03 ) * 1.7 + vec3( .0, uT * .006, uT * .009 ) ).r, n2 = T3( ( p - v * .075 ) * 3.6 - vec3( uT * .008, .0, uT * .004 ) + n1 * .5 ).g, d = smoothstep( .36, .82, n1 * .62 + n2 * .46 ); vec3 ne = mix( vec3( .09, .02, .46 ), vec3( .95, .09, .50 ), smoothstep( .42, .66, n2 ) ); ne = mix( ne, vec3( .04, .50, 1.0 ), smoothstep( .54, .74, n1 ) ); ne = mix( ne, vec3( 1.0, .55, .22 ), smoothstep( .66, .82, n2 * .6 + n1 * .45 ) );
    sC = vec3( .004, .003, .010 ); sR = .07; sM = .0; sE = ne * d * d * 1.15; for ( int i = 0; i < 3; i ++ ) { float fi = float( i ); vec3 q = ( p - v * ( .008 + .034 * fi ) ) * ( 52.0 + 34.0 * fi ), c = floor( q ), h = H3( c + fi * 7.0 ), o = fract( q ) - .22 - .56 * h; float s = smoothstep( .115, .0, length( o ) ) * step( .60, h.z ) * ( .35 + .65 * sin( uT * ( 1.5 + 5.0 * h.x ) + h.y * 40.0 ) ); sE += mix( vec3( 1.0, .72, .5 ), vec3( .55, .75, 1.0 ), h.y ) * max( .0, s ) * 6.0; }
    sE += vec3( .26, .12, 1.0 ) * fr * .8; sE *= 1.0 + uPw * 1.6;` },
  dragon: { n: 'Dragon céleste', r: 4, by: 'Écailles laquées, gueule vivante', trim: [1, .56, .15, 1, .24], glow: [1, .42, .05], glsl: `
    vec2 q = Q2( p ) * vec2( 58.0, 66.0 ); float dd = 1.0, id = .0, r0 = ceil( q.x ); for ( int i = 0; i < 3; i ++ ) { float r = r0 + 1.0 - float( i ), o = mod( r, 2.0 ) * .5; vec2 c = vec2( r - .45, floor( q.y - o + .5 ) + o ), f = q - c; f.x *= f.x < .0 ? .82 : 1.25; float d = length( f ) + max( .0, - f.x ) * abs( f.y ) * .5; if ( d < .72 ) { dd = d / .72; id = H3( vec3( c, 4.0 ) ).x; break; } }
    float rim = smoothstep( .74, .92, dd ), n = T3( p * 3.0 ).r, br = pow( .5 + .5 * sin( p.z * 6.5 - uT * 1.5 + n * 2.0 ), 8.0 ); sC = mix( vec3( .19, .006, .010 ), vec3( .56, .022, .014 ), id * .6 + ( 1.0 - dd ) * .6 ); sR = .17; sM = .35; sC = mix( sC, vec3( 1.0, .52, .13 ), rim ); sM = mix( sM, 1.0, rim ); sR = mix( sR, .24, rim ); sH = ( 1.0 - dd ) * .0011;
    sE = vec3( 1.0, .22, .015 ) * ( rim * ( .07 + 2.6 * br + 4.2 * uPw ) + ( 1.0 - dd ) * br * .35 ) + vec3( .5, .02, .01 ) * FR() * .3;` },
  seraphin: { n: 'Séraphin', r: 4, by: 'Nacre, or et ailes de lumière', trim: [1, .69, .30, 1, .18], glow: [1, .82, .46], glsl: `
    float fr = FR(); vec3 n = N3( p * 15.0 ); vec2 q = Q2( p ) * 92.0; float b = sin( q.x + 1.8 * sin( q.y * .5 + 1.0 ) ) * sin( q.y + 1.8 * sin( q.x * .5 ) ), e = fwidth( b ), a = cos( q.x * .5 ) * cos( q.y * .5 ), e2 = fwidth( a ), mk = smoothstep( .40, .52, n.x ), ln = max( 1.0 - smoothstep( .035, .035 + e * 1.4, abs( b - .30 ) ), 1.0 - smoothstep( .03, .03 + e2 * 1.4, abs( a ) ) ) * mk, bd = 1.0 - smoothstep( .012, .02, abs( n.x - .40 ) );
    ln = max( ln, bd ); float ve = 1.0 - smoothstep( .0, .05, abs( N3( p * 26.0 + n ).y - .5 ) ); sC = vec3( .62, .60, .575 ) * ( 1.0 - ve * .16 ) * mix( vec3( 1.0 ), IRI( fr * .8 + p.z * .9 + n.z * .7 ) * .5 + .75, .42 ); sC = mix( sC, sC * vec3( .72, .80, 1.0 ) * .8, mk * .6 ); sR = .12; sM = .04; sC = mix( sC, vec3( 1.0, .60, .20 ), ln ); sM = mix( sM, 1.0, ln ); sR = mix( sR, .2, ln ); sH = ln * .0004;
    float w = pow( .5 + .5 * sin( p.z * 6.0 - uT * 1.2 ), 10.0 ); sE = vec3( 1.0, .48, .10 ) * ln * ( .05 + 1.5 * w + 3.0 * uPw ) + mix( vec3( .45, .55, 1.0 ), vec3( 1.0, .55, .75 ), n.y ) * fr * .30 + vec3( 1.0, .85, .6 ) * uPw * .12;` },
};
export const FAMILIES = Object.keys(SKINS);
FAMILIES.forEach((k, i) => { SKINS[k].id = k; SKINS[k].i = i; SKINS[k].col = '#' + new THREE.Color().setRGB(...SKINS[k].glow.map(v => Math.min(1, v * .9 + .1)), THREE.SRGBColorSpace).getHexString(); });

const v3 = a => `vec3( ${a.slice(0, 3).map(v => v.toFixed(4)).join(', ')} )`;
// rôle : 1 corps, 2 métal, 3 sombre, 4 lumière. Porté par la matière (arme en main) ou par chaque sommet (arme des autres joueurs).
const ROLE = { main: 1, tan: 1, poly: 1, mag: 1, wood: 1, k1: 1, steel: 2, brass: 2, bright: 2, k2: 2, dark: 3, rubber: 3, cloth: 3, k3: 3, red: 4, green: 4, orange: 4, yellow: 4, blue: 4, white: 4, lueur: 4, k4: 4 };
export const roleOf = m => ROLE[m] || 2;

export function skinMat(id, role, probe, cheap, pulse) {
  const K = SKINS[id], m = cheap ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 }), U = { uNz: { value: noiseMap() }, uT: TIME, uPw: pulse || { value: 0 }, uRo: { value: role } }; if (probe) lit(m, { uProbe: probe, cheap }); const base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, R) => {
    base?.call(m, sh, R); Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute float rk; uniform float uRo; varying vec3 vSP, vSN, vSV; varying float vRk;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSP = position; vSN = normal; vRk = rk + uRo; vSV = transpose( mat3( modelMatrix ) ) * ( cameraPosition - ( modelMatrix * vec4( position, 1.0 ) ).xyz );');
    let f = (cheap ? '#define CHEAP\n' : '') + LIB + `void skin( vec3 p ) { sH = .0; sE = vec3( .0 );
      if ( vRk < 1.5 ) { ${K.glsl} }
      else if ( vRk < 2.5 ) { float g = T3( p * 9.0 ).g; sC = ${v3(K.trim)} * ( .82 + .3 * g ); sM = ${K.trim[3].toFixed(2)}; sR = clamp( ${K.trim[4].toFixed(2)} + ( g - .5 ) * .16, .05, 1.0 ); sE = ${v3(K.glow)} * uPw * .10; }
      else if ( vRk < 3.5 ) { sC = vec3( .013, .013, .015 ); sM = .2; sR = .6; }
      else { sC = vec3( .0 ); sM = .0; sR = .5; sE = ${v3(K.glow)} * ( 1.9 + .55 * sin( uT * 2.6 + p.z * 14.0 ) + uPw * 5.0 ); } }
` + sh.fragmentShader.replace('#include <map_fragment>', 'skin( vSP ); diffuseColor.rgb = sC;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = sR;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = sM;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sE;');
    if (!cheap) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 gX = dFdx( - vViewPosition ), gY = dFdy( - vViewPosition ), g4 = cross( gY, normal ), g5 = cross( normal, gX ); float gD = dot( gX, g4 ) * faceDirection, gK = clamp( 1.5 - length( fwidth( vSP ) ) * 900.0, .0, 1.0 ); normal = normalize( abs( gD ) * normal - sign( gD ) * gK * ( dFdx( sH ) * g4 + dFdy( sH ) * g5 ) ); }`);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `skin2${id}${!!cheap}${!!probe}`; m.pulse = U.uPw; return m;
}
// Matières de l'arme tenue en main (ou montrée dans le menu), rangées sous les mêmes noms que les matières ordinaires.
export function skinMaterials(id, probe, plain, pulse, cheap) { const by = [1, 2, 3, 4].map(r => skinMat(id, r, probe, cheap, pulse)), out = { lens: plain.lens, clear: plain.clear, pulse }; for (const [k, r] of Object.entries(ROLE)) out[k] = by[r - 1]; out.all = by; return out; }

// ---- pièces ajoutées à l'arme ------------------------------------------------
// Corne, tentacule, moustache… : tube effilé le long d'une courbe. pts : [x, y, f] ; f vers le canon.
function limb(pts, r0, r1, seg = 14, rad = 7, sq = 1) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new V3(p[0], p[1], -p[2]))), F = c.computeFrenetFrames(seg), pos = [], nor = [], uv = [], ix = [], q = new V3(), n = new V3();
  for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, q); const t = i / seg, r = r0 + (r1 - r0) * t; for (let j = 0; j <= rad; j++) { const a = j / rad * P * 2; n.copy(F.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(F.binormals[i], Math.sin(a) * sq).normalize(); pos.push(q.x + (F.normals[i].x * Math.cos(a) + F.binormals[i].x * Math.sin(a) * sq) * r, q.y + (F.normals[i].y * Math.cos(a) + F.binormals[i].y * Math.sin(a) * sq) * r, q.z + (F.normals[i].z * Math.cos(a) + F.binormals[i].z * Math.sin(a) * sq) * r); nor.push(n.x, n.y, n.z); uv.push(t, j / rad); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}
const flatN = g => { const o = g.index ? g.toNonIndexed() : g; o.computeVertexNormals(); return o; };
const aim = (g, x, y, f, dx, dy, df) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3(dx, dy, -df).normalize())).translate(x, y, -f);
const rng = s => () => { s = Math.imul(s ^ s >>> 15, 2246822519); s = Math.imul(s ^ s >>> 13, 3266489917); return ((s ^= s >>> 16) >>> 0) / 4294967296; };
const torus = (R, r, n = 28, m = 7) => new THREE.TorusGeometry(R, r, m, n);
// Plaque plate découpée selon un contour [a, b], posée dans le plan (f, y) ; épaisseur e.
const plate = (pts, e) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), { depth: e, bevelEnabled: true, bevelSize: e * .4, bevelOffset: -e * .4, bevelThickness: e * .3, bevelSegments: 1, curveSegments: 8 }); g.translate(0, 0, -e / 2); return g; };

// Silhouette de l'arme : haut, bas et demi-largeur tous les centimètres, pour poser les pièces au plus juste.
export function outline(parts) {
  const B = new Map(); for (const k of ['body', 'bolt']) for (const l of Object.values(parts[k] || {})) for (const g of l) { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) for (let e = 0; e < 3; e++) { const a = i + e, b = i + (e + 1) % 3, fa = -p.getZ(a), fb = -p.getZ(b), n = Math.max(1, Math.ceil(Math.abs(fb - fa) / .008)); for (let s = 0; s <= n; s++) { const t = s / n, key = Math.round((fa + (fb - fa) * t) * 100), y = p.getY(a) + (p.getY(b) - p.getY(a)) * t, x = Math.abs(p.getX(a) + (p.getX(b) - p.getX(a)) * t), q = B.get(key); if (!q) B.set(key, { t: y, b: y, w: x }); else { q.t = Math.max(q.t, y); q.b = Math.min(q.b, y); q.w = Math.max(q.w, x); } } } }
  return f => { const k = Math.round(f * 100); for (let d = 0; d < 40; d++) for (const s of [k - d, k + d]) if (B.has(s)) return B.get(s); return { t: .06, b: 0, w: .02 }; };
}

// Grappe de cristaux ou de pointes.
function cluster(g, mat, at, dir, n, size, seed, sides = 6, tip = .4) {
  const r = rng(seed); for (let i = 0; i < n; i++) { const L = size * (i ? .35 + r() * .55 : 1), w = L * (.13 + r() * .06), s = i ? .75 : .12, d = [dir[0] + (r() - .5) * s * 2, dir[1] + (r() - .5) * s * 2, dir[2] + (r() - .5) * s * 2], o = [(r() - .5) * size * .4, (r() - .5) * size * .12, (r() - .5) * size * .6]; if (g.lod > 1 && i > 2) break;
    const a = new THREE.CylinderGeometry(0, w, L * tip, sides).translate(0, L * (1 - tip / 2), 0), b = new THREE.CylinderGeometry(w, w * .62, L * (1 - tip), sides).translate(0, L * (1 - tip) / 2, 0); for (const q of [a, b]) g.add(mat, flatN(aim(q, at[0] + o[0], at[1] + o[1], at[2] + o[2], ...d))); }
}

// Chaque fonction reçoit l'arme en construction, ses repères et sa silhouette, et rend la liste des pièces mobiles :
// { part, at: [x, y, f], move(o, t, k) } ; k = { kick, ads, sway, eq } ; kick vaut 1 au tir.
const PARTS = {
  carbone(g, I) { if (!I.knife && !I.bow) { g.ring('k4', I.muzzle[0] - .012, I.muzzle[1], (I.fat ? .029 : I.pistol ? .0085 : .0145), .0014); g.ring('k4', I.muzzle[0] - .022, I.muzzle[1], (I.fat ? .029 : I.pistol ? .0085 : .0145), .0014); } },
  kintsugi(g, I, at) {
    const [L, y] = I.muzzle, out = []; if (!I.knife && !I.bow && !I.pistol) for (const f of [L - .03, L - .07, L - .085]) g.ring('k2', f, y, I.fat ? .03 : .0155, .0024);
    // breloque : chaîne, pièce ajourée et pompon
    const o = I.knife ? [0, -.012, -.055] : I.bow ? [.018, -.095, I.mount[0]] : I.pistol ? [-.014, -.07, -.04] : [-at(-.02).w - .003, .02, -.03]; g.part = 'charm'; for (let i = 0; i < 4; i++) { const r = torus(.0034, .0008, 10, 4); if (i % 2) r.rotateY(P / 2); g.add('k2', r.translate(0, -.004 - i * .0058, 0)); }
    const c = torus(.0095, .0022, 22, 6).translate(0, -.036, 0); g.add('k2', c); for (let i = 0; i < 4; i++) g.add('k2', torus(.0042, .0011, 12, 4).translate(Math.cos(i * P / 2) * .0042, -.036 + Math.sin(i * P / 2) * .0042, 0)); g.add('k4', new THREE.SphereGeometry(.0024, 8, 6).translate(0, -.036, 0)); g.add('k2', new THREE.CylinderGeometry(.003, .0042, .007, 8).translate(0, -.05, 0)); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; g.add('k1', limb([[Math.cos(a) * .0022, -.052, Math.sin(a) * .0022], [Math.cos(a) * .0044, -.066, Math.sin(a) * .0044], [Math.cos(a) * .0038, -.082, Math.sin(a) * .0038]], .0013, .0007, 4, 4)); }
    out.push({ part: 'charm', at: o, move(q, t, k) { q.rotation.set(Math.sin(t * 2.1) * .10 + k.kick * .9 + k.sway[1] * 5, 0, Math.sin(t * 1.7) * .08 - k.sway[0] * 9); } }); return out;
  },
  givre(g, I, at) {
    const [L, y] = I.muzzle, s = I.pistol ? .5 : 1; if (I.knife) { cluster(g, 'k1', [0, .012, .06], [0, 1, .5], 5, .035, 3); cluster(g, 'k1', [0, -.012, -.055], [0, -.7, -1], 4, .03, 5); return; } if (I.bow) { for (const d of [-1, 1]) for (const q of [.2, .42]) cluster(g, 'k1', [0, d * q, I.mount[0] + .02 - q * q * .5], [0, d * .5, 1], 4, .06, 7 + q * 9 + d); return; }
    const u = at(L * .62), r = at(-I.stock * .7); cluster(g, 'k1', [0, u.b + .004, L * .62], [0, -1, .75], 7, .075 * s, 11); for (const d of [-1, 1]) { const v = at(L * .42); cluster(g, 'k1', [d * (v.w - .003), (v.t + v.b) / 2 + .01, L * .42], [d, .15, .9], 5, .05 * s, 21 + d); const w = at(L * .1); cluster(g, 'k1', [d * (w.w - .002), w.t - .02, L * .12], [d, .3, -.7], 4, .034 * s, 31 + d); } if (!I.pistol) { cluster(g, 'k1', [0, r.t - .004, -I.stock * .72], [0, 1, -.8], 7, .07, 41); cluster(g, 'k1', [0, r.b + .004, -I.stock * .85], [0, -1, -.4], 5, .045, 51); } g.ring('k4', L - .006, y, I.pistol ? .009 : .0155, .0012);
  },
  arcade(g, I, at) {
    const [L, y] = I.muzzle; if (!I.knife && !I.bow) for (const s of [-1, 1]) for (let f = -I.stock * .55; f < L * .72; f += .02) { const a = at(f), h = Math.min(.05, (a.t + a.b) / 2 + .006); if (a.t - a.b > .02) g.box('k4', f + .01, h, s * (a.w + .0008), .0195, .0026, .0022); }
    if (I.knife) for (const s of [-1, 1]) g.box('k4', .13, .002, s * .0032, .12, .002, .0012); g.part = 'cubes'; const R = I.pistol || I.knife ? .032 : .052; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, z = (i * 5 % 9 / 9 - .5) * .09, k = [.0075, .0045, .006][i % 3]; g.add(i % 2 ? 'k4' : 'k2', new THREE.BoxGeometry(k, k, k).translate(Math.cos(a) * R, Math.sin(a) * R, z)); }
    return [{ part: 'cubes', at: [0, y, I.knife ? .02 : L * (I.pistol ? 1.1 : .86)], move(q, t, k) { q.rotation.z = Math.floor(t * 8) / 8 * 1.6; q.scale.setScalar((1 + k.kick * .8 + (1 - k.eq) * 2) * (1 - k.ads * .45)); } }];
  },
  magma(g, I, at) {
    const [L, y] = I.muzzle, s = I.pistol ? .5 : 1, spike = (x, yy, f, d, h, i) => g.add('k1', limb([[x, yy, f], [x + d[0] * h * .5, yy + d[1] * h * .5, f + d[2] * h * .35], [x + d[0] * h * .85, yy + d[1] * h * .85, f + d[2] * h]], h * .2, h * .01, g.lod ? 3 : 6, 5)); if (I.knife) { for (let i = 0; i < 4; i++) spike(0, .012, .055 - i * .028, [0, 1, -.8], .03 - i * .004); return; } if (I.bow) { for (const d of [-1, 1]) for (let i = 0; i < 5; i++) spike(0, d * (.14 + i * .09), I.mount[0] + .025 - i * i * .008, [0, d * .4, 1], .05 - i * .005); return; }
    for (let i = 0; i < 5; i++) { const f = L * (.5 + i * .09), a = at(f); spike(0, a.b + .004, f, [0, -1, .9], (.05 - i * .005) * s); } for (const d of [-1, 1]) for (let i = 0; i < 4; i++) { const f = L * (.24 + i * .13), a = at(f); spike(d * (a.w - .003), a.t - .018, f, [d, .35, .8], (.036 - i * .003) * s); } if (!I.pistol) for (let i = 0; i < 5; i++) { const f = -I.stock * (.35 + i * .14), a = at(f); spike(0, a.t - .004, f, [0, 1, -.9], .036 + i * .006); } for (let i = 0; i < 3; i++) g.ring('k4', L - .02 - i * .02, y, I.pistol ? .009 : I.fat ? .029 : .0135, .0018);
    g.part = 'rocks'; const r = rng(9); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28, k = (.006 + r() * .006) * s; const q = new THREE.DodecahedronGeometry(k, 0).scale(1, .7 + r() * .6, 1); g.add(i % 3 ? 'k1' : 'k4', flatN(q).translate(Math.cos(a) * .04 * s, Math.sin(a) * .04 * s, (r() - .5) * .05)); }
    return [{ part: 'rocks', at: [0, y, L - .015], move(q, t, k) { q.rotation.z = t * .7; q.scale.setScalar((1 + Math.sin(t * 1.9) * .08 - k.kick * .55) * (1 - k.ads * .35)); } }];
  },
  foudre(g, I, at) {
    const [L, y] = I.muzzle, s = I.pistol ? .55 : I.fat ? 1.35 : 1, out = []; if (I.knife) { g.ring('k4', .06, 0, .017, .0014); g.ring('k2', .066, 0, .021, .002); g.ring('k4', .072, 0, .017, .0014); return; } if (I.bow) { for (const d of [-1, 1]) { const q = torus(.024, .0022).rotateX(P / 2).translate(0, d * .3, -(I.mount[0] - .02)); g.add('k2', q); g.add('k4', torus(.018, .0014).rotateX(P / 2).translate(0, d * .3, -(I.mount[0] - .02))); } return; }
    for (const d of [-1, 1]) g.add('k2', limb([[d * .011 * s, y + .004, L - .045], [d * .024 * s, y + .010, L - .01], [d * .020 * s, y + .006, L + .035 * s], [d * .009 * s, y + .002, L + .05 * s]], .0044 * s, .0012, 10, 6)); if (!I.pistol) for (let i = 0; i < 5; i++) { const f = L * (.3 + i * .085), a = at(f); for (const d of [-1, 1]) g.box('k4', f, (a.t + a.b) / 2, d * (a.w + .001), .004, (a.t - a.b) * .55, .002); }
    for (let i = 0; i < 3; i++) { const n = 'coil' + i; g.part = n; g.add('k2', torus(.027 * s, .0026 * s, 30, 6)); for (let j = 0; j < 3; j++) g.add('k4', new THREE.SphereGeometry(.0038 * s, 8, 6).translate(Math.cos(j * 2.094) * .027 * s, Math.sin(j * 2.094) * .027 * s, 0)); out.push({ part: n, at: [0, y, L - .03 - i * .026 * s], move(q, t, k) { q.rotation.z = t * (2.2 + i * 1.1) * (i % 2 ? -1 : 1) + k.kick * 2; q.scale.setScalar(1 + k.kick * (.35 - i * .08)); } }); }
    return out;
  },
  abysse(g, I, at) {
    const [L, y] = I.muzzle, out = [], fin = (s, h) => plate([[0, 0], [.012, .006], [.028, h * .7], [.020, h], [-.006, h * .82], [-.030, h * .95], [-.034, h * .45], [-.022, .002]], .0016).rotateY(P / 2); if (I.knife) { for (let i = 0; i < 2; i++) g.add('k1', limb(Array.from({ length: 12 }, (_, j) => { const t = j / 11, a = t * 11 + i * P; return [Math.cos(a) * .0135, Math.sin(a) * .0145, -.055 + t * .10]; }), .0038, .0016, 30, 6)); return; }
    const f0 = I.bow ? 0 : I.pistol ? 0 : L * .34, f1 = I.pistol ? 0 : L * .97, n = g.lod ? 18 : 58; if (!I.pistol && !I.bow) for (let i = 0; i < 2; i++) { const pts = Array.from({ length: 22 }, (_, j) => { const t = j / 21, f = f0 + (f1 - f0) * t, a = at(f), w = Math.max(.012, a.w) + .0035, h = Math.max(.012, (a.t - a.b) / 2) + .0035, an = t * 10.5 + i * P; return [Math.cos(an) * w, (a.t + a.b) / 2 + Math.sin(an) * h, f]; }); g.add('k1', limb(pts, .0062, .0016, n, g.lod ? 4 : 7)); if (!g.lod) for (let j = 1; j < 20; j++) { const p = pts[j], a = at(p[2]); g.add('k4', new THREE.SphereGeometry(.0021 * (1.1 - j / 26), 6, 5).translate(p[0] * 1.32, p[1] + (p[1] - (a.t + a.b) / 2) * .22, -p[2])); } }
    if (I.bow) for (const d of [-1, 1]) g.add('k1', limb(Array.from({ length: 14 }, (_, j) => { const t = j / 13; return [Math.cos(t * 9) * .02, d * (.1 + t * .42), I.mount[0] + .02 - t * t * .12 + Math.sin(t * 9) * .016]; }), .006, .0015, 40, 6));
    const F = I.pistol ? .02 : I.bow ? I.mount[0] : -.0, a = at(F); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const p = `fin${s}${i}`; g.part = p; const h = (I.pistol ? .026 : .05) * (1 - i * .16); g.add('k1', fin(s, h)); g.add('k4', limb([[0, .003, 0], [0, h * .5, -.003], [0, h * .86, -.012]], .0011, .0005, 5, 4)); out.push({ part: p, at: [s * (I.bow ? .012 : a.w - .002), I.bow ? 0 : a.t - .022, F - i * (I.pistol ? .02 : .04) - (I.pistol ? 0 : .03)], move(q, t, k) { q.rotation.set(-.35, 0, -s * (1.05 + Math.sin(t * 2.4 - i * .8) * .16 + k.kick * .5 + k.ads * .3)); } }); }
    return out;
  },
  nebuleuse(g, I, at) {
    const [L, y] = I.muzzle, s = I.pistol || I.knife ? .5 : 1, out = [], f = I.knife ? .02 : I.bow ? I.mount[0] : L * (I.pistol ? .75 : .74); if (!I.knife && !I.bow) { for (const q of [L - .01, L - .03]) g.ring('k2', q, y, I.pistol ? .0095 : I.fat ? .03 : .0165, .0018); g.ring('k4', L - .02, y, I.pistol ? .0095 : I.fat ? .03 : .0165, .0012); if (!I.pistol) for (const d of [-1, 1]) for (let i = 0; i < 6; i++) { const q = L * (.26 + i * .07), a = at(q); g.add('k4', flatN(new THREE.OctahedronGeometry(.0042, 0).scale(.4, 1, 1)).translate(d * (a.w + .0012), (a.t + a.b) / 2 + Math.sin(i * 1.9) * .008, -q)); } }
    [[.062, .5, 0, .9], [.078, -.42, 1.9, -.6]].forEach(([R, tilt, ph, sp], i) => { const n = 'orb' + i; g.part = n; R *= s; g.add('k2', torus(R, .0011 * s + .0003, g.lod ? 16 : 54, 5)); const pl = new THREE.SphereGeometry((i ? .0065 : .0088) * s, 14, 10).translate(R, 0, 0); g.add('k1', pl); if (!i) g.add('k2', torus(.0135 * s, .0009, 22, 4).rotateX(1.2).translate(R, 0, 0)); g.add('k4', new THREE.SphereGeometry(.0034 * s, 8, 6).translate(-R * .8, -R * .6, 0)); out.push({ part: n, at: [0, I.bow ? 0 : y, f], move(q, t, k) { q.rotation.set(tilt + Math.sin(t * .6 + ph) * .12, tilt * .7, t * sp + ph + k.kick * 1.4); q.scale.setScalar(Math.max(.001, (1 + k.kick * .22) * (1 - k.ads * .99) * (.2 + .8 * k.eq))); } }); });
    return out;
  },
  dragon(g, I, at) {
    const [L, y] = I.muzzle, s = I.pistol ? .46 : I.fat ? 1.12 : 1, f0 = I.knife ? .035 : I.bow ? I.mount[0] + .01 : L - .088 * s, y0 = I.knife || I.bow ? 0 : y, k = I.knife ? .5 : I.bow ? .8 : s, A = (m, q) => g.add(m, q.scale(k, k, k).translate(0, y0, -f0)), hi = g.lod ? 0 : 1;
    const skull = (pts, w, m = 'k1') => { const q = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), { depth: w - .008, bevelSize: .005, bevelOffset: -.005, bevelThickness: .004, bevelSegments: hi ? 3 : 1, curveSegments: 6 }); return A(m, q.translate(0, 0, -(w - .008) / 2).rotateY(P / 2)); };
    skull([[-.012, .010], [-.008, .034], [.018, .044], [.044, .040], [.058, .028], [.058, .012], [.02, .008]], .052); skull([[.040, .011], [.044, .036], [.066, .029], [.094, .025], [.110, .027], [.120, .019], [.118, .009], [.08, .012]], .036); skull([[.096, .016], [.099, .031], [.112, .033], [.121, .021], [.118, .012]], .040, 'k2');
    for (const d of [-1, 1]) {
      A('k4', new THREE.SphereGeometry(.0062, 10, 8).scale(.55, .72, 1.15).translate(d * .0255, .0285, -.041)); A('k3', new THREE.SphereGeometry(.0026, 6, 5).scale(.5, 1.6, .7).translate(d * .0292, .0285, -.043)); A('k2', limb([[d * .012, .042, .064], [d * .026, .041, .046], [d * .030, .036, .024], [d * .024, .034, .004]], .0052, .0036, 9, 6)); A('k3', new THREE.SphereGeometry(.0028, 6, 5).translate(d * .0125, .0315, -.114));
      A('k2', limb([[d * .015, .040, .010], [d * .030, .052, -.018], [d * .044, .050, -.052], [d * .050, .062, -.086], [d * .044, .078, -.108]], .0084, .0007, hi ? 18 : 6, hi ? 8 : 4)); A('k2', limb([[d * .024, .024, .004], [d * .038, .024, -.018], [d * .046, .016, -.044]], .0052, .0006, 9, 6)); A('k2', limb([[d * .022, .010, .006], [d * .034, .000, -.014], [d * .036, -.014, -.036]], .0044, .0006, 8, 5));
      if (hi) { A('k4', limb([[d * .016, .020, .112], [d * .034, .024, .118], [d * .046, .012, .098], [d * .058, .018, .070], [d * .064, .006, .046]], .0016, .0005, 18, 5)); for (let i = 0; i < 6; i++) A('bright', aim(new THREE.ConeGeometry(.0022, i ? .0078 : .0125, 6).translate(0, .003, 0), d * (.0145 - (i < 2 ? .002 : 0)), .0115, .112 - i * .0105, 0, -1, .15)); for (let i = 0; i < 3; i++) A('k1', limb([[d * .025, .022 - i * .008, .010 + i * .006], [d * .035, .022 - i * .010, .000], [d * .032, .020 - i * .012, -.016]], .0038, .0008, 6, 5)); }
    }
    const out = [], jaw = (q, m) => g.add(m, q.scale(k, k, k)); g.part = 'jaw'; { const w = .032, q = new THREE.ExtrudeGeometry(new THREE.Shape([[-.004, .0], [.002, -.014], [.03, -.019], [.07, -.013], [.088, -.008], [.092, .001], [.084, .003], [.03, .0]].map(p => new THREE.Vector2(...p))), { depth: w - .006, bevelSize: .004, bevelOffset: -.004, bevelThickness: .003, bevelSegments: 2 }); jaw(q.translate(0, 0, -(w - .006) / 2).rotateY(P / 2), 'k1'); for (const d of [-1, 1]) if (hi) for (let i = 0; i < 5; i++) jaw(aim(new THREE.ConeGeometry(.002, i ? .0068 : .011, 6).translate(0, .003, 0), d * .0125, .001, .085 - i * .012, 0, 1, .1), 'bright'); jaw(limb([[0, -.013, .070], [0, -.026, .060], [0, -.034, .040]], .0046, .0006, 8, 5), 'k2'); jaw(new THREE.BoxGeometry(.014, .002, .06).translate(0, .003, -.045), 'k4'); }
    out.push({ part: 'jaw', at: [0, y0 - .010 * k, f0 + .018 * k], move(q, t, e) { q.rotation.x = -(.10 + Math.max(0, Math.sin(t * .9)) ** 6 * .16 + e.kick * .5 + (1 - e.eq) * .7); } });
    g.part = 'body'; if (!I.pistol && !I.knife && !I.bow) { for (let i = 0; i < 9; i++) { const f = -I.stock * (.30 + i * .075), a = at(f), h = .020 + .011 * Math.sin(i / 8 * P); g.add('k2', limb([[0, a.t - .004, f], [0, a.t + h * .55, f - .009], [0, a.t + h, f - .024]], .0052, .0005, 6, 5, .5)); } const e = at(-I.stock * .97), m = (e.t + e.b) / 2; g.add('k1', limb([[0, m, -I.stock + .012], [0, m + .006, -I.stock - .028], [0, m + .042, -I.stock - .052], [.004, m + .078, -I.stock - .034], [.002, m + .094, -I.stock - .058]], .0165, .003, hi ? 18 : 7, hi ? 9 : 5)); g.add('k2', aim(new THREE.ConeGeometry(.0085, .032, 4).scale(1, 1, .35), .002, m + .106, -I.stock - .068, 0, 1, -.6)); for (let i = 0; i < 6; i++) { const f = L * (.32 + i * .06), a = at(f); g.add('k2', limb([[0, a.b + .003, f], [0, a.b - .010, f - .005], [0, a.b - .019, f - .015]], .0042, .0005, 5, 5, .5)); } }
    return out;
  },
  seraphin(g, I, at) {
    const [L, y] = I.muzzle, s = I.pistol || I.knife ? .52 : 1, out = [], a = at(I.pistol ? .0 : .12); if (!I.knife && !I.bow) for (const f of [L - .012, L - .05]) g.ring('k2', f, y, I.pistol ? .0095 : I.fat ? .03 : .0155, .002); if (!I.pistol && !I.knife && !I.bow) for (const d of [-1, 1]) for (let i = 0; i < 4; i++) { const f = L * (.34 + i * .1), u = at(f); g.add('k2', limb([[d * u.w, (u.t + u.b) / 2 - .008, f], [d * (u.w + .004), (u.t + u.b) / 2 + .004, f + .016], [d * u.w, (u.t + u.b) / 2 + .010, f + .036]], .0024, .0006, 8, 5)); }
    const F = I.knife ? .04 : I.bow ? I.mount[0] : I.pistol ? .0 : .13, Y = I.knife ? .0 : I.bow ? .11 : a.t - .024, W = I.knife ? .011 : I.bow ? .014 : a.w - .001;
    for (const d of [-1, 1]) for (let j = 0; j < 2; j++) { const n = `wing${d}${j}`; g.part = n; const N = g.lod ? 4 : 8; for (let i = 0; i < N; i++) { const u = i / (N - 1), len = (.150 - u * u * .085) * s * (j ? .6 : 1), w = .021 * s * (j ? .75 : 1), an = 2.80 - u * 1.15, sh = plate([[0, -w * .16], [len * .22, -w * .38], [len * .62, -w * .52], [len * .86, -w * .46], [len * .97, -w * .22], [len, w * .04], [len * .95, w * .26], [len * .8, w * .42], [len * .5, w * .46], [len * .2, w * .34], [0, w * .18]], .0011); sh.rotateZ(an).translate(Math.cos(an) * .004, Math.sin(an) * .004, d * (u * .006 - .003)).rotateY(P / 2); g.add('k1', sh); const q = new THREE.BoxGeometry(len * .86, .0011, .0018).translate(len * .47, 0, 0); q.rotateZ(an).translate(0, 0, d * (u * .006 - .003)).rotateY(P / 2); g.add('k4', q); } g.add('k2', new THREE.SphereGeometry(.0085 * s, 12, 9).scale(.6, 1, 1.3)); out.push({ part: n, at: [d * W, Y - j * .020 * s, F - j * .012 * s], move(q, t, k) { const b = Math.sin(t * 1.7 - j * .7) * .09; q.rotation.set(j * .5 + b * .4 - k.ads * .55, 0, 0); q.rotation.order = 'ZYX'; q.rotation.y = -d * (.62 + b - k.ads * .50 + k.kick * .55 + (1 - k.eq) * .7); q.rotation.z = -d * (.20 + k.kick * .25); } }); }
    g.part = 'halo'; const R = (I.pistol ? .020 : I.knife ? .022 : I.fat ? .046 : .031); g.add('k4', torus(R, .0015, 40, 6)); for (let i = 0; i < 12; i++) { const an = i / 12 * 6.283, q = flatN(new THREE.ConeGeometry(.0017, i % 2 ? .008 : .015 * Math.min(1, R * 40), 4)); q.translate(0, R + (i % 2 ? .0055 : .009), 0).rotateZ(an); g.add('k2', q); } out.push({ part: 'halo', at: [0, I.knife || I.bow ? 0 : y, I.knife ? .055 : I.bow ? I.muzzle[0] - .06 : L + .012], move(q, t, k) { q.rotation.z = t * .8; q.scale.setScalar((1 + k.kick * .5 + Math.sin(t * 2.2) * .04) * (.1 + .9 * k.eq) * (1 - k.ads * .3)); } });
    return out;
  },
};
export const addParts = (id, g, info, at) => { const l = PARTS[id]?.(g, info, at) || []; g.part = 'body'; return l; };

// ---- particules qui s'échappent de l'arme ------------------------------------
// [nombre, vitesse (x, y, z), dispersion, taille, rythme, forme (0 rond, 1 carré, 2 plume, 3 étoile), couleur 1, couleur 2]
const MOTES = {
  kintsugi: [14, [0, .02, .01], .02, .0022, .22, 3, [3, 1.7, .5], [3, 2.2, 1]], givre: [34, [.006, -.035, .02], .025, .0032, .28, 0, [.9, 1.5, 2.2], [.5, 1.1, 2]], arcade: [26, [0, .05, .02], .02, .0038, .4, 1, [.1, 2.2, 3], [3, .2, 2]], magma: [44, [.004, .085, .03], .03, .0030, .5, 0, [5, 1.7, .25], [4, .7, .06]], foudre: [30, [0, .01, 0], .06, .0024, 1.7, 3, [1.6, 2.1, 5], [2.6, 2.6, 5]],
  abysse: [30, [.004, .05, .01], .022, .0036, .3, 4, [.1, 1.5, 1.8], [.8, .3, 2.2]], nebuleuse: [46, [0, .008, .03], .05, .0028, .2, 3, [2.6, 1.3, 3.6], [1.2, 2, 3.8]], dragon: [48, [.004, .075, .04], .035, .0032, .55, 0, [5, 2, .35], [4.4, .9, .1]], seraphin: [30, [.006, -.022, .02], .05, .0056, .18, 2, [2.6, 2.1, 1.4], [2.4, 2.2, 2.4]],
};
const mote = {};
export function motes(id, I) {
  const D = MOTES[id]; if (!D) return null; const [n, v, sp, size, rate, shape, c1, c2] = D, r = rng(77), p = [], e = [], L = I.muzzle[0], s = I.pistol || I.knife ? .55 : 1; for (let i = 0; i < n; i++) { p.push((r() - .5) * .05 * s, (I.knife ? 0 : .045) + (r() - .5) * .07 * s, -(-I.stock * .4 + r() * (L + I.stock * .4))); e.push(r(), r(), r(), r()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('e', new THREE.Float32BufferAttribute(e, 4)); g.boundingSphere = new THREE.Sphere(new V3(), 1e3);
  const m = mote[id] ||= new THREE.ShaderMaterial({ uniforms: { t: TIME, h: VIEW_H }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 e; uniform float t, h; varying float vA, vK; varying vec2 vR; void main(){ float a = fract(e.x + t * ${rate.toFixed(3)} * (.6 + .8 * e.y)), n = floor(e.x + t * ${rate.toFixed(3)} * (.6 + .8 * e.y)); vec3 p = position + vec3(${v.map(x => x.toFixed(4)).join(', ')}) * a * (.5 + e.z) + vec3(sin(t * 1.3 + e.w * 40. + n), cos(t * 1.1 + e.z * 40.), sin(t * .9 + e.y * 40. + n * 2.)) * ${sp.toFixed(4)} * (.25 + a); vK = e.z; vA = smoothstep(0., .15, a) * smoothstep(1., .55, a) ${shape === 3 ? '* (.4 + .6 * sin(t * 11. + e.w * 60.))' : ''}; float r = e.w * 6.28 + t * (e.y - .5) * 2.; vR = vec2(cos(r), sin(r)); vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; gl_PointSize = min(60., ${size.toFixed(4)} * (.6 + .9 * e.y) * h * projectionMatrix[1][1] / max(.04, -q.z)); }`,
    fragmentShader: `varying float vA, vK; varying vec2 vR; void main(){ vec2 q = gl_PointCoord - .5; ${shape === 1 ? 'float d = step(max(abs(q.x), abs(q.y)), .34);' : shape === 2 ? 'q = mat2(vR.x, -vR.y, vR.y, vR.x) * q; float d = smoothstep(.5, .36, length(q * vec2(1., 3.4 + 2.6 * q.x))) * (.55 + .45 * step(.015, abs(q.y)));' : shape === 3 ? 'float d = max(0., .03 / (abs(q.x) * abs(q.y) * 60. + length(q) * .7 + .03) - .06) * smoothstep(.5, .3, length(q));' : shape === 4 ? 'float l = length(q), d = smoothstep(.5, .44, l) * (.15 + .85 * smoothstep(.3, .47, l)) + smoothstep(.12, .0, length(q + vec2(.14, .14)));' : 'float d = smoothstep(.5, .08, length(q));'} gl_FragColor = vec4(mix(vec3(${c1.join(', ')}), vec3(${c2.join(', ')}), vK) * d * vA, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }); const o = new THREE.Points(g, m); o.renderOrder = 8; o.frustumCulled = false; return o;
}
