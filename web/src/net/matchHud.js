// Çevrim içi maç arayüzü (S6): skor çubuğu ve süre, maç öncesi teçhizat paneli (prepScreen.js), geri sayım bandı,
// öldürme akışı, puan tablosu (Tab basılı;
// dokunmatikte skor çubuğuna dokun), ölüm kartı (kim vurdu, doğuşa kalan), maç sonu ekranı. Rekabetçide raunt, para,
// bomba, satın alma ve izleme compHud.js'te; skor çubuğu raunt sayısını gösterir. Kampanya Co-op'unda görev satırı ve
// hedef işaretleri coopHud.js'te; skor çubuğu biten aşama / toplamı, sonuç kartı görevin sonucunu gösterir.
// Veri game.net'ten ve olaylardan (EV.NET_*); adlar sunucudan geldiği için hep textContent.
import { EV } from '../events.js';
import { PHASE, SIDE, RF, WEAPON_MELEE, WEAPON_FRAG, WEAPON_AIRSTRIKE, WEAPON_ARTILLERY, WEAPON_SEA, SLOT_NONE, VOTE_NONE } from '../../shared/net/protocol.js';
import { WEAPON_ORDER, WEAPONS, MAPS, ONLINE } from '../config.js';
import { weaponShortName } from '../weaponInfo.js';
import { PrepScreen } from './prepScreen.js';
import { CompHud } from './compHud.js';
import { StreakHud } from './streakHud.js';
import { RaceHud } from './raceHud.js';
import { RACE_LAST } from '../../shared/sim/armsrace.js';
import { FlashFx } from './flashFx.js';
import { CoopHud } from './coopHud.js';
import { NetChat } from './netChat.js';
import { COMP_RULES, BOMB } from '../../shared/sim/competitive.js';
import MODES from '../data/modes.json' with { type: 'json' };
import ARENAS from '../data/arenas.json' with { type: 'json' };

const $ = (id) => document.getElementById(id);
const FEED_MAX = 5;
const FEED_SEC = 6;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const modeTitle = (id) => (id === 'sandbox' ? MODES.sandbox.name : MODES.modes.find((m) => m.id === id)?.name || id);

export class MatchHud {
  constructor(game) {
    this.game = game;
    this.net = null;
    this.active = false;
    this.pinned = false; // dokunmatikte tablo açık kalır
    this.feed = [];
    this.boardSig = '';
    this.prep = new PrepScreen(game);
    this.comp = new CompHud(game, this);
    this.streaks = new StreakHud(game, this);
    this.coop = new CoopHud(game, this);
    this.race = new RaceHud(game, this);
    this.flash = new FlashFx(game);
    // Maç içi iletişim (M8): sohbet, telsiz çarkı, takım işaretleri, susturma
    this.chat = new NetChat(game, this);
    $('mhBar').addEventListener('click', () => {
      if (!this.active) return;
      this.pinned = !this.pinned;
    });
    $('btnMhMenu').addEventListener('click', () => game.leaveOnline());
    const ev = game.events;
    ev.on(EV.NET_KILL, (k) => this.onKill(k));
    ev.on(EV.NET_ROSTER, () => (this.boardSig = ''));
    ev.on(EV.NET_ROUND, (r) => {
      if (r.code === 1) this.banner('MAÇ BAŞLADI', 1.6);
    });
    ev.on(EV.NET_MATCH_END, () => this.showEnd());
    ev.on(EV.NET_VOTE, () => this.renderVote());
    ev.on(EV.NET_NEXT, (m) => this.showNext(m));
    ev.on(EV.NET_SPAWN, () => ($('mhDeath').hidden = true));
  }

  start(net) {
    this.net = net;
    this.active = true;
    this.teamKills = 0;
    this.pinned = false;
    this.feed = [];
    $('mhFeed').textContent = '';
    $('mhEnd').hidden = true;
    $('mhBoard').hidden = true;
    $('mhDeath').hidden = true;
    $('mhBanner').hidden = true;
    $('mhVote').hidden = true;
    $('mhVoteGrid').textContent = '';
    $('mhVoteNext').hidden = true;
    this.voteCards = null;
    const W = net.welcome;
    const sandbox = W.mode === 'sandbox';
    const arena = (net.coop ? this.coop.levelName(net.coop.level) : '') || ARENAS[W.map]?.name || W.map;
    $('mhInfo').textContent = `${modeTitle(W.mode).toLocaleUpperCase('tr-TR')} · ${arena.toLocaleUpperCase('tr-TR')} · ODA ${W.room}`;
    $('matchHud').hidden = false;
    $('mhBar').classList.toggle('sandbox', sandbox);
    document.body.classList.add('online');
    this.prep.start(net);
    this.comp.start(net);
    this.streaks.start(net);
    this.coop.start(net);
    this.race.start(net);
    this.flash.clear();
    this.chat.start(net);
    // Maç başındaki çevrim içi istatistik: sonda kazanılan XP ve terfi bunun farkıyla (sunucu maç sonunda yazar)
    this.statsBefore = null;
    $('mhEndXp').hidden = true;
    // Sunucusuz odada kalıcı çevrim içi istatistik yok (sunucu tutar); görev XP'si yine yerelde işlenir
    if (!sandbox && !net.match?.p2p) this.game.social.stats().then((s) => (this.statsBefore = s), () => {});
  }

