// Eğitim Merkezi (eski atış poligonunun yerine; kullanıcı isteği "yeni poligon … eğitici, oyuna hazırlık"):
// ortada eski serbest atış hattı aynı yerde (mankenler, yüzey duvarı, siper parkuru, merdiven), çevresinde altı kurs:
// Temel Atış (batı), Engel Parkuru (en batı), Baskın Evi ve Tepki Atışı (doğu), El Bombası çukuru (güneydoğu),
// Keskin Nişancı kulesi (güneybatı, hedefler doğuya 100–285 m). Kuzeyde karargâh.
// Görünüm Sketchfab eşyaları (staticProps.js → W.addProp). Çarpıştırıcılar her durumda buradaki kutular: model inmese
// de (ya da Node'da) oyun aynı oynar; model yoksa yedek kutu çizilir. Kursların kuralları training.js / trainingRules.js'te,
// bu dosya yalnız yerleri verir.
import PROP_ASSETS from '../propAssets.json' with { type: 'json' };
import { V, aim, sandbags, container, jersey, crate, horizon, ground, stairs, wall } from './kit.js';

const Q = Math.PI / 2;
const DEG = Math.PI / 180;

// Eşya + çarpıştırıcı. yaw çeyrek dönüş katı olmalı (kutu dönmüş AABB'ye şişmesin). box: [w, h, d] eşyanın kendi
// eksenlerinde (verilmezse modelin boyu); collide: false yalnız görünüm. fallback: model yokken çizilecek yedek
function prop(W, id, x, z, yaw = 0, { y = 0, s = 1, box, surface = 'wood', mat = 'wood', tint = null, collide = true, fallback } = {}) {
  const size = PROP_ASSETS[id].size.map((v) => v * s);
  const [bw, bh, bd] = box || size;
  const quarter = Math.round(yaw / Q) & 1; // 90° ya da 270°: en ve derinlik yer değiştirir
  const w = quarter ? bd : bw;
  const d = quarter ? bw : bd;
  const model = !!W.addProp?.(id, x, y, z, yaw, s);
  if (collide) W.block(x, y, z, w, bh, d, mat, surface, { visible: false });
  if (model) return;
  if (fallback) fallback();
  else W.block(x, y, z, w, bh, d, mat, surface, { collide: false, tint });
}

// Yalnız görünüm (çarpışmasız) eşya: dönüşü serbest
function decor(W, id, x, z, yaw = 0, opts = {}) {
  if (W.addProp?.(id, x, opts.y || 0, z, yaw, opts.s || 1)) return;
  const [w, h, d] = PROP_ASSETS[id].size.map((v) => v * (opts.s || 1));
  if (opts.fallback) opts.fallback();
  else W.block(x, opts.y || 0, z, w, h, d, opts.mat || 'metalDark', 'metal', { collide: false, rotY: yaw, tint: opts.tint ?? null });
}

// Tel örgü çit: axis 'x' (sabit z) ya da 'z' (sabit x); çarpıştırıcı tek ince kutu. collide: false sınır çiti (harita
// sınırı zaten tutar). Model yoksa direk + üst boru
function fence(W, axis, a0, a1, fixed, collide = true) {
  const FW = PROP_ASSETS.trFence.size[0];
  const len = a1 - a0;
  const n = Math.max(1, Math.ceil(len / FW - 0.05));
  const step = len / n;
  const yaw = axis === 'x' ? 0 : Q;
  let model = true;
  for (let i = 0; i < n; i++) {
    const c = a0 + (i + 0.5) * step;
    const [x, z] = axis === 'x' ? [c, fixed] : [fixed, c];
    if (!W.addProp?.('trFence', x, 0, z, yaw)) model = false;
  }
  if (!model) {
    for (let i = 0; i <= n; i++) {
      const c = a0 + i * step;
      const [x, z] = axis === 'x' ? [c, fixed] : [fixed, c];
      W.block(x, 0, z, 0.07, 2.4, 0.07, 'metal', 'metal', { collide: false });
    }
    const [x, z] = axis === 'x' ? [(a0 + a1) / 2, fixed] : [fixed, (a0 + a1) / 2];
    W.box(x, 2.35, z, axis === 'x' ? len : 0.05, 0.05, axis === 'x' ? 0.05 : len, 'metal', 'metal', { collide: false });
  }
  if (!collide) return;
  const [x, z] = axis === 'x' ? [(a0 + a1) / 2, fixed] : [fixed, (a0 + a1) / 2];
  W.block(x, 0, z, axis === 'x' ? len : 0.2, 2.4, axis === 'x' ? 0.2 : len, 'metal', 'metal', { visible: false });
}

