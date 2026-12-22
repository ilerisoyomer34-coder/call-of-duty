// Oyun odası (S4–S6): bir maçın ağ tarafı. MatchSim'i sabit 64 Hz çalıştırır, istemci iletilerini işler, her
// iki tick'te bir alıcıya özel anlık görüntü (yerel oyuncunun uzlaştırma kaydı + diğerleri + o aralığın olayları),
// oyuncu listesi değişince S_ROSTER gönderir. Maç bitince sonucu yollar; eşleşme odasında sıradaki harita oylanır
// (S_VOTE), kazanan haritada aynı oyuncularla yeni oda açılır (S_NEXT) ve bu oda kapanır; boş oda kısa sürede kapanır.
// Zaman: oda açıldığından beri geçen ms (sunucu saati); tick k bu saatte k / 64 sn'de işlenir (istemci ClockSync).
// Maç içi iletişim (M8): sohbet ve telsiz kalıbı bağlantı başına jeton kovasından geçer (fazlası sessizce atılır),
// metin temizlenir, alıcılar shared/net/chat.js → chatVisible kuralıyla seçilir (takım kanalı, Rekabetçide ölülerin
// "herkese"si yalnız ölülere); takım işareti gözden görüş hattıyla doğrulanıp yalnız takıma gider.
// performance: Node'da da genel nesne; içe aktarılmaz ki oda tarayıcıda (sunucusuz oda, src/net/p2pHost.js) çalışsın
import { TICK_RATE, PROTOCOL_VERSION, SNAPSHOT_RATE } from '../../shared/constants.js';
import { MSG, ERR, RF, PHASE, SIDE, VOTE_NONE, CHAT_FLAG, MARK_KIND } from '../../shared/net/protocol.js';
import { Writer, encodeWelcome, encodeRoster, encodePong, encodeError, encodeMatchEnd, encodeSnapshot, encodeVoteState, encodeNext, encodeChatLine, encodeMarkOut } from '../../shared/net/codec.js';
import { RADIO_LINES, TokenBucket, sanitizeChat, chatVisible, markValid } from '../../shared/net/chat.js';
import { ONLINE } from '../../src/config.js';
import { MatchSim, eyeHeight } from './sim.js';

const TICK_MS = 1000 / TICK_RATE;
const MAX_CATCHUP = 8; // bir uyanışta en çok bu kadar tick; daha gerideyse saat kaydırılır
const ROSTER_EVERY = 16; // değiştiyse en sık 4 Hz
const PENDING_MAX = 256; // yavaş istemcide biriken olay sınırı
export const EMPTY_CLOSE_MS = 30_000;
export const RESERVE_MS = 45_000; // eşleşip henüz bağlanmamış oyuncunun yeri bu kadar tutulur

export class Room {
  /**
   * @param {{ code, kind: 'sandbox'|'match'|'campaign', mode, rules, mapId, world, arena, secret, log?, now?, manual?, onClose?, maps?, nextRoom? }} o
   *   manual: true → zamanlayıcı yok, testler tick()'i kendisi çağırır
   *   maps: oylanan haritalar (modes.json → matchmaking.maps); nextRoom(mapId) → yeni Room (oylamanın sonunda)
   *   onResults(list): eşleşme maçı bitince insanların sonucu [{ id, record }] (kalıcı istatistik: store.recordMatch)
   */
  constructor(o) {
    this.code = o.code;
    this.kind = o.kind;
    this.mode = o.mode;
    this.mapId = o.mapId;
    this.rules = o.rules;
    this.log = o.log || (() => {});
    this.now = o.now || (() => performance.now());
    this.onClose = o.onClose || (() => {});
    this.sim = new MatchSim({ world: o.world, arena: o.arena, rules: o.rules, mode: o.mode, secret: o.secret, matchId: o.code, seed: o.seed ?? 1 });
    this.t0 = this.now();
    this.conns = new Set();
    this.allowed = new Map(); // oyuncu → { side, party, until (rezervasyon), joined }
    this.slotOf = new Map(); // oyuncu → yuva
    this.writer = new Writer(2048);
    this.tickUs = 0;
    this.rosterSig = '';
    this.rosterTick = -100;
    this.emptySince = this.now();
    this.closed = false;
    this.ended = false;
    this.manual = !!o.manual;
    this.cutoffSec = o.cutoffSec ?? 60; // süresinin bu kadarından azı kalan maça yeni oyuncu girmez
    this.timer = null;
    this.maps = o.maps || [];
    this.nextRoom = o.nextRoom || null;
    this.onResults = o.onResults || null;
    this.onTeamKiller = o.onTeamKiller || null; // maç bitmeden çıkan takım arkadaşı öldürücü (yasak: server/index.js)
    this.vote = null; // { until (ms), votes: oyuncu → harita dizini, winner, next }
    this.sim.balanceBots();
    if (!this.manual) this.schedule();
  }

