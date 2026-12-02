// Demir Şafak · hikâye ara sahneleri. Her sahne: kamera çekimleri, altyazılar, ses işaretleri.
// Mekânlar ve gemiler özgün tasarımdır; asker, robot ve helikopter oyunun kendi modelleri.
import * as THREE from "three";
import { V, glowSprite, makeSky, makeDesert, heightAt, makeCorridor, makeHangar, makeBriefing, makeSpace, makeShip, makeDust, makeSmoke, makeExplosion, makeSoldier, loadRobot, loadHeli, makeMothership } from "./world.js";

const TINTS = [null, "#d8d2c0", "#c9d4c0", "#d6c8b8"];

// Manga kurucu: n asker, verilen dizilişte
function squad(k, n, place, { clip = "Idle", speed = 1 } = {}) {
  const out = [];
  if (!k.soldier) return out;
  for (let i = 0; i < n; i++) {
    const s = makeSoldier(k.soldier, { clip, tint: TINTS[i % 4], speed: speed * (0.95 + i * 0.03), phase: i * 0.37 });
    place(s.root, i);
    k.scene.add(s.root);
    out.push(s);
  }
  return out;
}
function sunLight(k, dir, color = "#ffd2a0", intensity = 3, area = 60) {
  const l = new THREE.DirectionalLight(color, intensity);
  l.position.copy(dir.clone().normalize().multiplyScalar(120));
  if (k.quality === "high") {
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    const c = l.shadow.camera;
    c.left = c.bottom = -area;
    c.right = c.top = area;
    c.near = 10;
    c.far = 300;
    l.shadow.bias = -0.0004;
  }
  k.scene.add(l, l.target);
  return l;
}
const smooth = (a, b, t) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

// ════════════════════════════════════════════════════════════════
// 1 · PROLOG — Kızılkum Vadisi, şafak. Helikopter mangayı bırakır.
// ════════════════════════════════════════════════════════════════
const prolog = {
  id: "prolog",
  title: "Şafak Sökerken",
  when: "1. görevden önce",
  async build(k) {
    const { scene } = k;
    const sunDir = V(-0.6, 0.12, -1);
    scene.add(makeSky({ zenith: "#3b4f78", horizon: "#f0a868", ground: "#5a4030", sunDir, sunColor: "#ffcf90", stars: 0.15 }));
    scene.fog = new THREE.Fog("#d89a6a", 60, 420);
    const desert = makeDesert({ seed: 2 });
    scene.add(desert);
    scene.add(new THREE.HemisphereLight("#9fb4d8", "#6a4a30", 0.9));
    sunLight(k, sunDir, "#ffc890", 3.2, 50);
    const dust = makeDust({ count: 500, area: [80, 14, 120], center: V(0, 6, -20) });
    scene.add(dust);
    const heli = await loadHeli();
    scene.add(heli.root);
    const smoke = makeSmoke(24, "#c8a888");
    smoke.position.set(0, 0, -22);
    scene.add(smoke);
    const H = (x, z) => heightAt(x, z, 2);
    // manga: helikopterden inip kameraya doğru yürür
    // not: asker modeli varsayılan olarak -z yönüne bakar
    const men = squad(k, 4, (r, i) => {
      r.position.set(-1.8 + i * 1.3, 0, -18 - (i % 2) * 1.5);
      r.rotation.y = Math.PI;
    }, { clip: "Walk" });
    const startZ = men.map((m) => m.root.position.z);
    let rotor = null;
    return {
      duration: 27,
      exposure: 1.05,
      bloom: 0.55,
      chapter: "KIZILKUM VADİSİ · 05:42",
      shots: [
        { t: 0, dur: 7, from: [40, 14, 60], to: [20, 9, 30], lookFrom: [0, 4, -60], lookTo: [0, 3, -40], fov: 38 },
        { t: 7, dur: 5.5, from: [6, 2.2, 8], to: [4, 2.6, 2], look: (t) => heli.root.position.clone().add(V(0, 1, 0)), fov: 46, hand: 0.05 },
        { t: 12.5, dur: 7, from: [0.5, 1.0, -4], to: [0.2, 1.1, -6.5], lookFrom: [0, 1.8, -18], lookTo: [0, 1.6, -14], fov: 40, dip: true },
        { t: 19.5, dur: 7.5, from: [3.2, 1.55, -1.2], to: [2.6, 1.6, -0.6], lookFrom: [-0.3, 1.5, -10], lookTo: [-0.3, 1.6, -8.5], fov: 34 },
      ],
      cards: [{ t: 2, dur: 4.5, kicker: "ALFA TİMİ · TEK OPERASYON", title: "DEMİR ŞAFAK", sub: "Kızılkum'dan Son Kale'ye", style: "big" }],
      subs: [
        { t: 8, dur: 4, who: "YUVA", text: "Alfa Timi, burası Yuva. İniş bölgesi temiz, vadi henüz uyanmadı." },
        { t: 13, dur: 4.5, who: "YUVA", text: "Kuzeydeki kontrol noktası bütün vadiyi kilitliyor. Gün doğmadan alın." },
        { t: 18, dur: 3.5, who: "DEMİR", text: "Anlaşıldı Yuva. Manga hazır." },
        { t: 21.5, dur: 4.5, who: "DEMİR", text: "Komutan, emrindeyiz. Demir Şafak başlasın." },
      ],
      cues: [
        [0, (a) => {
          a.pad(a.at(0), 14, [38, 45, 50, 53], a.music, { gain: 0.06, cutoff: 700, a: 4 });
          a.loopOn("wind", 0.05);
        }],
        [4.5, (a) => (rotor = a.loopOn("rotor", 0.0001))],
        [5, () => rotor?.set(0.35, 2.5)],
        [7, (a) => a.whoosh(a.now, a.fx, 0.35, 1.6)],
        [11.8, (a) => {
          a.braam(a.now + 0.1, a.music, { root: 38, dur: 5, gain: 0.25 });
          a.pad(a.now + 0.1, 15, [38, 50, 53, 57], a.music, { gain: 0.05, cutoff: 900, a: 1.5 });
        }],
        [12.5, (a) => a.steps(a.now, 7, a.fx, { rate: 1.8, gain: 0.08 })],
        [15, () => rotor?.set(0.12, 4)],
        [19.5, (a) => a.pulse(a.now, 6.5, a.music, { bpm: 100, root: 38, gain: 0.05 })],
        [24.5, (a) => a.hit(a.now + 0.1, a.music, 0.6)],
      ],
      update(t, dt) {
        dust.userData.update(dt, V(2.2, 0.2, 0.8));
        smoke.userData.update(dt);
        heli.spin(t);
        // helikopter: uzaktan alçak geçer, iner, havada asılı kalır
        const ap = smooth(3, 12, t);
        const hp = V(30 - ap * 30, 6 - ap * 3.2 + Math.sin(t * 1.4) * 0.15, -70 + ap * 46);
        heli.root.position.copy(hp);
        heli.root.position.y += H(hp.x, hp.z);
        heli.root.rotation.y = Math.PI * 0.75 - ap * 0.75 + Math.sin(t * 0.7) * 0.03;
        heli.root.rotation.z = (1 - ap) * 0.12;
        heli.root.rotation.x = (1 - ap) * -0.08;
        // manga yürüyüşü (12. saniyeden sonra)
        men.forEach((m, i) => {
          m.update(dt);
          const w = smooth(11.5, 12.5, t) * (1 - smooth(23, 25, t));
          if (t > 23) m.play("Idle", 0.6);
          m.root.position.z = startZ[i] + Math.max(0, Math.min(t, 23.5) - 11.5) * 0.85 * (w > 0 ? 1 : 0);
          m.root.position.y = H(m.root.position.x, m.root.position.z);
        });
      },
    };
  },
};

