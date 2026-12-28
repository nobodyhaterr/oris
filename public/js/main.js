// Démarrage : rendu, réseau, réglages, scène du menu et boucle principale.
import * as THREE from 'three';
import { Post } from './post.js';
import { World, shadowCache } from './world.js';
import { QUALITY, LEVELS, gpuName, pickLevel } from './quality.js';
import { Game } from './game.js';
import { Input } from './player.js';
import { ViewModel } from './viewmodel.js';
import { Audio } from './audio.js';
import { Soldier, DEFAULT_LOOK, prepare } from './soldier.js';
import { loadKit } from './tenue.js';
import { probe as light } from './light.js';
import { open as poster } from './charge.js';
import { buildGun, gunMaterials } from './guns.js';
import { UI } from './ui.js';
import { Progress } from './pass.js'; import { Admin } from './admin.js';
import { Studio } from './studio.js';
import { DANCES } from './dances.js';
import { ITEMS } from './royale.js';
import { SKINS, FAMILIES, skinMaterials, TIME, VIEW_H } from './skins.js';

const DEFAULTS = { name: '', look: DEFAULT_LOOK, lo: { p: 'm4', po: 'reddot', s: 'glock', so: 'iron', g: 'frag', sup: 0, fin: 0 }, ret: 0, retc: '#ff3b2e', skins: {}, cross: { style: 0, color: '#f4f1e6', size: 7, gap: 1 }, sens: 1, adsSens: 1, inv: false, fov: 80, vol: .7, mix: {}, quality: 'auto', fps: false, pad: false, padSens: 1.8, keySens: 1, run: false, create: { map: 'qasr', mode: 'tdm', bots: 9, diff: 1, minutes: 10, squad: 1, brBots: 45 } };

const canvas = document.getElementById('c');
const app = window.app = {
  S: load(), cam: new THREE.PerspectiveCamera(80, 1, .05, 900), state: 'boot',
  skinOf(w) { const s = this.S.skins?.[w]; return SKINS[s] ? s : ''; },
  card() { return this.pr.card(); },
  save() { try { localStorage.setItem('ldm', JSON.stringify(this.S)); } catch { /* navigation privée */ } },
  spot(id) { const v = { qasr: [3.9, 1.55, 5.2, .62], terminal: [-21.6, 1.55, 3.4, -1.25], zone51: [-2.4, 1.55, 9.4, -.26], ile: [-7, 1.7, 40, .12] }[id], w = app.world; return w?.map.id === id && v ? SPOTS_OK[id] ||= safeSpot(w, v) : v; },
};
function load() { let s = {}; try { s = JSON.parse(localStorage.getItem('ldm')) || {}; } catch { /* rien d'enregistré */ }
  if (s.v !== 2) { delete s.quality; delete s.autoLevel; s.v = 2; }  /* nouvelle version : retour au réglage automatique */
  const o = { ...DEFAULTS, ...s }; for (const k of ['look', 'lo', 'skins', 'cross', 'create', 'mix']) o[k] = { ...DEFAULTS[k], ...s[k] }; return o; }

