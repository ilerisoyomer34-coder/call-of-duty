// Bir oyun bağlantısının el sıkışması ve ileti kapısı (belge §6.1, Ek B). Taşımadan bağımsız: sunucuda
// WebSocket'i (gateway.js), sunucusuz odada oda sahibinin tarayıcısındaki WebRTC veri kanalını ya da kendi
// bellek içi ucunu (src/net/p2pHost.js) sarar. Karşı taraf hep güvenilmez sayılır: sunucudaki sınırların aynısı.
// İlk ileti C_HELLO helloMs içinde gelmeli: protokol sürümü, derleme özeti, kimlik ve oda kodu denetlenir; geçerse
// oda oyuncuyu ekler. Sınırlar: ileti en çok maxClientBytes, saniyede en çok inputPerSec girdi ve msgPerSec ileti,
// invalidMax bozuk iletide atılma. Hata yalnız o bağlantıyı kapatır.
import { PROTOCOL_VERSION } from '../../shared/constants.js';
import { MSG, ERR, LIMITS as PL } from '../../shared/net/protocol.js';
import { decodeClient, encodeError } from '../../shared/net/codec.js';

export const GAME_LIMITS = {
  helloMs: 5000,
  inputPerSec: 80,
  msgPerSec: 120,
  invalidMax: 3,
  perIp: 4,
};

/**
 * @param {{ transport, writer, rooms: { get(code) }, buildHash?: string, playerOf: (token: string) => ({ id, name, tag } | null),
 *   banOf?: (id) => ({ until } | null), log?: (...a) => void, now?: () => number }} o
 *   playerOf: belirteçten oyuncu (sunucu veritabanından; sunucusuz odada bağlantının sahibi, belirteç yok sayılır)
 * @returns {{ conn, receive(bytes: Uint8Array): void, closed(): void }}
 */
export function attachGameConnection(o) {
  const { transport, writer, rooms, buildHash = '', playerOf, banOf = () => null, log = () => {}, now = () => Date.now() } = o;
  const conn = { transport, slot: -1, playerId: null, room: null, loaded: false, pending: [], invalid: 0 };
  let windowStart = now();
  let inputs = 0;
  let msgs = 0;
  let done = false;
  const fail = (code, detail = '') => {
    transport.send(encodeError(writer, code, detail));
    transport.close(4000 + code, 'error');
  };
  const hello = setTimeout(() => fail(ERR.TIMEOUT), GAME_LIMITS.helloMs);
  const strike = (code) => {
    if (++conn.invalid >= GAME_LIMITS.invalidMax) fail(code);
  };

  const handle = (bytes) => {
    const t = now();
    if (t - windowStart > 1000) {
      windowStart = t;
      inputs = msgs = 0;
    }
    const m = decodeClient(bytes);
    if (!m) return strike(ERR.BAD_MESSAGE);
    if (++msgs > GAME_LIMITS.msgPerSec || (m.type === MSG.C_INPUT && ++inputs > GAME_LIMITS.inputPerSec)) return strike(ERR.RATE_LIMIT);
    if (!conn.room) {
      if (m.type !== MSG.C_HELLO) return fail(ERR.BAD_MESSAGE);
      clearTimeout(hello);
      if (m.protocolVersion !== PROTOCOL_VERSION) return fail(ERR.VERSION_MISMATCH, String(PROTOCOL_VERSION));
      if (buildHash && m.buildHash !== buildHash) return fail(ERR.BUILD_MISMATCH, buildHash);
      const player = playerOf(m.token);
      if (!player) return fail(ERR.AUTH_FAILED);
      const room = rooms.get(m.room);
      if (!room) return fail(ERR.ROOM_NOT_FOUND);
      // Yasaklı oyuncu deneme odası dışında maça giremez (eşleşmeden önce verilmiş oda kodu da olsa)
      const ban = room.kind !== 'sandbox' ? banOf(player.id) : null;
      if (ban) return fail(ERR.BANNED, String(ban.until));
      const err = room.canJoin(player.id);
      if (err) return fail(err);
      const e2 = room.join(conn, m, player);
      if (e2) return fail(e2);
      conn.room = room;
      return;
    }
    conn.room.onMessage(conn, m);
  };

  return {
    conn,
    // Beklenmeyen hata (oda kodunda) yalnız bu bağlantıyı düşürür: bozuk iletiyle oda çökertilemez
    receive(bytes) {
      if (done) return;
      if (bytes.length > PL.maxClientBytes) return strike(ERR.BAD_MESSAGE);
      try {
        handle(bytes);
      } catch (e) {
        log('oyun bağlantısı hatası', String(e?.message || e).slice(0, 80));
        fail(ERR.BAD_MESSAGE);
      }
    },
    // Taşıma kapandı: oyuncu odadan çıkar (bir kez)
    closed() {
      if (done) return;
      done = true;
      clearTimeout(hello);
      if (conn.room) conn.room.leave(conn);
    },
  };
}
