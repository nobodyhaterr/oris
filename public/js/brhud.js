// Affichage du Battle Royale : inventaire, carte, orage, objets à ramasser, compteurs.
import { QUAL, AMMO, ITEMS } from './royale.js';

const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }, put = (e, v) => { if (e.textContent !== v) e.textContent = v; }, show = (e, v) => { if (e.hidden === !!v) e.hidden = !v; };
const time = s => { s = Math.max(0, Math.ceil(s)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; }, T = () => performance.now() / 1000, TAU = Math.PI * 2;
const pics = {};
function top(id) { if (!pics[id]) { const i = pics[id] = new Image(); i.src = `/img/${id}_haut.webp`; } return pics[id]; }

export class Hud {
  constructor(br) {
    this.br = br; this.g = br.g; this.a = br.a; this.ui = br.a.ui; this.pic = top(br.map.id); const h = document.querySelector('#hud'), r = this.el = el('div', 'brx'); h.classList.add('br');
    r.innerHTML = '<div class="sto"></div><div class="side"><div class="cnt"><b></b><span></span><b></b><span></span></div><div class="zn"><span></span><b></b><i><u></u></i></div><div class="sq"></div></div><div class="use" hidden><kbd></kbd><div><b></b><span></span></div></div><div class="boss" hidden><b>VOLTAR</b><i><u></u></i></div><div class="gauge" hidden><b></b><span></span><i><u></u></i></div><div class="note"></div><div class="area"></div><div class="wait" hidden><span></span><b></b></div><div class="inv"></div><div class="am"></div><div class="big" hidden><canvas width="1500" height="930"></canvas><p>M pour fermer la carte</p></div>';
    h.prepend(r); const q = s => r.querySelector(s); this.q = { sto: q('.sto'), cnt: [...q('.cnt').children], zn: q('.zn'), zt: q('.zn span'), zb: q('.zn b'), zu: q('.zn u'), sq: q('.sq'), use: q('.use'), key: q('.use kbd'), un: q('.use b'), ui: q('.use span'), note: q('.note'), ga: q('.gauge'), gb: q('.gauge b'), gs: q('.gauge span'), gu: q('.gauge u'), boss: q('.boss'), bu: q('.boss u'), area: q('.area'), wait: q('.wait'), wt: q('.wait span'), wb: q('.wait b'), inv: q('.inv'), am: q('.am'), big: q('.big'), cv: q('.big canvas') };
    this.sl = Array.from({ length: 5 }, (_, i) => { const e = el('div', 'slot'), n = el('i', '', String(i + 1)), p = el('img'), c = el('b'); p.alt = ''; e.append(n, p, c); this.q.inv.append(e); return { e, p, c, k: '' }; });
    this.ch = Object.keys(AMMO).map(k => { const e = el('span'), p = el('img'), c = el('b'); p.src = this.a.icons['a_' + k]; p.alt = AMMO[k]; e.append(p, c); this.q.am.append(e); return { e, c, k }; }); this.inv();
  }
  dispose() { this.el.remove(); document.querySelector('#hud').classList.remove('br'); }

  inv() {
    const b = this.br, W = this.a.W; if (!this.sl) return;
    this.sl.forEach((o, i) => { const s = b.slots[i], k = s ? s.join() + (i === b.sel) : 'x' + (i === b.sel); if (o.k === k) return; o.k = k; o.e.className = `slot${s ? ' full' : ''}${i === b.sel ? ' on' : ''}${s && !ITEMS[s[0]] && !s[1] ? ' dry' : ''}`; o.e.style.setProperty('--q', s && !ITEMS[s[0]] ? QUAL[s[2]][1] : '#f2efe6'); o.p.style.visibility = s ? '' : 'hidden'; if (s && o.p.dataset.w !== s[0]) { o.p.dataset.w = s[0]; o.p.src = this.a.icons[s[0]]; } o.p.alt = s ? W[s[0]].name : ''; put(o.c, s ? String(s[1]) : ''); });
    for (const o of this.ch) { const n = b.am[o.k]; show(o.e, n > 0); put(o.c, String(n)); }
  }
  // Complète le bloc de munitions de l'arme en main.
  weapon() { const b = this.br, s = b.slots[b.sel], q = document.querySelector('#nades'), g = this.g; if (s && ITEMS[s[0]] && g.cur === s[0]) { document.querySelector('#ammo b').textContent = s[1]; q.textContent = ITEMS[s[0]].info; } else if (g.cur === 'knife') { document.querySelector('#ammo b').textContent = ''; q.textContent = ''; } else q.textContent = s && g.cur !== 'knife' ? QUAL[s[2]][0] : ''; }
  note(s) { const n = this.q.note, r = el('div', '', s); n.replaceChildren(r); clearTimeout(this.nt); this.nt = setTimeout(() => r.remove(), 1900); this.a.audio.click(500, .2); }
  go() { this.ui.say('Choisis ton point de chute', true); }
  zone() { const z = this.br.zone; if (z) this.ui.say(z.b[2] < 1 ? 'L’orage va tout recouvrir' : 'L’orage change de cible', true); }
  out() { const p = this.br.place; if (!p) return; const n = this.br.squad > 1 ? this.br.teams0 || this.br.al[1] + 1 : this.br.count0 || this.br.al[0] + 1; document.querySelector('#dead').hidden = false; if (!this.g.corpse) document.querySelector('#dead h2').textContent = 'Manche en cours'; document.querySelector('#dead p').textContent = `${p}${p === 1 ? 'er' : 'e'} sur ${Math.max(n, p)}`; }
  area(force) { const p = this.g.body.p; let b = null, d = 46; for (const [n, x, z] of this.br.map.names || []) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; b = n; } } if (b && (b !== this.at || force)) { this.at = b; const e = this.q.area; e.replaceChildren(el('div', '', b)); clearTimeout(this.art); this.art = setTimeout(() => e.replaceChildren(), 3200); } }
  label(o) {
    const W = this.a.W; if (o.car) { const n = o.car.r.filter(Boolean).length; return [o.car.r[0] ? `Monter en passager` : `Conduire : ${o.car.K.n.toLowerCase()}`, `${o.car.r.length} place${o.car.r.length > 1 ? 's' : ''}${n ? `, ${n} occupée${n > 1 ? 's' : ''}` : ''}`, '#f2efe6']; } if (o.c !== undefined) return [o.k === 3 ? 'Ouvrir le coffre rare' : o.k === 2 ? 'Ouvrir la caisse de munitions' : 'Ouvrir le coffre', '', o.k === 3 ? QUAL[2][1] : o.k === 2 ? '#dfe6c8' : QUAL[3][1]];
    const w = W[o.w]; if (o.w[1] === '_') return [w.name, `+${o.n}`, '#f2efe6']; if (ITEMS[o.w]) return [w.name, `× ${o.n}`, '#f2efe6']; const full = this.br.slots.every(Boolean); return [w.name, `${QUAL[o.q][0]}, ${w.cls.toLowerCase()}, ${o.n} coup${o.n > 1 ? 's' : ''}${full && this.br.sel >= 0 ? '. Remplace ton objet en main' : ''}`, QUAL[o.q][1]];
  }

  frame(dt) {
    const b = this.br, g = this.g, q = this.q, now = T(), on = g.alive && g.state === 'play', ground = on && !b.air, inp = this.a.input; if (inp.on && inp.hit.has('KeyM')) show(q.big, q.big.hidden); if (g.state !== 'play') show(q.big, false);
    const o = ground && !g.em ? b.aimed : null; show(q.use, !!o); if (o && o !== this.lo) { const [n, i, c] = this.label(o); put(q.key, 'E'); put(q.un, n); put(q.ui, i); q.use.style.setProperty('--q', c); } this.lo = o;
    const rb = document.querySelector('#rbar'); if (b.heal && ground) { rb.hidden = false; rb.firstElementChild.style.width = `${Math.min(100, b.heal.t / b.heal.d * 100)}%`; }
    const w0 = b.ph === 'wait', vis = v => v ? '' : 'hidden'; for (const id of ['#hp', '#ammo']) document.querySelector(id).style.visibility = vis(ground && b.ph !== 'wait' || id === '#hp' && on && b.ph !== 'wait'); q.inv.style.visibility = q.am.style.visibility = vis(on && b.ph !== 'wait'); document.querySelector('#map').style.visibility = '';
    { const G = b.gear, c = G.mine?.c, jet = G.jets.has(g.you), sn = G.snared - now, cap = b.sites.cap, s = ground && !w0 && (c || jet || cap || sn > 0); show(q.ga, s); if (s) { const [n, u, k] = sn > 0 ? ['Piégé', `${sn.toFixed(1)} s`, sn / 3.5] : cap ? ['Capture', b.sites.watch[cap.i][3], cap.k] : c ? [String(Math.round(Math.abs(c.v) * 3.6)), 'km/h', c.hp / c.K.hp] : ['Jetpack', `${Math.round(G.fuel * 100)} %`, G.fuel]; put(q.gb, n); put(q.gs, u); q.gu.style.width = `${Math.max(0, Math.min(1, k)) * 100}%`; q.ga.classList.toggle('low', k < .3 && !cap); } }
    q.sto.style.opacity = b.storm * (.75 + .25 * Math.sin(now * 2.2)); const hint = document.querySelector('#hint');
    if (on && b.air === 1) put(hint, now - b.path?.at > b.path?.dur * .06 ? 'Espace pour sauter, M pour la carte' : 'Accroche-toi'); else if (on && b.air === 2) put(hint, now - b.jumpAt < 7 ? 'Regarde vers le bas et avance pour piquer. Espace ouvre le parachute' : ''); else if (on && b.air === 3) put(hint, ''); else if (ground && b.heal) put(hint, 'Soin en cours'); else if (ground && b.isOut) put(hint, `Tu es dans l’orage. Abri à ${Math.ceil(this.dist())} m`);
    { const v = b.volt, p = g.alive ? g.body.p : this.a.cam.position, d = v?.alive ? Math.hypot(p.x - v.pos.x, p.z - v.pos.z) : 999, s = !!v?.alive && !w0 && g.state === 'play' && b.air !== 1 && (now - v.seen < 6 && d < 180 || d < 30 && p.y > v.pos.y - 9); show(q.boss, s); if (s) q.bu.style.width = `${v.hp / v.max * 100}%`; }
    if ((this.t = (this.t || 0) - dt) > 0) return; this.t = .15;
    if (b.ph === 'fly' && b.path && now > b.path.at + b.path.dur + 3) b.ph = 'fight'; if (b.ph === 'fly' && !this.br.count0) { b.count0 = b.al[0]; b.teams0 = b.al[1]; }
    const w = b.ph === 'wait'; show(q.wait, w && g.state === 'play'); if (w) { put(q.wt, 'Décollage dans'); put(q.wb, String(Math.max(0, Math.ceil(b.startAt - now)))); } const c = q.cnt, n = w ? g.players().length : b.al[0]; put(c[0], String(n)); put(c[1], w ? 'joueurs' : 'en vie'); put(c[2], String(g.me?.k || 0)); put(c[3], 'élim.'); show(c[2], !w); show(c[3], !w);
    const z = b.zone; show(q.zn, !w && !!z && g.state === 'play'); if (z) { const wait = now < z.s, end = z.b[2] < 1 && now > z.e; put(q.zt, end ? 'L’orage a tout recouvert' : wait ? 'L’orage avance dans' : 'L’orage se referme'); put(q.zb, end ? '' : time((wait ? z.s : z.e) - now)); q.zn.classList.toggle('hot', !wait); q.zu.style.width = `${wait || end ? 0 : (now - z.s) / (z.e - z.s) * 100}%`; }
    if (b.squad > 1 && !w) { const l = g.players().filter(p => p.tm === g.me.tm && p.id !== g.you), k = l.map(p => p.n + p.al).join(); if (k !== this.sk) { this.sk = k; q.sq.replaceChildren(...l.map(p => el('div', p.al ? '' : 'ko', p.n))); } }
    if (!g.alive && g.state === 'play' && !w && now - g.deadAt > 2.6) { const d = document.querySelector('#dead'), e = g.ents.get(b.spec); d.hidden = !e && !b.place; if (e) { const alone = b.place && g.players().every(p => p.bot || p.id === g.you); put(d.querySelector('span'), `Tu regardes ${e.info.n}. Clic pour changer de joueur${b.again ? '. Nouvelle manche demandée' : alone || b.place ? ', Espace pour relancer une manche' : ''}`); } }
    if (ground && !w && (this.at2 = (this.at2 || 0) + 1) % 7 === 0) this.area(); if (!q.big.hidden) this.big();
  }
  dist() { const c = this.br.circle(T()), p = this.g.body.p; return c ? Math.max(0, Math.hypot(p.x - c[0], p.z - c[1]) - c[2]) : 0; }

  // Point suivi par la carte : le joueur, le bus ou celui qu'on regarde.
  me() { const g = this.g, b = this.br; if (g.alive && b.air === 1 && b.path) { const p = b.bus.position; return [p.x, p.z, b.orbit.yaw]; } if (!g.alive && b.ph !== 'wait') { const e = g.ents.get(b.spec); if (e) return [e.pos.x, e.pos.z, e.yaw]; } return [g.body.p.x, g.body.p.z, g.body.yaw]; }
  draw(x, k, turn, s) {
    const b = this.br, m = b.map, g = this.g, now = T(), X = v => (v + m.hx) * k, Y = v => (v + m.hz) * k, W = m.hx * 2 * k, H = m.hz * 2 * k, i = this.pic; if (i.complete && i.naturalWidth) x.drawImage(i, 0, 0, W, H);
    const z = b.ph === 'wait' ? null : b.zone, c = b.circle(now); if (z) { x.fillStyle = 'rgba(64, 44, 140, .5)'; x.beginPath(); x.rect(-W, -H, W * 3, H * 3); x.arc(X(c[0]), Y(c[1]), Math.max(.1, c[2] * k), 0, TAU, true); x.fill(); x.lineWidth = 2.4 * s; x.strokeStyle = '#a99bff'; x.beginPath(); x.arc(X(c[0]), Y(c[1]), Math.max(.1, c[2] * k), 0, TAU); x.stroke(); if (z.b[2] > 0) { x.strokeStyle = '#ffffff'; x.lineWidth = 2 * s; x.beginPath(); x.arc(X(z.b[0]), Y(z.b[1]), z.b[2] * k, 0, TAU); x.stroke(); } }
    if (b.volt?.alive && b.ph !== 'wait') { const u = X(b.volt.pos.x), v = Y(b.volt.pos.z), r = 9 * s; x.save(); x.translate(u, v); x.rotate(-turn); x.fillStyle = '#7fd4ff'; x.strokeStyle = 'rgba(6,10,14,.9)'; x.lineWidth = r * .3; x.beginPath(); for (const [i, [a, c]] of [[.25, -1], [-.6, .15], [-.05, .15], [-.25, 1], [.6, -.2], [.05, -.2]].entries()) x[i ? 'lineTo' : 'moveTo'](a * r, c * r); x.closePath(); x.stroke(); x.fill(); x.restore(); }
    const [px, pz] = this.me(); if (z && z.b[2] >= 0 && Math.hypot(px - z.b[0], pz - z.b[1]) > z.b[2] && b.air !== 1) { x.setLineDash([7 * s, 6 * s]); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 1.8 * s; x.beginPath(); x.moveTo(X(px), Y(pz)); x.lineTo(X(z.b[0]), Y(z.b[1])); x.stroke(); x.setLineDash([]); }
    const p = b.path; if (p && b.ph === 'fly') { const q = Math.min(1, (now - p.at) / p.dur); x.setLineDash([10 * s, 7 * s]); x.strokeStyle = '#ffd98a'; x.lineWidth = 3 * s; x.beginPath(); x.moveTo(X(p.ax + (p.bx - p.ax) * q), Y(p.az + (p.bz - p.az) * q)); x.lineTo(X(p.bx), Y(p.bz)); x.stroke(); x.setLineDash([]); }
    if (b.ph !== 'wait' && b.air !== 1) for (const c of b.gear.cars.values()) { if (Math.hypot(c.x - px, c.z - pz) > 95 || c.r[0] && b.gear.mine?.c !== c) continue; const u = X(c.x), v = Y(c.z), r = 4.2 * s; x.fillStyle = '#ffe2a0'; x.strokeStyle = 'rgba(6,10,14,.9)'; x.lineWidth = r * .5; x.beginPath(); x.rect(u - r, v - r, r * 2, r * 2); x.stroke(); x.fill(); }
    if (b.ph !== 'wait') b.sites.draw(x, X, Y, s, turn, now);
    for (const e of g.ents.values()) { if (e.info.al === 0 || !e.alive) continue; const foe = g.foe(e.info), hot = now - (e.shotAt || -9) < 1.3; if (foe && !hot || b.ph === 'wait') continue; this.arrow(x, X(e.pos.x), Y(e.pos.z), e.yaw, foe ? '#ff5a46' : '#6fd3f2', 8 * s, foe); }
  }
  arrow(x, u, v, yaw, c, r, dot) { x.save(); x.translate(u, v); x.rotate(-yaw); x.fillStyle = c; x.strokeStyle = 'rgba(0,0,0,.7)'; x.lineWidth = r * .2; x.beginPath(); if (dot) x.arc(0, 0, r * .62, 0, TAU); else { x.moveTo(0, -r); x.lineTo(r * .72, r * .7); x.lineTo(0, r * .34); x.lineTo(-r * .72, r * .7); x.closePath(); } x.stroke(); x.fill(); x.restore(); }
  mini() {
    const c = document.querySelector('#map'), x = c.getContext('2d'), n = c.width, k = 1.4, [px, pz, yaw] = this.me(), m = this.br.map; x.clearRect(0, 0, n, n); x.save(); x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 1, 0, 7); x.clip(); x.fillStyle = '#0b2833'; x.fillRect(0, 0, n, n); x.translate(n / 2, n / 2); x.rotate(yaw); x.translate(-(px + m.hx) * k, -(pz + m.hz) * k); this.draw(x, k, yaw, 1); x.restore(); this.arrow(x, n / 2, n / 2, 0, '#fff', 11);
  }
  big() {
    const c = this.q.cv, x = c.getContext('2d'), m = this.br.map, k = c.width / (m.hx * 2), [px, pz, yaw] = this.me(); x.clearRect(0, 0, c.width, c.height); this.draw(x, k, 0, 1.5); x.textAlign = 'center'; x.lineJoin = 'round'; for (const [n, a, z] of m.names || []) { x.font = '700 25px "Big Shoulders Display", "Barlow Semi Condensed", sans-serif'; const u = (a + m.hx) * k, v = (z + m.hz) * k; x.lineWidth = 5; x.strokeStyle = 'rgba(8,10,12,.85)'; x.strokeText(n, u, v); x.fillStyle = '#f6f1e4'; x.fillText(n, u, v); } this.arrow(x, (px + m.hx) * k, (pz + m.hz) * k, yaw, '#ff5443', 19);
  }
  // Tableau des scores et classement final.
  table(l, end) {
    const g = this.g, w = el('div', 'tables'), t = el('table'), h = el('tr'); for (const s of end ? ['Joueur', 'Place', 'Élim.'] : ['Joueur', 'État', 'Élim.']) h.append(el('th', '', s)); t.append(h); const mine = end && l.find(p => p.id === g.you); l = end ? l.slice(0, 9) : [...l].sort((a, b) => (b.id === g.you) - (a.id === g.you) || (b.tm === g.me.tm) - (a.tm === g.me.tm) || b.al - a.al || b.k - a.k).slice(0, 16); if (end && !l.some(p => p.id === g.you)) l.push(mine || { ...g.me, pl: this.br.place || '–' });
    for (const p of l) { const r = el('tr', p.id === g.you ? 'me' : p.al || end ? '' : 'out'); r.append(el('td', '', p.n + (p.bot ? ' (bot)' : '')), el('td', '', end ? String(p.pl) : p.al ? 'En vie' : 'Éliminé'), el('td', '', String(p.k))); t.append(r); } w.append(t); return w;
  }
}
