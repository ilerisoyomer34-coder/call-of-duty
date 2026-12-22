// Oyunun tüm ayar değerleri (UE5'teki Data Asset'lerin karşılığı).
// Silah hissini, hareketi ve yapay zekâyı buradan ayarla; kodda sihirli sayı yok.
// Açılar derece, mesafeler metre, süreler saniye.

export const MOVEMENT = {
  walkSpeed: 4.0,
  sprintSpeed: 6.5,
  crouchSpeed: 2.0,
  groundAccel: 55,
  airAccel: 8,
  friction: 10,
  jumpVelocity: 4.8,
  gravity: 15,
  standHeight: 1.8,
  crouchHeight: 1.15,
  eyeStand: 1.65,
  eyeCrouch: 1.02,
  radius: 0.35,
  stepHeight: 0.45,
  leanOffset: 0.38,
  leanRoll: 9,
  sprintOutTime: 0.18, // koşudan çıkıp ateş edebilmek için geçen süre
  maxHealth: 100,
  regenDelay: 6,
  regenRate: 18, // can/s; zırh, ilk yardım kiti ve canlandırma gelince yavaşlatıldı (28 → 18, Operasyon Güncellemesi kararı)
  // Yapay zekânın duyacağı ayak sesi yarıçapları
  noiseSprint: 16,
  noiseWalk: 7,
  noiseCrouch: 1.5,
  stepDistWalk: 1.9,
  stepDistSprint: 2.5,
  stepDistCrouch: 1.4,
  // Yüzüstü / sürünme (kullanıcı isteği: çömelmeye iki kez basınca yere yatıp sürünsün). Yalnız tek oyunculu:
  // çevrim içi komutta bit yok (16 bitin hepsi dolu), istemci prone göndermez
  proneHeight: 0.62, // çarpışma silindiri: yatarken alçak siperin ardında görünmez
  eyeProne: 0.42,
  proneSpeed: 0.95, // sürünme hızı (m/s)
  proneDownTime: 0.55, // yere yatış süresi (sn; bu sürede neredeyse kıpırdanmaz, nişan/ateş yok)
  proneUpTime: 0.6, // yerden kalkış süresi
  proneShiftMult: 0.2, // yatış/kalkış sırasında hız çarpanı
  proneAdsSpeed: 0.3, // yatıkken nişandayken kayma hızı (ateş kilidinin altında)
  proneSprintBelow: 0.3, // kalkarken koşu bu orana inince başlayabilir
  proneDoubleTapSec: 0.38, // iki çömelme basışı arası en çok bu kadar olursa yüzüstü
  proneFireMaxSpeed: 0.35, // sürünürken (bu hızın üstünde) silah iner, ateş/nişan yok
  proneSpreadMult: 0.55, // kalçadan sapma çarpanı (çömelmenin üstüne)
  proneRecoilMult: 0.7, // dikey geri tepme çarpanı
  proneSwayMult: 0.4, // dürbün nefes salınımı çarpanı (çömelme 0,6)
  proneSpotMult: 0.45, // düşmanın fark etme hızı (çömelmenin üstüne)
  proneAimErrMult: 1.3, // düşman nişan hatası
  noiseProne: 0.8,
  stepDistProne: 0.9,
};

// Çevrim içi (çok oyunculu S2–S3). serverUrl boşsa çevrim içi kapalı ("Sunucu henüz kurulmadı"); VPS kurulunca
// buraya adres yazılıp derlenir (Docs/DEPLOY.md). Geliştirmede ?server=http://localhost:8790 ya da Ayarlar.
// Mağaza uygulaması (Capacitor, dist/app) ve yasal sayfalar (Docs/STORE_RELEASE.md)
export const APP = {
  // Mağaza kaydına da yazılan gizlilik politikası (src/pwa/privacy.html → Pages)
  privacyUrl: 'https://ilerisoyomer34-coder.github.io/call-of-duty/privacy.html',
  backExitSec: 2, // Android geri tuşu: ana menüde bu süre içinde ikinci basış uygulamadan çıkar
  confirmSec: 4, // "Hesabı sil" gibi iki basışlı onayların bekleme süresi
};

export const NET = {
  serverUrl: '',
  // Davet bağlantısı bu adrese ?sunucu= ekler (arkadaşlar oyunu Pages'ten açar; ev sunucusu server/host.mjs)
  gameUrl: 'https://ilerisoyomer34-coder.github.io/call-of-duty/',
  infoRefreshSec: 15, // Çevrim içi ekranı açıkken bağlı sunucunun oyuncu sayısı bu aralıkla yenilenir
  reconnectSec: [1, 2, 4, 8, 16, 30], // bağlantı koparsa yeniden deneme aralıkları
  pingSec: 25, // bağlantı canlı kalsın (vekiller boştaki bağlantıyı keser)
  searchMin: 2,
  searchDebounceMs: 300,
  toastSec: 12, // bildirim kartı ekranda kalma süresi (yanıt düğmeli kartlar daha uzun)
  toastActionSec: 30,
  toastMax: 3,
};

// Sunucusuz oda (kullanıcı isteği "sunucuyu kaldır, oda kurulsun, kod çıksın, arkadaşına atınca beraber
// oynayalım"; src/net/p2p.js, p2pHost.js): odayı kuranın tarayıcısı maçı yönetir (sunucudaki oda kodunun aynısı
// onda çalışır), arkadaşlar WebRTC ile doğrudan ona bağlanır. Birbirini bulmak için PeerJS'in ücretsiz ortak sinyal
// sunucusu kullanılır (yalnız bağlantı kurulurken; oyun trafiği ondan geçmez). NAT'ı aşamayan ağlarda PeerJS'in
// ücretsiz TURN aktarıcısı devreye girer (peerjs kütüphanesinin varsayılan iceServers'ı).
export const P2P = {
  prefix: 'demirsafak-oda-', // ortak sinyal sunucusunda kimlik öneki: başka uygulamaların kimlikleriyle çakışmasın
  codeDigits: 6, // oda kodu (rakam): telefonda kolay yazılsın
  codeTries: 5, // kod alınmışsa bu kadar yeni kod denenir
  signal: { host: '0.peerjs.com', port: 443, secure: true, path: '/', key: 'peerjs' },
  openTimeoutMs: 15000, // sinyal sunucusuna bağlanma (oda kurma / katılma)
  joinTimeoutMs: 20000, // oda sahibine doğrudan bağlantı (ağ geçişi TURN'e düşerse uzar)
  connectMs: 20000, // maç bağlantısı: veri kanalı + karşılama
  maxMembers: 10, // odadaki en çok kişi (Rekabetçi 5v5)
  // Maç oda sahibinin Web Worker'ında (hostBackend.js): çizimle aynı iş parçacığını paylaşmasın. İşçi bu sürede
  // hazır olmazsa (güvenlik politikası, dosya inmedi) maç ana iş parçacığında; kapatılan işçi bu sürede kendini
  // kapatmazsa zorla
  hostWorker: true,
  workerReadyMs: 5000,
  workerExitMs: 2000,
  lobbyMsgPerSec: 20, // oda sahibine gelen oda iletisi sınırı (fazlası bağlantıyı düşürür)
  lobbyMaxBytes: 2048,
  invite: 'oda', // davet bağlantısı: NET.gameUrl?oda=<kod>
  reconnectSec: 3, // sinyal sunucusundan kopan oda sahibi bu aralıkla yeniden bağlanır (süren maç etkilenmez)
  // Canlılık: oda sahibi ve katılan bu aralıkla 'ping' yollar; idleSec boyunca karşıdan hiçbir şey gelmezse
  // (sayfa kapandı, telefonun ağı gitti) bağlantı kopmuş sayılır. WebRTC kapanışı çoğu zaman haber vermez,
  // ICE kendi başına ancak ~30 sn sonra düşer. Yükleme ekranında ana iş parçacığı birkaç saniye tutulabilir: pay geniş
  pingSec: 2,
  idleSec: 20,
};

// Yapay zekâlı telsiz (radioChat.js → aiRadio.js; metinler data/aiRadio.tr.json, sunucu server/ai.js). İki yol:
// claude.ai Artifact'ında 'sample' (izleyicinin kendi Claude hesabı), başka yerde yapay zekâsı açık sunucu.
export const AI_RADIO = {
  // Tanınan kısa komut yerelde anında çalışır; bundan uzun cümle ya da soru yapay zekâya gider
  localMaxWords: 9,
  historyTurns: 6, // sohbet belleği: son N soru-cevap (görev başında sıfırlanır)
  maxReply: 280, // cevap metni üst sınırı (karakter)
  maxActions: 8, // sıralı emir üst sınırı (commands.js planı)
  maxDistance: 200, // yapay zekânın verdiği mesafe (m) bu aralığa kırpılır
  contextEnemies: 6, // bağlama giren en yakın düşman sayısı
  contextRange: 140, // bu mesafeden uzak düşman yalnız sayılır
  timeoutMs: 25000, // sunucu yolu: bu sürede cevap gelmezse yerel telsize düşülür
  modelTier: 'quick', // Artifact yolu: en hızlı model ailesi (telsiz kısa ve anlık olmalı)
  peekSec: 8, // telsiz paneli kapalıyken yapay zekâ cevabı bu kadar sn önizlenir
};

// Çevrim içi maç (S4–S6). Sunucu (server/game/) ve istemci (src/net/) aynı değerleri okur.
export const ONLINE = {
  hp: 100,
  regenDelay: 5, // sn: hasar almadan sonra can dolmaya başlar
  regenRate: 25, // can / sn
  protectSec: 2, // doğuş koruması (ateş edince biter)
  corpseSec: 10, // ölen oyuncunun cesedi (ragdoll) en çok bu kadar yerde kalır; yeniden doğunca hemen kalkar
  maxRewindMs: 200, // gecikme telafisinin üst sınırı (daha eski görüntüye ateş edilemez)
  historyTicks: 40, // vuruş kutusu geçmişi (tick)
  creditMax: 8, // komut bütçesi: gecikip biriken komutlar en çok bu kadar tick öne geçebilir
  queueMax: 24, // sunucudaki bekleyen komut sınırı (fazlası atılır)
  snapshotEvery: 2, // anlık görüntü her 2 tick'te (32 Hz)
  warmRosterMs: 3000, // yükleme ekranı oyuncu listesini en çok bu kadar bekler (rakip görünümleri ısınma karesine)
  // Silah doğrulaması (istemci atış zamanını kendi belirler, sunucu sınırlar): tolerans payları
  fireTolerance: 0.7, // atış kredisi bu kadarsa atış kabul
  reloadTolerance: 0.75,
  switchTolerance: 0.6,
  melee: { damage: 100, range: 2.2, coneDeg: 40, cooldown: 0.6 },
  defaultPrimary: 'rifle',
  defaultSecondary: 'pistol',
  // İstemci: uzak oyuncuların aralanması ve tahmin düzeltmesi
  interpMs: 100, // görüntü tamponu (titreşime göre 60–250 ms arası uyarlanır)
  interpMinMs: 60,
  interpMaxMs: 250,
  extrapolateMs: 120,
  reconcileEps: 0.002, // m: tahmin ile sunucu arası bu kadarsa düzeltme yok
  correctionHalfLife: 0.06, // sn: düzeltmenin görüntüde yumuşatılması
  dilation: { low: 1, high: 4, fast: 1.03, slow: 0.97 }, // sunucu komut tamponu derinliğine göre tick hızı
  graphPingSec: 3, // net_graph 2 grafiği
  inputRedundancy: 3, // her pakette son 3 komut
  reconnectSec: [1, 2, 4, 8],
  endScreenSec: 10,
  // Maç öncesi teçhizat paneli: ısınma süresi modes.json → warmup (60 sn); bağlı herkes "hazırım" deyince kalanı bu
  // kadar sn'ye iner
  readyStartSec: 3,
  // Çevrim içi rütbe XP'si (sunucu maç sonunda yazar: server/game/room.js → results): maç puanı + katılım + galibiyet
  xpMatch: 300,
  xpWin: 400,
  classes: 5, // maç öncesi panelde kayıtlı teçhizat sınıfı sayısı (settings.onlineClasses)
  // Seri ödülü patlamasının görüntüsü (hava saldırısı/topçu; hasar sunucuda data/streaks.json): sarsıntı yarıçapı, boy
  strikeFx: { radius: 9, scale: 1.7 },
  prepWarnSec: 10, // panelde sayaç son bu kadar sn'de kırmızı
  // Kampanya Co-op'u (server/game/coop.js, data/coop.json): takım teamSize kişiye Alfa botlarıyla dolar; aynı anda
  // en çok maxEnemies canlı düşman (sıradakiler ölen yerine doğar); oda slots yuvalı (takım + düşman + cesetler);
  // hedefte E basılıyken hızı holdMaxSpeed'i aşan oyuncunun sayacı sıfırlanır (istemci hareketi durdurur). Botlar (m):
  // düşman evinden leash'ten öteye kovalamaz, evine aggro'dan yakın gelen oyuncuya yürür, homeNear içinde bekler;
  // Alfa botu insandan followNear'dan uzaklaşınca onun followDist çevresine yürür. Sınır doluyken önceki aşamanın
  // hiçbir insana retireDist'ten yakın olmayan düşmanı kalkar (yeni aşamanınkiler doğabilsin)
  coop: { teamSize: 4, maxEnemies: 10, slots: 24, holdMaxSpeed: 0.6, leash: 35, aggro: 26, homeNear: 2.5, followNear: 6, followDist: 3.5, retireDist: 60 },
  // Maç sonu harita oylaması (kullanıcı isteği "maç sonrası oylansın"): sonuç ekranında bu kadar sn oy verilir;
  // kazanan haritada aynı oyuncularla (aynı taraf, aynı takım) yeni maç açılır. Oy yoksa şimdiki haritadan başka
  // biri, eşitlikte aralarından biri rastgele
  voteSec: 20,
  nextShowSec: 2.5, // istemci: kazanan harita gösterildikten sonra yeni maça geçiş
  nextLingerSec: 15, // eski oda geçiş için bu kadar daha açık kalır (oyuncular ayrılınca kapanır)
  // Maç içi iletişim (M8, shared/net/chat.js, src/net/netChat.js): metin en çok maxLen harf; saniyede perSec ileti,
  // art arda en çok burst (sunucu fazlasını sessizce atar). Sohbet kutusunda en çok keep satır, satır fadeSec sonra
  // solar. Takım işareti markSec görünür, markWindowSec içinde en çok markMax; gözden markRange m'den uzağa ve duvar
  // arkasına konamaz (sunucu görüş hattıyla doğrular). Çift basış markDoubleSec içinde → "düşman burada". Ekranda en
  // çok markShown işaret (5 kişilik takım × markMax yetmezse eskisi kalkar)
  chat: { maxLen: 120, perSec: 1, burst: 3, keep: 7, fadeSec: 8, markSec: 4, markMax: 3, markWindowSec: 5, markRange: 150, markDoubleSec: 0.35, markShown: 12 },
  // El bombası ve sis (shared/sim/grenade.js; sunucu yetkili, istemci aynı yörüngeyi çizer). Her doğuşta frag/smoke
  // kadar; atış GRENADE ile aynı his (hız, yukarı itiş, oyuncu hızının payı), pişirme yok (fitil sabit)
  // Dost ateşi (kullanıcı isteği "CS2'deki gibi kendi oyuncunu vurur ve öldürebilsin", server/game/sim.js): takım
  // arkadaşı mermiden, bıçaktan ve patlamadan hasar alır (çarpanla). Botların atışı takım arkadaşına işlemez
  // (yapay zekâ yanlışlıkla arkadaşını vurmasın). Takım arkadaşını öldürmek puan düşürür; bir maçta banAt kadar
  // takım arkadaşı öldüren oyuncu maç bitince (ya da maçtan çıkınca) artan süreyle maç yasağı alır (server/db.js).
  friendlyFire: {
    enabled: true,
    bulletMult: 0.5, // takım arkadaşına mermi/bıçak hasarı
    blastMult: 0.5, // el bombası (seri ödülleri takım arkadaşına hiç işlemez)
    teamKillScore: -100,
    banAt: 3,
    banMinutes: [30, 1440, 10080], // 1. yasak 30 dk, 2. 24 saat, 3. ve sonrası 7 gün
  },
  nades: {
    fragCount: 1, // doğuşta el bombası
    smokeCount: 1, // doğuşta sis bombası
    fuse: 2.6, // sn: atıştan patlamaya
    throwSpeed: 17,
    upBoost: 4.5,
    inherit: 0.6, // oyuncunun yatay hızından bombaya geçen pay
    spawnAhead: 0.4, // m: gözün önünden çıkar
    gravity: 15,
    bounce: 0.35,
    bounceKeep: 0.6, // sekmede hızın kalan payı
    radius: 7, // m: patlama yarıçapı
    damage: 150, // merkezde (100 can: 2,7 m içi öldürür)
    falloff: 1.4, // hasar = damage × (1 − d/r)^falloff
    coverMult: 0.2, // siper arkasında (görüş hattı yok) hasar payı
    selfMult: 0.7, // kendi bombası
    cooldown: 0.8, // sn: iki atış arası en az
    lockSec: 0.45, // sn: atıştan sonra ateş yok (istemcide atış animasyonu)
    tolerance: 0.7, // süre denetimlerinde pay (ağ titreşimi)
    smoke: { fuse: 1.6, duration: 15, grow: 1.8, fade: 3, radius: 5.5, height: 1.6 }, // değerler sarf sis bombasıyla aynı
    // Flaş bombası (Tactical Strike'tan; kullanıcı isteği "hepsini al"): doğuşta count tane (sarf yuvası 5). Patlamayı
    // gören (duvar ve sis kesmez ise) en çok maxSec kör olur: bakış yönüne göre güç (front/side eşikleri, sideK/backK),
    // near metreye dek tam, sonra falloff metrede minFactor'a iner; minSec altı yok sayılır. Botlar kör iken görmez
    flash: { count: 1, fuse: 1.6, range: 45, maxSec: 4.8, near: 4, falloff: 40, minFactor: 0.15, front: 0.6, side: -0.2, sideK: 0.55, backK: 0.15, minSec: 0.25 },
  },
};

// Hazır ağaç modeli (Sketchfab çamı; kit.js pine/palm → World.addTree, tüm ağaçlar InstancedMesh)
// Rüzgâr (models.js → addWind): salınım hızı ve genliği (yüksekliğin oranı); çimen öbekleri (world.js →
// scatterGrass): harita ortamındaki "grass" satırı sıklığı (100 m² başına) ve rengi verir; kaliteye göre sıklık çarpanı
export const WIND = { speed: 1.25, treeFoliage: 0.022, treeTrunk: 0.006, grass: 0.16 };
// drawDist: bu mesafeden (hücrenin en yakın noktası) ötedeki çimen hücresi çizilmez; uzakta öbekler pikselden küçük
export const GRASS = { cell: 32, density: { low: 0, medium: 0.55, high: 1 }, height: [0.35, 0.75], width: [0.45, 0.85], drawDist: 60 };

export const TREES = {
  alphaTest: 0.2, // yaprak kartlarının saydamlık kesme eşiği (modelin kendi MASK eşiği ≈ 0,21; yüksek değer tacı seyreltir)
  scaleJitter: 0.12, // aynı boydaki ağaçlar birbirinin kopyası görünmesin: ± oran
  snowTint: [0.86, 0.93, 1.05], // karlı haritada yaprak rengi çarpanı (soğuk, kırağılı)
  // Yalnız yakındaki ağaç tam ayrıntılı: gövde ve dallar (modelin üçgenlerinin ~%75'i) bu mesafeden ötede sade
  // geometriyle çizilir (yapraklar aynı). Kara Orman'da tek bakışta 260 ağacın gövdesi milyonu aşkın üçgendi
  lodDist: 34, // hücrenin en yakın noktasına uzaklık (m)
  lodHyst: 4, // sınırda gidip gelmesin
  trunkLod: { ratio: 0.15, error: 0.02 }, // sade gövde: üçgen oranı ve göreli hata (meshoptimizer)
  // Bu mesafeden ötedeki ağaç hücresi gölge düşürmez (gölge haritası ±48 m; uzakta gölge zaten seçilmez)
  shadowDist: 42,
};

// Durağan Sketchfab eşyaları (staticProps.js; Eğitim Merkezi): ağaçlar gibi uzaklığa göre sadeleşir. Poligon 550 m
// boyunda, sis 720 m'de bitiyor: doğuya bakınca 96 kum torbası duvarı (5 bin üçgen) ve 835 tel örgü parçası tam
// ayrıntıyla tek karede 1 milyon üçgen ve 500 çizim çağrısıydı (kullanıcı: "kasıyor")
export const PROP_DETAIL = {
  lodDist: 40, // hücrenin en yakın noktası bu kadar uzaksa sade geometri (m)
  lodHyst: 4,
  lodMinTris: 300, // bundan az üçgenli parçanın sade kopyası yok (siluet, pano: zaten ucuz)
  lod: { ratio: 0.12, error: 0.03 }, // sade kopya: üçgen oranı ve göreli hata (meshoptimizer)
  // Çizim uzaklığı en büyük boyutla orantılı: mermi kutusu 70 m'de, kum torbası duvarı 250 m'de, zırhlı araç sis
  // sınırına dek. Hedef eşyaları (keep) hiç kaybolmaz: keskin nişancı gongu 285 m'de
  drawPerMeter: 55,
  drawMin: 70,
  keep: ['trSilhouette', 'trBullseye', 'trPopper', 'trGong', 'trPlates', 'trSteelSil', 'trBoard', 'trFrame', 'trDummy'],
  shadowDist: 70, // bu mesafeden öteki hücre gölge düşürmez (gölge haritası ±48 m, merkezi 20 m önde)
  shadowFull: 14, // gölge geçişinde bundan uzak hücreler sade geometriyle (gölgede ayrıntı seçilmez)
};

// Alfa kesmeli yapraklar ve çimen: doku küçük katmanına (uzak, eğik bakış) indikçe saydamlık güçlenir. Çam yaprağı
// dokusunun ortalama saydamlığı (≈0,22) kesme eşiğine (0,2) çok yakın: küçük katmanlarda bütün kümeler eşiğin altına
// düşüp yapraklar bir anda kayboluyordu. Katman başına bu oranda güçlenir (Golus, "alpha to coverage" notları)
export const FOLIAGE = { mipBoost: 0.3, maxBoost: 3 };
// Yağmur (haritanın weather: 'rain'): kameranın çevresinde düşen ince çizgiler (src/rain.js; yuvarlak parçacık olarak
// neredeyse görünmüyordu). Tek çizim çağrısı, ışık yok. count: çizgi sayısı (düşük kalitede × lowMult), radius/height:
// kamerayı saran kutu (m), speed: düşüş (m/sn), length: çizgi boyu (m), wind: yatay kayma (m/sn)
export const RAIN = { count: 1100, lowMult: 0.45, radius: 16, height: 11, speed: [15, 19], length: 0.6, wind: [0.9, 0.3], color: 0xaebccb, opacity: 0.34 };

// Görünmeyen asker çizilmez (yalnız bakılan yer): görüş konisindeki düşmana kameradan birkaç noktasına (baş, göğüs,
// diz, iki omuz) çarpışma dünyasında ışın atılır; hiçbiri görmüyorsa (duvar, kat arkası) gizlenir, iskeleti seyrek
// güncellenir. Duvarlar yapay zekânın görüşüyle aynı: oyuncuyu gören asker oyuncuya da görünür
export const OCCLUSION = {
  every: 0.12, // yakın askerde yoklama aralığı (s; askerler arasında dağıtılır)
  farEvery: 0.3, // uzaktaki askerde
  farDist: 30, // m
  hideAfter: 0.25, // bu kadar art arda görünmezse gizlenir (köşede titremesin); görününce hemen çizilir
  side: 1.6, // omuz noktaları: asker yarıçapının bu katı yana
  knee: 0.5, // diz yüksekliği (m)
};

// İç mekân göz uyumu (src/indoor.js): kamera haritanın `interiors` kutularından birindeyken görüntü pozlaması ve gök
// ışığı yumuşakça artar, çıkınca iner. Binanın içini güneş görmez, tek ışığı gök ışığıdır: dışarıya göre ayarlı
// pozlamada içerisi loş kalıyordu ("belediye binasında bir şey göremiyoruz"). Işık sayısı değişmez (yalnız iki sayı);
// kutu kendi exposure/hemi değerini verebilir
export const INDOOR = {
  exposure: 1.7, // içeride pozlama çarpanı (pencereden görünen dışarı parlar: gözün içeriye alışması)
  hemi: 1.5, // içeride gök ışığı çarpanı
  inRate: 2.2, // içeri girince uyum hızı (1/s; ~1 sn'de büyük kısmı)
  outRate: 3, // dışarı çıkınca (parlaklığa daha çabuk alışılır)
};

// Üçüncü şahıs silah modeli (src/lod.js): tim askerinin elindeki ve yerde duran silah, birinci şahıs görünümünün tam
// modelinden türetilir: parçalar malzeme başına birleşir, üçgenler azaltılır (10–140 bin → birkaç bin). Göreli hata
// modelin boyuna göre (0,006 ≈ 5 mm); sinematik telsiz yakın çekiminde de bozulmasın diye küçük
export const LOD_MODELS = {
  gun: { ratio: 0.25, error: 0.006, minTris: 600, maxTris: 9000 }, // maxTris: çok ayrıntılı modelde (M4: 138 bin) üst sınır
};

// Sabit adımlı oyuncu simülasyonu (çok oyunculu M1; tick hızı shared/constants.js → TICK_RATE)
export const SIM = {
  maxTicksPerFrame: 10, // tek karede en çok bu kadar tick (uzun karede tick yağmuru olmasın; fazlası atılır)
  renderSnapDist: 2, // iki tick arası bundan uzunsa ışınlanma sayılır, kamera aralanmaz (m)
};

