// Düşman askerlerinin oyun adları (data/enemyNames.json): her görevde havuz karıştırılır, her askere ayrı ad.
// Ad öldürme yazısında, nişangâhın üstünde (aimTag.js) ve düşman telsizinde görünür. Rastgelelik oyunu
// etkilemez (yalnız görünüm): görev başında tohum değişir, aynı görevde sıra sabittir.
import DATA from './data/enemyNames.json' with { type: 'json' };

export const ENEMY_NAMES = DATA.names;

export class EnemyNamer {
  constructor(names = ENEMY_NAMES) {
    this.names = names;
    this.reset(1);
  }

  // Havuzu tohumla karıştır (Fisher–Yates, küçük doğrusal eşlikli üreteç)
  reset(seed = 1) {
    this.order = this.names.slice();
    let s = (seed >>> 0) || 1;
    for (let i = this.order.length - 1; i > 0; i--) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const j = s % (i + 1);
      [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
    }
    this.i = 0;
  }

  // Sıradaki ad; havuz bitince ikinci tur sayıyla (Frost-2) — aynı görevde iki asker aynı adı taşımaz
  next() {
    const n = this.order.length;
    const k = this.i++;
    const round = Math.floor(k / n);
    const name = this.order[k % n];
    return round ? `${name}-${round + 1}` : name;
  }
}