  // Maç öncesi teçhizat paneli ya da Rekabetçi satın alma menüsü açık (imleç serbest, Esc onu kapatır)
  get overlayOpen() {
    return this.prep.open || this.comp.buyScreen.open;
  }

  stop() {
    this.prep.stop();
    this.comp.stop();
    this.streaks.stop();
    this.coop.stop();
    this.race.stop();
    this.flash.clear();
    this.chat.stop();
    this.active = false;
    this.net = null;
    $('matchHud').hidden = true;
    document.body.classList.remove('online');
  }

  // cls: win | lose | bomb (renk)
  banner(text, sec, cls = '') {
    const b = $('mhBanner');
    b.textContent = text;
    b.className = `mhBanner${cls ? ` ${cls}` : ''}`;
    b.hidden = false;
    this.bannerUntil = performance.now() + sec * 1000;
  }

  onKill(k) {
    if (!this.active) return;
    const row = el('div', `mhKill${k.mine ? ' mine' : ''}${k.me ? ' me' : ''}`);
    const side = (p) => (p && this.net.remotes.sided ? (p.side === this.net.mySide ? 'blue' : 'red') : p?.slot === this.net.slot ? 'blue' : 'red');
    const who = (p) => {
      const s = el('b', side(p), p ? p.name : 'Dünya');
      if (p && p.flags & RF.BOT) s.append(el('small', '', 'YZ'));
      return s;
    };
    const wid = WEAPON_ORDER[k.weapon];
    const special = { [WEAPON_MELEE]: 'Bıçak', [WEAPON_FRAG]: 'El bombası', [WEAPON_AIRSTRIKE]: 'Hava saldırısı', [WEAPON_ARTILLERY]: 'Topçu', [WEAPON_SEA]: 'Denize düştü' };
    const wname = special[k.weapon] || (wid && WEAPONS[wid] ? weaponShortName(wid) : '');
    // Dost ateşiyle öldürme (CS2 gibi): akışta DOST ATEŞİ ibaresi
    if (k.killer && k.killer.slot !== k.victim?.slot) row.append(who(k.killer), el('span', `w${k.team ? ' tk' : ''}`, k.team ? `${wname} · DOST ATEŞİ` : `${wname}${k.head ? ' ✛' : ''}`), who(k.victim));
    else row.append(who(k.victim), el('span', 'w', 'düştü'));
    $('mhFeed').prepend(row);
    this.feed.push({ row, until: performance.now() + FEED_SEC * 1000 });
    while ($('mhFeed').children.length > FEED_MAX) $('mhFeed').lastElementChild.remove();
    if (k.me) {
      $('mhKiller').textContent = k.killer && k.killer.slot !== k.victim?.slot ? `${k.killer.name}${k.killer.flags & RF.BOT ? ' (YZ)' : ''} seni vurdu` : 'Öldün';
      $('mhDeath').hidden = false;
    }
    if (k.mine && !k.me && k.team) {
      // Takım arkadaşı: puan düşer; banAt'a yaklaştıkça uyarı (sunucu sayar, burada bilgi)
      this.teamKills = (this.teamKills || 0) + 1;
      const left = ONLINE.friendlyFire.banAt - this.teamKills;
      this.game.events.emit('message', left > 0 ? `TAKIM ARKADAŞINI ÖLDÜRDÜN · ${left} daha olursa maç yasağı` : 'TAKIM ARKADAŞI ÖLDÜRME SINIRI · maç sonunda yasak', 'warn');
    } else if (k.mine && !k.me) this.game.events.emit('pickup', k.head ? 'KAFADAN · +125' : 'ÖLDÜRME · +100');
    // Rekabetçide ölen raunt sonuna dek izler: kart kısa görünür, sonra izleme şeridi
    if (k.me && this.comp.active) this.deathCardUntil = performance.now() + 2500;
  }