// ---- rendu ---------------------------------------------------------------
const R = app.R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
R.toneMapping = THREE.CustomToneMapping; R.shadowMap.type = THREE.PCFSoftShadowMap; R.autoClear = false; R.info.autoReset = false;
app.gpu = gpuName(R); shadowCache(R, () => app.world); R.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);   // du plus proche au plus loin : moins de pixels calculés pour rien
app.vm = new ViewModel(); app.input = new Input(canvas); app.audio = new Audio(); app.audio.vol = app.S.vol; app.audio.mix = app.S.mix; app.pr = new Progress(app); app.adm = new Admin(app); app.game = new Game(app); app.ui = new UI(app);
const post = app.post = new Post(R); let scale = 1;
// « auto » : niveau choisi d'après la carte graphique, puis abaissé si le jeu rame.
app.level = () => app.S.quality === 'auto' ? app.S.autoLevel || (app.S.autoLevel = pickLevel(app.gpu)) : QUALITY[app.S.quality] ? app.S.quality : 'medium';
app.applyQuality = () => { app.lv = app.level(); app.q = QUALITY[app.lv]; R.shadowMap.enabled = app.q.shadow > 0; R.shadowMap.type = app.q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; scale = 1; tune.reset(); resize(); };
// Change de niveau sans recharger la map.
app.restyle = async () => { app.applyQuality(); const w = app.world; if (!w || w.lv === app.lv) return; w.lv = app.lv; await loadKit(R, app.q); app.vm.low = !app.q.cheap; app.vm.setLook(app.S.look, !!app.q.cheap); menu.sol?.cheap(!!app.q.cheap); w.restyle(app.q).then(() => { if (app.state === 'menu' && w === app.world) w.moving(true); }); app.game.restyle(); };
function resize() {
  const w = innerWidth, h = innerHeight, q = app.q, pr = Math.min(devicePixelRatio || 1, q.pr, Math.sqrt(q.px / Math.max(1, w * h))) * scale; R.setPixelRatio(pr); R.setSize(w, h, false); app.cam.aspect = w / h; app.cam.updateProjectionMatrix(); app.vm.cam.aspect = w / h; app.vm.cam.updateProjectionMatrix();
  const s = R.getDrawingBufferSize(new THREE.Vector2()); if (q.samples) post.setup(s.x, s.y, q); else post.free();
}

// Résolution adaptative : vise 60 images par seconde, baisse vite, remonte prudemment.
const tune = {
  reset() { this.low = this.high = this.bad = 0; this.wait = 8; this.cpu = this.n = 0; },
  tick(fps, cpu) {                                                      // toutes les demi-secondes
    const work = cpu * fps / 1000;                                      // part du temps passée dans le calcul, pas dans l'image
    if (fps < 53) { this.high = 0; if (++this.low >= 2 && scale > .5 && work < .8) { scale = Math.max(.5, scale * Math.max(.78, Math.min(.94, Math.sqrt(fps / 60)))); this.low = 0; if (this.raised) { this.wait = Math.min(120, this.wait * 2); this.raised = false; } resize(); } }
    else { this.low = 0; if (scale < 1 && ++this.high > this.wait * 2) { this.high = 0; this.raised = true; scale = Math.min(1, scale + .08); resize(); } }
    this.bad = fps < 40 && (scale <= .55 || work > .8) ? this.bad + 1 : 0;
    if (this.bad > 7 && app.S.quality === 'auto' && app.lv !== 'min') { app.S.autoLevel = LEVELS[LEVELS.indexOf(app.lv) - 1]; app.save(); app.restyle(); app.ui.toast(`Graphismes passés en « ${app.q.n} » pour garder le jeu fluide`); }
  },
};
addEventListener('resize', resize);
// L'œil s'habitue : l'image s'éclaircit peu à peu à l'intérieur.
function render(scene, vm, dt = .016) {
  R.info.reset(); const w = app.world, o = w.sky.open, p = app.state === 'game' ? app.game.pv : null, l = p ? (p[0] + p[1] + p[2]) / 3 : o, want = Math.max(.9, Math.min(w.map.br ? 2.5 : 1.9, (o / (l * .88 + o * .12)) ** (w.map.br ? .6 : .38))) * (app.state === 'game' && app.game.therm ? .7 : 1); post.eye += (want - post.eye) * Math.min(1, dt * 1.6);
  const ex = R.toneMappingExposure = w.sky.exposure * post.eye; if (app.q.samples) { post.render(w, app.cam, vm ? app.vm : null, ex, performance.now() / 1000); return; } R.setRenderTarget(null); R.clear(); R.render(scene, app.cam); if (vm) { R.clearDepth(); R.render(app.vm.scene, app.vm.cam); }
}

