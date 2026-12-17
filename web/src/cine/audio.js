// Demir Şafak · sinematik ve gerilim sesleri (WebAudio ile üretilir, dosya gerektirmez).
// Oyunun kendi ses motorunun (game.audio) bağlamını ve ana kazancını kullanır: oyun sesi kapalıyken
// ya da ana ses kısıkken bunlar da kısılır.

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Synth {
  constructor(game) {
    this.game = game;
  }
  get audio() {
    return this.game.audio;
  }
  get ctx() {
    const a = this.audio;
    if (!a.ctx) a.init();
    return a.ctx;
  }
  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }
  ready() {
    try {
      this.audio.init();
      const c = this.audio.ctx;
      if (c && c.state !== "running") c.resume?.().catch?.(() => {});
    } catch {
      /* yok */
    }
    return !!this.audio.ctx;
  }
  // Oyunun ana kazancına bağlanan, kendi seviyesi olan bir veri yolu
  bus(level = 1) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.value = level;
    g.connect(this.audio.master || c.destination);
    return g;
  }
  noise() {
    if (this._noise) return this._noise;
    const c = this.ctx;
    const len = c.sampleRate * 3;
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        // Hafif kırmızı gürültü: daha "sinematik", daha az cızırtı
        const w = Math.random() * 2 - 1;
        last = last * 0.6 + w * 0.4;
        d[i] = last * 1.4;
      }
    }
    return (this._noise = b);
  }
  // Basit konvolüsyon yankısı (bir kez üretilir)
  reverb(out) {
    const c = this.ctx;
    if (!this._ir) {
      const len = c.sampleRate * 3.2;
      const ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      this._ir = ir;
    }
    const cv = c.createConvolver();
    cv.buffer = this._ir;
    const wet = c.createGain();
    wet.gain.value = 0.35;
    cv.connect(wet);
    wet.connect(out);
    return cv;
  }
  env(g, t, a, peak, d, hold = 0) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    if (hold) g.gain.setValueAtTime(Math.max(0.0002, peak), t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  }
  osc(type, f, t, dur, out, { detune = 0, gain = 0.2, a = 0.01, d = null, fEnd = null, hold = 0 } = {}) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (fEnd) o.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    o.detune.value = detune;
    const g = c.createGain();
    this.env(g, t, a, gain, d ?? Math.max(0.02, dur - a - hold), hold);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.1);
    return { o, g };
  }
  burst(t, dur, out, { type = "lowpass", f = 800, fEnd = null, q = 0.8, gain = 0.4, a = 0.005, rate = 1 } = {}) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noise();
    s.playbackRate.value = rate;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(f, t);
    if (fEnd) fl.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    fl.Q.value = q;
    const g = c.createGain();
    this.env(g, t, a, gain, Math.max(0.02, dur - a));
    s.connect(fl);
    fl.connect(g);
    g.connect(out);
    s.start(t, Math.random() * 2);
    s.stop(t + dur + 0.1);
    return g;
  }

  // ——— Sinematik "kelime dağarcığı" ———
  // Derin, yırtıcı pirinç benzeri vuruş (film fragmanı "braam"ı)
  braam(t, out, { root = 36, dur = 4.5, gain = 0.32 } = {}) {
    const c = this.ctx;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 4;
    lp.frequency.setValueAtTime(200, t);
    lp.frequency.exponentialRampToValueAtTime(2800, t + 0.3);
    lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = c.createGain();
    this.env(g, t, 0.06, gain, dur - 0.5, 0.4);
    lp.connect(g);
    g.connect(out);
    // küçük hoparlörde de duyulsun: kök sesin iki oktav üstü ve beşlisi de çalar
    for (const [n, det] of [[root, -9], [root + 12, 7], [root + 12, -6], [root + 19, -4], [root + 24, 5], [root + 24, -8], [root + 31, 3]]) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = midi(n);
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    this.boom(t, out, 0.9);
  }
  // Alt frekans darbe + toz
  boom(t, out, gain = 0.8) {
    this.osc("sine", 70, t, 1.6, out, { fEnd: 28, gain, a: 0.004 });
    this.osc("triangle", 190, t, 0.5, out, { fEnd: 80, gain: gain * 0.55, a: 0.002 });
    this.burst(t, 1.2, out, { f: 1400, fEnd: 120, gain: gain * 0.6, a: 0.002 });
  }
  hit(t, out, gain = 0.6) {
    this.boom(t, out, gain);
    this.burst(t, 0.35, out, { type: "bandpass", f: 2500, q: 0.6, gain: gain * 0.35, a: 0.001 });
    this.osc("triangle", 160, t, 0.4, out, { fEnd: 50, gain: gain * 0.5, a: 0.002 });
  }
  // Yükselen gerilim (gürültü süpürmesi + glissando)
  riser(t, dur, out, gain = 0.25) {
    this.burst(t, dur, out, { type: "bandpass", f: 300, fEnd: 6000, q: 3, gain, a: dur * 0.9 });
    this.osc("sawtooth", 110, t, dur, out, { fEnd: 880, gain: gain * 0.35, a: dur * 0.9, d: 0.08 });
  }
  whoosh(t, out, gain = 0.3, dur = 1.2) {
    this.burst(t, dur, out, { type: "bandpass", f: 400, fEnd: 2400, q: 1.5, gain, a: dur * 0.45 });
  }
  // Uzun pad: akor notaları
  pad(t, dur, notes, out, { gain = 0.08, cutoff = 900, type = "sawtooth", a = 2.5 } = {}) {
    const c = this.ctx;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = cutoff;
    lp.Q.value = 0.7;
    const g = c.createGain();
    this.env(g, t, a, gain, Math.max(1, dur * 0.35), Math.max(0, dur - a - dur * 0.35));
    lp.connect(g);
    g.connect(out);
    const all = [...notes];
    for (const n of notes) if (n < 52) all.push(n + 12);
    lp.frequency.value = Math.max(cutoff, 1300);
    for (const n of all)
      for (const det of [-7, 6]) {
        const o = c.createOscillator();
        o.type = type;
        o.frequency.value = midi(n);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.2);
      }
    return g;
  }
  // Ritmik ostinato: düşük teller + davul
  pulse(t, dur, out, { bpm = 120, root = 38, gain = 0.12, drums = true } = {}) {
    const step = 60 / bpm / 2;
    const pat = [0, 0, 12, 0, 3, 0, 12, 7];
    let i = 0;
    for (let x = t; x < t + dur; x += step, i++) {
      this.osc("sawtooth", midi(root + pat[i % 8]), x, step * 0.9, out, { gain, a: 0.005, d: step * 0.8 });
      this.osc("square", midi(root + 24 + pat[i % 8]), x, step * 0.6, out, { gain: gain * 0.35, a: 0.004, d: step * 0.5 });
      if (drums && i % 4 === 0) this.tom(x, out, 0.5);
      if (drums && i % 8 === 6) this.tom(x, out, 0.35, 90);
    }
  }
  tom(t, out, gain = 0.5, f = 120) {
    this.osc("sine", f, t, 0.5, out, { fEnd: f * 0.45, gain, a: 0.002 });
    this.osc("triangle", f * 2.2, t, 0.25, out, { fEnd: f, gain: gain * 0.5, a: 0.002 });
    this.burst(t, 0.12, out, { type: "bandpass", f: 2200, q: 0.8, gain: gain * 0.45, a: 0.001 });
  }
  // Kalp atışı
  heartbeat(t, out, gain = 0.5) {
    this.osc("sine", 58, t, 0.25, out, { fEnd: 40, gain, a: 0.004 });
    this.osc("triangle", 140, t, 0.12, out, { fEnd: 70, gain: gain * 0.5, a: 0.003 });
    this.osc("sine", 52, t + 0.22, 0.25, out, { fEnd: 36, gain: gain * 0.75, a: 0.004 });
    this.osc("triangle", 120, t + 0.22, 0.12, out, { fEnd: 60, gain: gain * 0.4, a: 0.003 });
  }
  // Telsiz bip ve cızırtı (altyazı satırı açılırken)
  radioChirp(t, out, gain = 0.12) {
    this.osc("square", 1850, t, 0.06, out, { gain: gain * 0.5, a: 0.002 });
    this.burst(t + 0.02, 0.18, out, { type: "bandpass", f: 2200, q: 1.2, gain: gain * 0.6, a: 0.003 });
  }
  // Metal kapı: hidrolik tıslama + çarpma
  door(t, out, gain = 0.5) {
    this.burst(t, 1.4, out, { type: "highpass", f: 2500, fEnd: 900, gain: gain * 0.35, a: 0.05 });
    this.osc("sawtooth", 55, t + 0.1, 1.2, out, { fEnd: 42, gain: gain * 0.25, a: 0.2 });
    this.hit(t + 1.35, out, gain * 0.7);
  }
  // Ayak sesleri (manga yürüyüşü)
  steps(t, dur, out, { rate = 1.9, gain = 0.12, metal = false } = {}) {
    for (let x = t; x < t + dur; x += 1 / rate + rnd(-0.03, 0.03)) {
      this.burst(x, 0.09, out, { type: "bandpass", f: metal ? 1800 : 700, q: metal ? 4 : 1, gain: gain * rnd(0.7, 1), a: 0.002 });
      if (metal) this.osc("triangle", rnd(320, 380), x, 0.12, out, { gain: gain * 0.25, a: 0.001 });
    }
  }
  // Döngüsel sesler (pervane, motor, rüzgâr) — durdurma işleviyle döner
  loop(kind, out, gain = 0.3) {
    const c = this.ctx;
    const nodes = [];
    const g = c.createGain();
    g.gain.value = 0.0001;
    g.connect(out);
    const src = c.createBufferSource();
    src.buffer = this.noise();
    src.loop = true;
    const f = c.createBiquadFilter();
    src.connect(f);
    nodes.push(src);
    if (kind === "rotor") {
      f.type = "lowpass";
      f.frequency.value = 1600;
      const am = c.createGain();
      am.gain.value = 0.5;
      const lfo = c.createOscillator();
      lfo.type = "square";
      lfo.frequency.value = 17;
      const lg = c.createGain();
      lg.gain.value = 0.5;
      lfo.connect(lg);
      lg.connect(am.gain);
      f.connect(am);
      am.connect(g);
      const thump = c.createOscillator();
      thump.type = "sine";
      thump.frequency.value = 48;
      const tg = c.createGain();
      tg.gain.value = 0.35;
      thump.connect(tg);
      lg.connect(tg.gain);
      tg.connect(g);
      lfo.start();
      thump.start();
      nodes.push(lfo, thump);
    } else if (kind === "engine") {
      f.type = "lowpass";
      f.frequency.value = 300;
      f.connect(g);
      for (const [fr, gg] of [[41, 0.5], [82.5, 0.25], [123, 0.12]]) {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = fr;
        const og = c.createGain();
        og.gain.value = gg;
        const lp = c.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 220;
        o.connect(lp);
        lp.connect(og);
        og.connect(g);
        o.start();
        nodes.push(o);
      }
      const roar = c.createBiquadFilter();
      roar.type = "bandpass";
      roar.frequency.value = 900;
      roar.Q.value = 0.7;
      const rg = c.createGain();
      rg.gain.value = 0.9;
      src.connect(roar);
      roar.connect(rg);
      rg.connect(g);
      this._engineFilter = f;
    } else if (kind === "wind") {
      f.type = "bandpass";
      f.frequency.value = 900;
      f.Q.value = 0.5;
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.12;
      const lg = c.createGain();
      lg.gain.value = 250;
      lfo.connect(lg);
      lg.connect(f.frequency);
      lfo.start();
      nodes.push(lfo);
      f.connect(g);
    } else if (kind === "hum") {
      f.type = "lowpass";
      f.frequency.value = 700;
      f.connect(g);
      for (const fr of [50, 100, 150.4, 300.5, 601]) {
        const o = c.createOscillator();
        o.type = "sine";
        o.frequency.value = fr;
        const og = c.createGain();
        og.gain.value = fr === 50 ? 0.4 : fr > 200 ? 0.05 : 0.12;
        o.connect(og);
        og.connect(g);
        o.start();
        nodes.push(o);
      }
    } else {
      f.type = "lowpass";
      f.frequency.value = 800;
      f.connect(g);
    }
    src.start();
    const t = c.currentTime;
    g.gain.exponentialRampToValueAtTime(gain, t + 1.2);
    return {
      gain: g,
      filter: f,
      set(v, time = 0.6) {
        const n = c.currentTime;
        g.gain.cancelScheduledValues(n);
        g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), n);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), n + time);
      },
      stop(time = 0.8) {
        const n = c.currentTime;
        g.gain.cancelScheduledValues(n);
        g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), n);
        g.gain.exponentialRampToValueAtTime(0.0001, n + time);
        for (const x of nodes) {
          try {
            x.stop(n + time + 0.05);
          } catch {
            /* yok */
          }
        }
      },
    };
  }
}

