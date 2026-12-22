// Sunucusuz oda (kullanıcı isteği "sunucuyu kaldır, oda kurulsun, kod çıksın, arkadaşına atınca beraber
// oynayalım"; ayarlar config.js → P2P). Oda kuranın tarayıcısı maçı yönetir (src/net/p2pHost.js: sunucunun oda
// kodu aynen), arkadaşlar 6 haneli kodla WebRTC üzerinden doğrudan ona bağlanır. Birbirini bulmak için PeerJS'in
// ücretsiz ortak sinyal sunucusu (yalnız el sıkışma; oyun trafiği ondan geçmez, DTLS ile şifreli).
//   Oda sahibi: PeerJS kimliği P2P.prefix + kod. Gelen iki tür veri bağlantısı: 'lobby' (JSON: katılım, üye listesi,
//     maç başladı) ve 'game' (ikili: sunucunun /game bağlantısının aynısı, her maç için yeni bağlantı). Kendi maç
//     bağlantısı bellek içi (ağ yok). Odada kimse yokken de maç başlatılabilir (botlara karşı, internetsiz).
//   Katılan: rastgele kimlikle sinyal sunucusuna bağlanır, oda sahibine 'lobby' bağlantısı açar, 'hello' yollar;
//     maç başlayınca 'start' gelir ve oyun her zamanki gibi bağlanır (gameClient → openTransport).
// Karşı taraf hep güvenilmez: lobi iletileri boyut/sıklık/biçim denetiminden geçer, adlar shared/names.js
// kurallarıyla temizlenir, maç bağlantısı sunucudaki kapının (connection.js) aynısından geçer.
import { P2P, NET } from '../config.js';
import { EV } from '../events.js';
import { PROTOCOL_VERSION } from '../../shared/constants.js';
import { createStats } from '../../shared/net/transport.js';
import { NetSim } from '../../shared/net/netsim.js';
import { validateName, displayName } from '../../shared/names.js';
import { COOP_LEVELS } from '../../shared/sim/coop.js';
import { modeRules, isCampaign, humanCap } from '../../server/game/modes.js';
import { saveSettings } from '../settings.js';
import { createHost } from './hostBackend.js';
import MODES from '../data/modes.json' with { type: 'json' };

/* global __BUILD_HASH__ */
const BUILD_HASH = typeof __BUILD_HASH__ === 'string' ? __BUILD_HASH__ : '';

// Maç arka ucundaki çağrının sonucu işçide Promise, ana iş parçacığında hemen: ikisini aynı yoldan sürdür
function after(r, fn) {
  if (typeof r?.then === 'function') r.then(fn);
  else fn(r);
}

const ID_RE = /^[a-z0-9]{8,32}$/;
const TAG_RE = /^\d{4}$/;
const ROOM_RE = /^[0-9A-Z]{4,8}$/;
const TEAMS = ['together', 'versus'];

// Kullanıcıya görünen hata metinleri (onlineScreen.msg)
export const P2P_ERRORS = {
  noname: 'Önce oyuncu adını gir.',
  bad_code: 'Oda kodu 6 rakam olmalı.',
  signal: 'Bağlantı kurulamadı: internetini denetle ve yeniden dene.',
  not_found: 'Bu kodla açık oda yok. Kodu denetle; oda kapanmış olabilir.',
  unreachable: 'Oda sahibine bağlanılamadı. İkinizden birinin ağı doğrudan bağlantıya izin vermiyor olabilir; başka ağla (örneğin mobil veri yerine Wi-Fi) dene.',
  full: 'Oda dolu.',
  version: 'Oda sahibinin oyunu farklı sürümde. İkiniz de sayfayı yenileyin (uygulamada menüdeki Güncelle).',
  busy: 'Zaten bir odadasın.',
  not_leader: 'Maçı oda sahibi başlatır.',
  closed: 'Oda kapandı.',
  kicked: 'Oda sahibi seni odadan çıkardı.',
  lost: 'Oda sahibiyle bağlantı koptu.',
  no_room: 'Önce oda kur ya da bir odaya katıl.',
};

export const p2pErrorText = (code) => P2P_ERRORS[code] || P2P_ERRORS.signal;

function randomDigits(n) {
  const a = new Uint32Array(n);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (x) => String(x % 10)).join('');
}

