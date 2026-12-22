// Tactical Strike'tan alınan modlar (kullanıcı isteği "hepsini al"): flaş bombası (shared/sim/grenade.js →
// flashAmount, sunucu sim.flash), Sıradan / Kanatçı (competitive.json → variants, CompRules), Silah Yarışı
// (shared/sim/armsrace.js, server/game/race.js), protokol 6 olayları
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CollisionWorld } from '../shared/sim/collision.js';
import { createInputCmd, BTN } from '../shared/sim/movement.js';
import { flashAmount, nadeFromButtons, nadeButtons, NADE_KIND } from '../shared/sim/grenade.js';
import { compConfig, compVariantOf, isCompMode, compSites, BUY_ITEMS, COMP_RULES } from '../shared/sim/competitive.js';
import { RACE_LADDER, RACE_LAST, raceWeapon, raceAfterKill, isRaceMode } from '../shared/sim/armsrace.js';
import { ONLINE_WEAPONS } from '../shared/sim/loadout.js';
import { NEV, PHASE, SIDE, WEAPON_MELEE, WEAPON_NONE, RACE_FLAG, BLAST_STRIKE } from '../shared/net/protocol.js';
import { Writer, decodeServer } from '../shared/net/codec.js';
import { MatchSim } from '../server/game/sim.js';
import { modeRules } from '../server/game/rooms.js';
import { WEAPONS, WEAPON_ORDER, ONLINE } from '../src/config.js';
import { TICK_DT } from '../shared/constants.js';
import ARENAS from '../src/data/arenas.json' with { type: 'json' };
import MODES from '../src/data/modes.json' with { type: 'json' };

const world = CollisionWorld.fromJSON(JSON.parse(readFileSync(new URL('../shared/maps/depo.collision.json', import.meta.url), 'utf8')));
const F = ONLINE.nades.flash;

function makeSim(mode, over = {}) {
  return new MatchSim({ world, arena: ARENAS.depo, rules: { ...modeRules(mode), warmup: 0, bots: 'none', ...over }, mode, seed: 3 });
}

function human(sim, id, side = 255) {
  const slot = sim.addPlayer({ id, name: id, side, primary: 'rifle', secondary: 'pistol' });
  sim.setReady(slot);
  return sim.players[slot];
}

function place(p, x, z, yaw = 0) {
  Object.assign(p.state.pos, { x, y: 0, z });
  Object.assign(p.state.vel, { x: 0, y: 0, z: 0 });
  p.state.yaw = yaw;
  p.state.pitch = 0;
}

let seq = 0;
function cmd(p, buttons = 0, yaw = p.state.yaw, pitch = 0) {
  const c = createInputCmd();
  c.seq = ++seq & 0xffff;
  c.buttons = buttons;
  c.yaw = yaw;
  c.pitch = pitch;
  c.slot = 0;
  c.shots = [];
  p.queue.push(c);
}

function run(sim, sec, onEvent) {
  for (let i = 0; i < Math.round(sec / TICK_DT); i++) {
    for (const p of sim.players) if (p && !p.bot && p.alive && !p.queue.length) cmd(p);
    sim.step();
    for (const e of sim.events) onEvent?.(e);
  }
}


// --- Flaş bombası ---
test('flaş: bakış yönü ve uzaklıkla körlük süresi (önde tam, yanda az, arkada çok az, menzil dışı yok)', () => {
  const eye = { x: 0, y: 1.6, z: 0 };
  const fwd = { x: 0, y: 0, z: -1 };
  const front = flashAmount(eye, fwd, { x: 0, y: 1.6, z: -3 });
  assert.equal(front.strength, 1);
  assert.ok(Math.abs(front.sec - F.maxSec) < 1e-9, 'yakında ve önde en uzun');
  const side = flashAmount(eye, fwd, { x: 3, y: 1.6, z: 0 });
  assert.equal(side.strength, F.sideK);
  const back = flashAmount(eye, fwd, { x: 0, y: 1.6, z: 3 });
  assert.equal(back.strength, F.backK);
  assert.ok(back.sec < side.sec && side.sec < front.sec);
  const far = flashAmount(eye, fwd, { x: 0, y: 1.6, z: -30 });
  assert.ok(far.sec < front.sec, 'uzakta daha kısa');
  assert.equal(flashAmount(eye, fwd, { x: 0, y: 1.6, z: -(F.range + 1) }), null);
});

