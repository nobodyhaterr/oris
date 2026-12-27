// Panneau secret : s'ouvre quand le serveur a reconnu le pseudo et le mot tapé dans le chat, puis avec la touche P.
import * as THREE from 'three';
import { ITEM, rankName } from './pass.js';

const el = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s !== undefined) e.textContent = s; return e; };
const btn = (s, f, c) => { const b = el('button', c, s); b.onclick = () => f(b); return b; };
const HEAD = new THREE.Vector3(), D = new THREE.Vector3(), V = new THREE.Vector3();
// Options tenues par le serveur, puis celles qui ne concernent que cet écran.
const SRV = [['god', 'Invincible'], ['one', 'Un tir, un mort'], ['amm', 'Munitions infinies'], ['fly', 'Voler à travers les murs'], ['ghost', 'Invisible pour les bots']];
const LOC = [['wall', 'Voir à travers les murs'], ['aim', 'Visée automatique'], ['calm', 'Aucun recul']];

export class Admin {
  constructor(app) {
    this.a = app; this.ok = false; this.show = false; this.ch = new Set(); this.speed = 1; this.wh = new Map(); this.box = document.querySelector('#adm');
    addEventListener('keydown', e => { if (!this.ok || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range') return; if (e.code === 'KeyP' && !e.repeat) { e.preventDefault(); this.toggle(); } else if (this.show && e.code === 'Escape') this.toggle(false); });
  }
  get amm() { return this.ch.has('amm'); }
  // Réponse du serveur : droits accordés, ou options changées.
  off() { if (this.show) this.toggle(false); this.ok = false; this.ch.clear(); }      // pseudo changé : plus de panneau ni de triche
  set(l) { const first = !this.ok; this.ok = true; const loc = LOC.map(q => q[0]).filter(k => this.ch.has(k)); this.ch = new Set([...l, ...loc]); if (first) { this.a.audio.ui('ok'); this.toggle(true); } else if (this.show) this.draw(); }
  send(o, v) { this.a.net.send({ t: 'adm', o, v }); }
  toggle(v = !this.show) {
    const a = this.a, game = a.state === 'game'; if (v && a.state === 'loading') return; this.show = v; this.box.hidden = !v;
    if (v) { this.draw(); if (game) { a.input.on = false; a.input.clear(); document.querySelector('#pause').hidden = true; a.input.unlock(); } }
    else if (game) { a.input.on = true; a.input.clear(); a.input.lock(); clearTimeout(this.back); this.back = setTimeout(() => { if (a.state === 'game' && !this.show && !a.input.locked) a.ui.pause(true); }, 2200); }
  }
  prog(f) { const a = this.a; f(a.pr.p, a.pr); a.pr.levels(); a.save(); a.net.me(); a.ui.moi(); if (a.state === 'menu') a.ui.tab(a.menu.tab); this.draw(); }
  draw() {
    const a = this.a, b = this.box, game = a.state === 'game', br = !!a.game.br, y = b.scrollTop, sec = (t, ...l) => { const s = el('section'); s.append(el('h3', '', t), ...l); b.append(s); return s; }, row = (...l) => { const r = el('div', 'jets'); r.append(...l); return r; };
    b.replaceChildren(); const h = el('header'); h.append(el('h2', '', 'Panneau secret'), btn('Fermer', () => this.toggle(false))); b.append(h);
    if (game) {
      const flip = ([k, n]) => { const q = btn(n, () => { if (SRV.some(s => s[0] === k)) this.send('ch', k); else { this.ch.has(k) ? this.ch.delete(k) : this.ch.add(k); this.draw(); } }, 'bascule'); q.setAttribute('role', 'switch'); q.setAttribute('aria-checked', this.ch.has(k)); return q; };
      const l = el('div', 'bascules'); l.append(...SRV.map(flip), ...LOC.map(flip)); sec('Triche', l, a.ui.opts('Vitesse', [1, 1.5, 2, 3].map(v => ({ v, n: v === 1 ? 'Normale' : `× ${String(v).replace('.', ',')}` })), this.speed, v => { this.speed = v; }), row(btn('Me soigner', () => this.send('heal')), btn('Derrière l’ennemi le plus proche', () => { this.send('tp'); this.toggle(false); })));
      const say = el('input'); Object.assign(say, { type: 'text', maxLength: 90, placeholder: 'Annonce pour tout le monde' }); say.setAttribute('aria-label', 'Annonce pour tout le monde'); const f = el('form', 'annonce'); f.onsubmit = e => { e.preventDefault(); if (say.value.trim()) { this.send('say', say.value); say.value = ''; } }; f.append(say, el('button', '', 'Envoyer')); f.lastChild.type = 'submit'; say.onkeydown = e => { e.stopPropagation(); if (e.code === 'Escape') say.blur(); };
      sec('Partie', row(btn('Figer les bots', () => this.send('ice')), btn('Éliminer tous les ennemis', () => this.send('wipe')), btn('Gagner la partie', () => { this.send('win'); this.toggle(false); }), ...(br ? [btn('Fermer la zone', () => this.send('zone')), btn('Aller voir VOLTAR', () => { this.send('tp', 'boss'); this.toggle(false); }), btn('Pluie de butin', () => this.send('surprise'))] : [btn('Ajouter un bot', () => this.send('bots', 1)), btn('Retirer un bot', () => this.send('bots', -1))])), f);
      sec('Donner une arme', row(...Object.entries(a.W).filter(([id, w]) => w.rpm && id !== 'knife' && (br || w.slot === 1)).map(([id, w]) => btn(w.name, () => this.send('arm', id)))));
    }
    const p = a.pr.p, L = a.pr.lv, wipe = btn('Remettre ma progression à zéro', q => { if (!q.dataset.sure) { q.dataset.sure = 1; q.textContent = 'Tout effacer ? Clique encore'; return; } this.prog(p => { Object.assign(p, { xp: 0, lv: 0, coins: 0, rp: 0, box: [0, 0], own: {}, ti: '', ba: 'encre', wins: 0, games: 0, open: 0 }); a.S.skins = {}; }); });
    const rk = el('select'); rk.setAttribute('aria-label', 'Rang'); for (let i = 0; i < 12; i++) { const o = el('option', '', rankName(i)); o.value = i; rk.append(o); } rk.value = a.pr.rank; rk.onchange = () => this.prog(p => { p.rp = +rk.value * 100 + 50; });
    sec('Progression', el('p', 'mute', `Niveau ${L.n}, ${p.coins.toLocaleString('fr-FR')} pièces, ${p.box[0] + p.box[1]} caissons`), row(btn('+ 1 000 XP', () => this.prog(p => { p.xp += 1000; })), btn('+ 10 000 XP', () => this.prog(p => { p.xp += 10000; })), btn('Niveau 50', () => this.prog((p, r) => { while (r.lv.n < 50) p.xp += 500; })), btn('+ 1 000 pièces', () => this.prog(p => { p.coins += 1000; })), btn('+ 5 caissons', () => this.prog(p => { p.box[0] += 5; })), btn('+ 5 caissons blindés', () => this.prog(p => { p.box[1] += 5; })), btn('Tout débloquer', () => this.prog(p => { for (const id in ITEM) p.own[id] = 1; }))), rk, wipe);
    b.append(el('p', 'mute', 'Touche P pour ouvrir ou fermer.')); b.scrollTop = y;
  }

  // Visée automatique : se cale sur la tête visible la plus proche du viseur pendant la visée ou le tir.
  frame(g, dt, on) {
    if (!this.ch.has('aim') || !on || !(g.ads || g.app.input.fire)) return; const b = g.body, c = b.cam; let best = null, bd = .45;
    for (const e of g.ents.values()) { if (!e.alive || !e.sol || !g.foe(e.info)) continue; HEAD.copy(e.pos); HEAD.y += e.fl & 1 ? 1.08 : 1.6; D.copy(HEAD).sub(c); const L = D.length(); D.divideScalar(L); const an = Math.acos(Math.min(1, D.dot(b.dir))); if (an > bd || !g.world.physics.clear(c.x, c.y, c.z, HEAD.x, HEAD.y, HEAD.z, .3)) continue; bd = an; best = { y: Math.atan2(-D.x, -D.z), p: Math.asin(D.y) }; }
    if (!best) return; const k = 1 - Math.exp(-dt * 26); let dy = best.y - b.ry - b.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); b.yaw += dy * k; b.pitch += (best.p - b.rp - b.pitch) * k;
  }
  // Silhouettes des ennemis, dessinées par-dessus tout.
  walls(g) {
    const on = this.ok && this.ch.has('wall') && g.state === 'play', cam = this.a.cam, seen = new Set();
    if (on) for (const e of g.ents.values()) {
      if (!e.alive || !g.foe(e.info)) continue; V.copy(e.pos).project(cam); const y0 = V.y; if (V.z > 1) continue; V.copy(e.pos); V.y += e.fl & 1 ? 1.35 : 1.85; V.project(cam); if (Math.abs(V.x) > 1.05 || V.y < -1.1 || y0 > 1.1) continue;
      let q = this.wh.get(e.id); if (!q) { q = el('div', 'wh'); q.append(el('span', '', e.info.n)); document.querySelector('#marks').append(q); this.wh.set(e.id, q); } seen.add(e.id); const H = innerHeight, h = Math.max(7, (V.y - y0) * H / 2), w = Math.max(4, h * .42); q.style.cssText = `width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;transform:translate(${((V.x + 1) * innerWidth / 2 - w / 2).toFixed(1)}px,${((1 - V.y) * H / 2).toFixed(1)}px)`;
    }
    for (const [id, q] of this.wh) if (!seen.has(id)) { q.remove(); this.wh.delete(id); }
  }
}
