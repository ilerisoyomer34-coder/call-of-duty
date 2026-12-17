// Eğitim Merkezi'nin oyun tarafı (kullanıcı isteği "yeni poligon … eğitici, oyuna hazırlık ve profesyonelleştiren";
// doğu kanadı "her silahı özenle kullanmayı öğreten, mermilerden kaçtığımız yerler, tank, helikopter, zırhlı araç"):
// kurs panoları (etkileşim tuşuyla başlar), kalkan/kayan siluetler, baskın evi hedefleri, el bombası sığınakları,
// devrilen çelikler, halka levhalar, bıçak mankenleri, zırhlı enkazlar, çelik hedefler, canlı ateş makinelileri,
// eğitim tankı ve helikopteri, eğitmen telsizi, süre/puan göstergesi, madalya ve rekor (save.data.training).
// Saf kurallar trainingRules.js'te; yerler maps/training.js'te. Hedefler çarpışma dünyasında değil: mermi
// weapons.trace (tank makinelisi, kapı makinelisi de) → raycast ile buraya sorar; roket/top patlaması onExplosion'a,
// bıçak meleeHit'e gelir.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TRAINING as T, HELI } from './config.js';
import { cloneStaticProp } from './staticProps.js';
import { buildHelicopter } from './models.js';
import { HeliFlight } from './heliFlight.js';
import { BINDINGS, keyName } from './input.js';
import { angleDiff, dirToYaw, clamp, rand, lerp } from './util.js';
import {
  COURSES, TRAINING_DATA, courseById, popupScore, houseTime, grenadeScore, steelScore, popupSequence, recordResult,
  trainingSummary, formatValue, fillLine, MEDAL_NAMES, lowerIsBetter, normalizeTraining, MEDALS, medalRank, setOf,
  platesTime, ringScore, ringOf, hardScore, fireTime, convoyScore,
} from './trainingRules.js';

const LINES = TRAINING_DATA.lines;
const WHO = 'EĞİTMEN';
// Kâğıt siluetin boyu (Sketchfab "firing target", prepare-prop.mjs çıktısı)
const SIL_H = 1.365;
// Çelik hedeflerin vuruş yüzeyleri modelin kendi çerçevesinde (ön -Z): bağlı bileşenlerden ölçüldü
const STEEL_SHAPES = {
  trGong: [{ disc: true, x: 0, y: 2.06, z: -0.4, r: 0.46 }],
  trSteelSil: [{ x: 0, y: 1.95, z: -0.36, hw: 0.51, hh: 0.82 }],
  trPlates: [-1.805, -0.885, 0.025, 0.945, 1.855].map((x) => ({ disc: true, x, y: 2.23, z: 0, r: 0.3 })),
};
// Model inmezse devrilen hedeflerin yedek kutusu (en, boy, derinlik; prepare-prop.mjs boylarına yakın)
const KNOCK_BOX = { trPopper: [0.34, 1.2, 0.3], trDummy: [0.6, 1.8, 0.5] };
const MEDAL_COLORS = { gold: '#e8c46a', silver: '#cfd6dc', bronze: '#c98a52' };
const COURSE_ICONS = { popup: '◎', run: '➜', house: '⌂', grenade: '✸', steel: '⊕', plates: '◉', rings: '⊙', melee: '†', hard: '✦', fire: '⚠', tank: '▣', convoy: '▣', heli: '✈' };
const KIND_TEXT = {
  popup: 'Kalkan hedef', run: 'Süreli parkur', house: 'Oda temizleme', grenade: 'Bomba atışı', steel: 'Uzak mesafe', plates: 'Çelik düşürme',
  rings: 'Halka levha', melee: 'Yakın dövüş', hard: 'Zırhlı hedef', fire: 'Canlı ateş', tank: 'Araç sürüşü', convoy: 'Taret atışı', heli: 'Uçuş',
};
const STANCE_NAMES = { stand: 'AYAKTA', crouch: 'ÇÖMELİK', prone: 'YÜZÜSTÜ' };
// Araç sahasının siluet takımını (field) kullanan kurslar
const FIELD_TYPES = new Set(['tank', 'convoy']);

const _ray = new THREE.Raycaster();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _n = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Vector3();
const _proj = {};
const _whHit = {};
const _mv = { x: 0, y: 0 };
const _marks = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _markList = [];

// Sivil siluet: aynı kâğıt, ışımalı beyaz (doku siyah; çarpımla beyazlamaz). Malzeme başına tek kopya, program aynı
const civilianMats = new Map();
function civilianMat(base) {
  let m = civilianMats.get(base);
  if (!m) {
    m = base.clone();
    m.emissive = new THREE.Color(T.civilianTint);
    m.emissiveIntensity = T.civilianGlow;
    civilianMats.set(base, m);
  }
  return m;
}

// Kâğıdın saydamlığı (isabet siluetin dışındaysa sayılmaz): dokudan bir kez küçük ızgara. Okunamazsa her yer dolu
const alphaGrids = new WeakMap();
function alphaAt(tex, uv) {
  if (!tex?.image || !uv) return 255;
  let g = alphaGrids.get(tex);
  if (g === undefined) {
    g = null;
    try {
      const N = 128;
      const c = document.createElement('canvas');
      c.width = c.height = N;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(tex.image, 0, 0, N, N);
      const d = ctx.getImageData(0, 0, N, N).data;
      const a = new Uint8Array(N * N);
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
      g = { n: N, a };
    } catch {
      g = null;
    }
    alphaGrids.set(tex, g);
  }
  if (!g) return 255;
  const v = tex.flipY ? 1 - uv.y : uv.y;
  const x = Math.min(g.n - 1, Math.max(0, Math.floor(uv.x * g.n)));
  const y = Math.min(g.n - 1, Math.max(0, Math.floor(v * g.n)));
  return g.a[y * g.n + x];
}

let poleMat = null;
let fallbackMat = null;
function darkMat() {
  return (poleMat ||= new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6, metalness: 0.3 }));
}
function fallback() {
  return (fallbackMat ||= new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 }));
}

// Kalkan/duran kâğıt siluet: kök (yer, atıcıya dönük) → menteşe → model. Yatık = arkaya devrilmiş (tümseğin ardında).
// slide: raylı hedef (kök, sağ ekseni boyunca amp × sin(evre + hız × saat) kayar)
class Silhouette {
  constructor(parent, pos, yaw, { scale, hinge, stand = false, civilian = false, slide = null }) {
    this.base = new THREE.Vector3(pos.x, 0, pos.z);
    this.baseYaw = yaw;
    this.slide = slide;
    this.root = new THREE.Group();
    this.root.position.copy(this.base);
    this.hinge = new THREE.Group();
    this.hinge.position.y = hinge;
    this.root.add(this.hinge);
    let model = cloneStaticProp('trSilhouette');
    if (!model) {
      model = new THREE.Mesh(new THREE.BoxGeometry(0.9, SIL_H, 0.02).translate(0, SIL_H / 2, 0), fallback());
      model.castShadow = true;
    }
    model.scale.setScalar(scale);
    this.hinge.add(model);
    if (stand) {
      // Ayak: direk ve taban yerinde kalır, yalnız kâğıt menteşede devrilir (tek geometri: bir çizim çağrısı)
      const geo = mergeGeometries([new THREE.BoxGeometry(0.06, hinge, 0.06).translate(0, hinge / 2, 0.03), new THREE.BoxGeometry(0.5, 0.05, 0.5).translate(0, 0.025, 0)]);
      const stand = new THREE.Mesh(geo, darkMat());
      stand.castShadow = true;
      this.root.add(stand);
    }
    this.meshes = [];
    model.traverse((o) => o.isMesh && this.meshes.push(o));
    this.baseMats = this.meshes.map((m) => m.material);
    this.height = SIL_H * scale;
    this.up = 0;
    this.want = 0;
    this.civilian = false;
    this.hit = false;
    this.strikes = 0;
    this.stance = null;
    this.used = false;
    this.resetAt = 0;
    this.face(yaw);
    this.setCivilian(civilian);
    this.update(0, 0);
    parent.add(this.root);
  }

  face(yaw) {
    this.yaw = yaw;
    this.root.rotation.y = yaw;
  }

  setCivilian(on) {
    if (this.civilian === on) return;
    this.civilian = on;
    this.meshes.forEach((m, i) => {
      m.material = on && m.material.map ? civilianMat(this.baseMats[i]) : this.baseMats[i];
    });
  }

  get standing() {
    return this.up > 0.85;
  }

  // Ön yüzün p noktasına dönüklüğü (kosinüs): araçtan geçerken kalkacak hedef seçimi
  facing(p) {
    const dx = p.x - this.base.x;
    const dz = p.z - this.base.z;
    const len = Math.hypot(dx, dz) || 1;
    return (-Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz) / len;
  }

  update(dt, time) {
    const k = T.popRate * dt;
    this.up = this.want > this.up ? Math.min(this.want, this.up + k) : Math.max(this.want, this.up - k);
    const e = this.up * this.up * (3 - 2 * this.up);
    this.hinge.rotation.x = (1 - e) * (Math.PI / 2);
    this.root.visible = this.up > 0.001 || this.keepVisible;
    if (this.slide && this.root.visible) {
      const S = this.slide;
      const o = S.amp * Math.sin(S.phase + S.rate * time);
      this.root.position.set(this.base.x + Math.cos(this.yaw) * o, 0, this.base.z - Math.sin(this.yaw) * o);
    }
  }

  // Mermi ışını (dünya) → isabet ya da null. Kâğıdın saydam yeri sayılmaz
  raycast(o, d, maxD) {
    // Uzaktaki gizli bölgenin hedefi vurulmaz (görünmeyen hedefe isabet sayılmasın; updateZones)
    if (!this.standing || !this.root.parent?.visible) return null;
    _ray.set(o, d);
    _ray.near = 0;
    _ray.far = maxD;
    const hits = _ray.intersectObjects(this.meshes, false);
    for (const h of hits) {
      const tex = h.object.material.map;
      if (tex && alphaAt(tex, h.uv) < T.alphaCut * 255) continue;
      this.hinge.worldToLocal(_v.copy(h.point));
      return { point: h.point, dist: h.distance, head: _v.y > this.height * T.headFrac };
    }
    return null;
  }
}

// Devrilen hedef: pompalı kursunun çeliği (Sketchfab "popper") ya da bıçak avlusunun mankeni. Kök → dönüş (devrilme
// yönü) → eğim → model; model kendi yönünde kalır, devrilme vurandan uzağa
class KnockTarget {
  constructor(parent, def, id) {
    this.pos = def.pos;
    this.yaw = def.yaw;
    this.root = new THREE.Group();
    this.root.position.set(def.pos.x, 0, def.pos.z);
    this.spin = new THREE.Group();
    this.tilt = new THREE.Group();
    this.root.add(this.spin);
    this.spin.add(this.tilt);
    let m = cloneStaticProp(id);
    if (!m) {
      const [w, h, dd] = KNOCK_BOX[id];
      m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd).translate(0, h / 2, 0), fallback());
      m.castShadow = true;
    }
    this.model = m;
    this.tilt.add(m);
    this.meshes = [];
    m.traverse((o) => o.isMesh && this.meshes.push(o));
    this.down = 0;
    this.knocked = false;
    this.resetAt = 0;
    this.setFall(def.yaw);
    parent.add(this.root);
  }

  // Devrilme yönü θ: dünyada (sin θ, 0, cos θ). Varsayılan yaw = modelin arkası (atıcıdan uzağa)
  setFall(theta) {
    this.fall = theta;
    this.spin.rotation.y = theta;
    this.model.rotation.y = this.yaw - theta;
  }

  knock(fromX, fromZ) {
    if (this.knocked) return false;
    this.knocked = true;
    if (fromX != null) this.setFall(Math.atan2(this.pos.x - fromX, this.pos.z - fromZ));
    return true;
  }

  stand() {
    this.knocked = false;
  }

  update(dt) {
    const k = T.plateFallRate * dt;
    const want = this.knocked ? 1 : 0;
    this.down = want > this.down ? Math.min(1, this.down + k) : Math.max(0, this.down - k * 0.6);
    this.tilt.rotation.x = this.down * this.down * T.knockAngle;
    // Kalkınca bir sonraki devrilme yine arkaya
    if (!this.knocked && this.down === 0 && this.fall !== this.yaw) this.setFall(this.yaw);
  }

  // Çelik plakaya isabet (ayak ve taban sayılmaz)
  raycast(o, d, maxD) {
    if (this.knocked || this.down > 0.05 || !this.root.parent?.visible) return null;
    _ray.set(o, d);
    _ray.near = 0;
    _ray.far = maxD;
    for (const h of _ray.intersectObjects(this.meshes, false)) {
      if (h.point.y < T.plateMinY) continue;
      return { point: h.point, dist: h.distance };
    }
    return null;
  }
}

