// Sesli telsiz: telsizden geçen her satır (tim, karargâh, pilot, düşman telsizi, yapay zekâ cevabı) konuşanın
// sesiyle okunur. Tarayıcının Türkçe sesleri (speechSynthesis); birden çok ses varsa her konuşmacı ayrı ses, yoksa
// ayrı perde/hız. Satırlar sırayla (bir anda tek ses); acil satır (el bombası uyarısı) okunmakta olanı keser.
// Her satırın başında ve sonunda bas-konuş cızırtısı, konuşma boyunca hafif parazit (audio.js → radio kanalı).
// Oyun sesi kapalıyken de duyulur (kullanıcı isteği: telsiz sesli gelsin); kendi anahtarı ve düzeyi Ayarlar'da.
// Komutanın kendi sözü okunmaz. Saf yardımcılar (sayable, profileFor, rankVoices) testte denenir.
// Önce Trendyol-TTS sesi denenir (voiceClips.js): pakette hazır dosya, yoksa bağlı sunucunun canlı seslendirmesi;
// ikisi de yoksa ya da gelmezse tarayıcının Türkçe sesi.
import SQUAD from './data/squad.json' with { type: 'json' };
import { RADIO_VOICE as RV } from './config.js';
import { speakerKey, clipPath, clipCount, voiceHash } from './voiceClips.js';

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

const NUMBER_WORDS = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu;

