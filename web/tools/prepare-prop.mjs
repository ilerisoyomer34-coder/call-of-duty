// Hazır (Sketchfab'den indirilmiş) araç ve eşya modellerini oyuna hazırlar.
//  - Kopyaları birleştirir (dedup), köşeleri kaynaştırır (weld) ve üçgen sayısını hedefe indirir (meshoptimizer):
//    Sketchfab modelleri çoğu zaman yüz binlerce üçgendir; tarayıcıda, telefonda ve yazılımsal GPU'da akıcı kalsın
//  - Hareketli parçaları (rotor, taret…) kodun bulacağı kısa adlarla yeniden adlandırır (three.js boşluklu adları değiştirir)
//  - Konumları ve normalleri nicemler (KHR_mesh_quantization): dosya yarıya iner, three.js doğrudan okur
//  - Lisans bilgisini (Sketchfab'in asset.extras alanı) ve özet bilgiyi web/src/propAssets.json'a yazar
//
//  - Gömülü dokuları küçültür ve yeniden kodlar (Pillow ile): saydamlık gereken taban rengi PNG, diğerleri JPEG
//
// Kullanım (web/ içinden):  node tools/prepare-prop.mjs helicopter | pine | containers
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, quantize, metalRough } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..');

// Model kaynakları: yeni model eklenince buraya bir satır yazılır.
//  ratio/error: sadeleştirme hedefi (üçgen oranı, izin verilen en büyük sapma, model boyuna göre)
//  rename: özgün düğüm adı → kodun aradığı ad
//  forward: modelin burnunun baktığı eksen (oyunda burun -Z'ye çevrilir)
//  length: oyundaki gövde boyu (m, pervaneler hariç)
//  tint: malzeme adı → oyundaki renk (askerî görünüm; özgün renk korunacaksa yazılmaz)
//  lockBorder: sadeleştirmede açık kenarlar korunur (yaprak kartları gibi tek katlı yüzeyler bozulmasın)
//  textures: { max: en uzun kenar (px), quality: JPEG kalitesi } — verilmezse dokular olduğu gibi kalır
//  kind: 'tree' → oyun boyu ve gövde tabanını modelin sınırlarından alır (kit.js ağaçları)
//  kind: 'container' → her mesh bir renk çeşidi; rename ile oyunun malzeme adını alır (contRed…), variants listesine girer
//  ratio: 1 → sadeleştirme yok (zaten birkaç üçgenlik kutular)
//  metallic: bütün malzemelerin metal katsayısı (kaynakta çeşitler arasında tutarsızsa)
//  drop: atılan düğümler (kullanılmayan çeşitler; mesh, malzeme ve dokuları budanır)
//  textures.paint: taban rengi dokularında kopyala-yapıştır boyama (kaynak piksellerinde { from: [x, y, w, h], to: [[x, y]…] }):
//    marka/logo yazılı paneller düz panelle örtülür; { material: ad } verilirse yalnız o malzemenin dokusuna
//  kind: 'vehicle3' → oyunda vehicleProps.js ile kurulur: parts (dönen/oynayan parçalar, üçgen bölgesiyle ayrılır),
//    forward, length (oyundaki boy, m), rope (iple iniş noktası [yan, yükseklik, ileri] m) propAssets.json'a geçer
// 3 Aralık 2026: kullanıcının sohbete yüklediği araçlar (Sketchfab, CC BY 4.0, Muhamad Mirza Arrafi). Bölge sayıları
// modelin özgün biriminde (Sketchfab kök dönüşümünden sonra, Y yukarı); merkezler göbekten ölçüldü
const MIRZA = 'SourceAssets/Sketchfab';
const VEHICLES = {
  seahawk: {
    source: `${MIRZA}/seahawk_mirza/original/sh-60b_seahawk_helicopter.glb`,
    ratio: 0.45,
    error: 0.002,
    forward: '+z',
    length: 17,
    rope: [1.45, 2.3, -1.2],
    parts: {
      // Göbek merkezleri kanat uçlarının ortalamasından ölçüldü (tools: kanat ucu kümeleri); ana rotor bölgesi kuyruk rotorunun ön kanadını almasın diye z −660'ta ve göbekten 1000 birimde biter
      rotorMain: { axis: 'y', spin: 1, center: [2.1, 406.4, 256.8], regions: [{ y: [380, 700], z: [-660, 1200], r: { c: [2.1, 256.8], max: 1000 } }] },
      rotorTail: { axis: 'x', spin: 1, center: [36, 448.1, -890.8], regions: [{ x: [32.5, 60], y: [240, 660], z: [-1100, -685] }] },
    },
    textures: { max: 1024, quality: 0.85 },
  },
  tiger: {
    source: `${MIRZA}/tiger_mirza/original/eurocopter_tiger_attack_helicopter.glb`,
    ratio: 1,
    forward: '-z',
    length: 14,
    parts: {
      // Göbekler kanat uçlarından ölçüldü. Ana rotor: göbek düzlemi (y 71–100) + sarkık kanat uçları (y 60–71, göbekten
      // 140 birim öte); motor kaportası (göbeğin önünde, y ≤ 70) dönmez. Kuyruk: üç kanadın düzlemi (x 24–34), gövdenin
      // uzun üçgenleri (y < 0) dışarıda
      rotorMain: { axis: 'y', spin: 1, center: [0, 74.4, 7.6], regions: [{ y: [71, 100], r: { c: [0, 7.6], max: 360 } }, { y: [60, 71], r: { c: [0, 7.6], min: 140, max: 360 } }] },
      rotorTail: { axis: 'x', spin: 1, center: [29.5, 62, 431.4], regions: [{ x: [24, 34], y: [-12, 140], z: [355, 505] }] },
    },
    textures: { max: 1024, quality: 0.85, paint: [{ material: '01___Default', from: [935, 140, 135, 38], to: [[935, 178]] }] },
  },
  osprey: {
    source: `${MIRZA}/osprey_mirza/original/bell_boeing_v-22_osprey_military_helicopter.glb`,
    ratio: 1,
    forward: '-z',
    length: 17.5,
    rope: [0, 1.6, 7.2],
    parts: {
      rotorLeft: { axis: 'y', spin: 1, center: [-266.7, 260, -22.5], regions: [{ x: [-500, -150], y: [235, 300] }] },
      rotorRight: { axis: 'y', spin: -1, center: [266.7, 260, -22.5], regions: [{ x: [150, 500], y: [235, 300] }] },
    },
    textures: { max: 1024, quality: 0.85 },
  },
  t90: {
    source: `${MIRZA}/t90_mirza/original/uralvagonzavod_t-90am_main_battle_tank.glb`,
    ratio: 0.55,
    error: 0.0015,
    forward: '+x',
    length: 6.9, // gövde boyu (namlu hariç, bkz. lengthRegion)
    lengthRegion: { x: [-82, 61] },
    // Namlu önce ayrılır (taretin çocuğu), sonra taret: kule gövdesi Object_6 + üstündeki eklentiler
    parts: {
      gun: { axis: 'x', parent: 'turret', center: [22, 34.7, 6.1], regions: [{ x: [22, 120], y: [31.8, 37.6], z: [3.4, 8.8] }] },
      turret: { axis: 'y', center: [-12.5, 34, 6], regions: [{ node: 'Object_6' }, { x: [-48, 22], y: [36, 70], z: [-26, 36.5] }] },
    },
    // Eş eksenli makine ve nişan noktası tankın kendi çarpışma kutularının dışında olmalı (ışın orada durur)
    points: { muzzle: [111.4, 34.7, 6.1], coax: [66, 36, 9], sight: [-18, 61, 18] },
    textures: { max: 2048, quality: 0.85 },
  },
  kiev: {
    source: `${MIRZA}/kiev_mirza/original/kiev_class_aircraft_carrier.glb`,
    ratio: 0.5,
    error: 0.002,
    forward: '+z',
    length: 273,
    draft: 9,
    textures: {
      max: 1024,
      quality: 0.8,
      paint: [
        { material: 'Material', from: [820, 322, 38, 52], to: [[860, 322]] },
        { material: 'Material', from: [960, 332, 28, 30], to: [[992, 332]] },
        { material: 'Material_6', from: [26, 4, 50, 20], to: [[26, 40]] },
        { material: 'Material_6', from: [192, 18, 22, 22], to: [[163, 45]] },
        { material: 'Material_6', from: [140, 210, 30, 30], to: [[174, 115]] },
      ],
    },
  },
};
// 3 Aralık 2026 ikinci yükleme: deniz muharebesi filosu (lxyun_2 gemileri), araçlar, nöbetçi askerler
// (rigsiz heykel: yalnız duruş), hepsi CC BY 4.0. Gemilerin doku sayısı çok (57–86): 512 px'e iner
const UP = 'SourceAssets/Sketchfab';
Object.assign(VEHICLES, {
  yukikaze: { minPart: 0.015, source: `${UP}/yukikaze_lxyun/original/japan_destroyer_yukikazejmsdf.glb`, ratio: 0.1, error: 0.08, forward: '+z', length: 131, draft: 4.5, textures: { max: 512, quality: 0.8 } },
  z57: { minPart: 0.015, source: `${UP}/z57_lxyun/original/german_destroyer_z-57.glb`, ratio: 0.1, error: 0.08, forward: '+z', length: 125, draft: 4.5, textures: { max: 512, quality: 0.8 } },
  hornet: { minPart: 0.012, source: `${UP}/hornet_lxyun/original/u_s__navy_aircraft_carrier_uss_hornetcv-8.glb`, dropMatch: '^wing_l\\d+$', ratio: 0.1, error: 0.08, forward: '+z', length: 247, draft: 8, textures: { max: 512, quality: 0.8 } },
  b25: { source: `${UP}/hornet_lxyun/original/u_s__navy_aircraft_carrier_uss_hornetcv-8.glb`, keepOnly: '^wing_l008$', ratio: 0.3, error: 0.003, forward: '+z', length: 16.1, textures: { max: 1024, quality: 0.85 } },
  boelcke: { minPart: 0.012, source: `${UP}/boelcke_lxyun/original/german_super_aircraft_carrier_-_oswald_boelcke.glb`, ratio: 0.1, error: 0.08, forward: '+z', length: 290, draft: 9, textures: { max: 512, quality: 0.8 } },
  tigr: { source: `${UP}/tigr_42manako/original/russian_gaz_tigr.glb`, ratio: 0.35, error: 0.006, forward: '+z', length: 5.7, textures: { max: 1024, quality: 0.85 } },
  kamaz: { source: `${UP}/kamaz_erema/original/kamaz_-_43501__-_43501.glb`, ratio: 0.45, error: 0.002, forward: '+z', length: 7.4, textures: { max: 1024, quality: 0.85 } },
  tacsoldier: { source: `${UP}/tacsoldier_itskrish/original/modern_tactical_soldier.glb`, ratio: 0.04, error: 0.004, forward: '+z', height: 1.82, textures: { max: 1024, quality: 0.85 } },
});
for (const v of Object.values(VEHICLES)) v.kind = 'vehicle3';

