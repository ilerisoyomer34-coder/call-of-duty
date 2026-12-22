// Oyuncu ayarları: varsayılanlar, yükleme/kaydetme. Ayarlar ortak kaydın (save.js) settings alanında
// durur; depolama kapalıysa bellekte kalır.
import { getSave } from './save.js';

export const DEFAULT_SETTINGS = {
  sensitivity: 1.0,
  adsSensitivity: 0.85,
  invertY: false,
  fov: 90,
  adsMode: 'hold', // 'hold' | 'toggle'
  crouchMode: 'toggle',
  sprintMode: 'hold',
  quality: 'auto', // 'auto' | 'low' | 'medium' | 'high'
  textureQuality: 'auto', // doku kalitesi: 'auto' (cihaza ve belleğe göre) | 'ultra' | 'high' (2K) | 'medium' (1K) | 'low' (512); gpuGuard.js
  gpuSafe: 0, // ekran kartı belleği dolup görüntü kararınca inilen doku kademesi (0–3, kendiliğinden; Ayarlar'da doku kalitesi seçilince sıfırlanır)
  renderScale: 'auto', // dünya çözünürlüğü: 'auto' (kare süresine göre uyarlanır) ya da '1' | '0.85' | '0.7' | '0.5' (eller ve silah hep tam)
  fpsCap: 'auto', // kare hızı sınırı: 'auto' (dokunmatikte 60, masaüstünde sınırsız) | '30' | '60' | '90' | '120' | '0' (sınırsız)
  postFx: true, // görüntü efektleri: ışık parlaması, renk düzeni, vinyet (postfx.js; düşük kalitede kapalı)
  muted: false, // oyun sesi açık başlar (kullanıcı: "Ses gelmiyor"); lobideki hoparlör, duraklatma menüsü ve Ayarlar kapatır
  masterVolume: 0.8,
  sfxVolume: 1.0,
  ambientVolume: 0.6,
  cameraShake: true,
  headBob: true,
  crosshairColor: '#ffffff',
  blood: true,
  damageNumbers: false,
  showFps: false,
  realNames: true, // silahların gerçek adı; kapalıyken kurgusal ad (data/weapons.json → altName)
  wheelSlowMo: 0.3, // komut çarkı açıkken oyun saatinin çarpanı (1 = yavaşlatma yok)
  chatSlowMo: 0.3, // telsiz satırına yazarken oyun saatinin çarpanı
  radioVoice: true, // telsiz satırları sesli (radioVoice.js; speechSynthesis tr-TR); oyun sesi kapalıyken de
  radioVolume: 1, // telsiz seslendirmesi ve cızırtısının düzeyi
  heliSeat: 'gunner', // tahliye helikopterinde başlangıç koltuğu: 'gunner' kapı makinelisi, 'pilot' (heliFlight.js)
  levelIntro: true, // bölüm başında oyun içi giriş sinematiği (levelIntro.js)
  commsCam: true, // sinematik telsiz görüntüsü: konuşanın canlı çekimi ve altyazı (commsCam.js)
  chatFilter: true, // çevrim içi sohbette küfür süzgeci (yalnız okuyanın ekranında; net/netChat.js)
  physics: true, // fizik motoru (ragdoll, kovan, düşen eşya, patlama parçaları; physics.js)
  voiceCommands: true, // N basılı sesli komut (tarayıcı desteklemiyorsa arayüzde görünmez)
  buttonIcons: false, // dokunmatik ve iletişim düğmelerinde yazı yerine simge (buttonIcons.js)
  rerollBonuses: false, // bitirilmiş bölüm tekrar oynanınca bonus görevler havuzdan rastgele seçilir
  serverUrl: '', // çevrim içi sunucu adresi; boşsa config.js → NET.serverUrl (geliştirme ve test için)
  onlineMode: 'tdm', // takımsızken "Maç ara"nın modu (takımda modu lider seçer)
  coopLevel: '1', // Kampanya Co-op'unda liderin seçtiği seviye (data/coop.json kimliği)
  onlineTeams: 'together', // sunucusuz odada iki taraflı modda: 'together' herkes aynı tarafta (YZ'ye karşı), 'versus' karşı karşıya
  onlineLoadout: null, // { primary, secondary }: maç öncesi teçhizat panelinin son seçimi (net/prepScreen.js)
  onlineClasses: null, // kayıtlı sınıflar [{ primary, secondary }] × ONLINE.classes (maç öncesi panelde sekme)
  onlineClass: 0, // seçili sınıf
  operator: null, // oyuncunun operatörü (data/operators.json kimliği; null → varsayılan, operators.js)
  squadOps: null, // Alfa Timi'nin üç yuvasına seçilen operatörler (null → squad.json'daki Demir, Kaya, Yıldız)
  bindings: {}, // tuş atamaları: eylem → tuş kodları (input.js → BINDINGS'in üstüne yazılır)
};

export function loadSettings() {
  const saved = getSave().data.settings;
  const s = { ...DEFAULT_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) };
  // Yükleme ekranındaki "Düşük grafikle aç" düğmesi: depolama kapalıysa pencere adıyla gelir
  if (typeof window !== 'undefined' && window.name === 'demirsafak-low') s.quality = 'low';
  return s;
}

export function saveSettings(s) {
  getSave().update((d) => (d.settings = { ...s }), { now: true });
}

// Dokunmatikte otomatik seçim "orta": dünya düşük çözünürlükte çizilse de eller ve silah keskin kalır
export function resolveQuality(q, isTouch) {
  if (q !== 'auto') return q;
  if (isTouch) return 'medium';
  const cores = navigator.hardwareConcurrency || 4;
  return cores >= 8 ? 'high' : 'medium';
}
