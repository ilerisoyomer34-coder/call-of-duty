// Üstünde oynanan gemi güvertesi (deniz muharebesi haritaları fleet.js, flagship.js için ortak).
// Oyun ızgarası zemini y = 0 sayar (gezinme ağı, yapay zekâ), bu yüzden uçuş güvertesi y = 0'dadır: gemi modeli
// güverte yüksekliği kadar aşağıda, deniz suyun yüksekliğinde. Güverte kutuları modelden çıkarıldı
// (tools/make-deck.mjs → <id>Deck.json): ada, silahlar, park etmiş uçaklar kutu; kenarlar bel hizasında küpeşte (atlanırsa denize düşülür).

import { NAVAL } from '../config.js';

// Dikdörtgenden dikdörtgen çıkar (oyulan iç mekân ve kapı geçitleri): kalan en çok dört parça
export function subtract(r, c) {
  if (c.x1 <= r.x0 || c.x0 >= r.x1 || c.z1 <= r.z0 || c.z0 >= r.z1) return [r];
  const out = [];
  if (c.z0 > r.z0) out.push({ ...r, z1: c.z0 });
  if (c.z1 < r.z1) out.push({ ...r, z0: c.z1 });
  const zz0 = Math.max(r.z0, c.z0);
  const zz1 = Math.min(r.z1, c.z1);
  if (c.x0 > r.x0) out.push({ ...r, x1: c.x0, z0: zz0, z1: zz1 });
  if (c.x1 < r.x1) out.push({ ...r, x0: c.x1, z0: zz0, z1: zz1 });
  return out;
}

// Deniz, gemi modeli ve güverte kutuları. carve: oyulacak dikdörtgenler (iç mekân); döner: su yüksekliği
export function buildDeck(W, deck, model, draft, carve = []) {
  const [wx0, wz0, wx1, wz1] = deck.walkBounds;
  const water = draft - deck.deckY;
  W.bounds = { minx: wx0 - 12, maxx: wx1 + 12, minz: wz0 - 12, maxz: wz1 + 12 };
  W.floorSurface = 'concrete';
  // y = 0 zemini yalnız güvertede: dışarısı deniz, küpeşteyi atlayan düşer (mission → denize düşme)
  W.setFloor(deck.floor);
  W.waterLevel = water;
  W.block(0, water - 0.02, 0, 5000, 0.02, 5000, 'water', 'sand', { collide: false, skipBottom: true });
  // Oynanan gemi: hazır model (yalnız görünüm; gölge düşürür ki ada güverteye gölge salsın, finalde batar)
  W.addBackdrop?.(model, 0, water, 0, 0, { shadow: true, shadowAbove: NAVAL.deckShadowAbove, key: 'deck' });
  for (const [x, z, w, d, h, wall] of deck.boxes) {
    let parts = [{ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }];
    if (!wall) for (const c of carve) parts = parts.flatMap((p) => subtract(p, c));
    for (const p of parts) W.block((p.x0 + p.x1) / 2, 0, (p.z0 + p.z1) / 2, p.x1 - p.x0, h, p.z1 - p.z0, 'metalDark', 'metal', { visible: false });
  }
  return water;
}
