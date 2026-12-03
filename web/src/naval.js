// Deniz muharebesi (maps/fleet.js → naval): oyuncunun çarpıştığı alan yalnız düşman uçak gemisinin güvertesi;
// çevresindeki her şey görsel ve bu dosyada yürür (kullanıcı isteği: "uçaklar kalkacak, helikopterler gelecek,
// uçaksavarlar ateş edecek, askerler gemilerin üzerinde nöbet tutacak, hepsi çalışacak"):
//   • gemiler (Sketchfab: Hornet, Oswald Boelcke, Yukikaze, Z-57; kullanıcı yükledi) suda yavaşça ilerler ve
//     sallanır, dümen suyu köpürür; dost ve düşman muhripler birbirine top atar (namlu alevi, su sütunu, isabet)
//   • B-25 uçakları dost uçak gemisinin güvertesinde sıraya dizilir, sırayla kalkar, düşman gemisine dalış yapar
//     (bomba su sütunları, pruvada patlama), uçaksavar sağken bazıları vurulup dumanla denize düşer
//   • Tiger taarruz helikopterleri gemi çevresinde döner, roket atar; düşman uçaksavarlarının çevresinde flak
//   • nöbetçiler (Sketchfab "Modern Tactical Soldier", rigsiz heykel) dost güvertelerde nöbette
// Hasar yok: oyunun kuralı (tim, düşman, oyuncu) güvertede; burası savaşın havası. Bellek ayrılmaz, geçici
// vektörler modül düzeyinde; parçacıklar efekt havuzundan.
import * as THREE from 'three';
import { NAVAL } from './config.js';
import { vehicleReady, buildVehicle, buildFarVehicle, spinRotors } from './vehicleProps.js';
import { buildHelicopter } from './models.js';
import { rand, clamp, lerp, smoothstep, dirToYaw } from './util.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _c = new THREE.Color();

export class NavalBattle {
  constructor(game, mission, spec) {
    this.game = game;
    this.mission = mission;
    this.spec = spec;
    this.water = spec.water;
    this.t = 0;
    this.ships = [];
    this.planes = [];
    this.helis = [];
    this.shells = []; // uçuştaki top mermileri: { from, to, t, life, hit, target }
    this.parked = []; // dost uçak gemisinde sıradaki uçaklar
    this.launchT = 6;
    this.flakT = 0;
    this.drops = []; // düşman helikopteri asker indirir (dalgalar)
    this.deckShellT = spec.shellDeck?.every || 0;
    this.strike = spec.strikeAt || [0, 0]; // uçakların saldırdığı düşman gemisi
    this.boom = null; // final: düşman gemisinin zincirleme patlaması
    this.build();
  }

  build() {
    const g = this.game;
    for (const s of this.spec.ships) {
      if (!vehicleReady(s.id)) continue;
      const v = buildVehicle(s.id);
      const base = new THREE.Vector3(s.pos[0], this.water - (v.info.draft || 0), s.pos[1]);
      v.root.position.copy(base);
      v.root.rotation.y = s.yaw;
      v.root.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
      g.scene.add(v.root);
      // Uzak görünüm: modelin kendi parçaları (sonradan eklenen nöbetçi ve uçaklar değil) ile sade kopyası değişir
      const far = buildFarVehicle(s.id);
      const full = v.root.children.slice();
      if (far) {
        far.visible = false;
        v.root.add(far);
      }
      const ship = { ...s, v, base, far, full, isFar: false, deck: NAVAL.deck[s.id] ?? 12, phase: rand(0, 6), gunT: rand(2, NAVAL.gunEvery), hp: NAVAL.shipHp, burning: null };
      this.ships.push(ship);
      if (s.carrier) this.addSentries(ship, Math.ceil(this.spec.sentries / 2));
      else this.addSentries(ship, 2);
    }
    this.carrier = this.ships.find((s) => s.carrier && s.id === (this.spec.launchFrom || 'hornet')) || this.ships.find((s) => s.carrier);
    this.slot = 0;
    if (this.carrier && vehicleReady('b25')) while (this.slot < NAVAL.parkedPlanes) this.parkPlane(this.slot++);
    if (vehicleReady('tiger')) {
      for (let i = 0; i < (this.spec.helis || 0); i++) {
        const v = buildVehicle('tiger');
        g.scene.add(v.root);
        this.helis.push({ v, a: (i / this.spec.helis) * Math.PI * 2, r: NAVAL.heliRadius + i * 40, h: NAVAL.heliHeight + i * 14, rocketT: rand(3, 8), dir: i % 2 ? -1 : 1 });
      }
    }
  }

