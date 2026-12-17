// İçine binilen tahliye helikopteri (kullanıcı isteği "bizim helikopteri kaldır, onun yerine içine binilebilir yap;
// pilot da kapı nişancısı da olunabilsin, tercihe bağlı"). Eski kalkış ara sahnesinin yerine geçer (deniz final
// sahnesi hariç: orada gemi batışı senaryolu kalır).
//   Kapı nişancısı: pilot (yapay zekâ) kalkar, savaş alanının üstünde döner, oyuncu kapıdaki makineliyle kalan
//     düşmanları biçer; süre dolunca (ya da X → pilot koltuğu) bölgeden çıkılır.
//   Pilot: WASD ileri/geri/yan, Boşluk yüksel, C/Ctrl alçal, fare yön; sol tık burun roketleri; kapıdaki Alfa askeri
//     kendi başına ateş eder. Harita sınırının dışına çıkınca görev biter.
//   X (son silah tuşu; dokunmatikte SİLAH) koltuk değiştirir. Ayar: settings.heliSeat ('gunner' | 'pilot').
// Oyuncu kabinde zırhla korunur (invulnerable), konumu helikopterin konumudur (düşmanlar ona ateş eder).
import * as THREE from 'three';
import { HELI, EXTRACT } from './config.js';
import { clamp, damp, lerp, DEG } from './util.js';

const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _hq = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _hit = {};

// Kapı makinelisi: dönen namlu demeti, gövde, tutamak (prosedürel; dünya malzemesi, gölgesiz)
function buildDoorGun() {
  const root = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x24282a, roughness: 0.55, metalness: 0.35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.62), dark);
  body.position.z = 0.1;
  root.add(body);
  const spin = new THREE.Group();
  spin.position.z = -0.25;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.8, 6), dark);
    b.rotation.x = Math.PI / 2;
    b.position.set(Math.cos(a) * 0.05, Math.sin(a) * 0.05, -0.4);
    spin.add(b);
  }
  root.add(spin);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.05), dark);
  grip.position.set(0, -0.02, 0.45);
  root.add(grip);
  root.traverse((o) => (o.castShadow = false));
  return { root, spin };
}

export class HeliFlight {
  constructor(game, mission) {
    this.game = game;
    this.mission = mission;
    this.H = null;
    this.active = false;
  }

  // Oyuncu bindi (mission.board): helikopter yerde, manga içeride.
  // opts (Eğitim Merkezi kursları): center dönüş merkezi, auto yapay zekâ pilotu ayarlarının üstüne yazılanlar,
  // lockSeat koltuk değişmez, onEnd(sebep) harita dışı/uzaklaşma görevi bitirmek yerine buna gider
  start(H, seat, opts = {}) {
    const g = this.game;
    this.H = H;
    this.active = true;
    this.seat = seat === 'pilot' ? 'pilot' : 'gunner';
    this.auto = { ...HELI.auto, ...opts.auto };
    this.lockSeat = !!opts.lockSeat;
    this.onEnd = opts.onEnd || null;
    this.t = 0;
    this.phase = 'lift'; // yapay zekâ pilotu: lift → orbit → leave
    this.phaseT = 0;
    this.pos = H.root.position.clone();
    this.base = this.pos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = H.yaw;
    this.bank = 0;
    this.tilt = 0;
    this.fireT = 0;
    this.rocketT = 0;
    this.aiT = 0;
    this.spin = 0;
    this.shots = 0;
    this.leaveT = 0;
    // Dönüş merkezi: haritanın ortası ile iniş bölgesi arası (kalan düşmanlar genelde orada)
    const B = g.world.bounds;
    this.center = opts.center ? new THREE.Vector3(opts.center.x, 0, opts.center.z) : new THREE.Vector3(lerp((B.minx + B.maxx) / 2, this.base.x, 0.35), 0, lerp((B.minz + B.maxz) / 2, this.base.z, 0.35));
    this.orbitA = Math.atan2(this.base.z - this.center.z, this.base.x - this.center.x);
    // Kapı: savaş alanına bakan taraf (sağ +1, sol -1)
    const cx = this.center.x - this.pos.x;
    const cz = this.center.z - this.pos.z;
    this.side = Math.cos(this.yaw) * cx - Math.sin(this.yaw) * cz >= 0 ? 1 : -1;
    if (!this.gun) this.gun = buildDoorGun();
    H.root.add(this.gun.root);
    this.placeGun();
    // Bakış: kapıdan dışarı (nişancı) ya da burundan ileri (pilot)
    this.aimYaw = this.seat === 'gunner' ? this.yaw - this.side * Math.PI / 2 : this.yaw;
    this.aimPitch = this.seat === 'gunner' ? -0.35 : -0.12;
    g.player.invulnerable = true;
    document.body.classList.add('inHeli');
    this.announce();
  }

