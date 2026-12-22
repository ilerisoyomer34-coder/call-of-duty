// Sunucusuz oda (src/net/p2p.js, p2pHost.js): bellek içi sahte PeerJS ağıyla oda kurma, kodla katılma, lobi,
// maçı başlatma ve maç bağlantısının sunucudaki kapıdan geçip karşılama alması; kötü niyetli eşin istekleri.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { P2PRooms, parseRoomCode, signalOptions, inviteLink } from '../src/net/p2p.js';
import { assignSides } from '../src/net/p2pHost.js';
import { P2P } from '../src/config.js';
import { DEFAULT_SETTINGS } from '../src/settings.js';
import { PROTOCOL_VERSION } from '../shared/constants.js';
import { MSG, SIDE } from '../shared/net/protocol.js';
import { Writer, encodeHello, encodeSimple, decodeServer } from '../shared/net/codec.js';
import { modeRules } from '../server/game/modes.js';

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));

class Emitter {
  constructor() {
    this.h = new Map();
  }
  on(ev, fn) {
    if (!this.h.has(ev)) this.h.set(ev, []);
    this.h.get(ev).push(fn);
    return this;
  }
  off(ev, fn) {
    this.h.set(ev, (this.h.get(ev) || []).filter((f) => f !== fn));
    return this;
  }
  emit(ev, ...a) {
    for (const f of [...(this.h.get(ev) || [])]) f(...a);
  }
}

// PeerJS'in davranışı: kimlik alınmışsa 'unavailable-id', olmayan eşe bağlanınca 'peer-unavailable', 'raw' veri
// ArrayBuffer olarak, 'json' kopya olarak eşzamansız gelir
class FakeNet {
  constructor() {
    this.peers = new Map();
  }
  createPeer = async (id) => {
    const p = new FakePeer(this, id);
    setTimeout(() => {
      if (this.peers.has(id)) return p.emit('error', { type: 'unavailable-id' });
      this.peers.set(id, p);
      p.emit('open', id);
    }, 0);
    return p;
  };
}

class FakePeer extends Emitter {
  constructor(net, id) {
    super();
    this.net = net;
    this.id = id;
    this.destroyed = false;
    this.disconnected = false;
    this.dcs = new Set();
  }
  connect(dst, opts = {}) {
    const a = new FakeDC(dst, opts);
    const b = new FakeDC(this.id, opts);
    a.other = b;
    b.other = a;
    this.dcs.add(a);
    setTimeout(() => {
      const t = this.net.peers.get(dst);
      if (!t || t.destroyed) return this.emit('error', { type: 'peer-unavailable' });
      t.dcs.add(b);
      t.emit('connection', b);
      setTimeout(() => {
        a.open = b.open = true;
        a.emit('open');
        b.emit('open');
      }, 0);
    }, 0);
    return a;
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.net.peers.get(this.id) === this) this.net.peers.delete(this.id);
    for (const dc of this.dcs) dc.close();
  }
}

class FakeDC extends Emitter {
  constructor(peer, opts) {
    super();
    this.peer = peer;
    this.metadata = opts.metadata;
    this.serialization = opts.serialization || 'binary';
    this.open = false;
    this.closed = false;
  }
  send(d) {
    if (!this.open) return;
    const copy = this.serialization === 'json' ? JSON.parse(JSON.stringify(d)) : d.slice().buffer;
    const o = this.other;
    setTimeout(() => !o.closed && o.emit('data', copy), 0);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.open = false;
    this.emit('close');
    this.other?.close();
  }
}

function fakeGame(name) {
  const g = {
    events: new Emitter(),
    save: { data: { profile: { name } }, update() {} },
    settings: { ...DEFAULT_SETTINGS },
    joined: [],
    found: [],
    joinMatch: (m) => g.joined.push(m),
    onMatchFound: (m) => g.found.push(m),
  };
  return g;
}

// Kısa ısınma: testte maç hemen başlasın
const overrides = { warmup: 0 };

// Protokolle konuşan istemci: taşımaya hello gönderir, gelenleri çözer
function speak(t, match) {
  const w = new Writer(512);
  const got = [];
  t.onmessage = (b) => got.push(decodeServer(b));
  const hello = () => t.send(encodeHello(w, { protocolVersion: PROTOCOL_VERSION, buildHash: '', token: '', room: match.room, primary: 'ak74', secondary: 'd50', pmods: [], smods: [], op: '' }));
  return { got, hello, loaded: () => t.send(encodeSimple(w, MSG.C_LOADED)), last: (type) => [...got].reverse().find((m) => m?.type === type) };
}

async function until(fn, ms = 3000) {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('zaman aşımı');
    await wait(10);
  }
}