test('flaş: komutta iki atış biti birlikte flaş (komut düzeni değişmez)', () => {
  assert.equal(nadeFromButtons(BTN.THROW_FRAG, BTN), NADE_KIND.FRAG);
  assert.equal(nadeFromButtons(BTN.THROW_SMOKE, BTN), NADE_KIND.SMOKE);
  assert.equal(nadeFromButtons(BTN.THROW_FRAG | BTN.THROW_SMOKE, BTN), NADE_KIND.FLASH);
  assert.equal(nadeFromButtons(BTN.JUMP, BTN), -1);
  for (const k of Object.values(NADE_KIND)) assert.equal(nadeFromButtons(nadeButtons(k, BTN), BTN), k);
  // BLAST türleri çakışmaz
  assert.ok(!Object.values(NADE_KIND).includes(BLAST_STRIKE));
});

test('flaş: sunucuda atılır, patlamayı görenler kör olur (NEV.FLASHED), bot kör iken hedef almaz, hasar yok', () => {
  const sim = makeSim('dm');
  const a = human(sim, 'a');
  const b = human(sim, 'b');
  run(sim, 0.2);
  assert.equal(a.nadeCount[NADE_KIND.FLASH], F.count, 'doğuşta flaş');
  // a kuzeye atar; b aynı yerde a'ya (güneye değil kuzeye) bakıyor
  place(a, 0, 0, 0);
  place(b, 2, 0, 0);
  const flashed = [];
  let nade = null;
  cmd(a, BTN.THROW_FRAG | BTN.THROW_SMOKE, 0, -0.1);
  run(sim, F.fuse + 1, (e) => {
    if (e.k === NEV.NADE) nade = e;
    if (e.k === NEV.FLASHED) flashed.push({ ...e, to: sim.events.to });
  });
  assert.ok(nade, 'NADE olayı');
  assert.equal(nade.kind, NADE_KIND.FLASH);
  assert.equal(a.nadeCount[NADE_KIND.FLASH], F.count - 1);
  assert.ok(flashed.length >= 1, 'gören kör oldu');
  assert.equal(a.hp, ONLINE.hp);
  assert.equal(b.hp, ONLINE.hp, 'flaş hasar vermez');
  assert.ok(sim.tick < b.flashUntil, 'b hâlâ kör');
  assert.equal(sim.blinded(b), true);
});

test('flaş: duvarın ardındaki ve arkası dönük uzaktaki etkilenmez', () => {
  const sim = makeSim('dm');
  const a = human(sim, 'a');
  run(sim, 0.1);
  // Depo'nun ortasında yığınlar var: (0, 12) → kuzeyi açık, (0, 6) → (0, 0) arası kapalı
  place(a, 0, 12, 0);
  sim.flash({ x: 0, y: 1, z: 72 }); // menzil dışı
  assert.equal(a.flashUntil, 0);
  place(a, 0, 6, 0);
  sim.flash({ x: 0, y: 1.4, z: 0 }); // arada yığın
  assert.equal(a.flashUntil, 0, 'duvar arkasındaki görmez');
  place(a, 0, 12, 0);
  sim.flash({ x: 0, y: 1.4, z: 6 });
  assert.ok(a.flashUntil > sim.tick, 'önündeki patlama kör eder');
});

