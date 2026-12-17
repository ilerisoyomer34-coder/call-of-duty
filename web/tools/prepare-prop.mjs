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
import { dedup, prune, weld, simplify, quantize, metalRough, join as joinPrims, transformMesh } from '@gltf-transform/functions';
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

// 16 Aralık 2026: Eğitim Merkezi (yeni poligon) eşyaları. Kullanıcı isteği "asetlerini Sketchfab'den en iyilerini al";
// hepsi indirilebilir CC BY 4.0 (tools/sketchfab.mjs get; özgünler git dışı, özet asset_info.json'da).
// kind: 'static' → World.addProp ile örnek ağı (InstancedMesh) olarak çizilir; model oyun çerçevesine çevrilir:
//   ön yüz -Z (forward: kaynakta ön yüzün baktığı eksen), taban y 0, x/z ortası orijin, birim metre (scale ya da height)
//   parçalar malzeme başına birleşir (dünya matrisi köşelere işlenir + join): örnek başına çizim çağrısı az kalsın
//   keepMatch: yalnız adı kalıba uyan mesh düğümleri kalır (bir model setinden tek eşya)
//   dropMaterial: o malzemeli parçalar atılır (setin ikinci çeşidi)
//   opaque: kaynakta gereksiz BLEND olan malzemeler opak (saydam sıralama/gölge sorunu, doku JPEG olur)
//   mask: saydam kâğıt/tel malzemeler alphaTest'e (kesme eşiği; sıralama gerekmez, gölge deliklidir)
const TR = 'SourceAssets/Sketchfab';
const tex = (max = 512, quality = 0.82, extra = {}) => ({ max, quality, ...extra });
const TRAINING = {
  // Kâğıt insan silueti (ön ve arka yüz aynı dokuda): açılır-kapanır hedefler (training.js)
  trSilhouette: { source: `${TR}/train_firing_target/original/model.glb`, forward: '+x', ratio: 1, mask: 0.5, textures: tex(512) },
  // Halkalı hedef panosu (sabit atış hattı)
  trBullseye: { source: `${TR}/train_paper_target/original/model.glb`, forward: '+z', height: 1.75, ratio: 1, textures: tex(512) },
  // Turuncu yaylı çelik hedef: vurulunca devrilir (iki çeşitten sağlamı)
  trPopper: { source: `${TR}/train_spring_target/original/model.glb`, dropMaterial: ['Damaged_Atlas_PBR.001'], forward: '-z', ratio: 0.15, error: 0.002, textures: tex(512) },
  // Çelik setinden üç eşya (karton kutular firma adı taşıdığı için alınmadı)
  trGong: { source: `${TR}/train_steel_targets/original/model.glb`, keepMatch: '^(s_gong|gong_mount)', forward: '+x', ratio: 0.5, error: 0.002, textures: tex(512) },
  trPlates: { source: `${TR}/train_steel_targets/original/model.glb`, keepMatch: '^(Plate_Mount|Steel Targets_)', forward: '+x', ratio: 0.5, error: 0.002, textures: tex(512) },
  trSteelSil: { source: `${TR}/train_steel_targets/original/model.glb`, keepMatch: '^(Silhouette  target\\.001|Silhouette_mount)', forward: '+x', ratio: 0.5, error: 0.002, textures: tex(512) },
  // Manken gövdesi (baskın evi ve tepki atışı arka plânı)
  trDummy: { source: `${TR}/train_dummy_target/original/model.glb`, forward: '+z', height: 1.8, ratio: 0.4, error: 0.002, textures: tex(512) },
  // Ahşap atış kabini ve hedef çerçeveleri (aynı setten; kaynak birimi ~5 cm)
  trBooth: { source: `${TR}/train_gun_targets/original/model.glb`, keepMatch: '^Object_(20|22)$', forward: '+z', scale: 0.05, ratio: 1, textures: tex(512) },
  trFrame: { source: `${TR}/train_gun_targets/original/model.glb`, keepMatch: '^Object_(8|10|12)$', forward: '+z', scale: 0.05, ratio: 1, textures: tex(512) },
  trBoard: { source: `${TR}/train_gun_targets/original/model.glb`, keepMatch: '^Object_(4|6)$', forward: '+z', scale: 0.05, ratio: 1, textures: tex(512) },
  trTable: { source: `${TR}/train_table/original/model.glb`, forward: '-z', ratio: 0.35, error: 0.002, textures: tex(512) },
  // Cephane kutusu: kapaktaki şablon yazısı (parti/seri no, mühimmat kodu) düz boyayla örtülür
  trAmmo: {
    source: `${TR}/train_ammo_box/original/model.glb`, forward: '-z', scale: 0.01, ratio: 0.5, error: 0.002,
    textures: tex(512, 0.82, { paint: [{ from: [80, 380, 190, 60], to: [[75, 270], [75, 325]] }, { from: [545, 380, 190, 60], to: [[545, 262], [545, 318]] }] }),
  },
  trSandbags: { source: `${TR}/train_sandbags/original/model.glb`, forward: '-z', ratio: 0.25, error: 0.003, textures: tex(512) },
  trJersey: { source: `${TR}/train_concrete_barrier/original/model.glb`, forward: '-z', ratio: 0.6, error: 0.002, textures: tex(512) },
  trWire: { source: `${TR}/train_barbed_barrier/original/model.glb`, forward: '-z', ratio: 1, mask: 0.4, textures: tex(512) },
  trFence: { source: `${TR}/train_chainlink/original/model.glb`, keepMatch: '^Object_12$', forward: '+x', height: 2.4, ratio: 1, mask: 0.4, textures: tex(512) },
  trTires: { source: `${TR}/train_tires/original/model.glb`, forward: '-z', ratio: 0.6, error: 0.002, textures: tex(512) },
  trDrums: { source: `${TR}/train_oil_drums/original/model.glb`, forward: '-z', ratio: 0.5, error: 0.002, textures: tex(512) },
  trPipe: { source: `${TR}/train_concrete_pipe/original/model.glb`, forward: '+x', ratio: 1, textures: tex(512) },
  trHedgehog: { source: `${TR}/train_tank_trap/original/model.glb`, forward: '-z', height: 1.3, minPart: 0.03, ratio: 0.5, error: 0.002, textures: tex(512) },
  trBarricade: { source: `${TR}/train_barricade/original/model.glb`, forward: '-z', scale: 0.01, ratio: 1, textures: tex(512) },
  // Seyyar aydınlatma kulesi: yan paneldeki "SYSTEM" yazısı ve simgesi sarı boyayla örtülür
  trLightTower: {
    source: `${TR}/train_light_tower/original/model.glb`, forward: '+x', height: 5.5, ratio: 0.4, error: 0.002, opaque: true,
    textures: tex(512, 0.82, { paint: [{ from: [700, 250, 200, 46], to: [[800, 422]] }, { from: [700, 250, 40, 40], to: [[868, 482]] }] }),
  },
  trSpeaker: { source: `${TR}/train_loudspeaker/original/model.glb`, forward: '-z', height: 7, ratio: 0.35, error: 0.003, textures: tex(512) },
  trTent: { source: `${TR}/train_tent/original/model.glb`, forward: '-z', scale: 0.01, ratio: 1, opaque: true, textures: tex(384, 0.78) },
  // Komuta binası (yarım silindir): İngilizce uyarı tabelaları ve girilmeyen iç mekân (tavan, iç duvar, lambalar) atılır, saydam olmayan malzemeler opak
  trQuonset: { source: `${TR}/train_quonset/original/model.glb`, dropMatch: '^(Signs_|Ceiling_|Front_Inside|Back_Inside|DoorFrames_Inside|Fuse_Box|Fluorescent|Brackets_|Tracks_|Keypads_)', forward: '+z', ratio: 0.6, error: 0.002, opaque: 'Window_Glass', textures: tex(256, 0.78) },
  // Askerî kamyon: kaputtaki seri numarası, tampon kodları ve kapıdaki yıldız boyanır
  trTruck: {
    source: `${TR}/train_truck/original/model.glb`, forward: '+z', scale: 0.01, ratio: 0.45, error: 0.002,
    textures: tex(512, 0.82, { paint: [
      { material: '27608a35.dds', from: [255, 520, 23, 63], to: [[221, 520], [431, 520]] },
      { material: '27608a35.dds', from: [815, 255, 35, 28], to: [[703, 255], [728, 255], [775, 255]] },
      { material: '27608a35.dds', from: [935, 255, 20, 28], to: [[955, 255], [970, 255], [980, 255]] },
      { material: 'ac2965d8.dds', from: [100, 757, 67, 33], to: [[102, 795], [102, 815]] },
    ] }),
  },
  trWatchtower: { source: `${TR}/train_watchtower/original/model.glb`, forward: '-z', height: 9, ratio: 1, textures: tex(512) },
};
// 17 Aralık 2026: doğu kanadı (Silah Ustalığı şeritleri, ateş altında sürünme ve ilerleme parkurları); kullanıcı isteği
// "daha fazla yer … Sketchfab'den çok profesyonel". Hepsi CC BY 4.0. Enkaz araçlar bazuka hedefi ve dekor, M2 ateş altı
// parkurlarının makinelisi, Hesco/T-duvar ilerleme parkurunun siperi, kütükler sürünme şeridi
Object.assign(TRAINING, {
  trWreckCar: { source: `${TR}/train_wreck_car/original/model.glb`, forward: '+z', scale: 0.56, ratio: 0.6, error: 0.002, textures: tex(512) },
  trWreckPickup: { source: `${TR}/train_wreck_pickup/original/model.glb`, forward: '+z', scale: 0.17, ratio: 0.6, error: 0.002, textures: tex(512) },
  trWreckSedan: { source: `${TR}/train_wreck_sedan/original/model.glb`, forward: '+z', scale: 0.215, ratio: 0.6, error: 0.002, textures: tex(512) },
  trWreckTruck: { source: `${TR}/train_wreck_truck/original/model.glb`, forward: '+z', scale: 0.0193, ratio: 0.5, error: 0.002, textures: tex(512) },
  // Terk edilmiş zırhlı personel taşıyıcı: 108 bin üçgen → ~25 bin, 12 doku 512 px
  trBtr: { source: `${TR}/train_wreck_btr/original/model.glb`, forward: '+z', scale: 0.85, ratio: 0.22, error: 0.005, textures: tex(512, 0.8) },
  // Üç ayak üstünde ağır makineli (ateş altı parkurlarının "düşman" makinelisi; namlu ucu training.js'te ölçülür)
  trM2: { source: `${TR}/train_m2/original/model.glb`, forward: '-z', dropFloor: 0.08, scale: 0.85, ratio: 0.3, error: 0.002, textures: tex(512) },
  trLogPile: { source: `${TR}/train_log_pile/original/model.glb`, forward: '-z', ratio: 0.6, error: 0.002, textures: tex(512) },
  // Kütük setinden tek uzun kütük (sürünme şeridinin kenarı)
  trLog: { source: `${TR}/train_logs/original/model.glb`, keepMatch: '^Object_(16|17)$', forward: '+x', scale: 0.3, ratio: 1, textures: tex(512) },
  trHesco: { source: `${TR}/train_hesco/original/model.glb`, forward: '-z', height: 1.37, ratio: 0.5, error: 0.002, textures: tex(512) },
  trTwall: { source: `${TR}/train_twall/original/model.glb`, forward: '-z', height: 3.66, ratio: 1, textures: tex(512) },
  trSupplyCrate: { source: `${TR}/train_supply_crate/original/model.glb`, forward: '-z', height: 0.45, ratio: 0.3, error: 0.002, textures: tex(512) },
  trSearchlight: { source: `${TR}/train_searchlight/original/model.glb`, forward: '+x', height: 1.6, ratio: 0.4, error: 0.002, textures: tex(512) },
  trPallet: { source: `${TR}/train_pallets/original/model.glb`, keepMatch: '^Pallet_1', forward: '-z', scale: 0.6, ratio: 1, textures: tex(512) },
  trBleacher: { source: `${TR}/train_bleacher/original/model.glb`, forward: '+x', height: 2.2, ratio: 1, textures: tex(512) },
  trFuelTank: { source: `${TR}/train_fuel_tank/original/model.glb`, forward: '+z', height: 1.9, ratio: 0.6, error: 0.002, textures: tex(512) },
  // Kapı +x yüzünde; gerçek seyyar tuvalet ~2,25 m
  trPortaPotty: { source: `${TR}/train_porta_potty/original/model.glb`, forward: '+x', height: 2.25, ratio: 0.6, error: 0.002, textures: tex(512) },
  // Etiketteki şablon yazısı genel askerî işaret (marka değil)
  trAmmoCans: { source: `${TR}/train_ammo_cans/original/model.glb`, forward: '-z', height: 0.26, ratio: 0.5, error: 0.002, textures: tex(512) },
  // Beton zemin plakası atılır, dört bidon kalır (bidon ~47 cm)
  trJerryCans: { source: `${TR}/train_jerry_cans/original/model.glb`, keepMatch: '^Object_(6|8|10|12)$', forward: '-z', height: 0.47, ratio: 0.4, error: 0.002, textures: tex(512) },
});
for (const v of Object.values(TRAINING)) v.kind = 'static';

