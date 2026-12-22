// Kalıcı veri: Node'un yerleşik SQLite'ı (node:sqlite, yerel derleme gerektirmez).
// Oyuncular (ad + etiket + belirteç özeti), arkadaşlıklar ve bildirimler. Parti ve davetler bellekte (party.js).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes, randomInt, createHash, generateKeyPairSync, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { foldName, TAG_DIGITS } from '../shared/names.js';
import { LIMITS } from './limits.js';
import { proofMessage, CHALLENGE_RE } from '../shared/net/serverProof.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_fold TEXT NOT NULL,
  tag TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  UNIQUE (name_fold, tag)
);
CREATE INDEX IF NOT EXISTS players_fold ON players (name_fold);
-- a < b (sıralı çift); bekleyen istekte requester isteği gönderen
CREATE TABLE IF NOT EXISTS friendships (
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  status TEXT NOT NULL,
  requester TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);
CREATE INDEX IF NOT EXISTS friendships_b ON friendships (b);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  from_id TEXT,
  payload TEXT,
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS notifications_to ON notifications (to_id, seen);
-- Engelleme (by_id, target'ı engelledi): engellenen istek gönderemez, aramada görünmez; iki yönde de geçerli
CREATE TABLE IF NOT EXISTS blocks (
  by_id TEXT NOT NULL,
  target TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (by_id, target)
);
CREATE INDEX IF NOT EXISTS blocks_target ON blocks (target);
-- Şikâyetler (uygunsuz ad, taciz/hile): sunucu sahibi server/moderate.mjs ile okur ve gereğini yapar.
-- Ad o anki hâliyle saklanır (oyuncu adını değiştirse de neyin bildirildiği görülsün)
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  by_id TEXT NOT NULL,
  target TEXT NOT NULL,
  target_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  created INTEGER NOT NULL
);
-- Çevrim içi istatistikler (maç sonunda server/game/room.js → recordMatch): toplamlar ve çevrim içi XP (rütbe)
CREATE TABLE IF NOT EXISTS stats (
  player_id TEXT PRIMARY KEY,
  xp INTEGER NOT NULL DEFAULT 0,
  matches INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  headshots INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  streaks_used INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0
);
-- Maç geçmişi: oyuncu başına son HISTORY_KEEP maç
CREATE TABLE IF NOT EXISTS match_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  mode TEXT NOT NULL,
  map TEXT NOT NULL,
  result TEXT NOT NULL,
  kills INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  headshots INTEGER NOT NULL,
  score INTEGER NOT NULL,
  best_streak INTEGER NOT NULL,
  xp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS match_history_player ON match_history (player_id, id);
-- Takım arkadaşı öldürme yasağı (dost ateşi, ONLINE.friendlyFire): bir maçta banAt kadar takım arkadaşı öldüren
-- oyuncu artan süreyle eşleşmeye ve kampanya odasına giremez; strikes kaçıncı yasak olduğunu tutar
CREATE TABLE IF NOT EXISTS bans (
  player_id TEXT PRIMARY KEY,
  until INTEGER NOT NULL,
  strikes INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT 'teamkill',
  updated INTEGER NOT NULL DEFAULT 0
);
-- Sunucunun kendi kalıcı değerleri (serverId: bir kez üretilir, veritabanı yaşadıkça aynı kalır)
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

// Aramada engellenenler ve engelleyenler görünmez (iki parametre: arayanın kimliği iki kez)
const NOT_BLOCKED = 'id NOT IN (SELECT target FROM blocks WHERE by_id = ?) AND id NOT IN (SELECT by_id FROM blocks WHERE target = ?)';

export const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');
const pair = (x, y) => (x < y ? [x, y] : [y, x]);
const pub = (r) => (r ? { id: r.id, name: r.name, tag: r.tag } : null);

