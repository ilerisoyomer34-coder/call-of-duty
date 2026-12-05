// Operatör seçimi (src/operators.js, data/operators.json): kayıt düzeltme, yer değiştirme, tim adları, ağ kimliği
import { test } from 'node:test';
import assert from 'node:assert/strict';
import OPS from '../src/data/operators.json' with { type: 'json' };
import SQUAD from '../src/data/squad.json' with { type: 'json' };
import CHARS from '../src/characterAssets.json' with { type: 'json' };
import { OPERATORS, resolveChoice, pickPlayer, pickSquad, applySquad, sleeveColor } from '../src/operators.js';
import { parseCommand } from '../src/commandParser.js';
import { sanitizeReply } from '../shared/ai/radio.js';
import { validOperator, OPERATOR_IDS } from '../shared/sim/operators.js';

test('veri: kimlikler ve soyadlar eşsiz, modeller var, adlar dolu', () => {
  assert.equal(new Set(OPERATORS.map((o) => o.id)).size, OPERATORS.length);
  assert.equal(new Set(OPERATORS.map((o) => o.last)).size, OPERATORS.length, 'telsizde soyadla çağrılır');
  for (const o of OPERATORS) {
    assert.ok(o.first && o.last && o.unit && o.specialty && o.bio, o.id);
    assert.ok(CHARS[o.model], `${o.id}: ${o.model} modeli`);
    assert.match(o.sleeve, /^#[0-9a-f]{6}$/i);
  }
  assert.deepEqual(OPS.squad.map((id) => OPERATORS.find((o) => o.id === id).last), SQUAD.members.map((m) => m.name), 'varsayılan tim eskisiyle aynı');
  assert.ok(!OPS.squad.includes(OPS.player));
  assert.deepEqual(OPERATOR_IDS, OPERATORS.map((o) => o.id));
});

test('kayıt düzeltme: bilinmeyen, yinelenen ve oyuncuyla aynı yuva varsayılana ya da boş operatöre', () => {
  assert.deepEqual(resolveChoice(null, null), { player: OPS.player, squad: OPS.squad });
  const c = resolveChoice('demir', ['demir', 'yok', 'kaya']);
  assert.equal(c.player, 'demir');
  assert.equal(new Set([c.player, ...c.squad]).size, 4);
  assert.equal(c.squad[2], 'kaya');
  assert.equal(c.squad.length, SQUAD.members.length);
});

test('oyuncu timdeki operatörü seçerse yer değiştirirler; tim yuvaları kendi aralarında değişir', () => {
  const c0 = resolveChoice(null, null);
  const c1 = pickPlayer(c0, 'kaya');
  assert.equal(c1.player, 'kaya');
  assert.deepEqual(c1.squad, ['demir', OPS.player, 'yildiz']);
  const c2 = pickSquad(c1, 0, 'yildiz');
  assert.deepEqual(c2.squad, ['yildiz', OPS.player, 'demir']);
  assert.deepEqual(pickSquad(c2, 1, 'kaya'), c2, 'oyuncunun kendisi tim yuvasına konmaz');
  const c3 = pickSquad(c2, 2, 'sezer');
  assert.deepEqual(c3.squad, ['yildiz', OPS.player, 'sezer']);
});

test('uygulanan tim: adlar, model ve ses squad.json yuvalarına; ayrıştırıcı ve yapay zekâ yeni soyadı tanır', () => {
  try {
    applySquad(['sezer', 'kaya', 'ucar']);
    assert.equal(SQUAD.members[0].name, 'Sezer');
    assert.equal(SQUAD.members[0].first, 'Hakan');
    assert.equal(SQUAD.members[0].model, 'soldier');
    assert.equal(SQUAD.members[0].role, 'rifleman', 'rol yuvanın');
    assert.equal(SQUAD.members[0].callsign, 'Alfa-1');
    assert.deepEqual(parseCommand('Sezer oraya git').addressees, ['Alfa-1']);
    assert.deepEqual(parseCommand('Hakan bekle').addressees, ['Alfa-1']);
    assert.deepEqual(parseCommand('Uçar ve Kaya siper alın').addressees.sort(), ['Alfa-2', 'Alfa-3']);
    // Eski soyad artık kimseyi çağırmaz
    assert.equal(parseCommand('Demir oraya git').explicitAddressees, false);
    const r = sanitizeReply({ speaker: 'Alfa-1', reply: 'Tamam', actions: [{ command: 'FOLLOW', to: ['Sezer'], reference: 'none', clock: 0, distance: 0 }] });
    assert.deepEqual(r.actions[0].addressees, ['Alfa-1']);
  } finally {
    applySquad(OPS.squad);
  }
  assert.equal(SQUAD.members[0].name, 'Demir');
  assert.deepEqual(parseCommand('Demir oraya git').addressees, ['Alfa-1']);
});

test('ağ: yalnız bilinen operatör kabul edilir; kol rengi sayı', () => {
  assert.equal(validOperator('aydin'), 'aydin');
  assert.equal(validOperator('<script>'), '');
  assert.equal(validOperator(undefined), '');
  assert.equal(sleeveColor('tekin'), 0x5c5d5f);
  assert.equal(sleeveColor('yok'), 0xffffff);
});
