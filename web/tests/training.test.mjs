// Eğitim Merkezi (kullanıcı isteği "yeni poligon … eğitici, oyuna hazırlık"): kurs kuralları (puan, süre, madalya,
// ödül, rekor), veri tutarlılığı ve haritanın Node'da kurulan çarpışma dünyası (doğuş, panolar, hedeflerin görüş
// hattı, tel altından yalnız yüzüstü geçiş)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, MOVEMENT as M, TRAINING as T } from '../src/config.js';
import { TICK_DT } from '../shared/constants.js';
import { CollisionWorld } from '../shared/sim/collision.js';
import { createPlayerState, createInputCmd, stepPlayer, BTN } from '../shared/sim/movement.js';
import { buildRange } from '../src/level.js';
import {
  COURSES, courseById, medalFor, recordResult, popupScore, houseTime, grenadeScore, steelScore, popupSequence,
  normalizeTraining, trainingSummary, formatValue, lowerIsBetter, TRAINING_DATA,
} from '../src/trainingRules.js';

// Tohumlu rastgele (mulberry32): sıra testleri tekrarlanabilir
const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('katalog: altı kurs, eşikler sıralı, silahlar var, dersler yazılı, altın ulaşılabilir', () => {
  assert.deepEqual(COURSES.map((c) => c.id), ['basic', 'obstacle', 'house', 'reaction', 'grenade', 'sniper']);
  for (const c of COURSES) {
    const { bronze, silver, gold } = c.medals;
    if (lowerIsBetter(c)) assert.ok(gold < silver && silver < bronze, `${c.id} süre eşikleri`);
    else assert.ok(gold > silver && silver > bronze, `${c.id} puan eşikleri`);
    if (c.weapon) assert.ok(WEAPONS[c.weapon], `${c.id} silahı ${c.weapon}`);
    assert.ok(c.lessons.length >= 3 && c.desc.length > 20, `${c.id} dersleri`);
    if (lowerIsBetter(c)) assert.ok(c.timeLimit > bronze, `${c.id} süre sınırı bronzdan uzun`);
  }
  // En iyi oyunun puanı altını geçer (kusursuz oyuncu her kursta altın alabilmeli)
  for (const id of ['basic', 'reaction']) {
    const c = courseById(id);
    const enemies = Math.round(c.count * (1 - c.civilian));
    const best = popupScore(c, { hits: enemies, heads: enemies, shots: enemies });
    assert.ok(best >= c.medals.gold, `${id}: kusursuz ${best} ≥ ${c.medals.gold}`);
  }
  const g = courseById('grenade');
  assert.ok(grenadeScore(g, { bunkers: 3, used: 3, total: 3 }) >= g.medals.gold);
  const s = courseById('sniper');
  const hits = [100, 150, 200, 250, 285].map((dist) => ({ dist, first: true }));
  assert.ok(steelScore(s, hits) >= s.medals.gold, `nişancı kusursuz ${steelScore(s, hits)}`);
  assert.ok(TRAINING_DATA.welcome.some((l) => l.includes('{key}')), 'karşılama etkileşim tuşunu söyler');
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

// ---------------- Harita (Node'da, yalnız çarpışma dünyası)
const W = new CollisionWorld();
const D = buildRange(W);
const TR = D.training;
const solidAt = (x, y, z) => W.colliders.some((c) => x > c.min.x && x < c.max.x && y > c.min.y && y < c.max.y && z > c.min.z && z < c.max.z);
const P = (x, y, z) => ({ x, y, z });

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