  // Heykel nöbetçiler: geminin güvertesinde, gövde boyunca iki sıra, dışa bakar
  // Uzaktaki gemi sade kopyasıyla, nöbetçileri gizli (170 m ötede insan boyu iki piksel; heykel başına 15 bin üçgen)
  updateDetail(s, cam) {
    if (!s.far) return;
    const dx = s.base.x - cam.x;
    const dz = s.base.z - cam.z;
    const half = (s.v.info.length || 100) * 0.5;
    const d = Math.max(0, Math.hypot(dx, dz) - half);
    const far = s.isFar ? d > NAVAL.farDist - NAVAL.farHyst : d > NAVAL.farDist;
    if (far === s.isFar) return;
    s.isFar = far;
    s.far.visible = far;
    for (const o of s.full) o.visible = !far;
    for (const o of s.sentries || []) o.visible = !far;
  }

  addSentries(ship, n) {
    if (!vehicleReady('tacsoldier')) return;
    const len = ship.v.info.length || 100;
    for (let i = 0; i < n; i++) {
      const s = buildVehicle('tacsoldier');
      const side = i % 2 ? 1 : -1;
      const along = lerp(-0.32, 0.32, (i + 0.5) / n) * len;
      s.root.userData.local = new THREE.Vector3(side * NAVAL.sentrySide, ship.deck, along);
      s.root.userData.yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      s.root.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
      ship.v.root.add(s.root);
      (ship.sentries ||= []).push(s.root);
      // Gemi kökü ölçeklenmemiş (iç grup ölçekli): yerel nokta doğrudan metre
      s.root.position.copy(s.root.userData.local);
      s.root.rotation.y = s.root.userData.yaw;
    }
  }

  // Dost uçak gemisinin kıç güvertesinde sıradaki uçak (gemi uzayında, burun gemi burnuna)
  parkPlane(i) {
    const C = this.carrier;
    const v = buildVehicle('b25');
    v.root.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    const len = C.v.info.length;
    const k = i % NAVAL.parkedPlanes;
    v.root.position.set((k % 2 ? 1 : -1) * 6, C.deck, len * NAVAL.parkFrom + Math.floor(k / 2) * 20);
    C.v.root.add(v.root);
    this.parked.push(v);
  }

  launch() {
    const C = this.carrier;
    const v = this.parked.shift();
    if (!v || !C) return;
    v.root.position.x = 0; // pist ekseni
    // Gemi uzayından dünyaya: kalkış pisti gemi ekseni boyunca, burna doğru (-Z)
    v.root.getWorldPosition(_v);
    C.v.root.remove(v.root);
    this.game.scene.add(v.root);
    v.root.position.copy(_v);
    const yaw = C.v.root.rotation.y;
    v.root.rotation.set(0, yaw, 0);
    this.planes.push({ v, phase: 'roll', t: 0, speed: 0, yaw, pitch: 0, roll: 0, deckY: _v.y, bombs: NAVAL.bombs, bombT: 0, smoke: 0, target: null });
    // Sıraya yenisi (boşalan yere)
    this.parkPlane(this.slot++);
  }

  aaAlive() {
    return (this.mission.aa || []).filter((a) => !a.destroyed).length;
  }

