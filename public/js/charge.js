// Écran de chargement : les images du dossier public/charge, seules et en plein écran.
// Chargé avant le reste du jeu, sans aucune dépendance, pour s'afficher tout de suite. Tant qu'aucune image n'est là, on voit le logo et la barre qui sont dessous.
const box = document.querySelector('#load .art'), MAPS = ['ile', 'qasr', 'terminal', 'boreale'], ready = new Map();       // ready : une image prête d'avance par map
let all = null, list = [], at = 0, timer = 0, turn = 0;
const of = (f, id) => f.toLowerCase().startsWith(id), mix = l => l.map(f => [Math.random(), f]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const load = f => { const s = document.createElement('div'), im = new Image(), u = '/charge/' + encodeURIComponent(f); im.alt = ''; im.src = u; s.style.setProperty('--u', `url("${u}")`); s.append(im); return { f, s, im }; };
// Les images de la map d'abord ; à défaut, celles qui ne visent aucune map. Sans map (démarrage) : toutes.
function choose(id) { if (!id) return mix(all); const own = all.filter(f => of(f, id)); return mix(own.length ? own : all.filter(f => !MAPS.some(m => of(f, m)))); }
function prepare() { if (all) for (const m of MAPS) if (!ready.has(m)) { const f = choose(m)[0]; if (f) { const r = load(f); r.im.decode().catch(() => {}); ready.set(m, r); } } }

// Affiche l'image suivante quand elle est prête : d'un coup s'il n'y avait rien, sinon en fondu.
async function next(n, r) {
  if (!r) { if (!list.length || (box.children.length && list.length < 2)) return; r = load(list[at++ % list.length]); }
  try { await r.im.decode(); } catch { return; } if (n !== turn) return;
  const old = [...box.children]; box.append(r.s); if (old.length) { r.s.className = 'fade'; setTimeout(() => old.forEach(o => o.remove()), 900); }
}

export function open(id = '') {
  const n = ++turn; clearInterval(timer);
  const go = () => { if (n !== turn) return; const r = ready.get(id); ready.delete(id); list = choose(id); at = 0; if (r) { list = [r.f, ...list.filter(f => f !== r.f)]; at = 1; } next(n, r); };
  if (all) go(); else fetch('/charge/').then(r => r.json()).then(l => { all = l; go(); }).catch(() => { /* logo et barre */ });
  timer = setInterval(() => next(n), 6500);
}
export function close() { turn++; clearInterval(timer); setTimeout(() => { if (document.querySelector('#load').hidden) box.replaceChildren(); prepare(); }, 50); }
export function fail() { turn++; clearInterval(timer); box.replaceChildren(); }       // laisse voir le message d'erreur
open();
