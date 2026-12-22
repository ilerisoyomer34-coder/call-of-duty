// Duman testi: derlenmiş oyunu başsız Chromium'da açar, menü → görev → poligon akışlarını
// sürer, hata olup olmadığını denetler ve ekran görüntüleri alır (tools/shots/).
// Kullanım: npm test   (önce derler)
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, existsSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// Denge ölçümünün beklediği çarpan tablodan (değer değişince test eskimesin)
import { DIFFICULTY as BAL_DIFF, LEVELS, WEAPON_ORDER } from '../src/config.js';
import { COOP_LEVEL_IDS } from '../shared/sim/coop.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = join(root, 'tools/shots');
mkdirSync(shots, { recursive: true });
const THREE_VERSION = JSON.parse(readFileSync(join(root, 'node_modules/three/package.json'), 'utf8')).version;
const THREE_CDN = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/build/three.module.min.js`;
const THREE_CDN2 = `https://unpkg.com/three@${THREE_VERSION}/build/three.module.min.js`;
const THREE_BODY = readFileSync(join(root, 'node_modules/three/build/three.module.min.js'), 'utf8');
// Fizik motoru: Artifact sürümü CDN'den ister (tools/build.mjs → RAPIER_CDNS); testte yerel paket sunulur
// (SIMD derlemesi rapier3d-simd-compat; SIMD'siz tarayıcıda rapier3d-compat)
const RAPIER_CDN = /^https:\/\/cdn\.jsdelivr\.net\/npm\/@dimforge\/rapier3d-(simd-)?compat@[^/]+\/dist\/rapier\.mjs$/;
const RAPIER_CDN2 = /^https:\/\/unpkg\.com\/@dimforge\/rapier3d-(simd-)?compat@[^/]+\/dist\/rapier\.mjs$/;
const RAPIER_BODY = readFileSync(join(root, 'node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs'), 'utf8');
const RAPIER_SIMD_BODY = readFileSync(join(root, 'node_modules/@dimforge/rapier3d-simd-compat/dist/rapier.mjs'), 'utf8');
const MIME = { '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png' };

const errors = [];
const SMOKE_NAME = 'Deneme';
// SMOKE_ONLY=levels,maps gibi: yalnızca adı verilen bölümler koşar (hızlı yerel deneme için).
// Bölümler: visual, save, store, mission, levels, missions, squad, grenade, downed, commands, radio, balance, interact, maps, physics, range, armor, loadout, artifact, mobile, pwa, app, profile, online, netplay, comp, coop, p2p, determinism
const only = process.env.SMOKE_ONLY;
const run = (name) => !only || only.split(',').includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function check(cond, msg) {
  if (cond) console.log(`  ✓ ${msg}`);
  else {
    failed++;
    console.log(`  ✗ ${msg}`);
  }
}

// Paketin beklediği tarayıcı sürümü kurulu değilse ortamın hazır Chromium'u (bulut ortamında /opt/pw-browsers/chromium;
// CHROMIUM_PATH ile başkası verilebilir)
const fallbackChromium = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium';
const BROWSER_PATH = !existsSync(chromium.executablePath()) && existsSync(fallbackChromium) ? fallbackChromium : undefined;
const BROWSER_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
let browser = await chromium.launch({
  executablePath: BROWSER_PATH,
  args: BROWSER_ARGS,
});

// Elle kurulan bağlamlarda oyuncu adı (ad ekranı akışları tıkamasın)
const seedName = (ctx, n = SMOKE_NAME) =>
  ctx.addInitScript((nm) => {
    try {
      localStorage.setItem('demirsafak.profile.v1', JSON.stringify({ name: nm }));
    } catch {
      /* depolama yok */
    }
  }, n);

// opts.cdnFail: ['jsdelivr', 'unpkg'] → o CDN yanıt vermez (yedek yolu ve hata ekranı denenir)
async function openPage(kind, quality = 'low', opts = {}) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  // Yazılımsal GPU'da akış testleri düşük kalitede koşar; görsel kontrol için 'high'
  // Akış testleri tüm seviyeler açık başlar; seviye testi sıfırdan (yalnızca Seviye 1 açık) başlar
  const unlocked = opts.unlocked ?? 6;
  // Oyuncu adı eski anahtarla verilir (ad ekranı akışları tıkamasın); opts.name === null → ad yok, ekran açılır
  const name = opts.name === undefined ? SMOKE_NAME : opts.name;
  // Sinematik telsiz kutusu (ikinci çekim) yazılımsal GPU'da kareyi yavaşlatır: yalnız 'radio' bölümü açar ve dener
  await page.addInitScript(([q, u, n]) => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: q, commsCam: false, levelIntro: false }));
      localStorage.setItem('demirsafak.progress.v1', JSON.stringify({ unlocked: u, best: {} }));
      if (n) localStorage.setItem('demirsafak.profile.v1', JSON.stringify({ name: n }));
    } catch {
      /* depolama yok */
    }
  }, [quality, unlocked, name]);
  page.on('pageerror', (e) => errors.push(`[${kind}] pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${kind}] console: ${m.text()}`);
  });
  // Dış kaynaklar (Google Fonts) test ortamında engelli olabilir
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  const fail = opts.cdnFail || [];
  const serveThree = (name) => (r) =>
    fail.includes(name)
      ? r.abort('connectionrefused')
      : r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: THREE_BODY });
  await page.route(THREE_CDN, serveThree('jsdelivr'));
  await page.route(THREE_CDN2, serveThree('unpkg'));
  const serveRapier = (name) => (r) =>
    fail.includes(name) ? r.abort('connectionrefused') : r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: r.request().url().includes('-simd-') ? RAPIER_SIMD_BODY : RAPIER_BODY });
  await page.route(RAPIER_CDN, serveRapier('jsdelivr'));
  await page.route(RAPIER_CDN2, serveRapier('unpkg'));
  if (kind === 'artifact') {
    // Artifact gibi: sayfa bir https kökeninde, modeller ve dokular yanındaki assets/ dosyalarından
    const html = readFileSync(join(root, 'dist/artifact.html'), 'utf8');
    await page.route('https://artifact.test/**', (r) => {
      const path = new URL(r.request().url()).pathname;
      if (path === '/') return r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>` });
      // Yayındaki gibi: GLB'ler dist/artifact-assets altındaki base64 .txt, dokular web/assets'ten
      const rel = decodeURIComponent(path);
      const file = [join(root, 'dist/artifact-assets', rel), join(root, rel)].find((f) => existsSync(f));
      const ext = path.slice(path.lastIndexOf('.'));
      if (path.startsWith('/assets/') && file) return r.fulfill({ status: 200, contentType: ext === '.txt' ? 'text/plain' : MIME[ext] || 'application/octet-stream', body: readFileSync(file) });
      return r.fulfill({ status: 404, body: 'yok' });
    });
    await page.goto('https://artifact.test/');
  } else {
    await page.goto(pathToFileURL(join(root, 'dist/index.html')).href + (opts.query || ''));
  }
  // Açılış tamamen bitsin (menü görünür olsa da gölgelendirici ön derlemesi sürüyor olabilir)
  if (!opts.noWait) await page.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  return page;
}

const state = (page) => page.evaluate(() => window.__game.state);
// Yazılımsal render yavaş olabilir: gerçek süre yerine oyun zamanını bekle
async function waitGame(page, sec) {
  const t0 = await page.evaluate(() => window.__game.time);
  await page.waitForFunction((t) => window.__game.time >= t || !['playing', 'dying', 'menu'].includes(window.__game.state), t0 + sec, { timeout: 180000, polling: 50 });
}

// ---------------- Bağımsız sürüm: görev ----------------
if (run('visual')) {
console.log('Görsel kontrol (yüksek kalite)');

  const page = await openPage('standalone', 'high');
  await sleep(1500);
  await page.screenshot({ path: join(shots, '00-menu-high.png') });
  // Lobi (CODM düzeni): 3B operatör, oyuncu kartı, günün görevleri, günlük ödül, ses varsayılan açık
  const lb = await page.evaluate(() => {
    const g = window.__game;
    return {
      op: !!g.lobbyOp && g.lobbyOp.root.parent === g.scene && !!g.lobbyOp.bones,
      level: document.getElementById('lbLevel').textContent,
      rank: document.getElementById('lbRank').textContent,
      emblem: !!document.querySelector('#lbEmblem svg'),
      challenges: document.querySelectorAll('#lbChallenges li').length,
      pips: document.querySelectorAll('#lbPips li').length,
      soundOn: !g.settings.muted && !document.body.classList.contains('muted') && g.audio.volumes.master > 0,
    };
  });
  check(lb.op && lb.level === '1' && lb.rank === 'Er' && lb.emblem && lb.challenges === 3 && lb.pips === 7, `Lobi: iskeletli operatör, seviye ${lb.level} ${lb.rank}, ${lb.challenges} günün görevi, 7 günlük ödül`);
  check(lb.soundOn, 'Oyun sesi varsayılan açık');
  const kr0 = await page.evaluate(() => window.__game.economy.credits);
  await page.click('#btnDaily');
  const dl = await page.evaluate(() => ({ kr: window.__game.economy.credits, dis: document.getElementById('btnDaily').disabled, xp: window.__game.save.data.progression.xp, last: window.__game.save.data.progression.daily.last }));
  check(dl.kr === kr0 + 500 && dl.dis && dl.xp === 100 && !!dl.last, `Günlük ödül alındı (+500 KR, +100 XP), düğme yarına kadar kapalı`);
  // Ses ilk etkileşimde açılır (iOS: dokunuşun içinde); bağlam çalışıyor, telsiz konuşması bir kez açıldı
  const unl = await page.evaluate(() => ({ ctx: window.__game.audio.ctx?.state, speech: !window.speechSynthesis || window.__game.radioVoice.unlocked }));
  check(unl.ctx === 'running' && unl.speech, `Ses ilk tıklamada açıldı (bağlam ${unl.ctx}, telsiz konuşması ${unl.speech ? 'açık' : 'kapalı'})`);
  await page.click('#btnSound');
  const snd = await page.evaluate(() => ({ muted: window.__game.settings.muted, master: window.__game.audio.volumes.master, saved: window.__game.save.data.settings.muted }));
  await page.click('#btnSound');
  check(snd.muted && snd.master === 0 && snd.saved === true && !(await page.evaluate(() => window.__game.settings.muted)), 'Ses düğmesi kapatıp açıyor ve kayda yazıyor');
  await page.click('#btnPlay');
  await page.click('#diffList .diff:nth-child(2)');
  await page.click('#levelList .lvl:nth-child(2)'); // Kızılkum köyü
  await page.click('#btnBriefNext');
  await page.click('#btnDeploy');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.cheats.god = true;
    g.player.reset(new g.player.pos.constructor(-2, 0, 48), 0.3);
  });
  await waitGame(page, 0.6);
  await page.screenshot({ path: join(shots, '00-village-high.png') });
  check((await page.evaluate(() => window.__game.player.pitch)) === 0, 'Kilitlenmede kamera sıçramadı');
  // Yakın çekim: en yakın düşmanın 4 m önüne geç, yapay zekâ kapalı (asker modeli ve duruşu)
  await page.evaluate(() => {
    const g = window.__game;
    g.cheats.aiOff = true;
    const e = g.enemies.list.find((x) => x.alive && x.type === 'rifleman');
    const f = { x: -Math.sin(e.yaw), z: -Math.cos(e.yaw) };
    const p = new g.player.pos.constructor(e.pos.x + f.x * 4, e.pos.y, e.pos.z + f.z * 4);
    g.player.reset(p, Math.atan2(-(e.pos.x - p.x), -(e.pos.z - p.z)));
    g.player.pitch = -0.06;
  });
  await waitGame(page, 0.5);
  await page.screenshot({ path: join(shots, '00-soldier-high.png') });
  await page.close();
}

// ---------------- Kayıt ve kredi (save.js, economy.js) ----------------
if (run('save')) {
console.log('Kayıt ve kredi');

  const fresh = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
    await seedName(ctx);
    if (init) await ctx.addInitScript(init);
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`[save] pageerror: ${e.message}`));
    await page.goto(pathToFileURL(join(root, 'dist/index.html')).href);
    await page.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
    return { ctx, page };
  };
  // Yeni oyuncu: 1.000 KR, kayıt sürümüyle yazıldı
  {
    const { ctx, page } = await fresh(() => localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low' })));
    const r = await page.evaluate(() => ({ text: document.getElementById('menuCreditsVal').textContent, save: JSON.parse(localStorage.getItem('demirsafak.save') || 'null') }));
    check(r.text === '1.000 KR' && r.save?.version === 1 && r.save.credits === 1000, `Yeni kayıt: menüde "${r.text}", kayıt sürüm ${r.save?.version}`);
    // Harcama ve kazanç tek giriş noktasından: menü sayacı güncellenir, kayıt hemen yazılır
    const e = await page.evaluate(() => {
      const E = window.__game.economy;
      const ok = E.spend(800, 'test');
      const no = E.spend(5000, 'test');
      E.add(300, 'test');
      return { ok, no, text: document.getElementById('menuCreditsVal').textContent, saved: JSON.parse(localStorage.getItem('demirsafak.save')).credits, log: E.log.length };
    });
    check(e.ok && !e.no && e.text === '500 KR' && e.saved === 500 && e.log === 2, `Kredi harcandı/kazanıldı, yetersiz harcama reddedildi, kayıt anında yazıldı (${e.text})`);
    // Yeniden açılınca kredi korunur. Chromium localStorage yazımını tarayıcı sürecine eşzamansız iletir: yazımdan
    // milisaniyeler sonra yenilenen sayfa yük altında eski kopyayı okuyabiliyordu (oyuncu bu kadar hızlı yenilemez)
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
    const after = await page.evaluate(() => ({ credits: window.__game.economy.credits, stored: JSON.parse(localStorage.getItem('demirsafak.save') || 'null')?.credits }));
    check(after.credits === 500, `Sayfa yenilenince kredi korundu${after.credits === 500 ? '' : ` (oyunda ${after.credits}, kayıtta ${after.stored})`}`);
    await ctx.close();
  }
  // Eski sürüm kaydı: seviye, teçhizat ve ayarlar yeni kayda aktarılır, eski anahtarlar silinmez
  {
    const { ctx, page } = await fresh(() => {
      if (localStorage.getItem('demirsafak.save')) return;
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', sensitivity: 1.3 }));
      localStorage.setItem('demirsafak.progress.v1', JSON.stringify({ unlocked: 4, best: { 2: { score: 1800, time: 300, diff: 'hard' } } }));
      localStorage.setItem('demirsafak.loadout.v1', JSON.stringify({ primary: 'k8', secondary: 'd50' }));
    });
    const m = await page.evaluate(() => {
      const g = window.__game;
      return { unlocked: g.progress.unlocked, best: g.progress.best[2]?.score, primary: g.loadout.primary, secondary: g.loadout.secondary, sens: g.settings.sensitivity, credits: g.economy.credits, legacy: !!localStorage.getItem('demirsafak.progress.v1') };
    });
    check(m.unlocked === 4 && m.best === 1800 && m.primary === 'k8' && m.secondary === 'd50' && m.sens === 1.3 && m.credits === 1000 && m.legacy, `Eski kayıt yükseltildi: seviye ${m.unlocked}, teçhizat ${m.primary}/${m.secondary}, ayar korundu, yedek duruyor`);
    await ctx.close();
  }
}

// ---------------- Mağaza (store.js, storeScreen.js) ----------------
if (run('store')) {
console.log('Mağaza');

  // §12/1: yeni kayıt → 1.000 KR → Hafif Taktik Yelek al (200 KR kalır) → kuşan → görevde 50 ZP
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await seedName(ctx);
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('demirsafak.save')) localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[store] pageerror: ${e.message}`));
  await page.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await page.click('#btnStore');
  await page.waitForSelector('#storeScreen:not([hidden])', { timeout: 5000 });
  const tabs = await page.$$eval('.stTabs .diff', (bs) => bs.map((b) => b.textContent));
  check(tabs.join(',') === 'Zırh,Kask,Sarf Malzemeleri,Tim Yükseltmeleri,Silahlar', `Mağaza sekmeleri: ${tabs.join(' · ')} (Silahlar: özel silah)`);
  await page.click('.stCard[data-id="armor_light"]');
  await page.click('#stBuy');
  const modal = await page.textContent('.stModalBox p');
  check(modal === 'Hafif Taktik Yelek — 800 KR. Onaylıyor musun?', `Onay penceresi: "${modal}"`);
  await page.click('#stConfirm');
  await page.waitForFunction(() => document.querySelector('#storeRoot .kr b').textContent === '200 KR', null, { timeout: 5000 }).catch(() => {});
  const after = await page.evaluate(() => ({
    credits: window.__game.economy.credits,
    chip: document.querySelector('#storeRoot .kr b').textContent,
    badge: document.querySelector('.stCard[data-id="armor_light"] .stBadge')?.textContent,
    saved: JSON.parse(localStorage.getItem('demirsafak.save')).inventory.armor,
  }));
  check(after.credits === 200 && after.chip === '200 KR' && after.badge === 'SAHİPSİN' && after.saved.includes('armor_light'), `Satın alındı: ${after.chip} kaldı, rozet ${after.badge}, kayda yazıldı`);
  await page.click('#stEquip');
  const eq = await page.evaluate(() => ({ badge: document.querySelector('.stCard[data-id="armor_light"] .stBadge')?.textContent, loadout: window.__game.save.data.loadout.armor }));
  check(eq.badge === 'KUŞANILDI' && eq.loadout === 'armor_light', 'Kuşanıldı (KUŞANILDI rozeti)');
  // Yetersiz kredi: düğme pasif, eksik miktarı yazar; karşılaştırma ▲/▼
  await page.click('.stCard[data-id="armor_plate"]');
  const plate = await page.evaluate(() => {
    const b = document.getElementById('stBuy');
    return { text: b.textContent, disabled: b.disabled, up: document.querySelectorAll('.stRow.up').length, down: document.querySelectorAll('.stRow.down').length };
  });
  check(plate.disabled && plate.text === '2.600 KR eksik' && plate.up >= 2 && plate.down === 1, `Yetersiz kredi: "${plate.text}", karşılaştırma ▲${plate.up} ▼${plate.down}`);
  await page.screenshot({ path: join(shots, '17-store.png') });
  // Özel silah: minigun mağazada 15.000 KR; alınınca teçhizatta kilidi açılır
  await page.click('.stTabs .diff[data-tab="weapon"]');
  const mg0 = await page.evaluate(() => ({
    cards: [...document.querySelectorAll('.stCard')].map((c) => c.dataset.id),
    price: document.querySelector('.stCard[data-id="minigun"] .stPrice')?.textContent,
    locked: window.__game.loadouts.weaponLocked('minigun'),
    img: !!document.querySelector('.stCard[data-id="minigun"] .stImg.weapon img'),
  }));
  check(mg0.cards.join(',') === 'minigun' && mg0.price === '15.000 KR' && mg0.locked && mg0.img, `Silahlar sekmesinde özel silah: minigun ${mg0.price}, modelden görsel, teçhizatta kilitli`);
  await page.evaluate(() => window.__game.economy.add(20000, 'test'));
  await page.click('.stCard[data-id="minigun"]');
  await page.click('#stBuy');
  await page.click('#stConfirm');
  const mg1 = await page.evaluate(() => ({ owned: window.__game.save.data.inventory.weapons.includes('minigun'), locked: window.__game.loadouts.weaponLocked('minigun'), credits: window.__game.economy.credits, badges: [...document.querySelectorAll('#storeRoot .stDetail .stBadge')].map((b) => b.textContent) }));
  check(mg1.owned && !mg1.locked && mg1.credits === 5200 && mg1.badges.includes('ÖZEL SİLAH') && mg1.badges.includes('ZIRH DELİCİ'), `Minigun satın alındı, teçhizatta açıldı (${mg1.credits} KR kaldı; ${mg1.badges.join(', ')})`);
  await page.screenshot({ path: join(shots, '17c-store-weapon.png') });
  // Geri → ana menüde bakiye; görevde zırh kuşanılı
  await page.click('#stBack');
  check((await page.textContent('#menuCreditsVal')) === '5.200 KR', 'Ana menüde bakiye 5.200 KR');
  await page.evaluate(() => window.__game.startMode('range', 'normal'));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  check((await page.textContent('#arVal')) === '50', 'Görevde HUD 50 ZP gösteriyor (§12/1)');
  await ctx.close();

  // Telefon: mağaza yatay ekranda
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx);
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[store-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await mp.tap('#btnStore');
  await mp.waitForSelector('#storeScreen:not([hidden])', { timeout: 5000 });
  await sleep(300);
  await mp.screenshot({ path: join(shots, '17b-store-mobile.png') });
  check(await mp.isVisible('.stCard[data-id="armor_light"]'), 'Telefonda mağaza kartları görünüyor');
  await mctx.close();
}

if (run('mission')) {
console.log('Bağımsız sürüm (dist/index.html)');

  const page = await openPage('standalone');
  await sleep(1500);
  await page.screenshot({ path: join(shots, '01-menu.png') });
  check((await state(page)) === 'menu', 'Ana menü açıldı');

  await page.click('#btnPlay');
  await sleep(200);
  check(await page.isVisible('#diffScreen'), 'Seviye ekranı görünüyor');
  // Bütün seviyeler (LEVELS; Belediye özel operasyonu da listede, campaign.js sırası)
  const lvlCount = (await page.$$('#levelList .lvl')).length;
  check(lvlCount === LEVELS.length, `${lvlCount} görev listelendi (bütün seviyeler ve Belediye özel operasyonu)`);
  const cards = await page.evaluate(() => [...document.querySelectorAll('#levelList .lvl .m')].map((m) => m.textContent));
  check(/Kızılkum/.test(cards[0]) && /Liman/.test(cards[2]) && /Belediye Merkezi/.test(cards[5]) && /Gece Rafinerisi/.test(cards[6]), 'Kartlarda harita adları (Kızılkum → Belediye Merkezi → Gece Rafinerisi)');
  check(/Komando/.test(cards[6]) && /5 makineli yuvası/.test(cards[6]) && !/makineli/.test(cards[0]), 'Gece Rafinerisi: komando manga, 5 makineli yuvası; ilk seviyede yuva yok');
  // Operasyonun tamamı (altı hedef) Karlı Geçit'te
  await page.click('#diffList .diff:nth-child(2)');
  await page.click('#levelList .lvl:nth-child(5)');
  await page.click('#btnBriefNext');
  check(await page.isVisible('#loadoutScreen'), 'Teçhizat ekranı açıldı');
  // Teçhizat (Operasyon Güncellemesi §5.5): altı yuva, gerçek adlı kartlar, modelden çizilmiş görseller, 3D önizleme
  const lo = await page.evaluate(() => ({
    slots: [...document.querySelectorAll('#loadoutRoot .loSlot small')].map((s) => s.textContent),
    names: [...document.querySelectorAll('#loadoutRoot .loCard b')].map((b) => b.textContent),
    bars: document.querySelectorAll('#loadoutRoot .loCard[data-id="rifle"] .loBars i').length,
    info: document.querySelector('#loadoutRoot .loCard[data-id="rifle"] .loInfo')?.textContent,
    sniper: [...document.querySelectorAll('#loadoutRoot .loCard[data-id="sniper"] .stBadge')].map((b) => b.textContent),
    deploy: !document.getElementById('btnDeploy').disabled,
    groups: [...document.querySelectorAll('#loadoutRoot .loGroup b')].map((b) => b.textContent),
    minigun: document.querySelector('#loadoutRoot .loCard[data-id="minigun"] .loLock')?.textContent,
  }));
  // 15 eski ana silah + kullanıcının yüklediği dokuz silah
  check(lo.slots.length === 7 && lo.names.length === 24, `Teçhizatta 7 yuva (bıçak dahil), ana silah yuvasında 24 kart (${lo.names.length}; ${lo.slots.join(' · ')})`);
  check(['Taarruz Tüfekleri', 'Taramalılar', 'Pompalılar', 'Keskin Nişancılar', 'Özel Silahlar'].every((g) => lo.groups.includes(g)), `TÜMÜ sınıflara ayrılmış (${lo.groups.join(' · ')})`);
  check(/15\.000 KR/.test(lo.minigun || ''), `Minigun teçhizatta kilitli, fiyatıyla (${lo.minigun})`);
  check(['AKMS', 'Barrett M82A1', 'HK MG4', 'Colt M4A1'].every((n) => lo.names.includes(n)), `Silahlar gerçek adlarıyla (${lo.names.slice(0, 5).join(', ')}…)`);
  check(lo.bars === 6 && /7,62×39 mm · 30 mermi/.test(lo.info || ''), `Kartta altı istatistik çubuğu ve bilgi satırı (${lo.info})`);
  check(lo.sniper.includes('ÇATAL AYAK') && lo.sniper.includes('ZIRH DELİCİ'), `M82A1 rozetleri: ${lo.sniper.join(', ')}`);
  check(lo.deploy, 'GÖREVE BAŞLA etkin (ana silah seçili)');
  await page.waitForFunction(() => document.querySelectorAll('#loadoutRoot .loImg.ready').length >= 24, null, { timeout: 180000, polling: 250 }).catch(() => {});
  const icons = await page.evaluate(() => [...document.querySelectorAll('#loadoutRoot .loImg')].map((i) => ({ ready: i.classList.contains('ready'), w: i.naturalWidth, src: i.src.slice(0, 5) })));
  check(icons.filter((i) => i.ready && i.w === 512).length >= 24, `Silah görselleri oyunun modellerinden çizildi (${icons.filter((i) => i.ready && i.w === 512).length}/24, 512×256)`);
  // Silah sınıfları (CODM düzeni): TÜMÜ + sınıf sekmeleri; keskin nişancı sekmesinde M82 ve AWM, ayrıntıda nişangâh
  const tabs = await page.evaluate(() => [...document.querySelectorAll('#loadoutRoot .loClasses button')].map((b) => b.dataset.cls));
  check(tabs[0] === 'all' && ['ar', 'smg', 'lmg', 'marksman', 'sniper', 'shotgun', 'special'].every((c) => tabs.includes(c)), `Sınıf sekmeleri (${tabs.join(', ')})`);
  await page.click('#loadoutRoot .loClasses button[data-cls="sniper"]');
  const snipers = await page.evaluate(() => [...document.querySelectorAll('#loadoutRoot .loCard')].map((c) => c.dataset.id));
  check(snipers.join(',') === 'sniper,awm', `Keskin nişancı sekmesinde yalnız iki tüfek (${snipers.join(', ')})`);
  await page.click('#loadoutRoot .loCard[data-id="awm"]');
  const sightTxt = await page.textContent('#loadoutRoot .loDetail .stSight');
  check(/direkli/.test(sightTxt) && /10×/.test(sightTxt), `Ayrıntıda nişangâh: ${sightTxt}`);
  // Pompalı nişancı tüfeği nişancı sekmesinde, kendi klasik dürbünüyle
  await page.click('#loadoutRoot .loClasses button[data-cls="marksman"]');
  await page.click('#loadoutRoot .loCard[data-id="pr10"]');
  const prSight = await page.textContent('#loadoutRoot .loDetail .stSight');
  check(/Klasik/.test(prSight) && /6×/.test(prSight), `Pompalı nişancı tüfeği klasik dürbünle: ${prSight}`);
  await page.click('#loadoutRoot .loClasses button[data-cls="all"]');
  // Önizleme dönüyor ve boş değil: iki ayrı anda tuvalde farklı, saydam olmayan pikseller
  const px = () =>
    page.evaluate(() => {
      const c = document.querySelector('#loadoutRoot canvas.loPreview');
      if (!c || !c.width) return null;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      let sum = 0;
      for (let i = 3; i < d.length; i += 16) {
        if (d[i] === 0) continue;
        n++;
        sum += (d[i - 3] + d[i - 2] * 3) * (i % 997);
      }
      return { n, sum };
    });
  const px1 = await px();
  await sleep(1500);
  const px2 = await px();
  check(!!px1 && px1.n > 200 && px2 && px2.sum !== px1.sum, `Sağ panelde 3D önizleme çiziliyor ve dönüyor (${px1?.n} piksel)`);
  await page.click('#loadoutRoot .loCard[data-id="lmg"]');
  check((await page.textContent('#loadoutRoot .loDetail .stName')) === 'HK MG4' && (await page.evaluate(() => window.__game.loadout.primary)) === 'ak74', 'Tıklamak yalnız seçer (ayrıntı değişti, teçhizat aynı)');
  await page.dblclick('#loadoutRoot .loCard[data-id="lmg"]');
  check((await page.evaluate(() => window.__game.save.data.loadout.primary)) === 'lmg' && (await page.isVisible('#loadoutRoot .loCard[data-id="lmg"] .loCheck')), 'Çift tıklama kuşandı (✓) ve kayda yazıldı');
  await page.click('#loadoutRoot .loSlot[data-slot="secondary"]');
  check((await page.$$('#loadoutRoot .loCard')).length === 3, 'Yan silah yuvasında yalnız 3 yan silah');
  await page.click('#loadoutRoot .loSlot[data-slot="primary"]');
  await page.dblclick('#loadoutRoot .loCard[data-id="ak74"]');
  await page.screenshot({ path: join(shots, '01b-loadout.png') });
  await page.click('#btnDeploy');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
  check(true, 'Görev başladı');
  check(await page.evaluate(() => document.getElementById('loading').hidden), 'Harita yükleme ekranı kapandı');
  check(await page.evaluate(() => window.__game.enemies.list.every((e) => !!e.model.bones && e.model.meshes.length > 10)), 'Düşmanlar iskeletli hazır modelle (vuruş kutuları bağlı)');
  await page.evaluate(() => {
    window.__game.input.lockFailed = true;
  });
  const info = await page.evaluate(() => {
    const g = window.__game;
    return {
      enemies: g.enemies.list.length,
      colliders: g.world.colliders.length,
      covers: g.nav.covers.length,
      weapon: g.weapons.current?.data.id,
      hudName: document.getElementById('wName').textContent,
      calls: g.renderer.info.render.calls,
    };
  });
  console.log('   ', JSON.stringify(info));
  check(info.enemies >= 25, `Düşmanlar yerleşti (${info.enemies})`);
  check(info.covers > 100, `Siper noktaları üretildi (${info.covers})`);
  // Varsayılan ana silah hazır (ayrıntılı) model: kodla kurulmuş kutu tüfek değil
  check(info.weapon === 'ak74' && info.hudName === 'AK-74M Zenitco', `Başlangıç silahı ${info.hudName} (gerçek ad, hazır model)`);
  await sleep(1500);
  await page.screenshot({ path: join(shots, '02-start.png') });

  // Yürü ve ateş et
  const p0 = await page.evaluate(() => window.__game.player.pos.z);
  await page.keyboard.down('KeyW');
  await waitGame(page, 1.2);
  await page.keyboard.up('KeyW');
  const p1 = await page.evaluate(() => window.__game.player.pos.z);
  check(p1 < p0 - 2, `W ile ileri yürüdü (${(p0 - p1).toFixed(1)} m)`);
  const mag0 = await page.evaluate(() => window.__game.weapons.current.mag);
  await page.mouse.move(640, 360);
  await page.mouse.down();
  await waitGame(page, 0.4);
  await page.mouse.up();
  const mag1 = await page.evaluate(() => window.__game.weapons.current.mag);
  check(mag1 < mag0, `Otomatik ateş cephane harcadı (${mag0} → ${mag1})`);
  await page.keyboard.press('KeyR');
  await waitGame(page, 2.6);
  const mag2 = await page.evaluate(() => window.__game.weapons.current.mag);
  check(mag2 >= 30, `Reload şarjörü doldurdu (${mag2})`);
  // Bıçak: görevde 3. yuva, 3 tuşuyla ele alınır; sol tık keser, nişan yok, HUD'da BIÇAK; 1 ile ana silaha dönülür
  check((await page.evaluate(() => window.__game.weapons.slots.join(','))) === 'ak74,d50,knife', 'Görevde yuvalar: 1 ana, 2 yan, 3 bıçak');
  await page.keyboard.press('Digit3');
  await page.waitForFunction(() => window.__game.weapons.currentId === 'knife' && window.__game.weapons.state === 'idle', null, { timeout: 60000, polling: 50 });
  await page.mouse.down();
  await waitGame(page, 0.05);
  const kn = await page.evaluate(() => {
    const g = window.__game;
    return { st: g.weapons.state, held: g.weapons.meleeKnife, ads: g.weapons.canAds, hud: document.getElementById('aRes').textContent, vis: g.viewmodel.models.knife.root.visible, left: g.viewmodel.arms.left.g.visible };
  });
  await page.screenshot({ path: join(shots, '02b-knife.png') });
  await page.mouse.up();
  check(kn.st === 'melee' && kn.held && !kn.ads && kn.hud === 'BIÇAK' && kn.vis && !kn.left, `3 tuşu bıçağı ele aldı, sol tık kesti, nişan yok (${JSON.stringify(kn)})`);
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => window.__game.weapons.currentId === 'ak74' && window.__game.weapons.state === 'idle', null, { timeout: 60000, polling: 50 });

  // Karakola yaklaş (işaretçinin 24 m güneyi), düşmanlar fark etsin
  await page.evaluate(() => {
    const g = window.__game;
    const m = g.mission.data.obj.outpost.marker;
    g.player.reset(new g.player.pos.constructor(m.x, 0, m.z + 24), 0);
  });
  await waitGame(page, 1.0);
  const hpEarly = await page.evaluate(() => window.__game.player.health.hp);
  check(hpEarly > 0, `Çatışma bölgesinde ilk saniyede ölmedi (can ${Math.round(hpEarly)})`);
  // Karakolda makineli yuvası var: akışın geri kalanı ölümsüz sürer (hasar ölçümü ilk saniyeden)
  const taken = await page.evaluate(() => window.__game.stats.damageTaken);
  await page.evaluate(() => (window.__game.cheats.god = true));
  await page.mouse.down({ button: 'right' });
  await waitGame(page, 0.4);
  await page.screenshot({ path: join(shots, '03-ads-outpost.png') });
  await page.mouse.down();
  await waitGame(page, 0.25);
  await page.mouse.up();
  await page.mouse.up({ button: 'right' });
  await waitGame(page, 2.5);
  const combat = await page.evaluate(() => window.__game.enemies.list.filter((e) => e.aiState === 'combat').length);
  check(combat > 0, `Silah sesi düşmanları alarma geçirdi (${combat} çatışmada)`);
  console.log(`    açıkta ilk 1 sn: alınan hasar ${Math.round(taken)}`);
  await waitGame(page, 2);
  await page.screenshot({ path: join(shots, '04-firefight.png') });
  const shotsFired = await page.evaluate(() => window.__game.enemies.list.filter((e) => e.lastFired > 0).length);
  check(shotsFired > 0, `Düşmanlar karşılık verdi (${shotsFired} ateş eden)`);

  // Düşmanı vur: en yakın düşmana dön ve ateş et
  const killResult = await page.evaluate(async () => {
    const g = window.__game;
    g.cheats.god = true;
    const e = g.enemies.list.filter((x) => x.alive && x.group === 'outpost').sort((a, b) => a.pos.distanceTo(g.player.pos) - b.pos.distanceTo(g.player.pos))[0];
    if (!e) return 'yok';
    const before = e.health.hp;
    const o = g.camera.position.clone();
    const target = e.chestPos();
    const dir = target.clone().sub(o).normalize();
    const hit = g.weapons.trace(o, dir, 200, o.clone().addScaledVector(dir, 0.5));
    return { before, hitEnemy: !!hit.enemy, zone: hit.zone };
  });
  console.log('   ', JSON.stringify(killResult));

  // Görev hedeflerini atlayarak tüm akışı çalıştır
  for (const n of [2, 3, 4, 5]) {
    await page.evaluate((k) => window.__game.debugSkipTo(k), n);
    await waitGame(page, 0.5);
    const cur = await page.evaluate(() => window.__game.mission.current.id);
    check(!!cur, `Hedef ${n}: ${cur}`);
  }
  await page.screenshot({ path: join(shots, '05-lz.png') });
  // Savunma: helikopteri hızlandır
  await page.evaluate(() => {
    const g = window.__game;
    g.mission.defendT = g.mission.defendTime - 21;
  });
  await waitGame(page, 0.5);
  check(await page.evaluate(() => !!window.__game.mission.heli), 'Helikopter geldi');
  const heli = await page.evaluate(() => {
    const g = window.__game;
    const H = g.mission.heli;
    const r0 = H.rotor.rotation.y;
    const t0 = H.tail.rotation[H.tailAxis || 'x'];
    g.mission.updateHeli(0.05);
    let tris = 0;
    H.root.traverse((o) => {
      if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    });
    return { prop: !!H.prop, spin: H.rotor.rotation.y !== r0 && H.tail.rotation[H.tailAxis || 'x'] !== t0, tris: Math.round(tris) };
  });
  check(heli.prop && heli.spin, `Helikopter hazır modelle (Sketchfab, ${heli.tris} üçgen), ana ve kuyruk pervanesi dönüyor`);
  await page.evaluate(() => {
    const g = window.__game;
    g.mission.heli.t = 19.9;
    g.mission.defendT = g.mission.defendTime + 1;
  });
  await waitGame(page, 0.4);
  await page.evaluate(() => {
    const g = window.__game;
    const h = g.mission.heli.root.position;
    g.player.reset(new g.player.pos.constructor(h.x + 3, 0, h.z + 3), 0);
  });
  await page.waitForFunction(() => !!window.__game.mission.flight?.active || window.__game.state !== 'playing', null, { timeout: 60000 }).catch(() => {});
  // İçine binilen helikopter (heliFlight.js): varsayılan kapı makinelisi, yapay zekâ pilotu kalkar; oyun saati
  // doğrudan adımlanır (yazılımsal GPU'da gerçek kareler yavaş)
  const cine = await page.evaluate(() => {
    const g = window.__game;
    const F = g.mission.flight;
    const y0 = F.pos.y;
    for (let i = 0; i < 120; i++) F.update(1 / 30, { isDown: (a) => a === 'fire', pressed: () => false, move: () => ({ x: 0, y: 0 }), consumeLook: () => ({ dx: 0, dy: 0 }), touch: { active: false } });
    const gun = F.gun.root.getWorldPosition(F.gun.root.position.clone());
    return { on: F.active, seat: F.seat, cam: g.camera.position.distanceTo(gun), climb: F.pos.y - y0, gunner: F.seat === 'gunner', reticle: getComputedStyle(document.getElementById('heliReticle')).display !== 'none', safe: g.player.invulnerable, noCine: !g.mission.takeoff };
  });
  check(cine.on && cine.gunner && cine.cam < 1.5 && cine.climb > 8 && cine.reticle && cine.safe && cine.noCine, `Helikoptere binildi: kapı makinelisinde, yapay zekâ pilotu ${cine.climb.toFixed(1)} m yükseldi, kamera makinelinin arkasında, ara sahne yok`);
  await page.screenshot({ path: join(shots, '05b-heli-gunner.png') });
  // X: pilot koltuğu; ileri + yükselişle haritanın dışına uçunca görev biter
  const pilot = await page.evaluate(() => {
    const g = window.__game;
    const F = g.mission.flight;
    const swap = { isDown: () => false, pressed: (a) => a === 'swapWeapon', move: () => ({ x: 0, y: 0 }), consumeLook: () => ({ dx: 0, dy: 0 }), touch: { active: false } };
    F.update(1 / 30, swap);
    const seat = F.seat;
    const p0 = F.pos.clone();
    const fly = { isDown: (a) => a === 'jump', pressed: () => false, move: () => ({ x: 0, y: 1 }), consumeLook: () => ({ dx: 0, dy: 0 }), touch: { active: false } };
    for (let i = 0; i < 30; i++) F.update(1 / 30, fly);
    return { seat, moved: F.pos.distanceTo(p0), chase: g.camera.position.distanceTo(F.pos) };
  });
  check(pilot.seat === 'pilot' && pilot.moved > 3 && pilot.chase > 8, `X ile pilot koltuğu: helikopter uçuyor (${pilot.moved.toFixed(1)} m), kamera arkadan (${pilot.chase.toFixed(1)} m)`);
  await page.screenshot({ path: join(shots, '05c-heli-pilot.png') });
  await page.evaluate(() => {
    const F = window.__game.mission.flight;
    const fly = { isDown: (a) => a === 'sprint', pressed: () => false, move: () => ({ x: 0, y: 1 }), consumeLook: () => ({ dx: 0, dy: 0 }), touch: { active: false } };
    for (let i = 0; i < 900 && F.active && window.__game.state === 'playing'; i++) F.update(1 / 15, fly);
  });
  await page.waitForFunction(() => window.__game.state === 'victory', null, { timeout: 60000 }).catch(() => {});
  check((await state(page)) === 'victory', 'Görev tamamlandı ekranı');
  // Geri sayım gerçek saatle işler: ekran görüntüsü sürerken sonraki bölüme geçmesin diye hemen beklet
  const hold = await page.evaluate(() => {
    const shown = !document.getElementById('victoryNext').hidden;
    document.getElementById('btnHold').click();
    return { shown, stopped: document.getElementById('btnHold').hidden };
  });
  check(hold.shown && hold.stopped, 'Bölüm kartında geri sayım vardı, "Beklet" durdurdu');
  await page.screenshot({ path: join(shots, '06-victory.png') });

  // Ölüm ve yeniden doğma
  await page.click('#btnAgain');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
  await page.evaluate(() => {
    const P = window.__game.player;
    for (let i = 0; i < 12; i++) P.health.damage(20);
    P.die();
    // Yazılımsal GPU'da oyun saati yavaş: ölüm kamerasının 2,2 sn'sini doğrudan geç
    window.__game.deathT = 2.1;
  });
  await page.waitForFunction(() => window.__game.state === 'dead', null, { timeout: 60000 }).catch(() => {});
  check((await state(page)) === 'dead', 'Ölüm ekranı açıldı');
  await page.screenshot({ path: join(shots, '07-death.png') });
  await page.click('#btnRespawn');
  await waitGame(page, 0.3);
  check((await state(page)) === 'playing' && (await page.evaluate(() => window.__game.player.alive)), 'Kontrol noktasından yeniden doğdu');
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();
}

// ---------------- Seviyeler ve dost manga ----------------
if (run('levels')) {
console.log('Seviyeler ve dost manga');

  const page = await openPage('standalone', 'low', { unlocked: 1 });
  await page.click('#btnPlay');
  await sleep(200);
  const locks = await page.evaluate(() => [...document.querySelectorAll('#levelList .lvl')].map((b) => b.disabled));
  check(locks.length > 1 && locks.every((l) => !l), `Yeni kayıtta bütün bölümler açık (${locks.filter((l) => !l).length}/${locks.length})`);
  await page.screenshot({ path: join(shots, '01c-levels.png') });
  await page.click('#levelList .lvl:nth-child(1)');
  await page.click('#btnBriefNext');
  await page.click('#btnDeploy');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
  await page.evaluate(() => {
    window.__game.input.lockFailed = true;
    window.__game.cheats.god = true;
  });
  const s1 = await page.evaluate(() => {
    const g = window.__game;
    return { level: g.level.id, allies: g.allies.list.length, enemies: g.enemies.list.length, skinned: g.allies.list.every((a) => !!a.model.bones) };
  });
  check(s1.level === 1 && s1.allies === 3 && s1.enemies === 6, `Seviye 1: 3 dost, 6 düşman (${s1.allies}/${s1.enemies})`);
  check(s1.skinned, 'Dostlar aynı iskeletli modelle geldi');
  // Dostlar oyuncuyu izler
  await page.keyboard.down('KeyW');
  await waitGame(page, 2.5);
  await page.keyboard.up('KeyW');
  await waitGame(page, 2);
  const follow = await page.evaluate(() => {
    const g = window.__game;
    return Math.max(...g.allies.list.map((a) => a.pos.distanceTo(g.player.pos)));
  });
  check(follow < 9, `Dostlar oyuncuyu izledi (en uzak ${follow.toFixed(1)} m)`);
  // Arkaya dön: mavi isim etiketleri görünsün; bir dosta ateş et: dost ateşi açık, yaralanmalı ve uyarmalı
  const aimAtAlly = () =>
    page.evaluate(() => {
      const g = window.__game;
      const a = g.allies.list[0];
      const P = g.player;
      P.yaw = Math.atan2(-(a.pos.x - P.pos.x), -(a.pos.z - P.pos.z));
      const o = P.headPos();
      const t = a.chestPos();
      P.pitch = Math.atan2(t.y - o.y, Math.hypot(t.x - o.x, t.z - o.z));
      return a.health.hp;
    });
  await aimAtAlly();
  await waitGame(page, 0.4);
  await page.waitForFunction(() => window.__game.weapons.state === 'idle', null, { timeout: 30000 });
  const hpBefore = await aimAtAlly();
  check(await page.evaluate(() => [...document.querySelectorAll('.atag')].some((e) => !e.hidden && /ALFA-\d|Alfa-\d/.test(e.textContent))), 'Dostların üstünde mavi isim etiketi');
  await page.screenshot({ path: join(shots, '09-allies.png') });
  // Dost yürürken tek mermi ıskalayabilir: dost dursun, en çok üç deneme. Manga oyuncuyu izlerken toplu durur: mermi
  // nişan alınan dostun önündeki başka bir dosta da gelebilir, bu yüzden canı düşen dost aranır
  await page.evaluate(() => window.__game.allies.list[0].vel.set(0, 0, 0));
  const hpAll = await page.evaluate(() => window.__game.allies.list.map((a) => a.health.hp));
  let ff = null;
  for (let k = 0; k < 3; k++) {
    await aimAtAlly();
    await page.mouse.down();
    await waitGame(page, 0.05);
    await page.mouse.up();
    await waitGame(page, 0.3);
    ff = await page.evaluate((before) => {
      const g = window.__game;
      const i = g.allies.list.findIndex((a, j) => a.health.hp < before[j]);
      const a = g.allies.list[Math.max(0, i)];
      return { who: i, before: before[Math.max(0, i)], hp: a.health.hp, msg: document.getElementById('message').textContent, dealt: g.stats.friendlyDamage, complained: a.complainAt > 0 };
    }, hpAll);
    if (/DOST/.test(ff.msg)) break;
    await page.waitForFunction(() => window.__game.weapons.state === 'idle', null, { timeout: 30000 });
  }
  check(ff.who >= 0 && ff.hp < ff.before && ff.dealt > 0 && ff.complained && /DOST/.test(ff.msg), `Dost ateşi: dost ${ff.who + 1} yaralandı (${Math.round(ff.before)} → ${Math.round(ff.hp)} can, ilk nişan ${Math.round(hpBefore)}), telsizden uyardı, HUD uyarısı ("${ff.msg}")`);
  // Sonraki denetimler tam canlı timle sürsün
  await page.evaluate(() => {
    const a = window.__game.allies.list[0];
    a.health.hp = a.health.max;
  });
  // Çatışma: dostlar düşmana ateş eder
  await page.evaluate(() => {
    const g = window.__game;
    const p = new g.player.pos.constructor(0, 0, 84);
    g.player.reset(p, 0);
    g.allies.regroup(p, 0);
    for (const e of g.enemies.list) {
      e.lastKnown.copy(p);
      e.lastSeen = g.time;
      e.enterCombat();
    }
  });
  await waitGame(page, 7);
  const fight = await page.evaluate(() => {
    const g = window.__game;
    return { shots: g.allies.shots, hurt: g.enemies.list.filter((e) => !e.alive || e.health.hp < e.health.max).length, targetedAlly: g.enemies.list.some((e) => e.foe && e.foe !== g.player) };
  });
  check(fight.shots > 0, `Dostlar düşmana ateş etti (${fight.shots} mermi, ${fight.hurt} düşman yaralı/etkisiz)`);
  await page.screenshot({ path: join(shots, '09b-squad-fight.png') });
  // Seviyeyi bitir: sonraki seviye açılır
  // Kontrol noktası temizlenince helikopter tahliyeye gelir; binince kalkış, sonra bölüm kartı
  await page.evaluate(() => window.__game.enemies.killAll());
  await page.waitForFunction(() => window.__game.mission.current?.id === 'extract' || window.__game.state !== 'playing', null, { timeout: 60000 }).catch(() => {});
  const ex = await page.evaluate(() => {
    const M = window.__game.mission;
    return { obj: M.current?.id, heli: !!M.heli, at: M.heli ? [M.heli.lz.x, M.heli.lz.z] : null };
  });
  check(ex.obj === 'extract' && ex.heli, `Seviye 1: bölge temizlenince helikopter tahliyeye geliyor (${ex.at})`);
  await page.evaluate(() => (window.__game.mission.heli.t = 19.9));
  await waitGame(page, 0.4);
  await page.evaluate(() => {
    const g = window.__game;
    const h = g.mission.heli.root.position;
    g.player.reset(new g.player.pos.constructor(h.x + 3, 0, h.z), 0);
  });
  await page.waitForFunction(() => !!window.__game.mission.flight?.active, null, { timeout: 60000 }).catch(() => {});
  check(await page.evaluate(() => !!window.__game.mission.flight?.active && window.__game.allies.list.every((a) => !a.model.root.visible)), 'Seviye 1: oyuncu ve manga helikoptere bindi, helikopter kalkıyor');
  // Kapı makinelisinde kalınırsa yapay zekâ pilotu döner ve uzaklaşır: görev kendiliğinden biter
  await page.evaluate(() => {
    const F = window.__game.mission.flight;
    const idle = { isDown: () => false, pressed: () => false, move: () => ({ x: 0, y: 0 }), consumeLook: () => ({ dx: 0, dy: 0 }), touch: { active: false } };
    for (let i = 0; i < 1200 && F.active && window.__game.state === 'playing'; i++) F.update(1 / 15, idle);
  });
  await page.waitForFunction(() => window.__game.state === 'victory', null, { timeout: 60000 }).catch(() => {});
  const v = await page.evaluate(() => ({ state: window.__game.state, unlocked: window.__game.progress.unlocked, next: !document.getElementById('btnNext').hidden, title: document.getElementById('victoryTitle').textContent, count: !document.getElementById('victoryNext').hidden }));
  check(v.state === 'victory' && v.unlocked === 2 && v.next && v.count, `Seviye 1 bitti, Seviye 2 açıldı, geri sayım başladı (${v.title})`);
  await page.screenshot({ path: join(shots, '09c-level-clear.png') });
  // Düğmeye basmadan: geri sayım bitince sonraki bölüm kendiliğinden başlar
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  const s2 = await page.evaluate(() => ({ level: window.__game.level.id, allies: window.__game.allies.list.length, obj: window.__game.mission.current.id }));
  check(s2.level === 2 && s2.allies === 3 && s2.obj === 'aa', `Geri sayım bitti: Seviye 2 uçaksavar hedefiyle kendiliğinden başladı`);
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();
}

// ---------------- Görevler, bonuslar, sonuç ekranı (Operasyon Güncellemesi F5) ----------------
if (run('missions')) {
console.log('Görevler ve bonuslar');

  const page = await openPage('standalone');
  await page.click('#btnPlay');
  await page.click('#diffList .diff:nth-child(2)');
  await page.click('#levelList .lvl:nth-child(1)');
  check(await page.isVisible('#briefScreen'), 'Seviye seçince brifing açıldı');
  const br = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('#briefRoot .brRow b')].map((b) => b.textContent),
    kr: [...document.querySelectorAll('#briefRoot .brRow em')].map((e) => e.textContent),
    objs: document.querySelectorAll('#briefRoot .brObjs li').length,
    reward: document.querySelector('#briefRoot .brReward')?.textContent,
    stars: document.querySelector('#briefRoot .brStars')?.textContent,
  }));
  check(br.rows.join(',') === 'Keskin Göz,Dokunulmaz,Tutumlu' && br.kr.join(',') === '+200 KR,+500 KR,+200 KR' && br.objs === 2, `Brifing: ana hedef (${br.objs} adım), üç bonus ve ödülleri (${br.rows.join(', ')})`);
  check(/1\.000 KR/.test(br.reward || '') && br.stars === '☆☆☆', `Brifing ödülü ve yıldızlar (${br.reward} · ${br.stars})`);
  await page.screenshot({ path: join(shots, '19-briefing.png') });
  await page.click('#btnBriefNext');
  check(await page.isVisible('#loadoutScreen'), 'Brifingden teçhizata geçildi');
  await page.click('#btnDeploy');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__game.input.lockFailed = true;
    window.__game.cheats.god = true;
  });
  await waitGame(page, 0.6);
  const tr0 = await page.evaluate(() => ({ shown: !document.getElementById('tracker').hidden, rows: [...document.querySelectorAll('#tracker .trRow')].map((r) => r.textContent) }));
  check(tr0.shown && tr0.rows.length === 3 && /Keskin Göz0\/3/.test(tr0.rows[0]), `HUD görev takipçisi (${tr0.rows.join(' | ')})`);
  // Üç kafa vuruşu (gerçek öldürme yolu: takeDamage → onEnemyKilled → ENEMY_KILLED)
  const hh = await page.evaluate(() => {
    const g = window.__game;
    const V = g.player.pos.constructor;
    for (const e of g.enemies.list.filter((x) => x.alive).slice(0, 3)) e.takeDamage(9999, { zone: 'head', source: 'player', weapon: 'rifle', dir: new V(0, 0, -1) });
    return { st: g.run.tracker.state[0], toast: document.getElementById('bonusToast').textContent, row: document.querySelector('#tracker .trRow').className };
  });
  check(hh.st.done && hh.st.progress === 3 && /done/.test(hh.row), 'Keskin Göz 3/3: satır tamamlandı');
  check(/GÖREV TAMAMLANDI — Keskin Göz \+200 KR/.test(hh.toast), `Tamamlanma bildirimi ("${hh.toast}")`);
  await page.keyboard.press('KeyJ');
  await waitGame(page, 0.1);
  const col = await page.evaluate(() => document.getElementById('tracker').classList.contains('collapsed'));
  await page.keyboard.press('KeyJ');
  await waitGame(page, 0.1);
  check(col && !(await page.evaluate(() => document.getElementById('tracker').classList.contains('collapsed'))), 'J takipçiyi daraltıp açtı');
  await page.evaluate(() => window.__game.events.emit('ITEM_USED', { id: 'medkit' }));
  check(await page.evaluate(() => window.__game.run.tracker.state[2].failed && document.querySelectorAll('#tracker .trRow')[2].classList.contains('failed')), 'Sarf kullanınca "Tutumlu" bozuldu (gri)');
  await page.screenshot({ path: join(shots, '19b-tracker.png') });
  // Görev sonu: kredi dökümü, yıldızlar, kayıt
  const c0 = await page.evaluate(() => {
    window.__rwT0 = Date.now();
    return window.__game.economy.credits;
  });
  await page.evaluate(() => window.__game.onMissionComplete());
  await page.waitForFunction((c) => /1\.700 KR/.test(document.querySelector('#victoryRewards .rwTotal b')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  // Bölüm kartının geri sayımı gerçek saatle işler: yavaş makinede "Tekrar oyna"dan önce sonraki bölümü açmasın
  await page.evaluate(() => window.__game.menus.stopCountdown());
  const res = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('#victoryRewards .rwRow')].map((r) => `${r.querySelector('.rwMark').textContent}${r.querySelector('.rwLabel').textContent}=${r.querySelector('b').textContent}`),
    total: document.querySelector('#victoryRewards .rwTotal b').textContent,
    stars: document.querySelector('#victoryRewards .rwStars').textContent,
    credits: window.__game.economy.credits,
    // Görev sonu XP'si seviye atlatıp ayrıca kredi verebilir (ilerleme: levelUp/challenge): görev ödülünden ayrı sayılır
    prog: window.__game.save.data.econLog.filter((e) => e.t >= window.__rwT0 && ['levelUp', 'challenge'].includes(e.reason)).reduce((n, e) => n + e.delta, 0),
    rec: window.__game.save.data.missions['1'],
  }));
  check(res.rows.join(' | ') === '✔Ana hedef=+1.000 KR | ✔Keskin Göz=+200 KR | ✔Dokunulmaz=+500 KR | ✖Tutumlu=—', `Sonuç dökümü (${res.rows.join(' | ')})`);
  check(res.total === '1.700 KR' && res.credits - res.prog === c0 + 1700 && res.stars === '★★☆', `Toplam ${res.total}, kredi ${c0} → ${res.credits} (rütbe/görev ödülü ${res.prog}), ${res.stars}`);
  check(res.rec?.completed && res.rec.stars === 2 && res.rec.bonusDone.join(',') === 'headhunter,untouchable', 'Sonuç kayda yazıldı (2 yıldız, tamamlanan bonuslar)');
  await page.screenshot({ path: join(shots, '19c-results.png') });
  // Tekrar: ana hedef %50, daha önce alınan bonus %25, ilk kez alınan tam
  await page.click('#btnAgain');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__game.input.lockFailed = true;
    window.__game.onMissionComplete();
    window.__game.menus.stopCountdown();
  });
  const again = await page.evaluate(() => ({ total: window.__game.save.data.econLog.findLast((e) => /^Görev /.test(e.reason))?.delta, rows: [...document.querySelectorAll('#victoryRewards .rwRow b')].map((b) => b.textContent) }));
  check(again.total === 500 + 125 + 200 && again.rows.join(',') === '+500 KR,—,+125 KR,+200 KR', `Tekrar oranları: ana %50, Dokunulmaz %25, Tutumlu ilk kez tam (${again.rows.join(', ')})`);
  // Yarıda bırak: bonus yok, öldürme başına teselli
  await page.click('#btnAgain');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  const c1 = await page.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    const V = g.player.pos.constructor;
    for (const e of g.enemies.list.filter((x) => x.alive).slice(0, 2)) e.takeDamage(9999, { zone: 'torso', source: 'player', weapon: 'rifle', dir: new V(0, 0, -1) });
    const c = g.economy.credits;
    window.__qT0 = Date.now();
    g.pause();
    return c;
  });
  await page.click('#btnQuit');
  await page.waitForFunction(() => !document.getElementById('menuNotice').hidden, null, { timeout: 30000 }).catch(() => {});
  // Öldürmelerin XP'si rütbe atlatabilir, günün görevini bitirebilir: o krediler ayrı sayılır (günün görevleri tarihe bağlı)
  const q = await page.evaluate(() => ({
    notice: document.getElementById('menuNotice').textContent,
    credits: window.__game.economy.credits,
    prog: window.__game.save.data.econLog.filter((e) => e.t >= window.__qT0 && ['levelUp', 'challenge'].includes(e.reason)).reduce((n, e) => n + e.delta, 0),
    plays: window.__game.save.data.missions['1'].plays,
  }));
  check(q.credits - q.prog === c1 + 40 && /teselli ödülü \+40 KR/.test(q.notice) && q.plays === 3, `Yarıda bırakınca teselli: "${q.notice}" (kredi ${c1} → ${q.credits}, rütbe/görev ödülü ${q.prog}, oynama ${q.plays})`);
  await page.click('#btnPlay');
  check(/★★☆/.test(await page.textContent('#levelList .lvl:nth-child(1)')), 'Seviye kartında kazanılan yıldızlar');
  // Konsol: tüm görevleri tamamla / sıfırla
  const con = await page.evaluate(() => {
    const g = window.__game;
    g.console.run('missions complete');
    const all = Object.values(g.save.data.missions).every((m) => m.stars === 3);
    g.console.run('missions reset');
    return { all, empty: Object.keys(g.save.data.missions).length === 0 };
  });
  check(con.all && con.empty, 'Konsol: missions complete (hepsi 3 yıldız) ve missions reset');
  await page.close();

  // Telefon: brifing ve sonuç ekranı yatayda sığıyor
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx);
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
      localStorage.setItem('demirsafak.progress.v1', JSON.stringify({ unlocked: 6, best: {} }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[missions-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await mp.tap('#btnPlay');
  await mp.tap('#diffList .diff:nth-child(2)');
  await mp.tap('#levelList .lvl:nth-child(3)');
  await sleep(300);
  await mp.screenshot({ path: join(shots, '19d-briefing-mobile.png') });
  const fitB = await mp.evaluate(() => ({ over: document.scrollingElement.scrollWidth - innerWidth, next: document.getElementById('btnBriefNext').getBoundingClientRect().bottom <= innerHeight + 1 }));
  check(fitB.over <= 1 && fitB.next, `Telefonda brifing sığıyor (taşma ${fitB.over} px, Teçhizat düğmesi görünür)`);
  await mctx.close();
}

// ---------------- Alfa Timi ve komut durum katmanı (Operasyon Güncellemesi F6) ----------------
if (run('squad')) {
console.log('Alfa Timi ve komutlar');

  const page = await openPage('standalone');
  // Tim Zırhı Sv. 1 satın alınmış: askerler +50 ZP ile başlar
  await page.evaluate(() => window.__game.save.update((d) => d.inventory.upgrades.push('squad_armor_1'), { now: true }));
  await page.evaluate(() => window.__game.startMode('mission', 'normal', 3));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    g.cheats.god = true;
  });
  await waitGame(page, 0.5);
  const id = await page.evaluate(() => {
    const g = window.__game;
    return {
      names: g.allies.list.map((a) => `${a.callsign} ${a.person} (${a.role})`),
      gun: g.allies.list.map((a) => a.C.magSize),
      armor: g.allies.list.map((a) => a.armor?.points || 0),
      roster: [...document.querySelectorAll('#squad .sq b')].map((b) => b.textContent),
      label: document.querySelector('#squad .sq em')?.textContent,
    };
  });
  check(id.names.join(', ') === 'Alfa-1 Demir (rifleman), Alfa-2 Kaya (medic), Alfa-3 Yıldız (gunner)', `Alfa Timi: ${id.names.join(', ')}`);
  check(id.gun.join(',') === '30,30,100', `Role göre silah: şarjör ${id.gun.join('/')} (makineli tüfekçide 100)`);
  check(id.armor.every((a) => a === 50), `Tim Zırhı Sv. 1: her askerde ${id.armor[0]} ZP`);
  check(id.roster.length === 3 && id.label === 'Takip', `HUD tim listesi (${id.roster.join(', ')} · ${id.label})`);
  // Elde silah gövdeye girmez (kullanıcı: "silahlar askerin içinde duruyor, eli içine giriyor"): her tim askeri ve bir
  // düşman askeri üç duruşta; silahın örnek noktaları gövde önünün ve bacakların dışında, nişanda dipçik omuz cebinde
  await page.waitForFunction(() => window.__game.allies.list.every((a) => a.model.gunAsset), null, { timeout: 60000, polling: 100 }).catch(() => {});
  const hold = await page.evaluate(() => {
    const g = window.__game;
    const subjects = [...g.allies.list.map((a) => a.model), g.enemies.list.find((e) => e.alive && !e.robot && !e.mounted)?.model].filter(Boolean);
    const out = [];
    for (const m of subjects) {
      const pos = m.root.position.clone();
      for (const stance of ['aim', 'ready', 'relaxed']) {
        for (let i = 0; i < 25; i++) m.animate(0.08, { pos, yaw: m.root.rotation.y, vel: { x: 0, z: 0 }, crouch: false, aimPitch: 0, stance, reload: -1, throw: -1, dist: 2, mount: null });
        out.push({ who: m.gunAsset || m.type, stance, body: !!m.T.body, pen: m.gunPenetration(stance === 'aim' ? 1 : 0) });
      }
    }
    return out;
  });
  const worst = hold.reduce((a, b) => (b.pen > a.pen ? b : a), hold[0]);
  check(hold.length >= 9 && hold.every((h) => h.body && h.pen <= 0.01), `Elde silah gövdenin dışında: ${hold.length} asker × duruş, en derin ${(Math.max(0, worst.pen) * 100).toFixed(1)} cm (${worst.who}, ${worst.stance})`);
  // Sıfır süreli kare (Safari aynı zaman damgasını iki kez verebilir) askeri bozmaz; bozuk durum kendini onarır;
  // NaN konumlu ses oyunu durdurmaz (iPad'de "The provided value is non-finite" ile döngü duruyordu)
  const nan = await page.evaluate(() => {
    const g = window.__game;
    const a = g.allies.list[0];
    const m = a.model;
    const st = { pos: a.pos.clone(), yaw: a.yaw + 0.5, vel: { x: 0, z: 0 }, crouch: false, aimPitch: 0, stance: 'aim', reload: -1, throw: -1, dist: 5, mount: null, hideGun: false, offscreen: false };
    const finite = () => Number.isFinite(m.muzzleWorld(a.pos.clone()).x) && Number.isFinite(m.moveT);
    m.lodT = 0;
    m.animate(0, st);
    const zero = finite();
    m.moveT = NaN;
    m.lodT = 0;
    m.animate(1 / 60, st);
    const healed = finite();
    g.audio.init();
    let audio = true;
    try {
      g.audio.gunshot('rifle', { x: NaN, y: 0, z: 0 });
      g.audio.impact('dirt', { x: 0, y: NaN, z: 0 });
    } catch {
      audio = false;
    }
    return { zero, healed, audio };
  });
  check(nan.zero && nan.healed && nan.audio, `Sıfır süreli karede asker bozulmaz, NaN'dan kendini onarır, NaN konumlu ses hata vermez (${JSON.stringify(nan)})`);
  // Zırh askerin canını korur
  const arm = await page.evaluate(() => {
    const a = window.__game.allies.list[0];
    const hp0 = a.health.hp;
    a.takeDamage(30, null, { zone: 'torso', pen: 0.3 });
    return { hp: hp0 - a.health.hp, ar: 50 - a.armor.points };
  });
  check(arm.hp < 30 && arm.ar > 0, `Tim Zırhı hasarı emdi (cana ${arm.hp.toFixed(1)}, zırha ${arm.ar.toFixed(1)})`);
  await page.screenshot({ path: join(shots, '20-squad-hud.png') });

  const ev = (name) => page.evaluate((n) => (window.__ev ||= {}, window.__ev[n] ||= [], window.__game.events.on(n, (e) => window.__ev[n].push({ id: e.commandId, by: e.by, reason: e.reason, who: e.addressees }))), name);
  for (const n of ['COMMAND_ISSUED', 'COMMAND_COMPLETED', 'COMMAND_FAILED']) await ev(n);
  // F4: Siper alın → tüm tim; onay repliği; sipere varınca tamamlanır
  await page.keyboard.press('F4');
  await waitGame(page, 0.1);
  const cov = await page.evaluate(() => {
    const g = window.__game;
    const issued = window.__ev.COMMAND_ISSUED.at(-1);
    const q = [...g.chat.lines.map((l) => l.el.textContent.replace(/^\[(.*?)\] /, '$1: ')), ...g.mission.radioQueue.map((r) => `${r.who}: ${r.text}`)];
    for (const a of g.allies.list) if (a.order.pos) a.pos.copy(a.order.pos);
    g.allies.update(0.05);
    return { issued, orders: g.allies.list.map((a) => a.order.id), q, done: window.__ev.COMMAND_COMPLETED.map((e) => e.id) };
  });
  check(cov.issued?.id === 'TAKE_COVER' && cov.issued.who.length === 3 && cov.orders.every((o) => o === 'TAKE_COVER'), `F4 "Siper alın": üç asker siper emrinde`);
  check(cov.q.some((l) => /^Deneme → Alfa Timi: Siper alın!/.test(l)) && cov.q.some((l) => /^Alfa-1 .*Demir: /.test(l)), `Telsizde komut ve Alfa-1'in onayı (${cov.q.slice(0, 2).join(' | ')})`);
  check(cov.done.includes('TAKE_COVER'), 'Sipere varınca komut tamamlandı');
  // Oraya git: ulaşılabilir nokta tamamlanır, ulaşılamayan "yol yok" ile başarısız olur
  const mv = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player.pos;
    const ok = g.nav.randomPointNear(P.clone().add(new P.constructor(0, 0, -8)), 3);
    g.commands.issue('MOVE_TO', 'Alfa-1', { pos: ok, inputMethod: 'test' });
    const a = g.allies.list[0];
    const pos = a.order.pos?.clone();
    a.pos.copy(pos);
    g.allies.update(0.05);
    const done = window.__ev.COMMAND_COMPLETED.at(-1)?.id;
    const q = [...g.chat.lines.map((l) => l.el.textContent.replace(/^\[.*?\] /, '')), ...g.mission.radioQueue.map((r) => r.text)].at(-1);
    g.commands.issue('MOVE_TO', 'Alfa-3', { pos: new P.constructor(9999, 0, 9999), inputMethod: 'test' });
    return { done, q, failed: window.__ev.COMMAND_FAILED.at(-1), order: a.order.id, arrived: a.order.arrived, o3: g.allies.list[2].order.id };
  });
  check(mv.done === 'MOVE_TO' && mv.order === 'MOVE_TO' && mv.arrived && /Pozisyon|Yerim|Hazır/.test(mv.q || ''), `Oraya git: Alfa-1 vardı, bildirdi ("${mv.q}")`);
  check(mv.failed?.id === 'MOVE_TO' && mv.failed.reason === 'no-path' && mv.o3 !== 'MOVE_TO', `Ulaşılamayan nokta: "yol yok" ile başarısız, emir alınmadı (${JSON.stringify(mv.failed)}, ${mv.o3})`);
  // F5: Beni iyileştir → yalnız medik; 4 sn'de +40 can; ikinci istek bekleme süresinde
  await page.evaluate(() => (window.__game.player.health.hp = 50));
  await page.keyboard.press('F5');
  await waitGame(page, 0.1);
  const heal = await page.evaluate(() => {
    const g = window.__game;
    const issued = window.__ev.COMMAND_ISSUED.at(-1);
    const med = g.allies.list[1];
    const order = med.order.id;
    // Tedavi süresi ölçülür: düşmanlar dondurulur (vurulan medik kendini korumak için sipere kaçmasın); çatışmada
    // yere düşen asker varsa kaldırılır (medik önce yerdeki dosta koşar, bu doğru davranış ama burada ölçümü bozar)
    g.cheats.aiOff = true;
    for (const a of g.allies.list) if (a.down && !a.dead) a.reviveBy('test');
    med.reviving = null;
    med.health.hp = med.health.max;
    med.lastHurt = -99;
    med.selfCoverUntil = 0;
    med.pos.copy(g.player.pos).add(new g.player.pos.constructor(0.8, 0, 0));
    g.player.health.hp = 50;
    const trace = [];
    for (let i = 0; i < 45; i++) {
      g.allies.update(0.1);
      if (i % 4 === 0) trace.push(`${i}:${med.pos.distanceTo(g.player.pos).toFixed(2)}/${med.order.id}/${(med.order.t || 0).toFixed(1)}/v${Math.hypot(med.vel.x, med.vel.z).toFixed(1)}`);
    }
    const hp = g.player.health.hp;
    const st = { t: med.order.t, d: +med.pos.distanceTo(g.player.pos).toFixed(2), mhp: Math.round(med.health.hp), self: med.selfCoverUntil > g.time, rev: med.reviving?.callsign || null, down: g.allies.list.filter((a) => a.down).map((a) => a.callsign) };
    g.commands.issue('HEAL_PLAYER', 'all', { inputMethod: 'test' });
    g.cheats.aiOff = false;
    return { who: issued.who, order, hp, fail: window.__ev.COMMAND_FAILED.at(-1), back: med.order.id, st, trace };
  });
  check(heal.who.join(',') === 'Alfa-2' && heal.order === 'HEAL_PLAYER', 'F5 "Beni iyileştir": yalnız medik (Alfa-2) gitti');
  check(heal.hp >= 89 && heal.back !== 'HEAL_PLAYER', `Medik 4 sn'de iyileştirdi (can 50 → ${Math.round(heal.hp)}), önceki emre döndü${heal.hp < 89 ? ` ${JSON.stringify(heal.st)} ${heal.trace.join(' ')}` : ''}`);
  check(heal.fail?.id === 'HEAL_PLAYER' && heal.fail.reason === 'cooldown', 'İkinci istek bekleme süresinde reddedildi');
  // F8 / F9: ateşi kes, serbest ateş
  await page.keyboard.press('F8');
  await waitGame(page, 0.1);
  const hf = await page.evaluate(() => window.__game.allies.list.map((a) => a.holdFire));
  await page.keyboard.press('F9');
  await waitGame(page, 0.1);
  const ff = await page.evaluate(() => window.__game.allies.list.map((a) => a.holdFire));
  check(hf.every(Boolean) && ff.every((x) => !x), 'F8 ateşi kes, F9 serbest ateş (tetik disiplini)');
  // Saldır: işaretli düşmana odak; düşünce "hedef etkisiz" ve tamamlandı
  const atk = await page.evaluate(() => {
    const g = window.__game;
    const e = g.enemies.list.find((x) => x.alive && !x.dummy);
    g.commands.issue('ATTACK', 'all', { target: e, inputMethod: 'test' });
    const focus = g.allies.list.every((a) => a.focus === e);
    e.takeDamage(9999, { zone: 'torso', source: 'ally', attacker: g.allies.list[0], weapon: 'allyRifle', dir: new g.player.pos.constructor(0, 0, -1) });
    g.allies.update(0.05);
    return { focus, done: window.__ev.COMMAND_COMPLETED.at(-1)?.id, cleared: g.allies.list.every((a) => !a.focus) };
  });
  check(atk.focus && atk.done === 'ATTACK' && atk.cleared, 'Saldır: tim işaretli düşmana odaklandı, düşünce komut tamamlandı');
  // Baskı ateşi (makineli tüfekçi): alandaki düşmanların isabeti düşer; o sırada öldürülen "baskı altında" sayılır
  const sup = await page.evaluate(() => {
    const g = window.__game;
    const e = g.enemies.list.find((x) => x.alive && !x.dummy);
    const gun = g.allies.list[2];
    gun.pos.copy(e.pos).add(new g.player.pos.constructor(14, 0, 0));
    g.commands.issue('SUPPRESS', 'Alfa-3', { pos: e.pos.clone(), inputMethod: 'test' });
    for (let i = 0; i < 30; i++) g.allies.update(0.05);
    const pen = g.allies.isSuppressing(e);
    let under = null;
    const off = g.events.on('ENEMY_KILLED', (k) => (under = k.underSuppression));
    e.takeDamage(9999, { zone: 'torso', source: 'player', weapon: 'rifle', dir: new g.player.pos.constructor(0, 0, -1) });
    off();
    return { pen, under, mag: gun.weapon.mag, label: [...document.querySelectorAll('#squad .sq em')].map((x) => x.textContent) };
  });
  check(sup.pen && sup.under === true, 'Baskı ateşi: alandaki düşman bastırıldı, öldürme "baskı altında" sayıldı');
  // Kendini koruma: can %25'in altında ve ateş altında → siper, telsiz
  const self = await page.evaluate(() => {
    const g = window.__game;
    const a = g.allies.list[0];
    a.order = { id: 'FOLLOW', cmd: null };
    a.health.hp = a.health.max * 0.15;
    a.lastHurt = g.time;
    a.selfCoverUntil = 0;
    g.allies.update(0.05);
    return { until: a.selfCoverUntil > g.time, q: [...g.chat.lines.map((l) => l.el.textContent), ...g.mission.radioQueue.map((r) => r.text)] };
  });
  check(self.until && self.q.some((t) => /siper/i.test(t)), 'Kendini koruma: ağır yaralı asker emirden önce sipere geçti');
  await page.screenshot({ path: join(shots, '20b-squad-orders.png') });
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();
}

// ---------------- Operatörler ve CODM tarzı bomba ----------------
if (run('grenade')) {
console.log('Operatörler ve bomba atışı (CODM)');

  const page = await openPage('standalone');
  // Operatörler ekranı: 7 kart, oyuncu operatörü lobide değişir, tim yuvasına başka asker
  await page.click('#btnOperators');
  await page.waitForFunction(() => !document.getElementById('operatorScreen').hidden, null, { timeout: 10000 });
  const ops = await page.evaluate(() => ({
    cards: document.querySelectorAll('#opGrid .opsCard').length,
    me: document.querySelector('#opGrid .opsCard.chosen b')?.textContent,
    lobby: window.__game.lobbyOperatorId,
  }));
  check(ops.cards === 7 && ops.me === 'Okan Tekin' && ops.lobby === 'tekin', `Operatörler: ${ops.cards} kart, seçili ${ops.me}, lobide ${ops.lobby}`);
  await page.click('#opGrid .opsCard[data-op="aydin"]');
  await page.click('#opSelect');
  await page.click('#opTabSquad');
  await page.click('#opGrid .opsCard[data-op="sezer"]');
  await page.click('#opSelect');
  await sleep(600);
  await page.screenshot({ path: join(shots, '20c-operators.png') });
  const chosen = await page.evaluate(() => ({ s: window.__game.settings, lobby: window.__game.lobbyOperatorId, slot: document.querySelector('#opSlots .opsSlot.on b')?.textContent, model: window.__game.lobbyOp.T?.id || '' }));
  check(chosen.s.operator === 'aydin' && chosen.s.squadOps.join(',') === 'sezer,kaya,yildiz' && chosen.slot === 'Hakan Sezer', `Seçim kayıtta: oyuncu ${chosen.s.operator}, tim ${chosen.s.squadOps.join('/')}`);
  await page.click('#operatorScreen [data-back]');
  check((await page.evaluate(() => window.__game.lobbyOperatorId)) === 'aydin', 'Ekrandan çıkınca lobide oyuncunun operatörü');

  await page.evaluate(() => window.__game.startMode('mission', 'normal', 1));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    g.cheats.god = true;
    g.intro?.skip?.();
  });
  await waitGame(page, 0.4);
  const squad = await page.evaluate(() => window.__game.allies.list.map((a) => `${a.callsign} ${a.person}`).join(', '));
  check(squad.startsWith('Alfa-1 Sezer'), `Görevde tim seçilen operatörlerle: ${squad}`);
  await page.evaluate(() => window.__game.chat.submit?.('Sezer beni takip et', 'text'));

  // Düşman adları: her askerde ayrı İngilizce oyun adı, öldürme yazısında ad
  const names = await page.evaluate(() => {
    const g = window.__game;
    const list = g.enemies.list.filter((e) => !e.robot && !e.dummy).map((e) => e.name);
    const e = g.enemies.list.find((x) => x.name);
    g.onEnemyKilled(e, { source: 'player', zone: 'head', weapon: 'ak74' });
    return { list, feed: document.getElementById('feed').lastElementChild?.textContent || '', name: e.name };
  });
  check(names.list.length > 3 && new Set(names.list).size === names.list.length && names.list.every((n) => /^[A-Z][a-z]+(-\d+)?$/.test(n)) && names.feed.includes(names.name.toUpperCase()),
    `Düşman adları: ${names.list.length} asker, hepsi farklı (${names.list.slice(0, 4).join(', ')}…), öldürme yazısı "${names.feed}"`);

  // Basılı tut: pim çekilir, yay + düşeceği yer + fitil halkası; bırakınca atılır
  await page.evaluate(() => (window.__game.weapons.state = 'idle'));
  await page.keyboard.down('g');
  await waitGame(page, 0.6);
  const aim = await page.evaluate(() => {
    const g = window.__game;
    return {
      state: g.weapons.state,
      dots: g.nadeAim.points.geometry.drawRange.count,
      marker: g.nadeAim.marker.visible,
      hud: !document.getElementById('cookHud').hidden,
      sec: Number(document.getElementById('cookSec').textContent),
      body: document.body.classList.contains('cooking'),
    };
  });
  check(aim.state === 'cooking' && aim.dots > 8 && aim.marker && aim.hud && aim.body && aim.sec < 3.2 && aim.sec > 1, `Pim çekili: yay ${aim.dots} nokta, düşeceği yer işaretli, fitil ${aim.sec} sn`);
  await page.screenshot({ path: join(shots, '20d-grenade-arc.png') });
  const before = await page.evaluate(() => ({ n: window.__game.weapons.grenades, list: window.__game.grenades.list.length }));
  await page.keyboard.up('g');
  await waitGame(page, 0.1);
  const after = await page.evaluate(() => ({ n: window.__game.weapons.grenades, list: window.__game.grenades.list.length, fuse: window.__game.grenades.list.at(-1)?.fuse, hud: document.getElementById('cookHud').hidden, dots: window.__game.nadeAim.points.geometry.drawRange.count }));
  check(after.n === before.n - 1 && after.list === before.list + 1 && after.fuse < 2.9 && after.hud && after.dots === 0, `Bırakınca atıldı: kalan fitil ${after.fuse?.toFixed(2)} sn (pişen süre düştü), yay kapandı`);

  // İPTAL (sağ tık): bomba cebe döner
  await waitGame(page, 0.6);
  await page.evaluate(() => (window.__game.weapons.state = 'idle'));
  await page.keyboard.down('g');
  await waitGame(page, 0.3);
  await page.evaluate(() => (window.__game.weapons.cancelReq = true));
  await waitGame(page, 0.1);
  await page.keyboard.up('g');
  await waitGame(page, 0.1);
  const cancel = await page.evaluate(() => ({ n: window.__game.weapons.grenades, st: window.__game.weapons.state }));
  check(cancel.n === after.n && cancel.st !== 'cooking', `İPTAL: bomba atılmadı, cepte ${cancel.n}`);

  // Geri atış: ayağın dibine düşen düşman bombası G ile kalan fitiliyle geri gider
  await waitGame(page, 0.4);
  const tb = await page.evaluate(() => {
    const g = window.__game;
    g.weapons.state = 'idle';
    const p = g.player.pos;
    g.grenades.spawn(new p.constructor(p.x + 1, p.y + 0.1, p.z), new p.constructor(0, 0, 0), 4, 'enemy');
    return g.grenades.list.length;
  });
  await waitGame(page, 0.15);
  const hint = await page.evaluate(() => ({ vis: !document.getElementById('throwBackHint').hidden, body: document.body.classList.contains('throwBack'), key: document.getElementById('throwBackKey').textContent }));
  check(hint.vis && hint.body && hint.key === 'G', 'Dibindeki düşman bombası: "G · GERİ AT" ipucu');
  await page.screenshot({ path: join(shots, '20e-throwback.png') });
  await page.keyboard.down('g');
  await waitGame(page, 0.2);
  const held = await page.evaluate(() => ({ held: !!window.__game.weapons.heldNade, list: window.__game.grenades.list.length }));
  await page.keyboard.up('g');
  await waitGame(page, 0.1);
  const back = await page.evaluate(() => window.__game.grenades.list.at(-1));
  check(held.held && held.list === tb - 1 && back?.owner === 'player' && back.fuse < 4, `Geri atıldı: oyuncunun bombası, kalan fitil ${back?.fuse?.toFixed(2)} sn`);

  // Fizik motoru: Rapier SIMD derlemesi
  await page.waitForFunction(() => !['idle', 'loading'].includes(window.__game.physics.status), null, { timeout: 60000, polling: 200 }).catch(() => {});
  const ph = await page.evaluate(() => window.__game.physics.stats());
  check(ph.ready && /SIMD/.test(ph.engine), `Fizik motoru: ${ph.engine}`);
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();

  // Telefon: kısa dokunuş bombayı hazırda tutar, ATEŞ yerinde AT ve İPTAL çıkar
  const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  await seedName(ctx);
  const ph2 = await ctx.newPage();
  await ph2.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await ph2.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 90000 });
  await ph2.evaluate(() => {
    window.__game.settings.levelIntro = false;
    window.__game.startMode('mission', 'normal', 1);
  });
  await ph2.waitForFunction(() => window.__game.state === 'playing' && !window.__game.intro.active, null, { timeout: 90000 });
  await ph2.evaluate(() => (window.__game.cheats.god = true));
  await waitGame(ph2, 0.4);
  await ph2.evaluate(() => (window.__game.weapons.state = 'idle'));
  await ph2.tap('#tbNade');
  await waitGame(ph2, 0.3);
  const t = await ph2.evaluate(() => ({
    st: window.__game.weapons.state,
    latched: window.__game.weapons.nadeLatched,
    at: getComputedStyle(document.getElementById('tbThrow')).display,
    cancel: getComputedStyle(document.getElementById('tbNadeCancel')).display,
  }));
  check(t.st === 'cooking' && t.latched && t.at !== 'none' && t.cancel !== 'none', 'Telefon: kısa dokunuş bombayı hazırda tutar (AT ve İPTAL görünür)');
  await ph2.screenshot({ path: join(shots, '20f-grenade-touch.png') });
  const n0 = await ph2.evaluate(() => window.__game.weapons.grenades);
  await ph2.tap('#tbThrow');
  await waitGame(ph2, 0.15);
  check((await ph2.evaluate(() => window.__game.weapons.grenades)) === n0 - 1, 'Telefon: AT bombayı attı');
  await ctx.close();
}

// ---------------- Yere düşme ve canlandırma (Operasyon Güncellemesi F7) ----------------
if (run('downed')) {
console.log('Yere düşme ve canlandırma');

  const page = await openPage('standalone');
  await page.evaluate(() => window.__game.startMode('mission', 'normal', 3));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    window.__ev = [];
    for (const n of ['PLAYER_DOWNED', 'PLAYER_REVIVED', 'ALLY_DOWNED', 'ALLY_REVIVED', 'ALLY_DIED']) g.events.on(n, (e) => window.__ev.push(`${n}:${e.by || e.allyId || e.downCount || ''}`));
    // Düşmanlar uzakta kalsın: ölçümler doğrudan çağrıyla yapılır
    for (const e of g.enemies.list) e.pos.y = -500;
  });
  await waitGame(page, 0.3);
  // 1) Ölümcül hasar: ölmez, yere düşer; sayaç 30 sn; ekran ve HUD
  const d1 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    P.health.hp = 12;
    P.takeDamage(40, null, { zone: 'torso', pen: 1 });
    g.hud.update(0.016);
    return { down: P.down, alive: P.alive, total: P.bleed?.total, shown: !document.getElementById('downed').hidden, time: document.getElementById('dnTime').textContent, filter: document.getElementById('game').style.filter, ev: window.__ev.slice() };
  });
  check(d1.down && d1.alive && d1.total === 30 && d1.ev.includes('PLAYER_DOWNED:1'), `Ölümcül hasarda yere düştü (kan kaybı ${d1.total} sn)`);
  check(d1.shown && d1.time === '30' && /grayscale/.test(d1.filter), `Yerde ekranı: halka ve süre (${d1.time}), renkler soluyor (${d1.filter})`);
  // 2) Yerdeyken hasar süreden düşer; silah kullanılmaz
  const d2 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const l0 = P.bleed.left;
    P.takeDamage(20, null, { zone: 'torso' });
    g.viewmodel.update(0.016);
    return { drop: l0 - P.bleed.left, vm: g.viewmodel.holder.visible };
  });
  check(Math.abs(d2.drop - 5) < 0.01 && !d2.vm, `Yerdeyken 20 hasar süreden ${d2.drop.toFixed(2)} sn düşürdü, silah görünmüyor (${!d2.vm})`);
  // 3) Asker gelir ve canlandırır (medik 2 sn); kalkınca can %35
  const d3 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const med = g.allies.list[1];
    med.pos.copy(P.pos).add(new P.pos.constructor(1, 0, 0));
    for (const a of [g.allies.list[0], g.allies.list[2]]) a.pos.copy(P.pos).add(new P.pos.constructor(14, 0, 0));
    g.allies.rescueT = 0;
    g.allies.update(0.05);
    g.hud.update(0.016);
    const status = document.getElementById('dnStatus').textContent;
    const reviver = g.allies.rescue.reviver?.callsign;
    const scores = g.allies.list.map((a) => Math.round(a.assist?.score ?? -1));
    let paused = null;
    for (let i = 0; i < 40 && P.down; i++) {
      const l = P.bleed.left;
      g.allies.update(0.1);
      if (P.reviver && paused === null) paused = Math.abs(P.bleed.left - l) < 1e-9;
    }
    return { reviver, scores, status, up: !P.down, hp: Math.round(P.health.hp), ev: window.__ev.slice() };
  });
  check(d3.reviver === 'Alfa-2' && /Kaya/.test(d3.status), `En yüksek yardım puanlı asker seçildi: ${d3.reviver} (${d3.scores.join(' / ')}) · "${d3.status}"`);
  check(d3.up && d3.hp === 35 && d3.ev.includes('PLAYER_REVIVED:Alfa-2'), `Medik canlandırdı, %35 canla kalktı (${d3.hp})`);
  // 4) İkinci düşüş daha kısa (20 sn); pes et (X basılı 2 sn) → ölüm
  const d4 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    P.health.hp = 5;
    P.protectUntil = -1;
    P.takeDamage(50, null, { zone: 'torso', pen: 1 });
    const total = P.bleed.total;
    const hold = { pressed: () => false, isDown: (a) => a === 'swapWeapon', consumeLook: () => ({ dx: 0, dy: 0 }), move: () => ({ x: 0, y: 0 }), touch: { active: false } };
    for (let i = 0; i < 25 && P.alive; i++) P.update(0.1, hold);
    return { total, dead: !P.alive };
  });
  check(d4.total === 20 && d4.dead, `İkinci düşüşte kan kaybı ${d4.total} sn; X basılı tutunca pes etti`);
  await page.evaluate(() => window.__game.respawn());
  await waitGame(page, 0.2);
  // 5) Adrenalin: yerdeyken kendini kaldırır, görev başına bir
  const d5 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    g.save.update((d) => (d.inventory.consumables.adrenaline = 1), { now: true });
    g.kit.reset([{ id: 'adrenaline', count: 1 }]);
    P.health.hp = 5;
    P.takeDamage(50, null, { zone: 'torso', pen: 1 });
    const down = P.down;
    g.kit.use(0);
    return { down, up: !P.down, by: window.__ev.at(-1), inv: g.save.data.inventory.consumables.adrenaline };
  });
  check(d5.down && d5.up && d5.by === 'PLAYER_REVIVED:adrenaline' && d5.inv === 0, 'Adrenalin Şırıngası yerdeyken kaldırdı, envanterden düştü');
  // 6) Anında ölüm: tek seferde 150+ hasar
  const d6 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    P.protectUntil = -1;
    P.health.hp = P.health.max;
    P.takeDamage(200, null, { zone: 'torso', pen: 1 });
    return { down: P.down, dead: !P.alive };
  });
  check(!d6.down && d6.dead, 'Tek seferde 150+ hasar: yere düşmeden ölüm');
  await page.evaluate(() => window.__game.respawn());
  await waitGame(page, 0.2);
  // 7) Asker yere düşer (her zorlukta 20 sn, ölü gibi yatar); oyuncu E basılı 3 sn kaldırır → Kardeşlik bonusu
  const d7 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const a = g.allies.list[0];
    a.takeDamage(9999, null, { zone: 'torso' });
    const bleed = a.bleed?.total;
    // Ölü gibi yatar: birkaç adımdan sonra kalça yere yakın
    for (let i = 0; i < 20; i++) g.allies.update(0.05);
    a.model.root.updateMatrixWorld(true);
    const hips = a.model.bones?.Hips;
    const hipY = hips ? hips.getWorldPosition(new P.pos.constructor()).y - a.pos.y : 0;
    P.reset(a.pos.clone().add(new P.pos.constructor(0.4, 0, 0)), 0);
    P.pitch = -1.2;
    const hold = { pressed: (x) => x === 'interact', isDown: (x) => x === 'interact' };
    const f0 = new P.pos.constructor();
    g.camera.getWorldDirection(f0);
    const dbg = { en: a.reviveIa?.enabled(), found: g.findInteractable(P.eyePos.clone(), f0)?.id, alive: P.alive, pdown: P.down, ws: g.weapons.state, d: a.reviveIa?.pos.distanceTo(P.eyePos) };
    for (let i = 0; i < 40 && a.down; i++) {
      // Oyuncu yerdeki askere bakar (etkileşim yüzü dönük ister)
      g.camera.position.copy(P.eyePos);
      g.camera.lookAt(a.reviveIa.pos);
      g.camera.updateMatrixWorld();
      P.updateInteraction(0.1, hold);
      g.allies.update(0.05);
    }
    const bro = g.run.mission.bonus.findIndex((b) => b.id === 'brotherhood');
    return { bleed, hipY, up: !a.down, ev: window.__ev.slice(-3), given: g.save.data.stats.revivesGiven, bro: bro >= 0 ? g.run.tracker.state[bro].done : null, ia: !!a.reviveIa, inList: g.mission.interactables.includes(a.reviveIa), tgt: P.interactTarget?.id, it: P.interactT, dbg };
  });
  check(d7.bleed === 20 && d7.hipY < 0.45 && d7.up && d7.ev.includes('ALLY_REVIVED:player'), `Asker yere düştü, ölü gibi yatıyor (kalça ${d7.hipY.toFixed(2)} m, 20 sn içinde kaldırılmalı), oyuncu E basılı tutup kaldırdı (${JSON.stringify(d7)})`);
  check(d7.given >= 1 && d7.bro === true, `Canlandırma istatistiği ve "Kardeşlik" bonusu (${d7.given})`);
  // 8) Asker kan kaybından ölür; kontrol noktasında geri gelir
  const d8 = await page.evaluate(() => {
    const g = window.__game;
    const a = g.allies.list[2];
    a.takeDamage(9999, null, { zone: 'torso' });
    // Diğer askerler uzakta: yanına gelen olursa sayaç (doğru olarak) durur
    for (const o of g.allies.list) if (o !== a) o.pos.copy(a.pos).add(new a.pos.constructor(60, 0, 0));
    a.bleed.left = 0.05;
    for (let i = 0; i < 3; i++) g.allies.update(0.1);
    const dead = a.dead;
    g.mission.saveCheckpoint(g.mission.checkpoint?.idx ?? 0);
    return { dead, ev: window.__ev.includes('ALLY_DIED:Alfa-3'), back: !a.dead && !a.down, by: a.revivedBy?.callsign || a.revivedBy, left: a.bleed?.left, down: a.down };
  });
  check(d8.dead && d8.ev && d8.back, `Asker kan kaybından öldü (ALLY_DIED), kontrol noktasında geri geldi (${JSON.stringify(d8)})`);
  // 9) Kolay'da da asker 20 sn'de kaldırılmazsa ölür (kullanıcı isteği)
  const d9 = await page.evaluate(() => {
    const g = window.__game;
    const k = g.difficultyKey;
    g.difficultyKey = 'easy';
    const a = g.allies.list[1];
    a.takeDamage(9999, null, { zone: 'torso' });
    const r = { down: a.down, bleed: a.bleed?.total };
    g.difficultyKey = k;
    a.reviveBy(null);
    return r;
  });
  check(d9.down && d9.bleed === 20, 'Kolay: yere düşen asker de 20 sn içinde kaldırılmalı');
  await page.evaluate(() => {
    const g = window.__game;
    g.player.health.hp = 5;
    g.player.protectUntil = -1;
    g.player.takeDamage(50, null, { zone: 'torso', pen: 1 });
    g.hud.update(0.016);
  });
  await page.screenshot({ path: join(shots, '21-downed.png') });
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();
}

// ---------------- Etkileşimler: pompalı, C4, istihbarat, ikmal ----------------
// ---------------- Komut çarkı, bağlamsal işaret, tuş atama (Operasyon Güncellemesi F8) ----------------
if (run('commands')) {
console.log('Komut çarkı, işaret ve tuş atama');

  const page = await openPage('standalone');
  // Kontroller ekranı: yuvaya tıkla → tuşa bas → atanır; çakışan tuş öbür eylemden alınır; varsayılana dönüş
  await page.click('#btnControls');
  await page.click('.kbind[data-action="reload"][data-slot="0"]');
  const wait = await page.evaluate(() => document.querySelector('.kbind.wait')?.dataset.action);
  // O boş tuş (Y herkese sohbet: atanırsa öbür eylemden alınır, kayıtta iki fark olurdu)
  await page.keyboard.press('KeyO');
  const kb1 = await page.evaluate(() => {
    return { reload: [...document.querySelectorAll('.kbind[data-action="reload"]')].map((b) => b.textContent), saved: window.__game.save.data.settings.bindings, note: document.getElementById('keyNote').textContent };
  });
  check(wait === 'reload' && kb1.reload[0] === 'O' && JSON.stringify(kb1.saved) === '{"reload":["KeyO"]}', `Şarjör tuşu R → O (kayıtta yalnız fark: ${JSON.stringify(kb1.saved)})`);
  await page.click('.kbind[data-action="reload"][data-slot="0"]');
  await page.keyboard.press('KeyT');
  const kb2 = await page.evaluate(() => ({ wheel: document.querySelector('.kbind[data-action="wheel"][data-slot="0"]').textContent, note: document.getElementById('keyNote').textContent, warn: document.getElementById('keyNote').classList.contains('warn') }));
  check(kb2.wheel === '—' && /önce Komut çarkı/.test(kb2.note) && kb2.warn, `Çakışma: T komut çarkından alındı, uyarı ("${kb2.note}")`);
  // Başka yere sol tık bekleyen yuvayı iptal eder (sol tık atanmaz)
  await page.click('.kbind[data-action="jump"][data-slot="0"]');
  await page.click('#controlsScreen h2');
  const kb3 = await page.evaluate(() => ({ jump: document.querySelector('.kbind[data-action="jump"][data-slot="0"]').textContent, waiting: !!document.querySelector('.kbind.wait') }));
  check(kb3.jump === 'Boşluk' && !kb3.waiting, 'Başka yere tıklamak bekleyen yuvayı iptal etti');
  await page.screenshot({ path: join(shots, '22-controls-bind.png') });
  await page.click('#btnKeysReset');
  const kb4 = await page.evaluate(() => ({ saved: window.__game.save.data.settings.bindings, wheel: document.querySelector('.kbind[data-action="wheel"][data-slot="0"]').textContent, reload: document.querySelector('.kbind[data-action="reload"][data-slot="0"]').textContent }));
  check(JSON.stringify(kb4.saved) === '{}' && kb4.wheel === 'T' && kb4.reload === 'R', 'Varsayılan tuşlar geri geldi (T çark, R şarjör)');
  await page.click('#controlsScreen [data-back]');

  await page.evaluate(() => window.__game.startMode('mission', 'normal', 3));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    g.cheats.god = true;
    g.cheats.aiOff = true;
    window.__ev = [];
    g.events.on('COMMAND_ISSUED', (e) => window.__ev.push({ id: e.commandId, who: e.addressees, m: e.inputMethod, src: e.sourceText }));
  });
  await waitGame(page, 0.4);
  // T basılı: çark açılır, oyun %30'a yavaşlar; dilim seçmeden bırakınca komut verilmez
  await page.keyboard.down('KeyT');
  await page.waitForFunction(() => window.__game.wheel.open, null, { timeout: 30000 }).catch(() => {});
  const w1 = await page.evaluate(() => ({ open: window.__game.wheel.open, shown: !document.getElementById('wheel').hidden, slow: window.__game.wheel.slow, n: document.querySelectorAll('#wheel .wSlice').length, addr: document.querySelector('#wheel .wAddr').textContent }));
  await page.screenshot({ path: join(shots, '22b-wheel.png') });
  await page.keyboard.up('KeyT');
  await page.waitForFunction(() => !window.__game.wheel.open, null, { timeout: 30000 }).catch(() => {});
  check(w1.open && w1.shown && w1.n === 8 && Math.abs(w1.slow - 0.3) < 1e-6 && w1.addr === 'TÜM TİM', `T basılı: 8 dilimli çark, oyun hızı ×${w1.slow}, muhatap ${w1.addr}`);
  check(await page.evaluate(() => !window.__game.wheel.open && !window.__ev.length), 'Dilim seçmeden bırakınca komut verilmedi');
  // Fare yönü dilimi seçer (sağ → Oraya git), 2 muhatabı Alfa-1 yapar, bırakınca o askere verilir; askerin başında simge
  const w2 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const a1 = g.allies.list[0];
    // Alfa-1 oyuncunun 6 m önünde: etiketi ekranda görünsün
    a1.pos.set(P.pos.x - Math.sin(P.yaw) * 6, P.pos.y, P.pos.z - Math.cos(P.yaw) * 6);
    const fake = (look, pressed, down) => ({ pressed: (a) => pressed.includes(a), isDown: (a) => down.includes(a), consumeLook: () => look, touch: { active: false } });
    g.wheel.show(false);
    g.wheel.update(0.016, fake({ dx: 45, dy: 4 }, ['weapon2'], ['wheel']));
    const sel = g.wheel.sel;
    const addr = document.querySelector('#wheel .wAddr').textContent;
    const lit = document.querySelector('#wheel .wSlice.on text')?.textContent;
    // Nişangâh oyuncunun 5 m önündeki yürünebilir bir noktada (komut noktası nişangâhtan alınır)
    const V = P.pos.constructor;
    const tgt = g.nav.randomPointNear(P.pos.clone().add(new V(-Math.sin(P.yaw) * 5, 0, -Math.cos(P.yaw) * 5)), 2);
    const eye = P.pos.clone().add(new V(0, 1.6, 0));
    g.camera.position.copy(eye);
    g.camera.lookAt(tgt.x, 0, tgt.z);
    g.camera.updateMatrixWorld();
    g.wheel.update(0.016, fake({ dx: 0, dy: 0 }, [], []));
    return { sel, addr, lit, open: g.wheel.open, ev: window.__ev.at(-1), order: a1.order.id, others: g.allies.list.slice(1).map((a) => a.order.id) };
  });
  check(w2.sel === 2 && w2.addr === 'ALFA-1' && /Oraya/.test(w2.lit || ''), `Fare sağa: "Oraya git" dilimi yandı, 2 → ${w2.addr}`);
  check(!w2.open && w2.ev?.id === 'MOVE_TO' && w2.ev.m === 'wheel' && w2.ev.who.join() === 'Alfa-1' && w2.order === 'MOVE_TO' && w2.others.every((o) => o !== 'MOVE_TO'), `Bırakınca komut yalnız Alfa-1'e gitti (${JSON.stringify(w2.ev)})`);
  await waitGame(page, 0.3);
  const tag = await page.evaluate(() => [...document.querySelectorAll('.atag b')].filter((b) => !b.hidden).map((b) => b.textContent));
  check(tag.some((t) => /➤ Oraya git/.test(t)), `Komutu alan askerin başında simge (${tag.join(', ')})`);
  // Ayar: çark yavaşlatması kapalı → tam hız
  const slow1 = await page.evaluate(() => {
    const g = window.__game;
    g.settings.wheelSlowMo = 1;
    g.wheel.show(false);
    const s = g.wheel.slow;
    g.wheel.close(false);
    g.settings.wheelSlowMo = 0.3;
    return s;
  });
  check(slow1 === 1, 'Ayar: çarkta yavaşlatma kapatılabiliyor');

  // Z: düşmana bakınca saldır (kırmızı elmas), zemine bakınca git (halka), iki hızlı basış iptal → takip
  const pg = await page.evaluate(() => {
    const g = window.__game;
    const V = g.player.pos.constructor;
    g.ping.lastT = -10;
    // Görüş hattı açık bir noktadan düşmanın göğsüne bak
    const e = g.enemies.list.find((x) => x.alive && !x.dummy);
    const chest = e.pos.clone().add(new V(0, 1.2, 0));
    let eye = null;
    for (let k = 0; k < 16 && !eye; k++) {
      const a = (k / 16) * Math.PI * 2;
      const c = chest.clone().add(new V(Math.sin(a) * 6, 0.4, Math.cos(a) * 6));
      if (g.world.lineOfSight(c, chest)) eye = c;
    }
    g.camera.position.copy(eye);
    g.camera.lookAt(chest);
    g.camera.updateMatrixWorld();
    // Seçili muhatap çarkta Alfa-1 yapılmıştı: işaret testleri tüm time
    g.wheel.addr = 0;
    g.wheel.renderAddr();
    const kind1 = g.ping.press();
    const atk = window.__ev.at(-1);
    const focus = g.allies.list.every((a) => a.focus === e);
    g.ping.update(0.016);
    const diamond = g.ping.diamond.visible && g.ping.diamond.position.distanceTo(e.pos) < 3;
    // Zemin: oyuncunun gözünden 6 m ileriye, yere
    g.ping.lastT = -10;
    const P = g.player;
    const eye2 = P.pos.clone().add(new V(0, 1.6, 0));
    const tgt = g.nav.randomPointNear(P.pos.clone().add(new V(-Math.sin(P.yaw) * 5, 0, -Math.cos(P.yaw) * 5)), 2);
    g.camera.position.copy(eye2);
    g.camera.lookAt(tgt.x, 0, tgt.z);
    g.camera.updateMatrixWorld();
    const kind2 = g.ping.press();
    const mv = window.__ev.at(-1);
    const ring = g.ping.ring.visible;
    // Hemen ikinci basış: iptal → aynı muhataplar takibe
    const kind3 = g.ping.press();
    const cancel = window.__ev.at(-1);
    return { kind1, atk, focus, diamond, kind2, mv, ring, kind3, cancel, ringAfter: g.ping.ring.visible, orders: g.allies.list.map((a) => a.order.id) };
  });
  check(pg.kind1 === 'enemy' && pg.atk?.id === 'ATTACK' && pg.atk.m === 'ping' && pg.focus && pg.diamond, 'Z düşmanda: tim saldırıya geçti, düşmanın üstünde kırmızı elmas');
  check((pg.kind2 === 'ground' && pg.mv?.id === 'MOVE_TO') || (pg.kind2 === 'room' && pg.mv?.id === 'CLEAR_AREA'), `Z zeminde: ${pg.kind2} → ${pg.mv?.id}, yerde halka (${pg.ring})`);
  check(pg.ring, 'Oraya git noktasında halka görünüyor');
  check(pg.kind3 === undefined && pg.cancel?.id === 'FOLLOW' && !pg.ringAfter && pg.orders.every((o) => o === 'FOLLOW'), 'İki hızlı Z: işaret iptal, tim takibe döndü');
  // Z yaralı askerde: en yakın sağlam asker gidip kaldırır
  const rv = await page.evaluate(() => {
    const g = window.__game;
    const V = g.player.pos.constructor;
    g.ping.lastT = -10;
    const [a1, a2, a3] = g.allies.list;
    const P = g.player;
    const fwd = new V(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    a1.pos.copy(g.nav.randomPointNear(P.pos.clone().addScaledVector(fwd, 5), 2));
    a1.takeDamage(9999, null, { zone: 'torso' });
    a2.pos.copy(g.nav.randomPointNear(a1.pos, 3));
    a3.pos.copy(g.nav.randomPointNear(P.pos.clone().addScaledVector(fwd, -15), 3));
    const eye = P.pos.clone().add(new V(0, 1.6, 0));
    g.camera.position.copy(eye);
    g.camera.lookAt(a1.pos.clone().add(new V(0, 0.3, 0)));
    g.camera.updateMatrixWorld();
    const kind = g.ping.press();
    const ev = window.__ev.at(-1);
    return { down: a1.down, kind, ev, helper: a2.reviving === a1, far: a3.reviving === a1 };
  });
  check(rv.down && rv.kind === 'downed' && rv.ev?.id === 'MOVE_TO' && rv.ev.who.join() === 'Alfa-2' && rv.helper && !rv.far, `Z yaralı askerde: en yakın asker (Alfa-2) kaldırmaya gitti (${rv.ev?.src})`);
  await page.screenshot({ path: join(shots, '22c-ping.png') });
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();

  // Telefon: sağlık listesi yok; tek İLETİŞİM düğmesi yalnız mikrofon ve telsizi açar
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx);
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
      localStorage.setItem('demirsafak.progress.v1', JSON.stringify({ unlocked: 6, best: {} }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[commands-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await mp.evaluate(() => window.__game.startMode('mission', 'normal', 3));
  await mp.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await mp.evaluate(() => {
    const g = window.__game;
    g.cheats.god = true;
    window.__ev = [];
    g.events.on('COMMAND_ISSUED', (e) => window.__ev.push({ id: e.commandId, who: e.addressees, m: e.inputMethod }));
    g.events.on('COMMAND_FAILED', (e) => window.__ev.push({ id: e.commandId, who: e.addressees, m: e.inputMethod, failed: e.reason }));
  });
  await waitGame(mp, 0.6);
  const lay = await mp.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    const hit = (a, b) => a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const ids = ['objective', 'health', 'ammo', 'squad', 'tracker'].filter((id) => !document.getElementById(id).hidden && getComputedStyle(document.getElementById(id)).display !== 'none');
    const over = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (hit(r(ids[i]), r(ids[j]))) over.push(`${ids[i]}/${ids[j]}`);
    return { ids, over, tr: r('tracker').bottom, h: innerHeight,
      squadHidden: getComputedStyle(document.getElementById('squad')).display === 'none',
      removed: !document.getElementById('tbWheel') && !document.getElementById('tbPing'),
      closed: document.getElementById('mobileCommsPanel').hidden };
  });
  check(lay.over.length === 0 && lay.ids.length >= 4 && lay.tr <= lay.h, `Telefonda HUD panelleri üst üste binmiyor (${lay.ids.join(', ')})`);
  check(lay.squadHidden && lay.removed && lay.closed, 'Mobil sağlık listesi, EMİRLER ve İŞARET yok; iletişim bölmesi kapalı');
  await mp.screenshot({ path: join(shots, '22d-mobile-squad.png') });
  await mp.tap('#btnCommsToggle');
  const panel = await mp.evaluate(() => ({
    open: !document.getElementById('mobileCommsPanel').hidden,
    buttons: [...document.querySelectorAll('#mobileCommsPanel button')].map(b => b.id),
  }));
  check(panel.open && panel.buttons.join() === 'tbVoice,btnMobileRadio,btnTalkMode', 'İLETİŞİM yalnız MİKROFON, TELSİZ ve KONUŞ düğmelerini açıyor');
  await mp.screenshot({ path: join(shots, '22e-mobile-comms.png') });
  await mp.tap('#btnMobileRadio');
  const chat = await mp.evaluate(() => ({ open: window.__game.chat.open, panelClosed: document.getElementById('mobileCommsPanel').hidden, focus: document.activeElement.id }));
  check(chat.open && chat.panelClosed && chat.focus === 'chatInput', 'TELSİZ komut panelini açıyor, küçük bölme kapanıyor');
  await mp.tap('.rlClose');
  await mp.tap('#btnCommsToggle');
  await mp.tap('#btnCommsToggle');
  const closed = await mp.evaluate(() => !window.__game.chat.open && document.getElementById('mobileCommsPanel').hidden && document.getElementById('btnCommsToggle').getAttribute('aria-expanded') === 'false');
  check(closed, 'İletişim bölmesi tekrar dokunulduğunda kapanıyor');
  await mctx.close();
}

// ---------------- Telsiz kutusu, yazılı ve sesli komut (Operasyon Güncellemesi F9) ----------------
if (run('radio')) {
console.log('Telsiz kutusu ve yazılı komut');

  const page = await openPage('standalone');
  await page.evaluate(() => window.__game.startMode('mission', 'normal', 3));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    g.cheats.god = true;
    g.cheats.aiOff = true;
    g.player.health.hp = 60;
    window.__ev = [];
    for (const n of ['COMMAND_ISSUED', 'COMMAND_FAILED']) g.events.on(n, (e) => window.__ev.push({ n, id: e.commandId, who: e.addressees, m: e.inputMethod, src: e.sourceText }));
  });
  await waitGame(page, 0.4);
  const log = () => page.evaluate(() => window.__game.chat.lines.map((l) => l.el.textContent));
  // Enter: sohbet satırı açılır, yazı alanı odakta, oyun yavaşlar; "Kaya beni iyileştir" → medike komut + onay
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.chat.open, null, { timeout: 30000 }).catch(() => {});
  const o1 = await page.evaluate(() => ({ open: window.__game.chat.open, focus: document.activeElement?.id, slow: window.__game.settings.chatSlowMo, form: !document.querySelector('#radioLog .rlForm').hidden }));
  check(o1.open && o1.focus === 'chatInput' && o1.form && o1.slow === 0.3, `Enter telsiz satırını açtı (odak ${o1.focus}, yazarken oyun ×${o1.slow})`);
  await page.keyboard.type('Kaya beni iyileştir');
  await page.screenshot({ path: join(shots, '23-chat-open.png') });
  await page.keyboard.press('Enter');
  // Onay, komutanın sözünden 0,8 sn sonra (önünde hazır bekleyen satır varsa onlardan sonra) gelir
  await waitGame(page, 4);
  const h1 = await page.evaluate(() => ({ ev: window.__ev.find((e) => e.n === 'COMMAND_ISSUED' && e.m === 'text'), open: window.__game.chat.open, lines: window.__game.chat.lines.map((l) => l.el.textContent) }));
  const pi = h1.lines.findIndex((l) => l === '[Deneme → Alfa-2] Kaya beni iyileştir');
  const ci = h1.lines.findIndex((l, i) => i > pi && /^\[Alfa-2 .*Kaya\] Anlaşıldı, (geliyorum, dayan!|medik yolda!|seni toparlıyorum, kıpırdama!)$/.test(l));
  check(h1.ev?.id === 'HEAL_PLAYER' && h1.ev.who.join() === 'Alfa-2' && !h1.open, `"Kaya beni iyileştir" → HEAL_PLAYER, Alfa-2 (${JSON.stringify(h1.ev)})`);
  check(pi >= 0 && ci > pi, `Telsiz kutusunda iki satır: komut ve onay (${pi >= 0 ? h1.lines.slice(pi, ci + 1).join(' | ') : h1.lines.slice(-3).join(' | ')})`);
  // Anlaşılmayan cümle: asker sorar, üç öneri çıkar, satır açık kalır; öneriye tıklayınca komut verilir
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.chat.open, null, { timeout: 30000 }).catch(() => {});
  await page.keyboard.type('pizza ısmarlayın');
  await page.keyboard.press('Enter');
  await waitGame(page, 1.5);
  const u1 = await page.evaluate(() => ({ open: window.__game.chat.open, sugg: [...document.querySelectorAll('#radioLog .rlSugg button')].map((b) => b.textContent), shown: !document.querySelector('#radioLog .rlSugg').hidden, lines: window.__game.chat.lines.map((l) => l.el.textContent).slice(-4) }));
  check(u1.open && u1.shown && u1.sugg.join(',') === 'Siper alın,Takip edin,Pozisyonu koruyun' && u1.lines.some((l) => /Anlaşılmadı komutanım/.test(l)), `"pizza ısmarlayın": asker sordu, öneriler (${u1.sugg.join(', ')}), satır açık`);
  await page.screenshot({ path: join(shots, '23b-chat-unknown.png') });
  await page.click('#radioLog .rlSugg button');
  const u2 = await page.evaluate(() => ({ open: window.__game.chat.open, ev: window.__ev.filter((e) => e.n === 'COMMAND_ISSUED').at(-1) }));
  check(!u2.open && u2.ev?.id === 'TAKE_COVER' && u2.ev.m === 'text' && u2.ev.who.length === 3, 'Öneriye tıklamak "Siper alın" komutunu tüm time verdi');
  // Birden fazla muhatap ve nişangâh noktası
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.chat.open, null, { timeout: 30000 }).catch(() => {});
  await page.keyboard.type('Demir ve Yıldız oraya gidin');
  const typed = await page.evaluate(() => ({ v: document.getElementById('chatInput').value, open: window.__game.chat.open, focus: document.activeElement?.id || document.activeElement?.tagName, n: window.__ev.length }));
  await page.keyboard.press('Enter');
  const mv = await page.evaluate(() => window.__ev.filter((e) => e.n === 'COMMAND_ISSUED').at(-1));
  check(mv?.id === 'MOVE_TO' && [...mv.who].sort().join() === 'Alfa-1,Alfa-3', `"Demir ve Yıldız oraya gidin" → MOVE_TO, ${mv?.who?.join(' + ')}${mv?.id === 'MOVE_TO' && mv.who.length === 2 ? '' : ` (yazılan ${JSON.stringify(typed)}, son olaylar ${JSON.stringify(await page.evaluate(() => window.__ev.slice(-3)))})`}`);
  // Esc yalnız satırı kapatır, oyunu duraklatmaz
  await page.keyboard.press('Enter');
  const opened = await page.waitForFunction(() => window.__game.chat.open, null, { timeout: 30000 }).then(() => true).catch(() => false);
  await page.keyboard.press('Escape');
  const esc = await page.evaluate(() => ({ open: window.__game.chat.open, state: window.__game.state }));
  check(opened && !esc.open && esc.state === 'playing', `Esc telsiz satırını kapattı, oyun duraklamadı (açıldı: ${opened}, açık: ${esc.open}, durum: ${esc.state})`);
  // Spam kuralları: aynı tür replik 10 sn'de bir; acil replik (el bombası) beklemeye takılmaz, kuyruğun önüne geçer
  const sp = await page.evaluate(() => {
    const g = window.__game;
    const M = g.allies;
    const [a1, a2, a3] = M.list;
    const Q = g.mission.radioQueue;
    Q.length = 0;
    M.kindAt.clear();
    a1.sayT = a2.sayT = a3.sayT = 0;
    M.sayT = 0;
    a1.say('reload');
    a2.sayT = 0;
    M.sayT = 0;
    a2.say('reload');
    const reloads = Q.length;
    g.mission.radio('YUVA', 'Rutin rapor', 0);
    a3.sayT = 5;
    M.sayT = 5;
    a3.say('incoming');
    return { reloads, first: Q[0]?.text, urgent: Q[0]?.urgent, who: Q[0]?.who };
  });
  check(sp.reloads === 1, 'Aynı tür replik 10 sn içinde tekrarlanmadı');
  check(sp.urgent && /bomba/i.test(sp.first || '') && /Alfa-3/.test(sp.who || ''), `Acil replik kuyruğun önünde ("${sp.first}")`);
  // Kapalı panel geçmişi göstermez (yalnız TELSİZ AÇ ve okunmamış sayısı); açınca tüm geçmiş görünür
  const fd = await page.evaluate(() => {
    const c = window.__game.chat;
    c.closeChat();
    const closed = c.list.hidden ? 0 : c.lines.filter((l) => !l.el.hidden).length;
    c.openChat();
    const opened = c.list.hidden ? 0 : c.lines.filter((l) => !l.el.hidden).length;
    c.closeChat();
    return { closed, opened, n: c.lines.length };
  });
  check(fd.closed === 0 && fd.opened === fd.n && fd.n >= 6, `Kapalı panelde geçmiş gizli (${fd.closed} görünür); açınca ${fd.opened}/${fd.n} satır`);
  // Sesli telsiz (radioVoice.js): her satır konuşanın sesiyle (askere göre perde), oyun sesi kapalıyken de; ayar
  // kapalıyken susar, komutanın kendi sözü okunmaz; konuşan asker vurgulanır. Ortadaki altyazı yalnız karargâh satırında
  const tts = await page.evaluate(() => {
    const g = window.__game;
    const a1 = g.allies.list[0];
    const said = [];
    if (window.speechSynthesis) window.speechSynthesis.speak = (u) => said.push({ t: u.text, l: u.lang, p: u.pitch });
    g.radioVoice.cancel();
    g.settings.muted = true; // oyun sesi kapalı: telsiz yine konuşur
    g.settings.radioVoice = false;
    g.events.emit('radio', `${a1.radioLabel}: Sessiz satır`, 'squad');
    g.settings.radioVoice = true;
    g.events.emit('radio', `Komutan → Alfa Timi: kendi sözüm`, 'player');
    g.events.emit('radio', `${a1.radioLabel}: Sesli satır`, 'squad');
    // Acil satır (el bombası) okunanı keser ve hemen okunur
    g.events.emit('radio', 'Tüfekçi: El bombası!', 'enemy', true);
    g.radioVoice.update(1);
    g.radioVoice.cancel();
    const sub0 = document.getElementById('radio').textContent;
    g.hud.radio('Alfa-1: tim satırı', 'squad');
    const sub1 = document.getElementById('radio').textContent;
    g.hud.radio('YUVA: karargâh satırı', 'YUVA');
    const sub2 = document.getElementById('radio').textContent;
    return { said, has: !!window.speechSynthesis, talk: a1.talkUntil > performance.now() - 2000, sub: sub0 === sub1 && /karargâh/.test(sub2) };
  });
  check(!tts.has || (tts.said.length === 2 && tts.said[0].t === 'Sesli satır' && tts.said[0].l === 'tr-TR' && Math.abs(tts.said[0].p - 0.85) < 1e-3 && tts.said[1].t === 'El bombası!'), `Telsiz sesli: ayar kapalıyken susar, oyun sesi kapalıyken konuşur, komutanın sözü okunmaz, acil satır araya girer (${JSON.stringify(tts.said)})`);
  // Konuşma kipi (K / KONUŞ): açılır, asker konuşurken ve cevap beklenirken dinlemez, kapanır
  const talk = await page.evaluate(() => {
    const g = window.__game;
    const v = g.voice;
    if (!v.supported) return { sup: false };
    g.settings.voiceCommands = true;
    v.setTalk(true);
    const on = v.talk && document.body.classList.contains('talkMode');
    g.radioVoice.say('Alfa-1', 'Deneme', { kind: 'ally' });
    const blocked = !v.canListen();
    g.radioVoice.cancel();
    g.chat.pendingAi = true;
    const waiting = !v.canListen();
    g.chat.pendingAi = false;
    const label = document.querySelector('#btnTalkMode small')?.textContent || '';
    v.setTalk(false);
    return { sup: true, on, blocked, waiting, label, off: !v.talk && !document.body.classList.contains('talkMode') };
  });
  check(!talk.sup || (talk.on && talk.blocked && talk.waiting && talk.off), `Konuşma kipi: açılır, tim konuşurken ve cevap beklenirken dinlemez, kapanır (${JSON.stringify(talk)})`);
  check(tts.talk && tts.sub, 'Konuşan asker vurgulandı; tim satırı ortadaki altyazıya çıkmadı, karargâh satırı çıktı');
  // Sinematik telsiz görüntüsü (commsCam.js): asker satırında askerin kendisi canlı çekilir (ayrıntılı, baş hareketli),
  // karargâh satırında haritanın altındaki stüdyo köşesi; sistem satırı çekilmez; duraklatmada ve ayar kapalıyken yok
  const cine = await page.evaluate(async () => {
    const g = window.__game;
    const frames = (n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    const el = document.getElementById('commsCam');
    const a2 = g.allies.list[1];
    g.settings.commsCam = true;
    g.comms.hide();
    // Görev canlı (başka askerin satırı araya girebilir): satırın değerleri hemen okunur, çekim birkaç kare sonra
    g.events.emit('radio', `${a2.radioLabel}: Sol kanat temiz.`, 'squad');
    const ally = { shot: g.comms.line?.shot, subject: g.comms.subject === a2, talk: g.comms.talking(a2), name: el.querySelector('.ccName').textContent, line: el.querySelector('.ccLine').textContent };
    await frames(8);
    Object.assign(ally, { shown: !el.hidden && g.comms.fade > 0, rt: !!g.comms.rt && g.comms.rect.w > 50 && g.comms.rect.h > 30 });
    g.events.emit('radio', 'YUVA: Hedef binayı temizleyin.', 'system');
    const hq = { shot: g.comms.line?.shot, name: el.querySelector('.ccName').textContent };
    await frames(8);
    hq.studio = !!g.comms.studio && g.comms.studio.root.parent === g.scene && !g.comms.studio.root.visible;
    g.events.emit('radio', 'YUVA: ikinci satır', 'system');
    g.events.emit('radio', 'TELSİZ: sistem satırı', 'system');
    const sys = g.comms.line?.shot;
    // Ayar kapalı: açık görüntü kapanır (applySettings → hide), yeni satır gösterilmez
    g.settings.commsCam = false;
    g.comms.hide();
    g.events.emit('radio', `${a2.radioLabel}: Kapalıyken`, 'squad');
    const off = el.hidden && !g.comms.line;
    g.settings.commsCam = true;
    return { ally, hq, sys, off };
  });
  check(cine.ally.shot === 'ally' && cine.ally.subject && cine.ally.talk && /ALFA-2/.test(cine.ally.name) && cine.ally.line === 'Sol kanat temiz.' && cine.ally.shown && cine.ally.rt, `Sinematik telsiz: konuşan asker canlı çekildi (${cine.ally.name} · ${cine.ally.line})`);
  check(cine.hq.shot === 'hq' && cine.hq.name === 'YUVA' && cine.hq.studio && cine.sys === 'hq' && cine.off, `Sinematik telsiz: karargâh stüdyoda, sistem satırı çekilmez, ayar kapalıyken görüntü yok (${JSON.stringify(cine.hq)})`);
  await page.evaluate(async () => {
    const g = window.__game;
    g.events.emit('radio', `${g.allies.list[0].radioLabel}: Komutanım, sol kanat temiz, ilerliyoruz.`, 'squad');
    await new Promise((res) => { let k = 0; const f = () => (++k >= 8 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  });
  await page.screenshot({ path: join(shots, '23g-comms-cam.png') });
  // Sesli komut: destek yoksa ayar satırı ve düğme görünmez
  const vc = await page.evaluate(() => {
    const g = window.__game;
    const sup = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    g.menus.fillSettings();
    return { sup, row: !document.getElementById('sVoiceCmd').closest('.set').hidden, body: document.body.classList.contains('voicecmd'), on: g.settings.voiceCommands };
  });
  check(vc.row === vc.sup && vc.body === (vc.sup && vc.on), `Sesli komut desteği ${vc.sup ? 'var' : 'yok'}: ayar satırı ${vc.row ? 'görünür' : 'gizli'}, MİKROFON ${vc.body ? 'açık' : 'kapalı'}`);
  // Sesli komut metni yazılıyla aynı ayrıştırıcıdan geçer (tanıma sonucu taklit edilir)
  const vtext = await page.evaluate(() => {
    const g = window.__game;
    g.chat.submit('herkes siper alsın', 'voice');
    return window.__ev.filter((e) => e.n === 'COMMAND_ISSUED').at(-1);
  });
  check(vtext?.id === 'TAKE_COVER' && vtext.m === 'voice' && /🎤/.test(vtext.src), `Sesli komut: "${vtext?.src}" → ${vtext?.id}`);
  // Yapay zekâ yok (Artifact dışı, sunucusuz): soru yerel olarak oyun durumundan cevaplanır, kapalı panelde önizlenir
  const qa0 = await page.evaluate(() => {
    const g = window.__game;
    g.chat.closeChat();
    g.chat.submit('kaç düşman kaldı?');
    return { ai: g.ai.available, alive: g.enemies.alive.length };
  });
  // Cevap telsiz kuyruğunda önceki satırların arkasından gelir (satırlar arası bekleme)
  const want = `Bölgede ${qa0.alive} düşman kaldı`;
  // Telsiz kuyruğu oyun saatiyle ilerler; yazılımsal GPU'da (sinematik telsiz kutusu açıkken daha da) yavaş
  await page.waitForFunction((w) => window.__game.chat.lines.some((l) => l.el.textContent.includes(w)), want, { timeout: 180000, polling: 100 }).catch(() => {});
  const qa = await page.evaluate(() => ({ lines: window.__game.chat.lines.map((l) => l.el.textContent).slice(-4), peek: document.getElementById('commsPeek')?.hidden === false ? document.getElementById('commsPeek').textContent : '' }));
  check(!qa0.ai && qa.lines.some((l) => l.startsWith('[YUVA]') && l.includes(want)) && qa.peek.includes(want), `Yapay zekâsız soru yerel cevaplandı, kapalı panelde önizlendi ("${qa.peek}")`);
  // Artifact yolu: 'sample' (izleyicinin Claude hesabı) taklit edilir. Uzun cümle yapay zekâya gider; cevap konuşanın
  // ağzından telsize, eylem tek plan olarak tim komutuna; talimat ve oyun durumu sorunun içinde
  const ai1 = await page.evaluate(async () => {
    const g = window.__game;
    const calls = [];
    const stub = Object.assign(async () => ({ text: '' }), {
      json: async (input, opts) => {
        calls.push({ first: input[0].content, last: input.at(-1).content, n: input.length, opts: { tier: opts.modelTier, cache: opts.cache } });
        return { speaker: 'Alfa-3', reply: 'Tepeye baskı ateşi açıyorum!', actions: [{ command: 'SUPPRESS', to: ['Alfa-3'], reference: 'aim', clock: 0, distance: 0 }] };
      },
    });
    g.ai.sample = stub;
    g.ai.sampleOff = false;
    const said = [];
    if (window.speechSynthesis) window.speechSynthesis.speak = (u) => said.push(u.text);
    g.radioVoice.cancel();
    g.settings.radioVoice = false;
    const n0 = window.__ev.length;
    g.chat.submit('Yıldız şu tepedeki adamları bir güzel bastırsın ki kafalarını hiç kaldıramasınlar', 'voice');
    for (let i = 0; i < 50 && window.__ev.length === n0; i++) await new Promise((r) => setTimeout(r, 50));
    window.__said = said;
    return { backend: g.ai.backend, calls, ev: window.__ev.slice(n0) };
  });
  await page.waitForFunction(() => window.__game.chat.lines.some((l) => l.el.textContent.endsWith('Tepeye baskı ateşi açıyorum!')), null, { timeout: 180000, polling: 100 }).catch(() => {});
  const ai2 = await page.evaluate(() => ({ lines: window.__game.chat.lines.map((l) => l.el.textContent).slice(-5), said: window.__said, has: !!window.speechSynthesis }));
  const c0 = ai1.calls[0];
  check(ai1.backend === 'artifact' && c0 && /Demir Şafak/.test(c0.first) && /DURUM/.test(c0.last) && /"squad":\[/.test(c0.last) && c0.last.endsWith('kaldıramasınlar') && c0.opts.tier === 'quick' && c0.opts.cache === false, `Artifact yolu: talimat + oyun durumu + soru 'sample'a gitti (${c0 ? `${c0.n} tur, ${c0.opts.tier}` : 'çağrı yok'})`);
  check(ai1.ev.length === 1 && ai1.ev[0].id === 'SUPPRESS' && ai1.ev[0].who.join() === 'Alfa-3' && ai1.ev[0].m === 'voice', `Yapay zekâ eylemi tim komutu oldu (${JSON.stringify(ai1.ev)})`);
  check(ai2.lines.some((l) => /^\[Alfa-3 .*\] Tepeye baskı ateşi açıyorum!$/.test(l)) && ai2.lines.filter((l) => l.includes('kaldıramasınlar')).length === 1, `Cevap Alfa-3'ün ağzından, Komutanın sözü bir kez (${ai2.lines.slice(-3).join(' | ')})`);
  check(!ai2.has || ai2.said.includes('Tepeye baskı ateşi açıyorum!'), 'Sesli soruya cevap seslendirme ayarı kapalıyken de sesli');
  await page.evaluate(() => {
    window.__game.ai.sample = null;
    window.__game.settings.muted = true;
    window.__game.settings.radioVoice = true;
  });
  // PC: kapalı telsiz paneli görünmez; duraklatma ve İLETİŞİM sağ üstte (mini haritanın solunda), duraklat üstte
  const pc = await page.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    const vis = (id) => getComputedStyle(document.getElementById(id)).display !== 'none';
    const hit = (a, b) => a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const p = r('btnCommsPause');
    const t = r('btnCommsToggle');
    return { pause: vis('btnCommsPause'), comms: vis('mobileComms'), log: vis('radioLog'), order: p.bottom <= t.top + 1, map: hit(t, r('minimap')) || hit(p, r('minimap')), right: Math.round(innerWidth - t.right) };
  });
  check(pc.pause && pc.comms && !pc.log && pc.order && !pc.map, `PC: duraklat ve altında İLETİŞİM sağ üstte, eski telsiz düğmesi yok (${JSON.stringify(pc)})`);
  await page.screenshot({ path: join(shots, '23f-pc-comms.png') });
  // Oyunda imleç kilitli (tıklama tuvale gider): kilit bırakılınca düğme tıklanır (gerçekte Enter ile telsiz açıkken)
  await page.evaluate(() => {
    window.__game.input.exitLock();
    window.__game.input.lockFailed = true;
  });
  await page.click('#btnCommsPause');
  const paused = await page.evaluate(() => window.__game.state);
  await page.evaluate(() => window.__game.resume());
  check(paused === 'paused', `PC: duraklat düğmesi oyunu duraklattı (${paused})`);
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();

  // Telefon: telsiz kapalı başlar, mesajlar paneli açmaz; aç/kapat düğmesi ve sınırlı panel
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx);
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
      localStorage.setItem('demirsafak.progress.v1', JSON.stringify({ unlocked: 6, best: {} }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[radio-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await mp.evaluate(() => window.__game.startMode('mission', 'normal', 3));
  await mp.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await mp.evaluate(() => {
    const g = window.__game;
    g.cheats.god = true;
    window.__ev = [];
    g.events.on('COMMAND_ISSUED', (e) => window.__ev.push({ id: e.commandId, who: e.addressees, m: e.inputMethod }));
    for (let i = 0; i < 3; i++) g.events.emit('radio', `YUVA: Deneme satırı ${i + 1}, telsiz kutusu yerleşimi`, 'system');
  });
  await waitGame(mp, 0.6);
  const ml = await mp.evaluate(() => {
    const r = (el) => el.getBoundingClientRect();
    const hit = (a, b) => a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const box = r(document.getElementById('btnCommsToggle'));
    const others = ['objective', 'health', 'ammo', 'squad', 'tracker', 'tbSwap', 'tbCrouch', 'tbItem1', 'tbItem2'].map((id) => document.getElementById(id)).filter((el) => el && !el.hidden && getComputedStyle(el).display !== 'none');
    return { over: others.filter((el) => hit(box, r(el))).map((el) => el.id), box: { l: Math.round(box.left), r: Math.round(box.right), t: Math.round(box.top), b: Math.round(box.bottom) }, chat: getComputedStyle(document.getElementById('mobileComms')).display !== 'none', collapsed: document.getElementById('radioMessages').hidden && !window.__game.chat.open };
  });
  // Sinematik telsiz kutusu telefonda üst ortada: HUD panellerine, düğmelere ve nişangâha binmez
  const mc = await mp.evaluate(() => {
    const r = (el) => el.getBoundingClientRect();
    const hit = (a, b) => a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const el = document.getElementById('commsCam');
    const box = r(el);
    const others = ['objective', 'health', 'ammo', 'tracker', 'minimap', 'btnPause', 'mobileComms', 'tbFire', 'tbAds', 'tbJump', 'tbReload', 'tbGrenade', 'tbSwap'].map((id) => document.getElementById(id)).filter((e) => e && !e.hidden && getComputedStyle(e).display !== 'none');
    return { shown: !el.hidden && window.__game.comms.line?.shot === 'hq', over: others.filter((e) => hit(box, r(e))).map((e) => e.id), bottom: Math.round(box.bottom), mid: innerHeight / 2 };
  });
  check(mc.shown && mc.over.length === 0 && mc.bottom < mc.mid - 10, `Telefonda sinematik telsiz kutusu üst ortada, boşlukta (alt kenar ${mc.bottom} px, ekran ortası ${mc.mid}${mc.over.length ? ` · çakışan: ${mc.over.join(', ')}` : ''})`);
  check(ml.over.length === 0 && ml.box.b <= 390 && ml.chat && ml.collapsed, `Telefonda telsiz kutusu boşlukta (${JSON.stringify(ml.box)}${ml.over.length ? ` · çakışan: ${ml.over.join(', ')}` : ''}), İLETİŞİM düğmesi var, geçmiş kapalı`);
  await mp.screenshot({ path: join(shots, '23c-mobile-radio.png') });
  await mp.tap('#btnCommsToggle');
  await mp.tap('#btnMobileRadio');
  await mp.waitForFunction(() => window.__game.chat.open, null, { timeout: 30000 }).catch(() => {});
  const mo = await mp.evaluate(() => ({ open: window.__game.chat.open, focus: document.activeElement?.id, top: document.querySelector('#radioLog .rlForm').getBoundingClientRect().bottom }));
  check(mo.open && mo.focus === 'chatInput' && mo.top < 390 / 2, `Telsiz paneli ekranın üst yarısında açıldı (alt kenar ${Math.round(mo.top)} px), yazı alanı odakta`);
  await mp.keyboard.type('alfa 3 baskı ateşi aç');
  await mp.screenshot({ path: join(shots, '23d-mobile-chat.png') });
  await mp.keyboard.press('Enter');
  const me = await mp.evaluate(() => ({ ev: window.__ev.at(-1), open: window.__game.chat.open }));
  check(me.ev?.id === 'SUPPRESS' && me.ev.who.join() === 'Alfa-3' && me.ev.m === 'text' && !me.open, `Telefonda yazılı komut: "alfa 3 baskı ateşi aç" → ${me.ev?.id} ${me.ev?.who?.join()}`);
  // Ayrı BIÇAK düğmesi yok; SİLAH onun eski yerinde (sağdan 186, alttan 196 px) ve başka düğmeye binmiyor
  const sw = await mp.evaluate(() => {
    const el = document.getElementById('tbSwap');
    const b = el.getBoundingClientRect();
    const hit = (a, c) => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1;
    const over = [...document.querySelectorAll('#touch .tb')].filter((x) => x !== el && getComputedStyle(x).display !== 'none' && hit(b, x.getBoundingClientRect())).map((x) => x.id);
    return { knife: !!document.getElementById('tbMelee'), right: Math.round(innerWidth - b.right), bottom: Math.round(innerHeight - b.bottom), over };
  });
  check(!sw.knife && Math.abs(sw.right - 186) <= 2 && Math.abs(sw.bottom - 196) <= 2 && !sw.over.length, `BIÇAK düğmesi kaldırıldı, SİLAH onun yerinde (${JSON.stringify(sw)})`);
  // Ayarlar → "Düğmelerde simge": yazılar gizlenir, her düğmede simge (yazı ekran okuyucuya aria-label)
  const ic = await mp.evaluate(() => {
    const g = window.__game;
    g.settings.buttonIcons = true;
    g.applySettings();
    const btns = [...document.querySelectorAll('#touch .tb[data-icon], #mobileComms [data-icon]')];
    const shown = (el) => el && getComputedStyle(el).display !== 'none';
    return {
      n: btns.length,
      icons: btns.filter((b) => shown(b.querySelector(':scope > .ico')) && b.querySelector('.ico svg')).length,
      labels: btns.filter((b) => shown(b.querySelector(':scope > .lbl'))).length,
      fire: document.getElementById('tbFire').getAttribute('aria-label'),
      row: !!document.getElementById('sButtonIcons'),
    };
  });
  await mp.screenshot({ path: join(shots, '23e-mobile-icons.png') });
  await mp.evaluate(() => { window.__game.settings.buttonIcons = false; window.__game.applySettings(); });
  check(ic.row && ic.n >= 12 && ic.icons === ic.n && ic.labels === 0 && ic.fire === 'ATEŞ', `Düğmelerde simge: ${ic.icons}/${ic.n} düğme simgeli, yazı gizli, aria-label "${ic.fire}"`);
  // Telefonda yapay zekâ/yerel cevabı İLETİŞİM düğmesinin altında önizlenir (kapalı panel görünmez)
  await mp.evaluate(() => window.__game.chat.submit('kaç düşman kaldı?'));
  await mp.waitForFunction(() => document.getElementById('commsPeek').hidden === false, null, { timeout: 90000, polling: 100 }).catch(() => {});
  const pk = await mp.evaluate(() => {
    const p = document.getElementById('commsPeek');
    const b = p.getBoundingClientRect();
    return { shown: !p.hidden && getComputedStyle(p).display !== 'none', text: p.textContent, inView: b.bottom <= innerHeight && b.left >= 0 };
  });
  check(pk.shown && pk.inView && /düşman kaldı/.test(pk.text), `Telefonda cevap önizlemesi İLETİŞİM altında ("${pk.text}")`);
  await mctx.close();
}

// ---------------- Denge ve kabul senaryoları (Operasyon Güncellemesi F10, §10 ve §12) ----------------
if (run('balance')) {
console.log('Denge (yere düşme süresi) ve kabul senaryoları');

  const page = await openPage('standalone');
  // Asker zorluğu, Hafif Taktik Yelek; Seviye 4'ün ayar çarpanları ×1 (zorluk tablosunun kendisi ölçülür)
  await page.evaluate(() => window.__game.save.update((d) => {
    if (!d.inventory.armor.includes('armor_light')) d.inventory.armor.push('armor_light');
    d.loadout.armor = 'armor_light';
  }, { now: true }));
  await page.evaluate(() => window.__game.startMode('mission', 'normal', 4));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  // Ölçüm düzeneği: tim yok, el bombası yok; seçilen tüfekçiler oyuncudan 25 m'de, görüş hattında; çizim kapalı,
  // oyun saati doğrudan adımlanır (yazılımsal GPU'da kare beklemek çok yavaş)
  const bal = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const V = P.pos.constructor;
    g.input.lockFailed = true;
    g.allies.clear();
    g.difficulty = { ...g.difficulty, grenades: false };
    const eye = () => P.pos.clone().add(new V(0, 1.6, 0));
    const rifle = g.enemies.list.filter((e) => e.alive && e.type === 'rifleman' && !e.mount);
    const spots = [];
    for (let k = 0; k < 32 && spots.length < 2; k++) {
      const a = (k / 32) * Math.PI * 2;
      const p = P.pos.clone().add(new V(Math.sin(a) * 25, 0, Math.cos(a) * 25));
      if (!g.nav.isWalkable(p.x, p.z) || !g.world.lineOfSight(eye(), p.clone().add(new V(0, 1.3, 0)))) continue;
      if (spots.length && spots[0].distanceTo(p) < 6) continue;
      spots.push(p);
    }
    const rf = g.renderFrame;
    g.renderFrame = () => {};
    const place = (n) => {
      const use = rifle.slice(0, n);
      for (const e of g.enemies.list) {
        if (use.includes(e)) continue;
        e.dummy = true;
        e.pos.set(9000, 0, 9000);
      }
      use.forEach((e, i) => {
        e.dummy = false;
        e.pos.copy(spots[i] || spots[0]);
        e.path = null;
        e.visibleT = 0;
      });
      return use;
    };
    // İlk atış ve oturmuş atış isabeti (25 m): düşmanın atışı doğrudan çağrılır, oyuncuya isabet sayılır
    const e0 = place(1)[0];
    g.updatePlaying(0.02);
    e0.pos.copy(spots[0]);
    const tk = P.takeDamage;
    let hits = 0;
    P.takeDamage = () => hits++;
    const N = 200;
    for (let i = 0; i < N; i++) {
      e0.visibleT = 0;
      e0.foe = P;
      e0.shoot(false);
    }
    const first = hits / N;
    hits = 0;
    for (let i = 0; i < N; i++) {
      e0.visibleT = 5;
      e0.foe = P;
      e0.shoot(false);
    }
    const settled = hits / N;
    P.takeDamage = tk;
    const trial = (n, cap) => {
      place(n);
      P.down = false;
      P.bleed = null;
      P.alive = true;
      P.health.hp = P.health.max;
      P.armor.refill();
      P.ttdStart = -1;
      P.lastDamage = -99;
      g.state = 'playing';
      const before = g.stats.ttd.length;
      let t = 0;
      while (t < cap && !P.down && P.alive) {
        g.updatePlaying(0.05);
        t += 0.05;
      }
      return g.stats.ttd.length > before ? g.stats.ttd.at(-1) : null;
    };
    const one = [trial(1, 20), trial(1, 20)];
    const two = [trial(2, 30), trial(2, 30), trial(2, 30)];
    g.renderFrame = rf;
    // Ölçüm bitti: oyuncu ayağa, düşmanlar uzakta
    P.down = false;
    P.bleed = null;
    P.alive = true;
    P.health.hp = P.health.max;
    g.state = 'playing';
    for (const e of g.enemies.list) e.dummy = true;
    return { spots: spots.length, first, settled, one, two, armor: P.armor.body?.def.id, mult: g.difficulty.damageMult, log: P.dmgLog.length };
  });
  check(bal.spots === 2 && bal.armor === 'armor_light' && bal.mult === BAL_DIFF.normal.damageMult, `Ölçüm düzeneği: Asker (hasar ×${bal.mult}), ${bal.armor}, 25 m'de görüş hattı`);
  check(bal.first < bal.settled, `Düşman ilk atışlarda daha çok ıskalar: ilk atış %${Math.round(bal.first * 100)}, oturmuş %${Math.round(bal.settled * 100)} (25 m)`);
  check(bal.one.every((t) => t === null || t >= 4), `Tek düşmana karşı yere düşme ≥ 4 sn (${bal.one.map((t) => (t === null ? '20 sn\'de düşmedi' : `${t} sn`)).join(', ')})`);
  check(bal.two.every((t) => t === null || t >= 2.5), `İki düşmana karşı yere düşme ≥ 2,5 sn (${bal.two.map((t) => (t === null ? '30 sn\'de düşmedi' : `${t} sn`)).join(', ')})`);
  // Hasar paneli (konsol "dmgpanel"): son 10 sn'deki isabetler ve yere düşme süresi
  await page.evaluate(() => {
    const g = window.__game;
    g.console.run('dmgpanel');
    const P = g.player;
    // Son 10 sn'de bir isabet olsun: kasklı ve kasksız kafa vuruşu (§12/3) günlükte yan yana
    // (saniyelik hasar tavanı ikinci vuruşu kırpmasın: pencere ve can her vuruştan önce sıfırlanır)
    const hit = () => {
      P.dmgWindow = [];
      P.health.hp = P.health.max;
      P.takeDamage(30, P.pos.clone().add(new P.pos.constructor(0, 0, -20)), { zone: 'head', pen: 0.3, source: 'rifleman' });
    };
    g.console.run('armor armor_light helmet_kevlar');
    hit();
    g.console.run('armor armor_light none');
    hit();
    window.__hb = P.dmgLog.slice(-2).map((d) => d.dealt);
    // Bir yere düşme örneği: tam candan art arda isabet (süre ölçümü ilk isabetten başlar)
    P.health.hp = P.health.max;
    P.ttdStart = -1;
    for (let i = 0; i < 12 && !P.down; i++) {
      P.dmgWindow = [];
      P.time += 0.4;
      P.takeDamage(30, null, { zone: 'torso', pen: 1, source: 'rifleman' });
    }
    P.revive('test');
  });
  await waitGame(page, 0.4);
  const dp = await page.evaluate(() => {
    const [helm, bare] = window.__hb;
    return { shown: !document.getElementById('dmgPanel')?.hidden, text: document.getElementById('dmgPanel')?.textContent || '', helm, bare };
  });
  check(dp.shown && /HASAR · son 10 sn/.test(dp.text) && /Tüfekçi/.test(dp.text) && /Yere düşme: son/.test(dp.text), 'Hasar paneli: isabetler, kaynak, mesafe ve yere düşme süresi');
  check(dp.helm < dp.bare, `§12/3 Kasklı/kasksız kafa vuruşu hasar günlüğünde (cana ${dp.helm?.toFixed(1)} / ${dp.bare?.toFixed(1)})`);
  await page.screenshot({ path: join(shots, '24-dmgpanel.png') });
  // Görev sonu: yere düşme süreleri kayda yazılır
  const tt = await page.evaluate(() => {
    const g = window.__game;
    g.console.run('dmgpanel');
    g.onMissionComplete();
    g.menus.stopCountdown();
    return { avg: g.save.data.stats.ttdAvg, n: (g.save.data.stats.ttdSamples || []).length };
  });
  check(tt.avg > 0 && tt.n >= 1, `Görev sonunda ortalama yere düşme süresi kayda yazıldı (${tt.avg} sn, ${tt.n} örnek)`);
  await page.close();

  // Kabul senaryoları §12/4–7 ve 11: tim ve yere düşme
  const pg = await openPage('standalone');
  await pg.evaluate(() => window.__game.startMode('mission', 'normal', 3));
  await pg.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await pg.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    g.cheats.aiOff = true;
  });
  await waitGame(pg, 0.3);
  // §12/11 Performans: 3 asker + 10 uyanık düşman + efektlerle oyun mantığı karesi (çizim hariç, yazılımsal GPU'da
  // çizim ölçülemez): ortalama ms
  const perf = await pg.evaluate(() => {
    const g = window.__game;
    g.cheats.aiOff = false;
    g.cheats.god = true;
    const P = g.player;
    const V = P.pos.constructor;
    const live = g.enemies.list.filter((e) => e.alive && !e.mount).slice(0, 10);
    live.forEach((e, i) => {
      const p = g.nav.randomPointNear(P.pos.clone().add(new V(Math.sin(i) * 30, 0, Math.cos(i) * 30)), 6);
      if (p) e.pos.copy(p);
      e.awareness = 1;
    });
    for (let i = 0; i < 6; i++) g.effects.impact(P.pos.clone().add(new V(i, 1, -5)), new V(0, 1, 0), 'dust', 1);
    const rf = g.renderFrame;
    g.renderFrame = () => {};
    for (let i = 0; i < 20; i++) g.updatePlaying(1 / 60);
    const t0 = performance.now();
    const n = 120;
    for (let i = 0; i < n; i++) g.updatePlaying(1 / 60);
    const ms = (performance.now() - t0) / n;
    g.renderFrame = rf;
    g.cheats.god = false;
    g.cheats.aiOff = true;
    // Sonraki senaryolarda tehdit sayılmasınlar
    for (const e of live) {
      e.dummy = true;
      e.pos.set(9000, 0, 9000);
    }
    return { ms, allies: g.allies.list.length, enemies: live.length, awake: live.filter((e) => e.alive).length };
  });
  check(perf.allies === 3 && perf.enemies === 10 && perf.ms < 8, `§12/11 Performans: 3 asker + 10 düşman, oyun mantığı ${perf.ms.toFixed(2)} ms/kare (çizim hariç; 60 FPS bütçesi 16,7 ms)`);
  // §12/4 Açıkta, 3 düşmanın görüş hattında yere düşme: askerler "ulaşamıyorum" der ve bastırır; tehdit
  // azalınca medik gelip kaldırır
  const s4 = await pg.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const V = P.pos.constructor;
    g.mission.radioQueue.length = 0;
    const head = P.pos.clone().add(new V(0, 1.6, 0));
    const foes = [];
    for (const e of g.enemies.list) {
      if (foes.length >= 3) break;
      if (!e.alive || e.mount) continue;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2 + foes.length;
        const p = P.pos.clone().add(new V(Math.sin(a) * 14, 0, Math.cos(a) * 14));
        if (!g.nav.isWalkable(p.x, p.z) || !g.world.lineOfSight(p.clone().add(new V(0, 1.6, 0)), head)) continue;
        e.pos.copy(p);
        e.dummy = false;
        foes.push(e);
        break;
      }
    }
    const [a1, med, a3] = g.allies.list;
    med.pos.copy(g.nav.randomPointNear(P.pos.clone().add(new V(0, 0, 15)), 2) || P.pos);
    a1.pos.copy(g.nav.randomPointNear(P.pos.clone().add(new V(15, 0, 0)), 2) || P.pos);
    a3.pos.copy(g.nav.randomPointNear(P.pos.clone().add(new V(-15, 0, 0)), 2) || P.pos);
    P.health.hp = 5;
    P.dmgWindow = [];
    P.protectUntil = 0;
    P.takeDamage(40, null, { zone: 'torso', pen: 1 });
    g.allies.rescueT = 0;
    g.allies.cannotSayT = 0;
    g.allies.update(0.05);
    const decision = g.allies.rescue.decision;
    const suppressing = g.allies.list.filter((a) => a.suppress && a !== g.allies.rescue.reviver).length;
    const said = [...g.chat.lines.map((l) => l.el.textContent), ...g.mission.radioQueue.map((r) => r.text)].join(' | ');
    // Tehdit kalkar: düşmanlar etkisiz
    for (const e of foes) e.takeDamage(9999, { zone: 'torso', source: 'cheat', dir: new V(0, 0, 1) });
    g.allies.rescueT = 0;
    g.allies.update(0.05);
    const reviver = g.allies.rescue.reviver;
    let up = false;
    for (let i = 0; i < 300 && P.down; i++) g.allies.update(0.05);
    up = !P.down;
    return { threats: foes.length, down: true, decision, suppressing, said, reviver: reviver?.callsign, role: reviver?.role, up };
  });
  check(s4.threats === 3 && s4.decision !== 'direct' && s4.suppressing >= 2 && /ulaşamıyorum|temizlememiz|sıcak/.test(s4.said), `§12/4 Üç düşmanın görüşünde: karar "${s4.decision}", ${s4.suppressing} asker bastırıyor, telsiz: "${(s4.said.match(/[^|]*(ulaşamıyorum|temizlememiz|sıcak)[^|]*/) || [''])[0].trim()}"`);
  check(s4.reviver === 'Alfa-2' && s4.up, `Tehdit kalkınca medik (${s4.reviver}) gelip kaldırdı`);
  // §12/5 Canlandırıcıya 30 hasar: işlem kesilir, kan kaybı sayacı sıfırlanmaz, kaldığı yerden sürer
  const s5 = await pg.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const V = P.pos.constructor;
    P.health.hp = 5;
    P.dmgWindow = [];
    P.protectUntil = 0;
    P.takeDamage(40, null, { zone: 'torso', pen: 1 });
    P.bleed.tick(1.5); // asker gelene kadar sayaç işlemiş olsun
    const [a1, med, a3] = g.allies.list;
    med.pos.copy(P.pos).add(new V(0.9, 0, 0));
    // Öbür askerler uzakta: canlandırmayı medik üstlensin (önceki senaryodan yanında kalan asker araya girmesin)
    a1.pos.copy(g.nav.randomPointNear(P.pos.clone().add(new V(15, 0, 0)), 2) || P.pos);
    a3.pos.copy(g.nav.randomPointNear(P.pos.clone().add(new V(-15, 0, 0)), 2) || P.pos);
    g.allies.rescueT = 0;
    // Medik yanına çömelip canlandırmaya başlasın (yarıda kesilecek)
    for (let i = 0; i < 40 && !(P.reviver === med && med.rescueT > 0.4); i++) g.allies.update(0.05);
    const reviving = P.reviver === med && med.rescueT > 0;
    const left = P.bleed.left;
    med.takeDamage(30, null, { zone: 'leg' });
    const cut = med.rescueT === 0 && P.reviver !== med;
    const kept = Math.abs(P.bleed.left - left) < 1e-9 && left < P.bleed.total;
    // Sayaç işlemeye devam eder (canlandıran yokken)
    P.bleed.tick(0.5, !!P.reviver);
    const resumed = P.bleed.left < left;
    // Yeniden canlandırma bitsin
    for (let i = 0; i < 300 && P.down; i++) g.allies.update(0.05);
    return { reviving, cut, kept, resumed, up: !P.down, left: +left.toFixed(2) };
  });
  check(s5.reviving && s5.cut && s5.kept && s5.resumed && s5.up, `§12/5 Canlandırıcıya 30 hasar: işlem kesildi, sayaç ${s5.left} sn'den sürdü, sonra yine kaldırıldı${s5.reviving && s5.cut && s5.kept && s5.resumed && s5.up ? '' : ` ${JSON.stringify(s5)}`}`);
  // §12/6 Aynı görevde 3. düşüş: sayaç 12 sn
  const s6 = await pg.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const downs = g.stats.downs;
    P.health.hp = 5;
    P.dmgWindow = [];
    P.protectUntil = 0;
    P.takeDamage(40, null, { zone: 'torso', pen: 1 });
    const total = P.bleed.total;
    P.revive('test');
    return { n: g.stats.downs, total, before: downs };
  });
  check(s6.n === 3 && s6.total === 12, `§12/6 ${s6.n}. düşüşte kan kaybı ${s6.total} sn`);
  // §12/7 Tüm tim yerdeyken oyuncu düşer: sayaç dolunca ölüm ve son kontrol noktasından devam
  const s7 = await pg.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    for (const a of g.allies.list) a.takeDamage(9999, null, { zone: 'torso' });
    const allDown = g.allies.list.every((a) => a.down);
    P.health.hp = 5;
    P.dmgWindow = [];
    P.protectUntil = 0;
    P.takeDamage(40, null, { zone: 'torso', pen: 1 });
    g.allies.rescueT = 0;
    g.allies.update(0.05);
    const nobody = !g.allies.rescue.reviver;
    P.bleed.left = 0.05;
    const fake = { pressed: () => false, isDown: () => false, released: () => false, consumeLook: () => ({ dx: 0, dy: 0 }), move: () => ({ x: 0, y: 0 }), touch: { active: false, sprint: false } };
    for (let i = 0; i < 5 && P.alive; i++) P.update(0.05, fake);
    return { allDown, nobody, dead: !P.alive, state: g.state, cp: g.mission.checkpoint?.idx };
  });
  await pg.waitForFunction(() => window.__game.state === 'dead', null, { timeout: 120000 }).catch(() => {});
  const s7b = await pg.evaluate(() => {
    const g = window.__game;
    const shown = !document.getElementById('deathScreen').hidden;
    g.respawn();
    return { shown, alive: g.player.alive, down: g.player.down, state: g.state, allies: g.allies.list.filter((a) => !a.down).length };
  });
  check(s7.allDown && s7.nobody && s7.dead && s7b.shown && s7b.alive && !s7b.down && s7b.state === 'playing', `§12/7 Tüm tim yerdeyken sayaç doldu: ölüm ekranı, kontrol noktası ${s7.cp}'dan devam (ayakta ${s7b.allies} asker)`);
  const lastErr = await pg.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await pg.close();
}

if (run('interact')) {
console.log('Etkileşimler');

  const page = await openPage('standalone');
  await page.click('#btnPlay');
  await page.click('#diffList .diff:nth-child(2)');
  await page.click('#levelList .lvl:nth-child(2)'); // Kızılkum: uçaksavarlar
  await page.click('#btnBriefNext');
  await page.dblclick('#loadoutRoot .loCard[data-id="mar556"]');
  await page.click('#loadoutRoot .loSlot[data-slot="secondary"]');
  await page.dblclick('#loadoutRoot .loCard[data-id="d50"]');
  await page.click('#btnDeploy');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
  check((await page.evaluate(() => window.__game.weapons.slots.join(','))) === 'mar556,d50,knife', 'Seçilen teçhizatla başladı (MAR-556 + D-50 + bıçak)');
  const tp = (x, z, yaw) =>
    page.evaluate(([x, z, yaw]) => {
      const g = window.__game;
      g.player.reset(new g.player.pos.constructor(x, 0, z), yaw);
    }, [x, z, yaw]);
  const quiet = () =>
    page.evaluate(() => {
      const g = window.__game;
      g.cheats.god = true;
      g.cheats.aiOff = true;
      g.input.lockFailed = true;
    });
  await quiet();
  const hold = async (sec) => {
    await page.keyboard.down('KeyF');
    await waitGame(page, sec);
    await page.keyboard.up('KeyF');
  };
  await tp(-10, 61.3, Math.PI);
  await waitGame(page, 0.3);
  await page.keyboard.press('KeyF');
  await waitGame(page, 0.3);
  check(await page.evaluate(() => !!window.__game.weapons.owned.shotgun), 'Pompalı yerden alındı');
  const swap = await page.evaluate(() => {
    const g = window.__game;
    return { slots: g.weapons.slots.join(','), dropped: g.mission.pickups3.some((p) => p.id === 'mar556' && !p.taken) };
  });
  check(swap.slots === 'shotgun,d50,knife' && swap.dropped, `Pompalı ana silahın yerine geçti, MAR-556 yere düştü (${swap.slots})`);
  // M82'yi evdeki masadan al
  await tp(-16.5, 39.1, Math.PI);
  await waitGame(page, 0.3);
  await page.keyboard.press('KeyF');
  await waitGame(page, 0.3);
  check((await page.evaluate(() => window.__game.weapons.slots[0])) === 'sniper', 'MR-82 masadan alındı');
  for (const [x, z, id] of [[-41, 25.2, 'aa1'], [40.5, 15.2, 'aa2']]) {
    await tp(x, z, 0);
    await waitGame(page, 0.3);
    await hold(2.5);
    const planted = await page.evaluate((i) => window.__game.mission.aa.find((a) => a.id === i).planted, id);
    check(planted, `${id}: C4 yerleştirildi`);
    await tp(x, z + 25, 0);
    // Fitilin son yarım saniyesi gerçek döngüde işlesin (yazılımsal GPU'da 5 sn'lik fitil kare beklemekle dakikalar sürer)
    const fuse = await page.evaluate((i) => {
      const gun = window.__game.mission.aa.find((a) => a.id === i);
      const before = gun.fuse;
      gun.fuse = Math.min(gun.fuse, 0.5);
      return before;
    }, id);
    check(fuse > 0, `${id}: fitil sayıyor (${fuse.toFixed(1)} sn kaldı)`);
    await waitGame(page, 1.0);
    check(await page.evaluate((i) => window.__game.mission.aa.find((a) => a.id === i).destroyed, id), `${id}: patladı`);
  }
  await page.evaluate(() => {
    const w = window.__game.weapons.current;
    w.reserve = 0;
  });
  await tp(8.6, 62.9, Math.PI);
  await waitGame(page, 0.3);
  await page.keyboard.press('KeyF');
  await waitGame(page, 0.2);
  check(await page.evaluate(() => { const w = window.__game.weapons.current; return w.reserve === w.data.reserveMax; }), 'İkmal sandığı cephaneyi doldurdu');
  await page.screenshot({ path: join(shots, '13-interact.png') });
  await page.waitForFunction(() => window.__game.mission.current?.id === 'extract', null, { timeout: 60000 }).catch(() => {});
  check(await page.evaluate(() => window.__game.mission.current?.id === 'extract' && !!window.__game.mission.heli), 'İki top da patlayınca tahliye hedefi başladı, helikopter yolda');
  // İstihbarat: Yıkık Şehir'deki belediye binası
  await page.evaluate(() => window.__game.startMode('mission', 'normal', 4));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await quiet();
  await page.evaluate(() => window.__game.debugSkipTo(2));
  check((await page.evaluate(() => window.__game.mission.current.id)) === 'intel', 'Yıkık Şehir: hedef istihbarat');
  const lap = await page.evaluate(() => { const p = window.__game.mission.data.laptop.pos; return [p.x, p.z]; });
  await tp(lap[0], lap[1] + 1.2, 0);
  await waitGame(page, 0.3);
  await hold(3);
  check((await page.evaluate(() => window.__game.mission.current.id)) === 'lz', 'İstihbarat alındı, iniş bölgesi hedefi');
  check((await page.evaluate(() => window.__game.enemies.list.filter((e) => e.group === 'reinf').length)) === 5, 'Takviye birlikler geldi');
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();
}

// ---------------- Haritalar, ağır makineli mevziler, manga kademeleri ----------------
if (run('maps')) {
console.log('Haritalar, mevziler ve manga kademeleri');

  const page = await openPage('standalone');
  const start = async (id) => {
    await page.evaluate((k) => window.__game.startMode('mission', 'normal', k), id);
    await page.waitForFunction(() => window.__game.state === 'playing' || window.__game.state === 'error', null, { timeout: 90000 });
    await page.evaluate(() => (window.__game.input.lockFailed = true));
  };
  const expect = {
    1: ['kizilkum', 0, 'Er'], 2: ['kizilkum', 0, 'Onbaşı'], 3: ['harbor', 2, 'Çavuş'], 4: ['ruins', 3, 'Çavuş'], 5: ['pass', 4, 'Uzman Çavuş'], 6: ['refinery', 5, 'Komando'],
    7: ['forest', 3, 'Komando'], 8: ['factory', 3, 'Komando'], 9: ['coast', 4, 'Komando'], 10: ['core', 5, 'Komando'],
    // Yeni bölümler: üç yeni harita ve eski haritaların gece/fırtına/yangın çeşitlemeleri (seviyenin env alanı)
    12: ['airbase', 4, 'Komando'], 13: ['dam', 3, 'Komando'], 14: ['railyard', 3, 'Komando'], 15: ['kizilkum', 1, 'Komando'],
    16: ['harbor', 2, 'Komando'], 17: ['pass', 3, 'Komando'], 18: ['forest', 2, 'Komando'], 19: ['coast', 4, 'Komando'],
  };
  // Ağaçlı ve konteynerli haritalar (hazır model denetimi)
  const treeMaps = ['kizilkum', 'pass', 'forest', 'coast', 'dam'];
  const contMaps = ['kizilkum', 'harbor', 'ruins', 'refinery', 'factory', 'core', 'airbase', 'dam', 'railyard'];
  // Gece ortamları karanlık ama okunur (siyah piksel sınırı daha geniş)
  const nightEnvs = ['refinery', 'factory', 'railyard', 'kizilkumNight', 'harborStorm', 'passNight', 'coastNight'];
  // Rafineri en sona: ardından gelen algı ve maliyet ölçümleri en kalabalık gece haritasında yapılır
  for (const id of [1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 6]) {
    await start(id);
    const r = await page.evaluate(() => {
      const g = window.__game;
      const D = g.mission.data;
      const issues = [];
      const walk = (p) => g.nav.isWalkable(p.x, p.z);
      const reach = (a, b, label) => {
        const p = g.nav.findPath(a, b, 400000);
        const end = p && p.length ? p[p.length - 1] : null;
        if (!end || Math.hypot(end.x - b.x, end.z - b.z) > 3) issues.push(label);
      };
      for (const e of g.enemies.list) if (!e.spec.elevated && !e.mount && !walk(e.pos)) issues.push(`düşman ${e.id}`);
      const s = D.playerStart.pos;
      D.checkpoints.forEach((c, i) => reach(s, c.pos, `cp${i}`));
      for (const a of D.aaGuns || []) reach(s, a.pos.clone().add({ x: 0, y: 0, z: 2.2 }), a.id);
      if (D.laptop) reach(s, D.laptop.pos.clone().setY(0).add({ x: 0, y: 0, z: 1.2 }), 'istihbarat');
      reach(s, D.lz, 'iniş');
      for (const [k, x] of Object.entries(D.extract || {})) reach(s, x.pos, `tahliye-${k}`);
      for (const t of g.mission.tanks) {
        // Tank gövdesinin çevresi yürünebilir olmalı (C4 için yanına varılır)
        const side = new g.player.pos.constructor(t.box.maxx + 1.2, 0, t.pos.z);
        if (!walk(side)) reach(s, side, `${t.id}-yanı`);
      }
      return {
        tanks: g.mission.tanks.length,
        state: g.state, map: g.level.map, env: g.level.env || g.level.map, gunners: g.enemies.list.filter((e) => e.type === 'gunner' && e.mount).length,
        rank: g.allies.list[0]?.S.rank, tag: g.allies.list[0]?.rankName, issues, fog: g.scene.fog.color.getHexString(),
        // Tarayıcıda kurulan haritanın çarpıştırıcı özeti (sunucunun yükleyeceği dosyayla aynı olmalı)
        colHash: g.world.toJSON(g.level.map, g.world.mapColliders).hash,
        // Ağaçlar hazır modelle: harita ağacı sayısı kadar örnekli gövde ve yaprak (InstancedMesh)
        trees: g.world.trees.length,
        // Hücrelere bölünmüş örnek ağları: gövde ve yaprak örneklerinin toplamı ağaç sayısı kadar
        treeInst: (() => {
          const sum = { trunk: 0, leaf: 0, cells: 0, lod: 0 };
          g.scene.traverse((o) => {
            if (!o.isInstancedMesh || o.userData.prop !== 'tree') return;
            if (o.userData.foliage) {
              sum.leaf += o.count;
              sum.cells++;
              sum.alpha = o.material.alphaTest > 0;
            } else if (o.userData.lod) sum.lod += o.count;
            else sum.trunk += o.count;
          });
          // Uzak hücre sade gövdeyle, yakın hücre tam gövdeyle çizilir (ikisi aynı anda görünmez)
          sum.exclusive = (g.world.treeCells || []).every((c) => c.lo.every((m, i) => m.visible !== c.hi[i].visible));
          return sum;
        })(),
        // Gölgede kalan yüzler simsiyah olmasın: dört yönde dünya görüntüsünün alt %70'inde neredeyse siyah piksel oranı.
        // Askerler ölçülmez (dar botta kameranın dibindeki tim askeri ekranı kaplayıp sonucu oynatıyordu)
        dark: (() => {
          const soldiers = [...g.allies.list, ...g.enemies.list].map((a) => a.model.root).filter((r) => r.visible);
          for (const r of soldiers) r.visible = false;
          const gl = g.renderer.getContext();
          const w = gl.drawingBufferWidth;
          const h = gl.drawingBufferHeight;
          const px = new Uint8Array(w * h * 4);
          const yaw0 = g.player.yaw;
          const out = [];
          for (let k = 0; k < 4; k++) {
            g.player.yaw = yaw0 + (k * Math.PI) / 2;
            g.player.applyCamera(g.camera, 0);
            g.camera.updateMatrixWorld();
            g.followSun(g.player.pos);
            g.drawWorld(g.camera);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
            let d = 0;
            let n = 0;
            for (let y = 0; y < Math.floor(h * 0.7); y += 3)
              for (let x = 0; x < w; x += 3) {
                const i = (y * w + x) * 4;
                n++;
                if (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] < 28) d++;
              }
            out.push(Math.round((d / n) * 100));
          }
          g.player.yaw = yaw0;
          g.player.applyCamera(g.camera, 0);
          for (const r of soldiers) r.visible = true;
          return out;
        })(),
        // Tim askerinin elindeki silah birinci şahıs modelinin sade kopyası (lod.js)
        allyGun: (() => {
          // Alfa-1'in AK-74M'si: görünüm modelinde de ana silah (tam modeli yüklü)
          const a = g.allies.list.find((x) => x.model.gunAsset === 'ak74');
          if (!a) return null;
          const tris = (root) => {
            let n = 0;
            root.traverse((o) => o.isMesh && (n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3));
            return n;
          };
          const full = g.viewmodel.models[a.model.gunAsset];
          return { id: a.model.gunAsset, tris: tris(a.model.gun), full: full?.glb ? tris(full.root) : 0 };
        })(),
        // Konteynerler hazır modelle: renk başına bir InstancedMesh, örneklerin toplamı haritadaki konteyner sayısı
        containers: g.world.containers.length,
        contInst: (() => {
          let n = 0;
          const colors = new Set();
          g.scene.traverse((o) => {
            if (o.isInstancedMesh && o.userData.prop === 'container') {
              n += o.count;
              colors.add(o.material.name);
            }
          });
          return [n, colors.size];
        })(),
      };
    });
    const [map, hmg, rank] = expect[id];
    const colFile = JSON.parse(readFileSync(join(root, `shared/maps/${map}.collision.json`), 'utf8'));
    check(r.colHash === colFile.hash, `Seviye ${id}: tarayıcıdaki çarpışma dünyası shared/maps/${map}.collision.json ile aynı (${r.colHash})`);
    check(r.state === 'playing' && r.map === map, `Seviye ${id}: ${map} haritası açıldı`);
    check(r.gunners === hmg, `Seviye ${id}: ${hmg} ağır makineli mevzi (${r.gunners})`);
    check(r.rank === rank, `Seviye ${id}: manga kademesi ${rank} (etiket "${r.tag}")`);
    // Fabrika ve kıyıda düşman tanklarına ek olarak haritada boş bırakılmış birer tank (ele geçirilir)
    const tanks = { 4: 1, 5: 2, 6: 2, 8: 2, 9: 3, 12: 1, 14: 1, 17: 1, 19: 3 }[id] || 0;
    check(r.tanks === tanks, `Seviye ${id}: ${tanks} tank (${r.tanks})`);
    check(r.issues.length === 0, `Seviye ${id}: başlangıçtan tüm hedeflere yol var, düşmanlar yürünebilir yerde${r.issues.length ? ` (${r.issues.join(', ')})` : ''}`);
    if (treeMaps.includes(map)) check(r.trees > 0 && r.treeInst.trunk === r.trees && r.treeInst.leaf === r.trees && r.treeInst.alpha, `Seviye ${id}: ${r.trees} ağaç hazır çam modeliyle (gövde + saydam yaprak, ${r.treeInst.cells} hücre: bakılmayan hücre çizilmez)`);
    if (treeMaps.includes(map)) check(r.treeInst.lod === r.trees && r.treeInst.exclusive, `Seviye ${id}: uzak ağaç hücreleri sade gövdeyle (${r.treeInst.lod} örnek; tam ve sade gövde aynı anda çizilmez)`);
    // Gece haritaları karanlık ama okunur; gündüz haritasında gölgedeki zemin/bina simsiyah değil
    const darkMax = nightEnvs.includes(r.env) ? 70 : 55;
    check(Math.max(...r.dark) <= darkMax, `Seviye ${id}: gölgedeki yüzler simsiyah değil (dört yönde siyah piksel %${r.dark.join('/%')}, sınır %${darkMax})`);
    if (id === 1 && r.allyGun) check(r.allyGun.full > 0 && r.allyGun.tris < r.allyGun.full * 0.45, `Tim askerinin silahı sade kopya (${r.allyGun.id}: ${r.allyGun.full} → ${r.allyGun.tris} üçgen)`);
    if (contMaps.includes(map)) check(r.containers > 0 && r.contInst[0] === r.containers && r.contInst[1] <= 5, `Seviye ${id}: ${r.containers} konteyner hazır modelle (${r.contInst[1]} renk, renk ve hücre başına bir çizim çağrısı)`);
    if (id >= 3) {
      await waitGame(page, 1.0);
      await page.screenshot({ path: join(shots, `14-map-${r.env}.png`) });
    }
  }
  // Gece haritası daha az görür (algı çarpanı)
  const seeing = await page.evaluate(() => window.__game.difficulty.perception);
  check(seeing < 1, `Gece rafinerisinde düşman algısı kısık (${seeing.toFixed(2)})`);
  // Düşman güncellemesinin maliyeti (en kalabalık harita: 34 düşman, 5 mevzi)
  const cost = await page.evaluate(() => {
    const g = window.__game;
    const t = [];
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now();
      g.enemies.update(1 / 60);
      t.push(performance.now() - t0);
    }
    t.sort((a, b) => a - b);
    return t[20];
  });
  console.log(`    düşman güncellemesi (medyan): ${cost.toFixed(2)} ms`);
  check(cost < 6, `Düşman güncellemesi makul (${cost.toFixed(2)} ms)`);

  // --- Yalnız bakılan yer (Belediye): binanın içindeki muhafızlar meydandan çizilmez, içeri girince görünür ---
  await start(11);
  const occAt = (x, z, yaw) =>
    page.evaluate(
      ([x, z, yaw]) => {
        const g = window.__game;
        g.cheats.aiOff = true;
        g.cheats.god = true;
        g.player.teleport({ x, y: 0.03, z }, yaw);
        return new Promise((res) => {
          const t0 = g.time;
          const iv = setInterval(() => {
            if (g.time - t0 < 0.7) return;
            clearInterval(iv);
            const cam = g.camera.position;
            const alive = g.enemies.list.filter((e) => e.alive);
            const hidden = alive.filter((e) => e.occluded);
            // Gizlenen her askerin başı ve göğsü gerçekten duvar arkasında (görünen gizlenmez)
            const wrong = hidden.filter((e) => g.world.lineOfSight(cam, e.eyePos()) || g.world.lineOfSight(cam, e.chestPos())).length;
            res({ alive: alive.length, inView: alive.filter((e) => g.inView(e.pos)).length, hidden: hidden.length, drawn: alive.filter((e) => e.model.root.visible).length, wrong });
          }, 50);
        });
      },
      [x, z, yaw]
    );
  const plaza = await occAt(0, 10, 0);
  check(plaza.hidden >= 10 && plaza.wrong === 0 && plaza.drawn === plaza.alive - plaza.hidden, `Belediye meydanından binadaki muhafızlar çizilmiyor (${plaza.inView} görüş konisinde, ${plaza.hidden} duvar arkasında gizli, yanlış gizlenen ${plaza.wrong})`);
  const hall = await occAt(0, -14, 0);
  check(hall.wrong === 0 && hall.hidden < plaza.hidden, `Binaya girince aynı kattakiler görünür (${hall.hidden} gizli, yanlış gizlenen ${hall.wrong})`);
  // İç mekân göz uyumu (indoor.js): binada 0,7 sn sonra pozlama ve gök ışığı artmış; aynı bakışta görüntü parlak
  const indoor = await page.evaluate(() => {
    const g = window.__game;
    const r = g.renderer;
    const gl = r.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const px = new Uint8Array(w * h * 4);
    const lum = () => {
      g.drawWorld(g.camera);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let s = 0;
      let n = 0;
      for (let i = 0; i < px.length; i += 4 * 7) {
        s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        n++;
      }
      return s / n;
    };
    const k = g.indoor.k;
    const exposure = r.toneMappingExposure / g.env.exposure;
    const hemi = g.hemi.intensity / g.env.hemi[2];
    const kept = g.indoor.k;
    g.indoor.k = 0;
    g.indoor.apply();
    const dim = lum();
    g.indoor.k = 1;
    g.indoor.apply();
    const lit = lum();
    g.indoor.k = kept;
    g.indoor.apply();
    return { k, exposure, hemi, dim, lit };
  });
  check(indoor.k > 0.6 && indoor.exposure > 1.3 && indoor.hemi > 1.2 && indoor.lit > indoor.dim * 1.4, `Belediye binasında göz uyumu: pozlama ×${indoor.exposure.toFixed(2)}, gök ışığı ×${indoor.hemi.toFixed(2)}, ortalama parlaklık ${Math.round(indoor.dim)} → ${Math.round(indoor.lit)}`);
  const outdoor = await occAt(0, 10, 0);
  const outK = await page.evaluate(() => window.__game.indoor.k);
  check(outK < 0.3 && outdoor.alive > 0, `Dışarı çıkınca göz uyumu söner (k ${outK.toFixed(2)})`);
  await page.evaluate(() => {
    window.__game.cheats.aiOff = false;
    window.__game.cheats.god = false;
  });

  // --- Savaş robotu (Kara Orman): model, hasar kuralları, ölüm ---
  await start(7);
  const robotRes = await page.evaluate(() => {
    const g = window.__game;
    g.cheats.god = true;
    const robots = g.enemies.list.filter((e) => e.robot);
    const r = robots[0];
    if (!r) return { robots: 0 };
    const hit = (weapon) => {
      const hp = r.health.hp;
      r.takeDamage(40, { source: 'player', weapon, zone: 'torso' });
      return hp - r.health.hp;
    };
    const bullet = hit('ak74');
    const blast = hit('rpg');
    const knife = hit('knife');
    let err = null;
    try {
      r.takeDamage(100000, { source: 'player', weapon: 'rpg', zone: 'torso' });
      for (let i = 0; i < 90; i++) g.enemies.update(1 / 60);
    } catch (e) {
      err = e.message;
    }
    return { robots: robots.length, rigid: !!r.model.j?.torso, boxes: r.model.meshes.length, bullet, blast, knife, dead: !r.alive, err };
  });
  check(robotRes.robots > 0 && robotRes.rigid && robotRes.boxes >= 6, `Kara Orman: ${robotRes.robots} savaş robotu hazır modelle (${robotRes.boxes} vuruş kutusu)`);
  check(robotRes.bullet < 40 && robotRes.blast > 40 && robotRes.knife < robotRes.bullet, `Robot zırhı: tüfek mermisi ${robotRes.bullet?.toFixed(1)}, roket ${robotRes.blast?.toFixed(1)}, bıçak ${robotRes.knife?.toFixed(1)} (40 ham hasardan)`);
  check(robotRes.dead && !robotRes.err, `Robot patlayıp çöker, enkaz güncellemesi hatasız${robotRes.err ? ` (${robotRes.err})` : ''}`);

  // --- Ele geçirilen tank (Çelik Fabrika): bin, sür, dön, ateş et, in ---
  await start(8);
  const tankRes = await page.evaluate(() => {
    const g = window.__game;
    g.cheats.god = true;
    const t = g.mission.tanks.find((v) => v.side === 'neutral' && v.canEnter());
    if (!t) return { free: false };
    g.vehicles.enter(t);
    const p0 = t.pos.clone();
    const yaw0 = t.yaw;
    const fake = { down: new Set(['forward']), isDown(a) { return this.down.has(a); }, pressed: () => false, released: () => false, move() { return { x: this.down.has('right') ? 1 : this.down.has('left') ? -1 : 0, y: this.down.has('forward') ? 1 : 0 }; }, consumeLook: () => ({ dx: 0, dy: 0 }) };
    for (let i = 0; i < 120; i++) g.vehicles.drive(1 / 30, fake);
    const moved = t.pos.distanceTo(p0);
    fake.down = new Set(['fire', 'left', 'forward']);
    for (let i = 0; i < 30; i++) g.vehicles.drive(1 / 30, fake);
    const res = { free: true, driving: !!g.vehicles.driving, side: t.side, moved, turned: Math.abs(t.yaw - yaw0), reload: t.reloadT, hud: !document.getElementById('vehicleHud').hidden, body: document.body.classList.contains('inVehicle'), near: g.player.pos.distanceTo(t.pos) };
    g.vehicles.exit();
    res.out = !g.vehicles.driving && !document.body.classList.contains('inVehicle') && g.player.alive;
    return res;
  });
  check(tankRes.free && tankRes.driving && tankRes.side === 'player', 'Çelik Fabrika: boş tanka binildi');
  check(tankRes.moved > 10 && tankRes.turned > 0.1, `Tank sürülür (4 sn'de ${tankRes.moved?.toFixed(1)} m, ${tankRes.turned?.toFixed(2)} rad dönüş)`);
  check(tankRes.reload > 0 && tankRes.hud && tankRes.body && tankRes.near < 1, `Tank topu ateşlendi (dolum ${tankRes.reload?.toFixed(1)} sn), araç göstergesi açık, oyuncu tankla birlikte`);
  check(tankRes.out, 'Tanktan inildi, oyuncu sağ ve gösterge kapandı');

  // --- Ağır makineli mevzi (Liman, kapıdaki yuva) ---
  await start(3);
  await page.evaluate(() => {
    const g = window.__game;
    g.allies.clear(); // manga bastırmasın: mevziyi yalnız dene
    const n = g.mission.nests[0];
    g.player.reset(n.pos.clone().add({ x: 6, y: 0, z: 18 }), 0);
    const e = n.gunner;
    e.foe = g.player;
    e.lastKnown.copy(g.player.pos);
    e.lastSeen = g.time;
    e.enterCombat();
  });
  await waitGame(page, 3);
  const inArc = await page.evaluate(() => {
    const g = window.__game;
    const n = g.mission.nests[0];
    // Ölçüm alındı: oyuncu burada ölürse sonraki beklemeler oyun süresi geçmeden döner
    g.cheats.god = true;
    return { shots: n.gunner.shotCount, hp: g.player.health.hp, aim: n.aimYaw, warned: n.warned, msg: document.getElementById('message').textContent, alive: g.player.alive };
  });
  check(inArc.alive, 'Oyuncu ölçüm sırasında hayatta');
  check(inArc.shots > 5 && inArc.hp < 100, `Mevzi yay içindeki oyuncuya ateş etti (${inArc.shots} mermi, can ${Math.round(inArc.hp)})`);
  check(Math.abs(inArc.aim - 0.32) < 0.05, `Silah hedefe döndü (${inArc.aim.toFixed(2)} rad)`);
  check(inArc.warned && /MAKİNELİ/.test(inArc.msg), `HUD uyarısı: "${inArc.msg}"`);
  await page.screenshot({ path: join(shots, '15-hmg-fire.png') });
  const shield = await page.evaluate(() => {
    const g = window.__game;
    const n = g.mission.nests[0];
    const e = n.gunner;
    const V3 = g.camera.position.constructor;
    const front = n.pivot(new V3()).add(new V3(-Math.sin(n.worldYaw) * 12, 0.1, -Math.cos(n.worldYaw) * 12));
    const chest = e.chestPos(new V3());
    const a = g.weapons.trace(front, chest.clone().sub(front).normalize(), 100, front);
    // Arkadan (yay dışı): nişancı açıkta
    const back = e.pos.clone().add(new V3(Math.sin(n.worldYaw) * 8, 1.3, Math.cos(n.worldYaw) * 8));
    const b = g.weapons.trace(back, chest.clone().sub(back).normalize(), 100, back);
    return { front: a.enemy ? 'nişancı' : a.surface, back: b.enemy ? 'nişancı' : b.surface };
  });
  check(shield.front === 'metal' && shield.back === 'nişancı', `Kalkan önden gelen mermiyi durdurdu, arkadan vurulur (${shield.front} / ${shield.back})`);
  // Yay dışına geç: ateş kesilir, bir süre sonra nişancı iner ve tüfekle devam eder
  await page.evaluate(() => {
    const g = window.__game;
    g.cheats.god = true;
    const n = g.mission.nests[0];
    g.player.reset(n.pos.clone().add({ x: -14, y: 0, z: -1 }), -Math.PI / 2);
  });
  await waitGame(page, 1.5);
  const s0 = await page.evaluate(() => window.__game.mission.nests[0].gunner.shotCount);
  await waitGame(page, 2.5);
  const s1 = await page.evaluate(() => window.__game.mission.nests[0].gunner.shotCount);
  check(s1 === s0, `Yay dışındaki oyuncuya ateş edemedi (${s0} → ${s1})`);
  await waitGame(page, 6);
  const dis = await page.evaluate(() => { const e = window.__game.mission.nests[0].gunner; return { mount: !!e.mount, w: e.W.sound, cover: e.T.usesCover }; });
  check(!dis.mount && dis.w === 'enemyRifle' && dis.cover, 'Uzun süre yay dışında kalınca nişancı silahı bıraktı (tüfek + siper)');
  // Bastırma: yakından geçen mermiler eğdirir
  const sup = await page.evaluate(() => {
    const g = window.__game;
    const n = g.mission.nests[1];
    const e = n.gunner;
    const V3 = g.camera.position.constructor;
    const mounted = !!e.mount;
    e.foe = g.player;
    e.enterCombat();
    if (!mounted) return -1;
    const o = n.pivot(new V3()).add(new V3(-Math.sin(n.worldYaw) * 20, 0.4, -Math.cos(n.worldYaw) * 20));
    for (let i = 0; i < 6; i++) {
      const d = e.eyePos(new V3()).add(new V3(0.8, 0.2, 0)).sub(o).normalize();
      g.enemies.bulletNearMiss(o, d, 30);
    }
    return e.suppressT;
  });
  await waitGame(page, 0.3);
  const ducked = await page.evaluate(() => window.__game.mission.nests[1].gunner.crouch);
  check(sup > 2 && ducked, `Yakından geçen mermiler nişancıyı bastırdı, kalkanın arkasına eğildi (${sup < 0 ? 'nişancı silahı bırakmıştı' : `${sup.toFixed(1)} s`})`);
  // El bombası mevziyi susturur; kontrol noktasına dönünce (öncesinde susturulmamışsa) yeniden çalışır
  const sil = await page.evaluate(() => {
    const g = window.__game;
    const n = g.mission.nests[1];
    const p = n.pivot(n.pos.clone());
    p.y = 0.3;
    p.x += 1.5;
    g.explode(p, 6, 150, 'player');
    const out = { wrecked: n.wrecked, mount: !!n.gunner.mount };
    g.mission.restoreCheckpoint();
    out.restored = !n.wrecked && (!n.gunner.alive || !!n.gunner.mount);
    return out;
  });
  check(sil.wrecked && !sil.mount, 'El bombası makineliyi susturdu, nişancı silahtan ayrıldı');
  check(sil.restored, 'Kontrol noktasına dönünce mevzi yeniden kuruldu');

  // --- Manga kademeleri: Er'e karşı Komando isabeti (25 m, açıkta duran düşman) ---
  const shotsToKill = async (id, spot) => {
    await start(id);
    return page.evaluate((spot) => {
      const g = window.__game;
      const V3 = g.camera.position.constructor;
      g.cheats.aiOff = true;
      g.cheats.god = true;
      const p = new V3(spot[0], 0, spot[1]);
      g.player.reset(p, 0);
      const a = g.allies.list[0];
      a.reset(p.clone().add(new V3(2, 0, 1)), 0);
      const e = g.enemies.spawn({ id: 'tgt', type: 'rifleman', pos: p.clone().add(new V3(1, 0, -25)), yaw: 0 });
      e.model.root.updateMatrixWorld(true);
      let total = 0;
      for (let t = 0; t < 20; t++) {
        e.reset();
        e.model.root.updateMatrixWorld(true);
        let n = 0;
        while (e.alive && n < 300) {
          a.shoot(e);
          n++;
        }
        total += n;
      }
      return { rank: a.S.rank, mean: total / 20 };
    }, spot);
  };
  const t1 = await shotsToKill(1, [-45, 100]);
  const t5 = await shotsToKill(6, [-50, 92]);
  console.log(`    25 m'de düşürmek için ortalama atış: ${t1.rank} ${t1.mean.toFixed(1)}, ${t5.rank} ${t5.mean.toFixed(1)}`);
  check(t5.mean < t1.mean * 0.6, `Komando mangası Er'den belirgin isabetli (${t5.mean.toFixed(1)} < ${t1.mean.toFixed(1)} atış)`);
  // Çavuş: bastırma ateşi ve ayıltma (Liman)
  await start(3);
  await page.evaluate(() => {
    const g = window.__game;
    const n = g.mission.nests[0];
    const V3 = g.camera.position.constructor;
    g.cheats.god = true;
    g.player.reset(n.pos.clone().add(new V3(-16, 0, 14)), 0);
    g.allies.regroup(g.player.pos, 0);
    const e = n.gunner;
    e.foe = g.player;
    e.enterCombat();
    g.lastPlayerShot = g.time;
  });
  await waitGame(page, 5);
  const supp = await page.evaluate(() => {
    const g = window.__game;
    const e = g.mission.nests[0].gunner;
    return g.allies.list.filter((a) => a.target === e).length;
  });
  check(supp >= 2, `Çavuş mangası makineli nişancısını bastırma ateşine aldı (${supp}/3 dost)`);
  const down = await page.evaluate(() => {
    const g = window.__game;
    const a = g.allies.list[1];
    a.takeDamage(9999, null);
    return a.downT;
  });
  await waitGame(page, 5);
  const rev = await page.evaluate(() => { const a = window.__game.allies.list[1]; return { down: a.down, t: a.downT }; });
  check(!rev.down, `Yaralı dost arkadaşı tarafından ayıltıldı (bekleme ${down} s, 5 s içinde kalktı)`);
  // Komando: mevziyi kanattan vurma
  await start(6);
  const fl = await page.evaluate(() => {
    const g = window.__game;
    const n = g.mission.nests[0];
    g.allies.onHmgFire(n);
    const f = g.allies.flanker;
    return f ? { name: f.name, out: !n.inArc(Math.atan2(-(f.flankGoal.x - n.pos.x), -(f.flankGoal.z - n.pos.z))) } : null;
  });
  check(!!fl && fl.out, `Komando mevziyi yandan vurmak için yayın dışına dolandı (${fl?.name})`);

  // Uçaksavar nişancısı: taret oyuncuya döner, parça tesirli mermiyle ateş eder; nişancı ölünce top susar
  await start(2);
  const aa = await page.evaluate(() => {
    const g = window.__game;
    const V = g.player.pos.constructor;
    g.cheats.god = false;
    g.cheats.aiOff = false; // önceki denemeler yapay zekâyı dondurmuş olabilir
    g.allies.clear();
    for (const e of g.enemies.list) if (!e.mount) e.alive = false;
    const a = g.mission.aa[0];
    const e = a.gunner;
    let at = null;
    for (let k = 0; k < 64 && !at; k++) {
      for (const d of [30, 36, 26]) {
        const p = new V(a.pos.x + Math.sin(k * 0.1) * d, 0, a.pos.z + Math.cos(k * 0.1) * d);
        // Nişancı hem şimdiki yerinden hem de taret oyuncuya döndüğünde oturacağı yerden görmeli (koltuk taretle
        // döner; yalnız ilk yerden bakılınca bir siper köşesinin ardındaki sınır noktası seçilebiliyordu)
        const facing = a.seatPos(new V(), Math.atan2(-(p.x - a.pos.x), -(p.z - a.pos.z))).add(new V(0, 1.62, 0));
        if (g.nav.isWalkable(p.x, p.z) && g.world.lineOfSight(p.clone().setY(1.5), e.eyePos(new V())) && g.world.lineOfSight(p.clone().setY(1.5), facing)) {
          at = p;
          break;
        }
      }
    }
    if (!at) return { gunner: e?.type, noSpot: true };
    g.player.reset(at, 0);
    e.foe = g.player;
    e.lastKnown.copy(at);
    e.lastSeen = g.time;
    e.enterCombat();
    const s0 = e.shotCount;
    const hp0 = g.player.health.hp;
    let bursts = 0;
    const fb = e.flakBurst.bind(e);
    e.flakBurst = (p) => {
      bursts++;
      fb(p);
    };
    // Nişan hatası rastgele: tek parça patlaması ~%9 olasılıklı, 15 sn'de (~23 mermi) hiç olmaması %10'a yakın.
    // En az 15 sn, en çok 45 sn: isabet ve parça patlaması görülünce erken biter (yanlış alarm olasılığı ‰2'nin altında)
    for (let i = 0; i < 1350 && g.player.alive; i++) {
      g.time += 1 / 30;
      g.enemies.update(1 / 30);
      g.mission.update(1 / 30);
      if (i >= 450 && bursts > 0 && g.player.health.hp < hp0) break;
    }
    const res = { gunner: e.type, fired: e.shotCount - s0, bursts, dmg: Math.round(hp0 - g.player.health.hp), warned: a.warned };
    // Tanı: ateş edilmediyse nedeni (nişancı yerinde mi, çatışmada mı, taret nereye bakıyor)
    res.diag = { at: at.toArray().map((v) => +v.toFixed(2)), hp0, alive: g.player.alive, down: !!g.player.down, st: e.aiState, mounted: !!e.mount, eAlive: e.alive, vis: e.visible, react: +e.reactionT.toFixed(2), duck: +e.duckT.toFixed(2), aim: +a.aimYaw.toFixed(2), world: +a.worldYaw.toFixed(2), wrecked: !!a.wrecked, mag: e.weapon.mag, reload: +e.weapon.reloadT.toFixed(2) };
    g.cheats.god = true;
    e.takeDamage(999, { zone: 'head', dir: new V(0, 0, 1), source: 'cheat' });
    g.mission.aa[1].destroyed = true; // öbür topun göğe ateşi sayımı karıştırmasın
    let tr = 0;
    const ot = g.effects.tracer;
    g.effects.tracer = function (...x) {
      tr++;
      return ot.apply(this, x);
    };
    for (let i = 0; i < 240; i++) {
      g.time += 1 / 30;
      g.enemies.update(1 / 30);
      g.mission.update(1 / 30);
    }
    g.effects.tracer = ot;
    res.after = tr;
    return res;
  });
  check(aa.gunner === 'aaGunner' && aa.fired >= 5 && aa.dmg > 0, `Uçaksavar oyuncuya döndü ve ateş etti (${aa.fired} mermi, ${aa.bursts} parça patlaması, hasar ${aa.dmg})${aa.fired >= 5 && aa.dmg > 0 ? '' : ` ${JSON.stringify(aa.diag)}`}`);
  check(aa.warned, 'Uçaksavar ilk atışta HUD uyarısı verdi');
  check(aa.after === 0, `Nişancı ölünce uçaksavar sustu (${aa.after} izli mermi)`);

  // Tank: top ve eş eksenli makineliyle ateş eder; mermi zırhı delmez, el bombası az, roket ve C4 imha eder
  await start(4);
  const tk = await page.evaluate(() => {
    const g = window.__game;
    const V = g.player.pos.constructor;
    g.cheats.god = false;
    g.cheats.aiOff = false;
    g.allies.clear();
    for (const e of g.enemies.list) e.alive = false;
    const t = g.mission.tanks[0];
    let at = null;
    for (let k = 0; k < 64 && !at; k++) {
      const p = new V(t.pos.x - Math.sin(t.yaw + k * 0.1) * 35, 0, t.pos.z - Math.cos(t.yaw + k * 0.1) * 35);
      if (g.nav.isWalkable(p.x, p.z) && g.world.lineOfSight(t.sightPos(new V()), p.clone().setY(1.3))) at = p;
    }
    if (!at) return { noSpot: true };
    g.player.reset(at, 0);
    let shells = 0;
    const off = g.events.on('tankFire', () => shells++);
    let coax = 0;
    const oc = t.fireCoax.bind(t);
    t.fireCoax = () => {
      coax++;
      oc();
    };
    const hp0 = g.player.health.hp;
    for (let i = 0; i < 400 && g.player.alive; i++) {
      g.time += 1 / 30;
      g.mission.update(1 / 30);
      g.grenades.updateRockets(1 / 30);
    }
    off();
    const res = { shells, coax, dmg: Math.round(hp0 - g.player.health.hp), warned: t.warned };
    g.cheats.god = true;
    const from = new V(t.box.maxx + 4, 1.0, t.pos.z);
    const hp1 = t.hp;
    const tr = g.weapons.trace(from, new V(-1, 0, 0), 50, from);
    t.onShot();
    res.bullet = tr.collider?.owner === t ? tr.surface : 'kaçtı';
    res.bulletDmg = hp1 - t.hp;
    g.explode(new V(t.box.maxx + 2, 0.3, t.pos.z), 7.5, 170, 'player');
    res.grenade = Math.round(hp1 - t.hp);
    // Gerçek roket: dünyaya (tank gövdesine) çarpıp patlar
    const hp2 = t.hp;
    g.grenades.spawnRocket(new V(t.box.maxx + 3, 1.1, t.pos.z), new V(-1, 0, 0), { rocketSpeed: 55, damage: 280, splashRadius: 6.5, splashDamage: 230 }, 'player');
    for (let i = 0; i < 40 && g.grenades.rockets.length; i++) g.grenades.updateRockets(1 / 30);
    res.rocket = Math.round(hp2 - t.hp);
    let n = 1;
    while (!t.destroyed && n < 6) {
      g.explode(new V(t.box.maxx + 0.25, 1.2, t.pos.z), 6.5, 230, 'player', 1.25);
      n++;
    }
    res.rockets = n;
    res.destroyed = t.destroyed;
    return res;
  });
  check(!tk.noSpot && tk.shells >= 1 && tk.coax > 5 && tk.dmg > 0, `Tank oyuncuya top ve makineliyle ateş etti (${tk.shells} top, ${tk.coax} makineli, hasar ${tk.dmg})`);
  check(tk.warned, 'Tank görününce uyarı verdi');
  check(tk.bullet === 'metal' && tk.bulletDmg === 0, `Mermi tank zırhında kıvılcım çıkardı, hasar vermedi (${tk.bullet})`);
  check(tk.grenade > 0 && tk.grenade < 100 && tk.rocket > 250, `El bombası az (${tk.grenade}), roket çok (${tk.rocket}) hasar verdi`);
  check(tk.destroyed && tk.rockets === 3, `Tank üç roketle imha edildi (${tk.rockets})`);
  await start(5);
  const c4 = await page.evaluate(() => {
    const g = window.__game;
    const V = g.player.pos.constructor;
    g.cheats.god = true;
    g.cheats.aiOff = true;
    const t = g.mission.tanks[0];
    g.player.reset(new V(t.box.maxx + 0.8, 0, t.pos.z), Math.PI / 2);
    g.mission.update(1 / 30);
    const it = g.mission.findInteractable(g.player.pos.clone().setY(1.6), new V(-1, 0, 0));
    const id = it?.id;
    it?.action();
    for (let i = 0; i < 200; i++) {
      g.time += 1 / 30;
      g.mission.update(1 / 30);
    }
    return { id, destroyed: t.destroyed };
  });
  check(c4.id === 'tank0' && c4.destroyed, `Tanka C4 yerleştirildi ve tank imha edildi (${c4.id})`);

  // Uzaktaki asker: 110 m ötede de her karede yerini ve yönünü günceller (donmaz)
  const far = await page.evaluate(() => {
    const g = window.__game;
    const V = g.player.pos.constructor;
    const e = g.enemies.list.find((x) => x.alive && !x.mount && !x.spec.elevated);
    g.player.reset(e.pos.clone().add(new V(0, 0, 115)), 0);
    let worst = 0;
    for (let i = 0; i < 12; i++) {
      e.pos.x += 0.12;
      g.time += 1 / 30;
      g.enemies.update(1 / 30);
      worst = Math.max(worst, Math.hypot(e.model.root.position.x - e.pos.x, e.model.root.position.z - e.pos.z));
    }
    return { dist: Math.round(e.pos.distanceTo(g.player.pos)), worst, blob: !!e.model.blob?.visible };
  });
  check(far.worst < 0.05 && far.blob, `${far.dist} m ötedeki asker her karede yer değiştirdi (sapma ${far.worst.toFixed(3)} m), ayak gölgesi var`);
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();
}

// ---------------- Atış poligonu ----------------
// ---------------- Fizik motoru (Rapier): ragdoll, patlama parçası, kovan, ayarla kapatma ----------------
if (run('physics')) {
console.log('Fizik motoru');

  const page = await openPage('standalone');
  await page.waitForFunction(() => !['idle', 'loading'].includes(window.__game.physics.status), null, { timeout: 60000, polling: 200 }).catch(() => {});
  check((await page.evaluate(() => window.__game.physics.status)) === 'ready', 'Fizik motoru (WebAssembly) açılıştan sonra yüklendi');
  await page.evaluate(() => window.__game.startMode('mission', 'normal', 1));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 90000 });
  const ph0 = await page.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    g.cheats.god = true;
    g.cheats.aiOff = true;
    return g.physics.stats();
  });
  check(ph0.ready && ph0.statics > 50 && ph0.statics === (await page.evaluate(() => window.__game.world.colliders.filter((c) => c.owner?.kind !== 'tank').length)), `Harita kutuları fizik dünyasında (${ph0.statics} statik)`);
  // Ölen asker ragdoll'la yığılır: kemikler fizikle iner, zeminin içine girmez, sonra donar
  const rd0 = await page.evaluate(() => {
    const g = window.__game;
    const e = g.enemies.list.find((x) => x.alive && !x.mount && !x.robot && x.model.bones);
    window.__re = e;
    const y = (n) => e.model.bones[n].getWorldPosition(new e.pos.constructor()).y - e.pos.y;
    const hips = y('Hips');
    const dir = e.pos.clone().sub(g.player.pos).setY(0).normalize();
    e.takeDamage(999, { source: 'player', weapon: 'ak74', zone: 'torso', dir, attacker: g.player });
    return { hips, rag: !!e.model.ragdoll && !e.model.ragdoll.frozen, bodies: g.physics.stats().bodies };
  });
  check(rd0.rag && rd0.bodies >= 11, `Ölen askerin ragdoll'u kuruldu (${rd0.bodies} gövde)`);
  await waitGame(page, 1.6);
  const rd1 = await page.evaluate(() => {
    const e = window.__re;
    const y = (n) => e.model.bones[n].getWorldPosition(new e.pos.constructor()).y - e.pos.y;
    return { hips: y('Hips'), head: y('Head'), foot: Math.min(y('LeftFoot'), y('RightFoot')), hand: Math.min(y('LeftHand'), y('RightHand')) };
  });
  check(rd1.hips < rd0.hips - 0.35 && Math.min(rd1.head, rd1.foot, rd1.hand) > -0.08, `Ceset yığıldı, zemine girmedi (kalça ${rd0.hips.toFixed(2)} → ${rd1.hips.toFixed(2)} m, en alçak ${Math.min(rd1.head, rd1.foot, rd1.hand).toFixed(2)})`);
  await page.screenshot({ path: join(shots, '24a-ragdoll.png') });
  // Patlama: zeminden parçalar saçılır, yakındaki gövdeler itilir; kovan fizikle zemine düşer
  const bl = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player.pos;
    const at = P.clone().add(new P.constructor(Math.sin(g.player.yaw) * -6, 0.1, Math.cos(g.player.yaw) * -6));
    g.explode(at, 4, 0, 'player', 1);
    const R = new P.constructor(1, 0, 0);
    const U = new P.constructor(0, 1, 0);
    g.effects.ejectShell(P.clone().setY(P.y + 1.4), R, U, P.y, false);
    const s = g.effects.shells.find((x) => x.active && x.body);
    window.__shell = s;
    return { chunks: g.effects.chunks.filter((c) => c.active && c.body).length, shell: !!s };
  });
  check(bl.chunks >= 4 && bl.shell, `Patlamada ${bl.chunks} parça saçıldı, kovan fizikli gövde`);
  await waitGame(page, 0.9);
  const sh = await page.evaluate(() => ({ y: window.__shell.p.y - window.__game.player.pos.y, chunksY: Math.min(...window.__game.effects.chunks.filter((c) => c.active).map((c) => c.p.y)) }));
  check(sh.y > -0.02 && sh.y < 0.4 && sh.chunksY > -0.05, `Kovan ve parçalar zemine düştü, içine girmedi (kovan ${sh.y.toFixed(3)} m, en alçak parça ${sh.chunksY.toFixed(3)})`);
  await page.screenshot({ path: join(shots, '24b-physics-blast.png') });
  // Ayar kapalı: fizik dünyası atılır, ölen asker eski canlandırmayla yığılır; açınca harita yeniden kurulur
  const off = await page.evaluate(() => {
    const g = window.__game;
    g.settings.physics = false;
    g.applySettings();
    const e = g.enemies.list.find((x) => x.alive && !x.mount && !x.robot && x.model.bones);
    e.takeDamage(999, { source: 'player', weapon: 'ak74', zone: 'torso', dir: new e.pos.constructor(0, 0, -1), attacker: g.player });
    const r = { ready: g.physics.ready, rag: !!e.model.ragdoll };
    g.settings.physics = true;
    g.applySettings();
    r.again = g.physics.ready && g.physics.stats().statics > 50;
    return r;
  });
  check(!off.ready && !off.rag && off.again, `Fizik ayarı kapanınca ragdoll yok (eski ölüm), açınca dünya yeniden kuruldu (${JSON.stringify(off)})`);
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();
}

if (run('range')) {
console.log('Atış poligonu');

  const page = await openPage('standalone');
  await page.click('#btnRange');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
  await page.evaluate(() => (window.__game.input.lockFailed = true));
  await waitGame(page, 0.8);
  const r = await page.evaluate(() => {
    const g = window.__game;
    const d = g.enemies.list[1];
    const o = g.camera.position.clone();
    const target = (d.model.bones?.Head || d.model.head).getWorldPosition(new o.constructor());
    target.y += 0.12;
    g.player.yaw = Math.atan2(-(target.x - o.x), -(target.z - o.z));
    const flat = Math.hypot(target.x - o.x, target.z - o.z);
    g.player.pitch = Math.atan2(target.y - o.y, flat);
    return { dummies: g.enemies.list.length, owned: Object.keys(g.weapons.owned) };
  });
  check(r.dummies === 10, `Mankenler yerleşti (${r.dummies})`);
  // 18 eski silah + bıçak + kullanıcının yüklediği dokuz silah (ak47 … uar10) + Avcı Bıçağı (huntsman)
  check(r.owned.length === 45 && r.owned.includes('knife') && r.owned.includes('uar10') && r.owned.includes('huntsman') && r.owned.includes('karambit') && r.owned.includes('m249'), `Poligonda kırk iki silah ve üç bıçak (${r.owned.join(', ')})`);
  // Yüklenen silahların modelleri iner; UAR-10'da şarjör, kurma kolu ve dürbün ayrı parça
  const uploaded = ['ak47', 'adar215', 'g95', 'mp7', 'stm556', 'm4super90', 'ar10t', 'ithaca37', 'uar10'];
  await page.waitForFunction((ids) => ids.every((id) => window.__game.viewmodel.models[id]?.glb), uploaded, { timeout: 90000, polling: 250 }).catch(() => {});
  const up = await page.evaluate((ids) => ({ missing: ids.filter((id) => !window.__game.viewmodel.models[id]?.glb), uar: Object.keys(window.__game.viewmodel.models.uar10?.parts || {}).sort().join('+') }), uploaded);
  check(!up.missing.length && up.uar === 'charging+mag+optic', `Yüklenen dokuz silahın modeli indi (eksik: ${up.missing.join(', ') || 'yok'}; UAR-10 ${up.uar})`);
  await page.waitForFunction(() => ['mar556', 'lmg', 'sniper', 'd50'].every((id) => window.__game.viewmodel.models[id].glb), null, { timeout: 30000 }).catch(() => {});
  check(await page.evaluate(() => ['mar556', 'lmg', 'sniper', 'd50'].every((id) => window.__game.viewmodel.models[id].glb)), 'Blender modelleri (MAR-556, MG-43, MR-82, D-50) yüklendi');
  // Sketchfab silahları: model, parçalar (şarjör, nişangah gövdesi) ve ayrı JPEG dokular
  await page.waitForFunction(() => ['k8', 'kr4', 'mk4', 'kt9'].every((id) => window.__game.viewmodel.models[id].glb), null, { timeout: 60000 }).catch(() => {});
  const sk = await page.evaluate(() => {
    const V = window.__game.viewmodel.models;
    const textured = (id) => {
      let n = 0;
      V[id].root.traverse((o) => {
        if (o.isMesh && o.material.map && o.material.map.image && !o.material.transparent) n++; // namlu alevi (saydam) hariç
      });
      return n;
    };
    return {
      glb: ['k8', 'kr4', 'mk4', 'kt9'].every((id) => V[id].glb),
      parts: { k8: Object.keys(V.k8.parts).sort().join('+'), mk4: Object.keys(V.mk4.parts).join('+'), kt9: Object.keys(V.kt9.parts).join('+') },
      tex: { mk4: textured('mk4'), kt9: textured('kt9') },
    };
  });
  check(sk.glb && sk.parts.k8 === 'charging+mag' && sk.parts.mk4 === 'mag+optic' && sk.parts.kt9 === 'mag', `Sketchfab silahları yüklendi, parçalar ayrı (${JSON.stringify(sk.parts)})`);
  check(sk.tex.mk4 > 0 && sk.tex.kt9 > 0, `Sketchfab silah dokuları ayrı dosyadan bağlandı (${JSON.stringify(sk.tex)})`);
  // Bıçak (Sketchfab): V ile yakın dövüşte sol elde dokulu bıçak savrulur
  await page.waitForFunction(() => !!window.__game.viewmodel.knife, null, { timeout: 30000 }).catch(() => {});
  await page.keyboard.press('KeyV');
  const knifeSeen = await page
    .waitForFunction(() => window.__game.weapons.state === 'melee' && window.__game.viewmodel.knife?.visible, null, { timeout: 20000, polling: 16 })
    .then(() => true, () => false);
  const kn = await page.evaluate(() => {
    let tex = 0;
    window.__game.viewmodel.knife?.traverse((o) => {
      if (o.isMesh && o.material.map?.image && o.material.normalMap?.image) tex++;
    });
    return { loaded: !!window.__game.viewmodel.knife, tex };
  });
  check(kn.loaded && knifeSeen && kn.tex > 0, `Bıçak modeli yakın dövüşte sol elde görünüyor (dokulu parça: ${kn.tex})`);
  await page.screenshot({ path: join(shots, '08c-knife.png') });
  await page.waitForFunction(() => window.__game.weapons.state !== 'melee', null, { timeout: 20000 }).catch(() => {});
  check(await page.evaluate(() => !window.__game.viewmodel.knife?.visible), 'Bıçak vuruştan sonra gizlendi');
  await waitGame(page, 0.1);
  await page.mouse.down({ button: 'right' });
  await waitGame(page, 0.35);
  await page.mouse.down();
  await waitGame(page, 0.05);
  await page.mouse.up();
  await waitGame(page, 0.3);
  await page.screenshot({ path: join(shots, '08-range-ads.png') });
  await page.mouse.up({ button: 'right' });
  const hitInfo = await page.evaluate(() => ({ hits: window.__game.stats.hits, shots: window.__game.stats.shots }));
  check(hitInfo.hits > 0, `Mankene isabet (${hitInfo.hits}/${hitInfo.shots})`);
  // Her silahı seç ve bir kez ateş et
  const fired = [];
  for (let i = 1; i <= 9; i++) {
    await page.keyboard.press(`Digit${i}`);
    // Ağır silahlarda bırakma + kuşanma 1,2 sn'yi bulur
    await page
      .waitForFunction((k) => {
        const W = window.__game.weapons;
        return W.currentId === W.slots[k - 1] && W.state === 'idle';
      }, i, { timeout: 120000, polling: 50 })
      .catch(async (e) => {
        // Teşhis: oyun durumu, silah durumu, kilit
        const st = await page.evaluate(() => {
          const g = window.__game;
          return { state: g.state, cur: g.weapons.currentId, slots: g.weapons.slots, w: g.weapons.state, locked: g.input.locked, lockFailed: g.input.lockFailed, alive: g.player.alive, time: g.time };
        });
        throw new Error(`Silah ${i} seçilemedi: ${JSON.stringify(st)} (${e.message})`);
      });
    await waitGame(page, 0.3);
    const before = await page.evaluate(() => window.__game.stats.shots);
    await page.mouse.down();
    await waitGame(page, 0.05);
    await page.mouse.up();
    await waitGame(page, 0.1);
    const id = await page.evaluate(() => window.__game.weapons.currentId);
    if ((await page.evaluate(() => window.__game.stats.shots)) > before) fired.push(id);
  }
  // 10.–18. silah: 1-9 tuşlarının ötesinde, doğrudan geçiş. Minigun namlular dönmeden ateş etmez: tetik uzun tutulur
  const spinLog = [];
  // Minigun en sonda: aşağıdaki kayış ve nişan kontrolleri elde minigun varken yapılır
  for (const id of ['k8', 'kr4', 'mk4', 'kt9', 'ak74', 'bren2', 'awm', 'pr10', 'minigun']) {
    await page.evaluate((w) => window.__game.weapons.switchTo(w), id);
    await page.waitForFunction((w) => window.__game.weapons.currentId === w && window.__game.weapons.state === 'idle', id, { timeout: 120000, polling: 50 });
    await waitGame(page, 0.3);
    const before = await page.evaluate(() => window.__game.stats.shots);
    await page.mouse.down();
    if (id === 'minigun') {
      // Namlular dönmeye başladığı ilk an (yazılımsal GPU'da oyun saati sıçrayabilir: süre beklemek yerine durum yoklanır)
      await page.waitForFunction(() => window.__game.weapons.current.spin > 0.05, null, { timeout: 60000, polling: 16 });
      spinLog.push(await page.evaluate((b) => ({ spin: window.__game.weapons.current.spin, shots: window.__game.stats.shots, before: b }), before));
      await waitGame(page, 0.6);
      spinLog.push(await page.evaluate(() => ({ spin: window.__game.weapons.current.spin, shots: window.__game.stats.shots, mag: window.__game.weapons.current.mag })));
    } else await waitGame(page, 0.05);
    await page.mouse.up();
    await waitGame(page, 0.1);
    if ((await page.evaluate(() => window.__game.stats.shots)) > before) fired.push(id);
  }
  check(fired.length === 18, `On sekiz silahın hepsi ateş etti (${fired.join(', ')})`);
  // Minigun: 0,25 sn'de namlular dönüyor ama ateş yok; tam hızda saniyede ~30 atış, kayıştan düşer, nişan alınmaz
  check(spinLog[0].spin < 1 && spinLog[0].shots === spinLog[0].before && spinLog[1].spin === 1 && spinLog[1].shots - spinLog[0].shots >= 6 && spinLog[1].mag < 1000, `Minigun: önce namlu döner (ateş yok), sonra ateş (${JSON.stringify(spinLog)})`);
  await page.mouse.down({ button: 'right' });
  await waitGame(page, 0.6);
  const mg = await page.evaluate(() => ({ ads: window.__game.player.adsT, spin: window.__game.weapons.current.spin, res: document.getElementById('aRes').textContent, rot: window.__game.viewmodel.models.minigun.spinPivot?.rotation.z ?? null }));
  await page.mouse.up({ button: 'right' });
  check(mg.ads === 0 && mg.spin > 0.9 && mg.res === '/ 9.000' && mg.rot !== 0 && mg.rot !== null, `Minigun nişan almaz, sağ tık namluyu döndürür, HUD'da 9.000 yedek (${JSON.stringify(mg)})`);
  // Minigun kutu değiştirir: R ile kısa animasyon, kutu dolar; yarıda fişek kayışı modelde aşağı iner
  await waitGame(page, 1.8);
  await page.keyboard.press('KeyR');
  await waitGame(page, 0.6);
  const belt = await page.evaluate(() => {
    const g = window.__game;
    const m = g.viewmodel.models.minigun;
    return { st: g.weapons.state, k: g.weapons.reloadInfo()?.k ?? -1, moved: m.parts.mag ? m.parts.mag.position.distanceTo(m.parts.mag.userData.base) : 0, hidden: m.parts.mag ? !m.parts.mag.visible : false };
  });
  await page.waitForFunction(() => window.__game.weapons.state === 'idle' && window.__game.weapons.current.mag === 1000, null, { timeout: 60000, polling: 50 });
  check(belt.st === 'reloading' && (belt.moved > 0.05 || belt.hidden), `Minigun kutu değiştirdi, kayış yerinden çıktı (${JSON.stringify(belt)})`);
  // Nişangâhlar kendine özgü: kolimatörlü her silahta camda işaret, işaret dokuları birbirinden farklı
  const rets = await page.evaluate(() => {
    const V = window.__game.viewmodel.models;
    const out = {};
    for (const id of ['rifle', 'mar556', 'smg', 'mk4', 'ak74']) out[id] = V[id].reticle ? V[id].reticle.material.map.uuid : null;
    // MG4 (kullanıcının MG43 modeli) demir nişangâhlı: tritium arpacık ışıklı noktalarda
    return { out, housing: ['mar556', 'mk4', 'ak74'].filter((id) => !!V[id].housing), glow: ['pistol', 'k8', 'lmg'].every((id) => { let n = 0; V[id].root.traverse((o) => { if (o.isMesh && o.geometry.type === 'CircleGeometry') n++; }); return n > 0; }) };
  });
  const uuids = Object.values(rets.out);
  check(uuids.every(Boolean) && new Set(uuids).size === uuids.length, `Kolimatör işaretleri silah başına farklı (${Object.keys(rets.out).join(', ')})`);
  check(rets.housing.length === 3 && rets.glow, `Açık nişangâh gövdeleri (${rets.housing.join(', ')}) ve ışıklı demir nişangâh noktaları`);
  // AWM: atıştan sonra sürgü çekilir, dürbünden çıkılır, nişan sürgü bitince geri gelir
  await page.evaluate(() => window.__game.weapons.switchTo('awm'));
  await page.waitForFunction(() => window.__game.weapons.currentId === 'awm' && window.__game.weapons.state === 'idle', null, { timeout: 120000, polling: 50 });
  if ((await page.evaluate(() => window.__game.weapons.current.mag)) === 0) {
    await page.keyboard.press('KeyR');
    await page.waitForFunction(() => window.__game.weapons.current.mag > 0 && window.__game.weapons.state === 'idle', null, { timeout: 120000, polling: 50 });
  }
  await page.mouse.down({ button: 'right' });
  await waitGame(page, 0.7);
  const awmScoped = await page.evaluate(() => window.__game.viewmodel.scoped);
  await page.mouse.down();
  await waitGame(page, 0.05);
  await page.mouse.up();
  await waitGame(page, 0.45);
  const bolt = await page.evaluate(() => ({ k: window.__game.weapons.boltInfo(), ads: window.__game.player.adsT, rz: window.__game.viewmodel.models.awm.boltPivot?.rotation.z ?? 0 }));
  await waitGame(page, 1.3);
  const after = await page.evaluate(() => ({ k: window.__game.weapons.boltInfo(), ads: window.__game.player.adsT }));
  await page.mouse.up({ button: 'right' });
  check(awmScoped && bolt.k > 0 && bolt.ads < 0.8 && bolt.rz !== 0 && after.k === -1 && after.ads > 0.9, `AWM: sürgü çekildi, dürbünden çıkıldı, nişan geri geldi (${JSON.stringify({ awmScoped, bolt, after })})`);
  // Dürbün kaplaması
  await page.keyboard.press('Digit6');
  await waitGame(page, 1.0);
  await page.mouse.down({ button: 'right' });
  await waitGame(page, 0.6);
  check(await page.isVisible('#scope'), 'MR-82 dürbün kaplaması görünüyor');
  const svgM82 = await page.evaluate(() => document.getElementById('scopeSvg').innerHTML);
  await page.screenshot({ path: join(shots, '08b-scope.png') });
  await page.mouse.up({ button: 'right' });
  // Dürbün işaretleri silaha göre: KT-9 duplex, M82 mil-dot
  await page.evaluate(() => window.__game.weapons.switchTo('kt9'));
  await page.waitForFunction(() => window.__game.weapons.currentId === 'kt9' && window.__game.weapons.state === 'idle', null, { timeout: 120000, polling: 50 });
  await page.mouse.down({ button: 'right' });
  await waitGame(page, 0.6);
  const svgKt9 = await page.evaluate(() => document.getElementById('scopeSvg').innerHTML);
  await page.mouse.up({ button: 'right' });
  check(svgM82.includes('circle') && svgKt9 && svgKt9 !== svgM82 && !svgKt9.includes('circle'), 'Dürbün işaretleri silaha özgü (MR-82 mil-dot, KT-9 duplex)');
  // Roket: 25 m'deki mankene
  // Sabit süre yerine durum bekle: MR-82'den geçiş 1,1 sn sürer, kuşanma bitmeden şarjör değişmez
  await page.keyboard.press('Digit9');
  await page.waitForFunction(() => {
    const W = window.__game.weapons;
    return W.currentId === 'rpg' && W.state === 'idle';
  }, null, { timeout: 120000, polling: 50 });
  if ((await page.evaluate(() => window.__game.weapons.current.mag)) === 0) {
    await page.keyboard.press('KeyR');
    await page.waitForFunction(() => {
      const W = window.__game.weapons;
      return W.current.mag === 1 && W.state === 'idle';
    }, null, { timeout: 180000, polling: 50 });
  }
  await page.mouse.move(480, 270);
  await waitGame(page, 0.2);
  const rk = await page.evaluate(() => {
    const g = window.__game;
    const d = g.enemies.list[3];
    const o = g.camera.position;
    g.player.yaw = Math.atan2(-(d.pos.x - o.x), -(d.pos.z - o.z));
    g.player.pitch = Math.atan2(d.pos.y + 1.0 - o.y, Math.hypot(d.pos.x - o.x, d.pos.z - o.z));
    return g.enemies.list.indexOf(d);
  });
  await waitGame(page, 0.1);
  const ex0 = await page.evaluate(() => window.__game.stats.explosions);
  await page.mouse.down();
  await waitGame(page, 0.05);
  await page.mouse.up();
  // Patlamayı bekle (roket ~0,6 sn uçar; en fazla 4 sn oyun zamanı)
  const t0 = await page.evaluate(() => window.__game.time);
  await page.waitForFunction(([ex0, t0]) => window.__game.stats.explosions > ex0 || window.__game.time > t0 + 4, [ex0, t0], { timeout: 180000, polling: 50 });
  const rres = await page.evaluate(([k, ex0]) => {
    const g = window.__game;
    return { exploded: g.stats.explosions > ex0, mag: g.weapons.current.mag, target: !g.enemies.list[k].alive, anyDown: g.enemies.list.some((e) => !e.alive) };
  }, [rk, ex0]);
  check(rres.exploded && rres.anyDown, `Roket patladı ve manken düştü (patlama: ${rres.exploded}, şarjör: ${rres.mag}, hedef: ${rres.target ? 'vuruldu' : 'yoldaki mankene çarptı'})`);
  await page.screenshot({ path: join(shots, '09b-rocket.png') });
  await page.keyboard.press('Digit4');
  await waitGame(page, 1.0);
  check((await page.evaluate(() => window.__game.weapons.currentId)) === 'shotgun', 'Pompalıya geçildi');
  await page.mouse.down();
  await waitGame(page, 0.05);
  await page.mouse.up();
  await waitGame(page, 0.1);
  await page.screenshot({ path: join(shots, '09-range-shotgun.png') });
  await waitGame(page, 0.6);
  await page.keyboard.down('KeyG');
  await waitGame(page, 0.3);
  await page.keyboard.up('KeyG');
  await waitGame(page, 0.3);
  check((await page.evaluate(() => window.__game.stats.grenades)) === 1, 'El bombası atıldı');
  await waitGame(page, 3.2);
  await page.screenshot({ path: join(shots, '10-range-grenade.png') });
  // Eğitim Merkezi (training.js): Sketchfab eşyaları ve hedefler kuruldu; kurs panoda F ile başlar, kurslar doğrudan
  // çağrılarla hızlandırılır (yazılımsal GPU'da oyun saati yavaş)
  const tr = await page.evaluate(() => {
    const g = window.__game;
    const T = g.training;
    return {
      props: g.world.props.length, pops: T.popSets.get('basic').length + T.popSets.get('reaction').length, sets: T.popSets.size, house: T.houseTargets.length, steel: T.steel.length,
      signs: T.signs.size, inter: g.mission.interactables.filter((i) => i.id.startsWith('train-')).length, tex: !!T.popSets.get('basic')[0].meshes[0]?.material.map,
      plates: T.plates.length, dummies: T.dummies.length, boards: T.boards.length, hard: T.hard.launcher.length + T.hard.field.length, tank: !!T.tank, heli: !!T.heli, rings: T.rings.length,
      obj: g.mission.currentText().detail,
    };
  });
  check(tr.props > 300 && tr.tex && tr.pops === 18 && tr.sets === 8 && tr.house === 12 && tr.steel === 9 && tr.signs === 22 && tr.inter === 22 && tr.obj.includes('Madalya 0/22'), `Eğitim Merkezi kuruldu (${JSON.stringify(tr)})`);
  check(tr.plates === 8 && tr.dummies === 8 && tr.boards === 3 && tr.hard === 6 && tr.tank && tr.heli && tr.rings === 7, `Doğu kanadı: çelik plakalar, mankenler, halka levhalar, zırhlı hedefler, tank ve helikopter (${JSON.stringify(tr)})`);
  // Performans (kullanıcı: "kasıyor"): eşyalar uzaklığa göre sadeleşir/gizlenir, uzak kurs donanımı ve panolar çizilmez.
  // Doğuştan bakınca eşyaların toplamı 1,15 milyon üçgendi
  const lod = await page.evaluate(() => {
    const g = window.__game;
    const T = g.training;
    const cam = g.world.newVec(0, 1.65, 20);
    g.world.updateDetail(cam);
    T.updateZones(cam);
    const cells = g.world.propCells || [];
    const tris = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    let all = 0;
    let drawn = 0;
    for (const c of cells) {
      for (const p of c.parts) {
        all += tris(p.hi) * p.hi.count;
        if (p.hi.visible) drawn += tris(p.hi) * p.hi.count;
        if (p.lo?.visible) drawn += tris(p.lo) * p.lo.count;
      }
    }
    const bag = cells.filter((c) => c.parts[0].hi.userData.prop === 'trSandbags' && c.d > 80);
    const gong = cells.filter((c) => c.parts[0].hi.userData.prop === 'trGong');
    const zone = (k) => T.zones.find((z) => z.key === k)?.grp.visible;
    return {
      cells: cells.length, lod: cells.filter((c) => c.parts.some((p) => p.lo)).length, hidden: cells.filter((c) => !c.shown).length,
      exclusive: cells.every((c) => c.parts.every((p) => !p.lo || !(p.lo.visible && p.hi.visible))),
      bagFar: bag.length > 0 && bag.every((c) => !c.shown || c.parts.every((p) => !p.lo || (p.lo.visible && !p.hi.visible))),
      gong: gong.length > 0 && gong.every((c) => c.shown), all: Math.round(all), drawn: Math.round(drawn),
      basic: zone('basic'), knife: zone('knife'), signsHidden: T.signRoots.filter((s) => !s.visible).length,
    };
  });
  check(lod.cells > 100 && lod.lod > 50 && lod.hidden > 20 && lod.exclusive && lod.bagFar && lod.gong && lod.drawn < lod.all * 0.35, `Eğitim Merkezi: uzak eşya sade kopyayla ya da hiç çizilmez, hedef eşyaları hep görünür (${JSON.stringify(lod)})`);
  check(lod.basic && lod.knife === false && lod.signsHidden > 5, `Eğitim Merkezi: uzak kurs donanımı ve panolar gizli, yakındaki görünür (${JSON.stringify(lod)})`);
  await page.evaluate(() => {
    const g = window.__game;
    window.__look = (x, y, z, tx, ty, tz) => {
      const P = g.player;
      P.teleport(g.world.newVec(x, y, z), 0);
      P.yaw = Math.atan2(-(tx - x), -(tz - z));
      P.pitch = Math.atan2(ty - y - 1.65, Math.hypot(tx - x, tz - z));
    };
    window.__step = (sec, dt = 0.05) => {
      for (let t = 0; t < sec; t += dt) g.training.update(dt);
    };
    // Serbest pratik: kurs dışında kalkan hedefler ayakta, vurulan devrilir
    const st = g.training.D.stations.basic;
    const fx = -Math.sin(st.yaw);
    const fz = -Math.cos(st.yaw);
    __look(st.pos.x + fx * 1.3, st.pos.y, st.pos.z + fz * 1.3, st.pos.x, st.pos.y + 1.35, st.pos.z);
  });
  await page.waitForFunction(() => document.getElementById('interact').classList.contains('on'), null, { timeout: 60000, polling: 100 }).catch(() => {});
  const prompt = await page.evaluate(() => ({ text: document.getElementById('interactText').textContent, info: !document.getElementById('trainInfo').hidden }));
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => !!window.__game.training.run, null, { timeout: 30000, polling: 100 }).catch(() => {});
  const basicRun = await page.evaluate(() => {
    const g = window.__game;
    const T = g.training;
    if (!T.run) return null;
    const count = !document.getElementById('trainCount').hidden;
    __step(3.3);
    const live = T.run.phase;
    __step(0.6);
    const s = T.run.live[0];
    s.update(0);
    s.root.updateMatrixWorld(true);
    const o = g.world.newVec(-66, 1.65, 61.3);
    const d = g.world.newVec(s.root.position.x, 1.1, s.root.position.z).sub(o).normalize();
    const r = g.weapons.trace(o, d, 200, o, 0.5);
    const kind = r.target ? T.onHit(r.target, 9001) : null;
    T.onShot();
    const hits = T.run.stats.hits;
    // Sıra bitene dek (sonuç kartı resultSec sonra kapanır: fazla adımlanmasın)
    for (let i = 0; i < 2000 && T.run; i++) T.update(0.05);
    return { count, live, kind, hits, rec: g.save.data.training.basic, result: !document.getElementById('trainResult').hidden, run: !!T.run };
  });
  check(prompt.text.includes('Temel Atış') && prompt.info, `Kurs panosu: etkileşim yazısı ve dersler kartı (${prompt.text})`);
  check(basicRun && basicRun.count && basicRun.live === 'live' && basicRun.kind && basicRun.hits === 1 && basicRun.rec?.runs === 1 && basicRun.result && !basicRun.run, `Temel Atış: geri sayım, kalkan hedefe isabet, sonuç ve kayıt (${JSON.stringify(basicRun)})`);
  const courses = await page.evaluate(() => {
    const g = window.__game;
    const T = g.training;
    const kr0 = g.save.data.credits;
    // El bombası: üç sığınağın dibinde patlayan oyuncu bombası (roket sayılmaz)
    const N = T.D.grenade;
    __look(N.thrower.x, 0, N.thrower.z, N.bunkers[0].x, 0, N.bunkers[0].z);
    T.start('grenade');
    __step(3.3);
    const nades = g.weapons.grenades;
    g.explode(g.world.newVec(N.bunkers[0].x, 0.2, N.bunkers[0].z), 7.5, 0, 'player', 1, null);
    const rocketCounted = T.bunkers.filter((b) => b.silenced).length;
    for (const b of N.bunkers) g.explode(g.world.newVec(b.x + 0.5, 0.2, b.z), 7.5, 0, 'player', 1, 'frag');
    __step(2);
    const grenade = g.save.data.training.grenade;
    // Keskin nişancı: kuleden beş çelik hedef (ışın + isabet; "dıng" gecikmeli)
    const tw = T.D.sniper.tower;
    __look(tw.x + 1.5, 3, tw.z, 0, 2, -80);
    T.start('sniper');
    __step(3.3);
    let n = 0;
    for (const s of T.steelOf('sniper')) {
      const sh = s.shapes[0];
      const c = Math.cos(s.yaw);
      const sn = Math.sin(s.yaw);
      const o = g.world.newVec(tw.x + 1.5, 4.65, tw.z);
      const d = g.world.newVec(s.pos.x + sh.x * c + sh.z * sn, sh.y, s.pos.z - sh.x * sn + sh.z * c).sub(o).normalize();
      const r = g.weapons.trace(o, d, 520, o, 0.9);
      if (r.target) {
        T.onHit(r.target, 9100 + n++);
        T.onShot();
      }
    }
    __step(2);
    return { nades, rocketCounted, grenade, sniper: g.save.data.training.sniper, n, kr: g.save.data.credits - kr0, obj: g.mission.currentText().detail };
  });
  check(courses.nades === 4 && courses.rocketCounted === 0 && courses.grenade?.medal === 'gold', `El Bombası kursu: 4 bomba, roket sayılmaz, üç sığınak → altın (${JSON.stringify(courses.grenade)})`);
  check(courses.n === 5 && courses.sniper?.medal === 'gold' && courses.kr >= 1200 && courses.obj.includes('altın'), `Keskin Nişancı: beş çelik isabet → altın, kredi ve hedef satırı (${JSON.stringify(courses)})`);
  await page.screenshot({ path: join(shots, '10b-training-result.png') });
  // Kurs dışı: alan dışına çıkınca kurs yarıda kalır
  const leave = await page.evaluate(() => {
    const g = window.__game;
    const T = g.training;
    const st = T.D.stations.reaction;
    __look(st.pos.x, 0, st.pos.z - 1.3, st.pos.x, 1, st.pos.z - 20);
    T.start('reaction');
    __look(0, 0, 66, 0, 1, 0);
    __step(1.5);
    return { run: !!T.run, runs: g.save.data.training.reaction?.runs ?? 0 };
  });
  check(!leave.run && leave.runs === 0, `Alandan çıkınca kurs yarıda kaldı, kayda yazılmadı (${JSON.stringify(leave)})`);
  // Doğu kanadı (kullanıcı isteği "her silahı özenle kullanmayı öğreten, mermilerden kaçtığımız yerler, tank,
  // helikopter, zırhlı araç"): bıçak, bazuka, canlı ateş, tank sürüşü, konvoy, helikopter pilotu, kapı makinelisi
  const east = await page.evaluate(() => {
    const g = window.__game;
    const T = g.training;
    const D = T.D;
    const out = {};
    const done = (id) => g.save.data.training[id] || null;
    // Bıçak: giriş çizgisinden geçince süre başlar; her manken bıçakla devrilir (düşman yoksa meleeHit)
    const K = D.knife;
    const st = D.stations.knife;
    __look(st.pos.x, 0, st.pos.z - 1.3, st.pos.x, 1, st.pos.z - 10);
    T.start('knife');
    out.knifeReady = T.run?.phase;
    __look((K.entry.minx + K.entry.maxx) / 2, 0, K.entry.line - 1, (K.entry.minx + K.entry.maxx) / 2, 1, K.entry.line - 10);
    __step(0.1);
    out.knifeLive = T.run?.phase;
    let kills = 0;
    for (const d of T.dummies) {
      __look(d.pos.x, 0, d.pos.z + 1.2, d.pos.x, 1.2, d.pos.z);
      const o = g.world.newVec(d.pos.x, 1.6, d.pos.z + 1.2);
      const f = g.world.newVec(0, -0.2, -1).normalize();
      if (T.meleeHit(o, f, 2.4)?.kind === 'kill') kills++;
    }
    __step(1);
    out.knife = { kills, rec: done('knife') };
    // Bazuka: üç zırhlı araç turuncu dumanla işaretli; roket patlaması imha eder (el bombası sayılmaz)
    const L = D.launcher;
    __look(L.shooter.x, 0, L.shooter.z, L.wrecks[0].pos.x, 1, L.wrecks[0].pos.z);
    T.start('launcher');
    __step(3.3);
    out.armed = T.run?.armed.filter((h) => h.smoke).length;
    const w0 = L.wrecks[0];
    g.explode(g.world.newVec(w0.pos.x, 1, w0.pos.z), 3, 0, 'player', 1, 'frag');
    out.fragCounted = T.run?.hits.length;
    for (const w of L.wrecks) g.explode(g.world.newVec(w.pos.x, w.half[1] * 0.6, w.pos.z + w.half[2] + 0.3), 3, 0, 'player', 1, 'rocket');
    __step(2);
    out.launcher = done('launcher');
    // Ateş altında sürünme: ayakta şeritte kalan makineli mermisine yakalanır (hasarsız, süre cezası)
    const C = D.crawl;
    const cs = D.stations.crawl;
    __look(cs.pos.x, 0, cs.pos.z - 1.3, cs.pos.x, 1, cs.pos.z - 10);
    T.start('crawl');
    out.crawlReady = T.run?.phase;
    __look(166, 0, C.lane.start - 1.5, 166, 1, C.lane.finish);
    __step(0.1);
    out.crawlLive = T.run?.phase;
    const hp0 = g.player.health.hp;
    __step(4);
    out.crawlHits = T.run?.hits;
    out.hpSame = g.player.health.hp === hp0;
    __look(166, 0, C.lane.finish - 1, 166, 1, C.lane.finish - 10);
    __step(0.1);
    out.crawl = done('crawl');
    // Tank: bin, dört kapı, atış kutusunda dur (siluet + araç), parka dön
    const tk = T.tank;
    const ts = D.stations.tank;
    __look(ts.pos.x, 0, ts.pos.z - 1.3, ts.pos.x, 1, ts.pos.z - 10);
    T.start('tank');
    out.tankReady = T.run?.phase;
    g.vehicles.enter(tk);
    __step(0.1);
    out.tankLive = T.run?.phase;
    const put = (p) => {
      tk.pos.set(p.x, 0, p.z);
      tk.vel = 0;
      g.player.pos.copy(tk.pos);
      __step(0.1);
    };
    for (const p of D.tank.gates) put(p);
    out.tankStage = T.run?.stage;
    put(D.tank.fire.pos);
    out.coax = T.run?.live.length;
    out.tankArmed = T.run?.armed.length;
    let sh = 0;
    for (const s of [...(T.run?.live || [])]) if (T.onHit({ target: s, kind: 'pop', point: s.root.position.clone(), dist: 20 }, `coaxTest${sh++}`)) out.coaxHit = (out.coaxHit || 0) + 1;
    for (const h of [...(T.run?.armed || [])]) g.explode(h.top(g.world.newVec()), 3, 0, 'player', 1, 'rocket');
    __step(0.1);
    out.parkStage = T.run?.stage;
    put(D.tank.park);
    out.tank = done('tank');
    g.vehicles.exit(false, true);
    // Konvoy: tank yolu kendi gider, oyuncu inemez; yarıda bırakılınca kilit kalkar
    const cv = D.stations.convoy;
    __look(cv.pos.x, 0, cv.pos.z - 1.3, cv.pos.x, 1, cv.pos.z - 10);
    T.start('convoy');
    g.vehicles.enter(tk);
    __step(0.1);
    const mv = tk.autopilot?.(0.05);
    out.convoy = { live: T.run?.phase, auto: !!tk.autopilot, lock: g.vehicles.lockExit, thr: mv?.y, armed: T.run?.armed.length };
    T.abort('deneme');
    out.convoy.after = { auto: !!tk.autopilot, lock: g.vehicles.lockExit };
    g.vehicles.exit(false, true);
    // Helikopter pilotu: binilir, yedi halka, iki araç burun roketiyle, helipiste iniş
    const hs = D.stations.heli;
    __look(hs.pos.x, 0, hs.pos.z - 1.3, hs.pos.x, 1, hs.pos.z - 10);
    T.start('heli');
    __step(3.3);
    const f = T.flight;
    out.heliOn = !!f?.active && g.mission.flight === f && document.body.classList.contains('inHeli') && f.seat === 'pilot' && f.lockSeat;
    out.ringVis = T.rings.filter((m) => m.visible).length;
    for (const r of D.heli.rings) {
      f.pos.copy(r);
      __step(0.05);
    }
    out.heliStage = T.run?.stage;
    for (const i of D.heli.wrecks) {
      const w = D.field.wrecks[i];
      g.explode(g.world.newVec(w.pos.x, w.half[1], w.pos.z), 3, 0, 'player', 1, 'rocket');
    }
    __step(0.05);
    out.landStage = T.run?.stage;
    f.pos.set(D.heli.pad.pos.x, D.heli.pad.y + 2.4, D.heli.pad.pos.z);
    f.vel.set(0, 0, 0);
    __step(0.05);
    out.heli = done('heli');
    out.heliOff = !f.active && !g.mission.flight && !document.body.classList.contains('inHeli') && !g.player.invulnerable;
    __step(2);
    // Kapı makinelisi: yapay zekâ pilotu kalkar, koltuk kilitli; yarıda kalınca helipiste inilir
    const gs = D.stations.gunner;
    __look(gs.pos.x, 0, gs.pos.z - 1.3, gs.pos.x, 1, gs.pos.z - 10);
    T.start('gunner');
    out.gunner = { on: !!T.flight?.active && T.flight.seat === 'gunner' && T.flight.lockSeat, seq: T.run?.seq.length };
    T.abort('deneme');
    out.gunner.off = !T.flight.active && !g.mission.flight;
    return out;
  });
  check(east.knifeReady === 'ready' && east.knifeLive === 'live' && east.knife.kills === 8 && east.knife.rec?.medal === 'gold', `Bıçak avlusu: giriş çizgisi, sekiz manken bıçakla devrildi → altın (${JSON.stringify(east.knife)})`);
  check(east.armed === 3 && east.fragCounted === 0 && east.launcher?.medal === 'gold', `Bazuka: üç işaretli zırhlı hedef, bomba sayılmaz, roketle imha → altın (${JSON.stringify({ armed: east.armed, frag: east.fragCounted, rec: east.launcher })})`);
  check(east.crawlReady === 'ready' && east.crawlLive === 'live' && east.crawlHits > 0 && east.hpSame && east.crawl?.runs === 1 && east.crawl.best >= east.crawlHits * 8, `Ateş altında sürünme: ayakta kalan vurulur (${east.crawlHits}), can düşmez, ceza süreye (${JSON.stringify(east.crawl)})`);
  check(east.tankReady === 'ready' && east.tankLive === 'live' && east.tankStage === 'fire' && east.coax === 4 && east.tankArmed === 3 && east.coaxHit === 4 && east.parkStage === 'park' && east.tank?.medal === 'gold', `Tank sürüşü: binince başlar, kapılar, atış kutusu (4 siluet, 3 araç), park → altın (${JSON.stringify(east)})`);
  check(east.convoy.live === 'live' && east.convoy.auto && east.convoy.lock && east.convoy.thr > 0 && east.convoy.armed === 3 && !east.convoy.after.auto && !east.convoy.after.lock, `Konvoy: tank yolu kendi gider, inilemez, yarıda kilit kalkar (${JSON.stringify(east.convoy)})`);
  check(east.heliOn && east.ringVis === 7 && east.heliStage === 'rockets' && east.landStage === 'land' && east.heli?.medal === 'gold' && east.heliOff, `Helikopter pilotu: binildi, halkalar, roketler, iniş → altın, koltuktan inildi (${JSON.stringify({ on: east.heliOn, rings: east.ringVis, st: east.heliStage, land: east.landStage, rec: east.heli, off: east.heliOff })})`);
  check(east.gunner.on && east.gunner.seq === 18 && east.gunner.off, `Kapı makinelisi: yapay zekâ pilotu, kilitli koltuk, yarıda iniş (${JSON.stringify(east.gunner)})`);
  await page.screenshot({ path: join(shots, '10c-training-east.png') });
  const lastErr = await page.evaluate(() => (window.__game.lastError ? String(window.__game.lastError.stack || window.__game.lastError) : null));
  check(!lastErr, `Döngüde istisna yok${lastErr ? `: ${lastErr}` : ''}`);
  await page.close();
}

// ---------------- Zırh (armor.js, Modül A) ----------------
if (run('armor')) {
console.log('Zırh');

  const page = await openPage('standalone');
  // Konsoldan kuşan (mağaza F3'te): Hafif Taktik Yelek + Kevlar Kask
  await page.evaluate(() => window.__game.console.run('armor armor_light helmet_kevlar'));
  await page.evaluate(() => window.__game.startMode('range', 'normal'));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => (window.__game.input.lockFailed = true));
  await waitGame(page, 0.3);
  const a0 = await page.evaluate(() => ({ shown: !document.getElementById('armorRow').hidden, val: document.getElementById('arVal').textContent, helm: !document.getElementById('helmIcon').hidden }));
  check(a0.shown && a0.val === '50' && a0.helm, `HUD'da zırh çubuğu ve kask simgesi (ZP ${a0.val})`);
  await page.screenshot({ path: join(shots, '16-armor-hud.png') });
  // §12/2: Hafif Taktik Yelek'li oyuncuya AKM (36, delme 0,35) ile tek gövde vuruşu → can 72,19, zırh 41,81
  const s2 = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const log = [];
    const off = g.events.on('DAMAGE_TAKEN', (e) => log.push(e));
    P.takeDamage(36, null, { zone: 'torso', pen: 0.35 });
    const r = { hp: P.health.hp, armor: P.armor.body.points, val: document.getElementById('arVal').textContent };
    // §12/3: aynı silahla kasklı ve kasksız kafa vuruşu farkı hasar günlüğünde
    P.health.hp = 100;
    P.dmgWindow = [];
    P.takeDamage(20, null, { zone: 'head', pen: 0.35 });
    const withHelmet = log.at(-1).healthDamage;
    P.armor.helmet = null;
    P.health.hp = 100;
    P.dmgWindow = [];
    P.takeDamage(20, null, { zone: 'head', pen: 0.35 });
    const noHelmet = log.at(-1).healthDamage;
    off();
    return { ...r, withHelmet, noHelmet };
  });
  check(Math.abs(s2.hp - 72.19) < 1e-6 && Math.abs(s2.armor - 41.81) < 1e-6 && s2.val === '42', `Belge §12/2: tek gövde vuruşu → can ${s2.hp.toFixed(2)}, zırh ${s2.armor.toFixed(2)}`);
  check(s2.withHelmet < s2.noHelmet, `Kask kafa vuruşunu azalttı (kasklı ${s2.withHelmet.toFixed(1)}, kasksız ${s2.noHelmet.toFixed(1)})`);
  // Zırh kırılınca uyarı ve kırık görünüm
  const br = await page.evaluate(() => {
    const P = window.__game.player;
    P.health.hp = 100000;
    for (let i = 0; i < 12 && P.armor.body.points > 0; i++) {
      P.dmgWindow = [];
      P.takeDamage(30, null, { zone: 'torso', pen: 0 });
    }
    return { pts: P.armor.body.points, msg: document.getElementById('message').textContent, broken: document.getElementById('armorRow').classList.contains('broken') };
  });
  check(br.pts <= 0 && br.msg === 'ZIRH KIRILDI' && br.broken, `Zırh kırıldı: "${br.msg}"`);
  // Ağır Saldırı Zırhı: hız cezası ve koşu kapalı
  const sp = await page.evaluate(() => {
    const g = window.__game;
    g.player.health.hp = 100;
    g.console.run('armor armor_assault none');
    return { mult: g.player.armor.speedMult, noSprint: g.player.armor.noSprint };
  });
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  await waitGame(page, 0.4);
  const sprintHeavy = await page.evaluate(() => window.__game.player.sprinting);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  check(Math.abs(sp.mult - 0.78) < 1e-9 && sp.noSprint && !sprintHeavy, `Ağır Saldırı Zırhı: hız ×${sp.mult.toFixed(2)}, koşamıyor`);
  // Düşman zırhı: ağır asker her zaman zırhlı; tüfek mermisini emer, mavi isabet işareti
  const en = await page.evaluate(() => {
    const g = window.__game;
    g.console.run('armor none none');
    g.cheats.aiOff = true;
    g.console.run('spawn 1 heavy');
    const e = g.enemies.list.find((x) => x.type === 'heavy' && x.alive);
    const before = e.armor?.body?.points;
    const out = e.takeDamage(30, { zone: 'torso', dir: new e.pos.constructor(0, 0, 1), source: 'player', weapon: 'rifle' });
    g.events.emit('hitmarker', 'armor');
    return { armored: !!e.armor?.body && !!e.armor?.helmet, before, after: e.armor?.body?.points, hit: out.armorHit, blue: document.getElementById('hitmarker').classList.contains('armor'), hp: e.health.hp };
  });
  check(en.armored && en.hit && en.after < en.before && en.hp > 70, `Ağır düşman zırhlı: zırh ${en.before} → ${en.after?.toFixed(1)}, can ${en.hp.toFixed(1)}`);
  check(en.blue, 'Zırhlı hedefe isabet işareti mavi');
  await page.close();
}

// ---------------- Teçhizat ve sarf malzemeleri (Operasyon Güncellemesi F4) ----------------
if (run('loadout')) {
console.log('Teçhizat ve sarf malzemeleri');

  const page = await openPage('standalone');
  // Envanter: 2 ilk yardım, 3 plaka, 1 sis, Hafif Taktik Yelek
  await page.evaluate(() => {
    const g = window.__game;
    g.save.update((d) => {
      Object.assign(d.inventory.consumables, { medkit: 2, plate_pack: 3, smoke: 1 });
      d.inventory.armor.push('armor_light');
      d.loadout.armor = 'armor_light';
    }, { now: true });
  });
  await page.click('#btnPlay');
  await page.click('#diffList .diff:nth-child(2)');
  await page.click('#levelList .lvl:nth-child(1)');
  await page.click('#btnBriefNext');
  await page.click('#loadoutRoot .loSlot[data-slot="slot0"]');
  const cons = await page.evaluate(() => [...document.querySelectorAll('#loadoutRoot .loCard')].map((c) => `${c.dataset.id}:${c.className.includes('shop') ? 'shop' : 'ok'}`));
  check(cons.includes('medkit:ok') && cons.includes('adrenaline:shop') && cons[0] === 'none:ok', `Sarf yuvası: envanterdekiler seçilebilir, olmayanlar mağazada (${cons.join(' ')})`);
  await page.dblclick('#loadoutRoot .loCard[data-id="medkit"]');
  await page.click('#loadoutRoot .loSlot[data-slot="slot1"]');
  await page.dblclick('#loadoutRoot .loCard[data-id="plate_pack"]');
  check((await page.evaluate(() => window.__game.save.data.loadout.slots.join(','))) === 'medkit,plate_pack', 'Sarf yuvaları kayda yazıldı (medkit, plate_pack)');
  check(/İlk Yardım Kiti ×2/.test(await page.textContent('#loadoutRoot .loSlot[data-slot="slot0"] b')), 'Yuva satırında taşınan adet (×2)');
  await page.screenshot({ path: join(shots, '18-loadout-kit.png') });
  // Gerçek ad ayarı kapalı → kurgusal adlar (kart, ayrıntı); açınca geri gelir
  const fict = await page.evaluate(() => {
    const g = window.__game;
    g.settings.realNames = false;
    g.applySettings();
    g.menus.loadoutScreen.slot = { id: 'primary', label: 'Ana silah', kind: 'weapon' };
    g.menus.loadoutScreen.render();
    const names = [...document.querySelectorAll('#loadoutRoot .loCard b')].map((b) => b.textContent);
    g.settings.realNames = true;
    g.applySettings();
    g.menus.loadoutScreen.render();
    return { names, back: document.querySelector('#loadoutRoot .loCard[data-id="sniper"] b').textContent };
  });
  check(fict.names.includes('AR-7 Vanguard') && fict.names.includes('MR-82 Marret') && fict.back === 'Barrett M82A1', `realNames kapalıyken kurgusal adlar (${fict.names.slice(0, 3).join(', ')}), açınca gerçek`);
  await page.click('#btnDeploy');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => (window.__game.input.lockFailed = true));
  const hud = await page.evaluate(() => ({ shown: !document.getElementById('kit').hidden, slots: [...document.querySelectorAll('#kit .kslot:not([hidden]) b')].map((b) => b.textContent), keys: [...document.querySelectorAll('#kit .kslot kbd')].map((k) => k.textContent) }));
  check(hud.shown && hud.slots.join(',') === '×2,×3' && hud.keys.join(',') === '4,5', `HUD'da sarf yuvaları (${hud.keys.join('/')} → ${hud.slots.join(' ')})`);
  // Süreli kullanım: oyun saati yazılımsal GPU'da yavaş, süre doğrudan ilerletilir
  const use = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const idle = { pressed: () => false, isDown: () => false };
    const fire = { pressed: (a) => a === 'fire', isDown: () => false };
    P.health.hp = 40;
    g.kit.use(0);
    const started = !!g.kit.using && P.usingItem;
    g.kit.update(1, fire, true); // ateş → iptal, harcanmaz
    const cancelled = !g.kit.using && P.health.hp === 40 && g.save.data.inventory.consumables.medkit === 2;
    g.kit.use(0);
    g.kit.update(3.05, idle, true);
    const healed = P.health.hp;
    P.armor.body.points = 10;
    g.kit.use(1);
    g.kit.update(2.05, idle, true);
    const full = { pts: P.armor.body.points, msg: document.getElementById('message').textContent };
    P.health.hp = P.health.max;
    g.kit.use(0); // can dolu → başlamaz
    return { started, cancelled, healed, full, notStarted: !g.kit.using, inv: { ...g.save.data.inventory.consumables }, hud: [...document.querySelectorAll('#kit .kslot b')].map((b) => b.textContent).join(',') };
  });
  check(use.started && use.cancelled, 'İlk yardım başladı (silah indi); ateş edince iptal oldu, harcanmadı');
  check(use.healed === 90 && use.inv.medkit === 1, `İlk Yardım Kiti 3 sn'de +50 can (40 → ${use.healed}), envanterde ${use.inv.medkit} kaldı`);
  check(use.full.pts === 50 && use.inv.plate_pack === 2, `Zırh Plakası +50 ZP, azamide durdu (10 → ${use.full.pts}), envanterde ${use.inv.plate_pack}`);
  check(use.notStarted && use.hud === '×1,×2', `Can doluyken kit kullanılmaz; HUD adetleri güncel (${use.hud})`);
  // Tuşla kullanım (4; 3 bıçağındır)
  await page.evaluate(() => (window.__game.player.health.hp = 50));
  await page.keyboard.press('Digit4');
  await waitGame(page, 0.05);
  check(await page.evaluate(() => !!window.__game.kit.using), '4 tuşu sarf yuvası 1’i kullandı');
  // Sis bombası: görüşü keser, mermi/patlama yolunu kesmez
  const smoke = await page.evaluate(() => {
    const g = window.__game;
    const V = g.player.pos.constructor;
    const at = g.player.pos.clone().add(new V(0, 0, -8));
    g.grenades.spawn(at.clone().setY(0.2), new V(0, 0, 0), 0.01, 'player', 'smoke');
    g.grenades.update(0.05);
    const opened = g.world.smokes.length;
    g.grenades.update(2.5);
    const a = at.clone().add(new V(0, 1.5, 7));
    const b = at.clone().add(new V(0, 1.5, -7));
    const r = { opened, density: g.world.smokes[0]?.density, see: g.world.canSee(a, b), los: g.world.lineOfSight(a, b) };
    for (let i = 0; i < 20; i++) g.grenades.update(1);
    r.gone = g.world.smokes.length === 0 && g.world.canSee(a, b) === r.los;
    return r;
  });
  check(smoke.opened === 1 && smoke.density === 1 && !smoke.see && smoke.los, `Sis bulutu görüşü kesti (yoğunluk ${smoke.density}), duvar hattı açık`);
  check(smoke.gone, '15 sn sonra sis dağıldı, görüş geri geldi');
  await page.screenshot({ path: join(shots, '18b-kit-hud.png') });
  await page.close();

  // Telefon (yatay): teçhizat ekranı sığıyor, görevde sarf düğmesi dokununca çalışıyor
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx);
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
      localStorage.setItem('demirsafak.progress.v1', JSON.stringify({ unlocked: 6, best: {} }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[loadout-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  await mp.evaluate(() => {
    const g = window.__game;
    g.save.update((d) => {
      d.inventory.consumables.medkit = 2;
      d.loadout.slots = ['medkit', null];
    }, { now: true });
  });
  await mp.tap('#btnPlay');
  await mp.tap('#diffList .diff:nth-child(2)');
  await mp.tap('#levelList .lvl:nth-child(1)');
  await mp.tap('#btnBriefNext');
  await mp.waitForFunction(() => document.querySelectorAll('#loadoutRoot .loImg.ready').length >= 6, null, { timeout: 60000 }).catch(() => {});
  await sleep(400);
  await mp.screenshot({ path: join(shots, '18c-loadout-mobile.png') });
  const fit = await mp.evaluate(() => {
    const b = document.getElementById('btnDeploy').getBoundingClientRect();
    const d = document.querySelector('#loadoutRoot .loDetail').getBoundingClientRect();
    // Ayrıntı paneli kartların yanında (aşağı kaymadan görünür), en az bir kart sırası tam görünür
    return { over: document.scrollingElement.scrollWidth - innerWidth, deploy: b.bottom <= innerHeight + 1 && b.right <= innerWidth + 1, detail: d.width > 180 && d.right <= innerWidth + 1 && d.top < innerHeight / 2 };
  });
  check(fit.over <= 1 && fit.detail, `Telefonda teçhizat ekranı yatayda sığıyor (taşma ${fit.over} px, ayrıntı paneli görünür)`);
  await mp.tap('#btnDeploy');
  await mp.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  const tb = await mp.evaluate(() => ({ one: !document.getElementById('tbItem1').hidden, two: !document.getElementById('tbItem2').hidden, n: document.querySelector('#tbItem1 b')?.textContent }));
  check(tb.one && !tb.two && tb.n === '2', `Dokunmatikte dolu yuvanın düğmesi var, boşun yok (adet ${tb.n})`);
  await mp.evaluate(() => (window.__game.player.health.hp = 40));
  await mp.tap('#tbItem1');
  await mp.waitForFunction(() => !!window.__game.kit.using, null, { timeout: 15000 }).catch(() => {});
  check(await mp.evaluate(() => !!window.__game.kit.using), 'Sarf düğmesine dokununca ilk yardım başladı');
  await mp.screenshot({ path: join(shots, '18d-kit-touch.png') });
  await mctx.close();

  // Silah modifiye (kullanıcı isteği "silahları modifiye edebilelim"): teçhizatta MODİFİYE → eklenti al ve tak →
  // görevde silah eklentili (şarjör, ses, büyütme), görünümde parçalar, nişanda optik
  const gp = await openPage('standalone');
  await gp.evaluate(() => {
    const g = window.__game;
    g.economy.set(20000);
    g.save.update((d) => (d.loadout.primary = 'ak74'), { now: true });
    g.menus.loadoutScreen.open('Teçhizat');
  });
  await gp.evaluate(() => document.querySelector('.loSlot[data-slot="primary"]').click());
  await gp.evaluate(() => document.getElementById('loModify').click());
  await gp.waitForFunction(() => !document.getElementById('gunsmithRoot').hidden, null, { timeout: 15000 }).catch(() => {});
  const gs0 = await gp.evaluate(() => ({
    cats: [...document.querySelectorAll('#gunsmithRoot .gsCat')].map((b) => `${b.dataset.cat}${b.disabled ? '-' : ''}`),
    cards: document.querySelectorAll('#gunsmithRoot .gsCard').length,
    stats: document.querySelectorAll('#gunsmithRoot .gsStat').length,
  }));
  // İlk kategori nişangâh: kolimatörler, prizma ve dürbünler (kullanıcı isteği "bir sürü dürbün olsun")
  check(gs0.cats.length === 6 && gs0.cards >= 13 && gs0.stats === 6, `MODİFİYE ekranı: ${gs0.cats.join(', ')}; nişangâhta ${gs0.cards} kart, 6 çubuk`);
  // Namlu ucu → susturucu: satın al ve tak (düğmeyle)
  await gp.evaluate(() => document.querySelector('.gsCat[data-cat="muzzle"]').click());
  await gp.evaluate(() => document.querySelector('.gsCard[data-att="muz_suppressor"]').click());
  const before = await gp.evaluate(() => ({ kr: window.__game.economy.credits, btn: document.getElementById('gsAct')?.textContent }));
  await gp.evaluate(() => document.getElementById('gsAct').click());
  // Kalanlar doğrudan kurallarla (aynı yol)
  const gs1 = await gp.evaluate(() => {
    const g = window.__game;
    for (const id of ['opt_acog', 'mag_extended', 'ub_vertical', 'camo_gold']) g.gunsmith.buyAndEquip('ak74', id);
    g.menus.loadoutScreen.gunsmith.render();
    return { kr: g.economy.credits, mods: g.gunsmith.modsFor('ak74'), equipped: document.querySelector('.gsCat[data-cat="muzzle"] b').textContent };
  });
  check(/Satın al/.test(before.btn || '') && gs1.kr < before.kr && gs1.mods.muzzle === 'muz_suppressor' && gs1.equipped === 'Susturucu' && Object.keys(gs1.mods).length === 5,
    `Eklentiler satın alındı ve takıldı (${Object.values(gs1.mods).join(', ')}; ${before.kr} → ${gs1.kr} KR)`);
  await gp.screenshot({ path: join(shots, '18e-gunsmith.png') });
  await gp.evaluate(() => document.getElementById('gsBack').click());
  await gp.evaluate(() => window.__game.startMode('mission', 'easy', 1));
  await gp.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await gp.waitForFunction(() => window.__game.viewmodel.models.ak74?.glb, null, { timeout: 60000, polling: 100 }).catch(() => {});
  const gs2 = await gp.evaluate(() => {
    const g = window.__game;
    const w = g.weapons.owned.ak74;
    const m = g.viewmodel.models.ak74;
    const parts = m?.attGroup ? m.attGroup.children.length : 0;
    const optic = m?.attGroup?.children.find((c) => c.type === 'Group' && c.visible);
    let gold = false;
    m?.root.traverse((o) => {
      if (o.isMesh && o.material?.userData?.camoBase && o.material.metalness > 0.9) gold = true;
    });
    // Kamuflaj eklentilere de sürülür (lastik ve cam hariç)
    let attGold = 0;
    let attRubber = 0;
    m?.attGroup?.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material?.userData?.camoBase && o.material.metalness > 0.9) attGold++;
      if (o.material?.userData?.noCamo) attRubber++;
    });
    return { mag: w.mag, magSize: w.data.magSize, sound: w.data.sound, fov: w.data.ads.fovMult, parts, optic: !!optic, gold, attGold, attRubber, sight: m && +(m.sight.y - m.sightBase.y).toFixed(3) };
  });
  check(gs2.magSize === 45 && gs2.mag === 45 && gs2.sound === 'suppressed' && gs2.fov === 0.55 && gs2.parts >= 4 && gs2.optic && gs2.gold && gs2.attGold >= 5 && gs2.attRubber >= 1,
    `Görevde eklentili silah: şarjör ${gs2.mag}, ses ${gs2.sound}, büyütme ×${gs2.fov}, görünümde ${gs2.parts} parça, optik ve altın kaplama (eklentilerde ${gs2.attGold} boyalı, ${gs2.attRubber} lastik/vida boyasız)`);
  await gp.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    g.player.adsT = 1;
  });
  await gp.mouse.move(640, 360);
  await gp.mouse.down({ button: 'right' });
  await sleep(1500);
  await gp.screenshot({ path: join(shots, '18f-gunsmith-ads.png') });
  await gp.mouse.up({ button: 'right' });
  // Dürbün eklentisi: aynı silahta ACOG → 4× dürbün; nişanda dürbün kaplaması (model gizli) ve duplex işaret
  await gp.evaluate(() => {
    const g = window.__game;
    g.gunsmith.buyAndEquip('ak74', 'opt_scope4');
    g.weapons.reset(g.mission.defaultLoadout());
    g.player.adsT = 1;
  });
  await gp.mouse.down({ button: 'right' });
  const sc = await gp.waitForFunction(() => window.__game.viewmodel.scoped && !document.getElementById('scope').hidden, null, { timeout: 30000, polling: 100 })
    .then(() => gp.evaluate(() => ({ fov: window.__game.weapons.owned.ak74.data.ads.fovMult, lines: document.querySelectorAll('#scopeSvg line').length })))
    .catch(() => ({ fov: 0, lines: 0 }));
  await gp.screenshot({ path: join(shots, '18g-gunsmith-scope.png') });
  await gp.mouse.up({ button: 'right' });
  check(sc.fov === 0.31 && sc.lines >= 4, `Dürbün eklentisi: nişanda 4× kaplama (görüş ×${sc.fov}, ${sc.lines} kıl çizgisi)`);
  await gp.close();
}

// ---------------- Artifact sürümü ----------------
if (run('artifact')) {
console.log('Artifact sürümü (dist/artifact.html)');

  const page = await openPage('artifact');
  await sleep(800);
  check((await state(page)) === 'menu', 'CDN three.js ile menü açıldı');
  check(await page.evaluate(() => document.getElementById('loading').hidden), 'Yükleme ekranı kapandı');
  // Menü arka planı görev haritasıdır: hazır helikopter yan dosyadan indiyse sahnenin altında bekler
  const hp = await page.evaluate(() => ({ prop: !!window.__game.mission.heliSpare?.prop, credit: document.querySelector('#propCredits p')?.textContent || '' }));
  check(hp.prop && /CC-BY-4\.0/.test(hp.credit), `Helikopter modeli yan dosyadan yüklendi, atfı Lisanslar ekranında ("${hp.credit.slice(0, 48)}…")`);
  // Emeği geçenler yalnız iki rol ve iki isim; model atıfları ayrı Lisanslar ekranında
  await page.evaluate(() => document.getElementById('btnCredits').click());
  const cr = await page.evaluate(() => ({
    shown: !document.getElementById('creditsScreen').hidden,
    roles: [...document.querySelectorAll('#creditsScreen .creditRole')].map((r) => `${r.querySelector('span').textContent}: ${r.querySelector('b').textContent}`),
    paras: document.querySelectorAll('#creditsScreen p, #creditsScreen #propCredits').length,
  }));
  check(cr.shown && cr.roles.join(' | ') === 'Tasarım: Tarık Kerem Öz | Yazılım ve işleyiş: Ömer İlerisoy' && cr.paras === 0, `Emeği geçenler: yalnız iki isim (${cr.roles.join(' | ')})`);
  await page.screenshot({ path: join(shots, '30-credits.png') });
  await page.evaluate(() => document.getElementById('btnLicenses').click());
  const lic = await page.evaluate(() => ({ shown: !document.getElementById('licenseScreen').hidden, text: document.getElementById('propCredits').textContent }));
  check(lic.shown && /Konteynerler: "containers estilo ps1\/ps2" — PauloWardson, Sketchfab \(CC-BY-4\.0\)/.test(lic.text) && /Ağaçlar:/.test(lic.text), 'Lisanslar düğmesi atıf ekranını açtı (konteyner, ağaç, helikopter, silahlar)');
  await page.evaluate(() => document.querySelector('#licenseScreen [data-back]').click());
  check(await page.evaluate(() => !document.getElementById('creditsScreen').hidden), 'Lisanslar → Geri emeği geçenlere döndü');
  await page.evaluate(() => document.querySelector('#creditsScreen [data-back]').click());
  await page.evaluate(() => window.__game.startMode('range', 'normal'));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  check(await page.evaluate(() => window.__game.enemies.list.length > 0 && window.__game.enemies.list.every((e) => !!e.model.bones)), 'Asker modeli yan dosyadan yüklendi (iskeletli)');
  await page.waitForFunction(() => window.__game.viewmodel.models.kt9?.glb, null, { timeout: 60000 }).catch(() => {});
  const wt = await page.evaluate(() => {
    let n = 0;
    window.__game.viewmodel.models.kt9?.root.traverse((o) => {
      if (o.isMesh && o.material.map?.image && !o.material.transparent) n++;
    });
    return n;
  });
  check(wt > 0, `Sketchfab silahı ve dokuları yan dosyalardan yüklendi (KT-9, ${wt} dokulu parça)`);
  await page.waitForFunction(() => !['idle', 'loading'].includes(window.__game.physics.status), null, { timeout: 60000, polling: 200 }).catch(() => {});
  const aph = await page.evaluate(() => window.__game.physics.stats());
  check(aph.status === 'ready' && aph.ready && aph.statics > 0, `Fizik motoru CDN'den yüklendi, harita bağlandı (${JSON.stringify(aph)})`);
  check(await page.evaluate(async () => window.__game.pwa === null && (await navigator.serviceWorker.getRegistrations()).length === 0), 'Artifact sürümü hizmet çalışanı kaydetmiyor (PWA yalnız dist/pwa)');
  await page.close();
}
if (run('artifact')) {
  // jsDelivr yanıt vermezse unpkg'den açılmalı
  const page = await openPage('artifact', 'low', { cdnFail: ['jsdelivr'] });
  check((await state(page)) === 'menu', 'jsDelivr kapalıyken unpkg yedeğiyle açıldı');
  await page.close();
}
if (run('artifact')) {
  // İki CDN de yoksa yükleme ekranı nedenini yazmalı (sonsuza dek asılı kalmamalı)
  const before = errors.length;
  const page = await openPage('artifact', 'low', { cdnFail: ['jsdelivr', 'unpkg'], noWait: true });
  await page.waitForSelector('#ldErr:not([hidden])', { timeout: 30000 });
  const msg = await page.textContent('#ldErrTitle');
  check(/indirilemedi/.test(msg), `Grafik kütüphanesi inmezse hata ekranı çıktı ("${msg}")`);
  check(await page.isVisible('#ldRetry'), 'Hata ekranında "Tekrar dene" düğmesi var');
  await page.screenshot({ path: join(shots, '10-load-error.png') });
  errors.length = before; // bu sayfadaki beklenen hatalar sayılmaz
  await page.close();
}

// Dokunmatik düzen (telefon)
if (run('mobile')) {
console.log('Telefon görünümü');

  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  await seedName(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[mobile] pageerror: ${e.message}`));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await page.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu', null, { timeout: 30000 });
  await sleep(800);
  await page.screenshot({ path: join(shots, '11-mobile-menu.png') });
  await page.tap('#btnRange');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 });
  await sleep(1200);
  check(await page.isVisible('#tbFire'), 'Dokunmatik kontroller görünüyor');
  // Grafik belleği doldu (gpuGuard.js): siyah ekran yerine bilgi perdesi, doku kademesi iner, bağlam dönünce
  // gölgelendiriciler yeniden derlenir ve perde kalkar (yeniden açılış zamanlayıcısı iptal)
  const gpu0 = await page.evaluate(() => ({ safe: window.__game.settings.gpuSafe | 0, cap: window.__game.textureCap() }));
  await page.evaluate(() => window.__game.renderer.forceContextLoss());
  await page.waitForFunction(() => !document.getElementById('gpuLost').hidden, null, { timeout: 10000 }).catch(() => {});
  const gpu1 = await page.evaluate(() => ({ shown: !document.getElementById('gpuLost').hidden, text: document.getElementById('gpuLostText').textContent, safe: window.__game.settings.gpuSafe, cap: window.__game.textureCap(), lost: window.__game.gpu.lost }));
  await page.evaluate(() => window.__game.renderer.forceContextRestore());
  await page.waitForFunction(() => document.getElementById('gpuLost').hidden && !window.__game.gpu.lost, null, { timeout: 60000, polling: 100 }).catch(() => {});
  await sleep(600);
  const gpu2 = await page.evaluate(() => ({ hidden: document.getElementById('gpuLost').hidden, lost: window.__game.gpu.lost, calls: window.__game.renderer.info.render.calls, ctx: !window.__game.renderer.getContext().isContextLost() }));
  check(gpu1.shown && gpu1.lost && gpu1.safe === gpu0.safe + 1 && gpu1.cap > 0 && (gpu0.cap === 0 || gpu1.cap <= gpu0.cap) && gpu2.hidden && !gpu2.lost && gpu2.ctx && gpu2.calls > 0,
    `Görüntü kararınca bilgi perdesi ("${gpu1.text.slice(0, 40)}…"), doku sınırı ${gpu0.cap || 'yok'} → ${gpu1.cap} px, bağlam dönünce perde kalktı, ${gpu2.calls} çizim`);
  await page.evaluate(() => {
    const g = window.__game;
    g.settings.gpuSafe = 0;
    g.applySettings();
    // Bağlam düşünce görev duraklar (oyuncu körken ölmesin): sonraki denetimler oyun sürerken
    if (g.state === 'paused') g.resume();
  });
  // Dünya ölçekli hedefe, eller ve silah tuvale tam cihaz çözünürlüğünde çizilir
  const pr = await page.evaluate(() => ({ canvas: window.__game.renderer.getPixelRatio(), world: window.__game.worldPR, rt: !!window.__game.worldRT, q: window.__game.renderQuality }));
  check(pr.canvas === 2 && pr.world < pr.canvas && pr.rt, `Telefonda eller/silah tam çözünürlükte (${pr.canvas}×), dünya ölçekli (${pr.world.toFixed(2)}×, ${pr.q})`);
  // Son işlem (postfx.js): parlama zinciri, renk düzeni ve büyütülen dünyada keskinleştirme; ayardan kapanınca
  // parlama ve renk düzeni gider, dünya ölçekli kaldığı için ara hedef ve keskinleştirme kalır
  const post = await page.evaluate(() => {
    const g = window.__game;
    const P = g.post;
    const on = { levels: P.levels.length, bloom: 'BLOOM' in P.final.defines, grade: 'GRADE' in P.final.defines, sharpen: P.final.uniforms.sharpen.value, cap: g.fpsCap, auto: g.autoRes };
    g.settings.postFx = false;
    g.applySettings();
    const off = { levels: P.levels.length, bloom: 'BLOOM' in P.final.defines, grade: 'GRADE' in P.final.defines, rt: !!g.worldRT };
    g.settings.postFx = true;
    g.applySettings();
    return { on, off, back: P.levels.length };
  });
  check(post.on.levels >= 3 && post.on.bloom && post.on.grade && post.on.sharpen > 0 && !post.off.bloom && !post.off.grade && post.off.levels === 0 && post.off.rt && post.back === post.on.levels,
    `Telefonda son işlem: ${post.on.levels} kademeli parlama, renk düzeni, keskinleştirme ${post.on.sharpen.toFixed(2)}; ayardan kapanıp açılıyor`);
  check(post.on.cap === 60 && post.on.auto, `Telefonda kare sınırı otomatik 60, dünya çözünürlüğü uyarlanır (${post.on.cap})`);
  await page.screenshot({ path: join(shots, '12-mobile-play.png') });
  // NİŞAN dokunmatikte aç/kapa: bir dokunuşla nişanda kalır (parmak kalksa da), ikincisiyle çıkar
  const adsState = () => page.evaluate(() => ({ on: window.__game.player.adsToggle, t: window.__game.player.adsT, lit: document.getElementById('tbAds').classList.contains('latched') }));
  await page.tap('#tbAds');
  await waitGame(page, 0.6);
  const a1 = await adsState();
  check(a1.on && a1.lit && a1.t > 0.9, `NİŞAN'a bir dokunuş: parmak kalktı, nişanda kalıyor (adsT ${a1.t.toFixed(2)}, düğme yanık)`);
  await page.screenshot({ path: join(shots, '12b-mobile-ads.png') });
  await page.tap('#tbAds');
  await waitGame(page, 0.6);
  const a2 = await adsState();
  check(!a2.on && !a2.lit && a2.t < 0.1, `İkinci dokunuş nişandan çıkardı (adsT ${a2.t.toFixed(2)}, düğme söndü)`);
  await ctx.close();
}

// ---------------- PWA sürümü (dist/pwa, GitHub Pages) ----------------
if (run('pwa')) {
console.log('PWA sürümü (dist/pwa)');

  // GitHub Pages gibi: gh-pages dalının kökü (dist/pwa) depo adının alt yolunda sunulur (…/call-of-duty/).
  // sw.js'e eklenen bayt (swExtra) tarayıcıya yeni sürüm gibi görünür (güncelleme akışı denemesi)
  const site = join(root, 'dist/pwa');
  const BASE = '/call-of-duty/';
  const swFile = join(site, 'sw.js');
  let swExtra = '';
  const PMIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', ...MIME };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.startsWith(BASE) ? join(site, path.slice(BASE.length)) : '';
    if (file && path.endsWith('/')) file = join(file, 'index.html');
    if (!file || !file.startsWith(site) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end('yok');
    }
    let body = readFileSync(file);
    if (file === swFile && swExtra) body = Buffer.concat([body, Buffer.from(swExtra)]);
    res.writeHead(200, { 'content-type': PMIME[extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const swList = JSON.parse(readFileSync(swFile, 'utf8').match(/const FILES = (\[.*?\]);/)[1]);

  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  await seedName(ctx);
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
    } catch {
      /* depolama yok */
    }
    // İçerik güvenlik politikası (tools/build.mjs → withCsp) oyunun kendi işini engellememeli
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.effectiveDirective} ${e.blockedURI}`));
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[pwa] pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[pwa] console: ${m.text()}`);
  });
  const menuReady = () => page.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 90000 });

  // gh-pages kökü: Jekyll kapalı, oyun doğrudan sitenin kökünde açılır
  check(existsSync(join(site, '.nojekyll')) && !swList.includes('.nojekyll'), 'dist/pwa/.nojekyll var (Pages dosyaları olduğu gibi sunar), önbellek listesinde değil');
  await page.goto(`${origin}${BASE}`);
  await menuReady();

  const man = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]').href;
    const m = await (await fetch(href)).json();
    const sizes = [];
    for (const i of m.icons) {
      const img = new Image();
      img.src = new URL(i.src, href).href;
      await img.decode().catch(() => {});
      sizes.push({ want: i.sizes, got: `${img.naturalWidth}x${img.naturalHeight}`, purpose: i.purpose });
    }
    return { name: m.name, display: m.display, orientation: m.orientation, start: new URL(m.start_url, href).pathname, lang: m.lang, sizes };
  });
  check(man.name === 'Demir Şafak' && man.display === 'fullscreen' && man.orientation === 'landscape' && man.lang === 'tr', `Manifest: ${man.name}, ${man.display}, ${man.orientation}`);
  check(man.start === BASE, `Başlangıç adresi sitenin kökü (${man.start})`);
  await page.waitForFunction(() => !['idle', 'loading'].includes(window.__game.physics.status), null, { timeout: 60000, polling: 200 }).catch(() => {});
  const phys = await page.evaluate(() => ({ status: window.__game.physics.status, simd: window.__game.physics.simd }));
  check(phys.status === 'ready' && phys.simd && swList.includes('vendor/rapier-simd.js') && !swList.includes('vendor/rapier.js'), 'PWA: fizik motoru (Rapier SIMD) yüklendi, çevrimdışı önbellek listesinde (vendor/rapier-simd.js; düz derleme ilk kullanımda)');
  check(man.sizes.length >= 3 && man.sizes.every((s) => s.want === s.got) && man.sizes.some((s) => s.purpose === 'maskable'), `Simgeler doğru boyutta (${man.sizes.map((s) => `${s.got} ${s.purpose}`).join(', ')})`);

  // Hizmet çalışanı: açılış bitince kaydolur, tüm oyun dosyalarını önbelleğe alır ve sayfayı devralır
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 90000 });
  const sw = await page.evaluate(async () => {
    const keys = (await caches.keys()).filter((k) => k.startsWith('demirsafak-') && !k.endsWith('-fonts'));
    const n = keys.length ? (await (await caches.open(keys[0])).keys()).length : 0;
    const glb = performance.getEntriesByType('resource').filter((e) => /assets\/.*\.glb$/.test(e.name)).length;
    return { keys, n, glb, status: document.getElementById('pwaStatusText').textContent, state: window.__game.pwa?.state };
  });
  check(sw.keys.length === 1 && sw.n === swList.length, `Hizmet çalışanı ${sw.n}/${swList.length} dosyayı önbelleğe aldı (${sw.keys[0] || 'önbellek yok'})`);
  check(sw.glb >= 8, `Modeller gömülü değil, dosyadan indi (${sw.glb} GLB isteği)`);
  check(sw.state === 'ready' && /Çevrimdışı/.test(sw.status), `Menüde durum satırı: "${sw.status}"`);
  const cdp = await ctx.newCDPSession(page);
  const inst = await cdp.send('Page.getInstallabilityErrors').catch((e) => ({ installabilityErrors: [{ errorId: e.message }] }));
  // Playwright bağlamları gizli pencere sayılır; yeni Chromium bunu 'in-incognito' diye bildirir (sayfanın kusuru değil)
  const instErr = inst.installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  check(instErr.length === 0, `Tarayıcıya göre yüklenebilir${instErr.length ? ` (${instErr.map((e) => e.errorId).join(', ')})` : ''}`);

  // Yükleme düğmesi: tarayıcının yükleme istemi gelince görünür, basınca istemi açar
  check(!(await page.isVisible('#btnInstall')), 'Yükleme istemi yokken "Uygulama olarak yükle" gizli');
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    window.__prompted = 0;
    e.prompt = () => {
      window.__prompted++;
      return Promise.resolve();
    };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  check(await page.isVisible('#btnInstall'), 'Yükleme istemi gelince "Uygulama olarak yükle" göründü');
  await sleep(400);
  await page.screenshot({ path: join(shots, '13-pwa-menu.png') });
  await page.tap('#btnInstall');
  await page.waitForFunction(() => window.__prompted === 1, null, { timeout: 5000 }).catch(() => {});
  await sleep(200);
  check((await page.evaluate(() => window.__prompted)) === 1 && !(await page.isVisible('#btnInstall')), 'Düğme yükleme istemini açtı, kabulden sonra gizlendi');

  // Çevrimdışı: ağ kesikken sayfa önbellekten açılır, modeller ve dokular yine yüklenir
  await ctx.setOffline(true);
  // Yükleme isteminden hemen sonra yeniden yükleme ara sıra "ERR_ABORTED" ile kesiliyor (sayfa o anda başka bir
  // gezinmede); yükleme yine tamamlanır, beklenir
  await page.reload().catch(async (e) => {
    if (!/ERR_ABORTED|detached/.test(e.message)) throw e;
    await page.waitForLoadState('load');
  });
  await menuReady();
  const off = await page.evaluate(() => ({ status: document.getElementById('pwaStatusText').textContent, heli: !!window.__game.mission.heliSpare?.prop }));
  check(/Çevrimdışısın/.test(off.status) && off.heli, `Çevrimdışı açıldı: menü, helikopter modeli, "${off.status}"`);
  await page.evaluate(() => window.__game.startMode('range', 'normal'));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 90000 });
  await page.waitForFunction(() => window.__game.viewmodel.models.kt9?.glb, null, { timeout: 60000 }).catch(() => {});
  const offW = await page.evaluate(() => {
    let n = 0;
    window.__game.viewmodel.models.kt9?.root.traverse((o) => {
      if (o.isMesh && o.material.map?.image) n++;
    });
    return { n, soldiers: window.__game.enemies.list.length > 0 && window.__game.enemies.list.every((e) => !!e.model.bones) };
  });
  check(offW.n > 0 && offW.soldiers, `Çevrimdışı poligon: asker modeli ve Sketchfab silah dokuları önbellekten (${offW.n} dokulu parça)`);
  const csp = await page.evaluate(() => ({
    meta: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '',
    violations: window.__csp,
    physics: window.__game.physics.status,
  }));
  const scriptSrc = csp.meta.match(/script-src ([^;]*)/)?.[1] || '';
  check(
    /object-src 'none'/.test(csp.meta) && /frame-src 'none'/.test(csp.meta) && scriptSrc && !/'unsafe-inline'|'unsafe-eval'|https?:/.test(scriptSrc),
    'PWA: içerik güvenlik politikası var (yalnız kendi betikleri, satır içi ve dış betik yok, çerçeve/eklenti yok)',
  );
  check(csp.violations.length === 0 && csp.physics === 'ready', `PWA: politika oyunu, fizik motorunu (WebAssembly) ve modelleri engellemedi${csp.violations.length ? ` (${csp.violations.slice(0, 3).join(', ')})` : ''}`);
  await page.evaluate(() => window.__game.toMenu());
  await menuReady();

  // Güncelleme: sunucuda yeni sw.js → "Yeni sürüm hazır · Güncelle" → basınca sayfa yeni sürümle açılır
  await ctx.setOffline(false);
  swExtra = `\n// deneme ${Date.now()}\n`;
  await page.evaluate(() => window.__game.pwa.registration.update());
  await page.waitForSelector('#btnPwaUpdate:not([hidden])', { timeout: 90000 }).catch(() => {});
  const upd = await page.evaluate(() => ({ state: window.__game.pwa.state, text: document.getElementById('pwaStatusText').textContent }));
  check(upd.state === 'update', `Yeni sürüm bildirildi ("${upd.text}")`);
  await page.evaluate(() => (window.__oldPage = true));
  const nav = page.waitForEvent('framenavigated', { timeout: 60000 }).catch(() => null);
  await page.click('#btnPwaUpdate').catch(() => {});
  await nav;
  await menuReady();
  const after = await page.evaluate(async () => ({ old: !!window.__oldPage, waiting: !!(await navigator.serviceWorker.getRegistration())?.waiting, state: window.__game.pwa.state }));
  check(!after.old && !after.waiting && after.state === 'ready', `"Güncelle" sayfayı yeni sürümle yeniden açtı (${after.state})`);

  await ctx.close();
  server.close();
}

// ---------------- Mağaza uygulaması (dist/app, Capacitor kabuğunun içeriği) ----------------
if (run('app')) {
  console.log('Mağaza uygulaması (dist/app)');
  // Capacitor sayfayı https://localhost köküne koyar: burada da kökten sunulur
  const site = join(root, 'dist/app');
  // Capacitor'ın yerel sunucusu .js'yi JavaScript türüyle verir (fizik motoru vendor/rapier-simd.js modül olarak yüklenir)
  const AMIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.js': 'text/javascript', ...MIME };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(site, path === '/' ? 'index.html' : path.slice(1));
    if (!file.startsWith(site) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end('yok');
    }
    res.writeHead(200, { 'content-type': AMIME[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(ctx);
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
    } catch {
      /* depolama yok */
    }
  });
  // Uygulama dışarıya istek atmamalı (yazı tipleri yerel, gizlilik politikası): her dış istek kaydedilir
  const outside = [];
  ctx.on('request', (r) => {
    if (!r.url().startsWith(origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outside.push(r.url());
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[app] pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[app] console: ${m.text()}`);
  });
  await page.goto(`${origin}/`);
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 120000 });
  const a = await page.evaluate(async () => {
    await document.fonts.ready;
    const g = window.__game;
    return {
      pwa: g.pwa,
      manifest: !!document.querySelector('link[rel="manifest"]'),
      app: document.body.classList.contains('app'),
      native: !!g.native,
      font: document.fonts.check('900 24px "Big Shoulders Stencil Display"') && [...document.fonts].some((f) => f.family.includes('Big Shoulders') && f.status === 'loaded'),
      next: document.getElementById('lbNextSub').textContent,
    };
  });
  check(a.pwa === null && !a.manifest && a.app && a.native, 'Uygulama sürümü: manifest ve hizmet çalışanı yok, geri tuşu bağlı (body.app)');
  await page.waitForFunction(() => !['idle', 'loading'].includes(window.__game.physics.status), null, { timeout: 60000, polling: 200 }).catch(() => {});
  check((await page.evaluate(() => window.__game.physics.status)) === 'ready', 'Uygulamada fizik motoru yerel dosyadan yüklendi (vendor/rapier-simd.js)');
  check(a.font, 'Yazı tipleri uygulamanın içinden yüklendi (fonts/fonts.css)');
  check(outside.length === 0, `Açılışta dışarıya istek yok (${outside.slice(0, 3).join(', ') || 'yok'})`);
  check(/AK-74 Poyraz/.test(a.next) && /D-50 Kartal/.test(a.next) && !/Zenitco|Desert/.test(a.next), `Mağaza sürümünde kurgusal silah adları (${a.next})`);
  // Ayarlar: gerçek ad anahtarı yok, gizlilik bağlantısı, hesapsızken hesap satırı gizli
  await page.evaluate(() => window.__game.menus.openSettings());
  const s = await page.evaluate(() => ({
    real: document.getElementById('sRealNames').closest('.set').hidden,
    priv: document.getElementById('lnkPrivacy').href,
    acct: document.getElementById('setAccount').hidden,
  }));
  check(s.real && /privacy\.html$/.test(s.priv) && s.acct, `Ayarlar: gerçek ad anahtarı gizli, gizlilik bağlantısı (${s.priv}), hesap yokken silme satırı gizli`);
  check(existsSync(join(site, 'privacy.html')) && existsSync(join(root, 'dist/pwa/privacy.html')) && /Hesabı sil/.test(readFileSync(join(root, 'dist/pwa/privacy.html'), 'utf8')), 'Gizlilik politikası uygulamada ve Pages sürümünde (hesap silme yolu yazılı)');
  // Android geri tuşu = tarayıcı geçmişinde geri: Ayarlar → lobi, lobide uyarı, görevde duraklat / sürdür
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => window.__game.menus.current === 'menu', null, { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => window.__game.menus.current === 'menu'), 'Geri tuşu Ayarlar\'dan lobiye döndü');
  await page.waitForFunction(() => history.state?.dsGuard, null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => /Çıkmak için/.test(document.getElementById('menuNotice').textContent), null, { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => /Çıkmak için/.test(document.getElementById('menuNotice').textContent)), 'Lobide geri tuşu: "Çıkmak için geri tuşuna yeniden bas"');
  // Uyarı süresi geçince bekçi yeniden kurulur (tek basış uygulamayı kapatmasın)
  await page.waitForFunction(() => history.state?.dsGuard, null, { timeout: 10000 }).catch(() => {});
  check(await page.evaluate(() => !!history.state?.dsGuard), 'Uyarıdan sonra bekçi yeniden kuruldu');
  await page.evaluate(() => window.__game.startMode('range', 'normal'));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 120000 });
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: 10000 }).catch(() => {});
  const p1 = await page.evaluate(() => window.__game.state);
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 10000 }).catch(() => {});
  const p2 = await page.evaluate(() => window.__game.state);
  check(p1 === 'paused' && p2 === 'playing', `Görevde geri tuşu duraklatır, ikinci basış sürdürür (${p1} → ${p2})`);
  await ctx.close();
  server.close();
}

// ---------------- Oyuncu adı (çok oyunculu S1) ----------------
if (run('profile')) {
  console.log('Oyuncu adı');
  const page = await openPage('standalone', 'low', { name: null });
  const st = await page.evaluate(() => ({ screen: !document.getElementById('nameScreen').hidden, menu: !document.getElementById('menu').hidden, ok: document.getElementById('btnNameOk').disabled }));
  check(st.screen && !st.menu && st.ok, 'Ad yokken açılışta ad ekranı çıktı, Devam kapalı');
  const typeName = async (n) => {
    await page.fill('#nameInput', n);
    return page.evaluate(() => ({ disabled: document.getElementById('btnNameOk').disabled, hint: document.getElementById('nameHint').textContent }));
  };
  const short = await typeName('ab');
  const bad = await typeName('amk');
  const sym = await typeName('Kartal!');
  check(short.disabled && /En az 3/.test(short.hint) && bad.disabled && /kullanılamaz/.test(bad.hint) && sym.disabled, `Geçersiz adlar reddedildi ("${short.hint}", "${bad.hint}", "${sym.hint}")`);
  const good = await typeName('  Kartal   07 ');
  check(!good.disabled && /Kartal 07/.test(good.hint), `Geçerli ad kabul edildi (${good.hint})`);
  await page.screenshot({ path: join(shots, '30-name.png') });
  await page.press('#nameInput', 'Enter');
  const after = await page.evaluate(() => ({ menu: !document.getElementById('menu').hidden, hello: document.getElementById('menuHelloName').textContent, saved: window.__game.save.data.profile.name }));
  check(after.menu && after.hello === 'Kartal 07' && after.saved === 'Kartal 07', `Ad kaydedildi, menüde selam: "${after.hello}"`);
  // Chromium localStorage yazımını tarayıcı sürecine eşzamansız iletir: kayıttan milisaniyeler sonra yenilenen sayfa
  // (yük altında) eski kopyayı okuyabiliyordu. Oyuncu bu kadar hızlı yenilemez; kısa bekleme
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 60000 });
  const re = await page.evaluate(() => ({ screen: !document.getElementById('nameScreen').hidden, hello: document.getElementById('menuHelloName').textContent, menu: !document.getElementById('menu').hidden, saved: window.__game.save.data.profile?.name, visible: [...document.querySelectorAll('body > div, #app > div')].filter((e) => !e.hidden && e.offsetParent !== null && getComputedStyle(e).position === 'fixed').map((e) => e.id).filter(Boolean).slice(0, 8) }));
  check(!re.screen && re.hello === 'Kartal 07', `Sayfa yenilenince ad sürdü, ad ekranı yeniden çıkmadı${!re.screen && re.hello === 'Kartal 07' ? '' : ` ${JSON.stringify(re)}`}`);
  // Menüdeki "değiştir": vazgeç düğmesi var, yeni ad kaydedilir
  await page.click('#btnMenuName');
  const ch = await page.evaluate(() => ({ cancel: !document.getElementById('btnNameCancel').hidden, val: document.getElementById('nameInput').value }));
  await typeName('Bozkurt');
  await page.click('#btnNameOk');
  const ch2 = await page.evaluate(() => ({ hello: document.getElementById('menuHelloName').textContent, menu: !document.getElementById('menu').hidden }));
  check(ch.cancel && ch.val === 'Kartal 07' && ch2.menu && ch2.hello === 'Bozkurt', 'Menüden ad değiştirildi (Vazgeç düğmesi görünür)');
  // Telsizde komutanın satırı oyuncunun adıyla
  await page.evaluate(() => window.__game.startMode('mission', 'normal', 1));
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 90000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.input.lockFailed = true;
    g.commands.issue('HOLD', 'all', { inputMethod: 'shortcut' });
  });
  await waitGame(page, 1.5);
  const radio = await page.evaluate(() => window.__game.chat.lines.map((l) => l.el.textContent));
  check(radio.some((l) => l.startsWith('[Bozkurt → ')), `Telsizde ad görünüyor (${radio.find((l) => l.startsWith('[Bozkurt')) || radio.slice(-2).join(' | ')})`);
  await page.close();
  // Telefonda ad ekranı sığar
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[profile-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 90000 });
  const fit = await mp.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    const a = r('nameInput');
    const b = r('btnNameOk');
    return { screen: !document.getElementById('nameScreen').hidden, inView: a.top >= 0 && b.bottom <= innerHeight && a.right <= innerWidth && b.height >= 36 };
  });
  await mp.screenshot({ path: join(shots, '30-name-mobile.png') });
  check(fit.screen && fit.inView, 'Telefonda ad ekranı ekrana sığdı, düğme dokunmaya uygun');
  await mctx.close();
}

// ---------------- Çevrim içi: arkadaş isteği, bildirim, kabul, durum, parti (çok oyunculu S2–S3) ----------------
if (run('online')) {
  console.log('Çevrim içi: arkadaşlar, bildirimler, takım');
  // Sunucu ayrı süreçte, bellek içi veritabanıyla
  const PORT = 8792;
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'server/index.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: ':memory:', QUIET: '1' },
    stdio: 'ignore',
  });
  // Betik hata verip çıksa da sunucu süreci kalmasın
  process.on('exit', () => srv.kill());
  const base = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 50; i++) {
    const ok = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
    if (ok) break;
    await sleep(100);
  }
  const q = `?server=${encodeURIComponent(base)}`;
  // İkinci sayfa açılınca yazılımsal GPU'yu ilkiyle paylaşır: ilk kareleri ~30 sn sürebilir (tek sayfada yok)
  const online = (pg) => pg.waitForFunction(() => window.__game.social.status === 'online', null, { timeout: 90000, polling: 100 });
  const A = await openPage('online-A', 'low', { name: 'Ayla', query: q });
  const B = await openPage('online-B', 'low', { name: 'Barış', query: q });
  await Promise.all([online(A), online(B)]);
  const ids = await Promise.all([A, B].map((pg) => pg.evaluate(() => ({ ...window.__game.save.data.profile, hello: document.getElementById('menuHelloName').textContent }))));
  check(ids.every((p) => /^\d{4}$/.test(p.tag) && p.token && p.hello === `${p.name}#${p.tag}`), `İki oyuncu bağlandı, etiket aldı (${ids.map((p) => p.hello).join(', ')})`);
  // A: Çevrim içi → Oyuncu ara → "bar" → İstek gönder
  await A.click('#btnOnline');
  await A.click('.onTab[data-tab="search"]');
  await A.fill('#onSearchInput', 'bar');
  await A.waitForSelector('#onResults .onRow', { timeout: 60000 });
  const res = await A.evaluate(() => [...document.querySelectorAll('#onResults .onRow')].map((r) => r.textContent));
  check(res.length === 1 && /Barış/.test(res[0]) && /İstek gönder/.test(res[0]), `Arama "bar" → ${res.join(' | ')}`);
  await A.click('#onResults .onRow .btn.primary');
  await A.waitForFunction(() => /İstek gönderildi/.test(document.querySelector('#onResults .onRow')?.textContent || ''), null, { timeout: 60000, polling: 100 });
  // B: bildirim kartı, rozet, Kabul et
  // İki sayfa yazılımsal GPU'yu paylaşır: kare tabanlı bekleme yerine zaman aralıklı yoklama, uzun süre
  await B.waitForFunction(() => !!document.querySelector('#socialToasts .sToast[data-kind="friend_request"]'), null, { timeout: 60000, polling: 100 });
  const bt = await B.evaluate(() => ({ toast: document.querySelector('#socialToasts .sToast').textContent, badge: document.getElementById('onBadge').textContent, hidden: document.getElementById('onBadge').hidden }));
  check(/Ayla#\d{4} arkadaşlık isteği gönderdi/.test(bt.toast) && !bt.hidden && bt.badge === '1', `B'ye anında bildirim düştü ("${bt.toast.replace(/Kabul et|Reddet/g, '').trim()}"), rozet ${bt.badge}`);
  await B.screenshot({ path: join(shots, '31-friend-request.png') });
  await B.click('#socialToasts .sToast .btn.primary');
  await A.waitForFunction(() => !!document.querySelector('#socialToasts .sToast[data-kind="friend_accepted"]'), null, { timeout: 60000, polling: 100 });
  await A.click('.onTab[data-tab="friends"]');
  await A.waitForFunction(() => /Barış/.test(document.getElementById('onFriends').textContent) && !!document.querySelector('#onFriends .dot.menu'), null, { timeout: 60000, polling: 100 });
  check(true, "B kabul etti: A'ya kabul bildirimi geldi, Barış arkadaş listesinde çevrim içi (Menüde)");
  // B oyuna girer → A "Oyunda" görür
  await B.evaluate(() => window.__game.startMode('range', 'normal'));
  await A.waitForFunction(() => /Oyunda/.test(document.getElementById('onFriends').textContent) && !!document.querySelector('#onFriends .dot.playing'), null, { timeout: 60000 });
  check(true, 'B poligona girince A onu "Oyunda" gördü');
  // Takım: A davet eder, B oyundayken kartla katılır; A modu değiştirir, B'ye yansır
  await A.click('#onFriends .onRow .btn');
  const invMsg = await A.waitForFunction(() => /davet/.test(document.getElementById('onMsg').textContent) && document.getElementById('onMsg').textContent, null, { timeout: 60000, polling: 100 }).then((h) => h.jsonValue(), () => '');
  // B oyunda: yazılımsal GPU'da kareler çok yavaş, kare tabanlı bekleme/tıklama yerine zaman aralıklı yoklama.
  // Kart zamanında gelse de yoklama ağır karelerin arasına sıkışır: süre "Oyunda" beklemesiyle aynı (60 sn)
  const invT0 = Date.now();
  const invOk = await B.waitForFunction(() => !!document.querySelector('#socialToasts .sToast[data-kind="party_invite"]'), null, { timeout: 60000, polling: 100 }).then(() => true, () => false);
  check(invOk && /davet edildi/.test(invMsg), `Davet gitti ("${invMsg}"), B oyundayken kart çıktı (${((Date.now() - invT0) / 1000).toFixed(1)} sn)`);
  await B.evaluate(() => document.querySelector('#socialToasts .sToast[data-kind="party_invite"] .btn.primary').click());
  await A.waitForFunction(() => !document.getElementById('partyPanel').hidden && document.querySelectorAll('#ppMembers .onRow').length === 2, null, { timeout: 60000, polling: 100 });
  const pp = await A.evaluate(() => ({ count: document.getElementById('ppCount').textContent, lead: document.querySelector('#ppMembers .onRow').textContent, find: document.getElementById('btnPartyFind').disabled, note: document.getElementById('ppNote').textContent }));
  check(/2 kişi/.test(pp.count) && /Lider/.test(pp.lead) && !pp.find && /karışık oyuncularla/.test(pp.note), `Takım kuruldu: ${pp.count}; "Maç ara" lidere açık`);
  await A.click('.ppMode:nth-child(2)');
  // B oyunda (yazılımsal GPU'da çok yavaş kareler): öbür iki sayfalı beklemeler gibi uzun
  await B.waitForFunction(() => window.__game.social.party?.mode === 'dm', null, { timeout: 45000, polling: 100 });
  // B oyunda ve yavaş: bekleyen HTTP yanıtları da işlensin (eski parti görünümü yenisini ezmemeli)
  await waitGame(B, 0.5);
  const bMode = await B.evaluate(() => ({ mode: window.__game.social.party.mode, leaderId: window.__game.social.party.leader, me: window.__game.save.data.profile.id, members: window.__game.social.party.members.map((m) => m.name) }));
  const modeOk = bMode.mode === 'dm' && bMode.leaderId && bMode.leaderId !== bMode.me;
  check(modeOk, `Lider modu "Ölüm Maçı" yaptı, üyeye yansıdı${modeOk ? '' : ` ${JSON.stringify(bMode)}`}`);
  await A.screenshot({ path: join(shots, '32-party.png') });
  // B kapanınca A onu çevrim dışı görür
  await B.close();
  await A.waitForFunction(() => !!document.querySelector('#onFriends .dot.offline'), null, { timeout: 15000 });
  check(true, 'B kapanınca A onu çevrim dışı gördü');
  // Çevrim dışıyken gelen istek: açılışta rozet ve İstekler sekmesinde
  const aId = ids[0].id;
  const c = await fetch(`${base}/api/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Cem' }) }).then((r) => r.json());
  await A.evaluate(() => window.__game.social.stop());
  await fetch(`${base}/api/friends/request`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${c.token}` }, body: JSON.stringify({ id: aId }) });
  await A.evaluate(() => window.__game.social.start());
  await online(A);
  await A.click('.onTab[data-tab="requests"]');
  const req = await A.evaluate(() => ({ text: document.getElementById('onRequests').textContent, badge: document.getElementById('cntRequests').textContent }));
  check(/Cem/.test(req.text) && /Kabul et/.test(req.text) && req.badge === '1', `Çevrim dışıyken gelen istek açılışta bekliyordu (rozet ${req.badge})`);
  // Mağaza kuralları (App Store 1.2): satırdaki "⋯" → adı bildir; yeniden "⋯" → engelle (istek düşer, engelliler listesinde)
  await A.click('#onRequests .onRow .btn.more');
  await A.click('#onRequests .onRow .btn:has-text("Adı bildir")');
  await A.waitForFunction(() => /iletildi/.test(document.getElementById('onMsg').textContent), null, { timeout: 60000, polling: 100 }).catch(() => {});
  check(await A.evaluate(() => /iletildi/.test(document.getElementById('onMsg').textContent)), 'Oyuncu satırından uygunsuz ad bildirildi');
  await A.click('#onRequests .onRow .btn.more');
  await A.click('#onRequests .onRow .btn.danger');
  await A.waitForFunction(() => /Engellediklerin/.test(document.getElementById('onRequests').textContent), null, { timeout: 60000, polling: 100 }).catch(() => {});
  const blk = await A.evaluate(() => document.getElementById('onRequests').textContent);
  const cemSees = await fetch(`${base}/api/players?q=ayl`, { headers: { authorization: `Bearer ${c.token}` } }).then((r) => r.json());
  check(/Engeli kaldır/.test(blk) && !/Kabul et/.test(blk) && !cemSees.players.length, 'Engellenen oyuncunun isteği düştü, engelliler listesinde; o da aramada bulamıyor');
  // Ayarlar → Çevrim içi hesap → Hesabı sil (iki basış): sunucuda belirteç geçersiz, yeni hesap kendiliğinden açılmaz
  const oldToken = await A.evaluate(() => window.__game.save.data.profile.token);
  await A.evaluate(() => window.__game.menus.openSettings());
  check(await A.isVisible('#btnDeleteAccount'), 'Ayarlar\'da "Hesabı sil" görünüyor (sunucuda hesap var)');
  await A.click('#btnDeleteAccount');
  check(/Emin misin/.test(await A.textContent('#btnDeleteAccount')), 'İlk basış onay istiyor');
  await A.click('#btnDeleteAccount');
  await A.waitForFunction(() => /silindi/.test(document.getElementById('sAccountInfo').textContent), null, { timeout: 15000 }).catch(() => {});
  await sleep(1500);
  const del = await A.evaluate(() => ({ info: document.getElementById('sAccountInfo').textContent, token: window.__game.save.data.profile.token, status: window.__game.social.status, reason: window.__game.social.reason }));
  const gone = await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${oldToken}` } }).then((r) => r.status);
  check(/silindi/.test(del.info) && !del.token && del.reason === 'deleted' && gone === 401, `Hesap silindi (sunucu ${gone}, durum ${del.status}/${del.reason}), yeniden kayıt yok`);
  await A.close();
  // Telefon: çevrim içi ekranı taşmaz, düğmeler dokunmaya uygun
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx, 'Defne');
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[online-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href + q);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 90000 });
  await online(mp);
  await mp.tap('#btnOnline');
  await mp.tap('.onTab[data-tab="search"]');
  await mp.fill('#onSearchInput', 'cem');
  await mp.waitForSelector('#onResults .onRow', { timeout: 60000 });
  const fit = await mp.evaluate(() => {
    const sc = document.getElementById('onlineScreen');
    const btn = document.querySelector('#onResults .onRow .btn').getBoundingClientRect();
    return { overflow: sc.scrollWidth > sc.clientWidth + 1, btnOk: btn.right <= innerWidth && btn.height >= 36 };
  });
  await mp.screenshot({ path: join(shots, '33-online-mobile.png') });
  check(!fit.overflow && fit.btnOk, 'Telefonda çevrim içi ekranı yatay taşmadı, düğmeler dokunmaya uygun');
  await mctx.close();
  // Sunucu adresi yokken: hata yok, sunucusuz oda paneli; kendi sunucunun alanı kapalı ayrıntıda
  const N = await openPage('online-none');
  await N.click('#btnOnline');
  const none = await N.evaluate(() => ({
    off: !document.getElementById('onOff').hidden,
    status: window.__game.social.status,
    create: !document.getElementById('btnRoomCreate').hidden && !document.getElementById('partyPanel').hidden,
    box: document.getElementById('onServerBox').open,
    field: !!document.getElementById('onServerInput'),
  }));
  check(!none.off && none.status === 'off' && none.create && !none.box && none.field, `Sunucu adresi yokken: hata yok, "Oda kur" açık, sunucu alanı kapalı ayrıntıda`);
  await N.close();
  srv.kill();

  // Ev sunucusu (server/host.mjs): tünel adresi her açılışta değişir, veritabanı aynı kalır. Davet bağlantısı
  // (?sunucu=) sunucuyu kaydeder; yeni adres alana yapıştırılınca aynı hesapla (ad#etiket) bağlanılır
  const dbDir = mkdtempSync(join(tmpdir(), 'ds-home-'));
  const homeServer = (port) => {
    const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'server/index.js')], {
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_PATH: join(dbDir, 'ev.db'), SERVER_NAME: "Ömer'in sunucusu", QUIET: '1' },
      stdio: 'ignore',
    });
    process.on('exit', () => p.kill());
    return p;
  };
  const up = async (port) => {
    for (let i = 0; i < 50; i++) {
      if (await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false)) return true;
      await sleep(100);
    }
    return false;
  };
  let H = homeServer(8793);
  await up(8793);
  const E = await openPage('online-home', 'low', { name: 'Ece', query: `?sunucu=${encodeURIComponent('http://127.0.0.1:8793')}` });
  await online(E);
  await E.waitForFunction(() => /Bağlı: Ömer'in sunucusu/.test(document.getElementById('onSrvText').textContent), null, { timeout: 60000, polling: 100 });
  const e1 = await E.evaluate(() => ({
    screen: window.__game.menus.current,
    saved: window.__game.settings.serverUrl,
    stored: JSON.parse(localStorage.getItem('demirsafak.save')).settings.serverUrl,
    search: location.search,
    state: document.getElementById('onSrvText').textContent,
    copy: !document.getElementById('btnSrvCopy').hidden,
    who: window.__game.social.me(),
    id: window.__game.save.data.profile.id,
  }));
  check(e1.screen === 'onlineScreen' && e1.saved === 'http://127.0.0.1:8793' && e1.stored === e1.saved && !/sunucu=/.test(e1.search), `Davet bağlantısı sunucuyu kaydetti, Çevrim içi ekranı açıldı ("${e1.state}")`);
  await E.screenshot({ path: join(shots, '34-home-server.png') });
  // Sunucu yeniden açıldı: yeni adres (port), aynı veritabanı → davetin tamamı alana yapıştırılır
  H.kill();
  await E.waitForFunction(() => window.__game.social.status !== 'online', null, { timeout: 15000, polling: 100 });
  const lost = await E.evaluate(() => document.getElementById('onOffTitle').textContent);
  H = homeServer(8794);
  await up(8794);
  await E.fill('#onServerInput', `https://ilerisoyomer34-coder.github.io/call-of-duty/?sunucu=http://127.0.0.1:8794`);
  await E.click('#onServerForm button[type="submit"]');
  await online(E);
  const e2 = await E.evaluate(() => ({ who: window.__game.social.me(), id: window.__game.save.data.profile.id, url: window.__game.settings.serverUrl, input: document.getElementById('onServerInput').value }));
  check(e2.id === e1.id && e2.who === e1.who && e2.url === 'http://127.0.0.1:8794' && e2.input === e2.url, `Yeni adresle aynı hesap: ${e2.who} (kopunca "${lost}")`);
  // Geçersiz metin reddedilir, adres değişmez
  await E.fill('#onServerInput', 'merhaba');
  await E.click('#onServerForm button[type="submit"]');
  const bad = await E.evaluate(() => ({ text: document.getElementById('onSrvText').textContent, bad: document.querySelector('.onSrvState').classList.contains('bad'), url: window.__game.settings.serverUrl }));
  check(bad.bad && /sunucu bağlantısı değil/.test(bad.text) && bad.url === 'http://127.0.0.1:8794', `Geçersiz bağlantı reddedildi ("${bad.text}")`);
  // Kapalı sunucu (bilgisayar kapalı ya da eski bağlantı)
  await E.fill('#onServerInput', 'http://127.0.0.1:8795');
  await E.click('#onServerForm button[type="submit"]');
  await E.waitForFunction(() => window.__game.social.status === 'error', null, { timeout: 15000, polling: 100 });
  const closed = await E.evaluate(() => ({ title: document.getElementById('onOffTitle').textContent, text: document.getElementById('onOffText').textContent }));
  check(/Sunucu kapalı/.test(closed.title) && /yeni bağlantıyı iste/.test(closed.text), `Kapalı sunucu: "${closed.title}"`);
  await E.fill('#onServerInput', 'http://127.0.0.1:8794');
  await E.click('#onServerForm button[type="submit"]');
  await online(E);
  check((await E.evaluate(() => window.__game.save.data.profile.id)) === e1.id, 'Geri dönünce yine aynı hesap');
  await E.close();
  H.kill();
  rmSync(dbDir, { recursive: true, force: true });
}

// ---------------- Çevrim içi maç: deneme odası, tahmin, aralama, hızlı maç, botlar (S4–S6) ----------------
if (run('netplay')) {
  console.log('Çevrim içi maç: deneme odası, hızlı maç, botlar');
  const PORT = 8793;
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'server/index.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: ':memory:', QUIET: '1', MATCH_SEARCH_SEC: '1', MATCH_WARMUP: '40', MATCH_TIME: '160' },
    stdio: 'ignore',
  });
  process.on('exit', () => srv.kill());
  const base = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 50; i++) {
    const ok = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
    if (ok) break;
    await sleep(100);
  }
  const q = `?server=${encodeURIComponent(base)}`;
  const online = (pg) => pg.waitForFunction(() => window.__game.social.status === 'online', null, { timeout: 30000 });
  // Oyundaki sayfa yazılımsal GPU'da yavaş: kare beklemesi yerine sık yoklama
  const until = (pg, fn, arg, ms = 60000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 100 });
  const A = await openPage('net-A', 'low', { name: 'Kaan', query: q });
  const B = await openPage('net-B', 'low', { name: 'Lale', query: q });
  await Promise.all([online(A), online(B)]);
  // Arkadaşlık ve takım: sosyal istemcinin kendi çağrılarıyla (arayüz akışı "online" bölümünde)
  const bId = await B.evaluate(() => window.__game.save.data.profile.id);
  await A.evaluate(async (id) => window.__game.social.request(id), bId);
  await until(B, () => window.__game.social.lists.incoming.length === 1);
  await B.evaluate(async () => window.__game.social.respond(window.__game.social.lists.incoming[0].id, true));
  await until(A, () => window.__game.social.lists.friends.some((f) => f.status === 'menu'));
  await A.evaluate(async (id) => window.__game.social.invite(id), bId);
  await until(B, () => window.__game.social.invites.length === 1);
  await B.evaluate(async () => window.__game.social.respondInvite(window.__game.social.invites[0].id, true));
  await until(A, () => window.__game.social.party?.members.length === 2);
  // Takımsız oyun paneli de görünür: deneme odası ve maç ara lidere açık
  await A.click('#btnOnline');
  const panel = await A.evaluate(() => ({ title: document.getElementById('ppTitle').textContent, find: document.getElementById('btnPartyFind').disabled, sandbox: document.getElementById('btnSandbox').disabled }));
  check(panel.title === 'Takım' && !panel.find && !panel.sandbox, 'Takım paneli: "Maç ara" ve "Deneme odası" lidere açık');
  // Deneme odası: lider açar, menüdeki üye kendiliğinden katılır
  await A.click('#btnSandbox');
  await Promise.all([A, B].map((pg) => until(pg, () => window.__game.state === 'playing' && window.__game.net?.me.alive, null, 90000)));
  const rooms = await Promise.all([A, B].map((pg) => pg.evaluate(() => ({ room: window.__game.net.welcome.room, mode: window.__game.net.welcome.mode, hud: !document.getElementById('matchHud').hidden, info: document.getElementById('mhInfo').textContent }))));
  check(rooms[0].room === rooms[1].room && rooms[0].mode === 'sandbox' && rooms.every((r) => r.hud), `Deneme odası ${rooms[0].room}: takım üyesi kendiliğinden katıldı ("${rooms[0].info}")`);
  // A yürür; B'nin ekranında A'nın modeli aynı yere gelir (aralama)
  const aStart = await A.evaluate(() => window.__game.player.pos.toArray());
  await A.keyboard.down('KeyW');
  await until(A, (p0) => Math.hypot(window.__game.player.pos.x - p0[0], window.__game.player.pos.z - p0[2]) > 2, aStart, 120000);
  await A.keyboard.up('KeyW');
  await sleep(2500);
  const aNow = await A.evaluate(() => ({ pos: window.__game.player.pos.toArray(), slot: window.__game.net.slot, err: window.__game.net.stats.predErr, corr: window.__game.net.stats.corrections, seq: window.__game.net.seq }));
  const follow = await until(B, ([slot, p]) => {
    const r = window.__game.net.remotes.map.get(slot);
    return r && r.hasPose && Math.hypot(r.pos.x - p[0], r.pos.z - p[2]) < 0.3 ? Math.hypot(r.pos.x - p[0], r.pos.z - p[2]) : false;
  }, [aNow.slot, aNow.pos], 30000).then((h) => h.jsonValue(), () => null);
  check(follow !== null, `B, A'nın yürüyüşünü gördü: A ${Math.hypot(aNow.pos[0] - aStart[0], aNow.pos[2] - aStart[2]).toFixed(1)} m yürüdü, B'deki model farkı ${follow === null ? '?' : (follow * 100).toFixed(1)} cm`);
  check(aNow.err < 0.01, `Tahmin: sunucuyla fark ${(aNow.err * 100).toFixed(2)} cm, ${aNow.seq} komutta ${aNow.corr} düzeltme`);
  // net_graph ve ağ benzetimi (Orta: gidiş-dönüş ≈ 100 ms eklenir)
  await A.evaluate(() => {
    window.__game.console.run('net_graph 2');
    window.__game.console.run('net_profile orta');
  });
  // Saat eşitleme son 8 ölçümün (saniyede bir) en iyi yarısının medyanını alır: yeni gecikme birkaç saniyede oturur
  await until(A, () => window.__game.net.clock.rtt >= 90, null, 30000).catch(() => {});
  await until(A, () => /tahmin farkı/.test(document.getElementById('netGraphText').textContent), null, 30000).catch(() => {});
  const ng = await A.evaluate(() => ({ text: document.getElementById('netGraphText').textContent, shown: !document.getElementById('netGraph').hidden, rtt: window.__game.net.clock.rtt, prof: window.__game.net.profileName }));
  const ngOk = ng.shown && /ping/.test(ng.text) && /tahmin farkı/.test(ng.text) && ng.prof === 'orta' && ng.rtt >= 90;
  check(ngOk, `net_graph açık; Orta benzetim (gidiş-dönüş +100 ms) açıkken ölçülen ping ${Math.round(ng.rtt)} ms${ngOk ? '' : ` ${JSON.stringify(ng)}`}`);
  await A.screenshot({ path: join(shots, '34-net-sandbox.png') });
  await A.evaluate(() => {
    window.__game.console.run('net_profile off');
    window.__game.console.run('net_graph 0');
  });
  // Odadan ayrıl → menü; olmayan odaya katılmak → Türkçe hata ekranı
  await Promise.all([A, B].map((pg) => pg.evaluate(() => window.__game.leaveOnline())));
  await Promise.all([A, B].map((pg) => until(pg, () => window.__game.state === 'menu' && !window.__game.net)));
  await A.evaluate(() => window.__game.startOnline({ room: 'ZZZZZZ', kind: 'match', mode: 'tdm' }));
  await until(A, () => !document.getElementById('ldErr').hidden);
  const errText = await A.evaluate(() => document.getElementById('ldErr').textContent);
  check(/Oda bulunamadı/.test(errText), `Olmayan oda: "${errText.replace(/\s+/g, ' ').trim().slice(0, 70)}"`);
  // Yükleme ekranı bilerek düşen hatayı konsola da yazar: o satır beklenen
  for (let i = errors.length - 1; i >= 0; i--) if (/\[net-A\] console: \[DemirSafak\] Oda bulunamadı/.test(errors[i])) errors.splice(i, 1);
  await A.evaluate(() => document.getElementById('ldMenu').click());
  await until(A, () => window.__game.state === 'menu');
  // Hızlı maç: Takım Ölüm Maçı, takım aynı tarafta, eksik yerler yapay zekâ (menü geçiş animasyonu sürerken
  // tıklama başka düğmeye düşmesin: doğrudan)
  await A.evaluate(() => document.getElementById('btnOnline').click());
  await until(A, () => !document.getElementById('partyPanel').hidden);
  await A.evaluate(() => document.querySelector('.ppMode[data-mode="tdm"]').click());
  await until(B, () => window.__game.social.party?.mode === 'tdm');
  await A.evaluate(() => document.getElementById('btnPartyFind').click());
  // Maçlar haritaları sırayla gezer: deneme odası Depo'daydı, bu maç görev haritasında (yükleme daha uzun)
  await Promise.all([A, B].map((pg) => until(pg, () => window.__game.state === 'playing' && window.__game.net?.welcome.mode === 'tdm' && window.__game.net.roster.length === 8, null, 180000)));
  const ros = await A.evaluate(() => {
    const n = window.__game.net;
    const me = n.roster.find((p) => p.slot === n.slot);
    return { bots: n.roster.filter((p) => p.flags & 1).length, sides: n.roster.filter((p) => !(p.flags & 1)).map((p) => p.side), party: n.roster.filter((p) => !(p.flags & 1)).map((p) => p.party), mySide: me.side };
  });
  check(ros.bots === 6 && ros.sides[0] === ros.sides[1] && ros.party[0] && ros.party[0] === ros.party[1], `Hızlı maç 4v4: 2 insan aynı tarafta (takım), 6 yapay zekâ`);
  // Maç öncesi teçhizat paneli: ısınma (sunucu MATCH_WARMUP=40) boyunca açık; A silah seçer, ikisi HAZIRIM deyince
  // geri sayım kısalır ve maç seçilen silahla başlar
  await Promise.all([A, B].map((pg) => until(pg, () => !document.getElementById('mhPrep').hidden, null, 30000).catch(() => {})));
  const prep0 = await A.evaluate(() => ({
    shown: !document.getElementById('mhPrep').hidden,
    primary: document.querySelectorAll('#mhPrepPrimary .mhPrepCard').length,
    secondary: document.querySelectorAll('#mhPrepSecondary .mhPrepCard').length,
    minigun: !!document.querySelector('#mhPrepPrimary [data-id="minigun"], #mhPrepPrimary [data-id="rpg"]'),
    left: window.__game.net.timeLeft,
    phase: window.__game.net.phase,
  }));
  check(prep0.shown && prep0.phase === 0 && prep0.primary >= 8 && prep0.secondary >= 2 && !prep0.minigun && prep0.left > 20,
    `Maç öncesi teçhizat paneli açık: ${prep0.primary} ana, ${prep0.secondary} yan silah (minigun/bazuka yok), kalan ${Math.round(prep0.left)} sn`);
  await A.screenshot({ path: join(shots, '34b-net-prep.png') });
  // Kayıtlı sınıflar: 2. sınıfa geçip silah seçmek o sınıfa yazılır, 1. sınıfa dönmek onun silahlarını kuşanır
  const cls = await A.evaluate(() => {
    const g = window.__game;
    const tabs = document.querySelectorAll('#mhPrepClasses .mhPrepClass');
    tabs[1].click();
    document.querySelector('#mhPrepPrimary .mhPrepCard[data-id="mp7"]').click();
    const c2 = { ...g.settings.onlineClasses[1] };
    tabs[0].click();
    return { n: tabs.length, c2, sel1: g.matchHud.prep.sel.primary, active: g.settings.onlineClass, label: tabs[1].querySelector('small').textContent };
  });
  check(cls.n === 5 && cls.c2.primary === 'mp7' && cls.sel1 !== 'mp7' && cls.active === 0 && /MP7/.test(cls.label), `Teçhizat sınıfları: ${cls.n} sekme, SINIF 2 = ${cls.label}, SINIF 1'e dönünce ${cls.sel1}`);
  await A.evaluate(() => document.querySelector('#mhPrepPrimary .mhPrepCard[data-id="ak74"]').click());
  await until(A, () => window.__game.net.loadout?.[0] === 'ak74' && window.__game.weapons.current?.id === 'ak74', null, 30000).catch(() => {});
  await A.evaluate(() => document.getElementById('btnPrepReady').click());
  await until(B, () => window.__game.net.roster.some((p) => p.flags & 8), null, 30000).catch(() => {});
  const prep1 = await B.evaluate(() => ({ ready: document.getElementById('mhPrepReady').textContent, left: window.__game.net.timeLeft, phase: window.__game.net.phase }));
  await B.evaluate(() => document.getElementById('btnPrepReady').click());
  const t0 = Date.now();
  await until(A, () => window.__game.net.phase === 1, null, 30000).catch(() => {});
  const prep2 = await A.evaluate(() => ({ phase: window.__game.net.phase, gun: window.__game.weapons.current?.id, net: window.__game.net.loadout, saved: window.__game.settings.onlineLoadout, open: !document.getElementById('mhPrep').hidden }));
  // Yalnız biri hazırken kalan süre ONLINE.readyStartSec'e (3 sn) inmez; yazılımsal GPU'da panel geç açıldığından pay geniş
  check(prep1.phase === 0 && /Hazır 1\/2/.test(prep1.ready) && prep1.left > 6, `HAZIRIM: B'nin panelinde "${prep1.ready}", süre kısalmadı (${Math.round(prep1.left)} sn)`);
  check(prep2.phase === 1 && prep2.gun === 'ak74' && prep2.net[0] === 'ak74' && prep2.saved?.primary === 'ak74' && !prep2.open,
    `İkisi de hazır → maç ${((Date.now() - t0) / 1000).toFixed(1)} sn'de başladı; A seçtiği ${prep2.gun} ile doğdu, seçim ayarlarda kaldı`);
  // Ölen oyuncu fizikle yere yığılır ve doğana dek yerde kalır: ölüm olayı anında gelir ama rakipler ONLINE.interpMs
  // geriden çizilir; ölümden önceki "canlı" kareler doğuş sanılıp ragdoll iptal ediliyor, asker ayağa kalkıyordu
  await A.evaluate(() => {
    const R = window.__game.net.remotes;
    window.__deaths = [];
    const kill = R.onKilled.bind(R);
    const spawn = R.onSpawn.bind(R);
    const upd = R.update.bind(R);
    R.onKilled = (slot, from, info) => {
      kill(slot, from, info);
      window.__deaths.push({ slot, frames: 0, rag: 0, stood: false, respawned: false });
    };
    R.onSpawn = (slot, pos, yaw) => {
      for (const d of window.__deaths) if (d.slot === slot) d.respawned = true;
      spawn(slot, pos, yaw);
    };
    R.update = (dt, t) => {
      upd(dt, t);
      for (const d of window.__deaths) {
        if (d.respawned || d.frames >= 6) continue;
        const r = R.map.get(d.slot);
        if (!r) continue;
        d.frames++;
        if (r.alive) d.stood = true;
        else if (r.model.ragdoll && r.model.root.visible) d.rag++;
      }
    };
  });
  // Maç başlar, botlar çatışır: skor ve öldürme akışı
  await until(A, () => window.__game.net.phase === 1);
  const fight = await until(A, () => window.__game.net.scoreA + window.__game.net.scoreB >= 2 && document.querySelectorAll('#mhFeed .mhKill').length > 0, null, 120000).then(() => true, () => false);
  const fs = await A.evaluate(() => ({ a: window.__game.net.scoreA, b: window.__game.net.scoreB, feed: document.getElementById('mhFeed').textContent }));
  check(fight, `Maç sürüyor: skor ${fs.a}–${fs.b}, öldürme akışı "${fs.feed.slice(0, 60)}"`);
  // Radar: diğer oyuncular her zaman görünür (takım arkadaşı mavi, rakip kırmızı; config.js → RADAR.showAll)
  const radar = await A.evaluate(() => {
    const g = window.__game;
    const RP = g.net.remotes;
    const P = g.player;
    const near = { friend: 0, foe: 0 };
    for (const r of RP.map.values()) {
      if (!r.alive || !r.hasPose || r.pos.distanceTo(P.pos) > 50) continue;
      if (RP.isFriendly(r.slot)) near.friend++;
      else near.foe++;
    }
    g.hud.drawMinimap([]);
    const cv = document.getElementById('minimap');
    const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let red = 0;
    let blue = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i] > 200 && px[i + 1] < 110 && px[i + 2] < 100) red++;
      else if (px[i] < 140 && px[i + 1] > 150 && px[i + 2] > 230) blue++;
    }
    return { near, red, blue };
  });
  check((radar.near.foe === 0 || radar.red > 20) && (radar.near.friend === 0 || radar.blue > 20) && radar.near.foe + radar.near.friend > 0,
    `Radarda herkes: yakındaki ${radar.near.friend} takım arkadaşı mavi, ${radar.near.foe} rakip kırmızı (${radar.blue}/${radar.red} piksel)`);
  // El bombası ve sis (çevrim içi): atış komutla sunucuya gider; bomba sunucunun NADE olayıyla görünür, paylaşılan
  // yörüngeyle uçar, BLAST olayıyla patlar (sis bulutu dünyaya eklenir); doğuştaki adet düşer
  await A.evaluate(() => {
    const G = window.__game.grenades;
    const g = window.__game;
    // Yalnız bu oyuncunun bombaları (botlar da atar); adetler olay anında (sonradan ölüp doğarsa dolar). Yazılımsal
    // GPU'da kare saniyeler sürebilir: atış ile olayın işlendiği kare arasında ölüp yeniden doğduysa (doğuş sayacı
    // atıştakinden büyük) adet doğuşla dolmuştur, bu da doğru (sunucu da doğuşta doldurur)
    window.__nades = { mine: [], blast: [], spawns: 0, at: {} };
    g.events.on('NET_SPAWN', () => window.__nades.spawns++);
    const sp = G.netSpawn.bind(G);
    const bl = G.netBlast.bind(G);
    G.netSpawn = (e) => {
      if (e.slot === g.net.slot) window.__nades.mine.push({ id: e.id, kind: e.kind, frags: g.weapons.grenades, smoke: g.kit.count('smoke'), sp: window.__nades.spawns });
      return sp(e);
    };
    G.netBlast = (e) => (window.__nades.blast.push(e.id), bl(e));
  });
  // Botlar A'yı atışlar arasında vurabilir (doğunca adetler dolar): her tür için en çok üç deneme, olay gelene dek
  // Yüklem sayfada çalışır: tür argümanla gider (kapanıştaki değişken sayfada yok)
  const mine = (k) => window.__nades.mine.some((m) => m.kind === k && window.__nades.blast.includes(m.id));
  const throwKind = async (kind) => {
    for (let i = 0; i < 3; i++) {
      await until(A, () => window.__game.player.alive && window.__game.weapons.state === 'idle' && window.__game.net.phase === 1, null, 60000).catch(() => {});
      await A.evaluate((k) => {
        const g = window.__game;
        window.__nades.at[k] = window.__nades.spawns;
        if (k === 1) g.kit.use(g.kit.slots.findIndex((s) => s?.id === 'smoke'));
        else g.weapons.startThrow('frag', 'grenade');
      }, kind);
      if (await until(A, mine, kind, 20000).then(() => true, () => false)) return true;
    }
    return false;
  };
  const nade0 = await A.evaluate(() => ({ frags: window.__game.weapons.grenades, smoke: window.__game.kit.count('smoke'), btn: getComputedStyle(document.getElementById('tbNade')).display }));
  await throwKind(0);
  await throwKind(1);
  const nade1 = await A.evaluate(() => ({ ...window.__nades, clouds: window.__game.world.smokes.length, alive: window.__game.player.alive, state: window.__game.weapons.state, kit: window.__game.kit.count('smoke') }));
  const myFrag = nade1.mine.find((m) => m.kind === 0 && nade1.blast.includes(m.id));
  const mySmoke = nade1.mine.find((m) => m.kind === 1 && nade1.blast.includes(m.id));
  const spent = (m, key) => m && (m[key] === 0 || m.sp > nade1.at[m.kind]);
  check(nade0.frags === 1 && nade0.smoke === 1 && nade0.btn !== 'none' && spent(myFrag, 'frags') && spent(mySmoke, 'smoke') && nade1.clouds > 0,
    `Çevrim içi el bombası ve sis: doğuşta ${nade0.frags} bomba + ${nade0.smoke} sis (BOMBA düğmesi ${nade0.btn}), sunucunun olayları ${JSON.stringify(nade1.mine.map((m) => m.kind))} patladı, sis bulutu ${nade1.clouds}, atınca kalan ${myFrag?.frags}/${mySmoke?.smoke} (arada doğuş ${[myFrag, mySmoke].map((m) => (m ? m.sp - nade1.at[m.kind] : '-')).join('/')}; canlı ${nade1.alive}, silah ${nade1.state}, sis ${nade1.kit})`);
  // Seri ödülleri: rozetler (İHA/HAVA/TOPÇU, ilerleme), hazır olan parlar; takımın İHA'sı rakipleri işaretler
  const streak = await A.evaluate(() => {
    const g = window.__game;
    const H = g.matchHud.streaks;
    const shown = !document.getElementById('mhStreaks').hidden;
    const badges = [...document.querySelectorAll('#mhStreaks .mhStreak')].map((b) => b.querySelector('b').textContent);
    const keep = { ...g.net.streak };
    g.net.streak.ready = 0b010;
    g.net.streak.kills = 2;
    H.update({ pressed: () => false });
    const ready = [...document.querySelectorAll('#mhStreaks .mhStreak')].map((b) => b.classList.contains('ready'));
    const prog = document.querySelector('#mhStreaks .mhStreak .n').textContent;
    Object.assign(g.net.streak, keep);
    H.update({ pressed: () => false });
    const mate = g.net.roster.find((p) => p.slot !== g.net.slot && g.net.remotes.isFriendly(p.slot));
    g.events.emit('NET_STREAK', { slot: mate ? mate.slot : g.net.slot, kind: 0, state: 1, pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
    const uav = H.uavUntil > performance.now();
    H.uavUntil = 0;
    return { shown, badges, ready, prog, uav };
  });
  check(streak.shown && streak.badges.join() === 'İHA,HAVA,TOPÇU' && streak.ready.join() === 'false,true,false' && streak.prog === '2/3' && streak.uav,
    `Seri ödülleri: ${streak.badges.join(' / ')}, ilerleme ${streak.prog}, hazır olan parlıyor, takımın İHA'sı açıldı`);
  await until(A, () => window.__deaths.some((d) => d.frames >= 3), null, 60000).catch(() => {});
  const dz = await A.evaluate(() => ({ physics: window.__game.physics.status, deaths: window.__deaths.filter((d) => d.frames >= 3) }));
  const fell = dz.deaths.filter((d) => !d.stood && d.rag === d.frames);
  check(dz.physics === 'ready' && dz.deaths.length > 0 && fell.length === dz.deaths.length,
    `Çevrim içinde ölen oyuncu fizikle yere yığılıp yerde kalıyor (${fell.length}/${dz.deaths.length} ölüm; ayağa kalkan ${dz.deaths.filter((d) => d.stood).length})`);
  // Aynı durumun zamanlaması kare hızından bağımsız: gerçek cihazda ölüm olayı gelince çizilen görüntü (interpMs
  // geride) birkaç kare daha ölümden önceki "canlı" kareleri gösterir (yazılımsal GPU'da kareler bunu atlayacak kadar
  // yavaş). Sahte bir rakibin tamponu kurulup ölüm olayından sonra önce canlı, sonra ölü kareler çizilir
  const timing = await A.evaluate(() => {
    const g = window.__game;
    const R = g.net.remotes;
    const slot = 250;
    const r = R.get(slot);
    r.ensureModel(false);
    const pose = (alive) => ({ pos: { x: g.player.pos.x + 6, y: 0, z: g.player.pos.z }, vel: { x: 1.5, z: 0 }, yaw: 0, pitch: 0, crouchT: 0, flags: alive ? 1 : 0, weapon: 0, hp: alive ? 100 : 0 });
    const t0 = 1000000;
    for (let i = 0; i < 12; i++) r.push(t0 + i, pose(i < 8));
    R.update(0.016, t0 + 2);
    R.onKilled(slot, g.player.pos, { weapon: 0, head: false });
    const out = { ragdoll: !!r.model.ragdoll, steps: [] };
    for (const t of [t0 + 3, t0 + 5, t0 + 7, t0 + 9, t0 + 11]) {
      R.update(0.016, t);
      out.steps.push({ alive: r.alive, ragdoll: !!r.model.ragdoll, visible: r.model.root.visible });
    }
    // Doğuş: ceset kalkar, asker yeni yerinde ayakta
    R.onSpawn(slot, { x: g.player.pos.x + 8, y: 0, z: g.player.pos.z }, 0);
    r.push(t0 + 20, pose(true));
    R.update(0.016, t0 + 20);
    out.respawn = { alive: r.alive, ragdoll: !!r.model.ragdoll };
    r.dispose();
    R.map.delete(slot);
    return out;
  });
  check(timing.ragdoll && timing.steps.every((x) => !x.alive && x.ragdoll && x.visible) && timing.respawn.alive && !timing.respawn.ragdoll,
    `Ölüm olayından sonra gelen eski "canlı" kareler askeri ayağa kaldırmıyor; doğuşta ceset kalkıyor (${JSON.stringify(timing.steps.map((x) => (x.alive ? 'ayakta' : x.ragdoll ? 'yerde' : '?')))})`);
  await A.keyboard.down('Tab');
  await until(A, () => !document.getElementById('mhBoard').hidden && document.querySelectorAll('#mhBoardBody .mhRow:not(.head)').length === 8, null, 30000).catch(() => {});
  const board = await A.evaluate(() => ({ shown: !document.getElementById('mhBoard').hidden, rows: document.querySelectorAll('#mhBoardBody .mhRow:not(.head)').length, yz: document.querySelectorAll('#mhBoardBody .yz').length, team: document.querySelectorAll('#mhBoardBody .pt').length }));
  await A.screenshot({ path: join(shots, '35-net-scoreboard.png') });
  await A.keyboard.up('Tab');
  check(board.shown && board.rows === 8 && board.yz === 6 && board.team === 1, `Puan tablosu (Tab): ${board.rows} satır, ${board.yz} YZ rozeti, takım arkadaşı işaretli`);
  // Maç içi iletişim (M8): A takıma yazar (U → yaz → Enter), B (aynı takım) satırı "(TAKIM)" önekiyle görür; herkese
  // satırı ve telsiz kalıbı ("[Telsiz] Düşman görüldü!"); A'nın "düşman burada" işareti B'de dünyada ve radarda; B,
  // A'yı susturunca A'nın yeni satırı gelmez. Hız sınırı (art arda 3) aşılmasın diye susturma denemesi biraz bekler
  await A.keyboard.press('KeyU');
  const typing = await until(A, () => window.__game.matchHud.chat.open, null, 20000).then(() => true).catch(() => false);
  if (typing) {
    await A.keyboard.type('Sol koridor temiz');
    await A.keyboard.press('Enter');
  }
  await until(A, () => window.__game.player.alive, null, 30000).catch(() => {});
  const sentM8 = await A.evaluate(() => {
    const g = window.__game;
    const nc = g.matchHud.chat;
    g.net.sendChat('iyi oyunlar', false);
    // Çarkın dördüncü kalıbı "Düşman görüldü!" (data/netRadio.tr.json → wheel)
    g.net.sendRadio(Number(nc.wheel.slices[3].id));
    return { closed: !nc.open, slices: nc.wheel.slices.length, me: g.net.roster.find((r) => r.slot === g.net.slot)?.id };
  });
  await until(B, () => document.querySelectorAll('#mhChatLog .ncLine').length >= 3, null, 30000).catch(() => {});
  const cb = await B.evaluate(() => ({ lines: [...document.querySelectorAll('#mhChatLog .ncLine')].map((l) => l.textContent) }));
  // İşaret yalnız canlıyken (sunucu ölünün işaretini atar) ve botlar A'yı her an vurabilir: en çok üç deneme, B'de
  // görünene dek (işaret markSec sonra kalktığı için görünür görünmez okunur)
  let mk = { marks: [], radar: 0 };
  for (let i = 0; i < 3 && !mk.marks.length; i++) {
    await until(A, () => window.__game.player.alive, null, 20000).catch(() => {});
    await A.evaluate(() => {
      const g = window.__game;
      const p = g.matchHud.chat.aimPoint() || { x: g.player.pos.x + 2, y: g.player.pos.y + 0.05, z: g.player.pos.z };
      g.net.sendMark(p, 1);
    });
    await until(B, () => document.querySelectorAll('.ncMark').length > 0, null, 8000).catch(() => {});
    mk = await B.evaluate(() => ({ marks: [...document.querySelectorAll('.ncMark b')].map((m) => m.textContent), radar: window.__game.matchHud.chat.marks.length }));
  }
  await B.screenshot({ path: join(shots, '35b-net-chat.png') });
  // Yazarken ölmüş olabilir: satır "*ÖLÜ*" önekli gelir
  check(typing && sentM8.closed && cb.lines.some((t) => /^(\*ÖLÜ\* )?\(TAKIM\) .*: Sol koridor temiz$/.test(t)) && cb.lines.some((t) => /: iyi oyunlar$/.test(t) && !/TAKIM/.test(t)) && cb.lines.some((t) => /^(\*ÖLÜ\* )?\[Telsiz\] .*Düşman görüldü!/.test(t)),
    `Maç içi sohbet: U ile takıma yazıldı, takım arkadaşında ${cb.lines.length} satır (${cb.lines.join(' | ')})`);
  check(sentM8.slices === 8 && mk.marks.includes('DÜŞMAN') && mk.radar >= 1, `Takım işareti: arkadaşın ekranında "${mk.marks.join(', ')}" ve radarda (${mk.radar}); telsiz çarkında ${sentM8.slices} kalıp`);
  await B.evaluate((id) => window.__game.matchHud.chat.toggleMute(id), sentM8.me);
  await sleep(2200);
  await A.evaluate(() => window.__game.net.sendChat('susturuldum mu', false));
  await sleep(2500);
  const mutedSeen = await B.evaluate(() => [...document.querySelectorAll('#mhChatLog .ncLine')].some((l) => /susturuldum mu/.test(l.textContent)));
  const selfSeen = await A.evaluate(() => [...document.querySelectorAll('#mhChatLog .ncLine')].some((l) => /susturuldum mu/.test(l.textContent)));
  await B.evaluate((id) => window.__game.matchHud.chat.toggleMute(id), sentM8.me);
  check(!mutedSeen && selfSeen, `Susturma: susturulan oyuncunun satırı gelmez (gönderen kendi satırını görüyor: ${selfSeen})`);
  // Maç sonu harita oylaması (sunucu MATCH_TIME=160): sonuç ekranında bütün haritalar; ikisi Liman'a oy verir, süre
  // dolunca aynı oyuncular Liman'daki yeni maça aynı tarafta geçer
  const before = await A.evaluate(() => ({ room: window.__game.net.welcome.room, map: window.__game.net.welcome.map, side: window.__game.net.mySide }));
  await Promise.all([A, B].map((pg) => until(pg, () => !document.getElementById('mhVote').hidden && document.querySelectorAll('#mhVoteGrid .mhVoteCard').length > 0, null, 200000).catch(() => {})));
  const vote0 = await A.evaluate(() => ({
    end: !document.getElementById('mhEnd').hidden,
    cards: [...document.querySelectorAll('#mhVoteGrid .mhVoteCard')].map((c) => c.dataset.map),
    left: window.__game.net?.voteLeft || 0,
  }));
  check(vote0.end && vote0.cards.length === JSON.parse(readFileSync(join(root, 'src/data/modes.json'), 'utf8')).matchmaking.maps.length && vote0.cards.includes('municipality') && vote0.cards.includes('railyard') && vote0.left > 5, `Maç sonu oylaması: ${vote0.cards.length} harita kartı, ${Math.round(vote0.left)} sn (maç ${before.map} haritasındaydı)`);
  // Kalıcı istatistik: sonuç kartında kazanılan çevrim içi XP ve rütbe (sunucu maç sonunda yazar)
  await until(A, () => !document.getElementById('mhEndXp').hidden, null, 15000).catch(() => {});
  const xpLine = await A.evaluate(() => (document.getElementById('mhEndXp').hidden ? '' : document.getElementById('mhEndXp').textContent));
  check(/^\+[\d.]+ çevrim içi XP · .*Seviye \d+/.test(xpLine), `Maç sonu: "${xpLine}"`);
  await A.evaluate(() => document.querySelector('#mhVoteGrid [data-map="harbor"]').click());
  await B.evaluate(() => document.querySelector('#mhVoteGrid [data-map="ruins"]').click());
  await B.evaluate(() => document.querySelector('#mhVoteGrid [data-map="harbor"]').click());
  const counted = await until(A, () => document.querySelector('#mhVoteGrid [data-map="harbor"] .n').textContent === '2', null, 30000).then(() => true, () => false);
  await A.screenshot({ path: join(shots, '35b-net-vote.png') });
  const shown = await until(A, () => /Sıradaki harita: Liman/.test(document.getElementById('mhVoteNext').textContent), null, 60000).then(() => true, () => false);
  check(counted && shown, `Oylar sayıldı (Liman 2 oy, B oyunu değiştirdi); kazanan duyuruldu`);
  await Promise.all([A, B].map((pg) => until(pg, () => window.__game.state === 'playing' && window.__game.net?.welcome.map === 'harbor' && window.__game.net.state === 'playing', null, 240000).catch(() => {})));
  // Panel ilk maç arayüzü karesinde açılır
  await Promise.all([A, B].map((pg) => until(pg, () => !document.getElementById('mhPrep').hidden || window.__game.net?.phase !== 0, null, 30000).catch(() => {})));
  const after = await Promise.all([A, B].map((pg) => pg.evaluate(() => {
    const n = window.__game.net;
    return n ? { room: n.welcome.room, map: n.welcome.map, side: n.mySide, humans: n.roster.filter((p) => !(p.flags & 1)).length, bots: n.roster.filter((p) => p.flags & 1).length, prep: !document.getElementById('mhPrep').hidden || n.phase !== 0 } : null;
  })));
  const nextOk = after.every((x) => x && x.map === 'harbor' && x.room === after[0].room && x.room !== before.room && x.side === before.side && x.humans === 2 && x.bots === 6 && x.prep);
  if (!nextOk) await Promise.all([A, B].map((pg, i) => pg.screenshot({ path: join(shots, `_35c-net-next-${'AB'[i]}.png`) }).catch(() => {})));
  check(nextOk, `Sıradaki maç: ikisi aynı odada (${after[0]?.room}) Liman'da, aynı tarafta, 6 yapay zekâ, teçhizat paneli açık${nextOk ? '' : ` ${JSON.stringify({ before, after })}`}`);
  // Profil sekmesi: çevrim içi rütbe, toplamlar ve biten maç geçmişte
  await A.evaluate(() => window.__game.leaveOnline());
  await until(A, () => window.__game.state === 'menu', null, 30000).catch(() => {});
  await A.evaluate(() => document.getElementById('btnOnline').click());
  await until(A, () => !!document.querySelector('.onTab[data-tab="profile"]'));
  await A.evaluate(() => document.querySelector('.onTab[data-tab="profile"]').click());
  await until(A, () => document.querySelectorAll('#onProfile .opRow').length > 0, null, 20000).catch(() => {});
  const prof = await A.evaluate(() => ({
    head: document.querySelector('#onProfile .opHead b')?.textContent || '',
    emblem: !!document.querySelector('#onProfile .opHead svg'),
    cells: document.querySelectorAll('#onProfile .opGrid div').length,
    rows: [...document.querySelectorAll('#onProfile .opRow')].map((r) => r.textContent),
  }));
  await A.screenshot({ path: join(shots, '35d-net-profile.png') });
  check(/Seviye \d+/.test(prof.head) && prof.emblem && prof.cells === 8 && prof.rows.length >= 1 && /XP/.test(prof.rows[0]), `Profil: "${prof.head}", ${prof.cells} istatistik, son maç "${prof.rows[0] || ''}"`);
  await A.close();
  await B.close();
  // Telefon: tek başına Ölüm Maçı, maç arayüzü taşmaz
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx, 'Ece');
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[net-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href + q);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 90000 });
  await online(mp);
  await mp.tap('#btnOnline');
  await mp.tap('.ppMode[data-mode="dm"]');
  await mp.tap('.olGo'); // çevrim içi lobi düzeninde eski düğme gizli, büyük MAÇ ARA ona basar
  await until(mp, () => window.__game.state === 'playing' && window.__game.net?.me.alive, null, 120000);
  // Telefonda teçhizat paneli ekrana sığar; tek insan HAZIRIM deyince maç hemen başlar
  await until(mp, () => !document.getElementById('mhPrep').hidden, null, 30000).catch(() => {});
  const mprep = await mp.evaluate(() => {
    const b = document.querySelector('#mhPrep .mhPrepBox').getBoundingClientRect();
    const btn = document.getElementById('btnPrepReady').getBoundingClientRect();
    return { shown: !document.getElementById('mhPrep').hidden, fits: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && btn.bottom <= innerHeight, cards: document.querySelectorAll('#mhPrep .mhPrepCard').length };
  });
  await mp.screenshot({ path: join(shots, '36a-net-mobile-prep.png') });
  await mp.tap('#btnPrepReady');
  const mstart = await until(mp, () => window.__game.net.phase === 1, null, 30000).then(() => true, () => false);
  check(mprep.shown && mprep.fits && mprep.cards > 10 && mstart, `Telefonda teçhizat paneli ekrana sığıyor (${mprep.cards} silah), HAZIRIM → maç başladı`);
  await sleep(1500);
  const mfit = await mp.evaluate(() => {
    const bar = document.getElementById('mhBar').getBoundingClientRect();
    return { mode: window.__game.net.welcome.mode, inView: bar.left >= 0 && bar.right <= innerWidth && bar.top >= 0, players: window.__game.net.roster.length, label: document.getElementById('mhLabelA').textContent };
  });
  await mp.screenshot({ path: join(shots, '36-net-mobile.png') });
  check(mfit.mode === 'dm' && mfit.inView && mfit.players === 6 && mfit.label === 'SEN', `Telefonda Ölüm Maçı: ${mfit.players} oyuncu (5 YZ), skor çubuğu ekranda`);
  // Telefonda maç içi iletişim: SOHBET/TELSİZ düğmeleri ekranda; SOHBET yazma satırını açar (ÖM'de takım yok: HERKES)
  const mcomms = await mp.evaluate(() => {
    const box = document.getElementById('mhComms');
    const r = box.getBoundingClientRect();
    return { shown: getComputedStyle(box).display !== 'none', fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
  });
  await mp.tap('#btnNetChat');
  const mchat = await until(mp, () => window.__game.matchHud.chat.open, null, 15000)
    .then(() => mp.evaluate(() => ({ chan: document.getElementById('mhChatChan').textContent, form: !document.getElementById('mhChatForm').hidden })))
    .catch(() => ({}));
  await mp.screenshot({ path: join(shots, '36b-net-mobile-chat.png') });
  await mp.evaluate(() => window.__game.matchHud.chat.close());
  check(mcomms.shown && mcomms.fits && mchat.form && mchat.chan === 'HERKES', `Telefonda SOHBET/TELSİZ düğmeleri ekranda; SOHBET yazma satırını açıyor (ÖM: ${mchat.chan})`);
  await mctx.close();
  srv.kill();
}

// ---------------- Rekabetçi: raunt, satın alma, bomba arayüzü, izleme (server/game/comp.js, src/net/compHud.js) ----------------
if (run('comp')) {
  console.log('Rekabetçi mod: raunt, satın alma, bomba, izleme');
  const PORT = 8794;
  // Kısa süreler: ısınma 8 sn (HAZIRIM 3 sn'ye indirir), satın alma 15 (yazılımsal GPU'da sayfa yavaş), raunt 25, raunt sonu 3, bomba 15, 3 raunt alan kazanır
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'server/index.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: ':memory:', QUIET: '1', MATCH_SEARCH_SEC: '1', MATCH_WARMUP: '8', COMP_BUY: '15', COMP_ROUND: '25', COMP_POST: '3', COMP_WIN: '3', COMP_BOMB: '15' },
    stdio: 'ignore',
  });
  process.on('exit', () => srv.kill());
  const base = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 50; i++) {
    const ok = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
    if (ok) break;
    await sleep(100);
  }
  const q = `?server=${encodeURIComponent(base)}`;
  const online = (pg) => pg.waitForFunction(() => window.__game.social.status === 'online', null, { timeout: 30000 });
  const until = (pg, fn, arg, ms = 60000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 100 });
  const A = await openPage('comp-A', 'low', { name: 'Kaan', query: q });
  await online(A);
  await A.evaluate(() => document.getElementById('btnOnline').click());
  await until(A, () => !!document.querySelector('.ppMode[data-mode="competitive"]'));
  await A.evaluate(() => document.querySelector('.ppMode[data-mode="competitive"]').click());
  await A.evaluate(() => document.getElementById('btnPartyFind').click());
  await until(A, () => window.__game.state === 'playing' && window.__game.net?.welcome.mode === 'competitive' && window.__game.net.roster.length === 10, null, 180000);
  // Teçhizat paneli: yalnız tabanca (ana silah parayla)
  await until(A, () => !document.getElementById('mhPrep').hidden, null, 30000).catch(() => {});
  const prep = await A.evaluate(() => ({ primaryHidden: document.getElementById('mhPrepPrimarySlot').hidden, sub: document.getElementById('mhPrepSub').textContent, gun: window.__game.weapons.current?.id, slots: window.__game.weapons.slots }));
  check(prep.primaryHidden && /tabanca/.test(prep.sub) && prep.slots.length === 1, `Rekabetçi teçhizat paneli yalnız tabanca: elde ${prep.slots.join(', ')} ("${prep.sub.slice(0, 40)}…")`);
  // Teçhizat ve raunt olaylarının izi (denetim mesajlarında)
  await A.evaluate(() => {
    const n = window.__game.net;
    window.__compEv = [];
    const on = n.onEvent.bind(n);
    n.onEvent = (e) => {
      if (e.k === 9 || e.k === 12) window.__compEv.push(e.k === 9 ? `L${e.primary}/${e.frags}${e.now ? '!' : ''}` : `R${e.round}.${e.state}`);
      return on(e);
    };
  });
  await A.evaluate(() => document.getElementById('btnPrepReady').click());
  // Satın alma evresi: menü kendiliğinden açılır, 800 $, pahalı silahlar soluk
  await until(A, () => window.__game.net.phase === 4 && !document.getElementById('mhBuy').hidden, null, 60000).catch(() => {});
  const buy0 = await A.evaluate(() => ({
    phase: window.__game.net.phase,
    open: !document.getElementById('mhBuy').hidden,
    money: window.__game.net.comp.money,
    shown: document.getElementById('mhBuyMoney').textContent,
    cards: document.querySelectorAll('#mhBuyGrid .mhBuyCard').length,
    poor: document.querySelectorAll('#mhBuyGrid .mhBuyCard.poor').length,
    role: document.getElementById('mhRole').textContent,
    round: window.__game.net.comp.round,
    tags: document.querySelectorAll('.siteTag').length,
    limit: document.getElementById('mhLimit').textContent,
  }));
  check(buy0.phase === 4 && buy0.open && buy0.money === 800 && /800/.test(buy0.shown) && buy0.cards > 10 && buy0.poor > 5 && buy0.round === 1 && /RAUNT 1/.test(buy0.limit),
    `Satın alma evresi: menü açık, ${buy0.shown}, ${buy0.cards} ürün (${buy0.poor} pahalı), rol ${buy0.role}, ${buy0.limit}`);
  const t0 = await A.evaluate(() => ({ phase: window.__game.net.phase, left: window.__game.net.timeLeft, ev: window.__compEv.join(' ') }));
  await A.evaluate(() => document.querySelector('#mhBuyGrid .mhBuyCard[data-item="frag"]').click());
  await until(A, () => window.__game.net.nades?.frag === 1 && window.__game.net.comp.money === 500, null, 15000).catch(() => {});
  const buy1 = await A.evaluate(() => ({ frag: window.__game.net.nades?.frag, money: window.__game.net.comp.money, grenades: window.__game.weapons.grenades, own: document.querySelector('#mhBuyGrid .mhBuyCard[data-item="frag"]').classList.contains('own'), ev: window.__compEv.join(' '), phase: window.__game.net.phase }));
  await A.screenshot({ path: join(shots, '37-comp-buy.png') });
  check(buy1.frag === 1 && buy1.money === 500 && buy1.grenades === 1 && buy1.own,
    `El bombası alındı: kalan ${buy1.money} $, elde ${buy1.grenades} bomba, kart ALINDI${buy1.money === 500 ? '' : ` (tıklama evre ${t0.phase}, kalan ${t0.left.toFixed(1)} sn; olaylar ${t0.ev} → ${buy1.ev}; evre ${buy1.phase})`}`);
  // Raunt başlar: menü kapanır, bölge etiketleri ve bomba satırı
  await until(A, () => window.__game.net.phase === 1, null, 30000).catch(() => {});
  await sleep(500);
  const live = await A.evaluate(() => ({ buyHidden: document.getElementById('mhBuy').hidden, tags: document.querySelectorAll('.siteTag').length, shownTag: [...document.querySelectorAll('.siteTag:not([hidden]) b')].map((b) => b.textContent).join('/'), bomb: document.getElementById('mhBomb').textContent, carrier: window.__game.net.comp.bomb.state, att: window.__game.net.comp.attackSide === window.__game.net.mySide }));
  // Bomba saldıranlardan birinde (savunan da durum satırını görür)
  check(live.buyHidden && live.bomb.length > 0 && (live.carrier === 1 || !live.att) && live.tags === 2, `Raunt başladı: menü kapandı, ${live.tags} bölge etiketi (görünen ${live.shownTag || 'yok'}), satır "${live.bomb}" (${live.att ? 'saldıran' : 'savunan'})`);
  // Kurma/imha çubuğu ve izleme (doğrudan: oyuncunun ölmesi beklenmez). Canlı takım arkadaşının gözünden kamera
  const view = await A.evaluate(() => {
    const g = window.__game;
    const H = g.matchHud.comp;
    const C = g.net.comp;
    const keep = { act: C.act, prog: C.actProgress };
    C.act = 1;
    C.actProgress = 0.5;
    H.update(0.016, { pressed: () => false, isDown: () => false });
    const bar = { shown: !document.getElementById('mhAct').hidden, w: document.getElementById('mhActBar').style.width, label: document.getElementById('mhActLabel').textContent };
    C.act = keep.act;
    C.actProgress = keep.prog;
    const P = g.player;
    P.alive = false;
    H.spectator.deadAt = 0;
    const ok = H.updateCamera(0.016, { pressed: () => false, isDown: () => false });
    const t = H.spectator.target;
    const cam = g.camera.position;
    const spec = { ok, near: t ? Math.hypot(cam.x - t.pos.x, cam.z - t.pos.z) : -1, hidden: t ? !t.model.root.visible : false, name: document.getElementById('mhSpectateName').textContent, friendly: t ? g.net.remotes.isFriendly(t.slot) : false };
    P.alive = true;
    H.spectator.release();
    H.updateCamera(0.016, { pressed: () => false, isDown: () => false });
    return { bar, spec };
  });
  check(view.bar.shown && view.bar.w === '50%' && /KURULUYOR/.test(view.bar.label), `Kurma çubuğu: "${view.bar.label}" ${view.bar.w}`);
  check(view.spec.ok && view.spec.friendly && view.spec.near < 0.01 && view.spec.hidden && view.spec.name.length > 0, `Ölünce izleme: takım arkadaşı ${view.spec.name} gözünden (kamera ${view.spec.near.toFixed(3)} m, model gizli)`);
  // Raunt biter (yok etme ya da süre): bant, skor
  // Raunt 25 sn; bomba kurulursa sayaç bombanın (15 sn) baştan
  await until(A, () => window.__game.net.comp.state === 2, null, 120000).catch(() => {});
  const post = await A.evaluate(() => ({ state: window.__game.net.comp.state, banner: document.getElementById('mhBanner').textContent, shown: !document.getElementById('mhBanner').hidden, score: window.__game.net.scoreA + window.__game.net.scoreB, reason: window.__game.net.comp.reason }));
  check(post.state === 2 && post.shown && /RAUNT/.test(post.banner) && post.score === 1 && post.reason > 0, `Raunt sonu bandı: "${post.banner}", skor toplamı ${post.score}`);
  // İkinci raunt: kaybeden de 1400+ alır, ana silah satın alınır ve elde
  await until(A, () => window.__game.net.comp.round === 2 && window.__game.net.phase === 4 && window.__game.player.alive, null, 30000).catch(() => {});
  const r2 = await A.evaluate(() => ({ money: window.__game.net.comp.money }));
  await A.evaluate(() => document.querySelector('#mhBuyGrid .mhBuyCard[data-item="smg"]')?.click());
  await until(A, () => window.__game.weapons.slots[0] === 'smg', null, 15000).catch(() => {});
  const r2b = await A.evaluate(() => ({ slots: window.__game.weapons.slots, cur: window.__game.weapons.current?.id, money: window.__game.net.comp.money, own: document.querySelector('#mhBuyGrid .mhBuyCard[data-item="smg"]')?.classList.contains('own') }));
  check(r2.money >= 1400 && r2b.slots.length === 2 && r2b.slots[0] === 'smg' && r2b.cur === 'smg' && r2b.money === r2.money - 1250,
    `İkinci raunt: ${r2.money} $ → taramalı alındı (${r2b.slots.join(', ')}, elde ${r2b.cur}), kalan ${r2b.money} $`);
  // Telefon: aynı maça katılır, satın alma menüsü ekrana sığar. A'nın sayfası açık kalır (maç insansız kapanmasın) ama
  // görünmez: iki sayfa yazılımsal GPU'yu paylaşınca kareler çok yavaşlıyor
  const roomA = await A.evaluate(() => window.__game.net.welcome.room);
  await A.evaluate(() => {
    window.__game.renderFrame = () => {};
  });
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx, 'Lale');
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[comp-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href + q);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 90000 });
  await online(mp);
  await mp.tap('#btnOnline');
  await mp.tap('.ppMode[data-mode="competitive"]');
  await mp.tap('.olGo'); // çevrim içi lobi düzeninde eski düğme gizli
  await until(mp, () => window.__game.state === 'playing' && window.__game.net?.welcome.mode === 'competitive', null, 120000);
  // İz: görülen evreler ve menünün durumu (denetim başarısızsa yazılır)
  await mp.evaluate(() => {
    window.__buyTrace = [];
    setInterval(() => {
      const g = window.__game;
      const k = `${g.net?.phase}${g.player.alive ? 'a' : 'd'}${document.getElementById('mhBuy').hidden ? '' : 'M'}`;
      if (window.__buyTrace.at(-1) !== k) window.__buyTrace.push(k);
    }, 150);
  });
  const same = await mp.evaluate(() => window.__game.net.welcome.room);
  // Ölçüm menü açıkken yüklemin içinde (sonraki çağrıya kadar satın alma süresi bitebilir)
  const mfit = await until(
    mp,
    () => {
      const g = window.__game;
      if (g.net.phase !== 4 || !g.player.alive || document.getElementById('mhBuy').hidden) return null;
      const b = document.querySelector('#mhBuy .mhBuyBox').getBoundingClientRect();
      const btn = document.getElementById('btnBuyClose').getBoundingClientRect();
      return { open: true, fits: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight + 1, btn: btn.bottom <= innerHeight + 1 && btn.height > 0 };
    },
    null,
    150000
  )
    .then((h) => h.jsonValue())
    .catch(() => ({ open: false }));
  await mp.screenshot({ path: join(shots, '37b-comp-mobile-buy.png') });
  const trace = await mp.evaluate(() => window.__buyTrace.slice(-14).join(' '));
  check(same === roomA && mfit.open && mfit.fits && mfit.btn, `Telefon aynı Rekabetçi maça katıldı (${same}); satın alma menüsü ekrana sığıyor${mfit.open && mfit.fits ? '' : ` ${JSON.stringify(mfit)} iz ${trace}`}`);
  await mctx.close();
  await A.close();
  srv.kill();
}

// ---------------- Tactical Strike modları: Kanatçı (2v2, tek bölge), flaş bombası, Silah Yarışı ----------------
if (run('tactical')) {
  console.log('Tactical Strike modları: Kanatçı, flaş bombası, Silah Yarışı');
  const PORT = 8797;
  // Kısa süreler: ısınma 6 sn, satın alma 15 (yazılımsal GPU'da sayfa yavaş), raunt 40, raunt sonu 3
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'server/index.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: ':memory:', QUIET: '1', MATCH_SEARCH_SEC: '1', MATCH_WARMUP: '6', COMP_BUY: '15', COMP_ROUND: '40', COMP_POST: '3' },
    stdio: 'ignore',
  });
  process.on('exit', () => srv.kill());
  const base = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 50; i++) {
    const ok = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
    if (ok) break;
    await sleep(100);
  }
  const q = `?server=${encodeURIComponent(base)}`;
  const online = (pg) => pg.waitForFunction(() => window.__game.social.status === 'online', null, { timeout: 30000 });
  const until = (pg, fn, arg, ms = 60000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 100 });
  const startMode = async (pg, mode, players) => {
    await online(pg);
    await pg.evaluate(() => document.getElementById('btnOnline').click());
    await until(pg, (m) => !!document.querySelector(`.ppMode[data-mode="${m}"]`), mode);
    await pg.evaluate((m) => document.querySelector(`.ppMode[data-mode="${m}"]`).click(), mode);
    await pg.evaluate(() => document.getElementById('btnPartyFind').click());
    await until(pg, ([m, n]) => window.__game.state === 'playing' && window.__game.net?.welcome.mode === m && window.__game.net.roster.length === n, [mode, players], 180000);
  };

  // Kanatçı: 2v2, tek bomba bölgesi, 6 raunt; satın almada flaş bombası
  const A = await openPage('tac-A', 'low', { name: 'Kaan', query: q });
  await startMode(A, 'wingman', 4);
  await until(A, () => document.querySelectorAll('.siteTag').length > 0, null, 30000).catch(() => {});
  const wm = await A.evaluate(() => {
    const n = window.__game.net;
    return { sites: n.comp.sites.length, tags: document.querySelectorAll('.siteTag').length, toWin: n.comp.cfg.rounds.toWin, streaks: !document.getElementById('mhStreaks').hidden };
  });
  check(wm.sites === 1 && wm.tags === 1 && wm.toWin === 6 && !wm.streaks, `Kanatçı 2v2: ${wm.sites} bölge (${wm.tags} etiket), ilk ${wm.toWin} raunt, seri ödülü yok`);
  await A.evaluate(() => document.getElementById('btnPrepReady').click());
  await until(A, () => window.__game.net.phase === 4 && !document.getElementById('mhBuy').hidden, null, 90000).catch(() => {});
  await A.evaluate(() => document.querySelector('#mhBuyGrid .mhBuyCard[data-item="flash"]')?.click());
  const bought = await until(A, () => window.__game.net.nades?.flash === 1 && window.__game.kit.slots[1]?.id === 'flash', null, 20000).then(() => true, () => false);
  await A.screenshot({ path: join(shots, '38-wingman-buy-flash.png') });
  const kit = await A.evaluate(() => ({ title: document.querySelectorAll('#kit .kslot')[1]?.title, money: window.__game.net.comp.money }));
  check(bought && kit.title === 'Flaş bombası', `Flaş bombası satın alındı: sarf yuvası 2 "${kit.title}", kalan ${kit.money} $`);
  // Raunt başlayınca ayağının dibine at: patlamaya bakan göz kör olur (sunucunun NEV.FLASHED olayı), ekran beyazlar
  await A.evaluate(() => document.getElementById('btnBuyClose').click());
  await until(A, () => window.__game.net.phase === 1 && window.__game.player.alive, null, 90000).catch(() => {});
  const thrown = await A.evaluate(() => {
    const g = window.__game;
    g.player.pitch = -1;
    const ok = g.weapons.startThrow('flash', 'item2');
    if (ok) g.weapons.releaseGrenade();
    return ok;
  });
  const flashed = await until(A, () => !document.getElementById('mhFlash').hidden && Number(document.getElementById('mhFlash').style.opacity) > 0.5, null, 20000).then(() => true, () => false);
  await A.screenshot({ path: join(shots, '38b-flashed.png') });
  const left = await A.evaluate(() => ({ n: window.__game.net.nades?.flash, slot: window.__game.kit.slots[1]?.left ?? 0 }));
  const cleared = await until(A, () => document.getElementById('mhFlash').hidden, null, 30000).then(() => true, () => false);
  check(thrown && flashed && cleared && left.slot === 0, `Flaş bombası: atıldı, ekran beyazladı, sonra açıldı (yuvada ${left.slot} kaldı)`);
  await A.close();

  // Silah Yarışı: herkes kendine 8 kişi, teçhizat paneli yok, merdivenin ilk silahı, basamak şeridi
  const B = await openPage('tac-B', 'low', { name: 'Defne', query: q });
  await startMode(B, 'armsrace', 8);
  await sleep(1500);
  const r0 = await B.evaluate(() => {
    const g = window.__game;
    return {
      strip: !document.getElementById('mhRace').hidden,
      prep: !document.getElementById('mhPrep').hidden,
      tier: document.getElementById('mhRaceTier').textContent,
      gun: g.weapons.current?.id,
      slots: g.weapons.slots.length,
      kit: g.kit.slots.filter(Boolean).length,
      streaks: !document.getElementById('mhStreaks').hidden,
    };
  });
  check(r0.strip && !r0.prep && r0.tier === '1/15' && r0.gun === 'kr4' && r0.slots === 1 && r0.kit === 0 && !r0.streaks,
    `Silah Yarışı: şerit ${r0.tier}, elde ${r0.gun} (${r0.slots} yuva), teçhizat paneli ${r0.prep ? 'açık' : 'yok'}, bomba yok`);
  // Basamak atlama (sunucunun RACE + LOADOUT olaylarıyla aynı yol): şerit, bant ve elde yeni silah
  await until(B, () => window.__game.net.phase === 1 && window.__game.player.alive, null, 60000).catch(() => {});
  const g95 = WEAPON_ORDER.indexOf('g95');
  await B.evaluate((wi) => {
    const n = window.__game.net;
    n.onEvent({ k: 17, slot: n.slot, tier: 2, flags: 0 });
    n.onEvent({ k: 9, primary: 255, secondary: wi, now: true, frags: 0, smokes: 0, flashes: 0 });
    window.__game.matchHud.pinned = true;
  }, g95);
  await sleep(600);
  const r1 = await B.evaluate(() => ({
    tier: document.getElementById('mhRaceTier').textContent,
    gun: window.__game.weapons.current?.id,
    banner: document.getElementById('mhBanner').textContent,
    head: document.querySelector('#mhBoardBody .mhRow.head')?.textContent || '',
  }));
  await B.screenshot({ path: join(shots, '38c-armsrace.png') });
  await B.evaluate(() => (window.__game.matchHud.pinned = false));
  check(r1.tier === '3/15' && r1.gun === 'g95' && /3\/15/.test(r1.banner) && /SİLAH YARIŞI/.test(r1.head) && /SİLAH/.test(r1.head),
    `Silah Yarışı basamağı: ${r1.tier}, elde ${r1.gun}, bant "${r1.banner}", tabloda basamak sütunu`);
  await B.close();
  srv.kill();
}

// ---------------- Kampanya Co-op'u: seviye seçimi, aşama satırı, hedefler, Alfa botları, görev sonucu ----------------
if (run('coop')) {
  console.log("Kampanya Co-op'u: görev seçimi, aşamalar, hedef işaretleri, sonuç");
  const PORT = 8795;
  // Kısa süreler: ısınma 8 sn (HAZIRIM 3 sn'ye indirir), görev süresi 45 sn (dolunca görev başarısız: sonuç kartı)
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'server/index.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: ':memory:', QUIET: '1', MATCH_WARMUP: '8', MATCH_TIME: '45' },
    stdio: 'ignore',
  });
  process.on('exit', () => srv.kill());
  const base = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 50; i++) {
    const ok = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
    if (ok) break;
    await sleep(100);
  }
  const q = `?server=${encodeURIComponent(base)}`;
  const until = (pg, fn, arg, ms = 60000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 100 });
  const A = await openPage('coop-A', 'low', { name: 'Kaan', query: q });
  await until(A, () => window.__game.social.status === 'online', null, 30000);
  await A.evaluate(() => document.getElementById('btnOnline').click());
  await until(A, () => !!document.querySelector('.ppMode[data-mode="campaign"]'));
  await A.evaluate(() => document.querySelector('.ppMode[data-mode="campaign"]').click());
  await until(A, () => !document.getElementById('ppLevels').hidden && document.querySelectorAll('#ppLevels .ppLevel').length > 0, null, 10000).catch(() => {});
  await A.evaluate(() => document.querySelector('#ppLevels .ppLevel[data-level="2"]').click());
  const pick = await A.evaluate(() => ({
    levels: document.querySelectorAll('#ppLevels .ppLevel').length,
    on: document.querySelector('#ppLevels .ppLevel.on')?.dataset.level,
    btn: document.getElementById('btnPartyFind').textContent,
    saved: window.__game.settings.coopLevel,
  }));
  check(pick.levels === COOP_LEVEL_IDS.length && pick.on === '2' && pick.saved === '2' && /Görevi başlat/.test(pick.btn), `Görev seçici: ${pick.levels} görev, seçili ${pick.on}, düğme "${pick.btn}"`);
  await A.screenshot({ path: join(shots, '38-coop-pick.png') });
  await A.evaluate(() => document.getElementById('btnPartyFind').click());
  await until(A, () => window.__game.state === 'playing' && window.__game.net?.welcome.mode === 'campaign', null, 120000);
  const wel = await A.evaluate(() => ({ level: window.__game.net.welcome.level, map: window.__game.net.welcome.map, limit: window.__game.net.welcome.scoreLimit }));
  check(wel.level === '2' && wel.map === 'kizilkum' && wel.limit === 2, `Kampanya odası: seviye ${wel.level}, harita ${wel.map}, ${wel.limit} aşama`);
  await until(A, () => !document.getElementById('mhPrep').hidden, null, 30000).catch(() => {});
  await A.evaluate(() => document.getElementById('btnPrepReady')?.click());
  // Maç başlar: ilk aşama (uçaksavarlara C4), Alfa botları takımda, hedef etiketleri ve görev satırı
  await until(A, () => window.__game.net.phase === 1 && window.__game.net.coop?.stage === 0 && !document.getElementById('mhCoop').hidden, null, 60000).catch(() => {});
  await sleep(1500);
  const live = await A.evaluate(() => {
    const n = window.__game.net;
    const alfa = n.roster.filter((p) => p.side === n.mySide && p.flags & 1).map((p) => p.name);
    return {
      stage: document.getElementById('mhCoopStage').textContent,
      text: document.getElementById('mhCoopText').textContent,
      alfa,
      foes: n.roster.filter((p) => p.side !== n.mySide).length,
      tags: document.querySelectorAll('.coopTag').length,
      labelA: document.getElementById('mhLabelA').textContent,
      scoreB: document.getElementById('mhScoreB').textContent,
      info: document.getElementById('mhInfo').textContent,
    };
  });
  check(/AŞAMA 1\/2/.test(live.stage) && /kalan 2/.test(live.text) && live.alfa.length === 3 && live.alfa.includes('Demir') && live.foes > 0 && live.tags === 2 && live.labelA === 'BİTEN AŞAMA' && live.scoreB === '2',
    `İlk aşama: "${live.stage} · ${live.text}", Alfa ${live.alfa.join('/')}, ${live.foes} düşman, ${live.tags} hedef etiketi`);
  await A.screenshot({ path: join(shots, '38b-coop-live.png') });
  // Hedefte E çubuğu (doğrudan: sunucuda yürüyüş beklenmez)
  const bar = await A.evaluate(() => {
    const g = window.__game;
    const C = g.net.coop;
    const keep = { act: C.act, prog: C.actProgress };
    C.act = 3;
    C.actProgress = 0.5;
    g.matchHud.coop.update();
    const out = { shown: !document.getElementById('mhAct').hidden, w: document.getElementById('mhActBar').style.width, label: document.getElementById('mhActLabel').textContent };
    C.act = keep.act;
    C.actProgress = keep.prog;
    g.matchHud.coop.update();
    return out;
  });
  check(bar.shown && bar.w === '50%' && /C4/.test(bar.label), `Hedef çubuğu: "${bar.label}" ${bar.w}`);
  // Süre dolar: görev başarısız (sonuç kartı)
  await until(A, () => window.__game.net.phase === 2 && !document.getElementById('mhEnd').hidden, null, 150000).catch(() => {});
  const end = await A.evaluate(() => ({ title: document.getElementById('mhEndTitle').textContent, sub: document.getElementById('mhEndSub').textContent, vote: !document.getElementById('mhVote').hidden, stage: document.getElementById('mhCoopStage').textContent }));
  check(end.title === 'GÖREV BAŞARISIZ' && /süre doldu/.test(end.sub) && /0\/2 aşama/.test(end.sub) && !end.vote && end.stage === 'GÖREV BAŞARISIZ', `Görev sonu: ${end.title} · "${end.sub}" (oylama yok)`);
  await A.close();
  // Telefon: görev seçici ekrana sığar
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx, 'Lale');
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[coop-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href + q);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 90000 });
  await until(mp, () => window.__game.social.status === 'online', null, 30000);
  await mp.tap('#btnOnline');
  await mp.tap('.ppMode[data-mode="campaign"]');
  const mfit = await mp.evaluate(() => {
    const b = document.getElementById('ppLevels').getBoundingClientRect();
    const items = [...document.querySelectorAll('#ppLevels .ppLevel')].map((x) => x.getBoundingClientRect());
    return { shown: !document.getElementById('ppLevels').hidden, n: items.length, fits: b.left >= 0 && b.right <= innerWidth + 1 && items.every((r) => r.width > 100 && r.right <= b.right + 1) };
  });
  await mp.screenshot({ path: join(shots, '38c-coop-mobile-pick.png') });
  check(mfit.shown && mfit.n === COOP_LEVEL_IDS.length && mfit.fits, `Telefonda görev seçici sığıyor (${mfit.n} görev)`);
  await mctx.close();
  srv.kill();
}

// ---------------- Determinizm: aynı girdi kaydı Node'da ve Chromium'da (belge §5.2/7) ----------------
// ---------------- Sunucusuz oda (WebRTC, net/p2p.js) ----------------
if (run('p2p')) {
  console.log('Sunucusuz oda: kodla katılma, davet bağlantısı, maç oda sahibinin cihazında');
  // Ortak sinyal sunucusu (0.peerjs.com) yerine yerel PeerServer: test ağa çıkmaz. Sayfa ?sinyal= ile ona bağlanır
  // (yalnız yerel sayfada geçerli: net/p2p.js → signalOptions)
  const { PeerServer } = await import('peer');
  const PORT = 8796;
  const sig = await new Promise((resolve) => PeerServer({ port: PORT, host: '127.0.0.1', path: '/p2p' }, resolve));
  process.on('exit', () => sig.close());
  const q = `?sinyal=${encodeURIComponent(`http://127.0.0.1:${PORT}/p2p`)}`;
  const until = (pg, fn, arg, ms = 60000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 100 });
  // Chromium yerel IP'yi WebRTC'de mDNS adıyla gizler; kapta bu ad çözülmez, iki sayfa buluşamaz. Bayrak ayrı
  // tarayıcıda: Chromium tek --disable-features değeri alır (sonuncusu geçer), Playwright'ın kendi listesiyle
  // birleştirilir. Öbür bölümlerin tarayıcısı değişmesin (liste ezilince PWA'nın çevrimdışı yeniden yüklemesi bozuldu)
  const req = createRequire(import.meta.url);
  const pwSwitches = req(join(dirname(req.resolve('playwright-core/package.json')), 'lib/server/chromium/chromiumSwitches.js'));
  const pwDisabled = pwSwitches.chromiumSwitches(false).find((a) => a.startsWith('--disable-features=')) || '--disable-features=';
  const p2pBrowser = await chromium.launch({ executablePath: BROWSER_PATH, args: [...BROWSER_ARGS, `${pwDisabled},WebRtcHideLocalIpsWithMdns`] });
  const mainBrowser = browser;
  browser = p2pBrowser;
  const A = await openPage('p2p-A', 'low', { name: 'Ayla', query: q });
  const B = await openPage('p2p-B', 'low', { name: 'Barış', query: q });
  // Sunucu adresi yok: panel sunucusuz odayı yönetir (arkadaş sekmeleri gizli, "Kendi sunucun" kapalı kutuda)
  await A.evaluate(() => document.getElementById('btnOnline').click());
  await until(A, () => !document.getElementById('partyPanel').hidden);
  const idle = await A.evaluate(() => ({
    p2p: document.getElementById('onlineScreen').classList.contains('p2p'),
    title: document.getElementById('ppTitle').textContent,
    create: !document.getElementById('btnRoomCreate').hidden,
    tabs: getComputedStyle(document.querySelector('.onTabs')).display,
    server: document.getElementById('onServerBox').open,
    find: document.getElementById('btnPartyFind').textContent,
  }));
  check(idle.p2p && idle.title === 'Oyna' && idle.create && idle.tabs === 'none' && !idle.server && /Maçı başlat/.test(idle.find), `Sunucusuz panel: "${idle.title}", Oda kur, "${idle.find}", arkadaş sekmeleri gizli`);
  await A.evaluate(() => document.getElementById('btnRoomCreate').click());
  const code = await until(A, () => /^\d{3} \d{3}$/.test(document.getElementById('ppCode').textContent) && document.getElementById('ppCode').textContent, null, 30000).then((h) => h.jsonValue(), () => '');
  const link = await A.evaluate(() => ({ shown: !document.getElementById('btnCodeLink').hidden, id: window.__game.p2p.peer?.id }));
  check(!!code && link.shown && link.id === `demirsafak-oda-${code.replace(' ', '')}`, `Oda kuruldu, kod ${code || '?'} (eş kimliği ${link.id})`);
  await A.screenshot({ path: join(shots, '39-p2p-room.png') });
  // B: Çevrim içi → kodu yaz (boşluklu) → Katıl
  await B.evaluate(() => document.getElementById('btnOnline').click());
  await until(B, () => !document.getElementById('partyPanel').hidden);
  await B.fill('#ppJoinInput', code);
  await B.evaluate(() => document.querySelector('#ppJoinForm button[type="submit"]').click());
  const joined = await Promise.all([A, B].map((pg) => until(pg, () => window.__game.p2p.party?.members.length === 2, null, 60000).then(() => true, () => false)));
  const lobby = await B.evaluate(() => ({
    rows: [...document.querySelectorAll('#ppMembers .onRow')].map((r) => r.textContent),
    title: document.getElementById('ppTitle').textContent,
    find: document.getElementById('btnPartyFind').disabled,
    leave: document.getElementById('btnPartyLeave').textContent,
  }));
  check(joined.every(Boolean) && lobby.rows.length === 2 && lobby.rows.some((r) => /Ayla/.test(r) && /Oda sahibi/.test(r)) && lobby.title === 'Oda' && lobby.find && lobby.leave === 'Odadan çık',
    `B kodla girdi: ${lobby.rows.map((r) => r.replace(/\s+/g, ' ').trim()).join(' | ')}`);
  // Oda sahibi modu ve takımları seçer, katılana yansır
  await A.evaluate(() => document.querySelector('.ppMode[data-mode="tdm"]').click());
  await A.evaluate(() => document.querySelector('#ppTeams [data-teams="versus"]').click());
  const seen = await until(B, () => window.__game.p2p.mode === 'tdm' && window.__game.p2p.teams === 'versus', null, 30000).then(() => true, () => false);
  check(seen, 'Oda sahibi "Takım Ölüm Maçı · Karşı karşıya" seçti, katılanın ekranına geldi');
  await A.evaluate(() => document.querySelector('#ppTeams [data-teams="together"]').click());
  // Davet bağlantısı (?oda=…): üçüncü oyuncu açılışta kendiliğinden katılır; çıkınca odadan düşer
  const C = await openPage('p2p-C', 'low', { name: 'Cem', query: `${q}&oda=${code.replace(' ', '')}` });
  const cIn = await until(A, () => window.__game.p2p.party?.members.length === 3, null, 60000).then(() => true, () => false);
  const cUrl = await C.evaluate(() => location.search);
  // Düşerse nedeni görünsün: katılanın oda durumu ve Çevrim içi ekranındaki ileti
  const cWhy = cIn ? '' : await C.evaluate(() => {
    const p = window.__game.p2p;
    return ` [C: ${p.role}/${p.state}, bekleyen "${p.pendingJoin}", oyun ${window.__game.state}, ileti "${document.getElementById('onMsg')?.textContent}"]`;
  });
  check(cIn && !/oda=/.test(cUrl), `Davet bağlantısıyla gelen katıldı (3 kişi), adres çubuğundan kod silindi${cWhy}`);
  await C.close();
  const cOut = await until(A, () => window.__game.p2p.party?.members.length === 2, null, 30000).then(() => true, () => false);
  check(cOut, 'Sayfasını kapatan oyuncu odadan düştü (2 kişi)');
  // Deneme odası: oda sahibinin cihazında döner, katılan WebRTC veri kanalıyla bağlanır
  await A.evaluate(() => document.getElementById('btnSandbox').click());
  await Promise.all([A, B].map((pg) => until(pg, () => window.__game.state === 'playing' && window.__game.net?.me.alive, null, 120000)));
  const rooms = await Promise.all([A, B].map((pg) => pg.evaluate(() => ({ room: window.__game.net.welcome.room, mode: window.__game.net.welcome.mode, p2p: !!window.__game.net.match.p2p, n: window.__game.net.roster.length, names: window.__game.net.roster.map((p) => p.name) }))));
  check(rooms[0].room === rooms[1].room && rooms.every((r) => r.p2p && r.mode === 'sandbox' && r.n === 2 && r.names.includes('Ayla') && r.names.includes('Barış')),
    `Deneme odası ${rooms[0].room} oda sahibinde: ${rooms[1].names.join(' + ')}`);
  // Maç oda sahibinin Web Worker'ında döner (hostBackend.js): ana iş parçacığında oda yok
  const hostKind = await A.evaluate(() => ({ kind: window.__game.p2p.host?.kind, rooms: window.__game.p2p.rooms }));
  check(hostKind.kind === 'worker' && hostKind.rooms === null, `Maç oda sahibinin ayrı iş parçacığında (${hostKind.kind})`);
  // A yürür; B'nin ekranında A'nın modeli aynı yere gelir (anlık görüntüler veri kanalından)
  const aStart = await A.evaluate(() => window.__game.player.pos.toArray());
  await A.keyboard.down('KeyW');
  await until(A, (p0) => Math.hypot(window.__game.player.pos.x - p0[0], window.__game.player.pos.z - p0[2]) > 2, aStart, 120000).catch(() => {});
  await A.keyboard.up('KeyW');
  await sleep(2500);
  const aNow = await A.evaluate(() => ({ pos: window.__game.player.pos.toArray(), slot: window.__game.net.slot }));
  const follow = await until(B, ([slot, p]) => {
    const r = window.__game.net.remotes.map.get(slot);
    return r && r.hasPose && Math.hypot(r.pos.x - p[0], r.pos.z - p[2]) < 0.3 ? Math.hypot(r.pos.x - p[0], r.pos.z - p[2]) : false;
  }, [aNow.slot, aNow.pos], 30000).then((h) => h.jsonValue(), () => null);
  check(follow !== null && Math.hypot(aNow.pos[0] - aStart[0], aNow.pos[2] - aStart[2]) > 2,
    `B, oda sahibinin yürüyüşünü gördü: ${Math.hypot(aNow.pos[0] - aStart[0], aNow.pos[2] - aStart[2]).toFixed(1)} m, fark ${follow === null ? '?' : (follow * 100).toFixed(1)} cm`);
  // B de yürür: komutları veri kanalından oda sahibine gider, tahmin uzlaşır
  const bStart = await B.evaluate(() => window.__game.player.pos.toArray());
  await B.keyboard.down('KeyW');
  await until(B, (p0) => Math.hypot(window.__game.player.pos.x - p0[0], window.__game.player.pos.z - p0[2]) > 2, bStart, 120000).catch(() => {});
  await B.keyboard.up('KeyW');
  await sleep(2500);
  const bNow = await B.evaluate(() => ({ pos: window.__game.player.pos.toArray(), slot: window.__game.net.slot, err: window.__game.net.stats.predErr }));
  const followB = await until(A, ([slot, p]) => {
    const r = window.__game.net.remotes.map.get(slot);
    return r && r.hasPose && Math.hypot(r.pos.x - p[0], r.pos.z - p[2]) < 0.3;
  }, [bNow.slot, bNow.pos], 30000).then(() => true, () => false);
  check(followB && bNow.err < 0.01, `Oda sahibi katılanın yürüyüşünü gördü; katılanda tahmin farkı ${(bNow.err * 100).toFixed(2)} cm`);
  await B.screenshot({ path: join(shots, '39b-p2p-guest.png') });
  // Oda sahibi odayı kapatır: katılan maçtan düşer, uyarıyla menüye döner
  await A.evaluate(() => {
    window.__game.leaveOnline();
    window.__game.p2p.leave();
  });
  const gone = await until(B, () => !window.__game.p2p.role && window.__game.state !== 'playing', null, 60000).then(() => true, () => false);
  const bState = await B.evaluate(() => ({ st: window.__game.state, err: document.getElementById('ldErr').hidden ? '' : document.getElementById('ldErr').textContent }));
  check(gone, `Oda kapanınca katılan maçtan çıktı (${bState.st}${bState.err ? `: "${bState.err.replace(/\s+/g, ' ').trim().slice(0, 60)}"` : ''})`);
  // Bağlantı kopması bilerek oluşur: yükleme ekranının konsola yazdığı satır beklenen
  for (let i = errors.length - 1; i >= 0; i--) if (/\[p2p-B\] console: \[DemirSafak\]/.test(errors[i])) errors.splice(i, 1);
  // Yanlış kod: Türkçe hata
  await until(B, () => window.__game.state === 'menu' || !document.getElementById('ldErr').hidden, null, 30000).catch(() => {});
  if (await B.evaluate(() => window.__game.state !== 'menu')) await B.evaluate(() => document.getElementById('ldMenu').click());
  await until(B, () => window.__game.state === 'menu', null, 30000).catch(() => {});
  const bad = await B.evaluate(async () => window.__game.p2p.joinRoom('000000'));
  check(bad.error === 'not_found', `Olmayan oda kodu: ${bad.error}`);
  await A.close();
  await B.close();
  // Telefon: oda kodu tek satır ve ekrana sığar, düğmeler kesilmez, odadayken kod giriş kutusu yok
  const mctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await seedName(mctx, 'Lale');
  await mctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: '', contentType: 'text/css' }));
  await mctx.addInitScript(() => {
    try {
      localStorage.setItem('demirsafak.settings.v1', JSON.stringify({ quality: 'low', levelIntro: false }));
    } catch {
      /* depolama yok */
    }
  });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push(`[p2p-mobile] pageerror: ${e.message}`));
  await mp.goto(pathToFileURL(join(root, 'dist/index.html')).href + q);
  await mp.waitForFunction(() => window.__game && window.__game.state === 'menu' && document.getElementById('loading').hidden, null, { timeout: 90000 });
  await mp.tap('#btnOnline');
  await until(mp, () => !document.getElementById('partyPanel').hidden);
  await mp.evaluate(() => document.getElementById('btnRoomCreate').click());
  await until(mp, () => /^\d{3} \d{3}$/.test(document.getElementById('ppCode').textContent), null, 30000).catch(() => {});
  await sleep(500);
  const mfit = await mp.evaluate(() => {
    const code = document.getElementById('ppCode').getBoundingClientRect();
    const box = document.getElementById('ppCodeBox').getBoundingClientRect();
    const btns = ['btnCodeCopy', 'btnCodeLink'].map((id) => document.getElementById(id).getBoundingClientRect());
    const lh = parseFloat(getComputedStyle(document.getElementById('ppCode')).lineHeight) || 30;
    return {
      oneLine: code.height < lh * 1.5,
      inBox: btns.every((r) => r.width > 40 && r.left >= box.left - 1 && r.right <= box.right + 1) && code.right <= box.right + 1,
      onScreen: box.left >= 0 && box.right <= innerWidth + 1,
      join: document.getElementById('ppJoinForm').offsetParent !== null,
      state: document.querySelector('#onlineScreen .olMeState')?.textContent || document.getElementById('onState').textContent,
    };
  });
  await mp.screenshot({ path: join(shots, '39c-p2p-mobile.png') });
  check(mfit.oneLine && mfit.inBox && mfit.onScreen && !mfit.join && /^oda \d{3} \d{3}$/.test(mfit.state), `Telefonda oda kodu sığıyor, düğmeler kutuda, durum "${mfit.state}"${mfit.oneLine && mfit.inBox && mfit.onScreen && !mfit.join ? '' : ` ${JSON.stringify(mfit)}`}`);
  await mp.evaluate(() => window.__game.p2p.leave());
  await mctx.close();
  sig.close();
  browser = mainBrowser;
  await p2pBrowser.close();
}

if (run('determinism')) {
  console.log('Paylaşılan simülasyon: Node ↔ Chromium determinizmi');
  const { build } = await import('esbuild');
  const { replay } = await import('../shared/sim/replay.js');
  const { buildMission } = await import('../src/level.js');
  const { CollisionWorld } = await import('../shared/sim/collision.js');
  // Tarayıcı paketi: yalnız paylaşılan simülasyon (THREE yok), tek IIFE
  const out = await build({ entryPoints: [join(root, 'shared/sim/replay.js')], bundle: true, format: 'iife', globalName: '__sim', write: false, platform: 'browser', loader: { '.json': 'json' } });
  const code = out.outputFiles[0].text;
  const N = 10000;
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.addScriptTag({ content: code });
  for (const map of ['kizilkum', 'ruins']) {
    const data = JSON.parse(readFileSync(join(root, `shared/maps/${map}.collision.json`), 'utf8'));
    const start = buildMission(new CollisionWorld(), map).playerStart.pos;
    const s0 = { x: start.x, y: start.y, z: start.z };
    const node = replay(data, s0, N, 12345);
    const web = await page.evaluate(([d, st, n]) => window.__sim.replay(d, st, n, 12345), [data, s0, N]);
    const diff = Math.hypot(node.pos.x - web.pos.x, node.pos.y - web.pos.y, node.pos.z - web.pos.z);
    check(diff <= 0.001, `${map}: ${N} komut sonrası Node–Chromium konum farkı ${(diff * 1000).toFixed(3)} mm (≤ 1 mm; yol ${node.dist.toFixed(0)} m, ${node.wallHits} duvar teması)`);
    check(node.checkpoints.join() === web.checkpoints.join(), `${map}: her 1000 tick'in konum özeti aynı (${web.checkpoints.slice(-1)[0]})`);
  }
  await page.close();
}

await browser.close();
const real = errors.filter((e) => !/favicon|ERR_FILE_NOT_FOUND|net::/.test(e));
check(real.length === 0, `Konsolda hata yok${real.length ? `:\n    ${real.slice(0, 10).join('\n    ')}` : ''}`);
console.log(failed ? `\n${failed} kontrol başarısız.` : '\nTüm kontroller geçti.');
process.exit(failed ? 1 : 0);
