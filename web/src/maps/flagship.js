// Mavi Vatan I · Amiral Gemisi (perde 1): kendi filomuzun uçak gemisi (Sketchfab "U.S. Navy Aircraft Carrier
// USS Hornet (CV-8)", kullanıcı yükledi; oyunda adı geçmez, "amiral gemisi"). Alfa Timi gemiye döner; güvertede
// bizim askerler nöbette. Düşman muhripleri ve uçak gemisi ufuktan top atar, düşman güverteye helikopterle asker
// indirir: önce pruvaya inen öncü birlik, sonra dalga dalga helikopterler. Püskürtülünce ara sahne: Şahin-2
// iner, tim düşmanın gemisine uçar (perde 2: fleet.js).
// Güverte y = 0 (maps/carrier.js); ada sancakta, içine girilmez.
//
// Kuşbakışı (pruva yukarıda, -Z):
//   z=-60  pruva: öncü düşman birliği (güverteye inmiş)            ← dalgalar: pruva, iskele, kıç
//   z=-45..20  ADA (sancak)
//   z= 10  ★ SAVUNMA / İNİŞ BÖLGESİ (orta güverte)
//   z= 64  başlangıç (kıç güverte)
import { V, crate, stairs } from './kit.js';
import { buildDeck } from './carrier.js';
import HORNET from './hornetDeck.json' with { type: 'json' };

const DRAFT = 8; // propAssets hornet.draft
export const WATER = DRAFT - HORNET.deckY;