// Toprak set (atış setleri): kumdan, üstü yuvarlak görünmez; çarpışır ve mermiyi tutar
function berm(W, cx, cz, w, h, d) {
  W.block(cx, 0, cz, w, h, d, 'sand', 'sand', { tint: 0xc7ab7e });
}

// Yol / zemin şeridi (yalnız görünüm, zemine yapışık)
function strip(W, cx, cz, w, d, mat = 'dirt', tint = 0xb49a76, y = 0.004) {
  W.block(cx, y, cz, w, 0.02, d, mat, 'sand', { collide: false, tint, skipBottom: true });
}

// Atış yuvası (Sketchfab "gun targets" tezgâhı): bel hizasında raf, iki yanda pano. Oyuncu tezgâhın +Z tarafında durur
function booth(W, x, z) {
  const model = !!W.addProp?.('trBooth', x, 0, z, 0);
  W.block(x, 0, z, 2.0, 1.1, 1.3, 'wood', 'wood', { visible: !model });
  for (const s of [-1, 1]) W.block(x + s * 0.94, 1.1, z, 0.1, 1.12, 1.3, 'wood', 'wood', { visible: !model });
}

// Kalkan hedef yuvası: hedef ayağının önünde alçak toprak tümsek (mekanizmayı saklar); yön atıcıya
// (görünüm: Sketchfab kum torbası sırası; çarpıştırıcı aynı kutu, model yoksa kum rengi kutu görünür)
function slotMound(W, p, yaw) {
  const x = p.x - Math.sin(yaw) * 0.75;
  const z = p.z - Math.cos(yaw) * 0.75;
  const model = !!W.addProp?.('trSandbags', x, 0, z, yaw, 0.4);
  W.block(x, 0, z, 1.8, 0.42, 0.6, 'sand', 'sand', { rotY: yaw, tint: 0xbfa478, visible: !model });
}

// Atıcıdan yelpaze: [mesafe m, açı derece] → yuva (konum, atıcıya dönük yön)
function fan(from, list) {
  return list.map(([d, a]) => {
    const pos = V(from.x + d * Math.sin(a * DEG), from.z - d * Math.cos(a * DEG));
    return { pos, yaw: aim(pos, from), dist: d };
  });
}

// ------------------------------------------------------------
// ORTA: serbest atış hattı (eski poligonla birebir; duman testleri ve mankenler buna dayanır)
// ------------------------------------------------------------
function centralLane(W) {
  // Atış hattı tezgâhları (çarpıştırıcı eski poligonla aynı); görünümde yan yana yedişer atış kabini
  let cabins = true;
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) cabins = !!W.addProp?.('trBooth', side * (4 + i * 2), 0, 62, 0) && cabins;
  W.block(-10, 0, 62, 14, 1.0, 0.8, 'wood', 'wood', { visible: !cabins });
  W.block(10, 0, 62, 14, 1.0, 0.8, 'wood', 'wood', { visible: !cabins });
  for (const z of [52, 37, 12, -38]) {
    W.block(-16, 0, z, 0.2, 1.4, 1.2, 'paint', 'concrete', { tint: 0xd8d0b8 });
    W.block(16, 0, z, 0.2, 1.4, 1.2, 'paint', 'concrete', { tint: 0xd8d0b8 });
  }
  W.block(0, 0, -50, 60, 5, 4, 'sand', 'sand', { tint: 0xcdb48a });
  // Yan duvarlar: arkası (z 56–75) açık, oyuncu oradan öbür kurslara geçer
  W.block(-30, 0, 0.5, 1, 3, 111, 'concrete', 'concrete');
  W.block(30, 0, 0.5, 1, 3, 111, 'concrete', 'concrete');
  W.block(-24, 0, 44, 3, 2.5, 0.6, 'concrete', 'concrete');
  W.block(-24, 0, 38, 3, 2.5, 0.6, 'metal', 'metal');
  W.block(-24, 0, 32, 3, 2.5, 0.6, 'wood', 'wood');
  W.block(-24, 0, 26, 3, 1.2, 0.9, 'sandbag', 'sandbag');
  sandbags(W, 22, 48, 3, true);
  container(W, 22, 36, false, 'contRed');
  jersey(W, 22, 26);
  crate(W, 24, 18, 1.1);
  for (let i = 0; i < 6; i++) W.block(-22, 0, 12 - i * 0.5, 4, 0.25 * (i + 1), 0.5, 'concrete', 'concrete');
  W.block(-22, 0, 7.5, 4, 1.5, 3.5, 'concrete', 'concrete');
  // Mesafe tabelalarının yanında kâğıt hedefler (görünüm)
  for (const [z, x] of [[52, -18.5], [37, 18.5], [12, -18.5]]) decor(W, 'trBullseye', x, z, aim(V(x, z), V(0, 66)));
}