  update(dt) {
    if (!dt) return;
    this.t += dt;
    const g = this.game;
    const fx = g.effects;
    // Gemiler: ilerle, sallan, dümen suyu
    for (const s of this.ships) {
      if (s.speed) {
        s.base.x += -Math.sin(s.yaw) * s.speed * dt;
        s.base.z += -Math.cos(s.yaw) * s.speed * dt;
      }
      const R = s.v.root;
      this.updateDetail(s, g.camera.position);
      R.position.set(s.base.x, s.base.y + Math.sin(this.t * 0.5 + s.phase) * 0.25, s.base.z);
      R.rotation.set(Math.sin(this.t * 0.37 + s.phase) * 0.006, s.yaw, Math.sin(this.t * 0.29 + s.phase * 2) * 0.012);
      if (s.speed && Math.random() < dt * 6) {
        const half = (s.v.info.length || 100) * 0.5;
        _v.set(s.base.x + Math.sin(s.yaw) * half, this.water + 0.3, s.base.z + Math.cos(s.yaw) * half);
        fx.smoke.spawn(_v.x + rand(-3, 3), _v.y, _v.z + rand(-3, 3), rand(-0.5, 0.5), 0.2, rand(-0.5, 0.5), rand(3, 5), 2, 7, _c.setRGB(0.9, 0.93, 0.95), 0.5, 0, 0.8);
      }
      // Top ateşi: dost → düşman muhrip, düşman → dost gemi
      s.gunT -= dt;
      if (s.gunT <= 0 && s.hp > 0) {
        s.gunT = rand(NAVAL.gunEvery * 0.6, NAVAL.gunEvery * 1.4);
        const foes = this.ships.filter((o) => o.side !== s.side && o.hp > 0);
        if (foes.length) this.fire(s, foes[(Math.random() * foes.length) | 0]);
      }
      if (s.burning && Math.random() < dt * 10) {
        _v.copy(s.burning).applyMatrix4(s.v.root.matrixWorld);
        fx.smoke.spawn(_v.x + rand(-2, 2), _v.y, _v.z + rand(-2, 2), rand(-1, 1), rand(3, 6), rand(-1, 1), rand(5, 9), 3, 14, _c.setRGB(0.12, 0.11, 0.1), 0.75, -0.4, 0.3);
        fx.add.spawn(_v.x + rand(-1.5, 1.5), _v.y, _v.z + rand(-1.5, 1.5), 0, rand(2, 5), 0, rand(0.4, 0.8), 2.5, 1, _c.setRGB(1, 0.5, 0.15), 1, -1, 1);
      }
    }
    this.updateShells(dt);
    for (let i = this.drops.length - 1; i >= 0; i--) if (this.updateDrop(this.drops[i], dt)) this.drops.splice(i, 1);
    // Düşman gemileri bizim güverteye ateş eder (amiral gemisi bölümü): oyuncunun hemen yanına düşmez
    const SD = this.spec.shellDeck;
    if (SD && this.game.state === 'playing' && !this.game.intro?.active) {
      this.deckShellT -= dt;
      if (this.deckShellT <= 0) {
        this.deckShellT = rand(SD.every * 0.7, SD.every * 1.3);
        this.shellDeck(SD);
      }
    }
    if (this.boom) this.updateFinale(dt);
    // Uçaklar: kalkış sırası (uçaksavarlar susunca daha sık)
    this.launchT -= dt;
    if (this.launchT <= 0) {
      this.launchT = this.spec.launchEvery * (this.aaAlive() ? 1 : 0.7);
      this.launch();
    }
    for (let i = this.planes.length - 1; i >= 0; i--) if (this.updatePlane(this.planes[i], dt)) this.planes.splice(i, 1);
    for (const h of this.helis) this.updateHeli(h, dt);
    // Flak: düşman uçaksavarları sağken uçakların çevresinde kara bulutçuklar
    this.flakT -= dt;
    if (this.flakT <= 0 && this.aaAlive()) {
      this.flakT = rand(0.15, 0.45);
      const p = this.planes.find((q) => q.phase === 'attack' || q.phase === 'climb');
      const tgt = p ? p.v.root.position : _w.set(rand(-200, 200), rand(80, 160), rand(-300, 300));
      this.flak(_v.copy(tgt).add(_w.set(rand(-35, 35), rand(-15, 25), rand(-35, 35))));
    }
  }