// Halka levha: tahtanın önünde tuvale çizilmiş on halkalı kâğıt; isabet analitik düzlem, delik tuvale işlenir
class RingBoard {
  constructor(parent, def, disposables) {
    const R = T.ringBoard;
    this.dist = def.dist;
    this.mult = def.mult;
    const panel = canvasPanel(R.size, R.size, 640);
    this.panel = panel;
    this.n = new THREE.Vector3(-Math.sin(def.yaw), 0, -Math.cos(def.yaw)); // ön yüz
    this.r = new THREE.Vector3(-Math.cos(def.yaw), 0, Math.sin(def.yaw)); // karşıdan bakanın sağı
    this.c = new THREE.Vector3(def.pos.x + this.n.x * R.z, R.y, def.pos.z + this.n.z * R.z);
    panel.mesh.position.copy(this.c);
    panel.mesh.rotation.y = def.yaw;
    parent.add(panel.mesh);
    disposables.push(panel.tex, panel.mesh.material);
    this.count = 0;
    this.full = false;
    this.holes = 0;
    this.draw();
  }

  draw() {
    const R = T.ringBoard;
    const { ctx, canvas } = this.panel;
    const W = canvas.width;
    const c = W / 2;
    const step = c / R.rings;
    ctx.fillStyle = '#ebe6d6';
    ctx.fillRect(0, 0, W, W);
    // Dış üç halka beyaz, 4–10 siyah (ISSF tüfek kâğıdı düzeni)
    for (let k = 1; k <= R.rings; k++) {
      const dark = k >= 4;
      ctx.beginPath();
      ctx.arc(c, c, (R.rings - k + 1) * step - 1, 0, Math.PI * 2);
      ctx.fillStyle = dark ? '#1c1c1a' : '#ebe6d6';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = dark ? '#d8d2c0' : '#2a2a26';
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(step * 0.55)}px "Share Tech Mono", monospace`;
    for (let k = 1; k <= R.rings - 2; k++) {
      const r = (R.rings - k + 0.5) * step;
      ctx.fillStyle = k >= 4 ? '#d8d2c0' : '#2a2a26';
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.fillText(String(k), c + dx * r, c + dy * r);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#2a2a26';
    ctx.font = '700 28px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(`${this.dist} m`, 10, 8);
    ctx.textAlign = 'right';
    ctx.fillText(`×${String(this.mult).replace('.', ',')}`, W - 10, 8);
    ctx.textAlign = 'left';
    this.holes = 0;
    this.panel.tex.needsUpdate = true;
  }

  // Delik: kâğıt koordinatı (u sağa, v aşağı 0–1); siyah zeminde görünsün diye açık kenarlı
  hole(u, v) {
    if (this.holes >= T.ringHoles) this.draw();
    const { ctx, canvas } = this.panel;
    const W = canvas.width;
    ctx.beginPath();
    ctx.arc(u * W, v * W, T.ringBoard.holePx, 0, Math.PI * 2);
    ctx.fillStyle = '#0b0b0a';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f3efe2';
    ctx.stroke();
    this.holes++;
    this.panel.tex.needsUpdate = true;
  }

  raycast(o, d, maxD) {
    if (!this.panel.mesh.parent?.visible) return null;
    const dn = d.dot(this.n);
    if (dn > -1e-6) return null; // arkadan
    const t = _w.subVectors(this.c, o).dot(this.n) / dn;
    if (t <= 0 || t > maxD) return null;
    const p = new THREE.Vector3().copy(o).addScaledVector(d, t);
    const size = T.ringBoard.size;
    const lx = _v.subVectors(p, this.c).dot(this.r);
    const ly = p.y - this.c.y;
    if (Math.abs(lx) > size / 2 || Math.abs(ly) > size / 2) return null;
    return { point: p, dist: t, normal: this.n.clone(), ring: ringOf(Math.hypot(lx, ly), size, T.ringBoard.rings), u: 0.5 + lx / size, v: 0.5 - ly / size };
  }
}

// Zırhlı hedef (enkaz araç): görünüm ve çarpıştırıcı haritada; burada yalnız roket isabeti, işaret dumanı, yanma
class HardTarget {
  constructor(def) {
    this.id = def.id;
    this.pos = def.pos;
    this.half = def.half;
    this.dist = def.dist || 0;
    this.destroyed = false;
    this.armed = false;
    this.smoke = null;
    this.burn = null;
  }

  // Patlama kutuya (dünya eksenli yarı boyutlar) r kadar yakın mı
  near(p, r) {
    const dx = Math.max(0, Math.abs(p.x - this.pos.x) - this.half[0]);
    const dz = Math.max(0, Math.abs(p.z - this.pos.z) - this.half[2]);
    const dy = Math.max(0, p.y - this.half[1]);
    return dx * dx + dy * dy + dz * dz <= r * r;
  }

  top(out) {
    return out.set(this.pos.x, this.half[1], this.pos.z);
  }
}

// Çelik hedef (görünüm haritada örnek ağı): analitik vuruş yüzeyi, isabette kıvılcım + gecikmeli "dıng"
class Steel {
  constructor(def, course) {
    this.id = def.id;
    this.course = course;
    this.pos = def.pos;
    this.yaw = def.yaw;
    this.dist = def.dist;
    this.shapes = STEEL_SHAPES[def.id] || [];
    this.c = Math.cos(def.yaw);
    this.s = Math.sin(def.yaw);
    this.hit = false;
  }

  raycast(o, d, maxD) {
    // Dünyadan modelin çerçevesine (y ekseni çevresinde -yaw)
    const ox = o.x - this.pos.x;
    const oz = o.z - this.pos.z;
    const lx = ox * this.c - oz * this.s;
    const lz = ox * this.s + oz * this.c;
    const dx = d.x * this.c - d.z * this.s;
    const dz = d.x * this.s + d.z * this.c;
    if (Math.abs(dz) < 1e-6) return null;
    let best = null;
    for (const sh of this.shapes) {
      const t = (sh.z - lz) / dz;
      if (t <= 0 || t > maxD || (best && t >= best.dist)) continue;
      const px = lx + dx * t - sh.x;
      const py = o.y + d.y * t - sh.y;
      const inside = sh.disc ? px * px + py * py <= sh.r * sh.r : Math.abs(px) <= sh.hw && Math.abs(py) <= sh.hh;
      if (inside) best = { dist: t, point: new THREE.Vector3().copy(o).addScaledVector(d, t) };
    }
    // Yüzey normali: hedefin ön yüzü (atıcıya)
    if (best) best.normal = new THREE.Vector3(-this.s, 0, -this.c);
    return best;
  }
}

// El bombası sığınağı: içinde manken (Sketchfab "dummy target"), susturulunca arkaya devrilir
class Bunker {
  constructor(parent, pos, face) {
    this.pos = pos;
    this.root = new THREE.Group();
    this.root.position.set(pos.x, 0, pos.z);
    this.root.rotation.y = face;
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    const m = cloneStaticProp('trDummy');
    if (m) this.tilt.add(m);
    else this.tilt.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, 0.3).translate(0, 0.9, 0), fallback()));
    this.down = 0;
    this.silenced = false;
    parent.add(this.root);
  }

  update(dt) {
    const want = this.silenced ? 1 : 0;
    const k = T.dummyFallRate * dt;
    this.down = want > this.down ? Math.min(1, this.down + k) : Math.max(0, this.down - k * 2);
    this.tilt.rotation.x = this.down * this.down * (Math.PI / 2);
  }
}

// Yanan enkaz (roketle imha edilen araç): alev ve kara duman, life sn sonra söner
function burnEmitter(p, life) {
  return {
    rate: 22,
    life,
    spawn: (fx) => {
      const c = fx._c.setRGB(1, rand(0.35, 0.65), 0.12);
      fx.add.spawn(p.x + rand(-0.6, 0.6), p.y + rand(0, 0.4), p.z + rand(-0.6, 0.6), rand(-0.3, 0.3), rand(2, 4), rand(-0.3, 0.3), rand(0.4, 0.8), 1.1, 0.4, c, 0.9, -1, 0.5);
      if (Math.random() < 0.4) {
        const g = rand(0.06, 0.14);
        fx.smoke.spawn(p.x + rand(-0.5, 0.5), p.y + 1.5, p.z + rand(-0.5, 0.5), rand(0.3, 1), rand(2, 3.5), rand(-0.3, 0.3), rand(5, 8), 1.2, 6, fx._c.setRGB(g, g, g), 0.55, -0.1, 0.1);
      }
    },
  };
}

// Hedef işaret dumanı (turuncu): kursun vurulacak aracını uzaktan gösterir
function markEmitter(p) {
  return {
    rate: T.markSmoke,
    spawn: (fx) => {
      fx.smoke.spawn(p.x + rand(-0.3, 0.3), p.y + 0.2, p.z + rand(-0.3, 0.3), rand(-0.2, 0.2), rand(1.2, 2), rand(-0.2, 0.2), rand(3.5, 5), 0.6, 3.2, fx._c.setRGB(1, 0.42, 0.08), 0.5, -0.05, 0.15);
    },
  };
}

// Kurs panosu ve karargâhın krokisi: tuvale çizilmiş doku (yazı, madalya, rekor)
function canvasPanel(w, h, pxPerM) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * pxPerM);
  c.height = Math.round(h * pxPerM);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 });
  const geo = new THREE.PlaneGeometry(w, h).rotateY(Math.PI); // ön yüz -Z (harita yön kuralı)
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { canvas: c, ctx: c.getContext('2d'), tex, mesh };
}

// Etkileşim tuşunun adı (atanmış tuşa göre; dokunmatikte KULLAN düğmesi)
export function interactKey(game) {
  return game.input?.touch?.active ? 'KULLAN' : keyName(BINDINGS.interact?.[0] || 'KeyF');
}

function fmtClock(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}

const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class TrainingSystem {
  constructor(game) {
    this.game = game;
    this.D = null;
    this.run = null;
    this.group = null;
    this.signs = new Map();
    this.signRoots = []; // pano kökleri (uzakta gizlenir: updateZones)
    this.disposables = [];
    this.resetState();
    this.resultT = 0;
    this.shotHit = false;
    this.el = null;
    this.tags = new Map();
    game.events.on('fired', () => this.onShot());
  }

  resetState() {
    this.popSets = new Map();
    this.houseTargets = [];
    this.bunkers = [];
    this.steel = [];
    this.plates = [];
    this.dummies = [];
    this.boards = [];
    this.hard = { launcher: [], field: [] };
    this.guns = { crawl: [], dodge: null };
    this.tank = null;
    this.heli = null;
    this.flight = null;
    this.rings = [];
    this.settle = null;
    this.rotorSpin = 0;
    this.zones = [];
  }

  get data() {
    const s = this.game.save?.data;
    if (!s) return {};
    if (!s.training || typeof s.training !== 'object') s.training = normalizeTraining(s.training);
    return s.training;
  }

  ui() {
    if (this.el) return this.el;
    const $ = (id) => document.getElementById(id);
    this.el = { hud: $('trainHud'), count: $('trainCount'), info: $('trainInfo'), result: $('trainResult'), tags: $('trainTags') };
    return this.el;
  }

  // Görev kurulurken (yalnız poligon): sahneye hedefler, panolar; etkileşimler mission.interactables'a
  setup(D) {
    this.clear();
    if (!D) return;
    const g = this.game;
    this.D = D;
    this.group = new THREE.Group();
    this.group.name = 'training';
    g.scene.add(this.group);
    const pop = { scale: T.popScale, hinge: T.popHinge };
    // Kalkan siluet takımları: kurs kimliği (araç sahasında 'field', üç kurs paylaşır)
    const sets = { basic: D.basic, reaction: D.reaction, pistol: D.pistol, smg: D.smg, minigun: D.minigun, positions: D.positions, lmg: D.lmg, field: D.field };
    for (const [key, src] of Object.entries(sets)) {
      if (!src?.slots) continue;
      const zone = this.zone(key, src.slots.map((s) => s.pos));
      this.popSets.set(key, src.slots.map((s) => new Silhouette(zone, s.pos, s.yaw, { ...pop, slide: s.slide || null })));
    }
    const houseZone = this.zone('house', D.house.targets.map((t) => t.pos));
    this.houseTargets = D.house.targets.map((t) => {
      const s = new Silhouette(houseZone, t.pos, t.yaw, { scale: T.houseScale, hinge: T.houseHinge, stand: true, civilian: t.civilian });
      s.want = s.up = 1;
      s.keepVisible = true;
      s.update(0, 0);
      return s;
    });
    const bunkerZone = this.zone('grenade', D.grenade.bunkers);
    this.bunkers = D.grenade.bunkers.map((b) => new Bunker(bunkerZone, b, Math.atan2(-(D.grenade.thrower.x - b.x), -(D.grenade.thrower.z - b.z))));
    this.steel = [...D.sniper.steel.map((s) => new Steel(s, 'sniper')), ...(D.marksman?.steel || []).map((s) => new Steel(s, 'marksman'))];
    const plates = D.shotgun?.plates || [];
    const dummies = D.knife?.dummies || [];
    const boards = D.rifle?.boards || [];
    this.plates = plates.map((p) => new KnockTarget(this.zone('shotgun', plates.map((q) => q.pos), true), p, 'trPopper'));
    this.dummies = dummies.map((p) => new KnockTarget(this.zone('knife', dummies.map((q) => q.pos), true), p, 'trDummy'));
    this.boards = boards.map((b) => new RingBoard(this.zone('rifle', boards.map((q) => q.pos), true), b, this.disposables));
    this.hard = { launcher: (D.launcher?.wrecks || []).map((w) => new HardTarget(w)), field: (D.field?.wrecks || []).map((w) => new HardTarget(w)) };
    this.guns = { crawl: (D.crawl?.guns || []).map((gn) => gn.muzzle.clone()), dodge: D.dodge ? D.dodge.gun.muzzle.clone() : null };
    this.tank = g.mission?.tanks?.find((t) => t.def.training) || null;
    if (D.heli) this.buildHeli(D.heli);
    // Panolar + etkileşim
    for (const c of COURSES) {
      const st = D.stations[c.id];
      if (!st) continue;
      this.buildSign(c, st);
      const pos = new THREE.Vector3(st.pos.x, st.pos.y + T.signY, st.pos.z);
      const sys = this;
      g.mission.interactables.push({
        id: `train-${c.id}`, pos, radius: 2.0, time: 0,
        get prompt() {
          return `${c.name} kursunu başlat`;
        },
        enabled: () => !sys.run && !sys.flight?.active && !g.vehicles?.driving,
        action: () => sys.start(c.id),
      });
    }
    this.buildBoard(D.board);
    this.refreshObjective();
    this.ui();
    for (const k of ['hud', 'count', 'result', 'info']) this.el[k].hidden = true;
    this.buildTags();
  }

  clear() {
    const g = this.game;
    this.run = null;
    this.D = null;
    if (this.flight?.active) {
      this.flight.stop();
      g.audio?.stopRotor?.();
      if (g.player) g.player.invulnerable = false;
    }
    if (this.tank) this.tank.autopilot = null;
    if (g.vehicles) g.vehicles.lockExit = false;
    for (const h of [...this.hard.launcher, ...this.hard.field]) {
      if (h.smoke) g.effects?.removeEmitter(h.smoke);
      if (h.burn) g.effects?.removeEmitter(h.burn);
    }
    // Helikopter sahnenin kendisinde (görev helikopteriyle aynı yol: geometri paylaşımlı, sahne atılırken)
    this.heli?.root.removeFromParent();
    // Kendi kurduğumuz geometriler (direk, pano, halka, yedek kutu); hazır eşya geometrisi paylaşılır (userData.shared)
    this.group?.traverse((o) => {
      if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose();
    });
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.group?.removeFromParent();
    this.group = null;
    this.signs.clear();
    this.signRoots.length = 0;
    this.resetState();
    this.resultT = 0;
    if (this.el) {
      for (const k of ['hud', 'count', 'result', 'info']) this.el[k].hidden = true;
      this.el.tags.replaceChildren();
    }
    this.tags.clear();
  }

  // Eğitim helikopteri (helipistte) ve pilot kursunun halkaları
  buildHeli(D) {
    const g = this.game;
    const H = buildHelicopter();
    H.yaw = D.pad.yaw;
    H.root.position.set(D.pad.pos.x, D.pad.y + 0.02, D.pad.pos.z);
    H.root.rotation.set(0, H.yaw, 0);
    g.scene.add(H.root);
    this.heli = H;
    const mk = (key) => new THREE.MeshBasicMaterial({ color: T.ringColors[key], transparent: true, opacity: T.ringOpacity[key], depthWrite: false });
    this.ringMats = { now: mk('now'), next: mk('next') };
    this.disposables.push(this.ringMats.now, this.ringMats.next);
    const geo = new THREE.TorusGeometry(D.ringR, T.ringTube, 8, 48);
    let prev = D.pad.pos;
    this.rings = D.rings.map((p, i) => {
      const next = D.rings[i + 1] || p;
      const m = new THREE.Mesh(geo, this.ringMats.next);
      m.position.copy(p);
      // Halka düzlemi gidiş yönüne dik: öncekinden sonrakine
      m.rotation.y = dirToYaw(next.x - prev.x, next.z - prev.z);
      m.visible = false;
      prev = p;
      this.group.add(m);
      return m;
    });
  }

  // Kurs panosu: iki direk, koyu çerçeve, tuvalde ad + madalya + rekor
  buildSign(course, st) {
    const [w, h] = T.signSize;
    const panel = canvasPanel(w, h, 400);
    const root = new THREE.Group();
    root.position.set(st.pos.x, st.pos.y, st.pos.z);
    root.rotation.y = st.yaw;
    panel.mesh.position.set(0, T.signY, -0.03);
    root.add(panel.mesh);
    // Çerçeve ve iki direk tek geometri (pano başına iki çizim çağrısı: çerçeve + tuval)
    const parts = [new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.05).translate(0, T.signY, 0)];
    for (const s of [-1, 1]) parts.push(new THREE.BoxGeometry(0.07, T.signY + h / 2, 0.07).translate(s * (w / 2 - 0.1), (T.signY + h / 2) / 2, 0.04));
    const frame = new THREE.Mesh(mergeGeometries(parts), darkMat());
    frame.castShadow = true;
    root.add(frame);
    this.group.add(root);
    this.signRoots.push(root);
    this.disposables.push(panel.tex, panel.mesh.material);
    this.signs.set(course.id, panel);
    this.drawSign(course);
  }

  drawSign(course) {
    const p = this.signs.get(course.id);
    if (!p) return;
    const { ctx, canvas: c } = p;
    const W = c.width;
    const H = c.height;
    const rec = this.data[course.id];
    ctx.fillStyle = '#1b2024';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e8c46a';
    ctx.fillRect(0, 0, W, 16);
    ctx.fillStyle = '#e7dcc4';
    ctx.font = '700 46px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(`${COURSE_ICONS[course.type] || ''} ${course.name.toLocaleUpperCase('tr-TR')}`, 28, 40);
    ctx.font = '500 26px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillStyle = '#a8a08e';
    const kind = course.heli ? 'Havadan atış' : KIND_TEXT[course.type] || '';
    const extra = course.weapon ? ' · önerilen silah içeride verilir' : course.heli || FIELD_TYPES.has(course.type) || course.type === 'heli' ? ' · araç kursta verilir' : '';
    ctx.fillText(`${kind}${extra}`, 30, 100);
    // Madalya eşikleri
    let x = 30;
    for (const m of [...MEDALS].reverse()) {
      ctx.fillStyle = MEDAL_COLORS[m];
      ctx.beginPath();
      ctx.arc(x + 14, 178, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e7dcc4';
      ctx.font = '600 26px "Share Tech Mono", monospace';
      ctx.fillText(formatValue(course, course.medals[m]), x + 34, 164);
      x += 160;
    }
    // Rekor ve kazanılan madalya
    ctx.font = '600 30px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillStyle = rec?.medal ? MEDAL_COLORS[rec.medal] : '#a8a08e';
    const best = rec?.best != null ? `REKOR ${formatValue(course, rec.best)}` : 'HENÜZ DENENMEDİ';
    ctx.fillText(rec?.medal ? `${MEDAL_NAMES[rec.medal]} · ${best}` : best, 30, 226);
    ctx.fillStyle = '#e7dcc4';
    ctx.font = '500 24px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(`Yaklaş, ${interactKey(this.game)} ile başlat`, 30, 292);
    p.tex.needsUpdate = true;
  }

  // Doğuşun arkasındaki kroki: kurs alanları, yollar, "BURADASIN"
  buildBoard(b) {
    if (!b || !this.D) return;
    const [w, h] = T.boardSize;
    const panel = canvasPanel(w, h, 220);
    panel.mesh.position.set(b.pos.x, T.boardY + h / 2, b.pos.z - 0.16);
    panel.mesh.rotation.y = b.yaw;
    this.group.add(panel.mesh);
    this.disposables.push(panel.tex, panel.mesh.material);
    const { ctx, canvas: c } = panel;
    const B = this.game.world.bounds;
    const pad = 30;
    const top = 74;
    const sx = (c.width - pad * 2) / (B.maxx - B.minx);
    const sz = (c.height - top - pad) / (B.maxz - B.minz);
    const s = Math.min(sx, sz);
    // Pano -Z'ye bakar; okuyan +Z yönüne bakar: önü (+Z) yukarı, sağı (-X) sağda (kroki dünyayla aynı yönde)
    const X = (x) => pad + (B.maxx - x) * s;
    const Z = (z) => top + (B.maxz - z) * s;
    ctx.fillStyle = '#d8cfb4';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#3a3a34';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
    ctx.fillStyle = '#2a2a26';
    ctx.font = '800 44px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText('EĞİTİM MERKEZİ', 30, 20);
    ctx.font = '500 22px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(`${COURSES.length} kurs · panoya yaklaş, ${interactKey(this.game)} ile başlat · madalya topla`, 290, 34);
    const rect = (r, fill, label) => {
      const x0 = X(r.maxx);
      const x1 = X(r.minx);
      const z0 = Z(r.maxz);
      const z1 = Z(r.minz);
      ctx.fillStyle = fill;
      ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
      if (!label) return;
      ctx.fillStyle = '#1e1e1a';
      const size = Math.max(11, Math.min(18, (x1 - x0) / (label.length * 0.5)));
      ctx.font = `700 ${size | 0}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(label, (x0 + x1) / 2, (z0 + z1) / 2 - size / 2);
      ctx.textAlign = 'left';
    };
    const D = this.D;
    rect({ minx: -148, maxx: 398, minz: 77, maxz: 83 }, '#b8a888');
    rect({ minx: -30, maxx: 30, minz: -55, maxz: 62 }, '#c4b892', 'SERBEST ATIŞ');
    rect({ minx: -90, maxx: -42, minz: -22, maxz: 62 }, '#bcc49a', 'TEMEL ATIŞ');
    rect(D.obstacle.area, '#c8b48c', 'ENGEL PARKURU');
    rect({ minx: 52, maxx: 78, minz: 32, maxz: 54 }, '#b49a78', 'BASKIN EVİ');
    rect({ minx: 100, maxx: 142, minz: 30, maxz: 72 }, '#bcc49a', 'TEPKİ ATIŞI');
    rect({ minx: 45, maxx: 86, minz: -26, maxz: 20 }, '#c2b088', 'EL BOMBASI');
    rect({ minx: -150, maxx: 150, minz: -95, maxz: -64 }, '#c4ba96', 'KESKİN NİŞANCI · 100–285 m');
    rect({ minx: 159, maxx: 243, minz: 8, maxz: 76 }, '#bcc49a', 'SİLAH YUVALARI');
    if (D.knife) rect(D.knife.area, '#c8b48c', 'BIÇAK');
    rect({ minx: 263, maxx: 304, minz: -100, maxz: 76 }, '#c4ba96', 'UZUN ŞERİTLER');
    if (D.crawl) rect(D.crawl.area, '#b49a78', 'SÜRÜNME');
    if (D.dodge) rect(D.dodge.area, '#c2b088', 'ATEŞ ALTINDA İLERLEME');
    if (D.tank) rect(D.tank.area, '#c8bc98', 'ARAÇ SAHASI');
    if (D.heli) rect({ minx: D.heli.pad.pos.x - 8, maxx: D.heli.pad.pos.x + 8, minz: D.heli.pad.pos.z - 8, maxz: D.heli.pad.pos.z + 8 }, '#9a968a', 'H');
    ctx.fillStyle = '#d03a2a';
    ctx.beginPath();
    ctx.arc(X(b.pos.x), Z(b.pos.z), 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 18px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText('BURADASIN', X(b.pos.x) + 12, Z(b.pos.z) - 9);
    panel.tex.needsUpdate = true;
  }