  announce() {
    const g = this.game;
    const msg =
      this.seat === 'pilot'
        ? `PİLOT KOLTUĞU · WASD uç, Boşluk yüksel, C alçal, fare yön, sol tık roket${this.lockSeat ? '' : ' · X: kapı makinelisi · haritadan çık'}`
        : `KAPI MAKİNELİSİ · fare nişan, sol tık ateş${this.lockSeat ? '' : ' · X: pilot koltuğu'}`;
    g.events.emit('message', msg, 'info');
    const k = document.getElementById('heliKeys');
    const swap = this.lockSeat ? '' : ' · SİLAH koltuk';
    if (k) k.textContent = g.input.touch.active ? (this.seat === 'pilot' ? `Çubuk uç · ZIPLA/ÇÖMEL yüksel/alçal · ATEŞ roket${swap}` : `ATEŞ makineli${this.lockSeat ? '' : ' · SİLAH pilot koltuğu'}`) : msg.split(' · ').slice(1).join(' · ');
  }

  placeGun() {
    const H = this.H;
    const s = this.side;
    // Hazır modelde kapı yeri gövdeden ölçülür (seat), prosedürelde ayar tablosundan
    if (H.seat) this.gun.root.position.set((H.seat.x - 0.35) * s, H.seat.y - 0.35, H.seat.z);
    else this.gun.root.position.set(EXTRACT.seat[0] * s + 0.6 * s, EXTRACT.seat[1] - 0.35, EXTRACT.seat[2]);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.gun?.root.removeFromParent();
    this.game.audio.minigun?.(0, false);
    document.body.classList.remove('inHeli');
  }

  swapSeat() {
    this.seat = this.seat === 'pilot' ? 'gunner' : 'pilot';
    // Pilot koltuğundan çıkınca yapay zekâ bulunduğu yerden dönmeye devam eder
    if (this.seat === 'gunner') {
      this.orbitA = Math.atan2(this.pos.z - this.center.z, this.pos.x - this.center.x);
      if (this.phase !== 'leave') this.phase = 'orbit';
      this.aimYaw = this.yaw - this.side * Math.PI / 2;
      this.aimPitch = -0.35;
    } else {
      this.aimYaw = this.yaw;
      this.aimPitch = -0.12;
    }
    this.game.audio.mech('equip');
    this.announce();
  }

  // Her kare (main.js → updatePlaying, oyuncunun yerine)
  update(dt, I) {
    if (!this.active) return;
    const g = this.game;
    const P = g.player;
    const S = g.settings;
    this.t += dt;
    this.phaseT += dt;
    const look = I.consumeLook();
    const k = 0.0022 * S.sensitivity;
    this.aimYaw -= look.dx * k;
    this.aimPitch = clamp(this.aimPitch - look.dy * k * (S.invertY ? -1 : 1), HELI.pitchMin, HELI.pitchMax);
    if (I.pressed('swapWeapon') && !this.lockSeat) this.swapSeat();
    if (this.seat === 'pilot') this.flyPilot(dt, I);
    else this.flyAuto(dt);
    // İniş bitti (onEnd → eğitim helikopteri yerine kondu, oyuncu indi): bu karede oyuncunun yerine yazılmaz
    if (!this.active) return;
    this.integrate(dt);
    // Kapı makinelisi: nişancıysa oyuncu, pilotsa Alfa askeri kullanır
    if (this.seat === 'gunner') this.updateGunner(dt, I);
    else {
      this.updateAiGunner(dt);
      this.updateRockets(dt, I);
    }
    // Oyuncu kabinde: düşmanların hedefi helikopter
    P.pos.copy(this.pos);
    P.pos.y += 1.2;
    P.state.vel.set(0, 0, 0);
    P.renderPos.copy(P.pos);
    P.prevPos.copy(P.pos);
    P.yaw = this.aimYaw;
    P.pitch = this.aimPitch;
    this.placeCamera(g.camera, dt);
    g.audio.updateRotor(this.pos);
    // Bölgeden çıkış: görev biter
    const B = g.world.bounds;
    const out = this.pos.x < B.minx - HELI.exitMargin || this.pos.x > B.maxx + HELI.exitMargin || this.pos.z < B.minz - HELI.exitMargin || this.pos.z > B.maxz + HELI.exitMargin;
    if (out || (this.phase === 'leave' && this.phaseT > HELI.leaveSec)) {
      if (this.onEnd) this.onEnd(out ? 'out' : 'leave');
      else this.mission.finish();
    }
  }

