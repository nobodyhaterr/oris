// Armes modelées en code. Mesures en mètres ; f = vers le canon, y = vers le haut, x = vers la droite.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './light.js';
import { layer } from './textures.js';
import { weldGeometry } from './quality.js';
import { addParts, outline, roleOf, motes } from './skins.js';

const P = Math.PI, Q = P / 2;
export const FINISHES = [['Noir mat', null], ['Désert', '#b49a6c'], ['Forêt', '#56633f'], ['Arctique', '#d5dadb'], ['Bronze', '#8a5a34'], ['Rouge', '#96352a']];
export const OPTICS = { iron: ['Mire métallique', 1.25], reddot: ['Point rouge', 1.35], holo: ['Holographique', 1.35], acog: ['Lunette 4×', 3.4], scope: ['Lunette 8×', 7], thermal: ['Lunette thermique 9×', 8] };
export const RETICLES = ['Point', 'Cercle et point', 'Croix', 'Chevron', 'T inversé'];
export const RET_COLORS = ['#ff3b2e', '#4dff6a', '#41d7ff', '#ffd23f', '#ff5fd0'];

// Arêtes biseautées : elles accrochent la lumière et s'usent en premier.
const wear = g => { const n = g.attributes.normal, w = new Float32Array(n.count); for (let i = 0; i < n.count; i++) { const z = Math.abs(n.getZ(i)); w[i] = z > .12 && z < .97 ? 1 : 0; } g.setAttribute('wear', new THREE.BufferAttribute(w, 1)); return g; };
function chamfer(x, y, z) {
  const b = Math.min(.0011, Math.min(x, y, z) * .22), s = new THREE.Shape([[-x / 2, -y / 2], [x / 2, -y / 2], [x / 2, y / 2], [-x / 2, y / 2]].map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(s, { depth: z - b * 2, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 }); g.translate(0, 0, -(z / 2 - b)); return wear(g);
}

class Gun {
  constructor(lod = 0) { this.parts = {}; this.part = 'body'; this.lod = lod; }        // lod 1 et 2 : versions simplifiées pour les autres joueurs
  add(mat, g) { const p = this.parts[this.part] ||= {}; (p[mat] ||= []).push(g.index ? g.toNonIndexed() : g); return this; }
  // Profil latéral extrudé : liste de [f, y].
  prof(mat, pts, w, x = 0, bevel = .0022, holes = []) {
    if (this.sk && (mat === 'steel' || mat === 'bright')) mat = 'k1';                          // avec un skin, les grandes pièces de métal portent aussi le motif
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    if (this.lod) { const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateY(Q); g.translate(x, 0, 0); return this.add(mat, g); }
    for (const h of holes) s.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
    const b = Math.min(bevel, w * .3), g = new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 2, curveSegments: 8 });
    wear(g); g.translate(0, 0, -(w / 2 - b)); g.rotateY(Q); g.translate(x, 0, 0);
    return this.add(mat, g);
  }
  box(mat, f, y, x, lf, ly, lx, rf = 0) { if (this.lod && Math.max(lf, ly) < (this.lod > 1 ? .07 : .022)) return this; const g = this.lod ? new THREE.BoxGeometry(lx, ly, lf) : chamfer(lx, ly, lf); g.rotateX(rf); g.translate(x, y, -f); return this.add(mat, g); }
  cyl(mat, f0, f1, y, r, x = 0, r2 = r, n = 18, open = false) { if (this.lod) { if (this.lod > 1 && Math.abs(f1 - f0) < .05) return this; n = this.lod > 1 ? 5 : 8; } const g = new THREE.CylinderGeometry(r, r2, Math.abs(f1 - f0), n, 1, open); g.rotateX(Q); g.translate(x, y, -(f0 + f1) / 2); return this.add(mat, g); }
  pin(mat, f, y, r, w, x = 0) { if (this.lod) return this; const g = new THREE.CylinderGeometry(r, r, w, 10); g.rotateZ(Q); g.translate(x, y, -f); return this.add(mat, g); }
  rail(f0, f1, y, w = .021) { this.box('steel', (f0 + f1) / 2, y - .003, 0, f1 - f0, .005, w * .8); const n = this.lod ? 0 : Math.round((f1 - f0) / .01); for (let i = 0; i < n; i++) this.box('steel', f0 + (i + .5) * (f1 - f0) / n, y + .0015, 0, .0055, .005, w); return this; }
  ring(mat, f, y, R, r, x = 0, rot = 0, arc = P * 2) { if (this.lod > 1) return this; const g = this.lod ? new THREE.TorusGeometry(R, r, 4, 9, arc) : new THREE.TorusGeometry(R, r, 7, 22, arc); g.rotateZ(rot); g.translate(x, y, -f); return this.add(mat, g); }
  guard(f0, f1, y, h) { this.box('poly', (f0 + f1) / 2, y - h, 0, f1 - f0, .004, .012); this.box('poly', f1, y - h / 2, 0, .004, h, .012); return this; }
  trigger(f, y) { if (this.lod) return this; const g = new THREE.TorusGeometry(.017, .0028, 6, 10, 1.7); g.rotateY(Q); g.rotateX(-.4); g.translate(0, y - .012, -f - .008); return this.add('steel', g); }
}

const curve = (f, y, w, len, bend, n = 9, taper = 0) => {           // chargeur courbe
  const a = [], b = []; for (let i = 0; i <= n; i++) { const t = i / n, k = bend * t * t; a.push([f + k, y - len * t]); b.push([f + w * (1 - taper * t) + k + bend * .1 * t, y - len * t + bend * .25 * t]); } return a.concat(b.reverse());
};