// ------------------------------------------------------------
// KARARGÂH (kuzey): doğuş, pano, çadırlar, yapılar
// ------------------------------------------------------------
function headquarters(W) {
  prop(W, 'trQuonset', -52, 96, 0, { box: [11.2, 5.9, 19.2], mat: 'metalDark', surface: 'metal', tint: 0x6a6e66 });
  for (const x of [-30, 30, 46]) prop(W, 'trTent', x, 98, 0, { box: [5.2, 2.6, 6], mat: 'tarpGreen', surface: 'wood' });
  prop(W, 'trTruck', 13, 97, -Q, { box: [2.6, 3.2, 6.6], mat: 'olive', surface: 'metal' });
  prop(W, 'trSpeaker', 0, 89, 0, { box: [1.5, 7, 1.5], mat: 'metalDark', surface: 'metal', fallback: () => W.block(0, 0, 89, 0.4, 7, 0.4, 'metalDark', 'metal', { collide: false }) });
  for (const x of [-22, 22]) prop(W, 'trLightTower', x, 73.5, 0, { box: [4.2, 2.2, 2.4], mat: 'craneYellow', surface: 'metal' });
  for (const x of [-143, 143]) prop(W, 'trWatchtower', x, 105, 0, { box: [4.4, 9, 4.4], mat: 'woodDark', surface: 'wood', fallback: () => W.block(x, 6, 105, 4.2, 2.6, 4.2, 'woodDark', 'wood', { collide: false }) });
  // Doğuşun arkasında masa + cephane kutuları; pano (çizimi training.js: haritanın krokisi)
  for (const x of [-6, 6]) {
    prop(W, 'trTable', x, 71, 0, { mat: 'metal', surface: 'metal' });
    for (const [dx, r] of [[-0.5, 0.1], [0.35, -0.2]]) decor(W, 'trAmmo', x + dx, 71, r, { y: 0.805 });
  }
  W.block(0, 0, 71.5, 4.4, 2.6, 0.3, 'woodDark', 'wood', { visible: false });
  for (const s of [-1, 1]) W.block(s * 2.1, 0, 71.5, 0.14, 2.7, 0.14, 'woodDark', 'wood', { collide: false });
  prop(W, 'trDrums', -44, 90, 0, { mat: 'rust', surface: 'metal' });
  prop(W, 'trDrums', 38, 106, Q, { mat: 'rust', surface: 'metal' });
  container(W, -66, 102, false, 'contGreen');
  container(W, -69, 93, false, 'contGrey');
  prop(W, 'trPipe', -62, 87, 0, { mat: 'concrete', surface: 'concrete' });
  prop(W, 'trPipe', -62, 85.8, 0, { mat: 'concrete', surface: 'concrete' });
}