const SOURCES = {
  ...VEHICLES,
  helicopter: {
    source: 'SourceAssets/Sketchfab/helicopter_pranav27/original/helicopter.glb',
    ratio: 0.16,
    error: 0.0015,
    rename: { BLADE_1: 'RotorMain', 'REAR BLADE_22': 'RotorTail', Circle_2: 'RotorHub', 'DOOR 1_12': 'DoorFront', 'DOOR 2_13': 'DoorRear' },
    rotors: { main: ['RotorMain', 'RotorHub'], tail: ['RotorTail'] },
    forward: '+z',
    length: 11,
    tint: { 'Material.004': 0x55603f },
  },
  // Çam ağacı: tüm haritalardaki ağaçların görünümü (çarpışma kodla kurulan gövde kutusu kalır)
  pine: {
    source: 'SourceAssets/Sketchfab/pine_evolveduk/original/pine_tree.glb',
    kind: 'tree',
    ratio: 0.65,
    error: 0.002,
    lockBorder: true,
    rename: {},
    textures: { max: 1024, quality: 0.9 },
  },
  // Konteynerler: haritalardaki bütün konteynerlerin görünümü (çarpışma kit.js'teki kutu olarak kalır). Model 40 fit,
  // oyun 20 fit boyuna ölçekler (world.js → buildContainers). Sarı çeşit kullanılmıyor
  containers: {
    source: 'SourceAssets/Sketchfab/containers_paulowardson/original/containers_estilo_ps1ps2.glb',
    kind: 'container',
    ratio: 1,
    rename: {
      Container_container01textred_0: 'contRed',
      'Container.001_containertext-gray_0': 'contGrey',
      'Container.002_containertext-green_0': 'contGreen',
      'Container.003_containertext-orange_0': 'contOrange',
      'Container.004_containertext-blue_0': 'contBlue',
    },
    drop: ['Container.005', 'Container.005_containertext-yellow_0'],
    metallic: 0, // turuncu çeşit kaynakta 1: ortam yansımasında öbürlerinden koyu görünür
    // Yan panellerdeki "COMERCE SHIPPING" yazısı ve logosu: üstteki yazısız uzun panel iki yazılı panelin üstüne kopyalanır
    textures: { max: 512, quality: 0.85, paint: [{ from: [52, 472, 1486, 338], to: [[536, 1340], [536, 1690]] }] },
  },
};

