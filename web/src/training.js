// Eğitim Merkezi'nin oyun tarafı (kullanıcı isteği "yeni poligon … eğitici, oyuna hazırlık ve profesyonelleştiren"):
// kurs panoları (etkileşim tuşuyla başlar), kalkan siluetler, baskın evi hedefleri, el bombası sığınakları, çelik hedefler, eğitmen
// telsizi, süre/puan göstergesi, madalya ve rekor (save.data.training). Saf kurallar trainingRules.js'te; yerler
// maps/training.js'te. Hedefler çarpışma dünyasında değil: mermi weapons.trace → raycast ile buraya sorar.
import * as THREE from 'three';
import { TRAINING as T } from './config.js';
import { cloneStaticProp } from './staticProps.js';
import { BINDINGS, keyName } from './input.js';
import {
  COURSES, TRAINING_DATA, courseById, popupScore, houseTime, grenadeScore, steelScore, popupSequence, recordResult,
  trainingSummary, formatValue, fillLine, MEDAL_NAMES, lowerIsBetter, normalizeTraining, MEDALS, medalRank,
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
const MEDAL_COLORS = { gold: '#e8c46a', silver: '#cfd6dc', bronze: '#c98a52' };
const COURSE_ICONS = { popup: '◎', run: '➜', house: '⌂', grenade: '✸', steel: '⊕' };

const _ray = new THREE.Raycaster();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _n = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _proj = {};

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

// Kalkan/duran kâğıt siluet: kök (yer, atıcıya dönük) → menteşe → model. Yatık = arkaya devrilmiş (tümseğin ardında)
class Silhouette {
  constructor(parent, pos, yaw, { scale, hinge, stand = false, civilian = false }) {
    this.root = new THREE.Group();
    this.root.position.set(pos.x, 0, pos.z);
    this.root.rotation.y = yaw;
    this.hinge = new THREE.Group();
    this.hinge.position.y = hinge;
    this.root.add(this.hinge);
    let model = cloneStaticProp('trSilhouette');
    if (!model) {
      fallbackMat ||= new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
      model = new THREE.Mesh(new THREE.BoxGeometry(0.9, SIL_H, 0.02).translate(0, SIL_H / 2, 0), fallbackMat);
      model.castShadow = true;
    }
    model.scale.setScalar(scale);
    this.hinge.add(model);
    if (stand) {
      // Ayak: direk ve taban yerinde kalır, yalnız kâğıt menteşede devrilir
      poleMat ||= new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6, metalness: 0.3 });
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.06, hinge, 0.06).translate(0, hinge / 2, 0.03), poleMat);
      pole.castShadow = true;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5).translate(0, 0.025, 0), poleMat);
      this.root.add(pole, foot);
    }
    this.meshes = [];
    model.traverse((o) => o.isMesh && this.meshes.push(o));
    this.baseMats = this.meshes.map((m) => m.material);
    this.height = SIL_H * scale;
    this.up = 0;
    this.want = 0;
    this.civilian = false;
    this.hit = false;
    this.setCivilian(civilian);
    this.update(0);
    parent.add(this.root);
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

  update(dt) {
    const k = T.popRate * dt;
    this.up = this.want > this.up ? Math.min(this.want, this.up + k) : Math.max(this.want, this.up - k);
    const e = this.up * this.up * (3 - 2 * this.up);
    this.hinge.rotation.x = (1 - e) * (Math.PI / 2);
    this.root.visible = this.up > 0.001 || this.keepVisible;
  }

  // Mermi ışını (dünya) → isabet ya da null. Kâğıdın saydam yeri sayılmaz
  raycast(o, d, maxD) {
    if (!this.standing) return null;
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

// Çelik hedef (görünüm haritada örnek ağı): analitik vuruş yüzeyi, isabette kıvılcım + gecikmeli "dıng"
class Steel {
  constructor(def) {
    this.id = def.id;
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
    if (best) {
      // Yüzey normali: hedefin ön yüzü (atıcıya)
      best.normal = new THREE.Vector3(-this.s, 0, -this.c);
    }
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
    else {
      fallbackMat ||= new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
      this.tilt.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, 0.3).translate(0, 0.9, 0), fallbackMat));
    }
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