function randomId() {
  const a = new Uint8Array(10);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
}

// Yalnız oda kodunun rakamları (kopyalanan metinde boşluk ya da bağlantı olabilir)
export function parseRoomCode(raw) {
  const s = String(raw || '');
  const m = s.match(/[?&]oda=(\d+)/);
  const digits = (m ? m[1] : s).replace(/\D/g, '');
  return digits.length === P2P.codeDigits ? digits : '';
}

export function inviteLink(code) {
  return `${NET.gameUrl}?${P2P.invite}=${code}`;
}

// Sinyal sunucusu: P2P.signal; yerel denemede (localhost sayfası) ?sinyal=http://localhost:9000/yol ile yerel
// PeerServer (duman testi). Başka sayfada yok sayılır: davet bağlantısıyla sahte sinyal sunucusu verilemesin.
export function signalOptions(loc = globalThis.location) {
  const S = P2P.signal;
  try {
    // Yerel dosya (tek dosyalık sürüm diskten açılmış) da yerel sayılır: duman testi ve yerel deneme
    const local = loc && (loc.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(loc.hostname));
    const raw = local ? new URLSearchParams(loc.search).get('sinyal') : '';
    if (raw) {
      const u = new URL(raw);
      return { host: u.hostname, port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80), secure: u.protocol === 'https:', path: u.pathname || '/', key: S.key };
    }
  } catch {
    /* geçersiz adres: ortak sunucu */
  }
  return { host: S.host, port: S.port, secure: S.secure, path: S.path, key: S.key };
}

function toBytes(d) {
  if (d instanceof ArrayBuffer) return new Uint8Array(d);
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  return null;
}

// Veri kanalı üstünde oyun taşıması (WsTransport arayüzü: onopen/onmessage/onclose, send, close, pump, setNetsim).
// Ağ benzetimi (konsol net_fakelag) iki yönde NetSim kuyruğuyla.
export class PeerTransport {
  constructor(dc) {
    this.dc = dc;
    this.stats = createStats();
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
    this.closed = false;
    const now = () => performance.now();
    this.out = new NetSim({ now, random: Math.random, deliver: (b) => this.rawSend(b) });
    this.inn = new NetSim({ now, random: Math.random, deliver: (b) => this.onmessage?.(b) });
    dc.on('open', () => this.onopen?.());
    dc.on('data', (d) => {
      const b = toBytes(d);
      if (!b) return;
      this.stats.bytesIn += b.length;
      this.stats.msgsIn++;
      this.inn.send(new Uint8Array(b));
    });
    const gone = () => {
      if (this.closed && this.reported) return;
      this.closed = true;
      this.reported = true;
      this.onclose?.(1000, '');
    };
    dc.on('close', gone);
    dc.on('error', gone);
  }

  setNetsim(p) {
    this.out.setProfile(p);
    this.inn.setProfile(p);
  }

  pump() {
    this.out.pump();
    this.inn.pump();
  }

  send(bytes) {
    this.out.send(bytes);
  }

  // Kopya gönderilir: kodlayıcının tamponu bir sonraki iletide yeniden yazılır, PeerJS ise doluyken iletiyi bekletir
  rawSend(bytes) {
    if (this.closed || !this.dc.open) return;
    this.stats.bytesOut += bytes.length;
    this.stats.msgsOut++;
    this.dc.send(bytes.slice());
  }

  get bufferedAmount() {
    return this.dc.dataChannel?.bufferedAmount || 0;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.dc.close();
    } catch {
      /* zaten kapalı */
    }
  }
}

// Oda sahibinin kendi maç bağlantısı (bellek içi uç) için aynı arayüz
class LocalTransport {
  constructor(end) {
    this.end = end;
    this.stats = end.stats;
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
    end.onmessage = (b) => this.onmessage?.(b);
    end.onclose = (code, reason) => this.onclose?.(code, reason);
    setTimeout(() => this.onopen?.(), 0);
  }

  get closed() {
    return this.end.closed;
  }

  setNetsim() {}
  pump() {}

  send(bytes) {
    this.end.send(bytes);
  }

  get bufferedAmount() {
    return 0;
  }

  close(code, reason) {
    this.end.close(code, reason);
  }
}

