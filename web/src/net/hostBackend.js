// Sunucusuz odanın maç tarafının arka ucu (src/net/p2p.js kullanır). İki gerçekleme, aynı arayüz:
//   WorkerHost: maç Web Worker'da (src/net/hostWorker.js): oda sahibinin çizimiyle aynı iş parçacığını paylaşmaz.
//   MainHost:   maç ana iş parçacığında (Worker yoksa, kurulamazsa ya da Node testlerinde).
// Arayüz: start(o) → oda bilgisi, late(o) → yer ayrıldı mı (ikisi de MainHost'ta hemen, WorkerHost'ta Promise),
// close(code, reason), attach(taşıma, oyuncu) → { receive, closed }, local(oyuncu) → bellek içi istemci ucu,
// dispose(reason). Olaylar: onRoom(bilgi) oda açıldı (oylamayla sıradaki harita da), onRoomClosed(code, reason).
import { P2P } from '../config.js';
import { createStats } from '../../shared/net/transport.js';
import { HostRooms, HostGateway, startRoom, reserveLate, roomInfo } from './p2pHost.js';

export class MainHost {
  constructor({ log, overrides, buildHash, onRoom, onRoomClosed }) {
    this.kind = 'main';
    this.rooms = new HostRooms({ log, overrides, onCreate: (r) => onRoom(roomInfo(r)), onClose: (r, reason) => onRoomClosed(r.code, reason) });
    this.gateway = new HostGateway({ rooms: this.rooms, buildHash, log });
  }

  start(o) {
    return startRoom(this.rooms, o);
  }

  late(o) {
    return reserveLate(this.rooms.get(o.code), o);
  }

  close(code, reason) {
    this.rooms.get(code)?.close(reason);
  }

  attach(transport, player) {
    return this.gateway.attach(transport, player);
  }

  local(player) {
    return this.gateway.local(player);
  }

  dispose(reason) {
    this.rooms.closeAll(reason);
  }
}

export class WorkerHost {
  constructor(worker, { log, onRoom, onRoomClosed }) {
    this.kind = 'worker';
    this.rooms = null;
    this.worker = worker;
    this.log = log;
    this.onRoom = onRoom;
    this.onRoomClosed = onRoomClosed;
    this.conns = new Map();
    this.calls = new Map();
    this.seq = 0;
    this.disposed = false;
    worker.onmessage = (e) => this.onMessage(e.data);
    // Odanın döngüsünde yakalanmamış hata: işçi sürer ama o oda durmuş olabilir; günlüğe
    worker.onerror = (e) => log('maç işçisi', e?.message || 'hata');
  }

  post(m, transfer) {
    this.worker.postMessage(m, transfer || []);
  }

  onMessage(m) {
    switch (m?.t) {
      case 'out':
        this.conns.get(m.cid)?.transport.send(m.b);
        break;
      case 'drop': {
        const c = this.conns.get(m.cid);
        if (!c) break;
        this.conns.delete(m.cid);
        c.transport.close(m.code, m.reason);
        break;
      }
      case 'reply': {
        const done = this.calls.get(m.id);
        this.calls.delete(m.id);
        done?.(m.v);
        break;
      }
      case 'room':
        if (!this.disposed) this.onRoom(m.room);
        break;
      case 'roomClosed':
        if (!this.disposed) this.onRoomClosed(m.code, m.reason);
        break;
      case 'log':
        this.log(...(m.a || []));
        break;
    }
  }

  call(t, o) {
    if (this.disposed) return Promise.resolve(null);
    const id = ++this.seq;
    return new Promise((res) => {
      this.calls.set(id, res);
      this.post({ t, id, o });
    });
  }

  start(o) {
    return this.call('start', o);
  }

  late(o) {
    return this.call('late', o);
  }

  close(code, reason) {
    if (!this.disposed) this.post({ t: 'close', code, reason });
  }