// --- Sıradan / Kanatçı ---
test('bomba modunun türleri: Rekabetçi, Sıradan, Kanatçı kuralları ve bölgeleri', () => {
  assert.equal(compVariantOf('competitive'), '');
  assert.equal(compVariantOf('casual'), 'casual');
  assert.equal(compVariantOf('wingman'), 'wingman');
  assert.equal(compVariantOf('tdm'), null);
  assert.ok(isCompMode('wingman') && !isCompMode('armsrace'));
  const rk = compConfig('');
  assert.deepEqual(rk.rounds, COMP_RULES.rounds);
  const cs = compConfig('casual');
  assert.ok(cs.rounds.toWin < rk.rounds.toWin && cs.money.start > rk.money.start);
  assert.equal(cs.bomb.plantSec, rk.bomb.plantSec, 'yazılmayan değer Rekabetçininki');
  const wm = compConfig('wingman');
  assert.equal(wm.siteCount, 1);
  assert.equal(compSites(ARENAS.depo.sites, wm).length, 1);
  assert.equal(compSites(ARENAS.depo.sites, rk).length, ARENAS.depo.sites.length);
  for (const id of ['casual', 'wingman']) {
    const m = MODES.modes.find((x) => x.id === id);
    assert.ok(m.available && m.rules.comp === id);
  }
  assert.deepEqual(MODES.modes.find((x) => x.id === 'wingman').rules.perSide, [2, 2]);
  assert.ok(BUY_ITEMS.some((it) => it.kind === 'flash'), 'flaş satın alınır');
});

test('Kanatçı: sunucu tek bölge ve türün raunt sayısıyla kurar; Sıradan: dost ateşi yok', () => {
  const w = makeSim('wingman', { warmup: 0.5 });
  assert.equal(w.comp.sites.length, 1);
  assert.equal(w.comp.R.toWin, compConfig('wingman').rounds.toWin);
  const c = makeSim('casual', { warmup: 0.5 });
  const a = human(c, 'a', SIDE.BLUE);
  const b = human(c, 'b', SIDE.BLUE);
  const r = human(c, 'r', SIDE.RED);
  assert.equal(a.money, compConfig('casual').money.start);
  assert.equal(c.canHurt(a, b), false, 'takım arkadaşı vurulamaz');
  assert.equal(c.canHurt(a, r), true);
  const k = makeSim('competitive', { warmup: 0.5 });
  const x = human(k, 'x', SIDE.BLUE);
  const y = human(k, 'y', SIDE.BLUE);
  assert.equal(k.canHurt(x, y), ONLINE.friendlyFire.enabled, 'Rekabetçide dost ateşi açık');
});

// --- Silah Yarışı ---
test('Silah Yarışı: merdiven geçerli, basamak kuralları', () => {
  assert.ok(isRaceMode('armsrace') && !isRaceMode('dm'));
  assert.equal(RACE_LADDER.at(-1), 'knife', 'son basamak bıçak');
  assert.equal(new Set(RACE_LADDER).size, RACE_LADDER.length, 'tekrar yok');
  for (const id of RACE_LADDER.slice(0, -1)) assert.ok(ONLINE_WEAPONS.includes(id), `${id} çevrim içinde kullanılabilir`);
  for (const id of RACE_LADDER) assert.ok(WEAPON_ORDER.includes(id) && WEAPON_ORDER.indexOf(id) < 255);
  assert.deepEqual(raceAfterKill(0, 3, false), { killer: 1, victim: 3, win: false });
  assert.deepEqual(raceAfterKill(2, 3, true), { killer: 3, victim: 2, win: false }, 'bıçakla bir basamak çalar');
  assert.deepEqual(raceAfterKill(2, 0, true), { killer: 3, victim: 0, win: false });
  assert.equal(raceAfterKill(RACE_LAST, 4, true).win, true);
  assert.equal(raceWeapon(99), 'knife');
  assert.equal(raceWeapon(-1), RACE_LADDER[0]);
});

