// Nişangâhın üstünde düşman adı (CoD'daki gibi): nişangâh bir düşman askerinin üstündeyken ve arada duvar yokken
// adı kırmızı yazılır, nişan kayınca kısa süre kalır. Işın her karede değil AIM_TAG.interval'de bir atılır.
import * as THREE from 'three';
import { AIM_TAG } from './config.js';

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _hit = {};

export class AimNameTag {
  constructor(game, el = document.getElementById('aimName')) {
    this.game = game;
    this.el = el;
    this.t = 0;
    this.hold = 0;
    this.shown = '';
  }

  show(name) {
    if (name === this.shown) return;
    this.shown = name;
    this.el.textContent = name;
    this.el.hidden = !name;
  }

  update(dt) {
    const g = this.game;
    if (g.net || g.state !== 'playing' || !g.player.alive || g.player.down || g.vehicles?.driving) {
      this.show('');
      return;
    }
    this.hold -= dt;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = AIM_TAG.interval;
    g.camera.getWorldPosition(_o);
    g.camera.getWorldDirection(_d);
    const h = g.enemies.raycast(_o, _d, AIM_TAG.maxDist);
    const e = h?.enemy;
    // Duvar arkasındaki askerin adı yazılmaz (ışın askerin kemiklerine çarpsa da)
    const blocked = e && g.world.raycast(_o, _d, h.dist, _hit);
    if (e?.name && !blocked) {
      this.hold = AIM_TAG.holdSec;
      this.show(e.name.toLocaleUpperCase('en-US'));
    } else if (this.hold <= 0) this.show('');
  }
}
