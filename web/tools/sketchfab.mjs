// Sketchfab arama ve indirme aracı (Docs/SKETCHFAB_PLAN.md → B1).
//   node tools/sketchfab.mjs search "<sorgu>" [--max-faces 150000] [--count 12]
//       Yalnız indirilebilir ve CC BY / CC0 modeller; anahtar gerekmez.
//   node tools/sketchfab.mjs get <uid> <klasör> [--glb]
//       SKETCHFAB_API_TOKEN ortam değişkeni gerekir (anahtar yalnız ortamdan okunur, asla dosyaya/günlüğe yazılmaz).
//       Lisansı yeniden denetler, GLB'yi (yoksa glTF zip'ini) SourceAssets/Sketchfab/<klasör>/original/'a indirir,
//       yanına asset_info.json (başlık, yazar, lisans, adres, özet) yazar. Sonra tools/prepare-prop.mjs ile hazırlanır.
//   node tools/sketchfab.mjs list
//       tools/sketchfab-shortlist.json adaylarını gösterir (kim, ne için, indirildi mi).
import { writeFile, mkdir, readFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const API = 'https://api.sketchfab.com/v3';
// Oyunda yalnız bu lisanslar (ticari kullanım + atıf). NC, ND, SA ve "Standard" alınmaz
const OK_LICENSES = new Map([
  ['322a749bcfa841b29dff1e8a1bb74b0b', 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)'],
  ['7c23a1ba438d4306920229c12afcb5f9', 'CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/)'],
]);

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : def;
}

async function json(url, auth = false) {
  const headers = {};
  if (auth) {
    const t = process.env.SKETCHFAB_API_TOKEN;
    if (!t) throw new Error('SKETCHFAB_API_TOKEN ortam değişkeni yok: ortam ayarına ekleyip yeni oturum aç (anahtar sohbete yazılmaz)');
    headers.Authorization = `Token ${t}`;
  }
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}: ${url.replace(/\?.*/, '')}`);
  return r.json();
}

// Arama sonucunda lisansın kimliği uid'dedir, model ayrıntısında uri'nin sonunda
export function licenseUid(lic) {
  return lic?.uid || lic?.uri?.split('/').filter(Boolean).pop() || null;
}

export function licenseOk(lic) {
  return OK_LICENSES.has(licenseUid(lic));
}

async function search(q) {
  const maxFaces = Number(arg('--max-faces', 150000));
  const count = Number(arg('--count', 12));
  const rows = [];
  for (const license of ['by', 'cc0']) {
    const u = `${API}/search?type=models&downloadable=true&license=${license}&sort_by=-likeCount&count=24&q=${encodeURIComponent(q)}`;
    const d = await json(u);
    for (const m of d.results || []) if (licenseOk(m.license) && m.faceCount <= maxFaces) rows.push(m);
  }
  rows.sort((a, b) => b.likeCount - a.likeCount);
  for (const m of rows.slice(0, count)) {
    const glb = m.archives?.glb?.size ? `${(m.archives.glb.size / 1048576).toFixed(1)} MB` : '?';
    console.log(`${m.uid}  ${String(m.likeCount).padStart(5)}♥  ${String(m.faceCount).padStart(7)} üçgen  ${glb.padStart(8)}  ${m.license.label.padEnd(16)}  ${m.user.username} — ${m.name}`);
  }
  if (!rows.length) console.log('Uygun model yok (indirilebilir + CC BY/CC0 + üçgen sınırı).');
}

async function get(uid, folder) {
  if (!/^[a-f0-9]{32}$/.test(uid || '')) throw new Error('uid 32 haneli onaltılık olmalı');
  if (!/^[a-z0-9_]+$/.test(folder || '')) throw new Error('klasör adı küçük harf, rakam ve _ olmalı');
  const meta = await json(`${API}/models/${uid}`);
  if (!licenseOk(meta.license)) throw new Error(`Lisans uygun değil: ${meta.license?.label || 'yok'} (yalnız CC BY / CC0)`);
  if (!meta.isDownloadable) throw new Error('Model indirilebilir değil');
  const dl = await json(`${API}/models/${uid}/download`, true);
  const pick = dl.glb || dl.gltf;
  if (!pick?.url) throw new Error('İndirme bağlantısı gelmedi');
  const isGlb = !!dl.glb;
  const dir = path.join(ROOT, 'SourceAssets/Sketchfab', folder);
  await mkdir(path.join(dir, 'original'), { recursive: true });
  const r = await fetch(pick.url);
  if (!r.ok) throw new Error(`İndirme ${r.status} (${new URL(pick.url).host}: bu alanın ağ izni gerekebilir)`);
  const buf = Buffer.from(await r.arrayBuffer());
  const file = path.join(dir, 'original', isGlb ? 'model.glb' : 'model.zip');
  await writeFile(file, buf);
  if (!isGlb) execFileSync('unzip', ['-o', '-q', file, '-d', path.join(dir, 'original')]);
  const info = {
    title: meta.name,
    author: `${meta.user.displayName || meta.user.username} (https://sketchfab.com/${meta.user.username})`,
    license: OK_LICENSES.get(licenseUid(meta.license)),
    source: meta.viewerUrl,
    downloadDate: new Date().toISOString().slice(0, 10),
    originalBytes: buf.length,
    sha256: createHash('sha256').update(buf).digest('hex'),
    faces: meta.faceCount,
    changes: 'tools/prepare-prop.mjs ile sadeleştirildi, dokular ayrı JPEG; marka/logo varsa boyandı.',
  };
  await writeFile(path.join(dir, 'asset_info.json'), `${JSON.stringify(info, null, 2)}\n`);
  console.log(`İndirildi: ${path.relative(ROOT, file)} (${(buf.length / 1048576).toFixed(1)} MB) · ${info.license} · ${info.author}`);
}

async function list() {
  const L = JSON.parse(await readFile(path.join(ROOT, 'web/tools/sketchfab-shortlist.json'), 'utf8'));
  for (const m of L.models) {
    let have = false;
    try {
      await access(path.join(ROOT, 'SourceAssets/Sketchfab', m.folder, 'asset_info.json'));
      have = true;
    } catch {
      /* yok */
    }
    process.stdout.write(`${have ? '✓' : '·'} ${m.folder.padEnd(22)} ${m.uid}  ${m.use}  — ${m.author}, ${m.title}\n`);
  }
}

const [cmd, a1, a2] = process.argv.slice(2);
const run = cmd === 'search' ? () => search(a1 || '') : cmd === 'get' ? () => get(a1, a2) : cmd === 'list' ? list : null;
if (!run) {
  console.log('Kullanım: search "<sorgu>" | get <uid> <klasör> | list');
  process.exit(1);
}
run().catch((e) => {
  console.error(`Hata: ${e.message}`);
  process.exit(1);
});