// Silah veri varlıkları. fireModes: 'auto' | 'burst' | 'semi'.
export const WEAPONS = {
  rifle: {
    id: 'rifle',
    name: 'AR-7 Vanguard',
    kind: 'Taarruz Tüfeği',
    category: 'primary',
    tracerEvery: 2,
    flashSize: 0.14,
    fireModes: ['auto', 'burst', 'semi'],
    rpm: 720,
    burstCount: 3,
    burstRpm: 900,
    burstDelay: 0.28,
    pellets: 1,
    range: 260,
    damage: 30,
    falloff: { start: 30, end: 75, min: 0.65 },
    zones: { head: 2.4, torso: 1.0, limb: 0.8 },
    magSize: 30,
    reserveMax: 240,
    reserveStart: 150,
    reloadType: 'mag',
    reloadAnim: 'ak', // şarjör öne devrilerek çıkar ve takılır (viewmodel.js → RELOAD_STYLES)
    reloadTactical: 1.45,
    reloadEmpty: 1.8,
    ammoInsertAt: 0.62, // reload'un bu oranında cephane şarjöre geçer
    chamber: true,
    spread: { hip: 2.6, perShot: 0.32, max: 6, recovery: 9, adsMult: 0.1, crouchMult: 0.8, moveMult: 1.7, airMult: 3.0 },
    recoil: {
      // Her atışın (yatay, dikey) derece tepmesi. Desen sonunda son 4'lü döngüye girer.
      pattern: [
        [0.0, 0.9], [0.1, 0.85], [-0.1, 0.8], [0.2, 0.75], [0.25, 0.7], [0.1, 0.65],
        [-0.25, 0.6], [-0.35, 0.55], [-0.2, 0.5], [0.15, 0.5], [0.35, 0.45], [0.3, 0.45],
      ],
      random: 0.18,
      adsMult: 0.72,
      recoveryDelay: 0.09,
      recovery: 9,
      kick: 0.9,
      kickRot: 1.0,
      shake: 0.11,
    },
    ads: { fovMult: 0.72, time: 0.2, moveMult: 0.7, sensMult: 0.8, vmFov: 38 },
    equipTime: 0.45,
    unequipTime: 0.3,
    hip: { pos: [0.16, -0.17, -0.38] },
    adsDist: 0.27,
    sound: 'rifle',
    noise: 70,
  },
  shotgun: {
    id: 'shotgun',
    name: 'SG-12 Breaker',
    kind: 'Pompalı',
    category: 'primary',
    pump: true,
    flashSize: 0.2,
    fireModes: ['semi'],
    rpm: 70,
    pellets: 9,
    pelletSpread: 4.2,
    range: 60,
    damage: 17,
    falloff: { start: 7, end: 24, min: 0.18 },
    zones: { head: 1.6, torso: 1.0, limb: 0.85 },
    magSize: 7,
    reserveMax: 42,
    reserveStart: 21,
    reloadType: 'shell',
    shell: 'shotgun', // elde görünen fişek; yükleme penceresi alıcının altında, fişek tüpe öne doğru itilir
    loadPort: [0, -0.008, -0.1],
    loadRoll: -0.55,
    reloadStart: 0.3,
    reloadPerShell: 0.36,
    reloadEnd: 0.32,
    chamber: false,
    pumpDelay: 0.16,
    spread: { hip: 1.2, perShot: 0.8, max: 3.5, recovery: 5, adsMult: 0.6, crouchMult: 0.9, moveMult: 1.2, airMult: 1.8 },
    recoil: {
      pattern: [[0.0, 4.2], [0.4, 3.9]],
      random: 0.5,
      adsMult: 0.85,
      recoveryDelay: 0.14,
      recovery: 6,
      kick: 2.4,
      kickRot: 2.6,
      shake: 0.42,
    },
    ads: { fovMult: 0.85, time: 0.24, moveMult: 0.72, sensMult: 0.85, vmFov: 42 },
    equipTime: 0.55,
    unequipTime: 0.35,
    hip: { pos: [0.16, -0.18, -0.36] },
    adsDist: 0.28,
    sound: 'shotgun',
    noise: 80,
  },
  pistol: {
    id: 'pistol',
    name: 'P-9 Sentinel',
    kind: 'Tabanca',
    category: 'secondary',
    slide: true,
    flashSize: 0.1,
    fireModes: ['semi'],
    rpm: 450,
    pellets: 1,
    range: 120,
    damage: 34,
    falloff: { start: 14, end: 40, min: 0.55 },
    zones: { head: 2.2, torso: 1.0, limb: 0.8 },
    magSize: 17, // Glock 17: 17'lik şarjör (gerçek adla tutarlı)
    reserveMax: 102,
    reserveStart: 51,
    reloadType: 'mag',
    reloadTactical: 1,
    reloadEmpty: 1.3,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 1.8, perShot: 0.9, max: 5, recovery: 10, adsMult: 0.15, crouchMult: 0.85, moveMult: 1.4, airMult: 2.5 },
    recoil: {
      pattern: [[0.0, 1.7], [0.15, 1.6], [-0.15, 1.5]],
      random: 0.35,
      adsMult: 0.8,
      recoveryDelay: 0.06,
      recovery: 11,
      kick: 1.3,
      kickRot: 1.6,
      shake: 0.16,
    },
    ads: { fovMult: 0.86, time: 0.14, moveMult: 0.85, sensMult: 0.85, vmFov: 44 },
    equipTime: 0.32,
    unequipTime: 0.22,
    hip: { pos: [0.14, -0.15, -0.33] },
    adsDist: 0.36,
    sound: 'pistol',
    noise: 55,
  },

  // --- Blender'dan içe aktarılan modeller (SourceAssets/Weapons) ---
  mar556: {
    id: 'mar556',
    name: 'MAR-556',
    kind: 'Taarruz Tüfeği',
    category: 'primary',
    model: 'glb',
    fireModes: ['auto', 'semi'],
    rpm: 800,
    pellets: 1,
    range: 260,
    damage: 26,
    falloff: { start: 35, end: 80, min: 0.7 },
    zones: { head: 2.4, torso: 1.0, limb: 0.8 },
    magSize: 30,
    reserveMax: 240,
    reserveStart: 150,
    reloadType: 'mag',
    reloadTactical: 1.5,
    reloadEmpty: 1.9,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 2.8, perShot: 0.28, max: 6, recovery: 10, adsMult: 0.08, crouchMult: 0.8, moveMult: 1.7, airMult: 3.0 },
    recoil: {
      pattern: [
        [0.0, 0.8], [-0.15, 0.78], [0.2, 0.74], [0.3, 0.7], [-0.1, 0.66], [-0.3, 0.62],
        [0.15, 0.58], [0.35, 0.55], [0.1, 0.52], [-0.3, 0.5], [-0.2, 0.48], [0.25, 0.46],
      ],
      random: 0.2,
      adsMult: 0.7,
      recoveryDelay: 0.08,
      recovery: 10,
      kick: 0.85,
      kickRot: 0.95,
      shake: 0.1,
    },
    ads: { fovMult: 0.7, time: 0.22, moveMult: 0.7, sensMult: 0.8, vmFov: 36 },
    equipTime: 0.5,
    unequipTime: 0.32,
    hip: { pos: [0.15, -0.165, -0.34] },
    adsDist: 0.2,
    sound: 'rifle2',
    noise: 70,
    tracerEvery: 2,
    flashSize: 0.14,
  },
  lmg: {
    id: 'lmg',
    name: 'MG-43',
    kind: 'Hafif Makineli Tüfek',
    category: 'primary',
    model: 'glb',
    asset: 'mg43',
    fireModes: ['auto'],
    rpm: 900,
    pellets: 1,
    range: 280,
    damage: 29,
    falloff: { start: 40, end: 90, min: 0.7 },
    zones: { head: 2.2, torso: 1.0, limb: 0.8 },
    magSize: 100,
    reserveMax: 300,
    reserveStart: 200,
    reloadType: 'mag',
    reloadAnim: 'lmg',
    reloadTactical: 3.2,
    reloadEmpty: 3.8,
    ammoInsertAt: 0.62,
    chamber: false,
    spread: { hip: 4.0, perShot: 0.22, max: 7.5, recovery: 6, adsMult: 0.14, crouchMult: 0.7, moveMult: 1.9, airMult: 3.0 },
    recoil: {
      pattern: [
        [0.0, 0.62], [0.2, 0.6], [0.3, 0.56], [0.1, 0.52], [-0.2, 0.5], [-0.35, 0.48],
        [-0.15, 0.46], [0.2, 0.45], [0.35, 0.44], [0.1, 0.44], [-0.25, 0.43], [-0.3, 0.43],
      ],
      random: 0.3,
      adsMult: 0.65,
      recoveryDelay: 0.1,
      recovery: 7,
      kick: 1.0,
      kickRot: 1.1,
      shake: 0.13,
    },
    ads: { fovMult: 0.72, time: 0.36, moveMult: 0.55, sensMult: 0.76, vmFov: 40 }, // demir nişangâh: üst kapakta gez, tritium arpacık (kullanıcının MG43 modeli)
    mobility: 0.86,
    equipTime: 0.8,
    unequipTime: 0.5,
    hip: { pos: [0.16, -0.2, -0.36] },
    adsDist: 0.2,
    sound: 'lmg',
    noise: 80,
    tracerEvery: 2,
    flashSize: 0.17,
  },
  sniper: {
    id: 'sniper',
    name: 'MR-82 Marret',
    kind: 'Keskin Nişancı .50',
    category: 'primary',
    model: 'glb',
    asset: 'm82',
    fireModes: ['semi'],
    rpm: 70,
    pellets: 1,
    range: 450,
    damage: 145,
    falloff: { start: 80, end: 220, min: 0.85 },
    zones: { head: 3.0, torso: 1.0, limb: 0.9 },
    magSize: 10,
    reserveMax: 40,
    reserveStart: 20,
    reloadType: 'mag',
    reloadAnim: 'sniper',
    reloadTactical: 2.3,
    reloadEmpty: 2.8,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 7, perShot: 3, max: 9, recovery: 4, adsMult: 0.0, crouchMult: 0.8, moveMult: 1.4, airMult: 3.0 },
    recoil: {
      pattern: [[0.0, 5.5], [0.4, 5.0]],
      random: 0.8,
      adsMult: 0.8,
      recoveryDelay: 0.15,
      recovery: 5,
      kick: 3.0,
      kickRot: 3.5,
      shake: 0.55,
    },
    ads: { fovMult: 0.16, time: 0.4, moveMult: 0.5, sensMult: 1.1, vmFov: 40 },
    mobility: 0.85,
    equipTime: 0.8,
    unequipTime: 0.5,
    hip: { pos: [0.16, -0.2, -0.36] },
    adsDist: 0.16,
    sound: 'bmg50',
    noise: 110,
    tracerEvery: 1,
    flashSize: 0.28,
  },
  d50: {
    id: 'd50',
    name: 'D-50 Kartal',
    kind: 'Ağır Tabanca .50',
    category: 'secondary',
    model: 'glb',
    slide: true,
    fireModes: ['semi'],
    rpm: 160,
    pellets: 1,
    range: 150,
    damage: 62,
    falloff: { start: 20, end: 50, min: 0.6 },
    zones: { head: 2.4, torso: 1.0, limb: 0.8 },
    magSize: 7,
    reserveMax: 42,
    reserveStart: 28,
    reloadType: 'mag',
    reloadTactical: 1.2,
    reloadEmpty: 1.5,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 2.4, perShot: 1.8, max: 6, recovery: 7, adsMult: 0.12, crouchMult: 0.85, moveMult: 1.4, airMult: 2.5 },
    recoil: {
      pattern: [[0.0, 3.4], [0.3, 3.2], [-0.3, 3.0]],
      random: 0.6,
      adsMult: 0.85,
      recoveryDelay: 0.08,
      recovery: 8,
      kick: 2.2,
      kickRot: 2.8,
      shake: 0.3,
    },
    ads: { fovMult: 0.84, time: 0.18, moveMult: 0.82, sensMult: 0.85, vmFov: 44 },
    equipTime: 0.4,
    unequipTime: 0.25,
    hip: { pos: [0.13, -0.15, -0.34] },
    adsDist: 0.42,
    envIntensity: 0.5,
    sound: 'magnum',
    noise: 70,
    flashSize: 0.13,
  },
  // --- Yeni prosedürel silahlar ---
  smg: {
    id: 'smg',
    name: 'SMG-9 Akrep',
    kind: 'Hafif Makineli',
    category: 'primary',
    fireModes: ['auto', 'semi'],
    rpm: 950,
    pellets: 1,
    range: 160,
    damage: 20,
    falloff: { start: 12, end: 32, min: 0.55 },
    zones: { head: 2.0, torso: 1.0, limb: 0.85 },
    magSize: 32,
    reserveMax: 256,
    reserveStart: 160,
    reloadType: 'mag',
    reloadAnim: 'smg', // boşta kurma koluna vurulur
    reloadTactical: 1.3,
    reloadEmpty: 1.6,
    ammoInsertAt: 0.58,
    chamber: true,
    spread: { hip: 2.0, perShot: 0.35, max: 5, recovery: 12, adsMult: 0.18, crouchMult: 0.85, moveMult: 1.25, airMult: 2.2 },
    recoil: {
      pattern: [
        [0.0, 0.55], [0.2, 0.5], [-0.2, 0.5], [0.25, 0.46], [-0.25, 0.44], [0.3, 0.42],
        [-0.3, 0.4], [0.2, 0.4], [-0.2, 0.38], [0.25, 0.38], [-0.25, 0.36], [0.2, 0.36],
      ],
      random: 0.3,
      adsMult: 0.75,
      recoveryDelay: 0.07,
      recovery: 11,
      kick: 0.7,
      kickRot: 0.8,
      shake: 0.08,
    },
    ads: { fovMult: 0.8, time: 0.14, moveMult: 0.85, sensMult: 0.85, vmFov: 44 },
    mobility: 1.06,
    equipTime: 0.35,
    unequipTime: 0.22,
    hip: { pos: [0.15, -0.16, -0.34] },
    adsDist: 0.22,
    sound: 'smg',
    noise: 55,
    tracerEvery: 3,
    flashSize: 0.11,
  },
  // Bazuka (Sketchfab "Bazooka M20", CC BY 4.0): roket tüpün arkasından yüklenir; kimlik eski roketatarın
  // ('rpg') kimliği kalır: kayıtlar, harita roket noktaları ve çevrim içi silah sırası değişmesin
  rpg: {
    id: 'rpg',
    name: 'BZ-20 Yıldırım',
    kind: 'Bazuka',
    category: 'secondary',
    model: 'glb',
    asset: 'bazooka',
    source: 'sketchfab',
    projectile: 'rocket',
    fireModes: ['semi'],
    rpm: 60,
    pellets: 1,
    range: 300,
    damage: 280,
    splashRadius: 6.5,
    splashDamage: 230,
    rocketSpeed: 55,
    falloff: { start: 999, end: 1000, min: 1 },
    zones: { head: 1, torso: 1, limb: 1 },
    magSize: 1,
    reserveMax: 4,
    reserveStart: 3,
    pickupChance: 0.3,
    reloadType: 'mag',
    reloadTactical: 2.1,
    reloadEmpty: 2.1,
    ammoInsertAt: 0.6,
    chamber: false,
    spread: { hip: 3, perShot: 0, max: 3, recovery: 5, adsMult: 0.1, crouchMult: 0.8, moveMult: 1.3, airMult: 2 },
    recoil: {
      pattern: [[0.0, 3.5]],
      random: 0.5,
      adsMult: 0.8,
      recoveryDelay: 0.15,
      recovery: 5,
      kick: 3.2,
      kickRot: 2.0,
      shake: 0.5,
    },
    ads: { fovMult: 0.78, time: 0.35, moveMult: 0.6, sensMult: 0.8, vmFov: 44 },
    mobility: 0.9,
    equipTime: 0.7,
    unequipTime: 0.4,
    hip: { pos: [0.2, -0.2, -0.3] },
    adsDist: 0.28,
    sound: 'rocket',
    noise: 90,
    flashSize: 0.3,
  },
  // --- Sketchfab silahları (CC BY 4.0; adlar kurgusal, dokulardaki gerçek marka yazıları silindi) ---
  // Uzun namlulu taarruz tüfeği: demir nişangah, en yüksek mermi hasarı, biraz ağır
  k8: {
    id: 'k8',
    name: 'K8 Bozkurt',
    kind: 'Taarruz Tüfeği',
    category: 'primary',
    model: 'glb',
    source: 'sketchfab',
    fireModes: ['auto', 'semi'],
    rpm: 700,
    pellets: 1,
    range: 300,
    damage: 32,
    falloff: { start: 40, end: 90, min: 0.72 },
    zones: { head: 2.4, torso: 1.0, limb: 0.8 },
    magSize: 30,
    reserveMax: 240,
    reserveStart: 150,
    reloadType: 'mag',
    reloadTactical: 1.55,
    reloadEmpty: 1.95,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 2.9, perShot: 0.3, max: 6, recovery: 9, adsMult: 0.08, crouchMult: 0.8, moveMult: 1.8, airMult: 3.0 },
    recoil: {
      pattern: [
        [0.0, 0.95], [0.12, 0.9], [-0.12, 0.85], [0.22, 0.8], [0.28, 0.74], [0.1, 0.7],
        [-0.28, 0.64], [-0.36, 0.6], [-0.2, 0.55], [0.18, 0.52], [0.36, 0.5], [0.3, 0.48],
      ],
      random: 0.18,
      adsMult: 0.7,
      recoveryDelay: 0.09,
      recovery: 9,
      kick: 0.95,
      kickRot: 1.05,
      shake: 0.12,
    },
    ads: { fovMult: 0.7, time: 0.24, moveMult: 0.68, sensMult: 0.78, vmFov: 36 },
    mobility: 0.95,
    equipTime: 0.5,
    unequipTime: 0.32,
    hip: { pos: [0.15, -0.165, -0.34] },
    adsDist: 0.2,
    sound: 'rifle2',
    noise: 72,
    tracerEvery: 2,
    flashSize: 0.14,
  },
  // Karabina: taşıma kulbundaki arpacıkla nişan, üçlü seri atış, hafif ve çevik
  kr4: {
    id: 'kr4',
    name: 'KR-4 Atmaca',
    kind: 'Karabina',
    category: 'primary',
    model: 'glb',
    source: 'sketchfab',
    fireModes: ['burst', 'auto', 'semi'],
    rpm: 800,
    burstCount: 3,
    burstRpm: 950,
    burstDelay: 0.25,
    pellets: 1,
    range: 240,
    damage: 27,
    falloff: { start: 30, end: 70, min: 0.65 },
    zones: { head: 2.4, torso: 1.0, limb: 0.8 },
    magSize: 30,
    reserveMax: 240,
    reserveStart: 150,
    reloadType: 'mag',
    reloadTactical: 1.4,
    reloadEmpty: 1.75,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 2.5, perShot: 0.3, max: 6, recovery: 10, adsMult: 0.1, crouchMult: 0.8, moveMult: 1.6, airMult: 3.0 },
    recoil: {
      pattern: [
        [0.0, 0.8], [-0.12, 0.76], [0.18, 0.72], [0.28, 0.68], [-0.1, 0.64], [-0.28, 0.6],
        [0.14, 0.56], [0.32, 0.53], [0.08, 0.5], [-0.28, 0.48], [-0.18, 0.46], [0.22, 0.44],
      ],
      random: 0.18,
      adsMult: 0.7,
      recoveryDelay: 0.08,
      recovery: 10,
      kick: 0.85,
      kickRot: 0.95,
      shake: 0.1,
    },
    ads: { fovMult: 0.74, time: 0.19, moveMult: 0.74, sensMult: 0.82, vmFov: 36 },
    mobility: 1.04,
    equipTime: 0.42,
    unequipTime: 0.28,
    hip: { pos: [0.15, -0.165, -0.34] },
    adsDist: 0.18,
    sound: 'rifle',
    noise: 68,
    tracerEvery: 2,
    flashSize: 0.13,
  },
  // Holografik nişangahlı karabina: ön tutamak geri tepmeyi azaltır, nişan hızlı
  mk4: {
    id: 'mk4',
    name: 'MK-4 Doğan',
    kind: 'Karabina · Holografik',
    category: 'primary',
    model: 'glb',
    source: 'sketchfab',
    fireModes: ['auto', 'semi'],
    rpm: 820,
    pellets: 1,
    range: 250,
    damage: 26,
    falloff: { start: 32, end: 75, min: 0.68 },
    zones: { head: 2.4, torso: 1.0, limb: 0.8 },
    magSize: 30,
    reserveMax: 240,
    reserveStart: 150,
    reloadType: 'mag',
    reloadTactical: 1.45,
    reloadEmpty: 1.8,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 2.6, perShot: 0.26, max: 5.5, recovery: 10, adsMult: 0.07, crouchMult: 0.8, moveMult: 1.6, airMult: 3.0 },
    recoil: {
      pattern: [
        [0.0, 0.72], [-0.1, 0.7], [0.15, 0.66], [0.24, 0.62], [-0.08, 0.58], [-0.24, 0.55],
        [0.12, 0.52], [0.28, 0.5], [0.08, 0.47], [-0.24, 0.45], [-0.16, 0.43], [0.2, 0.42],
      ],
      random: 0.16,
      adsMult: 0.62,
      recoveryDelay: 0.08,
      recovery: 11,
      kick: 0.8,
      kickRot: 0.9,
      shake: 0.09,
    },
    ads: { fovMult: 0.68, time: 0.2, moveMult: 0.72, sensMult: 0.8, vmFov: 36 },
    equipTime: 0.45,
    unequipTime: 0.3,
    hip: { pos: [0.15, -0.17, -0.34] },
    adsDist: 0.2,
    sound: 'rifle2',
    noise: 70,
    tracerEvery: 2,
    flashSize: 0.13,
  },
  // Taktik nişancı tüfeği: büyütmeli dürbün, yarı otomatik, uzak menzil
  kt9: {
    id: 'kt9',
    name: 'KT-9 Kaplan',
    kind: 'Taktik Nişancı Tüfeği',
    category: 'primary',
    model: 'glb',
    source: 'sketchfab',
    fireModes: ['semi'],
    rpm: 360,
    pellets: 1,
    range: 380,
    damage: 58,
    falloff: { start: 60, end: 160, min: 0.8 },
    zones: { head: 2.6, torso: 1.0, limb: 0.85 },
    magSize: 20,
    reserveMax: 120,
    reserveStart: 80,
    reloadType: 'mag',
    reloadTactical: 1.7,
    reloadEmpty: 2.15,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 4.5, perShot: 1.2, max: 7, recovery: 6, adsMult: 0.02, crouchMult: 0.8, moveMult: 1.6, airMult: 3.0 },
    recoil: {
      pattern: [[0.0, 2.2], [0.25, 2.0], [-0.2, 2.0]],
      random: 0.4,
      adsMult: 0.75,
      recoveryDelay: 0.1,
      recovery: 7,
      kick: 1.8,
      kickRot: 2.0,
      shake: 0.3,
    },
    ads: { fovMult: 0.3, time: 0.3, moveMult: 0.6, sensMult: 0.9, vmFov: 38 },
    mobility: 0.9,
    equipTime: 0.6,
    unequipTime: 0.38,
    hip: { pos: [0.16, -0.18, -0.34] },
    adsDist: 0.2,
    sound: 'rifle2',
    noise: 85,
    tracerEvery: 1,
    flashSize: 0.18,
  },
  // Kolimatörlü 5,45'lik taarruz tüfeği: orta tempo, yüksek hasar, sola–sağa kayan dikey tepme
  ak74: {
    id: 'ak74',
    name: 'AK-74 Poyraz',
    kind: 'Taarruz Tüfeği',
    category: 'primary',
    model: 'glb',
    source: 'sketchfab',
    fireModes: ['auto', 'semi'],
    rpm: 650,
    pellets: 1,
    range: 280,
    damage: 30,
    falloff: { start: 36, end: 85, min: 0.7 },
    zones: { head: 2.4, torso: 1.0, limb: 0.8 },
    magSize: 30,
    reserveMax: 240,
    reserveStart: 150,
    reloadType: 'mag',
    reloadAnim: 'ak',
    reloadTactical: 1.6,
    reloadEmpty: 2,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 2.8, perShot: 0.3, max: 6, recovery: 9, adsMult: 0.08, crouchMult: 0.8, moveMult: 1.7, airMult: 3.0 },
    recoil: {
      pattern: [
        [0.0, 0.9], [-0.1, 0.86], [-0.2, 0.8], [-0.28, 0.74], [-0.18, 0.7], [0.05, 0.66],
        [0.22, 0.62], [0.32, 0.58], [0.2, 0.55], [-0.12, 0.52], [-0.3, 0.5], [-0.2, 0.48],
      ],
      random: 0.17,
      adsMult: 0.68,
      recoveryDelay: 0.09,
      recovery: 9,
      kick: 0.92,
      kickRot: 1.0,
      shake: 0.12,
    },
    ads: { fovMult: 0.72, time: 0.22, moveMult: 0.7, sensMult: 0.8, vmFov: 36 },
    mobility: 0.97,
    equipTime: 0.48,
    unequipTime: 0.3,
    hip: { pos: [0.15, -0.165, -0.34] },
    adsDist: 0.2,
    sound: 'ak74',
    noise: 72,
    tracerEvery: 2,
    flashSize: 0.14,
  },
  // Kısa namlulu taarruz tüfeği: en hızlı tempo ve nişan, iki mermilik seri atış, demir nişangâh
  bren2: {
    id: 'bren2',
    name: 'BR-2 Şimşek',
    kind: 'Taarruz Tüfeği',
    category: 'primary',
    model: 'glb',
    source: 'sketchfab',
    fireModes: ['auto', 'burst', 'semi'],
    rpm: 850,
    burstCount: 2,
    burstRpm: 1000,
    burstDelay: 0.18,
    pellets: 1,
    range: 230,
    damage: 25,
    falloff: { start: 28, end: 65, min: 0.65 },
    zones: { head: 2.3, torso: 1.0, limb: 0.8 },
    magSize: 30,
    reserveMax: 240,
    reserveStart: 150,
    reloadType: 'mag',
    reloadTactical: 1.4,
    reloadEmpty: 1.75,
    ammoInsertAt: 0.6,
    chamber: true,
    spread: { hip: 2.4, perShot: 0.28, max: 5.5, recovery: 11, adsMult: 0.1, crouchMult: 0.8, moveMult: 1.5, airMult: 2.8 },
    recoil: {
      pattern: [
        [0.0, 0.7], [0.14, 0.66], [-0.16, 0.62], [0.2, 0.58], [-0.2, 0.55], [0.18, 0.52],
        [-0.18, 0.5], [0.22, 0.48], [-0.22, 0.46], [0.18, 0.45], [-0.18, 0.44], [0.2, 0.43],
      ],
      random: 0.2,
      adsMult: 0.7,
      recoveryDelay: 0.07,
      recovery: 11,
      kick: 0.78,
      kickRot: 0.88,
      shake: 0.09,
    },
    ads: { fovMult: 0.8, time: 0.17, moveMult: 0.76, sensMult: 0.84, vmFov: 40 },
    mobility: 1.03,
    equipTime: 0.4,
    unequipTime: 0.26,
    hip: { pos: [0.15, -0.16, -0.33] },
    adsDist: 0.2,
    sound: 'bren',
    noise: 66,
    tracerEvery: 2,
    flashSize: 0.12,
  },
  // Sürgü mekanizmalı keskin nişancı (.338): tek atışta öldürür; her atıştan sonra sürgü çekilir ve
  // dürbünden çıkılır (bolt.unscope), basılı tutulan nişan sürgü bitince geri gelir
  awm: {
    id: 'awm',
    name: 'NT-33 Şahin',
    kind: 'Keskin Nişancı',
    category: 'primary',
    model: 'glb',
    source: 'sketchfab',
    fireModes: ['semi'],
    rpm: 48,
    pellets: 1,
    range: 520,
    damage: 165,
    falloff: { start: 120, end: 320, min: 0.85 },
    zones: { head: 3.0, torso: 1.0, limb: 0.9 },
    magSize: 5,
    reserveMax: 30,
    reserveStart: 20,
    reloadType: 'mag',
    reloadTactical: 2.2,
    reloadEmpty: 2.6,
    ammoInsertAt: 0.6,
    chamber: true,
    bolt: { delay: 0.14, time: 0.92, unscope: true, travel: 0.085, lift: 1.05 },
    spread: { hip: 7.5, perShot: 3, max: 9, recovery: 4, adsMult: 0.0, crouchMult: 0.8, moveMult: 1.5, airMult: 3.0 },
    recoil: {
      pattern: [[0.0, 4.6], [0.3, 4.4]],
      random: 0.6,
      adsMult: 0.8,
      recoveryDelay: 0.14,
      recovery: 5.5,
      kick: 2.6,
      kickRot: 3.0,
      shake: 0.45,
    },
    ads: { fovMult: 0.13, time: 0.34, moveMult: 0.52, sensMult: 1.1, vmFov: 40 },
    mobility: 0.9,
    equipTime: 0.7,
    unequipTime: 0.45,
    hip: { pos: [0.16, -0.19, -0.36] },
    adsDist: 0.14,
    sound: 'awm',
    noise: 105,
    tracerEvery: 1,
    flashSize: 0.24,
  },
  // Pompalı nişancı tüfeği (Lightning tipi, kodla modellendi): her atıştan sonra pompa çekilir (dürbün açık kalır),
  // tüp şarjör fişek fişek dolar; yarı otomatik nişancıdan yavaş ama ağır vurur, keskin nişancıdan çevik
  pr10: {
    id: 'pr10',
    name: 'PR-10 Tayfun',
    kind: 'Pompalı Nişancı',
    category: 'primary',
    pump: true,
    pumpDelay: 0.22,
    flashSize: 0.17,
    fireModes: ['semi'],
    rpm: 75,
    pellets: 1,
    range: 400,
    damage: 92,
    falloff: { start: 70, end: 180, min: 0.8 },
    zones: { head: 2.6, torso: 1.0, limb: 0.85 },
    magSize: 8,
    reserveMax: 48,
    reserveStart: 24,
    reloadType: 'shell',
    shell: 'rifle', // yükleme kapağı alıcının sağında: silah sağ yanını gösterecek kadar yatar, fişek sola itilir
    loadPort: [0.019, 0.03, -0.04],
    loadDir: [-1, 0, 0],
    loadRoll: 0.45,
    reloadStart: 0.3,
    reloadPerShell: 0.36,
    reloadEnd: 0.32,
    chamber: false,
    spread: { hip: 4.5, perShot: 1.6, max: 7, recovery: 6, adsMult: 0.02, crouchMult: 0.8, moveMult: 1.5, airMult: 3.0 },
    recoil: {
      pattern: [[0.0, 3.2], [0.3, 3.0]],
      random: 0.5,
      adsMult: 0.8,
      recoveryDelay: 0.12,
      recovery: 6,
      kick: 2.0,
      kickRot: 2.2,
      shake: 0.32,
    },
    ads: { fovMult: 0.22, time: 0.3, moveMult: 0.6, sensMult: 0.95, vmFov: 38 },
    mobility: 0.95,
    equipTime: 0.55,
    unequipTime: 0.35,
    hip: { pos: [0.16, -0.18, -0.36] },
    adsDist: 0.16,
    sound: 'pr10',
    noise: 90,
    tracerEvery: 1,
  },
  // Oyunun özel silahı (mağazada satılır): altı namlulu döner makineli. Namlular tam hıza çıkmadan ateş etmez
  // (sağ tık önceden döndürür), nişan alınmaz. Çok güçlü: ağır mermi, zırh deler, uzakta da etkili. 1.000'lik
  // cephane kutusu + 9.000 yedek = 10.000 fişek; kutu değişimi kısa animasyonla. Çevrim içinde yok
  minigun: {
    id: 'minigun',
    name: 'M134 Kasırga',
    kind: 'Döner Makineli',
    category: 'primary',
    model: 'glb',
    online: false,
    fireModes: ['auto'],
    rpm: 1800,
    pellets: 1,
    range: 320,
    damage: 55,
    falloff: { start: 45, end: 140, min: 0.8 },
    zones: { head: 2.0, torso: 1.0, limb: 0.9 },
    magSize: 1000,
    reserveMax: 9000,
    reserveStart: 9000,
    reloadType: 'mag',
    reloadTactical: 2.4,
    reloadEmpty: 2.4,
    ammoInsertAt: 0.62,
    chamber: false,
    spin: { up: 0.35, down: 1.6, rps: 22, moveMult: 0.82 }, // rps: tam hızda namlu demeti dönüşü (tur/sn)
    spread: { hip: 2.2, perShot: 0.04, max: 3.2, recovery: 7, adsMult: 1, crouchMult: 0.75, moveMult: 1.4, airMult: 2.5 },
    recoil: {
      pattern: [[0.0, 0.09], [0.07, 0.085], [-0.07, 0.085], [0.09, 0.08], [-0.09, 0.08], [0.05, 0.08]],
      random: 0.12,
      adsMult: 1,
      recoveryDelay: 0.05,
      recovery: 10,
      kick: 0.22,
      kickRot: 0.16,
      shake: 0.045,
    },
    ads: { fovMult: 1, time: 0.3, moveMult: 1, sensMult: 1, vmFov: 60 },
    mobility: 0.8,
    equipTime: 1.0,
    unequipTime: 0.6,
    // Köken arka üst tutamak: namlu demeti 22 cm aşağıda; silah sağ altta, namlu nişangâha doğru döner, sol el dikey tutamakta
    hip: { pos: [0.25, -0.1, -0.32], rot: [0.06, 0.14, 0.05], leftGrip: 'vertical' },
    adsDist: 0.3,
    sound: 'minigun',
    noise: 95,
    tracerEvery: 2,
    flashSize: 0.22,
  },
  // Elde tutulan bıçak (Sketchfab "Knife", CC BY 4.0): görevde 3. yuva. Sol tık keser (sağdan sola, sonra
  // soldan sağa sırayla), nişan yok, şarjör yok; elde bıçakla daha hızlı koşulur. V ile hızlı bıçak her silahta kalır
  knife: {
    id: 'knife',
    name: 'Muharebe Bıçağı',
    kind: 'Bıçak',
    category: 'melee',
    model: 'glb',
    source: 'sketchfab',
    online: false,
    melee: { hitTime: 0.11, time: 0.42 }, // isabet anı ve savuruş süresi (sn); tempo rpm'den
    fireModes: ['semi'],
    rpm: 140,
    pellets: 1,
    range: 2.4,
    damage: 120,
    falloff: { start: 999, end: 1000, min: 1 },
    zones: { head: 1, torso: 1, limb: 1 },
    magSize: 0,
    reserveMax: 0,
    reserveStart: 0,
    reloadType: 'none',
    reloadTactical: 0,
    reloadEmpty: 0,
    ammoInsertAt: 0,
    chamber: false,
    spread: { hip: 0, perShot: 0, max: 0, recovery: 10, adsMult: 1, crouchMult: 1, moveMult: 1, airMult: 1 },
    recoil: { pattern: [[0, 0]], random: 0, adsMult: 1, recoveryDelay: 0.1, recovery: 10, kick: 0, kickRot: 0, shake: 0 },
    ads: { fovMult: 1, time: 0.2, moveMult: 1, sensMult: 1, vmFov: 60 },
    mobility: 1.12,
    equipTime: 0.3,
    unequipTime: 0.2,
    // Köken sapın ortası, uç -Z, ağız -Y: sağ alt köşede, uç ileri ve hafif yukarı, ağız sola-aşağı
    hip: { pos: [0.15, -0.16, -0.31], rot: [0.45, 0.32, -0.55] },
    adsDist: 0.3,
    sound: 'melee',
    noise: 8,
  },
};