const ITEM = { muzzle: [.05, 0], eject: [0, 0, 0], iron: .1, mount: [0, 0], lh: [0, 0], stock: .02, magAt: [0, 0], item: 1 };
const MODELS = {
  m4(g) {
    g.cyl('steel', .17, .56, .055, .0085).cyl('steel', .56, .605, .055, .0115); for (let i = 0; i < 4; i++) g.box('dark', .57 + i * .009, .055, 0, .003, .018, .026);
    g.prof('main', [[-.03, .032], [.185, .032], [.185, .078], [.02, .08], [-.03, .076]], .034).prof('main', [[-.035, .034], [.17, .034], [.17, -.006], [.112, -.014], [.1, .004], [.035, .004], [-.02, .01], [-.035, .02]], .03);
    g.prof('main', [[.108, .01], [.172, .01], [.174, -.03], [.106, -.034]], .032).rail(-.025, .185, .083);
    const oct = [[.187, .028], [.41, .028], [.41, .082], [.187, .082]]; g.prof('main', oct, .046, 0, .012).rail(.195, .405, .087); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) g.box('dark', .215 + i * .032, .056, s * .0232, .02, .012, .002);
    for (let i = 0; i < 8; i++) g.box('dark', .205 + i * .026, .0265, 0, .013, .004, .021);
    g.prof('steel', [[.425, .046], [.452, .046], [.448, .064], [.442, .105], [.434, .105], [.43, .064]], .014).cyl('steel', .438, .441, .11, .0015); g.box('steel', .438, .113, 0, .002, .016, .002); for (const s of [-1, 1]) g.box('steel', .438, .112, s * .009, .011, .022, .0025);
    g.cyl('dark', -.215, -.03, .053, .0145).prof('main', [[-.085, .074], [-.235, .078], [-.262, .074], [-.264, -.046], [-.244, -.05], [-.232, -.028], [-.15, .022], [-.09, .026]], .036, 0, .006, [[[-.225, .02], [-.17, .032], [-.225, .045]]]).box('rubber', -.266, .014, 0, .01, .124, .034);
    g.prof('main', [[-.012, .008], [.026, .006], [.012, -.05], [.002, -.092], [-.038, -.088], [-.03, -.045]], .029, 0, .007).guard(.03, .1, .006, .034).trigger(.056, .004);
    g.box('dark', .1, .052, .0168, .05, .014, .002).pin('steel', .02, .05, .006, .006, .02).pin('steel', .0, .018, .004, .036).pin('steel', .15, .022, .004, .034).box('steel', .02, .02, -.017, .018, .005, .004, .5).box('steel', -.035, .073, 0, .012, .007, .04);
    g.part = 'irons'; g.prof('steel', [[-.012, .086], [.018, .086], [.014, .1], [-.008, .1]], .024); g.ring('steel', .003, .113, .0065, .002); for (const s of [-1, 1]) g.box('steel', .003, .11, s * .0115, .016, .022, .003);
    g.part = 'mag'; g.prof('mag', curve(.112, -.002, .056, .165, .022), .023, 0, .003); for (let i = 0; i < 3; i++) g.box('mag', .15 + i * .004, -.06 - i * .03, 0, .05, .004, .0255); g.box('mag', .163, -.168, 0, .066, .008, .028, .12);
    g.part = 'bolt'; g.box('steel', .1, .052, .0158, .042, .011, .003);
    return { muzzle: [.61, .055], eject: [.1, .056, .02], iron: .1135, mount: [.09, .087], lh: [.3, .03], stock: .26, magAt: [.14, -.08] };
  },
  ak47(g) {
    g.cyl('steel', .2, .58, .05, .0085).cyl('steel', .58, .612, .05, .0125).cyl('steel', .2, .39, .078, .0095).prof('steel', [[.375, .038], [.4, .038], [.4, .09], [.385, .09]], .02);
    g.prof('steel', [[-.05, .062], [.18, .062], [.185, .03], [.18, -.004], [.05, -.006], [-.045, .0], [-.05, .02]], .034); g.prof('steel', [[-.045, .06], [.175, .06], [.172, .084], [-.03, .088], [-.045, .076]], .033, 0, .009); for (let i = 0; i < 4; i++) g.box('steel', .0 + i * .036, .087, 0, .006, .004, .028);
    g.prof('wood', [[.19, .024], [.36, .03], [.36, .06], [.19, .062]], .042, 0, .01).prof('wood', [[.195, .066], [.355, .066], [.355, .089], [.195, .09]], .032, 0, .009).box('steel', .188, .05, 0, .008, .06, .043).box('steel', .365, .05, 0, .008, .046, .04);
    g.prof('steel', [[.53, .04], [.556, .04], [.552, .066], [.546, .1], [.538, .1], [.534, .066]], .016).box('steel', .542, .108, 0, .002, .018, .0022).ring('steel', .542, .109, .0095, .0018).box('steel', .175, .09, 0, .05, .01, .02).box('steel', .165, .1, 0, .006, .013, .022).box('dark', .165, .1075, 0, .007, .004, .003);
    g.cyl('steel', .32, .575, .034, .003, 0, .003, 6);
    g.prof('wood', [[-.05, .058], [-.05, .012], [-.12, -.004], [-.27, -.052], [-.278, .034], [-.14, .045]], .036, 0, .009).box('steel', -.277, -.009, 0, .006, .088, .034, .06);
    g.prof('wood', [[-.02, .002], [.02, .002], [.008, -.05], [-.004, -.092], [-.04, -.084], [-.034, -.04]], .029, 0, .007).guard(.022, .092, .0, .032).trigger(.05, -.002); g.box('steel', .06, .046, .0182, .13, .009, .003, -.06).pin('steel', .09, .018, .004, .037).pin('steel', .02, .02, .004, .037);
    g.part = 'mag'; g.prof('mag', curve(.098, .004, .064, .2, .074, 12, .04), .025, 0, .003); for (let i = 0; i < 5; i++) g.box('mag', .137 + i * i * .0034, -.03 - i * .034, 0, .046, .004, .028, -.1 - i * .09);
    g.part = 'bolt'; g.box('steel', .1, .062, .0165, .05, .012, .004).cyl('steel', .12, .128, .062, .005, .03).box('steel', .124, .062, .025, .008, .008, .02);
    return { muzzle: [.615, .05], eject: [.09, .066, .02], iron: .1105, mount: [.06, .094], lh: [.28, .03], stock: .275, magAt: [.13, -.08], side: 1 };
  },
  mp5(g) {
    g.cyl('steel', .23, .34, .05, .008).cyl('steel', .34, .365, .05, .0115); for (let i = 0; i < 3; i++) g.box('dark', .345 + i * .007, .05, 0, .002, .02, .024);
    g.prof('main', [[-.09, .034], [.2, .034], [.2, .07], [-.09, .07]], .032, 0, .01).cyl('main', .06, .3, .076, .0085); g.prof('main', [[-.06, .036], [.1, .036], [.1, .006], [.05, .0], [-.05, .008]], .03);
    g.prof('main', [[.17, .02], [.3, .024], [.3, .066], [.165, .066]], .044, 0, .011); for (let i = 0; i < 5; i++) g.box('dark', .19 + i * .022, .018, 0, .01, .005, .03);
    g.prof('main', [[-.02, .006], [.02, .004], [.008, -.05], [-.002, -.092], [-.042, -.086], [-.034, -.04]], .028, 0, .007).guard(.024, .092, .002, .032).trigger(.052, .002); g.prof('main', [[.09, .036], [.15, .036], [.146, .002], [.096, .002]], .03);
    g.ring('steel', .3, .093, .0125, .0022).box('steel', .3, .087, 0, .003, .012, .0022); g.part = 'irons'; g.cyl('steel', -.055, -.03, .09, .0115).box('steel', -.043, .08, 0, .03, .012, .018).box('dark', -.043, .0935, 0, .027, .009, .004); g.part = 'body';
    for (const s of [-1, 1]) g.cyl('steel', -.25, -.085, .05, .0045, s * .013); g.prof('main', [[-.25, .072], [-.268, .07], [-.262, -.034], [-.246, -.034]], .03, 0, .005); g.cyl('steel', .2, .215, .076, .006, -.018).box('steel', .207, .076, -.018, .01, .01, .024); g.box('dark', .08, .056, .0165, .044, .013, .002); g.box('steel', -.005, .02, -.0165, .02, .005, .003, .6);
    g.part = 'mag'; g.prof('mag', curve(.1, .004, .038, .18, .034), .021, 0, .003); for (let i = 0; i < 3; i++) g.box('mag', .126 + i * .007, -.06 - i * .034, 0, .03, .003, .023, -.12);
    g.part = 'bolt'; g.box('steel', .08, .056, .0155, .038, .011, .003);
    return { muzzle: [.37, .05], eject: [.08, .06, .02], iron: .0935, mount: [.06, .086], lh: [.235, .03], stock: .26, magAt: [.12, -.07] };
  },
  m249(g) {
    g.cyl('steel', .24, .66, .055, .0105).cyl('steel', .66, .705, .055, .0135).cyl('steel', .24, .5, .028, .009).prof('steel', [[.48, .015], [.505, .015], [.505, .07], [.485, .07]], .022);
    g.prof('main', [[-.09, .02], [.24, .02], [.24, .072], [-.09, .072]], .05, 0, .006).prof('main', [[-.06, .07], [.17, .07], [.17, .094], [-.04, .1], [-.06, .088]], .056, 0, .008).rail(-.03, .15, .101).prof('main', [[.24, .0], [.42, .006], [.42, .05], [.24, .052]], .052, 0, .012); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.box('dark', .265 + i * .026, .068, s * .014, .014, .004, .008);
    g.prof('main', [[-.09, .068], [-.13, .066], [-.3, .062], [-.305, -.05], [-.285, -.054], [-.2, .0], [-.09, .018]], .04, 0, .008).box('rubber', -.308, .006, 0, .012, .116, .036);
    g.prof('main', [[-.03, .02], [.012, .018], [.0, -.04], [-.01, -.086], [-.052, -.08], [-.044, -.034]], .031, 0, .007).guard(.016, .086, .014, .036).trigger(.044, .014);
    g.prof('steel', [[.45, .066], [.47, .066], [.464, .118], [.456, .118]], .012).box('steel', .46, .126, 0, .002, .018, .0022); for (const s of [-1, 1]) g.box('steel', .46, .124, s * .009, .01, .022, .0025); g.part = 'irons'; g.box('steel', -.045, .104, 0, .02, .01, .03).ring('steel', -.045, .1265, .0065, .002); for (const s of [-1, 1]) g.box('steel', -.045, .12, s * .012, .012, .024, .003); g.part = 'body';
    for (const s of [-1, 1]) g.cyl('steel', .5, .72, .004, .006, s * .018, .004, 8).box('steel', .725, .004, s * .018, .012, .012, .012); g.box('steel', .29, .11, .02, .12, .008, .01).box('steel', .235, .1, .02, .012, .02, .01); for (let i = 0; i < 9; i++) g.cyl('brass', .055, .1, .083 - i * i * .0016, .0042, -.03 - i * .0062, .0042, 8);
    g.part = 'mag'; g.prof('mag', [[.02, .018], [.15, .018], [.158, -.1], [.02, -.1]], .078, -.022, .01).box('dark', .09, -.04, -.0625, .09, .05, .003);
    g.part = 'bolt'; g.box('steel', .1, .05, .027, .04, .012, .008);
    return { muzzle: [.71, .055], eject: [.06, .05, .032], iron: .1268, mount: [.06, .105], lh: [.32, .008], stock: .3, magAt: [.09, -.05] };
  },
  m870(g) {
    g.cyl('steel', .18, .68, .058, .0125).cyl('dark', .672, .682, .058, .0098).cyl('steel', .18, .6, .028, .0115).cyl('steel', .6, .622, .028, .0135).box('steel', .605, .044, 0, .012, .04, .014).cyl('brass', .668, .674, .074, .003);
    g.prof('steel', [[-.06, .078], [.19, .076], [.19, .012], [.06, .006], [-.02, .004], [-.06, .03]], .034, 0, .006).box('dark', .1, .05, .0172, .07, .02, .002).box('dark', .09, .006, 0, .08, .003, .022).rail(-.02, .13, .082, .018);
    g.prof('wood', [[-.055, .07], [-.055, .022], [-.085, -.012], [-.12, -.022], [-.3, -.064], [-.308, .034], [-.14, .036], [-.1, .046]], .036, 0, .01).box('rubber', -.31, -.015, 0, .014, .1, .034, .07).guard(-.012, .062, .004, .032).trigger(.02, .004);
    g.box('steel', .06, .094, 0, .008, .012, .016).box('dark', .06, .0985, 0, .009, .004, .003);
    g.part = 'bolt'; g.cyl('wood', .28, .43, .028, .0235); for (let i = 0; i < 9; i++) g.cyl('wood', .292 + i * .015, .299 + i * .015, .028, .0255); for (const s of [-1, 1]) g.box('steel', .23, .034, s * .014, .12, .008, .003);
    g.part = 'mag'; g.cyl('red', .05, .1, -.004, .0001, 0, .0001, 4);
    return { muzzle: [.685, .058], eject: [.1, .055, .02], iron: .1, front: [.671, .0775], mount: [.055, .086], lh: [.35, .02], stock: .3, magAt: [.09, -.03], pump: 1 };
  },
  m24(g) {
    g.cyl('steel', .16, .78, .058, .0135, 0, .0105).cyl('steel', .78, .825, .058, .0145); for (let i = 0; i < 4; i++) g.box('dark', .79 + i * .009, .058, 0, .003, .012, .031);
    g.cyl('steel', -.06, .17, .058, .0165).box('dark', .07, .066, .012, .07, .014, .012).rail(-.05, .16, .078);
    g.prof('main', [[-.075, .05], [.2, .05], [.46, .046], [.47, .024], [.2, .008], [.12, .0], [.0, .002], [-.02, -.004], [-.05, -.06], [-.09, -.075], [-.12, -.068], [-.115, -.03], [-.13, -.012], [-.31, -.05], [-.318, .05], [-.29, .056], [-.16, .058], [-.115, .032]], .046, 0, .012).box('rubber', -.324, .0, 0, .016, .1, .04, .02).prof('main', [[-.16, .058], [-.275, .058], [-.27, .078], [-.165, .078]], .034, 0, .01);
    g.guard(-.012, .058, .002, .03).trigger(.02, .002); for (const s of [-1, 1]) g.cyl('steel', .34, .58, .022, .0055, s * .02, .004, 8); g.pin('steel', .4, .02, .006, .06);
    g.part = 'mag'; g.prof('mag', [[.06, .004], [.13, .004], [.128, -.036], [.062, -.036]], .026, 0, .004);
    g.part = 'bolt'; g.cyl('steel', -.085, -.04, .058, .0115).cyl('steel', -.052, -.044, .05, .005, .026); g.box('steel', -.048, .046, .026, .009, .008, .034, 0); const b = new THREE.SphereGeometry(.0095, 12, 8); b.translate(.047, .042, .048); g.add('steel', b);
    return { muzzle: [.83, .058], eject: [.07, .07, .02], iron: .1, mount: [.05, .082], lh: [.29, .018], stock: .32, magAt: [.09, -.03], boltAction: 1 };
  },
  glock(g) {
    g.prof('main', [[-.045, .026], [.15, .026], [.15, .01], [.085, .008], [.078, .002], [.02, .0], [.0, -.09], [-.052, -.084], [-.032, -.01], [-.052, .016]], .0265, 0, .004).guard(.022, .082, .004, .03).trigger(.048, .006); for (let i = 0; i < 7; i++) g.box('dark', -.012 - i * .0035 + .01, -.02 - i * .009, 0, .034, .003, .0275, -.24); g.box('dark', .12, .008, 0, .04, .003, .018);
    g.part = 'bolt'; g.prof('steel', [[-.052, .027], [.15, .027], [.15, .054], [.145, .059], [-.05, .059], [-.052, .054]], .0255, 0, .003); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.box('dark', -.04 + i * .006, .043, s * .0128, .0025, .026, .001); g.box('dark', .05, .056, .004, .034, .008, .019).cyl('dark', .148, .154, .042, .0062); g.box('steel', -.04, .0625, 0, .008, .007, .02).box('dark', -.041, .0655, 0, .009, .0045, .0042).box('steel', .14, .0625, 0, .005, .007, .0035); g.box('white', .1373, .064, 0, .001, .003, .003); for (const s of [-1, 1]) g.box('white', -.0445, .064, s * .0062, .001, .003, .003);
    g.part = 'mag'; g.prof('mag', [[.0, -.06], [-.045, -.056], [-.056, -.098], [.004, -.102]], .024, 0, .003);
    return { muzzle: [.156, .042], eject: [.05, .06, .008], iron: .0655, mount: [-.012, .0595], lh: [-.01, -.036], stock: .05, magAt: [-.03, -.09], pistol: 1 };
  },
  deagle(g) {
    g.prof('steel', [[-.05, .024], [.2, .026], [.2, .012], [.1, .006], [.09, .002], [.02, .0], [.004, -.1], [-.058, -.094], [-.036, -.01], [-.06, .014]], .031, 0, .004).prof('rubber', [[.014, -.012], [.0, -.094], [-.052, -.089], [-.033, -.014]], .037, 0, .007).guard(.022, .094, .004, .034).trigger(.052, .006); g.prof('steel', [[.08, .03], [.23, .03], [.23, .058], [.215, .07], [.08, .07]], .03, 0, .005); g.cyl('dark', .228, .234, .05, .0078); for (let i = 0; i < 5; i++) g.box('dark', .13 + i * .016, .07, 0, .008, .003, .012); g.box('steel', .216, .074, 0, .012, .009, .004).box('white', .2095, .0765, 0, .001, .003, .003);
    g.part = 'bolt'; g.prof('steel', [[-.06, .025], [.08, .027], [.08, .07], [-.05, .07], [-.06, .058]], .032, 0, .004); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) g.box('dark', -.048 + i * .006, .046, s * .0161, .0025, .032, .001); g.box('steel', -.046, .0745, 0, .01, .009, .022).box('dark', -.047, .0775, 0, .011, .005, .0045); for (const s of [-1, 1]) g.box('white', -.0515, .0765, s * .007, .001, .003, .003); g.box('steel', -.066, .052, 0, .014, .018, .008, .5);
    g.part = 'mag'; g.prof('mag', [[.0, -.07], [-.05, -.066], [-.06, -.108], [.004, -.112]], .026, 0, .003);
    return { muzzle: [.236, .05], eject: [.05, .07, .01], iron: .0775, mount: [.13, .071], lh: [-.012, -.04], stock: .05, magAt: [-.03, -.1], pistol: 1 };
  },
  // Les suivantes viennent avec le Battle Royale.
  scar(g) {
    g.cyl('steel', .2, .545, .055, .0092).cyl('steel', .545, .605, .055, .0128); for (let i = 0; i < 4; i++) g.box('dark', .556 + i * .012, .055, 0, .004, .013, .0275);
    g.prof('tan', [[-.062, .03], [.4, .03], [.402, .07], [.392, .083], [-.05, .083], [-.062, .074]], .041, 0, .006).rail(-.045, .392, .0885); for (const s of [-1, 1]) { g.box('steel', .325, .054, s * .0225, .12, .02, .005); for (let i = 0; i < 5; i++) g.box('dark', .285 + i * .022, .054, s * .0252, .008, .021, .002); g.box('dark', .2, .066, s * .0208, .15, .006, .002); }
    g.prof('steel', [[.24, .018], [.4, .018], [.4, .03], [.24, .03]], .026); for (let i = 0; i < 7; i++) g.box('dark', .255 + i * .021, .0165, 0, .009, .004, .024);
    g.prof('poly', [[-.056, .032], [.2, .032], [.2, .006], [.182, -.012], [.098, -.014], [.09, .002], [.03, .003], [-.022, .008], [-.05, .018]], .033, 0, .004).pin('steel', .02, .022, .005, .036).pin('steel', .088, .018, .004, .036).box('steel', .01, .024, -.0185, .024, .006, .004, .5);
    g.prof('poly', [[-.014, .008], [.026, .006], [.012, -.05], [.002, -.094], [-.04, -.09], [-.032, -.045]], .03, 0, .007).guard(.03, .098, .004, .034).trigger(.055, .003);
    g.prof('tan', [[-.06, .08], [-.13, .083], [-.255, .08], [-.262, .07], [-.262, -.05], [-.24, -.054], [-.212, -.016], [-.13, .014], [-.06, .024]], .035, 0, .006, [[[-.225, .006], [-.13, .034], [-.13, .046], [-.225, .05]]]).box('tan', -.17, .087, 0, .11, .012, .028).box('rubber', -.266, .014, 0, .01, .126, .034).box('dark', -.064, .055, 0, .008, .05, .04);
    g.box('dark', .1, .056, .0212, .066, .015, .002).box('brass', .1, .056, .0214, .04, .008, .0015); g.prof('steel', [[.41, .046], [.44, .046], [.436, .07], [.415, .07]], .018);
    g.part = 'irons'; g.prof('steel', [[-.03, .092], [-.004, .092], [-.008, .105], [-.026, .105]], .022).ring('steel', -.017, .1175, .0062, .002); for (const s of [-1, 1]) g.box('steel', -.017, .115, s * .011, .012, .02, .003); g.prof('steel', [[.36, .092], [.385, .092], [.38, .106], [.366, .106]], .014).box('steel', .373, .1125, 0, .002, .012, .002); for (const s of [-1, 1]) g.box('steel', .373, .112, s * .008, .01, .02, .0025);
    g.part = 'mag'; g.prof('mag', [[.104, -.004], [.176, -.004], [.182, -.128], [.112, -.132]], .027, 0, .003); for (let i = 0; i < 4; i++) g.box('mag', .143 + i * .0018, -.03 - i * .025, 0, .062, .004, .0295); g.box('dark', .148, -.133, 0, .078, .009, .031, .06);
    g.part = 'bolt'; g.box('steel', .235, .066, .028, .016, .012, .018).box('steel', .1, .057, .0216, .05, .011, .002);
    return { muzzle: [.612, .055], eject: [.1, .058, .024], iron: .1175, mount: [.08, .092], lh: [.31, .02], stock: .262, magAt: [.142, -.07] };
  },
  benelli(g) {
    g.cyl('steel', .16, .64, .06, .0126).cyl('dark', .634, .642, .06, .0098).cyl('steel', .16, .56, .029, .0122).cyl('dark', .56, .586, .029, .0136).box('steel', .54, .045, 0, .016, .044, .014).box('steel', .6, .078, 0, .02, .014, .006); for (const s of [-1, 1]) g.box('steel', .6, .083, s * .006, .016, .016, .002);
    g.prof('main', [[-.075, .08], [.17, .08], [.175, .066], [.175, .012], [.06, .004], [-.05, .004], [-.075, .024]], .036, 0, .007).rail(-.06, .14, .085).box('dark', .085, .056, .0182, .078, .02, .002).box('dark', .085, .004, 0, .085, .003, .022).pin('steel', .035, .016, .005, .038).pin('steel', -.035, .016, .005, .038);
    g.prof('poly', [[.178, .01], [.38, .014], [.386, .03], [.38, .058], [.178, .07]], .05, 0, .011); for (let i = 0; i < 8; i++) for (const s of [-1, 1]) g.box('dark', .205 + i * .022, .036, s * .0252, .008, .034, .002);
    g.prof('poly', [[-.05, .01], [-.004, .006], [-.018, -.05], [-.028, -.092], [-.07, -.088], [-.062, -.04]], .031, 0, .008).guard(-.004, .072, .004, .034).trigger(.026, .003);
    g.cyl('dark', -.24, -.07, .05, .0145).prof('poly', [[-.12, .072], [-.268, .074], [-.274, -.05], [-.25, -.052], [-.232, -.014], [-.13, .02]], .036, 0, .008).box('rubber', -.277, .012, 0, .012, .126, .036); for (let i = 0; i < 4; i++) g.box('dark', -.092 - i * .009, .034, 0, .004, .01, .018);
    g.part = 'irons'; g.box('steel', -.04, .095, 0, .016, .012, .026).ring('steel', -.04, .1085, .0075, .0022); for (const s of [-1, 1]) g.box('steel', -.04, .104, s * .0125, .012, .024, .003);
    g.part = 'bolt'; g.box('steel', .1, .058, .0184, .06, .014, .002).cyl('steel', .118, .126, .058, .0045, .028).box('steel', .122, .058, .024, .008, .008, .012);
    g.part = 'mag'; g.cyl('red', .05, .1, -.004, .0001, 0, .0001, 4);
    return { muzzle: [.645, .06], eject: [.1, .058, .022], iron: .1085, front: [.6, .092], mount: [.05, .0885], lh: [.28, .012], stock: .275, magAt: [.09, -.03] };
  },
  svd(g) {
    g.cyl('steel', .2, .74, .052, .0088, 0, .0098).cyl('steel', .74, .81, .052, .0125); for (let i = 0; i < 5; i++) g.box('dark', .752 + i * .011, .052, 0, .004, .02, .0262); g.cyl('steel', .2, .43, .079, .0082).prof('steel', [[.42, .038], [.45, .038], [.45, .092], [.428, .092]], .02);
    g.prof('steel', [[-.05, .064], [.19, .064], [.195, .03], [.19, -.002], [.05, -.005], [-.045, .0], [-.05, .02]], .034).prof('steel', [[-.045, .062], [.185, .062], [.182, .086], [-.03, .09], [-.045, .078]], .032, 0, .009);
    g.prof('wood', [[.2, .022], [.42, .03], [.42, .068], [.4, .088], [.2, .092]], .042, 0, .011); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.box('dark', .235 + i * .029, .063, s * .0208, .017, .01, .0025); g.box('steel', .196, .055, 0, .009, .07, .044);
    // crosse ajourée
    g.prof('wood', [[-.05, .06], [-.05, .016], [-.03, -.01], [-.052, -.086], [-.092, -.082], [-.1, -.05], [-.3, -.066], [-.308, .036], [-.2, .046], [-.12, .05]], .035, 0, .01, [[[-.105, .024], [-.09, -.024], [-.255, -.036], [-.262, .014]]]).box('rubber', -.31, -.014, 0, .012, .108, .034).box('wood', -.2, .056, 0, .12, .022, .03);
    g.guard(.018, .09, .0, .032).trigger(.044, -.002).prof('steel', [[.7, .06], [.722, .06], [.716, .09], [.706, .09]], .014).box('steel', .711, .098, 0, .002, .016, .0022).ring('steel', .711, .099, .009, .0018).box('steel', .17, .094, 0, .05, .01, .02).box('steel', .155, .104, 0, .006, .012, .022).box('dark', .155, .1105, 0, .007, .004, .003); g.box('steel', .06, .046, .0182, .13, .009, .003, -.06);
    g.part = 'mag'; g.prof('mag', curve(.1, .002, .078, .098, .02, 6), .026, 0, .004); for (let i = 0; i < 3; i++) g.box('mag', .142 + i * .004, -.026 - i * .024, 0, .062, .004, .0285, -.1);
    g.part = 'bolt'; g.box('steel', .1, .064, .0165, .056, .012, .004).cyl('steel', .125, .133, .064, .005, .03).box('steel', .129, .064, .025, .008, .008, .02);
    return { muzzle: [.812, .052], eject: [.09, .068, .02], iron: .1125, mount: [.05, .087], lh: [.32, .026], stock: .305, magAt: [.14, -.05], side: 1 };
  },
  m1911(g) {
    g.prof('steel', [[-.05, .026], [.148, .026], [.148, .012], [.08, .008], [.074, .0], [.02, -.002], [.002, -.086], [-.05, -.08], [-.034, -.012], [-.058, .012], [-.06, .022]], .0235, 0, .004).prof('wood', [[.01, -.012], [-.004, -.08], [-.044, -.075], [-.029, -.014]], .031, 0, .006).guard(.022, .08, .003, .03).trigger(.046, .005); for (const s of [-1, 1]) for (const y of [-.02, -.068]) g.pin('brass', -.012 - (y < -.05 ? .012 : 0), y, .0026, .0325);
    g.box('steel', -.056, .03, 0, .02, .008, .014, -.5).box('dark', -.036, .024, -.0128, .014, .005, .003);
    g.part = 'bolt'; g.prof('steel', [[-.054, .0245], [.152, .0245], [.152, .048], [.146, .058], [-.048, .058], [-.054, .05]], .0245, 0, .004); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) g.box('dark', -.044 + i * .0052, .042, s * .0123, .0022, .024, .001); g.box('dark', .055, .054, .005, .036, .008, .017).cyl('steel', .15, .157, .044, .0072).cyl('dark', .1565, .1575, .044, .0052).cyl('steel', .15, .155, .031, .0052); g.box('steel', -.04, .061, 0, .008, .007, .018).box('dark', -.041, .0638, 0, .009, .0042, .004).box('steel', .138, .0612, 0, .009, .006, .003); g.box('steel', -.062, .044, 0, .012, .016, .008, .5);
    g.part = 'mag'; g.prof('mag', [[.0, -.058], [-.042, -.054], [-.052, -.09], [.002, -.094]], .021, 0, .003);
    return { muzzle: [.159, .044], eject: [.05, .058, .008], iron: .0642, mount: [-.01, .0585], lh: [-.01, -.036], stock: .05, magAt: [-.03, -.085], pistol: 1 };
  },
  therm(g) {
    g.cyl('steel', .2, .72, .056, .0135, 0, .0115).cyl('dark', .72, .82, .056, .0185); for (let i = 0; i < 4; i++) g.box('steel', .742 + i * .02, .056, 0, .006, .012, .0385); for (let i = 0; i < 6; i++) g.box('dark', .3 + i * .05, .0685, 0, .03, .002, .004);
    g.prof('main', [[-.1, .03], [.18, .03], [.18, .074], [.17, .08], [-.09, .08], [-.1, .07]], .04, 0, .006).rail(-.08, .3, .085).prof('main', [[.18, .026], [.44, .03], [.448, .04], [.44, .078], [.18, .08]], .05, 0, .011); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.box('dark', .22 + i * .036, .053, s * .0252, .022, .016, .002);
    g.prof('main', [[-.1, .032], [.18, .032], [.18, .004], [.12, -.008], [.03, .0], [-.05, .004], [-.1, .016]], .036, 0, .004).prof('poly', [[-.05, .008], [-.01, .006], [-.022, -.048], [-.03, -.092], [-.072, -.088], [-.064, -.04]], .031, 0, .008).guard(-.01, .066, .002, .034).trigger(.02, .002);
    g.box('steel', -.17, .042, 0, .15, .024, .02).prof('main', [[-.18, .082], [-.3, .082], [-.306, -.05], [-.28, -.054], [-.262, .0], [-.19, .02]], .034, 0, .006).box('rubber', -.31, .015, 0, .014, .13, .036).box('main', -.21, .093, 0, .1, .016, .03); for (const s of [-1, 1]) g.cyl('steel', .34, .6, .027, .0055, s * .022, .004, 8);
    g.part = 'mag'; g.prof('mag', [[.06, .002], [.14, .002], [.144, -.07], [.066, -.072]], .03, 0, .004).box('dark', .105, -.072, 0, .086, .008, .034);
    g.part = 'bolt'; g.cyl('steel', -.12, -.05, .058, .0115).cyl('steel', -.072, -.062, .05, .005, .028); g.box('steel', -.067, .044, .03, .009, .008, .036); const b = new THREE.SphereGeometry(.011, 12, 8); b.translate(.054, .04, .067); g.add('dark', b);
    return { muzzle: [.825, .056], eject: [.06, .066, .022], iron: .1, mount: [.08, .0885], lh: [.31, .022], stock: .31, magAt: [.1, -.04], boltAction: 1 };
  },
  // L'origine est l'encoche tenue par la main droite ; la main gauche tient la poignée, devant.
  bow(g) {
    const F = .4, limb = (s, w) => { const a = [], b = []; for (let i = 0; i <= 10; i++) { const t = i / 10, y = s * (.09 + t * .5), f = F + .035 * Math.sin(t * 3.1) - t * t * .16 + (t > .8 ? (t - .8) * .22 : 0), h = .016 - t * .009; a.push([f + h, y]); b.push([f - h, y]); } g.prof('wood', a.concat(b.reverse()), w, 0, .003); return [F - .16 + .044, s * .59]; };
    g.prof('wood', [[F - .012, -.1], [F + .02, -.1], [F + .032, -.03], [F + .02, .0], [F + .026, .05], [F + .02, .1], [F - .012, .1], [F - .02, .055], [F - .008, .03], [F - .022, -.02]], .03, 0, .008).box('rubber', F + .004, -.012, 0, .036, .07, .034).box('dark', F + .01, .036, .012, .03, .008, .014); for (const y of [-.08, .08]) g.box('brass', F + .004, y, 0, .034, .012, .033);
    for (const s of [-1, 1]) { const [f, y] = limb(s, .03), L = Math.hypot(f, y), a = Math.atan2(y, f), q = new THREE.CylinderGeometry(.0013, .0013, L, 5); q.rotateX(Math.PI / 2 - 0); q.rotateX(a); q.translate(0, y / 2, -f / 2); g.add('white', q); }
    g.part = 'irons'; g.box('red', F + .004, .062, -.004, .003, .003, .012);
    g.part = 'mag'; g.cyl('wood', -.01, .5, .004, .0032).cyl('bright', .5, .535, .004, .006, 0, .0008, 8); for (let i = 0; i < 3; i++) { const q = new THREE.BoxGeometry(.0012, .02, .07); q.translate(0, .013, 0); q.rotateZ(i * 2.094 + .5); q.translate(0, .004, -.045); g.add('red', q); }
    return { muzzle: [.53, .004], eject: [0, 0, 0], iron: .064, mount: [F, .1], lh: [F + .004, -.012], stock: .05, magAt: [.2, -.1], bow: 1 };
  },
  gl(g) {
    g.cyl('steel', .09, .4, .052, .0262).cyl('dark', .394, .402, .052, .0215).cyl('steel', .375, .392, .052, .0285).cyl('steel', .09, .108, .052, .0285); for (let i = 0; i < 3; i++) g.box('dark', .17 + i * .07, .079, 0, .05, .003, .01);
    g.prof('steel', [[-.06, .074], [.09, .078], [.095, .026], [.09, .006], [.02, .0], [-.04, .004], [-.06, .03]], .038, 0, .007).box('steel', -.02, .083, 0, .05, .012, .014).pin('steel', .08, .018, .008, .044).pin('steel', -.03, .03, .005, .04);
    g.prof('wood', [[.1, .0], [.3, .012], [.308, .03], [.3, .046], [.1, .04]], .05, 0, .013).prof('wood', [[-.055, .068], [-.055, .02], [-.09, -.014], [-.125, -.026], [-.28, -.058], [-.29, .04], [-.15, .04], [-.1, .05]], .038, 0, .011).box('rubber', -.294, -.009, 0, .016, .102, .038, .05).guard(-.012, .062, .002, .032).trigger(.02, .003);
    g.part = 'irons'; g.box('steel', .15, .084, 0, .01, .012, .024); for (const s of [-1, 1]) g.box('steel', .15, .104, s * .012, .006, .034, .003); g.box('steel', .15, .1, 0, .004, .003, .024).box('steel', .38, .092, 0, .006, .024, .0035); g.part = 'body';
    g.part = 'mag'; g.cyl('brass', .1, .15, .052, .0205).cyl('red', .15, .175, .052, .0205, 0, .012);
    g.part = 'bolt'; g.box('steel', -.045, .088, 0, .02, .01, .01, .5);
    return { muzzle: [.405, .052], eject: [.05, .06, .02], iron: .106, front: [.38, .104], mount: [.0, .09], lh: [.21, .01], stock: .29, magAt: [.12, -.02], fat: 1 };
  },
  // Objets tenus en main ou posés au sol.
  ban(g) { g.cyl('cloth', -.04, .04, .0, .036, 0, .036, 20).cyl('white', -.0405, .0405, 0, .022, 0, .022, 14).cyl('dark', -.041, .041, 0, .009, 0, .009, 10); g.box('red', 0, .0365, 0, .034, .002, .011).box('red', 0, .0366, 0, .011, .002, .034); return ITEM; },
  kit(g) { g.prof('red', [[-.1, -.07], [.1, -.07], [.1, .05], [.09, .06], [-.09, .06], [-.1, .05]], .075, 0, .01).box('white', 0, -.005, .0378, .078, .026, .002).box('white', 0, -.005, .0378, .026, .078, .002).box('white', 0, -.005, -.0378, .078, .026, .002).box('white', 0, -.005, -.0378, .026, .078, .002).box('dark', 0, .078, 0, .07, .01, .016); for (const s of [-1, 1]) g.box('dark', s * .03, .068, 0, .01, .02, .016).box('steel', s * .055, .045, .039, .02, .022, .005); return ITEM; },
  frag(g) { const b = new THREE.SphereGeometry(.031, 16, 12); b.scale(1, 1.18, 1); g.add('green', b); for (let i = -2; i < 3; i++) { const t = new THREE.TorusGeometry(Math.sqrt(1 - (i / 3.4) ** 2) * .0312, .0012, 5, 18); t.rotateX(Q); t.translate(0, i * .0105, 0); g.add('dark', t); } g.add('steel', new THREE.CylinderGeometry(.011, .013, .018, 12).translate(0, .042, 0)); g.box('steel', .006, .053, 0, .03, .004, .012).box('steel', .024, .03, 0, .003, .05, .011, .16).ring('brass', -.018, .046, .011, .0014); return ITEM; },
  smoke(g) { g.add('steel', new THREE.CylinderGeometry(.026, .026, .1, 18)); for (const [m, y, h] of [['yellow', .016, .012], ['dark', -.049, .004], ['dark', .05, .004]]) g.add(m, new THREE.CylinderGeometry(.0268, .0268, h, 18).translate(0, y, 0)); g.add('steel', new THREE.CylinderGeometry(.01, .012, .018, 12).translate(0, .06, 0)); g.box('steel', .006, .071, 0, .03, .004, .012).box('steel', .029, .04, 0, .003, .062, .011, .06).ring('brass', -.018, .064, .011, .0014); return ITEM; },
  trap(g) { const r = new THREE.TorusGeometry(.13, .009, 7, 30); r.rotateX(Q); g.add('steel', r); for (let i = 0; i < 18; i++) { const a = i / 18 * P * 2, c = new THREE.ConeGeometry(.0085, .045, 5); c.rotateZ(-Math.cos(a) * -.5); c.rotateX(-Math.sin(a) * .5); c.translate(Math.cos(a) * .132, .024, Math.sin(a) * .132); g.add('bright', c); } g.add('dark', new THREE.CylinderGeometry(.045, .05, .012, 16).translate(0, .002, 0)); g.box('dark', 0, -.004, 0, .27, .006, .02).box('steel', 0, -.002, .15, .05, .016, .06).box('steel', 0, -.002, -.15, .05, .016, .06); return ITEM; },
  bomb(g) { for (const x of [-.034, 0, .034]) g.box('orange', 0, 0, x, .15, .045, .031); g.box('dark', .035, 0, 0, .016, .05, .108).box('dark', -.04, 0, 0, .016, .05, .108).box('poly', 0, .03, 0, .066, .02, .06).box('red', .008, .041, .0, .026, .003, .044).box('yellow', -.02, .041, .016, .008, .004, .008).box('green', -.02, .041, -.016, .008, .004, .008); g.cyl('red', -.06, .06, .024, .0022, .02, .0022, 6).cyl('blue', -.06, .06, .024, .0022, -.02, .0022, 6); return ITEM; },
  jet(g) { for (const s of [-1, 1]) { g.add('white', new THREE.CylinderGeometry(.07, .07, .32, 18).translate(s * .085, .04, 0)); g.add('white', new THREE.SphereGeometry(.07, 18, 9, 0, 6.3, 0, Q).translate(s * .085, .2, 0)); g.add('dark', new THREE.CylinderGeometry(.035, .062, .08, 14).translate(s * .085, -.16, 0)); g.add('blue', new THREE.CylinderGeometry(.0715, .0715, .03, 18).translate(s * .085, .1, 0)); } g.box('main', 0, .04, 0, .07, .24, .1).box('main', .05, .06, 0, .03, .3, .18).box('blue', -.04, .08, 0, .012, .05, .05); return ITEM; },
  grap(g) { g.prof('main', [[-.05, .03], [.14, .03], [.15, .045], [.14, .075], [-.04, .075], [-.055, .06]], .05, 0, .008).cyl('steel', .14, .24, .054, .017).cyl('dark', .02, .08, .015, .034, 0, .034, 20); g.prof('rubber', [[-.02, .03], [.016, .03], [.002, -.045], [-.01, -.08], [-.05, -.074], [-.042, -.03]], .03, 0, .007).guard(.016, .075, .012, .03).trigger(.04, .012).box('yellow', .05, .078, 0, .08, .004, .03);
    g.part = 'bolt'; g.cyl('bright', .22, .3, .054, .008); for (let i = 0; i < 3; i++) { const a = i / 3 * P * 2 + .5; for (const [y, z, l, r] of [[.016, -.3, .036, 1.1], [.036, -.286, .034, .1], [.045, -.266, .03, -.5]]) { const h = new THREE.CylinderGeometry(.0045, .0035, l, 7); h.rotateX(r); h.translate(0, y, z); h.rotateZ(a); h.translate(0, .054, 0); g.add('bright', h); } } return { ...ITEM, muzzle: [.3, .054], lh: [.09, .0], pistol: 1 }; },
  ...Object.fromEntries([['a_l', 'yellow', .0055, .02], ['a_m', 'green', .005, .034], ['a_c', 'red', .0095, .034], ['a_p', 'blue', .0062, .046], ['a_f', 'wood', 0, 0], ['a_o', 'orange', .02, .05]].map(([id, c, r, h]) => [id, g => {
    if (id === 'a_f') { for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * .016, y = i > 2 ? .016 : 0; g.cyl('wood', -.3, .26, y, .0035, x).cyl('bright', .26, .3, y, .007, x, .0008, 8); g.box('red', -.25, y + .009, x, .07, .016, .0014).box('red', -.25, y, x + .008, .07, .0014, .016); } g.box('dark', .0, .008, 0, .03, .034, .054); return ITEM; }
    g.box(c, 0, -.02, 0, .17, .075, .11).box('dark', 0, .019, 0, .174, .008, .114).box('dark', 0, -.02, .0556, .09, .03, .002).box('dark', 0, -.02, -.0556, .09, .03, .002); const n = id === 'a_o' ? 3 : 6, k = id === 'a_o' ? 1 : 3; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const x = (j - (k - 1) / 2) * r * 3.4, f = (i - (n - 1) / 2) * (id === 'a_o' ? .05 : .024); g.add(id === 'a_c' ? 'red' : 'brass', new THREE.CylinderGeometry(r, r, h, 9).translate(x, .022 + h / 2, -f)); if (id !== 'a_c') g.add(id === 'a_o' ? 'steel' : 'bright', new THREE.ConeGeometry(r, h * .5, 9).translate(x, .022 + h * 1.25, -f)); } return ITEM; }])),
  knife(g) {
    g.prof('rubber', [[-.06, .012], [.05, .014], [.05, -.012], [-.02, -.016], [-.06, -.014]], .022, 0, .006).box('steel', .055, 0, 0, .008, .05, .02).prof('bright', [[.058, .015], [.19, .017], [.235, .004], [.2, -.012], [.058, -.014]], .0045, 0, .0018); for (let i = 0; i < 8; i++) g.box('bright', .075 + i * .009, .018, 0, .005, .004, .004, .78);
    return { muzzle: [.2, 0], eject: [0, 0, 0], iron: 0, mount: [0, 0], lh: [0, 0], stock: 0, magAt: [0, 0], knife: 1 };
  },
};

