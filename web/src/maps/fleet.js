// Mavi Vatan II · Son Darbe (perde 2): düşmanın uçak gemisi (Sketchfab "KIEV CLASS AIRCRAFT CARRIER", kullanıcı
// yükledi). Alfa Timi amiral gemisinden helikopterle gelir, kıç güverteden pruvaya ilerler, adanın içindeki komuta
// merkezinden seyir verilerini alır, pruvadaki robotları yok eder, kazan dairesi girişine büyük bombayı kurar;
// geri sayımda kıçtaki helikoptere koşar ve final sahnesinde gemi patlayıp batar (naval.js → finale).
// Güverte y = 0 (maps/carrier.js); adanın alt katı içine girilen komuta merkezi.
//
// Kuşbakışı (pruva yukarıda, -Z; ada sancakta +X):
//   z=-99  PRUVA: füze rampaları · robotlar · BOMBA (pruva asansörü, kazan dairesi girişi)
//   z=-20  [ADA · KOMUTA MERKEZİ: istihbarat]  ← iskele tarafında iki kapı (z=-12, z=+12)
//   z= 25  park etmiş uçaklar (orta güverte)
//   z=100  ★ İNİŞ / TAHLİYE (kıç güverte) · başlangıç z=124
import { V, nest, crate, stairs } from './kit.js';
import { buildDeck } from './carrier.js';
import KIEV from './kievDeck.json' with { type: 'json' };

const DRAFT = 9; // propAssets kiev.draft
export const WATER = DRAFT - KIEV.deckY;
const ISLAND = { x0: 12, x1: 24, z0: -22, z1: 22, h: 4.2 };
const DOORS = [-12, 12]; // iskele duvarındaki kapıların z'si
const DOOR_W = 2.4;
// Merdivenler: [platform yüzü x, z, çıkış yönü, platform yüksekliği]
const DECK_STAIRS = [
  [16.5, -81, 'n', 4.17], // pruva füze rampası (sancak)
  [2, -46, 'n', 3.83], // pruva asansörü yanındaki yapı: bomba yerini gören tepe
  [18, 47, 'n', 3.44], // orta güverte yapısı
  [23.5, 47, 'n', 6.19], // sancak kenarındaki yüksek yapı
];

