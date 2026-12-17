// Düşman yapay zekâsı (AShooterEnemy + AShooterAIController karşılığı).
// Durumlar: patrol/guard → suspicious → investigate → combat (siper, yan adım, hücum) → search → retreat.
// Algı: görme (açı, mesafe, görüş hattı, duruş), duyma (silah/adım), hasar.
// Adil isabet: mesafe, oyuncu hızı, ilk atış ıskası, zorluk; saldırı jetonu sistemiyle aynı anda sınırlı sayıda düşman ateş eder.
import * as THREE from 'three';
import { ENEMY_TYPES, ENEMY_WEAPONS, AI, MOVEMENT, SCORE, SOLDIER_ANIM, ALLY, HMG, BLOOD, ROBOT, TANK, WEAPONS } from './config.js';
import { applyRadialDamage } from './grenades.js';
import { createSoldier } from './soldier.js';
import { createRobot } from './robot.js';
import { Health } from './health.js';
import { rollEnemyArmor, computeArmorDamage, penFor, enemyPen, playerZoneAt } from './armor.js';
import { EV } from './events.js';
import { EnemyNamer } from './enemyNames.js';
import { bodySamples, anyVisible, occlusionStep, occlusionInterval } from './occlusion.js';
import { DEG, clamp, damp, dampAngle, angleDiff, dirToYaw, rand, randomInCone, pick, lerp, rayCylinder } from './util.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _aim = new THREE.Vector3(); // bağlı nişancının nişan noktası
const _pv = new THREE.Vector3();
const _fk = new THREE.Vector3(); // uçaksavar mermisinin patladığı nokta
const _fc = new THREE.Vector3(); // uçaksavar hedefinin göğsü
const _hit = {};
const _occBody = { x: 0, y: 0, z: 0, eyeH: 0, chestH: 0, radius: 0 };
const _ray = new THREE.Raycaster();
const UP = new THREE.Vector3(0, 1, 0);
const FOE_PLAYER_BIAS = 1.25;
const DOWNED_PLAYER_BIAS = 0.35; // yerdeki oyuncu, dosttan ancak çok daha yakınsa seçilir // oyuncu, dosttan bu kat uzakta olsa bile hedef seçilir

let nextId = 1;

export class Enemy {
  constructor(game, spec) {
    this.game = game;
    this.id = spec.id || `e${nextId++}`;
    this.spec = spec;
    this.type = spec.type || 'rifleman';
    this.dummy = !!spec.dummy;
    const T = { ...ENEMY_TYPES[this.type === 'dummy' ? 'rifleman' : this.type] };
    if (this.dummy) T.colors = { uniform: 0xc86b2a, vest: 0x8a4a1c, helmet: 0xd9a126, skin: 0xb08a6a, band: 0xffffff };
    this.Tbase = T;
    this.T = T;
    this.group = spec.group || null;
    // Savaş robotu kendi görünümüyle (robot.js); modeli inmediyse ağır asker görünümüyle aynı kurallarla savaşır
    this.robot = !!T.robot;
    this.model = (this.robot && createRobot()) || createSoldier(this.robot ? 'heavy' : this.type, T.colors);
    if (this.robot) this.model.onStep = () => this.robotStep();
    game.scene.add(this.model.root);
    this.pos = new THREE.Vector3().copy(spec.pos);
    this.vel = new THREE.Vector3();
    this.yaw = spec.yaw || 0;
    this.state = { pos: this.pos, vel: this.vel, radius: T.radius || 0.38, height: T.height || 1.8, grounded: true, gravity: 15, hitWall: false };
    const W = ENEMY_WEAPONS[T.weapon];
    this.W = W;
    this.wKey = T.weapon; // zırh delmesi için silah kimliği (data/armor.json → enemyWeaponPen)
    this.health = new Health(T.hp);
    // Zırh: türe, zorluğa ve seviyeye göre veriden (ağır asker hep zırhlı); poligon mankenleri zırhsız
    this.armor = this.dummy ? null : rollEnemyArmor(this.type, game.difficultyKey, game.level?.id || 1);
    this.weapon = { mag: W.magSize, cooldown: 0, burstLeft: 0, gapT: rand(0.2, 0.6), reloadT: 0, charge: 0 };
    this.anim = { aimPitch: 0, deathT: 0, fallDir: 1, fallSide: 0 };
    this.shotCount = 0;
    this.mount = null;
    this.mountAnim = { gripL: new THREE.Vector3(), gripR: new THREE.Vector3() };
    this.reset();
    if (this.type === 'sniper') this.createLaser();
  }

  reset() {
    const s = this.spec;
    // Duvar arkası gizlemesi (updateOcclusion): yeniden doğan asker görünür başlar
    this.occ = { unseen: 0, hidden: false, t: Math.random() * 0.1, last: 0 };
    this.occluded = false;
    // Poligon mankeni yeniden doğar: ragdoll'u bırakılır (kalça kemiği yerine döner, pozu canlandırma yazar)
    this.game.physics?.release(this.model);
    this.pos.copy(s.pos);
    this.vel.set(0, 0, 0);
    this.yaw = s.yaw || 0;
    this.health.reset();
    this.alive = true;
    this.dead = false;
    this.aiState = s.rush ? 'combat' : s.patrol && s.patrol.length > 1 ? 'patrol' : 'guard';
    this.awareness = s.rush ? 1 : 0;
    this.lastKnown = new THREE.Vector3().copy(s.rush ? s.rushTarget || s.pos : s.pos);
    this.lastSeen = s.rush ? this.game.time : -100;
    this.visible = false;
    this.visibleT = 0;
    this.reactionT = 0;
    this.path = null;
    this.pathIdx = 0;
    this.pathGoal = new THREE.Vector3(Infinity, 0, 0);
    this.repathT = 0;
    this.moveTarget = null;
    this.run = false;
    this.patrolIdx = 0;
    this.waitT = rand(0, 2);
    this.cover = null;
    this.coverPhase = 'move';
    this.coverT = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = 0;
    this.kneel = false;
    this.kneelT = rand(AI.standTime[0], AI.standTime[1]);
    this.exposedT = 0;
    this.lookBase = null;
    this.lookT0 = 0;
    this.steered = false;
    this.thinkT = Math.random() * AI.thinkInterval;
    this.grenadeT = rand(4, AI.grenadeCooldown);
    this.hasToken = false;
    this.searchLeft = 0;
    this.suspT = 0;
    this.retreated = false;
    this.alertT = 0;
    this.stuckT = 0;
    this.lastPos = this.pos.clone();
    this.lastFired = -100;
    this.alertIconT = 0;
    this.crouch = false;
    this.lookYaw = this.yaw;
    this.guardYaw = this.yaw;
    this.weapon.mag = this.W.magSize;
    this.weapon.reloadT = 0;
    this.weapon.burstLeft = 0;
    this.weapon.charge = 0;
    this.anim.deathT = 0;
    this.anim.aimPitch = 0;
    this.throwAnim = null;
    this.bloodPool = false;
    this.foe = this.game.player;
    // Mevzi nişancısı: silahı susturulmadıysa yeniden başına geçer
    this.mount = s.mount && !s.mount.wrecked ? s.mount : null;
    this.setLoadout(!!this.mount);
    this.suppressT = 0;
    this.duckT = 0;
    this.upT = 0;
    this.outArcT = 0;
    if (this.mount) this.mount.seatPos(this.pos);
    this.model.reset(this.pos, this.yaw);
    this.respawnT = 0;
    if (this.laser) this.laser.visible = false;
    if (this.glint) this.glint.visible = false;
  }

  get stationary() {
    return !!(this.mount || this.spec.stationary || this.T.stationary);
  }

  // Bağlı nişancı: ağır makineli ve geniş görüş; inince yedek tüfek ve siper kullanımı
  setLoadout(mounted) {
    const B = this.Tbase;
    if (!B.mounted) return;
    this.T = mounted ? B : { ...B, usesCover: true, fov: 120, viewRange: 60 };
    this.wKey = mounted ? B.weapon : B.fallbackWeapon;
    this.W = ENEMY_WEAPONS[this.wKey];
    this.weapon.mag = this.W.magSize;
    this.weapon.reloadT = 0;
    this.weapon.burstLeft = 0;
  }

  // Silahın başından ayrıl (silah susturuldu ya da hedef uzun süre atış yayının dışında)
  dismount() {
    if (!this.mount) return;
    this.mount = null;
    this.setLoadout(false);
    this.cover = null;
    this.path = null;
    this.crouch = false;
    this.alertIconT = 1.5;
  }

  // Yakından geçen oyuncu/dost mermisi mevzi nişancısını bastırır: eğilir, isabeti düşer
  suppress() {
    this.suppressT = Math.min(HMG.suppressMax, this.suppressT + HMG.suppressPerRound);
  }

  eyePos(out = new THREE.Vector3()) {
    const s = this.model.root.scale.y;
    return out.set(this.pos.x, this.pos.y + (this.crouch ? 1.15 : this.T.eyeH || 1.62) * s, this.pos.z);
  }