  // Pano etiketleri (HUD): kursun adı, madalyası ve uzaklığı
  buildTags() {
    const box = this.el?.tags;
    if (!box) return;
    box.replaceChildren();
    this.tags.clear();
    for (const c of COURSES) {
      if (!this.D?.stations[c.id]) continue;
      const el = document.createElement('div');
      el.className = 'tcTag';
      const b = document.createElement('b');
      const sm = document.createElement('small');
      el.append(b, sm);
      el.hidden = true;
      box.appendChild(el);
      this.tags.set(c.id, el);
    }
  }

  updateTags() {
    const g = this.game;
    const P = g.player;
    const hide = this.run || this.flight?.active || g.vehicles?.driving;
    for (const c of COURSES) {
      const el = this.tags.get(c.id);
      if (!el) continue;
      const st = this.D.stations[c.id];
      const dist = Math.hypot(st.pos.x - P.pos.x, st.pos.z - P.pos.z);
      if (hide || dist > T.tagDist || dist < 3) {
        el.hidden = true;
        continue;
      }
      _v.set(st.pos.x, st.pos.y + T.signY + 1.1, st.pos.z);
      const s = g.hud.project(_v, _proj);
      if (s.behind || s.x < 0 || s.x > g.width || s.y < 0 || s.y > g.height) {
        el.hidden = true;
        continue;
      }
      el.hidden = false;
      const m = this.data[c.id]?.medal;
      el.className = m ? `tcTag ${m}` : 'tcTag';
      el.firstChild.textContent = c.name.toLocaleUpperCase('tr-TR');
      el.lastChild.textContent = `${m ? `${MEDAL_NAMES[m]} · ` : ''}${Math.round(dist)} m`;
      el.style.transform = `translate(${s.x | 0}px, ${s.y | 0}px) translate(-50%, -100%)`;
    }
  }