// Ekrandaki satırı okunur metne çevir: simgeler atılır, çağrı kodu ve birimler söylenir, büyük harfli kelime
// (YUVA, HEDEF) harf harf okunmasın diye ilk harfi büyük yazılır
export function sayable(text, maxChars = RV.maxChars) {
  let t = String(text || '')
    .replace(EMOJI, '')
    .replace(/[\[\]{}<>*_#|~^]/g, ' ')
    .replace(/\b(Alfa|Alpha)[-\s]?(\d)\b/gi, (_, a, d) => `Alfa ${NUMBER_WORDS[+d] || d}`)
    .replace(/(\d+(?:[.,]\d+)?)\s?m\b/g, '$1 metre')
    .replace(/(\d+(?:[.,]\d+)?)\s?km\b/g, '$1 kilometre')
    .replace(/(\d+)\s?KR\b/g, '$1 kredi')
    .replace(/\s*(→|->)\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
  t = t.replace(/(^|[^\p{L}])(\p{Lu}{3,})(?=$|[^\p{L}])/gu, (_, pre, w) => pre + w.charAt(0) + w.slice(1).toLocaleLowerCase('tr-TR'));
  if (t.length > maxChars) {
    const cut = t.slice(0, maxChars);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    t = end > maxChars * 0.5 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
  }
  return t;
}

// Konuşmacının ses ayarı: asker (squad.json sırası 0–2, kendi perde/hızı), karargâh, pilot, düşman, sistem
export function profileFor(who, kind) {
  const i = SQUAD.members.findIndex((m) => who && (who === m.callsign || who.startsWith(`${m.callsign} `) || who.includes(m.name)));
  if (i >= 0) {
    const v = SQUAD.members[i].voice || {};
    return { pitch: v.pitch ?? 1, rate: v.rate ?? 1, slot: i };
  }
  if (kind === 'enemy' || kind === 'warn') return RV.speakers.enemy;
  const key = Object.keys(RV.speakers).find((k) => who && who.toLocaleUpperCase('tr-TR').startsWith(k));
  return key ? RV.speakers[key] : RV.speakers.system;
}

// Türkçe sesler kaliteye göre: adında "Natural"/"Google" geçen önce, yerel (cihazda) olan eşitlikte önce
export function rankVoices(voices, prefer = RV.prefer) {
  const score = (v) => {
    const n = (v.name || '').toLowerCase();
    const p = prefer.findIndex((k) => n.includes(k));
    return (p < 0 ? 0 : prefer.length - p) * 2 + (v.localService ? 1 : 0);
  };
  return voices.filter((v) => /^tr(\b|[-_])/i.test(v.lang || '')).sort((a, b) => score(b) - score(a));
}

export class RadioVoice {
  constructor(game) {
    this.game = game;
    this.queue = []; // { text, profile, urgent, who }
    this.current = null; // { u, endAt, who }
    this.gapT = 0;
    this.voices = [];
    this.listeners = new Set(); // durum değişince (konuşma kipi mikrofonu bununla açıp kapatır)
    this.supported = speechSupported();
    if (!this.supported) return;
    const load = () => (this.voices = rankVoices(speechSynthesis.getVoices()));
    load();
    speechSynthesis.addEventListener?.('voiceschanged', load);
  }

  // iOS Safari konuşmayı, bir dokunuşun içinde başlamış bir satır olmadan hiç okumaz (oyunun satırları döngüden
  // gelir); Chrome da etkileşimsiz sayfada okumaz. İlk etkileşimde sessiz bir satır okutulur (main.js)
  unlock() {
    if (!this.supported || this.unlocked) return;
    this.unlocked = true;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    } catch {
      this.unlocked = false;
    }
  }

  // Hazır ya da sunucudan gelen insan sesi kullanılabilir mi (Trendyol-TTS)
  get neural() {
    return clipCount() > 0 || !!this.game.social?.ttsReady;
  }

  get enabled() {
    return (this.supported || this.neural) && this.game.settings.radioVoice !== false;
  }

  get speaking() {
    return !!this.current;
  }

  get busy() {
    return !!this.current || this.queue.length > 0;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this);
  }

  // who: ekrandaki konuşan ("Alfa-2 Kaya", "YUVA"); kind: telsiz satırının türü. force: ayar kapalıyken de oku
  // (sesli soruya cevap). urgent: okunanı keser, sıranın başına geçer
  say(who, text, { kind = null, urgent = false, force = false } = {}) {
    if (kind === 'player' || (!this.supported && !this.neural)) return false;
    if (!this.enabled && !force) return false;
    const line = sayable(text);
    if (!line) return false;
    const item = { text: line, profile: profileFor(who, kind), urgent: !!urgent, who, speaker: speakerKey(who, kind), speech: false };
    if (urgent) {
      this.queue.unshift(item);
      if (this.current) this.stopCurrent();
    } else {
      this.queue.push(item);
      // Sıra uzadıysa en eski acil olmayan atılır
      while (this.queue.length > RV.maxQueue) {
        const i = this.queue.findIndex((q) => !q.urgent);
        this.queue.splice(i >= 0 ? i : 0, 1);
      }
    }
    if (!this.current) this.next();
    return true;
  }

  next() {
    if (this.current || this.gapT > 0) return;
    const item = this.queue.shift();
    if (!item) {
      this.emit();
      return;
    }
    // Trendyol-TTS: hazır dosya ya da sunucu; gelmezse satır tarayıcı sesine düşer (item.speech)
    if (!item.speech) {
      const path = clipPath(item.speaker, item.text);
      if (path || this.game.social?.ttsReady) {
        this.playAudio(item, path);
        return;
      }
    }
    if (!this.supported) {
      this.next();
      return;
    }
    let u;
    try {
      u = new SpeechSynthesisUtterance(item.text);
    } catch {
      this.queue.length = 0;
      return;
    }
    u.lang = 'tr-TR';
    u.pitch = item.profile.pitch;
    u.rate = item.profile.rate;
    u.volume = Math.max(0, Math.min(1, this.game.settings.radioVolume ?? 1));
    const v = this.voices.length ? this.voices[item.profile.slot % this.voices.length] : null;
    if (v) u.voice = v;
    const cur = { u, who: item.who, endAt: performance.now() + (RV.watchdog.base + item.text.length * RV.watchdog.perChar / Math.max(0.5, u.rate)) * 1000 };
    this.current = cur;
    const done = () => {
      if (this.current !== cur) return;
      this.current = null;
      this.game.audio.radioKey?.(false);
      this.game.audio.radioHiss?.(false);
      this.gapT = RV.gapSec;
      this.emit();
    };
    u.onend = done;
    u.onerror = done;
    this.game.audio.radioKey?.(true);
    this.game.audio.radioHiss?.(true);
    try {
      // Arka plandan dönünce ya da kesintiden sonra okuma "duraklatılmış" kalabiliyor (Chrome, iOS)
      speechSynthesis.resume?.();
      speechSynthesis.speak(u);
    } catch {
      done();
    }
    this.emit();
  }

  // İnsan sesi (Trendyol-TTS): tamponu yükle/çöz, telsiz süzgeciyle çal; olmazsa tarayıcı sesine düş
  playAudio(item, path) {
    const g = this.game;
    const cur = { who: item.who, endAt: performance.now() + (RV.ttsTimeoutSec + 2) * 1000, clip: null, ctl: null };
    this.current = cur;
    g.audio.radioKey?.(true);
    g.audio.radioHiss?.(true);
    this.emit();
    const fail = () => {
      if (this.current !== cur) return;
      this.current = null;
      g.audio.radioHiss?.(false);
      item.speech = true;
      this.queue.unshift(item);
      this.next();
    };
    this.loadBuffer(item, path, cur).then((buf) => {
      if (this.current !== cur) return;
      if (!buf) return fail();
      cur.endAt = performance.now() + (buf.duration + 1.5) * 1000;
      cur.clip = g.audio.playRadioClip(buf, g.settings.radioVolume ?? 1, () => this.finish(cur));
      if (!cur.clip) fail();
    }, fail);
  }

  async loadBuffer(item, path, cur) {
    const key = `${item.speaker}|${voiceHash(item.text)}`;
    const cache = (this.buffers ||= new Map());
    if (cache.has(key)) {
      const b = cache.get(key);
      cache.delete(key);
      cache.set(key, b); // en son kullanılan sona
      return b;
    }
    let bytes;
    // assets.js yalnız tarayıcıda (Node testleri bu modülü three'siz yükler)
    if (path) bytes = await (await import('./assets.js')).readBinary(path);
    else {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      cur.ctl = ctl;
      const timer = setTimeout(() => ctl?.abort(), RV.ttsTimeoutSec * 1000);
      try {
        bytes = await this.game.social.tts(item.speaker, item.text, ctl?.signal);
      } finally {
        clearTimeout(timer);
      }
    }
    const buf = await this.game.audio.decode(bytes);
    cache.set(key, buf);
    while (cache.size > RV.clipCache) cache.delete(cache.keys().next().value);
    return buf;
  }

  finish(cur) {
    if (this.current !== cur) return;
    this.current = null;
    this.game.audio.radioKey?.(false);
    this.game.audio.radioHiss?.(false);
    this.gapT = RV.gapSec;
    this.emit();
  }

  stopCurrent() {
    const cur = this.current;
    if (!cur) return;
    this.current = null;
    if (cur.clip || cur.ctl || cur.u === undefined) {
      cur.clip?.stop();
      cur.ctl?.abort();
    } else {
      try {
        speechSynthesis.cancel();
      } catch {
        /* yok */
      }
    }
    this.game.audio.radioHiss?.(false);
  }

  // Menü, duraklatma ya da görev sonu: sıra ve okunan satır biter
  cancel() {
    this.queue.length = 0;
    this.stopCurrent();
    this.gapT = 0;
    this.emit();
  }

  update(dt) {
    if (this.gapT > 0) this.gapT -= dt;
    if (this.current && performance.now() > this.current.endAt) {
      // Bitiş olayı gelmedi (tarayıcı hatası): satır bitmiş sayılır
      this.stopCurrent();
      this.gapT = RV.gapSec;
      this.emit();
    }
    if (!this.current && this.gapT <= 0 && this.queue.length) this.next();
  }
}
