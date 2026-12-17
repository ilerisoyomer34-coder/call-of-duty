// Mermi delmesi (shared/sim/penetration.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from '../shared/sim/collision.js';
import { traceThrough, penetrationMult, exitDistance } from '../shared/sim/penetration.js';
import { PENETRATION } from '../src/config.js';

test('kalınlık: ince ahşap geçilir, kum torbası ve kalın beton durdurur, güçlü silah daha kalını deler', () => {
  assert.ok(penetrationMult('wood', 0.1, 0.5) > 0.6);
  assert.equal(penetrationMult('sandbag', 0.05, 1), 0);
  assert.equal(penetrationMult('concrete', 1.0, 1), 0);
  assert.ok(penetrationMult('concrete', 0.15, 0.9) > penetrationMult('concrete', 0.15, 0.3));
  assert.equal(penetrationMult('metal', 0.5, 1), 0, 'dolu konteyner geçilmez');
});

test('ışın: önce ince ahşap levha (geçer, çarpan düşer), sonra kalın beton (durur)', () => {
  const w = new CollisionWorld();
  w.addCollider(-1, 0, 4.9, 1, 2, 5.1, 'wood');
  w.addCollider(-1, 0, 10, 1, 3, 12, 'concrete');
  const o = { x: 0, y: 1, z: 0 };
  const d = { x: 0, y: 0, z: 1 };
  assert.ok(Math.abs(exitDistance(w.colliders[0], o, d) - 5.1) < 1e-9);
  const r = traceThrough(w, o, d, 50, 0.5);
  assert.equal(r.layers.length, 1);
  assert.ok(Math.abs(r.layers[0].dist - 4.9) < 1e-6 && Math.abs(r.layers[0].exit - 5.1) < 1e-6);
  assert.ok(r.mult < 1 && r.mult > PENETRATION.minMult);
  assert.ok(Math.abs(r.dist - 10) < 1e-6);
  assert.equal(r.stop.surface, 'concrete');
});

test('zemin ve kum torbası mermiyi tutar', () => {
  const w = new CollisionWorld();
  w.addCollider(-1, 0, 2, 1, 1, 2.6, 'sandbag');
  const r = traceThrough(w, { x: 0, y: 0.5, z: 0 }, { x: 0, y: 0, z: 1 }, 20, 1);
  assert.equal(r.layers.length, 0);
  assert.ok(Math.abs(r.dist - 2) < 1e-6);
  const g = traceThrough(w, { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }, 20, 1);
  assert.ok(Math.abs(g.dist - 1) < 1e-6, 'zemin');
});
