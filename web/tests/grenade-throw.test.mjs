// CODM tarzı bomba atışı (weapons.js → updateCooking, cancelThrow, cookOff, throwBackTarget/startThrowBack)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerWeapons } from '../src/weapons.js';
import { GRENADE, GRENADE_THROW } from '../src/config.js';

function makeGame({ touch = false } = {}) {
  const spawned = [];
  const events = [];
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  camera.updateMatrixWorld();
  const g = {
    camera,
    net: null,
    cheats: {},
    stats: { grenades: 0 },
    input: { touch: { active: touch } },
    audio: { mech() {} },
    events: { emit: (...a) => events.push(a) },
    player: { pos: new THREE.Vector3(0, 0, 0), vel: new THREE.Vector3(), alive: true, down: false, stopSprint() {} },
    grenades: {
      list: [],
      spawn(pos, vel, fuse, owner, kind = 'frag') {
        const n = { pos: pos.clone(), vel: vel.clone(), fuse, owner, kind };
        spawned.push(n);
        return n;
      },
      remove(n) {
        const i = this.list.indexOf(n);
        if (i >= 0) this.list.splice(i, 1);
      },
    },
  };
  const W = new PlayerWeapons(g);
  W.reset({ weapons: { ak74: null }, grenades: 3 });
  W.state = 'idle';
  return { g, W, spawned, events };
}

// Basılı tuşları ve bu karede basılanları taşıyan sahte girdi
const inp = (down = [], pressed = []) => ({ isDown: (a) => down.includes(a), pressed: (a) => pressed.includes(a), released: () => false });

test('basılı tut pişirir, bırakınca kalan fitille atar', () => {
  const { W, spawned } = makeGame();
  assert.ok(W.startThrow('frag', 'grenade'));
  for (let i = 0; i < 60; i++) W.updateCooking(1 / 60, inp(['grenade']));
  assert.equal(W.state, 'cooking');
  assert.ok(Math.abs(W.fuseLeft() - (GRENADE.fuse - 1)) < 1e-6);
  W.updateCooking(1 / 60, inp());
  assert.equal(W.state, 'throwing');
  assert.equal(spawned.length, 1);
  assert.ok(Math.abs(spawned[0].fuse - (GRENADE.fuse - 1 - 1 / 60)) < 1e-6, 'pişirilen süre fitilden düşer');
  assert.equal(W.grenades, 2);
});

test('fitil elde biterse bomba elde patlar ve envanterden düşer', () => {
  const { W, spawned, events } = makeGame();
  W.startThrow('frag', 'grenade');
  for (let t = 0; t < GRENADE.fuse + 0.1; t += 1 / 30) W.updateCooking(1 / 30, inp(['grenade']));
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].fuse, 0);
  assert.ok(spawned[0].pos.distanceTo(new THREE.Vector3(0, 1.6, 0)) < 1, 'patlama oyuncunun elinde');
  assert.equal(W.grenades, 2);
  assert.ok(events.some(([n, t]) => n === 'message' && /ELİNDE/.test(t)));
});

test('İPTAL bombayı cebe koyar: atış yok, envanter aynı', () => {
  const { W, spawned } = makeGame();
  W.startThrow('frag', 'grenade');
  W.updateCooking(0.5, inp(['grenade']));
  W.updateCooking(1 / 60, inp(['grenade'], ['throwCancel']));
  assert.equal(W.state, 'equipping');
  assert.equal(spawned.length, 0);
  assert.equal(W.grenades, 3);
});

test('dokunmatikte kısa dokunuş bombayı hazırda tutar, AT (ateş) atar', () => {
  const { W, spawned } = makeGame({ touch: true });
  W.startThrow('frag', 'grenade');
  W.stateT = GRENADE_THROW.tapSec / 2;
  W.updateCooking(1 / 60, inp());
  assert.equal(W.state, 'cooking');
  assert.equal(W.nadeLatched, true);
  W.updateCooking(1 / 60, inp());
  assert.equal(W.state, 'cooking', 'hazırda bekler');
  W.updateCooking(1 / 60, inp([], ['fire']));
  assert.equal(W.state, 'throwing');
  assert.equal(spawned.length, 1);
});

test('dokunmatikte uzun basış bırakınca atar', () => {
  const { W, spawned } = makeGame({ touch: true });
  W.startThrow('frag', 'grenade');
  W.stateT = GRENADE_THROW.tapSec + 0.1;
  W.updateCooking(1 / 60, inp());
  assert.equal(W.state, 'throwing');
  assert.equal(spawned.length, 1);
});

test('dibindeki düşman bombası geri atılır: kalan fitil işler, envanterden düşmez, sahibi oyuncu', () => {
  const { g, W, spawned } = makeGame();
  W.grenades = 0;
  const far = { kind: 'frag', owner: 'enemy', fuse: 2, pos: new THREE.Vector3(6, 0.05, 0) };
  const near = { kind: 'frag', owner: 'enemy', fuse: 2, pos: new THREE.Vector3(1.2, 0.05, 0.5) };
  const mine = { kind: 'frag', owner: 'player', fuse: 2, pos: new THREE.Vector3(0.3, 0.05, 0) };
  g.grenades.list.push(far, near, mine);
  assert.equal(W.throwBackTarget(), near);
  assert.ok(W.startThrowBack(near));
  assert.equal(g.grenades.list.includes(near), false, 'yerden alındı');
  W.updateCooking(0.5, inp(['grenade']));
  assert.ok(Math.abs(W.fuseLeft() - 1.5) < 1e-6);
  W.updateCooking(1 / 60, inp());
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].owner, 'player');
  assert.ok(Math.abs(spawned[0].fuse - (1.5 - 1 / 60)) < 1e-6);
  assert.equal(W.grenades, 0);
});

test('geri atılan bomba elde patlarsa kendi bombamız harcanmaz; yere düşünce kalan fitille düşer', () => {
  const { g, W, spawned } = makeGame();
  const near = { kind: 'frag', owner: 'enemy', fuse: 0.4, pos: new THREE.Vector3(0.5, 0.05, 0) };
  g.grenades.list.push(near);
  W.startThrowBack(near);
  for (let i = 0; i < 30; i++) W.updateCooking(1 / 60, inp(['grenade']));
  assert.equal(spawned.at(-1).fuse, 0);
  assert.equal(W.grenades, 3);

  const b = makeGame();
  b.W.startThrow('frag', 'grenade');
  b.W.updateCooking(1, inp(['grenade']));
  b.W.dropCooked();
  assert.equal(b.W.state, 'idle');
  assert.equal(b.spawned.length, 1);
  assert.ok(Math.abs(b.spawned[0].fuse - (GRENADE.fuse - 1)) < 1e-6);
  assert.equal(b.W.grenades, 2);
});

test('çevrim içinde geri atış yok ve pişirme fitili kısaltmaz', () => {
  const { g, W } = makeGame();
  g.net = { onThrow() {} };
  g.grenades.list.push({ kind: 'frag', owner: 'enemy', fuse: 2, pos: new THREE.Vector3(0.5, 0.05, 0) });
  assert.equal(W.throwBackTarget(), null);
  W.startThrow('frag', 'grenade');
  W.updateCooking(1, inp(['grenade']));
  assert.equal(W.fuseLeft(), Infinity);
});