  serverTime() {
    return this.now() - this.t0;
  }

  // --- Zamanlama: sabit tick, kayma telafisi ---
  schedule() {
    if (this.closed) return;
    const next = (this.sim.tick + 1) * TICK_MS - this.serverTime();
    this.timer = setTimeout(() => this.loop(), Math.max(0, next));
  }

  loop() {
    if (this.closed) return;
    let target = Math.floor((this.serverTime() * TICK_RATE) / 1000);
    if (target - this.sim.tick > MAX_CATCHUP * 4) {
      // Çok geride (süreç durdu): saati kaydır, tick yağmuru olmasın
      this.t0 += (target - this.sim.tick - MAX_CATCHUP) * TICK_MS;
      target = this.sim.tick + MAX_CATCHUP;
    }
    let n = 0;
    while (this.sim.tick < target && n++ < MAX_CATCHUP && !this.closed) this.tick();
    this.schedule();
  }

  tick() {
    const a = performance.now();
    const sim = this.sim;
    sim.step();
    // Olaylar alıcılarına (anlık görüntüyle birlikte gider)
    for (const e of sim.events) {
      for (const c of this.conns) {
        if (c.slot < 0 || !c.loaded) continue;
        if ((e.to === -1 || e.to === c.slot) && e.except !== c.slot) {
          c.pending.push(e);
          if (c.pending.length > PENDING_MAX) c.pending.shift();
        }
      }
    }
    if (sim.tick % ONLINE.snapshotEvery === 0) this.sendSnapshots();
    if (sim.tick - this.rosterTick >= ROSTER_EVERY) this.sendRoster(false);
    if (sim.phase === PHASE.ENDED && !this.ended) this.onEnded();
    if (this.vote && this.vote.winner === VOTE_NONE && this.now() >= this.vote.until) this.finishVote();
    const us = (performance.now() - a) * 1000;
    this.tickUs += (us - this.tickUs) * 0.1;
    if (sim.finished) this.close('finished');
    else if (!this.hasHumans() && this.now() - this.emptySince > EMPTY_CLOSE_MS) this.close('empty');
  }

  hasHumans() {
    for (const c of this.conns) if (c.slot >= 0) return true;
    return false;
  }

  // --- Katılım ---
  // Eşleştirici/deneme odası yer ayırır: aynı takım (party) aynı tarafa
  reserve(ids, party, side = SIDE.NONE) {
    const until = this.now() + RESERVE_MS;
    for (const id of ids) this.allowed.set(id, { side, party, until, joined: false });
  }

  // Bekleyen ayrılmış yerler dahil insan yeri (taraf modunda o taraf için)
  freeFor(side) {
    const sim = this.sim;
    const t = this.now();
    let pending = 0;
    for (const a of this.allowed.values()) if (!a.joined && a.until > t && (!sim.sided || a.side === side)) pending++;
    return sim.humanRoom(side) - pending;
  }

  // Takım için uygun taraf (yer yoksa -1)
  sideFor(size) {
    const sim = this.sim;
    if (!sim.sided) return this.freeFor(SIDE.NONE) >= size ? SIDE.NONE : -1;
    let best = -1;
    let room = 0;
    for (const s of sim.rules.humanSides) {
      const f = this.freeFor(s);
      if (f >= size && f > room) {
        best = s;
        room = f;
      }
    }
    return best;
  }

