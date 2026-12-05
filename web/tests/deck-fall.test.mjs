// Gemi güvertesi: y = 0 zemini yalnız güvertede, küpeşte yürüyerek geçilmez, atlanınca denize düşülür
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CollisionWorld } from '../shared/sim/collision.js';
import { NavGrid } from '../shared/sim/nav.js';
import { MOVEMENT as M } from '../src/config.js';

const char = (x, z) => ({ pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, grounded: true, height: 1.8, radius: 0.35, gravity: M.gravity });

function deckWorld() {
  const w = new CollisionWorld();
  w.bounds = { minx: -30, maxx: 30, minz: -30, maxz: 30 };
  w.setFloor([[-10, -10, 10, 10]]);
  w.waterLevel = -20;
  w.addCollider(10, 0, -10, 11, 0.6, 10, 'metal'); // küpeşte (+x kenarı)
  return w;
}

test('güverte dışında zemin yok: hasFloor, ışın ve düşüş', () => {
  const w = deckWorld();
  assert.ok(w.hasFloor(0, 0));
  assert.ok(!w.hasFloor(-12, 0));
  assert.ok(w.raycast({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 50));
  assert.equal(w.raycast({ x: -15, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 50), null, 'denizde zemin yok');
  const st = char(-10.5, 0);
  for (let i = 0; i < 120; i++) w.moveCharacter(st, 1 / 60, M.stepHeight);
  assert.ok(st.pos.y < -5 && !st.grounded, `düştü (y ${st.pos.y})`);
});

test('küpeşte: yürüyerek aşılmaz, zıplayarak aşılır', () => {
  const w = deckWorld();
  const st = char(9, 0);
  st.vel.x = 4;
  for (let i = 0; i < 60; i++) (st.vel.x = 4), w.moveCharacter(st, 1 / 60, M.stepHeight);
  assert.ok(st.pos.x < 10, 'yürüyen küpeştede durur');
  const j = char(9, 0);
  j.vel.y = M.jumpVelocity;
  j.grounded = false;
  for (let i = 0; i < 90; i++) (j.vel.x = 4), w.moveCharacter(j, 1 / 60, M.stepHeight);
  assert.ok(j.pos.x > 11 && j.pos.y < 0, `zıplayan aşar ve düşer (${j.pos.x.toFixed(2)}, ${j.pos.y.toFixed(2)})`);
});

test('gerçek güverteler: dışa aktarılan çarpışma verisi zemin ve su seviyesini taşır, gezinme ağı denizi kapatır', () => {
  for (const id of ['fleet', 'flagship']) {
    const data = JSON.parse(readFileSync(new URL(`../shared/maps/${id}.collision.json`, import.meta.url)));
    const w = CollisionWorld.fromJSON(data);
    assert.ok(w.floor?.length > 10 && w.waterLevel < -15, id);
    const nav = new NavGrid(w);
    let open = 0;
    let sea = 0;
    for (let z = 0; z < nav.h; z++)
      for (let x = 0; x < nav.w; x++) {
        if (nav.blocked[z * nav.w + x]) continue;
        open++;
        if (!w.hasFloor(nav.minx + x + 0.5, nav.minz + z + 0.5)) sea++;
      }
    assert.ok(open > 1000, id);
    assert.equal(sea, 0, `${id}: denizde yürünür hücre yok`);
  }
});