// ------------------------------------------------------------
// TEMEL ATIŞ (batı): üç yuva, yelpazede 9 kalkan hedef (10/25/50/75 m)
// ------------------------------------------------------------
function basicRange(W) {
  const S = V(-66, 61.3);
  for (const x of [-72, -66, -60]) booth(W, x, 59.4);
  const slots = fan(S, [[10, -15], [10, 15], [25, -13], [25, 3], [25, 17], [50, -6], [50, 9], [75, -1], [75, 13]]);
  for (const s of slots) slotMound(W, s.pos, s.yaw);
  berm(W, -66, -22, 52, 4, 4);
  berm(W, -88, 14, 3, 2.5, 68);
  berm(W, -44, 14, 3, 2.5, 68);
  for (const x of [-80, -52]) decor(W, 'trBullseye', x, -19, 0 + Math.PI);
  decor(W, 'trPopper', -82, 47, aim(V(-82, 47), S));
  decor(W, 'trPopper', -50, 47, aim(V(-50, 47), S));
  decor(W, 'trFrame', -84, 30, aim(V(-84, 30), S));
  prop(W, 'trTable', -78, 64.5, 0, { mat: 'metal', surface: 'metal' });
  decor(W, 'trAmmo', -78.4, 64.5, 0.15, { y: 0.805 });
  decor(W, 'trAmmo', -77.6, 64.5, -0.1, { y: 0.805 });
  prop(W, 'trDrums', -53, 66, 0, { mat: 'rust', surface: 'metal' });
  strip(W, -66, 62.5, 28, 9, 'concrete', 0xb8b2a4, 0.006);
  return {
    shooter: S,
    slots,
    area: { minx: -75, maxx: -57, minz: 60.3, maxz: 74 },
  };
}

