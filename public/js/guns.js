// Armes modelées en code. Mesures en mètres ; f = vers le canon, y = vers le haut, x = vers la droite.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './light.js';
import { layer } from './textures.js';
import { weldGeometry } from './quality.js';

const P = Math.PI, Q = P / 2;
export const FINISHES = [['Noir mat', null], ['Désert', '#b49a6c'], ['Forêt', '#56633f'], ['Arctique', '#d5dadb'], ['Bronze', '#8a5a34'], ['Rouge', '#96352a']];
export const OPTICS = { iron: ['Mire métallique', 1.25], reddot: ['Point rouge', 1.35], holo: ['Holographique', 1.35], acog: ['Lunette 4×', 3.4], scope: ['Lunette 8×', 7] };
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
    main: S({ color: f || '#25272a', metalness: f ? .15 : .55, roughness: f ? .66 : .52 }, 'metal'), poly: S({ color: '#1b1c1e', metalness: 0, roughness: .68 }, 'poly'), mag: S({ color: f && finish !== 4 ? f : '#232528', metalness: .4, roughness: .55 }, 'metal'),
    wood: S({ color: f && finish > 1 ? f : '#ffffff', map: f && finish > 1 ? null : woodMap(), metalness: 0, roughness: .42 }, 'poly'), rubber: S({ color: '#121314', metalness: 0, roughness: .9 }, 'poly'), brass: S({ color: '#c79a45', metalness: .9, roughness: .3 }),
    red: S({ color: '#a32b22', roughness: .6 }), white: S({ color: '#f4f4ee', roughness: .6, emissive: '#6d6d66' }), bright: S({ color: '#c9ced2', metalness: .95, roughness: .28 }),
    lens: S({ color: '#1b2c3c', metalness: .95, roughness: .06, transparent: true, opacity: .9 }), clear: S({ color: '#a8c8d8', metalness: 0, roughness: .04, transparent: true, opacity: .1, depthWrite: false }),
  };
}

const optics = {
  reddot(g) { g.box('poly', .02, .006, 0, .05, .012, .026); g.cyl('main', -.012, .058, .03, .0185, 0, .0185, 24, true).cyl('dark', -.012, .058, .03, .0168, 0, .0168, 24, true); for (const f of [-.012, .058]) g.ring('main', f, .03, .0177, .0019); g.cyl('poly', .015, .03, .053, .006).pin('poly', .022, .03, .007, .012, .022); return { y: .03, f: .058, r: .0165 }; },
  holo(g) { g.box('main', .03, .007, 0, .082, .014, .032); for (const s of [-1, 1]) g.box('main', .05, .032, s * .0195, .034, .042, .004); g.box('main', .05, .054, 0, .038, .005, .043).box('main', .0, .02, 0, .026, .014, .03).box('dark', -.013, .02, .006, .002, .006, .006); return { y: .033, f: .05, r: .0175, square: 1 }; },
  acog(g) { g.box('main', .04, .006, 0, .06, .012, .024); g.cyl('main', -.03, .02, .036, .0175, 0, .0155).cyl('main', .02, .07, .036, .0145).cyl('main', .07, .115, .036, .0155, 0, .021); g.box('main', .045, .024, 0, .05, .02, .02).cyl('lens', .1152, .116, .036, .019).cyl('lens', -.031, -.0302, .036, .0145).box('red', .045, .052, 0, .05, .003, .006).pin('steel', .045, .036, .0065, .04); return { y: .036, f: .11, r: .015 }; },
  scope(g) { for (const f of [-.02, .08]) { g.box('steel', f, .008, 0, .018, .016, .026); g.ring('steel', f, .036, .0165, .0036); } g.cyl('main', -.1, .19, .036, .0148).cyl('main', -.17, -.1, .036, .0215, 0, .0155).cyl('main', .19, .24, .036, .0155, 0, .0275).cyl('main', .24, .29, .036, .0275).cyl('lens', .2885, .2895, .036, .025).cyl('lens', -.1712, -.1702, .036, .0195).cyl('steel', .022, .042, .058, .0095).pin('steel', .032, .036, .009, .056); const t = new THREE.CylinderGeometry(.0105, .0105, .02, 16); t.translate(0, .06, -.032); g.add('steel', t); return { y: .036, f: .28, r: .02 }; },
};

