// Düşman askerlerinin oyun adları (src/enemyNames.js) ve nişangâh adı (src/aimTag.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EnemyNamer, ENEMY_NAMES } from '../src/enemyNames.js';
import { AimNameTag } from '../src/aimTag.js';
import OPS from '../src/data/operators.json' with { type: 'json' };
import { AIM_TAG } from '../src/config.js';

test('ad havuzu: tek kelime, İngilizce harfler, tekrarsız, operatör ve tanınmış oyun adlarıyla çakışmaz', () => {
  assert.ok(ENEMY_NAMES.length >= 60);
  assert.equal(new Set(ENEMY_NAMES).size, ENEMY_NAMES.length);
  for (const n of ENEMY_NAMES) assert.match(n, /^[A-Z][a-z]+$/, n);
  const ours = new Set(OPS.operators.flatMap((o) => [o.first, o.last]));
  for (const n of ENEMY_NAMES) assert.ok(!ours.has(n), n);
  for (const n of ['Ghost', 'Soap', 'Price', 'Gaz', 'Roach', 'Makarov']) assert.ok(!ENEMY_NAMES.includes(n), n);
});

test('bir görevde her askere ayrı ad; havuz bitince sayıyla; yeni tohum başka sıra', () => {
  const a = new EnemyNamer();
  a.reset(7);
  const first = Array.from({ length: ENEMY_NAMES.length }, () => a.next());
  assert.equal(new Set(first).size, ENEMY_NAMES.length);
  assert.equal(a.next(), `${first[0]}-2`);
  const b = new EnemyNamer();
  b.reset(7);
  assert.equal(b.next(), first[0], 'aynı tohum aynı sıra');
  b.reset(8);
  const other = Array.from({ length: 10 }, () => b.next());
  assert.notDeepEqual(other, first.slice(0, 10));
});

function tagGame({ enemy, wallAt = null }) {
  const camera = new THREE.PerspectiveCamera();
  camera.updateMatrixWorld();
  return {
    camera,
    net: null,
    state: 'playing',
    player: { alive: true, down: false },
    enemies: { raycast: () => (enemy ? { enemy, dist: 10 } : null) },
    world: { raycast: (o, d, max) => (wallAt !== null && wallAt < max ? { dist: wallAt } : null) },
  };
}

test('nişangâh adı: görünen askerde yazılır, duvar arkasında yazılmaz, nişan kayınca kısa süre kalır', () => {
  const el = { textContent: '', hidden: true };
  const tag = new AimNameTag(tagGame({ enemy: { name: 'Frost' } }), el);
  tag.update(0.016);
  assert.equal(el.textContent, 'FROST');
  assert.equal(el.hidden, false);
  tag.game.enemies.raycast = () => null;
  tag.update(AIM_TAG.interval);
  assert.equal(el.hidden, false, 'kısa süre kalır');
  tag.update(AIM_TAG.holdSec);
  assert.equal(el.hidden, true);

  const el2 = { textContent: '', hidden: true };
  const tag2 = new AimNameTag(tagGame({ enemy: { name: 'Storm' }, wallAt: 4 }), el2);
  tag2.update(0.016);
  assert.equal(el2.hidden, true, 'duvar arkası');

  const el3 = { textContent: '', hidden: true };
  const tag3 = new AimNameTag(tagGame({ enemy: { name: '' } }), el3);
  tag3.update(0.016);
  assert.equal(el3.hidden, true, 'robot / manken adsız');
});