// Kullanıcının yüklediği dokuz CC BY 4.0 silah. Ortak mekanikler mevcut silahlardan gelir;
// katalog kimlikleri ve ağdaki eski silah sırası korunur, yeni kimlikler sona eklenir.
Object.assign(WEAPONS, {
  ak47: { ...WEAPONS.ak74, id: 'ak47', name: 'TK-47 Köz', asset: 'ak47', rpm: 600, damage: 35,
    fireModes: ['auto', 'semi'], falloff: { start: 35, end: 100, min: 0.72 },
    recoil: { ...WEAPONS.ak74.recoil, kick: 1.15, random: 0.23 }, sound: 'ak74' },
  adar215: { ...WEAPONS.k8, id: 'adar215', name: 'SK-15 Sedir', asset: 'adar215',
    fireModes: ['semi'], rpm: 350, damage: 38, magSize: 10, reserveMax: 100, reserveStart: 60,
    recoil: { ...WEAPONS.k8.recoil, kick: 1.1 }, mobility: 0.97 },
  g95: { ...WEAPONS.k8, id: 'g95', name: 'GT-95 Kalkan', asset: 'g95', rpm: 750, damage: 29,
    reloadTactical: 1.65, reloadEmpty: 2.05, mobility: 0.94 },
  mp7: { ...WEAPONS.bren2, id: 'mp7', name: 'HM-7 Kıvılcım', asset: 'mp7', kind: 'Hafif Makineli',
    fireModes: ['auto', 'semi'], rpm: 950, damage: 21, range: 160,
    falloff: { start: 18, end: 50, min: 0.52 }, reserveStart: 120,
    reloadTactical: 1.4, reloadEmpty: 1.8, mobility: 1.06, sound: 'smg',
    spread: { ...WEAPONS.bren2.spread, hip: 2.1, adsMult: 0.14 },
    recoil: { ...WEAPONS.bren2.recoil, kick: 0.62 },
    hip: { pos: [0.15, -0.16, -0.34] } },
  stm556: { ...WEAPONS.bren2, id: 'stm556', name: 'ST-56 Yel', asset: 'stm556',
    fireModes: ['auto', 'semi'], rpm: 780, damage: 30, mobility: 0.98,
    ads: { ...WEAPONS.bren2.ads, fovMult: 0.76, time: 0.22 } },
  m4super90: { ...WEAPONS.shotgun, id: 'm4super90', name: 'YO-90 Fırtına', asset: 'm4super90',
    model: 'glb', source: 'sketchfab', kind: 'Yarı Otomatik Av Tüfeği', pump: false,
    rpm: 220, pellets: 8, damage: 15, magSize: 7, reserveMax: 56, reserveStart: 28,
    loadPort: [0, 0.02, -0.16], loadRoll: -0.55 },
  ar10t: { ...WEAPONS.k8, id: 'ar10t', name: 'NT-10 Kartal', asset: 'ar10t', kind: 'Muharebe Tüfeği',
    fireModes: ['semi'], rpm: 300, damage: 47, range: 400, magSize: 20, reserveMax: 100, reserveStart: 60,
    falloff: { start: 60, end: 140, min: 0.75 }, mobility: 0.9,
    spread: { ...WEAPONS.k8.spread, hip: 3.2, adsMult: 0.035 },
    recoil: { ...WEAPONS.k8.recoil, kick: 1.65, kickRot: 1.5 },
    ads: { ...WEAPONS.k8.ads, fovMult: 0.7, time: 0.28, moveMult: 0.62 } },
  ithaca37: { ...WEAPONS.shotgun, id: 'ithaca37', name: 'PT-37 Koru', asset: 'ithaca37',
    model: 'glb', source: 'sketchfab', rpm: 75, pellets: 8, damage: 18,
    magSize: 5, reserveMax: 40, reserveStart: 25, loadPort: [0, 0.008, -0.13] },
});
// Dürbünlü nişancı tüfeği (7,62×51): AR-10T mekanizması; 5× dürbünde tam nişanda model gizlenir (sights.json → bdc).
// Ayrı atama: yukarıdaki Object.assign'ın içinde WEAPONS.ar10t henüz yok
// Avcı bıçağı (Sketchfab "Huntsman Knife", Lucas Lauer Gallo, CC BY 4.0; kullanıcı yükledi 3 Aralık 2026): bıçak
// yuvasının ikinci seçeneği. Mekanik muharebe bıçağınınki, daha ağır: biraz yavaş, biraz güçlü
WEAPONS.huntsman = { ...WEAPONS.knife, id: 'huntsman', name: 'Avcı Bıçağı', damage: 135, rpm: 125, range: 2.55,
  melee: { hitTime: 0.13, time: 0.47 }, mobility: 1.1 };
WEAPONS.uar10 = { ...WEAPONS.ar10t, id: 'uar10', name: 'UN-10 Vaşak', asset: 'uar10', kind: 'Nişancı Tüfeği',
  rpm: 280, damage: 52, range: 450, falloff: { start: 80, end: 180, min: 0.78 }, mobility: 0.88,
  spread: { ...WEAPONS.ar10t.spread, hip: 3.6, adsMult: 0.025 },
  recoil: { ...WEAPONS.ar10t.recoil, kick: 1.75 },
  ads: { ...WEAPONS.ar10t.ads, fovMult: 0.25, time: 0.3, moveMult: 0.58 } };

// BlackOps (kullanıcının "Tactical Strike" oyunu) silah paketi (22 Aralık 2026; kullanıcı isteği "hepsini al"; modeller
// CC BY 4.0, tools/import-blackops.mjs → prepare-weapon-glb.mjs). Oyunda karşılığı olan AK-47, MP7, M4 Super 90, Desert
// Eagle, AWP/AWM ve M4 çeşitleri alınmadı. Mekanikler aynı sınıftaki bir silahtan; değerler sınıf içinde ayrışsın diye
// (hızlı/hafif ↔ ağır/isabetli). Kaplama deseni olan USP ve SSG 08 dokuları düz boyandı (weapon-glb-map.json → plain)
const SK = { model: 'glb', source: 'sketchfab' };
Object.assign(WEAPONS, {
  usps: { ...WEAPONS.pistol, ...SK, id: 'usps', name: 'SP-45 Sessiz', asset: 'usps', kind: 'Susturuculu Tabanca',
    rpm: 380, damage: 36, magSize: 12, reserveMax: 72, reserveStart: 36, falloff: { start: 16, end: 45, min: 0.58 },
    sound: 'suppressed' },
  glock18: { ...WEAPONS.pistol, ...SK, id: 'glock18', name: 'P-18 Çakal', asset: 'glock', rpm: 480, damage: 28,
    magSize: 20, reserveMax: 120, reserveStart: 60, mobility: 1.04 },
  p250: { ...WEAPONS.pistol, ...SK, id: 'p250', name: 'P-25 Ok', asset: 'p250', rpm: 400, damage: 38, magSize: 13,
    reserveMax: 78, reserveStart: 39 },
  fiveseven: { ...WEAPONS.pistol, ...SK, id: 'fiveseven', name: 'F-57 Şerit', asset: 'fiveseven', rpm: 420, damage: 32,
    magSize: 20, reserveMax: 100, reserveStart: 60, falloff: { start: 20, end: 50, min: 0.6 } },
  tec9: { ...WEAPONS.pistol, ...SK, id: 'tec9', name: 'T-9 Kıvılcım', asset: 'tec9', kind: 'Makineli Tabanca',
    rpm: 500, damage: 31, magSize: 24, reserveMax: 120, reserveStart: 72, mobility: 1.02,
    spread: { ...WEAPONS.pistol.spread, hip: (WEAPONS.pistol.spread?.hip ?? 2) * 1.25 } },
  mac10: { ...WEAPONS.mp7, id: 'mac10', name: 'M-10 Arı', asset: 'mac10', rpm: 1100, damage: 19, magSize: 30,
    reserveMax: 240, reserveStart: 120, falloff: { start: 12, end: 32, min: 0.5 }, mobility: 1.1,
    spread: { ...WEAPONS.mp7.spread, hip: 2.6 }, recoil: { ...WEAPONS.mp7.recoil, kick: 0.7 } },
  mp9: { ...WEAPONS.mp7, id: 'mp9', name: 'MP-9 Sinek', asset: 'mp9', rpm: 1000, damage: 20, magSize: 30,
    reserveMax: 240, reserveStart: 120 },
  ump45: { ...WEAPONS.mp7, id: 'ump45', name: 'UM-45 Boz', asset: 'ump45', rpm: 650, damage: 28, magSize: 25,
    reserveMax: 200, reserveStart: 125, falloff: { start: 18, end: 45, min: 0.6 }, mobility: 1.0,
    recoil: { ...WEAPONS.mp7.recoil, kick: 0.8 } },
  p90: { ...WEAPONS.mp7, id: 'p90', name: 'PD-90 Bora', asset: 'p90', kind: 'Kişisel Savunma Silahı', rpm: 900,
    damage: 21, magSize: 50, reserveMax: 250, reserveStart: 150, reloadTactical: 2.0, reloadEmpty: 2.45 },
  galil: { ...WEAPONS.ak47, id: 'galil', name: 'GL-35 Engerek', asset: 'galil', rpm: 660, damage: 30, magSize: 35,
    reserveMax: 245, reserveStart: 140, recoil: { ...WEAPONS.ak47.recoil, kick: 1.0 } },
  famas: { ...WEAPONS.k8, id: 'famas', name: 'FA-25 Boru', asset: 'famas', kind: 'Bullpup Taarruz Tüfeği', rpm: 900,
    damage: 27, magSize: 25, reserveMax: 200, reserveStart: 125, mobility: 0.97 },
  aug: { ...WEAPONS.k8, id: 'aug', name: 'ST-77 Doğan Gözü', asset: 'aug', kind: 'Dürbünlü Taarruz Tüfeği', rpm: 680,
    damage: 31, ads: { ...WEAPONS.k8.ads, fovMult: 0.42, time: 0.28, moveMult: 0.62 } },
  ssg08: { ...WEAPONS.awm, id: 'ssg08', name: 'SG-08 Serçe', asset: 'ssg08', kind: 'Hafif Keskin Nişancı', rpm: 56,
    damage: 92, magSize: 10, reserveMax: 60, reserveStart: 30, mobility: 0.98,
    falloff: { start: 90, end: 250, min: 0.85 }, ads: { ...WEAPONS.awm.ads, fovMult: 0.2, time: 0.26, moveMult: 0.6 } },
  nova: { ...WEAPONS.ithaca37, id: 'nova', name: 'PM-870 Kaya', asset: 'nova', rpm: 68, pellets: 9, damage: 17,
    magSize: 8, reserveMax: 48, reserveStart: 24, loadPort: [0, -0.015, -0.17] },
  m249: { ...WEAPONS.lmg, ...SK, id: 'm249', name: 'MK-249 Boğa', asset: 'm249', rpm: 800, damage: 30, magSize: 100,
    reserveMax: 300, reserveStart: 200 },
  karambit: { ...WEAPONS.huntsman, id: 'karambit', name: 'Karambit', asset: 'karambit', damage: 115, rpm: 165,
    range: 2.2, melee: { hitTime: 0.1, time: 0.38 }, mobility: 1.14 },
});

// Tuş sırası: 1-9 (poligonda hepsi, görevde ana + yan silah + 3'te bıçak)
// Sketchfab silahları sonda: poligonda 1-9 tuşları eski dizilişte kalır, yenilere tekerlekle geçilir
// Yeni silahlar hep sona eklenir: çevrim içi protokol silahı bu dizideki sırasıyla taşır
export const WEAPON_ORDER = ['rifle', 'mar556', 'smg', 'shotgun', 'lmg', 'sniper', 'pistol', 'd50', 'rpg', 'k8', 'kr4', 'mk4', 'kt9', 'ak74', 'bren2', 'awm', 'minigun', 'pr10', 'knife', 'ak47', 'adar215', 'g95', 'mp7', 'stm556', 'm4super90', 'ar10t', 'ithaca37', 'uar10', 'huntsman',
  'usps', 'glock18', 'p250', 'fiveseven', 'tec9', 'mac10', 'mp9', 'ump45', 'p90', 'galil', 'famas', 'aug', 'ssg08', 'nova', 'm249', 'karambit'];

// Kavrayış (silahın yerel uzayı: +X sağ, +Y yukarı, −Z namlu). Elin yönü iki eksenden kurulur: index = işaret
// parmağından serçeye dizilişin işaret ucu (kavranan parçanın ekseni: dikey kabzada yukarı, kundakta namluya doğru),
// back = el sırtının baktığı yön. Parmaklar bu eksene dik sarılır. Ön kol elin ekseninden bilek açılarıyla çıkar
// (bend: el sırtına doğru geri bükülme, ulnar: serçe parmağı yönüne yana bükülme; rad; ya da forearm: silahın uzayında
// dirsekten bileğe yön) ve dirsek ön kol boyu kadar
// geride kalır: bilek hiçbir silahta, hiçbir nişan açısında anatomik sınırın dışına kırılmaz.
// Konum (WEAPON_AIM left/right) avuç merkezidir; her modelin kabzası/kundağı ayrı ölçülür.
export const HAND_HOLDS = {
  under: { index: [-0.7, 0.18, -0.7], back: [-0.25, -0.97, 0], bend: 0.8, ulnar: 0 },
  vertical: { index: [0, 1, -0.2], back: [-1, -0.05, 0.1], bend: 0.75, ulnar: 0.4 },
  cup: { index: [0, 0.95, -0.25], back: [-0.85, -0.45, 0.15], bend: 0.35, ulnar: 0.35 },
  firing: { index: [0, 0.95, -0.3], back: [1, 0.12, 0.12], bend: 0.3, ulnar: 0.55 },
  stock: { index: [0, 0.93, -0.36], back: [1, 0.2, 0.1], forearm: [-0.25, 0.45, -0.86] },
};
export const HAND_VIEW = { palmCenter: 0.05, forearm: 0.4, cuffBack: 0.035, naturalCuffBack: 0.027, naturalScale: [1, 1, 1], elbowRight: [.1, -.18, .24], elbowLeft: [-.13, -.19, .25], elbowPistol: [-.16, -.16, .22], blendRate: 18 };
export const WEAPON_AIM = {
  rifle:     { distance: 0.27,  fov: 38, left: [-0.024, -0.028, -0.452], hold: 'vertical', right: [0.024, -0.043, 0.028] },
  mar556:    { distance: 0.225, fov: 38, left: [-0.024, -0.034, -0.4005],hold: 'vertical', right: [0.023, -0.043, 0.024] },
  smg:       { distance: 0.24,  fov: 44, left: [-0.023, -0.026, -0.25], hold: 'vertical', right: [0.023, -0.044, 0.024] },
  shotgun:   { distance: 0.32,  fov: 44, left: [-0.025, -0.018, -0.34], hold: 'under',    right: [0.024, -0.044, 0.028] },
  lmg:       { distance: 0.25,  fov: 42, left: [-0.03,  -0.02,  -0.37], hold: 'under',   right: [0.027, -0.045, 0.026] },
  sniper:    { distance: 0.20,  fov: 40, left: [-0.027, -0.012, -0.23], hold: 'under',   right: [0.025, -0.047, 0.028] },
  pistol:    { distance: 0.38,  fov: 46, left: [-0.026, -0.055, 0.017], hold: 'cup',     right: [0.022, -0.043, 0.018] },
  d50:       { distance: 0.43,  fov: 46, left: [-0.027, -0.055, 0.027], hold: 'cup',     right: [0.024, -0.044, 0.026], sight: [0, 0.0802, 0.023], front: [0, 0.0784, -0.17] },
  rpg:       { distance: 0.33,  fov: 46, left: [-0.028, -0.018, -0.28], hold: 'under',right: [0.027, -0.05, 0.025] },
  k8:        { distance: 0.245, fov: 38, left: [-0.026, 0.006, -0.325], hold: 'under',   right: [0.024, -0.043, 0.025] },
  kr4:       { distance: 0.235, fov: 38, left: [-0.025, 0.006, -0.275], hold: 'under',   right: [0.023, -0.043, 0.025] },
  mk4:       { distance: 0.22,  fov: 38, left: [-0.024, -0.039, -0.27], hold: 'vertical',right: [0.023, -0.044, 0.024] },
  kt9:       { distance: 0.23,  fov: 40, left: [-0.026, -0.025, -0.31], hold: 'under',   right: [0.024, -0.045, 0.025] },
  ak74:      { distance: 0.235, fov: 38, left: [-0.026, -0.045, -0.337], hold: 'vertical',   right: [0.024, -0.044, 0.027] },
  bren2:     { distance: 0.23,  fov: 42, left: [-0.025, -0.002, -0.275],hold: 'under',   right: [0.023, -0.042, 0.024] },
  awm:       { distance: 0.18,  fov: 40, left: [-0.026, -0.009, -0.365],hold: 'under',   right: [0.024, -0.046, 0.027] },
  minigun:   { distance: 0.3,   fov: 60, left: [-0.03, -0.115, -0.417], hold: 'vertical',right: [0.045, -0.13, -0.058] },
  pr10:      { distance: 0.19,  fov: 40, left: [-0.025, -0.022, -0.3], hold: 'under',    right: [0.024, -0.043, 0.028], trigger: 'stock' },
  knife:     { distance: 0.3,   fov: 60 },
  huntsman:  { distance: 0.32,  fov: 60 },
  ak47:      { distance: 0.40,  fov: 44, left: [-0.024, 0.006, -0.303], hold: 'under',    right: [0.023, -0.044, 0.027], sight: [0, 0.1016, -0.1946], front: [0, 0.10385, -0.5684] },
  adar215:   { distance: 0.26,  fov: 40, left: [-0.026, 0.027, -0.33],  hold: 'under',    right: [0.024, -0.044, 0.026], sight: [0, 0.1202, -0.042], front: [0, 0.114, -0.454] },
  g95:       { distance: 0.255, fov: 40, left: [-0.027, 0.005, -0.35],  hold: 'under',    right: [0.024, -0.045, 0.026], sight: [0, 0.1242, -0.025], front: [0, 0.1229, -0.4881] },
  mp7:       { distance: 0.235, fov: 46, left: [-0.025, 0.005, -0.222], hold: 'under', right: [0.024, -0.05, 0.025], sight: [0, 0.1712, 0.1246], front: [0, 0.1687, -0.245] },
  stm556:    { distance: 0.235, fov: 40, left: [-0.026, 0.008, -0.35],  hold: 'under',    right: [0.024, -0.044, 0.025] },
  m4super90: { distance: 0.32,  fov: 44, left: [-0.025, -0.006, -0.362],hold: 'under',    right: [0.024, -0.044, 0.026], sight: [0, 0.103, -0.069], front: [0, 0.1018, -0.6408] },
  ar10t:     { distance: 0.29,  fov: 40, left: [-0.028, -0.003, -0.3685],hold: 'under',   right: [0.025, -0.044, 0.027], sight: [0, 0.1443, -0.027], front: [0, 0.1208, -0.538] },
  ithaca37:  { distance: 0.44,  fov: 46, left: [-0.025, -0.016, -0.385],hold: 'under',    right: [0.025, -0.036, 0.03], trigger: 'stock', sight: [0, 0.0805, -0.095], front: [0, 0.078, -0.6384] },
  uar10:     { distance: 0.25,  fov: 40, left: [-0.027, 0.01, -0.37],  hold: 'under',    right: [0.024, -0.044, 0.026] },
  usps:      { distance: 0.38, fov: 46, left: [-0.026, -0.055, 0.017], hold: 'cup', right: [0.023, -0.044, 0.025], sight: [0, 0.033, 0.071], front: [0, 0.033, -0.067] },
  glock18:   { distance: 0.38, fov: 46, left: [-0.026, -0.055, 0.017], hold: 'cup', right: [0.023, -0.044, 0.025], sight: [0, 0.0318, 0.048], front: [0, 0.0318, -0.104] },
  p250:      { distance: 0.38, fov: 46, left: [-0.026, -0.055, 0.017], hold: 'cup', right: [0.023, -0.044, 0.025], sight: [0, 0.0386, 0.041], front: [0, 0.0386, -0.114] },
  fiveseven: { distance: 0.38, fov: 46, left: [-0.026, -0.055, 0.017], hold: 'cup', right: [0.023, -0.044, 0.025], sight: [0, 0.0388, 0.041], front: [0, 0.0388, -0.137] },
  tec9:      { distance: 0.36, fov: 46, left: [-0.026, -0.055, 0.017], hold: 'cup', right: [0.023, -0.044, 0.025], sight: [0, 0.0486, 0.038], front: [0, 0.0486, -0.219] },
  mac10:     { distance: 0.3, fov: 46, left: [-0.025, 0.005, -0.089], hold: 'under', right: [0.023, -0.044, 0.025], sight: [0, 0.083, 0.096], front: [0, 0.083, -0.129] },
  mp9:       { distance: 0.235, fov: 46, left: [-0.025, 0.015, -0.124], hold: 'vertical', right: [0.023, -0.044, 0.025], sight: [0, 0.1177, 0.056], front: [0, 0.1177, -0.134] },
  ump45:     { distance: 0.235, fov: 44, left: [-0.025, 0.003, -0.226], hold: 'under', right: [0.023, -0.044, 0.025], sight: [0, 0.0924, 0.046], front: [0, 0.0924, -0.289] },
  p90:       { distance: 0.24, fov: 46, left: [-0.025, -0.035, -0.1], hold: 'vertical', right: [0.023, -0.044, 0.025], sight: [0, 0.107, -0.064] },
  galil:     { distance: 0.245, fov: 40, left: [-0.025, -0.002, -0.34], hold: 'under', right: [0.023, -0.044, 0.025], sight: [0, 0.1019, -0.009], front: [0, 0.1019, -0.479] },
  famas:     { distance: 0.235, fov: 40, left: [-0.025, 0.01, -0.176], hold: 'under', right: [0.023, -0.044, 0.025], sight: [0, 0.1221, 0.056], front: [0, 0.1221, -0.244] },
  aug:       { distance: 0.2, fov: 40, left: [-0.025, -0.025, -0.234], hold: 'vertical', right: [0.023, -0.044, 0.025], sight: [0, 0.143, -0.024] },
  ssg08:     { distance: 0.18, fov: 40, left: [-0.025, -0.025, -0.304], hold: 'under', right: [0.023, -0.044, 0.025], sight: [0, 0.073, -0.024] },
  nova:      { distance: 0.3, fov: 44, left: [-0.025, -0.045, -0.424], hold: 'under', right: [0.025, -0.032, 0.035], trigger: 'stock', sight: [0, 0.043, -0.164] },
  m249:      { distance: 0.25, fov: 42, left: [-0.025, 0.04, -0.284], hold: 'under', right: [0.023, -0.044, 0.025], sight: [0, 0.1618, -0.174], front: [0, 0.1618, -0.584] },
  karambit:  { distance: 0.3,  fov: 60 },
};
for (const [id, a] of Object.entries(WEAPON_AIM)) {
  const w = WEAPONS[id];
  w.adsDist = a.distance;
  w.ads = { ...w.ads, vmFov: a.fov };
  if (a.left) w.grip = {
    left: { ...HAND_HOLDS[a.hold], position: a.left },
    right: { ...HAND_HOLDS[a.trigger || 'firing'], position: a.right },
  };
}
// Varsayılan teçhizat hazır (ayrıntılı) modeller: oyuncunun ilk gördüğü silah kutulardan kurulu kod modeli olmasın
export const DEFAULT_LOADOUT = { primary: 'ak74', secondary: 'd50', melee: 'knife' };

export const GRENADE = {
  fuse: 3.2,
  throwSpeed: 17,
  upBoost: 4.5,
  radius: 7.5,
  damage: 170,
  maxCount: 4,
  startCount: 3,
  bounce: 0.35,
  cookable: true,
};

// Mermi delmesi (kullanıcı isteği "attığımız her yerden geçsin o kalitede olsun", CS2'deki gibi;
// shared/sim/penetration.js, tek oyunculu weapons.js → trace, çevrim içi server/game/sim.js → trace):
// mermi bir çarpıştırıcıya girince içinden geçeceği kalınlık ölçülür; yüzeyin dayanabileceği kalınlıktan (maxThick,
// silahın delme gücüyle büyür) inceyse öbür yandan çıkar, hasarı kalınlıkla düşer. Kum, kum torbası ve toprak
// mermiyi tutar (siper), zemin geçilmez. En çok maxLayers katman.
export const PENETRATION = {
  maxLayers: 2,
  surfaces: {
    wood: 1.3, // sandık, ahşap kulübe
    glass: 0.3,
    metal: 0.16, // sac, kapı, araç gövdesi (konteyner dolu kutu: geçilmez)
    concrete: 0.3, // ince bölme duvar
    snow: 1.0,
  },
  powerBase: 0.6, // delme gücü = powerBase + powerScale × silahın zırh delmesi (0–1)
  powerScale: 0.8,
  minMult: 0.12, // bunun altında kalan mermi durur
  exitLoss: 0.85, // her çıkışta ek kayıp
};

// Geri tepme sarsıntısı (kullanıcı isteği "geri tepmelerde sarsılsın"): her atışta kameraya kısa yaylı darbe
// (yukarı kalkış, yan yatma, geriye itilme) + silahın recoil.shake'i kadar titreşim. Darbe silahın shake değeriyle
// ölçeklenir (keskin nişancı ve pompalı sert, taramalı hafif); nişanda azalır; Ayarlar → Kamera sarsıntısı kapalıyken %15.
export const RECOIL_PUNCH = {
  pitchDeg: 2.2, // shake 1'de kameranın yukarı darbesi (derece)
  rollDeg: 2.6, // yan yatma (işaret rastgele)
  back: 0.045, // kameranın geriye itilmesi (m)
  adsMult: 0.55, // nişanda
  stiffness: 260,
  damping: 22,
  impulse: 30, // darbe hızı çarpanı: bu yayda tepe ≈ genlik × shake
};