let woodTex;
function woodMap() {
  if (woodTex) return woodTex;
  const n = 256, a = layer(n, 4, 4, 311), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, g = Math.sin((y / n * 14 + a[i] * 4) * 6.283) * .5 + .5, s = .62 + g * .22 + a[i] * .16; d[i * 4] = 206 * s; d[i * 4 + 1] = 122 * s; d[i * 4 + 2] = 66 * s; d[i * 4 + 3] = 255; }
  woodTex = new THREE.DataTexture(d, n, n); woodTex.colorSpace = THREE.SRGBColorSpace; woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping; woodTex.repeat.set(4, 9); woodTex.magFilter = THREE.LinearFilter; woodTex.minFilter = THREE.LinearMipmapLinearFilter; woodTex.generateMipmaps = true; woodTex.needsUpdate = true;
  return woodTex;
}

// Un jeu de matières par arme affichée : la lumière ambiante suit le porteur.
export function gunMaterials(probe, finish = 0, low = false) {
  const S = (p, grain = null, scale = 5) => { const m = new THREE.MeshStandardMaterial(p); return probe ? lit(m, { uProbe: probe, grain, scale }) : m; }, f = FINISHES[finish % FINISHES.length][1];
  return {
    steel: S({ color: '#3b3e42', metalness: .9, roughness: .46 }, 'metal'), dark: S({ color: '#0f1011', metalness: .3, roughness: .75 }, 'poly'),
    main: S({ color: f || '#25272a', metalness: f ? .15 : .55, roughness: f ? .66 : .52 }, 'metal'), tan: S({ color: f || '#8d7a58', metalness: .1, roughness: .62 }, 'metal'), poly: S({ color: '#1b1c1e', metalness: 0, roughness: .68 }, 'poly'), mag: S({ color: f && finish !== 4 ? f : '#232528', metalness: .4, roughness: .55 }, 'metal'),
    wood: S({ color: f && finish > 1 ? f : '#ffffff', map: f && finish > 1 ? null : woodMap(), metalness: 0, roughness: .42 }, 'poly'), rubber: S({ color: '#121314', metalness: 0, roughness: .9 }, 'poly'), brass: S({ color: '#c79a45', metalness: .9, roughness: .3 }),
    red: S({ color: '#a32b22', roughness: .6 }), green: S({ color: '#46523a', roughness: .72 }, 'poly'), orange: S({ color: '#c9682a', roughness: .7 }, 'poly'), yellow: S({ color: '#d9ac2e', roughness: .6 }, 'poly'), blue: S({ color: '#2f6fa3', roughness: .5 }, 'poly'), cloth: S({ color: '#e6e0d2', roughness: .95 }, 'cloth'), white: S({ color: '#f4f4ee', roughness: .6, emissive: '#6d6d66' }), bright: S({ color: '#c9ced2', metalness: .95, roughness: .28 }),
    lens: S({ color: '#1b2c3c', metalness: .95, roughness: .06, transparent: true, opacity: .9 }), clear: S({ color: '#a8c8d8', metalness: 0, roughness: .04, transparent: true, opacity: .1, depthWrite: false }),
  };
}

