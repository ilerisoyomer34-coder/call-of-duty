// Trendyol-TTS canlı seslendirme köprüsü (kullanıcı isteği "Türkçe konuşsunlar, Trendyol-TTS kullan"). Model
// (VoxCPM2 tabanlı, ~2 milyar parametre) GPU ister: kullanıcının bilgisayarında, Sesleri-Uret'in kurduğu sanal
// ortamda kalıcı bir Python süreci (tools/tts/trendyol_tts.py serve) çalışır. Node satırı JSON olarak yollar,
// Python sesi önbellek klasörüne yazar, Node dosyayı oyuna verir. Aynı satır ikinci kez sorulursa diskten gelir.
// Python yoksa ya da çökerse köprü kapanır (oyun hazır seslere / tarayıcı sesine düşer).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { voiceHash } from '../src/voiceClips.js';
import VOICES from '../tools/tts/voices.json' with { type: 'json' };

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, '..', 'tools', 'tts', 'trendyol_tts.py');
export const TTS_SPEAKERS = new Set(Object.keys(VOICES.speakers));

export class TtsError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function createTts({ config, log, spawnFn = spawn }) {
  const C = config.tts || {};
  if (!C.enabled || !C.python) return null;
  mkdirSync(C.cacheDir, { recursive: true });
  let proc = null;
  let buf = '';
  let seq = 0;
  let ready = false;
  let dead = false;
  const pending = new Map(); // id → { resolve, reject, timer }
  const inflight = new Map(); // dosya → Promise (aynı satır aynı anda iki kez üretilmesin)

  const start = () => {
    try {
      proc = spawnFn(C.python, [SCRIPT, 'serve', '--cache', C.cacheDir], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      dead = true;
      log('tts başlatılamadı', e?.message);
      return;
    }
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        if (m.ready) {
          ready = true;
          log('Trendyol-TTS hazır', m.device || '');
          continue;
        }
        const p = pending.get(m.id);
        if (!p) continue;
        pending.delete(m.id);
        clearTimeout(p.timer);
        if (m.ok) p.resolve(m.file);
        else p.reject(new TtsError('tts_error'));
      }
    });
    proc.stderr.on('data', () => {}); // model yükleme günlüğü (sessiz)
    proc.on('exit', (code) => {
      ready = false;
      dead = true;
      log('Trendyol-TTS kapandı', code);
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(new TtsError('tts_off'));
      }
      pending.clear();
    });
  };
  start();

  const request = (speaker, text, file) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new TtsError('tts_timeout'));
      }, C.timeoutMs);
      pending.set(id, { resolve, reject, timer });
      proc.stdin.write(`${JSON.stringify({ id, speaker, text, file })}\n`);
    });

  return {
    get available() {
      return ready && !dead;
    },
    // Satırın sesi (WAV baytları). speaker: tools/tts/voices.json anahtarı
    async speak(speaker, text) {
      if (!TTS_SPEAKERS.has(speaker)) throw new TtsError('bad_speaker');
      const file = join(C.cacheDir, speaker, `${voiceHash(text)}.wav`);
      if (existsSync(file)) return readFileSync(file);
      if (!ready || dead) throw new TtsError('tts_off');
      if (!inflight.has(file)) inflight.set(file, request(speaker, text, file).finally(() => inflight.delete(file)));
      await inflight.get(file);
      return readFileSync(file);
    },
    close() {
      dead = true;
      try {
        proc?.kill();
      } catch {
        /* kapalı */
      }
    },
  };
}