// Nişangâhın üstündeki düşman adı (aimTag.js; adlar data/enemyNames.json)
export const AIM_TAG = {
  maxDist: 70, // bu uzaklıktan ötedeki askerin adı yazılmaz (m)
  interval: 0.1, // ışın aralığı (sn)
  holdSec: 0.35, // nişan kayınca ad bu kadar kalır
};

// CODM tarzı atış (kullanıcı isteği "bomba atarken Call of Duty Mobile'daki gibi"; src/grenadeAim.js):
// basılı tut = pim çekilir, fitil işler, yörünge yayı ve düşeceği yer görünür; bırak = at. Telefonda kısa dokunuş
// bombayı hazırda tutar (CODM'nin "büyük bomba simgesi"): ATEŞ yerinde AT çıkar, İPTAL bombayı geri koyar.
// Pişirme fitili bitirirse bomba elde patlar. Yakındaki düşman bombası (G / GERİ AT) kalan fitiliyle geri atılır.
export const GRENADE_THROW = {
  tapSec: 0.25, // dokunmatikte bundan kısa basış bombayı hazırda tutar (bırakınca atılmaz)
  backReach: 2.4, // geri atılabilecek düşman bombasının yatay uzaklığı (m)
  backMaxHeight: 1.2, // bombanın ayak hizasından en çok bu kadar yukarıda olması (yerde ya da alçakta)
  arc: {
    step: 1 / 40, // yörünge benzetiminin adımı (sn); her adımda bir ışın
    maxTime: 3.5, // en uzun benzetim süresi (sn)
    skip: 0.07, // elin hemen önündeki noktalar çizilmez (kameraya yapışık görünüyordu)
    points: 120, // nokta havuzu (sabit; çalışırken bellek ayrılmaz)
    dotPx: 7, // ekranda nokta boyu (piksel, uzaklıkla küçülür)
    color: 0xfff3d6,
    danger: 0xff5a45, // düşeceği yer oyuncuya patlama yarıçapının dangerFrac'ı kadar yakınsa
    dangerFrac: 0.55,
    markerR: 0.55, // düşeceği yer halkası (m)
  },
  beepFrom: 3, // son bu kadar saniyede her saniye bip
  handPos: [0.15, -0.2, 0.45], // elde patlarsa patlamanın kameraya göre yeri (sağ, yukarı, ileri; m)
};

// Görevde sarf malzemesi kullanımı (değerler data/store.json → consumables; burada yalnız his ayarı)
export const KIT = {
  useMoveMult: 0.55, // plaka/ilk yardım takılırken yürüme hızı çarpanı
};

export const MELEE = { range: 2.1, damage: 140, cooldown: 0.75, hitTime: 0.14 };

export const C4 = { plantTime: 2.2, fuse: 5.0, radius: 9, damage: 400 };

// Düşman silahları: oyuncuyla aynı veri düzeni, ek olarak seri atış ayarları.
export const ENEMY_WEAPONS = {
  rifle: { rpm: 560, damage: 11, magSize: 30, reload: 2.4, burst: [3, 5], burstGap: [0.5, 1.1], pellets: 1, range: 90, sound: 'enemyRifle', noise: 60 },
  shotgun: { rpm: 80, damage: 9, magSize: 6, reload: 2.8, burst: [1, 1], burstGap: [0.7, 1.0], pellets: 7, spreadDeg: 5, range: 22, sound: 'enemyShotgun', noise: 70 },
  lmg: { rpm: 700, damage: 11, magSize: 80, reload: 4.2, burst: [8, 16], burstGap: [0.5, 1.0], pellets: 1, range: 90, sound: 'enemyLmg', noise: 70 },
  sniper: { rpm: 30, damage: 72, magSize: 5, reload: 3.2, burst: [1, 1], burstGap: [2.2, 3.0], pellets: 1, range: 160, sound: 'sniper', noise: 90, charge: 1.3 },
  // Uçaksavar: ağır ve yavaş atış; mermi hedefin yakınında patlar (flak: yakınlık, yarıçap, parça hasarı)
  flak: { rpm: 200, damage: 10, magSize: 40, reload: 4.5, burst: [3, 6], burstGap: [1.1, 1.9], pellets: 1, range: 160, sound: 'bmg50', noise: 130, tracerEvery: 1, flak: { proximity: 3.0, radius: 4.0, damage: 26, fx: 0.3 } },
  // Mevzi makinelisi: uzun seriler, ağır mermi. Oyuncuya verdiği hasarı zorluktaki dpsCap sınırlar
  hmg: { rpm: 450, damage: 15, magSize: 100, reload: 5.5, burst: [9, 18], burstGap: [0.7, 1.3], pellets: 1, range: 150, sound: 'enemyHmg', noise: 110, tracerEvery: 3 },
  // Savaş robotunun iki gatling'i: çok hızlı, uzun seriler, mermi başına hafif; seriler arası soğuma
  robotGun: { rpm: 950, damage: 6, magSize: 140, reload: 3.6, burst: [14, 26], burstGap: [1.0, 1.7], pellets: 1, range: 95, sound: 'enemyLmg', noise: 120, tracerEvery: 2 },
};

export const ENEMY_TYPES = {
  rifleman: {
    name: 'Tüfekçi', hp: 100, weapon: 'rifle', walk: 1.7, run: 4.2, viewRange: 58, fov: 120,
    prefDist: [10, 26], usesCover: true, rushes: false, aimBase: 2.9, headMult: 2.4,
    colors: { uniform: 0x6b5f45, vest: 0x3c3a2e, helmet: 0x4b4a3a, skin: 0xa77b5b, band: 0x8e2b23 },
  },
  shotgunner: {
    name: 'Saldırgan', hp: 120, weapon: 'shotgun', walk: 1.8, run: 4.9, viewRange: 45, fov: 120,
    prefDist: [2, 7], usesCover: false, rushes: true, aimBase: 3.0, headMult: 2.2,
    colors: { uniform: 0x3e4a3a, vest: 0x2a2c26, helmet: 0x2f332c, skin: 0x8f6a4f, band: 0x8e2b23 },
  },
  heavy: {
    name: 'Ağır Makineli', hp: 320, weapon: 'lmg', walk: 1.3, run: 2.6, viewRange: 60, fov: 110,
    prefDist: [12, 30], usesCover: false, rushes: false, aimBase: 3.2, headMult: 1.6,
    colors: { uniform: 0x2d2f2a, vest: 0x1d1e1b, helmet: 0x222420, skin: 0x9c7456, band: 0x8e2b23 },
    scale: 1.12,
  },
  sniper: {
    name: 'Keskin Nişancı', hp: 80, weapon: 'sniper', walk: 1.5, run: 3.8, viewRange: 120, fov: 70,
    prefDist: [30, 120], usesCover: false, rushes: false, aimBase: 0.35, headMult: 2.4, stationary: true,
    colors: { uniform: 0x7a6a4c, vest: 0x5b513d, helmet: 0x6a5d44, skin: 0xa77b5b, band: 0x8e2b23 },
  },
  // Ağır makineli mevzi nişancısı: silahın başında durur (mounted). Silah susarsa ya da hedef uzun süre
  // atış yayının dışında kalırsa iner ve yedek tüfekle siper kullanan bir tüfekçi gibi savaşır (dismount)
  aaGunner: {
    name: 'Uçaksavar Nişancısı', hp: 130, weapon: 'flak', walk: 1.6, run: 4.0, viewRange: 110, fov: 220,
    prefDist: [10, 26], usesCover: false, rushes: false, aimBase: 2.2, headMult: 2.4, mounted: true, fallbackWeapon: 'rifle',
    colors: { uniform: 0x4a4436, vest: 0x2a2820, helmet: 0x33302a, skin: 0x9c7456, band: 0x8e2b23 },
  },
  // Savaş robotu (robot.js): ağır, yavaş, siper kullanmaz, bomba atmaz, yana adım atmaz; tercih ettiği mesafede
  // durup uzun seriler sıkar. Hasar kuralları ROBOT tablosunda (zırh delme, patlayıcı, sensör)
  robot: {
    name: 'Savaş Robotu', hp: 900, weapon: 'robotGun', walk: 1.25, run: 1.9, viewRange: 85, fov: 170,
    prefDist: [14, 38], usesCover: false, rushes: false, aimBase: 3.6, headMult: 1,
    robot: true, noGrenades: true, noStrafe: true, eyeH: 2.55, chestH: 2.15, radius: 0.7, height: 2.9,
    colors: {},
  },
  gunner: {
    name: 'Mevzi Makinelisi', hp: 150, weapon: 'hmg', walk: 1.6, run: 4.0, viewRange: 75, fov: 150,
    prefDist: [10, 26], usesCover: false, rushes: false, aimBase: 2.4, headMult: 2.4, mounted: true, fallbackWeapon: 'rifle',
    colors: { uniform: 0x4a4436, vest: 0x2a2820, helmet: 0x33302a, skin: 0x9c7456, band: 0x8e2b23 },
  },
};

// Ağır makineli mevzi (sehpalı silah + kum torbası halkası). Mevzi yalnızca önündeki yayı tarayabilir:
// yandan ya da arkadan dolanmak, el bombası/roket ya da bastırma ateşi altında yanaşmak karşı hamledir.
export const HMG = {
  arcDeg: 65, // silah merkez yönünden bu kadar sağa/sola döner
  turnRate: 1.1, // silahın dönüş hızı (rad/s): yana kaçan hedefe yetişmesi zaman alır
  pivotH: 1.18, // silah ekseninin yerden yüksekliği
  gunnerBack: 0.95, // nişancı silah ekseninin bu kadar arkasında durur
  gripBack: 0.62, // tutamakların eksenden geriye uzaklığı (nişancının elleri buraya)
  shield: { w: 0.9, h: 0.55, y: 0.98, ahead: 0.42 }, // kalkan plakası (taban yüksekliği y, eksenin önünde)
  suppressPerRound: 0.55, // yakından geçen her mermi bastırma süresine eklenir (s)
  suppressMax: 4.5,
  suppressNear: 2.2, // mermi başa bu kadar yakın geçerse bastırır (m)
  suppressAimDeg: 2.4, // bastırılmışken ek isabet hatası
  duckAt: 1.6, // bastırma bu süreyi aşınca kalkanın arkasına eğilir, ateş keser
  duckTime: 1.4, // eğilme süresi; sonra en az upTime boyunca kalkıp (dağınık) ateş eder: sürekli
  upTime: 2.4, //   bastırma makineliyi susturmaz, yalnızca ateş penceresini daraltır
  sweepDeg: 14, // hedefi göremezken son bilinen noktayı tarama genliği
  sweepTime: 3.5, // hedef kaybolduktan sonra bu süre taramaya devam eder
  // Tarama bitince ateşsiz arama: silah son bilinen yerin çevresinde yavaşça gezinir (genlik °, hız rad/s)
  searchDeg: 18,
  searchRate: 0.6,
  dismountDelay: 7, // görünen hedef bu süre yay dışında ve yakında kalırsa (kuşatılma) nişancı iner
  dismountRange: 35, // uzaktaki hedef yay dışında kalsa bile nişancı yerini bırakmaz
  silenceRadius: 3.4, // patlayıcı bu yarıçapta patlarsa silah susar
  silenceDamage: 90, // susturan patlamanın en az hasarı (el bombası yeter)
  warnRange: 70, // oyuncu bu mesafedeyken ilk seri "AĞIR MAKİNELİ" uyarısı verir
  pitchMin: -0.35, // namlu eğimi sınırları (rad)
  pitchMax: 0.3,
};

// Uçaksavar topu nişancısı (düzenek arayüzü HMG ile ortak; eksik alanlar HMG'den gelmez, hepsi burada)
export const AA_GUN = {
  turnRate: 0.85, // taret dönüş hızı (rad/s): hızlı koşan oyuncuya yetişemez
  pivotH: 1.8, // namlu ekseni yüksekliği
  seatBack: 1.05, // nişancı taretin bu kadar arkasında, platformda durur
  seatY: 0.5,
  pitchMin: -0.2,
  pitchMax: 1.2,
  idlePitch: 0.7, // göğe ateş ederken namlu açısı
  duckAt: 2.4, // bastırılınca eğilir (kalkanı yok: daha geç eğilir, çabuk kalkar)
  duckTime: 1.0,
  upTime: 3.0,
  sweepDeg: 8,
  sweepTime: 2.5,
  searchDeg: 14,
  searchRate: 0.6,
  dismountDelay: Infinity, // taret tam döndüğü için yay dışı yok: nişancı yerini bırakmaz
  dismountRange: 0,
  warnRange: 110,
  restPitch: 0.3, // çatışmada hedef görünmezken namlu açısı
  idleDrop: -0.1, // başında kimse kalmayınca namlunun indiği açı
  skyFireRange: 170, // oyuncu bu kadar yakınsa top göğe ateş eder (uzaktan yerini belli eder)
  baseH: 0.45, // platform çarpıştırıcısı: adım yüksekliğini aşmasın, üstüne çıkılabilsin
  bodyHalf: 0.85, // taret gövdesi çarpıştırıcısı (yarı genişlik, yükseklik)
  bodyH: 1.9,
  barrelX: 0.35, // namlu uçları: guns grubunda (±x, 0, -len)
  barrelLen: 3.4,
  gripX: 0.28, // kumanda kolları: taret uzayında
  gripY: 1.05,
  gripZ: 0.5,
  animPitchMin: -0.15, // nişancının gövde eğimi sınırı (namlu göğe dönükken arkaya yatmasın)
  animPitchMax: 0.2,
};

// Bölüm girişi sinematiği (levelIntro.js, saf plan introPlan.js): hedef bölgesinin genel çekimi → helikopter
// (Sketchfab) oyuncunun arkasından gelir → Alfa Timi iple iner → kamera oyuncunun gözüne döner.
// Süreler saniye, mesafeler metre. Oyun saati ilerler ama görev saati (bonus süresi, telsiz) girişte durur
// Kullanıcının yüklediği Sketchfab araçları (vehicleProps.js): görev açılırken yüklenir. always: giriş sinematiği
// (Seahawk nakliye, Tiger refakat) ve tanklar (T-90AM); maps: haritaya özgü (park etmiş Osprey/Seahawk, açıktaki gemi)
// Kampanya: bütün bölümler baştan açık (kullanıcı isteği "bütün bölümlerin açık olacağı … hepsinde böyle olsun"; PWA,
// mağaza uygulaması ve tek dosyalık sürüm aynı kodu kullanır). false: her bölüm bir öncekini bitirince açılır
export const CAMPAIGN = { allUnlocked: true };

export const VEHICLE_PROPS = {
  always: ['seahawk', 'tiger', 't90'],
  maps: { airbase: ['osprey', 'seahawk'], harbor: ['kiev'], coast: ['kiev'], district: ['tigr', 'kamaz'], railyard: ['kamaz'], fleet: ['kiev', 'hornet', 'boelcke', 'yukikaze', 'z57', 'b25', 'tacsoldier'], flagship: ['kiev', 'hornet', 'boelcke', 'yukikaze', 'z57', 'b25', 'tacsoldier'] },
  far: { maxTris: 6000, error: 0.02 }, // uzak görünüm (deniz bölümünde gemiler): üst sınır üçgen, sadeleştirme hatası (boya oranla)
  warmDepth: 500,
  warmAhead: 14, // ısınma karesinde kopyaların kameranın önündeki uzaklığı (m; gölge haritasının içinde) // ön derleme kopyalarının oyuncunun altındaki derinliği (m)
  escort: [16, 6, 10], // giriş sinematiğinde refakat helikopterinin nakliyeye göre yeri: sağ, yukarı, geri (m)
};

// Deniz muharebesinin havası (naval.js): gemiler, top ateşi, uçaklar, helikopterler, nöbetçiler. Hasar vermez
export const NAVAL = {
  deck: { hornet: 23.75, boelcke: 25.5, yukikaze: 12.5, z57: 9, kiev: 24.75 }, // güverte, model tabanından (make-deck ölçümü)
  deckShadowAbove: 0.4, // üstünde oynanan geminin yalnız güverteden bu kadar yükselen parçaları gölge salar (m)
  farDist: 170, // gemi kameradan bu kadar uzaksa sade kopyası çizilir (m); farHyst kadar yaklaşınca tam model
  farHyst: 20,
  gunEvery: 7, // gemi başına top atışı aralığı (sn, ±%40)
  hitChance: 0.25,
  shipHp: 8,
  parkedPlanes: 6, // dost uçak gemisinin kıçında sıradaki uçaklar
  parkFrom: 0.28, // ilk uçağın yeri: gemi boyunun oranı, burundan kıça (+Z)
  bombs: 4,
  safeDist: 45, // oyuncuya bu mesafeden yakın yere bomba/roket düşmez
  sentrySide: 9,
  heliRadius: 170,
  heliHeight: 55,
  heliSpeed: 32,
  dropHover: 11, // dalga helikopterinin güverte üstündeki asılı kalma yüksekliği
  dropFly: 9, // denizden güverteye uçuş süresi (sn)
  dropGap: 0.7, // askerler arası iniş aralığı
  finale: { startAt: 2.5, camAt: 3.2, duration: 15, blasts: 14, gap: [0.35, 0.8], sinkAfter: 3, sinkTime: 14, sinkDepth: 20, sinkPitch: 0.09, sinkRoll: 0.05 },
  plane: { takeoff: 46, accel: 9, cruise: 70, turnRate: 0.35, attackAlt: 90, bombRange: 160, bombGap: 0.5, shotDown: 0.012, despawn: 1600 },
};

export const INTRO = {
  recon: 5.2, // 1. çekim: hedef bölgesi, yukarıdan yavaş dönen çekim + bölüm kartı
  inbound: 5.6, // 2. çekim: helikopter oyuncunun arkasından alçalarak gelir (takip kamerası)
  rappelMin: 3.6, // 3. çekim en az bu kadar; asker sayısı × stagger + rappelTime + rappelTail
  rappelTail: 0.9,
  stagger: 0.75, // askerler iple sırayla iner
  rappelTime: 2.2,
  rappelCamY: [7, 4.2], // 3. çekimde kameranın yüksekliği (başta → sonda); yerden biraz yukarıda
  handoff: 1.5, // 4. kamera çekimden oyuncunun gözüne süzülür
  hoverY: 11, // helikopterin asılı kaldığı yükseklik (zeminden)
  inboundFrom: 150, // helikopterin geliş mesafesi ve yüksekliği
  inboundY: 34,
  ropeSide: 1.35, // ipler gövdenin iki yanından (helikopter uzayı)
  ropeTop: 2.4,
  leaveAfter: 0.8, // kamera oyuncuya döndükten sonra helikopter biraz bekleyip çekilir
  leaveTime: 7,
  // Helikopterin asılı kalacağı yer: oyuncunun çerçevesinde [ileri, sağ] adayları; ilk temiz olan seçilir
  hoverSpots: [[-10, 0], [-10, 6], [-10, -6], [0, 9], [0, -9], [-16, 0], [8, 0], [-6, 12], [-6, -12], [0, 0]],
  clearRadius: 4.5, // rotor diski için yukarısı açık olmalı (merkez + dört yan nokta)
  reconDist: [48, 38], // genel çekim: hedeften uzaklık (başta → sonda) ve yükseklik
  reconHeight: [26, 20],
  reconOrbit: [-0.35, 0.18], // hedefin çevresinde dönüş (rad)
  fov: 48, // çekimlerin dikey görüş açısı (derece); devirde oyuncunun açısına iner
  skipHold: 0.6, // atlamak için basılı tutma süresi
};

// Helikopterle tahliye (mission.js): geliş, biniş, kalkış sahnesi, sonraki bölüme otomatik geçiş
// Destek helikopteri (özel bölümler, src/support.js): gelir, pistin üstünde asılı kalır, askerler iki yandan
// iple iner, sonra çekip gider. Süreler saniye, yükseklik metre
export const SUPPORT = {
  approach: 9, // geliş süresi
  hoverY: 12, // iple inişte helikopterin yerden yüksekliği
  rappelTime: 2.6, // bir askerin ipten inme süresi
  stagger: 1.1, // iki iniş arası
  leaveAfter: 3, // son asker yere değdikten sonra bekleme
  leaveTime: 8, // çekilme süresi (sonra sahneden kalkar)
  ropeSide: 1.35, // ipin helikopter ekseninden yana uzaklığı
  ropeTop: 2.4, // ipin bağlandığı yükseklik (helikopter uzayı)
};

export const EXTRACT = {
  approach: 20, // helikopterin gelip konma süresi (s)
  boardRadius: 6.5,
  takeoff: 6.5, // kalkış sahnesi süresi; bitince bölüm kartı
  climb: 34, // kalkışta çıkılan yükseklik
  speed: 26, // hızlanınca ileri hız (m/s)
  accelTime: 2.5,
  seat: [0.4, 2.05, 0.7], // kamera: kabinin içi, sağ kapının önü (helikopter uzayı)
  look: [1, -0.5, 0.6], // kameranın bakış yönü: kapıdan dışarı, aşağı ve geriye (geride kalan savaş alanına)
  nextDelay: 6, // bölüm kartında sonraki bölüme geçiş geri sayımı (s)
};

// İçine binilen tahliye helikopteri (heliFlight.js; kullanıcı isteği: pilot ya da kapı nişancısı, tercihe bağlı)
export const HELI = {
  pitchMin: -1.2,
  pitchMax: 0.45,
  clearance: 2.2, // altındaki yüzeyden en az bu kadar yüksek (iniş takımı)
  ceiling: 90,
  exitMargin: 25, // harita sınırının bu kadar dışına çıkınca görev biter
  leaveSec: 9, // yapay zekâ pilotu uzaklaşmaya başladıktan sonra görev biter
  tiltPerMs: 0.012, // ileri hız başına burun eğimi (rad / m/s)
  bankPerMs: 0.02,
  chaseDist: 16, // pilot kamerası: arkadan uzaklık ve yükseklik
  chaseHeight: 4,
  // Yapay zekâ pilotu (nişancı koltuğundayken): kalk, dön, uzaklaş
  auto: { alt: 26, orbitR: 42, orbitSpeed: 13, orbitSec: 28, speed: 16, leaveSpeed: 30, accel: 1.6, turnRate: 0.9 },
  // Yapay zekâ pilotunun kalktığı yere inişi (Eğitim Merkezi kapı makinelisi kursu): hız çarpanı, yataydan alçalma
  // mesafesi (m), iniş sayılması için yatay uzaklık ve tabanın üstündeki pay (m)
  land: { speedMult: 1.6, descent: 50, done: 2.5, height: 0.8 },
  // Oyuncu pilot: hız komutu (m/s), dönüş hızı (rad/s)
  pilot: { speed: 24, boost: 1.6, climb: 9, accel: 1.8, turnRate: 1.6 },
  // Kapı makinelisi (oyuncu): kapı yayı ±arc rad
  gun: { rpm: 1500, damage: 38, errDeg: 0.8, range: 240, arc: 1.45, shake: 0.08 },
  // Pilotken kapıdaki Alfa askeri
  aiGun: { interval: 0.9, burst: 4, damage: 22, errDeg: 1.6, range: 140 },
  // Pilot roketleri (burun)
  rockets: { interval: 0.55, shell: { rocketSpeed: 120, damage: 150, splashRadius: 5.5, splashDamage: 200 } },
};

// Düşman tankı (tank.js). Zırhı mermi delmez; roket 3 isabette, C4 tek başına imha eder
export const TANK = {
  hp: 1000,
  // Model ölçüleri (models.js → buildTank): gövde, taret ve top ekseni
  hullLen: 6.8,
  hullWidth: 3.4,
  turretY: 1.62,
  turretZ: 0.2,
  gunY: 0.42,
  gunZ: -1.1,
  barrelLen: 4.6,
  coaxX: 0.42,
  // Çarpıştırıcılar: gövde kutusu ve taret kutusu (yarı genişlik)
  colliderH: 1.75,
  turretHalf: 1.5,
  turretColH: 2.55,
  // Algı: uyanıkken görüş menzili; uyanmadan önce yalnız bu yakınlıktaki hedefi fark eder
  viewRange: 95,
  wakeRange: 55,
  think: 0.2,
  forgetTime: 6, // hedef gözden kaybolunca son bilinen yere bu kadar nişanlı kalır
  turnRate: 0.45, // taret dönüşü (rad/s): koşan oyuncu yandan dolanabilsin
  idleSweep: 0.5,
  pitchMin: -0.12,
  pitchMax: 0.3,
  // Ana top: hizalanınca aimTime bekler (oyuncuya kaçma payı), sonra ateş; dolum süresi
  fireAlign: 0.05,
  aimTime: 1.4,
  reload: 6.5,
  minGunRange: 7,
  shell: { rocketSpeed: 110, damage: 0, splashRadius: 5.5, splashDamage: 120, errDeg: 0.8, errPerM: 0.012 },
  muzzleFx: 0.35,
  // Eş eksenli makineli
  coaxAlign: 0.2,
  coax: { rpm: 450, damage: 8, burst: [6, 12], burstGap: [0.8, 1.4], range: 80, errDeg: 2.2 },
  // Patlama hasarı: gövde kutusuna uzaklık hitRadius'tan azsa tam; menzil patlama yarıçapının splashReach katı
  hitRadius: 1.2,
  splashReach: 0.6,
  explosiveHeavy: 200, // bu hasarın üstü ağır patlayıcı (roket 230, C4 400); altı hafif (el bombası 170)
  heavyMult: 1.5,
  lightMult: 0.2,
  c4Radius: 1.6, // C4 etkileşimi: gövdenin oyuncuya en yakın noktasından
  c4Y: 1.0,
  shotHintAfter: 6, // bu kadar mermi zırha çarpınca ipucu
  wreckBlast: { radius: 7, damage: 160 },
  score: 750,
  // Ele geçirme: bu can oranının altında mürettebat (crew asker) tankı terk eder; oyuncu binebilir (vehicle.js)
  bailRatio: 0.35,
  crew: 2,
  vsPlayerMult: 2.0, // düşman top mermisinin oyuncunun sürdüğü tanka çarpanı (ağır/hafif ayrımı yerine)
  bulletMult: 0.12, // düşman mermisinin oyuncunun tankına etkisi (mermi başına hasar × bu)
  // Oyuncunun sürüşü: hızlar (m/s), ivme, palet dönüşü (rad/s), taret dönüşü, top eğimi, dolum, ezme hızı,
  // üzerinden geçilen engel yüksekliği (m); kamera: uzaklık, yükseklik, bakış noktasının yerden yüksekliği
  drive: { maxFwd: 7.5, maxBack: 3.2, accel: 3.2, brake: 8, turn: 0.8, turretTurn: 1.6, pitchMin: -0.14, pitchMax: 0.38, reload: 3.0, crush: 2.0, climb: 0.85, camDist: 10, camHeight: 2.2, camPivot: 3.2, exitDist: 2.6 },
  playerShell: { rocketSpeed: 150, damage: 160, splashRadius: 6, splashDamage: 240 },
  playerCoax: { rpm: 600, damage: 24, range: 130, errDeg: 0.9 },
};

// Araçlar (vehicle.js): binme alanı ve süresi (E basılı), araç patlayınca içindekinin aldığı hasar, üçüncü
// şahıs kameranın eğim sınırı, nişan ışınının menzili
export const VEHICLE = { enterRadius: 2.6, enterTime: 0.5, ejectDamage: 55, pitchMin: -0.5, pitchMax: 0.32, aimRange: 400 };

// Savaş robotu (robot.js, tools/prepare-robot.mjs). Hasar: mermi zırh delmesiyle ölçeklenir (bulletBase + (1 − bulletBase)
// × delme), patlayıcı explosiveMult katı, bıçak meleeMult; ön paneldeki kırmızı sensör ("head") zayıf nokta
export const ROBOT = {
  walkSpeed: 1.25, // tam adım animasyonunun hızı (m/s)
  stride: 2.4, // bir tam adım döngüsü (m)
  hipTurn: 60 * Math.PI / 180, // bacaklar bakıştan en çok bu kadar sapar
  legTurn: 3, // bacakların dönüş hızı
  hipSwing: 0.32, // kalça salınımı (rad)
  kneeLift: 0.55, // salınımdaki diz bükümü (rad)
  bob: 0.09, // adımda gövdenin inişi (m)
  recoil: 0.05,
  glow: 2.2, // ışıyan göz ve lambaların parlaklığı
  envIntensity: 1.0,
  brighten: 1.5, // kaynak dokular çok koyu (gece mavisi metal): gündüz haritalarında seçilsin
  bulletBase: 0.35,
  explosiveMult: 2.2,
  meleeMult: 0.15,
  sensorMult: 1.6, // sensöre isabette silahın kafa çarpanının üstüne
  deathBlast: { radius: 5, damage: 70, fx: 1.3 },
  deathDrop: 0.75, // çökerken gövdenin inişi (m)
  wreckSmoke: 40, // enkaz bu kadar tüter (s)
  score: 400,
  stepShake: 14, // bu mesafenin içinde adım kamerayı sarsar (m)
  // Vuruş kutuları: eklem uzayında merkez ve boy (m)
  hitboxes: [
    { joint: 'torso', zone: 'torso', at: [0, 0.55, 0.0], size: [1.15, 1.0, 1.05] },
    { joint: 'torso', zone: 'head', at: [0, 0.42, -0.52], size: [0.36, 0.3, 0.2] },
    { joint: 'pelvis', zone: 'torso', at: [0, -0.05, 0], size: [0.95, 0.5, 0.85] },
    { joint: 'shoulderL', zone: 'limb', at: [-0.15, -0.3, -0.35], size: [0.55, 0.8, 1.1] },
    { joint: 'shoulderR', zone: 'limb', at: [0.15, -0.3, -0.35], size: [0.55, 0.8, 1.1] },
    { joint: 'hipL', zone: 'limb', at: [0, -0.43, -0.16], size: [0.45, 1.0, 0.5] },
    { joint: 'hipR', zone: 'limb', at: [0, -0.43, -0.16], size: [0.45, 1.0, 0.5] },
    { joint: 'kneeL', zone: 'limb', at: [0, -0.32, 0.19], size: [0.4, 0.8, 0.45] },
    { joint: 'kneeR', zone: 'limb', at: [0, -0.32, 0.19], size: [0.4, 0.8, 0.45] },
    { joint: 'ankleL', zone: 'limb', at: [0, -0.12, -0.05], size: [0.6, 0.26, 0.9] },
    { joint: 'ankleR', zone: 'limb', at: [0, -0.12, -0.05], size: [0.6, 0.26, 0.9] },
  ],
};