const optics = {
  reddot(g) { g.box('poly', .02, .006, 0, .05, .012, .026); g.cyl('main', -.012, .058, .03, .0185, 0, .0185, 24, true).cyl('dark', -.012, .058, .03, .0168, 0, .0168, 24, true); for (const f of [-.012, .058]) g.ring('main', f, .03, .0177, .0019); g.cyl('poly', .015, .03, .053, .006).pin('poly', .022, .03, .007, .012, .022); return { y: .03, f: .058, r: .0165 }; },
  holo(g) { g.box('main', .03, .007, 0, .082, .014, .032); for (const s of [-1, 1]) g.box('main', .05, .032, s * .0195, .034, .042, .004); g.box('main', .05, .054, 0, .038, .005, .043).box('main', .0, .02, 0, .026, .014, .03).box('dark', -.013, .02, .006, .002, .006, .006); return { y: .033, f: .05, r: .0175, square: 1 }; },
  acog(g) { g.box('main', .04, .006, 0, .06, .012, .024); g.cyl('main', -.03, .02, .036, .0175, 0, .0155).cyl('main', .02, .07, .036, .0145).cyl('main', .07, .115, .036, .0155, 0, .021); g.box('main', .045, .024, 0, .05, .02, .02).cyl('lens', .1152, .116, .036, .019).cyl('lens', -.031, -.0302, .036, .0145).box('red', .045, .052, 0, .05, .003, .006).pin('steel', .045, .036, .0065, .04); return { y: .036, f: .11, r: .015 }; },
  thermal(g) { for (const f of [-.01, .09]) g.box('steel', f, .007, 0, .022, .014, .03); g.prof('main', [[-.08, .014], [.15, .014], [.16, .024], [.16, .072], [.145, .084], [-.06, .084], [-.08, .07]], .05, 0, .007); g.cyl('main', .16, .215, .046, .0275).cyl('dark', .213, .217, .046, .0245).cyl('lens', .2165, .2175, .046, .0225); g.cyl('main', -.125, -.08, .046, .0195, 0, .0225).cyl('rubber', -.145, -.125, .046, .0215).cyl('lens', -.1462, -.1452, .046, .017); g.box('dark', .03, .0855, 0, .1, .003, .034).box('red', .1, .0875, .008, .008, .003, .006); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) g.box('dark', .0 + i * .02, .05, s * .0252, .008, .034, .002); g.cyl('steel', .05, .07, .094, .0095); return { y: .046, f: .2, r: .018 }; },
  scope(g) { for (const f of [-.02, .08]) { g.box('steel', f, .008, 0, .018, .016, .026); g.ring('steel', f, .036, .0165, .0036); } g.cyl('main', -.1, .19, .036, .0148).cyl('main', -.17, -.1, .036, .0215, 0, .0155).cyl('main', .19, .24, .036, .0155, 0, .0275).cyl('main', .24, .29, .036, .0275).cyl('lens', .2885, .2895, .036, .025).cyl('lens', -.1712, -.1702, .036, .0195).cyl('steel', .022, .042, .058, .0095).pin('steel', .032, .036, .009, .056); const t = new THREE.CylinderGeometry(.0105, .0105, .02, 16); t.translate(0, .06, -.032); g.add('steel', t); return { y: .036, f: .28, r: .02 }; },
};

