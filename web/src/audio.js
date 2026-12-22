// Web Audio ile sentezlenen tüm sesler: silahlar, adımlar, çarpmalar, patlamalar, arayüz, ortam.
// Harici ses dosyası yok. Ses sınıfı hiyerarşisi: master > sfx / ambient / ui.
import { clamp, rand } from './util.js';
import { RADIO_VOICE, ROOM } from './config.js';

export class Audio {
  constructor() {
    this.ctx = null;
    this.voices = 0;
    this.maxVoices = 28;
    this.listener = { x: 0, y: 0, z: 0, yaw: 0 };
    this.volumes = { master: 0.8, sfx: 1, ambient: 0.6, ui: 0.8, radio: 1 };
    this.hissSrc = null;
  }

  init() {
    if (this.ctx) {
      // iOS arka plandan dönünce ya da aramadan sonra 'interrupted', diğerleri 'suspended' bırakır
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume?.().catch?.(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // iOS 17+: telefonun sessiz tuşu açıkken de oyun sesi çalsın (Web Audio varsayılanda sessiz tuşa uyar)
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch {
      /* desteklenmiyor */
    }
    this.ctx = new AC();
    const ctx = this.ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.knee.value = 10;
    this.comp.ratio.value = 5;
    this.comp.attack.value = 0.002;
    this.comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);
    // Efekt ve ortam sesi boğuklaştırıcıdan geçer (yere düşünce kısılır); arayüz ve telsiz net kalır
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.muffle.connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.muffle);
    this.amb = ctx.createGain();
    this.amb.connect(this.muffle);
    this.ui = ctx.createGain();
    this.ui.connect(this.master);
    // Sesli telsizin cızırtısı ana sesi atlar (oyun sesi kapalıyken de telsiz duyulur; radioVoice.js)
    this.radioBus = ctx.createGain();
    this.radioBus.connect(this.comp);
    // Kısa "yankı": dış mekân slapback'i için geri beslemeli gecikme
    this.verbIn = ctx.createGain();
    this.verbIn.gain.value = 0.35;
    const d1 = ctx.createDelay(1);
    d1.delayTime.value = 0.11;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    this.verbIn.connect(d1);
    d1.connect(lp);
    lp.connect(fb);
    fb.connect(d1);
    lp.connect(this.sfx);
    // Gerçek yankı (evrişim): atış ve patlama kuyrukları açık alanda uzun, seyrek; iç mekânda kısa, yoğun.
    // Darbe tepkisi kodla üretilir (dosya yok); oda değişince (indoor.js → setRoom) ıslak oran yumuşakça kayar
    this.reverbOut = ctx.createGain();
    this.reverbOut.gain.value = ROOM.outdoor.wet;
    this.reverbOut.connect(this.sfx);
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this.impulse(ROOM.outdoor);
    this.convolver.connect(this.reverbOut);
    this.verbIn.connect(this.convolver);
    this.room = 'outdoor';
    // Paylaşılan beyaz gürültü tamponu
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
  }