  get joinable() {
    const sim = this.sim;
    if (this.closed || this.ended || sim.phase === PHASE.ENDED) return false;
    return !sim.rules.timeLimit || sim.phase !== PHASE.LIVE || sim.phaseLeft > this.cutoffSec;
  }

  /** @returns {number} hata kodu ya da 0 */
  canJoin(playerId) {
    if (this.closed) return ERR.ROOM_CLOSED;
    const a = this.allowed.get(playerId);
    if (!a) return ERR.NOT_MEMBER;
    if (!this.slotOf.has(playerId) && this.sim.players.indexOf(null) < 0) return ERR.ROOM_FULL;
    return 0;
  }

  // El sıkışma geçti: oyuncuyu simülasyona ekle (yeniden bağlanan aynı oyuncu eski bağlantının yerine geçer)
  join(conn, hello, player) {
    const sim = this.sim;
    const a = this.allowed.get(player.id);
    for (const c of this.conns) {
      if (c.playerId === player.id) {
        this.send(c, encodeError(this.writer, ERR.REPLACED, ''));
        this.detach(c, false);
        c.transport.close(4009, 'replaced');
      }
    }
    let slot = this.slotOf.get(player.id);
    if (slot === undefined || !sim.players[slot] || sim.players[slot].id !== player.id) {
      slot = sim.addPlayer({ id: player.id, name: player.name, tag: player.tag, side: a.side, party: a.party, primary: hello.primary, secondary: hello.secondary, pmods: hello.pmods, smods: hello.smods, op: hello.op });
      if (slot < 0) return ERR.ROOM_FULL;
      this.slotOf.set(player.id, slot);
      sim.balanceBots();
    }
    a.joined = true;
    conn.slot = slot;
    conn.playerId = player.id;
    conn.pending = [];
    conn.loaded = false;
    conn.sentAt = new Map();
    this.conns.add(conn);
    const p = sim.players[slot];
    p.connected = true;
    this.send(
      conn,
      encodeWelcome(this.writer, {
        slot,
        tickRate: TICK_RATE,
        snapshotRate: SNAPSHOT_RATE,
        serverTick: sim.tick,
        serverTime: this.serverTime(),
        room: this.code,
        mode: this.kind === 'sandbox' ? 'sandbox' : this.mode,
        map: this.mapId,
        timeLimit: sim.rules.timeLimit || 0,
        // Rekabetçide kazanmak için gereken raunt (test kısaltmasıyla değişebilir: istemci tablodan değil buradan okur)
        scoreLimit: sim.comp ? sim.comp.R.toWin : sim.coop ? sim.coop.L.stages.length : sim.rules.scoreLimit || 0,
        primary: p.loadout[0],
        // Silah Yarışı: elde merdivenin silahı (istemci [null, silah] tek yuva kurar; seçtiği tabanca değil)
        secondary: sim.race ? sim.race.armsIds(p)[0] : p.loadout[1],
        level: sim.coop ? sim.coop.levelId : '',
      })
    );
    this.sendRoster(true);
    this.log(`oda ${this.code}: ${player.name}#${player.tag} katıldı (yuva ${slot})`);
    return 0;
  }

  onMessage(conn, m) {
    const sim = this.sim;
    switch (m.type) {
      case MSG.C_INPUT: {
        if (!conn.loaded) return;
        sim.queueCmds(conn.slot, m.cmds);
        // Gidiş-dönüş: onaylanan anlık görüntünün gönderilme anından
        const at = conn.sentAt.get(m.ackTick);
        if (at !== undefined) {
          const rtt = this.now() - at;
          const p = sim.players[conn.slot];
          if (p) p.ping = p.ping ? p.ping + (rtt - p.ping) * 0.2 : rtt;
          conn.sentAt.delete(m.ackTick);
        }
        break;
      }
      case MSG.C_PING:
        this.send(conn, encodePong(this.writer, m.clientTime, this.serverTime(), sim.tick));
        break;
      case MSG.C_LOADED:
        if (!conn.loaded) {
          conn.loaded = true;
          sim.setReady(conn.slot);
          // Rekabetçi: raunt ve bomba durumu; Co-op: aşama (sonradan katılan da görsün)
          sim.comp?.sendStateTo(conn.slot);
          sim.coop?.sendStateTo(conn.slot);
        }
        break;
      case MSG.C_BUY:
        if (conn.loaded && sim.comp) sim.comp.buy(sim.players[conn.slot], m.item, m.mods);
        break;
      case MSG.C_LOADOUT:
        if (conn.loaded) sim.chooseLoadout(conn.slot, m.primary, m.secondary, m.ready, m.pmods, m.smods);
        break;
      case MSG.C_VOTE:
        this.castVote(conn, m.map);
        break;
      case MSG.C_CHAT:
        if (conn.loaded) this.onChat(conn, m);
        break;
      case MSG.C_MARK:
        if (conn.loaded) this.onMark(conn, m);
        break;
      case MSG.C_LEAVE:
        this.leave(conn);
        conn.transport.close(1000, 'leave');
        break;
      default:
        break;
    }
  }