const geoCache = new Map();
function geometry(id, optic, sup, lod = 0, skin = '') {
  const key = `${id}|${optic}|${sup}|${lod}|${skin}`; if (geoCache.has(key)) return geoCache.get(key);
  const g = new Gun(lod); g.sk = !!skin; const info = { ...MODELS[id](g) };
  g.part = 'body';
  if (sup && !info.knife && !info.fat && !info.bow && !['m870', 'benelli'].includes(id)) { const [f, y] = info.muzzle, L = info.pistol ? .13 : .17; g.cyl('dark', f - .02, f - .02 + L, y, info.pistol ? .0145 : .019); for (let i = 0; i < 3; i++) g.cyl('poly', f + .015 + i * .045, f + .02 + i * .045, y, info.pistol ? .0152 : .0198); info.muzzle = [f - .02 + L, y]; }
  if (optic && optic !== 'iron' && optics[optic]) {
    const [f, y] = info.mount, o = new Gun(lod), r = optics[optic](o), k = info.pistol ? .74 : 1;
    if (info.pistol && (id === 'glock' || id === 'm1911')) g.part = 'bolt';
    for (const [m, l] of Object.entries(o.parts.body)) for (const q of l) { q.scale(k, k, k); q.translate(0, y, -f); g.add(m, q); }
    if (info.side) g.box('steel', f + .02, y - .012, -.02, .06, .03, .004).box('steel', f + .02, y, -.01, .05, .004, .024);
    info.sight = [f + r.f * k, y + r.y * k, r.r * k, r.square]; info.eye = y + r.y * k;
  } else info.eye = info.iron;
  const out = { info, parts: {}, moves: skin && !info.item ? addParts(skin, g, info, outline(g.parts)) : [] };
  for (const [p, mats] of Object.entries(g.parts)) { out.parts[p] = {}; for (const [m, l] of Object.entries(mats)) out.parts[p][m] = mergeGeometries(l.map(q => { const c = q.clone(); for (const a of Object.keys(c.attributes)) if (!['position', 'normal', 'uv', 'wear'].includes(a)) c.deleteAttribute(a); if (!c.attributes.wear) c.setAttribute('wear', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count), 1)); return c; })); }
  geoCache.set(key, out);
  return out;
}

