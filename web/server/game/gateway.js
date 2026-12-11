// Oyun bağlantısı (/game, ikili WebSocket; belge §6.1, Ek B). El sıkışma ve ileti sınırları taşımadan bağımsız
// connection.js'te (sunucusuz odanın sahibi de aynısını kullanır); burada WebSocket'e özgü olanlar: IP başına en
// çok 4 bağlantı, metin iletisi bozuk sayılır, NETSIM ortam değişkeni sunucu tarafı gecikme benzetir.
import { WebSocketServer } from 'ws';
import { ERR } from '../../shared/net/protocol.js';
import { Writer, encodeError } from '../../shared/net/codec.js';
import { createStats } from '../../shared/net/transport.js';
import { NetSim } from '../../shared/net/netsim.js';
import NETSIM from '../../src/data/netsim.json' with { type: 'json' };
import { attachGameConnection, GAME_LIMITS } from './connection.js';

export { GAME_LIMITS };

export function createGameGateway({ store, rooms, buildHash, log = () => {}, netsim = '', ipOf = (req) => req.socket.remoteAddress || '?' }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const perIp = new Map();
  const writer = new Writer(256);
  const profile = NETSIM.profiles[netsim] || null;

  // IP sayacı yükseltmeden önce ayrılır (aynı anda gelen bağlantılar sınırı aşamaz), bağlantı ya da soket
  // kapanınca bir kez bırakılır
  const release = (ip) => {
    const n = (perIp.get(ip) || 1) - 1;
    if (n <= 0) perIp.delete(ip);
    else perIp.set(ip, n);
  };
  function handleUpgrade(req, socket, head) {
    const ip = ipOf(req);
    const n = perIp.get(ip) || 0;
    if (n >= GAME_LIMITS.perIp) {
      socket.destroy();
      return;
    }
    perIp.set(ip, n + 1);
    let released = false;
    const done = () => {
      if (!released) release(ip);
      released = true;
    };
    socket.once('close', done);
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, done));
  }

  function wrap(ws) {
    const stats = createStats();
    const t = {
      stats,
      onmessage: null,
      send(bytes) {
        if (ws.readyState !== 1) return;
        stats.bytesOut += bytes.length;
        stats.msgsOut++;
        ws.send(bytes, { binary: true });
      },
      close(code = 1000, reason = '') {
        try {
          ws.close(code, reason);
        } catch {
          ws.terminate();
        }
      },
    };
    if (!profile) return t;
    // Sunucu tarafı ağ benzetimi: giden ve gelen iletiler tek yön gecikmeyle
    const raw = t.send;
    const out = new NetSim({ now: () => performance.now(), random: Math.random, deliver: (b) => raw(b) });
    const inn = new NetSim({ now: () => performance.now(), random: Math.random, deliver: (b) => t.onmessage?.(b) });
    out.setProfile(profile);
    inn.setProfile(profile);
    const timer = setInterval(() => {
      out.pump();
      inn.pump();
    }, 2);
    t.send = (b) => out.send(b);
    t.receive = (b) => inn.send(b);
    t.stop = () => clearInterval(timer);
    return t;
  }

  function onConnection(ws, releaseIp) {
    const transport = wrap(ws);
    const h = attachGameConnection({
      transport,
      writer,
      rooms,
      buildHash,
      log,
      playerOf: (token) => store.playerByToken(token),
      banOf: (id) => store.banOf(id),
    });
    transport.onmessage = (bytes) => h.receive(bytes);
    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        if (++h.conn.invalid >= GAME_LIMITS.invalidMax) {
          transport.send(encodeError(writer, ERR.BAD_MESSAGE, ''));
          transport.close(4000 + ERR.BAD_MESSAGE, 'error');
        }
        return;
      }
      const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      transport.stats.bytesIn += bytes.length;
      transport.stats.msgsIn++;
      if (transport.receive) transport.receive(new Uint8Array(bytes));
      else h.receive(bytes);
    });
    ws.on('close', () => {
      transport.stop?.();
      releaseIp();
      h.closed();
    });
    ws.on('error', () => {});
  }

  return {
    handleUpgrade,
    close() {
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