  chestPos(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + (this.crouch ? 0.95 : this.T.chestH || 1.3), this.pos.z);
  }

  // Robotun ayağı yere bastı: gümbürtü, toz; yakındaysa kamera sarsılır
  robotStep() {
    const g = this.game;
    if (!this.alive) return;
    g.audio.robotStep(this.pos);
    const d = this.pos.distanceTo(g.player.pos);
    if (d < ROBOT.stepShake) g.player.shake(0.12 * (1 - d / ROBOT.stepShake));
    if (d < 60) {
      const c = g.effects.color(0xa08c6a);
      for (let i = 0; i < 4; i++) g.effects.smoke.spawn(this.pos.x + rand(-0.9, 0.9), this.pos.y + 0.1, this.pos.z + rand(-0.9, 0.9), rand(-0.6, 0.6), rand(0.1, 0.5), rand(-0.6, 0.6), rand(0.8, 1.4), 0.4, 1.4, c, 0.35, 0, 1.5);
    }
  }

  muzzlePos(out = new THREE.Vector3()) {
    return this.mount ? this.mount.muzzleWorld(out) : this.model.muzzleWorld(out);
  }

  // --- Hasar ---
  takeDamage(amount, info) {
    if (!this.alive) return { killed: false, headshot: false };
    const g = this.game;
    // Zırh (belge §4.5): bölgenin parçası mermiden emdiği kadar aşınır; kırılınca olay yayımlanır
    let armorHit = false;
    let armorBroken = false;
    const piece = this.armor && info.source !== 'cheat' ? this.armor.pieceFor(info.zone) : null;
    if (piece && piece.points > 0) {
      const r = computeArmorDamage(amount, penFor(info.weapon), piece);
      amount = r.healthDamage;
      armorHit = r.absorbed > 0;
      if (r.broken) {
        armorBroken = true;
        this.armorBrokenBy = info.source;
        g.events.emit(EV.ARMOR_BROKEN, { target: this, targetType: 'enemy', piece: piece.id, by: info.source });
      }
    }
    // Robot: zırhı mermiyi delme gücüne göre emer (kıvılcım, kan yok); patlayıcı çok etkili, sensör zayıf nokta
    if (this.robot && info.source !== 'cheat') {
      const R = ROBOT;
      if (info.weapon === 'explosion' || info.weapon === 'rpg' || info.weapon === 'c4') amount *= R.explosiveMult;
      else if (info.weapon === 'melee' || info.weapon === 'knife' || info.weapon === 'huntsman') amount *= R.meleeMult;
      else amount *= R.bulletBase + (1 - R.bulletBase) * penFor(info.weapon);
      if (info.zone === 'head') amount *= R.sensorMult;
      armorHit = true;
    }
    const dealt = this.health.damage(amount);
    void dealt;
    this.model.hit(info.zone);
    if (info.source === 'player' || (info.source === 'ally' && info.attacker)) {
      // Vurulan düşman ateşin nereden geldiğini bilir ve ateş edene döner
      this.foe = info.source === 'ally' ? info.attacker : g.player;
      this.lastKnown.copy(this.foe.pos);
      this.lastSeen = g.time;
      if (this.aiState !== 'combat') this.enterCombat(true);
      this.awareness = 1;
      this.weapon.cooldown += 0.2; // sendeleme
      if (this.dummy) this.aiState = 'guard';
    }
    if (this.health.dead) {
      this.die(info);
      return { killed: true, headshot: info.zone === 'head', armorHit, armorBroken };
    }
    return { killed: false, headshot: false, armorHit, armorBroken };
  }

  die(info) {
    const g = this.game;
    // Duvar arkasında ölen asker de görünür kalır (ölüden sonra yoklama yapılmaz)
    this.setOccluded(false);
    this.alive = false;
    this.dead = true;
    this.aiState = 'dead';
    this.anim.deathT = 0;
    // Yere yığılma sesi (bedenin yere değdiği ana denk gelsin diye gecikmeli)
    if (!this.robot) setTimeout(() => g.audio?.bodyFall?.(this.pos), 450);
    this.throwAnim = null; // yarım kalan atış: bomba çıkmaz
    this.hasToken = false;
    if (this.cover) this.cover.taken = null;
    this.cover = null;
    if (this.laser) this.laser.visible = false;
    if (this.glint) this.glint.visible = false;
    // Düşme yönü: merminin geldiği yöne göre
    const back = _v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const d = info.dir || back;
    this.anim.fallDir = d.dot(back) >= 0 ? 1 : -1;
    this.anim.fallSide = rand(-0.35, 0.35);
    const moving = _v2.copy(this.vel);
    this.vel.set((info.dir?.x || 0) * 1.5, 0, (info.dir?.z || 0) * 1.5);
    // Görünüm: iskeletli askerde silah elden düşer, kutu askerde kafa vuruşunda kask fırlar
    this.model.die({ ...info, dir: d }, g);
    // Fizik motoru hazırsa iskeletli asker ragdoll'la yığılır: koşarken ölen ileri savrulur, mermi vurduğu parçayı iter.
    // Mevzi nişancısı koltuğunda çöker (silah modelinin çarpıştırıcısı yok), robot kendi ölümüyle patlar
    if (!this.robot && !this.mount && g.physics?.ready) {
      const w = WEAPONS[info.weapon];
      g.physics.ragdoll(this.model, {
        vel: moving,
        dir: info.dir,
        zone: info.zone,
        damage: w ? w.damage * (w.pellets || 1) : undefined,
        melee: info.weapon === 'melee' || info.weapon === 'knife' || info.weapon === 'huntsman',
      });
    }
    if (!this.dummy) g.onEnemyKilled(this, info);
    else {
      this.respawnT = 3;
      g.onDummyKilled?.(this);
    }
  }

  enterCombat(fromDamage = false) {
    const g = this.game;
    const was = this.aiState;
    this.aiState = 'combat';
    this.awareness = 1;
    this.reactionT = g.difficulty.reaction * (fromDamage ? 0.6 : 1) * rand(0.8, 1.25);
    this.alertIconT = 2;
    this.cover = null;
    this.coverPhase = 'move';
    this.path = null;
    if (was !== 'combat') {
      g.enemies.alertNearby(this);
      g.events.emit('enemyAlert', this);
    }
  }

  // --- Güncelleme ---
  update(dt) {
    const g = this.game;
    if (!this.alive) {
      this.updateDeath(dt);
      return;
    }
    const P = g.player;
    const distToPlayer = this.pos.distanceTo(P.pos);
    const active = distToPlayer < AI.activeRadius || this.aiState === 'combat';
    if (active && !g.cheats.aiOff && !this.dummy) {
      this.thinkT -= dt;
      if (this.thinkT <= 0) {
        const tdt = AI.thinkInterval - this.thinkT;
        this.thinkT += AI.thinkInterval;
        this.perceive(tdt);
        this.think(tdt);
      }
      this.act(dt);
      this.updateThrow(dt);
    } else if (this.dummy && this.spec.patrol) {
      this.patrolMove(dt, false);
    } else {
      // Uyuyan (uzak) ya da dondurulmuş düşman son hızıyla kaymasın
      this.vel.x = 0;
      this.vel.z = 0;
    }
    this.moveBody(dt);
    this.updateOcclusion(dt, distToPlayer);
    this.animate(dt, distToPlayer);
    this.alertIconT = Math.max(0, this.alertIconT - dt);
    if (this.alertT > 0) {
      this.alertT -= dt;
      if (this.alertT <= 0 && this.aiState !== 'combat' && this.alertTarget) {
        this.lastKnown.copy(this.alertTarget);
        this.aiState = 'investigate';
        this.run = true;
        this.path = null;
        this.awareness = Math.max(this.awareness, 0.8);
      }
    }
  }

  // Yalnız bakılan yer çizilir: görüş konisindeki askere kameradan baş, göğüs, diz ve iki omuz noktasına ışın
  // (çarpışma dünyası, yapay zekânın görüşüyle aynı duvarlar). Hiçbiri görmüyorsa (duvar, kat arkası) asker çizilmez,
  // iskeleti seyrek güncellenir; görünür olduğu yoklamada hemen geri gelir. Görüş konisi dışını three.js zaten kırpar
  updateOcclusion(dt, dist) {
    const O = this.occ;
    O.t -= dt;
    O.last += dt;
    if (O.t > 0) return;
    O.t = occlusionInterval(dist, Math.random());
    const g = this.game;
    const cam = g.camera.position;
    let seen = true;
    if (g.enemies.occlusionOn && g.inView(this.pos)) {
      _occBody.x = this.pos.x;
      _occBody.y = this.pos.y;
      _occBody.z = this.pos.z;
      _occBody.eyeH = (this.crouch ? 1.15 : this.T.eyeH || 1.62) * this.model.root.scale.y;
      _occBody.chestH = this.crouch ? 0.95 : this.T.chestH || 1.3;
      _occBody.radius = this.state.radius;
      seen = anyVisible(cam, bodySamples(cam, _occBody), g.enemies.losFn);
    }
    const hidden = occlusionStep(O, seen, O.last);
    O.last = 0;
    this.setOccluded(hidden);
  }

  setOccluded(hidden) {
    if (hidden === this.occluded) return;
    this.occluded = hidden;
    this.model.root.visible = !hidden;
  }

  // Görme: oyuncu ve en yakın dost asker değerlendirilir; çatışmada görünen en yakın hasım hedef olur
  // (oyuncu biraz önceliklidir). Dostlar için görüş testi en fazla bir adayla sınırlı: maliyet sabit kalır.
  perceive(dt) {
    const g = this.game;
    const P = g.player;
    const D = g.difficulty;
    const eye = this.eyePos(_v);
    const inCombat = this.aiState === 'combat';
    const range = this.T.viewRange * D.perception * (inCombat ? 1.4 : 1);
    const fovHalf = (this.T.fov * DEG) / 2;
    let seeP = false;
    let distP = Infinity;
    if (P.alive) {
      const head = P.headPos(_v2);
      const toP = _v3.subVectors(head, eye);
      distP = toP.length();
      if (distP < range) {
        const off = Math.abs(angleDiff(this.lookYaw, dirToYaw(toP.x, toP.z)));
        if (off < fovHalf || distP < 3.5 || (inCombat && distP < 30)) {
          seeP = g.world.canSee(eye, head) || g.world.canSee(eye, P.chestPos(_v3));
        }
      }
    }
    const seen = g.allies.visibleTo(this, eye, range, fovHalf, inCombat);
    let foe = null;
    let dist = 0;
    // Yere düşmüş oyuncu düşük öncelikli: ayakta bir dost görünüyorsa önce o
    if (seeP && (!seen || distP <= seen.dist * (P.down ? DOWNED_PLAYER_BIAS : FOE_PLAYER_BIAS))) {
      foe = P;
      dist = distP;
    } else if (seen) {
      foe = seen.ally;
      dist = seen.dist;
    }
    if (foe && foe !== this.foe) {
      this.foe = foe;
      this.visibleT = 0;
    } else if (!this.foe?.alive && P.alive) this.foe = P;
    const visible = !!foe;
    this.visible = visible;
    if (visible) {
      this.visibleT += dt;
      if (!inCombat) {
        const df = Math.pow(clamp(1 - dist / range, 0, 1), 0.6);
        let rate = 1.5 * D.awarenessRate * (0.25 + df * 2.2);
        if (foe.crouched) rate *= 0.5;
        if (foe.prone) rate *= MOVEMENT.proneSpotMult; // yere yatan zor fark edilir
        const sp = foe.horizSpeed;
        if (foe.sprinting) rate *= 1.8;
        else if (sp > 1) rate *= 1.25;
        else rate *= 0.7;
        if (foe === P && g.time - (g.lastPlayerShot ?? -100) < 0.5) rate *= 3; // silah ateşi göz alıcı
        if (foe !== P) rate *= ALLY.stealth; // manga oyuncunun arkasında, dikkat çekmemeye çalışır
        if (dist < 6) rate *= 3;
        this.awareness = Math.min(1, this.awareness + rate * dt);
        if (this.awareness > 0.35) {
          this.lastKnown.copy(foe.pos);
          if (this.aiState === 'patrol' || this.aiState === 'guard') {
            this.aiState = 'suspicious';
            this.suspT = 0;
          }
        }
        if (this.awareness >= 1) {
          this.lastKnown.copy(foe.pos);
          this.lastSeen = g.time;
          this.enterCombat();
        }
      } else {
        this.lastKnown.copy(foe.pos);
        this.lastSeen = g.time;
      }
    } else {
      this.visibleT = 0;
      if (!inCombat && this.aiState !== 'investigate' && this.aiState !== 'search') {
        this.awareness = Math.max(0, this.awareness - AI.suspicionDecay * dt);
      }
    }
  }

  think(dt) {
    const g = this.game;
    const P = g.player;
    switch (this.aiState) {
      case 'guard':
      case 'patrol':
        break;
      case 'suspicious':
        this.suspT += dt;
        if (this.awareness < 0.2 && this.suspT > 2) {
          this.aiState = this.spec.patrol?.length > 1 ? 'patrol' : 'guard';
        } else if (this.suspT > 1.6 && this.awareness > 0.45) {
          this.aiState = 'investigate';
          this.run = false;
          this.path = null;
          this.suspT = 0;
        }
        break;
      case 'investigate':
        this.suspT += dt;
        if (this.stationary) {
          if (this.suspT > AI.investigateTime) this.aiState = 'guard';
        } else if (this.pos.distanceTo(this.lastKnown) < 2 || this.suspT > AI.investigateTime * 2) {
          this.aiState = 'search';
          this.searchLeft = 2;
          this.moveTarget = null;
          this.waitT = rand(1.5, 3);
        }
        break;
      case 'search':
        if (!this.moveTarget || this.pos.distanceTo(this.moveTarget) < 1.2) {
          this.waitT -= dt;
          if (this.waitT <= 0) {
            if (this.searchLeft-- <= 0 && this.spec.rush) {
              // Takviye/dalga birlikleri oyuncuyu avlamaya devam eder
              this.lastKnown.copy(g.player.pos);
              this.aiState = 'investigate';
              this.run = true;
              this.suspT = 0;
              this.path = null;
            } else if (this.searchLeft < 0) {
              this.aiState = this.spec.patrol?.length > 1 ? 'patrol' : 'guard';
              this.awareness = 0.3;
              if (!this.spec.patrol) {
                this.spec.patrolReturn = true;
              }
            } else {
              this.moveTarget = g.nav.randomPointNear(this.lastKnown, 8) || this.lastKnown.clone();
              this.waitT = rand(1.2, 2.5);
              this.path = null;
            }
          }
        }
        break;
      case 'combat':
        this.thinkCombat(dt);
        break;
      default:
        break;
    }
    void P;
  }

  thinkCombat(dt) {
    const g = this.game;
    // Hedef yaralı dostsa oyuncuya dön
    if (!this.foe?.alive) this.foe = g.player;
    const P = this.foe;
    if (!P.alive) {
      if (g.time - this.lastSeen > 3) {
        this.aiState = 'search';
        this.searchLeft = 1;
      }
      return;
    }
    if (this.reactionT > 0) this.reactionT -= dt;
    const since = g.time - this.lastSeen;
    const dist = this.pos.distanceTo(P.pos);
    // Görüş kaybı uzun sürerse ara
    if (!this.visible && since > AI.loseTargetTime + (this.T.usesCover ? 3 : 0)) {
      if (this.stationary) return;
      if (this.cover) this.cover.taken = null;
      this.cover = null;
      this.aiState = 'search';
      this.moveTarget = this.lastKnown.clone();
      this.searchLeft = 2;
      this.waitT = 0.5;
      this.path = null;
      return;
    }
    // El bombası: oyuncu siperde saklanıyorsa
    this.grenadeT -= dt;
    if (
      g.difficulty.grenades && !this.T.noGrenades && !this.visible && since > 1.2 && since < 8 && this.grenadeT <= 0 &&
      g.enemies.grenadeReady() && !this.stationary
    ) {
      const dl = this.pos.distanceTo(this.lastKnown);
      if (dl > 7 && dl < 28 && Math.random() < 0.35) {
        this.throwGrenade(this.lastKnown);
        this.grenadeT = AI.grenadeCooldown * rand(0.8, 1.4);
        g.enemies.usedGrenade();
      } else this.grenadeT = rand(1, 3);
    }
    if (this.stationary) return;
    // Düşük canda geri çekil
    if (!this.retreated && this.health.ratio < 0.3 && Math.random() < 0.5 && this.T.usesCover) {
      this.retreated = true;
      const c = this.findCover(true);
      if (c) this.takeCover(c);
    }
    const T = this.T;
    // Görüşün kısa kesintisinde (araya direk, ağaç ya da başka asker girdi) önceki karar sürer: her kesintide
    // koşup her görüşte durmak askeri yerinde ileri-geri oynatıyordu
    const lost = !this.visible && since > AI.chaseDelay;
    const glimpse = !this.visible && !lost;
    if (T.rushes) {
      // Hücumcu: oyuncuya koş, yakında yan adım at
      if (dist > T.prefDist[1] || lost) {
        this.moveTarget = this.visible ? P.pos.clone() : this.lastKnown.clone();
        this.run = true;
      } else if (!glimpse) {
        this.moveTarget = null;
      }
      return;
    }
    if (T.usesCover) {
      // Siper: yoksa ya da açığa çıktıysa yeni siper bul
      if (this.cover) {
        // Açığa çıkma, siper seçimindeki yükseklikle (1 m) denetlenir; çömelmiş gözün (1,15 m) görmesi siperi
        // bozmaz. Yoksa yüksekliği sınırda olan siperde asker varır varmaz siperi bırakıp başka siper arardı
        _v.set(this.pos.x, this.pos.y + 1.0, this.pos.z);
        const exposed = this.coverPhase === 'hide' && this.visible && this.crouch && g.world.lineOfSight(_v, P.headPos(_v2));
        this.exposedT = exposed ? this.exposedT + dt : 0;
        const compromised = this.exposedT > AI.coverExposedTime;
        const tooClose = this.cover.pos.distanceTo(P.pos) < 5;
        if (compromised || tooClose) {
          this.exposedT = 0;
          this.cover.taken = null;
          this.cover = null;
        }
      }
      if (!this.cover) {
        this.coverSearchT = (this.coverSearchT || 0) - dt;
        if (this.coverSearchT <= 0) {
          this.coverSearchT = rand(1.5, 3);
          const c = this.findCover(false);
          if (c) this.takeCover(c);
        }
      }
      if (!this.cover) {
        // Açıkta: tercih edilen mesafeyi koru
        if (dist > T.prefDist[1] || lost) {
          this.moveTarget = this.lastKnown.clone();
          this.run = true;
        } else if (glimpse) {
          // kısa kesinti: yerinde kal
        } else if (dist < T.prefDist[0]) {
          _v.subVectors(this.pos, P.pos).setY(0).normalize().multiplyScalar(6).add(this.pos);
          this.moveTarget = g.nav.isWalkable(_v.x, _v.z) ? _v.clone() : null;
          this.run = false;
        } else this.moveTarget = null;
      }
      return;
    }
    // Ağır makineli (ve robot): yavaşça ilerle, orta mesafede dur
    if (dist > T.prefDist[1] || lost) {
      this.moveTarget = this.lastKnown.clone();
      this.run = false;
    } else if (!glimpse) this.moveTarget = null;
  }

  findCover(retreat) {
    const g = this.game;
    const P = this.foe || g.player;
    const target = this.lastKnown;
    const cands = g.nav.coversNear(this.pos, AI.coverSearchRadius + (retreat ? 8 : 0));
    cands.sort((a, b) => a.pos.distanceToSquared(this.pos) - b.pos.distanceToSquared(this.pos));
    let best = null;
    let bestScore = -Infinity;
    let evals = 0;
    const pref = (this.T.prefDist[0] + this.T.prefDist[1]) / 2;
    const headP = P.headPos(_v3).clone();
    for (const c of cands) {
      if (c.taken && c.taken !== this) continue;
      if (evals > 10) break;
      const toPx = target.x - c.pos.x;
      const toPz = target.z - c.pos.z;
      const dP = Math.hypot(toPx, toPz);
      if (dP < 6 || dP > 45) continue;
      if ((c.normal.x * toPx + c.normal.z * toPz) / dP < 0.3) continue;
      if (retreat && dP < this.pos.distanceTo(target)) continue;
      evals++;
      _v.set(c.pos.x, 1.0, c.pos.z);
      if (g.world.lineOfSight(_v, headP)) continue; // saklanınca görülmemeli
      _v.set(c.pos.x, 1.62, c.pos.z);
      const peekUp = g.world.lineOfSight(_v, headP);
      let peek = peekUp ? 'up' : null;
      if (!peek) {
        for (const side of [-1, 1]) {
          _v2.set(-c.normal.z * side, 0, c.normal.x * side).multiplyScalar(1.0).add(c.pos);
          _v2.y = 1.62;
          if (g.nav.isWalkable(_v2.x, _v2.z) && g.world.lineOfSight(_v2, headP)) {
            peek = side;
            break;
          }
        }
      }
      if (!peek) continue;
      let score = -c.pos.distanceTo(this.pos) * 1.2 - Math.abs(dP - pref) * 0.4 + (peek === 'up' ? 3 : 0);
      for (const e of g.enemies.list) if (e !== this && e.alive && e.pos.distanceToSquared(c.pos) < 4) score -= 8;
      if (score > bestScore) {
        bestScore = score;
        best = { point: c, peek };
      }
    }
    return best;
  }

  takeCover(c) {
    if (this.cover) this.cover.taken = null;
    this.cover = c.point;
    this.cover.taken = this;
    this.coverPeek = c.peek;
    this.coverPhase = 'move';
    this.coverT = 0;
    this.moveTarget = c.point.pos.clone();
    this.run = true;
    this.path = null;
  }

  // Her kare: hareket hedefi, bakış, ateş
  act(dt) {
    if (this.mount) {
      this.actMounted(dt);
      return;
    }
    const g = this.game;
    const P = this.foe || g.player;
    let faceYaw = null;
    let wantShoot = false;
    this.crouch = false;
    this.steered = false;
    if (this.aiState !== 'search') this.lookBase = null;
    switch (this.aiState) {
      case 'guard': {
        if (this.spec.patrolReturn && this.pos.distanceTo(this.spec.pos) > 1.5) {
          this.moveTarget = this.spec.pos.clone();
          this.run = false;
        } else {
          this.moveTarget = null;
          this.spec.patrolReturn = false;
          // Etrafa bakın
          faceYaw = this.guardYaw + Math.sin(g.time * 0.35 + this.pos.x) * 0.6;
        }
        break;
      }
      case 'patrol':
        this.patrolMove(dt, false);
        break;
      case 'suspicious':
        this.moveTarget = null;
        faceYaw = dirToYaw(this.lastKnown.x - this.pos.x, this.lastKnown.z - this.pos.z);
        break;
      case 'investigate':
        if (!this.stationary) {
          this.moveTarget = this.lastKnown.clone();
        } else faceYaw = dirToYaw(this.lastKnown.x - this.pos.x, this.lastKnown.z - this.pos.z);
        break;
      case 'search':
        // Varınca ya da beklerken çevreye bakar: varış yönünün iki yanına
        if (!this.moveTarget || this.pos.distanceTo(this.moveTarget) < 1.2) {
          if (this.lookBase === null) {
            this.lookBase = this.yaw;
            this.lookT0 = g.time;
          }
          faceYaw = this.lookBase + Math.sin((g.time - this.lookT0) * AI.lookAroundRate) * AI.lookAroundArc;
        } else this.lookBase = null;
        break;
      case 'combat': {
        const toYaw = dirToYaw(this.lastKnown.x - this.pos.x, this.lastKnown.z - this.pos.z);
        if (this.visible) faceYaw = dirToYaw(P.pos.x - this.pos.x, P.pos.z - this.pos.z);
        else faceYaw = toYaw;
        if (this.cover && this.moveTarget && this.pos.distanceTo(this.cover.pos) < 0.9) {
          // Siperde: saklan/göz at döngüsü
          this.moveTarget = null;
          this.coverPhase = this.coverPhase === 'move' ? 'hide' : this.coverPhase;
          this.coverT = rand(0.8, 1.6);
        } else if (this.cover && !this.moveTarget && this.coverPhase === 'move') {
          // Yol siperin biraz önünde bitti (arama sınırı, kapalı hücre): yakınsa varılmış say, son adımı
          // saklanma yürüyüşü atar; uzaksa siperi bırak. Yoksa asker siperin yanında ateş etmeden dikiliyordu
          if (this.pos.distanceTo(this.cover.pos) < AI.coverArriveDist) {
            this.coverPhase = 'hide';
            this.coverT = rand(0.8, 1.6);
          } else {
            this.cover.taken = null;
            this.cover = null;
          }
        }
        if (this.cover && !this.moveTarget && this.coverPhase !== 'move') {
          this.coverT -= dt;
          if (this.coverPhase === 'hide') {
            this.crouch = true;
            if (this.coverT <= 0 && this.weapon.reloadT <= 0) {
              this.coverPhase = 'peek';
              this.coverT = rand(1.6, 3.2);
            }
          } else if (this.coverPhase === 'peek') {
            if (this.coverPeek !== 'up') {
              _v.set(-this.cover.normal.z * this.coverPeek, 0, this.cover.normal.x * this.coverPeek).add(this.cover.pos);
              this.peekTarget = _v.clone();
            } else this.peekTarget = null;
            if (this.coverT <= 0 || this.weapon.mag <= 0) {
              this.coverPhase = 'hide';
              this.coverT = rand(1.0, 2.2) / (g.difficulty.aimMult < 1 ? 1.4 : 1);
              this.peekTarget = null;
            }
          }
        }
        if (this.cover && this.coverPhase === 'peek' && this.peekTarget) {
          this.steerDirect(this.peekTarget, dt, 1.6);
        } else if (this.cover && this.coverPhase === 'hide' && !this.moveTarget) {
          this.steerDirect(this.cover.pos, dt, 1.6);
        }
        // Açıkta ve yakın: yan adım at
        // Açıkta ve yakın: kararlı yan adım parçaları; arada durup nişan alır, tüfekçi zaman zaman diz çöker
        if (!this.cover && !this.moveTarget && this.visible && !this.stationary && !this.T.noStrafe) {
          if (this.type === 'rifleman') {
            this.kneelT -= dt;
            if (this.kneelT <= 0) {
              this.kneel = !this.kneel && Math.random() < AI.kneelChance;
              this.kneelT = this.kneel ? rand(AI.kneelTime[0], AI.kneelTime[1]) : rand(AI.standTime[0], AI.standTime[1]);
            }
          }
          this.strafeT -= dt;
          if (this.strafeT <= 0) {
            this.strafeT = rand(AI.strafeTime[0], AI.strafeTime[1]);
            if (this.strafeDir === 0) this.strafeDir = Math.random() < 0.5 ? -1 : 1;
            else this.strafeDir = Math.random() < AI.strafePause ? 0 : -this.strafeDir;
          }
          if (this.kneel) this.crouch = true;
          else if (this.strafeDir !== 0) {
            const fy = faceYaw;
            _v.set(Math.cos(fy) * this.strafeDir, 0, -Math.sin(fy) * this.strafeDir).multiplyScalar(1.5).add(this.pos);
            if (g.nav.isWalkable(_v.x, _v.z)) this.steerDirect(_v, dt, this.T.walk * AI.strafeSpeed);
            else this.strafeDir = -this.strafeDir; // duvar: geri dön (yerinde ite ite durmasın)
          }
        } else this.kneel = false;
        wantShoot = this.visible && this.reactionT <= 0 && (!this.cover || this.coverPhase === 'peek' || this.coverPhase === 'move' && !this.run);
        if (this.type === 'shotgunner') wantShoot = this.visible && this.reactionT <= 0 && this.pos.distanceTo(P.pos) < this.W.range;
        break;
      }
      default:
        break;
    }
    if (this.moveTarget) this.followPath(dt);
    // Bu kare hiçbir hareket kararı yoksa dur. Eskiden çatışmada siperden yukarı göz atarken, yan adım yeri
    // kapalıyken ya da robot/hücumcu hedefe varınca hız sönmüyordu: asker son hızıyla kayıyor, ayrışma itişi
    // birikip yerinde sürükleniyordu
    if (!this.steered) {
      this.vel.x = damp(this.vel.x, 0, 8, dt);
      this.vel.z = damp(this.vel.z, 0, 8, dt);
    }
    // Bakış yönü
    let target = faceYaw;
    if (target === null) {
      const sp = Math.hypot(this.vel.x, this.vel.z);
      target = sp > 0.3 ? dirToYaw(this.vel.x, this.vel.z) : this.yaw;
    }
    const turn = this.aiState === 'combat' ? 7 : 3;
    this.yaw = dampAngle(this.yaw, target, turn, dt);
    this.lookYaw = this.yaw;
    this.updateWeapon(dt, wantShoot);
  }

  // Düzenek nişancısı (mevzi makinelisi, uçaksavar): silahı hedefe sabit hızla çevirir (yay dışına dönemez),
  // görmediği hedefin son bilinen yerini tarar, bastırılınca eğilir. Nişancı silahla birlikte döner.
  // Ayarlar düzeneğin kendi tablosundan (N.cfg: HMG ya da AA_GUN)
  actMounted(dt) {
    const g = this.game;
    const N = this.mount;
    const C = N.cfg;
    const F = this.foe || g.player;
    this.vel.set(0, 0, 0);
    this.suppressT = Math.max(0, this.suppressT - dt);
    // Kendi boşta hareketi olan düzenek (göğe ateş eden uçaksavar): çatışma yokken nişancı yalnız eşlik eder
    if (N.selfIdle && this.aiState !== 'combat') {
      this.yaw = N.worldYaw;
      this.lookYaw = this.yaw;
      N.seatPos(this.pos);
      this.crouch = false;
      this.weapon.burstLeft = 0;
      return;
    }
    // Eğil–kalk döngüsü: bastırma eğdirir ama bir süre sonra yine kalkar
    this.upT -= dt;
    if (this.duckT > 0) {
      this.duckT -= dt;
      if (this.duckT <= 0) this.upT = C.upTime;
    } else if (this.upT <= 0 && this.suppressT > C.duckAt) this.duckT = C.duckTime;
    const duck = this.duckT > 0;
    const pivot = N.pivot(_pv);
    let targetYaw = N.worldYaw;
    let aimAt = null;
    let blind = false;
    if (this.aiState === 'combat' && F.alive) {
      if (this.visible) aimAt = F.chestPos(_aim);
      else if (g.time - this.lastSeen < C.sweepTime) {
        // Tarama: son bilinen noktanın çevresine yelpaze
        const sw = Math.sin(g.time * 1.7 + this.pos.x) * C.sweepDeg * DEG;
        const base = dirToYaw(this.lastKnown.x - pivot.x, this.lastKnown.z - pivot.z) + sw;
        const d = Math.hypot(this.lastKnown.x - pivot.x, this.lastKnown.z - pivot.z);
        aimAt = _aim.set(pivot.x - Math.sin(base) * d, this.lastKnown.y + 1.1, pivot.z - Math.cos(base) * d);
        blind = true;
      }
      if (aimAt) {
        const want = dirToYaw(aimAt.x - pivot.x, aimAt.z - pivot.z);
        if (N.inArc(want)) {
          targetYaw = want;
          this.outArcT = 0;
        } else {
          // Hedef yayın dışında: kenarda bekle; görünür ve yakınsa (yandan kuşatılıyor) uzun sürünce silahı
          // bırakıp tüfekle karşılık ver. Uzaktaki çatışma yuvayı boşaltmasın
          targetYaw = N.yaw + clamp(angleDiff(N.yaw, want), -N.arc, N.arc);
          const near = this.visible && this.pos.distanceTo(F.pos) < C.dismountRange;
          aimAt = null;
          this.outArcT = near ? this.outArcT + dt : Math.max(0, this.outArcT - dt);
          if (this.outArcT > C.dismountDelay) {
            this.dismount();
            return;
          }
        }
      } else {
        // Tarama bitti, hedef görünmüyor: silah ateşsiz son bilinen yere dönmeye devam eder. Eskiden olduğu
        // yerde donuyordu; taret dönerken hedef görüş açısının dışında kaldıysa nişancı onu bir daha göremiyor,
        // görmediği için de dönmüyordu (uçaksavar arkasındaki oyuncuya hiç ateş etmiyordu)
        // Dönünce son bilinen yerin çevresini yavaşça tarar (sabit bakışta bir siperin köşesi görüşü kesebiliyor)
        targetYaw = dirToYaw(this.lastKnown.x - pivot.x, this.lastKnown.z - pivot.z) + Math.sin(g.time * C.searchRate + this.pos.x) * C.searchDeg * DEG;
      }
    } else if (this.aiState === 'guard' || this.aiState === 'patrol') {
      targetYaw = N.yaw + Math.sin(g.time * 0.25 + this.pos.x) * N.arc * 0.5; // nöbette yavaşça tara
    } else targetYaw = dirToYaw(this.lastKnown.x - pivot.x, this.lastKnown.z - pivot.z);
    const rel = clamp(angleDiff(N.yaw, targetYaw), -N.arc, N.arc);
    const step = C.turnRate * dt;
    // Tam dönen tarette kısa yoldan dön (±π sınırında ters yöne dolanmasın)
    const full = N.arc >= Math.PI - 1e-3;
    const delta = full ? angleDiff(N.aimYaw, rel) : rel - N.aimYaw;
    let cur = N.aimYaw + clamp(delta, -step, step);
    if (full) cur = Math.atan2(Math.sin(cur), Math.cos(cur));
    const wantPitch = aimAt ? clamp(Math.atan2(aimAt.y - pivot.y, Math.hypot(aimAt.x - pivot.x, aimAt.z - pivot.z)), C.pitchMin, C.pitchMax) : N.restPitch || 0;
    N.setAim(cur, damp(N.aimPitch, wantPitch, 6, dt));
    this.yaw = N.worldYaw;
    this.lookYaw = this.yaw;
    N.seatPos(this.pos);
    this.crouch = duck;
    const aligned = aimAt && Math.abs(angleDiff(N.worldYaw, dirToYaw(aimAt.x - pivot.x, aimAt.z - pivot.z))) < 0.12;
    this.updateMountedWeapon(dt, !!aligned && !duck && this.reactionT <= 0, aimAt, blind);
  }

  updateMountedWeapon(dt, want, aimAt, blind) {
    const g = this.game;
    const Wp = this.weapon;
    const W = this.W;
    Wp.cooldown -= dt;
    if (Wp.reloadT > 0) {
      Wp.reloadT -= dt;
      if (Wp.reloadT <= 0) Wp.mag = W.magSize;
      return;
    }
    if (Wp.mag <= 0) {
      Wp.reloadT = W.reload;
      g.audio.mech('magOut', this.pos);
      return;
    }
    if (!want) {
      Wp.burstLeft = 0;
      return;
    }
    if (Wp.burstLeft <= 0) {
      Wp.gapT -= dt;
      if (Wp.gapT <= 0) {
        Wp.burstLeft = Math.round(rand(W.burst[0], W.burst[1]));
        Wp.gapT = rand(W.burstGap[0], W.burstGap[1]);
        // Jetonsuz ya da körlemesine ateş: bastırma (daha dağınık). Makineli yine de sürekli konuşur
        Wp.suppress = blind || (!this.hasToken && this.foe === g.player);
        if (!this.mount.warned && this.pos.distanceTo(g.player.pos) < this.mount.cfg.warnRange) {
          this.mount.warned = true;
          g.events.emit('hmgFire', this.mount);
          g.allies.onHmgFire(this.mount);
        }
      }
    }
    let n = 0;
    while (Wp.burstLeft > 0 && Wp.cooldown <= 0 && Wp.mag > 0 && n < 3) {
      this.shoot(Wp.suppress, blind ? aimAt : null);
      Wp.burstLeft--;
      Wp.mag--;
      Wp.cooldown += 60 / W.rpm;
      n++;
    }
    if (Wp.cooldown < -0.2) Wp.cooldown = 0;
  }

  patrolMove(dt, run) {
    const pts = this.spec.patrol;
    if (!pts || pts.length < 2) return;
    const tgt = pts[this.patrolIdx];
    if (this.pos.distanceTo(tgt) < 0.8) {
      this.moveTarget = null;
      this.waitT -= dt;
      if (this.waitT <= 0) {
        this.patrolIdx = (this.patrolIdx + 1) % pts.length;
        this.waitT = rand(1.5, 4);
      }
      this.vel.x = damp(this.vel.x, 0, 8, dt);
      this.vel.z = damp(this.vel.z, 0, 8, dt);
    } else {
      this.moveTarget = tgt;
      this.run = run;
      // Poligon hedefi düz yürür; gerçek düşmanın yolunu act() izler (burada da çağrılınca bir karede iki
      // adım atılıyor, takılma sayacı iki kat hızlı doluyordu)
      if (this.dummy) this.steerDirect(tgt, dt, this.T.walk);
    }
  }

  followPath(dt) {
    const g = this.game;
    if (this.stationary) {
      this.moveTarget = null;
      return;
    }
    const goal = this.moveTarget;
    this.repathT -= dt;
    if (!this.path || (this.repathT <= 0 && this.pathGoal.distanceToSquared(goal) > 4)) {
      if (g.enemies.requestPath()) {
        this.path = g.nav.findPath(this.pos, goal);
        this.pathIdx = 0;
        this.pathGoal.copy(goal);
        this.repathT = 1.0;
      }
    }
    if (!this.path || !this.path.length) {
      this.vel.x = damp(this.vel.x, 0, 8, dt);
      this.vel.z = damp(this.vel.z, 0, 8, dt);
      return;
    }
    let wp = this.path[this.pathIdx];
    while (wp && Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < (this.path.precise ? .18 : .6) && (!this.path.precise || Math.abs(wp.y-this.pos.y)<.5)) {
      this.pathIdx++;
      wp = this.path[this.pathIdx];
    }
    if (!wp) {
      this.path = null;
      this.moveTarget = null;
      return;
    }
    const speed = this.run ? this.T.run : this.T.walk;
    this.steerDirect(wp, dt, this.crouch ? speed * 0.5 : speed);
    // Takılma tespiti
    this.stuckT += dt;
    if (this.stuckT > 1.5) {
      if (this.pos.distanceTo(this.lastPos) < 0.3) {
        this.path = null;
        this.repathT = 0;
        const alt = g.nav.randomPointNear(this.pos, 4);
        if (alt) this.moveTarget = alt;
      }
      this.stuckT = 0;
      this.lastPos.copy(this.pos);
    }
  }

  steerDirect(target, dt, speed) {
    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const s = d < (this.path?.precise ? .06 : .3) ? 0 : Math.min(speed, d * 4);
    const tx = d > 1e-4 ? (dx / d) * s : 0;
    const tz = d > 1e-4 ? (dz / d) * s : 0;
    this.vel.x = damp(this.vel.x, tx, 8, dt);
    this.vel.z = damp(this.vel.z, tz, 8, dt);
    this.steered = true;
  }

  moveBody(dt) {
    const g = this.game;
    if (this.stationary && !this.dummy) {
      this.vel.set(0, 0, 0);
      return;
    }
    // Ayrışma: diğer düşmanlarla iç içe girme
    for (const o of g.enemies.list) {
      if (o === this || !o.alive || Math.abs(o.pos.y-this.pos.y)>1.8) continue;
      const dx = this.pos.x - o.pos.x;
      const dz = this.pos.z - o.pos.z;
      const d2 = dx * dx + dz * dz;
      // İki gövdenin yarıçapları toplamı (asker–asker 0,8 m; robot daha geniş)
      const rr = (this.state.radius + o.state.radius) * 1.05;
      if (d2 < rr * rr && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        this.vel.x += (dx / d) * (rr - d) * 6;
        this.vel.z += (dz / d) * (rr - d) * 6;
      }
    }
    if (this.spec.elevated) {
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      return;
    }
    g.world.moveCharacter(this.state, dt, 0.45);
  }

  // --- Silah ---
  updateWeapon(dt, wantShoot) {
    const g = this.game;
    const Wp = this.weapon;
    const W = this.W;
    Wp.cooldown -= dt;
    if (Wp.reloadT > 0) {
      Wp.reloadT -= dt;
      if (this.cover) this.crouch = true;
      if (Wp.reloadT <= 0) Wp.mag = W.magSize;
      return;
    }
    if (Wp.mag <= 0) {
      Wp.reloadT = W.reload;
      g.audio.mech('magOut', this.pos);
      return;
    }
    if (this.type === 'sniper') {
      this.updateSniper(dt, wantShoot);
      return;
    }
    const F = this.foe || g.player;
    const facing = Math.abs(angleDiff(this.yaw, dirToYaw(F.pos.x - this.pos.x, F.pos.z - this.pos.z))) < 0.4;
    // Jeton yoksa yalnızca seyrek bastırma ateşi. Jetonlar oyuncuya ateşi sınırlar; dosta ateş serbest
    const vsAlly = F !== g.player;
    const allowed = vsAlly || this.hasToken || Math.random() < 0.15 * dt;
    if (!wantShoot || !facing) {
      Wp.burstLeft = 0;
      return;
    }
    if (Wp.burstLeft <= 0) {
      Wp.gapT -= dt;
      if (Wp.gapT <= 0 && (allowed || this.hasToken)) {
        Wp.burstLeft = Math.round(rand(W.burst[0], W.burst[1]));
        Wp.gapT = rand(W.burstGap[0], W.burstGap[1]);
        Wp.suppress = !this.hasToken && !vsAlly;
      }
    }
    let n = 0;
    while (Wp.burstLeft > 0 && Wp.cooldown <= 0 && Wp.mag > 0 && n < 3) {
      this.shoot(Wp.suppress);
      Wp.burstLeft--;
      Wp.mag--;
      Wp.cooldown += 60 / W.rpm;
      n++;
    }
    if (Wp.cooldown < -0.2) Wp.cooldown = 0;
  }

  updateSniper(dt, wantShoot) {
    const g = this.game;
    const Wp = this.weapon;
    const P = this.foe || g.player;
    if (!this.aimPoint) this.aimPoint = new THREE.Vector3();
    if (wantShoot && Wp.cooldown <= 0) {
      if (Wp.charge === 0) this.aimPoint.copy(P.chestPos(_v));
      Wp.charge += dt;
      // Lazer oyuncuyu gecikmeli takip eder: hareket eden oyuncu kaçabilir
      this.aimPoint.lerp(P.chestPos(_v), 1 - Math.exp(-2.6 * dt));
      this.showLaser(true);
      if (Wp.charge >= this.W.charge) {
        this.shoot(false, this.aimPoint);
        Wp.mag--;
        Wp.charge = 0;
        Wp.cooldown = rand(this.W.burstGap[0], this.W.burstGap[1]);
        this.showLaser(false);
      }
    } else {
      Wp.charge = Math.max(0, Wp.charge - dt * 2);
      if (Wp.charge === 0) this.showLaser(false);
    }
  }

  createLaser() {
    const g = this.game;
    const geo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, -0.5);
    this.laser = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.laser.visible = false;
    this.laser.frustumCulled = false;
    g.scene.add(this.laser);
    this.glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: g.textures.flash, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }));
    this.glint.visible = false;
    g.scene.add(this.glint);
  }

  showLaser(on) {
    if (!this.laser) return;
    this.laser.visible = on;
    this.glint.visible = on;
    if (!on) return;
    const g = this.game;
    const m = this.muzzlePos(_v);
    const d = _v2.subVectors(this.aimPoint, m);
    const len = d.length();
    this.laser.position.copy(m);
    this.laser.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), d.divideScalar(len));
    this.laser.scale.set(1, 1, len);
    this.laser.material.opacity = 0.35 + 0.3 * Math.sin(g.time * 30) * Math.sin(g.time * 30);
    this.glint.position.copy(m);
    const dist = m.distanceTo(g.camera.position);
    const s = dist * 0.03 * (0.8 + Math.random() * 0.4) * (0.4 + this.weapon.charge / this.W.charge);
    this.glint.scale.set(s, s, 1);
  }

  shoot(suppress, forcedAim = null) {
    const g = this.game;
    const P = g.player;
    const F = this.foe || P; // hedef: oyuncu ya da dost asker (aynı arayüz)
    const D = g.difficulty;
    const W = this.W;
    const muzzle = this.muzzlePos(_v).clone();
    const target = forcedAim ? forcedAim.clone() : F.chestPos(_v2).clone();
    if (!forcedAim && Math.random() < (D.aimMult < 1 ? 0.18 : 0.08)) target.y += 0.35;
    const dist = muzzle.distanceTo(target);
    const base = _dir.subVectors(target, muzzle).normalize().clone();
    // Hata açısı (derece)
    let err = this.T.aimBase * D.aimMult * (0.55 + dist / 32);
    err *= 1 + clamp(F.horizSpeed / 4.5, 0, 1.5) * 0.9;
    if (F.crouched) err *= 1.15;
    if (F.prone) err *= MOVEMENT.proneAimErrMult;
    if (!F.grounded) err *= 1.3;
    const windup = Math.max(0, 1 - this.visibleT / AI.acquireWindup);
    err += AI.firstShotsMissBonus * windup * D.aimMult;
    if (suppress) err += 2.5;
    if (this.suppressT > 0) err += HMG.suppressAimDeg;
    if (Math.hypot(this.vel.x, this.vel.z) > 1) err += 1.2;
    // Timin baskı ateşi altında (ally.js → applySuppression): isabet belirgin düşer
    if ((this.aimPenaltyUntil || 0) > g.time) err *= this.aimPenalty || 1;
    if (this.type === 'sniper') err = this.T.aimBase * D.aimMult;
    const pellets = W.pellets;
    let hitPlayer = false;
    const head = P.headPos(_v3).clone();
    const foeHead = F === P ? head : F.headPos(new THREE.Vector3());
    for (let i = 0; i < pellets; i++) {
      const d = randomInCone(base, (err + (W.spreadDeg || 0)) * DEG, new THREE.Vector3(), 0.8);
      const wh = g.world.raycast(muzzle, d, W.range, _hit);
      const maxT = wh ? wh.dist : W.range;
      const h = F.alive ? rayCylinder(muzzle, d, F.pos.x, F.pos.z, 0.38, F.pos.y, F.pos.y + F.state.height + 0.05, maxT) : -1;
      if (h >= 0) {
        hitPlayer = true;
        const fall = dist < 25 ? 1 : lerp(1, 0.6, clamp((dist - 25) / 40, 0, 1));
        // Bölge: mermi silindire hangi yükseklikte girdi (kafa / gövde / bacak); zırh delmesi silahtan
        const height = F.state?.height || 1.8;
        const zone = playerZoneAt(muzzle.y + d.y * h - F.pos.y, height);
        F.takeDamage(W.damage * D.damageMult * fall * (F === P ? 1 : ALLY.damageTaken), this.pos, { zone, pen: enemyPen(this.wKey), source: this.type });
        g.effects.impact(_v.copy(muzzle).addScaledVector(d, h), _v2.copy(d).negate(), 'flesh', 0.3);
        // Dostu vuran mermi yere kan damlatır (oyuncunun kendi kanı ekranda)
        if (F !== P) g.effects.bloodSpatter(_v, d, g.world, 0.6);
      } else {
        const endT = maxT;
        // Oyuncunun sürdüğü tanka çarpan mermi zırhı biraz aşındırır
        const veh = wh?.collider?.owner;
        if (veh?.side === 'player' && veh.damage) veh.damage(W.damage * TANK.bulletMult, 'enemy');
        if (wh && muzzle.distanceTo(g.camera.position) < 90) {
          g.effects.impact(wh.point, wh.normal, wh.surface, 0.7);
          if (wh.point.distanceTo(P.pos) < 20) g.audio.impact(wh.surface, wh.point);
        }
        // Yakından geçen mermi: vızıltı
        const toHead = _v.subVectors(head, muzzle);
        const t = toHead.dot(d);
        if (t > 0 && t < endT) {
          const closest = _v2.copy(muzzle).addScaledVector(d, t);
          const miss = closest.distanceTo(head);
          if (miss < 1.6 && i === 0) {
            const right = _v.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
            const pan = clamp(_v3.subVectors(closest, head).dot(right) / 1.6, -1, 1);
            g.audio.whiz(pan);
            P.shake(0.06);
            g.events.emit('suppressed');
          }
        }
      }
      // Uçaksavar mermisi hedefin yakınından geçerken ya da isabette patlar: parça hasarı ve küçük patlama
      if (W.flak && i === 0 && F.alive) {
        const fc = F.chestPos(_fc);
        const tt = clamp(_v.subVectors(fc, muzzle).dot(d), 0, maxT);
        _fk.copy(muzzle).addScaledVector(d, tt);
        if (hitPlayer || _fk.distanceTo(fc) < W.flak.proximity) this.flakBurst(_fk);
      }
      // İzli mermi: makinelide her W.tracerEvery atışta bir (mevzinin yeri belli olsun), diğerlerinde rastgele
      const tracer = W.tracerEvery ? this.shotCount % W.tracerEvery === 0 : Math.random() < 0.4 || this.type === 'sniper';
      if (i === 0 && tracer) {
        const end = hitPlayer ? foeHead.clone().add(new THREE.Vector3(rand(-0.3, 0.3), -0.3, rand(-0.3, 0.3))) : wh ? wh.point.clone() : _v.copy(muzzle).addScaledVector(d, 80).clone();
        g.effects.tracer(muzzle, end, W.tracerEvery ? 380 : 300, W.tracerEvery ? 0.035 : 0.02);
      }
    }
    void hitPlayer;
    g.audio.gunshot(W.sound, muzzle);
    if (muzzle.distanceTo(g.camera.position) < 80) {
      g.effects.enemyMuzzle(muzzle, base);
      g.effects.flashLight(muzzle, 0xffb060, 18, 6, 0.05);
    }
    this.lastFired = g.time;
    this.shotCount++;
    this.model.fire(this.type === 'sniper' ? 1.5 : this.mount ? 0.35 : 1);
  }

  flakBurst(p) {
    const g = this.game;
    const F = this.W.flak;
    g.effects.explosion(p, F.fx);
    g.audio.explosion(p, F.fx);
    applyRadialDamage(g, p, F.radius, F.damage, 'enemy');
  }

  // Atış hareketi başlar; bomba kol öne savrulduğunda (releaseGrenade) çıkar
  throwGrenade(target) {
    if (this.throwAnim) return;
    this.throwAnim = { t: 0, target: target.clone(), released: false };
    this.game.events.emit('radio', `${this.name || this.T.name}: El bombası!`, 'enemy', true);
  }

  updateThrow(dt) {
    const T = this.throwAnim;
    if (!T) return;
    T.t += dt;
    if (!T.released && T.t >= SOLDIER_ANIM.throwRelease) {
      T.released = true;
      this.releaseGrenade(T.target);
    }
    if (T.t >= SOLDIER_ANIM.throwTime) this.throwAnim = null;
  }

  releaseGrenade(target) {
    const g = this.game;
    const from = this.eyePos(new THREE.Vector3());
    from.y += 0.2;
    const tgt = target.clone().add(new THREE.Vector3(rand(-2, 2), 0, rand(-2, 2)));
    const dist = from.distanceTo(tgt);
    const t = clamp(dist / 14, 0.8, 1.7);
    const grav = 15;
    const vel = new THREE.Vector3((tgt.x - from.x) / t, (tgt.y - from.y) / t + 0.5 * grav * t, (tgt.z - from.z) / t);
    g.grenades.spawn(from, vel, rand(2.6, 3.4), 'enemy');
  }

  // --- Animasyon ---
  // Yapay zekâ durumunu görünüm katmanının anlayacağı duruşa çevirir (nişan / hazır / rahat)
  animate(dt, dist) {
    const g = this.game;
    const A = this.anim;
    let aim = 0;
    let stance = 'relaxed';
    if (this.aiState === 'combat') {
      const sinceShot = g.time - this.lastFired;
      const sprinting = this.run && Math.hypot(this.vel.x, this.vel.z) > 3;
      // Koşarken silah göğüste taşınır; ama ateş ettiği an omuza gelir
      stance = ((this.visible || sinceShot < 1.5) && !sprinting) || sinceShot < 0.4 ? 'aim' : 'ready';
      if (this.visible) {
        const P = this.foe || g.player;
        const e = this.eyePos(_v);
        const h = P.chestPos(_v2);
        aim = Math.atan2(h.y - e.y, Math.hypot(h.x - e.x, h.z - e.z));
      }
    } else if (this.aiState !== 'patrol' && this.aiState !== 'guard') stance = 'ready';
    if (this.dummy || this.throwAnim) stance = 'ready';
    A.aimPitch = damp(A.aimPitch, clamp(aim, -0.7, 0.7), 8, dt);
    const W = this.weapon;
    ANIM_STATE.pos = this.pos;
    ANIM_STATE.yaw = this.yaw;
    ANIM_STATE.vel = this.vel;
    ANIM_STATE.crouch = this.crouch;
    ANIM_STATE.aimPitch = A.aimPitch;
    ANIM_STATE.stance = stance;
    ANIM_STATE.reload = W.reloadT > 0 ? 1 - W.reloadT / this.W.reload : -1;
    ANIM_STATE.dist = dist;
    ANIM_STATE.offscreen = this.occluded || !g.inView(this.pos);
    ANIM_STATE.noShadow = !g.inShadowReach(this.pos);
    ANIM_STATE.throw = this.throwAnim ? this.throwAnim.t / SOLDIER_ANIM.throwTime : -1;
    // Mevzide: eller silahın tutamaklarında (eğilince bırakır)
    if (this.mount && !this.crouch) {
      this.mount.grips(this.mountAnim.gripL, this.mountAnim.gripR);
      ANIM_STATE.mount = this.mountAnim;
      ANIM_STATE.stance = 'aim';
      ANIM_STATE.aimPitch = this.mount.animPitch ?? this.mount.aimPitch;
    } else ANIM_STATE.mount = null;
    ANIM_STATE.hideGun = !!this.mount;
    this.model.animate(dt, ANIM_STATE);
  }

  updateDeath(dt) {
    const g = this.game;
    const A = this.anim;
    if (A.deathT > 3 && this.dummy && this.respawnT > 0) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) this.reset();
      return;
    }
    if (A.deathT > 2.5) return;
    A.deathT += dt;
    if (A.deathT < 0.8) {
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      this.vel.multiplyScalar(Math.max(0, 1 - 4 * dt));
    }
    this.model.updateDeath(dt, A, this.pos, this.yaw);
    // Devrilen gövdenin göğsünün altında kan gölü yayılır (önce hızlı, sonra yavaşlayarak); robotta kan yok
    if (A.deathT >= 0.75 && !this.bloodPool) {
      this.bloodPool = true;
      if (g.settings.blood && !this.dummy && !this.robot) {
        if (this.model.bodyCenter) this.model.bodyCenter(_v).setY(this.pos.y + 0.02);
        else _v.set(this.pos.x - Math.sin(this.yaw) * A.fallDir * 0.9, this.pos.y + 0.02, this.pos.z - Math.cos(this.yaw) * A.fallDir * 0.9);
        g.effects.bloodSplat(_v, UP, 0.7);
        g.effects.bloodPool(_v, BLOOD.poolSize, BLOOD.poolTime, 0.3, g.world);
      }
    }
  }
}