// Kan (Ayarlar → Kan açıkken): sıçrama ve damla lekeleri, ölen/yere düşen askerin altında yayılan göl
export const BLOOD = {
  decals: 90, // her leke biçiminden en çok bu kadar (halka tampon: eskisi silinir)
  decalsLow: 40,
  pools: 28,
  poolsLow: 12,
  poolSize: 1.5, // ölen askerin kan gölünün çapı (m)
  poolTime: 9, // göl bu sürede yayılır (s): önce hızlı, sonra yavaş
  downedPoolSize: 1.1, // yerde yaralı asker / oyuncu
  downedPoolTime: 14,
  wallChance: 0.75, // isabette arkadaki yüzeye sıçrama olasılığı
  wallReach: 3, // m
  wallSize: [0.45, 0.95],
  groundChance: 0.7, // isabette altındaki zemine damla olasılığı
  groundSize: [0.25, 0.5],
  splatRoughness: 0.45, // lekeler yarı ıslak
  poolRoughness: 0.16, // göl ıslak: güneşi ve gökyüzünü yansıtır
  envIntensity: 0.8,
};

// Sesli telsiz (src/radioVoice.js): tarayıcının Türkçe sesleri (speechSynthesis). Her konuşmacı ayrı ses yuvası
// (birden çok Türkçe ses varsa farklı ses, yoksa farklı perde/hız). Askerlerin perde/hızı data/squad.json → voice
// Sinematik konuşma görüntüsü (commsCam.js): telsizde konuşanın canlı çekimi. fps: kaliteye göre çekimin kare hızı
// (sinema; her karede çizilmez, ardışık iki oyun karesinde de çekilmez), maxPR: çekim hedefinin piksel oranı üst sınırı
// (dokunmatikte touchPR). Çekim MSAA'sız ve uzak düzlemi kısa (far): ana sahnenin ikinci kez çizilmesi ucuz kalsın
// (yazılımsal GPU'da MSAA çekimin maliyetini ikiye katlıyordu). Yüz çekimi baştan metre: dist önden, side yandan, height
// yukarı (kafa kemiğinden), lookUp bakış noktası yüzün ortası (kafa kemiği boyun dibinde); minDist arada duvar varsa en
// yakın mesafe. grade.exposure karanlık haritada yüz seçilsin diye çekime ek pozlama. Süre: minSec + harf başına
// perChar (en çok maxSec), konuşma bitince tail sn kalır; fade giriş/çıkış, cut kesmede parazit süresi (sn).
// studioY: karargâh/pilot/düşman stüdyo köşesinin yüksekliği (haritanın çok altında, ana kamera görmez).
export const COMMS_CAM = {
  fps: { low: 12, medium: 18, high: 24, ultra: 24 }, touchFps: 10, maxPR: 1.5, touchPR: 1, // telefonda sahne ikinci kez seyrek çizilir
  fov: 30, near: 0.05, far: 22,
  dist: 1.0, side: 0.3, height: 0.1, lookUp: 0.07, minDist: 0.45,
  drift: { amp: 0.03, speed: 0.3 },
  minSec: 2.6, perChar: 0.055, maxSec: 8, tail: 0.5, fade: 0.25, cut: 0.14,
  enemyStatic: 0.18,
  studioY: -400,
  grade: { exposure: 1.45, saturation: 0.8, vignette: 1.3, grain: 0.14, aberration: 0.035, shadow: [0.86, 0.98, 1.06], highlight: [1.08, 1.0, 0.9] },
  studio: {
    hq: { type: 'allyElite', model: 'op_suit', backdrop: 'map' },
    pilot: { type: 'ally', model: 'op_swat_olive', backdrop: 'cockpit' },
    enemy: { type: 'rifleman', backdrop: 'enemy' },
  },
  labels: {
    ally: { channel: 'TİM KANALI' },
    hq: { name: 'YUVA', role: 'Karargâh · komuta', color: '#f0c860', channel: 'KOMUTA KANALI' },
    pilot: { name: 'PİLOT', role: 'Tahliye helikopteri', color: '#9fd0ff', channel: 'HAVA KANALI' },
    enemy: { name: 'DÜŞMAN TELSİZİ', role: 'Dinleniyor', color: '#ff7a6a', channel: 'YAKALANAN YAYIN' },
  },
};

export const RADIO_VOICE = {
  maxQueue: 3, // bekleyen en çok satır: fazlası en eskiden atılır (telsiz dakikalarca geriden gelmesin)
  gapSec: 0.18, // iki satır arası
  maxChars: 280,
  watchdog: { base: 4, perChar: 0.09 }, // bitiş olayı gelmezse (bazı tarayıcılar) satır bu süreden sonra bitmiş sayılır
  // Ses kalitesi sırası: adında bunlardan biri geçen ses önce seçilir (Edge "Online (Natural)", Chrome "Google")
  prefer: ['natural', 'neural', 'online', 'premium', 'enhanced', 'google', 'siri'],
  // Askerler dışındaki konuşmacılar: slot = ses yuvası (askerler 0–2)
  speakers: {
    YUVA: { pitch: 0.82, rate: 0.98, slot: 3 },
    KARARGÂH: { pitch: 0.82, rate: 0.98, slot: 3 },
    PİLOT: { pitch: 1.0, rate: 1.12, slot: 4 },
    EĞİTMEN: { pitch: 0.88, rate: 1.0, slot: 3 }, // Eğitim Merkezi'nin eğitmeni (training.js)
    enemy: { pitch: 0.72, rate: 1.15, slot: 5 },
    system: { pitch: 1.0, rate: 1.05, slot: 3 },
  },
  hiss: { gain: 0.022, freq: 1900, q: 0.7 }, // konuşma boyunca telsiz paraziti
  // Trendyol-TTS sesi (voiceClips.js): telsiz bandı, doyma, kazanç; sunucudan canlı seslendirme bekleme sınırı
  band: [300, 3400],
  drive: 2.2,
  clipGain: 0.9,
  ttsTimeoutSec: 4,
  clipCache: 48, // çözülmüş ses tamponu (en son kullanılanlar)
  // Eller serbest konuşma kipi (K / KONUŞ): cevap bitince mikrofon yeniden dinler
  talk: { restartSec: 0.35, maxSilent: 6 }, // maxSilent: art arda bu kadar sessiz dinlemeden sonra kip kapanır
};

// Fizik motoru (Rapier, src/physics.js): yalnız görsel fizik (ragdoll, kovan, düşen silah/kask, patlama parçası).
// Oyuncu hareketi ve çevrim içi simülasyon shared/'daki belirlenimci kodda kalır.
export const PHYSICS = {
  gravity: -13, // m/s² — gerçekten biraz güçlü: ceset ve parçalar "süzülmesin"
  step: 1 / 60, // sabit adım (s)
  solverIterations: 8, // eklem zinciri titremesin (Rapier varsayılanı 4)
  maxSubsteps: 2, // yavaş karede en çok bu kadar adım (fazlası atılır: ceset ve parçalar ağır çekime girer, kare uzamaz)
  warmSteps: 4, // harita kurulurken ısınma zincirinin adımları (ilk ragdoll karesi takılmasın: physics.warmUp)
  warmBodies: 24, // ısınmada bırakılan gövde (iki ragdoll kadar; motorun bellek havuzları önceden büyür)
  ground: { halfSize: 600, depth: 1 }, // y = 0 zemini (çarpışma dünyasındaki düzlemin karşılığı)
  limits: { ragdolls: 6, ragdollsTouch: 3, debris: 20, chunks: 40, chunksTouch: 20 },
  ragdoll: {
    density: 985, // kg/m³ (insan bedeni ~ su): toplam ~75 kg
    friction: 0.9,
    restitution: 0.02,
    linearDamping: 0.25,
    angularDamping: 2.2, // serbest omuzlar savrulmasın
    maxSec: 7, // bundan sonra (ya da uyuyunca) gövdeler kaldırılır, poz donar (maliyet sıfır)
    settleSpeed: 0.08, // m/s: bütün parçalar bundan yavaşsa uyumuş sayılır
    // Mermi itmesi: hız değişimi (m/s) = speed × (hasar / ref), en çok max; vurulan parçaya, biraz yukarı
    bullet: { speed: 2.6, ref: 35, max: 6.5, lift: 0.25 },
    // Parçalar: kemik → gövde. seg: kapsülün uzandığı alt kemik (yoksa ext m uzatma), r: yarıçap (m).
    // joint: ebeveyne bağlantı — 'hinge' (sınırlı menteşe; ölüm pozundan ±rad, ekseni gövdenin sağı ya da iki
    // kemiğin düzlemi), 'ball' (serbest küresel). Kemikler bu sırayla yazılır (ebeveyn önce)
    parts: [
      { id: 'pelvis', bone: 'Hips', seg: 'Spine1', r: 0.13 },
      { id: 'chest', bone: 'Spine1', seg: 'Neck', r: 0.15, parent: 'pelvis', joint: 'hinge', axis: 'left', limits: [-0.35, 0.85] },
      { id: 'head', bone: 'Head', ball: 0.11, ahead: 0.09, parent: 'chest', joint: 'hinge', axis: 'left', limits: [-0.55, 0.75] },
      { id: 'armL', bone: 'LeftArm', seg: 'LeftForeArm', r: 0.052, parent: 'chest', joint: 'ball' },
      { id: 'foreL', bone: 'LeftForeArm', seg: 'LeftHand', ext: 0.08, r: 0.045, parent: 'armL', joint: 'hinge', axis: 'bend', fallback: 'right', flex: 2.4 },
      { id: 'armR', bone: 'RightArm', seg: 'RightForeArm', r: 0.052, parent: 'chest', joint: 'ball' },
      { id: 'foreR', bone: 'RightForeArm', seg: 'RightHand', ext: 0.08, r: 0.045, parent: 'armR', joint: 'hinge', axis: 'bend', fallback: 'right', flex: 2.4 },
      { id: 'thighL', bone: 'LeftUpLeg', seg: 'LeftLeg', r: 0.08, parent: 'pelvis', joint: 'hinge', axis: 'right', limits: [-0.45, 1.35] },
      { id: 'shinL', bone: 'LeftLeg', seg: 'LeftFoot', r: 0.06, foot: 'LeftToeBase', parent: 'thighL', joint: 'hinge', axis: 'bend', fallback: 'left', flex: 2.3 },
      { id: 'thighR', bone: 'RightUpLeg', seg: 'RightLeg', r: 0.08, parent: 'pelvis', joint: 'hinge', axis: 'right', limits: [-0.45, 1.35] },
      { id: 'shinR', bone: 'RightLeg', seg: 'RightFoot', r: 0.06, foot: 'RightToeBase', parent: 'thighR', joint: 'hinge', axis: 'bend', fallback: 'left', flex: 2.3 },
    ],
    zoneParts: { head: 'head', torso: 'chest', limb: ['armL', 'armR', 'thighL', 'thighR'], leg: ['thighL', 'thighR'] },
  },
  debris: { density: 600, friction: 0.7, restitution: 0.25, angularDamping: 0.4, minHalf: 0.012, minSec: 1.5, settleSec: 6 }, // minSec: bu yaştan önce uyusa da gövde kalır (patlama itebilsin)
  shell: { density: 8500, friction: 0.6, restitution: 0.35, radius: 0.0055, halfLength: 0.012, bounceSpeed: 1 },
  // Patlama parçaları (taş/toprak, robotta metal): sayı patlama ölçeğiyle, ömür sonunda küçülüp kaybolur
  chunks: { perBlast: 8, size: [0.03, 0.085], speed: [5, 11], up: [3, 7], life: [5, 8], fade: 0.6, density: 2200, friction: 0.8, restitution: 0.2 },
  // Patlamada gövdelere hız (m/s): merkezde speed, yarıçapın sonunda 0; yukarı payı up
  blast: { speed: 7, up: 0.4, reach: 1.5 },
};

// İskeletli asker (hazır model + prosedürel katmanlar). Değerler Soldier.glb klipleri ölçülerek bulundu:
// yürüyüşte yerdeki ayak 1,65 m/s, koşuda 4,2 m/s geri kayıyor → bir tam adım döngüsü 1,70 / 2,94 m.
export const SOLDIER_ANIM = {
  walkStride: 1.7, // m / döngü
  runStride: 2.94,
  runBlend: [1.9, 3.6], // bu hız aralığında yürüyüşten koşuya geçilir (m/s)
  moveBlend: [0.12, 0.7], // durmaktan yürümeye
  hipTurnMax: 70 * Math.PI / 180, // alt gövde bu kadar dönebilir; kalanını üst gövde tamamlar
  turnStep: 0.35, // yerinde dönerken bacakların attığı adım (m / rad): dönüş hızı adım hızına çevrilir
  turnStepMax: 1.1, // yerinde dönüş adımının üst sınırı (m/s)
  // Dururken ayaklar yerinde kalır; gövde bacaklardan bu kadar dönünce (rad) bacaklar adım atıp hizalanır
  turnStart: 0.75,
  turnEnd: 0.08, // hizalama bu açının altında biter
  turnSpeed: 9, // hizalanma hızı (birkaç hızlı adım)
  backwardEnter: 115 * Math.PI / 180, // hareket bakıştan bu kadar saparsa geri geri yürür
  backwardExit: 75 * Math.PI / 180,
  crouchDrop: 0.42, // çömelirken kalçanın inişi (m; yalnız çömelme klibi yoksa)
  // Blender klipleri (Tools/blender/make_soldier_anims.py): adım boyları kliplerle aynı olmalı
  crouchStride: 1.1, // çömelerek yürüme (m / döngü)
  strafeStride: 0.6, // yana adım-kapat (m / döngü)
  // Yana adım: hareketin bakışla açısı from aralığında yana adım klibine geçilir, to aralığında geri yürümeye döner (rad)
  strafe: { from: [0.75, 1.15], to: [1.85, 2.3] },
  throwClipWeight: 3, // atış klibi omurgada bacak kliplerine baskın (karışım ağırlıkla ortalanır)
  hitClipWeight: 1.2, // vurulma klibi omurgada
  aimSpeed: 7, // nişan duruşuna geçiş hızı
  spinePitchShare: 0.45, // nişan eğiminin gövdeye düşen payı (kalanı kollar ve silah)
  recoilKick: 0.045, // atışta silahın omuza geri tepmesi (m)
  recoilPitch: 2.5, // geri tepmede namlunun kalkması (rad / m)
  aimHeadTilt: 0.14, // nişanda baş dipçiğe eğilir (rad)
  reloadTilt: { pitch: -0.4, roll: 0.55, yaw: 0.2 }, // şarjör değişiminde silahın yatışı (rad)
  runCarry: { yaw: 0.55, pitch: 0.35, side: -0.1 }, // koşarken silah göğse çaprazlanır (rad, m)
  throwTime: 0.8, // el bombası atma hareketi (s)
  throwRelease: 0.42, // bomba bu anda elden çıkar (kol öne savrulurken)
  aimBlade: 0.4, // nişanda gövde sağa döner (rad): sol omuz öne gelir, destek eli kundağa yetişir
  // Kavrama: parmak eklemlerinin bükülmesi (rad). Sağ işaret parmağı tetikte, daha düz
  gripCurl: {
    Right: { Index: [0.45, 0.5, 0.3], Middle: [1.15, 1.3, 0.8], Ring: [1.2, 1.3, 0.8], Pinky: [1.25, 1.2, 0.8] },
    Left: { Index: [0.8, 0.9, 0.5], Middle: [0.9, 1.0, 0.6], Ring: [0.95, 1.0, 0.6], Pinky: [1.0, 1.0, 0.6] },
  },
  // Uzaktaki askerin pozu daha seyrek güncellenir ama hiçbir mesafede donmaz; kök konumu her karede
  // güncellenir (yoksa uzakta asker kayar ya da yerinde durup sonra sıçrar)
  lodNear: 20, // bu mesafeye kadar her kare (m)
  lodFar: 45,
  lodVeryFar: 90,
  lodRates: [1 / 30, 1 / 15, 1 / 8], // yakın-orta / uzak / çok uzak güncelleme aralığı (s)
  offscreenRate: 1 / 10, // görüş alanı dışındaki asker (gölgesi görünebilir: donmasın, seyrek güncellensin)
  talkHead: 0.07, // konuşurken baş sallama/eğme genliği (rad; sinematik telsiz görüntüsü)
  meshLodDist: 28, // bu mesafeden ötede sade model (≈2,3 bin üçgen; tam model ≈11,4 bin)
  meshLodHyst: 3,
  blobFrom: 38, // gölge haritasının menzili dışında askerin altına yumuşak ayak gölgesi (m)
  // Sade modeli olmayan çeşidin (Alfa Timi'nin iki askeri, ≈16 bin üçgen) gölge geometrisi açılışta sadeleştirilir
  // (yalnız gölge geçişinde; gölge haritasında ayrıntı seçilmez): üçgen oranı ve göreli hata
  shadowLod: { ratio: 0.25, error: 0.05, tries: 600 }, // tries: sadeleştirici yüklenmezse bu kadar karede bırakılır
  blobOpacity: 0.42,
  envIntensity: 0.45, // ortam yansıması: gölgede ve uzakta asker simsiyah bir siluete dönmesin
  // Elde gerçek silah modeli (Alfa Timi): bileğin kabzaya göre yeri, sol bileğin kundak noktasına göre kayması,
  // şarjör yuvası yüksekliği ve dipçik ucunun omuza gömülme payı (m, silah uzayında)
  heldGun: { grip: [0.025, -0.035, 0.1], fore: [-0.03, -0.045, 0.02], magY: -0.07, stockPad: 0.01 },
  // Silah gövdeye ve bacaklara girmesin (kullanıcı: "silahlar askerin içinde duruyor, eli içine giriyor"): her
  // modelin gövde önü ve bacak kalınlığı bağlanma pozunda ölçülür (soldier.js → measureBody: gövde kemiklerine
  // bağlı köşeler, yan × yükseklik hücrelerinde ön yüzün yüzdeliği), her karede silahın örnek noktaları (dipçik,
  // kabza, şarjör, kundak, namlu) gövdenin önüne itilir. Ölçüler omuz genişliğine oranla saklanır (ölçek bağımsız)
  bodyFit: {
    lateralBins: 8, // yan hücre (sol omuz dışı → sağ omuz dışı, ±1,4 yarım omuz)
    heightBins: 6, // kalça → boyun
    frontPct: 0.92, // ön yüz: hücredeki köşelerin bu yüzdeliği (tek tük çıkıntı köşesi silahı itmesin)
    legPct: 0.9, // uyluk ve baldır yarıçapı
    // Omuz cebi: sağ omuz ekleminin yanında (yan ±pocketSide, yükseklik ±pocketHeight omuz genişliği) gövde yüzeyinin
    // eklemden öndeliği; nişanda dipçik buraya, hazır duruşta bu kadarın pocketReady oranına dayanır
    pocketSide: 0.18,
    pocketHeight: 0.22,
    pocketPct: 0.85,
    pocketReady: 0.6,
    gunPad: 0.025, // m: silahın yarı kalınlığı (gövde yüzeyiyle arası)
    maxPush: 0.35, // m: tek karede en çok bu kadar öne
    vertexBudget: 60000, // ölçümde en çok bu kadar köşe (fazlası atlanarak)
  },
  // Silah duruşları (omuz eklemine göre, gövde uzayında): stok konumu ve silah açıları
  stances: {
    aim: { stock: [-0.09, -0.03, 0.0], pitch: 0, yaw: 0.02, roll: 0 },
    ready: { stock: [-0.07, -0.13, -0.02], pitch: -0.62, yaw: 0.42, roll: 0.25 },
    relaxed: { stock: [-0.06, -0.19, -0.04], pitch: -0.95, yaw: 0.62, roll: 0.35 },
  },
};

// Düşman türlerine göre görünüm: dokuyu renkle çarparak birlik farkı, ağır makineli daha iri
export const SOLDIER_LOOKS = {
  rifleman: { tint: 0xffffff, visor: 0x1a1d20 },
  shotgunner: { tint: 0xa9b38c, visor: 0x14181a },
  heavy: { tint: 0x6d7073, visor: 0x3a0d08 },
  sniper: { tint: 0xe2d2ae, visor: 0x1a2a2a },
  dummy: { tint: 0xff9a4d, visor: 0x222222 },
  // Dost manga: belirgin mavi. Doku ten rengi olduğundan çarpan 1'in üstüne çıkar (mavi kanal güçlendirilir),
  // hafif mavi ışıma gölgede de rengi korur
  ally: { tint: [0.5, 0.85, 1.95], visor: 0x0c2a55, glow: 0x0a1c3c },
  // Komando kademesi: koyu lacivert, parlak vizör (seçkin birlik)
  allyElite: { tint: [0.34, 0.5, 1.45], visor: 0x2a6adf, glow: 0x081436 },
  gunner: { tint: 0x9a927e, visor: 0x2a1208 },
  aaGunner: { tint: 0x9a927e, visor: 0x2a1208 },
};

// Dost asker (oyuncunun mangası). Kalıcı ölmez: yaralanınca bir süre yerde kalıp toparlanır,
// böylece seviye dengesi "dostlar öldü, seviye imkânsızlaştı" durumuna düşmez.
// Can, yaralı kalma süresi, tepki, isabet, hasar ve seri arası kademeye göre değişir: ALLY_TIERS
export const ALLY = {
  // Ad, rol ve rol silahı data/squad.json'da (Alfa Timi); burada ortak davranış değerleri
  regenDelay: 6, // hasar almadan bu kadar süre geçince can dolmaya başlar (s)
  regenRate: 18, // can / s
  reviveHp: 0.55, // toparlanınca canın oranı
  damageTaken: 0.6, // düşman mermisinin dosta etkisi (oyuncuya göre)
  walk: 2.2,
  run: 4.6,
  // Hedef bu kadar yakın ve arada engel yoksa yol ağı yerine doğrudan yürü: yol ağı duvar dibindeki hücreleri
  // kapalı sayar, duvara yaslanmış oyuncuya (tedavi, canlandırma) ancak son birkaç metre düz gidilerek ulaşılır
  directDist: 4,
  settle: [0.9, 1.6], // hedefe varış / yeniden yürümeye başlama mesafesi (m)
  faceHold: 2.0, // hedef gözden kaybolunca o yöne bakmayı sürdürme süresi (s)
  faceMoveDist: 3.0, // bundan kısa yer değiştirmede gövde hareket yönüne dönmez, yan/geri adımla gider (m)
  viewRange: 60,
  thinkInterval: 0.15,
  loseTargetTime: 2.5,
  zones: { head: 2.2, torso: 1, limb: 0.75 },
  rpm: 560,
  burst: [3, 5],
  magSize: 30,
  reload: 2.5,
  range: 120,
  noise: 55, // silah sesi duyulma yarıçapı (m)
  fireFollow: 4, // oyuncu ateş ettikten sonra bu süre manga da serbestçe ateş eder (s)
  // Oyuncuya göre düzen yerleri: [sağa (m), geriye (m)]
  slots: [[-2.4, 2.4], [2.6, 2.8], [-0.4, 4.6]],
  teleportDist: 45, // oyuncudan bu kadar geride kalan dost, görünmeden yanına alınır
  stuckCheck: 0.8, // takılma denetimi aralığı (s)
  stuckMove: 0.3, // bu sürede bundan az ilerleyen dost takılmış sayılır (m)
  fireLaneDeg: 12, // oyuncunun nişan hattındaki dost kenara çekilir
  fireLaneMargin: 0.8, // hattın dışına kaydırılan hedefin koni kenarından payı (m)
  coverSwitchGain: 3, // yeni siper ancak bu kadar daha iyi puanlıysa değiştirilir (sürekli siper değiştirmesin)
  coverHold: 4, // hedef kaybolduktan sonra siperde bekleme süresi (s)
  coverHoldDist: 9, // oyuncu ilerleyip düzen yeri siperden bu kadar uzaklaşınca siper bırakılır (m)
  stealth: 0.6, // düşmanın dostu fark etme hızı çarpanı: manga oyuncunun arkasında, dikkat çekmemeye çalışır
  colors: { uniform: 0x3d5a8a, vest: 0x243650, helmet: 0x2f4b78, skin: 0xa77b5b, band: 0x4aa3ff },
  // Kademe taktiklerinin ayarları (hangi taktiğin açık olduğu ALLY_TIERS'ta)
  // Siperde saklanma / ateş için çıkma süreleri (daha kısası askeri durmadan eğilip kalkıyor gösteriyordu)
  peek: { hide: [1.3, 2.2], show: [2.0, 3.4] },
  callout: { cooldown: 9, markTime: 4 }, // düşman bildirme: telsiz + HUD işareti süresi
  suppress: { range: 90, burst: [6, 10], gap: [0.35, 0.6], aimDeg: 3.5 }, // mevziye bastırma ateşi
  revive: { range: 28, time: 2.4 }, // yerdeki dosta koşup ayıltma
  // el bombası: clusterRadius içinde en az "cluster" düşman, bir mevzi ya da hiddenRange içinde siperde saklanan hedef
  grenade: { cooldown: 16, range: [9, 28], safe: 8, cluster: 2, clusterRadius: 6, hiddenRange: 20 },
  bound: { step: [7, 11], cover: 1.4 }, // sıçramalı ilerleme: ileri atılma mesafesi, örtme süresi
  flank: { dist: 11, time: 18 }, // mevzinin yanına dolanma: yan mesafe, en uzun süre
};

// Dost ateşi: oyuncunun mermisi, bıçağı ve patlayıcısı Alfa askerini yaralar (kullanıcı isteği). Mermi
// silahın kendi hasarı × bölge çarpanıyla gelir; Tim Zırhı varsa silahın zırh delmesiyle hesaplanır.
// Patlayıcı oyuncunun kendi bombasının ona verdiği oranla (grenades.js: 0,7) işler.
export const FRIENDLY_FIRE = {
  bulletMult: 1, // oyuncu mermisi / bıçağı → dost
  explosiveMult: 0.7, // oyuncunun el bombası, roketi, C4'ü, vurduğu varil → dost
  complainSec: 3, // vurulan asker "bana ateş etme" satırını en sık bu aralıkla söyler (otomatik ateşte her mermide değil)
};

// Manga kademeleri: seviye ilerledikçe dostlar profesyonelleşir (LEVELS → allyTier).
// reaction: hedefi görünce ilk atışa kadar (s), aimDeg: temel isabet hatası (derece), downTime: yaralı
// kalma süresi (s); tactics açık taktiklerdir (ally.js)
export const ALLY_TIERS = {
  1: { rank: 'Er', short: 'Er', aimDeg: 2.2, reaction: 0.45, damage: 17, hp: 140, downTime: 12, burstGap: [0.45, 0.9], tactics: [] },
  2: { rank: 'Onbaşı', short: 'Onb.', aimDeg: 1.8, reaction: 0.36, damage: 19, hp: 155, downTime: 10, burstGap: [0.4, 0.8], tactics: ['peek', 'callout'] },
  3: { rank: 'Çavuş', short: 'Çvş.', aimDeg: 1.45, reaction: 0.3, damage: 20, hp: 170, downTime: 9, burstGap: [0.35, 0.7], tactics: ['peek', 'callout', 'suppress', 'revive'] },
  4: { rank: 'Uzman Çavuş', short: 'Uzm.', aimDeg: 1.15, reaction: 0.24, damage: 22, hp: 185, downTime: 7.5, burstGap: [0.3, 0.6], tactics: ['peek', 'callout', 'suppress', 'revive', 'grenade', 'bound'] },
  5: { rank: 'Komando', short: 'Kom.', aimDeg: 0.9, reaction: 0.18, damage: 24, hp: 200, downTime: 6, burstGap: [0.25, 0.5], tactics: ['peek', 'callout', 'suppress', 'revive', 'grenade', 'bound', 'flank'], elite: true },
};
export const TACTIC_LABELS = {
  peek: 'siperden eğilip ateş', callout: 'düşman bildirme', suppress: 'bastırma ateşi', revive: 'yaralıyı ayıltma',
  grenade: 'el bombası', bound: 'sıçramalı ilerleme', flank: 'mevziyi kanattan vurma',
};

