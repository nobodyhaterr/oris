/* Éclairage indirect précalculé des maps : ciel, soleil rebondi et lampes, par lancer de chemins.
   gcc -O3 -march=native -ffast-math -fopenmp tools/bake.c -o bake -lm ; ./bake scene.bin sortie.bin rayons
   Le fichier d'entrée est écrit par tools/bake.mjs. Valeurs rendues : luminance moyenne reçue (E / pi). */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef struct { float x, y, z; } V;
static inline V v(float x, float y, float z) { V r = {x, y, z}; return r; }
static inline V add(V a, V b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V sub(V a, V b) { return v(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V mul(V a, float s) { return v(a.x * s, a.y * s, a.z * s); }
static inline V had(V a, V b) { return v(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline V norm(V a) { return mul(a, 1 / sqrtf(dot(a, a) + 1e-20f)); }
typedef struct { V a, e1, e2, n, col; float op, em; } Tri;            /* opacité, émission */
typedef struct { V lo, hi; int l, n; } Node;
typedef struct { V p, c; float r; } Lamp;
typedef struct { V o, a, e, n; int w, h, x, y; } Chart;
static Tri *T; static int nT, *ix; static Node *N; static int nN; static V *ce; static Lamp *L; static int nL;
static float *sky; static int SW, SH; static V sunD, sunE;
static inline float mn(float a, float b) { return a < b ? a : b; }
static inline float mx(float a, float b) { return a > b ? a : b; }
static inline uint32_t rng(uint32_t *s) { uint32_t x = *s; x ^= x << 13; x ^= x >> 17; x ^= x << 5; return *s = x; }
static inline float rf(uint32_t *s) { return (rng(s) >> 8) * (1.f / 16777216.f); }

static void box(int i, V *lo, V *hi) {
  V a = T[i].a, b = add(a, T[i].e1), c = add(a, T[i].e2);
  *lo = v(mn(lo->x, mn(a.x, mn(b.x, c.x))), mn(lo->y, mn(a.y, mn(b.y, c.y))), mn(lo->z, mn(a.z, mn(b.z, c.z))));
  *hi = v(mx(hi->x, mx(a.x, mx(b.x, c.x))), mx(hi->y, mx(a.y, mx(b.y, c.y))), mx(hi->z, mx(a.z, mx(b.z, c.z))));
}
static float ax(V a, int k) { return k == 0 ? a.x : k == 1 ? a.y : a.z; }
static float area(V lo, V hi) { V d = sub(hi, lo); return d.x < 0 ? 0 : d.x * d.y + d.y * d.z + d.z * d.x; }
static const V LO = {1e30f, 1e30f, 1e30f}, HI = {-1e30f, -1e30f, -1e30f};
static void split(int id, int s, int e) {
  Node *n = &N[id]; n->lo = LO; n->hi = HI; V cl = LO, ch = HI;
  for (int i = s; i < e; i++) { box(ix[i], &n->lo, &n->hi); V c = ce[ix[i]]; cl = v(mn(cl.x, c.x), mn(cl.y, c.y), mn(cl.z, c.z)); ch = v(mx(ch.x, c.x), mx(ch.y, c.y), mx(ch.z, c.z)); }
  n->l = s; n->n = e - s; if (e - s <= 3) return;
  float best = area(n->lo, n->hi) * (e - s); int bk = -1, bb = 0;
  for (int k = 0; k < 3; k++) {
    float a = ax(cl, k), w = ax(ch, k) - a; if (w < 1e-5f) continue; V bl[16], bh[16]; int bc[16] = {0}; for (int j = 0; j < 16; j++) { bl[j] = LO; bh[j] = HI; }
    for (int i = s; i < e; i++) { int j = (int)((ax(ce[ix[i]], k) - a) / w * 15.999f); bc[j]++; box(ix[i], &bl[j], &bh[j]); }
    float ra[16]; int rc[16]; V l = LO, h = HI; int c = 0;
    for (int j = 15; j > 0; j--) { l = v(mn(l.x, bl[j].x), mn(l.y, bl[j].y), mn(l.z, bl[j].z)); h = v(mx(h.x, bh[j].x), mx(h.y, bh[j].y), mx(h.z, bh[j].z)); c += bc[j]; ra[j] = area(l, h); rc[j] = c; }
    l = LO; h = HI; c = 0;
    for (int j = 0; j < 15; j++) { l = v(mn(l.x, bl[j].x), mn(l.y, bl[j].y), mn(l.z, bl[j].z)); h = v(mx(h.x, bh[j].x), mx(h.y, bh[j].y), mx(h.z, bh[j].z)); c += bc[j]; float q = area(l, h) * c + ra[j + 1] * rc[j + 1]; if (c && rc[j + 1] && q < best) { best = q; bk = k; bb = j; } }
  }
  if (bk < 0) return; float a = ax(cl, bk), w = ax(ch, bk) - a; int i = s, j = e - 1;
  while (i <= j) { if ((int)((ax(ce[ix[i]], bk) - a) / w * 15.999f) <= bb) i++; else { int t = ix[i]; ix[i] = ix[j]; ix[j--] = t; } }
  int c = nN; nN += 2; n->l = c; n->n = 0; split(c, s, i); split(c + 1, i, e);
}
/* Premier triangle touché. any : simple test d'obstacle. Les feuillages laissent passer une partie des rayons. */
static int trace(V o, V d, float *tm, int any, uint32_t *sd) {
  V q = v(1 / (fabsf(d.x) < 1e-9f ? 1e-9f : d.x), 1 / (fabsf(d.y) < 1e-9f ? 1e-9f : d.y), 1 / (fabsf(d.z) < 1e-9f ? 1e-9f : d.z)); int st[64], sp = 0, hit = -1; st[sp++] = 0; float tb = *tm;
  while (sp) {
    Node *n = &N[st[--sp]]; float x0 = (n->lo.x - o.x) * q.x, x1 = (n->hi.x - o.x) * q.x, y0 = (n->lo.y - o.y) * q.y, y1 = (n->hi.y - o.y) * q.y, z0 = (n->lo.z - o.z) * q.z, z1 = (n->hi.z - o.z) * q.z;
    float a = mx(mx(mn(x0, x1), mn(y0, y1)), mx(mn(z0, z1), 0)), b = mn(mn(mx(x0, x1), mx(y0, y1)), mn(mx(z0, z1), tb)); if (a > b) continue;
    if (!n->n) { V c = sub(ce[0], ce[0]); (void)c; Node *l = &N[n->l]; float m = (l->lo.x + l->hi.x - N[n->l + 1].lo.x - N[n->l + 1].hi.x) * d.x + (l->lo.y + l->hi.y - N[n->l + 1].lo.y - N[n->l + 1].hi.y) * d.y + (l->lo.z + l->hi.z - N[n->l + 1].lo.z - N[n->l + 1].hi.z) * d.z; if (m > 0) { st[sp++] = n->l; st[sp++] = n->l + 1; } else { st[sp++] = n->l + 1; st[sp++] = n->l; } continue; }
    for (int i = n->l; i < n->l + n->n; i++) {
      Tri *t = &T[ix[i]]; V p = cross(d, t->e2); float det = dot(t->e1, p); if (fabsf(det) < 1e-12f) continue; float iv = 1 / det; V s = sub(o, t->a); float u = dot(s, p) * iv; if (u < 0 || u > 1) continue; V r = cross(s, t->e1); float w = dot(d, r) * iv; if (w < 0 || u + w > 1) continue; float k = dot(t->e2, r) * iv;
      if (k > 1e-4f && k < tb) { if (t->op < 1 && rf(sd) > t->op) continue; tb = k; hit = ix[i]; if (any) { *tm = tb; return hit; } }
    }
  }
  *tm = tb; return hit;
}
static V skyAt(V d) {
  float u = atan2f(d.x, -d.z) * .15915494f; u -= floorf(u); float w = acosf(mx(-1, mn(1, d.y))) * .31830989f; int x = (int)(u * SW), y = (int)(w * SH); if (x >= SW) x = SW - 1; if (y >= SH) y = SH - 1; float *p = sky + (y * SW + x) * 3; return v(p[0], p[1], p[2]);
}
static void basis(V n, V *t, V *b) { *t = norm(fabsf(n.x) > .7f ? cross(n, v(0, 0, 1)) : cross(n, v(1, 0, 0))); *b = cross(n, *t); }
static V cosdir(V n, float a, float b) { V t, q; basis(n, &t, &q); float r = sqrtf(a), f = 6.2831853f * b; return norm(add(add(mul(t, r * cosf(f)), mul(q, r * sinf(f))), mul(n, sqrtf(mx(0, 1 - a))))); }
static float sunVis(V p, V n, uint32_t *s) { if (dot(n, sunD) <= 0) return 0; V t, b; basis(sunD, &t, &b); float r = .0065f * sqrtf(rf(s)), f = 6.2831853f * rf(s), tm = 500; V d = norm(add(sunD, add(mul(t, r * cosf(f)), mul(b, r * sinf(f))))); return trace(p, d, &tm, 1, s) < 0; }
static V lampAt(Lamp *l, V p, V n, uint32_t *s) {
  V q = add(l->p, v((rf(s) - .5f) * .3f, (rf(s) - .5f) * .1f, (rf(s) - .5f) * .3f)), d = sub(q, p); float r2 = dot(d, d), r = sqrtf(r2); if (r > l->r) return v(0, 0, 0); d = mul(d, 1 / r); float c = dot(d, n); if (c <= 0) return v(0, 0, 0);
  float tm = r - .4f; if (tm > .01f && trace(p, d, &tm, 1, s) >= 0) return v(0, 0, 0); float f = 1 - r2 / (l->r * l->r); return mul(l->c, c * f * f / (.35f + r2));
}
/* Lumière revenant le long d'un rayon ; *back passe à 1 si l'on touche l'envers d'une surface (point enfermé). */
static V radiance(V o, V d, uint32_t *s, int *back, float *dist) {
  V thr = v(1, 1, 1), out = v(0, 0, 0);
  for (int b = 0; b < 5; b++) {
    float tm = 500; int h = trace(o, d, &tm, 0, s); if (!b) *dist = h < 0 ? 500 : tm; if (h < 0) { out = add(out, had(thr, skyAt(d))); break; }
    Tri *t = &T[h]; V n = t->n; if (dot(n, d) > 0) { if (!b && t->op >= 1) *back = 1; n = mul(n, -1); if (t->op >= 1) break; }
    if (t->em > 0) { out = add(out, mul(had(thr, t->col), mn(t->em, 3))); break; }
    V p = add(add(o, mul(d, tm)), mul(n, 2e-3f)); thr = had(thr, t->col); V g = v(0, 0, 0); float c = dot(n, sunD); if (c > 0 && sunVis(p, n, s) > 0) g = mul(sunE, c * .31830989f);
    if (nL) { float w[256], sum = 0; for (int i = 0; i < nL; i++) { V q = sub(L[i].p, p); float r2 = dot(q, q), k = r2 < L[i].r * L[i].r && dot(q, n) > 0 ? 1 / (.35f + r2) * (L[i].c.x + L[i].c.y + L[i].c.z) : 0; w[i] = sum += k; } if (sum > 0) { float r = rf(s) * sum; int i = 0; while (i < nL - 1 && w[i] < r) i++; float pr = (w[i] - (i ? w[i - 1] : 0)) / sum; if (pr > 0) g = add(g, mul(lampAt(&L[i], p, n, s), .31830989f / pr)); } }
    out = add(out, had(thr, g)); float k = mx(thr.x, mx(thr.y, thr.z)); if (b > 1) { if (rf(s) > k) break; thr = mul(thr, 1 / k); } o = p; d = cosdir(n, rf(s), rf(s));
  }
  float m = mx(out.x, mx(out.y, out.z)); return m > 8 ? mul(out, 8 / m) : out;
}
/* Éclairement d'un point, moyenné sur un petit pavé (du, dw). Rend la part de rayons valides. */
static float gather(V p, V n, V du, V dw, V o, V a, V e, int clampd, int R, uint32_t seed, float *out) {
  uint32_t s = seed * 2654435761u | 1; for (int i = 0; i < 4; i++) rng(&s); float r0 = rf(&s), r1 = rf(&s), sun = 0; V g = v(0, 0, 0); int ok = 0, ns = 0; float la = dot(a, a), le = dot(e, e);
  for (int i = 0; i < R; i++) {
    V q = add(p, add(mul(du, rf(&s) - .5f), mul(dw, rf(&s) - .5f)));
    if (clampd) { V r = sub(q, o); float x = dot(r, a) / la, y = dot(r, e) / le, mxa = mn(.45f, .004f / sqrtf(la)), mye = mn(.45f, .004f / sqrtf(le)); x = mx(mxa, mn(1 - mxa, x)); y = mx(mye, mn(1 - mye, y)); q = add(o, add(mul(a, x), mul(e, y))); }
    q = add(q, mul(n, 3e-3f)); float x = r0 + (i + .5f) * .7548776662f, y = r1 + (i + .5f) * .5698402910f; x -= floorf(x); y -= floorf(y); int back = 0; float d; V L0 = radiance(q, cosdir(n, x, y), &s, &back, &d); if (back) continue; g = add(g, L0); ok++;
    if (!(i & 7)) { ns++; sun += sunVis(q, n, &s); }
  }
  if (!ok) { memset(out, 0, 16); return 0; } g = mul(g, 1.f / ok);
  for (int i = 0; i < nL; i++) { V d = sub(L[i].p, p); if (dot(d, d) > L[i].r * L[i].r || dot(d, n) < -.2f) continue; V c = v(0, 0, 0); for (int k = 0; k < 24; k++) c = add(c, lampAt(&L[i], add(add(p, mul(n, 3e-3f)), add(mul(du, rf(&s) - .5f), mul(dw, rf(&s) - .5f))), n, &s)); g = add(g, mul(c, .31830989f / 24)); }
  out[0] = g.x; out[1] = g.y; out[2] = g.z; out[3] = ns ? sun / ns : 0; return (float)ok / R;
}
static void rd(void *p, size_t s, size_t n, FILE *f) { if (fread(p, s, n, f) != n) { fprintf(stderr, "fichier tronqué\n"); exit(1); } }
int main(int c, char **a) {
  FILE *f = fopen(a[1], "rb"); int R = atoi(a[3]), h[12]; rd(h, 4, 12, f); nT = h[0]; nL = h[1]; SW = h[2]; SH = h[3]; int nC = h[4], W = h[5], H = h[6], nV = h[7], gx = h[8], gy = h[9], gz = h[10], nG = gx * gy * gz; float s[12]; rd(s, 4, 12, f); sunD = norm(v(s[0], s[1], s[2])); sunE = v(s[3], s[4], s[5]);
  T = malloc(sizeof(Tri) * nT); for (int i = 0; i < nT; i++) { float q[14]; rd(q, 4, 14, f); V p = v(q[0], q[1], q[2]); T[i].a = p; T[i].e1 = sub(v(q[3], q[4], q[5]), p); T[i].e2 = sub(v(q[6], q[7], q[8]), p); T[i].n = norm(cross(T[i].e1, T[i].e2)); T[i].col = v(q[9], q[10], q[11]); T[i].op = q[12]; T[i].em = q[13]; }
  L = malloc(sizeof(Lamp) * (nL + 1)); for (int i = 0; i < nL; i++) rd(&L[i], 4, 7, f); sky = malloc(SW * SH * 12); rd(sky, 12, SW * SH, f); Chart *C = malloc(sizeof(Chart) * (nC + 1)); rd(C, sizeof(Chart), nC, f); float *P = malloc(nV * 24 + 1); rd(P, 24, nV, f); fclose(f);
  ce = malloc(sizeof(V) * nT); ix = malloc(4 * nT); N = malloc(sizeof(Node) * 2 * nT); nN = 1; for (int i = 0; i < nT; i++) { ix[i] = i; ce[i] = add(T[i].a, mul(add(T[i].e1, T[i].e2), 1 / 3.f)); } split(0, 0, nT);
  float *A = calloc(W * H, 16), *G = calloc(nG + 1, 14 * 4), *Q = calloc(nV + 1, 16); long total = 0; for (int i = 0; i < nC; i++) total += C[i].w * C[i].h;
#pragma omp parallel for schedule(dynamic, 4)
  for (int k = 0; k < nC; k++) {
    Chart *t = &C[k]; int w = t->w, hh = t->h; float *ok = malloc(4 * w * hh); V du = mul(t->a, 1.f / (w - 1)), dw = mul(t->e, 1.f / (hh - 1));
    for (int j = 0; j < hh; j++) for (int i = 0; i < w; i++) ok[j * w + i] = gather(add(t->o, add(mul(du, i), mul(dw, j))), t->n, du, dw, t->o, t->a, t->e, 1, R, (uint32_t)(k * 7919 + j * 104729 + i * 1299709 + 17), A + ((t->y + j) * W + t->x + i) * 4) > .55f;
    for (int it = 0; it < 64; it++) {                                  /* points enfermés : couleur des voisins */
      int left = 0; float *nx = malloc(4 * w * hh); memcpy(nx, ok, 4 * w * hh);
      for (int j = 0; j < hh; j++) for (int i = 0; i < w; i++) if (!ok[j * w + i]) { float q[4] = {0}, n = 0; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { int u = i + x, z = j + y; if (u < 0 || z < 0 || u >= w || z >= hh || !ok[z * w + u]) continue; float *p = A + ((t->y + z) * W + t->x + u) * 4; for (int c2 = 0; c2 < 4; c2++) q[c2] += p[c2]; n++; } if (n) { float *p = A + ((t->y + j) * W + t->x + i) * 4; for (int c2 = 0; c2 < 4; c2++) p[c2] = q[c2] / n; nx[j * w + i] = 1; } else left++; }
      free(ok); ok = nx; if (!left || left == w * hh) break;
    }
    if (w > 2 && hh > 2) { float *b = malloc(12 * w * hh); for (int j = 0; j < hh; j++) for (int i = 0; i < w; i++) { float *m = A + ((t->y + j) * W + t->x + i) * 4, lm = m[0] + m[1] + m[2] + .01f, q[3] = {0}, n = 0; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { int u = i + x, z = j + y; if (u < 0 || z < 0 || u >= w || z >= hh) continue; float *p = A + ((t->y + z) * W + t->x + u) * 4, df = (p[0] + p[1] + p[2] - lm) / lm, g = (x ? .6f : 1) * (y ? .6f : 1) * expf(-df * df * 60); for (int c2 = 0; c2 < 3; c2++) q[c2] += p[c2] * g; n += g; } for (int c2 = 0; c2 < 3; c2++) b[(j * w + i) * 3 + c2] = q[c2] / n; } for (int j = 0; j < hh; j++) for (int i = 0; i < w; i++) memcpy(A + ((t->y + j) * W + t->x + i) * 4, b + (j * w + i) * 3, 12); free(b); }
    free(ok);
  }
#pragma omp parallel for schedule(dynamic, 256)
  for (int k = 0; k < nV; k++) { V n = norm(v(P[k * 6 + 3], P[k * 6 + 4], P[k * 6 + 5])), z = v(0, 0, 0), p = add(v(P[k * 6], P[k * 6 + 1], P[k * 6 + 2]), mul(n, .015f)), t, b; basis(n, &t, &b); if (gather(p, n, mul(t, .09f), mul(b, .09f), z, z, z, 0, R, k * 3 + 1, Q + k * 4) < .3f) Q[k * 4 + 3] = -1; }
#pragma omp parallel for schedule(dynamic, 32)
  for (int k = 0; k < nG; k++) {                                       /* volume : harmoniques d'ordre 1, soleil direct à part */
    int i = k % gx, j = k / gx % gy, m = k / gx / gy; V p = v(s[6] + i * s[9], s[7] + j * s[10], s[8] + m * s[11]); uint32_t sd = (k + 1) * 2654435761u | 1; float *g = G + k * 14; int ok = 0, n = R * 2; float r0 = rf(&sd), r1 = rf(&sd);
    for (int q = 0; q < n; q++) { float x = r0 + (q + .5f) * .7548776662f, y = r1 + (q + .5f) * .5698402910f; x -= floorf(x); y -= floorf(y); float z = 1 - 2 * x, r = sqrtf(mx(0, 1 - z * z)); V d = v(r * cosf(6.2831853f * y), z, r * sinf(6.2831853f * y)); int back = 0; float ds; V l = radiance(p, d, &sd, &back, &ds); if (back) continue; ok++; float *cc = &l.x, *dd = &d.x; for (int c2 = 0; c2 < 3; c2++) { g[c2] += cc[c2]; for (int e = 0; e < 3; e++) g[3 + e * 3 + c2] += cc[c2] * dd[e] * 2; } }
    if (ok) for (int q = 0; q < 12; q++) g[q] /= ok; float vis = 0; for (int q = 0; q < 16; q++) vis += sunVis(add(p, v((rf(&sd) - .5f) * .5f, (rf(&sd) - .5f) * .5f, (rf(&sd) - .5f) * .5f)), sunD, &sd);
    for (int q = 0; q < nL; q++) { V d = sub(L[q].p, p); float r = sqrtf(dot(d, d)); if (r > L[q].r) continue; d = mul(d, 1 / r); V e = v(0, 0, 0); for (int u = 0; u < 8; u++) e = add(e, lampAt(&L[q], p, d, &sd)); float *cc = &e.x, *dd = &d.x; for (int c2 = 0; c2 < 3; c2++) { float x = cc[c2] * .31830989f / 8; g[c2] += x * .28f; for (int w = 0; w < 3; w++) g[3 + w * 3 + c2] += x * dd[w] * .55f; } }
    g[12] = (float)ok / n; g[13] = vis / 16;
  }
  f = fopen(a[2], "wb"); fwrite(A, 16, W * H, f); fwrite(Q, 16, nV, f); fwrite(G, 56, nG, f); fclose(f); printf("%d triangles, %ld points, %d sommets, %d sondes\n", nT, total, nV, nG); return 0;
}