// ------------------------------------------------------------
// ENGEL PARKURU (en batı): A kolu güneye, dönüş, B kolu kuzeye. Kapılar sırayla
// ------------------------------------------------------------
function obstacleCourse(W) {
  // Çitli şeritler: A x −116..−108, dönüş z −42..−34, B x −140..−132
  fence(W, 'z', -34, 76, -116);
  fence(W, 'z', -42, 76, -108);
  fence(W, 'x', -140, -108, -42);
  fence(W, 'x', -132, -116, -34);
  fence(W, 'z', -42, 76, -140);
  fence(W, 'z', -34, 76, -132);
  strip(W, -112, 21, 8, 110, 'dirt', 0xa48a68);
  strip(W, -124, -38, 32, 8, 'dirt', 0xa48a68);
  strip(W, -136, 17, 8, 110, 'dirt', 0xa48a68);
  // Başlangıç ve bitiş çizgisi + kemer (kırmızı başlangıç, yeşil bitiş)
  for (const [x, mat] of [[-112, 'tarpRed'], [-136, 'tarpGreen']]) {
    W.block(x, 0.012, 72, 8, 0.01, 0.4, 'paint', 'concrete', { collide: false, tint: 0xf2efe6 });
    W.block(x, 2.7, 72, 8, 0.7, 0.06, mat, 'wood', { collide: false });
    for (const s of [-1, 1]) W.block(x + s * 4.05, 0, 72, 0.16, 3.4, 0.16, 'metal', 'metal', { collide: false });
  }
  // 1) Lastikler (slalom)
  for (const [x, z] of [[-110, 64], [-114, 58.5], [-110, 53], [-114, 47.5]]) prop(W, 'trTires', x, z, 0, { box: [1.1, 1.47, 1.1], mat: 'tire', surface: 'wood' });
  // 2) Alçak duvar: zıplayarak aşılır (0,7 m; adım yüksekliği 0,45)
  W.block(-112, 0, 42, 8, 0.7, 0.4, 'concrete', 'concrete', { tint: 0xd4ccbc });
  // 3) Tel örgü altı: tavan çarpıştırıcısı 0,72–1,22 m (ayakta ve çömelikken geçilmez, yatıp sürünülür)
  W.box(-112, 0.97, 30, 8, 0.5, 8, 'metalDark', 'metal', { visible: false });
  strip(W, -112, 30, 8, 9, 'dirt', 0x7a6248, 0.008);
  for (let k = 0; k <= 8; k++) {
    const z = 26 + k;
    W.block(-112, 0.8 + (k % 2) * 0.1, z, 8, 0.02, 0.02, 'metalDark', 'metal', { collide: false });
    for (const s of [-1, 1]) W.block(-112 + s * 3.85, 0, z, 0.08, 1.05, 0.08, 'woodDark', 'wood', { collide: false });
  }
  for (let i = 0; i < 6; i++) W.block(-115 + i * 1.2, 0.86, 30, 0.02, 0.02, 8, 'metalDark', 'metal', { collide: false });
  // 4) Platform: merdivenle 1,8 m'ye çık, güneyden atla
  W.block(-112, 0, 11.75, 8, 1.8, 4.5, 'woodDark', 'wood');
  stairs(W, -112, 14, 'n', 1.8, { width: 6 });
  // 5) Tank engelleri (kirpi) slalomu
  for (const [x, z] of [[-110, -2], [-114, -6.5], [-110, -11], [-114, -15.5]]) prop(W, 'trHedgehog', x, z, 0, { box: [1.2, 1.3, 1.2], mat: 'metalDark', surface: 'metal' });
  // 6) Dönüşte iki sıra beton boru: üstünden atlanır (0,64 m)
  for (const x of [-120, -128]) {
    for (const z of [-41, -39, -37, -35]) decor(W, 'trPipe', x, z, Q);
    W.block(x, 0, -38, 0.64, 0.64, 8, 'concrete', 'concrete', { visible: false });
  }
  // 7) B kolunda Jersey zikzağı (1,13 m: aşılamaz, dolanılır)
  for (const [x, z] of [[-138.1, -26], [-133.9, -18], [-138.1, -10]]) prop(W, 'trJersey', x, z, 0, { mat: 'concrete', surface: 'concrete', tint: 0xe0dcd0 });
  // 8) Alçak kiriş: tavan 1,25 m (ayakta geçilmez, çömelerek)
  W.box(-136, 1.4, 2, 8, 0.3, 6, 'tarpGreen', 'wood', { visible: false });
  W.block(-136, 1.42, 2, 8.2, 0.06, 6.2, 'tarpGreen', 'wood', { collide: false });
  for (const [dx, dz] of [[-4.05, -1], [4.05, -1], [-4.05, 5], [4.05, 5]]) W.block(-136 + dx, 0, 2 + dz, 0.14, 1.45, 0.14, 'woodDark', 'wood', { collide: false });
  W.block(-136, 1.25, -1, 8.1, 0.22, 0.22, 'woodDark', 'wood', { collide: false });
  // 9) İki alçak kum torbası duvarı (0,7 m)
  for (const z of [14, 22]) W.block(-136, 0, z, 8, 0.7, 0.8, 'sandbag', 'sandbag');
  // Çevrede süs: lastik yığınları, tel engeller
  for (const z of [60, 20, -20]) decor(W, 'trTires', -124, z, 0.3);
  for (const z of [48, 6]) decor(W, 'trWire', -124, z, Q * 0.2, { s: 0.9 });
  // Kapılar: şeridi enine kesen dikdörtgen (sırayla); minY: platformun üstü
  const band = (cx, cz, alongZ = true, extra = {}) => (alongZ ? { minx: cx - 4, maxx: cx + 4, minz: cz - 1.6, maxz: cz + 1.6, ...extra } : { minx: cx - 1.6, maxx: cx + 1.6, minz: cz - 4, maxz: cz + 4, ...extra });
  const gates = [
    { label: 'Lastikler', ...band(-112, 44.5) },
    { label: 'Alçak duvar', ...band(-112, 39.5) },
    { label: 'Tel örgü', hint: 'crawl', ...band(-112, 23.5) },
    { label: 'Platform', minY: 1.4, minx: -116, maxx: -108, minz: 9.5, maxz: 14 },
    { label: 'Kirpiler', ...band(-112, -19) },
    { label: 'Borular', ...band(-124, -38, false) },
    { label: 'Dönüş', ...band(-136, -31) },
    { label: 'Zikzak', ...band(-136, -5) },
    { label: 'Alçak kiriş', hint: 'crouchBeam', ...band(-136, 2, true, { minz: 0.5, maxz: 3.5 }) },
    { label: 'Kum torbaları', ...band(-136, 25.5) },
  ];
  return {
    start: { minx: -116, maxx: -108, line: 72 }, // A kolunda bu z'nin güneyine geçince süre başlar
    finish: { minx: -140, maxx: -132, line: 72 }, // B kolunda kuzeyine geçince biter
    gates,
    hints: { crawl: V(-112, 37), crouchBeam: V(-136, -3) },
    area: { minx: -143, maxx: -105, minz: -45, maxz: 81 },
  };
}