// Harita ortamları. Işık SAYISI sabit (hemi + güneş/ay); yalnızca renk ve şiddet değişir, shader yeniden
// derlenmez. sky: gökyüzü gölgelendiricisi (glow: güneş halesi, disc: güneş/ay diski, band: ufuk bandı,
// stars: gece yıldızları), fog: [yakın, uzak] (renk ufuktan), view: silah görünümü sahnesinin ışıkları,
// reflect: silah metalleri için yansıma gökyüzü, perception: gece/kar görüşü (düşman algısı çarpanı).
// hemi [gök, yer, şiddet]: güneş almayan yüzün tek ışığı. three.js bunu π'ye böler, ACES de koyu tonları ezer:
// eski değerlerle (≈1) gölgedeki asfalt/bina/kaya simsiyahtı (Liman'da bir yönde ekranın %91'i, gece haritalarında
// %98'i). Şiddet ve yer rengi buna göre ölçülerek yükseltildi; gece haritaları yine karanlık ama okunur
export const MAPS = {
  kizilkum: {
    name: 'Kızılkum Vadisi', desc: 'Çöl vadisi, şafak',
    env: {
      grade: { saturation: 1.08, tint: [1.02, 1.0, 0.97] }, // şafakta sıcak çöl
      sky: { zenith: 0x3d6a9a, horizon: 0xd8a987, ground: 0xb89878, glow: [1.0, 0.62, 0.32], disc: [1.0, 0.85, 0.6], band: [0.35, 0.16, 0.06], stars: 0 },
      fog: [70, 460], sunDir: [0.82, 0.3, -0.22], sun: [0xffcf9c, 2.9], hemi: [0xb4c8e0, 0x978a79, 2.4], exposure: 1.05,
      reflect: [0x4a78a8, 0xe0b595, 0x9a7a58], view: [0xd6e0ec, 0x7a6650, 1.5, 0xffd9b0, 2.2],
      dust: 0xcbb08a, ambient: { wind: 420, gain: 0.16, distant: 1 }, perception: 1, weather: null,
      grass: { density: 5, color: 0xb6a46a, height: 0.8 }, // kuru çöl otu
    },
  },
  harbor: {
    name: 'Liman', desc: 'Konteyner limanı, gün batımı',
    env: {
      grade: { saturation: 1.08, tint: [1.03, 0.99, 0.96] }, // gün batımı
      sky: { zenith: 0x34457a, horizon: 0xf0925a, ground: 0x5a4a4c, glow: [1.0, 0.45, 0.18], disc: [1.0, 0.7, 0.4], band: [0.5, 0.18, 0.05], stars: 0 },
      fog: [60, 420], sunDir: [-0.93, 0.13, 0.34], sun: [0xff9a5c, 2.7], hemi: [0x9aa2cc, 0x8a7070, 4.2], exposure: 1.0,
      reflect: [0x3e5088, 0xf0a070, 0x5a4a4c], view: [0xb8bde0, 0x6a4a3a, 1.35, 0xffb080, 2.1],
      dust: 0xa89078, ambient: { wind: 300, gain: 0.2, distant: 0.7, sea: true }, perception: 1, weather: null,
    },
  },
  ruins: {
    name: 'Yıkık Şehir', desc: 'Savaşta yıkılmış şehir, kapalı hava',
    env: {
      grade: { saturation: 0.94, contrast: 1.07, tint: [0.98, 1.0, 1.02] }, // kapalı hava, soluk ve soğuk
      sky: { zenith: 0x5d6975, horizon: 0xa9aeb0, ground: 0x6a6a68, glow: [0.25, 0.25, 0.25], disc: [0.3, 0.3, 0.3], band: [0.04, 0.04, 0.05], stars: 0 },
      fog: [35, 290], sunDir: [0.35, 0.7, 0.45], sun: [0xe6ebf0, 1.55], hemi: [0xc2cad4, 0x7b7a7a, 3.0], exposure: 1.02,
      reflect: [0x6a7682, 0xa9aeb0, 0x5a5a58], view: [0xc8d0d8, 0x5c5854, 1.6, 0xe6ebf0, 1.4],
      dust: 0x8f8a82, ambient: { wind: 360, gain: 0.18, distant: 1.4 }, perception: 0.95, weather: 'ash',
    },
  },
  pass: {
    name: 'Karlı Dağ Geçidi', desc: 'Karlı sıradağlar, kar yağışı',
    env: {
      grade: { contrast: 1.04, tint: [0.98, 1.0, 1.03] }, // kar: soğuk
      sky: { zenith: 0x4f78a6, horizon: 0xd2dde8, ground: 0xe4ebf0, glow: [0.6, 0.55, 0.45], disc: [1.0, 0.95, 0.85], band: [0.08, 0.08, 0.1], stars: 0 },
      fog: [45, 360], sunDir: [0.5, 0.42, 0.62], sun: [0xfff0dc, 2.3], hemi: [0xcfe0f2, 0x9daab8, 2.4], exposure: 0.92,
      reflect: [0x5a82b0, 0xd8e2ec, 0xe8eef2], view: [0xdbe6f2, 0x8894a0, 1.5, 0xfff0dc, 2.0],
      dust: 0xe8eef2, ambient: { wind: 620, gain: 0.26, distant: 0.6 }, perception: 0.9, weather: 'snow',
    },
  },
  refinery: {
    name: 'Gece Rafinerisi', desc: 'Petrol rafinerisi, gece',
    env: {
      grade: { saturation: 1.0, tint: [0.97, 0.99, 1.04], vignette: 0.28 }, // gece: mavi, köşeler koyu
      sky: { zenith: 0x040814, horizon: 0x1c2640, ground: 0x07070a, glow: [0.18, 0.22, 0.35], disc: [0.85, 0.9, 1.0], band: [0.12, 0.06, 0.02], stars: 1 },
      fog: [28, 250], sunDir: [-0.42, 0.55, -0.62], sun: [0xa8bcff, 0.85], hemi: [0x6a7ec0, 0x4a4858, 4.5], exposure: 1.5,
      reflect: [0x0a1224, 0x2a3450, 0x0a0a0c], view: [0x6a7aa8, 0x2a2018, 0.9, 0xb0c0ff, 0.6],
      dust: 0x6a6a70, ambient: { wind: 260, gain: 0.12, distant: 0.8, hum: true }, perception: 0.85, weather: null,
    },
  },
  forest: {
    name: 'Kara Orman', desc: 'Sık çam ormanı, sisli sabah',
    env: {
      grade: { saturation: 1.04, tint: [0.98, 1.02, 0.98] }, // orman: hafif yeşil
      sky: { zenith: 0x58789a, horizon: 0xb9c6bf, ground: 0x4a5640, glow: [0.85, 0.7, 0.45], disc: [1.0, 0.92, 0.72], band: [0.12, 0.1, 0.05], stars: 0 },
      fog: [24, 240], sunDir: [-0.55, 0.38, 0.62], sun: [0xffe2b4, 2.5], hemi: [0xc4d6dc, 0x77876e, 3.0], exposure: 1.12,
      reflect: [0x56708a, 0xb9c6bf, 0x4a5640], view: [0xc6d4d8, 0x4a5a3a, 1.45, 0xffe2b4, 1.8],
      dust: 0x7a7a5a, ambient: { wind: 380, gain: 0.15, distant: 0.6 }, perception: 0.82, weather: null,
      grass: { density: 26, color: 0x7e9a56, height: 1.1 },
    },
  },
  factory: {
    name: 'Çelik Fabrika', desc: 'Robot fabrikası, gece',
    env: {
      sky: { zenith: 0x05070f, horizon: 0x2a1e30, ground: 0x08080a, glow: [0.3, 0.12, 0.18], disc: [0.9, 0.85, 1.0], band: [0.16, 0.05, 0.05], stars: 1 },
      fog: [26, 240], sunDir: [0.4, 0.55, -0.7], sun: [0xb8c4ff, 0.9], hemi: [0x7a7ec0, 0x4a4250, 4.5], exposure: 1.55,
      reflect: [0x0c1020, 0x3a2a40, 0x0a0a0c], view: [0x7a7aa8, 0x2a1a18, 0.95, 0xc0c8ff, 0.65],
      dust: 0x5a5a62, ambient: { wind: 220, gain: 0.1, distant: 0.9, hum: true }, perception: 0.85, weather: null,
    },
  },
  coast: {
    name: 'Kıyı', desc: 'Kumsal ve burun, şafak',
    env: {
      sky: { zenith: 0x3e6a9c, horizon: 0xf2c19a, ground: 0xc8b090, glow: [1.0, 0.6, 0.35], disc: [1.0, 0.86, 0.62], band: [0.36, 0.16, 0.08], stars: 0 },
      fog: [70, 460], sunDir: [0.2, 0.22, 0.95], sun: [0xffcfa0, 2.8], hemi: [0xb8cce4, 0x988e82, 3.2], exposure: 1.05,
      reflect: [0x4a78a8, 0xf2c19a, 0x9a8466], view: [0xd2deec, 0x8a7458, 1.5, 0xffd2a8, 2.1],
      dust: 0xd2bc94, ambient: { wind: 360, gain: 0.18, distant: 1.1, sea: true }, perception: 1, weather: null,
      grass: { density: 4, color: 0xc0b07a, height: 1.0 }, // kumul otu
    },
  },
  core: {
    name: 'Son Kale', desc: 'Kızıl kanyon, alacakaranlık, kül yağışı',
    env: {
      sky: { zenith: 0x2a1218, horizon: 0xc0583a, ground: 0x4a2418, glow: [1.0, 0.32, 0.14], disc: [1.0, 0.55, 0.3], band: [0.5, 0.12, 0.04], stars: 0 },
      fog: [30, 270], sunDir: [-0.5, 0.34, 0.8], sun: [0xff7a48, 2.5], hemi: [0xb47a8a, 0x804840, 3.0], exposure: 1.12,
      reflect: [0x4a2028, 0xc0583a, 0x4a2418], view: [0xc89090, 0x5a2a1a, 1.35, 0xff9a6a, 1.9],
      dust: 0x9a5a40, ambient: { wind: 480, gain: 0.2, distant: 1.3 }, perception: 0.92, weather: 'ash',
      grass: { density: 2.5, color: 0x9a6a48, height: 0.7 },
    },
  },
};

// Yeni haritalar (kullanıcı isteği "daha fazla birsürü bölüm ekle")
MAPS.airbase = {
  name: 'Kartal Hava Üssü', desc: 'Hava üssü, puslu öğle',
  env: {
    grade: { saturation: 1.02, tint: [1.02, 1.0, 0.98] }, // öğle pusu: hafif sıcak, düz
    sky: { zenith: 0x5a84b0, horizon: 0xd6d0c0, ground: 0xa89a80, glow: [0.9, 0.82, 0.6], disc: [1.0, 0.96, 0.85], band: [0.1, 0.08, 0.04], stars: 0 },
    fog: [80, 480], sunDir: [0.35, 0.85, 0.3], sun: [0xfff2dc, 3.0], hemi: [0xc8d6e6, 0x9a8c74, 2.8], exposure: 1.02,
    reflect: [0x5a84b0, 0xd6d0c0, 0x9a8c74], view: [0xdce4ee, 0x7a6a54, 1.6, 0xfff2dc, 2.3],
    dust: 0xc8b896, ambient: { wind: 400, gain: 0.16, distant: 1.1 }, perception: 1, weather: null,
    grass: { density: 4, color: 0xb0a26c, height: 0.7 }, // bozkır otu
  },
};
MAPS.dam = {
  name: 'Gölbaşı Barajı', desc: 'Baraj ve santral, yağmurlu',
  env: {
    grade: { saturation: 0.92, contrast: 1.06, tint: [0.97, 1.0, 1.03] }, // yağmur: soğuk, soluk
    sky: { zenith: 0x4e5a66, horizon: 0x8e989e, ground: 0x4a5048, glow: [0.2, 0.22, 0.24], disc: [0.3, 0.3, 0.32], band: [0.03, 0.03, 0.04], stars: 0 },
    fog: [30, 250], sunDir: [-0.3, 0.75, 0.5], sun: [0xd8e0ea, 1.4], hemi: [0xb4c0cc, 0x6a7066, 3.2], exposure: 1.04,
    reflect: [0x5a6670, 0x8e989e, 0x4a5048], view: [0xbcc6d0, 0x52564e, 1.55, 0xd8e0ea, 1.3],
    dust: 0x7a7c74, ambient: { wind: 320, gain: 0.2, distant: 1.0 }, perception: 0.86, weather: 'rain',
    grass: { density: 14, color: 0x6a7e4a, height: 0.9 },
  },
};
MAPS.railyard = {
  name: 'Demiryolu Kavşağı', desc: 'Makas sahası, gece',
  env: {
    grade: { saturation: 0.98, tint: [0.97, 0.99, 1.05], vignette: 0.3 }, // gece: mavi, köşeler koyu
    sky: { zenith: 0x05080f, horizon: 0x1e2232, ground: 0x07070a, glow: [0.22, 0.18, 0.2], disc: [0.9, 0.92, 1.0], band: [0.1, 0.05, 0.03], stars: 1 },
    fog: [26, 240], sunDir: [0.5, 0.55, -0.55], sun: [0xaec0ff, 0.85], hemi: [0x6a7ec0, 0x4a4858, 4.5], exposure: 1.5,
    reflect: [0x0a1224, 0x2a3048, 0x0a0a0c], view: [0x6a7aa8, 0x2a2018, 0.9, 0xb0c0ff, 0.6],
    dust: 0x5a5a62, ambient: { wind: 240, gain: 0.12, distant: 0.9 }, perception: 0.84, weather: null,
  },
};
// Aynı haritada başka ortam (seviyenin env alanı; harita kurucusu level.map): gece, fırtına, yangın. Işık sayısı
// aynı, yalnız renk/şiddet; çevrim içi arena değiller
const NIGHT = {
  sky: { zenith: 0x05080f, horizon: 0x1c2638, ground: 0x07070a, glow: [0.16, 0.2, 0.32], disc: [0.85, 0.9, 1.0], band: [0.1, 0.05, 0.02], stars: 1 },
  sun: [0xaec0ff, 0.8], hemi: [0x6a7cb8, 0x4a4652, 4.5], exposure: 1.48,
  reflect: [0x0a1224, 0x283248, 0x0a0a0c], view: [0x6a78a0, 0x2a2420, 0.9, 0xb0c0ff, 0.6],
};
MAPS.kizilkumNight = {
  name: MAPS.kizilkum.name, desc: 'Çöl vadisi, gece',
  env: { ...MAPS.kizilkum.env, ...NIGHT, grade: { saturation: 0.98, tint: [0.97, 0.99, 1.05], vignette: 0.28 }, fog: [32, 260], sunDir: [-0.45, 0.55, -0.6], perception: 0.84, grass: { ...MAPS.kizilkum.env.grass, color: 0x6a6650 } },
};
MAPS.harborStorm = {
  name: MAPS.harbor.name, desc: 'Fırtınalı gece',
  env: {
    ...MAPS.harbor.env, ...NIGHT,
    grade: { saturation: 0.86, contrast: 1.05, tint: [0.96, 0.99, 1.05], vignette: 0.3 },
    sky: { zenith: 0x0c1018, horizon: 0x2a3442, ground: 0x0a0a0c, glow: [0.1, 0.12, 0.16], disc: [0.5, 0.55, 0.6], band: [0.02, 0.02, 0.03], stars: 0 },
    fog: [22, 200], sunDir: [-0.3, 0.6, 0.6], sun: [0xa8b8d0, 0.7], hemi: [0x6a7a94, 0x3e4048, 4.6],
    ambient: { ...MAPS.harbor.env.ambient, wind: 700, gain: 0.3 }, perception: 0.8, weather: 'rain',
  },
};
MAPS.passNight = {
  name: MAPS.pass.name, desc: 'Karlı geçit, gece',
  env: { ...MAPS.pass.env, ...NIGHT, grade: { saturation: 0.95, tint: [0.96, 0.99, 1.06], vignette: 0.28 }, fog: [24, 210], sunDir: [0.4, 0.6, 0.5], hemi: [0x7a8ccc, 0x5a6072, 4.6], perception: 0.8 },
};
MAPS.forestFire = {
  name: MAPS.forest.name, desc: 'Yanan orman, alacakaranlık',
  env: {
    ...MAPS.forest.env,
    grade: { saturation: 1.06, tint: [1.05, 0.98, 0.94], vignette: 0.22 },
    sky: { zenith: 0x2a161a, horizon: 0xc0603a, ground: 0x3a2418, glow: [1.0, 0.38, 0.16], disc: [1.0, 0.58, 0.32], band: [0.5, 0.14, 0.04], stars: 0 },
    fog: [22, 220], sunDir: [-0.6, 0.3, 0.7], sun: [0xff8a50, 2.3], hemi: [0xb48a7a, 0x6a5040, 3.0], exposure: 1.12,
    reflect: [0x4a2028, 0xc0603a, 0x3a2418], view: [0xc89080, 0x5a2a1a, 1.3, 0xff9a6a, 1.8],
    dust: 0x8a5a40, perception: 0.8, weather: 'ash', grass: { ...MAPS.forest.env.grass, color: 0x7a7a46 },
  },
};
MAPS.coastNight = {
  name: MAPS.coast.name, desc: 'Kumsal ve burun, gece',
  env: { ...MAPS.coast.env, ...NIGHT, grade: { saturation: 0.97, tint: [0.97, 0.99, 1.05], vignette: 0.28 }, fog: [30, 260], sunDir: [0.3, 0.5, 0.8], perception: 0.84, grass: { ...MAPS.coast.env.grass, color: 0x5e5e48 } },
};
MAPS.municipality = { name: 'Belediye Merkezi', desc: 'İç mekân baskını ve korunan komuta bilgisayarı', env: { ...MAPS.ruins.env, weather: null, fog: [45, 270], exposure: 1.13 } };

// Sanayi Mahallesi (20. bölümden sonra): şehir kenarında dar sokaklar, kartel deposu; gece yağmurlu ve alacakaranlık
MAPS.district = {
  name: 'Sanayi Mahallesi', desc: 'Şehir mahallesi ve kartel deposu, yağmurlu gece',
  env: {
    ...NIGHT,
    grade: { saturation: 0.9, contrast: 1.06, tint: [0.96, 0.99, 1.06], vignette: 0.3 },
    sky: { zenith: 0x0a0e16, horizon: 0x2c3344, ground: 0x0a0a0c, glow: [0.18, 0.16, 0.2], disc: [0.5, 0.55, 0.6], band: [0.06, 0.04, 0.03], stars: 0 },
    fog: [24, 210], sunDir: [-0.35, 0.6, 0.55], sun: [0xa8b8d0, 0.75], hemi: [0x6e7c98, 0x40424c, 4.6],
    dust: 0x5a5a62, ambient: { wind: 420, gain: 0.22, distant: 1.2 }, perception: 0.82, weather: 'rain',
    grass: { density: 6, color: 0x4a5a3a, height: 0.6 },
  },
};
// Mavi Vatan (maps/fleet.js): açık deniz, savaş dumanlı öğleden sonra; sis uzak (filo görünsün), çimen yok
MAPS.fleet = {
  name: 'Mavi Vatan', desc: 'Açık deniz, düşman uçak gemisi ve filo muharebesi',
  env: {
    sky: { zenith: 0x3a5f8a, horizon: 0xd8c8b0, ground: 0x4a5a68, glow: [1.0, 0.72, 0.46], disc: [1.0, 0.9, 0.7], band: [0.3, 0.16, 0.08], stars: 0 },
    fog: [160, 1500], sunDir: [-0.45, 0.42, -0.78], sun: [0xffe0b8, 2.9], hemi: [0xb4c8e0, 0x7a8490, 3.4], exposure: 1.05,
    reflect: [0x3a5a80, 0xd8c8b0, 0x4a5a68], view: [0xcad6e2, 0x6a7480, 1.4, 0xffdcb0, 1.9],
    grade: { saturation: 0.96, contrast: 1.08, tint: [1.0, 1.0, 1.03], vignette: 0.22 },
    dust: 0x9a9ea4, ambient: { wind: 520, gain: 0.22, distant: 1.6, sea: true }, perception: 1, weather: null,
  },
};

MAPS.flagship = { ...MAPS.fleet, name: 'Mavi Vatan · Amiral Gemisi', desc: 'Kendi uçak gemimiz, düşman topu ve hava indirmesi' };

