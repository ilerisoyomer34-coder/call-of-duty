// Bölüm girişi sinematiğinin saf planı (src/introPlan.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { introTimeline, shotAt, riderStart, pickHover, introLines } from '../src/introPlan.js';
import { INTRO } from '../src/config.js';

test('çekim sırası: recon → inbound → rappel → handoff, süre asker sayısıyla uzar', () => {
  const T0 = introTimeline(0);
  const T3 = introTimeline(3);
  const T8 = introTimeline(8);
  assert.ok(T0.recon < T0.inbound && T0.inbound < T0.rappel && T0.rappel < T0.handoff);
  assert.ok(Math.abs(T0.rappel - T0.inbound - INTRO.rappelMin) < 1e-9);
  assert.ok(T8.total > T3.total);
  assert.equal(shotAt(0.1, T3).shot, 'recon');
  assert.equal(shotAt(T3.recon + 0.1, T3).shot, 'inbound');
  assert.equal(shotAt(T3.inbound + 0.1, T3).shot, 'rappel');
  assert.equal(shotAt(T3.rappel + 0.1, T3).shot, 'handoff');
  assert.equal(shotAt(T3.total + 1, T3).shot, 'done');
});

test('son asker kamera oyuncuya dönmeden yere iner', () => {
  for (const n of [1, 3, 6, 9]) {
    const T = introTimeline(n);
    const last = riderStart(n - 1, T) + INTRO.rappelTime;
    assert.ok(last <= T.rappel, `${n} asker: ${last} > ${T.rappel}`);
  }
});

test('helikopter yeri: ilk temiz aday, hiçbiri yoksa oyuncunun üstü', () => {
  const S = { x: 10, z: 20 };
  // Bakış 0 → ileri -z, sağ +x; ilk aday 10 m geride (+z)
  const first = pickHover(S, 0, () => true);
  assert.ok(Math.abs(first.x - 10) < 1e-9 && Math.abs(first.z - 30) < 1e-9);
  let calls = 0;
  const second = pickHover(S, 0, () => ++calls === 2);
  assert.ok(Math.abs(second.x - 16) < 1e-9 && Math.abs(second.z - 30) < 1e-9);
  assert.deepEqual(pickHover(S, 0, () => false), { x: 10, z: 20 });
});

test('altyazı satırları bölüme göre değişir, aynı bölümde aynı kalır', () => {
  assert.deepEqual(introLines(7), introLines(7));
  const set = new Set([1, 2, 3, 4].map((i) => introLines(i).pilot));
  assert.ok(set.size > 1);
  assert.ok(introLines(1).lead.length > 0);
});
