// BlackOps ("Tactical Strike", kullanıcının kendi oyunu; https://github.com/ilerisoyomer34-coder/BlackOps) silah
// modellerini Demir Şafak'ın kaynak düzenine alır. Kaynak modeller orada zaten temizlenmiş (eksen, ölçek, ayrı
// şarjör) glTF JSON'lardır (dokular gömülü WebP); hepsi CC BY 4.0 (yazar ve kaynak asset.extras'ta).
//  - Animasyonlar atılır (oyunun kendi şarjör değiştirme/çekme görünümü var)
//  - Yardımcı boş düğümler (IK_L, IK_R, MUZZLE) atılır, dünya konumları asset_info.json'a yazılır: noktalar
//    weapon-glb-map.json'a bunlardan seçilir
//  - Çıktı: SourceAssets/Sketchfab/blackops_<id>/original/<id>.glb + asset_info.json
// Kullanım (web/ içinden): node tools/import-blackops.mjs <blackops deposu> [id ...]
//   id yoksa varsayılan liste; --info yalnız sınır kutusu ve noktaları yazar
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const info = process.argv.includes('--info');
const src = args.shift();
if (!src) throw new Error('Kullanım: node tools/import-blackops.mjs <blackops deposu> [id ...]');
// Demir Şafak'ta karşılığı olmayan silahlar (AK-47, MP7, XM1014 = M4 Super 90, Desert Eagle, AWP/AWM zaten var;
// M4A4 ve M4A1-S iki M4'ün yanında üçüncü dördüncü M4 olurdu; C4 bombası alınmaz)
const DEFAULT = ['usps', 'ssg08', 'mp9', 'karambit', 'glock', 'p250', 'fiveseven', 'tec9', 'mac10', 'ump45', 'p90',
  'galil', 'famas', 'aug', 'nova', 'm249'];
// Bomba modelleri (he, flash, smoke) ayrıca istenince: node tools/import-blackops.mjs <depo> he flash smoke
const ids = args.length ? args : DEFAULT;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const id of ids) {
  // 2K sürümü (dokular gömülü); kök dizindekiler dokuyu yanında tutar
  const cand = [join(src, 'assets/models/2k', `vm_${id}.json`), join(src, 'assets/models', `vm_${id}.json`)];
  const file = cand.find(existsSync);
  if (!file) throw new Error(`${id}: model yok`);
  const json = JSON.parse(readFileSync(file, 'utf8'));
  // Dışarıdaki dokular (kök dizindeki modeller): 2k klasöründen okunur
  const resources = {};
  for (const img of json.images || []) {
    if (img.uri && !img.uri.startsWith('data:')) {
      const p = [join(src, 'assets/models/2k', img.uri), join(dirname(file), img.uri)].find(existsSync);
      resources[img.uri] = new Uint8Array(readFileSync(p));
    }
  }
  const doc = await io.readJSON({ json, resources });
  const R = doc.getRoot();
  const credit = R.getAsset().extras || {};
  for (const a of R.listAnimations()) a.dispose();
  const points = {};
  for (const n of R.listNodes()) {
    const name = n.getName();
    if (!n.getMesh() && /^(IK_L|IK_R|MUZZLE|SHELL)$/.test(name)) {
      const m = n.getWorldMatrix();
      points[name] = [m[12], m[13], m[14]].map((v) => +v.toFixed(4));
      if (name !== 'SHELL') n.dispose();
    }
  }
  await doc.transform(prune());
  const scene = R.listScenes()[0];
  const b = getBounds(scene);
  const parts = R.listNodes().filter((n) => n.getMesh()).map((n) => n.getName());
  const out = { id, title: credit.title, author: credit.author, license: credit.license, source: credit.source,
    bounds: { min: b.min.map((v) => +v.toFixed(4)), max: b.max.map((v) => +v.toFixed(4)) }, points, parts };
  if (info) { console.log(JSON.stringify(out)); continue; }
  const dir = join(repo, 'SourceAssets/Sketchfab', `blackops_${id}`);
  mkdirSync(join(dir, 'original'), { recursive: true });
  await io.write(join(dir, 'original', `${id}.glb`), doc);
  writeFileSync(join(dir, 'asset_info.json'), `${JSON.stringify({
    title: credit.title, author: credit.author, license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    source: credit.source, via: 'BlackOps (Tactical Strike) deposu, assets/models/2k',
    changes: 'BlackOps’ta: fazlalık parçalar silindi, ölçek ve eksen düzeltildi, şarjör ayrıldı, dokular WebP. Burada: animasyonlar ve yardımcı düğümler atıldı.',
    points, bounds: out.bounds,
  }, null, 2)}\n`);
  console.log(id, out.title, out.bounds, JSON.stringify(points), parts.join(','));
}