  // Yankı darbe tepkisi: stereo, üstel sönen gürültü; erken yansımalar ve tiz sönümü (hava emilimi)
  impulse(R) {
    const ctx = this.ctx;
    const len = Math.max(1, Math.floor(ctx.sampleRate * R.time));
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        const n = Math.random() * 2 - 1;
        // Tek kutuplu alçak geçiren: kuyruk ilerledikçe kararır
        const a = R.damp + (1 - R.damp) * (1 - k);
        lp = lp + a * (n - lp);
        d[i] = lp * Math.pow(1 - k, R.decay);
      }
      for (const [at, g] of R.early) {
        const j = Math.floor((at + (ch ? 0.003 : 0)) * ctx.sampleRate);
        if (j < len) d[j] += g * (ch ? 0.9 : 1);
      }
    }
    return buf;
  }

  // İç mekân / açık alan (indoor.js her karede söyler; değişince darbe tepkisi yeniden kurulur)
  setRoom(room) {
    if (!this.ctx || room === this.room) return;
    this.room = room;
    const R = ROOM[room] || ROOM.outdoor;
    this.convolver.buffer = this.impulse(R);
    this.reverbOut.gain.setTargetAtTime(R.wet, this.now, 0.15);
  }

  // Ses ancak bir dokunuşun/tıklamanın/tuşun içinde başlar: oyun her etkileşimde çağırır (main.js). İlk seferde
  // tek örneklik sessiz ses çalınır (eski iOS'ta bağlamın kilidi böyle açılır)
  unlock() {
    this.init();
    if (!this.ctx || this.primed) return;
    this.primed = true;
    const src = this.ctx.createBufferSource();
    src.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
    src.connect(this.ctx.destination);
    src.start(0);
  }

  setVolumes(v) {
    Object.assign(this.volumes, v);
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.volumes.master;
    this.sfx.gain.value = this.volumes.sfx;
    this.amb.gain.value = this.volumes.ambient;
    this.ui.gain.value = this.volumes.ui;
    this.radioBus.gain.value = this.volumes.radio;
  }

  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  setListener(x, y, z, yaw) {
    if (!Number.isFinite(x + y + z + yaw)) return;
    const L = this.listener;
    L.x = x;
    L.y = y;
    L.z = z;
    L.yaw = yaw;
  }

  // Konumdan kazanç ve stereo pan hesapla.
  spatial(pos, refDist = 6, maxDist = 120) {
    if (!pos) return { gain: 1, pan: 0, dist: 0 };
    const L = this.listener;
    const dx = pos.x - L.x;
    const dz = pos.z - L.z;
    const dy = pos.y - L.y;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // Bozuk konum (NaN) sessiz geçer: Web Audio sonlu olmayan değerde hata fırlatır, ses oyunu durdurmamalı
    if (!Number.isFinite(dist)) return { gain: 0, pan: 0, dist: 0 };
    // Dinleyicinin sağ vektörü: yaw=0 → +X
    const rx = Math.cos(L.yaw);
    const rz = -Math.sin(L.yaw);
    const pan = dist > 0.5 ? clamp((dx * rx + dz * rz) / dist, -1, 1) * 0.85 : 0;
    const gain = dist <= refDist ? 1 : Math.max(0, refDist / dist) * (1 - clamp((dist - maxDist) / 20, 0, 1));
    return { gain, pan, dist };
  }

  out(pan, bus) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(bus || this.sfx);
    } else g.connect(bus || this.sfx);
    return g;
  }

  voice(dur) {
    if (this.voices >= this.maxVoices) return false;
    this.voices++;
    setTimeout(() => this.voices--, dur * 1000 + 50);
    return true;
  }

  noiseBurst(dest, t, dur, { type = 'bandpass', freq = 1000, q = 1, gain = 1, attack = 0.001, freqEnd = null, rate = 1 } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
    return g;
  }

  tone(dest, t, dur, { type = 'sine', freq = 440, freqEnd = null, gain = 0.5, attack = 0.002 } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return g;
  }

  // Silah atışı. profile: rifle/pistol/shotgun/enemyRifle/enemyShotgun/enemyLmg/sniper
  gunshot(profile, pos = null) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 8, 220);
    if (sp.gain < 0.01) return;
    if (!this.voice(0.8)) return;
    const P = GUN_PROFILES[profile] || GUN_PROFILES.rifle;
    // Uzak atışlar: ses hızı gecikmesi, tiz kaybı
    const far = clamp(sp.dist / 90, 0, 1);
    const t = this.now + (pos ? Math.min(0.4, sp.dist / 343) : 0);
    const dest = this.out(sp.pan);
    dest.gain.value = sp.gain * P.vol;
    const crackGain = (1 - far * 0.85) * P.crack;
    if (crackGain > 0.02)
      this.noiseBurst(dest, t, P.crackDur, { type: 'highpass', freq: P.crackFreq * rand(0.9, 1.1), q: 0.7, gain: crackGain });
    this.noiseBurst(dest, t, P.bodyDur, {
      type: 'lowpass', freq: (P.bodyFreq * (1 - far * 0.6)) * rand(0.9, 1.1), freqEnd: 200, q: 1.2, gain: P.body,
    });
    this.tone(dest, t, P.thumpDur, { type: 'sine', freq: P.thump, freqEnd: 38, gain: P.thumpGain * (1 - far * 0.5) });
    const tail = this.noiseBurst(dest, t + 0.01, P.tail * (1 + far), { type: 'lowpass', freq: 700 - far * 300, gain: P.tailGain, attack: 0.02 });
    tail.connect(this.verbIn);
    if (P.mech && !pos) this.noiseBurst(dest, t + 0.03, 0.03, { type: 'bandpass', freq: 3500, q: 4, gain: P.mech });
    // Oyuncunun kendi atışı: göğse vuran alçak "punch" (yakın mikrofon hissi) ve yankıya güçlü gönderim
    if (!pos) {
      this.tone(dest, t, 0.07, { type: 'sine', freq: P.thump * 0.6, freqEnd: 30, gain: P.thumpGain * 0.55, attack: 0.001 });
      const send = this.noiseBurst(dest, t, 0.05, { type: 'bandpass', freq: 1200, q: 0.8, gain: P.body * 0.5 });
      send.connect(this.verbIn);
    }
  }

  // Oyuncunun yanından geçen mermi vızıltısı
  whiz(pan = 0) {
    if (!this.ctx || !this.voice(0.2)) return;
    const t = this.now;
    const dest = this.out(pan);
    dest.gain.value = 0.55;
    // Ses üstü mermi: önce keskin "çat" (şok dalgası), ardından vızıltı
    this.noiseBurst(dest, t, 0.012, { type: 'highpass', freq: 4500, gain: 1.1, attack: 0.0005 });
    this.tone(dest, t, 0.02, { type: 'square', freq: 2600, freqEnd: 1800, gain: 0.12, attack: 0.0005 });
    this.noiseBurst(dest, t + 0.005, 0.14, { type: 'bandpass', freq: 5200, freqEnd: 1200, q: 3, gain: 0.8, attack: 0.01 });
    this.noiseBurst(dest, t, 0.03, { type: 'highpass', freq: 3000, gain: 0.5 });
  }

  // Suya düşme / suya isabet: çarpma "şap"ı, köpük hışırtısı, kabarcıklar
  splash(pos, big = 1) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 6, 120);
    if (sp.gain < 0.02 || !this.voice(1.2)) return;
    const t = this.now;
    const dest = this.out(sp.pan);
    dest.gain.value = sp.gain * 0.8 * big;
    this.noiseBurst(dest, t, 0.08, { type: 'lowpass', freq: 900, gain: 1, attack: 0.002 });
    this.tone(dest, t, 0.18, { freq: 120, freqEnd: 50, gain: 0.7 });
    this.noiseBurst(dest, t + 0.02, 0.9 * big, { type: 'bandpass', freq: 2800, freqEnd: 900, q: 0.7, gain: 0.55, attack: 0.03 });
    for (let i = 0; i < 6; i++) this.tone(dest, t + 0.15 + Math.random() * 0.6, 0.05, { freq: rand(500, 1400), freqEnd: rand(1500, 2600), gain: 0.08 });
  }

  // Düşen beden: yumuşak, ağır gümleme + teçhizat şıkırtısı
  bodyFall(pos) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 3, 35);
    if (sp.gain < 0.04 || !this.voice(0.5)) return;
    const t = this.now;
    const dest = this.out(sp.pan);
    dest.gain.value = sp.gain * 0.7;
    this.noiseBurst(dest, t, 0.16, { type: 'lowpass', freq: 260, gain: 0.9, attack: 0.004 });
    this.tone(dest, t, 0.14, { freq: 85, freqEnd: 45, gain: 0.6 });
    this.noiseBurst(dest, t + 0.12, 0.1, { type: 'lowpass', freq: 220, gain: 0.5 });
    this.noiseBurst(dest, t + 0.05, 0.05, { type: 'bandpass', freq: rand(2200, 3200), q: 4, gain: 0.25 });
  }

  impact(surface, pos) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 3, 50);
    if (sp.gain < 0.03 || !this.voice(0.3)) return;
    const t = this.now;
    const dest = this.out(sp.pan);
    dest.gain.value = sp.gain * 0.6;
    switch (surface) {
      case 'metal':
        this.tone(dest, t, 0.25, { type: 'triangle', freq: rand(1800, 3200), freqEnd: rand(1200, 2000), gain: 0.35 });
        this.noiseBurst(dest, t, 0.05, { type: 'highpass', freq: 3000, gain: 0.6 });
        break;
      case 'wood':
        this.noiseBurst(dest, t, 0.08, { type: 'bandpass', freq: 600, q: 2, gain: 0.8 });
        this.tone(dest, t, 0.06, { freq: 220, freqEnd: 120, gain: 0.4 });
        break;
      case 'glass':
        // Kırılan cam: tiz çınlamalar + dökülen parçalar
        this.noiseBurst(dest, t, 0.05, { type: 'highpass', freq: 5000, gain: 0.8 });
        for (let i = 0; i < 5; i++) this.tone(dest, t + Math.random() * 0.25, 0.12, { type: 'triangle', freq: rand(3200, 6400), gain: 0.12 });
        break;
      case 'water':
        this.noiseBurst(dest, t, 0.18, { type: 'bandpass', freq: 1600, freqEnd: 700, q: 0.8, gain: 0.7, attack: 0.004 });
        this.tone(dest, t + 0.03, 0.06, { freq: rand(700, 1100), freqEnd: rand(1600, 2200), gain: 0.12 });
        break;
      case 'flesh':
        this.noiseBurst(dest, t, 0.09, { type: 'lowpass', freq: 500, gain: 0.9 });
        this.tone(dest, t, 0.08, { freq: 140, freqEnd: 60, gain: 0.6 });
        break;
      default:
        this.noiseBurst(dest, t, 0.07, { type: 'bandpass', freq: rand(1400, 2400), q: 1.2, gain: 0.7 });
        this.noiseBurst(dest, t, 0.12, { type: 'lowpass', freq: 400, gain: 0.3, attack: 0.01 });
    }
  }

  footstep(surface, intensity = 1, pos = null) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 2, 30);
    if (sp.gain < 0.03 || !this.voice(0.2)) return;
    const t = this.now;
    const dest = this.out(sp.pan);
    dest.gain.value = sp.gain * intensity * 0.45;
    switch (surface) {
      case 'metal':
        this.noiseBurst(dest, t, 0.09, { type: 'bandpass', freq: rand(900, 1300), q: 6, gain: 0.8 });
        this.tone(dest, t, 0.12, { type: 'triangle', freq: rand(300, 380), gain: 0.2 });
        break;
      case 'wood':
        this.noiseBurst(dest, t, 0.07, { type: 'lowpass', freq: 700, gain: 0.9 });
        this.tone(dest, t, 0.06, { freq: 110, gain: 0.35 });
        break;
      case 'concrete':
        this.noiseBurst(dest, t, 0.05, { type: 'bandpass', freq: rand(1800, 2600), q: 1.5, gain: 0.7 });
        this.noiseBurst(dest, t, 0.06, { type: 'lowpass', freq: 300, gain: 0.5 });
        break;
      default:
        // kum: hışırtılı ezilme
        this.noiseBurst(dest, t, 0.13, { type: 'bandpass', freq: rand(2500, 3800), q: 0.8, gain: 0.45, attack: 0.015 });
        this.noiseBurst(dest, t, 0.07, { type: 'lowpass', freq: 260, gain: 0.5 });
    }
  }

  // Yüzüstü: yere yatış (göğüs + silahın yere değişi), kalkış ve sürünme hışırtısı (kumaş + zemin)
  stance(kind, surface = 'sand') {
    if (!this.ctx || !this.voice(0.3)) return;
    const t = this.now;
    const dest = this.out(0);
    if (kind === 'down') {
      dest.gain.value = 0.55;
      this.noiseBurst(dest, t, 0.22, { type: 'bandpass', freq: 1700, q: 0.7, gain: 0.35, attack: 0.04 });
      this.noiseBurst(dest, t + 0.18, 0.16, { type: 'lowpass', freq: 320, gain: 0.9 });
      this.tone(dest, t + 0.19, 0.12, { freq: 95, freqEnd: 55, gain: 0.35 });
      this.noiseBurst(dest, t + 0.24, 0.05, { type: 'bandpass', freq: surface === 'metal' ? 1200 : 2600, q: 4, gain: 0.25 });
    } else if (kind === 'up') {
      dest.gain.value = 0.4;
      this.noiseBurst(dest, t, 0.3, { type: 'bandpass', freq: 1500, freqEnd: 2600, q: 0.6, gain: 0.35, attack: 0.05 });
      this.noiseBurst(dest, t + 0.05, 0.08, { type: 'lowpass', freq: 300, gain: 0.4 });
    } else {
      // Sürünme: uzun, yumuşak hışırtı; kumda daha parlak, betonda daha kuru
      dest.gain.value = 0.32;
      const f = surface === 'concrete' ? 1300 : surface === 'metal' ? 900 : 2200;
      this.noiseBurst(dest, t, 0.34, { type: 'bandpass', freq: f, freqEnd: f * 0.7, q: 0.9, gain: 0.45, attack: 0.08 });
      this.noiseBurst(dest, t + 0.06, 0.2, { type: 'lowpass', freq: 240, gain: 0.25, attack: 0.04 });
    }
  }

  // Savaş robotunun adımı: derin gümbürtü ve metal tıkırtı
  robotStep(pos) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 6, 90);
    if (sp.gain < 0.03 || !this.voice(0.4)) return;
    const t = this.now;
    const dest = this.out(sp.pan);
    dest.gain.value = sp.gain * 0.9;
    this.tone(dest, t, 0.35, { freq: 62, freqEnd: 34, gain: 0.9 });
    this.noiseBurst(dest, t, 0.22, { type: 'lowpass', freq: 380, gain: 0.8 });
    this.noiseBurst(dest, t + 0.03, 0.08, { type: 'bandpass', freq: rand(1100, 1600), q: 5, gain: 0.35 });
    this.tone(dest, t + 0.02, 0.18, { type: 'triangle', freq: rand(180, 230), gain: 0.15 });
  }

  land(intensity = 1) {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0);
    dest.gain.value = 0.5 * intensity;
    this.noiseBurst(dest, t, 0.15, { type: 'lowpass', freq: 400, gain: 0.9 });
    this.noiseBurst(dest, t, 0.1, { type: 'bandpass', freq: 2500, gain: 0.3 });
  }

  explosion(pos, big = 1) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 15, 400);
    const far = clamp(sp.dist / 150, 0, 1);
    const t = this.now + Math.min(0.6, sp.dist / 343);
    const dest = this.out(sp.pan * 0.6);
    dest.gain.value = Math.max(0.08, sp.gain) * 1.1 * big;
    this.noiseBurst(dest, t, 1.8 * big, { type: 'lowpass', freq: 3500 * (1 - far * 0.8), freqEnd: 120, q: 0.8, gain: 1, attack: 0.004 });
    this.tone(dest, t, 1.0, { freq: 70, freqEnd: 25, gain: 1 });
    if (far < 0.5) this.noiseBurst(dest, t, 0.25, { type: 'highpass', freq: 2000, gain: 0.5 * (1 - far * 2) });
    const tail = this.noiseBurst(dest, t + 0.05, 2.5, { type: 'lowpass', freq: 500, gain: 0.35, attack: 0.08 });
    tail.connect(this.verbIn);
    // Enkaz tıkırtıları
    if (far < 0.4)
      for (let i = 0; i < 5; i++)
        this.noiseBurst(dest, t + 0.4 + Math.random() * 0.9, 0.05, { type: 'bandpass', freq: rand(1500, 4000), q: 2, gain: 0.2 });
  }

  // Flaş bombası patlaması: keskin, yüksek "pat" (ateş topu gürlemesi yok), kısa yankı
  flashBang(pos) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 12, 300);
    const t = this.now + Math.min(0.5, sp.dist / 343);
    const dest = this.out(sp.pan * 0.6);
    dest.gain.value = Math.max(0.1, sp.gain) * 1.1;
    this.noiseBurst(dest, t, 0.12, { type: 'highpass', freq: 1500, gain: 1, attack: 0.002 });
    this.noiseBurst(dest, t, 0.35, { type: 'bandpass', freq: 2600, freqEnd: 900, q: 0.7, gain: 0.6 });
    this.tone(dest, t, 0.18, { freq: 140, freqEnd: 60, gain: 0.5 });
    const tail = this.noiseBurst(dest, t + 0.04, 0.9, { type: 'lowpass', freq: 1200, gain: 0.25, attack: 0.03 });
    tail.connect(this.verbIn);
  }

  // Flaş bombasıyla kulak çınlaması: yüksek ince ton, süre boyunca söner (k: flaşın gücü)
  earRing(sec, k = 1) {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0);
    dest.gain.value = 0.22 * k;
    this.tone(dest, t, sec, { type: 'sine', freq: 3700, freqEnd: 3450, gain: 0.5, attack: 0.03 });
    this.tone(dest, t, sec * 0.7, { type: 'sine', freq: 5200, freqEnd: 4900, gain: 0.12, attack: 0.05 });
  }

  // Seri ödülü geliyor (çevrim içi): hava saldırısında jet geçişi (yükselip alçalan uğultu), topçuda düşen mermi ıslığı
  incoming(jet, pos = null) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 30, 600);
    const t = this.now;
    const dest = this.out(sp.pan * 0.4);
    dest.gain.value = Math.max(0.25, sp.gain) * 0.9;
    if (jet) {
      this.noiseBurst(dest, t, 2.6, { type: 'bandpass', freq: 600, freqEnd: 2400, q: 0.6, gain: 0.8, attack: 1.2 });
      this.noiseBurst(dest, t + 1.1, 1.8, { type: 'lowpass', freq: 900, freqEnd: 200, gain: 0.7, attack: 0.3 });
      this.tone(dest, t + 0.4, 2.0, { type: 'sawtooth', freq: 140, freqEnd: 90, gain: 0.08, attack: 0.8 });
    } else {
      for (let i = 0; i < 3; i++) this.tone(dest, t + i * 0.9, 1.1, { type: 'sine', freq: 1900 - i * 120, freqEnd: 600, gain: 0.12, attack: 0.05 });
    }
  }

  // Tüfek/tabanca reload parçaları
  mech(kind, pos = null) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 3, 25);
    const t = this.now;
    const dest = this.out(sp.pan);
    dest.gain.value = 0.5 * sp.gain;
    switch (kind) {
      case 'magOut':
        this.noiseBurst(dest, t, 0.05, { type: 'bandpass', freq: 2200, q: 3, gain: 0.6 });
        this.noiseBurst(dest, t + 0.03, 0.12, { type: 'bandpass', freq: 900, q: 1, gain: 0.3, attack: 0.02 });
        break;
      case 'magIn':
        this.noiseBurst(dest, t, 0.06, { type: 'bandpass', freq: 1600, q: 2, gain: 0.7 });
        this.tone(dest, t, 0.05, { freq: 180, gain: 0.4 });
        this.noiseBurst(dest, t + 0.06, 0.03, { type: 'bandpass', freq: 3500, q: 5, gain: 0.5 });
        break;
      case 'bolt':
        this.noiseBurst(dest, t, 0.05, { type: 'bandpass', freq: 2800, q: 3, gain: 0.7 });
        this.noiseBurst(dest, t + 0.12, 0.06, { type: 'bandpass', freq: 2000, q: 3, gain: 0.8 });
        this.tone(dest, t + 0.12, 0.05, { freq: 240, gain: 0.3 });
        break;
      case 'pump':
        this.noiseBurst(dest, t, 0.09, { type: 'bandpass', freq: 1300, q: 2, gain: 0.8, attack: 0.01 });
        this.noiseBurst(dest, t + 0.13, 0.08, { type: 'bandpass', freq: 1700, q: 2, gain: 0.9, attack: 0.01 });
        this.tone(dest, t + 0.2, 0.04, { freq: 300, gain: 0.3 });
        break;
      case 'shell':
        this.noiseBurst(dest, t, 0.05, { type: 'bandpass', freq: 2400, q: 3, gain: 0.5 });
        this.tone(dest, t + 0.03, 0.05, { freq: 200, gain: 0.3 });
        break;
      case 'dry':
        this.noiseBurst(dest, t, 0.025, { type: 'bandpass', freq: 3000, q: 6, gain: 0.8 });
        break;
      case 'switch':
        this.noiseBurst(dest, t, 0.03, { type: 'bandpass', freq: 2600, q: 4, gain: 0.6 });
        this.noiseBurst(dest, t + 0.05, 0.03, { type: 'bandpass', freq: 2000, q: 4, gain: 0.5 });
        break;
      case 'equip':
        this.noiseBurst(dest, t, 0.18, { type: 'bandpass', freq: 800, q: 0.7, gain: 0.35, attack: 0.04 });
        this.noiseBurst(dest, t + 0.15, 0.04, { type: 'bandpass', freq: 2400, q: 3, gain: 0.5 });
        break;
      case 'pin':
        this.tone(dest, t, 0.08, { type: 'triangle', freq: 2400, gain: 0.3 });
        this.noiseBurst(dest, t + 0.02, 0.04, { type: 'bandpass', freq: 3000, q: 3, gain: 0.4 });
        break;
      case 'melee':
        this.noiseBurst(dest, t, 0.16, { type: 'bandpass', freq: 1500, freqEnd: 400, q: 1, gain: 0.5, attack: 0.03 });
        break;
      case 'shellDrop':
        this.tone(dest, t, 0.08, { type: 'triangle', freq: rand(3200, 4200), gain: 0.12 });
        this.tone(dest, t + 0.09, 0.06, { type: 'triangle', freq: rand(3000, 4000), gain: 0.07 });
        break;
      case 'bounce':
        this.tone(dest, t, 0.06, { type: 'triangle', freq: rand(700, 1000), gain: 0.25 });
        break;
      case 'pickup':
        this.noiseBurst(dest, t, 0.1, { type: 'bandpass', freq: 1200, q: 1, gain: 0.5 });
        this.tone(dest, t + 0.05, 0.08, { type: 'triangle', freq: 900, gain: 0.2 });
        break;
      default:
        break;
    }
  }

  hitmarker(kind) {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0, this.ui);
    dest.gain.value = 0.55;
    if (kind === 'head') {
      this.tone(dest, t, 0.28, { type: 'sine', freq: 2600, gain: 0.35 });
      this.tone(dest, t, 0.22, { type: 'sine', freq: 3900, gain: 0.15 });
      this.noiseBurst(dest, t, 0.03, { type: 'highpass', freq: 4000, gain: 0.4 });
    } else if (kind === 'kill') {
      this.tone(dest, t, 0.06, { type: 'square', freq: 1400, gain: 0.12 });
      this.tone(dest, t + 0.07, 0.1, { type: 'square', freq: 1050, gain: 0.12 });
    } else if (kind === 'armor') {
      // Zırhlı hedef: kısa, tiz metal "tın"
      this.tone(dest, t, 0.09, { type: 'triangle', freq: 3200, freqEnd: 2900, gain: 0.16 });
      this.noiseBurst(dest, t, 0.025, { type: 'bandpass', freq: 6000, q: 3, gain: 0.35 });
    } else {
      this.tone(dest, t, 0.035, { type: 'square', freq: 1900, gain: 0.1 });
      this.noiseBurst(dest, t, 0.02, { type: 'highpass', freq: 5000, gain: 0.3 });
    }
  }

  hurt() {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0);
    dest.gain.value = 0.5;
    this.noiseBurst(dest, t, 0.12, { type: 'lowpass', freq: 380, gain: 0.9 });
    this.tone(dest, t, 0.1, { freq: 90, freqEnd: 50, gain: 0.6 });
  }

  // Oyuncunun zırhına isabet: yelekte tok seramik "tak", kaskta çınlayan metal
  armorHit(slot = 'body') {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0);
    dest.gain.value = 0.5;
    if (slot === 'helmet') {
      this.tone(dest, t, 0.22, { type: 'triangle', freq: 1700, freqEnd: 1550, gain: 0.25 });
      this.noiseBurst(dest, t, 0.05, { type: 'highpass', freq: 3000, gain: 0.5 });
    } else {
      this.noiseBurst(dest, t, 0.07, { type: 'bandpass', freq: 900, q: 1.4, gain: 0.9 });
      this.tone(dest, t, 0.08, { type: 'square', freq: 220, freqEnd: 140, gain: 0.25 });
    }
  }

  // Mağazada satın alma: kısa "kasa" sesi (iki parlak zil ve bozuk para tıkırtısı)
  purchase() {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0, this.ui);
    dest.gain.value = 0.6;
    this.noiseBurst(dest, t, 0.04, { type: 'highpass', freq: 3500, gain: 0.35 });
    this.tone(dest, t + 0.02, 0.32, { type: 'triangle', freq: 1318, gain: 0.22 });
    this.tone(dest, t + 0.1, 0.42, { type: 'triangle', freq: 1760, gain: 0.2 });
    this.noiseBurst(dest, t + 0.12, 0.12, { type: 'bandpass', freq: 7000, q: 4, gain: 0.25 });
  }

  // Bonus görev tamamlandı: kısa, yükselen iki nota
  bonusDone() {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0, this.ui);
    dest.gain.value = 0.5;
    this.tone(dest, t, 0.18, { type: 'triangle', freq: 880, gain: 0.25 });
    this.tone(dest, t + 0.11, 0.32, { type: 'triangle', freq: 1320, gain: 0.25 });
  }

  // Sis bombası açıldı: kısa pof ve uzun tıslama
  smokePop(pos) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 8, 140);
    const t = this.now;
    const dest = this.out(sp.pan * 0.6);
    dest.gain.value = Math.max(0.05, sp.gain) * 0.7;
    this.noiseBurst(dest, t, 0.12, { type: 'lowpass', freq: 900, gain: 0.8 });
    this.noiseBurst(dest, t + 0.05, 2.6, { type: 'bandpass', freq: 4200, q: 0.7, gain: 0.35, freqEnd: 2400 });
  }

  // Zırh kırıldı: belirgin çatlama ve dağılan parçalar
  armorBreak() {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0);
    dest.gain.value = 0.7;
    this.noiseBurst(dest, t, 0.18, { type: 'highpass', freq: 1800, gain: 0.9, freqEnd: 600 });
    this.noiseBurst(dest, t + 0.05, 0.25, { type: 'bandpass', freq: 2600, q: 0.8, gain: 0.5 });
    this.tone(dest, t, 0.12, { type: 'sawtooth', freq: 320, freqEnd: 90, gain: 0.3 });
  }

  // Yere düşme: k 0 (net) … 1 (tam boğuk); hz en boğuk kesim frekansı
  setMuffle(k, hz = 650) {
    if (!this.ctx) return;
    const f = 20000 * Math.pow(hz / 20000, Math.min(1, Math.max(0, k)));
    this.muffle.frequency.setTargetAtTime(f, this.now, 0.15);
  }

  heartbeat() {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0);
    dest.gain.value = 0.55;
    this.tone(dest, t, 0.12, { freq: 60, freqEnd: 40, gain: 0.8 });
    this.tone(dest, t + 0.18, 0.12, { freq: 55, freqEnd: 38, gain: 0.6 });
  }

  // Uzak çelik hedefin "dıng"ı (Eğitim Merkezi): konumsuz (atıcı 100–285 m'den duyar; uzamsal ses o mesafede susar),
  // mesafeyle kısılır; iki kısmi ton uzun çınlar. Gecikmeyi (ses hızı) training.js verir
  steelRing(dist = 100) {
    if (!this.ctx || !this.voice(0.9)) return;
    const t = this.now;
    const dest = this.out(0);
    dest.gain.value = clamp(1.3 - dist / 320, 0.35, 1) * 0.45;
    this.tone(dest, t, 0.9, { freq: rand(1120, 1220), freqEnd: 1100, gain: 0.5 });
    this.tone(dest, t, 0.55, { freq: rand(2650, 2800), freqEnd: 2600, gain: 0.22 });
    this.noiseBurst(dest, t, 0.03, { type: 'highpass', freq: 2500, gain: 0.3 });
  }

  beep(freq = 1800, dur = 0.06, gain = 0.25, pos = null) {
    if (!this.ctx) return;
    const sp = this.spatial(pos, 4, 40);
    const dest = this.out(sp.pan);
    dest.gain.value = sp.gain;
    this.tone(dest, this.now, dur, { type: 'square', freq, gain });
  }

  radio() {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0, this.ui);
    dest.gain.value = 0.35;
    this.tone(dest, t, 0.05, { type: 'square', freq: 1200, gain: 0.2 });
    this.tone(dest, t + 0.07, 0.05, { type: 'square', freq: 1600, gain: 0.2 });
    this.noiseBurst(dest, t + 0.12, 0.35, { type: 'bandpass', freq: 2200, q: 0.8, gain: 0.12, attack: 0.02 });
  }

  // Hazır/üretilmiş telsiz sesi (Trendyol-TTS): telsiz bandı süzgeci (300–3400 Hz) ve hafif doyma, ana sesi atlayan
  // telsiz kanalından. Döner: { duration, stop() }; bitince onEnd
  playRadioClip(buffer, volume = 1, onEnd = null) {
    if (!this.ctx || !buffer) return null;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = RADIO_VOICE.band[0];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = RADIO_VOICE.band[1];
    const shaper = ctx.createWaveShaper();
    if (!this.radioCurve) {
      const n = 1024;
      const c = new Float32Array(n);
      const k = RADIO_VOICE.drive;
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
      }
      this.radioCurve = c;
    }
    shaper.curve = this.radioCurve;
    const g = ctx.createGain();
    g.gain.value = clamp(volume, 0, 1) * RADIO_VOICE.clipGain;
    src.connect(hp);
    hp.connect(lp);
    lp.connect(shaper);
    shaper.connect(g);
    g.connect(this.radioBus);
    src.onended = () => onEnd?.();
    src.start();
    return {
      duration: buffer.duration,
      stop: () => {
        src.onended = null;
        try {
          src.stop();
        } catch {
          /* çalmadı */
        }
      },
    };
  }

  decode(arrayBuffer) {
    if (!this.ctx) return Promise.reject(new Error('no-audio'));
    // Safari eski geri çağırmalı imza
    return new Promise((res, rej) => this.ctx.decodeAudioData(arrayBuffer.slice(0), res, rej));
  }

  // Bas-konuş: açılışta kısa çift bip + cızırtı, bırakışta kuyruk cızırtısı (sesli telsiz satırının başı/sonu)
  radioKey(open) {
    if (!this.ctx) return;
    const t = this.now;
    const dest = this.out(0, this.radioBus);
    dest.gain.value = 0.5;
    if (open) {
      this.noiseBurst(dest, t, 0.07, { type: 'bandpass', freq: 2400, q: 0.9, gain: 0.16 });
      this.tone(dest, t + 0.02, 0.045, { type: 'square', freq: 1350, gain: 0.08 });
    } else {
      this.tone(dest, t, 0.05, { type: 'square', freq: 1050, gain: 0.07 });
      this.noiseBurst(dest, t + 0.05, 0.2, { type: 'bandpass', freq: 2000, q: 0.7, gain: 0.14, attack: 0.005 });
    }
  }

  // Konuşma boyunca hafif telsiz paraziti (döngülü gürültü, bant geçiren); on false kısa sönüşle durur
  radioHiss(on) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const H = RADIO_VOICE.hiss;
    if (on) {
      if (this.hissSrc) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = H.freq;
      f.Q.value = H.q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, this.now);
      g.gain.linearRampToValueAtTime(H.gain, this.now + 0.08);
      src.connect(f);
      f.connect(g);
      g.connect(this.radioBus);
      src.start();
      this.hissSrc = { src, g };
    } else if (this.hissSrc) {
      const { src, g } = this.hissSrc;
      this.hissSrc = null;
      g.gain.cancelScheduledValues(this.now);
      g.gain.setValueAtTime(g.gain.value, this.now);
      g.gain.linearRampToValueAtTime(0, this.now + 0.12);
      src.stop(this.now + 0.15);
    }
  }

  uiClick() {
    if (!this.ctx) return;
    const dest = this.out(0, this.ui);
    dest.gain.value = 0.4;
    this.tone(dest, this.now, 0.04, { type: 'triangle', freq: 1500, gain: 0.25 });
  }

  uiHover() {
    if (!this.ctx) return;
    const dest = this.out(0, this.ui);
    dest.gain.value = 0.2;
    this.tone(dest, this.now, 0.025, { type: 'triangle', freq: 2300, gain: 0.12 });
  }

  siren(dur = 6) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = this.now;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.35;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 180;
    lfo.connect(lfoG);
    lfoG.connect(o.frequency);
    o.frequency.value = 520;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.5);
    g.gain.setValueAtTime(0.06, t + dur - 1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f);
    f.connect(g);
    g.connect(this.amb);
    g.connect(this.verbIn);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.1);
    lfo.stop(t + dur + 0.1);
  }

  // Ortam: rüzgâr döngüsü + uzak topçu ve çatışma sesleri. amb (harita ortamından): wind (süzgeç
  // frekansı: kar fırtınasında tiz, limanda boğuk), gain, distant (uzak çatışma sıklığı çarpanı),
  // sea (dalga uğultusu), hum (rafineri makinelerinin alçak uğultusu)
  startAmbient(amb = {}) {
    if (!this.ctx || this.windSrc) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = amb.wind || 420;
    f.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = amb.gain ?? 0.16;
    this.distantRate = amb.distant ?? 1;
    this.ambExtras = [];
    if (amb.sea) this.ambExtras.push(this.loopLayer({ type: 'lowpass', freq: 160, gain: 0.22, lfo: 0.09, lfoDepth: 0.16 }));
    if (amb.hum) this.ambExtras.push(this.humLayer());
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 180;
    lfo.connect(lg);
    lg.connect(f.frequency);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.13;
    const lg2 = ctx.createGain();
    lg2.gain.value = 0.07;
    lfo2.connect(lg2);
    lg2.connect(g.gain);
    src.connect(f);
    f.connect(g);
    g.connect(this.amb);
    src.start();
    lfo.start();
    lfo2.start();
    this.windSrc = src;
    this.windGain = g;
    this.nextDistant = this.now + rand(6, 14);
  }

  // Döngüsel gürültü katmanı (dalga): yavaş genlik dalgalanmasıyla
  loopLayer({ type, freq, gain, lfo, lfoDepth }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.7;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    const o = ctx.createOscillator();
    o.frequency.value = lfo;
    const og = ctx.createGain();
    og.gain.value = lfoDepth;
    o.connect(og);
    og.connect(g.gain);
    src.connect(f);
    f.connect(g);
    g.connect(this.amb);
    src.start();
    o.start();
    return [src, o];
  }

  // Makine uğultusu: iki alçak ton, hafif vuru (rafineri pompaları)
  humLayer() {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0.035;
    g.connect(this.amb);
    const out = [];
    for (const fr of [49, 98.6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 180;
      o.connect(f);
      f.connect(g);
      o.start();
      out.push(o);
    }
    return out;
  }

  stopAmbient() {
    this.minigun(0, false); // menüye dönünce dönen namlu sesi kalmasın
    if (this.windSrc) {
      try {
        this.windSrc.stop();
      } catch {
        /* zaten durmuş */
      }
      this.windSrc = null;
    }
    for (const nodes of this.ambExtras || []) {
      for (const n of nodes) {
        try {
          n.stop();
        } catch {
          /* zaten durmuş */
        }
      }
    }
    this.ambExtras = [];
  }

  updateAmbient() {
    if (!this.ctx || !this.windSrc) return;
    if (this.now > this.nextDistant) {
      this.nextDistant = this.now + rand(9, 26) / Math.max(0.2, this.distantRate ?? 1);
      const t = this.now;
      const dest = this.out(rand(-0.8, 0.8), this.amb);
      if (Math.random() < 0.55) {
        // Uzak topçu
        dest.gain.value = rand(0.25, 0.5);
        this.noiseBurst(dest, t, 2.2, { type: 'lowpass', freq: 260, freqEnd: 60, gain: 1, attack: 0.03 });
        this.tone(dest, t, 1.2, { freq: 45, freqEnd: 25, gain: 0.8 });
      } else {
        // Uzak otomatik atış
        dest.gain.value = rand(0.12, 0.25);
        const n = 3 + ((Math.random() * 8) | 0);
        for (let i = 0; i < n; i++) {
          const tt = t + i * rand(0.08, 0.12);
          this.noiseBurst(dest, tt, 0.25, { type: 'lowpass', freq: 500, gain: 0.8, attack: 0.004 });
        }
      }
    }
  }

  // Menü müziği: yavaş minör akor dronu
  startMenuMusic() {
    if (!this.ctx || this.music) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, this.now);
    g.gain.exponentialRampToValueAtTime(0.05, this.now + 3);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    g.connect(f);
    f.connect(this.amb);
    f.connect(this.verbIn);
    const oscs = [];
    for (const [freq, det] of [[55, 0], [82.4, 4], [110, -5], [130.8, 3], [164.8, -3]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(g);
      o.start();
      oscs.push(o);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lg = ctx.createGain();
    lg.gain.value = 300;
    lfo.connect(lg);
    lg.connect(f.frequency);
    lfo.start();
    oscs.push(lfo);
    this.music = { g, oscs };
  }

  stopMenuMusic() {
    if (!this.music) return;
    const { g, oscs } = this.music;
    const t = this.now;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    for (const o of oscs) o.stop(t + 1.3);
    this.music = null;
  }

  // Döner makineli (minigun): namlu demetinin yükselen motor vınlaması ve atış sürerken saniyede 30 patlamalı
  // testere sesi. Her karede çağrılır; ilk dönüşte kurulur, sonra yalnız kazançlar değişir (ses düğümü ayırmaz)
  minigun(spin, firing) {
    if (!this.ctx) return;
    if (!this.mg) {
      if (spin <= 0) return;
      const ctx = this.ctx;
      const whine = ctx.createOscillator();
      whine.type = 'sawtooth';
      const wf = ctx.createBiquadFilter();
      wf.type = 'bandpass';
      wf.Q.value = 2.5;
      const wg = ctx.createGain();
      wg.gain.value = 0;
      whine.connect(wf);
      wf.connect(wg);
      wg.connect(this.sfx);
      // Ateş: gürültü, 30 Hz kare dalgayla açılıp kapanır (her namlu ağzı bir patlama)
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const ff = ctx.createBiquadFilter();
      ff.type = 'lowpass';
      ff.frequency.value = 1700;
      const am = ctx.createGain();
      am.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 30;
      const lg = ctx.createGain();
      lg.gain.value = 0.5;
      lfo.connect(lg);
      lg.connect(am.gain);
      const fg = ctx.createGain();
      fg.gain.value = 0;
      src.connect(ff);
      ff.connect(am);
      am.connect(fg);
      fg.connect(this.sfx);
      fg.connect(this.verbIn);
      whine.start();
      src.start();
      lfo.start();
      this.mg = { whine, wf, wg, fg, spin: -1, firing: false };
    }
    const M = this.mg;
    // Otomasyon olayı yalnız değer değişince eklenir (her kare eklenirse olay listesi şişer)
    if (Math.abs(spin - M.spin) < 0.01 && firing === M.firing) return;
    M.spin = spin;
    M.firing = firing;
    const t = this.now;
    M.whine.frequency.setTargetAtTime(70 + spin * 210, t, 0.05);
    M.wf.frequency.setTargetAtTime(400 + spin * 1500, t, 0.05);
    M.wg.gain.setTargetAtTime(spin * 0.16, t, 0.05);
    M.fg.gain.setTargetAtTime(firing ? 0.75 : 0, t, firing ? 0.01 : 0.06);
  }

  // Helikopter rotor sesi (konumlu, sürekli)
  startRotor() {
    if (!this.ctx || this.rotor) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 350;
    const am = ctx.createGain();
    am.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 17;
    const lg = ctx.createGain();
    lg.gain.value = 0.45;
    lfo.connect(lg);
    lg.connect(am.gain);
    const out = ctx.createGain();
    out.gain.value = 0;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(f);
    f.connect(am);
    am.connect(out);
    if (pan) {
      out.connect(pan);
      pan.connect(this.sfx);
    } else out.connect(this.sfx);
    src.start();
    lfo.start();
    this.rotor = { src, lfo, out, pan };
  }

  // Tank motoru (oyuncu sürerken): gürleyen dizel (alçak geçirgen gürültü + testere dişi), devir ile perde ve ses
  engine(on) {
    if (!this.ctx) return;
    if (!on) {
      if (!this.eng) return;
      const e = this.eng;
      this.eng = null;
      e.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      setTimeout(() => {
        try {
          e.src.stop();
          e.osc.stop();
        } catch {
          // zaten durmuş
        }
      }, 800);
      return;
    }
    if (this.eng) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 32;
    const of = ctx.createBiquadFilter();
    of.type = 'lowpass';
    of.frequency.value = 220;
    const og = ctx.createGain();
    og.gain.value = 0.35;
    const out = ctx.createGain();
    out.gain.value = 0;
    src.connect(f);
    f.connect(out);
    osc.connect(of);
    of.connect(og);
    og.connect(out);
    out.connect(this.sfx);
    src.start();
    osc.start();
    this.eng = { src, osc, f, out };
  }

  updateEngine(rpm) {
    const e = this.eng;
    if (!e) return;
    const t = this.ctx.currentTime;
    e.osc.frequency.setTargetAtTime(30 + rpm * 38, t, 0.1);
    e.f.frequency.setTargetAtTime(160 + rpm * 420, t, 0.1);
    e.out.gain.setTargetAtTime(0.32 + rpm * 0.35, t, 0.1);
  }

  updateRotor(pos) {
    if (!this.rotor) return;
    const sp = this.spatial(pos, 15, 300);
    this.rotor.out.gain.value = sp.gain * 0.9;
    if (this.rotor.pan) this.rotor.pan.pan.value = sp.pan;
  }

  stopRotor() {
    if (!this.rotor) return;
    try {
      this.rotor.src.stop();
      this.rotor.lfo.stop();
    } catch {
      /* zaten durmuş */
    }
    this.rotor = null;
  }
}

// Silah ses profilleri: her silah farklı hissettirsin (master prompt §5)
const GUN_PROFILES = {
  rifle: { vol: 0.9, crack: 1.0, crackFreq: 2400, crackDur: 0.07, body: 0.9, bodyFreq: 2200, bodyDur: 0.16, thump: 140, thumpGain: 0.9, thumpDur: 0.1, tail: 0.5, tailGain: 0.45, mech: 0.12 },
  // Susturuculu (eklenti): ses patlaması yok, kısa boğuk "tık" ve mekanizma sesi
  suppressed: { vol: 0.42, crack: 0.15, crackFreq: 3800, crackDur: 0.03, body: 0.55, bodyFreq: 1400, bodyDur: 0.06, thump: 160, thumpGain: 0.35, thumpDur: 0.05, tail: 0.08, tailGain: 0.12, mech: 0.35 },
  pistol: { vol: 0.8, crack: 1.1, crackFreq: 3000, crackDur: 0.05, body: 0.7, bodyFreq: 2800, bodyDur: 0.11, thump: 180, thumpGain: 0.6, thumpDur: 0.07, tail: 0.35, tailGain: 0.35, mech: 0.25 },
  shotgun: { vol: 1.0, crack: 0.9, crackFreq: 1600, crackDur: 0.09, body: 1.0, bodyFreq: 1500, bodyDur: 0.28, thump: 95, thumpGain: 1.0, thumpDur: 0.2, tail: 0.9, tailGain: 0.6, mech: 0 },
  enemyRifle: { vol: 0.8, crack: 0.8, crackFreq: 2000, crackDur: 0.07, body: 0.85, bodyFreq: 1800, bodyDur: 0.16, thump: 125, thumpGain: 0.7, thumpDur: 0.1, tail: 0.55, tailGain: 0.45, mech: 0 },
  enemyShotgun: { vol: 0.85, crack: 0.7, crackFreq: 1500, crackDur: 0.09, body: 0.9, bodyFreq: 1400, bodyDur: 0.26, thump: 90, thumpGain: 0.9, thumpDur: 0.18, tail: 0.8, tailGain: 0.5, mech: 0 },
  enemyLmg: { vol: 0.85, crack: 0.9, crackFreq: 1900, crackDur: 0.07, body: 0.9, bodyFreq: 1700, bodyDur: 0.17, thump: 110, thumpGain: 0.8, thumpDur: 0.1, tail: 0.55, tailGain: 0.5, mech: 0 },
  rifle2: { vol: 0.9, crack: 1.05, crackFreq: 2700, crackDur: 0.06, body: 0.85, bodyFreq: 2400, bodyDur: 0.14, thump: 150, thumpGain: 0.8, thumpDur: 0.09, tail: 0.45, tailGain: 0.42, mech: 0.14 },
  smg: { vol: 0.75, crack: 0.9, crackFreq: 3200, crackDur: 0.045, body: 0.75, bodyFreq: 3000, bodyDur: 0.09, thump: 190, thumpGain: 0.55, thumpDur: 0.06, tail: 0.3, tailGain: 0.32, mech: 0.2 },
  lmg: { vol: 0.95, crack: 1.0, crackFreq: 2100, crackDur: 0.07, body: 1.0, bodyFreq: 1900, bodyDur: 0.17, thump: 120, thumpGain: 1.0, thumpDur: 0.11, tail: 0.6, tailGain: 0.5, mech: 0.1 },
  enemyHmg: { vol: 1.0, crack: 1.1, crackFreq: 1500, crackDur: 0.1, body: 1.05, bodyFreq: 1100, bodyDur: 0.3, thump: 62, thumpGain: 1.15, thumpDur: 0.22, tail: 1.2, tailGain: 0.7, mech: 0.05 },
  bmg50: { vol: 1.1, crack: 1.3, crackFreq: 1800, crackDur: 0.12, body: 1.1, bodyFreq: 1300, bodyDur: 0.4, thump: 70, thumpGain: 1.2, thumpDur: 0.3, tail: 1.6, tailGain: 0.85, mech: 0.1 },
  magnum: { vol: 1.0, crack: 1.25, crackFreq: 2500, crackDur: 0.08, body: 1.0, bodyFreq: 2000, bodyDur: 0.2, thump: 110, thumpGain: 1.0, thumpDur: 0.14, tail: 0.8, tailGain: 0.55, mech: 0.25 },
  rocket: { vol: 1.0, crack: 0.5, crackFreq: 900, crackDur: 0.25, body: 1.0, bodyFreq: 900, bodyDur: 0.7, thump: 60, thumpGain: 1.1, thumpDur: 0.35, tail: 1.2, tailGain: 0.6, mech: 0 },
  sniper: { vol: 1.0, crack: 1.2, crackFreq: 2600, crackDur: 0.1, body: 1.0, bodyFreq: 2000, bodyDur: 0.3, thump: 100, thumpGain: 1.0, thumpDur: 0.2, tail: 1.3, tailGain: 0.7, mech: 0 },
  // 5,45'lik: ince, keskin çatırtı
  ak74: { vol: 0.9, crack: 1.12, crackFreq: 2950, crackDur: 0.06, body: 0.85, bodyFreq: 2300, bodyDur: 0.14, thump: 150, thumpGain: 0.85, thumpDur: 0.09, tail: 0.5, tailGain: 0.45, mech: 0.16 },
  // Kısa namlu: daha kuru, tiz
  bren: { vol: 0.86, crack: 1.0, crackFreq: 3150, crackDur: 0.055, body: 0.8, bodyFreq: 2650, bodyDur: 0.12, thump: 165, thumpGain: 0.75, thumpDur: 0.08, tail: 0.42, tailGain: 0.4, mech: 0.18 },
  // .338 Lapua: tok gürleme, uzun yankı
  awm: { vol: 1.08, crack: 1.35, crackFreq: 2200, crackDur: 0.11, body: 1.05, bodyFreq: 1600, bodyDur: 0.36, thump: 82, thumpGain: 1.15, thumpDur: 0.26, tail: 1.5, tailGain: 0.8, mech: 0 },
  // Pompalı nişancı (.44-40): tok, kısa yankılı eski tüfek sesi
  pr10: { vol: 1.0, crack: 1.15, crackFreq: 2300, crackDur: 0.09, body: 1.0, bodyFreq: 1700, bodyDur: 0.3, thump: 95, thumpGain: 1.0, thumpDur: 0.2, tail: 1.1, tailGain: 0.65, mech: 0 },
  // Döner makinelinin tek atışı (üç atışta bir çalınır; sürekli ses minigun())
  minigun: { vol: 0.7, crack: 0.85, crackFreq: 2500, crackDur: 0.03, body: 0.75, bodyFreq: 1800, bodyDur: 0.07, thump: 125, thumpGain: 0.65, thumpDur: 0.05, tail: 0.3, tailGain: 0.3, mech: 0 },
};