// ════════════════════════════════════════════════════════════════
// 2 · ŞİFRELİ YAYIN — Liman sonrası brifing: sinyal yörüngeden geliyor
// ════════════════════════════════════════════════════════════════
const briefing = {
  id: "briefing",
  title: "Şifreli Yayın",
  when: "3. görevden sonra",
  async build(k) {
    const { scene } = k;
    const room = makeBriefing({ glow: "#4fd7ff" });
    scene.add(room);
    scene.fog = new THREE.FogExp2("#0a1016", 0.03);
    const men = squad(k, 4, (r, i) => {
      const a = -0.6 + i * 0.45 + Math.PI;
      r.position.set(Math.sin(a) * 3.6, 0, Math.cos(a) * 3.6);
      r.lookAt(0, 0, 0);
      r.rotateY(Math.PI);
    });
    let alarm = 0;
    const red = new THREE.PointLight("#ff3020", 0, 25, 1.2);
    red.position.set(0, 6, 0);
    scene.add(red);
    return {
      duration: 25,
      exposure: 0.95,
      bloom: 0.5,
      chapter: "KARARGÂH · LİMANDAN SONRA",
      shots: [
        { t: 0, dur: 7, pos: (t) => V(Math.sin(t * 0.12 + 0.6) * 8, 4.2, Math.cos(t * 0.12 + 0.6) * 8), lookFrom: [0, 1.8, 0], fov: 40 },
        { t: 7, dur: 6, from: [2.4, 2.5, 3.8], to: [1.8, 2.6, 3.0], lookFrom: [0, 2.4, 0], lookTo: [0, 2.6, 0], fov: 34, dip: true },
        { t: 13, dur: 6, from: [3.6, 1.75, 1.2], to: [3.3, 1.8, 0.4], lookFrom: [-1.5, 1.6, -3], lookTo: [-1.8, 1.65, -3.2], fov: 32 },
        { t: 19, dur: 6, from: [0, 3.2, 5], to: [0, 2.8, 3.2], lookFrom: [0, 2.6, 0], fov: 38 },
      ],
      subs: [
        { t: 1.5, dur: 4.5, who: "YUVA", text: "Limanda ele geçirdiğiniz yayını çözdük, Komutan." },
        { t: 7.5, dur: 5, who: "YUVA", text: "Sinyal yeryüzünden gelmiyor. Kaynağı yörüngede." },
        { t: 13.2, dur: 5, who: "KAYA", text: "Yani karşımızdaki ordunun emirleri gökyüzünden mi geliyor?" },
        { t: 19, dur: 5, who: "YUVA", text: "Öyle görünüyor. Yıkık Şehir'deki istihbarat bize kim olduklarını söyleyecek." },
      ],
      cues: [
        [0, (a) => {
          a.loopOn("hum", 0.08);
          a.pad(a.at(0), 26, [33, 45, 48, 52], a.music, { gain: 0.05, cutoff: 600, a: 5 });
        }],
        [6.8, (a) => a.riser(a.now, 1.2, a.fx, 0.12)],
        [8, (a) => {
          a.hit(a.now, a.music, 0.5);
          alarm = 1;
        }],
        [8.2, (a) => {
          for (let i = 0; i < 4; i++) a.osc("square", 880, a.now + i * 0.9, 0.35, a.fx, { gain: 0.03 });
        }],
        [13, (a) => a.pulse(a.now, 12, a.music, { bpm: 92, root: 33, gain: 0.035, drums: false })],
        [19, (a) => a.braam(a.now + 0.2, a.music, { root: 33, dur: 5.5, gain: 0.22 })],
      ],
      update(t, dt) {
        room.userData.update(t);
        men.forEach((m) => m.update(dt));
        red.intensity = alarm ? (Math.sin(t * 5) * 0.5 + 0.5) * 25 * (1 - smooth(16, 18, t)) : 0;
        room.userData.planet.material.color.set(t > 8 ? "#ff6a4a" : "#4fd7ff");
      },
    };
  },
};