  update(dt, input) {
    if (!this.active) return;
    const net = this.net;
    const now = performance.now();
    for (let i = this.feed.length - 1; i >= 0; i--) {
      if (now > this.feed[i].until) {
        this.feed[i].row.remove();
        this.feed.splice(i, 1);
      }
    }
    if (this.bannerUntil && now > this.bannerUntil) {
      $('mhBanner').hidden = true;
      this.bannerUntil = 0;
    }
    // Skor ve süre
    const sided = net.remotes.sided;
    const K = net.coop;
    $('mhLabelA').textContent = K ? 'BİTEN AŞAMA' : sided ? (net.mySide === SIDE.BLUE ? 'MAVİ · SİZ' : 'MAVİ') : 'SEN';
    $('mhLabelB').textContent = K ? 'TOPLAM' : sided ? (net.mySide === SIDE.RED ? 'KIRMIZI · SİZ' : 'KIRMIZI') : 'LİDER';
    $('mhScoreA').textContent = String(net.scoreA);
    $('mhScoreB').textContent = String(net.scoreB);
    const limit = net.welcome.scoreLimit;
    const C = net.comp;
    // Rekabetçide scoreLimit kazanmak için gereken raunt (sunucunun kuralı)
    const toWin = limit || (C?.cfg || COMP_RULES).rounds.toWin;
    $('mhLimit').textContent = K ? 'KAMPANYA' : C ? (C.round ? `RAUNT ${C.round} · İLK ${toWin}` : `İLK ${toWin} RAUNT`) : limit ? `${limit} öldürme` : '';
    const left = net.timeLeft;
    // Rekabetçide her evrenin süresi (raunt, satın alma, raunt sonu; bomba kurulunca bombanın)
    const timed = net.phase === PHASE.WARMUP || (net.phase === PHASE.LIVE && (net.welcome.timeLimit || C)) || net.phase === PHASE.BUY || net.phase === PHASE.ROUND_END;
    $('mhTime').textContent = timed ? fmtTime(left) : net.phase === PHASE.ENDED ? 'BİTTİ' : '∞';
    $('mhTime').classList.toggle('bomb', !!C && C.bomb.state === BOMB.PLANTED);
    this.comp.update(dt, input);
    this.coop.update();
    this.race.update();
    this.flash.update(dt);
    this.streaks.update(net.state === 'playing' && !this.overlayOpen ? input : { pressed: () => false });
    this.prep.update();
    // Teçhizat paneli açıkken geri sayım panelin kendi sayacında
    if (net.phase === PHASE.WARMUP && !this.prep.open) {
      $('mhBanner').textContent = `MAÇ BAŞLIYOR · ${Math.max(1, Math.ceil(left))}`;
      $('mhBanner').hidden = false;
      this.bannerUntil = now + 200;
    }
    // Ölüm kartı: doğuşa kalan
    if (!net.me.alive && net.state === 'playing' && net.phase !== PHASE.ENDED) {
      // Rekabetçide izleme başlayınca kart kalkar (izleme şeridi alt ortada)
      const watching = this.comp.active && this.comp.spectator.active && now > (this.deathCardUntil || 0);
      $('mhDeath').hidden = watching;
      $('mhRespawn').textContent = this.comp.active ? this.comp.deathText() : net.me.respawnIn > 0 ? `Yeniden doğuş: ${Math.ceil(net.me.respawnIn)} sn` : 'Doğuyor…';
    } else if (net.me.alive) $('mhDeath').hidden = true;
    // Maç sonu oylamasının sayacı
    if (net.vote && !$('mhVote').hidden) $('mhVoteTime').textContent = net.vote.winner === VOTE_NONE ? `${Math.ceil(net.voteLeft)} sn` : '';
    // Puan tablosu
    const show = (input.isDown('scoreboard') || this.pinned) && !this.overlayOpen;
    $('mhBoard').hidden = !show || !$('mhEnd').hidden;
    if (show) this.renderBoard($('mhBoardBody'));
  }

  sortedRoster() {
    const net = this.net;
    // Silah Yarışı'nda önce basamak (sunucunun sıralamasıyla aynı)
    const tier = net.race ? (a, b) => this.race.tierOf(b.slot) - this.race.tierOf(a.slot) : () => 0;
    return [...net.roster].sort((a, b) => (net.remotes.sided ? a.side - b.side : 0) || tier(a, b) || b.kills - a.kills || b.score - a.score || a.deaths - b.deaths);
  }

