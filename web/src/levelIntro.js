// Bölüm girişi sinematiği: her görev, kendi haritasında oynayan kısa bir sahneyle açılır (kullanıcı isteği:
// "sinematik sahneler bölümlerin başında olsun"). Ayrı sahne kurulmaz; oyunun dünyası, ışıkları ve Sketchfab
// modelleri (helikopter, Alfa Timi askerleri ve ellerindeki silahlar, ağaçlar, konteynerler) kullanılır, böylece
// gölgelendirici derlemesi ya da yükleme gerekmez.
//   1. recon   : hedef bölgesinin yukarıdan yavaş dönen genel çekimi, bölüm kartı ve görev özeti
//   2. inbound : helikopter oyuncunun arkasından alçalarak gelir (takip kamerası)
//   3. rappel  : helikopter asılı kalır, Alfa Timi iki yandan iple iner (yerden çekim)
//   4. handoff : kamera oyuncunun gözüne süzülür; helikopter biraz sonra çekilir
// Giriş sürerken görev saati durur (bonus süresi ve telsiz girişten sonra başlar), oyuncu hasar almaz,
// askerler tim listesinden çıkarılır (iple inerken yapay zekâ onları sürüklemesin) ve inince geri eklenir.
import * as THREE from 'three';
import { buildHelicopter } from './models.js';
import { INTRO, MAPS, VEHICLE_PROPS } from './config.js';
import { vehicleReady, buildVehicle, spinRotors } from './vehicleProps.js';
import { lerp, clamp, smoothstep, dirToYaw } from './util.js';
import { introTimeline, shotAt, riderStart, pickHover, introLines } from './introPlan.js';
import { levelLabel } from './campaign.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _look = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _down = new THREE.Vector3(0, -1, 0);
const _ray = { dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: null, collider: null };
const UP = new THREE.Vector3(0, 1, 0);