  // Taşıma (veri kanalı ya da bellek içi uç) işçideki oyun kapısına bağlanır; dönen işleyiciyi taşıma çağırır
  attach(transport, player) {
    const cid = ++this.seq;
    this.conns.set(cid, { transport });
    this.post({ t: 'attach', cid, player: { id: player.id, name: player.name, tag: player.tag } });
    return {
      receive: (bytes) => {
        if (!this.conns.has(cid)) return;
        const b = bytes.slice();
        this.post({ t: 'in', cid, b }, [b.buffer]);
      },
      closed: () => {
        // İşçi kapattıysa (drop) kayıt zaten silindi ve işçi kendi tarafını kapattı
        if (this.conns.delete(cid)) this.post({ t: 'gone', cid });
      },
    };
  }

  // Oda sahibinin kendi maç bağlantısı (LocalTransport sarar): ağ yok, baytlar işçiye gidip gelir
  local(player) {
    const end = { stats: createStats(), onmessage: null, onclose: null, closed: false };
    const h = this.attach(
      {
        send(b) {
          if (end.closed) return;
          end.stats.bytesIn += b.length;
          end.stats.msgsIn++;
          end.onmessage?.(b);
        },
        close(code, reason) {
          if (end.closed) return;
          end.closed = true;
          end.onclose?.(code, reason);
        },
      },
      player
    );
    end.send = (b) => {
      if (end.closed) return;
      end.stats.bytesOut += b.length;
      end.stats.msgsOut++;
      h.receive(b);
    };
    end.close = (code = 1000, reason = '') => {
      if (end.closed) return;
      end.closed = true;
      h.closed();
      queueMicrotask(() => end.onclose?.(code, reason));
    };
    return end;
  }

  // Odalar kapanır (bağlantılara kapanış iletisi gider), sonra işçi kendini kapatır. Bekleyen çağrılar null döner
  dispose(reason) {
    if (this.disposed) return;
    this.disposed = true;
    this.post({ t: 'closeAll', reason });
    this.post({ t: 'exit' });
    for (const done of this.calls.values()) done(null);
    this.calls.clear();
    // İşçi kendini kapatmazsa (asılı döngü) bir süre sonra zorla
    setTimeout(() => this.worker.terminate(), P2P.workerExitMs);
  }
}

const canUseWorker = () => P2P.hostWorker && typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL?.createObjectURL === 'function';

// İşçiyi kur: kaynak pakette (bağımsız sürüm) ya da sayfanın yanındaki dosyada (vendor/host-worker.js); hazır
// iletisi P2P.workerReadyMs içinde gelmezse (güvenlik politikası, eski tarayıcı, dosya inmedi) null
async function spawnWorker(o) {
  const { workerSource } = await import('virtual:host-worker');
  const code = await workerSource();
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  let worker;
  try {
    worker = new Worker(url);
  } finally {
    // İşçi betiği kurulurken okunur; adres sonra gerekmez
    setTimeout(() => URL.revokeObjectURL(url), P2P.workerReadyMs);
  }
  const ok = await new Promise((res) => {
    const timer = setTimeout(() => res(false), P2P.workerReadyMs);
    worker.onerror = () => {
      clearTimeout(timer);
      res(false);
    };
    worker.onmessage = (e) => {
      if (e.data?.t !== 'ready') return;
      clearTimeout(timer);
      res(true);
    };
    worker.postMessage({ t: 'init', overrides: o.overrides || {}, buildHash: o.buildHash || '' });
  });
  if (!ok) {
    worker.terminate();
    return null;
  }
  return new WorkerHost(worker, o);
}

// → MainHost (hemen) ya da Promise<WorkerHost | MainHost> (işçi kurulamazsa ana iş parçacığı)
export function createHost(o) {
  if (!canUseWorker()) return new MainHost(o);
  return spawnWorker(o).then(
    (w) => w || new MainHost(o),
    (e) => {
      o.log?.('maç işçisi kurulamadı', e?.message || e);
      return new MainHost(o);
    }
  );
}
