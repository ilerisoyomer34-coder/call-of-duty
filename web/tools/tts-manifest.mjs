// assets/voice/<konuşmacı>/<özet>.ogg dosyalarından src/data/voiceClips.json (oyun hazır sesi buradan bulur).
// Kullanım: node tools/tts-manifest.mjs (Sesleri-Uret üretimden sonra çağırır)
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'assets/voice');
const file = join(root, 'src/data/voiceClips.json');
const old = JSON.parse(readFileSync(file, 'utf8'));
const speakers = {};
let n = 0;
if (existsSync(dir)) {
  for (const s of readdirSync(dir).sort()) {
    const sub = join(dir, s);
    let files = [];
    try {
      files = readdirSync(sub).filter((f) => /^[0-9a-f]{8}\.ogg$/.test(f)).sort();
    } catch {
      continue;
    }
    if (!files.length) continue;
    speakers[s] = Object.fromEntries(files.map((f) => [f.slice(0, 8), `assets/voice/${s}/${f}`]));
    n += files.length;
  }
}
writeFileSync(file, `${JSON.stringify({ _doc: old._doc, model: n ? 'Trendyol/Trendyol-TTS' : '', speakers }, null, 2)}\n`);
console.log(`${n} ses, ${Object.keys(speakers).length} konuşmacı → src/data/voiceClips.json`);