  // Top atışı: namlu alevi, ses, uçuş süresi sonra hedefin yakınında su sütunu ya da isabet
  fire(from, to) {
    const len = from.v.info.length || 100;
    _v.set(0, from.deck + 3, -len * rand(0.15, 0.32)).applyMatrix4(from.v.root.matrixWorld);
    this.game.effects.add.spawn(_v.x, _v.y, _v.z, 0, 0, 0, 0.12, 7, 2, _c.setRGB(1, 0.75, 0.4), 1);
    this.game.effects.smoke.spawn(_v.x, _v.y, _v.z, rand(-1, 1), 1.5, rand(-1, 1), 3, 3, 9, _c.setRGB(0.55, 0.55, 0.55), 0.6, -0.2, 0.6);
    this.game.audio.explosion(_v, 0.5);
    const hit = Math.random() < NAVAL.hitChance;
    const tl = (to.v.info.length || 100) * 0.35;
    const aim = new THREE.Vector3(rand(-tl * 0.1, tl * 0.1), hit ? to.deck + 2 : 0, rand(-tl, tl)).applyMatrix4(to.v.root.matrixWorld);
    if (!hit) aim.add(_w.set(rand(-40, 40), 0, rand(-40, 40))).setY(this.water);
    this.shells.push({ from: _v.clone(), to: aim, t: 0, life: clamp(_v.distanceTo(aim) / 420, 1.2, 4), hit, target: to });
  }