// ---- réseau --------------------------------------------------------------
const net = app.net = { send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }, me() { this.send({ t: 'me', name: app.S.name, look: app.S.look, lo: app.S.lo, sk: app.S.skins, cd: app.card() }); } };
function connect() {
  const ws = net.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); ws.onopen = () => { net.me(); app.ui.online(true); }; ws.onmessage = e => message(JSON.parse(e.data));
  ws.onclose = () => { app.ui.online(false); if (app.state === 'game' || app.state === 'loading') toMenu(); setTimeout(connect, 1500); };
}
const waiting = [];
async function message(m) {
  if (m.t === 'hello') { app.me = m.id; app.W = { ...m.weapons, ...ITEMS }; app.maps = m.maps; app.modes = m.modes; app.urls = m.urls; app.audio.songs = m.songs || {}; app.audio.song(app.state === 'menu'); app.ui.ready(); }
  else if (m.t === 'rooms') app.ui.rooms(m.rooms); else if (m.t === 'err') { app.ui.toast(m.s); if (app.state === 'menu') app.input.unlock(); } else if (m.t === 'pong') app.ping = Math.round(performance.now() - m.c);
  else if (m.t === 'pinv') app.ui.invited(m); else if (m.t === 'party') { app.party = m.id ? m : null; app.ui.partyChanged(); }
  else if (m.t === 'ann' && app.state !== 'game') app.ui.toast(m.s);
  else if (m.t === 'adm') m.off ? app.adm.off() : app.adm.set(m.ch); else if (m.t === 'joined') enter(m.room, m.you); else if (m.t === 'round') enter(m.room, app.game.you);
  else if (app.state === 'loading') waiting.push(m); else if (app.state === 'game') app.game.on(m);
}
setInterval(() => net.send({ t: 'ping', c: performance.now() }), 2000);

async function setWorld(id, label) { if (app.world?.map.id === id && app.world.lv === app.lv) return; app.ui.loading(label, 0); await new Promise(r => setTimeout(r, 30)); const w = await World.load(R, id, app.q, p => app.ui.loading(label, p)); w.lv = app.lv; app.world?.dispose(); app.world = w; R.compile(w.scene, app.cam); }
let entering = 0;
async function enter(room, you) {
  const turn = ++entering;
  app.game.leave(); app.state = 'loading'; const mp = app.maps.find(m => m.id === room.map); poster(mp.id); app.ui.loading('Chargement', 0); app.ui.show('load'); waiting.length = 0; menuOff(); if (app.world?.map.id === room.map && room.mode !== 'br') { app.world.dispose(); app.world = null; }       // map neuve : pas d'anciens impacts
  try { await setWorld(room.map, 'Préparation du terrain'); app.ui.loading('Équipement des joueurs', 1); for (const p of room.players) if (p.id !== you) { prepare(p.look, p.lo, p.sk); await new Promise(r => setTimeout(r)); if (turn !== entering) return; } } catch (e) { console.error(e); if (turn !== entering) return; app.ui.toast("La map n'a pas pu se charger."); return toMenu(); }
  if (turn !== entering) return;                                       // parti ou passé à une autre map entre-temps
  app.game.enter(room, you, app.world); app.game.fx.fin.warm(R, app.cam); app.state = 'game'; app.audio.ambience(app.world.map.sky); app.input.on = true; app.input.clear(); app.ui.show('hud'); for (const m of waiting.splice(0)) app.game.on(m); app.input.lock(); app.ui.pause(!app.input.locked);
}
function toMenu() { entering++; net.send({ t: 'leave' }); app.game.leave(); app.input.on = false; app.input.unlock(); app.audio.stopAmbience(); app.state = 'menu'; app.ui.show('menu'); }
app.toMenu = toMenu; app.resume = () => { app.audio.start(); app.input.lock(); };
document.addEventListener('pointerlockchange', () => { if (app.state === 'game') { app.ui.pause(!app.input.locked); if (!app.input.locked) app.input.clear(); } });