export function build(W) {
  buildDeck(W, HORNET, 'hornet', DRAFT);
  // Üst kat (kullanıcı isteği "gemilerin üstü de kullanılsın"): adanın önündeki yapının tepesine basamaklar;
  // savunmada pruvayı ve orta güverteyi gören tepe
  stairs(W, 12, -48, 's', 3.43);
  // Güvertede siper: mühimmat sandıkları, yakıt varilleri, kum torbalı mevziler (nöbetçilerin yeri)
  for (const [x, z] of [[-14, 52], [-2, 44], [-15, 26], [-4, 22], [-16, -6], [0, -12], [-12, -28], [2, -34], [-8, -46], [-16, 70], [2, 72]]) crate(W, x, z, 1.15);
  for (const [x, z, rot] of [[-15, 38, 0], [-15, 0, 0], [-15, -32, 0], [-2, -52, Math.PI / 2], [4, 34, 0]]) W.block(x, 0, z, 3.2, 1.0, 0.8, 'sandbag', 'sandbag', { rotY: rot });

  return {
    playerStart: { pos: V(-6, 64), yaw: 0 },
    barrels: [V(-12, 60), V(-11.3, 60.7), V(-6, 30), V(-14, -18), V(-2, -40)],
    ammoCrates: [V(-8, 68), V(-10, 14), V(-4, -24)],
    weaponPickups: [
      { id: 'rpg', pos: V(-4, 66, 0.05), rotY: 0.3 },
      { id: 'lmg', pos: V(-14, 16, 0.05), rotY: 0.6 },
      { id: 'shotgun', pos: V(-2, -20, 0.05), rotY: 0.2 },
      { id: 'sniper', pos: V(-10, 40, 0.05), rotY: 1.2 },
    ],
    lz: V(-6, 10),
    heliFrom: V(-80, 480),
    checkpoints: [
      { pos: V(-6, 64), yaw: 0 },
      { pos: V(-6, 30), yaw: 0 },
      { pos: V(-6, 10), yaw: 0 },
      { pos: V(-6, 10), yaw: 0 },
      { pos: V(-6, 10), yaw: 0 },
      { pos: V(-6, 10), yaw: 0 },
    ],
    // Bizim askerler: güvertenin her yanında nöbette (dost, mevzisinde bekler ve ateş eder)
    crew: [
      { pos: V(-17, 40), yaw: Math.PI / 2 },
      { pos: V(-17, 2), yaw: Math.PI / 2 },
      { pos: V(-17, -30), yaw: Math.PI / 2 },
      { pos: V(-4, -50), yaw: 0 },
      { pos: V(4, 36), yaw: 0 },
      { pos: V(-12, 74), yaw: Math.PI },
      { pos: V(2, 76), yaw: Math.PI },
      { pos: V(4, -40), yaw: 0 },
    ],
    enemies: [
      // Pruvaya inmiş öncü birlik
      { group: 'outpost', type: 'rifleman', pos: V(-10, -40), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(-2, -44), yaw: Math.PI },
      { group: 'outpost', type: 'shotgunner', pos: V(-16, -50), yaw: Math.PI },
      { group: 'outpost', type: 'heavy', pos: V(-6, -56), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(2, -54), yaw: Math.PI, patrol: [V(2, -54), V(-12, -54), V(-12, -38)] },
      { group: 'outpost', type: 'rifleman', pos: V(-14, -20), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(0, -26), yaw: Math.PI },
      { group: 'outpost', type: 'shotgunner', pos: V(-4, -8), yaw: Math.PI },
      { group: 'outpost', type: 'heavy', pos: V(-10, -60), yaw: Math.PI },
      { group: 'outpost', type: 'rifleman', pos: V(-16, -60), yaw: Math.PI / 2 },
    ],
    // Dalgalar düşman helikopteriyle gelir (naval.js → heliDrop): her dalga bir helikopter, askerler iple iner
    dropWaves: true,
    waves: [
      { t: 2, from: [-60, 0, -480], units: [{ type: 'rifleman', pos: V(-8, -40) }, { type: 'rifleman', pos: V(-4, -44) }, { type: 'shotgunner', pos: V(-12, -38) }, { type: 'rifleman', pos: V(0, -40) }] },
      { t: 26, from: [-420, 0, 60], units: [{ type: 'rifleman', pos: V(-12, 40) }, { type: 'heavy', pos: V(-8, 44) }, { type: 'rifleman', pos: V(-14, 36) }, { type: 'shotgunner', pos: V(-6, 38) }] },
      { t: 52, from: [80, 0, -520], units: [{ type: 'heavy', pos: V(-8, -30) }, { type: 'rifleman', pos: V(-12, -26) }, { type: 'rifleman', pos: V(-2, -28) }, { type: 'shotgunner', pos: V(-6, -22) }, { type: 'rifleman', pos: V(-14, -32) }] },
      { t: 80, from: [-60, 0, 520], units: [{ type: 'rifleman', pos: V(-6, 56) }, { type: 'heavy', pos: V(-10, 58) }, { type: 'shotgunner', pos: V(-2, 54) }, { type: 'rifleman', pos: V(-12, 52) }] },
      { t: 108, from: [-480, 0, -200], units: [{ type: 'heavy', pos: V(-12, -8) }, { type: 'heavy', pos: V(-4, -12) }, { type: 'rifleman', pos: V(-14, -14) }, { type: 'shotgunner', pos: V(-8, -4) }] },
      { t: 136, from: [-40, 0, -560], units: [{ type: 'robot', pos: V(-8, -44) }, { type: 'rifleman', pos: V(-12, -40) }, { type: 'rifleman', pos: V(-2, -42) }, { type: 'heavy', pos: V(-6, -36) }] },
    ],
    extraWave: { t: 158, from: [-420, 0, 300], units: [{ type: 'heavy', pos: V(-10, 30) }, { type: 'heavy', pos: V(-4, 34) }, { type: 'shotgunner', pos: V(-14, 28) }, { type: 'shotgunner', pos: V(-8, 26) }] },
    defendTime: 180,
    waveCalls: [
      'Düşman helikopteri pruvaya iniyor!',
      'İskele tarafından ikinci helikopter, kıç güverteye!',
      'Üçüncü helikopter pruvadan, ağır makineli taşıyor!',
      'Kıçtan bir helikopter daha! Arkanızı kollayın!',
      'Ortaya iniyorlar, adanın dibine!',
      'Robot indiriyorlar! Pruvada robot!',
      'Son helikopter! Hepsini denize dökün!',
    ],
    obj: {
      outpost: {
        text: 'Pruvaya inen öncü birliği püskürt', group: 'outpost', marker: V(-6, -44, 1.5), doneLine: 'Pruva temiz. ',
        radio: [
          'Alfa Timi, amiral gemisine hoş geldiniz. Düşman muhripleri bizi topa tutuyor ve pruvaya bir birlik indirdiler. Nöbetçilerimiz sıkıştı, pruvayı temizleyin.',
          'Top mermileri güverteye düşüyor: ıslığı duyunca yer değiştirin, açıkta durmayın.',
        ],
      },
      defend: { radio: ['Radarda helikopterler! Düşman güverteyi almak istiyor. Orta güverteyi tutun, nöbetçilerimiz sizinle!'] },
    },
    extract: { default: { pos: V(-6, 10), radio: ['Şahin-2 orta güverteye iniyor. Binin, karşı saldırıya gidiyoruz!'], cp: 2 } },
    hmg: [],
    // Ara sahneler (levelIntro.js → cinematic): hedef başlarken
    cinematics: {
      defend: (M) => ({
        chapter: 'Mavi Vatan · ikinci safha',
        kicker: 'Hava indirmesi',
        title: 'Helikopterler Geliyor',
        shots: [
          { dur: 4.2, from: [-12, 3.5, -60], to: [-9, 4.5, -66], look: [-40, 30, -420], lookTo: [-55, 22, -420], fov: 42 },
          { dur: 4.2, from: [34, 42, 60], to: [26, 34, 10], look: [-6, 0, -20], lookTo: [-10, 4, -40] },
          { dur: 3.2, from: [-16, 1.6, 16], to: [-14, 1.8, 10], look: [-6, 2, -30], fov: 50 },
        ],
        subs: [
          { at: 0.6, to: 4.2, who: 'YUVA', text: 'Radar: helikopter sürüsü, pruvadan geliyor. Güverteye asker indirecekler!' },
          { at: 4.4, to: 8.3, who: 'ŞAHİN-2', text: 'Muhripleri de ateş açtı, mermiler güverteye düşüyor!' },
          { at: 8.5, to: 11.4, who: 'ALFA-1 DEMİR', text: 'Mevzilere! İnmelerine izin vermeyin!' },
        ],
        onStart: () => {
          M.spawnWave(0);
          M.wavesSpawned = 1;
        },
      }),
      board: {
        chapter: 'Mavi Vatan · üçüncü safha',
        kicker: 'Karşı saldırı',
        title: 'Sıra Bizde',
        shots: [
          { dur: 4.5, from: [12, 2, 34], to: [8, 3, 28], look: [-6, 5, 10], lookTo: [-6, 3, 10] },
          { dur: 4.5, from: [-30, 26, 40], to: [-24, 30, 0], look: [80, 20, -760], lookTo: [80, 10, -760], fov: 38 },
        ],
        subs: [
          { at: 0.5, to: 4.4, who: 'YUVA', text: 'Düşman püskürtüldü. Şimdi sıra bizde: uçak gemileri kuzeyde, ufukta.' },
          { at: 4.6, to: 9, who: 'ALFA-1 DEMİR', text: 'Bombayı yükledik. Şahin-2, bizi o gemiye götür!' },
        ],
      },
    },
    naval: {
      water: WATER,
      ships: [
        { id: 'boelcke', pos: [-320, 160], yaw: -0.08, speed: 0, side: 'ally', carrier: true },
        { id: 'yukikaze', pos: [180, 120], yaw: 0.05, speed: 3, side: 'ally' },
        { id: 'yukikaze', pos: [-160, -260], yaw: -0.1, speed: 3, side: 'ally' },
        { id: 'kiev', pos: [80, -760], yaw: Math.PI, speed: 0, side: 'enemy' },
        { id: 'z57', pos: [-230, -480], yaw: Math.PI + 0.2, speed: 4, side: 'enemy' },
        { id: 'z57', pos: [240, -520], yaw: Math.PI - 0.15, speed: 4, side: 'enemy' },
      ],
      sentries: 8,
      launchFrom: 'boelcke',
      launchEvery: 34,
      strikeAt: [80, -760],
      helis: 1,
      // Düşman topu güverteye (oyuncudan minDist..maxDist uzağa; ıslıktan delay sn sonra patlar, hasar verir)
      shellDeck: { every: 12, minDist: 14, maxDist: 42, radius: 6, damage: 70, delay: 1.3 },
    },
  };
}
