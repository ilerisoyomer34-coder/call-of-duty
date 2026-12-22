// BlackOps silah paketi (tools/import-blackops.mjs → prepare-weapon-glb.mjs): ağ dizini sırası, sınıflar, modeller,
// lisans; marka yazısı/kaplama boyamaları dönüşüm tablosunda kalmalı (yeniden üretimde kaybolmasın)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { WEAPONS, WEAPON_ORDER } from '../src/config.js';
import META from '../src/data/weapons.json' with { type: 'json' };
import ASSETS from '../src/weaponAssets.json' with { type: 'json' };
import COMP from '../src/data/competitive.json' with { type: 'json' };
import { sightFor } from '../src/sights.js';

const PACK = ['usps', 'glock18', 'p250', 'fiveseven', 'tec9', 'mac10', 'mp9', 'ump45', 'p90', 'galil', 'famas', 'aug',
  'ssg08', 'nova', 'm249', 'karambit'];
const CATEGORY = { usps: 'secondary', glock18: 'secondary', p250: 'secondary', fiveseven: 'secondary', tec9: 'secondary',
  karambit: 'melee' };
const MAP = JSON.parse(readFileSync(new URL('../tools/weapon-glb-map.json', import.meta.url)));
const webFile = (file) => new URL(`../${file}`, import.meta.url);

test('paket ağ dizininin sonunda; eski silahların sırası kaymaz', () => {
  assert.deepEqual(WEAPON_ORDER.slice(-PACK.length), PACK);
  assert.equal(WEAPON_ORDER[WEAPON_ORDER.length - PACK.length - 1], 'huntsman');
});

for (const id of PACK) test(`${id}: tanım, katalog, nişangâh ve model`, () => {
  const w = WEAPONS[id], meta = META[id], asset = ASSETS[w.asset];
  assert.equal(w.id, id);
  assert.equal(w.category, CATEGORY[id] || 'primary');
  assert.equal(w.model, 'glb');
  assert.ok(meta.displayName && meta.altName && meta.type, 'katalog satırı');
  assert.notEqual(meta.altName, meta.displayName === 'Karambit' ? null : meta.displayName, 'kurgusal ad gerçek addan farklı');
  assert.equal(meta.unlockCost, 0);
  assert.ok(w.damage > 0 && w.rpm > 0);
  if (w.category !== 'melee') {
    assert.ok(w.reserveStart >= w.magSize, 'yedek en az bir şarjör');
    assert.ok(sightFor(id).kind !== 'none', 'nişan alınabilir');
    assert.ok(COMP.prices.weapons[id] || w.category === 'secondary', 'rekabetçide fiyatı var');
  } else assert.equal(sightFor(id).kind, 'none');
  const file = readFileSync(webFile(asset.file));
  assert.equal(file.toString('ascii', 0, 4), 'glTF');
  if (w.category !== 'melee') assert.ok(asset.points.muzzle, 'namlu noktası');
  if (w.reloadType === 'mag' && w.category !== 'melee') assert.ok(asset.parts.includes('mag'), 'şarjör ayrı parça');
  if (w.pump) assert.ok(asset.parts.includes('pump'), 'pompa ayrı parça');
  for (const maps of Object.values(asset.materials || {})) for (const tex of Object.values(maps)) assert.ok(existsSync(webFile(tex)), `${tex} yok`);
  assert.match(asset.credit.license, /CC-BY-4\.0/);
  assert.ok(asset.credit.author && asset.credit.source);
});

test('kaplama deseni ve marka yazısı boyamaları dönüşüm tablosunda', () => {
  assert.ok(MAP.usps.textures['0'].plain, 'USP kaplaması düz boya');
  assert.ok(MAP.ssg08.textures['0'].plain && MAP.ssg08.textures['1'].plain, 'SSG 08 kaplaması düz boya');
  assert.ok(MAP.karambit.textures['1'].plain, 'Karambit kaplaması düz boya');
  for (const id of ['galil', 'fiveseven', 'mp9']) assert.ok(Object.values(MAP[id].textures).some((t) => t.paint?.length), `${id} yazıları`);
});

test('karambit bıçak gibi: yakın dövüş hasarı ve elde taşınır', () => {
  assert.equal(WEAPONS.karambit.category, 'melee');
  assert.ok(WEAPONS.karambit.melee && WEAPONS.karambit.range > 1.5);
});