// ---- scène du menu ---------------------------------------------------------
// Point de vue du menu : rien ne doit cacher le soldat, ni de loin ni dans l'onglet Opérateur. Sinon on tourne un peu la caméra, ou on la déplace.
const SPOTS_OK = {};
function safeSpot(w, v) {
  const F = w.physics, seen = (c, p) => [.35, 1.0, 1.62].every(h => F.clear(c.x, c.y, c.z, p.x, p.y + h, p.z, .05));
  for (const back of [0, -1.2, 1.2, -2.4]) for (const dy of [0, .25, -.25, .5, -.5, .8, -.8, 1.2, -1.2]) {
    const yaw = v[3] + dy, f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), r = new THREE.Vector3(-f.z, 0, f.x), c = new THREE.Vector3(v[0], v[1] - .1, v[2]).addScaledVector(f, back); let ok = true;
    for (const x of [.72, 0]) { const p = c.clone().addScaledVector(f, 3.7).addScaledVector(r, x); p.y = F.ground(p.x, p.z, v[1]); if (Math.abs(p.y - (v[1] - 1.55)) > .6 || !F.clear(p.x, p.y + .3, p.z, p.x, p.y + 1.85, p.z, .3) || !seen(c, p) || !seen(c.clone().addScaledVector(f, 1.35).addScaledVector(r, .26 * (x ? 1 : 0)).setY(p.y + 1.32), p)) { ok = false; break; } }
    if (ok) return [c.x, v[1], c.z, yaw];
  }
  return v;
}
const menu = app.menu = { yaw: .5, tab: 'play', gunRot: 0 };
app.refreshMenu = () => { const S = app.S; if (menu.sol) { menu.sol.setLook(S.look); menu.sol.setGun(S.lo.p, S.lo.po, S.lo.sup, S.lo.fin, app.skinOf(S.lo.p)); } menu.gkey = null; };
function menuOff() { app.world?.moving(app.q.dyn); menu.sol?.dispose(); menu.sol = null; for (const q of menu.mates?.values() || []) q.sol.dispose(); menu.mates = new Map(); for (const e of document.querySelectorAll('#mates span')) e.remove(); if (menu.gun) { menu.gun.root.parent?.remove(menu.gun.root); menu.gun = null; menu.gkey = null; } if (menu.fill) { menu.fill.parent?.remove(menu.fill); menu.fill = null; } }
function menuScene(dt, t) {
  const S = app.S, w = app.world, v = app.spot(w.map.id), wide = innerWidth > 820, cam = app.cam; if (cam.fov !== 42) { cam.fov = 42; cam.updateProjectionMatrix(); }
  if (!menu.sol || menu.w !== w) { menuOff(); menu.w = w; menu.sol = new Soldier(S.look); menu.sol.setGun(S.lo.p, S.lo.po, S.lo.sup, S.lo.fin, app.skinOf(S.lo.p)); w.scene.add(menu.sol.root); w.moving(true); menu.fill = new THREE.DirectionalLight('#fff1de', w.map.sky === 'night' ? 2.2 : .9); w.scene.add(menu.fill, menu.fill.target); }
  cam.position.set(v[0], v[1] - .1, v[2]); cam.rotation.set(-.035 + Math.sin(t * .3) * .004, v[3] + Math.sin(t * .21) * .01, 0, 'YXZ'); cam.updateMatrixWorld(); const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize(), r = new THREE.Vector3(-f.z, 0, f.x);
  menu.zoom = (menu.zoom || 0) + ((menu.tab === 'look' ? 1 : 0) - (menu.zoom || 0)) * Math.min(1, dt * 5); const z = menu.zoom, d = 3.7, x = wide ? .72 : 0, p = cam.position.clone().addScaledVector(f, d).addScaledVector(r, x); p.y = w.physics.ground(p.x, p.z, v[1]);
  if (z > .002) { cam.position.addScaledVector(f, 1.35 * z).addScaledVector(r, wide ? .26 * z : 0); cam.position.y += (p.y + 1.32 - cam.position.y) * z; cam.rotation.x += (-.02 - cam.rotation.x) * z; cam.updateMatrixWorld(); } menu.fill.position.copy(cam.position).addScaledVector(r, -2).setY(4); menu.fill.target.position.copy(p).setY(1);
  menu.sol.root.position.copy(p); menu.sol.root.rotation.y = v[3] + Math.PI + menu.yaw; menu.sol.pose(dt, { mx: 0, mz: 0, pitch: -.12 }); w.probe(p.x, 1.2, p.z, menu.sol.probe.value);
  mates(dt, w, p, f, r, v, z);
}
// Amis du groupe : à côté de toi, avec leur tenue et leur arme, et leur pseudo au-dessus.
const SPOTS = [[1.2, .7, -.35], [-1.1, .85, .4], [2.15, 1.45, -.6]];
function mates(dt, w, p, f, r, v, z) {
  const P = app.party, L = (P?.m || []).filter(q => q.id !== app.me), box = document.querySelector('#mates'), seen = new Set(); menu.mates ||= new Map();
  L.slice(0, 3).forEach((q, i) => { seen.add(q.id); let o = menu.mates.get(q.id); const key = JSON.stringify([q.look, q.lo, q.sk?.[q.lo?.p]]);
    if (!o) { o = { sol: new Soldier(q.look || {}), tag: document.createElement('span') }; w.scene.add(o.sol.root); box.append(o.tag); menu.mates.set(q.id, o); }
    if (o.key !== key) { o.key = key; o.sol.setLook(q.look || {}); const lo = q.lo || {}; o.sol.setGun(lo.p || 'm4', lo.po || 'iron', lo.sup || 0, lo.fin || 0, q.sk?.[lo.p] || ''); }
    const [dx, dd, yw] = SPOTS[i], at = p.clone().addScaledVector(r, dx).addScaledVector(f, dd); at.y = w.physics.ground(at.x, at.z, v[1]); o.sol.root.position.copy(at); o.sol.root.rotation.y = v[3] + Math.PI + yw; o.sol.root.visible = z < .5; o.sol.pose(dt, { mx: 0, mz: 0, pitch: -.1 }); w.probe(at.x, 1.2, at.z, o.sol.probe.value);
    const t = at.clone().setY(at.y + 2.02).project(app.cam), lead = P.lead === q.id; o.tag.textContent = (lead ? '★ ' : '') + q.n; o.tag.className = lead ? 'chef' : ''; o.tag.hidden = z > .5 || t.z > 1; o.tag.style.transform = `translate(${((t.x + 1) / 2 * innerWidth).toFixed(0)}px, ${((1 - t.y) / 2 * innerHeight).toFixed(0)}px) translate(-50%, -100%)`; });
  for (const [id, o] of menu.mates) if (!seen.has(id)) { o.sol.dispose(); o.tag.remove(); menu.mates.delete(id); }
}
let drag = null; canvas.addEventListener('pointerdown', e => { if (app.state === 'menu') drag = e.clientX; else if (app.state === 'game' && !app.input.locked) app.resume(); }); addEventListener('pointermove', e => { if (drag !== null) { menu.yaw += (e.clientX - drag) * .008; drag = e.clientX; } }); addEventListener('pointerup', () => { drag = null; });

