// Grafik belleği koruması (src/gpuGuard.js → resolveTextureCap): doku sınırı ayardan, cihazdan, bellekten ve bağlam
// kaybı kademesinden
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTextureCap, TEXTURE_CAPS } from '../src/gpuGuard.js';
import { RENDER, GPU } from '../src/config.js';

const cap = (o) => resolveTextureCap({ quality: 'high', touch: false, ...o }, RENDER);

test('otomatik: masaüstünde kaliteye göre, telefonda dokunmatik sınırı', () => {
  assert.equal(cap({}), RENDER.textureCap.high);
  assert.equal(cap({ quality: 'low' }), RENDER.textureCap.low);
  assert.equal(cap({ touch: true }), RENDER.touchTextureCap);
});

test('otomatik: belleği az cihazda küçük dokular', () => {
  assert.equal(cap({ memoryGb: 8 }), RENDER.textureCap.high);
  assert.equal(cap({ memoryGb: 4 }), 1024);
  assert.equal(cap({ memoryGb: 2 }), 512);
  // Bilinmeyen bellek (Safari/Firefox deviceMemory vermez) sınır koymaz
  assert.equal(cap({ memoryGb: 0 }), RENDER.textureCap.high);
});

test('elle seçilen kalite cihaz belleğini aşar', () => {
  assert.equal(cap({ setting: 'ultra', memoryGb: 2 }), 0);
  assert.equal(cap({ setting: 'high', touch: true }), TEXTURE_CAPS.high);
  assert.equal(cap({ setting: 'low' }), 512);
});

test('bağlam kaybı kademesi her ayarı aşağı çeker, kademe sınırlı', () => {
  assert.equal(cap({ safeLevel: 1 }), GPU.safeCaps[0]);
  assert.equal(cap({ setting: 'ultra', safeLevel: 2 }), GPU.safeCaps[1]);
  assert.equal(cap({ setting: 'low', safeLevel: 1 }), 512); // zaten küçükse büyümez
  assert.equal(cap({ safeLevel: 9 }), GPU.safeCaps[GPU.safeCaps.length - 1]);
});
