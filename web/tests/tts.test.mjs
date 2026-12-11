// Trendyol-TTS köprüsü (server/tts.js): sahte Python süreciyle satır → önbellek dosyası → aynı satır diskten
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createTts, TTS_SPEAKERS } from '../server/tts.js';

function fakeSpawn(calls) {
  return () => {
    const p = new EventEmitter();
    p.stdout = new EventEmitter();
    p.stdout.setEncoding = () => {};
    p.stderr = new EventEmitter();
    p.kill = () => {};
    p.stdin = {
      write(line) {
        const m = JSON.parse(line);
        calls.push(m);
        mkdirSync(dirname(m.file), { recursive: true });
        writeFileSync(m.file, Buffer.from(`RIFF-${m.text}`));
        setImmediate(() => p.stdout.emit('data', `${JSON.stringify({ id: m.id, ok: true })}\n`));
      },
    };
    setImmediate(() => p.stdout.emit('data', '{"ready":true,"device":"cuda"}\n'));
    return p;
  };
}

test('canlı seslendirme: hazır olunca üretir, aynı satırı ikinci kez diskten verir, bilinmeyen konuşmacıyı reddeder', async () => {
  const calls = [];
  const dir = mkdtempSync(join(tmpdir(), 'tts-'));
  const tts = createTts({ config: { tts: { enabled: true, python: 'python', cacheDir: dir, timeoutMs: 2000 } }, log: () => {}, spawnFn: fakeSpawn(calls) });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.ok(tts.available);
  assert.ok(TTS_SPEAKERS.has('hq'));
  const a = await tts.speak('hq', 'Bölge temiz, tahliyeye geçin.');
  assert.equal(String(a), 'RIFF-Bölge temiz, tahliyeye geçin.');
  await tts.speak('hq', 'bölge temiz tahliyeye geçin');
  assert.equal(calls.length, 1, 'aynı satır önbellekten');
  await assert.rejects(() => tts.speak('hacker', 'x'), /bad_speaker/);
  tts.close();
});

test('TTS_PYTHON yoksa köprü kapalı', () => {
  assert.equal(createTts({ config: { tts: { enabled: false } }, log: () => {} }), null);
});
