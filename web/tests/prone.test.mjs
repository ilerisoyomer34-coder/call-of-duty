// Yüzüstü / sürünme (kullanıcı isteği: çömelmeye iki kez basınca yere yatıp sürünsün): paylaşılan adımın kuralları
// ve girdi katmanının çift basış sayımı. Çevrim içinde komutta yok: prone verilmezse eski davranış birebir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVEMENT as M } from '../src/config.js';
import { TICK_DT, QUANT } from '../shared/constants.js';
import { CollisionWorld } from '../shared/sim/collision.js';
import { createPlayerState, createInputCmd, stepPlayer, proneBusy, BTN, SIM_EV } from '../shared/sim/movement.js';
import { spreadDeg, recoilKick } from '../shared/sim/weapon.js';
import { updateStance } from '../src/inputCmd.js';

const run = (s, cmd, world, ticks) => {
  let ev = 0;
  for (let i = 0; i < ticks; i++) {
    ev |= stepPlayer(s, cmd, world, TICK_DT);
    cmd.buttons &= ~BTN.JUMP;
  }
  return ev;
};
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const sec = (t) => Math.ceil(t / TICK_DT);

test('yere yatış: süreli geçiş, alçak boy, sürünme hızı', () => {
  const w = new CollisionWorld();
  const s = createPlayerState();
  const cmd = createInputCmd();
  cmd.prone = true;
  const ev = run(s, cmd, w, 1);
  assert.ok(ev & SIM_EV.PRONE, 'yatış olayı');
  assert.ok(s.prone && s.crouched);
  // Geçişte silah kullanılmaz
  assert.ok(proneBusy(s, M));
  run(s, cmd, w, sec(M.proneDownTime));
  assert.equal(s.proneT, 1);
  assert.ok(near(s.height, M.proneHeight, 1e-6), `boy ${s.height}`);
  assert.ok(!proneBusy(s, M), 'yatık ve duruyor: ateş serbest');
  cmd.moveY = 1;
  run(s, cmd, w, sec(1));
  assert.ok(near(s.horizSpeed, M.proneSpeed, QUANT.vel * 2), `sürünme ${s.horizSpeed}`);
  assert.ok(proneBusy(s, M), 'hızlı sürünürken silah iner');
});

test('yatıkken nişan: yavaş kayma ateş kilidinin altında kalır', () => {
  const w = new CollisionWorld();
  const s = createPlayerState();
  const cmd = createInputCmd();
  cmd.prone = true;
  run(s, cmd, w, sec(M.proneDownTime) + 1);
  cmd.buttons = BTN.ADS;
  cmd.moveY = 1;
  run(s, cmd, w, sec(1));
  assert.equal(s.adsT, 1);
  assert.ok(s.horizSpeed <= M.proneFireMaxSpeed, `nişanda ${s.horizSpeed}`);
  assert.ok(!proneBusy(s, M));
});

test('yatış/kalkış sırasında nişan alınmaz, neredeyse kıpırdanmaz', () => {
  const w = new CollisionWorld();
  const s = createPlayerState();
  const cmd = createInputCmd();
  cmd.prone = true;
  cmd.buttons = BTN.ADS;
  cmd.moveY = 1;
  run(s, cmd, w, sec(M.proneDownTime * 0.5));
  assert.equal(s.adsT, 0);
  assert.ok(s.horizSpeed <= M.walkSpeed * M.proneShiftMult + QUANT.vel * 2, `geçişte ${s.horizSpeed}`);
});