  // Kalktığı yere geri in (Eğitim Merkezi: kurs bitince yapay zekâ pilotu helipiste döner); bitince onEnd('landed')
  land() {
    if (!this.active || this.phase === 'land') return;
    this.phase = 'land';
    this.phaseT = 0;
  }

  // Yapay zekâ pilotu: kalk, savaş alanının üstünde dön, süre dolunca uzaklaş (ya da land() ile kalktığı yere in)
  flyAuto(dt) {
    const A = this.auto || HELI.auto;
    _v.set(0, 0, 0);
    let maxS = this.phase === 'leave' ? A.leaveSpeed : A.speed;
    if (this.phase === 'land') {
      // Tabana yaklaştıkça alçalır; üstüne gelince iniş takımına dek iner
      const L = HELI.land;
      const hd = Math.hypot(this.pos.x - this.base.x, this.pos.z - this.base.z);
      _v.set(this.base.x, this.base.y + A.alt * Math.min(1, Math.max(0, hd - L.done) / L.descent), this.base.z);
      maxS = A.speed * L.speedMult;
      if (hd < L.done && this.pos.y < this.base.y + HELI.clearance + L.height) {
        this.vel.set(0, 0, 0);
        if (this.onEnd) this.onEnd('landed');
        return;
      }
    } else if (this.phase === 'lift') {
      _v.set(this.base.x, A.alt, this.base.z);
      if (this.pos.y > A.alt - 2) (this.phase = 'orbit'), (this.phaseT = 0);
    } else if (this.phase === 'orbit') {
      this.orbitA += (A.orbitSpeed / A.orbitR) * dt * this.side;
      _v.set(this.center.x + Math.cos(this.orbitA) * A.orbitR, A.alt, this.center.z + Math.sin(this.orbitA) * A.orbitR);
      if (this.phaseT > A.orbitSec) {
        this.phase = 'leave';
        this.phaseT = 0;
        this.mission.radio('PİLOT', 'Bölge temiz sayılır, eve dönüyoruz!', 0);
      }
    } else {
      // Uzaklaş: merkezden dışarı, yükselerek
      _n.set(this.pos.x - this.center.x, 0, this.pos.z - this.center.z).normalize();
      _v.copy(this.pos).addScaledVector(_n, 60);
      _v.y = A.alt + 15;
    }
    // Hedefe doğru istenen hız (yaklaştıkça yavaşlar)
    _d.subVectors(_v, this.pos);
    const dist = _d.length();
    if (dist > 0.01) _d.multiplyScalar(Math.min(maxS, dist * 1.2) / dist);
    this.vel.x = damp(this.vel.x, _d.x, A.accel, dt);
    this.vel.y = damp(this.vel.y, _d.y, A.accel, dt);
    this.vel.z = damp(this.vel.z, _d.z, A.accel, dt);
    // Burun hareket yönüne (dönerken kapı merkeze bakar)
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 2) this.turnTo(Math.atan2(-this.vel.x, -this.vel.z), dt, A.turnRate);
  }

  // Pilot kontrolü: hız komutu (yumuşak), fareyle yön
  flyPilot(dt, I) {
    const F = HELI.pilot;
    const m = I.move();
    const up = (I.isDown('jump') ? 1 : 0) - (I.isDown('crouch') ? 1 : 0);
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const boost = I.isDown('sprint') ? F.boost : 1;
    const tx = (fx * m.y + -fz * m.x) * F.speed * boost;
    const tz = (fz * m.y + fx * m.x) * F.speed * boost;
    this.vel.x = damp(this.vel.x, tx, F.accel, dt);
    this.vel.z = damp(this.vel.z, tz, F.accel, dt);
    this.vel.y = damp(this.vel.y, up * F.climb, F.accel * 1.5, dt);
    this.turnTo(this.aimYaw, dt, F.turnRate);
  }

  turnTo(target, dt, rate) {
    let d = target - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const step = clamp(d, -rate * dt, rate * dt);
    this.yaw += step;
    // Pilotsa bakış gövdeyle döner; nişancının bakışı kapıya bağlı kalsın diye o da döner
    if (this.seat === 'gunner') this.aimYaw += step;
    return d;
  }

  // Konum: hız + çarpışma (yerden ve kutulardan yüksekte kalır), görsel eğim
  integrate(dt) {
    const g = this.game;
    const W = g.world;
    this.pos.addScaledVector(this.vel, dt);
    // Yer: altındaki en yüksek yüzey + pay (kutu tepesi ya da zemin)
    _o.set(this.pos.x, this.pos.y + 6, this.pos.z);
    _d.set(0, -1, 0);
    const h = W.raycast(_o, _d, 80, _hit);
    const floor = (h ? _o.y - h.dist : W.waterLevel ?? 0) + HELI.clearance;
    if (this.pos.y < floor) {
      this.pos.y = floor;
      if (this.vel.y < 0) this.vel.y = 0;
    }
    this.pos.y = Math.min(this.pos.y, HELI.ceiling);
    // Eğim: ileri hızla burun aşağı, yana hızla yatış
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const fwd = this.vel.x * fx + this.vel.z * fz;
    const side = this.vel.x * -fz + this.vel.z * fx;
    this.tilt = damp(this.tilt, clamp(-fwd * HELI.tiltPerMs, -0.35, 0.35), 4, dt);
    this.bank = damp(this.bank, clamp(-side * HELI.bankPerMs, -0.4, 0.4), 4, dt);
    const H = this.H;
    H.root.position.copy(this.pos);
    H.root.rotation.set(this.tilt, this.yaw, this.bank, 'YXZ');
    H.rotor.rotation.y += dt * 30;
    H.tail.rotation[H.tailAxis || 'x'] += dt * 42;
    H.root.updateMatrixWorld(true);
    if (this.mission.heliDust) this.mission.heliDust.rate = this.pos.y < 10 ? 40 * (1 - this.pos.y / 10) : 0;
  }

  // Kapı makinelisi (oyuncu): kapı yayında nişan, sürekli ateş, iz, isabet
  updateGunner(dt, I) {
    const g = this.game;
    const G = HELI.gun;
    // Kapı yayı: gövdenin yanına göre ±arc
    const doorYaw = this.yaw - this.side * Math.PI / 2;
    let d = this.aimYaw - doorYaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.aimYaw = doorYaw + clamp(d, -G.arc, G.arc);
    const firing = I.isDown('fire');
    this.spin = damp(this.spin, firing ? 1 : 0, firing ? 6 : 2, dt);
    this.gun.spin.rotation.z += dt * this.spin * 40;
    // Makineli nişan yönüne (helikopter uzayında)
    _e.set(this.aimPitch, this.aimYaw, 0, 'YXZ');
    _q.setFromEuler(_e);
    this.H.root.getWorldQuaternion(_hq);
    this.gun.root.quaternion.copy(_hq.invert()).multiply(_q);
    g.audio.minigun?.(this.spin, firing && this.spin > 0.6);
    if (!firing || this.spin < 0.6) return;
    this.fireT -= dt;
    while (this.fireT <= 0) {
      this.fireT += 60 / G.rpm;
      this.gun.root.getWorldPosition(_o);
      _d.set(0, 0, -1).applyQuaternion(_q);
      this.shoot(_o, _d, G.damage, G.errDeg, G.range, 'minigun', true);
    }
    g.player.shake(G.shake);
  }

  // Pilotken kapıdaki Alfa askeri en yakın görünen düşmana kısa seriler sıkar
  updateAiGunner(dt) {
    const g = this.game;
    const A = HELI.aiGun;
    this.aiT -= dt;
    if (this.aiT > 0) return;
    this.gun.root.getWorldPosition(_o);
    let best = null;
    let bestD = A.range;
    for (const e of g.enemies.list) {
      if (!e.alive) continue;
      const dd = e.pos.distanceTo(_o);
      if (dd >= bestD) continue;
      if (!g.world.lineOfSight(_o, e.chestPos(_v))) continue;
      best = e;
      bestD = dd;
    }
    if (!best) {
      this.aiT = 0.5;
      return;
    }
    this.aiT = A.interval;
    best.chestPos(_v);
    _d.subVectors(_v, _o).normalize();
    for (let i = 0; i < A.burst; i++) this.shoot(_o, _d, A.damage, A.errDeg, A.range, 'allyRifle', false);
    g.audio.gunshot('lmg', _o);
  }

  // Pilot: burun roketleri (nişan noktası kameranın ortası)
  updateRockets(dt, I) {
    const g = this.game;
    const R = HELI.rockets;
    this.rocketT -= dt;
    if (!I.isDown('fire') || this.rocketT > 0) return;
    this.rocketT = R.interval;
    const cam = g.camera;
    cam.getWorldDirection(_d);
    const wh = g.world.raycast(cam.position, _d, 400, _hit);
    _v.copy(cam.position).addScaledVector(_d, wh ? wh.dist : 400);
    const s = (this.shots++ % 2) * 2 - 1;
    _o.set(s * 1.4, 1.2, -2.2);
    this.H.root.localToWorld(_o);
    _d.subVectors(_v, _o).normalize();
    g.grenades.spawnRocket(_o, _d, R.shell, 'player');
    g.audio.explosion(_o, 0.35);
    g.player.shake(0.25);
  }

  // Tek mermi: dünya ve düşman ışını, hasar, iz, kıvılcım
  shoot(o, dir, damage, errDeg, range, weapon, byPlayer) {
    const g = this.game;
    const err = errDeg * DEG;
    _n.set(dir.x + (Math.random() - 0.5) * err * 2, dir.y + (Math.random() - 0.5) * err * 2, dir.z + (Math.random() - 0.5) * err * 2).normalize();
    const wh = g.world.raycast(o, _n, range, _hit);
    // Eğitim Merkezi kapı makinelisi kursu: kalkan siluetler (oyuncunun mermisi); puanı training.js sayar
    const th = byPlayer ? g.training?.raycast(o, _n, wh ? wh.dist : range) : null;
    const maxD = th ? th.dist : wh ? wh.dist : range;
    const eh = g.enemies.raycast(o, _n, maxD);
    _v.copy(o).addScaledVector(_n, eh ? eh.dist : maxD);
    if (th && !eh) {
      this.gunShots = (this.gunShots || 0) + 1;
      const kind = g.training.onHit(th, `door${this.gunShots}`);
      g.effects.impact(th.point, th.normal, th.surface, 0.6);
      if (kind) g.events.emit('hitmarker', kind, false);
    } else if (eh && !eh.armor) {
      const was = eh.enemy.alive;
      const out = eh.enemy.takeDamage(damage * (eh.zone === 'head' ? 2 : 1), { zone: eh.zone, dir: _n, point: eh.point, source: byPlayer ? 'player' : 'ally', weapon });
      g.effects.impact(eh.point, _d.copy(_n).negate(), out.armorHit ? 'metal' : 'flesh', 0.6);
      if (byPlayer && was) g.events.emit('hitmarker', out.killed ? 'kill' : 'hit', false);
    } else if (wh) g.effects.impact(wh.point, wh.normal, wh.surface, 0.5);
    if (Math.random() < 0.35) g.effects.tracer(o, _v, 420, 0.016);
  }

  // Kamera: nişancı kapıda (makinelinin arkası), pilot arkadan takip
  placeCamera(cam, dt) {
    const g = this.game;
    const P = g.player;
    const s = P.trauma * P.trauma * (g.settings.cameraShake ? 1 : 0.15);
    const t = P.shakeT;
    P.trauma = Math.max(0, P.trauma - dt * 1.6);
    P.shakeT += dt;
    _e.set(this.aimPitch + s * 1.2 * DEG * Math.sin(t * 37), this.aimYaw + s * 1.2 * DEG * Math.sin(t * 29 + 1), 0, 'YXZ');
    cam.quaternion.setFromEuler(_e);
    if (this.seat === 'gunner') {
      this.gun.root.getWorldPosition(cam.position);
      _d.set(0, 0.32, 0.75).applyQuaternion(cam.quaternion);
      cam.position.add(_d);
    } else {
      _d.set(0, 0, 1).applyQuaternion(cam.quaternion);
      cam.position.copy(this.pos).addScaledVector(_d, HELI.chaseDist);
      cam.position.y = Math.max(1, cam.position.y + HELI.chaseHeight);
    }
    cam.up.set(0, 1, 0);
    cam.updateMatrixWorld();
    g.audio.setListener(cam.position.x, cam.position.y, cam.position.z, this.aimYaw);
  }
}