// Arme d'un autre joueur : un seul objet, une seule matière, couleurs portées par les sommets.
const TINT = { steel: '#4c5054', dark: '#0f1011', main: '#33363a', tan: '#a08c66', poly: '#232527', mag: '#2f3235', wood: '#80502e', rubber: '#121314', brass: '#b08a40', red: '#a32b22', green: '#46523a', orange: '#c9682a', yellow: '#d9ac2e', blue: '#2f6fa3', cloth: '#e6e0d2', white: '#f4f4ee', bright: '#b9bec2', lens: '#16242f' }, mono = new Map();
const REST = { kick: 0, ads: 0, eq: 1, sway: [0, 0] }, still = new THREE.Object3D(), N3 = new THREE.Matrix3(), va = new THREE.Vector3();
export function gunMono(id, optic, sup, fin, lod, skin = '') {
  const key = [id, optic, sup, skin ? '' : fin, lod, skin].join('|'); if (mono.has(key)) return mono.get(key);
  const { info, parts, moves } = geometry(id, optic, sup, lod, skin), f = FINISHES[fin % FINISHES.length][1], P = [], N = [], C = []; if (skin) return monoSkin(key, info, parts, moves);
  for (const [p, ms] of Object.entries(parts)) { if (p === 'irons' && info.sight) continue; for (const [m, g] of Object.entries(ms)) { if (m === 'clear') continue; const c = new THREE.Color(f && (m === 'main' || m === 'tan' || m === 'mag' && fin !== 4 || m === 'wood' && fin > 1) ? f : TINT[m] || TINT.steel), a = g.attributes; for (let i = 0; i < a.position.count; i++) { P.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); N.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); C.push(c.r, c.g, c.b); } } }
  const o = { info, g: weldGeometry([['position', new Float32Array(P), 3, 8192], ['normal', new Float32Array(N), 3, 256], ['color', new Float32Array(C), 3, 0]], P.length / 3) }; mono.set(key, o); return o;
}