test('kalkış: önce çömelmeye, sonra çömelme kuralı; zıplama ve koşu kalkar', () => {
  const w = new CollisionWorld();
  // İstekle kalkış
  let s = createPlayerState();
  let cmd = createInputCmd();
  cmd.prone = true;
  run(s, cmd, w, sec(M.proneDownTime) + 1);
  cmd.prone = false;
  let ev = run(s, cmd, w, 1);
  assert.ok(ev & SIM_EV.UNPRONE);
  assert.ok(!s.prone);
  run(s, cmd, w, sec(M.proneUpTime) + 64);
  assert.equal(s.proneT, 0);
  assert.ok(!s.crouched, 'çömelme düğmesi yoksa ayağa');
  assert.ok(near(s.height, M.standHeight, 0.01));
  // Zıplama kalkar, zıplatmaz
  s = createPlayerState();
  cmd = createInputCmd();
  cmd.prone = true;
  run(s, cmd, w, sec(M.proneDownTime) + 1);
  cmd.buttons = BTN.JUMP;
  ev = run(s, cmd, w, 1);
  assert.ok(ev & SIM_EV.UNPRONE && !(ev & SIM_EV.JUMP));
  assert.ok(s.grounded && s.vel.y === 0);
  // Koşu basışı kalkar; koşu kalkış bitmeden başlamaz
  s = createPlayerState();
  cmd = createInputCmd();
  cmd.prone = true;
  run(s, cmd, w, sec(M.proneDownTime) + 1);
  cmd.buttons = BTN.SPRINT;
  cmd.moveY = 1;
  ev = run(s, cmd, w, 1);
  assert.ok(ev & SIM_EV.UNPRONE);
  assert.ok(!s.sprinting);
  cmd.prone = false; // istemci UNPRONE ile mandalı bırakır
  run(s, cmd, w, sec(M.proneUpTime) + 32);
  assert.ok(s.sprinting, 'kalkınca koşu');
});

test('basılı koşuyla yatılınca hemen kalkılmaz (kenar yok)', () => {
  const w = new CollisionWorld();
  const s = createPlayerState();
  const cmd = createInputCmd();
  cmd.buttons = BTN.SPRINT;
  cmd.moveY = 1;
  run(s, cmd, w, 32);
  assert.ok(s.sprinting);
  cmd.prone = true;
  const ev = run(s, cmd, w, sec(M.proneDownTime) + 16);
  assert.ok(s.prone && !s.sprinting && !(ev & SIM_EV.UNPRONE));
});

test('üstte engel: yerden kalkılamaz, PRONE_BLOCKED', () => {
  const w = new CollisionWorld();
  // Tel örgü altı: 0,75 m yükseklikte tavan (yatarak geçilir, çömelik sığmaz)
  w.box(0, 0.75 + 0.1, 0, 4, 0.2, 4);
  const s = createPlayerState();
  s.pos.z = 5;
  const cmd = createInputCmd();
  cmd.prone = true;
  run(s, cmd, w, sec(M.proneDownTime) + 1);
  cmd.moveY = 1;
  run(s, cmd, w, sec(5));
  assert.ok(Math.abs(s.pos.z) < 1.5, `tavanın altına sürünüldü: z ${s.pos.z}`);
  cmd.moveY = 0;
  cmd.prone = false;
  const ev = run(s, cmd, w, 1);
  assert.ok(ev & SIM_EV.PRONE_BLOCKED);
  assert.ok(s.prone);
});

test('ayakta engelin altından çömelik geçilmez, yatarak geçilir', () => {
  const w = new CollisionWorld();
  w.box(0, 0.75 + 0.1, 0, 4, 0.2, 1);
  for (const prone of [false, true]) {
    const s = createPlayerState();
    s.pos.z = 3;
    const cmd = createInputCmd();
    cmd.prone = prone;
    cmd.buttons = BTN.CROUCH;
    run(s, cmd, w, sec(1));
    cmd.moveY = 1;
    run(s, cmd, w, sec(8));
    if (prone) assert.ok(s.pos.z < -1, `yatarak geçti: ${s.pos.z}`);
    else assert.ok(s.pos.z > 0.5, `çömelik takıldı: ${s.pos.z}`);
  }
});

test('havada yatılmaz; istek inişte işler', () => {
  const w = new CollisionWorld();
  const s = createPlayerState();
  const cmd = createInputCmd();
  cmd.buttons = BTN.JUMP;
  run(s, cmd, w, 1);
  cmd.prone = true;
  run(s, cmd, w, 4);
  assert.ok(!s.grounded && !s.prone);
  run(s, cmd, w, sec(1.5));
  assert.ok(s.grounded && s.prone);
});

test('prone verilmeyen komut eski davranışı birebir korur', () => {
  const w = new CollisionWorld();
  const a = createPlayerState();
  const b = createPlayerState();
  const ca = createInputCmd();
  const cb = createInputCmd();
  delete cb.prone; // sunucunun çözdüğü komutta alan yok
  for (const [btn, my] of [[0, 1], [BTN.CROUCH, 1], [BTN.SPRINT, 1], [BTN.JUMP, 0.5]]) {
    ca.buttons = cb.buttons = btn;
    ca.moveY = cb.moveY = my;
    for (let i = 0; i < 40; i++) {
      stepPlayer(a, ca, w, TICK_DT);
      stepPlayer(b, cb, w, TICK_DT);
    }
  }
  assert.deepEqual({ ...a.pos }, { ...b.pos });
  assert.equal(a.proneT, 0);
});

