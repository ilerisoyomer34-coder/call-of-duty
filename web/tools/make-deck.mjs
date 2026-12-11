// Yürünebilir gemi güvertesi: hazır gemi modelinden (web/assets/props/<id>.glb) çarpışma kutuları çıkarır.
// Oyun ızgarası zemini y = 0 sayar (gezinme ağı da öyle); bu yüzden uçuş güvertesi y = 0'a oturtulur, gövde
// görünüşte aşağı uzanır, deniz güvertenin altında çizilir. Model üçgenleri 1 m'lik ızgaraya taranır:
//   güverte hücresi (üst yüzey güverte yüksekliğinde) → yürünür; yüksek hücre (ada, silah, kule) → kutu;
//   güverteye komşu boş hücre → bel hizasında küpeşte (0,6 m: yürüyerek geçilmez, gezinme ağı engel sayar ki
//   yapay zekâ denize yürümesin; oyuncu atlayarak aşar ve denize düşer — kullanıcı isteği);
//   y = 0 zemini yalnız güvertede (floor dikdörtgenleri; dışarısı deniz, düşülür).
// Çıktı src/maps/<id>Deck.json (Node ve tarayıcı aynı kutuları kurar). Kullanım: node tools/make-deck.mjs kiev [--check]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [id = 'kiev'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const CHECK = process.argv.includes('--check');
const PROPS = JSON.parse(readFileSync(join(root, 'src/propAssets.json'), 'utf8'));
const info = PROPS[id];
const CELL = 1;
const DECK_TOL = 0.75; // güverte sayılan üst yüzey farkı (m)
const WALL_H = 0.6; // küpeşte (görünmez; zıplama ~0,77 m aşar, adım 0,45 m aşamaz)
const MAX_H = 40;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(join(root, 'assets/props', `${id}.glb`));
const tris = [];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const M = node.getWorldMatrix();
  for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION');
    const idx = p.getIndices();
    const n = idx ? idx.getCount() : pos.getCount();
    const a = [0, 0, 0];
    const v = (i) => {
      pos.getElement(i, a);
      const [x, y, z] = a;
      return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
    };
    for (let t = 0; t < n; t += 3) tris.push([0, 1, 2].map((k) => v(idx ? idx.getScalar(t + k) : t + k)));
  }
}
// vehicleProps.js ile aynı dönüşüm: yön, ölçek (boy), yatayda kutu ortası, taban y = 0
let min = [Infinity, Infinity, Infinity];
let max = [-Infinity, -Infinity, -Infinity];
for (const t of tris) for (const p of t) for (let i = 0; i < 3; i++) (min[i] = Math.min(min[i], p[i])), (max[i] = Math.max(max[i], p[i]));
const yaw = { '+z': Math.PI, '-z': 0, '+x': Math.PI / 2, '-x': -Math.PI / 2 }[info.forward] ?? 0;
const along = info.forward.includes('x') ? max[0] - min[0] : max[2] - min[2];
const s = info.length / along;
const cx = (min[0] + max[0]) / 2;
const cz = (min[2] + max[2]) / 2;
const c = Math.cos(yaw);
const sn = Math.sin(yaw);
const G = ([x, y, z]) => {
  const lx = (x - cx) * s;
  const lz = (z - cz) * s;
  return [c * lx + sn * lz, (y - min[1]) * s, -sn * lx + c * lz];
};
const gt = tris.map((t) => t.map(G));
let bx0 = Infinity;
let bx1 = -Infinity;
let bz0 = Infinity;
let bz1 = -Infinity;
for (const t of gt) for (const p of t) (bx0 = Math.min(bx0, p[0])), (bx1 = Math.max(bx1, p[0])), (bz0 = Math.min(bz0, p[2])), (bz1 = Math.max(bz1, p[2]));
const x0 = Math.floor(bx0) - 2;
const z0 = Math.floor(bz0) - 2;
const W = Math.ceil(bx1 - x0) + 3;
const H = Math.ceil(bz1 - z0) + 3;
const top = new Float32Array(W * H).fill(-1);
// Üçgeni ızgaraya tara: hücre merkezi üçgenin içindeyse o noktadaki yükseklik (dik yüzler kenarlarıyla)
for (const [a, b, d] of gt) {
  const ix0 = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]) - x0));
  const ix1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], d[0]) - x0));
  const iz0 = Math.max(0, Math.floor(Math.min(a[2], b[2], d[2]) - z0));
  const iz1 = Math.min(H - 1, Math.floor(Math.max(a[2], b[2], d[2]) - z0));
  const den = (b[2] - d[2]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[2] - d[2]);
  for (let iz = iz0; iz <= iz1; iz++)
    for (let ix = ix0; ix <= ix1; ix++) {
      let y = -1;
      if (Math.abs(den) > 1e-9) {
        const px = x0 + ix + 0.5;
        const pz = z0 + iz + 0.5;
        const l1 = ((b[2] - d[2]) * (px - d[0]) + (d[0] - b[0]) * (pz - d[2])) / den;
        const l2 = ((d[2] - a[2]) * (px - d[0]) + (a[0] - d[0]) * (pz - d[2])) / den;
        const l3 = 1 - l1 - l2;
        if (l1 >= -0.02 && l2 >= -0.02 && l3 >= -0.02) y = l1 * a[1] + l2 * b[1] + l3 * d[1];
      } else y = Math.max(a[1], b[1], d[1]); // dik üçgen: hücreyi kenarla kapatır
      const i = iz * W + ix;
      if (y > top[i]) top[i] = y;
    }
}
// Güverte yüksekliği: üst yüzeylerin en sık değeri (0,25 m kovalar), hücre sayısı en çok olan
const hist = new Map();
for (const y of top) if (y > 0) hist.set(Math.round(y * 4), (hist.get(Math.round(y * 4)) || 0) + 1);
const deckY = [...hist.entries()].sort((p, q) => q[1] - p[1])[0][0] / 4;
const kind = new Uint8Array(W * H); // 0 boş, 1 güverte, 2 yüksek
for (let i = 0; i < W * H; i++) {
  if (top[i] < 0) continue;
  if (Math.abs(top[i] - deckY) <= DECK_TOL) kind[i] = 1;
  else if (top[i] > deckY) kind[i] = 2;
}
// Güvertenin en büyük bağlı parçası yürünür (yalıtılmış küçük çıkıntılar duvar sayılır)
const comp = new Int32Array(W * H).fill(-1);
let best = -1;
let bestN = 0;
for (let i = 0; i < W * H; i++) {
  if (kind[i] !== 1 || comp[i] >= 0) continue;
  const q = [i];
  comp[i] = i;
  let n = 0;
  while (q.length) {
    const k = q.pop();
    n++;
    const kx = k % W;
    const kz = (k / W) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = kx + dx;
      const nz = kz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const j = nz * W + nx;
      if (kind[j] === 1 && comp[j] < 0) (comp[j] = i), q.push(j);
    }
  }
  if (n > bestN) (bestN = n), (best = i);
}
const walk = (i) => kind[i] === 1 && comp[i] === best;
// Yüksek hücreler: yalnız yürünen güverteye değenler ya da üstündekiler kutu olur
const boxes = [];
const used = new Uint8Array(W * H);
const want = (i, type) => {
  if (used[i]) return false;
  const ix = i % W;
  const iz = (i / W) | 0;
  if (type === 'high') return kind[i] === 2 && top[i] - deckY > DECK_TOL;
  // duvar: yürünmeyen ve yüksek olmayan, yürünene komşu hücre
  if (walk(i) || kind[i] === 2) return false;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const nx = ix + dx;
    const nz = iz + dz;
    if (nx >= 0 && nz >= 0 && nx < W && nz < H && walk(nz * W + nx)) return true;
  }
  return false;
};
// Açgözlü dikdörtgen birleştirme; yüksek kutularda yükseklik farkı 2 m'den az olanlar birleşir
for (const type of ['high', 'wall']) {
  for (let i = 0; i < W * H; i++) {
    if (!want(i, type)) continue;
    const ix = i % W;
    const iz = (i / W) | 0;
    const h0 = type === 'high' ? top[i] : 0;
    const ok = (j) => want(j, type) && (type !== 'high' || Math.abs(top[j] - h0) < 2);
    let w = 1;
    while (ix + w < W && ok(iz * W + ix + w)) w++;
    let h = 1;
    grow: while (iz + h < H) {
      for (let k = 0; k < w; k++) if (!ok((iz + h) * W + ix + k)) break grow;
      h++;
    }
    let ht = 0;
    for (let dz = 0; dz < h; dz++)
      for (let k = 0; k < w; k++) {
        const j = (iz + dz) * W + ix + k;
        used[j] = 1;
        if (type === 'high') ht = Math.max(ht, top[j] - deckY);
      }
    const r = (v) => Math.round(v * 100) / 100;
    boxes.push([r(x0 + ix + w / 2), r(z0 + iz + h / 2), w, h, type === 'high' ? r(Math.min(MAX_H, ht)) : WALL_H, type === 'wall' ? 1 : 0]);
  }
}
// Zemin (y = 0) olan hücreler: yürünen güverte + üstünde kutu olan yüksek hücreler; dikdörtgenlere birleşir
const isFloor = (i) => walk(i) || (kind[i] === 2 && used[i] === 1);
const fused = new Uint8Array(W * H);
const floor = [];
for (let i = 0; i < W * H; i++) {
  if (!isFloor(i) || fused[i]) continue;
  const ix = i % W;
  const iz = (i / W) | 0;
  const ok = (j) => isFloor(j) && !fused[j];
  let w = 1;
  while (ix + w < W && ok(iz * W + ix + w)) w++;
  let h = 1;
  grow: while (iz + h < H) {
    for (let k = 0; k < w; k++) if (!ok((iz + h) * W + ix + k)) break grow;
    h++;
  }
  for (let dz = 0; dz < h; dz++) for (let k = 0; k < w; k++) fused[(iz + dz) * W + ix + k] = 1;
  floor.push([x0 + ix, z0 + iz, x0 + ix + w, z0 + iz + h]);
}
let wx0 = Infinity;
let wx1 = -Infinity;
let wz0 = Infinity;
let wz1 = -Infinity;
for (let i = 0; i < W * H; i++)
  if (walk(i)) {
    const ix = x0 + (i % W);
    const iz = z0 + ((i / W) | 0);
    (wx0 = Math.min(wx0, ix)), (wx1 = Math.max(wx1, ix + 1)), (wz0 = Math.min(wz0, iz)), (wz1 = Math.max(wz1, iz + 1));
  }
const out = {
  note: `make-deck.mjs ${id}: kutular [x, z, en, boy, yükseklik, duvar mı]; güverte y = 0 (model ${deckY} m yukarı kaydırılmadan önce)`,
  id,
  deckY,
  walkCells: bestN,
  walkBounds: [wx0, wz0, wx1, wz1],
  boxes,
  floor,
};
const file = join(root, `src/maps/${id}Deck.json`);
const text = `${JSON.stringify(out)}\n`;
if (CHECK) {
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
    console.error(`${file} eski: node tools/make-deck.mjs ${id}`);
    process.exit(1);
  }
} else writeFileSync(file, text);
console.log(`${id}: güverte ${deckY} m, ${bestN} yürünür hücre, ${boxes.length} kutu (${boxes.filter((b) => b[5]).length} küpeşte), ${floor.length} zemin dikdörtgeni, alan ${wx1 - wx0}×${wz1 - wz0} m`);
