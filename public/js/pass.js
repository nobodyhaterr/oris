// Progression : expérience, niveaux, rangs, pièces, pass de combat, caissons et boutique. Tout est gardé dans le navigateur du joueur.
import { SKINS } from './skins.js';
import { OUTFITS } from './tenue.js';

export const RARITY = [['Commun', '#a9b7c0'], ['Rare', '#4fb0ff'], ['Épique', '#b574ff'], ['Légendaire', '#ffb43a'], ['Ultime', '#ff4a72']];
export const PASS = ['damas', 'kintsugi', 'givre', 'arcade', 'magma', 'foudre', 'abysse', 'nebuleuse', 'seraphin', 'dragon'], SHOP = ['pixel', 'marbre', 'bonbon', 'carbone', 'relief'], TIERS = 50;
// Arme qui présente chaque collection.
export const STAR = { pixel: 'mp5', marbre: 'glock', bonbon: 'benelli', carbone: 'scar', relief: 'm4', damas: 'deagle', kintsugi: 'm24', givre: 'svd', arcade: 'mp5', magma: 'ak47', foudre: 'scar', abysse: 'm870', nebuleuse: 'm249', seraphin: 'ak47', dragon: 'm4' };

// Titres : [identifiant, texte, rareté, 'b' s'il se vend en boutique]
const TITLES = [['bleu', 'Bleu-bite', 0], ['lever', 'Lève-tôt', 0], ['mur', 'Expert en murs', 0], ['sable', 'Marchand de sable', 0], ['chaussette', 'Chaussette porte-bonheur', 0], ['thermos', 'Thermos plein', 0], ['pigeon', 'Ami des pigeons', 0], ['carton', 'Déguisé en carton', 0], ['fennec', 'Fennec', 1], ['lame', 'Une lame, un problème', 1], ['nuit', 'Garde de nuit', 1], ['silence', 'Rien entendu', 1], ['orage', 'Sous l’orage', 1], ['dernier', 'Dernier debout', 1],
  ['cafe', 'Café noir', 0, 'b'], ['discret', 'Pas vu, pas pris', 0, 'b'], ['danseur', 'Danseur étoile', 1, 'b'], ['tireur', 'Œil de lynx', 1, 'b']];
