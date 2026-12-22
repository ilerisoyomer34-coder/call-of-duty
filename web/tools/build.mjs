// Derleme: src/ modüllerini tek dosyalık oyuna paketler.
//  dist/index.html    → bağımsız (three.js ve tüm modeller gömülü, çevrimdışı çift tıkla açılır)
//  dist/artifact.html → claude.ai Artifact sürümü: three.js CDN'den (jsDelivr, olmazsa unpkg),
//                       modeller ve dokular sayfanın yanında yayımlanan dosyalardan (assets/...) okunur.
//                       Artifact .glb sunmadığı için GLB'ler base64 metin (.glb.txt) olarak yayımlanır;
//                       bunlar dist/artifact-assets/ altına üretilir (depoya girmez, her derlemede yenilenir)
//  dist/pwa/          → yüklenebilir web uygulaması (gh-pages dalına yayımlanır, tools/deploy-pages.mjs): three.js paketin içinde,
//                       modeller gerçek dosya, manifest + simgeler + hizmet çalışanı (ilk açılıştan sonra çevrimdışı)
//  dist/app/          → mağaza uygulaması (App Store / Google Play, Capacitor kabuğu: mobile/). PWA gibi ama manifest ve
//                       hizmet çalışanı yok (dosyalar zaten uygulamanın içinde), yazı tipleri yerel (src/fonts/), __STORE__
//                       açık (kurgusal silah adları, geri tuşu). Depoya girmez; mobile/ içinde `npm run sync` kopyalar
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync, rmSync, copyFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeBuildHash } from '../server/game/buildhash.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Çevrim içi sürüm denetimi: istemci, sunucunun hesapladığı paylaşılan kod özetini el sıkışmada gönderir
const BUILD_HASH = computeBuildHash(root);
const THREE_VERSION = JSON.parse(readFileSync(join(root, 'node_modules/three/package.json'), 'utf8')).version;
export const THREE_CDNS = [
  `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/build/three.module.min.js`,
  `https://unpkg.com/three@${THREE_VERSION}/build/three.module.min.js`,
];
// three'nin kendi window.__THREE__ değişkeniyle çakışmasın diye ayrı ad
const THREE_GLOBAL = '__DS_THREE';
const ASSET_EXT = /\.(glb|jpg|jpeg|png|ogg)$/i;
// Fizik motoru Rapier (kullanıcı isteği "fizik motorunu değiştir, en iyisini koy": web için ölçümlerde en hızlı ve
// eklemleri en kararlı motor Rapier; şimdi onun SIMD derlemesi): tarayıcı WebAssembly SIMD destekliyorsa
// rapier3d-simd-compat, desteklemiyorsa (iOS 16.3 ve öncesi gibi) aynı sürümün düz derlemesi. Oyunun açılışını
// bekletmeden arka planda yüklenir (src/physics.js). Bağımsız sürümde ikisi de pakete gömülü; PWA ve mağaza
// uygulamasında sayfanın yanında yerel dosya (SIMD çevrimdışı önbellekte, düz olan ilk kullanımda); Artifact'ta CDN
const RAPIER_PKG = '@dimforge/rapier3d-compat';
const RAPIER_SIMD_PKG = '@dimforge/rapier3d-simd-compat';
const RAPIER_VERSION = JSON.parse(readFileSync(join(root, `node_modules/${RAPIER_PKG}/package.json`), 'utf8')).version;
const RAPIER_SIMD_VERSION = JSON.parse(readFileSync(join(root, `node_modules/${RAPIER_SIMD_PKG}/package.json`), 'utf8')).version;
// Uzantı .js: .mjs'yi her sunucu JavaScript türüyle vermiyor (application/octet-stream → modül yüklenmez);
// GitHub Pages, Capacitor kabuğu ve basit yerel sunucular .js'yi hep doğru tanır
const RAPIER_FILE = 'vendor/rapier.js';
const RAPIER_SIMD_FILE = 'vendor/rapier-simd.js';
const RAPIER_SRC = join(root, `node_modules/${RAPIER_PKG}/dist/rapier.mjs`);
const RAPIER_SIMD_SRC = join(root, `node_modules/${RAPIER_SIMD_PKG}/dist/rapier.mjs`);
// Apache-2.0: dağıtılan dosyanın yanında lisans metni (önbelleğe girmez; iki derlemenin lisansı aynı)
const RAPIER_LICENSE = join(root, `node_modules/${RAPIER_SIMD_PKG}/LICENSE`);
const cdnPair = (pkg, v) => [`https://cdn.jsdelivr.net/npm/${pkg}@${v}/dist/rapier.mjs`, `https://unpkg.com/${pkg}@${v}/dist/rapier.mjs`];
export const RAPIER_CDNS = cdnPair(RAPIER_PKG, RAPIER_VERSION);
export const RAPIER_SIMD_CDNS = cdnPair(RAPIER_SIMD_PKG, RAPIER_SIMD_VERSION);
const AS_TEXT = /\.glb$/i; // Artifact'ın sunmadığı ikili türler
const publishedPath = (p) => (AS_TEXT.test(p) ? `${p}.txt` : p);