// Avec un skin : pièces mobiles figées dans une pose, et rôle de chaque sommet (motif, métal, sombre, lumière).
function monoSkin(key, info, parts, moves) {
  const P = [], N = [], K = []; for (const [p, ms] of Object.entries(parts)) {
    if (p === 'irons' && info.sight) continue; const mv = moves.find(m => m.part === p); still.position.set(0, 0, 0); still.rotation.set(0, 0, 0, 'XYZ'); still.scale.setScalar(1); if (mv) { still.position.set(mv.at[0], mv.at[1], -mv.at[2]); mv.move(still, 1.3, REST); } still.updateMatrix(); N3.getNormalMatrix(still.matrix);
    for (const [m, g] of Object.entries(ms)) { if (m === 'clear') continue; const a = g.attributes, r = roleOf(m); for (let i = 0; i < a.position.count; i++) { va.fromBufferAttribute(a.position, i).applyMatrix4(still.matrix); P.push(va.x, va.y, va.z); va.fromBufferAttribute(a.normal, i).applyMatrix3(N3).normalize(); N.push(va.x, va.y, va.z); K.push(r); } }
  }
  const o = { info, g: weldGeometry([['position', new Float32Array(P), 3, 8192], ['normal', new Float32Array(N), 3, 256], ['rk', new Float32Array(K), 1, 0]], P.length / 3) }; mono.set(key, o); return o;
}

