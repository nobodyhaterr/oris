// Collisions et rayons contre les boîtes de la map (mêmes calculs que world.py).
const CELL = 4;
const key = (x, z) => (x + 512) * 1024 + (z + 512);

// Terrain : grille de hauteurs (cm), chaque case coupée en deux triangles.
class Relief {
  constructor(d, hx, hz) {
    this.s = d.s; this.n = d.nx; this.m = d.nz; this.hx = hx; this.hz = hz; this.low = d.wade; this.raw = Float32Array.from(d.h, v => v / 100); this.H = this.raw.map(v => Math.max(d.wade, v)); this.top = new Map(); const k = CELL / d.s;
    for (let cz = Math.floor(-hz / CELL); cz <= Math.floor(hz / CELL); cz++) for (let cx = Math.floor(-hx / CELL); cx <= Math.floor(hx / CELL); cx++) {
      const i0 = Math.trunc((cx * CELL + hx) / d.s), j0 = Math.trunc((cz * CELL + hz) / d.s); let t = d.wade; for (let j = Math.max(0, j0); j < Math.min(this.m, j0 + k + 2); j++) for (let i = Math.max(0, i0); i < Math.min(this.n, i0 + k + 2); i++) t = Math.max(t, this.H[j * this.n + i]); this.top.set(key(cx, cz), t);
    }
  }
  h(x, z, H = this.H) {
    const fx = (x + this.hx) / this.s, fz = (z + this.hz) / this.s, i = Math.min(this.n - 2, Math.max(0, fx | 0)), j = Math.min(this.m - 2, Math.max(0, fz | 0)), u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j)), k = j * this.n + i;
    if (u + v <= 1) { const a = H[k]; return a + (H[k + 1] - a) * u + (H[k + this.n] - a) * v; }
    const a = H[k + this.n + 1]; return a + (H[k + this.n] - a) * (1 - u) + (H[k + 1] - a) * (1 - v);
  }
  // Première distance entre a et b où le rayon passe sous le terrain, sinon -1.
  cross(ox, oy, oz, dx, dy, dz, a, b, c) {
    if (Math.min(oy + dy * a, oy + dy * b) > (this.top.get(c) ?? this.low)) return -1;
    const n = Math.max(1, ((b - a) / 1.5 | 0) + 1); let p = oy + dy * a - this.h(ox + dx * a, oz + dz * a), pt = a; if (p < -.02) return a;
    for (let i = 1; i <= n; i++) { const t = a + (b - a) * i / n, q = oy + dy * t - this.h(ox + dx * t, oz + dz * t); if (q < 0) return pt + (t - pt) * Math.max(0, p) / (Math.max(0, p) - q); p = q; pt = t; }
    return -1;
  }
}

export class Physics {
  constructor(map) {
    this.relief = map.relief ? new Relief(map.relief, map.hx, map.hz) : null;
    this.hx = map.hx; this.hz = map.hz;
    this.boxes = []; this.grid = new Map(); this.stamp = 0;
    for (const [x, y, z, w, h, d, r, m, , fl] of map.boxes) {
      if (!(fl & 1)) continue;
      const c = Math.cos(r), s = Math.sin(r);
      const b = { x, z, y0: y, y1: y + h, hw: w / 2, hd: d / 2, c, s, m, q: 0 };
      this.boxes.push(b);
      const ex = Math.abs(c) * w / 2 + Math.abs(s) * d / 2 + .5, ez = Math.abs(s) * w / 2 + Math.abs(c) * d / 2 + .5;
      for (let gx = Math.floor((x - ex) / CELL); gx <= Math.floor((x + ex) / CELL); gx++)
        for (let gz = Math.floor((z - ez) / CELL); gz <= Math.floor((z + ez) / CELL); gz++) {
          const k = key(gx, gz);
          (this.grid.get(k) || this.grid.set(k, []).get(k)).push(b);
        }
    }
    this.hit = { t: 0, nx: 0, ny: 0, nz: 0, m: '', any: false };
  }