// assets/ altındaki tüm model ve dokular (yol: 'assets/weapons/mar556.glb' gibi)
export function listAssets() {
  const out = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (ASSET_EXT.test(f)) out.push(relative(root, p).split('\\').join('/'));
    }
  };
  if (existsSync(join(root, 'assets'))) walk(join(root, 'assets'));
  return out.sort();
}

// virtual:game-assets → { mode, files }. 'embed': base64 içerik (tek dosya, çevrimdışı);
// 'url': göreli adres (Artifact'ta ve PWA'da sayfanın yanındaki dosyalar); urlOf yayımlanan adı verir
function assetsPlugin(mode, urlOf = publishedPath) {
  return {
    name: 'game-assets',
    setup(b) {
      b.onResolve({ filter: /^virtual:game-assets$/ }, () => ({ path: 'game-assets', namespace: 'assets' }));
      b.onLoad({ filter: /.*/, namespace: 'assets' }, () => {
        const files = {};
        for (const p of listAssets()) files[p] = mode === 'embed' ? readFileSync(join(root, p)).toString('base64') : urlOf(p);
        return { contents: `export default ${JSON.stringify({ mode, files })};`, loader: 'js' };
      });
    },
  };
}

// virtual:rapier → loadRapier(): sürüme göre motorun nereden geleceği (yukarıdaki açıklama)
function rapierPlugin(kind) {
  // loadRapier(simd): SIMD destekleniyorsa (physics.js → wasmSimd) SIMD derlemesi
  const code = {
    standalone: `export const loadRapier = (simd) => (simd ? import('${RAPIER_SIMD_PKG}') : import('${RAPIER_PKG}'));`,
    local: `export const loadRapier = (simd) => import(new URL(simd ? ${JSON.stringify(RAPIER_SIMD_FILE)} : ${JSON.stringify(RAPIER_FILE)}, document.baseURI).href);`,
    artifact: `const URLS = ${JSON.stringify(RAPIER_CDNS)};
const SIMD_URLS = ${JSON.stringify(RAPIER_SIMD_CDNS)};
export async function loadRapier(simd) {
  let last;
  for (const u of simd ? SIMD_URLS : URLS) {
    try { return await import(u); } catch (e) { last = e; }
  }
  throw last;
}`,
  };
  const key = kind === 'standalone' ? 'standalone' : kind === 'artifact' ? 'artifact' : 'local';
  return {
    name: 'rapier',
    setup(b) {
      b.onResolve({ filter: /^virtual:rapier$/ }, () => ({ path: 'rapier', namespace: 'rapier' }));
      b.onLoad({ filter: /.*/, namespace: 'rapier' }, () => ({ contents: code[key], loader: 'js', resolveDir: root }));
    },
  };
}