const id = process.argv[2] || 'helicopter';
const cfg = SOURCES[id];
if (!cfg) throw new Error(`Bilinmeyen model: ${id}`);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const srcPath = join(repo, cfg.source);
const doc = await io.read(srcPath);
const R = doc.getRoot();
const countTris = () => {
  let n = 0;
  for (const m of R.listMeshes()) for (const p of m.listPrimitives()) n += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  return n;
};
const trisBefore = countTris();
const credit = R.getAsset().extras || {};

// 1) Hareketli parçaların adları
for (const n of R.listNodes()) {
  const to = cfg.rename?.[n.getName()];
  if (to) n.setName(to);
}
for (const list of Object.values(cfg.rotors || {})) for (const name of list) if (!R.listNodes().some((n) => n.getName() === name)) throw new Error(`${name} düğümü bulunamadı`);
for (const name of Object.values(cfg.rename || {})) if (!R.listNodes().some((n) => n.getName() === name)) throw new Error(`${name} düğümü bulunamadı`);
// dropMatch: adı kalıba uyan düğümler alt ağacıyla atılır (gemideki uçaklar ayrı model olur);
// keepOnly: yalnız kalıba uyan ilk düğümün alt ağacındaki mesh'ler kalır (gemiden tek uçak çıkarmak)
const disposeTree = (n) => {
  for (const c of n.listChildren()) disposeTree(c);
  n.dispose();
};
if (cfg.dropMatch) {
  const re = new RegExp(cfg.dropMatch);
  for (const n of R.listNodes()) if (!n.isDisposed() && re.test(n.getName())) disposeTree(n);
}
if (cfg.keepOnly) {
  const re = new RegExp(cfg.keepOnly);
  const keep = R.listNodes().find((n) => re.test(n.getName()));
  if (!keep) throw new Error(`${cfg.keepOnly} düğümü bulunamadı`);
  const kept = new Set();
  const mark = (n) => {
    kept.add(n);
    n.listChildren().forEach(mark);
  };
  mark(keep);
  for (const n of R.listNodes()) if (n.getMesh() && !kept.has(n)) n.setMesh(null);
}
// minPart: uzaktan görülen dev modelde (gemi) boyu modelin bu oranından küçük parçalar atılır (cıvata, halat,
// küçük donanım): meshoptimizer ayrık küçük parçaları azaltamıyor, üçgenlerin çoğu onlarda
if (cfg.minPart) {
  const sc = R.listScenes()[0];
  const B = getBounds(sc);
  const diag = Math.hypot(...[0, 1, 2].map((i) => B.max[i] - B.min[i]));
  let dropped = 0;
  for (const n of R.listNodes()) {
    if (!n.getMesh()) continue;
    const b = getBounds(n);
    if (Math.hypot(...[0, 1, 2].map((i) => b.max[i] - b.min[i])) < cfg.minPart * diag) (n.setMesh(null), dropped++);
  }
  console.log(`küçük parça: ${dropped} düğüm atıldı`);
}
for (const name of cfg.drop || []) {
  const n = R.listNodes().find((o) => o.getName() === name);
  if (!n) throw new Error(`${name} düğümü bulunamadı`);
  n.dispose();
}