// ------------------------------------------------------------
// BASKIN EVİ (doğu): üstü açık kontrplak ev, dört oda, 8 düşman + 4 sivil siluet
// ------------------------------------------------------------
function killHouse(W) {
  const H = 2.6;
  const T = 0.25;
  const m = 'wood';
  wall(W, 'x', 52, 78, 54, H, T, m, 'wood', [{ at: -9, width: 1.7, type: 'door' }]);
  wall(W, 'x', 52, 78, 32, H, T, m, 'wood', [{ at: 9, width: 1.7, type: 'door' }]);
  wall(W, 'z', 32, 54, 52, H, T, m, 'wood');
  wall(W, 'z', 32, 54, 78, H, T, m, 'wood');
  wall(W, 'x', 52, 78, 44, H, T, m, 'wood', [{ at: -5, width: 1.5, type: 'door' }, { at: 7, width: 1.5, type: 'door' }]);
  wall(W, 'z', 44, 54, 65, H, T, m, 'wood', [{ at: 0, width: 1.5, type: 'door' }]);
  wall(W, 'z', 32, 44, 62, H, T, m, 'wood', [{ at: 0, width: 1.5, type: 'door' }]);
  strip(W, 65, 43, 26, 22, 'concreteDark', 0x8e887c, 0.006);
  // Siper: B'de masa, C'de sandık, D'de variller
  prop(W, 'trTable', 71, 48.5, 0, { mat: 'metal', surface: 'metal' });
  crate(W, 57, 38, 1.0);
  prop(W, 'trDrums', 68, 38, 0, { mat: 'rust', surface: 'metal' });
  const t = (x, z, fx, fz, civilian = false) => ({ pos: V(x, z), yaw: aim(V(x, z), V(fx, fz)), civilian });
  const targets = [
    t(63.5, 46, 56, 54), t(53.4, 45.6, 56, 54, true), t(63.6, 52.6, 56, 54),
    t(76.6, 52.6, 65, 49), t(76.6, 45.4, 65, 49), t(71, 52.8, 65, 49, true),
    t(53.4, 33.4, 60, 44), t(60.6, 33.6, 60, 44, true), t(53.4, 42.6, 60, 44),
    t(69, 33.4, 72, 44), t(76.6, 42.6, 62, 38), t(64.4, 42.6, 72, 44, true),
  ];
  // Girişin dışında, ısınma için çift siluet çerçevesi
  decor(W, 'trFrame', 47, 58, aim(V(47, 58), V(56, 62)));
  return {
    targets,
    entry: { minx: 54.6, maxx: 57.4, line: 53.8 }, // kapıdan içeri (z bunun altına) girince süre başlar
    exit: { minx: 72, maxx: 76, line: 31.6 }, // çıkış kapısından dışarı
    area: { minx: 49, maxx: 81, minz: 27, maxz: 62 },
  };
}

// ------------------------------------------------------------
// TEPKİ ATIŞI (doğu): tabancayla 12–35 m'de bir an kalkan hedefler, aynı anda iki
// ------------------------------------------------------------
function reactionRange(W) {
  const S = V(121, 67);
  const slots = fan(S, [[14, -40], [22, -28], [12, -18], [30, -8], [18, 0], [26, 9], [13, 19], [22, 29], [16, 40]]);
  for (const s of slots) slotMound(W, s.pos, s.yaw);
  berm(W, 121, 30, 44, 3.5, 3);
  berm(W, 100.5, 44, 3, 2.5, 28);
  berm(W, 141.5, 44, 3, 2.5, 28);
  strip(W, 121, 67, 12, 9, 'concrete', 0xb8b2a4, 0.006);
  W.block(121, 0.012, 62.8, 10, 0.01, 0.25, 'paint', 'concrete', { collide: false, tint: 0xf2efe6 });
  for (const x of [116.6, 125.4]) prop(W, 'trBarricade', x, 63.6, 0, { mat: 'wood', surface: 'wood', tint: 0xe08050 });
  prop(W, 'trLightTower', 134, 70, 0, { box: [4.2, 2.2, 2.4], mat: 'craneYellow', surface: 'metal' });
  prop(W, 'trTable', 110, 69, 0, { mat: 'metal', surface: 'metal' });
  decor(W, 'trAmmo', 110, 69, 0.2, { y: 0.805 });
  return {
    shooter: S,
    slots,
    area: { minx: 115, maxx: 127, minz: 62.6, maxz: 76 },
  };
}