test('isabet: yüzüstünde sapma ve dikey tepme azalır', () => {
  const sp = { hip: 2.6, perShot: 0.3, max: 6, recovery: 9, adsMult: 0.1, crouchMult: 0.8, moveMult: 1.7, airMult: 3 };
  const base = { adsT: 0, horizSpeed: 0, crouched: true, grounded: true };
  assert.ok(near(spreadDeg(sp, 0, { ...base, prone: true }), spreadDeg(sp, 0, base) * M.proneSpreadMult, 1e-9));
  const d = { recoil: { pattern: [[0.1, 1], [0.2, 1.1], [0, 1], [0.1, 1], [0, 1]], adsMult: 0.7, random: 0 } };
  const rng = { range: () => 0 };
  const a = recoilKick(d, 0, 0, true, rng, [0, 0]);
  const b = recoilKick(d, 0, 0, true, rng, [0, 0], true);
  assert.ok(near(b[0], a[0] * M.proneRecoilMult, 1e-9));
  assert.equal(b[1], a[1]);
});

// Girdi: aç/kapa çömelmede çift basış yatırır, tek basış çömelmeye kaldırır; çevrim içinde yatma yok
const fakeInput = () => {
  const st = { pressed: new Set(), down: new Set() };
  return {
    st,
    pressed: (a) => st.pressed.has(a),
    isDown: (a) => st.down.has(a),
  };
};
const tap = (I) => I.st.pressed.add('crouch');
const clear = (I) => I.st.pressed.clear();

test('çift çömelme (aç/kapa): ayakta → çömelik → yüzüstü → çömelik → ayakta', () => {
  const I = fakeInput();
  const S = { crouchMode: 'toggle' };
  const P = { crouchToggle: false, proneToggle: false, crouchTapAt: -10 };
  tap(I);
  updateStance(I, S, P, false, 100);
  clear(I);
  assert.ok(P.crouchToggle && !P.proneToggle);
  tap(I);
  updateStance(I, S, P, false, 100 + M.proneDoubleTapSec * 0.5);
  clear(I);
  assert.ok(P.proneToggle && P.crouchToggle, 'iki basış: yüzüstü');
  tap(I);
  updateStance(I, S, P, false, 102);
  clear(I);
  assert.ok(!P.proneToggle && P.crouchToggle, 'tek basış: çömelmeye');
  tap(I);
  updateStance(I, S, P, false, 102.1);
  clear(I);
  assert.ok(!P.proneToggle && !P.crouchToggle, 'hemen sonraki basış yeni çift sayılmaz: ayağa');
  // Yavaş iki basış yatırmaz
  tap(I);
  updateStance(I, S, P, false, 110);
  clear(I);
  tap(I);
  updateStance(I, S, P, false, 110 + M.proneDoubleTapSec + 0.1);
  assert.ok(!P.proneToggle && !P.crouchToggle);
});

test('çift çömelme (basılı tut) ve çevrim içi', () => {
  const I = fakeInput();
  const S = { crouchMode: 'hold' };
  const P = { crouchToggle: false, proneToggle: false, crouchTapAt: -10 };
  I.st.down.add('crouch');
  tap(I);
  updateStance(I, S, P, false, 5);
  clear(I);
  I.st.down.delete('crouch');
  updateStance(I, S, P, false, 5.1);
  assert.ok(!P.crouchToggle);
  I.st.down.add('crouch');
  tap(I);
  updateStance(I, S, P, false, 5.2);
  clear(I);
  I.st.down.delete('crouch');
  updateStance(I, S, P, false, 5.4);
  assert.ok(P.proneToggle, 'tuş bırakılınca da yatık kalır');
  // Çevrim içinde mandal hep kapalı
  const Q = { crouchToggle: false, proneToggle: true, crouchTapAt: -10 };
  updateStance(I, { crouchMode: 'toggle' }, Q, true, 9);
  assert.ok(!Q.proneToggle);
});