// ════════════════════════════════════════════════════════════════
// 3 · SİSTEKİ ÇELİK — Demir Şafak sonrası: robot ordusu ortaya çıkar
// ════════════════════════════════════════════════════════════════
const robots = {
  id: "robots",
  title: "Sisteki Çelik",
  when: "6. görevden sonra",
  async build(k) {
    const { scene } = k;
    const moon = V(0.4, 0.35, -1);
    scene.add(makeSky({ zenith: "#05080f", horizon: "#18202c", ground: "#0a0a0c", sunDir: moon, sunColor: "#5a6a90", sunSize: 0.9997, stars: 0.9 }));
    scene.fog = new THREE.FogExp2("#141b24", 0.035);
    const desert = makeDesert({ seed: 7, color: "#4a4a48", dark: "#262625" });
    scene.add(desert);
    scene.add(new THREE.HemisphereLight("#46597a", "#101010", 0.6));
    sunLight(k, moon, "#9fb8ff", 1.2, 40);
    const smoke = makeSmoke(40, "#3a4450");
    smoke.position.set(0, 0, -16);
    scene.add(smoke);
    const H = (x, z) => heightAt(x, z, 7);
    const robot = await loadRobot();
    robot.root.scale.setScalar(1.05);
    scene.add(robot.root);
    const eyes = new THREE.PointLight("#ff2a18", 0, 14, 1.5);
    scene.add(eyes);
    const men = squad(k, 3, (r, i) => {
      r.position.set(-2 + i * 2, 0, 2 + (i % 2));
      r.position.y = H(r.position.x, r.position.z);
    });
    // fener ışıkları (tüfek ışığı)
    const lights = men.map((m) => {
      const l = new THREE.SpotLight("#e8f0ff", 60, 40, 0.28, 0.5, 1.4);
      l.position.copy(m.root.position).add(V(0.2, 1.45, -0.4));
      l.target.position.set(0, 2, -14);
      scene.add(l, l.target);
      return l;
    });
    const muzzle = new THREE.PointLight("#ffb050", 0, 20, 1.5);
    scene.add(muzzle);
    let fire = false;
    return {
      duration: 24,
      exposure: 1.2,
      env: 0.15,
      bloom: 1.0,
      chapter: "KUZEY SINIRI · 02:10",
      shots: [
        { t: 0, dur: 7, from: [0.4, 1.6, 4.4], to: [0.3, 1.6, 3.4], lookFrom: [0, 1.8, -12], lookTo: [0, 2.2, -12], fov: 40, hand: 0.05 },
        { t: 7, dur: 6, from: [-3, 0.4, -4], to: [-2.2, 0.5, -6], look: () => robot.root.position.clone().add(V(0, 2.6, 0)), fov: 36, dip: true },
        { t: 13, dur: 5, from: [1.6, 1.2, -4.5], to: [1.2, 1.3, -5.6], look: () => robot.root.position.clone().add(V(0, 3.0, 0)), fov: 32, hand: 0.02 },
        { t: 18, dur: 6, from: [5, 2.2, 6], to: [7, 2.8, 9], lookFrom: [0, 1.8, -6], lookTo: [0, 2, -8], fov: 44, shake: 0.03, shakeK: (k) => (k > 0.2 ? 1 : 0) },
      ],
      subs: [
        { t: 1.5, dur: 4.5, who: "KAYA", text: "Termal görüntüde bir şey var. Büyük… ve sıcak değil." },
        { t: 8, dur: 4.5, who: "YILDIZ", text: "Bu bir insan değil. Komutan, geri çekil!" },
        { t: 13.5, dur: 4.5, who: "YUVA", text: "Sinyalin kaynağı bu. Robot ordusu, Alfa Timi. Gerçekmiş." },
        { t: 18.5, dur: 4.5, who: "DEMİR", text: "Ateş serbest! Kara Orman'a kadar geri itiyoruz!" },
      ],
      cues: [
        [0, (a) => {
          a.loopOn("wind", 0.08);
          a.pad(a.at(0), 12, [31, 38, 43], a.music, { gain: 0.05, cutoff: 400, a: 4 });
          for (let i = 0; i < 6; i++) a.heartbeat(a.at(1 + i * 1.1), a.music, 0.25);
        }],
        [5.5, (a) => {
          for (let i = 0; i < 4; i++) {
            a.boom(a.now + i * 0.9, a.fx, 0.35);
            a.burst(a.now + i * 0.9, 0.3, a.fx, { type: "bandpass", f: 300, gain: 0.3 });
          }
        }],
        [7, (a) => a.braam(a.now + 0.1, a.music, { root: 31, dur: 5, gain: 0.3 })],
        [12.4, (a) => a.riser(a.now, 1.4, a.fx, 0.15)],
        [13.6, (a) => {
          a.hit(a.now, a.music, 0.7);
          a.osc("sawtooth", 90, a.now, 2.4, a.fx, { fEnd: 45, gain: 0.08, a: 0.05 });
        }],
        [18, (a) => {
          fire = true;
          a.pulse(a.now, 6, a.music, { bpm: 132, root: 31, gain: 0.05 });
          for (let i = 0; i < 40; i++) {
            const t = a.now + 0.3 + i * 0.12 + Math.random() * 0.04;
            a.burst(t, 0.12, a.fx, { type: "lowpass", f: 2400, gain: 0.2, a: 0.001 });
            a.osc("square", 120, t, 0.06, a.fx, { fEnd: 60, gain: 0.05, a: 0.001 });
          }
        }],
      ],
      update(t, dt) {
        smoke.userData.update(dt);
        men.forEach((m) => m.update(dt));
        // robot sisin içinden yürür
        const z = -22 + Math.min(t, 17) * 0.62;
        robot.root.position.set(0.4, H(0.4, z), z);
        robot.pose(t * 3.2, { walk: t < 17 ? 1 : 0.2, aim: smooth(14, 16, t) });
        eyes.position.copy(robot.root.position).add(V(0, 3.4, 0.6));
        eyes.intensity = 4 + smooth(6, 9, t) * 30 + Math.sin(t * 9) * 2;
        lights.forEach((l, i) => l.target.position.lerp(robot.root.position.clone().add(V(0, 2.5 + i * 0.2, 0)), 0.05));
        muzzle.intensity = fire ? (Math.random() < 0.5 ? 40 : 0) : 0;
        if (fire) muzzle.position.copy(men[(Math.random() * men.length) | 0].root.position).add(V(0, 1.4, -0.8));
      },
    };
  },
};