test('oda kodu ve davet bağlantısı', () => {
  assert.equal(parseRoomCode('123 456'), '123456');
  assert.equal(parseRoomCode('https://x.github.io/call-of-duty/?oda=654321'), '654321');
  assert.equal(parseRoomCode('12345'), '');
  assert.equal(parseRoomCode('1234567'), '');
  assert.match(inviteLink('123456'), /\?oda=123456$/);
  // ?sinyal= yalnız yerel sayfada: davet bağlantısıyla sahte sinyal sunucusu verilemez
  assert.equal(signalOptions({ hostname: 'evil.example', search: '?sinyal=http://evil.example:9/x' }).host, P2P.signal.host);
  const local = signalOptions({ hostname: 'localhost', search: '?sinyal=http://localhost:9123/p2p' });
  assert.deepEqual([local.host, local.port, local.secure, local.path], ['localhost', 9123, false, '/p2p']);
  // Diskten açılan tek dosyalık sürüm de yerel
  assert.equal(signalOptions({ protocol: 'file:', hostname: '', search: '?sinyal=http://127.0.0.1:9124/p2p' }).port, 9124);
});

test('taraf dağıtımı: birlikte, karşı karşıya, herkes kendine', () => {
  const tdm = modeRules('tdm');
  assert.deepEqual(assignSides(tdm, ['a', 'b', 'c'], 'together').map((x) => x.side), [0, 0, 0]);
  assert.deepEqual(assignSides(tdm, ['a', 'b', 'c', 'd'], 'versus').map((x) => x.side), [0, 1, 0, 1]);
  // Taraf dolunca öbürüne (4v4'te beş kişi birlikte)
  assert.deepEqual(assignSides(tdm, ['a', 'b', 'c', 'd', 'e'], 'together').map((x) => x.side), [0, 0, 0, 0, 1]);
  assert.ok(assignSides(modeRules('dm'), ['a', 'b'], 'versus').every((x) => x.side === SIDE.NONE));
  // Co-op'ta insanlar hep mavi
  assert.ok(assignSides(modeRules('coop'), ['a', 'b'], 'versus').every((x) => x.side === 0));
});

test('oda kur, kodla katıl, mod seç, maçı başlat, maç bağlantıları karşılanır', async () => {
  const net = new FakeNet();
  const hostGame = fakeGame('Komutan');
  const guestGame = fakeGame('Ece');
  const host = new P2PRooms(hostGame, { createPeer: net.createPeer, overrides });
  const guest = new P2PRooms(guestGame, { createPeer: net.createPeer, overrides });
  hostGame.p2p = host;
  guestGame.p2p = guest;
  try {
    const r = await host.openRoom();
    assert.ok(r.ok, JSON.stringify(r));
    assert.match(r.code, /^\d{6}$/);
    assert.ok(net.peers.has(P2P.prefix + r.code));
    assert.equal(host.party.members.length, 1);

    // Yanlış kod
    const bad = await new P2PRooms(fakeGame('Kaan'), { createPeer: net.createPeer }).joinRoom('000000' === r.code ? '111111' : '000000');
    assert.equal(bad.error, 'not_found');

    const j = await guest.joinRoom(`${r.code.slice(0, 3)} ${r.code.slice(3)}`);
    assert.ok(j.ok, JSON.stringify(j));
    await until(() => host.members.length === 2 && guest.members.length === 2);
    assert.equal(guest.party.leader, host.myId);
    assert.deepEqual(guest.members.map((m) => m.name).sort(), ['Ece', 'Komutan']);
    // Mod oda sahibinde: katılan değiştiremez, oda sahibinin seçimini görür
    assert.equal(guest.setMode('dm').error, 'not_leader');
    host.setMode('coop');
    await until(() => guest.mode === 'coop');

    // Maç: oda sahibi katılır, katılana 'start' gelir
    assert.ok(host.startMatch().ok);
    assert.equal(hostGame.joined.length, 1);
    const match = hostGame.joined[0];
    assert.equal(match.p2p, true);
    await until(() => guestGame.found.length === 1);
    assert.equal(guestGame.found[0].room, match.room);
    assert.equal(guestGame.found[0].p2p, true);

    // Oda sahibinin kendi bağlantısı (bellek içi) ve katılanın veri kanalı aynı odaya
    const ht = host.openTransport(match);
    const hc = speak(ht, match);
    ht.onopen = () => hc.hello();
    const gt = guest.openTransport(guestGame.found[0]);
    const gc = speak(gt, guestGame.found[0]);
    gt.onopen = () => gc.hello();
    await until(() => hc.last(MSG.S_WELCOME) && gc.last(MSG.S_WELCOME));
    const room = host.rooms.get(match.room);
    const humans = room.sim.humans();
    assert.equal(humans.length, 2);
    assert.deepEqual(humans.map((p) => p.side), [0, 0], 'Co-op: ikisi de mavi');
    assert.deepEqual(humans.map((p) => p.name).sort(), ['Ece', 'Komutan']);
    hc.loaded();
    gc.loaded();
    await until(() => gc.last(MSG.S_SNAPSHOT) && hc.last(MSG.S_SNAPSHOT));

    // Oda sahibi odayı kapatınca katılanın maç bağlantısı ve lobisi düşer
    let gClosed = false;
    gt.onclose = () => (gClosed = true);
    host.leave();
    await until(() => gClosed && guest.role === null);
    assert.equal(host.rooms, null);
  } finally {
    host.reset();
    guest.reset();
  }
});