function pointInSolid(world, p) {
  for (const c of world.query(p.x - 0.01, p.z - 0.01, p.x + 0.01, p.z + 0.01)) {
    if (p.x > c.min.x && p.x < c.max.x && p.y > c.min.y && p.y < c.max.y && p.z > c.min.z && p.z < c.max.z) return true;
  }
  return false;
}

// Görünüm katmanına her karede aktarılan durum (bellek ayırmamak için tek nesne)
const ANIM_STATE = { pos: null, yaw: 0, vel: null, crouch: false, aimPitch: 0, stance: 'relaxed', reload: -1, throw: -1, dist: 0, mount: null, hideGun: false };

// Düşman yöneticisi: listeler, ışın testi, gürültü ve alarm yayılımı, saldırı jetonları.
export class EnemyManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.pathBudget = 0;
    this.grenadeGlobalT = 0;
    this.tokenT = 0;
    this.armor = []; // mevzi kalkanı ve silah gövdesi: mermiyi durdurur
    this.namer = new EnemyNamer(); // askerlerin oyun adları (data/enemyNames.json)
    this.nameSeed = 0;
    // Duvar arkası gizlemesi (Enemy.updateOcclusion): görüş hattı çarpışma dünyasında
    this.occlusionOn = true;
    this.losFn = (a, b) => this.game.world.lineOfSight(a, b);
  }

  spawn(spec) {
    const e = new Enemy(this.game, spec);
    // Oyun adı (enemyNames.js): robota ve poligon mankenine ad yok
    e.name = e.robot || e.dummy ? '' : this.namer.next();
    this.list.push(e);
    return e;
  }

  clear() {
    for (const e of this.list) {
      e.model.dispose();
      if (e.laser) e.laser.removeFromParent();
      if (e.glint) e.glint.removeFromParent();
    }
    this.list = [];
    this.armor = [];
    // Yeni görevde adlar yeniden karışır (aynı görevde tekrar yok)
    this.namer.reset(++this.nameSeed * 2654435761);
  }

  get alive() {
    return this.list.filter((e) => e.alive && !e.dummy);
  }

  aliveInGroup(group) {
    let n = 0;
    for (const e of this.list) if (e.alive && e.group === group) n++;
    return n;
  }

  requestPath() {
    if (this.pathBudget <= 0) return false;
    this.pathBudget--;
    return true;
  }

  grenadeReady() {
    return this.grenadeGlobalT <= 0;
  }

  usedGrenade() {
    this.grenadeGlobalT = AI.globalGrenadeCooldown;
  }

  update(dt) {
    this.pathBudget = 3;
    this.grenadeGlobalT -= dt;
    // Kamera bir çarpıştırıcının içindeyse (alçak tavan, merdiven kenarı) bütün ışınlar baştan kesilir: o karede
    // kimse gizlenmez
    this.occlusionOn = !pointInSolid(this.game.world, this.game.camera.position);
    // Saldırı jetonları: en yakın N görünür düşman ateş eder
    this.tokenT -= dt;
    if (this.tokenT <= 0) {
      this.tokenT = 0.5;
      const P = this.game.player;
      const cands = this.list.filter((e) => e.alive && e.aiState === 'combat' && e.visible && e.type !== 'sniper' && e.foe === P);
      cands.sort((a, b) => a.pos.distanceToSquared(P.pos) - b.pos.distanceToSquared(P.pos));
      const max = this.game.difficulty.maxAttackers;
      for (let i = 0; i < cands.length; i++) cands[i].hasToken = i < max;
      for (const e of this.list) if (!cands.includes(e)) e.hasToken = false;
    }
    for (const e of this.list) e.update(dt);
    // Oyuncu ile düşmanlar iç içe girmesin
    const P = this.game.player;
    for (const e of this.list) {
      if (!e.alive) continue;
      const dx = P.pos.x - e.pos.x;
      const dz = P.pos.z - e.pos.z;
      const d2 = dx * dx + dz * dz;
      const r = 0.72;
      if (d2 < r * r && d2 > 1e-6 && Math.abs(P.pos.y - e.pos.y) < 1.5) {
        const d = Math.sqrt(d2);
        const push = (r - d) * 0.5;
        P.pos.x += (dx / d) * push;
        P.pos.z += (dz / d) * push;
        if (!e.stationary) {
          e.pos.x -= (dx / d) * push;
          e.pos.z -= (dz / d) * push;
        }
      }
    }
  }

  // Oyuncu mermisi için ışın testi: {enemy, zone, dist, point}
  raycast(o, d, maxD) {
    let best = null;
    let bestD = maxD;
    for (const e of this.list) {
      if (!e.alive) continue;
      // Kaba eleme: gövde ekseninin ortasına uzaklık (asker 1,8 m; robot daha uzun ve geniş)
      const hh = e.state.height * 0.55;
      _v.set(e.pos.x, e.pos.y + hh, e.pos.z).sub(o);
      const t = _v.dot(d);
      if (t < -1 - hh || t > bestD + 1.5 + hh) continue;
      const perp2 = _v.lengthSq() - t * t;
      if (perp2 > hh * hh + 0.85) continue;
      _ray.set(o, d);
      _ray.far = bestD;
      const hits = _ray.intersectObjects(e.model.meshes, false);
      if (hits.length && hits[0].distance < bestD) {
        bestD = hits[0].distance;
        best = { enemy: e, zone: hits[0].object.userData.zone || 'torso', dist: hits[0].distance, point: hits[0].point };
      }
    }
    // Mevzi zırhı daha yakındaysa mermi orada durur (kıvılcım, hasar yok)
    if (this.armor.length) {
      _ray.set(o, d);
      _ray.far = bestD;
      const hits = _ray.intersectObjects(this.armor, false);
      if (hits.length && hits[0].distance < bestD) {
        const h = hits[0];
        const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : d.clone().negate();
        return { enemy: null, armor: h.object.userData.nest, zone: null, dist: h.distance, point: h.point, normal };
      }
    }
    return best;
  }

  meleeTarget(o, fwd, range) {
    let best = null;
    let bestD = range;
    for (const e of this.list) {
      if (!e.alive) continue;
      const c = e.chestPos(_v).sub(o);
      const dist = c.length();
      if (dist > range + 0.3) continue;
      c.divideScalar(dist);
      if (c.dot(fwd) < 0.6) continue;
      if (dist < bestD + 0.3) {
        best = e;
        bestD = dist;
      }
    }
    return best;
  }

  // Oyuncunun (ya da dostun) mermisi bir düşmanın yakınından geçtiyse fark eder
  // Mevzi nişancısı çatışmada da etkilenir: yakından geçen mermi onu bastırır
  bulletNearMiss(o, d, dist, shooter = this.game.player) {
    const g = this.game;
    const near2 = HMG.suppressNear * HMG.suppressNear;
    for (const e of this.list) {
      if (!e.alive || e.dummy || (e.aiState === 'combat' && !e.mount)) continue;
      _v.copy(e.eyePos(_v2)).sub(o);
      const t = _v.dot(d);
      if (t < 0 || t > dist + 2) continue;
      const miss2 = _v.lengthSq() - t * t;
      if (e.mount && miss2 < near2) e.suppress();
      if (e.aiState === 'combat') continue;
      if (miss2 < 6) {
        e.foe = shooter;
        e.lastKnown.copy(shooter.pos);
        e.lastSeen = g.time;
        e.enterCombat();
      }
    }
  }

  onNoise(pos, radius, type) {
    const g = this.game;
    for (const e of this.list) {
      if (!e.alive || e.dummy) continue;
      const d = e.pos.distanceTo(pos);
      const r = radius * (type === 'gunshot' ? AI.gunshotHearing : 1) * g.difficulty.perception;
      if (d > r) continue;
      if (e.aiState === 'combat') {
        if (!e.visible) {
          e.lastKnown.copy(pos);
        }
        continue;
      }
      if (type === 'gunshot' || type === 'explosion') {
        const close = d < r * 0.35;
        e.lastKnown.copy(pos).add(_v.set(rand(-1, 1), 0, rand(-1, 1)).multiplyScalar(d * 0.08));
        if (close) {
          e.lastSeen = g.time - 1;
          e.enterCombat();
        } else {
          e.awareness = Math.max(e.awareness, 0.75);
          e.aiState = 'investigate';
          e.run = true;
          e.suspT = 0;
          e.path = null;
          e.alertIconT = 1.5;
        }
      } else {
        // Ayak sesi: şüphelen
        e.awareness = Math.min(0.9, e.awareness + 0.4);
        e.lastKnown.copy(pos);
        if (e.aiState === 'patrol' || e.aiState === 'guard') {
          e.aiState = 'suspicious';
          e.suspT = 0;
        }
      }
    }
  }

  alertNearby(src) {
    for (const e of this.list) {
      if (e === src || !e.alive || e.aiState === 'combat' || e.dummy) continue;
      const d = e.pos.distanceTo(src.pos);
      if (d > AI.alertRadius) continue;
      if (d > 12 && !this.game.world.lineOfSight(e.eyePos(_v), src.eyePos(_v2))) continue;
      e.alertTarget = src.lastKnown.clone().add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3)));
      e.alertT = rand(0.4, 1.2);
    }
  }

  killAll() {
    for (const e of this.list) {
      if (e.alive && !e.dummy) {
        e.health.hp = 1;
        e.takeDamage(999, { zone: 'torso', dir: new THREE.Vector3(0, 0, 1), source: 'cheat' });
      }
    }
  }

  // Yakındaki düşmanların sayısı (HUD/müzik için)
  inCombatCount() {
    let n = 0;
    for (const e of this.list) if (e.alive && e.aiState === 'combat') n++;
    return n;
  }
}

export { SCORE, pick };
