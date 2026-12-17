// Mermi delmesi (CS2 tarzı duvardan vuruş): bir çarpıştırıcıya giren mermi kalınlığı (AABB'nin ışın boyunca
// giriş–çıkış uzaklığı) yüzeyin dayanabileceğinden inceyse çıkar, hasarı düşer. Tek oyunculu (src/weapons.js) ve
// sunucu (server/game/sim.js) aynı kuralı kullanır. Saf: DOM, THREE, saat, rastgelelik yok.
import { PENETRATION as P } from '../../src/config.js';
import WEAPON_META from '../../src/data/weapons.json' with { type: 'json' };

// Silahın delme gücü: zırh delmesiyle aynı değer (data/weapons.json → armorPen; yoksa 0,3)
export function weaponPower(id) {
  return WEAPON_META[id]?.armorPen ?? 0.3;
}

// AABB'nin ışın boyunca çıkış uzaklığı (slab testi); ışın kutunun içinden başlıyorsa da çalışır
export function exitDistance(c, o, d) {
  let tmax = Infinity;
  for (const [mn, mx, oo, dd] of [[c.min.x, c.max.x, o.x, d.x], [c.min.y, c.max.y, o.y, d.y], [c.min.z, c.max.z, o.z, d.z]]) {
    if (Math.abs(dd) < 1e-9) continue;
    const t1 = (mn - oo) / dd;
    const t2 = (mx - oo) / dd;
    tmax = Math.min(tmax, Math.max(t1, t2));
  }
  return tmax;
}

// Kalınlık ve silah gücüyle hasar çarpanı (0 → durdu). power: silahın zırh delmesi (0–1)
export function penetrationMult(surface, thickness, power) {
  const max = P.surfaces[surface];
  if (!max || thickness <= 0) return 0;
  const reach = max * (P.powerBase + P.powerScale * Math.max(0, Math.min(1, power)));
  const m = (1 - thickness / reach) * P.exitLoss;
  return m >= P.minMult ? m : 0;
}

// Dünyada delerek ilerleyen ışın: her katmanda { dist (giriş), exit, surface, normal } ve son çarpan.
// raycast: (o, d, max, out) → { dist, point, normal, surface, collider } | null (CollisionWorld.raycast)
// Dönüş: { dist: ışının durduğu uzaklık (range ya da duran katmanın girişi), mult: oraya kadar kalan hasar çarpanı,
//          layers: [{ dist, exit, surface, collider, normal }], stop: duran katmanın isabeti ya da null }
// multAt(r, dist): dist'teki hedefe kadar geçilen katmanların çarpanı
export function traceThrough(world, o, d, range, power, out = { dist: 0, mult: 1, layers: [], stop: null }, hitBuf = {}) {
  out.layers.length = 0;
  out.mult = 1;
  out.power = power;
  out.stop = null;
  let start = 0;
  const p = { x: o.x, y: o.y, z: o.z };
  for (let layer = 0; layer <= P.maxLayers; layer++) {
    p.x = o.x + d.x * start;
    p.y = o.y + d.y * start;
    p.z = o.z + d.z * start;
    const h = world.raycast(p, d, range - start, hitBuf);
    if (!h) {
      out.dist = range;
      return out;
    }
    const enter = start + h.dist;
    const c = h.collider;
    const m = layer < P.maxLayers && c?.min ? penetrationMult(h.surface, exitDistance(c, o, d) - enter, power) : 0;
    if (!m) {
      out.dist = enter;
      out.stop = { dist: enter, surface: h.surface, normal: { x: h.normal.x, y: h.normal.y, z: h.normal.z }, collider: c };
      return out;
    }
    const exit = exitDistance(c, o, d);
    out.layers.push({ dist: enter, exit, surface: h.surface, collider: c, normal: { x: h.normal.x, y: h.normal.y, z: h.normal.z } });
    out.mult *= m;
    start = exit + 0.01;
    if (start >= range) {
      out.dist = range;
      return out;
    }
  }
  out.dist = range;
  return out;
}

export function multAt(r, dist) {
  let m = 1;
  for (const L of r.layers) {
    if (L.exit >= dist) break;
    m *= penetrationMult(L.surface, L.exit - L.dist, r.power ?? 1);
  }
  return m;
}