  renderBoard(body) {
    const net = this.net;
    const rows = this.sortedRoster();
    const race = !!net.race;
    const sig = rows.map((p) => `${p.slot}:${p.kills}:${p.deaths}:${p.score}:${race ? this.race.tierOf(p.slot) : ''}:${Math.round(p.ping / 10)}:${this.chat.isMuted(p.id) ? 1 : 0}`).join('|');
    if (sig === this.boardSig && body.children.length) return;
    this.boardSig = sig;
    body.textContent = '';
    const myParty = net.roster.find((p) => p.slot === net.slot)?.party;
    let side = -1;
    // Silah Yarışı: puan yerine basamak sütunu
    if (race) {
      const h = el('div', 'mhRow head');
      h.append(el('span', 'nm', 'SİLAH YARIŞI'), el('span', '', 'ÖLD.'), el('span', '', 'ÖLÜM'), el('span', '', 'SİLAH'), el('span', '', 'PİNG'));
      body.append(h);
    }
    for (const p of rows) {
      if (net.remotes.sided && p.side !== side) {
        side = p.side;
        const h = el('div', `mhRow head ${side === SIDE.BLUE ? 'blue' : 'red'}`);
        h.append(el('span', 'nm', side === SIDE.BLUE ? 'MAVİ TARAF' : 'KIRMIZI TARAF'), el('span', '', 'ÖLD.'), el('span', '', 'ÖLÜM'), el('span', '', 'PUAN'), el('span', '', 'PİNG'));
        body.append(h);
      }
      const r = el('div', `mhRow${p.slot === net.slot ? ' me' : ''}${p.flags & RF.BOT ? ' bot' : ''}`);
      const nm = el('span', 'nm', p.name);
      if (p.flags & RF.BOT) nm.append(el('small', 'yz', 'YZ'));
      else if (p.tag) nm.append(el('small', 'tg', `#${p.tag}`));
      if (myParty && p.party === myParty && p.slot !== net.slot) nm.append(el('small', 'pt', 'TAKIM'));
      // Başka bir insanın satırı: tıkla/dokun → sohbetini sustur / aç (bu oturum)
      if (!(p.flags & RF.BOT) && p.slot !== net.slot && p.id) {
        r.classList.add('mutable');
        r.title = 'Sohbetini sustur / aç';
        if (this.chat.isMuted(p.id)) nm.append(el('small', 'mute', 'SUSTURULDU'));
        r.addEventListener('click', (e) => {
          e.stopPropagation();
          this.chat.toggleMute(p.id);
          this.renderBoard(body);
        });
      }
      const third = race ? `${Math.min(this.race.tierOf(p.slot), RACE_LAST) + 1}` : String(p.score);
      r.append(nm, el('span', '', String(p.kills)), el('span', '', String(p.deaths)), el('span', '', third), el('span', '', p.flags & RF.BOT ? '—' : String(p.ping)));
      body.append(r);
    }
  }

  showEnd() {
    if (!this.active) return;
    const net = this.net;
    const r = net.result;
    let title = 'MAÇ BİTTİ';
    let cls = '';
    if (net.remotes.sided) {
      if (r.winner === SIDE.NONE) title = 'BERABERE';
      else if (r.winner === net.mySide) {
        title = 'ZAFER';
        cls = 'win';
      } else {
        title = 'YENİLGİ';
        cls = 'lose';
      }
    } else if (r.winner !== SLOT_NONE) {
      const w = net.roster.find((p) => p.slot === r.winner);
      title = r.winner === net.slot ? 'BİRİNCİ OLDUN' : `KAZANAN: ${w ? w.name : '?'}`;
      cls = r.winner === net.slot ? 'win' : '';
    }
    // Kampanya: görevin sonucu (takım kazandıysa görev tamam)
    if (net.coop) {
      const ok = r.winner === SIDE.BLUE;
      title = ok ? 'GÖREV TAMAM' : 'GÖREV BAŞARISIZ';
      cls = ok ? 'win' : 'lose';
    }
    $('mhEndTitle').textContent = title;
    $('mhEndTitle').className = cls;
    $('mhEndSub').textContent = net.coop
      ? `${this.coop.levelName(net.coop.level)} · ${r.scoreA}/${r.scoreB} aşama · ${r.winner === SIDE.BLUE ? 'takım tahliye edildi' : 'süre doldu'}`
      : net.comp
      ? `Mavi ${r.scoreA} – ${r.scoreB} Kırmızı · ${r.winner === SIDE.NONE ? 'raunt sınırı (berabere)' : `ilk ${net.welcome.scoreLimit || (net.comp?.cfg || COMP_RULES).rounds.toWin} raunt`}`
      : net.remotes.sided
        ? `Mavi ${r.scoreA} – ${r.scoreB} Kırmızı · ${r.reason === 1 ? 'skor sınırı' : 'süre doldu'}`
        : net.race
          ? r.reason === 1
            ? 'Son silahla (bıçak) öldürdü'
            : 'Süre doldu: en ileri silahtaki kazanır'
          : r.reason === 1
            ? 'Öldürme sınırına ulaşıldı'
            : 'Süre doldu';
    this.boardSig = '';
    this.renderBoard($('mhEndBody'));
    this.showXp();
    $('mhEnd').hidden = false;
    $('mhBoard').hidden = true;
    $('mhDeath').hidden = true;
    this.comp.spectator.release();
    $('mhSpectate').hidden = true;
    this.game.input.exitLock();
    this.renderVote();
  }