  // Panonun yanında dersler kartı
  updateInfo() {
    const el = this.el.info;
    const P = this.game.player;
    let near = null;
    if (!this.run && this.resultT <= 0 && !this.flight?.active && !this.game.vehicles?.driving) {
      for (const c of COURSES) {
        const st = this.D.stations[c.id];
        if (st && Math.abs(P.pos.y - st.pos.y) < 2 && Math.hypot(st.pos.x - P.pos.x, st.pos.z - P.pos.z) < T.infoDist) near = c;
      }
    }
    if (!near) {
      el.hidden = true;
      this.infoFor = null;
      return;
    }
    el.hidden = false;
    if (this.infoFor === near.id) return;
    this.infoFor = near.id;
    const rec = this.data[near.id];
    el.replaceChildren();
    const h = document.createElement('div');
    h.className = 'tiHead';
    h.textContent = near.name.toLocaleUpperCase('tr-TR');
    const d = document.createElement('p');
    d.className = 'tiDesc';
    d.textContent = near.desc;
    const ul = document.createElement('ol');
    ul.className = 'tiLessons';
    for (const l of near.lessons) {
      const li = document.createElement('li');
      li.textContent = l;
      ul.appendChild(li);
    }
    const md = document.createElement('div');
    md.className = 'tiMedals';
    for (const m of [...MEDALS].reverse()) {
      const sp = document.createElement('span');
      sp.className = `tiMedal ${m}`;
      sp.textContent = `${MEDAL_NAMES[m]} ${lowerIsBetter(near) ? '≤' : '≥'} ${formatValue(near, near.medals[m])}`;
      md.appendChild(sp);
    }
    const best = document.createElement('div');
    best.className = 'tiBest';
    best.textContent = rec?.best != null ? `Rekorun: ${formatValue(near, rec.best)}${rec.medal ? ` · ${MEDAL_NAMES[rec.medal]}` : ''} · ${rec.runs} deneme` : 'Henüz denemedin';
    const k = document.createElement('div');
    k.className = 'tiKey';
    k.textContent = `${interactKey(this.game)} ile başlat`;
    el.append(h, d, ul, md, best, k);
  }

  // ------------------------------------------------------------------ yardımcılar
  // Kursun siluet takımı (kalkan hedef kursları; tank ve konvoy araç sahasının takımını kullanır)
  setFor(course) {
    if (FIELD_TYPES.has(course.type)) return this.popSets.get('field') || null;
    return this.popSets.get(setOf(course)) || null;
  }

  busySet(key) {
    const c = this.run?.course;
    if (!c) return false;
    return setOf(c) === key || (key === 'field' && FIELD_TYPES.has(c.type));
  }

  steelOf(id) {
    return this.steel.filter((s) => s.course === id);
  }

  // Kurs donanımı bölgesi: uzaktayken (T.cullDist) bütün hedefleriyle çizilmez. Poligon 550 m; doğuşta bütün
  // kanatların siluetleri, mankenleri ve panoları tek tek çizim çağrısıydı. reuse: aynı anahtarlı bölge varsa o
  zone(key, points, reuse = false) {
    if (reuse) {
      const z = this.zones.find((q) => q.key === key);
      if (z) return z.grp;
    }
    let x = 0;
    let z = 0;
    for (const p of points) {
      x += p.x;
      z += p.z;
    }
    x /= points.length || 1;
    z /= points.length || 1;
    let r = 0;
    for (const p of points) r = Math.max(r, Math.hypot(p.x - x, p.z - z));
    const grp = new THREE.Group();
    grp.name = `zone-${key}`;
    this.group.add(grp);
    this.zones.push({ key, grp, x, z, r, dist: T.cullDist });
    return grp;
  }

  // Uzaklığa göre bölgeleri ve panoları gizle; sürmekte olan kursun bölgesi her zaman görünür (keskin nişancı,
  // helikopter kapısı: hedefler uzakta)
  updateZones(cam) {
    const H = T.cullHyst;
    for (const z of this.zones) {
      const d = Math.hypot(cam.x - z.x, cam.z - z.z) - z.r;
      const vis = z.grp.visible ? d < z.dist + H : d < z.dist;
      z.grp.visible = vis || this.busySet(z.key) || this.run?.course.id === z.key;
    }
    for (const s of this.signRoots) {
      const d = Math.hypot(cam.x - s.position.x, cam.z - s.position.z);
      s.visible = s.visible ? d < T.signDist + H : d < T.signDist;
    }
  }

  stanceNow() {
    const P = this.game.player;
    return P.prone ? 'prone' : P.crouched ? 'crouch' : 'stand';
  }

  // Kursun mermisi: şarjör ve yedek (halka levhada 12 mermi, bazukada 4 roket)
  setAmmo(id, mag, reserve) {
    const W = this.game.weapons;
    const w = W.owned[id];
    if (!w) return;
    w.mag = mag;
    w.reserve = reserve;
    if (W.current === w) this.game.events.emit('ammo', w);
  }

  fillMag(id) {
    const w = this.game.weapons.owned[id];
    if (w) this.setAmmo(id, w.data.magSize, w.reserve);
  }

  ammoLeft(id) {
    const w = this.game.weapons.owned[id];
    return w ? w.mag + w.reserve : 0;
  }

  radio(text, delay = 0, urgent = false) {
    this.game.mission.radio(WHO, text, delay, 'system', urgent);
  }

  // ------------------------------------------------------------------ zırhlı hedefler
  armHard(h) {
    const g = this.game;
    h.armed = true;
    h.destroyed = false;
    if (!h.smoke) h.smoke = g.effects.addEmitter(markEmitter(h.top(new THREE.Vector3())));
    this.run.armed.push(h);
  }

  destroyHard(h) {
    const g = this.game;
    h.destroyed = true;
    if (h.smoke) g.effects.removeEmitter(h.smoke);
    h.smoke = null;
    const p = h.top(new THREE.Vector3());
    p.y *= 0.6;
    g.effects.explosion(p, 1.1);
    g.effects.blastChunks?.(p, 1, 'metal', true);
    g.audio.explosion(p, 1);
    if (h.burn) g.effects.removeEmitter(h.burn);
    h.burn = g.effects.addEmitter(burnEmitter(p, T.hardBurnSec));
  }

  disarmAll() {
    const g = this.game;
    for (const h of [...this.hard.launcher, ...this.hard.field]) {
      h.armed = false;
      if (h.smoke) g.effects.removeEmitter(h.smoke);
      h.smoke = null;
    }
  }

  // ------------------------------------------------------------------ araçlar
  // Eğitim tankı parkına (kurs başı; sürülmüyorsa)
  parkTank() {
    const tk = this.tank;
    const g = this.game;
    if (!tk || g.vehicles?.driving === tk) return;
    const P = this.D.tank.park;
    tk.pos.set(P.x, 0, P.z);
    tk.yaw = 0;
    tk.vel = 0;
    tk.turnVel = 0;
    tk.side = 'neutral';
    tk.model.root.position.copy(tk.pos);
    tk.model.root.rotation.set(0, 0, 0);
    tk.setAim(0, 0);
    tk.reloadT = 0;
    tk.rebuildColliders();
  }

  // Konvoy: tank yolu kendisi gider (tank.drive → autopilot), oyuncu yalnız taret
  convoyDrive() {
    const run = this.run;
    const tk = this.tank;
    const C = T.convoy;
    const R = this.D.convoy.route;
    _mv.x = 0;
    _mv.y = 0;
    if (!run || run.course.type !== 'convoy') return _mv;
    let wp = R[run.wp];
    while (wp && dist2(tk.pos, wp) < C.wpDist) wp = R[++run.wp];
    if (!wp) {
      run.routeDone ??= run.t;
      return _mv;
    }
    const diff = angleDiff(tk.yaw, dirToYaw(wp.x - tk.pos.x, wp.z - tk.pos.z));
    _mv.x = -clamp(diff * C.steer, -1, 1);
    _mv.y = Math.abs(diff) > 0.5 ? C.slow : C.throttle;
    return _mv;
  }

  // Helikoptere bin: pilot (kendin uçarsın) ya da kapı makinelisi (yapay zekâ pilotu döner); koltuk kilitli
  boardHeli(seat, opts = {}) {
    const g = this.game;
    const H = this.heli;
    if (!H) return false;
    this.settle = null;
    if (!this.flight || this.flight.mission !== g.mission) this.flight = new HeliFlight(g, g.mission);
    g.mission.flight = this.flight;
    g.audio.startRotor?.();
    this.rotorSpin = 1;
    this.flight.start(H, seat, {
      ...opts,
      lockSeat: true,
      onEnd: (why) => {
        if (why === 'landed') this.stopFlight(true);
        else {
          if (this.run && (this.run.course.type === 'heli' || this.run.course.heli)) this.abort(LINES.leftArea);
          this.stopFlight(false);
        }
      },
    });
    return true;
  }

  // Uçuş bitti: helikopter helipiste (inmişse yerinde yere değer), oyuncu yanına iner
  stopFlight(landed) {
    const g = this.game;
    const f = this.flight;
    if (!f?.active) return;
    const H = this.heli;
    f.stop();
    g.audio.stopRotor?.();
    g.player.invulnerable = false;
    if (g.mission.flight === f) g.mission.flight = null;
    const pad = this.D.heli.pad;
    H.yaw = f.yaw;
    if (landed) {
      this.settle = { t: 0, y0: H.root.position.y, y1: pad.y + 0.02, tilt: H.root.rotation.x, bank: H.root.rotation.z };
    } else {
      H.yaw = pad.yaw;
      H.root.position.set(pad.pos.x, pad.y + 0.02, pad.pos.z);
      H.root.rotation.set(0, H.yaw, 0);
      this.rotorSpin = 0;
    }
    const P = g.player;
    P.teleport(new THREE.Vector3(pad.pos.x + T.heliExit[0], 0, pad.pos.z + T.heliExit[1]), Math.PI / 2);
    P.pitch = 0;
  }

  updateHeliProp(dt) {
    const H = this.heli;
    if (!H || this.flight?.active) return;
    const s = this.settle;
    if (s) {
      s.t += dt;
      const k = Math.min(1, s.t / T.heliSettle);
      const e = k * k * (3 - 2 * k);
      H.root.position.y = lerp(s.y0, s.y1, e);
      H.root.rotation.set(lerp(s.tilt, 0, e), H.yaw, lerp(s.bank, 0, e), 'YXZ');
      if (k >= 1) this.settle = null;
    }
    if (this.rotorSpin > 0) {
      H.rotor.rotation.y += dt * 30 * this.rotorSpin;
      H.tail.rotation[H.tailAxis || 'x'] += dt * 42 * this.rotorSpin;
      this.rotorSpin = Math.max(0, this.rotorSpin - dt / T.rotorSpinDown);
    }
  }

