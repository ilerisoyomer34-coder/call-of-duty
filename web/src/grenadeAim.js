// CODM tarzı bomba nişanı (kullanıcı isteği "bomba atarken Call of Duty Mobile'daki gibi yap"): pimi çekilen
// bombanın yörünge yayı ve düşeceği yer, fitil halkası, İPTAL / AT / GERİ AT düğmeleri ve ipuçları.
// Kurallar weapons.js'te (updateCooking, throwBackTarget); bu dosya yalnız gösterir. Yay atışın kendi başlangıcı ve
// hızıyla (weapons.throwStart) grenades.js'in fiziğiyle aynı adımlarla benzetilir: çizilen yol atılan yoldur.
import * as THREE from 'three';
import { GRENADE, GRENADE_THROW } from './config.js';
import { keyName, BINDINGS } from './input.js';

const A = GRENADE_THROW.arc;
const GRAVITY = 15; // grenades.js → update ile aynı
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _hit = {};
const UP = new THREE.Vector3(0, 1, 0);

// Yuvarlak nokta dokusu (bir kez)
function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(16, 16, 0, 16, 16, 15);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.95)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.beginPath();
  x.arc(16, 16, 15, 0, Math.PI * 2);
  x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class GrenadeAim {
  constructor(game) {
    this.game = game;
    this.points = null;
    this.marker = null;
    this.blast = null;
    this.el = null;
    this.state = ''; // body sınıflarının son hali (her kare DOM'a dokunmamak için)
    this.lastSec = '';
    this.backKey = '';
  }

  // Sahne her görevde yeniden kurulur: nesneler yeni sahneye taşınır. Nokta bulutu görünür kalır, boşken çizim
  // sayısı 0: gölgelendiricisi görev başındaki ön derlemeye girer (ilk pişirmede takılma olmasın)
  ensure() {
    const scene = this.game.scene;
    if (!this.points) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(A.points * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setDrawRange(0, 0);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); // kırpılmasın (yay her kare değişir)
      this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: A.dotPx, sizeAttenuation: false, map: dotTexture(), color: A.color, transparent: true, depthWrite: false, opacity: 0.9 }));
      this.points.frustumCulled = false;
      this.points.renderOrder = 5;
      const ringGeo = new THREE.RingGeometry(A.markerR * 0.62, A.markerR, 36);
      ringGeo.rotateX(-Math.PI / 2);
      this.marker = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: A.color, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      this.marker.renderOrder = 5;
      const blastGeo = new THREE.RingGeometry(GRENADE.radius - 0.12, GRENADE.radius, 72);
      blastGeo.rotateX(-Math.PI / 2);
      this.blast = new THREE.Mesh(blastGeo, new THREE.MeshBasicMaterial({ color: A.color, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      this.blast.renderOrder = 5;
      this.marker.visible = this.blast.visible = false;
    }
    if (this.points.parent !== scene) scene.add(this.points, this.marker, this.blast);
    if (!this.el) {
      const $ = (id) => document.getElementById(id);
      this.el = { hud: $('cookHud'), sec: $('cookSec'), arc: $('cookArc'), cancelKey: $('cookCancelKey'), back: $('throwBackHint'), backKey: $('throwBackKey') };
    }
  }

  hide() {
    if (this.points) this.points.geometry.setDrawRange(0, 0);
    if (this.marker) this.marker.visible = this.blast.visible = false;
    this.setState('');
  }

  // body sınıfları: cooking (İPTAL düğmesi, fitil halkası), nadeReady (ATEŞ yerine AT), throwBack (GERİ AT)
  setState(st) {
    if (st === this.state) return;
    const b = document.body.classList;
    b.toggle('cooking', st.includes('c'));
    b.toggle('nadeReady', st.includes('r'));
    b.toggle('throwBack', st.includes('b'));
    if (this.el) {
      this.el.hud.hidden = !st.includes('c');
      this.el.back.hidden = !st.includes('b');
    }
    this.state = st;
  }

  update() {
    const g = this.game;
    this.ensure();
    const W = g.weapons;
    const P = g.player;
    if (g.state !== 'playing' || !P.alive || P.down || P.vehicle) {
      this.hide();
      return;
    }
    const cooking = W.state === 'cooking';
    const back = !cooking && W.throwBackTarget();
    this.setState((cooking ? 'c' : '') + (cooking && W.nadeLatched ? 'r' : '') + (back ? 'b' : ''));
    if (back) {
      const k = keyName(BINDINGS.grenade[0] || 'KeyG');
      if (k !== this.backKey) this.el.backKey.textContent = this.backKey = k;
    }
    if (!cooking) {
      this.points.geometry.setDrawRange(0, 0);
      this.marker.visible = this.blast.visible = false;
      return;
    }
    // Fitil halkası: kalan süre (pişmeyen sis/çevrim içi bombada yalnız İPTAL ipucu)
    const left = W.fuseLeft();
    const timed = Number.isFinite(left);
    const total = W.heldNade ? Math.max(W.heldNade.fuse, 0.01) : GRENADE.fuse;
    const sec = timed ? Math.max(0, left).toFixed(1) : '';
    if (sec !== this.lastSec) {
      this.el.sec.textContent = sec;
      this.el.arc.style.strokeDashoffset = timed ? String(100 - (100 * Math.max(0, left)) / total) : '0';
      this.el.hud.classList.toggle('hot', timed && left < 1);
      this.lastSec = sec;
      this.el.cancelKey.textContent = keyName(BINDINGS.throwCancel[0] || 'Mouse2');
    }
    this.trace(W, timed ? left : Infinity);
  }

  // Yörüngeyi benzet: ilk çarpışmaya ya da fitilin bitişine kadar (CODM ve benzerleri de ilk çarpışmada keser)
  trace(W, fuse) {
    const g = this.game;
    const world = g.world;
    W.throwStart(_p, _v);
    const pos = this.points.geometry.attributes.position;
    const arr = pos.array;
    let n = 0;
    let t = 0;
    let landed = false;
    const maxT = Math.min(A.maxTime, fuse);
    while (t < maxT && n < A.points) {
      _v.y -= GRAVITY * A.step;
      const step = _v.length() * A.step;
      _d.copy(_v).normalize();
      const h = world.raycast(_p, _d, step + 0.06, _hit);
      if (h) {
        _p.copy(h.point);
        _n.copy(h.normal);
        landed = true;
        break;
      }
      _p.addScaledVector(_v, A.step);
      if (_p.y < 0.05) {
        _p.y = 0.05;
        _n.copy(UP);
        landed = true;
        break;
      }
      t += A.step;
      if (t >= A.skip) {
        arr[n * 3] = _p.x;
        arr[n * 3 + 1] = _p.y;
        arr[n * 3 + 2] = _p.z;
        n++;
      }
    }
    pos.needsUpdate = true;
    this.points.geometry.setDrawRange(0, n);
    // Düşeceği yer (ya da havada patlayacağı yer): oyuncu patlama alanındaysa kırmızı
    const danger = _p.distanceTo(g.player.pos) < GRENADE.radius * A.dangerFrac && W.throwKind === 'frag';
    const col = danger ? A.danger : A.color;
    this.points.material.color.setHex(col);
    this.marker.material.color.setHex(col);
    this.blast.material.color.setHex(col);
    if (!landed) _n.copy(UP);
    this.marker.position.copy(_p).addScaledVector(_n, 0.03);
    this.marker.quaternion.setFromUnitVectors(UP, _n);
    this.marker.visible = true;
    // Patlama yarıçapı yalnız el bombasında ve yerdeyse (duvarda yatay halka anlamsız)
    this.blast.visible = W.throwKind === 'frag' && _n.y > 0.7;
    if (this.blast.visible) this.blast.position.copy(this.marker.position);
  }
}
