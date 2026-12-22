// Çevrim içi dost ateşi ve takım arkadaşı öldürme yasağı (CS2 gibi; ONLINE.friendlyFire, server/game/sim.js,
// server/db.js → teamkillBan/banOf, server/game/room.js → results/leave)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CollisionWorld } from '../shared/sim/collision.js';
import { NEV, KILL_TEAM, WEAPON_NONE } from '../shared/net/protocol.js';
import { MatchSim } from '../server/game/sim.js';
import { modeRules } from '../server/game/rooms.js';
import { Store } from '../server/db.js';
import { ONLINE } from '../src/config.js';
import ARENAS from '../src/data/arenas.json' with { type: 'json' };

const world = CollisionWorld.fromJSON(JSON.parse(readFileSync(new URL('../shared/maps/depo.collision.json', import.meta.url), 'utf8')));
const FF = ONLINE.friendlyFire;

function tdm() {
  const sim = new MatchSim({ world, arena: ARENAS.depo, rules: { ...modeRules('tdm'), warmup: 0, bots: 'none' }, mode: 'tdm', seed: 3 });
  const add = (id, side, bot = false) => {
    const slot = sim.addPlayer({ id, name: id, side, bot, primary: 'rifle', secondary: 'pistol' });
    sim.setReady(slot);
    return sim.players[slot];
  };
  return { sim, add };
}

test('dost ateşi: insanın mermisi takım arkadaşına yarı hasar; bot arkadaşını vuramaz; rakibe tam', () => {
  const { sim, add } = tdm();
  const a = add('a', 0);
  const mate = add('m', 0);
  const bot = add('b', 0, true);
  const foe = add('f', 1);
  sim.step();
  for (const p of [a, mate, bot, foe]) p.protectUntil = 0;
  assert.equal(sim.canHurt(a, mate), FF.enabled);
  assert.equal(sim.canHurt(bot, mate), false, 'bot takım arkadaşını vurmaz');
  assert.equal(sim.canHurt(a, foe), true);
  sim.damage(mate, a, 40, 1, false, { x: 0, y: 1, z: 0 });
  assert.equal(mate.hp, ONLINE.hp - 40 * FF.bulletMult);
  sim.damage(foe, a, 40, 1, false, { x: 0, y: 1, z: 0 });
  assert.equal(foe.hp, ONLINE.hp - 40);
});

test('takım arkadaşı öldürmek: puan düşer, skor ve seri artmaz, akışta işaretli, sayaç artar', () => {
  const { sim, add } = tdm();
  const a = add('a', 0);
  const mate = add('m', 0);
  add('f', 1);
  sim.step();
  const score = a.score;
  const sideScore = sim.scores[0];
  mate.protectUntil = 0;
  sim.damage(mate, a, 1000, 1, false, { x: 0, y: 1, z: 0 });
  assert.equal(mate.alive, false);
  assert.equal(a.teamKills, 1);
  assert.equal(a.kills, 0);
  assert.equal(a.streak, 0);
  assert.equal(a.score, score + FF.teamKillScore);
  assert.equal(sim.scores[0], sideScore, 'takımına skor yazılmaz');
  const k = sim.events.find((e) => e.k === NEV.KILL && e.victim === mate.slot);
  assert.ok(k && k.flags & KILL_TEAM && k.killer === a.slot);
  // Kendini öldürmek takım öldürmesi değildir
  a.protectUntil = 0;
  sim.kill(a, a, WEAPON_NONE, false);
  assert.equal(a.teamKills, 1);
});

test('yasak: banAt takım öldürmesinde artan süre (30 dk → 24 sa → 7 gün → 7 gün), süre bitince kalkar, hesapla silinir', () => {
  const store = new Store(':memory:');
  const p = store.createPlayer('Kemal');
  const t0 = 1_000_000;
  assert.equal(store.banOf(p.id, t0), null);
  const steps = [];
  let now = t0;
  for (let i = 0; i < 4; i++) {
    const b = store.teamkillBan(p.id, FF.banMinutes, now);
    steps.push(b.minutes);
    assert.equal(store.banOf(p.id, now + 1).until, b.until);
    now = b.until + 1;
    assert.equal(store.banOf(p.id, now), null, 'süre bitince kalkar');
  }
  assert.deepEqual(steps, [30, 1440, 10080, 10080]);
  store.teamkillBan(p.id, FF.banMinutes, now);
  store.deletePlayer(p.id);
  assert.equal(store.banOf(p.id, now), null);
  assert.equal(store.teamkillBan('yok', FF.banMinutes, now), null);
});
