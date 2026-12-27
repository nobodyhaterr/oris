// Creux et arêtes d'une arme : l'arme est remplie de petits cubes, puis floutée. La densité lue à la surface dit si l'on est
// sur une arête (peu de matière autour : usure claire) ou dans un creux (beaucoup de matière : ombre et crasse).
const blur = (a, nx, ny, nz, r) => {                                    // moyenne glissante selon les trois axes
  const w = 1 / (2 * r + 1), o = new Float32Array(Math.max(nx, ny, nz)), run = (n, i0, d) => { let s = 0; for (let i = -r; i <= r; i++) s += i >= 0 && i < n ? a[i0 + i * d] : 0; for (let i = 0; i < n; i++) { o[i] = s * w; s += (i + r + 1 < n ? a[i0 + (i + r + 1) * d] : 0) - (i - r >= 0 ? a[i0 + (i - r) * d] : 0); } for (let i = 0; i < n; i++) a[i0 + i * d] = o[i]; };
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) run(nx, (z * ny + y) * nx, 1); for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) run(ny, z * ny * nx + x, nx); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) run(nz, y * nx + x, nx * ny);
};

// list : sommets de pièces fermées, non indexées (neuf nombres par triangle). Renvoie { d (part pleine de chaque cube), nx, ny, nz, min, step }.
export function fill(list, step = .0032, pad = 5) {
  const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const p of list) { for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; } }
  const min = lo.map(v => v - step * pad), [nx, ny, nz] = lo.map((v, k) => Math.ceil((hi[k] - v) / step) + pad * 2), Y = ny * 2, Z = nz * 2, h = step / 2, rays = new Map(), e0 = .00137, e1 = .00093;
  for (const p of list) {
    for (let i = 0; i < p.length; i += 9) {
      const ay = (p[i + 1] - min[1]) / h - .5 + e0, az = (p[i + 2] - min[2]) / h - .5 + e1, by = (p[i + 4] - min[1]) / h - .5 + e0, bz = (p[i + 5] - min[2]) / h - .5 + e1, cy = (p[i + 7] - min[1]) / h - .5 + e0, cz = (p[i + 8] - min[2]) / h - .5 + e1, A = (by - ay) * (cz - az) - (bz - az) * (cy - ay); if (Math.abs(A) < 1e-9) continue;
      const s = A > 0 ? -1 : 1, z0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))), z1 = Math.min(Z - 1, Math.floor(Math.max(az, bz, cz))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(Y - 1, Math.floor(Math.max(ay, by, cy)));
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) { const u = ((y - ay) * (cz - az) - (z - az) * (cy - ay)) / A, v = ((by - ay) * (z - az) - (bz - az) * (y - ay)) / A; if (u < 0 || v < 0 || u + v > 1) continue; const k = z * Y + y, x = (p[i] + (p[i + 3] - p[i]) * u + (p[i + 6] - p[i]) * v - min[0]) / step, l = rays.get(k); l ? l.push([x, s]) : rays.set(k, [[x, s]]); }
    }
  }
  const d = new Float32Array(nx * ny * nz); for (const [k, l] of rays) { l.sort((a, b) => a[0] - b[0]); const o = ((k / Y >> 1) * ny + (k % Y >> 1)) * nx; let n = 0, from = 0; for (const [x, s] of l) { const was = n > 0; n += s; if (n > 0 && !was) from = x; else if (was && n <= 0) for (let i = Math.max(0, Math.floor(from)); i < Math.min(nx, Math.ceil(x)); i++) d[o + i] += .25 * Math.max(0, Math.min(x, i + 1) - Math.max(from, i)); } } return { d, nx, ny, nz, min, step };
}

export function bake(list, step) {
  const { d, nx, ny, nz, min, step: h } = fill(list, step), b = d.slice(); blur(d, nx, ny, nz, 1); blur(d, nx, ny, nz, 1); blur(b, nx, ny, nz, 3); blur(b, nx, ny, nz, 3);
  const o = new Uint8Array(d.length * 2); for (let i = 0; i < d.length; i++) { o[i * 2] = d[i] * 255; o[i * 2 + 1] = b[i] * 255; } return { o, nx, ny, nz, min, step: h };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = e => { const r = bake(e.data.list, e.data.step); self.postMessage({ id: e.data.id, ...r }, [r.o.buffer]); };
