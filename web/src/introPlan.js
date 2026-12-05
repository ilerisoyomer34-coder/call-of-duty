// Bölüm girişi sinematiğinin saf planı (levelIntro.js; Node testi buradan okur, three yüklemez).
import { INTRO } from './config.js';

// Çekimlerin bitiş anları (sn): recon → inbound → rappel → handoff. n: iple inecek asker sayısı
export function introTimeline(n, C = INTRO) {
  const recon = C.recon;
  const inbound = recon + C.inbound;
  const rappelLen = Math.max(C.rappelMin, Math.max(0, n - 1) * C.stagger + C.rappelTime + C.rappelTail);
  const rappel = inbound + rappelLen;
  const handoff = rappel + C.handoff;
  return { recon, inbound, rappel, handoff, total: handoff };
}

// Şu anki çekim ve çekim içindeki ilerleme (0..1)
export function shotAt(t, T) {
  if (t < T.recon) return { shot: 'recon', k: t / T.recon };
  if (t < T.inbound) return { shot: 'inbound', k: (t - T.recon) / (T.inbound - T.recon) };
  if (t < T.rappel) return { shot: 'rappel', k: (t - T.inbound) / (T.rappel - T.inbound) };
  if (t < T.handoff) return { shot: 'handoff', k: (t - T.rappel) / (T.handoff - T.rappel) };
  return { shot: 'done', k: 1 };
}

// Asker i'nin ipe çıkış anı (inbound bitiminden sonra)
export function riderStart(i, T, C = INTRO) {
  return T.inbound + 0.35 + i * C.stagger;
}

// Helikopterin asılı kalacağı yer: oyuncunun çerçevesindeki adaylardan ilk temiz olanı.
// S: oyuncunun ayak noktası {x,z}, yaw: bakış; isClear(x, z) → bool. Hiçbiri temiz değilse oyuncunun üstü
export function pickHover(S, yaw, isClear, spots = INTRO.hoverSpots) {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  for (const [f, r] of spots) {
    const x = S.x + fx * f + rx * r;
    const z = S.z + fz * f + rz * r;
    if (isClear(x, z)) return { x, z };
  }
  return { x: S.x, z: S.z };
}

// Çekim altyazıları: bölümden bölüme değişsin diye seviye kimliğiyle seçilir (aynı bölüm hep aynı)
const PILOT = [
  'Şahin-2 hedef bölgesine giriyor. Alfa, iplere hazırlanın!',
  'Bölge sıcak, uzun kalamam. İpler aşağı, hızlı inin!',
  'Radar temiz görünüyor ama gözünüzü dört açın. Bir dakika içinde ipler aşağı.',
  'Alçalıyorum. Kapılar açık, Alfa Timi hazır olsun!',
];
const LEAD = [
  'İpler aşağı! Alfa Timi, hareket!',
  'İniyoruz! Komutan, arkanızdayız.',
  'Yere değince dağılın, siper alın. Gidelim!',
  'Alfa Timi yerde olacak. Komutan, emrinizi bekliyoruz!',
];
export function introLines(levelId) {
  const i = Math.abs(Number(levelId) || 0);
  return { pilot: PILOT[i % PILOT.length], lead: LEAD[(i * 3 + 1) % LEAD.length] };
}