  // --- Maç içi iletişim ---
  onChat(conn, m) {
    const sim = this.sim;
    const p = sim.players[conn.slot];
    if (!p || p.id !== conn.playerId) return;
    const C = ONLINE.chat;
    conn.chatBucket ??= new TokenBucket(C.perSec, C.burst);
    if (!conn.chatBucket.allow(this.now() / 1000)) return;
    const radio = !!(m.flags & CHAT_FLAG.RADIO);
    let text = '';
    if (radio) {
      if (!Number.isInteger(m.radio) || m.radio < 0 || m.radio >= RADIO_LINES.length) return;
    } else {
      text = sanitizeChat(m.text);
      if (!text) return;
    }
    const dead = !p.alive;
    const msg = { team: !!(m.flags & CHAT_FLAG.TEAM), dead };
    // Ölünün "herkese"si yalnız ölülere: ölümün raunt boyu sürdüğü modda (Rekabetçi), raunt sürerken
    const rules = { sided: sim.sided, deadChat: !!sim.comp && sim.phase === PHASE.LIVE };
    const bytes = encodeChatLine(this.writer, { slot: p.slot, flags: (msg.team ? CHAT_FLAG.TEAM : 0) | (radio ? CHAT_FLAG.RADIO : 0) | (dead ? CHAT_FLAG.DEAD : 0), radio: m.radio, text });
    const from = { side: p.side, alive: p.alive };
    for (const c of this.conns) {
      if (c.slot < 0) continue;
      const to = sim.players[c.slot];
      if (to && chatVisible(msg, from, { side: to.side, alive: to.alive }, rules)) this.send(c, bytes);
    }
  }

  // Takım işareti: canlı oyuncu, taraflı modda; menzil ve görüş hattı sunucuda doğrulanır
  onMark(conn, m) {
    const sim = this.sim;
    const p = sim.players[conn.slot];
    if (!p || p.id !== conn.playerId || !p.alive || !sim.sided) return;
    const C = ONLINE.chat;
    conn.markBucket ??= new TokenBucket(C.markMax / C.markWindowSec, C.markMax);
    if (!conn.markBucket.allow(this.now() / 1000)) return;
    const st = p.state;
    const eye = { x: st.pos.x, y: st.pos.y + eyeHeight(st), z: st.pos.z };
    if (!markValid(sim.world, eye, m.pos)) return;
    const bytes = encodeMarkOut(this.writer, { slot: p.slot, kind: m.kind === MARK_KIND.ENEMY ? MARK_KIND.ENEMY : MARK_KIND.HERE, pos: m.pos });
    for (const c of this.conns) {
      if (c.slot < 0) continue;
      const to = sim.players[c.slot];
      if (to && to.side === p.side) this.send(c, bytes);
    }
  }

  // Bağlantı koptu ya da oyuncu ayrıldı: maçta yeri yapay zekâya kalır (yeniden bağlanırsa yeni yuva)
  leave(conn) {
    this.detach(conn, true);
  }