  showRings(idx) {
    this.rings.forEach((m, i) => {
      m.visible = idx != null && i >= idx;
      m.material = i === idx ? this.ringMats.now : this.ringMats.next;
    });
  }

  // ------------------------------------------------------------------ kurs akışı
  start(id) {
    const g = this.game;
    const course = courseById(id);
    if (!course || this.run || !this.D || this.flight?.active) return;
    this.resultT = 0;
    this.el.result.hidden = true;
    const W = g.weapons;
    W.refill();
    if (course.weapon && W.owned[course.weapon]) {
      W.switchTo(course.weapon);
      this.fillMag(course.weapon);
    }
    const run = { course, phase: 'count', t: 0, count: TRAINING_DATA.countdown, beep: -1, outT: 0, said: new Set(), live: [], armed: [] };
    this.run = run;
    // Kursun bölgesi hemen görünür (uzaktan başlatılan kurs: hedefler ilk karede de vurulabilsin)
    this.updateZones(this.game.camera.position);
    const set = this.setFor(course);
    if (set) {
      for (const s of set) {
        s.want = 0;
        s.hit = false;
        s.strikes = 0;
        s.used = false;
        s.stance = null;
        s.setCivilian(false);
      }
    }
    switch (course.type) {
      case 'popup':
        run.seq = popupSequence(course, set.length, Math.random, T.stanceGap);
        run.next = 0;
        run.stance = null;
        run.stats = { hits: 0, heads: 0, civilians: 0, shots: 0, strikes: 0, prone: 0, wrong: 0, shown: 0, missed: 0 };
        if (course.heli) {
          const G = this.D.gunner;
          this.boardHeli('gunner', { center: G.center, auto: { alt: G.alt, orbitR: G.orbitR, orbitSec: Infinity, speed: T.gunnerSpeed } });
        }
        break;
      case 'run':
        run.phase = 'ready';
        run.gate = 0;
        break;
      case 'house':
        run.phase = 'ready';
        this.resetHouse();
        run.civ = 0;
        break;
      case 'grenade':
        for (const b of this.bunkers) b.silenced = false;
        W.grenades = course.grenades;
        W.kitFrags = 0;
        g.events.emit('grenades', W.grenades);
        run.bunkers = 0;
        break;
      case 'steel':
        for (const s of this.steelOf(id)) s.hit = false;
        run.hits = [];
        run.shots = 0;
        run.lastMiss = false;
        break;
      case 'plates':
        for (const p of this.plates) p.stand();
        run.shots = 0;
        run.down = 0;
        break;
      case 'rings':
        for (const b of this.boards) {
          b.count = 0;
          b.full = false;
          b.draw();
        }
        run.hits = [];
        run.shots = 0;
        this.setAmmo(course.weapon, course.shots, 0);
        break;
      case 'melee':
        run.phase = 'ready';
        for (const d of this.dummies) d.stand();
        run.down = 0;
        break;
      case 'hard':
        run.hits = [];
        this.setAmmo(course.weapon, 1, course.rockets - 1);
        break;
      case 'fire':
        run.phase = 'ready';
        run.hits = 0;
        run.lineT = -99;
        run.pitT = rand(T.pitEvery[0], T.pitEvery[1]);
        run.mg = { on: true, t: T.mg.burst, shotT: 0, n: 0, hitCd: 0, whizCd: 0, phase: 0, bias: 0, beam: 0, base: 0 };
        if (course.mode === 'sweep') {
          const m = this.guns.dodge;
          const L = this.D.dodge.lane;
          run.mg.base = run.mg.beam = dirToYaw((L.minx + L.maxx) / 2 - m.x, (L.start + L.finish) / 2 - m.z);
          run.mg.t = T.sweep.fire;
        }
        break;
      case 'tank':
      case 'convoy':
        run.phase = 'ready';
        this.parkTank();
        run.stats = { hits: 0, heads: 0, wrecks: 0 };
        if (!this.tank) {
          this.run = null;
          return;
        }
        break;
      case 'heli':
        run.stage = 'rings';
        run.ring = 0;
        break;
    }
    // Araç sahasının enkazları her kursta baştan (önceki kursta imha edilenler yeniden hedef)
    if (FIELD_TYPES.has(course.type) || course.type === 'heli') for (const h of this.hard.field) h.destroyed = false;
    if (course.type === 'hard') for (const h of this.hard.launcher) h.destroyed = false;
    this.radio(fillLine(LINES.start, { course: course.name }));
    this.radio(course.lessons[0], 0.4);
    if (run.phase === 'ready' && LINES.ready[course.type]) this.radio(LINES.ready[course.type], 0.8);
    g.audio.uiClick?.();
    this.showHud();
    this.refreshObjective();
  }

  abort(reason) {
    const g = this.game;
    const run = this.run;
    if (!run) return;
    this.radio(fillLine(LINES.abort, { course: run.course.name, reason }));
    g.events.emit('message', `${run.course.name.toLocaleUpperCase('tr-TR')} YARIDA KALDI`, 'warn');
    this.endRun(false);
  }

  // Kurs bitti (başarılı ya da puanlı süre doldu): değeri kayda işle, madalya ve kredi
  finish(value) {
    const g = this.game;
    const run = this.run;
    if (!run) return;
    const course = run.course;
    const data = this.data;
    const res = recordResult(data[course.id], course, value);
    data[course.id] = res.entry;
    if (res.reward) g.economy?.add(res.reward, `Eğitim: ${course.name}`);
    g.save?.update(null, { now: true });
    const medal = res.medal;
    this.radio(LINES.medal[medal || 'none'].replace('{course}', course.name), 0.2);
    if (res.record && data[course.id].runs > 1) this.radio(LINES.best, 0.6);
    if (medal) g.audio.bonusDone?.();
    this.showResult(course, value, res);
    this.drawSign(course);
    this.endRun(true);
  }

  endRun(done) {
    const g = this.game;
    const run = this.run;
    this.run = null;
    if (!run) return;
    const c = run.course;
    // Kalkan hedefler kısa bir süre yatık kalır, sonra serbest pratik için kalkar
    const set = this.setFor(c);
    if (set) {
      for (const s of set) {
        s.want = 0;
        s.hit = true;
        s.used = false;
        s.resetAt = g.time + T.idleRiseSec;
      }
    }
    if (c.type === 'plates') for (const p of this.plates) p.resetAt = g.time + T.plateResetSec;
    if (c.type === 'melee') for (const d of this.dummies) d.resetAt = g.time + T.plateResetSec;
    if (c.type === 'grenade' || c.type === 'rings' || c.type === 'hard') {
      g.weapons.refill();
      if (c.weapon) this.fillMag(c.weapon);
    }
    if (c.type === 'house') this.houseResetT = T.houseResetSec;
    this.disarmAll();
    if (FIELD_TYPES.has(c.type) && this.tank) {
      this.tank.autopilot = null;
      g.vehicles.lockExit = false;
    }
    if (c.type === 'heli') {
      this.showRings(null);
      this.stopFlight(done);
    }
    // Kapı makinelisi: kurs bitince yapay zekâ pilotu helipiste iner (yarıda kalırsa hemen inilir)
    if (c.heli) {
      if (done && this.flight?.active) this.flight.land();
      else this.stopFlight(false);
    }
    this.el.hud.hidden = true;
    this.el.count.hidden = true;
    this.infoFor = null;
    this.refreshObjective();
  }

  resetHouse() {
    for (const s of this.houseTargets) {
      s.want = 1;
      s.hit = false;
    }
  }

  // ------------------------------------------------------------------ her kare
  update(dt) {
    if (!this.D) return;
    const g = this.game;
    const time = g.time;
    const run = this.run;
    this.updateZones(g.camera.position);
    // Kurs dışında kalkan hedefler ayakta durur (serbest pratik): vurulan devrilir, idleRiseSec/houseResetSec sonra kalkar
    for (const [key, list] of this.popSets) {
      const busy = this.busySet(key);
      for (const s of list) {
        if (!busy) {
          if (s.civilian) s.setCivilian(false);
          if (s.hit && time >= s.resetAt) s.hit = false;
          s.want = s.hit ? 0 : 1;
          // Tank kursunda atış kutusuna döndürülen hedef yattığında asıl yönüne döner
          if (s.yaw !== s.baseYaw && s.up < 0.01) s.face(s.baseYaw);
        }
        s.update(dt, time);
      }
    }
    const platesBusy = run?.course.type === 'plates';
    for (const p of this.plates) {
      if (!platesBusy && p.knocked && time >= p.resetAt) p.stand();
      p.update(dt);
    }
    const knifeBusy = run?.course.type === 'melee';
    for (const d of this.dummies) {
      if (!knifeBusy && d.knocked && time >= d.resetAt) d.stand();
      d.update(dt);
    }
    for (const s of this.houseTargets) s.update(dt, time);
    for (const b of this.bunkers) b.update(dt);
    this.updateHeliProp(dt);
    if (this.houseResetT > 0) {
      this.houseResetT -= dt;
      if (this.houseResetT <= 0 && !this.run) this.resetHouse();
    }
    if (this.resultT > 0) {
      this.resultT -= dt;
      if (this.resultT <= 0) this.el.result.hidden = true;
    }
    this.updateTags();
    this.updateInfo();
    if (!run) return;
    const P = g.player;
    if (!P.alive || P.down) {
      this.abort(LINES.down);
      return;
    }
    // Alan dışı: kısa pay (kapı eşiğinde titreme iptal etmesin)
    const A = this.D[run.course.id].area;
    const out = P.pos.x < A.minx || P.pos.x > A.maxx || P.pos.z < A.minz || P.pos.z > A.maxz || (A.minY != null && P.pos.y < A.minY);
    run.outT = out ? run.outT + dt : 0;
    if (run.outT > T.leaveGrace) {
      this.abort(LINES.leftArea);
      return;
    }
    const c = run.course;
    if (run.phase === 'count') {
      run.t += dt;
      const left = run.count - run.t;
      const n = Math.ceil(left);
      if (n !== run.beep) {
        run.beep = n;
        if (n > 0) g.audio.beep?.(1100, 0.08, 0.22);
      }
      this.el.count.hidden = false;
      this.el.count.textContent = n > 0 ? String(n) : '';
      if (left <= 0) this.go();
      return;
    }
    if (run.phase === 'ready') {
      this.el.count.hidden = true;
      if (c.type === 'run') {
        const S = this.D.obstacle.start;
        if (P.pos.x > S.minx && P.pos.x < S.maxx && P.pos.z < S.line) this.go();
      } else if (c.type === 'house') {
        const E = this.D.house.entry;
        if (P.pos.x > E.minx && P.pos.x < E.maxx && P.pos.z < E.line) this.go();
      } else if (c.type === 'melee') {
        const E = this.D.knife.entry;
        if (P.pos.x > E.minx && P.pos.x < E.maxx && P.pos.z < E.line) this.go();
      } else if (c.type === 'fire') {
        const L = this.D[c.id].lane;
        this.updateFire(dt);
        if (this.run && P.pos.x > L.minx && P.pos.x < L.maxx && P.pos.z < L.start) this.go();
      } else if (FIELD_TYPES.has(c.type)) {
        if (g.vehicles.driving === this.tank) this.go();
      }
      if (this.run) this.showHud();
      return;
    }
    run.t += dt;
    if (c.timeLimit && run.t > c.timeLimit) {
      // Puanlı kursta süre dolunca eldeki puan sayılır; süreli kursta madalya yok
      if (lowerIsBetter(c)) this.abort(LINES.timeUp);
      else this.finish(this.value());
      return;
    }
    switch (c.type) {
      case 'popup':
        this.updatePopup();
        break;
      case 'run':
        this.updateObstacle();
        break;
      case 'house':
        this.updateHouse();
        break;
      case 'grenade':
        this.updateGrenade();
        break;
      case 'steel':
        this.updateSteel();
        break;
      case 'plates':
        if (run.down >= this.plates.length) this.finishAfter(T.finishDelay);
        break;
      case 'rings':
        if (run.shots >= c.shots) this.finishAfter(T.finishDelay);
        break;
      case 'melee':
        if (run.down >= this.dummies.length) this.finishAfter(0.4);
        break;
      case 'hard':
        this.updateHard();
        break;
      case 'fire':
        this.updateFire(dt);
        break;
      case 'tank':
        this.updateTank();
        break;
      case 'convoy':
        this.updateConvoy();
        break;
      case 'heli':
        this.updateHeli();
        break;
    }
    if (this.run) this.showHud();
  }

