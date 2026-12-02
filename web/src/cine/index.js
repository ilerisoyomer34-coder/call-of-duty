// Demir Şafak · eklenti katmanı: hikâye ara sahneleri, sinematik/gerilim müziği, çevrim içi lobi.
// main.js yan etkili içe aktarır; oyun nesnesi (window.__game) hazır olunca kancalarını takar.
import { Cinema } from "./engine.js";
import { SCENES, byId, BEFORE, AFTER } from "./scenes.js";
import { LobbyTheme, TensionMusic } from "./audio.js";
import { installOnlineLobby } from "./onlineLobby.js";

const KEY = "ds_ext_v1";
const store = {
  load() {
    try {
      return { cutscenes: true, tension: true, altyazi: true, seen: {}, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    } catch {
      return { cutscenes: true, tension: true, altyazi: true, seen: {} };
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
  const cine = new Cinema(g);
  cine.subtitles = cfg.altyazi !== false;
  const ext = (window.__dsExt = { cine, cfg, play: (id) => playScene(id, true), scenes: SCENES });

  async function playScene(id, force = false) {
    const def = byId[id];
    if (!def || cine.playing) return;
    if (!force && (!cfg.cutscenes || cfg.seen[id])) return;
    cfg.seen[id] = true;
    store.save(cfg);
    const wasMenu = g.state === "menu";
    await cine.play(def);
    if (wasMenu && g.state === "menu" && !g.net) {
      try {
        g.audio.startMenuMusic();
      } catch {
        /* yok */
      }
    }
  }

  // ——— Görevden önce: startMode'u sar ———
  const origStart = g.startMode.bind(g);
  g.startMode = async function (mode, diff, levelId) {
    const id = levelId ?? g.level?.id;
    const sc = mode === "mission" && !g.net ? BEFORE[id] : null;
    if (sc && cfg.cutscenes && !cfg.seen[sc]) {
      try {
        g.menus.hideAll?.();
      } catch {
        /* yok */
      }
      await playScene(sc);
    }
    return origStart(mode, diff, levelId);
  };
  // ——— Görevden sonra: zafer ekranının üstünde oynat ———
  // Zafer ekranındaki "sonraki bölüme otomatik geçiş" sayacı ara sahne bitene dek bekler
  let pending = false;
  let deferred = null;
  const M = g.menus;
  if (typeof M.startCountdown === "function") {
    const origCount = M.startCountdown.bind(M);
    M.startCountdown = function (next) {
      if (pending || cine.playing) {
        deferred = next;
        return;
      }
      return origCount(next);
    };
    ext.resumeCountdown = () => {
      const n = deferred;
      deferred = null;
      if (n && g.state === "victory" && !document.getElementById("victoryScreen")?.hidden) origCount(n);
    };
  }
  const origWin = g.onMissionComplete.bind(g);
  g.onMissionComplete = function (...a) {
    const id = g.level?.id;
    const sc = !g.net ? AFTER[id] : null;
    const will = !!(sc && cfg.cutscenes && !cfg.seen[sc]);
    pending = will;
    let r;
    try {
      r = origWin(...a);
    } finally {
      if (!will) pending = false;
    }
    if (will)
      setTimeout(async () => {
        await playScene(sc);
        pending = false;
        ext.resumeCountdown?.();
      }, 1800);
    return r;
  };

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
  tension.enabled = cfg.tension;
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

  // ——— Ayarlara iki satır ———
  addSettings(g, cfg, tension, cine);
  // ——— Lobiye "Sinematikler" düğmesi ve galeri ———
  addGallery(g, cfg, playScene);
  // ——— Çevrim içi ekranı lobi düzenine ———
  try {
    installOnlineLobby(g);
  } catch (e) {
    console.warn("[lobi]", e);
  }

  // Test ve paylaşım için: ?sahne=finale
  const q = new URLSearchParams(location.search).get("sahne");
  if (q && byId[q]) {
    const go = () => {
      window.removeEventListener("pointerdown", go);
      playScene(q, true);
    };
    if (g.audio.ctx && g.audio.ctx.state === "running") playScene(q, true);
    else {
      window.addEventListener("pointerdown", go);
      setTimeout(() => !cine.playing && playScene(q, true), 1500);
    }
  }
}

function addSettings(g, cfg, tension, cine) {
  const mk = (id, label, small, checked, on) => {
    const d = document.createElement("div");
    d.className = "set";
    d.innerHTML = `<label for="${id}">${label}<small>${small}</small></label><input type="checkbox" class="toggle" id="${id}">`;
    const i = d.querySelector("input");
    i.checked = checked;
    i.addEventListener("change", () => on(i.checked));
    return d;
  };
  const sound = document.getElementById("sAmb")?.closest(".set");
  if (sound)
    sound.after(
      mk("sTension", "Gerilim müziği", "Görevde çatışma, savunma ve düşük sağlıkta yükselen müzik", cfg.tension, (v) => {
        cfg.tension = v;
        tension.enabled = v;
        store.save(cfg);
      })
    );
  const vis = document.getElementById("sCommsCam")?.closest(".set");
  if (vis)
    vis.after(
      mk("sCutscenes", "Hikâye ara sahneleri", "Bazı görevlerden önce ve sonra sinematik; lobideki Sinematikler'den yeniden izlenir", cfg.cutscenes, (v) => {
        cfg.cutscenes = v;
        store.save(cfg);
      }),
      mk("sCineSubs", "Ara sahne altyazıları", "Kapalıyken ara sahnelerde yazı çıkmaz, yalnız müzik ve efektler", cfg.altyazi !== false, (v) => {
        cfg.altyazi = v;
        cine.subtitles = v;
        store.save(cfg);
      })
    );
}

function addGallery(g, cfg, playScene) {
  const nav = document.querySelector(".lbBottom");
  if (!nav) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "lbNav";
  btn.id = "btnCinema";
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="1.5"/><path d="M3 10h18M7 6l2 4M12 6l2 4M17 6l2 4"/></svg>Sinematikler`;
  const credits = document.getElementById("btnCredits");
  nav.insertBefore(btn, credits || null);

  const pane = document.createElement("section");
  pane.id = "cineGallery";
  pane.className = "screen panelScreen";
  pane.hidden = true;
  pane.innerHTML = `<div class="sheet cgSheet"><div><div class="eyebrow">Hikâye</div><h2>Sinematikler</h2></div><p class="tip">Kampanya ilerledikçe yeni ara sahneler açılır. İzlerken basılı tut ya da Boşluk ile atla.</p><div class="cgGrid"></div><div class="row"><button class="btn" type="button" id="btnCgBack">Geri</button></div></div>`;
  document.getElementById("app")?.appendChild(pane) || document.body.appendChild(pane);
  const grid = pane.querySelector(".cgGrid");
  const unlockedFor = (id) => {
    if (cfg.seen[id]) return true;
    const done = (n) => !!g.save?.data?.missions?.[String(n)]?.completed;
    for (const [lv, s] of Object.entries(BEFORE)) if (s === id) return Number(lv) === 1 || done(Number(lv) - 1);
    for (const [lv, s] of Object.entries(AFTER)) if (s === id) return done(lv);
    return false;
  };
  const render = () => {
    grid.textContent = "";
    SCENES.forEach((s, i) => {
      const open = unlockedFor(s.id);
      const b = document.createElement("button");
      b.type = "button";
      b.className = `cgItem${open ? "" : " locked"}`;
      b.dataset.scene = s.id;
      b.innerHTML = `<i class="cgNum">${String(i + 1).padStart(2, "0")}</i><b>${s.title}</b><small>${open ? s.when : `Kilitli · ${s.when} açılır`}</small>`;
      b.disabled = !open;
      b.addEventListener("click", async () => {
        pane.hidden = true;
        await playScene(s.id, true);
        pane.hidden = false;
        render();
      });
      grid.append(b);
    });
  };
  const menuScreen = document.getElementById("menu");
  btn.addEventListener("click", () => {
    try {
      g.audio.uiClick?.();
    } catch {
      /* yok */
    }
    render();
    if (menuScreen) menuScreen.hidden = true;
    pane.hidden = false;
  });
  pane.querySelector("#btnCgBack").addEventListener("click", () => {
    pane.hidden = true;
    if (menuScreen) menuScreen.hidden = false;
  });
}

boot();