// ——— Ara sahne müziği: sahne betiğindeki işaretleri zamanında çalar ———
export class CineAudio extends Synth {
  constructor(game) {
    super(game);
    this.loops = [];
  }
  start() {
    if (!this.ready()) return false;
    const c = this.ctx;
    // Sinematik sesi biraz daha yüksek: ana karışımın sıkıştırıcısı zaten var
    const amb = this.game.settings?.ambientVolume ?? 0.6;
    this.out = this.bus(0.8 + amb * 0.6);
    this.music = c.createGain();
    this.music.gain.value = 1;
    this.music.connect(this.out);
    this.verb = this.reverb(this.out);
    this.music.connect(this.verb);
    this.fx = c.createGain();
    this.fx.connect(this.out);
    this.fx.connect(this.verb);
    this.t0 = c.currentTime;
    return true;
  }
  at(sec) {
    return this.t0 + sec;
  }
  loopOn(kind, gain) {
    const l = this.loop(kind, this.fx, gain);
    this.loops.push(l);
    return l;
  }
  stop(fade = 1.2) {
    if (!this.out) return;
    const c = this.ctx;
    const n = c.currentTime;
    for (const l of this.loops) l.stop(fade);
    this.loops.length = 0;
    this.out.gain.cancelScheduledValues(n);
    this.out.gain.setValueAtTime(this.out.gain.value, n);
    this.out.gain.linearRampToValueAtTime(0, n + fade);
    const o = this.out;
    setTimeout(() => {
      try {
        o.disconnect();
      } catch {
        /* yok */
      }
    }, fade * 1000 + 600);
    this.out = null;
  }
}