export class P2PRooms {
  /**
   * @param game oyun (events, settings, save, onMatchFound, net)
   * @param {{ createPeer?: (id: string) => Promise<any>, overrides?: object, log? }} o
   *   createPeer: PeerJS Peer'i kurar (testlerde bellek içi sahte ağ); overrides: odaların kurallarına (testler)
   */
  constructor(game, o = {}) {
    this.game = game;
    this.createPeer = o.createPeer || defaultPeer;
    this.overrides = o.overrides || {};
    this.log = o.log || (() => {});
    this.role = null; // 'host' | 'guest' | null
    this.state = 'idle'; // idle | opening | open | joining | error
    this.code = '';
    this.peer = null;
    this.members = []; // { id, name, tag, host, peer?, dc?, games? }
    this.match = null; // süren maç { room, kind, mode, map } (oda sahibinin son odası)
    this.host = null; // maçın arka ucu (hostBackend.js: işçide ya da ana iş parçacığında)
    this.hostWait = null; // işçi kurulurken Promise
    this.hostGen = 0; // her sıfırlamada artar: geç kurulan arka uç atılır
    this.hostDc = null; // katılanın oda sahibine lobi bağlantısı
    this.pendingJoin = ''; // davet bağlantısındaki kod (ad girilince katılınır)
    this.ops = 0; // her açma/katılma/ayrılma yeni işlem: eski işlemin geç gelen sonucu yok sayılır
    this.hostSettings = { mode: null, level: null, teams: null }; // katılan: oda sahibinin seçimi
    this.hostSeen = 0; // katılan: oda sahibinden son ileti (canlılık)
    this.pingTimer = null;
    game.events?.on?.(EV.PROFILE_CHANGED, () => this.tryPendingJoin());
    // Sayfa kapanırken odadan düzgün çık: karşı taraf beklemeden görsün (olmazsa canlılık sinyali yakalar)
    globalThis.addEventListener?.('pagehide', () => this.closeNow());
  }

  // Canlılık (P2P.pingSec): sessiz kalan katılan odadan düşer, sessiz oda sahibi odayı kapatmış sayılır
  heartbeat() {
    const now = Date.now();
    const idle = P2P.idleSec * 1000;
    if (this.role === 'host') {
      for (const m of [...this.members]) {
        if (m.host) continue;
        if (now - m.seen > idle) {
          this.dropMember(m, false);
          this.game.events?.emit?.('message', `${m.name} bağlantısı koptu`, 'warn');
          continue;
        }
        try {
          if (m.dc?.open) m.dc.send({ t: 'ping' });
        } catch {
          /* kanal kapandı */
        }
      }
    } else if (this.role === 'guest' && this.state === 'open') {
      if (now - this.hostSeen > idle) return this.onHostGone(this.ops, 'lost');
      try {
        if (this.hostDc?.open) this.hostDc.send({ t: 'ping' });
      } catch {
        /* kanal kapandı */
      }
    }
  }