// Bannières : fond de la carte de joueur, dessiné en SVG. [identifiant, nom, rareté, dessin, 'b' en boutique]
const L = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join(''), R = (i, k = 1) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const BANNERS = [
  ['encre', 'Encre', 0, '<rect width="400" height="100" fill="#15191d"/>' + L(9, i => `<path d="M${i * 50 - 40} 110L${i * 50 + 30} -10" stroke="#232a30" stroke-width="12"/>`)],
  ['dune', 'Dunes', 0, '<rect width="400" height="100" fill="#d9a566"/><circle cx="318" cy="34" r="17" fill="#ffe7b8"/><path d="M0 62Q70 30 150 60T400 44V100H0Z" fill="#b47a42"/><path d="M0 84Q110 50 210 80T400 70V100H0Z" fill="#7c4d2a"/>'],
  ['docks', 'Docks', 0, '<rect width="400" height="100" fill="#12202e"/>' + L(16, i => `<rect x="${i * 25}" y="${60 - Math.floor(R(i) * 3) * 20}" width="24" height="80" fill="${['#8c3b2c', '#2e5f77', '#c08a34', '#34495a'][Math.floor(R(i, 2) * 4)]}"/>`)],
  ['treillis', 'Treillis', 0, '<rect width="400" height="100" fill="#5c6146"/>' + L(26, i => `<path d="M${R(i) * 400} ${R(i, 2) * 100}q${20 + R(i, 3) * 40} ${-20 + R(i, 4) * 40} ${50 + R(i, 5) * 40} 0t-20 ${20 + R(i, 6) * 20}z" fill="${['#39402b', '#8a8660', '#2a2d20'][i % 3]}"/>`)],
  ['relief', 'Courbes de niveau', 1, '<rect width="400" height="100" fill="#10211c"/>' + L(11, i => `<ellipse cx="${250 - i * 3}" cy="${50 + i * 1.5}" rx="${14 + i * 24}" ry="${6 + i * 9}" fill="none" stroke="#5cc79a" stroke-opacity="${.95 - i * .07}" stroke-width="1.6"/>`)],
  ['soleil', 'Soleil levant', 1, '<rect width="400" height="100" fill="#7e1f1a"/>' + L(18, i => `<path d="M300 78L${300 + Math.cos(i / 18 * 6.28) * 480} ${78 + Math.sin(i / 18 * 6.28) * 480}L${300 + Math.cos((i + .5) / 18 * 6.28) * 480} ${78 + Math.sin((i + .5) / 18 * 6.28) * 480}Z" fill="#d8452f"/>`) + '<circle cx="300" cy="78" r="34" fill="#ffd9a0"/>'],
  ['neon', 'Boulevard', 1, '<rect width="400" height="100" fill="#140a2c"/><circle cx="290" cy="56" r="34" fill="#ff5f9e"/><rect y="60" width="400" height="40" fill="#1c0f3d"/>' + L(5, i => `<path d="M0 ${62 + i * i * 2.4}H400" stroke="#48e0ff" stroke-opacity=".8"/>`) + L(17, i => `<path d="M${290 + (i - 8) * 12} 60L${290 + (i - 8) * 60} 100" stroke="#48e0ff" stroke-opacity=".6"/>`)],
  ['vague', 'Grande houle', 1, '<rect width="400" height="100" fill="#dfe6dc"/>' + L(4, i => `<path d="M0 ${46 + i * 15}${L(9, j => `q22 ${-26 + i * 4} 44 0`)}V100H0Z" fill="${['#8fb7c9', '#4b86a8', '#235a80', '#123a57'][i]}"/>`)],
  ['ecaille', 'Écailles', 2, '<rect width="400" height="100" fill="#0e0a0e"/>' + L(6, y => L(19, x => `<path d="M${x * 23 - (y % 2) * 11.5 - 6} ${y * 18 - 8}q0 22 11.5 26q11.5 -4 11.5 -26" fill="#171017" stroke="#ff3d8b" stroke-opacity="${.25 + .75 * (x / 19)}" stroke-width="1.8"/>`))],
  ['or', 'Fêlures d’or', 2, '<rect width="400" height="100" fill="#f0ece4"/><path d="M-5 70L60 52L110 66L170 30L230 48L300 18L405 34M110 66L128 105M170 30L160 -5M230 48L262 105M300 18L318 -5M60 52L44 -5M262 78L340 92L405 74" fill="none" stroke="#c98f22" stroke-width="3.4" stroke-linejoin="round"/>'],
  ['lave', 'Coulée', 3, '<rect width="400" height="100" fill="#120d0c"/>' + L(22, i => `<path d="M${R(i) * 400} ${R(i, 2) * 100}l${20 - R(i, 3) * 40} ${26 + R(i, 4) * 20}l${26 - R(i, 5) * 50} ${20 + R(i, 6) * 20}" fill="none" stroke="${i % 3 ? '#ff5a1e' : '#ffc04a'}" stroke-width="${1 + R(i, 7) * 3.4}"/>`)],
  ['galaxie', 'Voie lactée', 4, '<defs><radialGradient id="gx"><stop offset="0" stop-color="#ffd9f5"/><stop offset=".25" stop-color="#b45cff"/><stop offset="1" stop-color="#160a34" stop-opacity="0"/></radialGradient></defs><rect width="400" height="100" fill="#0b0720"/><ellipse cx="270" cy="50" rx="190" ry="46" fill="url(#gx)" transform="rotate(-12 270 50)"/>' + L(70, i => `<circle cx="${R(i) * 400}" cy="${R(i, 2) * 100}" r="${.4 + R(i, 3) * 1.3}" fill="#fff" opacity="${.4 + R(i, 4) * .6}"/>`)],
  ['damier', 'Damier', 0, '<rect width="400" height="100" fill="#e8e2d4"/>' + L(40, i => `<rect x="${(i % 10) * 40 + (Math.floor(i / 10) % 2) * 20}" y="${Math.floor(i / 10) * 25}" width="20" height="25" fill="#22272c"/>`), 'b'],
  ['bonbon', 'Rayures sucrées', 0, '<rect width="400" height="100" fill="#fff0ea"/>' + L(16, i => `<path d="M${i * 34 - 60} 110L${i * 34 + 10} -10" stroke="${i % 2 ? '#ff7aa8' : '#6fd3c8'}" stroke-width="14"/>`), 'b'],
  ['radar', 'Radar', 1, '<rect width="400" height="100" fill="#08160f"/>' + L(6, i => `<circle cx="290" cy="50" r="${16 + i * 24}" fill="none" stroke="#38d07a" stroke-opacity="${.9 - i * .13}"/>`) + '<path d="M290 50L420 -10V60Z" fill="#38d07a" opacity=".35"/><circle cx="342" cy="34" r="4" fill="#b6ffd2"/>', 'b'],
];
export const banner = id => { const b = BANNERS.find(q => q[0] === id) || BANNERS[0]; return b.u ||= `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100" preserveAspectRatio="xMidYMid slice">${b[3]}</svg>`)}")`; };
export const BANNER_IDS = BANNERS.map(b => b[0]);

