// Destek helikopteri (özel bölümler; kullanıcı isteği "helikopterden atlayan ve yardıma gelen askerler olacak").
// Seviyenin operation.support listesindeki her giriş bir hedef başlarken tetiklenir: helikopter haritanın geliş
// yönünden gelir, iniş noktasının üstünde asılı kalır, askerler iki yandan iple iner ve yere değince Alfa
// Timi'ne katılır (AllyManager.addSupport: aynı emirler, taktikler, canlandırma). Sonra helikopter çekilir.
// İnen asker yere değene kadar timin listesinde değildir: hedef seçmez, vurulmaz, yalnız ipte görünür.
import * as THREE from 'three';
import { buildHelicopter } from './models.js';
import { vehicleReady, buildVehicle, spinRotors } from './vehicleProps.js';
import { Ally } from './ally.js';
import { SUPPORT } from './config.js';
import { lerp, clamp, smoothstep, dirToYaw } from './util.js';
import TEAM from './data/support.json' with { type: 'json' };

const _v = new THREE.Vector3();

export class SupportDrops {
  constructor(game, mission) {
    this.game = game;
    this.mission = mission;
    this.drops = [];
    this.used = 0; // kaç destek askeri geldi (kimlikler sırayla)
    this.fired = new Set(); // tetiklenen girişler (kontrol noktasından dönünce yeniden gelmez)
  }

  // Hedef başladı: o hedefe bağlı destek girişlerini tetikle
  onObjective(id) {
    const list = this.mission.level.operation?.support || [];
    list.forEach((s, i) => {
      if (s.on !== id || this.fired.has(i)) return;
      this.fired.add(i);
      this.call(s);
    });
  }

  // at: 'lz' (iniş bölgesi), 'player' (oyuncunun yanı) ya da [x, z]
  // İp noktası helikopter uzayında: hazır modelde propAssets.json → rope [yan, yükseklik, ileri]; dy null → y = 0
  ropeAt(H, side, dy, out) {
    const r = H.rope;
    const y = dy === null ? 0 : (r ? r[1] : SUPPORT.ropeTop) + dy;
    return r ? out.set(side * r[0], y, -r[2]) : out.set(side * SUPPORT.ropeSide, y, 0.4);
  }

