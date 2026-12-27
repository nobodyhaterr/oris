// Calcule la lumière indirecte des maps et l'écrit dans public/lm.
//   node tools/bake.mjs <dossier contenant node_modules/three> [rayons] [map…]
// Le vrai code du jeu construit la géométrie ; tools/bake.c trace les rayons (compilé à la volée avec gcc).
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process'; import { pathToFileURL } from 'url';
const root = path.resolve(import.meta.dirname, '..'), dep = path.resolve(process.argv[2]), rays = +(process.argv[3] || 256), only = process.argv.slice(4), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oris-bake-'));
fs.cpSync(path.join(root, 'public/js'), path.join(tmp, 'js'), { recursive: true }); fs.symlinkSync(path.join(dep, 'node_modules'), path.join(tmp, 'node_modules')); fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
execFileSync('gcc', ['-O3', '-march=native', '-ffast-math', '-fopenmp', path.join(root, 'tools/bake.c'), '-o', path.join(tmp, 'bake'), '-lm'], { stdio: 'inherit' });
const maps = JSON.parse(execFileSync('python3', ['-B', '-c', 'import json,maps; m=maps.all_maps(); print(json.dumps(m if isinstance(m,dict) else {x["id"]:x for x in m}))'], { cwd: root, maxBuffer: 1 << 28 }));
const THREE = await import(pathToFileURL(path.join(tmp, 'js', 'quality.js')).href).then(() => import(pathToFileURL(path.join(dep, 'node_modules/three/build/three.module.js')).href)); globalThis.document ||= undefined;
const { World, SKIES } = await import(pathToFileURL(path.join(tmp, 'js', 'world.js')).href);
// teinte moyenne réelle de chaque matière
const { parseModel, modelNames } = await import(pathToFileURL(path.join(tmp, 'js', 'models.js')).href), scan = {};
const mean = JSON.parse(execFileSync('python3', ['-I', '-c', `
import glob,json,os,sys
import numpy as np
from PIL import Image
o={}
for f in glob.glob(sys.argv[1]+'/public/tex/*_c.webp'):
    a=np.asarray(Image.open(f).convert('RGB').resize((64,64),Image.BOX),np.float32)/255; o[os.path.basename(f)[:-7]]=[float(v) for v in np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4).mean((0,1))]
print(json.dumps(o))`, root])); Object.assign(mean, { tile: [.42, .37, .29], panel: [.71, .71, .71], hull: mean.metal, fir: [.07, .1, .035], foliage: [.13, .16, .05], frond: [.18, .22, .07], blade: [.12, .18, .05], cuve: [.5, .5, .5], champ: [.5, .5, .5], ecran: [.10, .24, .26], paint: [.7, .7, .7], water: [.05, .08, .09], glass: [.2, .2, .2], glow: [1, 1, 1] });
function skyGrid(k) {
  if (!k.img) return Array(128 * 64 * 3).fill(0);                                                  // photo du ciel ramenée à 128 x 64
  const f = JSON.parse(execFileSync('python3', ['-I', '-c', `
import json,sys
import numpy as np
from PIL import Image
a=np.asarray(Image.open(sys.argv[1]).convert('RGB'),np.float32)/255; a=a*a; h,w,_=a.shape; n=round(h*180/100); q=np.zeros((n,w,3),np.float32); q[:h]=a; q[h:]=a[int(h*.88):int(h*.9)].mean((0,1)); q=q[:n//64*64].reshape(64,n//64,128,w//128,3).mean((1,3)); print(json.dumps(q.ravel().tolist()))`, path.join(root, 'public/sky', k.img + '_s.webp')], { maxBuffer: 1 << 28 })); return f.map(v => v * k.k);
}
fs.mkdirSync(path.join(root, 'public/lm'), { recursive: true });
for (const map of Object.values(maps)) {
  if (only.length && !only.includes(map.id)) continue; const t0 = Date.now(); for (const n of modelNames(map)) { const b = fs.readFileSync(path.join(root, 'public/mdl', n + '.bin')); for (const p of parseModel(n, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)).parts) scan['@' + p.id] = p; } const w = new World(null, map, { tex: 512 }), S = SKIES[map.sky]; w.gather(); const A = w.atlas, tris = [], verts = new Float32Array(w.nv * 6);
  for (const [name, b] of w.buf) {
    const m = scan[name]?.mean || mean[name] || mean.concrete, clear = ['glass', 'paint', 'water', 'cuve', 'champ'].includes(name), N = b.l.length;
    for (let i = 0; i < N; i++) if (b.v[i] >= 0) for (let q = 0; q < 3; q++) { verts[b.v[i] * 6 + q] = b.p[i * 3 + q]; verts[b.v[i] * 6 + 3 + q] = b.n[i * 3 + q]; }
    if (!clear) for (let i = 0; i < N; i += 3) { const c = [0, 1, 2].map(q => Math.min(.88, b.c[i * 3 + q] * m[q])); tris.push(...b.p.slice(i * 3, i * 3 + 9), ...c, scan[name]?.alpha ? .5 : { fir: .5, foliage: .55, frond: .45, blade: .3, cloth: .999 }[name] || 1, name === 'glow' ? .8 : name === 'ecran' ? 1 : 0); }
  }
  const L = map.lights.map(([x, y, z, c, p, d]) => { const q = new THREE.Color(c), k = p * S.lamp * 2.2; return [x, y, z, q.r * k, q.g * k, q.b * k, d * 1.25]; }), sun = w.sunDir, sc = new THREE.Color(S.sunCol), top = Math.max(...map.boxes.map(b => b[1] + b[4])) + 1.5, st = map.hx > 100 ? 3 : 1.5, sy = 1.25;
  const vol = [-map.hx - 2, .5, -map.hz - 2, st, sy, st, Math.ceil((map.hx * 2 + 4) / st) + 1, Math.min(9, Math.ceil(top / sy) + 1), Math.ceil((map.hz * 2 + 4) / st) + 1], sky = skyGrid(S), H = new Int32Array([tris.length / 14, L.length, 128, 64, w.charts.length, A.w, A.h, w.nv, vol[6], vol[7], vol[8], 0]), F = new Float32Array([sun.x, sun.y, sun.z, sc.r * S.sunPow, sc.g * S.sunPow, sc.b * S.sunPow, ...vol.slice(0, 6)]), ch = Buffer.alloc(w.charts.length * 64);
  w.charts.forEach((c, i) => { [...c.o, ...c.a, ...c.e, ...c.n].forEach((v, j) => ch.writeFloatLE(v, i * 64 + j * 4)); [c.w, c.h, c.x, c.y].forEach((v, j) => ch.writeInt32LE(v, i * 64 + 48 + j * 4)); });
  const B = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength); fs.writeFileSync(path.join(tmp, 'in.bin'), Buffer.concat([B(H), B(F), B(new Float32Array(tris)), B(new Float32Array(L.flat())), B(new Float32Array(sky)), ch, B(verts)]));
  console.log(map.id, `image ${A.w} x ${A.h}, ${w.charts.length} surfaces`); execFileSync(path.join(tmp, 'bake'), [path.join(tmp, 'in.bin'), path.join(tmp, 'out.bin'), String(rays)], { stdio: 'inherit' });
  execFileSync('python3', ['-I', path.join(root, 'tools/bake_pack.py'), path.join(tmp, 'out.bin'), path.join(root, 'public/lm', map.id), String(A.w), String(A.h), String(w.nv), String(A.hash), JSON.stringify(vol)], { stdio: 'inherit' }); console.log(' ', ((Date.now() - t0) / 1000).toFixed(1), 's');
}
fs.rmSync(tmp, { recursive: true });
