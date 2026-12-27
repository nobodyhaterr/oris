// Écran de chargement : grandes images en plein écran (dossier public/charge), nom de la map et conseils.
// Chargé avant le reste du jeu, sans aucune dépendance, pour s'afficher tout de suite.
const $ = s => document.querySelector('#load ' + s), MAPS = ['ile', 'qasr', 'terminal', 'boreale'], TIPS = [
  ['', 'C en courant : tu glisses. Espace pendant la glissade, et tu en sors en sautant.'], ['', 'B ouvre la roue des danses. Tous ceux qui sont autour entendent la musique.'], ['', 'En visant, garde Maj enfoncé pour retenir ton souffle.'], ['', 'A et E te penchent à gauche ou à droite : regarde derrière un mur sans te montrer.'], ['', 'Onglet Opérateur : camouflage, coiffure, visage et gilet se changent à tout moment.'], ['', 'Espace face à un muret ou une caisse : tu l’escalades.'],
  ['ile', 'H te soigne tout de suite, sans changer d’arme.'], ['ile', 'M ouvre la carte de l’île.'], ['ile', 'L’orage fait de plus en plus mal. Pars avant qu’il n’arrive.'], ['ile', 'VOLTAR garde le sommet de la Tour ORIS. Monte avec des munitions.'], ['ile', 'Entre dans une colonne d’air et appuie sur Espace pour monter en haut des tours.'], ['ile', 'Espace pour sauter du bus, puis encore Espace pour ouvrir le parachute.'],
];
const pick = l => l[Math.random() * l.length | 0]; let all = null, map = '', list = [], at = 0, timer = 0, turn = 0, tip = ''; const ready = new Map();       // une image prête d'avance par map
const mine = f => { const m = MAPS.find(m => f.toLowerCase().startsWith(m)); return !m || m === map || !map; };

const load = f => { const im = new Image(); im.alt = ''; im.src = '/charge/' + encodeURIComponent(f); return im; };
const choose = id => { const own = all.filter(f => f.toLowerCase().startsWith(id)); return pick(own.length ? own : all.filter(f => !MAPS.some(m => f.toLowerCase().startsWith(m)))); };
function prepare() { if (all) for (const m of MAPS) if (!ready.has(m)) { const f = choose(m); if (f) { const im = load(f); im.decode().catch(() => {}); ready.set(m, { f, im }); } } }

// Affiche l'image suivante quand elle est prête, en fondu.
async function next(n = turn) {
  if (!list.length || n !== turn) return; const f = list[at++ % list.length], im = [...ready.values()].find(r => r.f === f)?.im || load(f); try { await im.decode(); } catch { return; } if (n !== turn) return;
  const box = $('.art'), old = [...box.children]; box.append(im); im.getBoundingClientRect(); im.classList.add('on'); setTimeout(() => old.forEach(o => o.remove()), 900);
}
function advise() { const l = TIPS.filter(t => (!t[0] || t[0] === map) && t[1] !== tip); tip = pick(map === 'ile' && Math.random() < .7 ? l.filter(t => t[0]) : l)[1]; $('.tip').textContent = tip; }

export function open(id = '', title = '', mode = '') {
  map = id; const n = ++turn; clearInterval(timer); $('.t').textContent = title; $('.m').textContent = mode; advise();
  const go = () => { if (n !== turn) return; const own = all.filter(f => id && f.toLowerCase().startsWith(id)), rest = all.filter(f => mine(f) && !own.includes(f)), mix = l => l.map(f => [Math.random(), f]).sort((a, b) => a[0] - b[0]).map(x => x[1]); list = [...mix(own), ...mix(rest)]; const r = ready.get(id); if (r) list = [r.f, ...list.filter(f => f !== r.f)]; at = 0; next(n); ready.delete(id); };
  if (all) go(); else fetch('/charge/').then(r => r.json()).then(l => { all = l; go(); }).catch(() => { /* fond uni */ });
  timer = setInterval(() => { next(n); advise(); }, 6500);
}
export function close() { turn++; clearInterval(timer); setTimeout(() => { if (document.querySelector('#load').hidden) $('.art').replaceChildren(); prepare(); }, 50); }
open();