// ------------------------------------------------------------
// EL BOMBASI ÇUKURU (güneydoğu): kum torbası atış hattı, 14/21/26 m'de üç sığınak (içinde manken)
// ------------------------------------------------------------
function grenadePit(W) {
  for (const x of [58.1, 62.7, 67.3, 71.9]) prop(W, 'trSandbags', x, 6, 0, { mat: 'sandbag', surface: 'sandbag' });
  const bunkers = [V(59, -3), V(73, -9), V(63, -16)];
  const SB = PROP_ASSETS.trSandbags.size;
  for (const b of bunkers) {
    // Arka ve iki yan duvar; ön (atıcıya bakan) açık
    prop(W, 'trSandbags', b.x, b.z - 2.3, 0, { mat: 'sandbag', surface: 'sandbag' });
    for (const s of [-1, 1]) prop(W, 'trSandbags', b.x + s * (SB[0] / 2 + 0.3), b.z, Q, { mat: 'sandbag', surface: 'sandbag' });
    strip(W, b.x, b.z, 5, 4.8, 'dirt', 0x8a7056, 0.008);
  }
  berm(W, 65, -27, 44, 3, 3);
  berm(W, 44.5, -11, 3, 2.5, 30);
  berm(W, 85.5, -11, 3, 2.5, 30);
  strip(W, 65, 13, 22, 13, 'concrete', 0xb8b2a4, 0.006);
  prop(W, 'trTable', 76, 14, Q, { mat: 'metal', surface: 'metal' });
  return {
    bunkers,
    thrower: V(65, 12),
    area: { minx: 54, maxx: 77.5, minz: 6.6, maxz: 22 },
  };
}

// ------------------------------------------------------------
// KESKİN NİŞANCI (güneybatı): 3 m beton kule, doğuya çelik hedefler 100/150/200/250/285 m
// ------------------------------------------------------------
function sniperRange(W) {
  const P = V(-140, -79);
  W.block(P.x, 0, P.z, 5, 3, 5, 'concrete', 'concrete', { tint: 0xc8c2b4 });
  stairs(W, P.x, P.z + 2.5, 'n', 3, { width: 2 });
  // Korkuluk: batı, güney ve kuzey kenar (merdiven ağzı açık); doğu (hedef yönü) açık, yatarak da atılır
  const rail = (cx, cz, w, d) => {
    W.block(cx, 3, cz, w, 1.0, d, 'metal', 'metal', { visible: false });
    W.block(cx, 3.95, cz, w, 0.06, d, 'metal', 'metal', { collide: false });
  };
  rail(P.x - 2.45, P.z, 0.1, 5);
  rail(P.x, P.z - 2.45, 5, 0.1);
  rail(P.x - 1.85, P.z + 2.45, 1.3, 0.1);
  rail(P.x + 1.85, P.z + 2.45, 1.3, 0.1);
  for (const [dx, dz] of [[-2.45, -2.45], [-2.45, 2.45], [2.45, -2.45], [2.45, 2.45], [-1.2, 2.45], [1.2, 2.45], [-2.45, 0]]) W.block(P.x + dx, 3, P.z + dz, 0.07, 1.0, 0.07, 'metal', 'metal', { collide: false });
  decor(W, 'trSandbags', P.x + 3.6, P.z - 1.5, Q, { s: 0.8 });
  // Hedefler: atıcıya dönük; arkalarında toprak set
  const defs = [['trGong', -40, -74], ['trSteelSil', 10, -86], ['trPlates', 60, -72], ['trGong', 110, -88], ['trSteelSil', 145, -80]];
  const steel = defs.map(([id, x, z]) => {
    const pos = V(x, z);
    const yaw = aim(pos, P);
    W.addProp?.(id, x, 0, z, yaw) || W.block(x, 0, z, 1.2, 2.6, 0.2, 'metalDark', 'metal', { collide: false, rotY: yaw });
    const bx = x - Math.sin(yaw + Math.PI) * 3;
    const bz = z - Math.cos(yaw + Math.PI) * 3;
    berm(W, bx, bz, 3, 2.2, 6);
    return { id, pos, yaw, dist: Math.round(Math.hypot(x - P.x, z - P.z)) };
  });
  strip(W, -136, -70, 12, 6, 'concrete', 0xb8b2a4, 0.006);
  return {
    tower: P,
    top: 3,
    steel,
    area: { minx: P.x - 2.5, maxx: P.x + 2.5, minz: P.z - 2.5, maxz: P.z + 2.5, minY: 2.4 },
  };
}

