// Trendyol-TTS ile önceden seslendirilecek telsiz satırları → tools/tts/lines.json (konuşmacı → satırlar).
// Kaynaklar: asker replikleri (voicelines.tr.json; yer tutuculu satırlar hariç: onlar canlı seslendirilir),
// komut onayları (commands.tr.json → confirm, "Anlaşıldı, …" biçimi de: commands.js → clearAck), görev telsizi
// (LEVELS → radioIntro/outro, haritaların radio dizileri: karargâh), pilot ve karargâh sabit satırları (mission.js).
// Kullanım: node tools/tts-lines.mjs (Sesleri-Uret çağırır)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS } from '../src/config.js';
import { sayable } from '../src/radioVoice.js';
import { clearAck } from '../src/commands.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const J = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const VOICES = J('tools/tts/voices.json');
const LINES = J('src/data/voicelines.tr.json').lines;
const CMD = J('src/data/commands.tr.json').commands;
const out = Object.fromEntries(Object.keys(VOICES.speakers).map((k) => [k, new Set()]));
const add = (speaker, text) => {
  if (typeof text !== 'string' || /[{}]/.test(text)) return;
  const t = sayable(text);
  if (t && t.length <= 280) out[speaker].add(t);
};
const flat = (v) => (Array.isArray(v) ? v.flatMap(flat) : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : [v]);

const soldiers = Object.keys(VOICES.speakers).filter((k) => k.startsWith('op-') || k.startsWith('bora-'));
for (const s of soldiers) {
  for (const line of flat(LINES)) add(s, line);
  for (const c of Object.values(CMD)) {
    for (const line of c.confirm || []) {
      add(s, line);
      add(s, clearAck(line, '', {}, null, [{}], {}));
    }
  }
}
// Karargâh: bölüm açılış/kapanış ve haritaların hedef telsizi
for (const L of LEVELS) {
  add('hq', L.radioIntro);
  add('hq', L.outro);
}
const strings = (src) => [...src.matchAll(/'((?:[^'\\]|\\.){4,})'/g)].map((m) => m[1].replace(/\\'/g, "'"));
for (const f of readdirSync(join(root, 'src/maps'))) {
  if (!f.endsWith('.js')) continue;
  const src = readFileSync(join(root, 'src/maps', f), 'utf8');
  for (const m of src.matchAll(/radio:\s*(\[[\s\S]*?\]|'(?:[^'\\]|\\.)*')/g)) for (const s of strings(m[1])) add('hq', s);
}
// mission.js ve diğerlerindeki sabit pilot/karargâh satırları
for (const f of ['mission.js', 'heliFlight.js', 'support.js', 'naval.js']) {
  let src = '';
  try {
    src = readFileSync(join(root, 'src', f), 'utf8');
  } catch {
    continue;
  }
  for (const m of src.matchAll(/radio\('(PİLOT|YUVA|KARARGÂH)', '((?:[^'\\]|\\.)+)'/g)) add(m[1] === 'PİLOT' ? 'pilot' : 'hq', m[2].replace(/\\'/g, "'"));
}
const data = { _doc: 'tools/tts-lines.mjs üretir; tools/tts/trendyol_tts.py batch okur', speakers: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()])) };
writeFileSync(join(root, 'tools/tts/lines.json'), `${JSON.stringify(data, null, 1)}\n`);
const n = Object.values(data.speakers).reduce((a, v) => a + v.length, 0);
console.log(`${n} satır, ${Object.keys(data.speakers).length} konuşmacı → tools/tts/lines.json`);