export function buildGun(id, { optic = 'iron', sup = 0, mats, shadow = true, skin = '' } = {}) {
  const { info, parts, moves } = geometry(id, optic, sup, 0, skin), root = new THREE.Group(), o = { root, info, id, optic, skin };
  for (const [p, ms] of Object.entries(parts)) {
    const grp = new THREE.Group(); grp.name = p; o[p] = grp; root.add(grp);
    for (const [m, g] of Object.entries(ms)) { const mesh = new THREE.Mesh(g, mats[m] || mats.steel); mesh.castShadow = shadow; mesh.receiveShadow = false; grp.add(mesh); }
  }
  if (o.irons && info.sight) o.irons.visible = false;
  if (skin) {                                                          // pièces mobiles et particules du skin
    for (const m of moves) o[m.part]?.position.set(m.at[0], m.at[1], -m.at[2]); o.tick = (t, k) => { for (const m of moves) if (o[m.part]) m.move(o[m.part], t, k); }; o.tick(0, REST); const e = motes(skin, info); if (e) { o.motes = e; root.add(e); }
  }
  return o;
}

// ---- réticules -----------------------------------------------------------
export function drawReticle(c, n, style, color, w = 1) {
  const m = n / 2, u = n / 128; c.strokeStyle = c.fillStyle = color; c.lineWidth = 2.4 * u * w; c.lineCap = 'round';
  const dot = r => { c.beginPath(); c.arc(m, m, r * u, 0, P * 2); c.fill(); }, line = (...p) => { c.beginPath(); c.moveTo(m + p[0] * u, m + p[1] * u); for (let i = 2; i < p.length; i += 2) c.lineTo(m + p[i] * u, m + p[i + 1] * u); c.stroke(); };
  if (style === 0) dot(4.4 * w);
  if (style === 1) { dot(3 * w); c.beginPath(); c.arc(m, m, 30 * u, 0, P * 2); c.stroke(); for (let i = 0; i < 4; i++) { const a = i * Q; line(Math.cos(a) * 30, Math.sin(a) * 30, Math.cos(a) * 38, Math.sin(a) * 38); } }
  if (style === 2) { for (let i = 0; i < 4; i++) { const a = i * Q; line(Math.cos(a) * 8, Math.sin(a) * 8, Math.cos(a) * 32, Math.sin(a) * 32); } dot(1.8 * w); }
  if (style === 3) { line(-13, 13, 0, 0, 13, 13); line(0, 20, 0, 34); }
  if (style === 4) { line(-34, 0, -8, 0); line(8, 0, 34, 0); line(0, 8, 0, 34); dot(2.4 * w); }
}
const retCache = new Map();
export function reticleTexture(style, color) {
  const id = style + color; if (retCache.has(id)) return retCache.get(id);
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.shadowColor = color; x.shadowBlur = 9; drawReticle(x, 256, style, color); drawReticle(x, 256, style, color);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; retCache.set(id, t); return t;
}
