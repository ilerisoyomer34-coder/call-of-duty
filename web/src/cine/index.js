// Demir Şafak · eklenti katmanı: lobi teması, görevde gerilim müziği, çevrim içi lobi düzeni.
// main.js yan etkili içe aktarır; oyun nesnesi (window.__game) hazır olunca kancalarını takar.
// Eski hikâye ara sahneleri kaldırıldı (kullanıcı isteği): bölüm başındaki sinematik artık oyunun
// kendi haritasında, Sketchfab modelleriyle oynar (levelIntro.js).
import { LobbyTheme, TensionMusic } from "./audio.js";
import { installOnlineLobby } from "./onlineLobby.js";

const KEY = "ds_ext_v1";
const store = {
  load() {
    try {
      return { tension: true, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    } catch {
      return { tension: true };
    }
  },
  save(d) {
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
    } catch {
      /* yok */
    }
  },
};
function waitGame() {
  return new Promise((res) => {
    const t = setInterval(() => {
      const g = window.__game;
      if (g && g.menus && g.audio && g.events && typeof g.startMode === "function") {
        clearInterval(t);
        res(g);
      }
    }, 150);
  });
}

async function boot() {
  const g = await waitGame();
  const cfg = store.load();
  const ext = (window.__dsExt = { cfg });
  // Giriş sinematiği oynarken gerilim müziği susar
  const cine = { get playing() { return !!g.intro?.active; } };

  // ——— Lobi müziği: tek düze drone yerine evrilen tema ———
  const theme = new LobbyTheme(g);
  const A = g.audio;
  A.startMenuMusic = function () {
    if (!this.ctx || cine.playing) return;
    theme.start();
    this.music = theme;
  };
  A.stopMenuMusic = function () {
    theme.stop();
    this.music = null;
  };
  if (g.state === "menu" && A.ctx && !g.settings.muted) {
    // eski drone çalıyorsa sustur, yenisini başlat
    try {
      const old = A.music;
      if (old && old.oscs) {
        const n = A.ctx.currentTime;
        old.g.gain.cancelScheduledValues(n);
        old.g.gain.setValueAtTime(0.0001, n);
        for (const o of old.oscs) o.stop(n + 0.05);
      }
    } catch {
      /* yok */
    }
    A.music = null;
    A.startMenuMusic();
  }

  // ——— Oyun içi gerilim müziği ———
  const tension = new TensionMusic(g);
  tension.enabled = cfg.tension !== false;
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.5, (now - last) / 1000);
    last = now;
    if (cine.playing) {
      if (tension.active) tension.fadeOut();
      return;
    }
    try {
      tension.update(dt);
    } catch (e) {
      console.warn("[gerilim]", e);
    }
  }, 200);
  g.events.on?.("OBJECTIVE_COMPLETED", () => tension.resolve());
  ext.tension = tension;

  // ——— Ayarlara gerilim müziği satırı ———
  addSettings(cfg, tension);
  // ——— Çevrim içi ekranı lobi düzenine ———
  try {
    installOnlineLobby(g);
  } catch (e) {
    console.warn("[lobi]", e);
  }
}

function addSettings(cfg, tension) {
  const sound = document.getElementById("sAmb")?.closest(".set");
  if (!sound) return;
  const d = document.createElement("div");
  d.className = "set";
  d.innerHTML = `<label for="sTension">Gerilim müziği<small>Görevde çatışma, savunma ve düşük sağlıkta yükselen müzik</small></label><input type="checkbox" class="toggle" id="sTension">`;
  const i = d.querySelector("input");
  i.checked = cfg.tension !== false;
  i.addEventListener("change", () => {
    cfg.tension = i.checked;
    tension.enabled = i.checked;
    store.save(cfg);
  });
  sound.after(d);
}

boot();