// Sunucusuz odanın maç işçisi (src/net/hostWorker.js → src/net/hostBackend.js): oda sahibinin tarayıcısında maç ayrı
// iş parçacığında döner. Tek paket (iife, three içinde: işçide küresel değişken yok); bağımsız sürümde kaynağı
// sayfaya gömülür, diğerlerinde sayfanın yanında dosya (PWA'da ilk kullanımda iner) ve metin olarak okunup Blob'dan
// kurulur (güvenlik politikası worker-src blob:)
const HOST_WORKER_FILE = 'vendor/host-worker.js';
let hostWorkerCode = null;
async function hostWorkerSource() {
  if (hostWorkerCode) return hostWorkerCode;
  const r = await build({
    entryPoints: [join(root, 'src/net/hostWorker.js')],
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020',
    write: false,
    legalComments: 'none',
    banner: { js: COPYRIGHT_BANNER },
    define: { __BUILD_HASH__: JSON.stringify(BUILD_HASH), __STORE__: 'false' },
  });
  hostWorkerCode = r.outputFiles[0].text;
  return hostWorkerCode;
}

function hostWorkerPlugin(kind) {
  return {
    name: 'host-worker',
    setup(b) {
      b.onResolve({ filter: /^virtual:host-worker$/ }, () => ({ path: 'host-worker', namespace: 'host-worker' }));
      b.onLoad({ filter: /.*/, namespace: 'host-worker' }, async () => ({
        contents:
          kind === 'standalone'
            ? `const CODE = ${JSON.stringify(await hostWorkerSource())};\nexport const workerSource = async () => CODE;`
            : `export async function workerSource() {
  const r = await fetch(new URL(${JSON.stringify(HOST_WORKER_FILE)}, document.baseURI).href);
  if (!r.ok) throw new Error('host-worker: HTTP ' + r.status);
  return r.text();
}`,
        loader: 'js',
      }));
    },
  };
}

// 'three' içe aktarımlarını, yükleyicinin küresel değişkene koyduğu modüle bağlar
async function threeGlobalPlugin() {
  const names = Object.keys(await import(pathToFileURL(join(root, 'node_modules/three/build/three.module.js')).href));
  return {
    name: 'three-global',
    setup(b) {
      b.onResolve({ filter: /^three$/ }, () => ({ path: 'three', namespace: 'three-global' }));
      b.onLoad({ filter: /.*/, namespace: 'three-global' }, () => ({
        contents: `const T = globalThis.${THREE_GLOBAL};\nexport const { ${names.join(', ')} } = T;`,
        loader: 'js',
      }));
    },
  };
}

const COPYRIGHT_BANNER = `/*! Demir Şafak © ${new Date().getUTCFullYear()} Ömer İlerisoy ve Tarık Kerem Öz. Tüm hakları saklıdır. İzinsiz kopyalanamaz, dağıtılamaz, değiştirilemez (LICENSE). Üçüncü taraf bileşenler kendi lisanslarıyla: oyunda Emeği geçenler → Lisanslar. */`;