export function build(W) {
  // Güverte: adanın iç mekânı ve kapı geçitleri oyulur
  const carve = [{ x0: ISLAND.x0 - 0.3, x1: ISLAND.x1 + 0.3, z0: ISLAND.z0 - 0.3, z1: ISLAND.z1 + 0.3 }];
  for (const dz of DOORS) carve.push({ x0: 6.5, x1: ISLAND.x0, z0: dz - DOOR_W / 2 - 0.3, z1: dz + DOOR_W / 2 + 0.3 });
  buildDeck(W, KIEV, 'kiev', DRAFT, carve);

  // Ada içi: komuta merkezi (duvarlar görünür; dışarıdan modelin adası örter)
  const { x0, x1, z0, z1, h } = ISLAND;
  const cx = (x0 + x1) / 2;
  const T = 0.3;
  W.block(cx, 0.01, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0, 'concrete', 'concrete', { collide: false, tint: 0x6a6e72 });
  W.block(cx, h, (z0 + z1) / 2, x1 - x0 + T * 2, 0.25, z1 - z0 + T * 2, 'metalDark', 'metal');
  W.block(x1 + T / 2, 0, (z0 + z1) / 2, T, h, z1 - z0 + T * 2, 'metal', 'metal', { tint: 0x8a9096 });
  W.block(cx, 0, z0 - T / 2, x1 - x0, h, T, 'metal', 'metal', { tint: 0x8a9096 });
  W.block(cx, 0, z1 + T / 2, x1 - x0, h, T, 'metal', 'metal', { tint: 0x8a9096 });
  // İskele duvarı kapılı: kapı aralarındaki parçalar
  const wallZ = [z0, ...DOORS.flatMap((d) => [d - DOOR_W / 2, d + DOOR_W / 2]), z1];
  for (let i = 0; i < wallZ.length; i += 2) W.block(x0 - T / 2, 0, (wallZ[i] + wallZ[i + 1]) / 2, T, h, wallZ[i + 1] - wallZ[i], 'metal', 'metal', { tint: 0x8a9096 });
  for (const dz of DOORS) {
    // Kapı geçidi: adanın kabuğundan geçen kısa tünel (yan duvar, lento, kapı çerçevesi)
    for (const s of [-1, 1]) W.block(9.2, 0, dz + s * (DOOR_W / 2 + 0.15), 5.6, 2.7, 0.3, 'metalDark', 'metal');
    W.block(9.2, 2.6, dz, 5.6, 0.3, DOOR_W + 0.6, 'metalDark', 'metal');
    W.block(x0 - T / 2, 2.4, dz, T, h - 2.4, DOOR_W, 'metal', 'metal', { tint: 0x8a9096 });
    // Kapı çerçevesinde ince ışık şeritleri (yalnız kenarlar; geçit açık görünsün)
    for (const s of [-1, 1]) W.block(6.45, 0, dz + s * (DOOR_W / 2 + 0.32), 0.1, 2.75, 0.08, 'lampRed', 'metal', { collide: false });
    W.block(6.45, 2.72, dz, 0.1, 0.08, DOOR_W + 0.72, 'lampRed', 'metal', { collide: false });
  }
  // Ortadaki bölme (kapısı ortada) ve iki oda: güneyde harekât odası, kuzeyde muhabere/köprü altı
  W.block((x0 + cx - 1.2) / 2, 0, 0, cx - 1.2 - x0, h, 0.3, 'metal', 'metal', { tint: 0x7a8086 });
  W.block((cx + 1.2 + x1) / 2, 0, 0, x1 - cx - 1.2, h, 0.3, 'metal', 'metal', { tint: 0x7a8086 });
  // Tavan ışık şeritleri (ışımalı malzeme; ışık eklemez)
  for (const z of [-17, -7, 7, 17]) W.block(cx, h - 0.05, z, 6, 0.06, 0.4, 'lampGlow', 'metal', { collide: false });
  // Masalar, konsollar, sandıklar (siper)
  W.block(22.4, 0, -14, 1.6, 0.8, 3.2, 'metalDark', 'metal'); // istihbarat masası
  W.block(23.4, 0, -6, 1.0, 1.5, 6, 'metalDark', 'metal'); // konsol sırası
  W.block(23.4, 0, 8, 1.0, 1.5, 8, 'metalDark', 'metal');
  W.block(16, 0, 10, 3.2, 0.9, 1.2, 'metalDark', 'metal'); // harita masası
  W.block(16, 0, -10, 3.2, 0.9, 1.2, 'metalDark', 'metal');
  crate(W, 14, 18, 1.2);
  crate(W, 14.2, -19, 1.1);
  crate(W, 21, 19, 1.0);

  // Üst katlar (kullanıcı isteği "gemilerin üstü de kullanılsın"): güverte yapılarının ve rampaların tepesine
  // basamaklar; tepeler gözetleme/keskin nişancı yeri. Yerler araçla bulundu: başka kutuya girmez, tepeye çıkılır
  for (const [x, z, dir, top] of DECK_STAIRS) stairs(W, x, z, dir, top);

  // Güverte siperleri: kıçta sandık ve varil yığınları (helikopter yerleri açık kalır)
  for (const [x, z] of [[-12, 112], [8, 118], [-14, 88], [4, 74], [-6, 52], [-16, 6], [-2, -28], [-14, -40], [2, -62], [-12, -74]]) crate(W, x, z, 1.15);

  return {
    playerStart: { pos: V(-2, 124), yaw: 0 },
    barrels: [V(-10, 96), V(-9.3, 96.7), V(10, 66), V(-15, 40), V(-4, -20), V(4, -55), V(-14, -86)],
    // Büyük bomba: pruva asansörünün kenarında kazan dairesi girişi; kurulunca geri sayım, tahliye kıçta
    bomb: { pos: V(-12, -58, 0.6), yaw: Math.PI / 2, hold: 6, timer: 95 },
    laptop: { pos: V(22.4, -14, 0.8), yaw: -Math.PI / 2 },
    ammoCrates: [V(-6, 118), V(-10, 60), V(-12, 10), V(16, 4), V(-8, -60)],
    weaponPickups: [
      { id: 'rpg', pos: V(6, 120, 0.05), rotY: 0.3 },
      { id: 'lmg', pos: V(-14, 70, 0.05), rotY: 0.6 },
      { id: 'shotgun', pos: V(15, -4, 0.05), rotY: 0.2 },
      { id: 'sniper', pos: V(-10, -30, 0.05), rotY: 1.2 },
      { id: 'rpg', pos: V(-4, -66, 0.05), rotY: 0.9 },
    ],
    lz: V(-6, 100),
    heliFrom: V(-60, 420),
    interiors: [{ minx: x0, maxx: x1, minz: z0, maxz: z1, miny: -0.5, maxy: h, exposure: 1.4, hemi: 1.5 }],
    checkpoints: [
      { pos: V(-2, 124), yaw: 0 },
      { pos: V(-6, 70), yaw: 0 },
      { pos: V(-10, 32), yaw: 0 },
      { pos: V(3, 12), yaw: -Math.PI / 2 },
      { pos: V(-8, -46), yaw: 0 },
      { pos: V(-6, 100), yaw: 0 },
    ],
    enemies: [
      // Kıç güverte: helikopter yerlerini tutan bölük
      { group: 'outpost', type: 'rifleman', pos: V(-8, 96), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(6, 92), yaw: Math.PI },
      { group: 'outpost', type: 'shotgunner', pos: V(-16, 104), yaw: Math.PI / 2 },
      { group: 'outpost', type: 'rifleman', pos: V(12, 100), yaw: -Math.PI / 2, patrol: [V(12, 100), V(12, 80), V(-4, 80)] },
      { group: 'outpost', type: 'heavy', pos: V(0, 82), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(-14, 74), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(20, 70), yaw: Math.PI },
      { group: 'outpost', type: 'shotgunner', pos: V(24, 58), yaw: Math.PI / 2 },
      { group: 'outpost', type: 'rifleman', pos: V(-4, 64), yaw: Math.PI, patrol: [V(-4, 64), V(-16, 64), V(-16, 86)] },
      { group: 'outpost', type: 'heavy', pos: V(14, 52), yaw: Math.PI },
      // Orta güverte: park etmiş uçakların arası
      { group: 'mid', type: 'rifleman', pos: V(-12, 40), yaw: Math.PI },
      { group: 'mid', type: 'rifleman', pos: V(0, 36), yaw: Math.PI },
      { group: 'mid', type: 'shotgunner', pos: V(-16, 18), yaw: Math.PI / 2 },
      { group: 'mid', type: 'rifleman', pos: V(-6, 14), yaw: Math.PI, patrol: [V(-6, 14), V(-6, -10), V(4, -10)] },
      { group: 'mid', type: 'heavy', pos: V(2, 2), yaw: Math.PI },
      { group: 'mid', type: 'rifleman', pos: V(-18, -4), yaw: Math.PI / 2 },
      { group: 'mid', type: 'rifleman', pos: V(4, 24), yaw: Math.PI },
      { group: 'mid', type: 'rifleman', pos: V(-10, -18), yaw: Math.PI },
      { group: 'mid', type: 'shotgunner', pos: V(5, -16), yaw: Math.PI / 2 },
      { group: 'mid', type: 'heavy', pos: V(-14, -30), yaw: Math.PI },
      // Adanın içi: kapı nöbetçileri, harekât odası, muhabere odası
      { group: 'hq', type: 'rifleman', pos: V(14, -12), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'rifleman', pos: V(14, 12), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'shotgunner', pos: V(18, 6), yaw: -Math.PI / 2, patrol: [V(18, 6), V(18, 16), V(22, 16)] },
      { group: 'hq', type: 'heavy', pos: V(21, 12), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'rifleman', pos: V(20, -4), yaw: Math.PI },
      { group: 'hq', type: 'shotgunner', pos: V(18, -18), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'rifleman', pos: V(21, -10), yaw: -Math.PI / 2 },
      { group: 'hq', type: 'heavy', pos: V(15, -18), yaw: 0 },
      // Pruva: füze rampalarının arası, son direniş ve robotlar
      { group: 'bow', type: 'rifleman', pos: V(-12, -56), yaw: 0 },
      { group: 'bow', type: 'rifleman', pos: V(2, -60), yaw: 0 },
      { group: 'bow', type: 'heavy', pos: V(-6, -68), yaw: 0 },
      { group: 'bow', type: 'shotgunner', pos: V(-16, -66), yaw: Math.PI / 2 },
      { group: 'bow', type: 'rifleman', pos: V(-4, -80), yaw: 0, patrol: [V(-4, -80), V(-14, -80), V(-14, -90)] },
      { group: 'bow', type: 'rifleman', pos: V(6, -74), yaw: 0 },
      { group: 'bow', type: 'heavy', pos: V(-10, -90), yaw: 0 },
      { group: 'bow', type: 'robot', pos: V(-6, -86), yaw: 0 },
      { group: 'bow', type: 'robot', pos: V(-12, -74), yaw: 0 },
      { group: 'bow', type: 'shotgunner', pos: V(0, -92), yaw: 0 },
    ],
    reinforcements: [
      { type: 'rifleman', pos: V(-14, -88) },
      { type: 'rifleman', pos: V(-4, -94) },
      { type: 'heavy', pos: V(14, -22) },
      { type: 'shotgunner', pos: V(14, 22) },
    ],
    // Savunma: güvertenin altından ada kapılarından ve pruvadan çıkan dalgalar
    waves: [
      { t: 4, units: [{ type: 'rifleman', pos: V(-12, -40) }, { type: 'rifleman', pos: V(-4, -44) }, { type: 'shotgunner', pos: V(4, 14) }] },
      { t: 28, units: [{ type: 'rifleman', pos: V(4, -12) }, { type: 'shotgunner', pos: V(4, 12) }, { type: 'rifleman', pos: V(-16, -30) }, { type: 'heavy', pos: V(-8, -50) }] },
      { t: 56, units: [{ type: 'heavy', pos: V(-6, -60) }, { type: 'rifleman', pos: V(-14, -56) }, { type: 'rifleman', pos: V(2, -50) }, { type: 'shotgunner', pos: V(4, -12) }, { type: 'rifleman', pos: V(4, 12) }] },
      { t: 86, units: [{ type: 'robot', pos: V(-8, -70) }, { type: 'rifleman', pos: V(-16, -46) }, { type: 'rifleman', pos: V(0, -46) }, { type: 'heavy', pos: V(4, 12) }] },
      { t: 116, units: [{ type: 'heavy', pos: V(-10, -40) }, { type: 'heavy', pos: V(2, -40) }, { type: 'shotgunner', pos: V(4, -12) }, { type: 'shotgunner', pos: V(4, 12) }, { type: 'rifleman', pos: V(-18, -20) }] },
    ],
    extraWave: { t: 140, units: [{ type: 'robot', pos: V(-6, -60) }, { type: 'heavy', pos: V(4, 12) }, { type: 'heavy', pos: V(4, -12) }, { type: 'shotgunner', pos: V(-14, -30) }] },
    defendTime: 160,
    waveCalls: [
      'Pruvadan hareket var, güvertenin altından çıkıyorlar!',
      'Adanın kapılarından yeni grup!',
      'Büyük grup pruvada, ağır makineliler dahil!',
      'Robot! Pruva asansöründen çıkıyor!',
      'Her yerden geliyorlar, iniş bölgesini bırakmayın!',
      'Son dalga! Robot ve ağır makineliler!',
    ],
    obj: {
      outpost: {
        text: 'Kıç güverteyi ele geçir', group: 'outpost', marker: V(0, 88, 1.5), doneLine: 'Kıç güverte bizim! ',
        radio: [
          'Karşı saldırı başladı. Düşmanın uçak gemisine indiniz; filomuz arkanızda. Önce kıç güverteyi temizleyin.',
          'Güvertede siper az: varillere ve sandıklara yaslanın, açıkta koşmayın. Başlangıçta bazuka var.',
        ],
      },
      mid: {
        type: 'clear', group: 'mid', cp: 2, text: 'Orta güverteyi ve uçak parkını temizle', doneLine: 'Orta güverte temiz. ',
        radio: ['Park etmiş uçakların arasında bir bölük var. Uçakları siper alın, yandan dolanın.'],
      },
      intel: {
        text: 'Adaya gir, komuta merkezinden seyir verilerini al', doneLine: 'Seyir verileri bizde! ',
        radio: [
          'Adanın alt katı komuta merkezi. İskele tarafında iki kapı var. İçeride nöbetçiler odaları tutuyor.',
          'Veriler kuzey odadaki masada. Önce kapıdan el bombası, sonra girin.',
        ],
      },
      bow: {
        type: 'clear', group: 'bow', cp: 4, text: 'Pruvayı temizle: füze rampaları ve robotlar', doneLine: 'Pruva düştü! ',
        radio: ['Pruvada son direniş ve iki savaş robotu. Bora Timi iniyor, onlarla birlikte bastırın. Robotlara roket!'],
      },
      bomb: {
        text: 'Pruva asansörüne büyük bombayı kur', doneLine: '',
        radio: ['Pruva asansörünün yanındaki kapak kazan dairesine iniyor. Bombayı oraya kur: altı saniye, basılı tut. Kurulunca doksan beş saniyen var.'],
      },
      extract: { text: 'Bomba kuruldu: kıçtaki helikoptere koş!' },
    },
    extract: { default: { pos: V(-6, 100), radio: ['Şahin-2 kıç güverteye iniyor, motor çalışır durumda. Koşun, Komutan, koşun!'], cp: 4 } },
    hmg: [
      nest(-4, 70, -4, 120, 'outpost'), // kıçtan iniş bölgesine bakar
      nest(14, 40, 0, 90, 'outpost'),
      nest(-8, -36, -8, 20, 'mid'),
      nest(-4, -72, -4, -20, 'bow'),
    ],
    // Filo ve hava muharebesi (naval.js): gemiler suda, uçaklar dost uçak gemisinden kalkar
    // Ara sahneler (levelIntro.js → cinematic): hedef başlarken
    cinematics: {
      bow: {
        chapter: 'Mavi Vatan · son darbe',
        kicker: 'Pruva',
        title: 'Demir Muhafızlar',
        shots: [
          { dur: 3.6, from: [-6, 2.2, -42], to: [-8, 3.2, -50], look: [-8, 2.5, -84], fov: 44 },
          { dur: 3.4, from: [16, 18, -60], to: [10, 14, -72], look: [-8, 1, -84] },
        ],
        subs: [
          { at: 0.4, to: 3.6, who: 'ALFA-3 YILDIZ', text: 'Pruvada iki robot! Füze rampalarının arasında bekliyorlar!' },
          { at: 3.8, to: 7, who: 'YUVA', text: 'Bora Timi iniyor. Roketle vurun, siperden çıkmayın!' },
        ],
      },
      extract: {
        chapter: 'Mavi Vatan · son darbe',
        kicker: 'Geri sayım',
        title: 'Doksan Beş Saniye',
        shots: [
          { dur: 3.2, from: [-8.5, 1.3, -53], to: [-9.3, 1.9, -54], look: [-12, 0.5, -58], fov: 40 },
          { dur: 3.6, from: [-6, 26, -96], to: [-6, 34, -88], look: [-6, 0, 40], lookTo: [-6, 4, 90] },
        ],
        subs: [
          { at: 0.3, to: 3.2, who: 'ALFA-2 KAYA', text: 'Bomba kuruldu, sayaç çalışıyor!' },
          { at: 3.4, to: 6.8, who: 'ŞAHİN-2', text: 'Kıç güverteye iniyorum, motor çalışık! Koşun, koşun!' },
        ],
      },
    },
    naval: {
      water: WATER,
      ships: [
        { id: 'hornet', pos: [250, -60], yaw: 0.06, speed: 0, side: 'ally', carrier: true },
        { id: 'boelcke', pos: [-300, 140], yaw: -0.08, speed: 0, side: 'ally', carrier: true },
        { id: 'yukikaze', pos: [140, -320], yaw: 0.25, speed: 4, side: 'ally' },
        { id: 'yukikaze', pos: [-190, -380], yaw: -0.2, speed: 4, side: 'ally' },
        { id: 'yukikaze', pos: [420, 260], yaw: 0.1, speed: 3, side: 'ally' },
        { id: 'z57', pos: [-120, 520], yaw: Math.PI + 0.2, speed: 5, side: 'enemy' },
        { id: 'z57', pos: [180, 560], yaw: Math.PI - 0.15, speed: 5, side: 'enemy' },
      ],
      // Dost uçak gemilerinin güvertesinde nöbetçiler (heykel modeller) ve kalkışa sıralanan uçaklar
      sentries: 10,
      launchFrom: 'boelcke',
      launchEvery: 30,
      helis: 2,
      // Final: tahliye helikopteri kalkınca gemi zincirleme patlar ve batar (mission.updateTakeoff)
      finale: true,
    },
  };
}