// ════════════════════════════════════════════════════════════════
// 4 · YAPILMAMIŞ DUVARLAR — Son Kale'nin altındaki yabancı yapı (iç mekân)
// ════════════════════════════════════════════════════════════════
const descent = {
  id: "descent",
  title: "Yapılmamış Duvarlar",
  when: "Son Kale'den önce",
  async build(k) {
    const { scene } = k;
    scene.background = new THREE.Color("#020407");
    scene.fog = new THREE.FogExp2("#050a10", 0.035);
    const cor = makeCorridor({ segments: 14, glow: "#4fd7ff" });
    scene.add(cor);
    scene.add(new THREE.HemisphereLight("#2a4a66", "#0a0c10", 0.4));
    const L = cor.userData.length;
    // kapının ardında kızıl çekirdek odası
    const coreRoom = new THREE.Group();
    const coreM = new THREE.MeshStandardMaterial({ color: "#3a0c08", metalness: 0.6, roughness: 0.3, emissive: new THREE.Color("#ff3a1a"), emissiveIntensity: 0.9, flatShading: true });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(3, 0), coreM);
    core.position.set(0, 6, -L - 18);
    coreRoom.add(core);
    const shellM = new THREE.MeshBasicMaterial({ color: "#ff5a2a", wireframe: true, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    const shells = [4.2, 5.6].map((r, i) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), shellM);
      m.position.copy(core.position);
      coreRoom.add(m);
      return m;
    });
    // çekirdeği tutan dört kol ve zemindeki halka
    const armM = new THREE.MeshStandardMaterial({ color: "#2a2c30", metalness: 0.9, roughness: 0.35 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 12), armM);
      arm.position.set(Math.cos(a) * 7, 6, -L - 18 + Math.sin(a) * 7);
      arm.lookAt(core.position);
      coreRoom.add(arm);
    }
    const ringF = new THREE.Mesh(new THREE.TorusGeometry(9, 0.25, 8, 64), new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color("#ff3a1a"), emissiveIntensity: 3 }));
    ringF.rotation.x = Math.PI / 2;
    ringF.position.set(0, 0.2, -L - 18);
    coreRoom.add(ringF);
    const floorC = new THREE.Mesh(new THREE.CircleGeometry(16, 8), new THREE.MeshStandardMaterial({ color: "#1a1416", metalness: 0.8, roughness: 0.4 }));
    floorC.rotation.x = -Math.PI / 2;
    floorC.position.set(0, 0.05, -L - 18);
    coreRoom.add(floorC);
    const cl = new THREE.PointLight("#ff3a1a", 300, 70, 1.3);
    cl.position.copy(core.position);
    coreRoom.add(cl);
    const room = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 20, 8, 1, true), new THREE.MeshStandardMaterial({ color: "#2a2020", metalness: 0.8, roughness: 0.5, side: THREE.BackSide }));
    room.position.set(0, 6, -L - 18);
    coreRoom.add(room);
    scene.add(coreRoom);
    const men = squad(k, 4, (r, i) => r.position.set((i % 2 ? 1 : -1) * 1.1, 0, -3 - Math.floor(i / 2) * 2.2 - (i % 2) * 0.6), { clip: "Walk", speed: 0.9 });
    const z0 = men.map((m) => m.root.position.z);
    // fener ışığı lider askerde
    const torch = new THREE.SpotLight("#eef6ff", 22, 30, 0.32, 0.6, 1.3);
    scene.add(torch, torch.target);
    const dust = makeDust({ count: 300, area: [6, 5, 40], color: "#9fdcff", size: 0.04, center: V(0, 2.5, -20) });
    scene.add(dust);
    const walkEnd = 17.5;
    const front = (t) => -3 - Math.min(t, walkEnd) * 1.15;
    return {
      duration: 26,
      exposure: 1.15,
      bloom: 1.0,
      chapter: "SON KALE · YERALTI",
      shots: [
        { t: 0, dur: 7, pos: (t) => V(0.3, 1.7, front(t) - 4.5), look: (t) => V(0, 1.5, front(t) + 1), fov: 46, hand: 0.04 },
        { t: 7, dur: 5.5, pos: (t) => V(2.2, 3.6, front(t) + 5), look: (t) => V(0, 1.4, front(t) - 6), fov: 40, dip: true },
        { t: 12.5, dur: 6, pos: (t) => V(-0.6, 1.55, front(t) + 1.6), look: (t) => V(0.3, 1.6, front(t) - 10), fov: 50 },
        { t: 18.5, dur: 7.5, from: [0, 1.7, -L + 6], to: [0, 2.2, -L - 1], lookFrom: [0, 3, -L - 10], lookTo: [0, 5, -L - 18], fov: 44, shake: 0.02 },
      ],
      subs: [
        { t: 1.5, dur: 4.5, who: "YILDIZ", text: "Bu koridorlar haritada yok. Hiçbir haritada." },
        { t: 7.5, dur: 4.5, who: "KAYA", text: "Duvarlara bak. Bunu biz yapmadık, Komutan." },
        { t: 13, dur: 5, who: "YUVA", text: "Son Kale bu yapının üstüne kurulmuş. Çekirdeğe ulaşın, bağlantıyı kesin." },
        { t: 20, dur: 4.5, who: "DEMİR", text: "Kapı açılıyor. Herkes siper alsın!" },
      ],
      cues: [
        [0, (a) => {
          a.loopOn("hum", 0.12);
          a.pad(a.at(0), 18, [32, 39, 44, 47], a.music, { gain: 0.045, cutoff: 500, a: 5, type: "triangle" });
          a.steps(a.at(0.2), walkEnd, a.fx, { rate: 2.1, gain: 0.07, metal: true });
        }],
        [7, (a) => a.pulse(a.now, 11, a.music, { bpm: 96, root: 32, gain: 0.03, drums: false })],
        [12.5, (a) => a.pad(a.now, 12, [44, 47, 50], a.music, { gain: 0.03, cutoff: 1200, a: 3 })],
        [17, (a) => a.riser(a.now, 2.5, a.fx, 0.18)],
        [19.6, (a) => a.door(a.now, a.fx, 0.6)],
        [21, (a) => a.braam(a.now, a.music, { root: 32, dur: 5, gain: 0.32 })],
      ],
      update(t, dt) {
        dust.userData.update(dt, V(0.05, 0.05, 0.2));
        men.forEach((m, i) => {
          m.update(dt);
          if (t > walkEnd) m.play("Idle", 0.5);
          m.root.position.z = z0[i] - Math.min(t, walkEnd) * 1.15;
        });
        const lead = men[0]?.root.position || V(0, 0, front(t));
        torch.position.copy(lead).add(V(0, 2.5, -1.6));
        torch.target.position.copy(lead).add(V(0, 1.2, -12));
        const open = smooth(19.6, 21.5, t);
        cor.userData.door.userData.open(open);
        core.rotation.y = t * 0.4;
        core.rotation.x = t * 0.23;
        shells[0].rotation.set(-t * 0.3, t * 0.2, 0);
        shells[1].rotation.set(t * 0.15, -t * 0.25, t * 0.1);
        coreM.emissiveIntensity = 0.8 + Math.sin(t * 4) * 0.35;
        cl.intensity = 40 + open * 260;
      },
    };
  },
};