  startHeartbeat() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.heartbeat(), P2P.pingSec * 1000);
  }

  // Sayfa kapanıyor: zamanlayıcı beklemeden kapat (setTimeout artık çalışmaz)
  closeNow() {
    if (!this.role) return;
    const peer = this.peer;
    this.leave();
    try {
      peer?.destroy();
    } catch {
      /* zaten kapalı */
    }
  }

  // --- Kimlik: cihazda bir kez üretilen rastgele kimlik ve 4 haneli etiket (sunucu hesabından bağımsız) ---
  identity() {
    const P = this.game.save.data.profile;
    if (!P.name) return null;
    if (!ID_RE.test(P.p2pId || '') || !TAG_RE.test(P.p2pTag || '')) {
      P.p2pId = randomId();
      P.p2pTag = randomDigits(4);
      this.game.save.update(null, { now: true });
    }
    return { id: P.p2pId, name: P.name, tag: P.p2pTag };
  }

  get myId() {
    return this.game.save.data.profile.p2pId || '';
  }

  get busy() {
    return this.state === 'opening' || this.state === 'joining';
  }

  // Ekran için takım görünümü (sunucu partisiyle aynı alanlar) ya da null
  get party() {
    if (!this.role || this.state !== 'open') return null;
    const host = this.members.find((m) => m.host);
    return {
      id: this.code,
      code: this.code,
      leader: host?.id || '',
      members: this.members.map((m) => ({ id: m.id, name: m.name, tag: m.tag, host: m.host, status: 'online' })),
      mode: this.mode,
      level: this.level,
      teams: this.teams,
      match: this.match,
      p2p: true,
    };
  }

  get isLeader() {
    return this.role !== 'guest';
  }

  // Oda sahibinin seçimleri (katılan için oda sahibinin yolladığı)
  get mode() {
    if (this.role === 'guest' && this.hostSettings.mode) return this.hostSettings.mode;
    const m = this.game.settings.onlineMode;
    return MODES.modes.some((x) => x.id === m && x.available) ? m : MODES.modes.find((x) => x.available).id;
  }

  get level() {
    if (this.role === 'guest' && this.hostSettings.level) return this.hostSettings.level;
    const id = String(this.game.settings.coopLevel || '');
    return COOP_LEVELS[id] ? id : Object.keys(COOP_LEVELS)[0];
  }

  get teams() {
    if (this.role === 'guest' && this.hostSettings.teams) return this.hostSettings.teams;
    return TEAMS.includes(this.game.settings.onlineTeams) ? this.game.settings.onlineTeams : 'together';
  }

  changed() {
    this.game.events?.emit?.(EV.P2P_CHANGED, this.party);
  }

  // PeerJS kimliğiyle sinyal sunucusuna bağlan: 'open' gelince çözülür
  async openPeer(id) {
    const peer = await this.createPeer(id);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => done(Object.assign(new Error('zaman aşımı'), { type: 'timeout' })), P2P.openTimeoutMs);
      const done = (err) => {
        clearTimeout(timer);
        peer.off?.('open', onOpen);
        peer.off?.('error', onErr);
        if (err) reject(err);
        else resolve();
      };
      const onOpen = () => done(null);
      const onErr = (e) => done(e || new Error('sinyal'));
      peer.on('open', onOpen);
      peer.on('error', onErr);
    }).catch((e) => {
      try {
        peer.destroy();
      } catch {
        /* zaten kapalı */
      }
      throw e;
    });
    return peer;
  }

  // --- Oda sahibi ---
  // Oda sahibinin odaları (testler ve konsol: yalnız maç ana iş parçacığındaysa; işçideyse null)
  get rooms() {
    return this.host?.rooms ?? null;
  }

  // Maçın arka ucunu kur (bir kez): işçi kurulabiliyorsa maç orada döner (hostBackend.js)
  ensureHost() {
    if (this.host || this.hostWait) return;
    const gen = this.hostGen;
    const made = createHost({
      log: this.log,
      overrides: this.overrides,
      buildHash: BUILD_HASH,
      onRoom: (room) => {
        this.match = { room: room.code, kind: room.kind, mode: room.mode, map: room.mapId };
        this.broadcast();
      },
      onRoomClosed: (code) => {
        if (this.match?.room === code) {
          this.match = null;
          this.broadcast();
        }
      },
    });
    if (typeof made?.then !== 'function') {
      this.host = made;
      return;
    }
    this.hostWait = made.then((h) => {
      // Kurulurken odadan çıkıldıysa (sıfırlama) bu arka uç kullanılmaz
      if (gen !== this.hostGen) {
        h.dispose('closed');
        return null;
      }
      this.hostWait = null;
      this.host = h;
      return h;
    });
  }

  // Arka uç hazırsa hemen, işçi kuruluyorsa kurulunca (bu sıfırlanmadıysa) fn(host)
  withHost(fn) {
    this.ensureHost();
    if (this.host) return fn(this.host);
    const gen = this.hostGen;
    this.hostWait?.then((h) => {
      if (h && gen === this.hostGen) fn(h);
    });
  }


  // Oda kur: 6 haneli kod alınır (alınmışsa yenisi), arkadaşlar bu kodla katılır → { ok, code } | { error }
  async openRoom() {
    if (this.role) return this.role === 'host' && this.state === 'open' ? { ok: true, code: this.code } : { error: 'busy' };
    const me = this.identity();
    if (!me) return { error: 'noname' };
    const op = ++this.ops;
    this.role = 'host';
    this.state = 'opening';
    this.changed();
    let peer = null;
    let code = '';
    let error = 'signal';
    for (let i = 0; i < P2P.codeTries && !peer; i++) {
      code = randomDigits(P2P.codeDigits);
      try {
        peer = await this.openPeer(P2P.prefix + code);
      } catch (e) {
        if (op !== this.ops) return { error: 'closed' };
        if (e?.type !== 'unavailable-id') break;
      }
    }
    if (op !== this.ops) {
      peer?.destroy();
      return { error: 'closed' };
    }
    if (!peer) {
      this.reset();
      this.state = 'error';
      this.changed();
      return { error };
    }
    this.peer = peer;
    this.code = code;
    this.ensureHost();
    this.members = [{ ...me, host: true }];
    peer.on('connection', (dc) => this.onIncoming(dc));
    // Sinyal sunucusundan kopunca yeniden bağlan: kurulmuş bağlantılar ve süren maç etkilenmez, yalnız yeni katılım
    peer.on('disconnected', () => {
      if (this.peer !== peer || peer.destroyed) return;
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => {
        if (this.peer === peer && !peer.destroyed && peer.disconnected) peer.reconnect();
      }, P2P.reconnectSec * 1000);
    });
    peer.on('error', () => {});
    this.state = 'open';
    this.startHeartbeat();
    this.changed();
    return { ok: true, code };
  }

  onIncoming(dc) {
    const kind = dc.metadata?.kind;
    if (kind === 'lobby') this.acceptLobby(dc);
    else if (kind === 'game') this.acceptGame(dc);
    else dc.close();
  }

  acceptLobby(dc) {
    let member = null;
    let windowStart = Date.now();
    let count = 0;
    const timer = setTimeout(() => {
      if (!member) dc.close();
    }, P2P.joinTimeoutMs);
    const refuse = (reason) => {
      try {
        dc.send({ t: 'refuse', reason });
      } catch {
        /* kanal kapalı */
      }
      setTimeout(() => dc.close(), 300);
    };
    dc.on('data', (d) => {
      const now = Date.now();
      if (now - windowStart > 1000) {
        windowStart = now;
        count = 0;
      }
      if (++count > P2P.lobbyMsgPerSec || !d || typeof d !== 'object' || Array.isArray(d)) return dc.close();
      let size = 0;
      try {
        size = JSON.stringify(d).length;
      } catch {
        return dc.close();
      }
      if (size > P2P.lobbyMaxBytes) return dc.close();
      if (member) {
        // Katılandan yalnız canlılık sinyali beklenir (oda kararları sahibinde)
        member.seen = now;
        return;
      }
      if (d.t !== 'hello') return dc.close();
      clearTimeout(timer);
      if (d.v !== PROTOCOL_VERSION || (BUILD_HASH && d.build !== BUILD_HASH)) return refuse('version');
      const id = typeof d.id === 'string' && ID_RE.test(d.id) ? d.id : '';
      if (!id) return dc.close();
      // Aynı kişi yeniden bağlandıysa (sayfa yenilendi) eskisinin yerine geçer
      const old = this.members.find((m) => m.id === id && !m.host);
      if (old) this.dropMember(old, false);
      if (this.members.some((m) => m.id === id)) return dc.close();
      if (this.members.length >= P2P.maxMembers) return refuse('full');
      const v = validateName(typeof d.name === 'string' ? d.name : '');
      member = { id, name: v.ok ? v.name : 'Asker', tag: typeof d.tag === 'string' && TAG_RE.test(d.tag) ? d.tag : '0000', host: false, peer: dc.peer, dc, games: new Set(), seen: now };
      this.members.push(member);
      this.broadcast();
      this.game.events?.emit?.('message', `${member.name} odaya katıldı`, 'info');
      // Maç sürüyorsa yeni gelen de katılır (yer varsa)
      this.sendStartTo(member);
    });
    dc.on('close', () => {
      clearTimeout(timer);
      if (member && this.members.includes(member)) {
        this.dropMember(member, false);
        this.game.events?.emit?.('message', `${member.name} odadan ayrıldı`, 'info');
      }
    });
    dc.on('error', () => {});
  }

  // Maç bağlantısı: yalnız odaya katılmış eşten (kimliği lobi bağlantısı belirler)
  acceptGame(dc) {
    const member = this.members.find((m) => !m.host && m.peer === dc.peer);
    if (!member) return dc.close();
    member.games.add(dc);
    dc.on('open', () => {
      const t = {
        stats: createStats(),
        send(b) {
          if (!dc.open) return;
          t.stats.bytesOut += b.length;
          t.stats.msgsOut++;
          dc.send(b.slice());
        },
        close() {
          try {
            dc.close();
          } catch {
            /* zaten kapalı */
          }
        },
      };
      if (!this.host) return t.close();
      const h = this.host.attach(t, { id: member.id, name: member.name, tag: member.tag });
      dc.on('data', (d) => {
        const b = toBytes(d);
        if (b) {
          t.stats.bytesIn += b.length;
          t.stats.msgsIn++;
          // Maç trafiği de canlılık sayılır (yükleme ekranında lobi sinyali gecikebilir)
          member.seen = Date.now();
          h.receive(b);
        } else t.close();
      });
      dc.on('close', () => h.closed());
    });
    dc.on('close', () => member.games.delete(dc));
    dc.on('error', () => {});
  }

  dropMember(m, tell) {
    this.members = this.members.filter((x) => x !== m);
    if (tell) {
      try {
        m.dc?.send({ t: 'kick' });
      } catch {
        /* kanal kapalı */
      }
    }
    for (const g of m.games || []) g.close();
    setTimeout(() => m.dc?.close(), tell ? 300 : 0);
    this.broadcast();
  }

  kick(id) {
    if (this.role !== 'host') return { error: 'not_leader' };
    const m = this.members.find((x) => x.id === id && !x.host);
    if (m) this.dropMember(m, true);
    return { ok: true };
  }

  lobbyState() {
    return {
      t: 'lobby',
      code: this.code,
      members: this.members.map((m) => ({ id: m.id, name: m.name, tag: m.tag, host: m.host })),
      mode: this.mode,
      level: this.level,
      teams: this.teams,
      match: this.match,
    };
  }

  broadcast() {
    if (this.role !== 'host') return this.changed();
    const s = this.lobbyState();
    for (const m of this.members) {
      if (m.host || !m.dc?.open) continue;
      try {
        m.dc.send(s);
      } catch {
        /* kanal kapandı: close olayı üyeyi düşürür */
      }
    }
    this.changed();
  }

  setMode(id) {
    if (this.role === 'guest') return { error: 'not_leader' };
    if (!MODES.modes.some((m) => m.id === id && m.available)) return { error: 'bad_mode' };
    this.game.settings.onlineMode = id;
    this.saveSettings();
    this.broadcast();
    return { ok: true };
  }

  setLevel(id) {
    if (this.role === 'guest' || !COOP_LEVELS[id]) return { error: 'not_leader' };
    this.game.settings.coopLevel = id;
    this.saveSettings();
    this.broadcast();
    return { ok: true };
  }

  setTeams(v) {
    if (this.role === 'guest' || !TEAMS.includes(v)) return { error: 'not_leader' };
    this.game.settings.onlineTeams = v;
    this.saveSettings();
    this.broadcast();
    return { ok: true };
  }

  saveSettings() {
    saveSettings(this.game.settings);
  }

  // Seçili modda kaç kişi oynayabilir (fazlası katılamaz: ekranda uyarı)
  capacity(mode = this.mode) {
    return isCampaign(mode) ? humanCap(mode) : mode === 'sandbox' ? modeRules('sandbox').max : humanCap(mode);
  }

  // Maçı başlat (oda sahibi). Odada kimse yokken de olur: oda kurulmadan botlara karşı (ağ gerekmez).
  // mode 'sandbox' → deneme odası. Herkes kendi tarafına yazılır, katılanlara 'start' gider, oda sahibi katılır.
  startMatch(mode = this.mode) {
    if (this.role === 'guest') return { error: 'not_leader' };
    if (this.busy) return { error: 'busy' };
    const me = this.identity();
    if (!me) return { error: 'noname' };
    if (!this.role) this.members = [{ ...me, host: true }];
    const kind = mode === 'sandbox' ? 'sandbox' : isCampaign(mode) ? 'campaign' : 'match';
    const prev = this.match?.room;
    const o = { kind, mode, level: kind === 'campaign' ? this.level : null, ids: this.members.map((m) => m.id), teams: this.teams, group: this.code || 'oda' };
    const gen = this.hostGen;
    this.withHost((h) => {
      // Önceki maç sürüyorsa kapanır (herkes yenisine geçer)
      if (prev) h.close(prev, 'replaced');
      after(h.start(o), (info) => {
        if (!info || gen !== this.hostGen) return;
        // Oda açılırken gelen (yer ayrılmamış) yeni katılan maç sürerken gelen gibi yerleştirilir
        for (const m of this.members) if (!m.host) (o.ids.includes(m.id) ? this.sendStart(m) : this.sendStartTo(m));
        this.game.joinMatch?.({ ...this.match, p2p: true });
      });
    });
    return { ok: true };
  }

  sendStart(m) {
    try {
      m.dc?.send({ t: 'start', match: this.match });
    } catch {
      /* kanal kapandı */
    }
  }

  // Maç sürerken gelen: yer varsa ayrılır ve maça çağrılır
  sendStartTo(m) {
    if (!this.match || !this.host) return;
    const host = this.members.find((x) => x.host);
    // Birlikte oynanıyorsa oda sahibinin tarafı (yeri varsa): p2pHost.js → reserveLate
    const together = this.teams === 'together';
    const o = { code: this.match.room, id: m.id, group: together ? this.code : m.id, hostId: host?.id, together };
    after(this.host.late(o), (ok) => {
      if (ok && this.members.includes(m)) this.sendStart(m);
    });
  }

  // --- Katılan ---
  async joinRoom(raw) {
    const code = parseRoomCode(raw);
    if (!code) return { error: 'bad_code' };
    if (this.role) return this.role === 'guest' && this.code === code && this.state === 'open' ? { ok: true } : { error: 'busy' };
    const me = this.identity();
    if (!me) return { error: 'noname' };
    const op = ++this.ops;
    this.role = 'guest';
    this.state = 'joining';
    this.code = code;
    this.changed();
    const fail = (error) => {
      if (op === this.ops) {
        this.reset();
        this.state = 'error';
        this.changed();
      }
      return { error };
    };
    let peer;
    try {
      peer = await this.openPeer(P2P.prefix + 'g' + randomId());
    } catch {
      return fail('signal');
    }
    if (op !== this.ops) {
      peer.destroy();
      return { error: 'closed' };
    }
    this.peer = peer;
    const dc = peer.connect(P2P.prefix + code, { metadata: { kind: 'lobby' }, serialization: 'json', reliable: true });
    this.hostDc = dc;
    const first = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ error: 'unreachable' }), P2P.joinTimeoutMs);
      const finish = (v) => {
        clearTimeout(timer);
        resolve(v);
      };
      peer.on('error', (e) => {
        if (e?.type === 'peer-unavailable') finish({ error: 'not_found' });
      });
      dc.on('open', () => dc.send({ t: 'hello', v: PROTOCOL_VERSION, build: BUILD_HASH, id: me.id, name: me.name, tag: me.tag }));
      dc.on('data', (d) => {
        if (d?.t === 'refuse') return finish({ error: ['version', 'full'].includes(d.reason) ? d.reason : 'unreachable' });
        if (d?.t === 'lobby') finish({ ok: true, d });
      });
      dc.on('close', () => finish({ error: 'unreachable' }));
    });
    if (op !== this.ops) return { error: 'closed' };
    if (first.error) return fail(first.error);
    dc.on('data', (d) => {
      this.hostSeen = Date.now();
      this.onHostMessage(d);
    });
    dc.on('close', () => this.onHostGone(op));
    this.state = 'open';
    this.hostSeen = Date.now();
    this.startHeartbeat();
    this.onHostMessage(first.d);
    return { ok: true };
  }

  onHostMessage(d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'lobby') {
      const members = Array.isArray(d.members) ? d.members.slice(0, P2P.maxMembers) : [];
      this.members = members
        .filter((m) => m && typeof m.id === 'string' && ID_RE.test(m.id))
        .map((m) => {
          const v = validateName(typeof m.name === 'string' ? m.name : '');
          return { id: m.id, name: v.ok ? v.name : 'Asker', tag: TAG_RE.test(m.tag || '') ? m.tag : '0000', host: !!m.host };
        });
      this.hostSettings = {
        mode: MODES.modes.some((x) => x.id === d.mode && x.available) ? d.mode : null,
        level: COOP_LEVELS[d.level] ? d.level : null,
        teams: TEAMS.includes(d.teams) ? d.teams : null,
      };
      this.match = this.cleanMatch(d.match);
      this.changed();
    } else if (d.t === 'start') {
      const m = this.cleanMatch(d.match);
      if (m) this.game.onMatchFound?.({ ...m, p2p: true });
    } else if (d.t === 'kick') {
      this.kicked = true;
    }
  }

  cleanMatch(m) {
    if (!m || typeof m !== 'object' || !ROOM_RE.test(String(m.room || ''))) return null;
    const kind = ['match', 'campaign', 'sandbox'].includes(m.kind) ? m.kind : 'match';
    return { room: String(m.room), kind, mode: typeof m.mode === 'string' ? m.mode.slice(0, 16) : 'tdm', map: typeof m.map === 'string' ? m.map.slice(0, 24) : '' };
  }

  onHostGone(op, reason) {
    if (op !== this.ops) return;
    const why = this.kicked ? 'kicked' : reason || 'closed';
    this.reset();
    this.changed();
    this.game.events?.emit?.('message', p2pErrorText(why).toLocaleUpperCase('tr-TR'), 'warn');
  }

  // --- Maç bağlantısı (gameClient.connect) ---
  openTransport(match) {
    if (this.role === 'guest') {
      if (!this.peer || this.peer.destroyed) return null;
      const dc = this.peer.connect(P2P.prefix + this.code, { metadata: { kind: 'game', room: match.room }, serialization: 'raw', reliable: true });
      return new PeerTransport(dc);
    }
    const me = this.identity();
    if (!this.host || !me) return null;
    return new LocalTransport(this.host.local(me));
  }

  // --- Ayrılma ---
  // Oda sahibi çıkarsa oda kapanır (katılanlara haber verilir); katılan çıkarsa yalnız o ayrılır
  leave() {
    if (this.role === 'host') {
      for (const m of this.members) {
        if (m.host) continue;
        try {
          m.dc?.send({ t: 'closed' });
        } catch {
          /* kanal kapalı */
        }
      }
    }
    this.reset();
    this.state = 'idle';
    this.changed();
    return { ok: true };
  }

  reset() {
    this.ops++;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.pingTimer);
    this.pingTimer = null;
    const peer = this.peer;
    const host = this.role === 'host';
    this.peer = null;
    if (host) this.host?.dispose('closed');
    this.host = null;
    this.hostWait = null;
    this.hostGen++;
    this.match = null;
    this.role = null;
    this.code = '';
    this.members = [];
    this.hostDc = null;
    this.kicked = false;
    this.hostSettings = { mode: null, level: null, teams: null };
    this.state = 'idle';
    // Kapanış iletisi gitsin diye eş biraz sonra kapanır
    if (peer) setTimeout(() => peer.destroy(), host ? 400 : 0);
  }

  // --- Davet bağlantısı (?oda=123456): açılışta okunur, ad varsa hemen yoksa ad girilince katılınır ---
  consumeInvite() {
    let code = '';
    try {
      const u = new URL(location.href);
      code = parseRoomCode(u.searchParams.get(P2P.invite) || '');
      if (!u.searchParams.has(P2P.invite)) return '';
      u.searchParams.delete(P2P.invite);
      history.replaceState(history.state, '', u.pathname + (u.search === '?' ? '' : u.search) + u.hash);
    } catch {
      return '';
    }
    this.pendingJoin = code;
    return code;
  }

  tryPendingJoin() {
    const code = this.pendingJoin;
    if (!code || !this.game.save.data.profile.name || this.role) return false;
    this.pendingJoin = '';
    this.game.online?.open?.();
    this.game.online?.joinCode?.(code);
    return true;
  }

  me() {
    const id = this.identity();
    return id ? displayName(id.name, id.tag) : '';
  }
}

async function defaultPeer(id) {
  const { Peer } = await import('peerjs');
  return new Peer(id, { ...signalOptions(), debug: 0 });
}