// 2) Kuyruk pervanesinin dönme ekseni: pervane diskinin en ince olduğu eksen (sahne uzayında)
const axisOf = (name) => {
  const node = R.listNodes().find((n) => n.getName() === name);
  const b = getBounds(node);
  const size = [0, 1, 2].map((i) => b.max[i] - b.min[i]);
  return 'xyz'[size.indexOf(Math.min(...size))];
};
const axes = cfg.rotors ? { main: axisOf(cfg.rotors.main[0]), tail: axisOf(cfg.rotors.tail[0]) } : null;

// 3) Sadeleştirme: önce aynı köşeleri birleştir, sonra meshoptimizer ile üçgen azalt
await MeshoptSimplifier.ready;
const perMesh = () => R.listMeshes().map((m) => `${m.getName()}: ${m.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0)}`).join(', ');
const meshesBefore = perMesh();
const reduce = cfg.ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: cfg.ratio, error: cfg.error, lockBorder: !!cfg.lockBorder })] : [];
// Eski specular-glossiness malzemeleri (Sketchfab'in bazı gemileri) metal/pürüz düzenine: three.js o eklentiyi
// okumuyor, dokusuz beyaz/siyah görünüyordu
const specGloss = doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'KHR_materials_pbrSpecularGlossiness');
await doc.transform(...(specGloss ? [metalRough()] : []), dedup(), weld(), ...reduce, prune(), quantize({ quantizePosition: 14, quantizeNormal: 10 }));
const trisAfter = countTris();
console.log(`mesh üçgenleri: ${meshesBefore} → ${perMesh()}`);

