// Ara sahne oynatıcısı: kendi WebGL tuvali, sinema bantları, altyazı, başlık kartları, atlama.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CineAudio } from "./audio.js";
import { loadSoldierBase } from "./world.js";

const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  sine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};
const lerp3 = (a, b, k) => new THREE.Vector3(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);

export class Cinema {
  constructor(game) {
    this.game = game;
    this.playing = false;
    this.subtitles = false;
    this.buildDom();
  }

  buildDom() {
    const el = document.createElement("div");
    el.id = "cine";
    el.hidden = true;
    el.innerHTML = `
      <canvas class="cnCanvas"></canvas>
      <div class="cnBar top"></div><div class="cnBar bot"></div>
      <div class="cnGrain"></div>
      <div class="cnCard"><small class="cnKick"></small><b class="cnTitle"></b><span class="cnSub"></span></div>
      <div class="cnSubs"><b class="cnWho"></b><span class="cnLine"></span></div>
      <div class="cnChap"></div>
      <div class="cnFade"></div>
      <button class="cnSkip" type="button" aria-label="Ara sahneyi atla"><span>ATLA</span><i><b></b></i><small>Basılı tut · Boşluk</small></button>
      <div class="cnLoad"><i></i><span>SAHNE HAZIRLANIYOR</span></div>`;
    document.body.appendChild(el);
    this.el = el;
    this.canvas = el.querySelector(".cnCanvas");
    this.$ = (s) => el.querySelector(s);
    // Atlama: basılı tut (yanlışlıkla geçilmesin), klavyede Boşluk/Enter/Esc
    const skip = this.$(".cnSkip");
    let hold = null;
    const startHold = (e) => {
      e.preventDefault();
      if (!this.playing) return;
      const t0 = performance.now();
      skip.classList.add("hold");
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / 650);
        skip.querySelector("b").style.width = `${k * 100}%`;
        if (k >= 1) {
          this.skip();
          endHold();
        } else hold = requestAnimationFrame(step);
      };
      hold = requestAnimationFrame(step);
    };
    const endHold = () => {
      cancelAnimationFrame(hold);
      skip.classList.remove("hold");
      skip.querySelector("b").style.width = "0";
    };
    skip.addEventListener("pointerdown", startHold);
    skip.addEventListener("pointerup", endHold);
    skip.addEventListener("pointerleave", endHold);
    el.addEventListener("pointerdown", (e) => {
      try {
        const c = this.game.audio?.ctx;
        if (c && c.state !== "running") c.resume();
      } catch {
        /* yok */
      }
      if (e.target === skip || skip.contains(e.target)) return;
      el.classList.add("showSkip");
      clearTimeout(this._skipT);
      this._skipT = setTimeout(() => el.classList.remove("showSkip"), 2500);
    });
    window.addEventListener(
      "keydown",
      (e) => {
        if (!this.playing) return;
        if (e.code === "Space" || e.code === "Enter" || e.code === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.skip();
        }
      },
      true
    );
    window.addEventListener("resize", () => this.resize());
  }

  quality() {
    const g = this.game;
    const q = g.settings?.quality;
    if (q === "low" || (g.isTouch && q !== "high" && q !== "ultra")) return "low";
    if (q === "medium") return "medium";
    return "high";
  }

  ensureRenderer() {
    if (this.renderer) return;
    const q = this.quality();
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: q !== "low", powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === "high" ? 1.5 : 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = q === "high";
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    this.q = q;
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = window.innerWidth,
      h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
  }

  // Test için: zamana atla (geçmiş ses işaretleri çalmadan işaretlenir)
  seek(t) {
    if (!this.s) return;
    this.t = t;
    for (const [ct, fn] of this.s.cues || []) if (ct < t) this.fired.add(fn);
  }

  skip() {
    if (!this.playing || this.skipping) return;
    this.skipping = true;
    this.finish(true);
  }

  // def: sahne tanımı (scenes.js) — { id, title, build(k) }
  async play(def) {
    if (this.playing) return;
    this.playing = true;
    this.skipping = false;
    this.ended = false;
    const g = this.game;
    const el = this.el;
    el.hidden = false;
    el.className = "";
    el.classList.add("loading");
    this.$(".cnCard").classList.remove("on");
    this.$(".cnSubs").classList.remove("on");
    this.$(".cnChap").classList.remove("on");
    this.$(".cnFade").style.opacity = "1";
    // oyunun kendi çizimini yavaşlat (iki 3B sahne aynı anda telefonu yormasın)
    this.prevCap = g.fpsCap;
    g.fpsCap = 6;
    try {
      g.input?.exitLock?.();
    } catch {
      /* yok */
    }
    try {
      g.audio?.stopMenuMusic?.();
    } catch {
      /* yok */
    }
    this.ensureRenderer();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 2500);
    this.scene = scene;
    this.camera = camera;
    this.resize();
    const audio = new CineAudio(g);
    this.audio = audio;
    let soldier = null;
    try {
      soldier = await loadSoldierBase();
    } catch (e) {
      console.warn("[cine] asker modeli yüklenemedi", e);
    }
    const k = { THREE, scene, camera, renderer: this.renderer, audio, soldier, quality: this.q, game: g };
    let s;
    try {
      s = await def.build(k);
    } catch (e) {
      console.error("[cine] sahne kurulamadı", e);
      this.cleanup();
      return;
    }
    this.s = s;
    // son işlem: parlama (yüksek ve orta kalitede)
    this.composer = null;
    if (this.q !== "low") {
      const comp = new EffectComposer(this.renderer);
      comp.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), s.bloom ?? 0.7, 0.6, 0.82);
      comp.addPass(bloom);
      comp.addPass(new OutputPass());
      this.composer = comp;
      this.resize();
    }
    this.renderer.toneMappingExposure = s.exposure ?? 1;
    // metal yüzeyler için yansıma ortamı (yoksa metaller kapkara görünür)
    try {
      if (!this.envTex) {
        const pm = new THREE.PMREMGenerator(this.renderer);
        this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
        this.envTex.userData.keep = true;
        pm.dispose();
      }
      scene.environment = this.envTex;
      scene.environmentIntensity = s.env ?? 0.45;
    } catch {
      /* yok */
    }
    // gölgelendiricileri önceden derle, ilk karede takılma olmasın
    try {
      this.applyShot(0);
      this.renderer.compile(scene, camera);
    } catch {
      /* yok */
    }
    el.classList.remove("loading");
    el.classList.add("bars");
    audio.start();
    this.fired = new Set();
    this.t = 0;
    this.last = performance.now();
    this.subIdx = -1;
    this.cardIdx = -1;
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.loop();
    });
  }

  applyShot(t) {
    const shots = this.s.shots || [];
    let sh = shots[0];
    for (const x of shots) if (t >= x.t) sh = x;
    if (!sh) return;
    const k = Math.min(1, Math.max(0, (t - sh.t) / sh.dur));
    const e = (ease[sh.ease || "inOut"] || ease.inOut)(k);
    const p = typeof sh.pos === "function" ? sh.pos(t, k) : lerp3(sh.from, sh.to || sh.from, e);
    const l = typeof sh.look === "function" ? sh.look(t, k) : lerp3(sh.lookFrom, sh.lookTo || sh.lookFrom, e);
    if (sh.shake) {
      const a = sh.shake * (typeof sh.shakeK === "function" ? sh.shakeK(k) : 1);
      p.x += (Math.sin(t * 37) + Math.sin(t * 23.3)) * 0.5 * a;
      p.y += (Math.sin(t * 41.7) + Math.sin(t * 19.1)) * 0.5 * a;
    }
    // el kamerası hafif salınım
    const hand = sh.hand ?? 0.03;
    p.x += Math.sin(t * 0.9) * hand;
    p.y += Math.sin(t * 1.3 + 1) * hand * 0.7;
    this.camera.position.copy(p);
    this.camera.lookAt(l);
    if (sh.roll) this.camera.rotateZ(typeof sh.roll === "function" ? sh.roll(k) : sh.roll);
    const fov = sh.fov2 != null ? sh.fov + (sh.fov2 - sh.fov) * e : sh.fov || 42;
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    if (sh !== this.curShot) {
      this.curShot = sh;
      // kesme anında kısa siyah geçiş (isteğe bağlı)
      if (sh.dip) this.dip();
    }
  }

  dip() {
    const f = this.$(".cnFade");
    f.style.transition = "none";
    f.style.opacity = "1";
    requestAnimationFrame(() => {
      f.style.transition = "opacity .5s";
      f.style.opacity = "0";
    });
  }

  loop() {
    if (!this.playing) return;
    this.raf = requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    const t = this.t;
    const s = this.s;
    // açılış kararması
    const fade = this.$(".cnFade");
    if (!this.ended) {
      const fin = s.fadeIn ?? 1.2;
      const fo = s.duration - t;
      let o = t < fin ? 1 - t / fin : 0;
      if (fo < 1.2) o = Math.max(o, 1 - fo / 1.2);
      if (!this.curShot?.dip || t > 0.6) fade.style.transition = "none";
      fade.style.opacity = String(Math.max(0, Math.min(1, o)));
    }
    for (const [ct, fn] of s.cues || []) {
      if (t >= ct && !this.fired.has(fn)) {
        this.fired.add(fn);
        try {
          fn(this.audio, this);
        } catch (e) {
          console.warn("[cine] işaret", e);
        }
      }
    }
    try {
      s.update?.(t, dt);
    } catch (e) {
      console.warn("[cine] güncelleme", e);
    }
    this.applyShot(t);
    this.updateText(t);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    if (t >= s.duration) this.finish(false);
  }

  updateText(t) {
    const s = this.s;
    // altyazı
    const subs = s.subs || [];
    let si = -1;
    for (let i = 0; i < subs.length; i++) if (t >= subs[i].t && t < subs[i].t + subs[i].dur) si = i;
    if (si !== this.subIdx) {
      this.subIdx = si;
      const box = this.$(".cnSubs");
      if (si < 0 || !this.subtitles) box.classList.remove("on");
      else {
        const x = subs[si];
        this.$(".cnWho").textContent = x.who || "";
        this.$(".cnWho").hidden = !x.who;
        this.$(".cnLine").textContent = x.text;
        box.classList.remove("on");
        void box.offsetWidth;
        box.classList.add("on");

      }
    }
    // başlık kartı
    const cards = s.cards || [];
    let ci = -1;
    for (let i = 0; i < cards.length; i++) if (t >= cards[i].t && t < cards[i].t + cards[i].dur) ci = i;
    if (ci !== this.cardIdx) {
      this.cardIdx = ci;
      const c = this.$(".cnCard");
      if (ci < 0) c.classList.remove("on");
      else {
        const x = cards[ci];
        this.$(".cnKick").textContent = x.kicker || "";
        this.$(".cnTitle").textContent = x.title || "";
        this.$(".cnSub").textContent = x.sub || "";
        c.className = `cnCard on ${x.style || ""}`;
      }
    }
    const chap = this.$(".cnChap");
    if (s.chapter && t > 0.6 && t < 5.5) {
      if (!chap.classList.contains("on")) {
        chap.textContent = s.chapter;
        chap.classList.add("on");
      }
    } else chap.classList.remove("on");
  }

  finish(skipped) {
    if (this.ended) return;
    this.ended = true;
    const fade = this.$(".cnFade");
    fade.style.transition = "opacity .45s";
    fade.style.opacity = "1";
    this.audio?.stop(skipped ? 0.5 : 1.4);
    try {
      this.game.radioVoice?.cancel();
    } catch {
      /* yok */
    }
    setTimeout(() => this.cleanup(), skipped ? 480 : 700);
  }

  cleanup() {
    cancelAnimationFrame(this.raf);
    this.playing = false;
    const g = this.game;
    g.fpsCap = this.prevCap ?? g.fpsCap;
    try {
      this.s?.dispose?.();
    } catch {
      /* yok */
    }
    if (this.scene) {
      this.scene.traverse((o) => {
        // Oyunla paylaşılan model parçaları (assets.js önbelleği) atılmaz; boyalı kopyanın yalnız malzemesi bizim
        if (o.userData.shared) return;
        if (o.userData.ownMaterialOnly) {
          o.material?.dispose?.();
          return;
        }
        if (o.geometry) o.geometry.dispose?.();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) {
            for (const v of Object.values(m)) if (v && v.isTexture && !v.userData?.keep) v.dispose?.();
            m.dispose?.();
          }
        }
      });
    }
    this.composer?.dispose?.();
    this.composer = null;
    this.scene = null;
    this.s = null;
    this.curShot = null;
    this.renderer?.renderLists?.dispose?.();
    this.el.classList.add("out");
    setTimeout(() => {
      this.el.hidden = true;
      this.el.className = "";
    }, 350);
    const r = this.resolve;
    this.resolve = null;
    r?.();
  }
}