export class LevelIntro {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.heli = null; // girişten sonra çekilirken de güncellenir
    this.el = document.getElementById('levelIntro');
    this.holding = false;
    this.holdT = 0;
    if (this.el) {
      this.$ = {
        chap: this.el.querySelector('.liChap'),
        card: this.el.querySelector('.liCard'),
        subs: this.el.querySelector('.liSubs'),
        who: this.el.querySelector('.liWho'),
        line: this.el.querySelector('.liLine'),
        skip: this.el.querySelector('.liSkip'),
        bar: this.el.querySelector('.liSkip i b'),
      };
      const down = (e) => {
        if (!this.active) return;
        e.preventDefault?.();
        this.holding = true;
      };
      const up = () => {
        this.holding = false;
      };
      this.$.skip.addEventListener('pointerdown', down);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      // Dokunmatikte ekrana basılı tutmak da atlar (düğme küçük)
      window.addEventListener('pointerdown', (e) => {
        if (this.active && e.pointerType === 'touch') this.holding = true;
      });
      window.addEventListener('keydown', (e) => {
        if (!this.active) return;
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          this.holding = true;
        }
      });
      window.addEventListener('keyup', (e) => {
        if (e.code === 'Space' || e.code === 'Enter') this.holding = false;
      });
    }
  }

  // Görev kurulduktan, gölgelendiriciler derlendikten sonra (main.startMode)
  start() {
    const g = this.game;
    const M = g.mission;
    const P = g.player;
    this.dispose();
    const allies = g.allies.list.slice();
    this.T = introTimeline(allies.length);
    this.t = 0;
    this.active = true;
    this.holding = false;
    this.holdT = 0;
    this.lastNow = 0;
    this.S = P.pos.clone();
    this.groundY = P.pos.y;
    this.yaw = P.yaw;
    // Askerler iple inene dek tim listesinde yok (yapay zekâ, HUD ve düşmanın hedef listesi onları görmez)
    this.squad = allies;
    g.allies.list.length = 0;
    for (const a of allies) a.model.root.visible = false;
    this.riders = allies.map((a, i) => ({ a, i, side: i % 2 ? 1 : -1, landed: false, started: false }));
    // Helikopter: oyuncunun arkasından gelir, yakında temiz bir yerde asılı kalır
    const hover = pickHover(this.S, this.yaw, (x, z) => this.isClear(x, z));
    this.hover = new THREE.Vector3(hover.x, this.groundY + INTRO.hoverY, hover.z);
    this.fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.from = this.hover.clone().addScaledVector(this.fwd, -INTRO.inboundFrom).setY(this.groundY + INTRO.inboundY);
    this.heliYaw = dirToYaw(this.fwd.x, this.fwd.z);
    // Nakliye: kullanıcının yüklediği SH-60B Seahawk (Sketchfab); gelmediyse görev helikopteri
    const v = vehicleReady('seahawk') ? buildVehicle('seahawk') : null;
    const h = v || buildHelicopter();
    h.root.visible = true;
    h.root.position.copy(this.from);
    h.root.rotation.set(0, this.heliYaw, 0);
    g.scene.add(h.root);
    this.heli = { ...h, phase: 'in', t: 0, rope: v?.info.rope || null };
    // Refakat: Tiger taarruz helikopteri nakliyenin sağ arkasında gelir, iniş bölgesini geçip çember atar
    this.escort = null;
    this.et = 0;
    if (vehicleReady('tiger')) {
      const e = buildVehicle('tiger');
      g.scene.add(e.root);
      this.escort = e;
    }
    this.ropes = [-1, 1].map(() => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x1a1a1a }));
      line.frustumCulled = false;
      line.visible = false;
      g.scene.add(line);
      return line;
    });
    const dust = g.env?.dust ?? 0xcbb08a;
    const hx = this.hover.x;
    const hz = this.hover.z;
    const gy = this.groundY;
    this.dust = g.effects.addEmitter({
      rate: 0,
      spawn: (fx) => {
        const a = Math.random() * Math.PI * 2;
        const r = 2 + Math.random() * 4;
        fx.smoke.spawn(hx + Math.cos(a) * r, gy + 0.3, hz + Math.sin(a) * r, Math.cos(a) * (6 + Math.random() * 6), 0.3 + Math.random(), Math.sin(a) * (6 + Math.random() * 6), 1.2 + Math.random(), 1.5, 5, fx._c.setHex(dust), 0.5, 0, 1.5);
      },
    });
    g.audio.startRotor?.();
    // Genel çekimin odağı: ilk hedefin işareti, yoksa başlangıca en yakın düşmanların ortası
    this.focus = this.findFocus();
    this.reconFrom = this.reconBase();
    // Görev saati durduğundan açılış telsizi girişten sonra gelir; oyuncu hasar almaz
    P.invulnerable = true;
    g.hud.show(false);
    g.input.enableTouch(false);
    this.camPos = new THREE.Vector3();
    this.camQuat = new THREE.Quaternion();
    // Arayüz
    const L = g.level;
    const lines = introLines(L.id);
    const lead = allies[0];
    this.subs = [
      { at: 0.9, to: this.T.recon + 2.4, who: 'YUVA · GÖREV', text: L.brief || L.radioIntro || '' },
      { at: this.T.recon + 2.6, to: this.T.inbound + 0.3, who: 'PİLOT · ŞAHİN-2', text: lines.pilot },
    ];
    if (lead) this.subs.push({ at: this.T.inbound + 0.6, to: this.T.rappel, who: `${lead.callsign} ${lead.person}`.toLocaleUpperCase('tr-TR'), text: lines.lead });
    this.subIdx = -1;
    if (this.el) {
      const map = MAPS[L.env || L.map]?.name || MAPS[L.map]?.name || '';
      this.$.chap.textContent = `${levelLabel(L)} · ${map}`.toLocaleUpperCase('tr-TR');
      this.$.card.children[0].textContent = (L.operation ? 'ÖZEL OPERASYON' : L.tag || 'GÖREV').toLocaleUpperCase('tr-TR');
      this.$.card.children[1].textContent = L.name.toLocaleUpperCase('tr-TR');
      this.$.card.children[2].textContent = allies.length ? `Alfa Timi · ${allies.length} asker · helikopterle giriş` : 'Komutan · helikopterle giriş';
      this.$.chap.classList.remove('on');
      this.$.card.classList.remove('on');
      this.$.subs.classList.remove('on');
      this.$.bar.style.width = '0%';
      this.el.hidden = false;
      this.el.classList.add('black');
      void this.el.offsetWidth;
      this.el.classList.remove('black');
      this.el.classList.add('on');
    }
    document.body.classList.add('levelIntro');
  }

  // Rotor diski için yukarısı açık ve iplerin indiği yer yürünebilir mi
  isClear(x, z) {
    const g = this.game;
    const W = g.world;
    const R = INTRO.clearRadius;
    const top = this.groundY + 30;
    const pts = [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]];
    for (const [dx, dz] of pts) {
      _v.set(x + dx, top, z + dz);
      const hit = W.raycast(_v, _down, 40, _ray);
      if (!hit || hit.point.y > this.groundY + 0.4) return false;
    }
    if (g.nav) {
      const rx = Math.cos(this.yaw) * INTRO.ropeSide;
      const rz = -Math.sin(this.yaw) * INTRO.ropeSide;
      if (!g.nav.isWalkable(x + rx, z + rz, this.groundY) || !g.nav.isWalkable(x - rx, z - rz, this.groundY)) return false;
    }
    return true;
  }

  findFocus() {
    const g = this.game;
    let m = null;
    try {
      m = g.mission.current?.marker?.();
    } catch {
      m = null;
    }
    if (Array.isArray(m)) m = m[0] || null;
    if (m && m.isVector3) return m.clone().setY(this.groundY + 1);
    const near = g.enemies.list
      .filter((e) => e.alive)
      .sort((a, b) => a.pos.distanceToSquared(this.S) - b.pos.distanceToSquared(this.S))
      .slice(0, 6);
    if (near.length) {
      const c = new THREE.Vector3();
      for (const e of near) c.add(e.pos);
      return c.divideScalar(near.length).setY(this.groundY + 1);
    }
    const B = g.world.bounds;
    return new THREE.Vector3((B.minx + B.maxx) / 2, this.groundY + 1, (B.minz + B.maxz) / 2);
  }

  // Genel çekim oyuncu tarafından hedefe bakar; görüş kapanıyorsa kamera yükselir
  reconBase() {
    const F = this.focus;
    const dir = new THREE.Vector3(this.S.x - F.x, 0, this.S.z - F.z);
    if (dir.lengthSq() < 1) dir.copy(this.fwd).negate();
    dir.normalize();
    let lift = 0;
    for (let i = 0; i < 6; i++) {
      this.reconPos(0, dir, lift, _v);
      this.reconPos(1, dir, lift, _v2);
      _look.copy(F).setY(F.y + 1.5);
      if (this.game.world.lineOfSight(_look, _v) && this.game.world.lineOfSight(_look, _v2)) break;
      lift += 8;
    }
    return { dir, lift };
  }

  reconPos(k, dir, lift, out) {
    const C = INTRO;
    const e = smoothstep(k);
    const a = lerp(C.reconOrbit[0], C.reconOrbit[1], e);
    const d = lerp(C.reconDist[0], C.reconDist[1], e);
    const h = lerp(C.reconHeight[0], C.reconHeight[1], e) + lift;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = dir.x * c - dir.z * s;
    const z = dir.x * s + dir.z * c;
    return out.set(this.focus.x + x * d, this.focus.y + h, this.focus.z + z * d);
  }

  skip() {
    if (!this.active) return;
    if (this.cine) return this.endCine();
    const g = this.game;
    // Bütün askerler yerde, helikopter çekilmeye başlar
    for (const r of this.riders) if (!r.landed) this.land(r, true);
    if (this.heli && this.heli.phase !== 'out') {
      this.heli.phase = 'out';
      this.heli.t = 0;
      this.heli.root.position.copy(this.hover);
    }
    this.end();
    g.player.applyCamera(g.camera, 0);
  }

  // Asker yere değdi: tim listesine sırasıyla döner
  land(r, instant = false) {
    const g = this.game;
    r.landed = true;
    r.started = true;
    const A = r.a;
    this.ropePoint(r.side, _v);
    _v.y = this.groundY;
    const yaw = this.heliYaw + (Math.PI / 2) * r.side;
    A.model.root.visible = true;
    A.reset(_v.clone(), instant ? this.yaw : yaw);
    if (!g.allies.list.includes(A)) {
      g.allies.list.push(A);
      g.allies.list.sort((a, b) => a.index - b.index);
    }
  }

  ropePoint(side, out) {
    const H = this.heli;
    if (!H) return out.copy(this.hover);
    // Hazır modelde kapının yeri modele göre (propAssets.json → rope: yan, yükseklik, ileri); Osprey arka rampadan
    if (H.rope) out.set(H.rope[0] ? side * H.rope[0] : side * 0.45, H.rope[1], -H.rope[2]);
    else out.set(side * INTRO.ropeSide, INTRO.ropeTop, 0.4);
    return H.root.localToWorld(out);
  }

  end() {
    const g = this.game;
    this.active = false;
    this.cine = null;
    this.holding = false;
    g.player.invulnerable = false;
    g.hud.show(true);
    g.input.enableTouch(g.isTouch);
    for (const r of this.ropes || []) r.visible = false;
    if (this.el) {
      this.el.classList.remove('on');
      this.$.chap.classList.remove('on');
      this.$.card.classList.remove('on');
      this.$.subs.classList.remove('on');
      clearTimeout(this.hideT);
      this.hideT = setTimeout(() => {
        if (!this.active) this.el.hidden = true;
      }, 900);
    }
    document.body.classList.remove('levelIntro');
    // Görevin olay yolu: tim girişten sonra gelir
    g.events.emit('objective', g.mission.currentText());
  }

  // Bölüm içi ara sahne (deniz muharebesi gibi özel bölümler; haritanın cinematics.<hedef>): sabit dünya
  // noktaları arasında süzülen çekimler, bant ve altyazı. Giriş gibi görev saati durur, oyuncu hasar almaz
  // spec: { title?, chapter?, shots: [{ dur, from, to, look, lookTo?, fov? }], subs: [{ at, to, who, text }], onStart? }
  cinematic(spec) {
    const g = this.game;
    if (this.active) this.skip();
    this.cine = spec;
    this.t = 0;
    this.active = true;
    this.holding = false;
    this.holdT = 0;
    this.lastNow = 0;
    let t = 0;
    this.cineShots = spec.shots.map((s) => ({ ...s, t0: t, t1: (t += s.dur) }));
    this.T = { handoff: t + INTRO.handoff, total: t + INTRO.handoff, shotsEnd: t };
    this.subs = spec.subs || [];
    this.subIdx = -1;
    this.camPos = this.camPos || new THREE.Vector3();
    g.player.invulnerable = true;
    g.hud.show(false);
    g.input.enableTouch(false);
    if (this.el) {
      this.$.chap.textContent = (spec.chapter || '').toLocaleUpperCase('tr-TR');
      this.$.card.children[0].textContent = (spec.kicker || '').toLocaleUpperCase('tr-TR');
      this.$.card.children[1].textContent = (spec.title || '').toLocaleUpperCase('tr-TR');
      this.$.card.children[2].textContent = spec.sub || '';
      this.$.subs.classList.remove('on');
      this.$.bar.style.width = '0%';
      this.el.hidden = false;
      this.el.classList.add('black');
      void this.el.offsetWidth;
      this.el.classList.remove('black');
      this.el.classList.add('on');
    }
    document.body.classList.add('levelIntro');
    spec.onStart?.();
  }

  updateCine(dt) {
    this.t += dt;
    const now = performance.now();
    const rdt = this.lastNow ? Math.min(0.25, (now - this.lastNow) / 1000) : 0;
    this.lastNow = now;
    if (this.holding) this.holdT += rdt;
    else this.holdT = Math.max(0, this.holdT - rdt * 2);
    if (this.el) this.$.bar.style.width = `${Math.min(100, (this.holdT / INTRO.skipHold) * 100)}%`;
    if (this.el) {
      const t = this.t;
      this.$.chap.classList.toggle('on', !!this.cine.chapter && t > 0.3 && t < this.T.shotsEnd);
      this.$.card.classList.toggle('on', !!this.cine.title && t > 0.4 && t < Math.min(4.5, this.T.shotsEnd - 0.3));
      let idx = -1;
      this.subs.forEach((s, i) => {
        if (t >= s.at && t < s.to) idx = i;
      });
      if (idx !== this.subIdx) {
        this.subIdx = idx;
        const s = this.subs[idx];
        if (s) {
          this.$.who.textContent = s.who;
          this.$.line.textContent = s.text;
        }
        this.$.subs.classList.toggle('on', !!s);
      }
    }
    if (this.holdT >= INTRO.skipHold || this.t >= this.T.total) this.endCine();
  }

  endCine() {
    this.cine = null;
    this.end();
    this.game.player.applyCamera(this.game.camera, 0);
  }

  cineCamera(cam) {
    const eyePos = _v2.copy(cam.position);
    const eyeQuat = _q.copy(cam.quaternion);
    const eyeFov = cam.fov;
    const t = Math.min(this.t, this.T.shotsEnd - 1e-3);
    const s = this.cineShots.find((x) => t >= x.t0 && t < x.t1) || this.cineShots[this.cineShots.length - 1];
    const k = smoothstep(clamp((t - s.t0) / (s.t1 - s.t0), 0, 1));
    cam.position.set(lerp(s.from[0], s.to[0], k), lerp(s.from[1], s.to[1], k), lerp(s.from[2], s.to[2], k));
    const l1 = s.lookTo || s.look;
    _look.set(lerp(s.look[0], l1[0], k), lerp(s.look[1], l1[1], k), lerp(s.look[2], l1[2], k));
    this.lookAt(cam, _look);
    const fov = s.fov || INTRO.fov;
    if (this.t > this.T.shotsEnd) {
      const e = smoothstep(clamp((this.t - this.T.shotsEnd) / INTRO.handoff, 0, 1));
      cam.position.lerp(eyePos, e);
      cam.quaternion.slerp(eyeQuat, e);
      cam.fov = lerp(fov, eyeFov, e);
    } else cam.fov = fov;
    cam.updateProjectionMatrix();
  }

  // Her kare (oyun döngüsü). Giriş bittikten sonra da helikopter çekilene dek sürer
  update(dt) {
    if (this.active && this.cine) {
      this.updateCine(dt);
      if (!this.heli) return;
    }
    const H = this.heli;
    if (!H) return;
    const g = this.game;
    if (this.active && !this.cine) {
      this.t += dt;
      // Atlama basılı tutma süresi gerçek saatle (yavaş karede oyun saati geride kalır, düğme takılmış gibi olur)
      const now = performance.now();
      const rdt = this.lastNow ? Math.min(0.25, (now - this.lastNow) / 1000) : 0;
      this.lastNow = now;
      if (this.holding) this.holdT += rdt;
      else this.holdT = Math.max(0, this.holdT - rdt * 2);
      if (this.el) this.$.bar.style.width = `${Math.min(100, (this.holdT / INTRO.skipHold) * 100)}%`;
      if (this.holdT >= INTRO.skipHold) {
        this.skip();
        return;
      }
      this.updateUi();
    }
    H.t += dt;
    const T = this.T;
    const C = INTRO;
    const hy = this.hover.y;
    if (H.phase === 'in') {
      const k = clamp((this.t - T.recon) / (T.inbound - T.recon), 0, 1);
      const e = 1 - Math.pow(1 - k, 2.2);
      const y = lerp(this.from.y, hy, smoothstep(clamp((k - 0.15) / 0.85, 0, 1)));
      H.root.position.set(lerp(this.from.x, this.hover.x, e), y, lerp(this.from.z, this.hover.z, e));
      // Burun aşağı uçar, inerken kalkar (frenleme)
      const flare = smoothstep(clamp((k - 0.7) / 0.3, 0, 1));
      H.root.rotation.set(0.14 * (1 - k) - 0.12 * flare * (1 - k * 0.6), this.heliYaw, Math.sin(H.t * 0.8) * 0.04 * (1 - k));
      if (k >= 1) {
        H.phase = 'hover';
        H.t = 0;
        for (const r of this.ropes) r.visible = true;
      }
    } else if (H.phase === 'hover') {
      H.root.position.set(this.hover.x + Math.sin(H.t * 0.7) * 0.25, hy + Math.sin(H.t * 1.1) * 0.15, this.hover.z + Math.cos(H.t * 0.6) * 0.25);
      H.root.rotation.set(0, this.heliYaw, Math.sin(H.t * 0.9) * 0.015);
      for (const r of this.riders) this.stepRider(r, dt);
      if (!this.active && H.t > 0) {
        // Giriş bitti (normal akışta handoff): biraz bekle, çekil
        H.wait = (H.wait || 0) + dt;
        if (H.wait > C.leaveAfter) {
          H.phase = 'out';
          H.t = 0;
          for (const r of this.ropes) r.visible = false;
        }
      }
    } else if (H.phase === 'out') {
      const k = clamp(H.t / C.leaveTime, 0, 1);
      const e = k * k;
      H.root.position.set(this.hover.x + this.fwd.x * e * 230, hy + e * 55, this.hover.z + this.fwd.z * e * 230);
      H.root.rotation.set(-0.18 * Math.min(1, k * 3), this.heliYaw, 0);
      if (k >= 1) {
        this.disposeHeli();
        return;
      }
    }
    if (H.rotors) spinRotors(H, dt, 30);
    else {
      H.rotor.rotation.y += dt * 28;
      H.tail.rotation[H.tailAxis || 'x'] += dt * 40;
    }
    this.updateEscort(dt);
    const lowY = H.root.position.y - this.groundY;
    if (this.dust) this.dust.rate = lowY < 13 ? 40 * (1 - lowY / 13) : 0;
    this.ropes.forEach((r, i) => {
      if (!r.visible) return;
      this.ropePoint(i ? 1 : -1, _v);
      const p = r.geometry.attributes.position;
      p.setXYZ(0, _v.x, _v.y, _v.z);
      p.setXYZ(1, _v.x + Math.sin(H.t * 2 + i) * 0.15, this.groundY + 0.05, _v.z);
      p.needsUpdate = true;
    });
    g.audio.updateRotor?.(H.root.position);
    if (this.active && this.t >= T.handoff) this.end();
  }

  // Refakat helikopteri: gelişte nakliyenin yanında, sonra öne geçip yükselerek bölgeyi kollar
  updateEscort(dt) {
    const E = this.escort;
    if (!E) return;
    const H = this.heli;
    const T = this.T;
    // Kendi saati: giriş bitince de (atlanınca dahil) uçmayı sürdürür
    this.et = (this.et || 0) + dt;
    const et = this.active ? this.t : Math.max(this.et, this.t);
    this.et = et;
    const [ox, oy, ob] = VEHICLE_PROPS.escort;
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const k = clamp((et - T.recon) / (T.inbound - T.recon), 0, 1);
    // Gelişte nakliyenin ayarlı yerinde; nakliye yavaşlayınca refakat aynı hızla geçer ve tırmanır
    const base = _v.copy(this.from).lerp(this.hover, Math.min(1, et <= T.recon ? 0 : (et - T.recon) / (T.inbound - T.recon)));
    base.y = lerp(this.from.y, this.hover.y + 8, smoothstep(k));
    const pass = Math.max(0, et - T.inbound) * 26;
    E.root.position.set(base.x + rx * ox - this.fwd.x * ob + this.fwd.x * pass, base.y + oy + pass * 0.35, base.z + rz * ox - this.fwd.z * ob + this.fwd.z * pass);
    E.root.rotation.set(0.12 + (pass > 0 ? 0.08 : 0), this.heliYaw, -0.06 + Math.sin(et * 0.7) * 0.03);
    spinRotors(E, dt, 32);
    // Görüşten çıkınca kaldırılır
    if (et > T.handoff + 8) {
      E.root.removeFromParent();
      this.escort = null;
    }
  }

  stepRider(r, dt) {
    if (r.landed) return;
    const st = riderStart(r.i, this.T);
    if (this.t < st && this.active) return;
    const A = r.a;
    if (!r.started) {
      r.started = true;
      r.t = 0;
      A.model.root.visible = true;
    }
    r.t += dt;
    const k = clamp(r.t / INTRO.rappelTime, 0, 1);
    this.ropePoint(r.side, _v);
    const top = _v.y - 0.6;
    // Hızlı iniş, yere yakın frenleme
    const y = lerp(top, this.groundY, k < 0.85 ? (k / 0.85) * 0.95 : 0.95 + ((k - 0.85) / 0.15) * 0.05);
    A.pos.set(_v.x, y, _v.z);
    A.yaw = this.heliYaw + (Math.PI / 2) * r.side;
    A.animate(dt, 'rappel');
    if (k >= 1) this.land(r);
  }

  updateUi() {
    if (!this.el) return;
    const t = this.t;
    const T = this.T;
    this.$.chap.classList.toggle('on', t > 0.4 && t < T.rappel);
    this.$.card.classList.toggle('on', t > 0.5 && t < T.recon - 0.2);
    let idx = -1;
    this.subs.forEach((s, i) => {
      if (t >= s.at && t < s.to) idx = i;
    });
    if (idx !== this.subIdx) {
      this.subIdx = idx;
      const s = this.subs[idx];
      if (s) {
        this.$.who.textContent = s.who;
        this.$.line.textContent = s.text;
      }
      this.$.subs.classList.toggle('on', !!s);
    }
  }

  // Kamera: oyuncunun kamerası (applyCamera) zaten yazıldı; çekim onun üstüne yazılır
  applyCamera(cam) {
    if (!this.active) return;
    if (this.cine) return this.cineCamera(cam);
    const H = this.heli;
    const { shot, k } = shotAt(this.t, this.T);
    // Oyuncunun gözü (devir hedefi)
    const eyePos = _v2.copy(cam.position);
    const eyeQuat = _q.copy(cam.quaternion);
    const eyeFov = cam.fov;
    if (shot === 'recon') {
      this.reconPos(k, this.reconFrom.dir, this.reconFrom.lift, cam.position);
      _look.copy(this.focus).setY(this.focus.y + 1.5);
      this.lookAt(cam, _look);
    } else if (shot === 'inbound' && H) {
      // Takip: sağ arkadan, helikopter yaklaştıkça kamera yanına alçalır
      const e = smoothstep(k);
      const side = lerp(16, 10, e);
      const back = lerp(22, 12, e);
      const up = lerp(3, -1.5, e);
      _v.set(side, up, back);
      _v.applyAxisAngle(UP, this.heliYaw).add(H.root.position);
      // Duvara girmesin: helikopterden kameraya ışın
      this.clampCam(H.root.position, _v);
      cam.position.copy(_v);
      _look.copy(H.root.position).addScaledVector(this.fwd, 6);
      this.lookAt(cam, _look);
    } else if (shot === 'rappel' || shot === 'handoff') {
      this.rappelPose(shot === 'rappel' ? k : 1, cam.position, _look);
      this.lookAt(cam, _look);
      if (shot === 'handoff') {
        const e = smoothstep(k);
        cam.position.lerp(eyePos, e);
        cam.quaternion.slerp(eyeQuat, e);
        cam.fov = lerp(INTRO.fov, eyeFov, e);
        cam.updateProjectionMatrix();
        return;
      }
    }
    cam.fov = INTRO.fov;
    cam.updateProjectionMatrix();
  }

  // Yerden çekim: helikopterin yanında, iplere ve inen askerlere bakar; temiz görüş için taraf seçilir
  rappelPose(k, outPos, outLook) {
    if (!this.rappelSide) {
      const W = this.game.world;
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      _look.copy(this.hover).setY(this.groundY + 4);
      const cands = [
        [15, 8],
        [-15, 8],
        [10, 16],
        [-10, 16],
        [0, 18],
      ];
      this.rappelSide = cands[cands.length - 1];
      for (const c of cands) {
        _v.set(this.hover.x + rx * c[0] - this.fwd.x * c[1], this.groundY + INTRO.rappelCamY[1], this.hover.z + rz * c[0] - this.fwd.z * c[1]);
        if (W.lineOfSight(_look, _v) && !this.solidAt(_v)) {
          this.rappelSide = c;
          break;
        }
      }
    }
    const [r, b] = this.rappelSide;
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const push = lerp(1, 0.82, smoothstep(k)); // yavaş yaklaşma
    // Göz hizasından biraz yüksekte: engebeli zeminde kaya ve tümsek çekimi kapatmasın
    outPos.set(this.hover.x + (rx * r - this.fwd.x * b) * push, this.groundY + lerp(INTRO.rappelCamY[0], INTRO.rappelCamY[1], smoothstep(k)), this.hover.z + (rz * r - this.fwd.z * b) * push);
    outLook.set(this.hover.x, this.groundY + lerp(INTRO.hoverY * 0.9, 3.2, smoothstep(k)), this.hover.z);
  }

  solidAt(p) {
    for (const c of this.game.world.query(p.x - 0.3, p.z - 0.3, p.x + 0.3, p.z + 0.3)) {
      if (p.y > c.min.y && p.y < c.max.y && p.x + 0.3 > c.min.x && p.x - 0.3 < c.max.x && p.z + 0.3 > c.min.z && p.z - 0.3 < c.max.z) return true;
    }
    return false;
  }

  clampCam(from, to) {
    const W = this.game.world;
    _look.subVectors(to, from);
    const len = _look.length();
    if (len < 1e-3) return;
    _look.divideScalar(len);
    const hit = W.raycast(from, _look, len, _ray);
    if (hit && hit.dist < len) to.copy(from).addScaledVector(_look, Math.max(2, hit.dist - 0.8));
  }

  lookAt(cam, target) {
    _m.lookAt(cam.position, target, UP);
    cam.quaternion.setFromRotationMatrix(_m);
  }

  disposeHeli() {
    const g = this.game;
    if (this.escort) {
      this.escort.root.removeFromParent();
      this.escort = null;
    }
    if (this.heli) {
      this.heli.root.removeFromParent();
      this.heli = null;
    }
    for (const r of this.ropes || []) {
      r.geometry.dispose();
      r.material.dispose();
      r.removeFromParent();
    }
    this.ropes = [];
    if (this.dust) {
      g.effects.removeEmitter(this.dust);
      this.dust = null;
    }
    // Başka helikopter (tahliye, destek) sesi kullanmıyorsa rotoru sustur
    const M = g.mission;
    if (!M?.heli && !M?.support?.drops?.length) g.audio.stopRotor?.();
  }

  // Sahne değişince (yeni görev, menü, çevrim içi) yarım kalan giriş temizlenir
  dispose() {
    const wasActive = this.active;
    this.active = false;
    this.holding = false;
    if (wasActive) {
      // Askerler listeye döner (sahne zaten atılıyorsa zararsız)
      for (const r of this.riders || []) if (!this.game.allies.list.includes(r.a)) this.game.allies.list.push(r.a);
      document.body.classList.remove('levelIntro');
    }
    this.disposeHeli();
    this.riders = [];
    if (this.el) {
      this.el.hidden = true;
      this.el.classList.remove('on');
    }
  }
}
