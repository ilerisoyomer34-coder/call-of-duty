// Sanayi Mahallesi (gece, yağmur): şehrin kenarında dar sokaklı mahalle ve düşmanın kullandığı kartel deposu.
// Ana cadde güneyden kuzeye uzanır; iki ara sokak blokları böler. Depo doğudaki blokta, içi sandık ve
// konteyner dolu: kapılardan, yan kapıdan ya da yükleme rampasından girilir. Kuzeyde park ve helikopter pisti.
//
// Kuşbakışı (kuzey yukarıda, -Z):
//   z=-86   [ PARK · HELİKOPTER PİSTİ ]   batıda inşaat sahası + vinç      ← dalgalar: batı, kuzey, doğu
//   z=-58          UÇAKSAVAR-2 (otopark)                  tank (park yolu)
//   z=-40  ═══════════ ara sokak ═══════════
//   z=  0   apartmanlar · UÇAKSAVAR-1 (inşaat)  ║  [ KARTEL DEPOSU · istihbarat ]
//   z= 40  ═══════════ ara sokak ═══════════
//   z= 56   KONTROL NOKTASI (makineli caddeye bakar)
//   z= 94  ★ BAŞLANGIÇ (barikat, yanmış araç)
import * as THREE from 'three';
import { V, nest, wall, house, container, sandbags, jersey, crate, truck, car, tower, horizon, skyline, borderRocks, helipad, roadLines, lampPost, crane, pine, parkedVehicle } from './kit.js';

// Kapalı yüksek blok (içine girilmez): gövde, pencere şeritleri (ışımalı, görsel), çatı kenarı
function tower_block(W, cx, cz, w, d, h, mat, seed = 1) {
  W.block(cx, 0, cz, w, h, d, mat, 'concrete');
  const lit = ['lampGlow', 'glass', 'glass', 'lampGlow', 'glass'];
  for (let y = 3; y < h - 1.5; y += 3.2) {
    const m = lit[(Math.floor(y) + seed) % lit.length];
    W.block(cx, y, cz - d / 2 - 0.05, w * 0.82, 1.1, 0.1, m, 'metal', { collide: false });
    W.block(cx, y, cz + d / 2 + 0.05, w * 0.82, 1.1, 0.1, lit[(Math.floor(y) + seed + 2) % lit.length], 'metal', { collide: false });
  }
  W.block(cx, h, cz, w + 0.3, 0.4, d + 0.3, 'concreteDark', 'concrete', { collide: false });
}

// Işıklı tabela (görsel): bina cephesine yapışık
function sign(W, x, y, z, w, alongX, mat = 'lampCyan') {
  if (alongX) W.block(x, y, z, w, 0.7, 0.12, mat, 'metal', { collide: false });
  else W.block(x, y, z, 0.12, 0.7, w, mat, 'metal', { collide: false });
}

