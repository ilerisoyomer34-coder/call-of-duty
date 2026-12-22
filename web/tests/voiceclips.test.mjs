// Trendyol-TTS ses eşlemesi (src/voiceClips.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { voiceHash, normalizeLine, speakerKey, clipPath } from '../src/voiceClips.js';

test('metin özeti büyük/küçük harf, noktalama ve boşluk farkını yok sayar', () => {
  assert.equal(voiceHash('Anlaşıldı, siperdeyim!'), voiceHash('  anlaşıldı siperdeyim '));
  assert.notEqual(voiceHash('Siperdeyim'), voiceHash('Siper aldım'));
  assert.equal(normalizeLine('İLERİ!  Hadi'), 'ileri hadi');
});

test('konuşmacı: Alfa askeri operatörün sesi, Bora çağrı kodu, karargâh/pilot/düşman/sistem', () => {
  assert.match(speakerKey('Alfa-2 Kaya', 'squad'), /^op-/);
  assert.equal(speakerKey('Bora-3 Kartal', 'squad'), 'bora-3');
  assert.equal(speakerKey('YUVA', 'hq'), 'hq');
  assert.equal(speakerKey('PİLOT', 'mission'), 'pilot');
  assert.equal(speakerKey('Frost', 'enemy'), 'enemy');
  assert.equal(speakerKey('TELSİZ', 'system'), 'system');
});

test('hazır ses yolu: eşlemede varsa dosya, yoksa null', () => {
  const clips = { speakers: { hq: { [voiceHash('Bölge temiz.')]: 'assets/voice/hq/x.ogg' } } };
  assert.equal(clipPath('hq', 'bölge temiz', clips), 'assets/voice/hq/x.ogg');
  assert.equal(clipPath('pilot', 'bölge temiz', clips), null);
});