// ---- catalogue ------------------------------------------------------------
// k : w (toutes les armes), k (couteau), t (titre), b (bannière), o (tenue)
export const ITEM = {};
export const add = i => ITEM[i.id] = i;
for (const f of [...PASS, ...SHOP]) SKINS[f].all.forEach((id, v) => { const K = SKINS[id], sh = SHOP.includes(f); for (const k of ['w', 'k']) add({ id: k + ':' + id, k, skin: id, fam: f, v, r: K.r, n: k === 'w' ? K.n : 'Couteau ' + K.n, sub: K.vn || 'Origine', shop: sh, price: sh ? (K.r ? [650, 850] : [350, 450])[k === 'w' ? 0 : 1] * (v ? .4 : 1) : 0, base: !v }); });
for (const [id, n, r, b] of TITLES) add({ id: 't:' + id, k: 't', r, n, sub: 'Titre', shop: !!b, price: r ? 220 : 120 });
for (const [id, n, r, , b] of BANNERS) if (id !== 'encre') add({ id: 'b:' + id, k: 'b', r, n, sub: 'Bannière', shop: !!b, price: r ? 260 : 160 });
OUTFITS.forEach((o, i) => { if (o) add({ id: 'o:' + o.id, k: 'o', out: i, r: o.r, n: o.n, sub: o.by, shop: !!o.prix, price: o.prix || 0, free: !o.prix }); });       // free : donnée par un palier du pass, donc absente des caissons
export const title = id => ITEM['t:' + id]?.n || '';

// Caissons : [nom, chances par rareté en %]
export const BOX = [['Caisson standard', [18, 22, 34, 18, 8]], ['Caisson blindé', [0, 12, 40, 30, 18]]];
const RIVAL = () => Object.values(ITEM).filter(i => !i.shop && !(i.base && (i.k === 'w' || i.k === 'k')) && !i.free);

// ---- rangs ----------------------------------------------------------------
export const RANKS = ['Bronze', 'Or', 'Platine', 'Diamant', 'Radiant', 'Oris d’or'], rankName = i => `${RANKS[i >> 1]} ${i & 1 ? 'II' : 'I'}`, STEP = 100;
// Insignes d'origine : une plaque qui gagne des chevrons, des ailes, des rayons puis une couronne autour du losange d'ORIS.
const RC = [['#f0b98a', '#a5653a', '#5a3018'], ['#ffe9a6', '#e2a52b', '#8a5a0e'], ['#effcfa', '#86c9c4', '#33706f'], ['#f2f0ff', '#8f9dff', '#3a3fa8'], ['#ffffff', '#ffd98a', '#e0743c'], ['#fff3c0', '#e8ab2c', '#6e430a']];
export function insignia(i, px = 64) {
  const k = i >> 1, two = i & 1, [a, b, c] = RC[k], u = `i${i}${Math.random().toString(36).slice(2, 7)}`, P = (d, f = `url(#${u})`, x = '') => `<path d="${d}" fill="${f}" ${x}/>`, m = d => `${d}<g transform="matrix(-1 0 0 1 100 0)">${d}</g>`; let s = '';
  if (k >= 4) s += L(16, j => { const q = j / 16 * 6.283, w = .075, r = j % 2 ? 47 : 41; return P(`M${50 + Math.sin(q - w) * 25} ${47 - Math.cos(q - w) * 25}L${50 + Math.sin(q) * r} ${47 - Math.cos(q) * r}L${50 + Math.sin(q + w) * 25} ${47 - Math.cos(q + w) * 25}Z`, k === 5 ? '#e5382a' : `url(#${u})`); });
  if (k >= 2) s += m(P('M34 34L6 22L12 38L4 40L13 51L8 56L22 64L34 66Z')) + m(P('M34 42L12 31L16 41L10 43L19 53L34 58Z', c));
  s += P('M50 8L78 22V56L50 88L22 56V22Z') + P('M50 15L72 26V53L50 79L28 53V26Z', '#14171b') + P('M50 15L72 26V53L50 79Z', '#1f242a');
  if (k === 0) s += P('M34 40L50 54L66 40V50L50 64L34 50Z'); if (k === 1) s += P('M34 32L50 46L66 32V41L50 55L34 41Z') + P('M34 46L50 60L66 46V55L50 69L34 55Z');
  if (k === 2) s += P('M50 24L64 44L50 66L36 44Z') + P('M50 24L50 66L36 44Z', '#fff', 'opacity=".45"'); if (k === 3) s += P('M38 30H62L70 42L50 70L30 42Z') + P('M38 30L44 42L50 70L30 42Z', '#fff', 'opacity=".5"') + P('M44 42H56L50 70Z', c, 'opacity=".55"') + P('M44 42L50 30L56 42Z', '#fff', 'opacity=".7"');
  if (k === 4) s += P('M50 22L55 41L72 46L55 51L50 72L45 51L28 46L45 41Z') + P('M50 38L57 46L50 54L43 46Z', '#fff');
  if (k === 5) s += P('M50 25A20 20 0 1 1 49.9 25ZM50 34A11 11 0 1 0 50.1 34Z', `url(#${u})`, 'fill-rule="evenodd"') + P('M50 38L57 45L50 52L43 45Z', '#ff4a38') + P('M30 14L36 -1L44 9L50 -5L56 9L64 -1L70 14L50 6Z');
  s += two ? P('M40 90L45 95L40 100L35 95Z') + P('M60 90L65 95L60 100L55 95Z') : P('M50 90L55 95L50 100L45 95Z');
  return `<svg viewBox="0 -6 100 108" width="${px}" height="${px * 1.08}" aria-hidden="true"><defs><linearGradient id="${u}" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>${s}</svg>`;
}