  // Kazanılan çevrim içi XP ve terfi (deneme odasında yok)
  async showXp() {
    const before = this.statsBefore;
    const net = this.net;
    if (!before || net?.welcome.mode === 'sandbox') return;
    let after;
    try {
      after = await this.game.social.stats();
    } catch {
      return;
    }
    if (this.net !== net) return;
    const gained = after.xp - before.xp;
    if (gained <= 0) return;
    const up = after.level > before.level ? ` · TERFİ: ${after.rank} (Seviye ${after.level})` : ` · ${after.rank} · Seviye ${after.level}`;
    $('mhEndXp').textContent = `+${gained.toLocaleString('tr-TR')} çevrim içi XP${up}`;
    $('mhEndXp').hidden = false;
  }

  // --- Maç sonu harita oylaması (kullanıcı isteği "maç sonrası oylansın … bütün hepsi olsun"): bütün haritalar
  // (modes.json → matchmaking.maps) kart olarak; dokun/tıkla = oy (değiştirilebilir). Kazanan haritada aynı oyuncularla
  // yeni maç açılır (S_NEXT → main.nextOnline)
  renderVote() {
    const net = this.net;
    if (!this.active || !net?.vote || $('mhEnd').hidden) return;
    const v = net.vote;
    const grid = $('mhVoteGrid');
    if (!this.voteCards) {
      grid.textContent = '';
      this.voteCards = MODES.matchmaking.maps.map((id, i) => {
        const c = el('button', 'mhVoteCard');
        c.type = 'button';
        c.dataset.map = id;
        const sky = MAPS[ARENAS[id]?.env]?.env?.sky;
        // Kartın şeridi haritanın ufuk rengi (gece haritası koyu, karlı açık): görsel yüklemeden ayırt edilir
        if (sky) c.style.setProperty('--sky', `#${Number(sky.horizon).toString(16).padStart(6, '0')}`);
        const n = el('span', 'n', '0');
        c.append(el('b', null, ARENAS[id]?.name || id), el('small', null, ARENAS[id]?.desc || ''), n);
        if (id === net.welcome.map) c.append(el('i', 'cur', 'ŞİMDİKİ'));
        c.addEventListener('click', () => {
          net.castVote(i);
          this.game.audio.uiClick?.();
          this.renderVote();
        });
        grid.append(c);
        return { c, n };
      });
    }
    $('mhVote').hidden = false;
    const done = v.winner !== VOTE_NONE;
    this.voteCards.forEach(({ c, n }, i) => {
      n.textContent = String(v.counts[i] || 0);
      c.classList.toggle('mine', v.mine === i);
      c.classList.toggle('win', done && v.winner === i);
      c.classList.toggle('lost', done && v.winner !== i);
      c.disabled = done;
    });
    $('mhVoteTime').textContent = done ? '' : `${Math.ceil(net.voteLeft)} sn`;
    if (done && !net.next) {
      const id = MODES.matchmaking.maps[v.winner];
      $('mhVoteNext').textContent = `Kazanan: ${ARENAS[id]?.name || id}`;
      $('mhVoteNext').hidden = false;
    }
  }

  showNext(m) {
    if (!this.active) return;
    this.renderVote();
    $('mhVoteNext').textContent = `Sıradaki harita: ${ARENAS[m.map]?.name || m.map} · aynı oyuncularla yeni maç açılıyor…`;
    $('mhVoteNext').hidden = false;
  }
}
