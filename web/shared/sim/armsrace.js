// Silah Yarışı kuralları (sunucu ve istemci aynı tabloyu okur; src/data/armsrace.json). DOM, THREE, rastgelelik yok.
import RACE from '../../src/data/armsrace.json' with { type: 'json' };
import MODES from '../../src/data/modes.json' with { type: 'json' };

export const RACE_LADDER = RACE.ladder;
export const RACE_LAST = RACE.ladder.length - 1;
export const RACE_RULES = RACE;

// Mod Silah Yarışı mı (modes.json → rules.race)
export const isRaceMode = (mode) => !!MODES.modes.find((m) => m.id === mode)?.rules?.race;

// Basamağın silahı (sınırların dışı en yakın basamağa)
export const raceWeapon = (tier) => RACE.ladder[Math.max(0, Math.min(RACE_LAST, tier | 0))];

// Öldürmenin sonucu: { killer: yeni basamak, victim: yeni basamak, win } (öldüren yoksa ya da kendini öldürdüyse
// değişmez). melee: bıçakla (son basamakta tek yol; başka basamakta kurbandan bir basamak çalar)
export function raceAfterKill(killerTier, victimTier, melee) {
  const win = killerTier >= RACE_LAST;
  const victim = melee && RACE.meleeSteal && !win ? Math.max(0, victimTier - 1) : victimTier;
  return { killer: win ? killerTier : killerTier + 1, victim, win };
}