test('Silah Yarışı: öldüren sıradaki silaha hemen geçer, bıçakla öldüren kazanır', () => {
  const sim = makeSim('armsrace');
  const a = human(sim, 'a');
  const b = human(sim, 'b');
  run(sim, 0.2);
  assert.equal(a.arms.weapons.length, 1);
  assert.equal(a.arms.weapons[0].id, RACE_LADDER[0]);
  assert.equal(a.nadeCount[NADE_KIND.FRAG] + a.nadeCount[NADE_KIND.SMOKE] + a.nadeCount[NADE_KIND.FLASH], 0, 'bomba yok');
  assert.equal(sim.streaksOn, false);
  const ev = [];
  sim.inTick = true;
  sim.events.length = 0;
  sim.kill(b, a, WEAPON_ORDER.indexOf(RACE_LADDER[0]), false);
  ev.push(...sim.events);
  sim.inTick = false;
  assert.equal(a.raceTier, 1);
  assert.equal(a.arms.weapons[0].id, RACE_LADDER[1], 'yeni silah elde');
  assert.equal(a.arms.weapons[0].mag, WEAPONS[RACE_LADDER[1]].magSize, 'dolu şarjör');
  const lo = ev.find((e) => e.k === NEV.LOADOUT);
  assert.ok(lo && lo.now);
  assert.equal(lo.primary, WEAPON_NONE);
  assert.equal(WEAPON_ORDER[lo.secondary], RACE_LADDER[1], 'istemci aynı tek yuvayı kurar');
  assert.ok(ev.some((e) => e.k === NEV.RACE && e.slot === a.slot && e.tier === 1));
  // Bıçakla öldürülen geriler (b'yi 2. basamağa çıkar, a bıçaklar)
  b.raceTier = 2;
  sim.kill(b, a, WEAPON_MELEE, false);
  assert.equal(b.raceTier, 1);
  assert.equal(a.raceTier, 2);
  // Son basamak: bıçakla öldürmek maçı bitirir, kazanan sıralamada önde
  a.raceTier = RACE_LAST;
  a.arms = sim.makeArms(a);
  assert.equal(a.arms.weapons[0].id, 'knife');
  sim.kill(b, a, WEAPON_MELEE, false);
  assert.equal(sim.phase, PHASE.ENDED);
  assert.equal(sim.result.winner, a.slot);
  assert.equal(sim.ranking()[0], a);
});

test('Silah Yarışı: elde bıçakla ateş yok, kesiş öldürür', () => {
  const sim = makeSim('armsrace');
  const a = human(sim, 'a');
  const b = human(sim, 'b');
  run(sim, 0.2);
  a.raceTier = RACE_LAST;
  a.arms = sim.makeArms(a);
  place(a, 0, 12, 0);
  place(b, 0, 10.6, 0);
  b.protectUntil = 0;
  a.protectUntil = 0;
  // Atış komutu bıçakla sayılmaz
  const c = createInputCmd();
  c.seq = ++seq;
  c.yaw = 0;
  c.pitch = 0;
  c.slot = 0;
  c.shots = [{ yaw: 0, pitch: 0 }];
  a.queue.push(c);
  run(sim, 0.1);
  assert.equal(b.hp, ONLINE.hp, 'mermi yok');
  cmd(a, BTN.MELEE, 0, -0.3);
  run(sim, 0.1);
  assert.equal(sim.phase, PHASE.ENDED, 'son basamakta bıçakla öldürdü');
  assert.equal(sim.result.winner, a.slot);
});

test('Silah Yarışı: ısınma bitince herkes ilk basamaktan doğar', () => {
  const sim = makeSim('armsrace', { warmup: 0.3 });
  const a = human(sim, 'a');
  a.raceTier = 5;
  const ev = [];
  run(sim, 0.6, (e) => ev.push(e));
  assert.equal(sim.phase, PHASE.LIVE);
  assert.equal(a.raceTier, 0);
  assert.equal(a.arms.weapons[0].id, RACE_LADDER[0]);
  const ri = ev.findIndex((e) => e.k === NEV.LOADOUT && WEAPON_ORDER[e.secondary] === RACE_LADDER[0]);
  const si = ev.findLastIndex((e) => e.k === NEV.SPAWN && e.slot === a.slot);
  assert.ok(ri >= 0 && ri < si, 'LOADOUT doğuştan önce');
});

test('Silah Yarışı: bıçaklı bot menzilde keser', () => {
  const sim = makeSim('armsrace', { bots: 'fill', max: 2 });
  const h = human(sim, 'h');
  sim.balanceBots();
  run(sim, 0.5);
  const bot = sim.players.find((p) => p?.bot);
  assert.ok(bot);
  bot.raceTier = RACE_LAST;
  bot.arms = sim.makeArms(bot);
  place(h, 0, 12, Math.PI);
  place(bot, 0, 10.7, 0);
  h.protectUntil = bot.protectUntil = 0;
  let killed = false;
  run(sim, 4, (e) => {
    if (e.k === NEV.KILL && e.weapon === WEAPON_MELEE) killed = true;
  });
  assert.ok(killed, 'bot bıçakla öldürdü');
});