export function build(W) {
  W.bounds = { minx: -66, maxx: 66, minz: -108, maxz: 100 };
  W.block(0, -0.02, 0, 700, 0.02, 700, 'asphalt', 'sand', { collide: false, skipBottom: true });
  W.floorSurface = 'concrete';
  // Kaldırımlar ve ara sokakların kaldırımları
  W.block(-9.5, 0, -4, 3, 0.12, 208, 'concrete', 'concrete', { collide: false, tint: 0x9a968e });
  W.block(9.5, 0, -4, 3, 0.12, 208, 'concrete', 'concrete', { collide: false, tint: 0x9a968e });
  for (const z of [40, -40]) {
    W.block(-38, 0, z - 6.5, 56, 0.12, 2.4, 'concrete', 'concrete', { collide: false, tint: 0x9a968e });
    W.block(38, 0, z - 6.5, 56, 0.12, 2.4, 'concrete', 'concrete', { collide: false, tint: 0x9a968e });
    W.block(-38, 0, z + 6.5, 56, 0.12, 2.4, 'concrete', 'concrete', { collide: false, tint: 0x9a968e });
    W.block(38, 0, z + 6.5, 56, 0.12, 2.4, 'concrete', 'concrete', { collide: false, tint: 0x9a968e });
    roadLines(W, z, -64, 64, false, 0xd8d0b0);
  }
  roadLines(W, 0, -104, 98, true, 0xd8d0b0);
  horizon(W, { mat: 'rock', tint: 0x3a3a40, rockTint: 0x2e2e34, mounds: false, r0: 230, peak: 0.8 });
  skyline(W, -330, -170, -260, 260, 24, 31, 0x262a34, 22, 60);
  skyline(W, 170, 330, -260, 260, 24, 33, 0x262a34, 22, 60);
  skyline(W, -160, 160, -330, -200, 16, 35, 0x262a34, 26, 70);
  skyline(W, -160, 160, 200, 330, 14, 37, 0x262a34, 20, 50);
  borderRocks(W, W.bounds, 29, 0x4a4a50);
  // Park etmiş askerî araçlar (Sketchfab GAZ Tigr ve KamAZ-43501, kullanıcı yükledi): siper
  parkedVehicle(W, 'tigr', 4, 64, 0, 2.3, 5.7, 2.4);
  parkedVehicle(W, 'kamaz', -24, -50, 1, 2.6, 7.4, 3.2);
  for (const z of [86, 62, 22, -18, -62, -96]) lampPost(W, 8.6, z, 7, -Math.PI / 2);
  for (const z of [74, 30, -8, -50, -84]) lampPost(W, -8.6, z, 7, Math.PI / 2);

  // ===== 1) Başlangıç: polis barikatı, yanmış araç =====
  car(W, -5, 96, 0.5);
  car(W, 6, 88, 2.6, 'olive');
  jersey(W, -2, 80);
  jersey(W, 4, 76, false);
  container(W, 0, 86, true, 'contBlue'); // kontrol noktasındaki makineliye karşı siper
  crate(W, -12, 94, 1.1); // bazuka sandığı
  crate(W, -12.8, 92.8, 0.8, 0, 0.3);
  // Güneybatı: apartman sırası (içine girilir) ve kapalı kule
  house(W, -26, 74, 18, 14, 4.4, 'plaster', { e: [{ at: -3, width: 1.3, type: 'door' }, { at: 3, width: 1.6, type: 'window' }], n: [{ at: 0, width: 1.6, type: 'window' }, { at: 5, width: 1.3, type: 'door' }] });
  W.block(-26, 4.65, 74, 18, 3.6, 14, 'plaster', 'concrete', { tint: 0xd6d0c4 }); // üst katlar (girilmez)
  sign(W, -16.9, 3.3, 72, 5, false, 'lampRed');
  tower_block(W, -50, 78, 14, 14, 24, 'concreteDark', 1);
  // Güneydoğu: dükkânlar ve otopark
  house(W, 26, 76, 16, 12, 4.4, 'brick', { w: [{ at: 2, width: 2.4, type: 'door' }, { at: -3, width: 1.8, type: 'window' }], n: [{ at: -2, width: 1.3, type: 'door' }] });
  sign(W, 17.9, 3.2, 76, 6, false, 'lampCyan');
  W.block(26, 0, 76, 1.8, 0.9, 0.7, 'woodDark', 'wood'); // tezgâh
  for (const [x, z, r] of [[44, 86, 0], [50, 86, 0], [44, 66, Math.PI], [56, 66, Math.PI]]) car(W, x, z, r, 'contGrey');
  tower_block(W, 52, 50, 12, 10, 18, 'concrete', 2);

  // ===== 2) Kontrol noktası (cadde kesilmiş) =====
  sandbags(W, -6, 56, 5, true);
  sandbags(W, 6, 56, 5, true);
  jersey(W, -12, 60, true);
  jersey(W, 12, 60, true);
  W.block(0, 0, 52, 3.2, 1.0, 1.2, 'metalDark', 'metal'); // bariyer kaidesi
  W.block(0, 1.0, 52, 0.12, 0.12, 6, 'paint', 'metal', { collide: false, rotY: Math.PI / 2 });
  tower(W, 15, 52, 5.5, 'tarpGreen');
  truck(W, -16, 48, 1.4, false, 'olive');

  // ===== 3) Orta batı: apartman bloğu ve inşaat (UÇAKSAVAR-1) =====
  house(W, -26, 22, 20, 14, 4.4, 'plasterOchre', { e: [{ at: 0, width: 1.3, type: 'door' }, { at: -5, width: 1.6, type: 'window' }, { at: 5, width: 1.6, type: 'window' }], s: [{ at: -4, width: 1.3, type: 'door' }], n: [{ at: 4, width: 1.6, type: 'window' }] });
  W.block(-26, 4.65, 22, 20, 7.2, 14, 'plasterOchre', 'concrete', { tint: 0xc8b088 });
  sign(W, -15.9, 3.4, 22, 7, false, 'lampCyan');
  tower_block(W, -52, 22, 12, 16, 28, 'concreteDark', 3);
  // İnşaat sahası: iskele, beton bloklar, kum yığını
  for (const x of [-40, -30, -20]) W.block(x, 0, -14, 0.3, 9, 0.3, 'metal', 'metal');
  W.block(-30, 4.4, -14, 21, 0.25, 2.2, 'woodDark', 'wood', { collide: false });
  W.block(-30, 8.8, -14, 21, 0.25, 2.2, 'woodDark', 'wood'); // üst iskele: nişancının durduğu kat
  sandbags(W, -24, -2, 4, true);
  jersey(W, -38, 0, false);
  W.box(-44, 0.9, -24, 4, 1.8, 3, 'concrete', 'concrete');
  W.box(-18, 0.6, -24, 3, 1.2, 2.2, 'concrete', 'concrete', { rotY: 0.4 });

  // ===== 4) Orta doğu: KARTEL DEPOSU =====
  // 28×22 m, 7 m. Batıda büyük kapı (caddeye), güneyde yan kapı, kuzeyde yükleme rampası; içi sandık/konteyner
  const DX = 36;
  const DZ = 2;
  W.block(DX, 0, DZ, 27.6, 0.05, 21.6, 'concreteDark', 'concrete', { collide: false });
  wall(W, 'x', DX - 14, DX + 14, DZ - 11, 7, 0.4, 'rust', 'metal', [{ at: -6, width: 4.2, type: 'gap', top: 4.2 }, { at: 6, width: 2.4, type: 'window' }]);
  wall(W, 'x', DX - 14, DX + 14, DZ + 11, 7, 0.4, 'rust', 'metal', [{ at: 4, width: 1.6, type: 'door' }, { at: -7, width: 2.4, type: 'window' }]);
  wall(W, 'z', DZ - 10.8, DZ + 10.8, DX - 14, 7, 0.4, 'rust', 'metal', [{ at: 0, width: 4.6, type: 'gap', top: 4.6 }, { at: -7, width: 1.8, type: 'window' }]);
  wall(W, 'z', DZ - 10.8, DZ + 10.8, DX + 14, 7, 0.4, 'rust', 'metal', [{ at: 5, width: 1.3, type: 'door' }]);
  W.block(DX, 7, DZ, 28.6, 0.3, 22.6, 'metalDark', 'metal'); // çatı
  for (const x of [-9, 0, 9]) W.block(DX + x, 6.6, DZ, 0.4, 0.4, 21.6, 'metalDark', 'metal', { collide: false });
  for (const x of [-8, 8]) W.block(DX + x, 6.4, DZ - 5, 0.8, 0.15, 3, 'lampGlow', 'metal', { collide: false });
  for (const x of [-8, 8]) W.block(DX + x, 6.4, DZ + 5, 0.8, 0.15, 3, 'lampGlow', 'metal', { collide: false });
  sign(W, DX - 14.3, 5.6, DZ, 9, false, 'lampRed');
  // İç düzen: sandık yığınları, iki konteyner, istihbarat masası, raf sıraları (siper)
  container(W, DX + 6, DZ - 6, true, 'contRed');
  container(W, DX + 8, DZ + 6, true, 'contGreen');
  for (const [x, z, s] of [[-8, -6, 1.2], [-8, -4.6, 0.9], [-4, 5, 1.2], [-3, 6.2, 1], [2, -2, 1.1], [10, 0, 1.2], [-10, 6, 1.1]]) crate(W, DX + x, DZ + z, s);
  for (const z of [-2.5, 2.5]) W.block(DX - 1, 0, DZ + z, 6, 2.4, 0.8, 'woodDark', 'wood'); // raf sırası
  W.block(DX + 2, 0, DZ + 8.4, 2.2, 0.8, 1, 'woodDark', 'wood'); // istihbarat masası
  // Yükleme rampası (kuzey kapısının önünde) ve kamyon
  W.box(DX - 6, 0.3, DZ - 13.2, 5, 0.6, 3, 'concrete', 'concrete');
  truck(W, DX + 6, DZ - 16, Math.PI / 2, false, 'contGrey');
  // Deponun arkası: konteyner sahası (doğu kenarı)
  container(W, 58, -14, false, 'contOrange');
  container(W, 58, -14, false, 'contBlue', 2.6);
  container(W, 58, 18, false, 'contGrey');

  // ===== 5) Kuzey: otopark (UÇAKSAVAR-2), inşaat vinci, park ve pist =====
  for (const [x, z, r] of [[16, -52, 0.1], [24, -52, 0.1], [36, -66, 1.6], [16, -70, 3.2]]) car(W, x, z, r, 'contGrey');
  W.block(28, 0, -60, 26, 0.05, 20, 'asphalt', 'sand', { collide: false, tint: 0x2c2c30 });
  tower_block(W, 52, -68, 12, 16, 20, 'concreteDark', 4);
  crane(W, -46, -66, 0.6, 22);
  container(W, -36, -56, true, 'contRed');
  container(W, -36, -56, true, 'contGrey', 2.6);
  container(W, -50, -84, false, 'contGreen');
  sandbags(W, -24, -60, 4, false);
  // Park: çimen, çam ağaçları, bank, çeşme; ortada helikopter pisti
  W.block(0, 0.01, -86, 46, 0.04, 34, 'grass', 'dirt', { collide: false });
  helipad(W, 0, -86);
  for (const [x, z] of [[-20, -74], [-22, -96], [20, -76], [22, -98], [-12, -104], [12, -104]]) pine(W, x, z, 8);
  for (const x of [-14, 14]) W.block(x, 0, -76, 3, 0.5, 0.7, 'woodDark', 'wood');
  W.addGeometry(new THREE.CylinderGeometry(2.2, 2.4, 0.7, 16), 'concrete', new THREE.Matrix4().makeTranslation(0, 0.35, -66));
  W.addCollider(-2.2, 0, -68.2, 2.2, 0.7, -63.8, 'concrete');
  sandbags(W, -8, -78, 3.5, true);
  sandbags(W, 8, -78, 3.5, true);
  crate(W, 4, -92, 1.1);

  const C = V(DX, DZ);
  return {
    playerStart: { pos: V(0, 94), yaw: 0 },
    barrels: [V(-14, 54), V(-13.3, 54.7), V(14, 44), V(30, -6), V(30.7, -5.3), V(-30, -20), V(20, -60), V(-4, -70)],
    aaGuns: [
      { id: 'aa1', pos: V(-30, -4), yaw: 0.4, label: 'UÇAKSAVAR-1' },
      { id: 'aa2', pos: V(30, -60), yaw: -0.3, label: 'UÇAKSAVAR-2' },
    ],
    laptop: { pos: V(DX + 2, DZ + 8.4, 0.8), yaw: Math.PI },
    ammoCrates: [V(-4, 64), V(-14, 30), V(DX - 10, DZ - 8), V(-6, -46), V(10, -90)],
    weaponPickups: [
      { id: 'rpg', pos: V(-12, 94, 1.1), rotY: 0.3 },
      { id: 'shotgun', pos: V(26, 76, 0.9), rotY: 0.2 },
      { id: 'smg', pos: V(-26, 22, 0.05), rotY: 0.5 },
      { id: 'mar556', pos: V(DX + 10, DZ, 1.25), rotY: 1.1 },
      { id: 'lmg', pos: V(-24, -60, 1.1), rotY: 0.2 },
      { id: 'sniper', pos: V(-44, -24, 1.85), rotY: 0.7 },
    ],
    lz: V(0, -86),
    heliFrom: V(-180, -110),
    // İç mekân: depo içinde pozlama ve gök ışığı artar (indoor.js)
    interiors: [{ minx: DX - 14, maxx: DX + 14, minz: DZ - 11, maxz: DZ + 11, miny: -0.5, maxy: 7, exposure: 1.35, hemi: 1.4 }],
    checkpoints: [
      { pos: V(0, 94), yaw: 0 },
      { pos: V(0, 48), yaw: 0 },
      { pos: V(4, 14), yaw: -Math.PI / 2 },
      { pos: V(14, 2), yaw: -Math.PI / 2 },
      { pos: V(0, -56), yaw: 0 },
      { pos: V(0, -76), yaw: 0 },
    ],
    enemies: [
      // Kontrol noktası
      { group: 'outpost', type: 'rifleman', pos: V(-4, 54), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(5, 53), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(15, 52, 5.8), yaw: Math.PI, stationary: true, elevated: true, hardType: 'sniper' },
      { group: 'outpost', type: 'shotgunner', pos: V(-20, 74), yaw: Math.PI / 2 },
      { group: 'outpost', type: 'rifleman', pos: V(24, 74), yaw: -Math.PI / 2, patrol: [V(24, 74), V(30, 74), V(30, 80)] },
      { group: 'outpost', type: 'rifleman', pos: V(-12, 46), yaw: Math.PI, patrol: [V(-12, 46), V(-30, 46), V(-30, 34)] },
      { group: 'outpost', type: 'heavy', pos: V(10, 46), yaw: Math.PI },
      // Sokaklar ve uçaksavarlar
      { group: 'village', type: 'rifleman', pos: V(-26, 18), yaw: 0 },
      { group: 'village', type: 'shotgunner', pos: V(-30, 26), yaw: -Math.PI / 2 },
      { group: 'village', type: 'rifleman', pos: V(-34, -8), yaw: Math.PI },
      { group: 'village', type: 'rifleman', pos: V(-26, -12), yaw: Math.PI, patrol: [V(-26, -12), V(-12, -12), V(-12, -30), V(-26, -30)] },
      { group: 'village', type: 'rifleman', pos: V(-30, -14, 8.95), yaw: Math.PI, stationary: true, elevated: true, hardType: 'sniper' },
      { group: 'village', type: 'rifleman', pos: V(4, -30), yaw: Math.PI },
      { group: 'village', type: 'rifleman', pos: V(26, -56), yaw: Math.PI },
      { group: 'village', type: 'shotgunner', pos: V(34, -62), yaw: Math.PI / 2 },
      { group: 'village', type: 'rifleman', pos: V(18, -66), yaw: Math.PI, patrol: [V(18, -66), V(36, -66), V(36, -50), V(18, -50)] },
      { group: 'village', type: 'heavy', pos: V(-6, -48), yaw: Math.PI },
      { group: 'village', type: 'rifleman', pos: V(-36, -54, 5.2), yaw: Math.PI / 2, stationary: true, elevated: true },
      // Depo içi: kapı nöbetçileri, raf aralarında ve konteyner arkasında
      { group: 'hq', type: 'rifleman', pos: V(DX - 11, DZ - 4), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'rifleman', pos: V(DX - 11, DZ + 4), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'shotgunner', pos: V(DX - 1, DZ), yaw: -Math.PI / 2, patrol: [V(DX - 1, DZ), V(DX + 4, DZ), V(DX + 4, DZ + 4)] },
      { group: 'hq', type: 'heavy', pos: V(DX + 10, DZ + 2), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'rifleman', pos: V(DX + 3, DZ + 6), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'shotgunner', pos: V(DX + 10, DZ - 9), yaw: Math.PI },
      { group: 'hq', type: 'rifleman', pos: V(DX - 6, DZ + 9), yaw: 0 },
      { group: 'hq', type: 'rifleman', pos: V(DX + 12, DZ + 9), yaw: Math.PI / 2, hardType: 'sniper' },
    ],
    reinforcements: [
      { type: 'rifleman', pos: V(-60, 0) },
      { type: 'rifleman', pos: V(-60, 6) },
      { type: 'shotgunner', pos: V(62, -36) },
      { type: 'rifleman', pos: V(62, -30) },
      { type: 'heavy', pos: V(0, -100) },
    ],
    waves: [
      { t: 3, units: [{ type: 'rifleman', pos: V(-60, -100) }, { type: 'rifleman', pos: V(-56, -104) }, { type: 'rifleman', pos: V(60, -96) }] },
      { t: 26, units: [{ type: 'rifleman', pos: V(-62, -70) }, { type: 'shotgunner', pos: V(-58, -76) }, { type: 'rifleman', pos: V(62, -86) }, { type: 'shotgunner', pos: V(46, -100) }] },
      { t: 54, units: [{ type: 'heavy', pos: V(-4, -106) }, { type: 'rifleman', pos: V(-30, -106) }, { type: 'rifleman', pos: V(24, -106) }, { type: 'rifleman', pos: V(-62, -88) }, { type: 'rifleman', pos: V(62, -74) }] },
    ],
    extraWave: { t: 80, units: [{ type: 'heavy', pos: V(-60, -100) }, { type: 'heavy', pos: V(60, -102) }, { type: 'shotgunner', pos: V(-10, -106) }, { type: 'shotgunner', pos: V(4, -106) }] },
    defendTime: 95,
    waveCalls: ['Batıdaki inşaattan hareket var!', 'Otoparktan yeni bir grup!', 'Ağır makineli dahil büyük grup, kuzeyden!', 'Son dalga! Yanlardan ağır makineliler!'],
    obj: {
      outpost: {
        text: 'Caddedeki kontrol noktasını temizle', group: 'outpost', marker: V(0, 54, 1.5), doneLine: 'Kontrol noktası bizim. ',
        radio: ['Sanayi Mahallesi düşmanın şehirdeki üssü. Önce caddeyi kesen kontrol noktası; makineli yola bakıyor, apartmanların içinden dolan.', 'Yağmur sesini yutar ama namlu alevi seni ele verir. Başlangıçtaki sandıkta bazuka var.'],
      },
      aa: {
        text: 'Mahalledeki uçaksavarları C4 ile imha et', doneLine: 'Gökyüzü temiz! ', one: 'Bir top gitti. Diğeri kuzeydeki otoparkta.',
        radio: ['İki uçaksavar helikopterlerimizi uzak tutuyor: biri inşaat sahasında, biri kuzeydeki otoparkta. İkisini de C4 ile patlat.', 'İnşaat iskelesinde nişancı var; vinçten de gözle.'],
      },
      intel: {
        text: 'Kartel deposuna gir, istihbaratı al', doneLine: 'İstihbarat bizde! ',
        radio: ['Doğudaki depo düşmanın ikmal merkezi. İçeride çok asker var: raf aralarında, konteyner arkasında. Bilgisayar arka duvardaki masada.', 'Önden girme: yan kapıdan ya da kuzeydeki yükleme rampasından gir, el bombasıyla temizle.'],
      },
      lz: { text: 'Kuzeydeki parka, helikopter pistine ulaş', radio: ['Şahin-2 kuzeydeki parka inecek. Ana caddeden ilerle, otoparka dikkat.'] },
      defend: { radio: ['Şahin-2 geliyor. Parkı tut, düşman inşaattan ve otoparktan sıkıştırıyor!'] },
    },
    extract: {
      default: { pos: V(0, -86), radio: ['Şahin-2 kuzeydeki parka iniyor. İşaretli noktaya git, helikoptere bin.'], cp: 4 },
      intel: { pos: V(0, -86), radio: ['İstihbarat yolda. Şahin-2 kuzeydeki parka iniyor; ana caddeden git.'], cp: 3 },
    },
    hmg: [
      nest(0, 50, 0, 80, 'outpost'), // kontrol noktasının arkası, caddeye bakar
      nest(-10, -34, -10, 0, 'village'), // ara sokak, güneye bakar
      nest(DX - 17, DZ - 14, 0, -20, 'hq'), // depo önü, caddeyi tarar
      nest(10, -64, 0, -30, 'village'), // park yolu
    ],
    tanks: [{ pos: V(-12, -62), yaw: Math.PI, group: 'village' }],
    fires: [{ pos: V(-5, 96, 0.8), size: 0.7 }, { pos: V(36, -66, 0.8), size: 0.6 }, { pos: V(-44, -24, 1.8), size: 0.5 }],
  };
}