// ════════════════════════════════════════════════════════════════
// 5 · YÖRÜNGEDEKİ GÖLGE — Son Kale sonrası: ana gemi ortaya çıkar
// ════════════════════════════════════════════════════════════════
const orbit = {
  id: "orbit",
  title: "Yörüngedeki Gölge",
  when: "Son Kale'den sonra",
  async build(k) {
    const { scene } = k;
    scene.background = new THREE.Color("#000");
    const space = makeSpace();
    scene.add(space);
    const mother = makeMothership();
    mother.position.set(0, 25, -150);
    mother.rotation.y = 0.3;
    scene.add(mother);
    const flashes = [];
    for (let i = 0; i < 3; i++) {
      const e = makeExplosion();
      e.position.set(-60 + i * 50, -40 + i * 6, -170);
      e.scale.setScalar(2);
      scene.add(e);
      flashes.push(e);
    }
    return {
      duration: 22,
      exposure: 1.0,
      bloom: 0.7,
      chapter: "YÖRÜNGE · 420 KM",
      shots: [
        { t: 0, dur: 8, from: [40, 40, 120], to: [20, 30, 80], lookFrom: [0, -60, -120], lookTo: [0, -40, -120], fov: 40 },
        { t: 8, dur: 7, from: [-95, 45, -60], to: [-80, 40, -78], look: () => mother.position.clone(), fov: 36, dip: true },
        { t: 15, dur: 7, from: [80, 120, -40], to: [66, 112, -56], lookFrom: [0, 20, -150], lookTo: [0, 18, -156], fov: 36 },
      ],
      subs: [
        { t: 1.5, dur: 5, who: "YUVA", text: "Kapatma kodları çalıştı. Robotlar sustu. Ama kodlar başka bir şey daha gösterdi." },
        { t: 8.5, dur: 5, who: "YUVA", text: "Yörüngede bir ana gemi. Bütün ordu ondan emir alıyor." },
        { t: 15.5, dur: 5, who: "YUVA", text: "Kıyıyı, üssü, limanı geri alın Komutan. Sonra sizi oraya götüreceğiz." },
      ],
      cards: [{ t: 18.5, dur: 3.5, kicker: "SAVAŞ SÜRÜYOR", title: "GÖKYÜZÜ BİR CEPHE", sub: "" }],
      cues: [
        [0, (a) => {
          a.pad(a.at(0), 24, [36, 43, 48, 51, 55], a.music, { gain: 0.045, cutoff: 1100, a: 5 });
          a.osc("sine", 880, a.at(2), 6, a.music, { gain: 0.012, a: 2 });
        }],
        [8, (a) => {
          a.braam(a.now, a.music, { root: 29, dur: 6, gain: 0.3 });
          a.loopOn("hum", 0.06);
        }],
        [10, (a) => [0, 1, 2].forEach((i) => a.boom(a.now + i * 1.3, a.fx, 0.25))],
        [15, (a) => a.pulse(a.now, 7, a.music, { bpm: 110, root: 29, gain: 0.04 })],
        [18.5, (a) => a.hit(a.now, a.music, 0.7)],
      ],
      update(t, dt) {
        space.userData.planet.rotation.y = t * 0.01;
        mother.position.x = Math.sin(t * 0.05) * 3;
        mother.rotation.y = 0.3 + t * 0.01;
        flashes.forEach((f, i) => {
          if (Math.abs(t - (10 + i * 1.3)) < 0.02) f.userData.fire();
          f.userData.update(dt);
        });
      },
    };
  },
};