  call(spec) {
    const g = this.game;
    const M = this.mission;
    const D = M.data;
    let at;
    if (Array.isArray(spec.at)) at = new THREE.Vector3(spec.at[0], 0, spec.at[1]);
    else if (spec.at === 'player') at = g.player.pos.clone().setY(0);
    else at = D.lz.clone().setY(0);
    // Yürünebilir noktaya çek (oyuncunun yanı bir binanın içiyse açık alana)
    if (g.nav && !g.nav.isWalkable(at.x, at.z, 0)) at.copy(D.lz).setY(0);
    // Kullanıcının yüklediği Seahawk (Sketchfab) yüklendiyse o, yoksa görev helikopteri; ip noktası modele göre
    const v = vehicleReady('seahawk') ? buildVehicle('seahawk') : null;
    const h = v ? { ...v, rope: v.info.rope } : buildHelicopter();
    g.scene.add(h.root);
    h.root.visible = true;
    const fromBase = D.heliFrom || new THREE.Vector3(at.x, 0, at.z + 160);
    // Tahliye helikopteriyle çakışmasın: geliş yönü biraz yana kaydırılır
    const from = new THREE.Vector3(fromBase.x + 40, 0, fromBase.z - 30);
    const yaw = dirToYaw(at.x - from.x, at.z - from.z);
    const ropes = [-1, 1].map(() => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x1a1a1a }));
      line.frustumCulled = false;
      line.visible = false;
      g.scene.add(line);
      return line;
    });
    const n = Math.max(1, Math.min(spec.count || 4, TEAM.members.length));
    const drop = { h, from, at, yaw, t: 0, phase: 'in', ropes, riders: [], n, spawned: 0, landed: 0, holdT: 0 };
    this.drops.push(drop);
    M.radio('PİLOT', spec.radio || `Komutan, burası Kartal-1. ${TEAM.team} sizinle, iple iniyorlar!`, 0);
    g.audio.startRotor?.();
  }

  update(dt) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      this.step(d, dt);
      if (d.phase === 'gone') {
        d.h.root.removeFromParent();
        for (const r of d.ropes) {
          r.geometry.dispose();
          r.material.dispose();
          r.removeFromParent();
        }
        this.drops.splice(i, 1);
      }
    }
  }

  step(d, dt) {
    const g = this.game;
    const H = d.h;
    d.t += dt;
    const hy = SUPPORT.hoverY;
    if (d.phase === 'in') {
      const k = clamp(d.t / SUPPORT.approach, 0, 1);
      const e = smoothstep(k);
      H.root.position.set(lerp(d.from.x, d.at.x, e), lerp(42, hy, smoothstep(clamp((k - 0.3) / 0.7, 0, 1))), lerp(d.from.z, d.at.z, e));
      H.root.rotation.set(0.14 * (1 - k), d.yaw, Math.sin(d.t * 0.8) * 0.05 * (1 - k));
      if (k >= 1) {
        d.phase = 'hover';
        d.t = 0;
        for (const r of d.ropes) r.visible = true;
      }
    } else if (d.phase === 'hover') {
      H.root.position.set(d.at.x + Math.sin(d.t * 0.7) * 0.25, hy + Math.sin(d.t * 1.1) * 0.15, d.at.z + Math.cos(d.t * 0.6) * 0.25);
      H.root.rotation.set(0, d.yaw, Math.sin(d.t * 0.9) * 0.015);
      // Sırayla iki yandan in
      while (d.spawned < d.n && d.t >= d.spawned * SUPPORT.stagger) this.spawnRider(d, d.spawned++);
      for (const r of d.riders) this.stepRider(d, r, dt);
      if (d.landed >= d.n) {
        d.holdT += dt;
        if (d.holdT > SUPPORT.leaveAfter) {
          d.phase = 'out';
          d.t = 0;
          for (const r of d.ropes) r.visible = false;
          this.mission.radio('PİLOT', 'Bütün askerler yerde. Kartal-1 çekiliyor, kolay gelsin!', 0.4);
        }
      }
    } else if (d.phase === 'out') {
      const k = clamp(d.t / SUPPORT.leaveTime, 0, 1);
      const e = k * k;
      H.root.position.set(d.at.x + (d.at.x - d.from.x) * 0.0 + Math.sin(d.yaw) * -e * 220, hy + e * 60, d.at.z + Math.cos(d.yaw) * -e * 220);
      H.root.rotation.set(-0.18 * Math.min(1, k * 3), d.yaw, 0);
      if (k >= 1) d.phase = 'gone';
    }
    // Pervaneler ve ipler
    if (H.rotors) spinRotors(H, dt, 30);
    else {
      H.rotor.rotation.y += dt * 28;
      H.tail.rotation[H.tailAxis || 'x'] += dt * 40;
    }
    d.ropes.forEach((r, i) => {
      if (!r.visible) return;
      const side = i ? 1 : -1;
      this.ropeAt(H, side, 0, _v);
      H.root.localToWorld(_v);
      const p = r.geometry.attributes.position;
      p.setXYZ(0, _v.x, _v.y, _v.z);
      p.setXYZ(1, _v.x + Math.sin(d.t * 2 + i) * 0.15, 0.05, _v.z);
      p.needsUpdate = true;
    });
    if (d.phase !== 'gone') g.audio.updateRotor?.(H.root.position);
  }

  // Yeni asker: ipin dibinde değil tepesinde başlar; Ally nesnesi şimdiden kurulur ama listeye inince girer
  spawnRider(d, k) {
    const g = this.game;
    const member = TEAM.members[this.used++ % TEAM.members.length];
    const side = k % 2 ? 1 : -1;
    this.ropeAt(d.h, side, -0.6, _v);
    d.h.root.localToWorld(_v);
    const ally = new Ally(g, g.allies.list.length + d.riders.length, _v, d.yaw, member);
    ally.pos.copy(_v);
    d.riders.push({ ally, t: 0, top: _v.y, side, landed: false });
  }

  stepRider(d, r, dt) {
    if (r.landed) return;
    const g = this.game;
    const A = r.ally;
    r.t += dt;
    const k = clamp(r.t / SUPPORT.rappelTime, 0, 1);
    // İpin dibine doğru: yavaş başlar, hızlanır, yere yakın frenler
    const y = lerp(r.top, 0, k < 0.85 ? (k / 0.85) * 0.95 : 0.95 + ((k - 0.85) / 0.15) * 0.05);
    this.ropeAt(d.h, r.side, null, _v);
    d.h.root.localToWorld(_v);
    A.pos.set(_v.x, y, _v.z);
    A.yaw = d.yaw + Math.PI / 2 * r.side;
    A.animate(dt, 'rappel');
    if (k >= 1) {
      r.landed = true;
      d.landed++;
      A.pos.y = 0;
      A.reset(A.pos.clone(), A.yaw);
      A.index = g.allies.list.length;
      g.allies.list.push(A);
      // Yere değince timin takip düzenine katılır (varsayılan emir FOLLOW)
      if (d.landed === 1) this.mission.radio(`${A.callsign} ${A.person}`, 'Yerdeyiz! Bora Timi emrinizde, Komutan.', 0.3, 'ally');
    }
  }

  dispose() {
    for (const d of this.drops) {
      d.h.root.removeFromParent();
      for (const r of d.ropes) r.removeFromParent();
      for (const r of d.riders) if (!r.landed) r.ally.dispose();
    }
    this.drops = [];
  }
}
