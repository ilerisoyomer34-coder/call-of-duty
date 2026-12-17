// Eğitim Merkezi (kullanıcı isteği "yeni poligon … eğitici, oyuna hazırlık"; doğu kanadı "her silahı özenle kullanmayı
// öğreten, mermilerden kaçtığımız yerler, tank, helikopter, zırhlı araç"): kurs kuralları (puan, süre, madalya, ödül,
// rekor), veri tutarlılığı ve haritanın Node'da kurulan çarpışma dünyası (doğuş, panolar, hedeflerin görüş hattı, tel
// altından yalnız yüzüstü geçiş, makineli şeridinde siper, tank kapıları, konvoy yolu, helikopter halkaları)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, MOVEMENT as M, TRAINING as T } from '../src/config.js';
import { TICK_DT } from '../shared/constants.js';
import { CollisionWorld } from '../shared/sim/collision.js';
import { createPlayerState, createInputCmd, stepPlayer, BTN } from '../shared/sim/movement.js';
import { buildRange } from '../src/level.js';
import WEAPON_META from '../src/data/weapons.json' with { type: 'json' };
import {
  COURSES, courseById, medalFor, recordResult, popupScore, houseTime, grenadeScore, steelScore, popupSequence,
  normalizeTraining, trainingSummary, formatValue, lowerIsBetter, TRAINING_DATA, setOf, platesTime, ringScore, ringOf,
  hardScore, fireTime, convoyScore, stanceFor,
} from '../src/trainingRules.js';