// ════════════════════════════════════════════════════════════════
// 6 · GECE UÇUŞU — Demiryolu sonrası: son çıkarmaya giden helikopter
// ════════════════════════════════════════════════════════════════
const nightFlight = {
  id: "nightflight",
  title: "Gece Uçuşu",
  when: "14. görevden sonra",
  async build(k) {
    const { scene } = k;
    const moon = V(-0.5, 0.25, -1);
    scene.add(makeSky({ zenith: "#03060c", horizon: "#1a2436", ground: "#05070a", sunDir: moon, sunColor: "#b8c8ff", sunSize: 0.9996, stars: 1 }));
    scene.fog = new THREE.Fog("#0f1622", 40, 380);
    scene.add(makeDesert({ seed: 4, color: "#2c3038", dark: "#16181c" }));
    scene.add(new THREE.HemisphereLight("#3a4a6a", "#050505", 0.6));
    sunLight(k, moon, "#9fb8ff", 1.0, 60);
    const glowSpriteTex = glowSprite("#ff8a30");
    const helis = [await loadHeli(), await loadHeli()];
    helis.forEach((h) => scene.add(h.root));
    const pos = (t, i) => V(-6 + i * 14, 22 + i * 3 + Math.sin(t * 0.8 + i) * 0.5, 120 - t * 14 - i * 10);
    const fires = [];
    for (let i = 0; i < 4; i++) {
      const e = makeExplosion();
      e.position.set(-40 + i * 30, 2, -120 - i * 25);
      scene.add(e);
      fires.push(e);
    }
    // ufukta sürekli yanan yangınlar
    const burns = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      g.position.set(-70 + i * 35, heightAt(-70 + i * 35, -200 - (i % 3) * 30, 4), -200 - (i % 3) * 30);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSpriteTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      glow.scale.set(26, 18, 1);
      glow.position.y = 4;
      const sm = makeSmoke(14, "#3a3430");
      sm.scale.setScalar(2);
      const li = new THREE.PointLight("#ff7a2a", 120, 60, 1.6);
      li.position.y = 6;
      g.add(glow, sm, li);
      scene.add(g);
      burns.push({ g, glow, sm, li, ph: i * 1.7 });
    }
    return {
      duration: 18,
      exposure: 1.1,
      env: 0.12,
      bloom: 0.9,
      chapter: "KIYIYA 40 KM · 03:55",
      shots: [
        { t: 0, dur: 6, pos: (t) => pos(t, 0).add(V(-14, 3, 10)), look: (t) => pos(t, 0), fov: 44, hand: 0.08 },
        { t: 6, dur: 6, pos: (t) => pos(t, 0).add(V(2.5, 2.6, -0.5)), look: (t) => pos(t, 0).add(V(0, -6, -60)), fov: 52, hand: 0.1, dip: true },
        { t: 12, dur: 6, pos: (t) => pos(t, 1).add(V(10, -3, -24)), look: (t) => pos(t, 0).add(V(0, 0, 4)), fov: 40, hand: 0.06 },
      ],
      subs: [
        { t: 1.2, dur: 4.5, who: "PİLOT", text: "Kıyıya kırk kilometre. Işıklar sönük, telsiz sessiz." },
        { t: 6.8, dur: 4.5, who: "DEMİR", text: "Ufukta yangınlar var. Gece Çıkarması'na hazırlanın." },
        { t: 12.3, dur: 5, who: "YUVA", text: "Bu son çıkarma Alfa Timi. Kıyıyı alın, gerisini biz hallederiz." },
      ],
      cues: [
        [0, (a) => {
          a.loopOn("rotor", 0.3);
          a.pad(a.at(0), 19, [34, 41, 46, 49], a.music, { gain: 0.045, cutoff: 800, a: 3 });
        }],
        [6, (a) => fires.forEach((f, i) => setTimeout(() => f.userData.fire(), i * 900))],
        [6.2, (a) => [0, 1, 2, 3].forEach((i) => a.boom(a.now + i * 0.9 + 0.3, a.fx, 0.2))],
        [12, (a) => a.pulse(a.now, 6, a.music, { bpm: 120, root: 34, gain: 0.045 })],
        [16.5, (a) => a.hit(a.now, a.music, 0.6)],
      ],
      update(t, dt) {
        helis.forEach((h, i) => {
          h.spin(t + i);
          h.root.position.copy(pos(t, i));
          h.root.rotation.set(-0.12, Math.PI, Math.sin(t * 0.5 + i) * 0.05);
        });
        fires.forEach((f) => f.userData.update(dt * 0.6));
        burns.forEach((b) => {
          b.sm.userData.update(dt);
          const fl = 0.8 + Math.sin(t * 9 + b.ph) * 0.12 + Math.sin(t * 23 + b.ph) * 0.08;
          b.li.intensity = 120 * fl;
          b.glow.material.opacity = fl;
        });
      },
    };
  },
};