// 3b) Dokular: küçült, saydamlık gerekmiyorsa JPEG
if (cfg.textures) {
  const alphaTex = new Set();
  const baseTex = new Set();
  const texMat = new Map(); // doku → malzeme adları (malzemeye özgü boyama)
  for (const m of R.listMaterials()) {
    if (m.getAlphaMode() !== 'OPAQUE' && m.getBaseColorTexture()) alphaTex.add(m.getBaseColorTexture());
    if (m.getBaseColorTexture()) {
      baseTex.add(m.getBaseColorTexture());
      if (!texMat.has(m.getBaseColorTexture())) texMat.set(m.getBaseColorTexture(), []);
      texMat.get(m.getBaseColorTexture()).push(m.getName());
    }
  }
  const paintFor = (t) => (baseTex.has(t) ? (cfg.textures.paint || []).filter((p) => !p.material || texMat.get(t).includes(p.material)) : []);
  let before = 0, after = 0;
  const python = process.env.TEXTURE_PYTHON || 'python3';
  for (const t of R.listTextures()) {
    const img = t.getImage(); before += img.byteLength;
    const png = alphaTex.has(t);
    const py = `import sys,io,json,base64
from PIL import Image
j=json.load(sys.stdin)
im=Image.open(io.BytesIO(base64.b64decode(j['data'])))
for p in j['paint']:
 x,y,w,h=p['from'];patch=im.crop((x,y,x+w,y+h))
 for dx,dy in p['to']:im.paste(patch,(dx,dy))
im.thumbnail((j['max'],j['max']),Image.Resampling.LANCZOS)
o=io.BytesIO()
if j['png']:im.save(o,format='PNG',optimize=True)
else:im.convert('RGB').save(o,format='JPEG',quality=round(j['quality']*100),subsampling=0)
sys.stdout.buffer.write(o.getvalue())`;
    const result = spawnSync(python,['-c',py],{input:JSON.stringify({data:Buffer.from(img).toString('base64'),max:cfg.textures.max,quality:cfg.textures.quality,png,paint:paintFor(t)}),maxBuffer:30e6});
    if(result.status!==0)throw Error(result.stderr.toString());
    const out=new Uint8Array(result.stdout); after+=out.byteLength;
    t.setImage(out).setMimeType(png?'image/png':'image/jpeg');
  }
  console.log(`dokular: ${(before / 1048576).toFixed(2)} MB → ${(after / 1048576).toFixed(2)} MB (en çok ${cfg.textures.max} px)`);
}

