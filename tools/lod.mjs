// Versions allégées des objets scannés, vues de loin : node tools/lod.mjs <dossier avec node_modules/meshoptimizer>
// Ajoute à chaque fichier public/mdl/*.bin deux listes de triangles (f1, f2) qui réutilisent les mêmes sommets.
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { fileURLToPath, pathToFileURL } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), req = createRequire(path.join(path.resolve(process.argv[2]), 'x.js')), { MeshoptSimplifier: S } = await import(pathToFileURL(req.resolve('meshoptimizer/simplifier'))).then(m => m.MeshoptSimplifier ? m : m.default); await S.ready;
const dir = path.join(root, 'public/mdl'); let a = 0, b = 0, c = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.bin'))) {
  const buf = fs.readFileSync(path.join(dir, f)), n = buf.readUInt32LE(0), h = JSON.parse(buf.subarray(4, 4 + n)), out = []; let o = 4 + n;
  for (const p of h.parts) {
    const vs = p.nv * 14 + (p.nv % 2 ? 2 : 0), is = Math.ceil(p.ni / 2) * 4, V = buf.subarray(o, o + vs), P = new Float32Array(p.nv * 3), A = new Float32Array(p.nv * 5); o += vs; const I = new Uint32Array(p.ni); for (let i = 0; i < p.ni; i++) I[i] = buf.readUInt16LE(o + i * 2);
    out.push(V, buf.subarray(o, o + is)); o += is; for (const k of [p.f1, p.f2]) o += Math.ceil((k || 0) / 2) * 4;
    for (let i = 0; i < p.nv; i++) { const q = i * 14; P[i * 3] = V.readInt16LE(q) * h.s; P[i * 3 + 1] = V.readUInt16LE(q + 2) * h.s; P[i * 3 + 2] = V.readInt16LE(q + 4) * h.s; for (let e = 0; e < 3; e++) A[i * 5 + e] = V.readInt8(q + 6 + e) / 127; A[i * 5 + 3] = V.readUInt16LE(q + 10) / 65535 * p.us; A[i * 5 + 4] = V.readUInt16LE(q + 12) / 65535 * p.us; }
    const cut = (k, err) => { const want = Math.max(12, Math.round(p.ni / 3 * k)) * 3; if (want >= p.ni) return I; let r = S.simplifyWithAttributes(I, P, 3, A, 5, [.12, .12, .12, .25, .25], null, want, err, [])[0]; if (r.length > want * 1.3) r = S.simplifyWithAttributes(I, P, 3, A, 5, [.08, .08, .08, .12, .12], null, want, err * 1.6, ['Permissive'])[0]; if (r.length > want * 1.3) r = S.simplifySloppy(I, P, 3, null, want, err)[0]; return r.length ? r : I; };
    const one = p.alpha ? I : cut(.3, .03), two = p.alpha ? I : cut(.1, .1); p.f1 = one.length; p.f2 = two.length; a += p.ni; b += one.length; c += two.length;
    for (const l of [one, two]) { const q = Buffer.alloc(Math.ceil(l.length / 2) * 4); l.forEach((v, i) => q.writeUInt16LE(v, i * 2)); out.push(q); }
  }
  const t = Buffer.from(JSON.stringify(h)), pad = Buffer.alloc((4 - t.length % 4) % 4, 32), len = Buffer.alloc(4); len.writeUInt32LE(t.length + pad.length); fs.writeFileSync(path.join(dir, f), Buffer.concat([len, t, pad, ...out])); if (/covered|boulder|lamp_01|aircon/.test(f)) console.log(f, h.parts.map(p => [p.ni / 3, p.f1 / 3, p.f2 / 3].join(' → ')).join(' | '));
}
console.log('total', a / 3, '→', b / 3, '→', c / 3, 'triangles');
