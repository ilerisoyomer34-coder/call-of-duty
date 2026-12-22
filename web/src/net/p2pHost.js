// Sunucusuz odanın maç tarafı (oda sahibinin tarayıcısında; lobi ve bağlantılar src/net/p2p.js): sunucunun oda
// kodu (server/game/room.js → Room, MatchSim, botlar, Rekabetçi, Co-op) burada aynen çalışır, böylece kurallar ve
// ağ protokolü sunuculu maçla birebir aynı kalır. Bağlantı kapısı da sunucununki (server/game/connection.js):
// arkadaşın bağlantısı güvenilmez sayılır, sürüm/derleme özeti ve ileti sınırları denetlenir.
//   HostRooms: RoomManager'ın tarayıcı karşılığı. Çarpışma dünyası dosyadan değil harita kodundan kurulur (istemci
//     aynı kodu çalıştırıyor; tools/export-collision.mjs de böyle üretir ve testler eşliği denetler).
//   HostGateway: veri kanalını ya da oda sahibinin kendi bellek içi ucunu oyun bağlantısı olarak bağlar.
import { CollisionWorld } from '../../shared/sim/collision.js';
import { SIDE } from '../../shared/net/protocol.js';
import { Writer } from '../../shared/net/codec.js';
import { memoryPair } from '../../shared/net/transport.js';
import { COOP_LEVELS } from '../../shared/sim/coop.js';
import { Room } from '../../server/game/room.js';
import { CODE_ALPHABET, MM, modeRules } from '../../server/game/modes.js';
import { attachGameConnection } from '../../server/game/connection.js';
import { buildMission } from '../level.js';
import { ARENA_BUILDERS } from '../maps/index.js';
import ARENAS from '../data/arenas.json' with { type: 'json' };

function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomInt(n) {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] % n;
}

export class HostRooms {
  /**
   * @param {{ log?, now?, overrides?, onCreate?: (room) => void, onClose?: (room, reason) => void }} o
   *   overrides: kurallara yazılır (testlerde kısa ısınma/süre)
   */
  constructor({ log = () => {}, now, overrides = {}, onCreate = null, onClose = null } = {}) {
    this.log = log;
    this.now = now;
    this.overrides = overrides;
    this.onCreate = onCreate;
    this.onClose = onClose;
    this.rooms = new Map();
    this.worlds = new Map();
    this.mapTurn = randomInt(MM.maps.length);
    // Saçılma tohumlarının gizli payı (sunucudaki SERVER_SECRET'in karşılığı): her oda sahibinde ayrı
    this.secret = randomHex(16);
  }

  world(mapId) {
    let w = this.worlds.get(mapId);
    if (!w) {
      w = new CollisionWorld();
      if (ARENA_BUILDERS[mapId]) ARENA_BUILDERS[mapId](w);
      else buildMission(w, mapId);
      this.worlds.set(mapId, w);
    }
    return w;
  }

