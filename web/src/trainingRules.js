// Eğitim Merkezi kurallarının saf kısmı (tarayıcısız, tests/training.test.mjs): kurs kataloğu, puan/süre hesabı,
// madalya, rekor ve ilk madalya ödülü, kalkan hedef sırası. Oyun tarafı (hedefler, arayüz) training.js'te.
import TRAINING from './data/training.json' with { type: 'json' };

export const MEDALS = ['bronze', 'silver', 'gold'];
export const MEDAL_NAMES = { gold: 'ALTIN', silver: 'GÜMÜŞ', bronze: 'BRONZ' };
export const COURSES = TRAINING.courses;
export const TRAINING_DATA = TRAINING;

export function courseById(id) {
  return COURSES.find((c) => c.id === id) || null;
}

// Süreli kurslarda (parkur, baskın evi) küçük değer iyidir; puanlılarda büyük
export function lowerIsBetter(course) {
  return course.type === 'run' || course.type === 'house';
}

export function medalRank(m) {
  return m ? MEDALS.indexOf(m) + 1 : 0;
}

// Değerin kazandırdığı en iyi madalya (yoksa null)
export function medalFor(course, value) {
  if (!Number.isFinite(value)) return null;
  const low = lowerIsBetter(course);
  for (const m of [...MEDALS].reverse()) {
    const t = course.medals[m];
    if (low ? value <= t : value >= t) return m;
  }
  return null;
}

export function isBetter(course, a, b) {
  if (!Number.isFinite(a)) return false;
  if (!Number.isFinite(b)) return true;
  return lowerIsBetter(course) ? a < b : a > b;
}

// Kalkan hedef kursu: isabet + kafa eki + sivil cezası + isabet oranı eki (kursta atılan mermiye göre)
export function popupScore(course, { hits = 0, heads = 0, civilians = 0, shots = 0 }) {
  const P = course.points;
  const acc = shots > 0 ? Math.min(1, hits / shots) : 0;
  return Math.round(hits * P.hit + heads * P.head + civilians * P.civilian + acc * P.accuracy);
}

// Baskın evi: geçen süre + sivil ve kalan düşman cezası (sn)
export function houseTime(course, { time, civilians = 0, missed = 0 }) {
  return +(time + civilians * course.penalty.civilian + missed * course.penalty.missed).toFixed(2);
}

// El bombası: susturulan sığınak başına puan, kullanılmayan bomba başına ek (yalnız hepsi susturulduysa)
export function grenadeScore(course, { bunkers = 0, used = 0, total = 3 }) {
  const spare = bunkers >= total ? Math.max(0, course.grenades - used) : 0;
  return bunkers * course.points.bunker + spare * course.points.spare;
}

// Çelik hedefler: hedef başına puan + mesafe eki + ilk atışta isabet eki
export function steelScore(course, hits) {
  const P = course.points;
  return hits.reduce((s, h) => s + P.hit + Math.round(h.dist * P.perMeter) + (h.first ? P.first : 0), 0);
}

// Kalkan hedef sırası: her adımda together kadar yuva (aynı anda kalkan), sivil olasılığı; aynı yuva art arda gelmez.
// rand: [0,1) üreten işlev (oyunda Math.random, testte tohumlu)
export function popupSequence(course, slots, rand) {
  const out = [];
  let last = new Set();
  let t = 0;
  let left = course.count;
  while (left > 0) {
    const n = Math.min(left, Math.max(1, course.together > 1 && rand() < 0.5 ? course.together : 1), slots);
    const free = [...Array(slots).keys()].filter((i) => !last.has(i));
    const pool = free.length >= n ? free : [...Array(slots).keys()];
    const pick = new Set();
    while (pick.size < n) pick.add(pool[Math.floor(rand() * pool.length) % pool.length]);
    for (const slot of pick) {
      out.push({ t: +t.toFixed(3), slot, civilian: rand() < course.civilian });
      left--;
    }
    last = pick;
    t += course.upTime + course.gap;
  }
  // En az bir düşman: hepsi sivil çıkarsa ilki düşman olur
  if (out.length && out.every((e) => e.civilian)) out[0].civilian = false;
  return out;
}

export function freshTraining() {
  return {};
}

// Kayıt: kurs → { best, medal, runs } (bilinmeyen kurs korunur: yeni sürümün kaydı eskide kaybolmasın)
export function normalizeTraining(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, e] of Object.entries(raw)) {
    if (!e || typeof e !== 'object') continue;
    out[id] = {
      best: Number.isFinite(e.best) ? e.best : null,
      medal: MEDALS.includes(e.medal) ? e.medal : null,
      runs: Number.isInteger(e.runs) && e.runs > 0 ? e.runs : 0,
    };
  }
  return out;
}

// Sonucu kayda işle: rekor, madalya (yalnız yükselir) ve ilk kez kazanılan kademelerin kredi farkı
export function recordResult(entry, course, value, rewards = TRAINING.rewards) {
  const prev = entry || { best: null, medal: null, runs: 0 };
  const medal = medalFor(course, value);
  const best = isBetter(course, value, prev.best) ? value : prev.best;
  const improvedMedal = medalRank(medal) > medalRank(prev.medal);
  const reward = improvedMedal ? (rewards[medal] || 0) - (rewards[prev.medal] || 0) : 0;
  return {
    entry: { best, medal: improvedMedal ? medal : prev.medal, runs: prev.runs + 1 },
    medal,
    record: best === value && value !== prev.best,
    reward: Math.max(0, reward),
  };
}

// Madalya sayıları (lobi/hedef satırı)
export function trainingSummary(data) {
  const out = { gold: 0, silver: 0, bronze: 0, done: 0, total: COURSES.length };
  for (const c of COURSES) {
    const m = data?.[c.id]?.medal;
    if (m) {
      out[m]++;
      out.done++;
    }
  }
  return out;
}

// Gösterim: süreli kurs "38,4 sn", puanlı "1.520"
export function formatValue(course, v) {
  if (!Number.isFinite(v)) return '—';
  if (lowerIsBetter(course)) return `${v.toFixed(1).replace('.', ',')} sn`;
  return Math.round(v).toLocaleString('tr-TR');
}

export function fillLine(text, vars) {
  return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}