  detach(conn, remove) {
    if (!this.conns.delete(conn)) return;
    const sim = this.sim;
    if (remove && conn.slot >= 0) {
      const p = sim.players[conn.slot];
      if (p && p.id === conn.playerId) {
        // Maçtan kaçmak yasağı önlemez: sınırı aşan takım arkadaşı öldürücü çıkarken de yasak alır
        if (!this.ended && this.kind !== 'sandbox' && (p.teamKills || 0) >= ONLINE.friendlyFire.banAt) this.onTeamKiller?.(p.id);
        sim.removePlayer(conn.slot);
        this.slotOf.delete(conn.playerId);
        sim.balanceBots();
      }
      this.log(`oda ${this.code}: ${conn.playerId} ayrıldı`);
    }
    conn.slot = -1;
    if (!this.hasHumans()) this.emptySince = this.now();
    this.sendRoster(true);
  }

  // --- Gönderim ---
  send(conn, bytes) {
    try {
      conn.transport.send(bytes);
    } catch {
      /* kapanmakta olan bağlantı */
    }
  }

  sendSnapshots() {
    const sim = this.sim;
    const t = this.now();
    for (const c of this.conns) {
      if (!c.loaded || c.slot < 0) continue;
      const s = sim.snapshotFor(c.slot);
      s.tickUs = this.tickUs;
      s.events = c.pending;
      this.send(c, encodeSnapshot(this.writer, s));
      c.pending = [];
      c.sentAt.set(sim.tick, t);
      if (c.sentAt.size > 64) c.sentAt.delete(c.sentAt.keys().next().value);
    }
  }

  rosterView() {
    const sim = this.sim;
    const out = [];
    for (const p of sim.players) {
      if (!p) continue;
      out.push({ slot: p.slot, id: p.id, name: p.name, tag: p.tag, side: p.side, flags: (p.bot ? RF.BOT : 0) | (p.connected || p.bot ? RF.CONNECTED : 0) | (p.prepReady ? RF.READY : 0), kills: p.kills, deaths: p.deaths, score: p.score, ping: p.bot ? 0 : p.ping, party: p.party, op: p.op || '' });
    }
    return out;
  }

  sendRoster(force) {
    const view = this.rosterView();
    // Ping küçük oynamaları göndermeyi tetiklemesin (10 ms adım)
    const sig = view.map((p) => `${p.slot}:${p.id}:${p.op}:${p.side}:${p.kills}:${p.deaths}:${p.score}:${Math.round(p.ping / 10)}:${p.flags}`).join('|');
    if (!force && sig === this.rosterSig) return;
    this.rosterSig = sig;
    this.rosterTick = this.sim.tick;
    const bytes = encodeRoster(this.writer, view);
    for (const c of this.conns) if (c.slot >= 0) this.send(c, bytes);
  }

  // Maç sonucu oyuncu başına (istatistik ve çevrim içi XP): taraflı modda kazanan taraf, herkes kendine modunda birinci
  results() {
    const sim = this.sim;
    const r = sim.result;
    const out = [];
    for (const p of sim.players) {
      if (!p || p.bot || !p.id) continue;
      const result = sim.sided ? (r.winner === SIDE.NONE ? 'draw' : p.side === r.winner ? 'win' : 'loss') : p.slot === r.winner ? 'win' : 'loss';
      const xp = Math.max(0, Math.round(p.score + ONLINE.xpMatch + (result === 'win' ? ONLINE.xpWin : 0)));
      out.push({ id: p.id, record: { mode: this.mode, map: this.mapId, result, kills: p.kills, deaths: p.deaths, headshots: p.headshots, score: p.score, bestStreak: p.bestStreak, streaksUsed: p.streaksUsed, xp, teamKills: p.teamKills || 0 } });
    }
    return out;
  }