  // Son hedeften sonra kısa bekleme, sonra sonuç (aynı kurs için bir kez kurulur)
  finishAfter(delay) {
    const run = this.run;
    if (run.t >= (run.endAt ??= run.t + delay)) this.finish(this.value());
  }

  go() {
    const g = this.game;
    const run = this.run;
    const c = run.course;
    run.phase = 'live';
    run.t = 0;
    g.audio.beep?.(1800, 0.25, 0.28);
    this.el.count.hidden = false;
    this.el.count.textContent = LINES.go.toLocaleUpperCase('tr-TR');
    clearTimeout(this.goHide);
    this.goHide = setTimeout(() => {
      if (this.el && this.run?.phase === 'live') this.el.count.hidden = true;
    }, 600);
    // Geri sayımda atılan mermi sayılmaz: kursun mermisi başlangıçta yeniden verilir
    if (c.type === 'rings') this.setAmmo(c.weapon, c.shots, 0);
    if (c.type === 'hard') {
      this.setAmmo(c.weapon, 1, c.rockets - 1);
      for (const h of this.hard.launcher) this.armHard(h);
    }
    if (c.type === 'tank') {
      run.stage = 'gates';
      run.gate = 0;
    }
    if (c.type === 'convoy') {
      run.wp = 0;
      run.routeDone = null;
      this.tank.autopilot = () => this.convoyDrive();
      g.vehicles.lockExit = true;
      for (const h of this.hard.field) this.armHard(h);
      this.radio(LINES.convoyGo, 0.3);
    }
    if (c.type === 'heli') {
      if (!this.boardHeli('pilot')) {
        this.abort(LINES.leftArea);
        return;
      }
      this.showRings(0);
    }
  }

  updatePopup() {
    const g = this.game;
    const run = this.run;
    const c = run.course;
    const slots = this.setFor(c);
    // Atış pozisyonları: sıradaki hedefin duruşu değişince araya girmeden önce eğitmen söyler
    const nx = run.seq[run.next];
    if (nx?.stance && nx.stance !== run.stance && run.t >= nx.t - T.stanceGap + 0.3) {
      run.stance = nx.stance;
      this.radio(LINES.stance[nx.stance], 0, true);
      g.audio.beep?.(1400, 0.12, 0.2);
    }
    while (run.next < run.seq.length && run.seq[run.next].t <= run.t) {
      const e = run.seq[run.next++];
      const s = slots[e.slot];
      s.setCivilian(e.civilian);
      s.want = 1;
      s.hit = false;
      s.strikes = 0;
      s.stance = e.stance || null;
      s.downAt = run.t + c.upTime;
      // Kapı makinelisi: hedef helikoptere döner (dönen hedef düzeneği; uzak yakadaki hedefin arkası görünmesin)
      if (c.heli && this.flight?.active) s.face(dirToYaw(this.flight.pos.x - s.base.x, this.flight.pos.z - s.base.z));
      if (!e.civilian) run.stats.shown++;
      run.live.push(s);
    }
    for (let i = run.live.length - 1; i >= 0; i--) {
      const s = run.live[i];
      if (run.t >= s.downAt || s.hit) {
        if (!s.hit && !s.civilian) run.stats.missed++;
        s.want = 0;
        run.live.splice(i, 1);
      }
    }
    if (run.next >= run.seq.length && !run.live.length) this.finishAfter(T.finishDelay);
  }

  updateObstacle() {
    const g = this.game;
    const run = this.run;
    const P = g.player;
    const O = this.D.obstacle;
    const gate = O.gates[run.gate];
    if (gate) {
      if (P.pos.x > gate.minx && P.pos.x < gate.maxx && P.pos.z > gate.minz && P.pos.z < gate.maxz && (gate.minY == null || P.pos.y >= gate.minY)) {
        run.gate++;
        g.audio.beep?.(1500, 0.05, 0.16);
      } else if (gate.hint && !run.said.has(gate.hint)) {
        const h = O.hints[gate.hint];
        if (Math.hypot(P.pos.x - h.x, P.pos.z - h.z) < 3.5 && !(gate.hint === 'crawl' ? P.prone : P.crouched || P.prone)) {
          run.said.add(gate.hint);
          this.radio(LINES[gate.hint], 0, true);
        }
      }
      return;
    }
    const F = O.finish;
    if (P.pos.x > F.minx && P.pos.x < F.maxx && P.pos.z > F.line) this.finish(+run.t.toFixed(2));
  }

  updateHouse() {
    const P = this.game.player;
    const X = this.D.house.exit;
    if (P.pos.x > X.minx && P.pos.x < X.maxx && P.pos.z < X.line) this.finish(this.value());
  }

  updateGrenade() {
    const g = this.game;
    const run = this.run;
    if (run.bunkers >= this.bunkers.length) {
      this.finishAfter(T.finishDelay);
      return;
    }
    const W = g.weapons;
    const flying = g.grenades.list.some((n) => n.owner === 'player' && n.kind === 'frag');
    if (W.grenades <= 0 && !flying && W.state !== 'cooking' && W.state !== 'throwing') this.finishAfter(1.2);
    else run.endAt = undefined;
  }

  updateSteel() {
    const run = this.run;
    const all = run.hits.length >= this.steelOf(run.course.id).length;
    if (all || run.shots >= run.course.shots) this.finishAfter(all ? T.finishDelay : 1.2);
  }

  // Bazuka: üç araç imha ya da roket bitti (uçan roket yokken)
  updateHard() {
    const g = this.game;
    const run = this.run;
    const all = run.armed.every((h) => h.destroyed);
    const flying = g.grenades.rockets.some((r) => r.owner === 'player');
    if (all || (this.ammoLeft(run.course.weapon) <= 0 && !flying)) this.finishAfter(all ? T.finishDelay : 1.2);
    else run.endAt = undefined;
  }

  // Canlı ateş: sürünme şeridinde iki makineli baş hizasından, ilerleme alanında süpüren makineli. Hasar yok, isabet
  // süreye ceza; mermi izi, namlu alevi, ses ve vızıltı gerçek
  updateFire(dt) {
    const g = this.game;
    const run = this.run;
    const c = run.course;
    const D = this.D[c.id];
    const P = g.player;
    const M = T.mg;
    const S = T.sweep;
    const mg = run.mg;
    const sweep = c.mode === 'sweep';
    const live = run.phase === 'live';
    mg.t -= dt;
    if (mg.t <= 0) {
      mg.on = !mg.on;
      mg.t = sweep ? (mg.on ? S.fire : S.pause) * rand(0.85, 1.15) : (mg.on ? M.burst : M.pause) * rand(0.8, 1.2);
      // İlerleme: ilk aralıkta eğitmen "koş" der (ateş kesildiği an siperden çık)
      if (!mg.on && sweep && live && !run.saidRun) {
        run.saidRun = true;
        this.radio(LINES.runNow, 0, true);
      }
    }
    mg.hitCd -= dt;
    mg.whizCd -= dt;
    const L = D.lane;
    const inLane = P.pos.x > L.minx && P.pos.x < L.maxx && P.pos.z < L.start && P.pos.z > L.finish;
    // Bitiş: şeridin sonundaki yeşil çizgi
    if (live && P.pos.x > L.minx && P.pos.x < L.maxx && P.pos.z <= L.finish) {
      this.finish(this.value());
      return;
    }
    const head = P.headPos(_e);
    const muzzle = sweep ? this.guns.dodge : this.guns.crawl[mg.n % this.guns.crawl.length];
    if (sweep) {
      // Süpürme: tabana göre ±amp salınım, merkez oyuncuya doğru yavaşça kayar
      const pb = dirToYaw(P.pos.x - muzzle.x, P.pos.z - muzzle.z);
      const rel = clamp(angleDiff(mg.base, pb), -S.amp * 1.6, S.amp * 1.6);
      mg.bias += clamp(rel - mg.bias, -S.track * dt, S.track * dt);
      mg.phase += (dt * Math.PI * 2) / S.period;
      mg.beam = mg.base + mg.bias + S.amp * Math.sin(mg.phase);
    } else if (live) {
      // Sürünme: şeridin iki yanında çukur patlamaları (yalnız görüntü ve sarsıntı)
      run.pitT -= dt;
      if (run.pitT <= 0) {
        run.pitT = rand(T.pitEvery[0], T.pitEvery[1]);
        const pit = D.pits[(Math.random() * D.pits.length) | 0];
        g.effects.explosion(pit, 0.7);
        g.effects.blastChunks?.(pit, 0.6, 'sand', false);
        g.audio.explosion(pit, 0.6);
        const d = dist2(pit, P.pos);
        if (d < 12) P.shake(0.4 * (1 - d / 12));
      }
    }
    if (!mg.on) return;
    mg.shotT -= dt;
    while (mg.shotT <= 0) {
      mg.shotT += M.interval;
      this.mgRound(run, sweep, head);
    }
    // İsabet: sürünmede yüzüstü olmayan herkes, ilerlemede hüzmenin içinde ve başı görünen
    if (!live || !inLane || mg.hitCd > 0) return;
    const gun = sweep ? this.guns.dodge : muzzle;
    let hit = false;
    if (sweep) {
      const pb = dirToYaw(head.x - gun.x, head.z - gun.z);
      const dist = dist2(head, gun);
      hit = Math.abs(angleDiff(mg.beam, pb)) < S.half + Math.atan2(0.3, dist) && g.world.lineOfSight(gun, head);
    } else hit = !P.prone;
    if (hit) this.fireHit(run, gun);
  }

  // Tek makineli mermisi: iz, alev, ses (her soundEvery'de), vızıltı (oyuncunun başına yakın geçerse)
  mgRound(run, sweep, head) {
    const g = this.game;
    const M = T.mg;
    const mg = run.mg;
    const n = mg.n++;
    let start;
    if (sweep) {
      start = this.guns.dodge;
      const P = g.player;
      const yaw = mg.beam + rand(-T.sweep.half, T.sweep.half);
      const d = clamp(dist2(P.pos, start), 8, 70);
      _d.set(-Math.sin(yaw) * d, rand(0.4, 1.8) - start.y, -Math.cos(yaw) * d).normalize();
      const wh = g.world.raycast(start, _d, M.range, _whHit);
      _o.copy(start).addScaledVector(_d, wh ? wh.dist : M.range);
      if (wh && n % 3 === 0) {
        g.effects.impact(_o, wh.normal, wh.surface, 0.7, false);
        if (n % 6 === 0) g.audio.impact(wh.surface, _o);
      }
    } else {
      start = this.guns.crawl[n % this.guns.crawl.length];
      const L = this.D.crawl.lane;
      const hs = M.heights;
      _o.set(rand(L.minx + 0.5, L.maxx - 0.5), hs[(Math.random() * hs.length) | 0] + rand(-0.12, 0.12), L.start + 8);
      _d.subVectors(_o, start).normalize();
      // Şeridin ortasında yere sekme tozu: mermi alçaktan geçiyor
      if (n % T.dustEvery === 0) {
        _w.set(rand(L.minx + 1, L.maxx - 1), 0.02, rand(L.finish, L.start));
        g.effects.impact(_w, _n.set(0, 1, 0), 'sand', 0.6, false);
      }
    }
    if (n % 2 === 0) g.effects.enemyMuzzle(start, _d);
    if (n % M.tracerEvery === 0) g.effects.tracer(start, _o, T.tracerSpeed, 0.03);
    if (n % M.soundEvery === 0) g.audio.gunshot('enemyHmg', start);
    // Vızıltı: merminin doğrusuna başın uzaklığı
    if (mg.whizCd <= 0) {
      _w.subVectors(head, start);
      const len = start.distanceTo(_o);
      const t = clamp(_w.dot(_d), 0, len);
      _w.copy(start).addScaledVector(_d, t);
      const miss = _w.distanceTo(head);
      if (miss < M.whizDist) {
        mg.whizCd = T.whizGap;
        const yaw = g.player.yaw;
        const pan = clamp(((_w.x - head.x) * Math.cos(yaw) - (_w.z - head.z) * Math.sin(yaw)) / M.whizDist, -1, 1);
        g.audio.whiz(pan);
      }
    }
  }