// Tohumlu rastgele (mulberry32): sıra testleri tekrarlanabilir
const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Harita (Node'da, yalnız çarpışma dünyası): kural testleri de yerleşimden sayar
const W = new CollisionWorld();
const D = buildRange(W);
const TR = D.training;
const solidAt = (x, y, z) => W.colliders.some((c) => x > c.min.x && x < c.max.x && y > c.min.y && y < c.max.y && z > c.min.z && z < c.max.z);
const P = (x, y, z) => ({ x, y, z });

// Enkazın kendi kutusuna çarpan ışın görür sayılır (ilk değen kutu enkazınki)
function seesWreck(eye, w) {
  const t = P(w.pos.x, w.half[1] * 0.7, w.pos.z);
  const d = P(t.x - eye.x, t.y - eye.y, t.z - eye.z);
  const L = Math.hypot(d.x, d.y, d.z);
  const h = W.raycast(eye, P(d.x / L, d.y / L, d.z / L), L);
  if (!h) return true;
  const p = h.point;
  return Math.abs(p.x - w.pos.x) <= w.half[0] + 0.05 && Math.abs(p.z - w.pos.z) <= w.half[2] + 0.05 && p.y <= w.half[1] + 0.05;
}

const IDS = [
  'basic', 'obstacle', 'house', 'reaction', 'grenade', 'sniper', 'pistol', 'shotgun', 'smg', 'rifle', 'minigun', 'positions',
  'knife', 'launcher', 'lmg', 'marksman', 'crawl', 'dodge', 'tank', 'convoy', 'heli', 'gunner',
];
const TYPES = ['popup', 'run', 'house', 'grenade', 'steel', 'plates', 'rings', 'melee', 'hard', 'fire', 'tank', 'convoy', 'heli'];

test('katalog: 22 kurs, eşikler sıralı, silahlar var, dersler yazılı, her türün hazır satırı', () => {
  assert.deepEqual(COURSES.map((c) => c.id), IDS);
  for (const c of COURSES) {
    assert.ok(TYPES.includes(c.type), `${c.id} türü ${c.type}`);
    const { bronze, silver, gold } = c.medals;
    if (lowerIsBetter(c)) assert.ok(gold < silver && silver < bronze, `${c.id} süre eşikleri`);
    else assert.ok(gold > silver && silver > bronze, `${c.id} puan eşikleri`);
    if (c.weapon) assert.ok(WEAPONS[c.weapon], `${c.id} silahı ${c.weapon}`);
    assert.ok(c.lessons.length >= 3 && c.desc.length > 20, `${c.id} dersleri`);
    if (lowerIsBetter(c)) assert.ok(c.timeLimit > bronze, `${c.id} süre sınırı bronzdan uzun`);
  }
  // Silah ustalığı: her silah sınıfına bir kurs (tabanca, pompalı, taramalı, taarruz, minigun, ağır taramalı, bazuka,
  // nişancı, bıçak) ve araç kursları
  const meta = WEAPON_META.weapons || WEAPON_META;
  const classes = new Set(COURSES.filter((c) => c.weapon).map((c) => meta[c.weapon].type));
  for (const t of ['pistol', 'shotgun', 'smg', 'ar', 'lmg', 'launcher', 'sniper', 'marksman', 'special', 'melee']) assert.ok(classes.has(t), `${t} sınıfına kurs`);
  // Süre kendiliğinden başlamayan kursların eğitmen satırı
  for (const t of ['run', 'house', 'melee', 'fire', 'tank', 'convoy']) assert.ok(TRAINING_DATA.lines.ready[t], `${t} hazır satırı`);
  for (const k of ['stand', 'crouch', 'prone']) assert.ok(TRAINING_DATA.lines.stance[k], `duruş ${k}`);
  for (const k of ['hit', 'runNow', 'convoyGo', 'fireBox', 'park', 'ringsDone', 'land', 'leftVehicle', 'boardFull', 'wrongStance']) assert.ok(TRAINING_DATA.lines[k], `satır ${k}`);
  assert.ok(TRAINING_DATA.welcome.some((l) => l.includes('{key}')), 'karşılama etkileşim tuşunu söyler');
  // Araç sahasının siluetlerini paylaşan kurslar
  assert.equal(setOf(courseById('gunner')), 'field');
  assert.equal(setOf(courseById('convoy')), 'field');
  assert.equal(setOf(courseById('pistol')), 'pistol');
});

test('altın ulaşılabilir: kusursuz oyun her kursta altını geçer', () => {
  for (const c of COURSES.filter((x) => x.type === 'popup')) {
    const enemies = Math.round(c.count * (1 - c.civilian));
    const strikes = enemies * (c.needHits || 1);
    const best = popupScore(c, { hits: enemies, heads: c.points.head ? enemies : 0, shots: strikes, strikes, prone: c.points.prone ? enemies : 0 });
    assert.ok(best >= c.medals.gold, `${c.id}: kusursuz ${best} ≥ ${c.medals.gold}`);
  }
  const g = courseById('grenade');
  assert.ok(grenadeScore(g, { bunkers: 3, used: 3, total: 3 }) >= g.medals.gold);
  const s = courseById('sniper');
  const hits = [100, 150, 200, 250, 285].map((dist) => ({ dist, first: true }));
  assert.ok(steelScore(s, hits) >= s.medals.gold, `nişancı kusursuz ${steelScore(s, hits)}`);
  const m = courseById('marksman');
  assert.ok(steelScore(m, TR.marksman.steel.map((x) => ({ dist: x.dist, first: true }))) >= m.medals.gold, 'atıcı tüfeği kusursuz');
  const r = courseById('rifle');
  const rings = TR.rifle.boards.flatMap((b) => Array(r.perBoard).fill({ ring: 10, mult: b.mult })).slice(0, r.shots);
  assert.ok(ringScore(r, rings) >= r.medals.gold, `halka levha kusursuz ${ringScore(r, rings)}`);
  const l = courseById('launcher');
  const wrecks = TR.launcher.wrecks.map((w) => ({ dist: w.dist }));
  assert.ok(hardScore(l, { hits: wrecks, spare: l.rockets - wrecks.length, total: wrecks.length }) >= l.medals.gold, 'bazuka kusursuz');
  const cv = courseById('convoy');
  const n = TR.field.slots.length;
  assert.ok(convoyScore(cv, { hits: n, heads: n, wrecks: TR.field.wrecks.length }) >= cv.medals.gold, 'konvoy kusursuz');
  const sh = courseById('shotgun');
  assert.ok(platesTime(sh, { time: sh.medals.gold - 1, shots: TR.shotgun.plates.length, targets: TR.shotgun.plates.length }) < sh.medals.gold);
});

test('yeni kurs kuralları: çelik düşürme, halka, zırhlı hedef, canlı ateş, konvoy, duruş sırası', () => {
  const sh = courseById('shotgun');
  // 8 plaka, 11 fişek: 3 fazla × 0,5 sn
  assert.equal(platesTime(sh, { time: 12.345, shots: 11, targets: 8 }), 13.85);
  assert.equal(platesTime(sh, { time: 12, shots: 6, targets: 8 }), 12, 'az fişek ceza değil');
  // Halka: 0,78 m kâğıt, 10 halka (her biri 3,9 cm)
  assert.equal(ringOf(0, 0.78), 10);
  assert.equal(ringOf(0.038, 0.78), 10);
  assert.equal(ringOf(0.04, 0.78), 9);
  assert.equal(ringOf(0.385, 0.78), 1);
  assert.equal(ringOf(0.39, 0.78), 0, 'kâğıdın dışı');
  const r = courseById('rifle');
  assert.equal(ringScore(r, [{ ring: 10, mult: 1 }, { ring: 7, mult: 1.5 }, { ring: 0, mult: 2 }]), 100 + 105);
  const l = courseById('launcher');
  assert.equal(hardScore(l, { hits: [{ dist: 50 }, { dist: 75 }], spare: 2, total: 3 }), 300 + 100 + 300 + 150, 'eksikte artık roket sayılmaz');
  assert.equal(hardScore(l, { hits: [{ dist: 50 }, { dist: 75 }, { dist: 100 }], spare: 1, total: 3 }), 900 + 450 + 100);
  const cr = courseById('crawl');
  assert.equal(fireTime(cr, { time: 50.111, hits: 2 }), 66.11);
  const cv = courseById('convoy');
  assert.equal(convoyScore(cv, { hits: 5, heads: 2, wrecks: 1 }), 500 + 100 + 250);
  // Atış pozisyonları: üçte bir ayakta, sonra çömelik, sonra yüzüstü; değişimde ara uzar
  const ps = courseById('positions');
  assert.equal(stanceFor(ps, 0), 'stand');
  assert.equal(stanceFor(ps, 5), 'crouch');
  assert.equal(stanceFor(ps, 14), 'prone');
  assert.equal(stanceFor(courseById('basic'), 3), null);
  const seq = popupSequence(ps, TR.positions.slots.length, seeded(5), 3);
  assert.equal(seq.length, ps.count);
  assert.deepEqual([...new Set(seq.map((e) => e.stance))], ['stand', 'crouch', 'prone']);
  const step = ps.upTime + ps.gap;
  const iC = seq.findIndex((e) => e.stance === 'crouch');
  assert.ok(Math.abs(seq[iC].t - seq[iC - 1].t - (step + 3)) < 1e-6, 'duruş değişiminde ek ara');
  // Kapı makinelisi: ilk hedef helikopter kalkınca (lead)
  const gn = courseById('gunner');
  assert.equal(popupSequence(gn, TR.field.slots.length, seeded(9))[0].t, gn.lead);
});

test('puanlar: kalkan hedef, baskın evi cezası, bomba artığı yalnız hepsi susunca, çelikte mesafe ve ilk atış', () => {
  const b = courseById('basic');
  // 10 isabet, 3 kafa, 1 sivil, 12 atış: 1000 + 150 − 200 + 400 × 10/12
  assert.equal(popupScore(b, { hits: 10, heads: 3, civilians: 1, shots: 12 }), 1283);
  assert.equal(popupScore(b, { hits: 0, shots: 0 }), 0);
  const h = courseById('house');
  assert.equal(houseTime(h, { time: 40.123, civilians: 1, missed: 2 }), 60.12);
  const g = courseById('grenade');
  assert.equal(grenadeScore(g, { bunkers: 2, used: 2, total: 3 }), 600, 'eksikte artık bomba sayılmaz');
  assert.equal(grenadeScore(g, { bunkers: 3, used: 4, total: 3 }), 900);
  const s = courseById('sniper');
  assert.equal(steelScore(s, [{ dist: 100, first: true }, { dist: 285, first: false }]), 100 + 100 + 50 + 100 + 285);
});

test('madalya, rekor ve yalnız yeni kademenin kredisi', () => {
  const run = courseById('obstacle'); // süreli: küçük iyi
  assert.equal(medalFor(run, 79), 'gold');
  assert.equal(medalFor(run, 100), 'silver');
  assert.equal(medalFor(run, 131), null);
  let r = recordResult(null, run, 120);
  assert.deepEqual(r.entry, { best: 120, medal: 'bronze', runs: 1 });
  assert.equal(r.reward, TRAINING_DATA.rewards.bronze);
  assert.ok(r.record);
  r = recordResult(r.entry, run, 125); // daha kötü: rekor yok, madalya düşmez, kredi yok
  assert.deepEqual(r.entry, { best: 120, medal: 'bronze', runs: 2 });
  assert.equal(r.reward, 0);
  assert.ok(!r.record);
  r = recordResult(r.entry, run, 70); // bronzdan altına: fark kadar
  assert.equal(r.reward, TRAINING_DATA.rewards.gold - TRAINING_DATA.rewards.bronze);
  assert.equal(r.entry.medal, 'gold');
  r = recordResult(r.entry, run, 60); // altın tekrar: kredi yok, rekor var
  assert.equal(r.reward, 0);
  assert.ok(r.record);
  const basic = courseById('basic'); // puanlı: büyük iyi
  assert.equal(medalFor(basic, 1900), 'gold');
  assert.equal(medalFor(basic, 999), null);
  assert.equal(formatValue(run, 38.44), '38,4 sn');
  assert.equal(formatValue(basic, 1520), (1520).toLocaleString('tr-TR'));
});

test('kayıt: bozuk alanlar ayıklanır, bilinmeyen kurs korunur, özet sayar', () => {
  const n = normalizeTraining({ basic: { best: 1200, medal: 'silver', runs: 3 }, house: { best: 'x', medal: 'platin', runs: -1 }, future: { best: 5, medal: 'gold', runs: 1 }, bad: 7 });
  assert.deepEqual(n.basic, { best: 1200, medal: 'silver', runs: 3 });
  assert.deepEqual(n.house, { best: null, medal: null, runs: 0 });
  assert.ok(n.future && !n.bad);
  assert.deepEqual(normalizeTraining([1, 2]), {});
  const s = trainingSummary(n);
  assert.equal(s.silver, 1);
  assert.equal(s.done, 1, 'bilinmeyen kurs sayılmaz');
  assert.equal(s.total, COURSES.length);
});

test('kalkan hedef sırası: sayı tam, tek tek gelende aynı yuva art arda kalkmaz, en az bir düşman, tohumla aynı', () => {
  const b = courseById('basic');
  const a = popupSequence(b, 9, seeded(7));
  assert.equal(a.length, b.count);
  for (let i = 1; i < a.length; i++) assert.notEqual(a[i].slot, a[i - 1].slot, `adım ${i}`);
  assert.ok(a.every((e) => !e.civilian), 'temel atışta sivil yok');
  assert.deepEqual(popupSequence(b, 9, seeded(7)), a);
  const r = courseById('reaction');
  const seq = popupSequence(r, 9, seeded(11));
  assert.equal(seq.length, r.count);
  assert.ok(seq.some((e) => e.civilian) && seq.some((e) => !e.civilian), 'tepki atışında sivil de düşman da var');
  // Aynı anda kalkanlar farklı yuvada
  const byT = new Map();
  for (const e of seq) byT.set(e.t, [...(byT.get(e.t) || []), e.slot]);
  for (const slots of byT.values()) assert.equal(new Set(slots).size, slots.length);
  // Hepsi sivil çıkarsa ilki düşman olur
  const all = popupSequence({ ...r, civilian: 1 }, 9, seeded(3));
  assert.ok(!all[0].civilian);
});


test('harita: kurslar, eski serbest atış hattı (10 manken) ve doğuş yerinde', () => {
  assert.equal(D.dummies.length, 10, 'serbest atış mankenleri');
  assert.equal(TR.basic.slots.length, 9);
  assert.equal(TR.reaction.slots.length, 9);
  assert.equal(TR.house.targets.length, 12);
  assert.equal(TR.house.targets.filter((t) => t.civilian).length, 4);
  assert.equal(TR.grenade.bunkers.length, 3);
  assert.deepEqual(TR.sniper.steel.map((s) => s.dist), [100, 150, 200, 250, 285]);
  assert.deepEqual(Object.keys(TR.stations).sort(), COURSES.map((c) => c.id).sort());
  const sp = D.playerStart.pos;
  assert.ok(!solidAt(sp.x, 1, sp.z), 'doğuş boş');
  // Pano önü boş: oyuncu panonun önünde durabilir (pano -Z'ye bakar → önü yaw yönünde)
  for (const [id, st] of Object.entries(TR.stations)) {
    const fx = -Math.sin(st.yaw) * 1.4;
    const fz = -Math.cos(st.yaw) * 1.4;
    assert.ok(!solidAt(st.pos.x + fx, st.pos.y + 1, st.pos.z + fz), `${id} panosunun önü boş`);
    // Panonun önünde başlatan oyuncu kursun alanında: geri sayımda "alandan çıktın" ile iptal olmasın
    const A = TR[id].area;
    const x = st.pos.x + fx;
    const z = st.pos.z + fz;
    assert.ok(x > A.minx && x < A.maxx && z > A.minz && z < A.maxz && (A.minY == null || st.pos.y >= A.minY), `${id} panosunun önü kurs alanında`);
  }
});

test('harita: kalkan hedeflerin göğsü atıcıdan görünür, çelik hedefler kuleden görünür', () => {
  const chestY = T.popHinge + 1.365 * T.popScale * 0.6;
  for (const [id, from] of [['basic', P(-66, M.eyeStand, 61.3)], ['reaction', P(121, M.eyeStand, 67)]]) {
    for (const s of TR[id].slots) assert.ok(W.lineOfSight(from, P(s.pos.x, chestY, s.pos.z)), `${id} yuvası ${s.dist ?? ''} m`);
  }
  const tw = TR.sniper.tower;
  const eye = P(tw.x + 1.5, TR.sniper.top + M.eyeStand, tw.z);
  for (const s of TR.sniper.steel) assert.ok(W.lineOfSight(eye, P(s.pos.x, 2.0, s.pos.z)), `çelik ${s.dist} m`);
  // Yüzüstü atıcı da görür (kule kenarı açık)
  const prone = P(tw.x + 2.0, TR.sniper.top + M.eyeProne, tw.z);
  for (const s of TR.sniper.steel) assert.ok(W.lineOfSight(prone, P(s.pos.x, 2.0, s.pos.z)), `yüzüstü çelik ${s.dist} m`);
  // Baskın evinin hedefleri evin içinde
  for (const t of TR.house.targets) assert.ok(t.pos.x > 52 && t.pos.x < 78 && t.pos.z > 32 && t.pos.z < 54);
});

// Tel örgünün altı (y 0,72–1,22): ayakta ve çömelerek geçilmez, yüzüstü sürünerek geçilir
function crawlTo(stance) {
  const s = createPlayerState(M, P(-112, 0, 37));
  const cmd = createInputCmd();
  cmd.moveY = 1; // yaw 0: ileri = -Z (parkur A kolu güneye iner)
  if (stance === 'crouch') cmd.buttons = BTN.CROUCH;
  if (stance === 'prone') cmd.prone = true;
  for (let i = 0; i < Math.ceil(16 / TICK_DT); i++) {
    stepPlayer(s, cmd, W, TICK_DT);
    if (s.pos.z < 25) break;
  }
  return s.pos.z;
}

test('engel parkuru: dikenli telin altından yalnız yüzüstü geçilir; kapılar sırayla parkurun içinde', () => {
  assert.ok(crawlTo('stand') > 33.5, 'ayakta takılır');
  assert.ok(crawlTo('crouch') > 33.5, 'çömelerek takılır');
  assert.ok(crawlTo('prone') < 26, 'yüzüstü geçer');
  const O = TR.obstacle;
  const A = O.area;
  for (const g of O.gates) {
    assert.ok(g.minx >= A.minx && g.maxx <= A.maxx && g.minz >= A.minz && g.maxz <= A.maxz, `${g.label} alanın içinde`);
    if (g.hint) assert.ok(O.hints[g.hint], `${g.label} ipucu noktası`);
  }
  assert.ok(O.start.line <= A.maxz && O.finish.line <= A.maxz);
});

test('silah yuvaları: hedefler atıcıdan görünür (ağır taramalıda yüzüstü de), yuvalar kendi alanında', () => {
  const chestY = T.popHinge + 1.365 * T.popScale * 0.6;
  // Tezgâhlı yuvada atıcı tezgâha yaslanır (tezgâhın yan panoları geniş açıyı yalnız geriden kapatır)
  const eyeAt = (sh, h) => P(sh.x, h, Math.min(sh.z, TR.pistol.area.minz + 0.4));
  for (const id of ['pistol', 'smg', 'minigun', 'positions', 'lmg']) {
    const B = TR[id];
    const A = B.area;
    assert.ok(B.slots.length >= 6, `${id} yuvaları`);
    for (const s of B.slots) {
      assert.ok(W.lineOfSight(eyeAt(B.shooter, M.eyeStand), P(s.pos.x, chestY, s.pos.z)), `${id} ayakta → ${s.dist ?? ''} m`);
      // Kayan hedef (taramalı) rayın iki ucunda da görünür
      if (s.slide) {
        for (const k of [-1, 1]) {
          const o = s.slide.amp * k;
          const p = P(s.pos.x + Math.cos(s.yaw) * o, chestY, s.pos.z - Math.sin(s.yaw) * o);
          assert.ok(W.lineOfSight(eyeAt(B.shooter, M.eyeStand), p), `${id} kayan hedef ucu`);
        }
      }
    }
    assert.ok(B.shooter.x > A.minx && B.shooter.x < A.maxx && B.shooter.z > A.minz && B.shooter.z < A.maxz, `${id} atış yeri alanda`);
  }
  for (const id of ['lmg', 'positions']) for (const s of TR[id].slots) assert.ok(W.lineOfSight(eyeAt(TR[id].shooter, M.eyeProne), P(s.pos.x, chestY, s.pos.z)), `${id} yüzüstü → ${s.dist} m`);
  for (const p of TR.shotgun.plates) assert.ok(W.lineOfSight(eyeAt(TR.shotgun.shooter, M.eyeStand), P(p.pos.x, 0.9, p.pos.z)), 'çelik plaka');
  for (const b of TR.rifle.boards) assert.ok(W.lineOfSight(eyeAt(TR.rifle.shooter, M.eyeStand), P(b.pos.x, T.ringBoard.y, b.pos.z + 0.3)), `halka levha ${b.dist} m`);
  for (const w of TR.launcher.wrecks) assert.ok(seesWreck(eyeAt(TR.launcher.shooter, M.eyeStand), w), `zırhlı hedef ${w.dist} m`);
  for (const s of TR.marksman.steel) assert.ok(W.lineOfSight(eyeAt(TR.marksman.shooter, M.eyeStand), P(s.pos.x, 2.0, s.pos.z)), `atıcı çeliği ${s.dist} m`);
  // Bıçak avlusu: mankenler avluda, giriş çizgisi avlunun içinde
  const K = TR.knife;
  for (const d of K.dummies) assert.ok(d.pos.x > K.area.minx && d.pos.x < K.area.maxx && d.pos.z > K.area.minz && d.pos.z < K.entry.line, 'manken avluda');
});

test('canlı ateş: sürünme şeridinde mermi baş hizasından geçer (yüzüstü altında kalır), ilerleme alanında siper var', () => {
  const C = TR.crawl;
  const lo = Math.min(...T.mg.heights);
  assert.ok(M.eyeProne + 0.2 < lo - 0.15, 'yüzüstü baş mermi hattının altında');
  assert.ok(M.eyeCrouch > lo - 0.15, 'çömelik baş mermi hattında');
  for (const g of C.guns) {
    assert.ok(g.muzzle.z < C.lane.finish, 'makineli şeridin ötesinde');
    // Üst hat şeridin başına dek engelsiz; alt hat tel örgünün içinden geçer (telin altı zaten yalnız yüzüstü)
    assert.ok(W.lineOfSight(g.muzzle, P((C.lane.minx + C.lane.maxx) / 2, Math.max(...T.mg.heights), C.lane.start)), 'üst hat');
  }
  assert.ok(C.lane.minx >= C.area.minx && C.lane.maxx <= C.area.maxx && C.lane.finish > C.area.minz);
  // Şeridin ortasında tel örgü: ayakta/çömelik geçilmez
  assert.ok(solidAt((C.lane.minx + C.lane.maxx) / 2, 1.0, (C.lane.start + C.lane.finish) / 2 - 15) || C.pits.length > 0, 'şeritte engel');
  const G = TR.dodge;
  const m = G.gun.muzzle;
  // Şerit boyunca ayakta oyuncunun başını makineliden saklayan siper noktaları (ızgara taraması)
  let covered = 0;
  let open = 0;
  for (let z = G.lane.start - 2; z > G.lane.finish + 2; z -= 2) {
    for (let x = G.lane.minx + 1; x < G.lane.maxx; x += 2) {
      if (solidAt(x, 1, z)) continue;
      if (W.lineOfSight(m, P(x, M.eyeCrouch, z))) open++;
      else covered++;
    }
  }
  assert.ok(covered > 40 && open > 40, `siper ${covered}, açık ${open}`);
  assert.ok(G.lane.minx >= G.area.minx && G.lane.maxx <= G.area.maxx);
});

test('araç sahası: tank kapıları, atış kutusu ve konvoy yolu açık; konvoydan her siluet görünür', () => {
  const K = TR.tank;
  const A = K.area;
  const free = (p) => !solidAt(p.x, 1, p.z) && p.x > A.minx && p.x < A.maxx && p.z > A.minz && p.z < A.maxz;
  for (const p of [K.park, ...K.gates, K.fire.pos]) assert.ok(free(p), `tank noktası ${p.x},${p.z}`);
  // Kapılar arası düz yol: tank kutusunun genişliğinde engelsiz (alçak engel ezilir; 1 m'de ışın)
  const path = [K.park, ...K.gates, K.fire.pos];
  for (let i = 1; i < path.length; i++) assert.ok(W.lineOfSight(P(path[i - 1].x, 1.2, path[i - 1].z), P(path[i].x, 1.2, path[i].z)), `kapı ${i}`);
  // Atış kutusundan silahlanan siluetler ve araçlar görünür (taret yüksekliği)
  const eye = P(K.fire.pos.x, 2.4, K.fire.pos.z);
  for (const i of K.coax) assert.ok(W.lineOfSight(eye, P(TR.field.slots[i].pos.x, 1.0, TR.field.slots[i].pos.z)), `eş eksenli hedef ${i}`);
  for (const i of K.wrecks) {
    const w = TR.field.wrecks[i];
    assert.ok(seesWreck(eye, w), `araç ${i}`);
  }
  const R = TR.convoy.route;
  for (const p of R) assert.ok(free(p), `konvoy noktası ${p.x},${p.z}`);
  for (let i = 1; i < R.length; i++) assert.ok(W.lineOfSight(P(R[i - 1].x, 1.2, R[i - 1].z), P(R[i].x, 1.2, R[i].z)), `konvoy ayağı ${i}`);
  // Her siluet yolun bir yerinden menzil içinde, ona dönük (oyundaki kalkma koşulu) ve taretten görünür
  const cv = courseById('convoy');
  for (const [i, s] of TR.field.slots.entries()) {
    let seen = false;
    for (let k = 1; k < R.length && !seen; k++) {
      for (let f = 0; f <= 1; f += 0.1) {
        const x = R[k - 1].x + (R[k].x - R[k - 1].x) * f;
        const z = R[k - 1].z + (R[k].z - R[k - 1].z) * f;
        const dx = x - s.pos.x;
        const dz = z - s.pos.z;
        const d = Math.hypot(dx, dz);
        const face = (-Math.sin(s.yaw) * dx - Math.cos(s.yaw) * dz) / d;
        if (d < cv.range && face > T.convoy.face && W.lineOfSight(P(x, 2.4, z), P(s.pos.x, 1.0, s.pos.z))) seen = true;
      }
    }
    assert.ok(seen, `konvoydan siluet ${i}`);
  }
  assert.ok(D.vehicles.some((v) => v.kind === 'tank' && v.training && Math.hypot(v.pos.x - K.park.x, v.pos.z - K.park.z) < 0.5), 'eğitim tankı parkta');
});

test('helikopter: halkalar harita içinde ve yerden yüksek, helipist açık, dönüş dairesi alanda', () => {
  const H = TR.heli;
  const B = W.bounds;
  for (const r of H.rings) {
    assert.ok(r.x > B.minx + 10 && r.x < B.maxx - 10 && r.z > B.minz + 10 && r.z < B.maxz - 10, 'halka harita içinde');
    assert.ok(r.y - H.ringR > 4, 'halka yerden yüksek');
  }
  // Ardışık halkalar arası engelsiz
  let prev = P(H.pad.pos.x, 8, H.pad.pos.z);
  for (const r of H.rings) {
    assert.ok(W.lineOfSight(prev, r), `halka ${r.x},${r.z}`);
    prev = r;
  }
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) assert.ok(!solidAt(H.pad.pos.x + Math.cos(a) * 5, 2, H.pad.pos.z + Math.sin(a) * 5), 'helipist çevresi boş');
  const G = TR.gunner;
  const A = G.area;
  assert.ok(G.center.x - G.orbitR > A.minx && G.center.x + G.orbitR < A.maxx && G.center.z - G.orbitR > A.minz && G.center.z + G.orbitR < A.maxz, 'dönüş dairesi alanda');
  for (const i of H.wrecks) assert.ok(TR.field.wrecks[i], 'roket hedefi');
});