  onEnded() {
    this.ended = true;
    const r = this.sim.result;
    // Kalıcı istatistik maç sonu iletisinden önce: istemci sonucu görünce istediği istatistikler güncel olsun
    // (eşleşme maçı ve kampanya; deneme odası sayılmaz)
    if (this.kind !== 'sandbox' && this.onResults) {
      try {
        this.onResults(this.results());
      } catch (e) {
        this.log(`oda ${this.code}: istatistik yazılamadı (${e.message})`);
      }
    }
    this.sendRoster(true);
    // Co-op'ta skor biten aşama / aşama sayısı
    const K = this.sim.coop;
    const bytes = encodeMatchEnd(this.writer, { winner: r.winner, reason: r.reason, scoreA: K ? K.stagesDone : this.sim.scores[0], scoreB: K ? K.L.stages.length : this.sim.scores[1] });
    for (const c of this.conns) if (c.slot >= 0) this.send(c, bytes);
    this.log(`oda ${this.code}: maç bitti (kazanan ${r.winner}, neden ${r.reason})`);
    // Sıradaki harita oylaması: sonuç ekranı oylama ve geçiş boyunca açık kalır
    if (this.kind === 'match' && this.nextRoom && this.maps.length > 1) {
      this.vote = { until: this.now() + ONLINE.voteSec * 1000, votes: new Map(), winner: VOTE_NONE, next: null };
      this.sim.phaseEnd = this.sim.tick + Math.round((ONLINE.voteSec + ONLINE.nextLingerSec) * TICK_RATE);
      this.sendVote();
    }
  }

  // --- Maç sonu oylaması ---
  castVote(conn, map) {
    const v = this.vote;
    if (!v || v.winner !== VOTE_NONE || conn.slot < 0 || !conn.playerId) return;
    if (!Number.isInteger(map) || map < 0 || map >= this.maps.length) return;
    if (v.votes.get(conn.playerId) === map) return;
    v.votes.set(conn.playerId, map);
    this.sendVote();
  }

  voteCounts() {
    const counts = this.maps.map(() => 0);
    // Yalnız hâlâ bağlı oyuncuların oyu sayılır
    const here = new Set([...this.conns].filter((c) => c.slot >= 0).map((c) => c.playerId));
    for (const [id, m] of this.vote.votes) if (here.has(id)) counts[m]++;
    return counts;
  }

  sendVote() {
    const v = this.vote;
    const bytes = encodeVoteState(this.writer, { left: Math.max(0, (v.until - this.now()) / 1000), counts: this.voteCounts(), winner: v.winner });
    for (const c of this.conns) if (c.slot >= 0) this.send(c, bytes);
  }

  // Kazanan: en çok oy; eşitlikte aralarından biri, hiç oy yoksa şimdiki haritadan başka biri (odanın tohumlu üreteci)
  pickWinner(counts) {
    const top = Math.max(...counts);
    let pool = counts.map((c, i) => i).filter((i) => counts[i] === top);
    if (top === 0) pool = pool.filter((i) => this.maps[i] !== this.mapId);
    return pool[Math.floor(this.sim.rng.next() * pool.length) % pool.length];
  }

  finishVote() {
    const v = this.vote;
    const counts = this.voteCounts();
    v.winner = this.pickWinner(counts);
    const mapId = this.maps[v.winner];
    this.sendVote();
    // Herkes ayrıldıysa boş oda açılmaz
    if (![...this.conns].some((c) => c.slot >= 0)) return;
    let next = null;
    try {
      next = this.nextRoom(mapId);
    } catch (e) {
      this.log(`oda ${this.code}: sıradaki maç açılamadı (${e.message})`);
    }
    if (!next) return;
    v.next = next;
    // Aynı oyuncular aynı tarafa ve aynı takımla (takım yoksa kendi başına)
    const sided = this.sim.sided;
    for (const c of this.conns) {
      if (c.slot < 0) continue;
      const p = this.sim.players[c.slot];
      if (!p || p.bot) continue;
      next.reserve([c.playerId], p.party || '', sided ? p.side : SIDE.NONE);
    }
    const bytes = encodeNext(this.writer, { room: next.code, map: mapId, mode: this.mode });
    for (const c of this.conns) if (c.slot >= 0) this.send(c, bytes);
    this.log(`oda ${this.code}: oylama bitti → ${mapId} (oda ${next.code}, oylar ${counts.join('/')})`);
  }

  close(reason = 'closed') {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    for (const c of [...this.conns]) {
      if (reason !== 'finished') this.send(c, encodeError(this.writer, ERR.ROOM_CLOSED, reason));
      c.transport.close(1000, reason);
    }
    this.conns.clear();
    this.log(`oda ${this.code} kapandı (${reason})`);
    this.onClose(this, reason);
  }
}

export { PROTOCOL_VERSION };