// İçerik Güvenliği Politikası (yalnız PWA; GitHub Pages başlık eklemeye izin vermediği için <meta>). Satır içi
// betiklere karmalarıyla izin verilir: sayfaya sonradan sokulan (XSS) ya da değiştirilen betik çalışmaz. WebAssembly
// (Rapier, meshoptimizer) 'wasm-unsafe-eval' ister; eval/new Function yok. Sunucu adresi oyuncunun girdiği
// herhangi bir https/wss olabilir. Mağaza uygulamasında yok: Capacitor köprüsünü satır içi betik olarak ekler;
// Artifact'ta sayfayı claude.ai sarar, Artifact'ın kendi politikası geçerli
export function withCsp(html) {
  const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  const policy = [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(' ')} 'wasm-unsafe-eval'`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    // blob:/data: GLTF yükleyicisinin model içi dokuları ve gömülü tamponları fetch ile okumasıdır
    "connect-src 'self' blob: data: https: wss: http://localhost:* ws://localhost:* http://127.0.0.1:* ws://127.0.0.1:*",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
  return html.replace('<meta charset="utf-8">', () => `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n<meta name="referrer" content="no-referrer">`);
}

// kind: 'standalone' (her şey gömülü), 'artifact' (three dışarıdan, GLB'ler .txt), 'pwa' ve 'app' (three içeride, dosyalar
// olduğu gibi; 'app' mağaza sürümü bayrağıyla)
async function bundle(kind) {
  const artifact = kind === 'artifact';
  const plugins = [kind === 'standalone' ? assetsPlugin('embed') : assetsPlugin('url', artifact ? publishedPath : (p) => p), rapierPlugin(kind), hostWorkerPlugin(kind)];
  if (artifact) plugins.push(await threeGlobalPlugin());
  const r = await build({
    entryPoints: [join(root, 'src/main.js')],
    bundle: true,
    format: artifact ? 'iife' : 'esm',
    minify: true,
    target: 'es2020',
    write: false,
    legalComments: 'none',
    // Telif bildirimi (küçültülmüş paketin başında kalır); üçüncü taraf lisansları oyundaki Lisanslar ekranında
    banner: { js: COPYRIGHT_BANNER },
    define: { __BUILD_HASH__: JSON.stringify(BUILD_HASH), __STORE__: kind === 'app' ? 'true' : 'false' },
    plugins,
  });
  return r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}

// Artifact yükleyicisi: three.js'i önce jsDelivr'dan ister, yanıt gecikir ya da hata verirse unpkg'yi
// dener; hangisi önce gelirse oyun onunla başlar. İkisi de olmazsa yükleme ekranında nedenini yazar.
function artifactLoader(game) {
  return `const URLS=${JSON.stringify(THREE_CDNS)};
const B=window.__boot;
function loadThree(){return new Promise((resolve,reject)=>{const errs=[];let settled=false,started=0,failed=0;
const next=()=>{if(settled||started>=URLS.length)return;const u=URLS[started++];
import(u).then((m)=>{if(!settled){settled=true;resolve(m);}},(e)=>{errs.push(new URL(u).host+': '+((e&&e.message)||e));failed++;
if(failed===URLS.length){settled=true;reject(new Error(errs.join(' · ')));}else next();});
setTimeout(next,8000);};next();});}
try{B&&B.step('Grafik kütüphanesi indiriliyor',0.05);globalThis.${THREE_GLOBAL}=await loadThree();}
catch(e){if(B)B.fail('Grafik kütüphanesi indirilemedi',e,'three.js dosyası jsDelivr ve unpkg üzerinden alınamadı. İnternet bağlantını kontrol edip yeniden dene.');else console.error(e);}
if(globalThis.${THREE_GLOBAL}){${game}}`;
}

const shell = readFileSync(join(root, 'src/shell.html'), 'utf8');
const split = shell.indexOf('<div id="app">');
const headPart = shell.slice(0, split);
const bodyPart = shell.slice(split);

mkdirSync(join(root, 'dist'), { recursive: true });

// Tam sayfa (bağımsız ve PWA sürümü); extraHead <head>'e eklenir
const page = (code, extraHead = '') => `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${extraHead}${headPart}</head>
<body>
${bodyPart.replace('<!--SCRIPT-->', () => `<script type="module">${code}</script>`)}
</body>
</html>
`;

const standalone = page(await bundle('standalone'));
writeFileSync(join(root, 'dist/index.html'), standalone);

const light = artifactLoader(await bundle('artifact'));
const artifactHtml = shell.replace('<!--SCRIPT-->', () => `<script type="module">${light}</script>`);
writeFileSync(join(root, 'dist/artifact.html'), artifactHtml);
// Artifact yayınında sayfanın yanına konacak dosyalar (yayımlanan yol → kaynak yol, depo köküne göre)
const publishFiles = {};
for (const p of listAssets()) {
  const pub = publishedPath(p);
  if (pub === p) publishFiles[pub] = `web/${p}`;
  else {
    const out = join(root, 'dist/artifact-assets', pub);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, readFileSync(join(root, p)).toString('base64'));
    publishFiles[pub] = `web/dist/artifact-assets/${pub}`;
  }
}
mkdirSync(join(root, 'dist/artifact-assets/vendor'), { recursive: true });
writeFileSync(join(root, 'dist/artifact-assets', HOST_WORKER_FILE), await hostWorkerSource());
publishFiles[HOST_WORKER_FILE] = `web/dist/artifact-assets/${HOST_WORKER_FILE}`;
writeFileSync(join(root, 'dist/artifact-files.json'), JSON.stringify(publishFiles, null, 2) + '\n');

// PWA: dist/pwa/ her derlemede sıfırdan kurulur (silinen model eski kopyasıyla kalmasın)
const PWA = {
  name: 'Demir Şafak',
  description: 'Tarayıcıda oynanan birinci şahıs taktiksel savaş oyunu.',
  color: '#0d1013', // shell.html → --ink
  icons: ['icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png', 'favicon-32.png'],
};
const pwaDir = join(root, 'dist/pwa');
rmSync(pwaDir, { recursive: true, force: true });
mkdirSync(pwaDir, { recursive: true });
// gh-pages dalının kökü bu klasördür: Jekyll çalışmasın (dosyalar olduğu gibi sunulsun). Önbelleğe girmez.
writeFileSync(join(pwaDir, '.nojekyll'), '');
const pwaHead = `<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="${PWA.color}">
<link rel="icon" type="image/png" sizes="32x32" href="icons/favicon-32.png">
<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="${PWA.name}">
`;
const pwaHtml = withCsp(page(await bundle('pwa'), pwaHead));
writeFileSync(join(pwaDir, 'index.html'), pwaHtml);
for (const p of listAssets()) {
  mkdirSync(dirname(join(pwaDir, p)), { recursive: true });
  copyFileSync(join(root, p), join(pwaDir, p));
}
mkdirSync(join(pwaDir, 'vendor'), { recursive: true });
copyFileSync(RAPIER_SRC, join(pwaDir, RAPIER_FILE));
copyFileSync(RAPIER_SIMD_SRC, join(pwaDir, RAPIER_SIMD_FILE));
copyFileSync(RAPIER_LICENSE, join(pwaDir, 'vendor/rapier-LICENSE.txt'));
writeFileSync(join(pwaDir, HOST_WORKER_FILE), await hostWorkerSource());
mkdirSync(join(pwaDir, 'icons'), { recursive: true });
for (const f of PWA.icons) copyFileSync(join(root, 'src/pwa/icons', f), join(pwaDir, 'icons', f));
// start_url/scope/id göreli: site hangi alt yolda yayımlanırsa (ör. /call-of-duty/web/dist/pwa/) orası olur
const manifest = {
  id: './',
  name: PWA.name,
  short_name: PWA.name,
  description: PWA.description,
  lang: 'tr',
  dir: 'ltr',
  start_url: './',
  scope: './',
  display: 'fullscreen',
  orientation: 'landscape',
  background_color: PWA.color,
  theme_color: PWA.color,
  categories: ['games'],
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
writeFileSync(join(pwaDir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
// Hizmet çalışanı: önbelleğe alınacak her dosya ve içerik özetinden sürüm (değişince güncelleme iner)
// Yalnız deniz muharebesinde (Mavi Vatan) ve birkaç haritada kullanılan büyük araç/gemi modelleri kurulumda inmez:
// ilk açıldıklarında hizmet çalışanı önbelleğe alır (yoksa her oyuncuya ~45 MB fazladan iner)
// Düz (SIMD'siz) fizik derlemesi yalnız SIMD'siz tarayıcıda iner: kurulumda değil ilk kullanımda önbelleğe
// Telsiz sesleri (assets/voice) de kurulumda inmez: ilk okunuşta önbelleğe
// Eğitim Merkezi eşyaları (assets/props/tr*.glb) yalnız poligonda iner: kurulum boyutunu ~8,5 MB büyütmesin
// Maç işçisi yalnız oda kurana gerekir (ilk oda kurulunca); inmemişse maç ana iş parçacığında döner
const LAZY_ASSET = /^(assets\/props\/(hornet|boelcke|yukikaze|z57|b25|kiev|tacsoldier|tigr|kamaz|osprey|tr[A-Z]\w*)\.glb|vendor\/rapier\.js|vendor\/host-worker\.js|assets\/voice\/.*\.ogg)$/;
const allPwa = ['index.html', 'manifest.webmanifest', ...PWA.icons.map((f) => `icons/${f}`), RAPIER_SIMD_FILE, RAPIER_FILE, HOST_WORKER_FILE, ...listAssets()];
const pwaFiles = allPwa.filter((f) => !LAZY_ASSET.test(f));
const pwaLazy = allPwa.filter((f) => LAZY_ASSET.test(f));
const hash = createHash('sha256');
for (const f of allPwa) hash.update(f).update(readFileSync(join(pwaDir, f)));
const pwaVersion = hash.digest('hex').slice(0, 12);
const sw = readFileSync(join(root, 'src/pwa/sw.js'), 'utf8')
  .replace("'__VERSION__'", () => JSON.stringify(pwaVersion))
  .replace('= __FILES__;', () => `= ${JSON.stringify(pwaFiles)};`)
  .replace('= __LAZY__;', () => `= ${JSON.stringify(pwaLazy)};`);
if (/'__VERSION__'|= __FILES__;|= __LAZY__;/.test(sw)) throw new Error('sw.js şablonundaki yer tutucular değiştirilemedi');
writeFileSync(join(pwaDir, 'sw.js'), sw);
const pwaBytes = pwaFiles.reduce((n, f) => n + statSync(join(pwaDir, f)).size, 0);
// Gizlilik politikası: mağaza kayıtlarındaki adres (APP.privacyUrl). Önbelleğe girmez, her açılışta güncel gelir
copyFileSync(join(root, 'src/pwa/privacy.html'), join(pwaDir, 'privacy.html'));

// Mağaza uygulaması (dist/app/): her derlemede sıfırdan
const appDir = join(root, 'dist/app');
rmSync(appDir, { recursive: true, force: true });
mkdirSync(join(appDir, 'fonts'), { recursive: true });
// Boş simge: uygulamanın simgesi kabuktadır; bağlantı olmazsa tarayıcı olmayan /favicon.ico'yu ister (404)
const appHead = `<meta name="theme-color" content="${PWA.color}">
<link rel="icon" href="data:,">
<script>window.__DS_FONTS = 'fonts/fonts.css';</script>
`;
// Google Fonts'a ön bağlantı da kurulmasın (gizlilik politikası: açılışta dışarıya istek yok)
const appHtml = page(await bundle('app'), appHead).replace(/<link rel="preconnect"[^>]*>\n?/g, '');
writeFileSync(join(appDir, 'index.html'), appHtml);
for (const p of listAssets()) {
  mkdirSync(dirname(join(appDir, p)), { recursive: true });
  copyFileSync(join(root, p), join(appDir, p));
}
for (const f of readdirSync(join(root, 'src/fonts'))) copyFileSync(join(root, 'src/fonts', f), join(appDir, 'fonts', f));
mkdirSync(join(appDir, 'vendor'), { recursive: true });
copyFileSync(RAPIER_SRC, join(appDir, RAPIER_FILE));
copyFileSync(RAPIER_SIMD_SRC, join(appDir, RAPIER_SIMD_FILE));
copyFileSync(RAPIER_LICENSE, join(appDir, 'vendor/rapier-LICENSE.txt'));
writeFileSync(join(appDir, HOST_WORKER_FILE), await hostWorkerSource());
copyFileSync(join(root, 'src/pwa/privacy.html'), join(appDir, 'privacy.html'));
const appBytes = [...listAssets(), 'index.html', RAPIER_FILE, RAPIER_SIMD_FILE, HOST_WORKER_FILE].reduce((n, f) => n + statSync(join(appDir, f)).size, 0);

const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} KB`;
const assetKb = Object.values(publishFiles).reduce((n, p) => n + statSync(join(root, '..', p)).size, 0) / 1024;
console.log(`dist/index.html     ${kb(standalone)}  (three@${THREE_VERSION} ve modeller gömülü)`);
console.log(`dist/artifact.html  ${kb(artifactHtml)} + ${assetKb.toFixed(0)} KB ayrı dosya (three CDN)`);
console.log(`dist/pwa/           ${kb(pwaHtml)} sayfa, ${pwaFiles.length} dosya ${(pwaBytes / 1048576).toFixed(1)} MB önbellekte + ${pwaLazy.length} dosya ilk kullanımda (sürüm ${pwaVersion})`);
console.log(`dist/app/           ${kb(appHtml)} sayfa, ${(appBytes / 1048576).toFixed(1)} MB (mağaza uygulaması, depoya girmez)`);