test('kötü niyetli eş: sürüm, kimliksiz maç bağlantısı, bozuk ileti, çıkarma ve maç sürerken katılma', async () => {
  const net = new FakeNet();
  const hostGame = fakeGame('Komutan');
  const host = new P2PRooms(hostGame, { createPeer: net.createPeer, overrides });
  try {
    const { code } = await host.openRoom();
    const hostId = P2P.prefix + code;
    const rogue = await net.createPeer('rogue1');
    await wait(5);
    // Farklı sürüm reddedilir
    const v = rogue.connect(hostId, { metadata: { kind: 'lobby' }, serialization: 'json' });
    const got = [];
    v.on('data', (d) => got.push(d));
    v.on('open', () => v.send({ t: 'hello', v: PROTOCOL_VERSION + 1, id: 'abcdefgh12', name: 'Kötü', tag: '1234' }));
    await until(() => got.some((d) => d.t === 'refuse'));
    assert.equal(got.find((d) => d.t === 'refuse').reason, 'version');
    assert.equal(host.members.length, 1);
    // Odaya girmemiş eşin maç bağlantısı kapatılır
    const g = rogue.connect(hostId, { metadata: { kind: 'game', room: 'X' }, serialization: 'raw' });
    await until(() => g.closed);
    // Bozuk lobi iletisi (dizi) bağlantıyı düşürür
    const b = rogue.connect(hostId, { metadata: { kind: 'lobby' }, serialization: 'json' });
    b.on('open', () => b.send([1, 2, 3]));
    await until(() => b.closed);
    // Geçersiz ad "Asker" olur
    const guestGame = fakeGame('x');
    const guest = new P2PRooms(guestGame, { createPeer: net.createPeer, overrides });
    assert.ok((await guest.joinRoom(code)).ok);
    await until(() => host.members.length === 2);
    assert.equal(host.members[1].name, 'Asker');

    // Maç sürerken gelen yeni üye maça çağrılır
    host.setTeams('versus');
    host.setMode('tdm');
    host.startMatch();
    await until(() => guestGame.found.length === 1);
    const lateGame = fakeGame('Mert');
    const late = new P2PRooms(lateGame, { createPeer: net.createPeer, overrides });
    assert.ok((await late.joinRoom(code)).ok);
    await until(() => lateGame.found.length === 1);
    assert.equal(lateGame.found[0].room, hostGame.joined[0].room);
    const room = host.rooms.get(hostGame.joined[0].room);
    assert.equal(room.allowed.get(host.members[1].id).side, 1, 'karşı karşıya: ikinci kişi kırmızı');

    // Çıkarılan üye odadan düşer
    host.kick(host.members[1].id);
    await until(() => guest.role === null && host.members.length === 2);
    // Canlılık: sesi kesilen katılan düşer; oda sahibinin sesi kesilince katılan "bağlantı koptu" der
    assert.ok(host.pingTimer && late.pingTimer, 'iki tarafta da canlılık sinyali');
    const pinged = [];
    late.hostDc.on('data', (d) => d.t === 'ping' && pinged.push(d));
    host.heartbeat();
    await until(() => pinged.length === 1);
    const lm = host.members[1];
    lm.seen = Date.now() - P2P.idleSec * 1000 - 1;
    host.heartbeat();
    assert.equal(host.members.length, 1);
    const late2Game = fakeGame('Nur');
    const late2 = new P2PRooms(late2Game, { createPeer: net.createPeer, overrides });
    assert.ok((await late2.joinRoom(code)).ok);
    const msgs = [];
    late2Game.events.on('message', (t) => msgs.push(t));
    late2.hostSeen = Date.now() - P2P.idleSec * 1000 - 1;
    late2.heartbeat();
    assert.equal(late2.role, null);
    assert.equal(late2.pingTimer, null);
    assert.match(msgs[0], /BAĞLANTI KOPTU/);
    // Sayfa kapanırken (pagehide) oda sahibi odayı hemen kapatır
    host.closeNow();
    assert.equal(host.role, null);
    assert.ok(host.peer === null);
    late.reset();
  } finally {
    host.reset();
  }
});