const geoCache = new Map();
function geometry(id, optic, sup, lod = 0) {
  const key = `${id}|${optic}|${sup}|${lod}`; if (geoCache.has(key)) return geoCache.get(key);
  const g = new Gun(lod), info = { ...MODELS[id](g) };
  g.part = 'body';
  if (sup && !info.knife && id !== 'm870') { const [f, y] = info.muzzle, L = info.pistol ? .13 : .17; g.cyl('dark', f - .02, f - .02 + L, y, info.pistol ? .0145 : .019); for (let i = 0; i < 3; i++) g.cyl('poly', f + .015 + i * .045, f + .02 + i * .045, y, info.pistol ? .0152 : .0198); info.muzzle = [f - .02 + L, y]; }
  if (optic && optic !== 'iron' && optics[optic]) {
    const [f, y] = info.mount, o = new Gun(lod), r = optics[optic](o), k = info.pistol ? .74 : 1;
    if (info.pistol && id === 'glock') g.part = 'bolt';
    for (const [m, l] of Object.entries(o.parts.body)) for (const q of l) { q.scale(k, k, k); q.translate(0, y, -f); g.add(m, q); }
    if (info.side) g.box('steel', f + .02, y - .012, -.02, .06, .03, .004).box('steel', f + .02, y, -.01, .05, .004, .024);
    info.sight = [f + r.f * k, y + r.y * k, r.r * k, r.square]; info.eye = y + r.y * k;
  } else info.eye = info.iron;
  const out = { info, parts: {} };
  for (const [p, mats] of Object.entries(g.parts)) { out.parts[p] = {}; for (const [m, l] of Object.entries(mats)) out.parts[p][m] = mergeGeometries(l.map(q => { const c = q.clone(); for (const a of Object.keys(c.attributes)) if (!['position', 'normal', 'uv', 'wear'].includes(a)) c.deleteAttribute(a); if (!c.attributes.wear) c.setAttribute('wear', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count), 1)); return c; })); }
  geoCache.set(key, out);
  return out;
}

// Arme d'un autre joueur : un seul objet, une seule matière, couleurs portées par les sommets.
const TINT = { steel: '#4c5054', dark: '#0f1011', main: '#33363a', poly: '#232527', mag: '#2f3235', wood: '#80502e', rubber: '#121314', brass: '#b08a40', red: '#a32b22', white: '#f4f4ee', bright: '#b9bec2', lens: '#16242f' }, mono = new Map();
export function gunMono(id, optic, sup, fin, lod) {
  const key = [id, optic, sup, fin, lod].join('|'); if (mono.has(key)) return mono.get(key);
  const { info, parts } = geometry(id, optic, sup, lod), f = FINISHES[fin % FINISHES.length][1], P = [], N = [], C = [];
  for (const [p, ms] of Object.entries(parts)) { if (p === 'irons' && info.sight) continue; for (const [m, g] of Object.entries(ms)) { if (m === 'clear') continue; const c = new THREE.Color(f && (m === 'main' || m === 'mag' && fin !== 4 || m === 'wood' && fin > 1) ? f : TINT[m] || TINT.steel), a = g.attributes; for (let i = 0; i < a.position.count; i++) { P.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); N.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); C.push(c.r, c.g, c.b); } } }
  const o = { info, g: weldGeometry([['position', new Float32Array(P), 3, 8192], ['normal', new Float32Array(N), 3, 256], ['color', new Float32Array(C), 3, 0]], P.length / 3) }; mono.set(key, o); return o;
}

export function buildGun(id, { optic = 'iron', sup = 0, mats, shadow = true } = {}) {
  const { info, parts } = geometry(id, optic, sup), root = new THREE.Group(), o = { root, info, id, optic };
  for (const [p, ms] of Object.entries(parts)) {
    const grp = new THREE.Group(); grp.name = p; o[p] = grp; root.add(grp);
    for (const [m, g] of Object.entries(ms)) { const mesh = new THREE.Mesh(g, mats[m] || mats.steel); mesh.castShadow = shadow; mesh.receiveShadow = false; grp.add(mesh); }
  }
  if (o.irons && info.sight) o.irons.visible = false;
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