  newCode() {
    for (;;) {
      let c = '';
      for (let i = 0; i < 6; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  // RoomManager.create ile aynı: kind 'match' oylamayla sıradaki haritaya geçer, 'campaign' seviyenin haritasında
  create(kind, mode, mapId = null, level = null) {
    const rules = kind === 'sandbox' ? { ...modeRules('sandbox') } : { ...modeRules(mode), ...this.overrides };
    if (kind === 'campaign') {
      rules.level = String(level);
      mapId = COOP_LEVELS[rules.level].map;
    }
    if (!mapId || !ARENAS[mapId]) mapId = MM.maps[this.mapTurn++ % MM.maps.length];
    const code = this.newCode();
    const room = new Room({
      code,
      kind,
      mode: kind === 'sandbox' ? 'sandbox' : mode,
      rules,
      mapId,
      world: this.world(mapId),
      arena: ARENAS[mapId],
      secret: this.secret,
      log: this.log,
      now: this.now,
      seed: randomInt(1 << 30),
      cutoffSec: MM.joinCutoffSec,
      maps: MM.maps,
      nextRoom: kind === 'match' ? (next) => this.create(kind, mode, next) : null,
      onClose: (r, reason) => {
        this.rooms.delete(r.code);
        this.onClose?.(r, reason);
      },
    });
    this.rooms.set(code, room);
    this.log(`oda ${code} açıldı (${kind}, ${room.mode}, ${mapId})`);
    this.onCreate?.(room);
    return room;
  }

  get(code) {
    return this.rooms.get(String(code || '').toUpperCase()) || null;
  }

  closeAll(reason = 'shutdown') {
    for (const r of [...this.rooms.values()]) r.close(reason);
  }
}

// Odaya konan oyuncuların tarafı. together: herkes ilk insan tarafına (dolarsa sonrakine), versus: insan tarafları
// sırayla; herkes kendine modunda taraf yok. → [{ id, side }]
export function assignSides(rules, ids, teams = 'together') {
  if (rules.sides !== 2) return ids.map((id) => ({ id, side: SIDE.NONE }));
  const sides = rules.humanSides;
  const left = sides.map((s) => rules.perSide[s]);
  const out = [];
  ids.forEach((id, i) => {
    let k = teams === 'versus' && sides.length > 1 ? i % sides.length : 0;
    // Seçilen taraf doluysa yeri olan ilk taraf; hiç yer yoksa oda dolu hatasını katılırken alır
    if (left[k] <= 0) k = Math.max(0, left.findIndex((n) => n > 0));
    left[k]--;
    out.push({ id, side: sides[k] });
  });
  return out;
}

// Oda bilgisi (ana iş parçacığına giden: lobi ve maç kartı bunu gösterir)
export function roomInfo(room) {
  return { code: room.code, kind: room.kind, mode: room.mode, mapId: room.mapId };
}

// Maçı kur ve odadakilere yer ayır (oda sahibinin "Maçı başlat"ı). together'da hepsi aynı grupta (group), versus'ta
// herkes kendi grubunda → roomInfo
export function startRoom(rooms, { kind, mode, level = null, ids, teams, group }) {
  const room = rooms.create(kind, mode, null, kind === 'campaign' ? level : null);
  for (const { id, side } of assignSides(room.sim.rules, ids, teams)) room.reserve([id], teams === 'together' ? group : id, side);
  return roomInfo(room);
}

// Maç sürerken gelen: yer varsa ayrılır (birlikte oynanıyorsa oda sahibinin tarafına) → ayrıldı mı
export function reserveLate(room, { id, group, hostId, together }) {
  if (!room || !room.joinable) return false;
  let side = room.sideFor(1);
  if (side === -1) return false;
  const hostSlot = hostId !== undefined ? room.slotOf.get(hostId) : undefined;
  const hostSide = hostSlot !== undefined ? room.sim.players[hostSlot]?.side : undefined;
  if (together && hostSide !== undefined && room.freeFor(hostSide) > 0) side = hostSide;
  room.reserve([id], group, side);
  return true;
}

export class HostGateway {
  /** @param {{ rooms: HostRooms, buildHash?: string, log? }} o */
  constructor({ rooms, buildHash = '', log = () => {} }) {
    this.rooms = rooms;
    this.buildHash = buildHash;
    this.log = log;
    this.writer = new Writer(256);
  }

  // Bir taşımayı oyun bağlantısı olarak bağla. player: bağlantının sahibi olan oda üyesi { id, name, tag } (belirteç
  // yok: kimliği lobi bağlantısı belirler). Dönen işleyicinin receive/closed'ını taşıma çağırır.
  attach(transport, player) {
    return attachGameConnection({ transport, writer: this.writer, rooms: this.rooms, buildHash: this.buildHash, log: this.log, playerOf: () => player });
  }

  // Oda sahibinin kendi maç bağlantısı: bellek içi iki uç (ağ yok). → istemci ucu
  local(player) {
    const [client, host] = memoryPair();
    const h = this.attach(host, player);
    host.onmessage = (b) => h.receive(b);
    host.onclose = () => h.closed();
    return client;
  }
}