// ——— Lobi teması: yavaş, evrilen, sinematik bir pad ve uzak vuruşlar ———
export class LobbyTheme extends Synth {
  constructor(game) {
    super(game);
    this.on = false;
  }
  start() {
    if (this.on || !this.ready()) return;
    this.on = true;
    const c = this.ctx;
    const amb = this.game.settings?.ambientVolume ?? 0.6;
    this.out = this.bus(0.0001);
    this.out.gain.exponentialRampToValueAtTime(0.45 + amb * 0.55, c.currentTime + 4);
    this.verb = this.reverb(this.out);
    this.dry = c.createGain();
    this.dry.connect(this.out);
    this.dry.connect(this.verb);
    // Akor dizisi: Re minör çevresinde karanlık, umutlu bir yürüyüş
    this.prog = [
      [38, 50, 53, 57],
      [34, 46, 53, 58],
      [36, 48, 52, 55],
      [33, 45, 52, 57],
    ];
    this.i = 0;
    this.next = c.currentTime + 0.2;
    this.timer = setInterval(() => this.tick(), 400);
    this.tick();
  }
  tick() {
    if (!this.on) return;
    const c = this.ctx;
    while (this.next < c.currentTime + 1.2) {
      const ch = this.prog[this.i % this.prog.length];
      const bar = 8;
      this.pad(this.next, bar + 2, ch, this.dry, { gain: 0.05, cutoff: 700 + 300 * Math.sin(this.i * 0.7), a: 3 });
      this.pad(this.next, bar + 2, [ch[0] - 12], this.dry, { gain: 0.06, cutoff: 260, type: "triangle", a: 2 });
      // uzak davul ve tek nota piyano benzeri çan
      if (this.i % 2 === 1) {
        this.tom(this.next + 4, this.dry, 0.18, 70);
        this.tom(this.next + 4.5, this.dry, 0.12, 70);
      }
      const bell = ch[3] + 12;
      this.osc("sine", midi(bell), this.next + 1, 4, this.dry, { gain: 0.03, a: 0.01, d: 3.8 });
      this.osc("sine", midi(bell + 7), this.next + 5, 3, this.dry, { gain: 0.02, a: 0.01, d: 2.8 });
      this.i++;
      this.next += bar;
    }
  }
  stop() {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.timer);
    const c = this.ctx;
    const n = c.currentTime;
    const o = this.out;
    o.gain.cancelScheduledValues(n);
    o.gain.setValueAtTime(Math.max(0.0001, o.gain.value), n);
    o.gain.exponentialRampToValueAtTime(0.0001, n + 1.5);
    setTimeout(() => {
      try {
        o.disconnect();
      } catch {
        /* yok */
      }
    }, 2200);
  }
}

