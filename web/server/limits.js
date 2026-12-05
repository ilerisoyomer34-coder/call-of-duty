// Sunucu sınırları tek yerde (belge Ek B, §13.3). Değer değişikliği kod değil buradaki tablodur.
export const LIMITS = {
  bodyBytes: 4096, // REST gövdesi
  historyKeep: 20, // oyuncu başına saklanan çevrim içi maç geçmişi
  wsPayloadBytes: 2048, // WebSocket iletisi
  helloTimeoutMs: 5000, // bağlanınca kimlik bu sürede gelmezse kapat
  wsMsgPerSec: 20,
  // Güvenlik tabanı: kimliksiz istek seli ve belirteç denemesi IP'den durdurulur; sosyal WebSocket IP başı/toplam
  ipGeneral: { max: 600, windowMs: 60_000 }, // IP başına bütün REST (kimlikli ya da değil)
  authFail: { max: 30, windowMs: 60_000 }, // IP başına geçersiz belirteç
  wsPerIp: 8, // IP başına açık sosyal bağlantı (birkaç sekme + telefon)
  wsTotal: 2000, // sunucudaki bütün sosyal bağlantılar
  tokenMax: 128, // belirteç uzunluğu (43 karakter üretilir; uzun değer özetlenmeden reddedilir)
  // HTTP zaman aşımları (yavaş istek saldırısı: başlığı ya da gövdeyi damla damla gönderip bağlantı tutmak)
  headersTimeoutMs: 10_000,
  requestTimeoutMs: 30_000,
  keepAliveTimeoutMs: 5_000,
  session: { max: 5, windowMs: 60_000 }, // IP başına yeni kimlik
  rename: { max: 5, windowMs: 3_600_000 },
  search: { max: 10, windowMs: 10_000 },
  friendRequest: { max: 30, windowMs: 3_600_000 },
  invite: { max: 20, windowMs: 60_000 },
  general: { max: 120, windowMs: 60_000 }, // kimlik başına tüm REST
  friendMax: 200,
  requestExpireMs: 30 * 24 * 3_600_000, // bekleyen istek 30 günde düşer
  searchMin: 2,
  searchMax: 20,
  notificationKeep: 50,
  tagTries: 60, // boş etiket arama denemesi
  partyMax: 5,
  inviteMs: 60_000,
  partyGraceMs: 60_000, // bağlantısı kopan üye partide bu kadar bekler
  roomCodeTries: 50, // eşsiz 6 haneli oda kodu arama denemesi
  roomJoin: { max: 10, windowMs: 60_000 }, // oyuncu başına kodla katılma (kod tahminine karşı)
  roomJoinIp: { max: 30, windowMs: 60_000 }, // IP başına kodla katılma
  room: { max: 12, windowMs: 60_000 }, // deneme odası açma ve maç arama
  block: { max: 30, windowMs: 3_600_000 },
  report: { max: 10, windowMs: 3_600_000 },
  // Yapay zekâlı telsiz: her istek sunucu sahibinin API hesabından harcar
  aiRadio: { max: 12, windowMs: 60_000 }, // oyuncu başına dakikada
  aiDaily: { max: 300, windowMs: 86_400_000 }, // oyuncu başına günde
  aiGlobal: { max: 60, windowMs: 60_000 }, // bütün sunucuda dakikada
  aiBodyBytes: 16_384, // oyun durumu + sohbet belleği REST gövdesinden büyük
  aiTextMax: 400,
  // Trendyol-TTS (server/tts.js): oyuncu başına dakikada, bütün sunucuda dakikada, satır uzunluğu
  tts: { max: 40, windowMs: 60_000 },
  ttsGlobal: { max: 240, windowMs: 60_000 },
  ttsTextMax: 280,
  aiContextChars: 9000,
};
