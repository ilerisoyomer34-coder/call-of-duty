// Grafik belleği koruması (kullanıcı: "kararmasını önle"). Ekran kartının belleği dolunca tarayıcı WebGL bağlamını
// düşürür: tuval simsiyah kalır, oyun arkada sürer. Burada üç şey yapılır:
//   1. Doku sınırı (resolveTextureCap): düşük bellekli cihazda büyük dokular yüklenirken küçültülür; bir kez bağlam
//      düşmüşse sınır kalıcı olarak bir kademe iner (settings.gpuSafe).
//   2. Bağlam düşünce (GpuGuard): ekranda ne olduğu yazılır, tek oyunculu görev duraklar (oyuncu körken ölmesin),
//      tarayıcı bağlamı geri verirse yüklü dokular yeni sınıra küçültülüp gölgelendiriciler yeniden derlenir.
//   3. Geri gelmezse (GPU.reloadSec) kayıt yazılıp sayfa yeniden açılır: yeni sınırla bir daha dolmasın.
// resolveTextureCap saf (testler: tests/gpuguard.test.mjs); GpuGuard tarayıcıda.
import { GPU } from './config.js';

// Ayarlar → Doku kalitesi: en büyük kenar (px; 0 = sınırsız, özgün çözünürlük)
export const TEXTURE_CAPS = { ultra: 0, high: 2048, medium: 1024, low: 512 };

const minCap = (a, b) => (!a ? b : !b ? a : Math.min(a, b));

/**
 * @param {{ setting?: string, quality: string, touch: boolean, memoryGb?: number, safeLevel?: number }} o
 *   setting: 'auto' | 'ultra' | 'high' | 'medium' | 'low'; quality: çözülmüş grafik kalitesi; memoryGb:
 *   navigator.deviceMemory (yoksa bilinmiyor); safeLevel: bağlam kaybından sonra inilen kademe (0–3)
 * @param {object} R config.js → RENDER (textureCap, touchTextureCap)
 * @returns {number} doku kenar sınırı (px), 0 = sınırsız
 */
export function resolveTextureCap({ setting = 'auto', quality, touch, memoryGb = 0, safeLevel = 0 }, R) {
  let cap;
  if (setting && setting !== 'auto' && setting in TEXTURE_CAPS) cap = TEXTURE_CAPS[setting];
  else {
    cap = touch ? R.touchTextureCap : R.textureCap[quality] || 0;
    // Bellek az (tümleşik GPU sistem belleğini paylaşır): büyük dokular yerine küçükleri
    for (const step of GPU.memoryCaps) if (memoryGb > 0 && memoryGb <= step.gb) cap = minCap(cap, step.cap);
  }
  // Bağlam düşmüşse elle seçilen kaliteden de aşağı inilir (aynı ayarla yeniden dolmasın)
  const lvl = Math.max(0, Math.min(GPU.safeCaps.length, safeLevel | 0));
  if (lvl) cap = minCap(cap, GPU.safeCaps[lvl - 1]);
  return cap;
}

// Malzemelerdeki doku alanları (küçültülecekler)
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'specularMap'];

// Yüklenmiş dokuları yerinde küçült (bağlam geri gelince GPU'ya küçüğü çıksın). roots: sahneler.
// → küçültülen doku sayısı
export function capLoadedTextures(roots, px) {
  if (!px || typeof document === 'undefined') return 0;
  const seen = new Set();
  let n = 0;
  const visit = (t) => {
    if (!t || seen.has(t)) return;
    seen.add(t);
    const img = t.image;
    // Veri dokuları (gölge, gürültü tabloları) ve küp haritalar olduğu gibi
    if (!img || img.data || Array.isArray(img)) return;
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!(w > px || h > px)) return;
    const k = px / Math.max(w, h);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    t.image = c;
    t.needsUpdate = true;
    n++;
  };
  for (const root of roots) {
    root?.traverse?.((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) for (const key of MAPS) visit(m[key]);
    });
  }
  return n;
}

export class GpuGuard {
  /**
   * @param {object} game main.js → Game: renderer, canvas, settings, state, net, pause(), precompile(), warmFrame()
   * @param {{ onCap: (px) => void, save: () => void, scenes: () => object[] }} hooks
   */
  constructor(game, hooks) {
    this.game = game;
    this.hooks = hooks;
    this.lost = false;
    this.timer = 0;
    this.count = 0;
    this.el = document.getElementById('gpuLost');
    this.text = document.getElementById('gpuLostText');
    document.getElementById('btnGpuReload')?.addEventListener('click', () => this.reload());
    const c = game.renderer.domElement;
    // three.js da dinler (preventDefault onda: tarayıcı bağlamı geri verebilsin); burada yalnız oyunun tarafı
    c.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onLost();
    });
    c.addEventListener('webglcontextrestored', () => this.onRestored());
  }

  onLost() {
    if (this.lost) return;
    this.lost = true;
    this.count++;
    const g = this.game;
    const S = g.settings;
    S.gpuSafe = Math.min(GPU.safeCaps.length, (S.gpuSafe | 0) + 1);
    this.hooks.save();
    // Görev körken sürmesin; çevrim içinde maç zaten sunucuda (ya da oda sahibinde) akar
    if (!g.net && g.state === 'playing') g.pause();
    this.show('Ekran kartının belleği doldu. Görüntü daha küçük dokularla yeniden kuruluyor…');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.reload(), GPU.reloadSec * 1000);
  }

  async onRestored() {
    clearTimeout(this.timer);
    const g = this.game;
    const cap = this.hooks.onCap();
    capLoadedTextures(this.hooks.scenes(), cap);
    this.show('Görüntü yeniden kuruluyor…');
    try {
      // three.js bağlamı kendisi yeniden kurar; gölgelendiriciler ve dokular ilk karelerde tek tek yüklenirse
      // her biri takılma olur: yükleme ekranı gibi burada topluca
      await g.precompile();
      g.warmFrame(null);
    } catch {
      /* ön derleme olmasa da oyun çizer */
    }
    this.lost = false;
    this.hide();
  }

  // Sayfayı yeniden aç (kayıt önce yazılır): yeni doku sınırı açılışta uygulanır
  reload() {
    clearTimeout(this.timer);
    this.hooks.save();
    location.reload();
  }

  show(msg) {
    if (!this.el) return;
    this.text.textContent = msg;
    this.el.hidden = false;
  }

  hide() {
    if (this.el) this.el.hidden = true;
  }
}