export class Store {
  constructor(path) {
    // Veritabanında belirteç özetleri ve sunucunun kimlik anahtarı var: klasör ve dosya yalnız sahibine açık
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    if (path !== ':memory:') {
      try {
        chmodSync(path, 0o600);
      } catch {
        /* Windows: izin bitleri yok */
      }
    }
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    const q = (sql) => this.db.prepare(sql);
    this.q = {
      insertPlayer: q('INSERT INTO players (id, name, name_fold, tag, token_hash, created, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)'),
      byToken: q('SELECT * FROM players WHERE token_hash = ?'),
      byId: q('SELECT * FROM players WHERE id = ?'),
      tagTaken: q('SELECT 1 FROM players WHERE name_fold = ? AND tag = ?'),
      rename: q('UPDATE players SET name = ?, name_fold = ?, tag = ? WHERE id = ?'),
      seen: q('UPDATE players SET last_seen = ? WHERE id = ?'),
      search: q(`SELECT id, name, tag FROM players WHERE name_fold LIKE ? ESCAPE '\\' AND id != ? AND ${NOT_BLOCKED} ORDER BY (name_fold = ?) DESC, last_seen DESC LIMIT ?`),
      searchTag: q(`SELECT id, name, tag FROM players WHERE name_fold LIKE ? ESCAPE '\\' AND tag LIKE ? AND id != ? AND ${NOT_BLOCKED} ORDER BY (name_fold = ?) DESC, last_seen DESC LIMIT ?`),
      getFriendship: q('SELECT * FROM friendships WHERE a = ? AND b = ?'),
      insertFriendship: q('INSERT INTO friendships (a, b, status, requester, created) VALUES (?, ?, ?, ?, ?)'),
      acceptFriendship: q("UPDATE friendships SET status = 'accepted', created = ? WHERE a = ? AND b = ?"),
      deleteFriendship: q('DELETE FROM friendships WHERE a = ? AND b = ?'),
      relationsOf: q('SELECT * FROM friendships WHERE a = ? OR b = ?'),
      countFriends: q("SELECT COUNT(*) AS n FROM friendships WHERE (a = ? OR b = ?) AND status = 'accepted'"),
      expire: q("DELETE FROM friendships WHERE status = 'pending' AND created < ?"),
      addNote: q('INSERT INTO notifications (to_id, kind, from_id, payload, created) VALUES (?, ?, ?, ?, ?)'),
      notes: q('SELECT * FROM notifications WHERE to_id = ? ORDER BY id DESC LIMIT ?'),
      seenNotes: q('UPDATE notifications SET seen = 1 WHERE to_id = ?'),
      trimNotes: q('DELETE FROM notifications WHERE to_id = ? AND id NOT IN (SELECT id FROM notifications WHERE to_id = ? ORDER BY id DESC LIMIT ?)'),
      delPlayer: q('DELETE FROM players WHERE id = ?'),
      delFriendshipsOf: q('DELETE FROM friendships WHERE a = ? OR b = ?'),
      delNotesOf: q('DELETE FROM notifications WHERE to_id = ? OR from_id = ?'),
      delBlocksOf: q('DELETE FROM blocks WHERE by_id = ? OR target = ?'),
      delReportsBy: q('DELETE FROM reports WHERE by_id = ?'),
      addBlock: q('INSERT OR IGNORE INTO blocks (by_id, target, created) VALUES (?, ?, ?)'),
      delBlock: q('DELETE FROM blocks WHERE by_id = ? AND target = ?'),
      blockedBy: q('SELECT target, created FROM blocks WHERE by_id = ? ORDER BY created DESC'),
      blockedEither: q('SELECT 1 FROM blocks WHERE (by_id = ? AND target = ?) OR (by_id = ? AND target = ?)'),
      addReport: q('INSERT INTO reports (by_id, target, target_name, reason, created) VALUES (?, ?, ?, ?, ?)'),
      reportsAll: q('SELECT * FROM reports ORDER BY id DESC LIMIT ?'),
      reportCount: q('SELECT COUNT(*) AS n FROM reports WHERE target = ?'),
      getStats: q('SELECT * FROM stats WHERE player_id = ?'),
      ensureStats: q('INSERT OR IGNORE INTO stats (player_id) VALUES (?)'),
      addStats: q(
        'UPDATE stats SET xp = xp + ?, matches = matches + 1, wins = wins + ?, losses = losses + ?, kills = kills + ?, deaths = deaths + ?, headshots = headshots + ?, score = score + ?, best_streak = MAX(best_streak, ?), streaks_used = streaks_used + ?, updated = ? WHERE player_id = ?'
      ),
      addHistory: q('INSERT INTO match_history (player_id, at, mode, map, result, kills, deaths, headshots, score, best_streak, xp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
      history: q('SELECT at, mode, map, result, kills, deaths, headshots, score, best_streak, xp FROM match_history WHERE player_id = ? ORDER BY id DESC LIMIT ?'),
      trimHistory: q('DELETE FROM match_history WHERE player_id = ? AND id NOT IN (SELECT id FROM match_history WHERE player_id = ? ORDER BY id DESC LIMIT ?)'),
      delStatsOf: q('DELETE FROM stats WHERE player_id = ?'),
      delHistoryOf: q('DELETE FROM match_history WHERE player_id = ?'),
      getBan: q('SELECT until, strikes, reason FROM bans WHERE player_id = ?'),
      putBan: q('INSERT INTO bans (player_id, until, strikes, reason, updated) VALUES (?, ?, ?, ?, ?) ON CONFLICT(player_id) DO UPDATE SET until = excluded.until, strikes = excluded.strikes, reason = excluded.reason, updated = excluded.updated'),
      delBanOf: q('DELETE FROM bans WHERE player_id = ?'),
      getMeta: q('SELECT value FROM meta WHERE key = ?'),
      setMeta: q('INSERT INTO meta (key, value) VALUES (?, ?)'),
    };
    // Ev sunucusunun tünel adresi her açılışta değişir; oyun hesabı (profile.servers) bu kimliğe bağlanır
    this.serverId = this.q.getMeta.get('serverId')?.value;
    if (!this.serverId) {
      this.serverId = `s_${randomBytes(12).toString('hex')}`;
      this.q.setMeta.run('serverId', this.serverId);
    }
    // Kimlik anahtarı (ECDSA P-256): bir kez üretilir, veritabanıyla kalıcı. Oyun bağlanmadan önce imza ister ve
    // anahtarı hesaba sabitler; başka bir sunucu bu serverId'yi söylese de imzalayamaz (belirteç ona gitmez)
    let pem = this.q.getMeta.get('serverKey')?.value;
    if (!pem) {
      pem = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
      this.q.setMeta.run('serverKey', pem);
    }
    this.privateKey = createPrivateKey(pem);
    this.publicKey = createPublicKey(this.privateKey).export({ type: 'spki', format: 'der' }).toString('base64url');
  }

  // Meydan okumanın imzası (base64url, IEEE P1363: WebCrypto'nun beklediği r||s). Geçersiz meydan okuma imzalanmaz
  proveIdentity(challenge) {
    if (typeof challenge !== 'string' || !CHALLENGE_RE.test(challenge)) return null;
    return sign('sha256', Buffer.from(proofMessage(this.serverId, challenge)), { key: this.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  }

  close() {
    this.db.close();
  }

  // Ad için boş rastgele etiket ("0042" gibi 4 hane)
  freeTag(fold, prefer = null) {
    if (prefer && !this.q.tagTaken.get(fold, prefer)) return prefer;
    const max = 10 ** TAG_DIGITS;
    for (let i = 0; i < LIMITS.tagTries; i++) {
      const t = String(randomInt(1, max)).padStart(TAG_DIGITS, '0');
      if (!this.q.tagTaken.get(fold, t)) return t;
    }
    return null;
  }

  createPlayer(name, now = Date.now()) {
    const fold = foldName(name);
    const tag = this.freeTag(fold);
    if (!tag) return null;
    const id = `p_${randomBytes(12).toString('hex')}`;
    const token = randomBytes(32).toString('base64url');
    this.q.insertPlayer.run(id, name, fold, tag, hashToken(token), now, now);
    return { id, name, tag, token };
  }

  playerByToken(token) {
    return token ? this.q.byToken.get(hashToken(token)) || null : null;
  }

  player(id) {
    return pub(this.q.byId.get(id));
  }

  touch(id, now = Date.now()) {
    this.q.seen.run(now, id);
  }

  // Ad değişir; katlanmış ad aynıysa etiket korunur, değilse aynı etiket boşsa o, yoksa yenisi
  rename(id, name) {
    const p = this.q.byId.get(id);
    if (!p) return null;
    const fold = foldName(name);
    const tag = fold === p.name_fold ? p.tag : this.freeTag(fold, p.tag);
    if (!tag) return null;
    this.q.rename.run(name, fold, tag, id);
    return { id, name, tag };
  }

  // Ada göre önek araması; "ad#12" etiketle daraltır. Engelleşenler birbirini bulamaz
  search(selfId, q) {
    const [n, t] = String(q).split('#');
    const fold = foldName(n.trim()).replace(/[\\%_]/g, (c) => `\\${c}`);
    const lim = LIMITS.searchMax;
    if (t !== undefined && /^\d{1,4}$/.test(t.trim())) return this.q.searchTag.all(`${fold}%`, `${t.trim()}%`, selfId, selfId, selfId, foldName(n.trim()), lim);
    return this.q.search.all(`${fold}%`, selfId, selfId, selfId, foldName(n.trim()), lim);
  }

  friendship(x, y) {
    const [a, b] = pair(x, y);
    return this.q.getFriendship.get(a, b) || null;
  }

  // Bir oyuncunun tüm ilişkileri: arkadaşlar, gelen ve giden istekler
  relations(id) {
    const out = { friends: [], incoming: [], outgoing: [] };
    for (const r of this.q.relationsOf.all(id, id)) {
      const other = r.a === id ? r.b : r.a;
      const p = this.player(other);
      if (!p) continue;
      if (r.status === 'accepted') out.friends.push({ ...p, since: r.created });
      else if (r.requester === id) out.outgoing.push({ ...p, created: r.created });
      else out.incoming.push({ ...p, created: r.created });
    }
    return out;
  }

  relation(selfId, otherId) {
    const f = this.friendship(selfId, otherId);
    if (!f) return 'none';
    if (f.status === 'accepted') return 'friend';
    return f.requester === selfId ? 'outgoing' : 'incoming';
  }

  friendCount(id) {
    return this.q.countFriends.get(id, id).n;
  }

  request(from, to, now = Date.now()) {
    const [a, b] = pair(from, to);
    this.q.insertFriendship.run(a, b, 'pending', from, now);
  }

  accept(x, y, now = Date.now()) {
    const [a, b] = pair(x, y);
    this.q.acceptFriendship.run(now, a, b);
  }

  remove(x, y) {
    const [a, b] = pair(x, y);
    this.q.deleteFriendship.run(a, b);
  }

  expireRequests(now = Date.now()) {
    this.q.expire.run(now - LIMITS.requestExpireMs);
  }

  notify(to, kind, from, payload = null, now = Date.now()) {
    const r = this.q.addNote.run(to, kind, from, payload ? JSON.stringify(payload) : null, now);
    this.q.trimNotes.run(to, to, LIMITS.notificationKeep);
    return { id: Number(r.lastInsertRowid), kind, from: this.player(from), payload, created: now, seen: false };
  }

  notifications(to) {
    return this.q.notes.all(to, LIMITS.notificationKeep).map((n) => ({
      id: n.id,
      kind: n.kind,
      from: n.from_id ? this.player(n.from_id) : null,
      payload: n.payload ? JSON.parse(n.payload) : null,
      created: n.created,
      seen: !!n.seen,
    }));
  }

  markSeen(to) {
    this.q.seenNotes.run(to);
  }

  // Engelle: arkadaşlık ya da bekleyen istek de düşer
  block(by, target, now = Date.now()) {
    this.q.addBlock.run(by, target, now);
    this.remove(by, target);
  }

  unblock(by, target) {
    this.q.delBlock.run(by, target);
  }

  // Engellediklerim (en yeni önce): [{ id, name, tag, created }]
  blocked(by) {
    const out = [];
    for (const r of this.q.blockedBy.all(by)) {
      const p = this.player(r.target);
      if (p) out.push({ ...p, created: r.created });
    }
    return out;
  }

  // İki oyuncudan biri öbürünü engellemiş mi
  isBlocked(x, y) {
    return !!this.q.blockedEither.get(x, y, y, x);
  }

  report(by, target, reason, now = Date.now()) {
    const p = this.q.byId.get(target);
    if (!p) return false;
    this.q.addReport.run(by, target, `${p.name}#${p.tag}`, reason, now);
    return true;
  }

  // Sunucu sahibi için (server/moderate.mjs): son şikâyetler, bildirilen oyuncunun toplam şikâyet sayısıyla
  reports(limit = 50) {
    return this.q.reportsAll.all(limit).map((r) => ({ ...r, total: this.q.reportCount.get(r.target).n, exists: !!this.q.byId.get(r.target) }));
  }

  // Maç sonucu (server/game/room.js): toplamlara eklenir, geçmişe yazılır (son LIMITS.historyKeep maç kalır).
  // r: { mode, map, result: 'win'|'loss'|'draw', kills, deaths, headshots, score, bestStreak, streaksUsed, xp }
  recordMatch(id, r, now = Date.now()) {
    if (!this.q.byId.get(id)) return null;
    const n = (v) => Math.max(0, Math.round(Number(v) || 0));
    this.db.exec('BEGIN');
    try {
      this.q.ensureStats.run(id);
      this.q.addStats.run(n(r.xp), r.result === 'win' ? 1 : 0, r.result === 'loss' ? 1 : 0, n(r.kills), n(r.deaths), n(r.headshots), n(r.score), n(r.bestStreak), n(r.streaksUsed), now, id);
      this.q.addHistory.run(id, now, String(r.mode), String(r.map), String(r.result), n(r.kills), n(r.deaths), n(r.headshots), n(r.score), n(r.bestStreak), n(r.xp));
      this.q.trimHistory.run(id, id, LIMITS.historyKeep);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return this.stats(id);
  }

  // Süren maç yasağı ({ until, strikes, reason }) ya da null
  banOf(id, now = Date.now()) {
    const b = this.q.getBan.get(id);
    return b && b.until > now ? { until: b.until, strikes: b.strikes, reason: b.reason } : null;
  }

  // Takım arkadaşı öldürme yasağı: her yeni yasak bir öncekinden uzun (minutes listesi, sonuncusu tekrar eder).
  // Süren yasağın üstüne eklenmez, bitişi yenisiyle değişir
  teamkillBan(id, minutes, now = Date.now()) {
    if (!this.q.byId.get(id)) return null;
    const strikes = (this.q.getBan.get(id)?.strikes || 0) + 1;
    const min = minutes[Math.min(strikes, minutes.length) - 1];
    const until = now + min * 60000;
    this.q.putBan.run(id, until, strikes, 'teamkill', now);
    return { until, strikes, minutes: min };
  }

  // Toplamlar (hiç maç yoksa sıfırlar) ve son maçlar
  stats(id) {
    const s = this.q.getStats.get(id);
    const zero = { xp: 0, matches: 0, wins: 0, losses: 0, kills: 0, deaths: 0, headshots: 0, score: 0, best_streak: 0, streaks_used: 0 };
    const t = s ? { ...zero, ...s } : zero;
    delete t.player_id;
    delete t.updated;
    return { ...t, history: this.q.history.all(id, LIMITS.historyKeep) };
  }

  // Hesap silme (mağaza kuralı: oyuncu hesabını oyunun içinden silebilmeli). Ad, etiket, belirteç, arkadaşlıklar ve
  // kendisine giden ya da ondan gelen bildirimler tek işlemde gider; yarım silinmiş hesap kalmaz
  deletePlayer(id) {
    this.db.exec('BEGIN');
    try {
      this.q.delNotesOf.run(id, id);
      this.q.delFriendshipsOf.run(id, id);
      this.q.delBlocksOf.run(id, id);
      this.q.delReportsBy.run(id);
      this.q.delStatsOf.run(id);
      this.q.delHistoryOf.run(id);
      this.q.delBanOf.run(id);
      const r = this.q.delPlayer.run(id);
      this.db.exec('COMMIT');
      return r.changes > 0;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
}
