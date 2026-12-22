// Mod kuralları ve oda kodu alfabesi: Node'a özgü içe aktarması yok, çünkü hem sunucunun oda yöneticisi
// (rooms.js) hem de tarayıcıda maçı yöneten oda sahibi (src/net/p2pHost.js, sunucusuz oda) aynı kuralları okur.
import MODES from '../../src/data/modes.json' with { type: 'json' };

export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const MM = MODES.matchmaking;

// Kampanya Co-op'u gibi seviye seçilerek başlatılan modlar eşleştirme kuyruğuna girmez (modes.json → campaign)
export const isCampaign = (id) => !!MODES.modes.find((m) => m.id === id)?.campaign;

export const modeRules = (id) => (id === 'sandbox' ? MODES.sandbox.rules : MODES.modes.find((m) => m.id === id && m.available)?.rules || null);

// Bir takımın sığabileceği en büyük boyut (taraf başına insan yeri)
export function partyCap(mode) {
  const r = modeRules(mode);
  if (!r) return 0;
  return r.sides === 2 ? Math.max(...r.humanSides.map((s) => r.perSide[s])) : r.max;
}

// Maçtaki toplam insan yeri (bütün insan tarafları; herkes kendine modunda max)
export function humanCap(mode) {
  const r = modeRules(mode);
  if (!r) return 0;
  return r.sides === 2 ? r.humanSides.reduce((n, s) => n + r.perSide[s], 0) : r.max;
}
