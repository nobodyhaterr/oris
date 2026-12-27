// Transforme un volume décrit par une distance signée en surface lisse (filet de surface : un sommet par cube traversé).
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const capsule = (x, y, z, a, b, r0, r1) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.max(0, Math.min(1, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz))); return Math.hypot(px - ux * t, py - uy * t, pz - uz * t) - (r0 + (r1 - r0) * t); };
export const slab = (x, y, z, hx, hy, hz, r) => { const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r; };

// f(x, y, z) : distance signée. Renvoie { p, n, i } : positions, normales et triangles.
export function skin(f, min, max, h, smooth = true) {
  const [nx, ny, nz] = max.map((v, k) => Math.ceil((v - min[k]) / h) + 1), D = new Float32Array(nx * ny * nz), at = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [], sy = nx, sz = nx * ny;
  for (let z = 0, q = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, q++) D[q] = f(min[0] + x * h, min[1] + y * h, min[2] + z * h);
  const C = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const q = z * sz + y * sy + x; let m = 0; for (let k = 0; k < 8; k++) if (D[q + C[k]] < 0) m++; if (!m || m === 8) continue; let a = 0, b = 0, c = 0, n = 0;
    for (const [u, v] of E) { const du = D[q + C[u]], dv = D[q + C[v]]; if (du < 0 === dv < 0) continue; const t = du / (du - dv); a += (u & 1) + ((v & 1) - (u & 1)) * t; b += (u >> 1 & 1) + ((v >> 1 & 1) - (u >> 1 & 1)) * t; c += (u >> 2) + ((v >> 2) - (u >> 2)) * t; n++; }
    at[q] = P.length / 3; P.push(min[0] + (x + a / n) * h, min[1] + (y + b / n) * h, min[2] + (z + c / n) * h);
  }
  const quad = (a, b, c, d, s) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; s ? I.push(a, b, c, b, d, c) : I.push(a, c, b, b, c, d); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const q = z * sz + y * sy + x, s = D[q] < 0; if (s !== D[q + 1] < 0) quad(at[q - sy - sz], at[q - sz], at[q - sy], at[q], s); if (s !== D[q + sy] < 0) quad(at[q - 1 - sz], at[q - 1], at[q - sz], at[q], s); if (s !== D[q + sz] < 0) quad(at[q - 1 - sy], at[q - sy], at[q - 1], at[q], s); }
  const N = new Float32Array(P.length), e = h * .4; if (smooth) for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2], a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(a, b, c) || 1; N[i] = a / l; N[i + 1] = b / l; N[i + 2] = c / l; }
  return { p: new Float32Array(P), n: N, i: P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I) };
}
