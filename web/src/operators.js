// Operatör seçimi (kullanıcı isteği "Asker seçebilelim. Gerçek isimleri olsun"; veri data/operators.json, ekran
// operatorScreen.js). Oyuncunun operatörü lobide durur, çevrim içinde ötekilere görünür ve birinci şahıs kollarının
// kumaşını boyar; Alfa Timi'nin üç yuvasına seçilen operatörler gelir. Yuvanın rolü, silahı ve çağrı kodu
// squad.json'da kalır; operatör ad/soyad, model ve ses getirir. squad.json nesnesi bütün modüllerde aynıdır
// (tek JSON modülü): uygulanınca telsiz, komut ayrıştırıcı, sesli telsiz ve sinematik telsiz yeni adları görür.
import OPS from './data/operators.json' with { type: 'json' };
import SQUAD from './data/squad.json' with { type: 'json' };
import { setSquadAliases } from './commandParser.js';
import { setAiSquadNames } from '../shared/ai/radio.js';
import { saveSettings } from './settings.js';

export const OPERATORS = OPS.operators;
const BY_ID = new Map(OPERATORS.map((o) => [o.id, o]));
export const operatorById = (id) => BY_ID.get(id) || null;
export const fullName = (op) => (op ? `${op.first} ${op.last}` : '');

// Yuvaların özgün kimliği (squad.json): uygulama her seferinde bunun üstüne kurulur
const BASE = SQUAD.members.map((m) => ({ ...m, voice: { ...(m.voice || {}) } }));
export const SQUAD_SLOTS = BASE.length;

// Kayıttaki seçimi düzelt: bilinmeyen kimlik varsayılana; tim yuvaları birbirinden ve oyuncudan farklı
export function resolveChoice(player, squad) {
  const p = BY_ID.has(player) ? player : OPS.player;
  const out = new Array(SQUAD_SLOTS).fill(null);
  const used = new Set([p]);
  // Önce geçerli seçimler kendi yuvalarına, sonra boş yuvalar varsayılanla ya da sıradaki boş operatörle dolar
  for (let i = 0; i < SQUAD_SLOTS; i++) {
    const id = Array.isArray(squad) ? squad[i] : null;
    if (BY_ID.has(id) && !used.has(id)) {
      out[i] = id;
      used.add(id);
    }
  }
  for (let i = 0; i < SQUAD_SLOTS; i++) {
    if (out[i]) continue;
    const id = [OPS.squad[i], ...OPERATORS.map((o) => o.id)].find((x) => BY_ID.has(x) && !used.has(x));
    out[i] = id;
    used.add(id);
  }
  return { player: p, squad: out };
}

export function currentChoice(settings) {
  return resolveChoice(settings?.operator, settings?.squadOps);
}

// Oyuncu operatörünü değiştir: seçilen operatör timdeyse yer değiştirirler (eski operatörü o yuvaya geçer)
export function pickPlayer(choice, id) {
  if (!BY_ID.has(id) || id === choice.player) return choice;
  const squad = choice.squad.map((s) => (s === id ? choice.player : s));
  return resolveChoice(id, squad);
}

// Tim yuvasına operatör: başka yuvadaysa iki yuva yer değiştirir; oyuncunun kendisi seçilemez
export function pickSquad(choice, slot, id) {
  if (!BY_ID.has(id) || id === choice.player || slot < 0 || slot >= SQUAD_SLOTS) return choice;
  const squad = [...choice.squad];
  const other = squad.indexOf(id);
  if (other >= 0) squad[other] = squad[slot];
  squad[slot] = id;
  return resolveChoice(choice.player, squad);
}

// Seçimi squad.json'a uygula (görev başında, açılışta, ekranda değişince)
export function applySquad(squad) {
  SQUAD.members.forEach((m, i) => {
    const base = BASE[i];
    const op = operatorById(squad[i]);
    Object.assign(m, base, { voice: { ...base.voice } });
    if (!op) return;
    m.operator = op.id;
    m.first = op.first;
    m.name = op.last;
    m.model = op.model;
    if (op.voice) m.voice = { ...op.voice };
  });
  setSquadAliases(SQUAD.members);
  setAiSquadNames(SQUAD.members);
}

// Kayda yaz ve uygula
export function saveChoice(game, choice) {
  const c = resolveChoice(choice.player, choice.squad);
  game.settings.operator = c.player;
  game.settings.squadOps = [...c.squad];
  saveSettings(game.settings);
  applySquad(c.squad);
  return c;
}

// Birinci şahıs kollarının kumaş rengi (sayı)
export function sleeveColor(id) {
  const op = operatorById(id);
  return op ? parseInt(op.sleeve.slice(1), 16) : 0xffffff;
}