export class TrainingSystem {
  constructor(game) {
    this.game = game;
    this.D = null;
    this.run = null;
    this.group = null;
    this.signs = new Map();
    this.disposables = [];
    this.pops = { basic: [], reaction: [] };
    this.houseTargets = [];
    this.bunkers = [];
    this.steel = [];
    this.resultT = 0;
    this.shotHit = false;
    this.el = null;
    this.tags = new Map();
    game.events.on('fired', () => this.onShot());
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
    const P = T;
    this.pops.basic = D.basic.slots.map((s) => new Silhouette(this.group, s.pos, s.yaw, { scale: P.popScale, hinge: P.popHinge }));
    this.pops.reaction = D.reaction.slots.map((s) => new Silhouette(this.group, s.pos, s.yaw, { scale: P.popScale, hinge: P.popHinge }));
    this.houseTargets = D.house.targets.map((t) => {
      const s = new Silhouette(this.group, t.pos, t.yaw, { scale: P.houseScale, hinge: P.houseHinge, stand: true, civilian: t.civilian });
      s.want = s.up = 1;
      s.keepVisible = true;
      s.update(0);
      return s;
    });
    this.bunkers = D.grenade.bunkers.map((b) => new Bunker(this.group, b, Math.atan2(-(D.grenade.thrower.x - b.x), -(D.grenade.thrower.z - b.z))));
    this.steel = D.sniper.steel.map((s) => new Steel(s));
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
        enabled: () => !sys.run,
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
    this.run = null;
    this.D = null;
    // Kendi kurduğumuz geometriler (direk, pano, yedek kutu); hazır eşya geometrisi paylaşılır (userData.shared)
    this.group?.traverse((o) => {
      if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose();
    });
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.group?.removeFromParent();
    this.group = null;
    this.signs.clear();
    this.pops = { basic: [], reaction: [] };
    this.houseTargets = [];
    this.bunkers = [];
    this.steel = [];
    this.resultT = 0;
    if (this.el) {
      for (const k of ['hud', 'count', 'result', 'info']) this.el[k].hidden = true;
      this.el.tags.replaceChildren();
    }
    this.tags.clear();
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
    const frameMat = poleMat || (poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6, metalness: 0.3 }));
    const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.05).translate(0, T.signY, 0), frameMat);
    back.castShadow = true;
    root.add(back);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, T.signY + h / 2, 0.07).translate(s * (w / 2 - 0.1), (T.signY + h / 2) / 2, 0.04), frameMat);
      post.castShadow = true;
      root.add(post);
    }
    this.group.add(root);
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
    const kind = { popup: 'Kalkan hedef', run: 'Süreli parkur', house: 'Oda temizleme', grenade: 'Bomba atışı', steel: 'Uzak mesafe' }[course.type] || '';
    ctx.fillText(`${kind}${course.weapon ? ' · önerilen silah içeride verilir' : ''}`, 30, 100);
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
    const pad = 40;
    const top = 74;
    const sx = (c.width - pad * 2) / (B.maxx - B.minx);
    const sz = (c.height - top - pad) / (B.maxz - B.minz);
    const s = Math.min(sx, sz);
    // Pano -Z'ye bakar; okuyan +Z yönüne bakar: önü (+Z) yukarı, sağı (-X) sağda (kroki dünyayla aynı yönde)
    const X = (x) => c.width / 2 - x * s;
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
    ctx.font = '500 24px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(`Kurs panosuna yaklaş · ${interactKey(this.game)} ile başlat · madalya topla`, 300, 34);
    const rect = (r, fill, label) => {
      const x0 = X(r.maxx);
      const x1 = X(r.minx);
      const z0 = Z(r.maxz);
      const z1 = Z(r.minz);
      ctx.fillStyle = fill;
      ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
      if (!label) return;
      ctx.fillStyle = '#1e1e1a';
      ctx.font = '700 22px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, (x0 + x1) / 2, (z0 + z1) / 2 - 10);
      ctx.textAlign = 'left';
    };
    const D = this.D;
    rect({ minx: -150, maxx: 150, minz: 77, maxz: 83 }, '#b8a888');
    rect({ minx: -30, maxx: 30, minz: -55, maxz: 62 }, '#c4b892', 'SERBEST ATIŞ');
    rect({ minx: -90, maxx: -42, minz: -22, maxz: 62 }, '#bcc49a', 'TEMEL ATIŞ');
    rect(D.obstacle.area, '#c8b48c', 'ENGEL PARKURU');
    rect({ minx: 52, maxx: 78, minz: 32, maxz: 54 }, '#b49a78', 'BASKIN EVİ');
    rect({ minx: 100, maxx: 142, minz: 30, maxz: 72 }, '#bcc49a', 'TEPKİ ATIŞI');
    rect({ minx: 45, maxx: 86, minz: -26, maxz: 20 }, '#c2b088', 'EL BOMBASI');
    rect({ minx: -150, maxx: 150, minz: -95, maxz: -64 }, '#c4ba96', 'KESKİN NİŞANCI · 100–285 m');
    ctx.fillStyle = '#d03a2a';
    ctx.beginPath();
    ctx.arc(X(b.pos.x), Z(b.pos.z), 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 20px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText('BURADASIN', X(b.pos.x) + 14, Z(b.pos.z) - 10);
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
    for (const c of COURSES) {
      const el = this.tags.get(c.id);
      if (!el) continue;
      const st = this.D.stations[c.id];
      const dist = Math.hypot(st.pos.x - P.pos.x, st.pos.z - P.pos.z);
      if (this.run || dist > T.tagDist || dist < 3) {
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
    if (!this.run && this.resultT <= 0) {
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

  // ------------------------------------------------------------------ kurs akışı
  start(id) {
    const g = this.game;
    const course = courseById(id);
    if (!course || this.run || !this.D) return;
    this.resultT = 0;
    this.el.result.hidden = true;
    const W = g.weapons;
    W.refill();
    if (course.weapon && W.owned[course.weapon]) W.switchTo(course.weapon);
    const run = { course, phase: 'count', t: 0, count: TRAINING_DATA.countdown, beep: -1, outT: 0, said: new Set() };
    this.run = run;
    if (course.type === 'popup') {
      const slots = this.pops[id];
      for (const s of slots) {
        s.want = 0;
        s.hit = false;
        s.setCivilian(false);
      }
      run.seq = popupSequence(course, slots.length, Math.random);
      run.next = 0;
      run.live = [];
      run.stats = { hits: 0, heads: 0, civilians: 0, shots: 0, shown: 0, missed: 0 };
    } else if (course.type === 'run') {
      run.phase = 'ready';
      run.gate = 0;
    } else if (course.type === 'house') {
      run.phase = 'ready';
      this.resetHouse();
      run.civ = 0;
    } else if (course.type === 'grenade') {
      for (const b of this.bunkers) b.silenced = false;
      W.grenades = course.grenades;
      W.kitFrags = 0;
      g.events.emit('grenades', W.grenades);
      run.bunkers = 0;
    } else if (course.type === 'steel') {
      for (const s of this.steel) s.hit = false;
      run.hits = [];
      run.shots = 0;
      run.lastMiss = false;
    }
    const m = g.mission;
    m.radio(WHO, fillLine(LINES.start, { course: course.name }), 0, 'system');
    m.radio(WHO, course.lessons[0], 0.4, 'system');
    if (run.phase === 'ready') m.radio(WHO, course.type === 'run' ? 'Süre başlangıç çizgisini geçince başlar.' : 'Süre kapıdan içeri girince başlar, çıkış kapısında biter.', 0.8, 'system');
    g.audio.uiClick?.();
    this.showHud();
    this.refreshObjective();
  }

  abort(reason) {
    const g = this.game;
    const run = this.run;
    if (!run) return;
    g.mission.radio(WHO, fillLine(LINES.abort, { course: run.course.name, reason }), 0, 'system');
    g.events.emit('message', `${run.course.name.toLocaleUpperCase('tr-TR')} YARIDA KALDI`, 'warn');
    this.endRun();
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
    g.mission.radio(WHO, LINES.medal[medal || 'none'].replace('{course}', course.name), 0.2, 'system');
    if (res.record && data[course.id].runs > 1) g.mission.radio(WHO, LINES.best, 0.6, 'system');
    if (medal) g.audio.bonusDone?.();
    this.showResult(course, value, res);
    this.drawSign(course);
    this.endRun();
  }

  endRun() {
    const g = this.game;
    const run = this.run;
    this.run = null;
    if (!run) return;
    const c = run.course;
    // Kalkan hedefler kısa bir süre yatık kalır, sonra serbest pratik için kalkar
    if (c.type === 'popup') {
      for (const s of this.pops[c.id]) {
        s.want = 0;
        s.hit = true;
        s.resetAt = g.time + T.idleRiseSec;
      }
    }
    if (c.type === 'grenade') g.weapons.refill();
    if (c.type === 'house') this.houseResetT = T.houseResetSec;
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
    // Kurs dışında kalkan hedefler ayakta durur (serbest pratik): vurulan devrilir, idleRiseSec/houseResetSec sonra kalkar
    for (const k of ['basic', 'reaction']) {
      const busy = this.run?.course.id === k;
      for (const s of this.pops[k]) {
        if (!busy) {
          if (s.civilian) s.setCivilian(false);
          if (s.hit && g.time >= s.resetAt) s.hit = false;
          s.want = s.hit ? 0 : 1;
        }
        s.update(dt);
      }
    }
    for (const s of this.houseTargets) s.update(dt);
    for (const b of this.bunkers) b.update(dt);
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
    const run = this.run;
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
    this.el.count.hidden = true;
    const c = run.course;
    if (run.phase === 'ready') {
      if (c.type === 'run') {
        const S = this.D.obstacle.start;
        if (P.pos.x > S.minx && P.pos.x < S.maxx && P.pos.z < S.line) this.go();
      } else if (c.type === 'house') {
        const E = this.D.house.entry;
        if (P.pos.x > E.minx && P.pos.x < E.maxx && P.pos.z < E.line) this.go();
      }
      this.showHud();
      return;
    }
    run.t += dt;
    if (c.timeLimit && run.t > c.timeLimit) {
      // Puanlı kursta süre dolunca eldeki puan sayılır; süreli kursta madalya yok
      if (lowerIsBetter(c)) this.abort(LINES.timeUp);
      else this.finish(this.value());
      return;
    }
    if (c.type === 'popup') this.updatePopup(dt);
    else if (c.type === 'run') this.updateObstacle();
    else if (c.type === 'house') this.updateHouse();
    else if (c.type === 'grenade') this.updateGrenade(dt);
    else if (c.type === 'steel') this.updateSteel(dt);
    if (this.run) this.showHud();
  }

  go() {
    const g = this.game;
    const run = this.run;
    run.phase = 'live';
    run.t = 0;
    g.audio.beep?.(1800, 0.25, 0.28);
    this.el.count.hidden = false;
    this.el.count.textContent = LINES.go.toLocaleUpperCase('tr-TR');
    clearTimeout(this.goHide);
    this.goHide = setTimeout(() => {
      if (this.el && this.run?.phase === 'live') this.el.count.hidden = true;
    }, 600);
  }

  updatePopup() {
    const run = this.run;
    const c = run.course;
    const slots = this.pops[c.id];
    while (run.next < run.seq.length && run.seq[run.next].t <= run.t) {
      const e = run.seq[run.next++];
      const s = slots[e.slot];
      s.setCivilian(e.civilian);
      s.want = 1;
      s.hit = false;
      s.downAt = run.t + c.upTime;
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
    if (run.next >= run.seq.length && !run.live.length) {
      if (run.t >= (run.endAt ??= run.t + T.finishDelay)) this.finish(this.value());
    }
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
          g.mission.radio(WHO, LINES[gate.hint], 0, 'system', true);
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
      if (run.t >= (run.endAt ??= run.t + T.finishDelay)) this.finish(this.value());
      return;
    }
    const W = g.weapons;
    const flying = g.grenades.list.some((n) => n.owner === 'player' && n.kind === 'frag');
    if (W.grenades <= 0 && !flying && W.state !== 'cooking' && W.state !== 'throwing') {
      if (run.t >= (run.endAt ??= run.t + 1.2)) this.finish(this.value());
    } else run.endAt = undefined;
  }

  updateSteel() {
    const run = this.run;
    const all = run.hits.length >= this.steel.length;
    if (all || run.shots >= run.course.shots) {
      if (run.t >= (run.endAt ??= run.t + (all ? T.finishDelay : 1.2))) this.finish(this.value());
    }
  }

  value() {
    const run = this.run;
    const c = run.course;
    if (c.type === 'popup') return popupScore(c, run.stats);
    if (c.type === 'house') {
      const missed = this.houseTargets.filter((s) => !s.civilian && !s.hit).length;
      return houseTime(c, { time: run.t, civilians: run.civ, missed });
    }
    if (c.type === 'grenade') return grenadeScore(c, { bunkers: run.bunkers, used: c.grenades - this.game.weapons.grenades, total: this.bunkers.length });
    if (c.type === 'steel') return steelScore(c, run.hits);
    return run.t;
  }

  // ------------------------------------------------------------------ mermi ve patlama
  // weapons.trace: dünyadan/düşmandan önce gelen hedef isabeti
  raycast(o, d, maxD) {
    if (!this.D) return null;
    let best = null;
    const consider = (target, kind, h, surface) => {
      if (h && (!best || h.dist < best.dist)) best = { target, kind, point: h.point, dist: h.dist, head: !!h.head, normal: h.normal || _n.copy(d).negate().clone(), surface };
    };
    const run = this.run;
    if (run?.course.type === 'popup' && run.phase === 'live') for (const s of run.live) consider(s, 'pop', s.raycast(o, d, best ? best.dist : maxD), 'wood');
    for (const k of ['basic', 'reaction']) {
      if (run?.course.id === k) continue;
      for (const s of this.pops[k]) if (!s.hit) consider(s, 'idle', s.raycast(o, d, best ? best.dist : maxD), 'wood');
    }
    for (const s of this.houseTargets) {
      if (s.hit && !s.civilian) continue;
      consider(s, 'house', s.raycast(o, d, best ? best.dist : maxD), 'wood');
    }
    for (const s of this.steel) consider(s, 'steel', s.raycast(o, d, best ? best.dist : maxD), 'metal');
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
    if (hit.kind === 'steel') {
      // Çeliğin "dıng"ı mesafeden gecikmeli (ses hızı)
      const delay = hit.dist / T.ringSpeed;
      setTimeout(() => g.audio.steelRing?.(hit.dist), delay * 1000);
      if (live && run.course.type === 'steel' && !t.hit) {
        t.hit = true;
        run.hits.push({ dist: t.dist, first: !run.lastMiss });
        this.shotHit = true;
        const pts = steelScore(run.course, [run.hits[run.hits.length - 1]]);
        g.hud.damageNumber(hit.point, pts, false, `+${pts} · ${t.dist} m`);
      } else if (live) this.shotHit = true;
      return 'hit';
    }
    if (t.civilian) {
      if (live && !t.hit) {
        t.hit = true;
        if (run.course.type === 'popup') run.stats.civilians++;
        else if (run.course.type === 'house') run.civ++;
        g.mission.radio(WHO, LINES.civilian, 0, 'system', true);
        g.hud.damageNumber(hit.point, 0, false, 'SİVİL');
        g.audio.hitmarker?.('armor');
      }
      return null;
    }
    if (hit.kind === 'pop') {
      if (!live || run.course.type !== 'popup' || t.hit) return null;
      t.hit = true;
      run.stats.hits++;
      if (hit.head) run.stats.heads++;
      this.shotHit = true;
      const P = run.course.points;
      g.hud.damageNumber(hit.point, P.hit + (hit.head ? P.head : 0), hit.head, null);
      return hit.head ? 'head' : 'hit';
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

  // 'fired' olayı (weapons.fire sonu): kursta atılan mermi; keskin nişancıda ıska izi
  onShot() {
    const run = this.run;
    if (!run || run.phase !== 'live') {
      this.shotHit = false;
      return;
    }
    if (run.course.type === 'popup') run.stats.shots++;
    if (run.course.type === 'steel') {
      run.shots++;
      run.lastMiss = !this.shotHit;
    }
    this.shotHit = false;
  }

  // Yalnız oyuncunun el bombası: sığınağın yatay R yarıçapında patlarsa susturur (roket/varil sayılmaz)
  onExplosion(pos, owner, source) {
    const run = this.run;
    if (!run || run.phase !== 'live' || run.course.type !== 'grenade' || owner !== 'player' || source !== 'frag') return;
    const R = run.course.radius;
    for (const b of this.bunkers) {
      if (b.silenced || Math.hypot(pos.x - b.pos.x, pos.z - b.pos.z) > R || pos.y > 3) continue;
      b.silenced = true;
      run.bunkers++;
      this.game.hud.damageNumber(_w.set(b.pos.x, 1.6, b.pos.z), run.course.points.bunker, false, `+${run.course.points.bunker} · SIĞINAK`);
      this.game.audio.hitmarker?.('kill');
    }
  }

  // ------------------------------------------------------------------ arayüz
  marker() {
    const run = this.run;
    if (!this.D) return null;
    if (run?.course.type === 'run') {
      const gate = this.D.obstacle.gates[run.gate];
      if (gate) return _o.set((gate.minx + gate.maxx) / 2, 0, (gate.minz + gate.maxz) / 2);
      const F = this.D.obstacle.finish;
      return _o.set((F.minx + F.maxx) / 2, 0, F.line);
    }
    if (run?.course.type === 'house') {
      if (run.phase === 'ready') return _o.set((this.D.house.entry.minx + this.D.house.entry.maxx) / 2, 0, this.D.house.entry.line);
      if (this.houseTargets.every((s) => s.civilian || s.hit)) return _o.set((this.D.house.exit.minx + this.D.house.exit.maxx) / 2, 0, this.D.house.exit.line);
      return null;
    }
    if (run) return null;
    // Boştayken: madalyası olmayan en yakın kurs
    const P = this.game.player.pos;
    let best = null;
    let bd = Infinity;
    for (const c of COURSES) {
      if (this.data[c.id]?.medal) continue;
      const st = this.D.stations[c.id];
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

  showHud() {
    const run = this.run;
    const el = this.el.hud;
    if (!run) return;
    el.hidden = false;
    const c = run.course;
    let main = '';
    let sub = '';
    if (c.type === 'popup') {
      const st = run.stats || {};
      main = run.phase === 'live' ? popupScore(c, st).toLocaleString('tr-TR') : '0';
      sub = `Hedef ${Math.min(run.next || 0, run.seq.length)}/${run.seq.length} · İsabet ${st.hits || 0}${st.civilians ? ` · Sivil ${st.civilians}` : ''}`;
    } else if (c.type === 'run') {
      main = run.phase === 'live' ? fmtClock(run.t) : 'HAZIR';
      const gate = this.D.obstacle.gates[run.gate];
      sub = run.phase === 'live' ? (gate ? `Kapı ${run.gate + 1}/${this.D.obstacle.gates.length} · ${gate.label}` : 'Bitiş çizgisine koş') : 'Başlangıç çizgisini geç';
    } else if (c.type === 'house') {
      main = run.phase === 'live' ? fmtClock(run.t) : 'HAZIR';
      const left = this.houseTargets.filter((s) => !s.civilian && !s.hit).length;
      sub = run.phase === 'live' ? `Kalan düşman ${left}${run.civ ? ` · Sivil ${run.civ}` : ''}` : 'Kapıdan gir';
    } else if (c.type === 'grenade') {
      main = run.phase === 'live' ? this.value().toLocaleString('tr-TR') : '0';
      sub = `Sığınak ${run.bunkers}/${this.bunkers.length} · Bomba ${this.game.weapons.grenades}`;
    } else if (c.type === 'steel') {
      main = run.phase === 'live' ? this.value().toLocaleString('tr-TR') : '0';
      sub = `Çelik ${run.hits.length}/${this.steel.length} · Mermi ${Math.max(0, c.shots - run.shots)}`;
    }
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
