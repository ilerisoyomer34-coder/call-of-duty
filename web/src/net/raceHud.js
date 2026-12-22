// Silah Yarışı arayüzü (kurallar shared/sim/armsrace.js, sunucu server/game/race.js):
//   - Skor çubuğunun altında şerit: basamağın (n/15), elindeki silah ve sıradaki; lider ve basamağı.
//   - Basamak atlayınca / bıçakla düşünce bant; son basamakta (bıçak) uyarı.
// Veri: gameClient.race (yuva → basamak; NEV.RACE → EV.NET_RACE).
import { EV } from '../events.js';
import { RACE_LADDER, RACE_LAST, raceWeapon } from '../../shared/sim/armsrace.js';
import { RACE_FLAG } from '../../shared/net/protocol.js';
import { weaponShortName } from '../weaponInfo.js';
import { RACE_VIEW } from '../config.js';

const $ = (id) => document.getElementById(id);

export class RaceHud {
  constructor(game, matchHud) {
    this.game = game;
    this.mh = matchHud;
    this.net = null;
    this.sig = '';
    game.events.on(EV.NET_RACE, (e) => this.onRace(e));
  }

  get active() {
    return !!this.net?.race;
  }

  start(net) {
    this.net = net;
    this.sig = '';
    $('mhRace').hidden = !net.race;
    document.body.classList.toggle('race', !!net.race);
    if (net.race) this.render();
  }

  stop() {
    this.net = null;
    $('mhRace').hidden = true;
    document.body.classList.remove('race');
  }

  tierOf(slot) {
    return this.net?.race?.tiers.get(slot) ?? 0;
  }

  // Lider: en yüksek basamak (eşitlikte oyuncu listesindeki öldürme)
  leader() {
    const net = this.net;
    let best = null;
    let bt = -1;
    for (const p of net.roster) {
      const t = this.tierOf(p.slot);
      if (t > bt || (t === bt && best && p.kills > best.kills)) {
        best = p;
        bt = t;
      }
    }
    return best ? { p: best, tier: bt } : null;
  }

  onRace(e) {
    const net = this.net;
    if (!net?.race) return;
    if (e.slot === net.slot) {
      if (e.flags & RACE_FLAG.DEMOTED) this.mh.banner(`BIÇAKLANDIN · ${tierLabel(e.tier)} · ${weaponShortName(raceWeapon(e.tier))}`, RACE_VIEW.bannerSec, 'lose');
      else if (e.tier === RACE_LAST) this.mh.banner('SON SİLAH · BIÇAKLA ÖLDÜR, KAZAN', RACE_VIEW.bannerSec, 'win');
      else if (e.tier > 0 && !(e.flags & RACE_FLAG.WIN)) this.mh.banner(`${tierLabel(e.tier)} · ${weaponShortName(raceWeapon(e.tier))}`, RACE_VIEW.stepSec);
      if (e.tier > 0 && !(e.flags & RACE_FLAG.DEMOTED)) this.game.audio.mech('equip');
    }
    this.sig = '';
  }

  // Her karede: değişince yazılır
  update() {
    if (!this.active) return;
    this.render();
  }

  render() {
    const net = this.net;
    const me = this.tierOf(net.slot);
    const lead = this.leader();
    const sig = `${me}|${lead?.p.slot}|${lead?.tier}`;
    if (sig === this.sig) return;
    this.sig = sig;
    const next = me < RACE_LAST ? weaponShortName(raceWeapon(me + 1)) : '—';
    $('mhRaceTier').textContent = tierLabel(me);
    $('mhRaceGun').textContent = weaponShortName(raceWeapon(me));
    $('mhRaceNext').textContent = me < RACE_LAST ? `Sıradaki: ${next}` : 'Son silah';
    $('mhRaceLead').textContent = lead && lead.p.slot !== net.slot ? `Lider ${lead.p.name} · ${tierLabel(lead.tier)}` : 'Liderdesin';
    // Merdivenin ilerleme çubuğu
    $('mhRaceBar').style.width = `${Math.round((Math.min(me, RACE_LAST) / RACE_LAST) * 100)}%`;
  }
}

const tierLabel = (t) => `${Math.min(t, RACE_LAST) + 1}/${RACE_LADDER.length}`;