export function buildTraining(W) {
  W.bounds = { minx: -150, maxx: 150, minz: -105, maxz: 112 };
  ground(W, 800);
  horizon(W, { r0: 300, r1: 110, h0: 18, h1: 34, n: 54, inner: [180, 155] });
  // Sınır çiti (harita sınırı oyuncuyu zaten tutar: çarpıştırıcı yok)
  fence(W, 'x', -150, 150, 112.3, false);
  fence(W, 'x', -150, 150, -105.3, false);
  fence(W, 'z', -105, 112, -150.3, false);
  fence(W, 'z', -105, 112, 150.3, false);
  // Yollar
  strip(W, 0, 80, 296, 6);
  strip(W, -99, 3.5, 5, 147);
  strip(W, -118, -70, 38, 5);
  strip(W, 88, 44.5, 5, 65);
  strip(W, 77, 17, 22, 4);
  for (const [x, z0] of [[-66, 66], [56, 56], [121, 71]]) strip(W, x, (z0 + 77) / 2, 4, 77 - z0);
  for (const [x, z] of [[-95, 78], [-103, 78], [84, 76], [92, 76]]) decor(W, 'trBarricade', x, z, 0);
  centralLane(W);
  headquarters(W);
  const basic = basicRange(W);
  const obstacle = obstacleCourse(W);
  const house = killHouse(W);
  const reaction = reactionRange(W);
  const grenade = grenadePit(W);
  const sniper = sniperRange(W);
  // Kurs panoları: yol tarafından (+Z) okunur; El Bombası doğudaki yoldan (+X); Keskin Nişancı kulenin üstünde
  const station = (x, z, yaw, y = 0) => {
    const q = Math.round(yaw / Q) & 1;
    W.block(x, y, z, q ? 0.3 : 1.3, 2.2, q ? 1.3 : 0.3, 'woodDark', 'wood', { visible: false });
    return { pos: V(x, z, y), yaw };
  };
  const stations = {
    basic: station(-66, 68, Math.PI),
    obstacle: station(-120, 78.5, Math.PI),
    house: station(59.5, 58, Math.PI),
    reaction: station(117.5, 73, Math.PI),
    grenade: station(70, 17.5, -Q),
    sniper: station(-141.4, -80.9, Math.PI, 3),
  };
  return {
    playerStart: { pos: V(0, 66), yaw: 0 },
    checkpoints: [{ pos: V(0, 66), yaw: 0 }],
    barrels: [V(-6, 24), V(6, 24), V(6.7, 24.6)],
    ammoCrates: [V(4, 64.5)],
    dummies: [
      { pos: V(-8, 52), yaw: Math.PI }, { pos: V(0, 52), yaw: Math.PI }, { pos: V(8, 52), yaw: Math.PI },
      { pos: V(-8, 37), yaw: Math.PI }, { pos: V(8, 37), yaw: Math.PI },
      { pos: V(-6, 12), yaw: Math.PI }, { pos: V(6, 12), yaw: Math.PI },
      { pos: V(0, -38), yaw: Math.PI },
      { pos: V(-10, 44), yaw: Math.PI, patrol: [V(-10, 44), V(10, 44)] },
      { pos: V(10, 20), yaw: Math.PI, patrol: [V(10, 20), V(-10, 20)] },
    ],
    // Çimen yollardan, atış alanlarından ve şeritlerden kaçınır
    grassAvoid: [
      [-150, 76, 150, 84], [-102, -72, -96, 78], [-137, -73, -96, -67], [85, 12, 91, 78],
      [-31, -56, 31, 76], [-82, 55, -50, 70], [-117, -43, -107, 77], [-141, -43, -131, 77], [-141, -43, -107, -33],
      [50, 30, 80, 60], [113, 61, 129, 75], [52, 4, 78, 22], [-143, -82, -130, -68],
    ],
    training: { board: { pos: V(0, 71.5), yaw: 0 }, stations, basic, obstacle, house, reaction, grenade, sniper },
  };
}