  fireHit(run, from) {
    const g = this.game;
    const P = g.player;
    run.hits++;
    run.mg.hitCd = T.mg.hitCooldown;
    P.shake(0.55);
    g.events.emit('damageDir', Math.atan2(from.x - P.pos.x, from.z - P.pos.z));
    g.audio.hurt();
    const cam = g.camera;
    cam.getWorldDirection(_w);
    _v.copy(cam.position).addScaledVector(_w, 2.5);
    g.hud.damageNumber(_v, 0, false, `VURULDUN +${run.course.penalty.hit} SN`);
    if (g.time - run.lineT > T.hitLineSec) {
      run.lineT = g.time;
      this.radio(LINES.hit, 0, true);
    }
  }

  // Tank sürüşü: kapılar → atış kutusunda dur (hedefler açılır) → hepsi vurulunca parka
  updateTank() {
    const g = this.game;
    const run = this.run;
    const tk = this.tank;
    const D = this.D.tank;
    if (g.vehicles.driving !== tk) {
      this.abort(LINES.leftVehicle);
      return;
    }
    if (run.stage === 'gates') {
      if (dist2(tk.pos, D.gates[run.gate]) < D.gateR) {
        run.gate++;
        g.audio.beep?.(1500, 0.06, 0.18);
        if (run.gate >= D.gates.length) run.stage = 'fire';
      }
    } else if (run.stage === 'fire') {
      if (!run.fireArmed) {
        if (dist2(tk.pos, D.fire.pos) < D.fire.r && Math.abs(tk.vel) < T.stopSpeed) {
          run.fireArmed = true;
          const field = this.popSets.get('field');
          for (const i of D.coax) {
            const s = field[i];
            s.face(dirToYaw(D.fire.pos.x - s.base.x, D.fire.pos.z - s.base.z));
            s.want = 1;
            s.hit = false;
            run.live.push(s);
          }
          for (const i of D.wrecks) this.armHard(this.hard.field[i]);
          this.radio(LINES.fireBox, 0, true);
          g.audio.beep?.(1800, 0.2, 0.24);
        }
      } else if (run.live.every((s) => s.hit) && run.armed.every((h) => h.destroyed)) {
        run.stage = 'park';
        this.radio(LINES.park, 0.4);
      }
    } else if (run.stage === 'park') {
      if (dist2(tk.pos, D.park) < D.parkR && Math.abs(tk.vel) < T.stopSpeed) this.finish(+run.t.toFixed(2));
    }
  }

  // Zırhlı konvoy: tank yolu kendisi gider; yaklaştığı ve ona dönük siluet bir kez kalkar
  updateConvoy() {
    const g = this.game;
    const run = this.run;
    const c = run.course;
    const tk = this.tank;
    if (g.vehicles.driving !== tk) {
      this.abort(LINES.leftVehicle);
      return;
    }
    for (const s of this.popSets.get('field')) {
      if (s.used || dist2(s.base, tk.pos) > c.range || s.facing(tk.pos) < T.convoy.face) continue;
      s.used = true;
      s.want = 1;
      s.hit = false;
      s.downAt = run.t + c.upTime;
      run.live.push(s);
    }
    for (let i = run.live.length - 1; i >= 0; i--) {
      const s = run.live[i];
      if (run.t >= s.downAt || s.hit) {
        s.want = 0;
        run.live.splice(i, 1);
      }
    }
    if (run.routeDone != null && !run.live.length) this.finishAfter(T.finishDelay);
  }

  // Helikopter pilotu: halkalar → burun roketleriyle iki araç → helipiste iniş
  updateHeli() {
    const g = this.game;
    const run = this.run;
    const f = this.flight;
    const D = this.D.heli;
    if (!f?.active) {
      this.abort(LINES.leftArea);
      return;
    }
    if (run.stage === 'rings') {
      if (f.pos.distanceTo(D.rings[run.ring]) < D.ringR) {
        run.ring++;
        g.audio.beep?.(1600, 0.08, 0.22);
        if (run.ring >= D.rings.length) {
          run.stage = 'rockets';
          this.showRings(null);
          for (const i of D.wrecks) this.armHard(this.hard.field[i]);
          this.radio(LINES.ringsDone, 0, true);
        } else this.showRings(run.ring);
      }
    } else if (run.stage === 'rockets') {
      if (run.armed.every((h) => h.destroyed)) {
        run.stage = 'land';
        this.radio(LINES.land, 0.4);
      }
    } else if (run.stage === 'land') {
      const pad = D.pad;
      if (dist2(f.pos, pad.pos) < pad.r && f.pos.y < pad.y + HELI.clearance + T.heliLand.height && f.vel.length() < T.heliLand.speed) {
        this.finish(+run.t.toFixed(2));
      }
    }
  }

  value() {
    const run = this.run;
    const c = run.course;
    switch (c.type) {
      case 'popup':
        return popupScore(c, run.stats);
      case 'house': {
        const missed = this.houseTargets.filter((s) => !s.civilian && !s.hit).length;
        return houseTime(c, { time: run.t, civilians: run.civ, missed });
      }
      case 'grenade':
        return grenadeScore(c, { bunkers: run.bunkers, used: c.grenades - this.game.weapons.grenades, total: this.bunkers.length });
      case 'steel':
        return steelScore(c, run.hits);
      case 'plates':
        return platesTime(c, { time: run.t, shots: run.shots, targets: this.plates.length });
      case 'rings':
        return ringScore(c, run.hits);
      case 'hard':
        return hardScore(c, { hits: run.hits, spare: this.ammoLeft(c.weapon), total: run.armed.length });
      case 'fire':
        return fireTime(c, { time: run.t, hits: run.hits });
      case 'convoy':
        return convoyScore(c, run.stats);
      default:
        return +run.t.toFixed(2);
    }
  }

  // ------------------------------------------------------------------ mermi, bıçak ve patlama
  // weapons.trace (tank ve kapı makinelisi de): dünyadan/düşmandan önce gelen hedef isabeti
  raycast(o, d, maxD) {
    if (!this.D) return null;
    let best = null;
    const consider = (target, kind, h, surface) => {
      if (!h || (best && h.dist >= best.dist)) return;
      best = { target, kind, point: h.point, dist: h.dist, head: !!h.head, normal: h.normal || _n.copy(d).negate().clone(), surface, ring: h.ring, u: h.u, v: h.v };
    };
    const lim = () => (best ? best.dist : maxD);
    const run = this.run;
    if (run?.phase === 'live') for (const s of run.live) consider(s, 'pop', s.raycast(o, d, lim()), 'wood');
    for (const [key, list] of this.popSets) {
      if (this.busySet(key)) continue;
      for (const s of list) if (!s.hit) consider(s, 'idle', s.raycast(o, d, lim()), 'wood');
    }
    for (const s of this.houseTargets) {
      if (s.hit && !s.civilian) continue;
      consider(s, 'house', s.raycast(o, d, lim()), 'wood');
    }
    for (const p of this.plates) consider(p, 'plate', p.raycast(o, d, lim()), 'metal');
    for (const b of this.boards) consider(b, 'ring', b.raycast(o, d, lim()), 'wood');
    for (const s of this.steel) consider(s, 'steel', s.raycast(o, d, lim()), 'metal');
    return best;
  }

  // Bir atışın (pompalıda saçma başına) isabeti; aynı atışta aynı hedef bir kez sayılır. Dönüş: isabet işareti türü
  onHit(hit, shotId) {
    const g = this.game;
    const t = hit.target;
    if (t.lastShot === shotId) return null;
    t.lastShot = shotId;
    const run = this.run;
    const live = run?.phase === 'live';
    const c = run?.course;
    if (hit.kind === 'steel') {
      // Çeliğin "dıng"ı mesafeden gecikmeli (ses hızı)
      const delay = hit.dist / T.ringSpeed;
      setTimeout(() => g.audio.steelRing?.(hit.dist), delay * 1000);
      if (live && c.type === 'steel' && t.course === c.id && !t.hit) {
        t.hit = true;
        run.hits.push({ dist: t.dist, first: !run.lastMiss });
        this.shotHit = true;
        const pts = steelScore(c, [run.hits[run.hits.length - 1]]);
        g.hud.damageNumber(hit.point, pts, false, `+${pts} · ${t.dist} m`);
      } else if (live) this.shotHit = true;
      return 'hit';
    }
    if (hit.kind === 'plate') {
      if (!t.knock(g.player.pos.x, g.player.pos.z)) return null;
      g.audio.steelRing?.(hit.dist);
      if (live && c.type === 'plates') {
        run.down++;
        g.hud.damageNumber(hit.point, 0, false, `${run.down}/${this.plates.length}`);
        return 'kill';
      }
      t.resetAt = g.time + T.plateResetSec;
      return 'hit';
    }
    if (hit.kind === 'ring') {
      t.hole(hit.u, hit.v);
      if (live && c.type === 'rings') {
        this.shotHit = true;
        if (t.count >= c.perBoard) {
          if (!t.full) {
            t.full = true;
            this.radio(LINES.boardFull, 0, true);
          }
          return 'hit';
        }
        t.count++;
        run.hits.push({ ring: hit.ring, mult: t.mult });
        const pts = Math.round(hit.ring * c.points.ring * t.mult);
        g.hud.damageNumber(hit.point, pts, hit.ring >= 9, hit.ring ? `${hit.ring} · +${pts}` : 'DIŞ');
      }
      return hit.ring >= 9 ? 'head' : 'hit';
    }
    if (t.civilian) {
      if (live && !t.hit) {
        t.hit = true;
        if (c.type === 'popup') run.stats.civilians++;
        else if (c.type === 'house') run.civ++;
        this.radio(LINES.civilian, 0, true);
        g.hud.damageNumber(hit.point, 0, false, 'SİVİL');
        g.audio.hitmarker?.('armor');
      }
      return null;
    }
    if (hit.kind === 'pop') {
      if (!live || t.hit || !run.live.includes(t)) return null;
      return this.popHit(run, t, hit);
    }
    if (hit.kind === 'idle') {
      t.hit = true;
      t.resetAt = g.time + T.houseResetSec;
      return hit.head ? 'head' : 'hit';
    }
    if (hit.kind === 'house') {
      if (t.hit) return null;
      t.hit = true;
      t.want = 0;
      // Kurs dışında da devrilir (ısınma); evin hedefleri sonra kalkar
      if (!run) this.houseResetT = T.houseResetSec;
      return hit.head ? 'head' : 'hit';
    }
    return null;
  }

  // Kurstaki kalkan hedefe isabet: çift atış (needHits), duruş şartı, yüzüstü eki; tank/konvoy hedefleri
  popHit(run, t, hit) {
    const g = this.game;
    const c = run.course;
    const P = c.points;
    if (c.type === 'tank') {
      t.hit = true;
      t.want = 0;
      g.hud.damageNumber(hit.point, 0, false, 'İSABET');
      return 'kill';
    }
    if (c.type === 'convoy') {
      t.hit = true;
      run.stats.hits++;
      if (hit.head) run.stats.heads++;
      g.hud.damageNumber(hit.point, P.hit + (hit.head ? P.head : 0), hit.head, null);
      return hit.head ? 'head' : 'hit';
    }
    const st = run.stats;
    st.strikes++;
    const need = c.needHits || 1;
    t.strikes++;
    if (t.strikes < need) {
      g.hud.damageNumber(hit.point, 0, false, `${t.strikes}/${need}`);
      return 'hit';
    }
    t.hit = true;
    if (t.stance && t.stance !== this.stanceNow()) {
      st.wrong++;
      g.hud.damageNumber(hit.point, 0, false, `DURUŞ! ${STANCE_NAMES[t.stance]}`);
      if (g.time - (run.wrongT ?? -99) > T.wrongLineSec) {
        run.wrongT = g.time;
        this.radio(LINES.wrongStance, 0, true);
      }
      return null;
    }
    st.hits++;
    if (hit.head) st.heads++;
    // Ağır makineli kursu: yüzüstü atışa ek puan
    const prone = !!P.prone && g.player.prone;
    if (prone) st.prone++;
    this.shotHit = true;
    g.hud.damageNumber(hit.point, P.hit + (hit.head ? P.head : 0) + (prone ? P.prone : 0), hit.head, prone ? `+${P.hit + (hit.head ? P.head : 0) + P.prone} · YÜZÜSTÜ` : null);
    return hit.head ? 'head' : 'hit';
  }