  updateShells(dt) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.t += dt;
      if (s.t < s.life) continue;
      this.shells.splice(i, 1);
      if (s.fn) s.fn();
      else if (s.hit) {
        this.blast(s.to, 1.4);
        s.target.hp--;
        if (!s.target.burning) s.target.burning = s.target.v.root.worldToLocal(s.to.clone());
      } else this.splash(s.to, 1);
    }
  }

  // Su sütunu (bomba/top denize düştü): beyaz köpük + yükselen sis
  splash(pos, k = 1) {
    const fx = this.game.effects;
    const y = this.water + 0.2;
    for (let i = 0; i < 18 * k; i++) fx.smoke.spawn(pos.x + rand(-2, 2) * k, y, pos.z + rand(-2, 2) * k, rand(-2, 2), rand(8, 22) * k, rand(-2, 2), rand(1.5, 3), 1.5 * k, 6 * k, _c.setRGB(0.88, 0.92, 0.95), 0.7, 9, 0.5);
    for (let i = 0; i < 10 * k; i++) {
      const a = (i / 10) * Math.PI * 2;
      fx.smoke.spawn(pos.x, y, pos.z, Math.cos(a) * 7 * k, 0.4, Math.sin(a) * 7 * k, 2.2, 2 * k, 6 * k, _c.setRGB(0.9, 0.94, 0.96), 0.5, 0, 1.6);
    }
    _w.set(pos.x, y, pos.z);
    this.game.audio.explosion(_w, 0.35 * k);
  }

  // Havada ya da gemide patlama (zemin tozu halkası olmadan; efekt halkası güverte y = 0 varsayar)
  blast(pos, k = 1) {
    const fx = this.game.effects;
    for (let i = 0; i < 24 * k; i++) fx.add.spawn(pos.x + rand(-1, 1), pos.y + rand(0, 1), pos.z + rand(-1, 1), rand(-7, 7) * k, rand(1, 9) * k, rand(-7, 7) * k, rand(0.35, 0.8), 1.5 * k, 4 * k, _c.setRGB(1, rand(0.45, 0.75), rand(0.1, 0.3)), 1, -1, 4);
    for (let i = 0; i < 16 * k; i++) {
      const v = rand(0.12, 0.26);
      fx.smoke.spawn(pos.x + rand(-1.5, 1.5), pos.y + rand(0, 2), pos.z + rand(-1.5, 1.5), rand(-2.5, 2.5), rand(2, 5), rand(-2.5, 2.5), rand(3, 6), 2 * k, 8 * k, _c.setRGB(v, v, v * 0.95), 0.8, -0.3, 0.8);
    }
    this.game.audio.explosion(pos, 0.7 * k);
  }

  flak(pos) {
    const fx = this.game.effects;
    fx.add.spawn(pos.x, pos.y, pos.z, 0, 0, 0, 0.1, 3, 1, _c.setRGB(1, 0.7, 0.3), 1);
    for (let i = 0; i < 5; i++) fx.smoke.spawn(pos.x + rand(-1, 1), pos.y + rand(-1, 1), pos.z + rand(-1, 1), rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1), rand(2.5, 4), 2, 5, _c.setRGB(0.08, 0.08, 0.08), 0.85, 0, 0.6);
  }

  // Uçak: pistte hızlan, kalk, düşman gemisine dalış ve bombalama, uzaklaş; uçaksavar vurursa dumanla düş
  updatePlane(p, dt) {
    const R = p.v.root;
    p.t += dt;
    const P = NAVAL.plane;
    const fwd = _w.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    if (p.phase === 'roll') {
      p.speed = Math.min(P.takeoff, p.speed + P.accel * dt);
      if (p.speed >= P.takeoff) p.phase = 'climb';
    } else if (p.phase === 'climb') {
      p.speed = Math.min(P.cruise, p.speed + P.accel * 0.5 * dt);
      p.pitch = lerp(p.pitch, 0.18, dt);
      // Düşman gemisine dön (oyuncunun gemisi orijinde)
      const want = dirToYaw(this.strike[0] - R.position.x, this.strike[1] - R.position.z);
      p.yaw = turn(p.yaw, want, P.turnRate * dt);
      if (R.position.y > this.water + P.attackAlt) p.phase = 'attack';
    } else if (p.phase === 'attack') {
      p.speed = P.cruise;
      p.pitch = lerp(p.pitch, R.position.y > this.water + P.attackAlt * 0.6 ? -0.08 : 0.02, dt);
      const want = dirToYaw(this.strike[0] - R.position.x, this.strike[1] - R.position.z);
      p.yaw = turn(p.yaw, want, P.turnRate * 0.6 * dt);
      const d = Math.hypot(R.position.x - this.strike[0], R.position.z - this.strike[1]);
      if (d < P.bombRange && p.bombs > 0) {
        p.bombT -= dt;
        if (p.bombT <= 0) {
          p.bombT = P.bombGap;
          p.bombs--;
          // Bomba: gemi çevresine ya da oyuncudan uzaksa pruvanın ucuna
          const player = this.game.player.pos;
          const onUs = !this.strike[0] && !this.strike[1];
          const bow = _v.set(rand(-14, 8), 2, rand(-112, -96));
          if (onUs && player.distanceTo(bow) > NAVAL.safeDist && Math.random() < 0.5) this.later(1.2, () => this.blast(bow.clone(), 1.3));
          else {
            const at = _v.set(R.position.x + fwd.x * 30 + rand(-20, 20), this.water, R.position.z + fwd.z * 30 + rand(-20, 20));
            if (Math.abs(at.x) < 30 && Math.abs(at.z) < 130) at.x = Math.sign(at.x || 1) * rand(36, 60);
            if (!onUs) at.y = this.water + (Math.random() < 0.45 ? 18 : 0); // uzaktaki düşman gemisine isabet
            const spot = at.clone();
            this.later(1.4, () => (spot.y > this.water + 1 ? this.blast(spot, 1.6) : this.splash(spot, 1.3)));
          }
        }
      }
      // Uçaksavar sağken vurulma şansı (gemiye yakınken)
      if (d < P.bombRange * 1.6 && this.aaAlive() && Math.random() < dt * P.shotDown * this.aaAlive()) p.phase = 'falling';
      if (d > P.bombRange && p.bombs <= 0) p.phase = 'away';
    } else if (p.phase === 'away') {
      p.pitch = lerp(p.pitch, 0.12, dt);
      if (p.t > 120 || Math.hypot(R.position.x, R.position.z) > P.despawn) return this.removePlane(p);
    } else if (p.phase === 'falling') {
      p.pitch = Math.max(-0.7, p.pitch - dt * 0.25);
      p.roll += dt * 1.2;
      if (Math.random() < dt * 30) this.game.effects.smoke.spawn(R.position.x, R.position.y, R.position.z, rand(-1, 1), rand(0, 1), rand(-1, 1), rand(3, 5), 1.5, 6, _c.setRGB(0.1, 0.1, 0.1), 0.8, -0.2, 0.3);
      if (R.position.y <= this.water + 1) {
        this.splash(R.position, 2);
        this.blast(R.position, 1);
        return this.removePlane(p);
      }
    }
    // Hareket: burun yönünde, yunuslama yüksekliği değiştirir
    const vy = p.phase === 'roll' ? 0 : Math.sin(p.pitch) * p.speed;
    R.position.x += fwd.x * p.speed * Math.cos(p.pitch) * dt;
    R.position.z += fwd.z * p.speed * Math.cos(p.pitch) * dt;
    R.position.y += vy * dt;
    if (p.phase === 'falling') R.position.y -= 18 * dt;
    if (p.phase === 'roll') R.position.y = p.deckY;
    R.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
    spinRotors(p.v, dt, 40);
    return false;
  }

  removePlane(p) {
    p.v.root.removeFromParent();
    return true;
  }

  later(sec, fn) {
    this.shells.push({ t: 0, life: sec, fn });
  }

  // Taarruz helikopteri: düşman gemisinin çevresinde daire, ara ara pruvaya roket
  updateHeli(h, dt) {
    h.a += (dt * NAVAL.heliSpeed * h.dir) / h.r;
    const R = h.v.root;
    R.position.set(Math.cos(h.a) * h.r, this.water + h.h + Math.sin(this.t * 0.6 + h.a) * 3, Math.sin(h.a) * h.r - 20);
    // Model burnu -Z: lookAt +Z'yi hedefe çevirir, yarım tur döndürülür; dönüşe yatış
    R.lookAt(Math.cos(h.a + 0.2 * h.dir) * h.r, R.position.y, Math.sin(h.a + 0.2 * h.dir) * h.r - 20);
    R.rotateY(Math.PI);
    R.rotateZ(-0.2 * h.dir);
    R.rotateX(-0.1);
    spinRotors(h.v, dt, 34);
    h.rocketT -= dt;
    if (h.rocketT <= 0) {
      h.rocketT = rand(5, 11);
      const player = this.game.player.pos;
      const tgt = new THREE.Vector3(rand(-14, 10), 1.5, rand(-110, -92));
      // Yalnız üstünde savaşılan gemi düşmanınsa (strikeAt orijin) pruvasına roket; amiral gemisinde ateş yok
      if (!this.strike[0] && !this.strike[1] && player.distanceTo(tgt) > NAVAL.safeDist) {
        this.game.effects.tracer(R.position.clone(), tgt, 160, 0.12);
        this.later(R.position.distanceTo(tgt) / 160, () => this.blast(tgt, 0.9));
      }
    }
  }

  // Düşman helikopteri dalgayı indirir: denizden gelir, güvertenin üstünde asılı kalır, askerler iple iner.
  // spawn(u, pos, k): görevin dalga askerini kurar (mission.spawnDropUnit)
  heliDrop(units, spawn, opts = {}) {
    const g = this.game;
    const v = vehicleReady('seahawk') ? buildVehicle('seahawk') : null;
    const h = v || buildHelicopter();
    h.root.visible = true;
    g.scene.add(h.root);
    const c = new THREE.Vector3();
    for (const u of units) c.add(u.pos);
    c.divideScalar(units.length || 1).setY(0);
    const from = new THREE.Vector3(...(opts.from || [c.x + rand(-80, 80), 0, c.z - 420]));
    from.y = 60;
    const ropes = [-1, 1].map(() => {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x151515 }));
      line.frustumCulled = false;
      line.visible = false;
      g.scene.add(line);
      return line;
    });
    // Düşman helikopteri koyu: gövdeye kırmızımsı ton (dost Seahawk'tan ayırt edilsin)
    if (v) v.root.traverse((o) => o.isMesh && (o.material = o.material.clone(), o.material.color?.multiplyScalar(0.55)));
    this.drops.push({ h, units, spawn, c, from, yaw: dirToYaw(c.x - from.x, c.z - from.z), phase: 'in', t: 0, k: 0, ropes, rope: v?.info.rope || [1.35, 2.4, -0.4] });
  }

  updateDrop(d, dt) {
    const H = d.h;
    d.t += dt;
    const hy = NAVAL.dropHover;
    if (d.phase === 'in') {
      const k = clamp(d.t / NAVAL.dropFly, 0, 1);
      const e = 1 - Math.pow(1 - k, 2.2);
      H.root.position.set(lerp(d.from.x, d.c.x, e), lerp(d.from.y, hy, smoothstep(k)), lerp(d.from.z, d.c.z, e));
      H.root.rotation.set(0.14 * (1 - k), d.yaw, 0);
      if (k >= 1) (d.phase = 'hover'), (d.t = 0), d.ropes.forEach((r) => (r.visible = true));
    } else if (d.phase === 'hover') {
      H.root.position.set(d.c.x + Math.sin(d.t * 0.7) * 0.3, hy + Math.sin(d.t * 1.1) * 0.2, d.c.z);
      H.root.rotation.set(0, d.yaw, Math.sin(d.t) * 0.015);
      // İplerin dibinden sırayla iner (her biri dalganın kendi noktasına yürür)
      while (d.k < d.units.length && d.t > 0.6 + d.k * NAVAL.dropGap) {
        const side = d.k % 2 ? 1 : -1;
        _v.set(side * d.rope[0], 0, -d.rope[2]);
        H.root.localToWorld(_v);
        d.spawn(d.units[d.k], _v.setY(0).clone(), d.k);
        d.k++;
      }
      if (d.k >= d.units.length && d.t > 0.6 + d.k * NAVAL.dropGap + 1.5) (d.phase = 'out'), (d.t = 0), d.ropes.forEach((r) => (r.visible = false));
    } else {
      const k = clamp(d.t / 7, 0, 1);
      H.root.position.set(d.c.x - Math.sin(d.yaw) * k * k * 250, hy + k * k * 60, d.c.z - Math.cos(d.yaw) * k * k * 250);
      H.root.rotation.set(-0.18 * Math.min(1, k * 3), d.yaw, 0);
      if (k >= 1) {
        H.root.removeFromParent();
        for (const r of d.ropes) r.removeFromParent();
        return true;
      }
    }
    if (H.rotors) spinRotors(H, dt, 30);
    else {
      H.rotor.rotation.y += dt * 28;
      H.tail.rotation[H.tailAxis || 'x'] += dt * 40;
    }
    d.ropes.forEach((r, i) => {
      if (!r.visible) return;
      _v.set((i ? 1 : -1) * d.rope[0], d.rope[1], -d.rope[2]);
      H.root.localToWorld(_v);
      const p = r.geometry.attributes.position;
      p.setXYZ(0, _v.x, _v.y, _v.z);
      p.setXYZ(1, _v.x, 0.05, _v.z);
      p.needsUpdate = true;
    });
    return false;
  }

  // Güverteye düşman top mermisi: önce ıslık ve suda ölçüm atışları, sonra güvertede patlama (hasar verir)
  shellDeck(SD) {
    const g = this.game;
    const P = g.player.pos;
    for (let k = 0; k < 8; k++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(SD.minDist, SD.maxDist);
      const x = P.x + Math.cos(a) * r;
      const z = P.z + Math.sin(a) * r;
      if (!g.nav?.isWalkable(x, z, 0)) continue;
      const at = new THREE.Vector3(x, 0, z);
      this.later(SD.delay, () => {
        g.explode(at, SD.radius, SD.damage, 'enemy');
        this.blast(at.clone().setY(0.5), 0.9);
      });
      return;
    }
    // Güvertede yer yoksa geminin yanına su sütunu
    this.splash(_v.set(P.x + (Math.random() < 0.5 ? -40 : 40), this.water, P.z + rand(-30, 30)), 1.4);
  }

  // Final: üstünde durduğumuz düşman gemisi zincirleme patlar ve batar (tahliye helikopteri kalkarken)
  finale() {
    if (this.boom) return;
    const root = this.game.world.backdropRoots?.deck;
    this.boom = { t: 0, next: 0, root, base: root ? root.position.clone() : null, n: 0 };
    if (root) root.matrixAutoUpdate = true;
  }

  updateFinale(dt) {
    const B = this.boom;
    B.t += dt;
    const F = NAVAL.finale;
    if (B.t >= B.next && B.n < F.blasts) {
      B.next = B.t + rand(F.gap[0], F.gap[1]) * (B.n < 3 ? 1.6 : 1);
      B.n++;
      // Pruvadan kıça doğru ilerleyen patlamalar; ortadakiler en büyüğü (kazan dairesi)
      const z = lerp(-100, 120, B.n / F.blasts) + rand(-15, 15);
      const big = B.n === Math.round(F.blasts * 0.55);
      const p = new THREE.Vector3(rand(-18, 20), big ? 4 : rand(0, 12), z);
      this.blast(p, big ? 4 : rand(1.4, 2.6));
      if (big) for (let i = 0; i < 4; i++) this.blast(p.clone().add(new THREE.Vector3(rand(-12, 12), rand(0, 20), rand(-12, 12))), 3);
      this.game.effects.flashLight?.(p, 0xff8a3a, 4000, 120, 0.8);
      this.game.player.shake(big ? 1 : 0.35);
    }
    // Yangın sütunları ve batış: kıç yukarı, pruva suya
    if (Math.random() < dt * 25) {
      const p = _v.set(rand(-20, 22), rand(0, 15), rand(-110, 120));
      this.game.effects.smoke.spawn(p.x, p.y, p.z, rand(-1, 1), rand(4, 9), rand(-1, 1), rand(6, 10), 4, 18, _c.setRGB(0.1, 0.09, 0.08), 0.8, -0.5, 0.25);
      this.game.effects.add.spawn(p.x, p.y, p.z, 0, rand(3, 7), 0, rand(0.5, 1), 4, 1.5, _c.setRGB(1, 0.5, 0.15), 1, -1, 1);
    }
    if (B.root) {
      const s = smoothstep(clamp((B.t - F.sinkAfter) / F.sinkTime, 0, 1));
      B.root.position.set(B.base.x, B.base.y - s * F.sinkDepth, B.base.z);
      B.root.rotation.set(-s * F.sinkPitch, 0, s * F.sinkRoll);
    }
  }

  dispose() {
    for (const d of this.drops) {
      d.h.root.removeFromParent();
      for (const r of d.ropes) r.removeFromParent();
    }
    this.drops = [];
    for (const s of this.ships) s.v.root.removeFromParent();
    for (const p of this.planes) p.v.root.removeFromParent();
    for (const h of this.helis) h.v.root.removeFromParent();
    this.ships = [];
    this.planes = [];
    this.helis = [];
    this.shells = [];
  }
}

// Bakış açısını hedefe en kısa yoldan, en çok max kadar döndür
function turn(a, b, max) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + clamp(d, -max, max);
}