  // Premier obstacle. `skipInside` ignore les boîtes qui contiennent l'origine (éclairage).
  ray(ox, oy, oz, dx, dy, dz, max, skipInside = false) {
    const H = this.hit; H.t = max; H.any = false;
    const rel = this.relief; if (dy < -1e-9 && !rel) {
      const t = -oy / dy;
      if (t > 0 && t < H.t) { H.t = t; H.nx = 0; H.ny = 1; H.nz = 0; H.m = 'ground'; H.any = true; }
    }
    let gx = Math.floor(ox / CELL), gz = Math.floor(oz / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : Infinity;
    let tx = tdx < Infinity ? ((gx + (sx > 0 ? 1 : 0)) * CELL - ox) / dx : Infinity;
    let tz = tdz < Infinity ? ((gz + (sz > 0 ? 1 : 0)) * CELL - oz) / dz : Infinity;
    const q = ++this.stamp;
    let enter = 0;
    while (enter < H.t) {
      const cell = this.grid.get(key(gx, gz));
      if (cell) for (let i = 0; i < cell.length; i++) {
        const b = cell[i];
        if (b.q === q) continue;
        b.q = q;
        const px = ox - b.x, pz = oz - b.z;
        const lx = px * b.c - pz * b.s, lz = px * b.s + pz * b.c, ldx = dx * b.c - dz * b.s, ldz = dx * b.s + dz * b.c;
        let t0 = -Infinity, t1 = H.t, ax = 0, sg = 0;
        if (Math.abs(ldx) < 1e-9) { if (Math.abs(lx) > b.hw) continue; }
        else {
          let a = (-b.hw - lx) / ldx, e = (b.hw - lx) / ldx; const f = a > e; if (f) { const k = a; a = e; e = k; }
          if (a > t0) { t0 = a; ax = 1; sg = f ? 1 : -1; } if (e < t1) t1 = e; if (t0 > t1) continue;
        }
        if (Math.abs(ldz) < 1e-9) { if (Math.abs(lz) > b.hd) continue; }
        else {
          let a = (-b.hd - lz) / ldz, e = (b.hd - lz) / ldz; const f = a > e; if (f) { const k = a; a = e; e = k; }
          if (a > t0) { t0 = a; ax = 3; sg = f ? 1 : -1; } if (e < t1) t1 = e; if (t0 > t1) continue;
        }
        if (Math.abs(dy) < 1e-9) { if (oy < b.y0 || oy > b.y1) continue; }
        else {
          let a = (b.y0 - oy) / dy, e = (b.y1 - oy) / dy; const f = a > e; if (f) { const k = a; a = e; e = k; }
          if (a > t0) { t0 = a; ax = 2; sg = f ? 1 : -1; } if (e < t1) t1 = e; if (t0 > t1) continue;
        }
        if (t1 < 0) continue;
        if (t0 < 0) { if (skipInside) continue; t0 = 0; }
        H.t = t0; H.any = true; H.m = b.m;
        if (ax === 1) { H.nx = sg * b.c; H.ny = 0; H.nz = -sg * b.s; }
        else if (ax === 3) { H.nx = sg * b.s; H.ny = 0; H.nz = sg * b.c; }
        else { H.nx = 0; H.ny = sg; H.nz = 0; }
      }
      if (rel) {
        const t = rel.cross(ox, oy, oz, dx, dy, dz, enter, Math.min(tx, tz, H.t), key(gx, gz));
        if (t >= 0 && t < H.t) { const x = ox + dx * t, z = oz + dz * t, a = rel.h(x - .5, z) - rel.h(x + .5, z), b = rel.h(x, z - .5) - rel.h(x, z + .5), l = Math.hypot(a, 1, b); H.t = t; H.nx = a / l; H.ny = 1 / l; H.nz = b / l; H.m = 'ground'; H.any = true; return H; }
      }
      if (tx < tz) { enter = tx; tx += tdx; gx += sx; } else { enter = tz; tz += tdz; gz += sz; }
    }
    return H;
  }

  clear(ax, ay, az, bx, by, bz, margin = 0) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
    if (d <= margin + .01) return true;
    return this.ray(ax, ay, az, dx / d, dy / d, dz / d, d - margin).t >= d - margin - 1e-6;
  }

  near(x, z) { return this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []; }

  ground(x, z, maxy, pad = 0) {
    let g = this.relief ? this.relief.h(x, z) : 0;
    for (const b of this.near(x, z)) {
      if (b.y1 > maxy || b.y1 <= g) continue;
      const px = x - b.x, pz = z - b.z;
      if (Math.abs(px * b.c - pz * b.s) <= b.hw + pad && Math.abs(px * b.s + pz * b.c) <= b.hd + pad) g = b.y1;
    }
    return g;
  }

  // Bas du plafond le plus proche au-dessus de y.
  ceiling(x, z, y, pad = 0) {
    let g = Infinity;
    for (const b of this.near(x, z)) {
      if (b.y0 < y || b.y0 >= g) continue;
      const px = x - b.x, pz = z - b.z;
      if (Math.abs(px * b.c - pz * b.s) <= b.hw + pad && Math.abs(px * b.s + pz * b.c) <= b.hd + pad) g = b.y0;
    }
    return g;
  }

  blocked(x, z, y, r = .32, h = 1.75, step = .46) {
    if (Math.abs(x) > this.hx - .4 || Math.abs(z) > this.hz - .4) return true;
    const lo = y + step, hi = y + h;
    for (const b of this.near(x, z)) {
      if (b.y1 <= lo || b.y0 >= hi) continue;
      const px = x - b.x, pz = z - b.z;
      const ex = Math.max(0, Math.abs(px * b.c - pz * b.s) - b.hw), ez = Math.max(0, Math.abs(px * b.s + pz * b.c) - b.hd);
      if (ex * ex + ez * ez < r * r) return true;
    }
    return false;
  }

  // Repousse un cylindre hors des boîtes ; modifie p, renvoie vrai s'il y a eu contact.
  push(p, r, h, step) {
    let touched = false;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const b of this.near(p.x, p.z)) {
        if (b.y1 <= p.y + step || b.y0 >= p.y + h) continue;
        const px = p.x - b.x, pz = p.z - b.z;
        const lx = px * b.c - pz * b.s, lz = px * b.s + pz * b.c;
        const cx = Math.max(-b.hw, Math.min(b.hw, lx)), cz = Math.max(-b.hd, Math.min(b.hd, lz));
        let ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez), k;
        if (d >= r) continue;
        if (d > 1e-6) { k = (r - d) / d; ex *= k; ez *= k; }
        else {                                   // centre à l'intérieur : sortie par le côté le plus proche
          const ox = b.hw - Math.abs(lx), oz = b.hd - Math.abs(lz);
          if (ox < oz) { ex = (lx < 0 ? -1 : 1) * (ox + r); ez = 0; } else { ez = (lz < 0 ? -1 : 1) * (oz + r); ex = 0; }
        }
        p.x += ex * b.c + ez * b.s; p.z += -ex * b.s + ez * b.c;
        moved = touched = true;
      }
      if (!moved) break;
    }
    const lx = this.hx - r - .05, lz = this.hz - r - .05;
    if (Math.abs(p.x) > lx) { p.x = Math.sign(p.x) * lx; touched = true; }
    if (Math.abs(p.z) > lz) { p.z = Math.sign(p.z) * lz; touched = true; }
    return touched;
  }
}
