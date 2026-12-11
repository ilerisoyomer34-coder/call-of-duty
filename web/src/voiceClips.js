// Trendyol-TTS sesleri (kullanıcı isteği "Türkçe konuşsunlar, Trendyol-TTS kullan"): telsiz satırı için hazır ses
// dosyası ya da sunucunun canlı seslendirmesi. Model GPU ister; kullanıcının bilgisayarında üretilir
// (Sesleri-Uret, Docs/TTS_TR.md). Hiçbiri yoksa radioVoice.js tarayıcının Türkçe sesine düşer.
// Saf kısım (voiceHash, speakerKey, clipPath) Node testinde de çalışır.
import SQUAD from './data/squad.json' with { type: 'json' };
import SUPPORT from './data/support.json' with { type: 'json' };
import CLIPS from './data/voiceClips.json' with { type: 'json' };

// Metin özeti (FNV-1a, 32 bit): büyük/küçük harf, boşluk ve noktalama farkı aynı satırı ayırmasın.
// tools/tts-lines.mjs ve Python üretici aynı kuralı kullanır (normalizeLine)
export function normalizeLine(text) {
  return String(text || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function voiceHash(text) {
  const s = normalizeLine(text);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Konuşmacı anahtarı: Alfa askeri seçilen operatörün kimliği (ses operatörün), Bora askeri çağrı kodu,
// karargâh/pilot/düşman/sistem sabit
export function speakerKey(who, kind) {
  const w = String(who || '');
  const m = SQUAD.members.find((x) => w === x.callsign || w.startsWith(`${x.callsign} `) || (x.name && w.includes(x.name)));
  if (m) return `op-${m.operator || m.callsign.toLowerCase()}`;
  const b = SUPPORT.members.find((x) => w.startsWith(x.callsign) || (x.name && w.includes(x.name)));
  if (b) return b.callsign.toLowerCase();
  if (kind === 'enemy' || kind === 'warn') return 'enemy';
  const up = w.toLocaleUpperCase('tr-TR');
  if (up.startsWith('YUVA') || up.startsWith('KARARGÂH')) return 'hq';
  if (up.startsWith('PİLOT') || up.startsWith('ŞAHİN')) return 'pilot';
  return 'system';
}

// Pakette hazır ses dosyası varsa yolu (assets/voice/<konuşmacı>/<özet>.ogg)
export function clipPath(speaker, text, clips = CLIPS) {
  return clips.speakers?.[speaker]?.[voiceHash(text)] || null;
}

export const clipCount = () => Object.values(CLIPS.speakers || {}).reduce((n, s) => n + Object.keys(s).length, 0);