MAPS.districtDusk = {
  name: MAPS.district.name, desc: 'Şehir mahallesi, alacakaranlık',
  env: {
    ...MAPS.district.env,
    grade: { saturation: 1.02, contrast: 1.06, tint: [1.04, 0.99, 0.95], vignette: 0.24 },
    sky: { zenith: 0x1e2440, horizon: 0xd0784a, ground: 0x2a2220, glow: [0.9, 0.42, 0.2], disc: [1.0, 0.6, 0.34], band: [0.4, 0.14, 0.05], stars: 0 },
    fog: [30, 260], sunDir: [-0.7, 0.22, -0.65], sun: [0xffa070, 2.0], hemi: [0xa8909a, 0x5a4a44, 3.4], exposure: 1.12,
    reflect: [0x3a2830, 0xd0784a, 0x2a2220], view: [0xc89a88, 0x4a3024, 1.3, 0xffaa80, 1.6],
    perception: 0.9, weather: null,
  },
};
// 21–30. bölümlerin ortamları: eski haritalarda yeni saat ve hava (ışık sayısı aynı, yalnız renk/şiddet)
MAPS.ruinsNight = {
  name: MAPS.ruins.name, desc: 'Yıkık şehir, gece',
  env: { ...MAPS.ruins.env, ...NIGHT, grade: { saturation: 0.95, tint: [0.97, 0.99, 1.05], vignette: 0.28 }, fog: [26, 230], sunDir: [0.35, 0.55, 0.45], perception: 0.82, weather: null },
};
MAPS.airbaseNight = {
  name: MAPS.airbase.name, desc: 'Hava üssü, gece',
  env: { ...MAPS.airbase.env, ...NIGHT, grade: { saturation: 0.97, tint: [0.97, 0.99, 1.05], vignette: 0.28 }, fog: [30, 260], sunDir: [0.4, 0.55, -0.5], perception: 0.84 },
};
MAPS.damNight = {
  name: MAPS.dam.name, desc: 'Baraj ve santral, yağmurlu gece',
  env: { ...MAPS.dam.env, ...NIGHT, grade: { saturation: 0.88, contrast: 1.05, tint: [0.96, 0.99, 1.05], vignette: 0.3 }, fog: [22, 200], sunDir: [-0.3, 0.6, 0.5], hemi: [0x6a7a94, 0x3e4048, 4.6], perception: 0.8, weather: 'rain' },
};
MAPS.refineryDawn = {
  name: MAPS.refinery.name, desc: 'Rafineri, şafak',
  env: {
    ...MAPS.refinery.env,
    grade: { saturation: 1.0, contrast: 1.05, tint: [1.03, 0.99, 0.96], vignette: 0.22 },
    sky: { zenith: 0x2a3654, horizon: 0xe09a6a, ground: 0x3a3028, glow: [0.8, 0.45, 0.25], disc: [1.0, 0.7, 0.45], band: [0.3, 0.12, 0.05], stars: 0 },
    fog: [30, 250], sunDir: [0.75, 0.2, -0.6], sun: [0xffb888, 2.0], hemi: [0xa8a0a8, 0x5a5048, 3.4], exposure: 1.1,
    reflect: [0x3a3440, 0xe09a6a, 0x3a3028], view: [0xd0a890, 0x4a3828, 1.3, 0xffc090, 1.6], weather: null,
  },
};
MAPS.factoryNight = {
  name: MAPS.factory.name, desc: 'Çelik fabrika, gece',
  env: { ...MAPS.factory.env, ...NIGHT, grade: { saturation: 0.96, tint: [0.97, 0.99, 1.05], vignette: 0.3 }, fog: [24, 220], sunDir: [0.4, 0.55, 0.5], perception: 0.82 },
};
MAPS.railyardDawn = {
  name: MAPS.railyard.name, desc: 'Makas sahası, sisli şafak',
  env: {
    ...MAPS.railyard.env,
    grade: { saturation: 0.92, contrast: 1.04, tint: [1.0, 1.0, 1.02], vignette: 0.2 },
    sky: { zenith: 0x5a6a80, horizon: 0xc8b8a8, ground: 0x4a4844, glow: [0.6, 0.45, 0.35], disc: [0.9, 0.75, 0.6], band: [0.15, 0.08, 0.05], stars: 0 },
    fog: [16, 170], sunDir: [0.7, 0.25, -0.6], sun: [0xffd0a8, 1.5], hemi: [0xb8bcc4, 0x6a6660, 3.2], exposure: 1.05,
    reflect: [0x5a6070, 0xc8b8a8, 0x4a4844], view: [0xc0c0c0, 0x5a5650, 1.5, 0xffd8b0, 1.3], perception: 0.78,
  },
};
MAPS.kizilkumStorm = {
  name: MAPS.kizilkum.name, desc: 'Çöl vadisi, kum fırtınası',
  env: {
    ...MAPS.kizilkum.env,
    grade: { saturation: 0.9, contrast: 1.03, tint: [1.06, 0.99, 0.9], vignette: 0.24 },
    sky: { zenith: 0x9a7a58, horizon: 0xc89a68, ground: 0x7a5a3a, glow: [0.7, 0.5, 0.3], disc: [0.9, 0.7, 0.5], band: [0.2, 0.12, 0.06], stars: 0 },
    fog: [14, 150], sun: [0xffd0a0, 1.6], hemi: [0xd8b890, 0x8a6a4a, 3.2], exposure: 1.04,
    reflect: [0x9a7a58, 0xc89a68, 0x7a5a3a], view: [0xd0b088, 0x6a4a30, 1.5, 0xffd0a0, 1.4],
    dust: 0xb08a60, ambient: { ...MAPS.kizilkum.env.ambient, wind: 900, gain: 0.34 }, perception: 0.72, weather: 'ash',
  },
};
MAPS.coreNight = {
  name: MAPS.core.name, desc: 'Son Kale, gece',
  env: { ...MAPS.core.env, ...NIGHT, grade: { saturation: 1.0, tint: [0.98, 0.98, 1.06], vignette: 0.3 }, fog: [26, 230], sunDir: [0.3, 0.55, 0.5], perception: 0.82 },
};
// Eğitim Merkezi (atış poligonu, maps/training.js): açık öğle, uzak sis (keskin nişancı hedefleri 285 m'de seçilsin)
MAPS.training = {
  name: 'Eğitim Merkezi', desc: 'Atış poligonu ve eğitim kursları, açık öğle',
  env: {
    grade: { saturation: 1.05, tint: [1.01, 1.0, 0.98] },
    sky: { zenith: 0x4f80b4, horizon: 0xcfd6d4, ground: 0xa49478, glow: [0.95, 0.85, 0.62], disc: [1.0, 0.96, 0.86], band: [0.08, 0.06, 0.03], stars: 0 },
    fog: [150, 720], sunDir: [0.42, 0.78, -0.36], sun: [0xfff0d8, 3.0], hemi: [0xc4d4e6, 0x958a72, 2.8], exposure: 1.03,
    reflect: [0x4f80b4, 0xcfd6d4, 0x958a72], view: [0xd8e2ec, 0x76684e, 1.6, 0xfff0d8, 2.3],
    dust: 0xc4ad88, ambient: { wind: 400, gain: 0.14, distant: 0.5 }, perception: 1, weather: null,
    grass: { density: 7, color: 0xa4a066, height: 0.7 },
  },
};
// Seviyeler (kolaydan zora). İlk iki seviye Kızılkum'un bölümleri; sonrakiler başka haritalarda, her biri
// tek bir operasyon. tuning: seçilen zorluğun (Acemi/Asker/Gazi) üstüne uygulanan çarpanlar.
//   reaction ↑ = düşman geç tepki verir, aim ↑ = daha çok ıskalar, damage = mermi hasarı,
//   perception/awareness = görme mesafesi ve fark etme hızı, attackers = aynı anda ateş eden sayısına ek
// enemies: hangi gruplar doğar; exclude: bu türler doğmaz; hardTypes: işaretli tüfekçiler keskin nişancı olur;
//   hmg: haritanın mevzi listesinden kaç ağır makineli mevzi kurulur. allyTier: manganın kademesi (ALLY_TIERS)
export const LEVELS = [
  {
    id: 1, map: 'kizilkum', name: 'Kontrol Noktası', tag: 'Kolay',
    brief: 'Kuzeydeki kontrol noktasını mangayla birlikte temizle. Yavaş tepki veren, az isabet ettiren muhafızlar.',
    start: 0, objectives: ['outpost', 'extract'], allies: 3, allyTier: 1,
    radioIntro: 'Kızılkum Vadisi\'ne hoş geldiniz. Komutan, Alfa Timi arkanda: Demir, Kaya ve Yıldız.',
    outro: 'Herkes içeride. Güzel iş Alfa Timi, sizi köyün kuzeyine bırakıyoruz.',
    enemies: { groups: ['outpost'], exclude: ['shotgunner'], hmg: 0 },
    tuning: { reaction: 1.45, aim: 1.55, damage: 0.6, perception: 0.85, awareness: 0.75, attackers: -1, grenades: false },
  },
  {
    id: 2, map: 'kizilkum', name: 'Uçaksavarlar', tag: 'Kolay-orta',
    brief: 'Köydeki iki uçaksavar topunu C4 ile imha et. Pompalılar hücum eder, çatıda nöbetçi var.',
    start: 1, objectives: ['aa', 'extract'], allies: 3, allyTier: 2,
    radioIntro: 'Kontrol noktası bizde. Sıradaki iş köyde.',
    outro: 'Gökyüzü bizim! Alfa Timi, sizi doğruca limana götürüyoruz.',
    enemies: { groups: ['village'], exclude: ['heavy'], hmg: 0 },
    tuning: { reaction: 1.2, aim: 1.25, damage: 0.8, perception: 0.95, awareness: 0.9, attackers: 0, grenades: false },
  },
  {
    id: 3, map: 'harbor', name: 'Liman', tag: 'Orta',
    brief: 'Gün batarken limana sız: giriş kapısını temizle, rıhtımdaki iki uçaksavarı patlat, helikopter gelene kadar pisti tut. İki makineli yuvası var.',
    start: 0, objectives: ['outpost', 'aa', 'lz', 'defend', 'board'], allies: 3, allyTier: 3,
    radioIntro: 'Liman sektöründesiniz. Kapıdaki makineli yuvası yolu tutuyor; mangan bastırırken yanından dolan.',
    outro: 'Tahliye tamam. Liman bizim.',
    enemies: { groups: ['outpost', 'village'], exclude: [], hmg: 2 },
    defendTime: 75,
    tuning: { reaction: 1.05, aim: 1.08, damage: 0.92, perception: 1.0, awareness: 1.0, attackers: 0, grenades: true },
  },
  {
    id: 4, map: 'ruins', name: 'Yıkık Şehir', tag: 'Orta-zor',
    brief: 'Moloz kaplı meydanı temizle, eski belediye binasından istihbaratı al, takviyeyi yarıp stadyumdaki piste ulaş. Üç makineli yuvası.',
    start: 0, objectives: ['outpost', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 3,
    radioIntro: 'Şehir merkezine giriyorsunuz. Yıkıntılar siper dolu ama pencerelerde makineli var.',
    outro: 'Tahliye tamam. İstihbarat komutanlığa ulaştı.',
    enemies: { groups: ['outpost', 'hq'], exclude: [], reinforcements: true, hmg: 3, tanks: 1 },
    defendTime: 90,
    tuning: { reaction: 0.95, aim: 0.98, damage: 1.0, perception: 1.03, awareness: 1.08, attackers: 0, grenades: true },
  },
  {
    id: 5, map: 'pass', name: 'Karlı Geçit', tag: 'Zor',
    brief: 'Kar fırtınasında dağ geçidini aç: karakolu al, iki uçaksavarı patlat, sığınaktaki haritaları çal ve tahliyeyi bekle. Dört makineli yuvası.',
    start: 0, objectives: ['outpost', 'aa', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 4,
    radioIntro: 'Geçitte görüş kısa, kar sesleri yutuyor. Sığınakların mazgallarında ağır makineliler var.',
    outro: 'Tahliye tamam. Geçit açıldı.',
    enemies: { groups: ['outpost', 'village', 'hq'], exclude: [], reinforcements: true, hmg: 4, tanks: 2 },
    defendTime: 100,
    tuning: { reaction: 0.88, aim: 0.9, damage: 1.08, perception: 1.06, awareness: 1.15, attackers: 1, grenades: true },
  },
  {
    id: 6, map: 'refinery', name: 'Demir Şafak', tag: 'Çok zor',
    brief: 'Gece rafinerisine baskın: kapıyı düşür, üç yakıt pompasını patlat, kontrol odasından kodları al, şafak sökene dek pisti tut. Beş makineli yuvası.',
    start: 0, objectives: ['outpost', 'aa', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Demir Şafak başladı. Karanlık seni gizler ama onları da. Komando mangan hazır.',
    outro: 'Tahliye tamam. Demir Şafak operasyonu başarıyla tamamlandı.',
    enemies: { groups: ['outpost', 'village', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 5, tanks: 2 },
    defendTime: 115,
    tuning: { reaction: 0.82, aim: 0.85, damage: 1.15, perception: 1.0, awareness: 1.2, attackers: 1, grenades: true },
  },
  {
    id: 7, map: 'forest', name: 'Kara Orman', tag: 'Zor · robot',
    brief: 'Sisli çam ormanında kereste kampını temizle, tepedeki radar istasyonundan verileri indir ve istasyonu koruyan savaş robotunu yok et. Bazuka ve C4 robota karşı en iyi silah.',
    start: 0, objectives: ['outpost', 'intel', 'robots', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Kuzey ormanından garip sinyaller geliyor. Önce kampı al, sonra istasyona çık.',
    outro: 'Tahliye tamam. Robotun verileri karargâha gidiyor. Bu daha başlangıç.',
    enemies: { groups: ['outpost', 'hq', 'robots'], exclude: [], hmg: 3 },
    tuning: { reaction: 0.84, aim: 0.88, damage: 1.1, perception: 0.95, awareness: 1.15, attackers: 1, grenades: true },
  },
  {
    id: 8, map: 'factory', name: 'Çelik Fabrika', tag: 'Zor · tank',
    brief: 'Gece robot fabrikasına baskın: boş dost tanka bin, kapıyı topla düşür, avludaki robotları ve düşman tankını yok et, montaj salonundaki üç jeneratörü C4 ile patlat.',
    start: 0, objectives: ['capture', 'robots', 'aa', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Robotların üretildiği fabrikayı bulduk. Tank hazır, Komutan: bu gece onu sen süreceksin.',
    outro: 'Tahliye tamam. Fabrika karanlıkta, üretim durdu.',
    enemies: { groups: ['outpost', 'robots', 'village'], exclude: [], hmg: 3, tanks: 1 },
    tuning: { reaction: 0.82, aim: 0.86, damage: 1.12, perception: 0.95, awareness: 1.15, attackers: 1, grenades: true },
  },
  {
    id: 9, map: 'coast', name: 'Kıyı Çıkarması', tag: 'Çok zor',
    brief: 'Şafakta sahile çıkarma: kum tepesindeki sığınakları al, sahil yolundaki tankları ele geçir ya da patlat, köydeki iki kıyı topunu sustur ve burundaki pisti helikopter gelene dek tut.',
    start: 0, objectives: ['outpost', 'aa', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Rampa inmek üzere! Kumsal açık; sığınaklardaki makineliler sizi bekliyor. Arkanda dost bir tank çıkıyor.',
    outro: 'Tahliye tamam. Sahil başı bizim, filo karaya çıkıyor.',
    enemies: { groups: ['outpost', 'village'], exclude: [], reinforcements: true, hmg: 4, tanks: 2 },
    defendTime: 95,
    tuning: { reaction: 0.8, aim: 0.84, damage: 1.15, perception: 1.0, awareness: 1.2, attackers: 1, grenades: true },
  },
  {
    id: 10, map: 'core', name: 'Son Kale', tag: 'Komuta üssü',
    brief: 'Kızıl kanyondaki robot komuta üssü: kapıyı düşür, robot sürüsünü yok et, üç enerji çekirdeğini patlat, kapatma kodlarını al ve robot dalgalarına karşı pisti tut.',
    start: 0, objectives: ['outpost', 'robots', 'aa', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Son Kale. Ne olursa olsun bu gece bitiyor. Alfa Timi, yanındayız.',
    outro: 'Kapatma kodları çalıştı. Robot ordusu sustu. Ama düşman üslerini bırakmadı, Komutan: savaş sürüyor.',
    enemies: { groups: ['outpost', 'robots', 'village', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 5 },
    defendTime: 110,
    tuning: { reaction: 0.78, aim: 0.82, damage: 1.18, perception: 1.0, awareness: 1.22, attackers: 1, grenades: true },
  },
  {
    id: 11, map: 'municipality', name: 'Belediye Baskını', tag: '5. görev sonrası', special: true, afterMission: 5,
    brief: 'Alfa Timi ile belediye meydanını temizle. Askerler ve robotlarla dolu üç katlı binaya sız. Ara kat ve son kattaki güvenlik rölelerini çöz; en üst kattaki komuta bilgisayarını karşı saldırı altında ele geçir. Ağın kontrolü bu terminalde.',
    start: 0, objectives: ['outpost', 'robots', 'intel'], allies: 3, allyTier: 5,
    radioIntro: 'Geçitte ele geçirdiğimiz bilgiler belediye binasındaki korunan bilgisayarı gösteriyor. Hedef en üst kattaki komuta bilgisayarı. Alfa Timi, binayı kat kat temizleyip ağın kontrolünü alın.',
    outro: 'Belediye ağı kontrolümüzde. Alfa Timi hedefi ele geçirdi. Operasyon başarıyla tamamlandı.',
    enemies: { groups: ['outpost', 'robots'], exclude: [], hmg: 0, reinforcements: true },
    tuning: { reaction: .9, aim: 1, damage: 1.05, perception: .92, awareness: 1.15, attackers: 0, grenades: true },
  },
];

// Yeni bölümler (kullanıcı isteği "daha fazla birsürü bölüm ekle"): üç yeni harita (hava üssü, baraj, demiryolu) ve
// eski haritalarda yeni hedef sıraları, gece/fırtına/yangın ortamları (env). Son Kale'den sonra açılır
LEVELS.push(
  {
    id: 12, map: 'airbase', name: 'Kartal Hava Üssü', tag: 'Çok zor · tank',
    brief: 'Ele geçirilen hava üssünü geri al: kapıyı düşür, pist kenarındaki iki uçaksavarı patlat, kontrol kulesinden uçuş kayıtlarını al ve kuzeydeki pisti helikopter gelene dek tut. Apronda bir tank, dört makineli yuvası.',
    start: 0, objectives: ['outpost', 'aa', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Kartal Hava Üssü düşmanın elinde. Jetleri yerde, uçaksavarları pistte. Alfa Timi, üssü geri alıyoruz.',
    outro: 'Tahliye tamam. Üs bizim, jetlerimiz yarın sabah kalkıyor.',
    enemies: { groups: ['outpost', 'village', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 4, tanks: 1 },
    defendTime: 100,
    tuning: { reaction: 0.8, aim: 0.84, damage: 1.15, perception: 1.0, awareness: 1.2, attackers: 1, grenades: true },
  },
  {
    id: 13, map: 'dam', name: 'Gölbaşı Barajı', tag: 'Zor · yağmur',
    brief: 'Sağanak yağmurda barajın santraline sız: vadi yolundaki kontrol noktasını al, kontrol binasından kapatma şemasını çal, santraldeki üç jeneratörü C4 ile patlat ve helikoptere bin. Nehri iki köprüden geçebilirsin.',
    start: 0, objectives: ['outpost', 'intel', 'aa', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Gölbaşı Barajı robot fabrikalarına elektrik veriyor. Santrali karartırsak üretim durur. Yağmur sesleri yutuyor, iyi kullan.',
    outro: 'Tahliye tamam. Santral karardı, fabrikaların ışıkları söndü.',
    enemies: { groups: ['outpost', 'hq', 'village'], exclude: [], reinforcements: true, hmg: 3 },
    tuning: { reaction: 0.84, aim: 0.88, damage: 1.1, perception: 0.95, awareness: 1.15, attackers: 1, grenades: true },
  },
  {
    id: 14, map: 'railyard', name: 'Demiryolu Kavşağı', tag: 'Çok zor · gece',
    brief: 'Gece düşmanın ikmal hattındaki makas sahasına baskın: saha kapısını temizle, katarların arasındaki iki uçaksavarı patlat, yük sahasındaki pisti helikopter gelene dek tut. Vagonların arası dar, köşeler tehlikeli.',
    start: 0, objectives: ['outpost', 'aa', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Demiryolu kavşağı cephenin damarı. Katarlar mühimmat taşıyor. Alfa Timi, karanlık bizden yana.',
    outro: 'Tahliye tamam. Kavşak kapandı, ikmal hattı kesildi.',
    enemies: { groups: ['outpost', 'village'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 3, tanks: 1 },
    defendTime: 95,
    tuning: { reaction: 0.8, aim: 0.84, damage: 1.15, perception: 1.0, awareness: 1.2, attackers: 1, grenades: true },
  },
  {
    id: 15, map: 'kizilkum', env: 'kizilkumNight', name: 'Vadi Karargâhı', tag: 'Zor · gece',
    brief: 'Kızılkum Vadisi\'ne gece dönüş: köyün içinden sessizce geç, komuta merkezinden yeni planları al ve kuzeydeki iniş bölgesini dalgalara karşı tut. Kulede keskin nişancı, iki makineli yuvası.',
    start: 1, objectives: ['intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Düşman vadiyi geri aldı ve komuta merkezine yeni planlar getirdi. Gece seni gizler. Köyden geç, merkeze gir.',
    outro: 'Tahliye tamam. Planlar elimizde, vadi bir kez daha bizim.',
    enemies: { groups: ['village', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: [1] }, // karakol yuvası arkada kalır
    defendTime: 95,
    tuning: { reaction: 0.82, aim: 0.86, damage: 1.12, perception: 0.95, awareness: 1.18, attackers: 1, grenades: true },
  },
  {
    id: 16, map: 'harbor', env: 'harborStorm', name: 'Fırtınalı Liman', tag: 'Çok zor · fırtına',
    brief: 'Fırtınalı gecede limana dönüş: kapıyı al, rıhtımdaki iki uçaksavarı patlat ve kuzeydeki pistte helikoptere bin. Yağmur görüşü kısaltır; konteyner sahası dar.',
    start: 0, objectives: ['outpost', 'aa', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Liman yeniden düştü ve fırtına geliyor. Rüzgâr sesini yutar, ama görüş de kısa. İki makineli yuvası var.',
    outro: 'Tahliye tamam. Fırtınaya rağmen liman bizim.',
    enemies: { groups: ['outpost', 'village'], exclude: [], hardTypes: true, hmg: 2 },
    tuning: { reaction: 0.82, aim: 0.86, damage: 1.12, perception: 1.0, awareness: 1.2, attackers: 1, grenades: true },
  },
  {
    id: 17, map: 'pass', env: 'passNight', name: 'Gece Geçidi', tag: 'Çok zor · gece',
    brief: 'Karlı geçitte gece baskını: karakolu al, sığınaktaki yeni haritaları çal ve tahliyeyi tankların gözü önünde tut. Görüş çok kısa, sığınakların mazgallarında makineli.',
    start: 0, objectives: ['outpost', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Geçit yine kapandı. Bu gece kar ve karanlık birlikte. Sığınaktaki haritalar olmadan ilerleyemeyiz.',
    outro: 'Tahliye tamam. Geçit yeniden açık, haritalar komutanlıkta.',
    enemies: { groups: ['outpost', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: [0, 2, 3], tanks: 1 }, // karakol + sığınak mazgalları
    defendTime: 100,
    tuning: { reaction: 0.8, aim: 0.84, damage: 1.15, perception: 0.95, awareness: 1.2, attackers: 1, grenades: true },
  },
  {
    id: 18, map: 'forest', env: 'forestFire', name: 'Yanan Orman', tag: 'Zor · robot',
    brief: 'Kara Orman alev alev: kereste kampını temizle, dumanın içinde istasyonu koruyan savaş robotlarını yok et ve açıklıkta helikoptere bin. Kül görüşü kapatır; bazuka ve C4 robota karşı en iyi silah.',
    start: 0, objectives: ['outpost', 'robots', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Robotlar ormanı ateşe verdi, istasyonu geri almak istiyorlar. Önce kamp, sonra robotlar.',
    outro: 'Tahliye tamam. Robotlar küllerin altında kaldı.',
    enemies: { groups: ['outpost', 'robots'], exclude: [], hardTypes: true, hmg: 2 },
    tuning: { reaction: 0.82, aim: 0.86, damage: 1.12, perception: 0.92, awareness: 1.18, attackers: 1, grenades: true },
  },
  {
    id: 19, map: 'coast', env: 'coastNight', name: 'Gece Çıkarması', tag: 'Son görev · gece',
    brief: 'Ay ışığında ikinci çıkarma: sığınakları al, kıyı toplarını sustur, tankları ele geçir ya da patlat ve burundaki pisti son dalgaya dek tut. Bu gece her şey bitiyor.',
    start: 0, objectives: ['outpost', 'aa', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Son çıkarma, Komutan. Düşman kıyıya bütün gücünü yığdı. Rampa iniyor; Alfa Timi, sonuna kadar yanındayız.',
    outro: 'Tahliye tamam. Kıyı bizim, savaş bitti. Demir Şafak, görev tamamlandı.',
    enemies: { groups: ['outpost', 'village'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 4, tanks: 2 },
    defendTime: 100,
    tuning: { reaction: 0.76, aim: 0.8, damage: 1.2, perception: 1.0, awareness: 1.25, attackers: 1, grenades: true },
  },
  // ===== 20–30: ikinci harekât (kullanıcı isteği "daha fazla harita ekle … her 5 bölümde bir özel bölüm"). =====
  // operation: özel operasyon. support: hedef başlarken gelen destek helikopteri (on: hedef kimliği, at: 'lz' |
  // 'player' | [x, z], count: inen asker); assault: savunma dalgalarındaki her birimin kaç katı gelir (support.js,
  // mission.spawnWave)
  {
    id: 20, map: 'district', name: 'Kartel Deposu', tag: 'Özel operasyon · gece',
    brief: 'Yağmurlu gecede Sanayi Mahallesi: caddeyi kesen kontrol noktasını al, düşmanın şehirdeki deposuna dal ve istihbaratı çal. Depoya girerken Bora Timi helikopterden iner; parktaki pisti büyük taarruza karşı birlikte tutun.',
    start: 0, objectives: ['outpost', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Düşman şehre sızdı ve Sanayi Mahallesi\'ndeki depoyu üs yaptı. Bu gece ikinci harekât başlıyor, Alfa Timi.',
    outro: 'Tahliye tamam. Depo boşaltıldı, istihbarat bizde. İkinci harekât başladı.',
    enemies: { groups: ['outpost', 'village', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: [0, 2, 3], tanks: 1 },
    defendTime: 100,
    operation: { support: [{ on: 'intel', at: [4, 14], count: 4 }, { on: 'defend', at: 'lz', count: 2, radio: 'Kartal-1 geri döndü, iki makineli daha iniyor!' }], assault: 2 },
    tuning: { reaction: 0.76, aim: 0.8, damage: 1.2, perception: 0.95, awareness: 1.25, attackers: 1, grenades: true },
  },
  {
    id: 21, map: 'ruins', env: 'ruinsNight', name: 'Karanlık Cadde', tag: 'Çok zor · gece',
    brief: 'Yıkık Şehir\'e gece dönüş: meydandaki makineliyi sustur, belediye binasındaki yeni istihbaratı al ve stadyumdaki pisti tut. Pencerelerde nişancılar, sokaklarda tank.',
    start: 0, objectives: ['outpost', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Depodaki bilgiler bizi yeniden Yıkık Şehir\'e götürdü. Karanlıkta pencereleri kolla.',
    outro: 'Tahliye tamam. Şehir merkezi bir kez daha bizim.',
    enemies: { groups: ['outpost', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 3, tanks: 1 },
    defendTime: 100,
    tuning: { reaction: 0.75, aim: 0.79, damage: 1.2, perception: 0.95, awareness: 1.25, attackers: 1, grenades: true },
  },
  {
    id: 22, map: 'airbase', env: 'airbaseNight', name: 'Gece Pisti', tag: 'Çok zor · gece',
    brief: 'Kartal Hava Üssü düştü: karargâhı al, pistteki uçaksavarları patlat, kuleden uçuş kayıtlarını indir ve helikopter gelene dek pisti tut.',
    start: 0, objectives: ['outpost', 'aa', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Düşman hava üssüne yeniden yerleşti. Uçaklar kalkmadan pisti kapat.',
    outro: 'Tahliye tamam. Üs sustu, pist bizim.',
    enemies: { groups: ['outpost', 'village', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 4, tanks: 1 },
    defendTime: 105,
    tuning: { reaction: 0.74, aim: 0.78, damage: 1.22, perception: 0.95, awareness: 1.26, attackers: 1, grenades: true },
  },
  {
    id: 23, map: 'dam', env: 'damNight', name: 'Fırtınalı Baraj', tag: 'Çok zor · fırtına',
    brief: 'Fırtınada Gölbaşı Barajı: karakolu temizle, santraldeki planları al, jeneratörleri patlat ve vadiden tahliye ol. Yağmur görüşü kısaltır.',
    start: 0, objectives: ['outpost', 'intel', 'aa', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Düşman barajın kapaklarını açmaya hazırlanıyor. Vadi sular altında kalmadan durdur.',
    outro: 'Tahliye tamam. Baraj güvende, vadi kurtuldu.',
    enemies: { groups: ['outpost', 'hq', 'village'], exclude: [], hardTypes: true, reinforcements: true, hmg: 3 },
    tuning: { reaction: 0.74, aim: 0.78, damage: 1.22, perception: 0.9, awareness: 1.26, attackers: 1, grenades: true },
  },
  {
    id: 24, map: 'refinery', env: 'refineryDawn', name: 'Şafak Baskını', tag: 'Çok zor · şafak',
    brief: 'Rafineriye şafakta ikinci baskın: kapıyı düşür, yakıt pompalarını patlat, kontrol odasındaki kayıtları al ve pisti son dalgaya dek tut.',
    start: 0, objectives: ['outpost', 'aa', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Rafineri yeniden çalışıyor ve düşmanın tanklarına yakıt veriyor. Şafak sökmeden kapat.',
    outro: 'Tahliye tamam. Rafineri yanıyor, düşmanın yakıtı kesildi.',
    enemies: { groups: ['outpost', 'village', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 5, tanks: 2 },
    defendTime: 115,
    tuning: { reaction: 0.73, aim: 0.77, damage: 1.24, perception: 1.0, awareness: 1.27, attackers: 1, grenades: true },
  },
  {
    id: 25, map: 'district', env: 'districtDusk', name: 'Büyük Taarruz', tag: 'Özel operasyon · alacakaranlık',
    brief: 'Sanayi Mahallesi\'ne büyük taarruz: kontrol noktasını al, mahalledeki iki uçaksavarı patlat. Bora Timi iki dalgada helikopterden iner; düşman bütün gücüyle parka yüklenirken pisti birlikte tutun.',
    start: 0, objectives: ['outpost', 'aa', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Bütün birlikler bu mahalleye yöneldi. Bugün tek başına değilsin, Komutan: Bora Timi yolda.',
    outro: 'Tahliye tamam. Mahalle temizlendi, taarruz püskürtüldü.',
    enemies: { groups: ['outpost', 'village'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: [0, 1, 3], tanks: 1 },
    defendTime: 110,
    operation: { support: [{ on: 'aa', at: [0, 30], count: 4 }, { on: 'defend', at: 'lz', count: 4, radio: 'Kartal-1 ikinci kez geliyor, dört asker daha!' }], assault: 3 },
    tuning: { reaction: 0.73, aim: 0.77, damage: 1.24, perception: 1.0, awareness: 1.28, attackers: 1, grenades: true },
  },
  {
    id: 26, map: 'factory', env: 'factoryNight', name: 'Çelik Gece', tag: 'Zor · gece · robot',
    brief: 'Gece Çelik Fabrika: boş tanka bin, fabrikayı koruyan savaş robotlarını yok et, jeneratörleri patlat ve tahliye noktasına ulaş.',
    start: 0, objectives: ['capture', 'robots', 'aa', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Robotlar fabrikayı yeniden çalıştırdı. Tank yine orada, Komutan. Kullan.',
    outro: 'Tahliye tamam. Fabrika karanlığa gömüldü.',
    enemies: { groups: ['outpost', 'robots', 'village'], exclude: [], hardTypes: true, hmg: 3, tanks: 1 },
    tuning: { reaction: 0.74, aim: 0.78, damage: 1.22, perception: 0.92, awareness: 1.26, attackers: 1, grenades: true },
  },
  {
    id: 27, map: 'railyard', env: 'railyardDawn', name: 'Sisli Kavşak', tag: 'Çok zor · sis',
    brief: 'Sisli şafakta Demiryolu Kavşağı: saha kapısını al, katarların arasındaki uçaksavarları patlat ve yük sahasını tut. Sis görüşü çok kısaltır.',
    start: 0, objectives: ['outpost', 'aa', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'İkmal hattı yeniden açıldı. Sis seni gizler, ama düşmanı da.',
    outro: 'Tahliye tamam. Kavşak ikinci kez kapandı.',
    enemies: { groups: ['outpost', 'village'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 3, tanks: 1 },
    defendTime: 105,
    tuning: { reaction: 0.72, aim: 0.76, damage: 1.25, perception: 0.9, awareness: 1.28, attackers: 1, grenades: true },
  },
  {
    id: 28, map: 'kizilkum', env: 'kizilkumStorm', name: 'Kum Fırtınası', tag: 'Çok zor · fırtına',
    brief: 'Kızılkum\'da kum fırtınası: kontrol noktasını al, köydeki uçaksavarları patlat ve meydandan tahliye ol. Fırtına görüşü birkaç metreye indirir.',
    start: 0, objectives: ['outpost', 'aa', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Her şeyin başladığı vadiye dönüyoruz. Fırtına çok sert; mangandan ayrılma.',
    outro: 'Tahliye tamam. Vadi fırtınanın ardından yine bizim.',
    enemies: { groups: ['outpost', 'village'], exclude: [], hardTypes: true, hmg: 2 },
    tuning: { reaction: 0.72, aim: 0.76, damage: 1.25, perception: 0.85, awareness: 1.28, attackers: 1, grenades: true },
  },
  {
    id: 29, map: 'coast', name: 'İkinci Dalga', tag: 'Çok zor',
    brief: 'Gün ışığında kıyıya son çıkarma: sığınakları al, kıyı toplarını sustur ve burundaki pisti tankların ateşi altında tut.',
    start: 0, objectives: ['outpost', 'aa', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Kıyı son kez düştü. Son Kale\'ye giden yolu ancak burayı alırsak açarız.',
    outro: 'Tahliye tamam. Son Kale\'ye giden yol açık.',
    enemies: { groups: ['outpost', 'village'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 4, tanks: 2 },
    defendTime: 110,
    tuning: { reaction: 0.71, aim: 0.75, damage: 1.26, perception: 1.0, awareness: 1.29, attackers: 1, grenades: true },
  },
  {
    id: 30, map: 'core', env: 'coreNight', name: 'Büyük Harekât', tag: 'Özel operasyon · gece · robot',
    brief: 'Son Kale\'ye gece harekâtı: sürüyü dağıt, robotları yok et, çekirdekleri patlat, ana kayıtları al. Bora Timi iki dalgada iner; en büyük taarruz pistte.',
    start: 0, objectives: ['outpost', 'robots', 'aa', 'intel', 'lz', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Bütün cephe bu gece Son Kale\'de. Bora Timi ve helikopterler seninle, Komutan.',
    outro: 'Tahliye tamam. Son Kale düştü. Alfa Timi, sığınak üssüne dönüyoruz.',
    enemies: { groups: ['outpost', 'robots', 'village', 'hq'], exclude: [], hardTypes: true, reinforcements: true, extraWave: true, hmg: 5 },
    defendTime: 120,
    operation: { support: [{ on: 'robots', at: 'player', count: 4 }, { on: 'defend', at: 'lz', count: 6, radio: 'Kartal-1 bütün timle geliyor, altı asker iniyor!' }], assault: 2 },
    tuning: { reaction: 0.7, aim: 0.74, damage: 1.28, perception: 1.0, awareness: 1.3, attackers: 1, grenades: true },
  },
  // Mavi Vatan (kullanıcı isteği: "en çok emek harcanacak, en zor ve çok uzun, arada ara sahneler giren, diğer
  // hiçbir bölüme benzemeyen"): iki perde. Perde 1 kendi amiral gemimizde savunma (düşman topu, helikopterle
  // inen dalgalar, nöbetçi askerlerimiz); perde 2 düşmanın uçak gemisine baskın, bomba ve batış finali
  {
    id: 31, map: 'flagship', name: 'Mavi Vatan I · Amiral Gemisi', tag: 'Özel operasyon · deniz muharebesi',
    brief: 'Alfa Timi filoya döner. Düşman muhripleri amiral gemimizi topa tutuyor, pruvaya asker indirdiler. Önce pruvayı temizle, sonra nöbetçilerimizle birlikte helikopterle inen dalgaları denize dök. Gemi tutunca karşı saldırıya geçiyoruz.',
    start: 0, objectives: ['outpost', 'defend', 'board'], allies: 3, allyTier: 5,
    radioIntro: 'Amiral gemisi saldırı altında, Komutan. Güverte senin.',
    outro: 'Amiral gemisi kurtuldu. Şahin-2 kuzeye, düşmanın uçak gemisine uçuyor.',
    enemies: { groups: ['outpost'], exclude: [], hardTypes: true, reinforcements: false, extraWave: true, hmg: 0 },
    defendTime: 180,
    operation: { assault: 2 },
    tuning: { reaction: 0.68, aim: 0.75, damage: 1.25, perception: 1.0, awareness: 1.3, attackers: 1, grenades: true },
  },
  {
    id: 32, map: 'fleet', name: 'Mavi Vatan II · Son Darbe', tag: 'Özel operasyon · deniz muharebesi',
    brief: 'Düşmanın uçak gemisine kıçtan in. Güverteyi al, adanın içindeki komuta merkezinden seyir verilerini çal, pruvadaki robotları yok et ve büyük bombayı pruva asansörüne kur. Doksan beş saniyede kıçtaki helikoptere yetiş.',
    start: 0, objectives: ['outpost', 'mid', 'intel', 'bow', 'bomb', 'extract'], allies: 3, allyTier: 5,
    radioIntro: 'Filo arkanda, Komutan. Bu gemi bu gece batacak.',
    outro: 'Düşmanın uçak gemisi battı. Mavi Vatan bizim. Alfa Timi, eve dönüyoruz.',
    enemies: { groups: ['outpost', 'mid', 'hq', 'bow'], exclude: [], hardTypes: true, reinforcements: true, extraWave: false, hmg: 4 },
    operation: { support: [{ on: 'bow', at: 'player', count: 4, radio: 'Bora Timi pruvaya iniyor, dört asker!' }], assault: 1 },
    tuning: { reaction: 0.66, aim: 0.76, damage: 1.3, perception: 1.0, awareness: 1.35, attackers: 1, grenades: true },
  },
);

// Özel operasyonlar normal görev numaralarını değiştirmez: ilk beş görevin ardından belediye baskını.
LEVELS.splice(5, 0, ...LEVELS.splice(LEVELS.findIndex((l) => l.id === 11), 1));

// Vuruş kutuları (kemiğe bağlı, görünmez; bağlanma pozunda ölçüldü). Gövde/kafa kutuları kemik boyunca
// "along" metre ileride ve "size" boyutunda; uzuv kutuları iki eklem arasını "width" kalınlıkta kaplar.
export const SOLDIER_HITBOXES = [
  { bone: 'Head', size: [0.25, 0.28, 0.29], along: 0.13, zone: 'head' },
  { bone: 'Neck', size: [0.13, 0.08, 0.13], along: 0.02, zone: 'head' },
  { bone: 'Spine2', size: [0.46, 0.22, 0.3], along: 0.09, zone: 'torso' },
  { bone: 'Spine1', size: [0.38, 0.13, 0.27], along: 0.06, zone: 'torso' },
  { bone: 'Spine', size: [0.36, 0.13, 0.26], along: 0.06, zone: 'torso' },
  { bone: 'Hips', size: [0.38, 0.2, 0.27], along: 0.02, zone: 'torso' },
  { bone: 'LeftArm', to: 'LeftForeArm', width: 0.14, zone: 'limb' },
  { bone: 'RightArm', to: 'RightForeArm', width: 0.14, zone: 'limb' },
  { bone: 'LeftForeArm', to: 'LeftHand', width: 0.12, zone: 'limb' },
  { bone: 'RightForeArm', to: 'RightHand', width: 0.12, zone: 'limb' },
  { bone: 'LeftUpLeg', to: 'LeftLeg', width: 0.2, zone: 'limb' },
  { bone: 'RightUpLeg', to: 'RightLeg', width: 0.2, zone: 'limb' },
  { bone: 'LeftLeg', to: 'LeftFoot', width: 0.16, zone: 'limb' },
  { bone: 'RightLeg', to: 'RightFoot', width: 0.16, zone: 'limb' },
];

// Görüntü çözünürlüğü: eller ve silah her zaman tam ekran çözünürlüğünde (keskin) çizilir; dünya kaliteye
// göre ölçekli bir hedefe çizilip ekrana büyütülür. Telefonda dünyayı küçük çizmek akıcılığı korur,
// en çok göze giren eller ve silah ise piksellenmez.
// Grafik belleği koruması (gpuGuard.js): bağlam düşünce (ekran kararınca) ne yapılacağı, düşük bellekte doku sınırı
export const GPU = {
  reloadSec: 10, // tarayıcı bağlamı bu kadar sürede geri vermezse sayfa yeni sınırla yeniden açılır
  // Bağlam her düştüğünde doku sınırı bir kademe iner (settings.gpuSafe 1–3), kalıcıdır
  safeCaps: [2048, 1024, 512],
  // Otomatik doku kalitesinde cihaz belleği (navigator.deviceMemory, GB) bu kadar ya da azsa en büyük doku kenarı
  memoryCaps: [
    { gb: 4, cap: 1024 },
    { gb: 2, cap: 512 },
  ],
};

export const RENDER = {
  maxPixelRatio: 2, // tuvalin (eller + silah) en yüksek piksel oranı
  worldPixelRatio: { high: 2, medium: 1.5, low: 1 }, // dünyanın en yüksek piksel oranı (masaüstü)
  touchWorldPixelRatio: { high: 1.5, medium: 1.15, low: 0.85 }, // dokunmatik cihazlarda
  msaa: { high: 4, medium: 4, low: 2 }, // dünya hedefinin kenar yumuşatma örnek sayısı
  touchMsaa: { high: 4, medium: 2, low: 2 }, // dokunmatik cihazlarda (küçük ekranda fark az, piksel maliyeti yüksek)
  anisotropy: { high: 16, medium: 8, low: 4 }, // doku süzme üst sınırı (cihazın izin verdiğiyle sınırlı)
  // Örneklenmiş hazır modeller (ağaç, konteyner) bu boyda (m) kare hücrelere bölünür: her hücre ayrı InstancedMesh,
  // bakış ve gölge konisinin dışındaki hücreler hiç çizilmez. Küçük hücre = az üçgen, çok çizim çağrısı
  instanceCell: 40,
  // Statik dünya geometrisi (duvar, bina, kum torbası) de bu boyda hücrelere bölünüp malzeme başına birleşir
  worldCell: 64,
  // Kamera uzak düzlemi sisin bittiği yerin bu kadar ötesi (m): tamamen sise gömülmüş geometri çizilmez
  farPastFog: 30,
  // Gölge haritasının merkezi oyuncunun bu kadar önünde (m; harita ±48 m): bakılan yer kaplanır
  shadowAhead: 20,
  // Dokunmatik cihazlarda gölge haritası bu kadar karede bir yenilenir (gölge geçişinin maliyeti yarıya iner)
  touchShadowEvery: 2,
  // Görüş konisine bu kadar (m; güneş alçaldıkça gölge boyuna göre artar, en çok shadowReachMax) uzak asker gölge
  // düşürmez: kameranın arkasındaki askerin gölgesi ekrana düşmez ama gölge geçişinde çiziliyordu
  shadowReachPad: 1.5,
  shadowReachMax: 15,
  // Silah ve asker dokularının en büyük boyu (px; 0 = dosyadaki gibi, en çok 2048). Telefonda bellek dörtte bir
  textureCap: { high: 0, medium: 0, low: 1024 },
  touchTextureCap: 1024,
};

// Eğitim Merkezi kursları (training.js; kurallar ve madalya eşikleri data/training.json). Siluet hedef Sketchfab
// "firing target" kâğıdı (1,17 × 1,37 m)
export const TRAINING = {
  popScale: 0.95, // kalkan kâğıt siluetin ölçeği (1,365 m'lik model → 1,3 m: tümseğin ardından göğüs hizası)
  popHinge: 0.3, // kalkan hedefin menteşe yüksekliği (kum torbası 0,41 m: yatıkken görünmez)
  houseScale: 1.0, // baskın evindeki ayaklı siluet
  houseHinge: 0.45,
  headFrac: 0.79, // siluetin bu boy oranının üstü kafa (kâğıttaki baş çizgisinden ölçüldü)
  alphaCut: 0.5, // dokunun saydam yeri (siluetin dışı) isabet sayılmaz
  popRate: 7, // kalkma/devrilme hızı (1/sn)
  dummyFallRate: 2.2, // susturulan sığınak mankeninin devrilme hızı
  leaveGrace: 1.0, // alan dışında bu kadar kalınca kurs yarıda kalır (kapı eşiğinde titreme iptal etmesin)
  tagDist: 150, // pano etiketi bu mesafeye dek görünür (m)
  infoDist: 6, // panoya bu kadar yaklaşınca dersler kartı açılır (m)
  resultSec: 9, // sonuç kartının ekranda kalma süresi
  finishDelay: 0.8, // son hedeften sonra sonuç gelmeden önce bekleme
  houseResetSec: 4, // vurulan ev ya da pratik hedefinin yeniden kalkması
  idleRiseSec: 1.5, // kurs bitince kalkan hedeflerin pratiğe dönmesi
  ringSpeed: 343, // ses hızı: çeliğin "dıng"ı mesafeyle gecikir (m/sn)
  civilianTint: 0xe6edf3, // sivil siluet: aynı kâğıt, ışımalı beyaz
  civilianGlow: 0.92,
  // Kurs donanımı (siluet takımı, manken, levha) bölgesinin merkezinden bu kadar uzakta çizilmez; sürmekte olan kursun
  // bölgesi hep görünür. Pano daha erken kaybolur (yazısı 110 m'de okunmaz; adı HTML etiketinde 150 m'ye dek)
  cullDist: 150,
  signDist: 110,
  cullHyst: 6,
  signSize: [1.3, 0.9], // kurs panosu (m)
  signY: 1.35, // panonun orta yüksekliği
  boardSize: [4.2, 2.3], // karargâhtaki kroki (m)
  boardY: 0.25,
  // --- Doğu kanadı (silah yuvaları, ateş altında kurslar, araçlar) ---
  plateFallRate: 4.5, // devrilen çelik / bıçak mankeni devrilme hızı (1/sn)
  plateResetSec: 3, // kurs dışında vurulan çelik/manken bu kadar sonra kalkar
  knifeReach: 0.45, // mankenin yarıçapı: bıçak menziline eklenir (m)
  knifeCone: 0.62, // bıçak isabeti: bakış ile mankene yön arasındaki açının kosinüsü (≈52°)
  ringBoard: { size: 0.78, y: 1.42, z: 0.14, rings: 10, holePx: 7 }, // halka levha: kâğıt boyu, yüksekliği, ayaktan öne
  hardRadius: 2.4, // roket patlaması zırhlı hedefin kutusuna bu kadar yakınsa isabet (m)
  hardBurnSec: 9, // vurulan enkazın yanma süresi
  stanceGap: 3, // atış pozisyonlarında duruş değişiminden önceki ara (sn)
  // Canlı ateş (sürünme ve ilerleme): makineli seri/ara, iz aralığı, isabet sonrası bekleme, vızıltı uzaklığı
  mg: { interval: 0.075, burst: 2.4, pause: 0.9, tracerEvery: 2, soundEvery: 2, heights: [1.0, 1.6], hitCooldown: 1.0, whizDist: 2.4, range: 95 },
  // İlerleme kursunun süpüren makinelisi: genlik ve dönem, hüzme yarı açısı, oyuncuya kayma hızı (rad, sn)
  sweep: { amp: 0.5, period: 3.2, half: 0.055, track: 0.14, fire: 3.0, pause: 1.7 },
  pitEvery: [3, 6], // sürünme şeridinin yanında patlayan çukurlar (görünüm, sn aralık)
  hitLineSec: 6, // "vuruldun" telsiz satırı en sık
  // Araç kursları: duruş hızı (atış kutusu, park), konvoy otomatik sürüşü, helikopter halkası ve inişi
  stopSpeed: 0.7,
  convoy: { throttle: 0.72, slow: 0.4, wpDist: 6, steer: 2.4, face: 0.25 }, // face: siluet tanka bu kadar dönükse kalkar
  heliLand: { height: 1.0, speed: 3.2 },
  ringTube: 0.32,
  // --- Oyun tarafı (training.js) ---
  knockAngle: 1.45, // devrilen çelik/mankenin yatma açısı (rad)
  plateMinY: 0.5, // devrilen çeliğin bu yüksekliğin altı ayak/taban: isabet sayılmaz (m)
  ringHoles: 48, // halka levhada bu kadar delikten sonra kâğıt yenilenir (serbest atış)
  markSmoke: 9, // silahlanan zırhlı hedefin turuncu işaret dumanı (parçacık/sn)
  wrongLineSec: 4, // "duruşun yanlış" telsiz satırı en sık
  whizGap: 0.15, // canlı ateşte vızıltı sesleri arası (sn)
  tracerSpeed: 700, // canlı ateş mermi izinin hızı (m/sn)
  dustEvery: 6, // sürünme şeridinde her bu kadar mermide bir yerde toz (sekme)
  gunnerSpeed: 14, // kapı makinelisi kursunda yapay zekâ pilotunun dönüş hızı (m/sn)
  heliExit: [9, -1], // helikopterden inince oyuncunun yeri: helipistin ortasından (x, z) uzaklık
  heliSettle: 1.2, // inen helikopterin tekerlekleri yere değene dek süre (sn)
  rotorSpinDown: 4, // motor kapanınca rotorun durma süresi (sn)
  ringColors: { now: 0xffa030, next: 0xe9e2c8 }, // helikopter halkaları: sıradaki ve sonrakiler
  ringOpacity: { now: 0.9, next: 0.3 },
};

// Mini harita (radar, hud.js → drawMinimap). Kullanıcı isteği "radardan herkes gözüksün": bütün düşman askerleri,
// tanklar ve mevziler, çevrim içinde bütün oyuncular (dost mavi, rakip kırmızı) her zaman görünür
export const RADAR = {
  range: 55, // radarın yarıçapı (m)
  showAll: true, // false: düşman yalnız ateş edince görünür (eski davranış)
  firedSec: 2.2, // ateş eden düşman bu kadar süre büyük noktayla
  dot: 4, // nokta yarıçapı (px, 336 px'lik tuvalde)
  firedDot: 5.5,
};

// Rekabetçi modun görünümü (src/net/compWorld.js, compHud.js, spectate.js; kurallar src/data/competitive.json):
// bomba bölgesi halkası (renk, saydamlık, kalınlık, yerden yükseklik), bölge etiketinin yüksekliği, kurulu bombanın
// bip aralığı (sn: tam süreden sona doğru beepSlow → beepFast) ve sesi, radarda yanıp sönme; ölünce izlenen takım
// arkadaşının göz yüksekliği (ayakta/çömelik), izleme başlamadan önce ölüm kamerası süresi, bakışın yumuşaması
// Silah Yarışı arayüzü (src/net/raceHud.js): basamak bandı süreleri (sn)
export const RACE_VIEW = { bannerSec: 2.2, stepSec: 1.2 };

// Flaş bombasıyla körlük (src/net/flashFx.js): sürenin holdFrac'ı tam beyaz, sonra (1 − k)^fadePow ile açılır;
// muffle: en güçlü flaşta seslerin boğukluğu (audio.setMuffle 0–1)
export const FLASH_VIEW = { holdFrac: 0.35, fadePow: 1.6, muffle: 0.8 };

export const COMP_VIEW = {
  siteColor: 0xffc04a,
  ringOpacity: 0.55,
  fillOpacity: 0.07,
  ringWidth: 0.22,
  lift: 0.04,
  tagHeight: 2.8,
  beepSlow: 1.0,
  beepFast: 0.12,
  beepFreq: 2100,
  radarBlinkMs: 700,
  spectate: { eye: [1.62, 1.0], delaySec: 2.5, smooth: 14 },
  bannerSec: 2.6,
};

// Görüntü son işlemi (src/postfx.js): dünya HDR hedefinden tuvale. Ayarlar → "Görüntü efektleri" kapalıyken ya da
// düşük kalitede yalnız ton eşleme (ve dünya büyütülüyorsa keskinleştirme)
export const POST = {
  bloom: {
    threshold: 1.25, // pozlamadan sonra bu parlaklığı aşan ışık parlar (güneşli kum/duvar ≈0,8–1,1 parlamaz)
    knee: 0.5, // eşiğin yumuşaklığı
    clamp: 24, // tek parlak pikselin (ateş böceği) üst sınırı
    intensity: 0.085, // parlamanın görüntüye katılma oranı (kademelerin toplamı)
    spread: 1, // yukarı örnekleme süzgecinin genişliği (doku pikseli)
    levels: { high: 6, medium: 5, low: 0 }, // kademe sayısı (her biri yarı boy)
    touchLevels: { high: 5, medium: 4, low: 0 },
    start: { high: 0.5, medium: 0.5, low: 0.5 }, // ilk kademenin dünya hedefine oranı
    touchStart: { high: 0.5, medium: 0.25, low: 0.25 },
  },
  // Renk düzeni (görüntü uzayında): haritanın ortam satırındaki `grade` bunun üstüne yazar
  grade: { saturation: 1.07, contrast: 1.05, tint: [1, 1, 1], vignette: 0.2 },
  // Dünya ekrandan küçük çizilip büyütülürken keskinleştirme (0 kapalı); büyütme oranı arttıkça biraz artar
  sharpen: { base: 0.35, perScale: 0.6, max: 0.8 },
  dither: 1.5 / 255, // gökyüzü ve sis geçişlerinde bantlaşmayı kıran titreşim
};

// Akıcılık (src/framePacing.js): kare hızı sınırı ve uyarlanır dünya çözünürlüğü
export const FRAME = {
  touchCap: 60, // "Kare hızı sınırı: Otomatik" dokunmatikte (120 Hz ekranda pil ve ısı); masaüstünde sınırsız
  capSlackMs: 1.5, // ekran yenilemesindeki küçük sapmada kare atlanmasın
  defaultTargetFps: 60, // sınır yokken uyarlanır çözünürlüğün hedefi (144 Hz ekranda 144 kovalanıp bulanıklaşmaz)
  maxTargetFps: 120,
  // "Dünya çözünürlüğü: Otomatik": kalitenin dünya piksel oranı × ölçek (min…1)
  dynamicRes: {
    windowMs: 1000, // ölçüm penceresi
    hitchMs: 250, // bundan uzun kare (yükleme, sekme değişimi) sayılmaz
    overBudget: 1.12, // ortalama kare süresi hedefin bu katını aşarsa küçült
    downStep: 0.87,
    upStep: 1.08,
    min: 0.6,
    minGain: 0.04, // küçültme kare süresini en az bu oranda düşürmediyse (işlemci darboğazı) geri al
    cpuBoundWindows: 30, // o durumda bu kadar pencere küçültme denenmez
    upAfterWindows: 4, // hedefi tutan bu kadar pencereden sonra bir kademe büyütmeyi dene
    maxUpAfterWindows: 64, // büyütme hedefi bozdukça denemeler seyrekleşir (en çok)
  },
};

// Teçhizat ekranındaki silah görselleri (Operasyon Güncellemesi §5.4): oyunun kendi modelinden stüdyo
// çizimi (kart simgesi) ve sağ paneldeki dönen, sürüklenebilen önizleme
// Lobi (ana sayfa) 3B sahnesi: menü haritasında kameraya dönük operatör (tim askeri modeli). Kamera önünde durur,
// operatör ekranın ortasının biraz sağında (sol sütun modlar, sağ sütun görevler); hafif nefes salınımı
export const LOBBY = {
  op: [0, 86], // operatörün haritadaki yeri (x, z): Kızılkum yolu, arkasında köy
  opYaw: Math.PI, // kameraya (güneye) dönük
  type: 'allyElite',
  model: 'op_gear', // Alfa Timi askeri (characterAssets.json)
  gun: 'ak74', // elindeki silah modeli (weaponAssets.json)
  camDist: 3.4,
  camHeight: 1.5,
  lookHeight: 1.15,
  side: 0.32, // bakış noktası operatörün bu kadar solunda (m, kameradan bakınca): operatör ekranın sağına kayar
  fov: 38,
  swayAmp: 0.06, // kamera salınımı (m)
  swaySpeed: 0.35,
  maxFps: 30, // lobide çizim sınırı (pil): operatör nefes alır, kamera yavaş salınır; 30 kare yeter
};

// Nişangâh görünümü (data/sights.json türleri, reticles.js çizimleri)
// Eklenti optiğinin yerleşimi (attachments3d.js → buildOptic; m): optik silahın gövdesine girmeyecek kadar yükselir
// (gövde nişan ekseninin iki yanında halfW bandında, step adımla ölçülür), arada clear payı; montaj ayağı gövdeye sink
// kadar gömülür, en çok maxFoot uzar; demir nişangâhlı silahta en az minIronLift; iki halkalı montajda halkalar
// plateW × plateH plakayla birleşir
export const OPTIC_FIT = { clear: 0.0025, sink: 0.0015, maxFoot: 0.07, minIronLift: 0.006, halfW: 0.016, step: 0.005, plateW: 0.02, plateH: 0.006 };

export const SIGHT_VIEW = {
  reticleZ: 0.03, // açık gövdesi olmayan (prosedürel) kolimatörde işaretin gez noktasından ilerisi (m)
  housingGap: 0.004, // açık gövdede işaret gövde ortasından bu kadar ileride
  reticleFrom: 0.55, // nişan oranı bunu geçince işaret belirmeye başlar (kalçadan bakınca camda işaret yok)
  reticleFade: 0.35, // belirme aralığı
  housingSwap: 0.72, // modelin kapalı gövdesi bu nişan oranından sonra açık gövdeyle değişir
  scopeAt: 0.86, // dürbünlü silahta bu orandan sonra model gizlenir, dürbün kaplaması çizilir
  scopeBreathAt: 0.6, // dürbünde nefes salınımı bu orandan sonra başlar
};

export const WEAPON_VIEW = {
  icon: { width: 512, height: 256, supersample: 2 }, // simge boyutu; iki kat büyük çizilip küçültülür (kenar yumuşatma)
  releaseIdleMs: 4000, // maç öncesi panel kapanınca stüdyo bağlamı boş zamanda bırakılır, en geç bu kadar sonra
  yawDeg: 14, // namlu sağa bakarken kameranın hafif önden açısı (perspektif)
  pitchDeg: 7,
  fov: 24, // dar görüş açısı: uzun namlu bozulmadan sığar
  fill: 0.9, // simgede modelin kapladığı en büyük oran
  exposure: 1.1,
  envIntensity: 0.65, // stüdyo ortam yansıması (metal yüzeyler okunur olsun)
  previewSpin: 0.45, // önizlemenin kendi dönüş hızı (rad/sn)
  previewResume: 1.6, // sürükleme bitince kendiliğinden dönmeye başlamadan önce bekleme (sn)
  dragSens: 0.012, // sürüklemede piksel başına dönüş (rad)
  maxPitchDeg: 30,
  previewMaxPx: 900, // önizleme çizim tamponunun uzun kenarı en fazla
};

// Yüklenebilir uygulama (PWA, dist/pwa): hizmet çalışanı ve menüdeki yükleme/güncelleme satırı
export const PWA = {
  swUrl: 'sw.js', // sayfaya göre; kapsamı bulunduğu klasör
  updateCheckMin: 30, // uygulama açık dururken yeni sürüm denetimi en sık bu kadar dakikada bir
};

// Zorluk ayarları (DA_Difficulty karşılığı).
// Kullanıcı isteği "yapay zekâlar biraz daha kolay olsun": her zorlukta tepki daha geç, isabet daha düşük (aimMult büyük =
// daha çok sapma), hasar biraz az. Eski değerler: tepki 0,9/0,6/0,4, aimMult 1,7/1,0/0,72, hasar 0,6/0,85/1,0
export const DIFFICULTY = {
  easy: {
    label: 'Acemi', desc: 'Düşmanlar yavaş fark eder, az isabet ettirir.',
    reaction: 1.0, aimMult: 1.9, damageMult: 0.5, perception: 0.8, awarenessRate: 0.6,
    maxAttackers: 1, grenades: false, regenDelay: 5, dpsCap: 32,
  },
  normal: {
    label: 'Asker', desc: 'Dengeli çatışma. İlk oynayış için önerilir.',
    reaction: 0.7, aimMult: 1.15, damageMult: 0.75, perception: 1.0, awarenessRate: 0.9,
    maxAttackers: 2, grenades: true, regenDelay: 6, dpsCap: 40,
  },
  hard: {
    label: 'Gazi', desc: 'Hızlı tepki, sert isabet, bol el bombası.',
    reaction: 0.45, aimMult: 0.8, damageMult: 0.9, perception: 1.15, awarenessRate: 1.35,
    maxAttackers: 3, grenades: true, regenDelay: 7, dpsCap: 75,
  },
};

// Hayatta kalma ölçümü (Operasyon Güncellemesi §10): hasar günlüğü ve yere düşme süresi (time-to-down).
// Hedef (Asker, Hafif Taktik Yelek, açıkta): tek düşmana ≥ 4 sn, iki düşmana ≥ 2,5 sn (duman testi "balance")
export const BALANCE = {
  dmgLogSize: 32, // oyuncunun son isabet kayıtları (konsol "dmgpanel")
  dmgPanelSec: 10, // panelde gösterilen pencere
  ttdKeep: 30, // kayıtta tutulan son yere düşme süreleri
  ttdTarget: { one: 4, two: 2.5 },
};

export const AI = {
  thinkInterval: 0.1, // algı güncelleme aralığı
  activeRadius: 95, // bu mesafenin ötesindeki düşmanlar uyur
  alertRadius: 28, // alarm veren düşmanın uyandırdığı yarıçap
  gunshotHearing: 1.0, // silah sesi duyma çarpanı
  suspicionDecay: 0.12,
  investigateTime: 7,
  loseTargetTime: 4,
  grenadeCooldown: 14,
  globalGrenadeCooldown: 7,
  coverSearchRadius: 16,
  firstShotsMissBonus: 3.0, // derece; ilk atışlar oyuncuyu uyarmak için daha çok ıskalar
  acquireWindup: 1.6, // bu süre boyunca isabet kademeli artar
  // Açıkta yan adım: kararlı yürüyüş parçaları, arada durup nişan; kısa aralıklı sağ-sol gidip gelme
  // "dans" gibi görünüyordu
  strafeTime: [1.4, 3.2], // bir yöne yürüme süresi (sn)
  strafePause: 0.35, // yön değişiminde durup ateş etme olasılığı
  strafeSpeed: 1.0, // yürüme hızına çarpan
  // Açıkta diz çökme (yalnız tüfekçi): süreli duruş; eskiden kare başına zar atılıyor, bir kare çöküyordu
  kneelChance: 0.35,
  kneelTime: [1.6, 3.2],
  standTime: [2.5, 5.5],
  // Görüş kısa süre kesilince (direk, ağaç, dost asker araya girdi) hemen yerinden fırlamaz
  chaseDelay: 0.8,
  // Siperdeki asker ancak bu kadar süre açıkta kalırsa siperi bırakır (yükseklik sınırında gidip gelmesin)
  coverExposedTime: 0.6,
  coverArriveDist: 2.5, // yol siperin yakınında bittiyse varılmış sayılır
  // Aramada çevreye bakış: varış anındaki yöne göre (kendi yönüne eklenince yerinde fırıl fırıl dönüyordu)
  lookAroundArc: 0.9,
  lookAroundRate: 1.3,
};

export const SCORE = { kill: 100, headshot: 50, melee: 75, objective: 250 };

export const SURFACES = {
  sand: { impact: 'dust', color: 0xc8a878, step: 'sand' },
  snow: { impact: 'dust', color: 0xeef2f6, step: 'sand' },
  concrete: { impact: 'dust', color: 0x9a978f, step: 'concrete' },
  metal: { impact: 'sparks', color: 0x6d7275, step: 'metal' },
  wood: { impact: 'splinter', color: 0x8b6a45, step: 'wood' },
  sandbag: { impact: 'dust', color: 0xa89470, step: 'sand' },
  flesh: { impact: 'blood', color: 0x7a1010, step: 'sand' },
  rock: { impact: 'dust', color: 0x8a7a66, step: 'concrete' },
  water: { impact: 'dust', color: 0xd9ecf2, step: 'sand' },
  glass: { impact: 'dust', color: 0xcfe3e8, step: 'concrete' },
};

// Yankı odaları (audio.js → impulse/setRoom): süre (s), sönüm üssü, tiz sönümü (0 karanlık–1 parlak),
// ıslak oran, erken yansımalar [s, kazanç]. İç mekân indoor.js'in kutularından
export const ROOM = {
  outdoor: { time: 2.2, decay: 3.2, damp: 0.18, wet: 0.32, early: [[0.09, 0.25], [0.21, 0.14], [0.42, 0.08]] },
  indoor: { time: 0.9, decay: 2.2, damp: 0.42, wet: 0.55, early: [[0.012, 0.5], [0.027, 0.35], [0.045, 0.22]] },
};

// Gemi güvertesinden denize düşme (maps/carrier.js → buildDeck: World.waterLevel, setFloor)
export const SEA = {
  drownAbove: 0.6, // ayak suyun bu kadar üstüne inince boğulur (sıçrama + ölüm)
  floatBelow: 1.2, // ölü oyuncunun ayağı suyun bu kadar altında durur (bakış su yüzünde)
  splashBursts: 4,
  tip: 'Denize düştün. Küpeşteyi atlamak seni gemiden aşağı atar; güvertede kal.',
  removeBelow: 2, // düşen dost/düşman asker suyun bu kadar altında kaldırılır
};
