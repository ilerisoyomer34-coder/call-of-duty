// Silah Yarışı (Tactical Strike'tan; kullanıcı isteği "hepsini al"): MatchSim kancaları. Herkes kendine; öldüren
// merdivenin sonraki silahına hemen geçer (yeni silah dolu şarjörle elde), bıçakla öldürülen bir basamak geriler,
// son basamakta (bıçak) öldüren maçı kazanır. Kurallar shared/sim/armsrace.js, merdiven src/data/armsrace.json.
import { RACE_LADDER, raceWeapon, raceAfterKill } from '../../shared/sim/armsrace.js';
import { NEV, WEAPON_MELEE, RACE_FLAG } from '../../shared/net/protocol.js';

export class RaceRules {
  constructor(sim) {
    this.sim = sim;
  }

  initPlayer(p) {
    p.raceTier = 0;
  }

  // Elde tek silah: basamağınki (eklentisiz: herkes aynı silahla yarışır)
  armsIds(p) {
    return [raceWeapon(p.raceTier)];
  }

  // Isınma bitti: herkes ilk basamaktan (doğuştan önce: istemci yeni doğuşu bu silahla kurar)
  onLive() {
    for (const p of this.sim.players) {
      if (!p) continue;
      p.raceTier = 0;
      this.sim.emitLoadout(p, false);
      this.sim.emit({ k: NEV.RACE, slot: p.slot, tier: 0, flags: 0 });
    }
  }

  onKill(victim, killer, weapon) {
    const sim = this.sim;
    if (!killer || killer === victim) return;
    const r = raceAfterKill(killer.raceTier, victim.raceTier, weapon === WEAPON_MELEE);
    if (r.victim !== victim.raceTier) {
      victim.raceTier = r.victim;
      // Ölü: sonraki doğuşu düşük silahla (istemci bu LOADOUT'la kurar)
      sim.emitLoadout(victim, false);
      sim.emit({ k: NEV.RACE, slot: victim.slot, tier: r.victim, flags: RACE_FLAG.DEMOTED });
    }
    if (r.win) {
      // Sıralamada en öne geçsin (ranking basamağa göre)
      killer.raceTier = RACE_LADDER.length;
      sim.emit({ k: NEV.RACE, slot: killer.slot, tier: killer.raceTier, flags: RACE_FLAG.WIN });
      sim.endMatch(1);
      return;
    }
    killer.raceTier = r.killer;
    if (killer.alive) {
      killer.arms = sim.makeArms(killer);
      sim.emitLoadout(killer, true);
    }
    sim.emit({ k: NEV.RACE, slot: killer.slot, tier: killer.raceTier, flags: 0 });
  }
}
