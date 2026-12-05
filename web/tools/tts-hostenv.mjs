// Sesleri-Uret: ev sunucusunun canlı seslendirmesi için host.env'e TTS_PYTHON yazar (dosya yoksa oluşturmaz;
// sunucu ilk açılışta kendisi kurar, ardından bu betik yeniden çalıştırılır). Anahtar/şifre içermez.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'host.env');
const py = process.argv[2];
if (!py) process.exit(0);
if (!existsSync(file)) {
  console.log('host.env henüz yok: ev sunucusunu (Sunucuyu-Baslat) bir kez açtıktan sonra bu adımı yeniden çalıştır.');
  process.exit(0);
}
const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => !/^#?\s*TTS_PYTHON=/.test(l));
lines.push(`TTS_PYTHON=${py}`);
writeFileSync(file, `${lines.join('\n').replace(/\n+$/, '')}\n`, { mode: 0o600 });
console.log('Ev sunucusu canlı seslendirmeyi açacak (host.env → TTS_PYTHON).');
