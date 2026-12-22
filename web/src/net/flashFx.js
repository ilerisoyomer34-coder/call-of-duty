// Flaş bombasıyla körlük (sunucu sim.flash → NEV.FLASHED, yalnız kör olana; shared/sim/grenade.js → flashAmount):
// ekran bir süre bembeyaz, sonra açılır; kulak çınlar ve sesler boğuklaşır. Botları sunucu kör eder.
// Ayarlar config.js → FLASH_VIEW.
import { EV } from '../events.js';
import { FLASH_VIEW } from '../config.js';

const $ = (id) => document.getElementById(id);

export class FlashFx {
  constructor(game) {
    this.game = game;
    this.t = 0; // geçen süre
    this.dur = 0; // toplam süre (0: kör değil)
    this.peak = 0;
    game.events.on(EV.NET_FLASHED, (e) => this.hit(e.sec, e.strength));
  }

  get active() {
    return this.dur > 0;
  }

  hit(sec, strength) {
    // Üst üste gelen flaş daha uzun / güçlüyse onu alır
    const left = this.dur - this.t;
    if (sec < left && strength <= this.peak) return;
    this.t = 0;
    this.dur = sec;
    this.peak = Math.min(1, strength);
    const a = this.game.audio;
    a.earRing?.(sec, this.peak);
    a.setMuffle?.(this.peak * FLASH_VIEW.muffle);
    this.apply(this.level());
  }

  // Beyazlık: sürenin ilk holdFrac'ında tam (güçle), sonra eğriyle söner
  level() {
    if (this.dur <= 0) return 0;
    const k = this.t / this.dur;
    const F = FLASH_VIEW;
    if (k < F.holdFrac) return this.peak;
    return this.peak * Math.pow(Math.max(0, 1 - (k - F.holdFrac) / (1 - F.holdFrac)), F.fadePow);
  }

  update(dt) {
    if (this.dur <= 0) return;
    this.t += dt;
    if (this.t >= this.dur) return this.clear();
    const v = this.level();
    this.apply(v);
    this.game.audio.setMuffle?.(v * FLASH_VIEW.muffle);
  }

  apply(v) {
    const e = $('mhFlash');
    if (!e) return;
    e.hidden = v <= 0.01;
    e.style.opacity = v.toFixed(3);
  }

  clear() {
    this.dur = this.t = this.peak = 0;
    this.apply(0);
    this.game.audio.setMuffle?.(0);
  }
}