// 4) Malzeme özeti (renk ayarı ve rapor için)
if (cfg.metallic !== undefined) for (const m of R.listMaterials()) m.setMetallicFactor(cfg.metallic);
const matReport = {};
for (const m of R.listMaterials()) matReport[m.getName()] = m.getBaseColorFactor().slice(0, 3).map((v) => +v.toFixed(3));

const outDir = join(root, 'assets/props');
mkdirSync(outDir, { recursive: true });
const file = `assets/props/${id}.glb`;
await io.write(join(root, file), doc);
const bytes = statSync(join(root, file)).size;

// 5) Özet: oyun bu tablodan okur (rotor adları, eksenler, yön, boy, renk, lisans)
const jsonPath = join(root, 'src/propAssets.json');
const all = existsSync(jsonPath) ? JSON.parse(readFileSync(jsonPath, 'utf8')) : {};
// Ağaç: oyun boyu sınırlardan (gövde tabanı y=0'a, gövde merkezi orijine oturtulur)
const sceneBounds = getBounds(R.listScenes()[0]);
all[id] = {
  file,
  kind: cfg.kind || 'vehicle',
  variants: cfg.kind === 'container' ? Object.values(cfg.rename) : undefined,
  rotors: cfg.rotors || null,
  axes,
  forward: cfg.forward || null,
  length: cfg.length || null,
  bounds: { min: sceneBounds.min.map((v) => +v.toFixed(3)), max: sceneBounds.max.map((v) => +v.toFixed(3)) },
  tint: Object.fromEntries(Object.entries(cfg.tint || {}).map(([k, v]) => [k, `#${v.toString(16).padStart(6, '0')}`])),
  parts: cfg.parts,
  rope: cfg.rope,
  points: cfg.points,
  lengthRegion: cfg.lengthRegion,
  draft: cfg.draft,
  height: cfg.height,
  credit: { title: credit.title || id, author: credit.author || '', license: credit.license || '', source: credit.source || '' },
  tris: Math.round(trisAfter),
  bytes,
};
writeFileSync(jsonPath, JSON.stringify(all, null, 2) + '\n');
const sha = createHash('sha256').update(readFileSync(srcPath)).digest('hex');
console.log(`${id}: ${Math.round(trisBefore)} → ${Math.round(trisAfter)} üçgen, ${(statSync(srcPath).size / 1048576).toFixed(1)} MB → ${(bytes / 1048576).toFixed(2)} MB`);
console.log('eksenler', axes, 'malzemeler', JSON.stringify(matReport));
console.log('kaynak sha256', sha);