// ——— Oyun içi gerilim müziği: çatışmadaki düşman sayısına, sağlığa ve göreve göre katmanlar ———
export class TensionMusic extends Synth {
  constructor(game) {
    super(game);
    this.active = false;
    this.level = 0; // 0 sakin · 1 gerginlik · 2 çatışma · 3 yoğun
    this.smooth = 0;
    this.combatSince = -1;
    this.calmSince = 0;
    this.enabled = true;
  }
  ensure() {
    if (this.out || !this.ready()) return !!this.out;
    const c = this.ctx;
    this.out = this.bus(0.0001);
    this.verb = this.reverb(this.out);
    this.dry = c.createGain();
    this.dry.connect(this.out);
    this.dry.connect(this.verb);
    // Sürekli katman: düşük drone (keşif gerginliği)
    this.drone = this.loop("hum", this.dry, 0.0001);
    this.wind = this.loop("wind", this.dry, 0.0001);
    this.nextBar = c.currentTime + 0.5;
    this.bar = 0;
    this.nextBeat = 0;
    return true;
  }
  vol() {
    const s = this.game.settings || {};
    return (s.ambientVolume ?? 0.6) * 0.9;
  }
  update(dt) {
    const g = this.game;
    const playing = g.state === "playing" && g.mode === "mission" && !g.net;
    const paused = g.state === "paused";
    if (!this.enabled || (!playing && !paused)) {
      if (this.active) this.fadeOut();
      return;
    }
    if (!this.ensure()) return;
    const c = this.ctx;
    if (!this.active) {
      this.active = true;
      this.level = 0;
      this.smooth = 0;
    }
    // Durum okuma
    let combat = 0;
    try {
      combat = g.enemies?.inCombatCount?.() || 0;
    } catch {
      /* yok */
    }
    const hp = g.player?.health ? g.player.health.hp / (g.player.health.max || 100) : 1;
    const downed = !!g.player?.downed || document.getElementById("downed")?.hidden === false;
    const obj = g.mission?.current;
    const defend = !!obj && /^(defend|board)$/.test(String(obj.id || ""));
    let target = combat >= 5 ? 3 : combat >= 2 ? 2 : combat >= 1 ? 1.5 : 0.4;
    if (defend) target = Math.max(target, 2.2);
    if (hp < 0.35 || downed) target = Math.max(target, 2);
    if (paused) target = 0.2;
    // Çatışmaya giriş anı: vurgu
    const t = c.currentTime;
    if (combat > 0 && this.combatSince < 0) {
      this.combatSince = t;
      if (t - (this.lastStinger || 0) > 20 && !paused) {
        this.lastStinger = t;
        this.braam(t + 0.05, this.dry, { root: 33, dur: 3.5, gain: 0.16 * this.vol() + 0.05 });
      }
    }
    if (combat === 0 && this.combatSince >= 0) {
      this.combatSince = -1;
      this.calmSince = t;
    }
    const k = target > this.smooth ? 1.6 : 0.35; // hızlı yüksel, yavaş in
    this.smooth += (target - this.smooth) * Math.min(1, dt * k);
    const s = this.smooth;
    const v = this.vol();
    this.out.gain.setTargetAtTime(Math.max(0.0001, (paused ? 0.5 : 1.4) * v + 0.1), t, 0.5);
    this.drone.set(0.05 + 0.06 * Math.min(1, s), 0.5);
    this.drone.filter.frequency.setTargetAtTime(140 + s * 120, t, 0.8);
    this.wind.set(0.03 + 0.02 * (1 - Math.min(1, s / 2)), 1);
    // Ritmik katmanlar ölçü ölçü planlanır
    while (this.nextBar < t + 0.6) {
      const bt = this.nextBar;
      const bpm = 96 + Math.round(clamp(s, 0, 3) * 12);
      const barLen = (60 / bpm) * 4;
      const roots = [33, 33, 34, 31];
      const root = roots[this.bar % 4];
      if (s > 1.2 && !paused) {
        this.pulse(bt, barLen, this.dry, { bpm, root, gain: 0.04 + 0.035 * Math.min(1.5, s - 1.2), drums: s > 1.7 });
      }
      if (s > 2.4 && !paused) {
        // Yoğun çatışma: yüksek tremolo teller
        for (let x = 0; x < barLen; x += 60 / bpm / 4) this.osc("sawtooth", midi(root + 31), bt + x, 0.07, this.dry, { gain: 0.012, a: 0.004 });
        if (this.bar % 4 === 3) this.riser(bt + barLen * 0.5, barLen * 0.5, this.dry, 0.06);
      }
      if (s > 0.3) {
        // Her zaman: uzun pad, gerilimde kromatik
        const ch = s > 1.2 ? [root + 12, root + 15, root + 18] : [root + 12, root + 19, root + 24];
        this.pad(bt, barLen + 0.5, ch, this.dry, { gain: 0.018 + 0.01 * Math.min(1, s), cutoff: 500 + s * 250, a: 1.2 });
      }
      // Düşük sağlık: kalp atışı
      if ((hp < 0.35 || downed) && !paused) for (let x = 0; x < barLen; x += 0.85) this.heartbeat(bt + x, this.dry, 0.35);
      this.bar++;
      this.nextBar += barLen;
    }
  }
  // Hedef tamamlanınca kısa çözülme akoru
  resolve() {
    if (!this.out) return;
    const t = this.ctx.currentTime + 0.05;
    this.pad(t, 4, [45, 52, 57, 61], this.dry, { gain: 0.05, cutoff: 1400, a: 0.3, type: "triangle" });
    this.osc("sine", midi(81), t + 0.1, 2.5, this.dry, { gain: 0.03, a: 0.01 });
  }
  fadeOut() {
    this.active = false;
    this.combatSince = -1;
    if (!this.out) return;
    const c = this.ctx;
    const n = c.currentTime;
    const o = this.out;
    o.gain.cancelScheduledValues(n);
    o.gain.setValueAtTime(Math.max(0.0001, o.gain.value), n);
    o.gain.exponentialRampToValueAtTime(0.0001, n + 1.5);
    const d = this.drone,
      w = this.wind;
    setTimeout(() => {
      d.stop(0.1);
      w.stop(0.1);
      try {
        o.disconnect();
      } catch {
        /* yok */
      }
    }, 1800);
    this.out = null;
  }
}
