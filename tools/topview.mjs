// Vue de dessus d'une grande map, pour la mini-carte : node tools/topview.mjs <port> <map> <page.mjs>
// <page.mjs> : module de test qui sait lancer le serveur et ouvrir une page (start, page, send, until).
import fs from 'fs';
const [port, map, lib] = process.argv.slice(2), { start, page, send, until } = await import(lib), g = await start(+port), a = await page(g, 'Carte', 2000, 1240, { quality: 'high' });
await send(a, { t: 'create', mode: 'br', map, bots: 0, squad: 1, diff: 0 }); await until(a, () => app.state === 'game' && app.game.alive, null, 120000);
const url = await a.evaluate(async () => {
  const { OrthographicCamera } = await import('three'), W = app.world, m = W.map, R = app.R, c = new OrthographicCamera(-m.hx, m.hx, m.hz, -m.hz, 1, 400); c.position.set(0, 200, 0); c.up.set(0, 0, -1); c.lookAt(0, 0, 0); c.updateMatrixWorld();
  app.game.update = () => { }; app.ui.frame = () => { }; for (const e of app.game.ents.values()) e.sol && (e.sol.root.visible = false); app.game.fx.wm.visible = false; if (app.game.br) app.game.br.root.visible = false; W.dome.visible = false; for (const o of W.land) if (o.material.alphaToCoverage) { o.material.alphaToCoverage = false; o.material.needsUpdate = true; } W.scene.fog.density = 0; W.sun.castShadow = false; R.setPixelRatio(1); R.setSize(2000, 2000 * m.hz / m.hx, false); R.toneMappingExposure = W.sky.exposure * 1.05; R.setRenderTarget(null); R.clear(); R.render(W.scene, c); return R.domElement.toDataURL('image/webp', .82);
});
fs.writeFileSync(`public/img/${map}_haut.webp`, Buffer.from(url.split(',')[1], 'base64')); console.log('ok', fs.statSync(`public/img/${map}_haut.webp`).size, a.errs[0] || ''); await g.stop(); process.exit(0);