// ════════════════════════════════════════════════════════════════
// 7 · FİNAL — Sığınak üssü, Anka gemisi, yıldızlara kalkış
// ════════════════════════════════════════════════════════════════
const finale = {
  id: "finale",
  title: "Anka Kalkıyor",
  when: "Son görevden sonra (final)",
  async build(k) {
    const { scene } = k;
    scene.background = new THREE.Color("#04070b");
    // — Bölüm A: koridor ve kapı (z > 0 alanı, hangarın önünde)
    const cor = makeCorridor({ segments: 5, glow: "#ffb050", tint: "#2c2a28" });
    cor.position.set(0, 0, 20);
    scene.add(cor);
    // — Hangar ve gemi
    const hangar = makeHangar({ w: 72, h: 30, d: 140, glow: "#4fd7ff" });
    scene.add(hangar);
    // hangarın dışında: gün batımı çölü (bölme kapısı açılınca görünür)
    const outside = new THREE.Group();
    const sunDir = V(0.1, 0.08, -1);
    const sky = makeSky({ zenith: "#2c3e66", horizon: "#ff9a58", ground: "#4a3424", sunDir, sunColor: "#ffc080", stars: 0.2 });
    outside.add(sky);
    const ds = makeDesert({ seed: 5, size: 900 });
    ds.position.set(0, -1, -460);
    outside.add(ds);
    scene.add(outside);
    const space = makeSpace();
    space.visible = false;
    scene.add(space);
    const ship = makeShip();
    ship.position.set(0, 3.6, -70);
    ship.rotation.y = Math.PI; // burun +z (kameraya); rampa arkada → hangar kapısına bakar
    ship.rotation.y = 0; // burun -z: bölme kapısına doğru kalkacak
    scene.add(ship);
    // rampa gemi arkasında (z = -70 + ~13)
    const rampBase = V(0, 0, -70 + 13.6);
    // nöbetçiler: iki sıra, gemiye giden yolun iki yanında
    const guards = squad(k, 8, (r, i) => {
      const side = i % 2 ? 1 : -1;
      r.position.set(side * 4.2, 0, -8 - Math.floor(i / 2) * 9);
      r.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    });
    // Alfa Timi: koridordan gelir, gemiye yürür, rampadan çıkar
    const team = squad(k, 4, (r, i) => r.position.set((i % 2 ? 0.9 : -0.9), 0, 12 - Math.floor(i / 2) * 1.8), { clip: "Walk" });
    const tz0 = team.map((m) => m.root.position.z);
    const flares = makeDust({ count: 400, area: [60, 26, 130], color: "#bfe6ff", size: 0.07, center: V(0, 13, -65) });
    scene.add(flares);
    const exhaust = makeSmoke(30, "#9aa6b4");
    exhaust.position.copy(ship.position).add(V(0, -3, 14));
    exhaust.visible = false;
    scene.add(exhaust);
    // yürüyüş yolu: z=36 → 0 (koridor+kapı) → rampaya (z≈-56) → rampa üstü (yükselerek) → içeri
    // A çekimi koridorda (0–6 sn), kesmeden sonra manga hangarın ortasından devam eder
    const pathZ = (t, i) => (t < 6 ? tz0[i] - t * 2 : tz0[i] - 26 - (t - 6) * 2.6);
    let engine = null;
    const doorOpenAt = 2.5;
    const fog = new THREE.FogExp2("#0b1118", 0.008);
    scene.fog = fog;
    return {
      duration: 46,
      exposure: 1.05,
      env: 0.35,
      bloom: 0.75,
      chapter: "SIĞINAK ÜSSÜ · ANKA-1",
      fadeIn: 1.5,
      shots: [
        // A: koridorun sonunda kapı açılır, manga ışığa doğru yürür (arkadan)
        { t: 0, dur: 6, pos: (t) => V(0.4, 1.7, 15.5 - t * 1.9), look: (t) => V(0, 2, -20), fov: 48 },
        // B: hangar geniş açı — gemi ve nöbetçiler
        { t: 6, dur: 8, from: [-22, 9, -30], to: [-15, 6, -38], lookFrom: [0, 3.5, -62], lookTo: [0, 3.5, -68], fov: 44, dip: true },
        // C: nöbetçi sırası arasında yürüyen manga (yandan, alçak)
        { t: 14, dur: 6, pos: (t) => V(6.5, 1.1, (team[0]?.root.position.z ?? -20) + 2), look: (t) => (team[1]?.root.position.clone() ?? V()).add(V(0, 1.4, -1)), fov: 40 },
        // D: rampa — manga gemiye biner
        { t: 20, dur: 6.5, from: [7.5, 1.5, -44], to: [6, 1.7, -46], lookFrom: [0, 2.2, -57], lookTo: [0, 2.6, -60], fov: 40 },
        // E: rampa kapanır, motorlar ateşlenir, iniş takımları içeri
        { t: 26.5, dur: 6, from: [-22, 4, -40], to: [-24, 6, -36], look: () => ship.position.clone(), fov: 40, shake: 0.04, shakeK: (k) => smooth(0.3, 0.8, k), dip: true },
        // F: kalkış — gemi bölme kapısından çıkar (kamera arkadan takip)
        { t: 32.5, dur: 6, pos: (t) => ship.position.clone().add(V(4, 5, 30 - (t - 32.5) * 2)), look: (t) => ship.position.clone().add(V(0, 0, -20)), fov: 52, shake: 0.06 },
        // G: uzay — gezegenin üstünde, yıldızlara
        { t: 38.5, dur: 7.5, pos: (t) => ship.position.clone().add(V(-34 + (t - 38.5) * 2.2, 9, 48)), look: (t) => ship.position.clone().add(V(0, 0, -8)), fov: 36, dip: true },
      ],
      subs: [
        { t: 1.2, dur: 4.5, who: "YUVA", text: "Alfa Timi, sığınak üssüne hoş geldiniz. Kapılar sizin için açık." },
        { t: 7, dur: 5, who: "YUVA", text: "Anka hazır. Yörüngedeki ana gemiye ulaşabilecek tek gemi o." },
        { t: 14.5, dur: 4.5, who: "DEMİR", text: "Herkes gemiye! Komutan, önce sen." },
        { t: 22.5, dur: 4.5, who: "PİLOT", text: "Manga içeride. Rampa kapanıyor, motorlar tam güç." },
        { t: 27, dur: 4.5, who: "YUVA", text: "Bölme kapıları açık. Yolunuz açık olsun, Anka." },
        { t: 39.5, dur: 5, who: "DEMİR", text: "Gökyüzü artık bizim. Sıradaki durak: yıldızlar." },
      ],
      cards: [
        { t: 6.6, dur: 3.2, kicker: "KORUNAN ÜS", title: "SIĞINAK", sub: "Anka-1 · yörünge aracı" },
        { t: 41.5, dur: 4.5, kicker: "DEMİR ŞAFAK", title: "SON", sub: "Alfa Timi'nin hikâyesi gökyüzünde sürüyor", style: "big" },
      ],
      cues: [
        [0, (a) => {
          a.loopOn("hum", 0.08);
          a.pad(a.at(0), 14, [38, 45, 50, 54], a.music, { gain: 0.05, cutoff: 900, a: 3 });
          a.steps(a.at(0.5), 19, a.fx, { rate: 2.2, gain: 0.07, metal: true });
        }],
        [doorOpenAt, (a) => a.door(a.now, a.fx, 0.55)],
        [6, (a) => {
          a.braam(a.now + 0.1, a.music, { root: 38, dur: 5, gain: 0.22 });
          a.pad(a.now + 0.2, 14, [38, 50, 54, 57], a.music, { gain: 0.05, cutoff: 1400, a: 2 });
        }],
        [14, (a) => a.pulse(a.now, 12, a.music, { bpm: 104, root: 38, gain: 0.04 })],
        [25, (a) => a.door(a.now, a.fx, 0.5)],
        [26.5, (a) => {
          engine = a.loopOn("engine", 0.0001);
          engine.set(0.45, 4);
          a.riser(a.now + 1, 4.5, a.fx, 0.2);
        }],
        [32.5, (a) => {
          a.hit(a.now, a.music, 0.9);
          a.braam(a.now, a.music, { root: 38, dur: 6, gain: 0.3 });
          a.whoosh(a.now + 0.5, a.fx, 0.5, 3);
          engine?.set(0.7, 1.5);
        }],
        [38.5, (a) => {
          engine?.set(0.08, 3);
          // zafer akoru: Re majör'e açılır
          a.pad(a.now, 9, [38, 50, 54, 57, 62], a.music, { gain: 0.07, cutoff: 2200, a: 1.5 });
          a.osc("sine", 587.3, a.now + 1, 6, a.music, { gain: 0.03, a: 0.5 });
          a.osc("sine", 880, a.now + 2.5, 5, a.music, { gain: 0.02, a: 0.5 });
        }],
        [41.5, (a) => a.hit(a.now, a.music, 0.6)],
      ],
      update(t, dt) {
        flares.userData.update(dt, V(0.1, 0.12, 0.05));
        // koridor kapısı
        cor.userData.door.userData.open(smooth(doorOpenAt, doorOpenAt + 2, t));
        guards.forEach((g) => g.update(dt));
        // manga yolu
        team.forEach((m, i) => {
          m.update(dt);
          let z = pathZ(t, i);
          let y = 0;
          const rz = rampBase.z;
          if (z < rz) {
            // rampa: 6 m'de ~2.4 m yükseliş, sonra içeri
            const u = Math.min(1, (rz - z) / 6.2);
            y = u * 2.0;
          }
          const inside = z < rz - 7.5;
          m.root.visible = !inside;
          m.root.position.set(m.root.position.x, y, Math.max(z, rz - 8));
        });
        // gemi: rampa açık → kapanır → motor → takımlar → kalkış
        ship.userData.setRamp(1 - smooth(25, 27, t));
        const eng = smooth(26.8, 31, t) * 0.6 + smooth(32.3, 33, t) * 0.4;
        ship.userData.setEngines(eng, t);
        ship.userData.setGear(1 - smooth(29.5, 31.5, t));
        // kalkış hareketi
        const lift = smooth(29.5, 32.5, t);
        const go = Math.max(0, t - 32.3);
        ship.position.set(0, 3.6 + lift * 6 + go * go * 0.4, -70 - go * go * 3.2);
        ship.rotation.x = smooth(32.5, 36, t) * 0.22;
        exhaust.visible = t > 27 && t < 34;
        exhaust.position.copy(ship.position).add(V(0, -3, 14));
        exhaust.userData.update(dt);
        hangar.userData.openBay(smooth(27, 32, t));
        // uzay geçişi
        const inSpace = t >= 38.5;
        space.visible = inSpace;
        hangar.visible = outside.visible = cor.visible = !inSpace;
        guards.forEach((g) => (g.root.visible = !inSpace));
        flares.visible = !inSpace;
        if (inSpace) {
          if (scene.fog) scene.fog = null;
          const u = t - 38.5;
          ship.position.set(0 + u * 0.5, 40 + u * 1.2, -60 - u * 9);
          ship.rotation.set(-0.08, 0, Math.sin(u * 0.6) * 0.06);
          space.position.set(0, 40, -60 - u * 9 + 0);
          space.userData.planet.rotation.y = u * 0.01;
          ship.userData.setEngines(1, t);
        } else {
          if (scene.fog !== fog) scene.fog = fog;
          fog.density = t > 30 ? 0.004 : 0.008;
        }
      },
    };
  },
};

export const SCENES = [prolog, briefing, robots, descent, orbit, nightFlight, finale];
export const byId = Object.fromEntries(SCENES.map((s) => [s.id, s]));

// Hangi görevden önce / sonra hangi sahne
export const BEFORE = { 1: "prolog", 10: "descent" };
// Final ara sahnesi son görevden sonra (ikinci harekâtla 30. bölüm)
export const AFTER = { 3: "briefing", 6: "robots", 10: "orbit", 14: "nightflight", 30: "finale" };