const SOURCES = {
  ...VEHICLES,
  ...TRAINING,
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
// Bir model setinden tek eşya: kalıba uymayan mesh'ler atılır (malzeme ve dokuları prune budar)
if (cfg.keepMatch) {
  const re = new RegExp(cfg.keepMatch);
  let kept = 0;
  for (const n of R.listNodes()) {
    if (!n.getMesh()) continue;
    if (re.test(n.getName())) kept++;
    else n.setMesh(null);
  }
  if (!kept) throw new Error(`${cfg.keepMatch} kalıbına uyan mesh yok`);
}
if (cfg.dropMaterial) {
  const names = new Set(cfg.dropMaterial);
  for (const m of R.listMeshes()) for (const p of m.listPrimitives()) if (names.has(p.getMaterial()?.getName())) p.dispose();
}
// Saydamlık: kaynakta gereksiz BLEND olan malzemeler opak (opaque: true ya da saydam kalacakların ad kalıbı),
// kâğıt/tel gibi delikli yüzeyler alphaTest (mask: kesme eşiği). Doku biçimi (JPEG/PNG) bundan sonra seçilir
if (cfg.opaque) {
  const keep = typeof cfg.opaque === 'string' ? new RegExp(cfg.opaque) : null;
  for (const m of R.listMaterials()) if (m.getAlphaMode() !== 'OPAQUE' && !keep?.test(m.getName())) m.setAlphaMode('OPAQUE');
}
if (cfg.mask) for (const m of R.listMaterials()) if (m.getAlphaMode() !== 'OPAQUE') m.setAlphaMode('MASK').setAlphaCutoff(cfg.mask);

// Eğitim Merkezi eşyası: oyun çerçevesine çevir (ön yüz -Z, metre, taban y 0, x/z ortası orijin), sonra bütün düğüm
// dönüşümlerini köşelere işle ve malzeme başına birleştir: oyunda her eşya birkaç örnek ağıyla çizilir
if (cfg.kind === 'static') {
  // Eşya durağandır: kaynaktaki canlandırmalar (açılan kapı/kepenk) ve teğetler (three.js türevle hesaplar) dosyayı şişirmesin
  for (const a of R.listAnimations()) a.dispose();
  // Deri bağı (kapı kemikleri): örnek ağı deri okumaz, köşeler bağlanma pozunda kalır
  for (const n of R.listNodes()) n.getSkin() && n.setSkin(null);
  for (const sk of R.listSkins()) sk.dispose();
  for (const m of R.listMeshes()) for (const p of m.listPrimitives()) for (const k of ['TANGENT', 'COLOR_0', 'TEXCOORD_1', 'JOINTS_0', 'WEIGHTS_0']) p.getAttribute(k) && p.setAttribute(k, null);
  // Her mesh düğümünün dünya matrisi köşelere işlenir (transformMesh; tam matris: Sketchfab kök dönüşü altındaki
  // eşit olmayan ölçek kesmeye dönüşür, TRS'e ayrıştıran flatten bunu kaybediyordu), düğümler sahnenin köküne düz dizilir
  const sc = R.listScenes()[0];
  const flat = [];
  const usedMesh = new Set();
  sc.traverse((n) => {
    let mesh = n.getMesh();
    if (!mesh) return;
    if (usedMesh.has(mesh)) mesh = mesh.clone();
    usedMesh.add(mesh);
    transformMesh(mesh, n.getWorldMatrix());
    flat.push(doc.createNode(n.getName()).setMesh(mesh));
  });
  for (const c of sc.listChildren()) sc.removeChild(c);
  for (const n of flat) sc.addChild(n);
  // dropFloor: kaynağın sergi zemini (modelin altındaki ince plaka) atılır. Plaka tek düzlem değil (ayaklar içine gömülü,
  // köşeler birkaç mm oynak): üçgenler konumu ortak köşelerle adalara ayrılır, ince (boyun dropFloor oranından alçak) ve
  // geniş (modelin genişliğinin üçte birinden büyük) ada atılır
  if (cfg.dropFloor) {
    const fb = getBounds(sc);
    const H = fb.max[1] - fb.min[1];
    const Wd = Math.max(fb.max[0] - fb.min[0], fb.max[2] - fb.min[2]);
    let gone = 0;
    for (const n of flat) {
      for (const p of n.getMesh().listPrimitives()) {
        const pos = p.getAttribute('POSITION');
        const idx = p.getIndices();
        if (!idx) continue;
        // Aynı konumdaki köşeler (UV dikişi) tek düğüm: 0,1 mm ızgara
        const key = new Map();
        const vid = new Int32Array(pos.getCount());
        const v = [];
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, v);
          const k = v.map((c) => Math.round(c * 1e4)).join(',');
          if (!key.has(k)) key.set(k, key.size);
          vid[i] = key.get(k);
        }
        const par = Int32Array.from({ length: key.size }, (_, i) => i);
        const find = (a) => (par[a] === a ? a : (par[a] = find(par[a])));
        const tris = idx.getCount() / 3;
        for (let t = 0; t < tris; t++) {
          const a = find(vid[idx.getScalar(t * 3)]);
          for (let j = 1; j < 3; j++) par[find(vid[idx.getScalar(t * 3 + j)])] = a;
        }
        const box = new Map();
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, v);
          const r = find(vid[i]);
          const b = box.get(r) || { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
          for (let c = 0; c < 3; c++) (b.min[c] = Math.min(b.min[c], v[c])), (b.max[c] = Math.max(b.max[c], v[c]));
          box.set(r, b);
        }
        const flatIsland = (r) => {
          const b = box.get(r);
          return b.max[1] - b.min[1] < H * cfg.dropFloor && b.min[1] - fb.min[1] < H * cfg.dropFloor && Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) > Wd / 3;
        };
        const keep = [];
        for (let t = 0; t < tris; t++) {
          const tri = [idx.getScalar(t * 3), idx.getScalar(t * 3 + 1), idx.getScalar(t * 3 + 2)];
          if (flatIsland(find(vid[tri[0]]))) gone++;
          else keep.push(...tri);
        }
        idx.setArray(new Uint32Array(keep));
      }
    }
    console.log(`zemin plakası: ${gone} üçgen atıldı`);
  }
  // Oyun çerçevesi: önce yön + ölçek, sonra taban y 0 ve x/z ortası orijin (sınırlar köşelerden)
  const yaw = { '-z': 0, '+z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 }[cfg.forward || '-z'];
  const rot = [Math.cos(yaw), 0, -Math.sin(yaw), 0, 0, 1, 0, 0, Math.sin(yaw), 0, Math.cos(yaw), 0, 0, 0, 0, 1];
  for (const n of flat) transformMesh(n.getMesh(), rot);
  let b = getBounds(sc);
  const s = cfg.scale || (cfg.height ? cfg.height / (b.max[1] - b.min[1]) : 1);
  for (const n of flat) transformMesh(n.getMesh(), [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]);
  b = getBounds(sc);
  const t = [-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2];
  for (const n of flat) transformMesh(n.getMesh(), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1]);
  await doc.transform(prune(), joinPrims({ keepNamed: false }));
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
  // Eğitim Merkezi eşyası: oyundaki boyut (m; x genişlik, y boy, z derinlik, ön yüz -Z)
  size: cfg.kind === 'static' ? [0, 1, 2].map((i) => +(sceneBounds.max[i] - sceneBounds.min[i]).toFixed(3)) : undefined,
  credit: { title: credit.title || id, author: credit.author || '', license: credit.license || '', source: credit.source || '' },
  tris: Math.round(trisAfter),
  bytes,
};
writeFileSync(jsonPath, JSON.stringify(all, null, 2) + '\n');
const sha = createHash('sha256').update(readFileSync(srcPath)).digest('hex');
console.log(`${id}: ${Math.round(trisBefore)} → ${Math.round(trisAfter)} üçgen, ${(statSync(srcPath).size / 1048576).toFixed(1)} MB → ${(bytes / 1048576).toFixed(2)} MB`);
console.log('eksenler', axes, 'malzemeler', JSON.stringify(matReport));
console.log('kaynak sha256', sha);
