// Sunucusuz odanın maçı Web Worker'da (kullanıcı: "kasmasını önle"). Oda sahibinin tarayıcısında sunucunun oda kodu
// (Room, MatchSim, botlar) saniyede 64 kez adımlanır: ana iş parçacığında çizimle aynı sırayı bekler, uzun karede
// adımlar yığılır (arkadaşlara anlık görüntüler kesik kesik gider), adımın kendisi de karenin süresinden yer. Burada
// ayrı çekirdekte, çizimden bağımsız saatle döner. Ana iş parçacığıyla konuşma src/net/hostBackend.js → WorkerHost:
//   ana → işçi: init, start, late, close, closeAll, attach (bağlantı), in (bağlantıdan gelen bayt), gone (kapandı), exit
//   işçi → ana: ready, reply, room (oda açıldı), roomClosed, out (bağlantıya giden bayt), drop (bağlantıyı kapat), log
// Baytlar aktarılarak (transfer) gider: kopya yok.
import { HostRooms, HostGateway, startRoom, reserveLate, roomInfo } from './p2pHost.js';

const post = (m, transfer) => self.postMessage(m, transfer || []);
const log = (...a) => post({ t: 'log', a: a.map((x) => String(x)) });
let rooms = null;
let gateway = null;
const conns = new Map();

function attach(cid, player) {
  const transport = {
    send(bytes) {
      // Bayt dizisi yazıcının ortak tamponunun bir görünümü olabilir: kopyası aktarılır
      const b = bytes.slice();
      post({ t: 'out', cid, b }, [b.buffer]);
    },
    close(code, reason) {
      const h = conns.get(cid);
      if (!h) return;
      conns.delete(cid);
      post({ t: 'drop', cid, code, reason });
      // Bellek içi uçta ve veri kanalında olduğu gibi: kapanan taşıma, oyuncuyu odadan çıkarır
      queueMicrotask(() => h.closed());
    },
  };
  conns.set(cid, gateway.attach(transport, player));
}

function handle(m) {
  switch (m.t) {
    case 'init':
      rooms = new HostRooms({
        log,
        overrides: m.overrides || {},
        onCreate: (r) => post({ t: 'room', room: roomInfo(r) }),
        onClose: (r, reason) => post({ t: 'roomClosed', code: r.code, reason }),
      });
      gateway = new HostGateway({ rooms, buildHash: m.buildHash || '', log });
      post({ t: 'ready' });
      break;
    case 'start':
      post({ t: 'reply', id: m.id, v: startRoom(rooms, m.o) });
      break;
    case 'late':
      post({ t: 'reply', id: m.id, v: reserveLate(rooms.get(m.o.code), m.o) });
      break;
    case 'close':
      rooms.get(m.code)?.close(m.reason);
      break;
    case 'closeAll':
      rooms?.closeAll(m.reason);
      break;
    case 'attach':
      attach(m.cid, m.player);
      break;
    case 'in':
      conns.get(m.cid)?.receive(m.b);
      break;
    case 'gone': {
      const h = conns.get(m.cid);
      conns.delete(m.cid);
      h?.closed();
      break;
    }
    case 'exit':
      self.close();
      break;
  }
}

self.onmessage = (e) => {
  try {
    handle(e.data);
  } catch (err) {
    // Tek iletinin hatası işçiyi düşürmesin (bağlantı hataları kapıda zaten yakalanır)
    log('maç işçisi hatası', err?.message || err);
    if (e.data?.id) post({ t: 'reply', id: e.data.id, v: null });
  }
};