  // weapons.updateMelee: düşman yoksa önündeki ayaktaki bıçak mankeni devrilir. Dönüş: { point, surface, kind } | null
  meleeHit(o, fwd, range) {
    if (!this.D || !this.dummies.length) return null;
    const g = this.game;
    const reach = range + T.knifeReach;
    const fl = Math.hypot(fwd.x, fwd.z) || 1;
    let best = null;
    let bd = reach;
    for (const k of this.dummies) {
      if (k.knocked) continue;
      const dx = k.pos.x - o.x;
      const dz = k.pos.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d >= bd || d < 1e-3) continue;
      if ((dx * fwd.x + dz * fwd.z) / (d * fl) < T.knifeCone) continue;
      best = k;
      bd = d;
    }
    if (!best) return null;
    best.knock(o.x, o.z);
    const run = this.run;
    let kind = 'hit';
    const point = _w.set(best.pos.x, 1.25, best.pos.z);
    if (run?.phase === 'live' && run.course.type === 'melee') {
      run.down++;
      kind = 'kill';
      g.hud.damageNumber(point, 0, false, `${run.down}/${this.dummies.length}`);
    } else best.resetAt = g.time + T.plateResetSec;
    return { point, surface: 'sandbag', kind };
  }

  // 'fired' olayı (weapons.fire sonu): kursta atılan mermi; keskin nişancıda ıska izi
  onShot() {
    const run = this.run;
    if (!run || run.phase !== 'live') {
      this.shotHit = false;
      return;
    }
    const type = run.course.type;
    if (type === 'popup') run.stats.shots++;
    if (type === 'plates' || type === 'rings') run.shots++;
    if (type === 'steel') {
      run.shots++;
      run.lastMiss = !this.shotHit;
    }
    this.shotHit = false;
  }

  // Oyuncunun patlaması: el bombası kursunda sığınak (yalnız 'frag'), roket/top silahlanan zırhlı hedefleri
  onExplosion(pos, owner, source) {
    const g = this.game;
    const run = this.run;
    if (!run || run.phase !== 'live' || owner !== 'player') return;
    const c = run.course;
    if (c.type === 'grenade') {
      if (source !== 'frag') return;
      const R = c.radius;
      for (const b of this.bunkers) {
        if (b.silenced || Math.hypot(pos.x - b.pos.x, pos.z - b.pos.z) > R || pos.y > 3) continue;
        b.silenced = true;
        run.bunkers++;
        g.hud.damageNumber(_w.set(b.pos.x, 1.6, b.pos.z), c.points.bunker, false, `+${c.points.bunker} · SIĞINAK`);
        g.audio.hitmarker?.('kill');
      }
      return;
    }
    if (source !== 'rocket') return;
    for (const h of run.armed) {
      if (h.destroyed || !h.near(pos, T.hardRadius)) continue;
      this.destroyHard(h);
      const at = h.top(_w);
      if (c.type === 'hard') {
        run.hits.push({ dist: h.dist });
        const pts = c.points.hit + Math.round(h.dist * c.points.perMeter);
        g.hud.damageNumber(at, pts, false, `+${pts} · ${h.dist} m`);
      } else if (c.type === 'convoy') {
        run.stats.wrecks++;
        g.hud.damageNumber(at, c.points.wreck, false, `+${c.points.wreck} · İMHA`);
      } else g.hud.damageNumber(at, 0, false, 'İMHA');
      g.events.emit('hitmarker', 'kill');
      g.audio.hitmarker?.('kill');
    }
  }

  // ------------------------------------------------------------------ arayüz
  marker() {
    const run = this.run;
    if (!this.D) return null;
    const D = this.D;
    if (run) {
      const c = run.course;
      // Silahlanmış zırhlı hedefler (işaret dumanı da var): hepsi birden
      const armed = run.armed.filter((h) => !h.destroyed);
      if (armed.length && !(c.type === 'tank' && run.stage !== 'fire')) {
        _markList.length = 0;
        armed.forEach((h, i) => i < _marks.length && _markList.push(h.top(_marks[i]).setY(h.half[1] + 1.5)));
        return _markList;
      }
      if (c.type === 'run') {
        const gate = D.obstacle.gates[run.gate];
        if (gate) return _o.set((gate.minx + gate.maxx) / 2, 0, (gate.minz + gate.maxz) / 2);
        const F = D.obstacle.finish;
        return _o.set((F.minx + F.maxx) / 2, 0, F.line);
      }
      if (c.type === 'house') {
        if (run.phase === 'ready') return _o.set((D.house.entry.minx + D.house.entry.maxx) / 2, 0, D.house.entry.line);
        if (this.houseTargets.every((s) => s.civilian || s.hit)) return _o.set((D.house.exit.minx + D.house.exit.maxx) / 2, 0, D.house.exit.line);
        return null;
      }
      if (c.type === 'melee' && run.phase === 'ready') return _o.set((D.knife.entry.minx + D.knife.entry.maxx) / 2, 0, D.knife.entry.line);
      if (c.type === 'fire') {
        const L = D[c.id].lane;
        return _o.set((L.minx + L.maxx) / 2, 0, run.phase === 'ready' ? L.start : L.finish);
      }
      if (FIELD_TYPES.has(c.type)) {
        if (run.phase === 'ready' && this.tank) return _o.copy(this.tank.pos).setY(2.5);
        if (c.type === 'tank') {
          if (run.stage === 'gates') return _o.copy(D.tank.gates[run.gate]).setY(1);
          if (run.stage === 'fire') return run.fireArmed ? null : _o.copy(D.tank.fire.pos);
          return _o.copy(D.tank.park);
        }
        return null;
      }
      if (c.type === 'heli') {
        if (run.stage === 'rings') return _o.copy(D.heli.rings[run.ring]);
        if (run.stage === 'land') return _o.copy(D.heli.pad.pos);
        return null;
      }
      return null;
    }
    // Boştayken: madalyası olmayan en yakın kurs
    const P = this.game.player.pos;
    let best = null;
    let bd = Infinity;
    for (const c of COURSES) {
      if (this.data[c.id]?.medal) continue;
      const st = D.stations[c.id];
      const d = Math.hypot(st.pos.x - P.x, st.pos.z - P.z);
      if (d < bd) {
        bd = d;
        best = st;
      }
    }
    return best && bd > 4 ? _d.set(best.pos.x, best.pos.y, best.pos.z) : null;
  }

  // Hedef panelinin alt satırı: kurstayken kursun adı, boştayken madalya özeti
  objectiveDetail() {
    if (this.run) return `${this.run.course.name} kursunda`;
    const s = trainingSummary(this.data);
    const medals = s.done ? ` · ${s.gold} altın, ${s.silver} gümüş, ${s.bronze} bronz` : ` · panoya yaklaş, ${interactKey(this.game)} ile başlat`;
    return `Madalya ${s.done}/${s.total}${medals}`;
  }

  refreshObjective() {
    const m = this.game.mission;
    if (m?.objectives?.[0]?.id !== 'range') return;
    this.game.events.emit('objective', m.currentText());
  }

  hudText(run) {
    const c = run.course;
    const live = run.phase === 'live';
    const score = () => (live ? this.value().toLocaleString('tr-TR') : '0');
    switch (c.type) {
      case 'popup': {
        const st = run.stats;
        let sub = `Hedef ${Math.min(run.next || 0, run.seq.length)}/${run.seq.length} · İsabet ${st.hits}`;
        if (st.civilians) sub += ` · Sivil ${st.civilians}`;
        if (c.stances) sub += ` · Duruş ${STANCE_NAMES[run.stance] || '—'}${st.wrong ? ` · Yanlış ${st.wrong}` : ''}`;
        if (c.points.prone) sub += ` · Yüzüstü ${st.prone}`;
        return [score(), sub];
      }
      case 'run': {
        const gate = this.D.obstacle.gates[run.gate];
        return [live ? fmtClock(run.t) : 'HAZIR', live ? (gate ? `Kapı ${run.gate + 1}/${this.D.obstacle.gates.length} · ${gate.label}` : 'Bitiş çizgisine koş') : 'Başlangıç çizgisini geç'];
      }
      case 'house': {
        const left = this.houseTargets.filter((s) => !s.civilian && !s.hit).length;
        return [live ? fmtClock(run.t) : 'HAZIR', live ? `Kalan düşman ${left}${run.civ ? ` · Sivil ${run.civ}` : ''}` : 'Kapıdan gir'];
      }
      case 'grenade':
        return [score(), `Sığınak ${run.bunkers}/${this.bunkers.length} · Bomba ${this.game.weapons.grenades}`];
      case 'steel':
        return [score(), `Çelik ${run.hits.length}/${this.steelOf(c.id).length} · Mermi ${Math.max(0, c.shots - run.shots)}`];
      case 'plates':
        return [fmtClock(live ? run.t : 0), `Plaka ${run.down}/${this.plates.length} · Fişek ${run.shots}`];
      case 'rings':
        return [score(), `Mermi ${Math.max(0, c.shots - run.shots)} · Levha ${this.boards.map((b) => b.count).join(' / ')}`];
      case 'melee':
        return [live ? fmtClock(run.t) : 'HAZIR', live ? `Manken ${run.down}/${this.dummies.length}` : 'Avlu kapısından gir'];
      case 'hard':
        return [score(), `Araç ${run.hits.length}/${run.armed.length} · Roket ${this.ammoLeft(c.weapon)}`];
      case 'fire': {
        if (!live) return ['HAZIR', 'Kırmızı çizgiyi geç'];
        const pen = run.hits ? ` (+${run.hits * c.penalty.hit} sn)` : '';
        return [fmtClock(this.value()), `İsabet ${run.hits}${pen} · ${run.mg.on ? 'ATEŞ!' : 'ARA'}`];
      }
      case 'tank': {
        if (!live) return ['BİN', 'Eğitim tankına bin'];
        const D = this.D.tank;
        const sub =
          run.stage === 'gates'
            ? `Kapı ${run.gate + 1}/${D.gates.length}`
            : run.stage === 'fire'
              ? run.fireArmed
                ? `Araç ${run.armed.filter((h) => h.destroyed).length}/${run.armed.length} · Siluet ${run.live.filter((s) => s.hit).length}/${run.live.length}`
                : 'Atış kutusunda dur'
              : 'Parka dön ve dur';
        return [fmtClock(run.t), sub];
      }
      case 'convoy':
        if (!live) return ['BİN', 'Eğitim tankına bin'];
        return [score(), `Siluet ${run.stats.hits} · Araç ${run.stats.wrecks}/${run.armed.length}`];
      case 'heli': {
        const D = this.D.heli;
        const sub = run.stage === 'rings' ? `Halka ${run.ring + 1}/${D.rings.length}` : run.stage === 'rockets' ? `Araç ${run.armed.filter((h) => h.destroyed).length}/${run.armed.length} · burun roketi` : 'Helipiste in';
        return [fmtClock(live ? run.t : 0), live ? sub : 'Kalkışa hazırlan'];
      }
      default:
        return ['', ''];
    }
  }

  showHud() {
    const run = this.run;
    const el = this.el.hud;
    if (!run) return;
    el.hidden = false;
    const c = run.course;
    let [main, sub] = this.hudText(run);
    if (c.timeLimit && run.phase === 'live') sub += ` · Süre ${Math.max(0, Math.ceil(c.timeLimit - run.t))} sn`;
    if (el.dataset.c !== c.id) {
      el.dataset.c = c.id;
      el.replaceChildren();
      for (const cls of ['thName', 'thMain', 'thSub']) {
        const d = document.createElement('div');
        d.className = cls;
        el.appendChild(d);
      }
      el.children[0].textContent = c.name.toLocaleUpperCase('tr-TR');
    }
    el.children[1].textContent = main;
    el.children[2].textContent = sub;
  }

  showResult(course, value, res) {
    const el = this.el.result;
    el.replaceChildren();
    const medal = res.medal;
    el.className = medal ? `panel ${medal}` : 'panel';
    const mk = (cls, text, tag = 'div') => {
      const d = document.createElement(tag);
      d.className = cls;
      d.textContent = text;
      el.appendChild(d);
      return d;
    };
    mk('tcMedal', medal ? MEDAL_NAMES[medal] : 'MADALYA YOK');
    mk('tcCourse', course.name.toLocaleUpperCase('tr-TR'));
    mk('tcValue', formatValue(course, value));
    const rec = this.data[course.id];
    mk('tcBest', res.record ? 'YENİ REKOR' : `Rekor ${formatValue(course, rec.best)}`);
    if (res.reward) mk('tcReward', `+${res.reward.toLocaleString('tr-TR')} KR`);
    // Bir sonraki madalya için hedef
    const next = MEDALS.find((m) => medalRank(m) > medalRank(medal));
    if (next) mk('tcNext', `${MEDAL_NAMES[next]} için: ${lowerIsBetter(course) ? '≤' : '≥'} ${formatValue(course, course.medals[next])}`);
    mk('tcTip', course.lessons[Math.floor(Math.random() * course.lessons.length)]);
    el.hidden = false;
    this.resultT = T.resultSec;
  }
}