// ---- expérience -----------------------------------------------------------
const need = n => Math.min(4000, 1000 + 60 * (n - 1));
export function level(xp) { let n = 1; while (xp >= need(n)) { xp -= need(n); n++; } return { n, at: Math.floor(xp), need: need(n) }; }
export const FRESH = { xp: 0, lv: 0, coins: 0, rp: 0, box: [0, 0], own: {}, ti: '', ba: 'encre', wins: 0, games: 0, open: 0, day: 0, rpw: 0, rpl: 0, hist: [] };

export class Progress {
  constructor(app) { this.a = app; const p = app.S.pr = { ...FRESH, ...app.S.pr }; p.box = [...p.box]; p.own = { ...p.own }; p.hist = [...(p.hist || [])]; this.p = p; this.run = null; this.fresh = []; this.levels(); }
  get lv() { return level(this.p.xp); }
  get rank() { return Math.min(11, Math.floor(this.p.rp / STEP)); }
  has(id) { return !!this.p.own[id] || id === 'b:encre'; }
  // Le joueur a-t-il ce skin pour cette arme ?
  can(w, skin) { return !skin || this.has((w === 'knife' ? 'k:' : 'w:') + skin); }
  give(id) { if (this.has(id)) return false; this.p.own[id] = 1; return true; }
  // Récompenses d'un palier : caisson, et une collection entière tous les cinq paliers.
  tier(n) { const big = n % 5 === 0, f = big && n <= TIERS ? PASS[n / 5 - 1] : null, o = OUTFITS.find(x => x?.t === n); return { n, box: big ? 1 : 0, coins: 50, items: f ? ['w:' + f, 'k:' + f] : o ? ['o:' + o.id] : [] }; }
  levels() { const n = this.lv.n, out = []; while (this.p.lv < n) { const t = this.tier(++this.p.lv); this.p.box[t.box]++; if (this.p.lv > 1) this.p.coins += t.coins; t.items.forEach(i => this.give(i)); out.push(t); } if (out.length) this.a.save(); return out; }
  // Début de manche : compteur des gains.
  begin(room) { const p = this.p; this.run = { at: performance.now(), xp0: p.xp, rp0: p.rp, coins0: p.coins, parts: new Map(), ups: [], k: [.8, 1, 1.2][room?.diff ?? 1] || 1, br: room?.mode === 'br', done: false }; }
  gain(why, n) { const r = this.run; if (!r || r.done || !n || !r.br) return; n = Math.round(n * r.k); this.p.xp += n; const q = r.parts.get(why) || [0, 0]; q[0]++; q[1] += n; r.parts.set(why, q); r.ups.push(...this.levels()); if (!this.sv) this.sv = setTimeout(() => { this.sv = 0; this.a.save(); }, 1500); }
  kill(m, multi) { this.gain('Éliminations', this.run?.br ? 150 : 100); if (m.h) this.gain('Tirs à la tête', 50); if (multi > 1) this.gain('Éliminations multiples', 50 * Math.min(4, multi - 1)); if (m.st >= 5 && m.st % 5 === 0) this.gain('Séries', 100); }
  // Fin de manche. win, place, n (nombre de joueurs), k (éliminations), tie
  end({ win, tie, place, n, k }) {
    const r = this.run, p = this.p; if (!r || r.done) return null; const played = (performance.now() - r.at) / 1000 > 45 || k > 0; let c = 0, rp = 0;
    if (played) {
      if (r.br) { this.gain('Partie terminée', 200); if (place === 1) this.gain('Dernier debout', 1500); else if (place && place <= 3) this.gain('Podium', 900); else if (place && place <= 10) this.gain('Dix derniers', 500); else if (place && place <= 25) this.gain('Vingt-cinq derniers', 250); c = place === 1 ? 250 : place && place <= 3 ? 120 : place && place <= 10 ? 60 : 20; rp = (place === 1 ? 20 : place && place <= 3 ? 12 : place && place <= 10 ? 14 : place && place <= 25 ? -25 : -30) + Math.min(15, k * 3); }
      else { this.gain('Partie terminée', 300); if (win) this.gain('Victoire', 500); const pod = place && place <= 3; c = win ? 100 : tie ? 50 : pod ? 50 : 25; rp = (win ? 24 : tie ? 6 : pod ? 8 : -16) + Math.min(10, Math.max(0, k - 4)); }
      if (rp < 0 && p.rp < STEP * 2) rp = Math.ceil(rp / 2); if (rp > 0) rp = Math.round(rp * r.k); c = Math.round(c * r.k); p.games++; if (win || place === 1) p.wins++;
    }
    if (played) { const before = p.rp, after = Math.max(0, before + rp); p.hist.push({ br: !!r.br, pl: place || 0, k, rp: after - before }); if (p.hist.length > 200) p.hist.shift(); if (after > before) p.rpw = (p.rpw || 0) + after - before; else p.rpl = (p.rpl || 0) + before - after; }
    const rk0 = Math.min(11, Math.floor(r.rp0 / STEP)); p.coins += c; p.rp = Math.max(0, p.rp + rp); r.done = true; this.a.save(); this.a.net.me();
    return { xp: p.xp - r.xp0, xp0: r.xp0, parts: [...r.parts], ups: r.ups, coins: c, rp: p.rp - r.rp0, rk0, rk: this.rank };
  }
  // Ouvre un caisson : rareté tirée au sort, jamais de doublon. Rend l'objet gagné, ou des pièces quand tout est déjà débloqué.
  open(kind) {
    const p = this.p; if (!(p.box[kind] > 0)) return null; p.box[kind]--; p.open++; const pool = RIVAL().filter(i => !this.has(i.id)); let x = Math.random() * 100, r = 0; const o = BOX[kind][1]; while (r < 4 && (x -= o[r]) >= 0) r++;
    for (const q of [r, ...[1, 2, 3, 4].flatMap(d => [r - d, r + d])]) { const l = pool.filter(i => i.r === q); if (l.length) { const it = l[Math.random() * l.length | 0]; this.give(it.id); this.a.save(); return it; } }
    const n = 150 * (kind + 1); p.coins += n; this.a.save(); return { id: '', k: 'c', r: 0, n: `${n} pièces`, sub: 'Ta collection est complète' };
  }
  // Remise du jour : un article change chaque jour.
  get deal() { const d = Math.floor(Date.now() / 864e5), l = Object.values(ITEM).filter(i => i.shop && (i.k === 'k' || i.k === 'w') && i.base); return l[(d * 7) % l.length].id; }
  price(i) { return Math.round(i.price * (i.id === this.deal ? .7 : 1) / 10) * 10; }
  buy(i) { const c = this.price(i); if (this.has(i.id) || !i.shop || this.p.coins < c) return false; this.p.coins -= c; this.give(i.id); this.a.save(); return true; }
  card() { return { lv: this.lv.n, rk: this.rank, ti: title(this.p.ti), ba: this.p.ba }; }
}