// ---- boucle ----------------------------------------------------------------
let last = performance.now(), slow = 0, fast = 0, acc = 0, frames = 0;
function frame(n) {
  requestAnimationFrame(frame); step(n);
}
function step(n) {
  const raw = (n - last) / 1000, dt = Math.min(.05, Math.max(0, raw)); last = n; if (!app.world || app.state === 'loading' || app.state === 'boot') return; const t = n / 1000; app.world.update(t); TIME.value = t % 3600; VIEW_H.value = canvas.height * .5;
  const c0 = performance.now(); acc += raw; frames++; if (acc > .5) { app.fps = Math.round(frames / acc); app.ui.fps(app.fps); if (document.visibilityState === 'visible' && app.state === 'game' && app.fps > 6 && !app.fixed) tune.tick(app.fps, tune.cpu / Math.max(1, tune.n)); acc = frames = 0; tune.cpu = tune.n = 0; }
  const st = app.studio; if (app.state === 'menu' && (st.full || ['arms', 'pass', 'shop'].includes(menu.tab))) {
    st.place = st.full ? [0, .11] : menu.tab === 'pass' ? [0, .05] : [.19, .02]; if (!st.full && menu.tab === 'arms') { const S = app.S, id = menu.show || S.lo.p; st.gun(id, { optic: id === S.lo.p ? S.lo.po : id === S.lo.s ? S.lo.so : 'iron', sup: id === 'knife' ? 0 : S.lo.sup, fin: S.lo.fin, skin: menu.skin ?? app.skinOf(id) }); }
    st.update(dt, t, menu.yaw); R.info.reset(); const ex = R.toneMappingExposure = 1.05; if (app.q.samples) post.render(st, st.cam, null, ex, t); else { R.setRenderTarget(null); R.clear(); R.render(st.scene, st.cam); }
  } else if (app.state === 'menu') { menuScene(dt, t); if (app.game.fx && app.game.world === app.world) app.game.fx.update(dt, t, app.cam, canvas.height); render(app.world.scene, false, dt); }
  else { const g = app.game; app.input.tick(dt, app.S, g); g.update(dt, app.cam); g.fx.update(dt, t, app.cam, canvas.height); app.ui.frame(g, dt); app.input.end(); render(app.world.scene, g.alive && g.state === 'play' && !g.scoped && !g.third, dt); }
  tune.cpu += performance.now() - c0; tune.n++;
}
app.step = step; app.info = () => ({ ...R.info.render, w: canvas.width, h: canvas.height, scale, level: app.lv });

// Silhouettes d'armes pour les menus et le fil d'éliminations.
function icons() {
  const W = 256, H = 104, rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), s = new THREE.Scene(), m = new THREE.MeshBasicMaterial({ color: '#fff' }), buf = new Uint8Array(W * H * 4), out = {}, tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping;
  for (const id of Object.keys(app.W)) {
    const g = buildGun(id, { optic: app.W[id].slot === 1 && app.W[id].optics[0] === 'scope' ? 'scope' : 'iron', mats: new Proxy({}, { get: () => m }), shadow: false }), b = new THREE.Box3().setFromObject(g.root), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), k = Math.max(z.z / 2 * 1.04, z.y / 2 * W / H * 1.06), cam = new THREE.OrthographicCamera(-k, k, k * H / W, -k * H / W, .01, 5); cam.position.set(2, c.y, c.z); cam.lookAt(0, c.y, c.z); s.add(g.root);
    R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.render(s, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, buf); s.remove(g.root); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'), im = x.createImageData(W, H); for (let y = 0; y < H; y++) im.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); x.putImageData(im, 0, 0); out[id] = cv.toDataURL();
  }
  // silhouettes des danses, pour la roue
  const n = 160, rd = new THREE.WebGLRenderTarget(n, n, { samples: 4 }), px = new Uint8Array(n * n * 4), sol = new Soldier({ camo: 0, vest: 2, head: 5, face: 4 }, { low: true, cheap: true }), cam = new THREE.OrthographicCamera(-1.08, 1.08, 1.08, -1.08, .1, 9); cam.position.set(0, .98, -4); cam.lookAt(0, .98, 0); s.add(sol.root); s.overrideMaterial = m; app.danceIcons = {};
  for (const d of DANCES) { sol.dance(d.id, (d.pic + d.beats) * 60 / d.bpm); R.setRenderTarget(rd); R.setClearColor(0, 0); R.clear(); R.render(s, cam); R.readRenderTargetPixels(rd, 0, 0, n, n, px); const cv = document.createElement('canvas'); cv.width = cv.height = n; const x = cv.getContext('2d'), im = x.createImageData(n, n); for (let y = 0; y < n; y++) im.data.set(px.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4); x.putImageData(im, 0, 0); app.danceIcons[d.id] = cv.toDataURL(); }
  sol.dispose(); rd.dispose(); R.setRenderTarget(null); rt.dispose(); R.toneMapping = tm; app.icons = out;
}

app.boot = async () => { app.applyQuality(); const kit = loadKit(R, app.q); await setWorld('qasr', 'Préparation du terrain'); await kit; app.vm.low = !!app.q.cheap; icons(); app.studio = new Studio(app); app.state = 'menu'; app.ui.show('menu'); requestAnimationFrame(frame); };
app.rebuild = async () => { app.restyle(); };
connect();
