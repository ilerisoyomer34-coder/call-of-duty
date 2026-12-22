import {normalizeCampaignProgress, completeCampaignLevel} from './campaign.js';
// Oyun çekirdeği (GameMode + PlayerController + ana döngü): sahne, ışık, gökyüzü, sistemlerin
// oluşturulması, durum makinesi (menü/oynanış/duraklatma/ölüm/zafer), puan ve istatistikler.
import * as THREE from 'three';
import { createTextures } from './textures.js';
import { World } from './world.js';
import { NavGrid } from './nav.js';
import { Effects } from './effects.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { PlayerWeapons } from './weapons.js';
import { Viewmodel } from './viewmodel.js';
import { EnemyManager } from './enemy.js';
import { GrenadeSystem, applyRadialDamage } from './grenades.js';
import { Mission } from './mission.js';
import { HUD } from './hud.js';
import { Menus } from './menus.js';
import { DevConsole } from './devconsole.js';
import { preloadSoldier, setSoldierEnvironment, createSoldier, beginSoldierShadowPass, endSoldierShadowPass, clearSoldierShadowSwaps } from './soldier.js';
import { preloadRobot, setRobotEnvironment } from './robot.js';
import { VehicleSystem } from './vehicle.js';
import { PhysicsSystem } from './physics.js';
import { loadSettings, resolveQuality, saveSettings } from './settings.js';
import { ProgressionSystem } from './progression.js';
import { DIFFICULTY, SCORE, LEVELS, MAPS, RENDER, WEAPONS, BALANCE, TREES, LOBBY, ALLY, ROBOT, POST, FRAME, ONLINE, VEHICLE_PROPS, SEA } from './config.js';
import { loadVehicle, vehicleReady, buildVehicle } from './vehicleProps.js';
import { PostFX } from './postfx.js';
import { FrameLimiter, DynamicResolution, resolveFpsCap, targetFrameMs } from './framePacing.js';
import { setMaxAnisotropy, setTextureCap, loadPropAsset, PROP_ASSETS } from './assets.js';
import { GpuGuard, resolveTextureCap } from './gpuGuard.js';
import { STATIC_PROP_IDS, getStaticProp, setStaticProp } from './staticProps.js';
import { AllyManager } from './ally.js';
import { rainStreaks } from './rain.js';
import { setHelicopterProp, setPropEnvironment, setTreeProp, setContainerProp, setFpsArmProp, setMunicipalityProp, updateWind, setArmSleeve } from './models.js';
import { currentChoice, applySquad, operatorById, sleeveColor } from './operators.js';
import { warnOnce } from './util.js';
import { getSave } from './save.js';
import { EconomySystem } from './economy.js';
import { GunsmithSystem } from './gunsmith.js';
import { LoadoutSystem } from './loadout.js';
import { KitSystem } from './kit.js';
import { TrainingSystem } from './training.js';
import { setRealNames } from './weaponInfo.js';
import { levelMission, MissionTracker, computeRewards, mergeRecord } from './missionSystem.js';
import { MissionHud } from './missionUi.js';
import { CommandSystem, SHORTCUTS } from './commands.js';
import { CommandWheel } from './commandWheel.js';
import { PingSystem } from './ping.js';
import { GrenadeAim } from './grenadeAim.js';
import { AimNameTag } from './aimTag.js';
import { RadioChat, VoiceCommand } from './radioChat.js';
import { RadioVoice } from './radioVoice.js';
import { releaseStudio } from './weaponIcons.js';
import { CommsCam } from './commsCam.js';
import { LevelIntro } from './levelIntro.js';
import { IndoorLight } from './indoor.js';
import { AiRadio } from './aiRadio.js';
import { prepareButtonIcons, applyButtonIcons } from './buttonIcons.js';
import { EV } from './events.js';
import { applyBindingOverrides } from './input.js';
import { setupPwa } from './pwa.js';
import { setupNative } from './native.js';
import { STORE_BUILD } from './platform.js';
import { SocialClient } from './net/social.js';
import { P2PRooms } from './net/p2p.js';
import { OnlineScreen } from './onlineScreen.js';
import { GameClient } from './net/gameClient.js';
import { MatchHud, modeTitle } from './net/matchHud.js';
import { NetGraph } from './netGraph.js';
import ARENAS from './data/arenas.json' with { type: 'json' };
// Hikâye ara sahneleri, sinematik/gerilim müziği ve çevrim içi lobi düzeni (src/cine/)
import './cine/index.js';
import { Emitter, clamp, rand } from './util.js';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w;
}`;
const SKY_FRAG = /* glsl */ `
uniform vec3 sunDir;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 ground;
uniform vec3 glowCol;
uniform vec3 discCol;
uniform vec3 bandCol;
uniform float stars;
varying vec3 vDir;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, ground, clamp(-h * 6.0, 0.0, 1.0));
  float s = max(dot(d, sunDir), 0.0);
  col += glowCol * pow(s, 8.0) * 0.55;
  col += discCol * pow(s, 900.0) * 6.0;
  // Ufuk çizgisinde bant (şafakta sıcak, gecede rafineri ışıklarının turuncu yansıması)
  col += bandCol * exp(-abs(h) * 14.0) * (0.4 + 0.6 * pow(s, 2.0));
  // Gece: seyrek yıldızlar (yönün hücresine göre sabit, kamera dönünce kaymaz)
  if (stars > 0.0 && h > 0.05) {
    float st = hash(floor(d * 260.0));
    col += vec3(0.8, 0.85, 1.0) * step(0.9975, st) * stars * clamp(h * 4.0, 0.0, 1.0) * (0.5 + 0.5 * hash(floor(d * 90.0)));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CHARACTER_TIMEOUT_MS = 25000; // asker modeli bu sürede inmezse basit askerle açılır
const PRECOMPILE_TIMEOUT_MS = 8000; // paralel derleme desteklenmiyorsa bu süreden sonra beklemeden devam
const FRAME_ERROR_LIMIT = 90; // art arda bu kadar karede hata olursa oyuncuya gösterilir
const HOT_READY_FALLBACK_MS = 2500;

// Yükleme ekranı (shell.html'deki açılış bekçisi). Bekçi yoksa (ör. eski kabuk) en azından ekranı aç/kapa.
function loadingScreen() {
  if (window.__boot) return window.__boot;
  const el = document.getElementById('loading');
  return {
    show() { el.hidden = false; },
    step() {},
    hide() { el.hidden = true; },
    ready() { el.hidden = true; },
    fail(title, err) { console.error(title, err); },
  };
}

// Aşama metninin ekrana çizilmesi için bir kare bekle; sekme görünmüyorsa (rAF durur) zamanlayıcıyla devam et
function nextPaint() {
  return new Promise((resolve) => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      setTimeout(resolve, 0);
    };
    requestAnimationFrame(go);
    setTimeout(go, 150);
  });
}
// Seviye ilerlemesi: açılan son seviye ve her seviyenin en iyi sonucu. Ortak kaydın (save.js) progress
// nesnesinin kendisi döner: oyun onu değiştirip saveProgress ile yazar
function loadProgress(save) {
  const P = save.data.progress;
  P.unlocked = clamp(Math.floor(P.unlocked || 1), 1, LEVELS.length);
  if (!P.best || typeof P.best !== 'object') P.best = {};
  return normalizeCampaignProgress(P);
}

// Seviyenin zorluk çarpanları seçilen temel zorluğun (Acemi/Asker/Gazi) üstüne uygulanır.
// Haritanın görüş koşulu (gece, kar) düşman algısını ayrıca kısar
function levelDifficulty(base, level) {
  const t = level?.tuning;
  if (!t) return base;
  // Seviyenin ortamı (gece/fırtına çeşitlemesi level.env) görüşü kısaltır
  const seeing = MAPS[level.env || level.map]?.env.perception ?? 1;
  return {
    ...base,
    reaction: base.reaction * t.reaction,
    aimMult: base.aimMult * t.aim,
    damageMult: base.damageMult * t.damage,
    perception: base.perception * t.perception * seeing,
    awarenessRate: base.awarenessRate * t.awareness,
    maxAttackers: clamp(base.maxAttackers + t.attackers, 1, 4),
    grenades: base.grenades && t.grenades,
    dpsCap: base.dpsCap * t.damage,
  };
}

const _projView = new THREE.Matrix4();
const _lobbyO = new THREE.Vector3();
const _sunFwd = new THREE.Vector3();
const _lobbyD = new THREE.Vector3();
const _viewSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
const _shadowSphere = new THREE.Sphere(new THREE.Vector3(), 1);

export class Game {
  constructor() {
    this.events = new Emitter();
    // Ortak kayıt (kredi, envanter, teçhizat, ilerleme, ayarlar) ve kredi hareketlerinin tek giriş noktası
    this.save = getSave();
    this.economy = new EconomySystem(this.save, this.events);
    // Silah eklentileri (satın alma, takma); silahın eklentili tanımı shared/sim/mods.js
    this.gunsmith = new GunsmithSystem(this.save, this.economy, this.events);
    // Rütbe/XP, günlük ödül ve günün görevleri: yalnız görevde ve çevrim içi maçta ilerler (poligon sayılmaz)
    this.progression = new ProgressionSystem({
      save: this.save,
      economy: this.economy,
      events: this.events,
      mode: () => this.mode,
      matchWon: (m) => !!this.net && m.winner === this.net.mySide,
    });
    this.settings = loadSettings();
    applyBindingOverrides(this.settings.bindings);
    // Operatör seçimi (operators.js): tim yuvalarına seçilen askerler, birinci şahıs kollarının kumaşı
    this.applyOperators();
    this.canvas = document.getElementById('game');
    this.isTouch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && 'ontouchstart' in window);
    this.quality = resolveQuality(this.settings.quality, this.isTouch);
    this.cheats = { god: false, infiniteAmmo: false, aiOff: false };
    this.stats = this.freshStats();
    this.time = 0;
    this.timeScale = 1;
    this.state = 'boot';
    this.mode = 'menu';
    this.difficultyKey = 'normal';
    this.difficulty = DIFFICULTY.normal;
    this.progress = loadProgress(this.save);
    this.level = LEVELS[0];
    this.barrels = [];
    this.debris = [];
    this.sunDir = new THREE.Vector3(0.82, 0.3, -0.22).normalize();
    this.env = MAPS.kizilkum.env;

    const hi = this.quality === 'high';
    // Tuval kenar yumuşatmalı: eller ve silah doğrudan tuvale tam çözünürlükte çizilir. 'Düşük' kalite bilinçli
    // performans modudur (zayıf GPU'da tuval MSAA'sı kareyi yarıya indirir); telefonlar artık 'orta'dan başlar
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = this.quality !== 'low';
    this.renderer.shadowMap.type = hi ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 1200);
    this.viewFrustum = new THREE.Frustum();
    this.camera.rotation.order = 'YXZ';
    // Anizotropi kaliteye göre: zemin tüm ekranı kapladığı için zayıf GPU'da 16× örnekleme kareyi belirgin yavaşlatır
    const aniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), RENDER.anisotropy[this.quality] || 4);
    setMaxAnisotropy(aniso);
    setTextureCap(this.textureCap());
    // Ekran kartının belleği dolunca (görüntü kararınca) bilgi, küçük dokularla yeniden kurulum ya da yeniden açılış
    this.gpu = new GpuGuard(this, {
      save: () => {
        saveSettings(this.settings);
        this.save.flush();
      },
      onCap: () => {
        const cap = this.textureCap();
        setTextureCap(cap);
        return cap;
      },
      scenes: () => [this.scene, this.viewmodel?.scene].filter(Boolean),
    });
    this.textures = createTextures(this.quality, aniso);
    this.worldRT = null;
    this.worldPR = 1;
    // Dünya hedefinden tuvale: parlama, renk düzeni, keskinleştirme, ton eşleme (postfx.js)
    this.post = new PostFX(this.renderer);
    // Akıcılık: kare hızı sınırı ve uyarlanır dünya çözünürlüğü (framePacing.js)
    this.frameLimiter = new FrameLimiter(FRAME);
    this.dynRes = new DynamicResolution(FRAME.dynamicRes);
    this.fpsCap = 0;
    this.audio = new Audio();
    // Fizik motoru (Rapier): ragdoll, kovan, düşen eşya, patlama parçaları. Motor açılıştan sonra arka planda yüklenir
    this.physics = new PhysicsSystem(this);
    this.physics.enabled = this.settings.physics !== false;
    this.input = new Input(this.canvas, document.getElementById('touch'));
    this.player = new Player(this);
    this.viewmodel = new Viewmodel(this, this.textures);
    this.applyEnvironment('kizilkum');
    // Teçhizat (silahlar, zırh, kask, sarf yuvaları) kayıtta; kurallar loadout.js. Sarf yuvaları görevde kit.js.
    this.loadouts = new LoadoutSystem(this.save);
    this.kit = new KitSystem(this);
    // Eğitim Merkezi kursları (poligonda; mission.buildRangeMode kurar)
    this.training = new TrainingSystem(this);
    this.hud = new HUD(this);
    // Bonus görevler (missionSystem.js) ve takipçisi; görev başında kurulur, sonunda ödül hesaplanır
    this.missionHud = new MissionHud(this);
    // Tim komutları (commands.js): kısayollar F1–F5, F8, F9; komut çarkı (T) ve bağlamsal işaret (Z)
    this.commands = new CommandSystem(this);
    this.wheel = new CommandWheel(this);
    this.ping = new PingSystem(this);
    this.aimTag = new AimNameTag(this); // nişangâhtaki düşmanın adı
    this.nadeAim = new GrenadeAim(this); // CODM tarzı bomba nişanı: yay, düşeceği yer, fitil, İPTAL/AT/GERİ AT
    // Telsiz kutusu (sol alt; Enter ile yazılı komut) ve isteğe bağlı sesli komut (N). Yapay zekâ (game.ai):
    // Artifact'ta izleyicinin Claude hesabı, başka yerde yapay zekâsı açık sunucu; yoksa yerel telsiz
    this.ai = new AiRadio(this);
    // Düğme yazıları .lbl'e alınır, simgeler eklenir (Ayarlar → "Düğmelerde simge" yalnız sınıf değiştirir)
    prepareButtonIcons();
    // Sesli telsiz: her satır konuşanın sesiyle (radioVoice.js); konuşma kipi mikrofonu buna göre açıp kapatır
    this.radioVoice = new RadioVoice(this);
    // Sinematik konuşma görüntüsü: telsizde konuşanın canlı çekimi (commsCam.js)
    this.comms = new CommsCam(this);
    // İç mekân göz uyumu: binanın içinde pozlama ve gök ışığı artar (indoor.js)
    this.indoor = new IndoorLight(this);
    // Bölüm girişi sinematiği: hedef bölgesi, helikopter girişi, Alfa Timi'nin iple inişi (levelIntro.js)
    this.intro = new LevelIntro(this);
    this.chat = new RadioChat(this);
    this.voice = new VoiceCommand(this.chat);
    this.voice.refresh(this.settings);
    this.run = null; // { mission, tracker, record, levelId, difficulty }
    // Çevrim içi sosyal katman (arkadaşlar, bildirimler, parti): menülerden önce, ekranlar olayları dinler
    this.social = new SocialClient(this);
    // Sunucusuz oda: oda kuranın tarayıcısı maçı yönetir, arkadaşlar kodla doğrudan bağlanır (net/p2p.js)
    this.p2p = new P2PRooms(this);
    this.menus = new Menus(this);
    this.online = new OnlineScreen(this, this.menus);
    // Çevrim içi maç (S4–S6): bağlantı game.net (maçtayken), arayüz ve ağ ölçüm paneli
    this.net = null;
    this.matchHud = new MatchHud(this);
    this.netGraph = new NetGraph(this);
    this.events.on(EV.MATCH_FOUND, (m) => this.onMatchFound(m));
    // Maç sonu oylamasının sonucu: kazanan harita kısa süre gösterilir, sonra yeni odaya geçilir (menüye dönmeden)
    this.events.on(EV.NET_NEXT, (m) => {
      const net = this.net;
      setTimeout(() => {
        if (this.net === net && net) this.nextOnline(m);
      }, ONLINE.nextShowSec * 1000);
    });
    this.console = new DevConsole(this);

    this.input.onLockChange = (locked, selfExit) => {
      // Telsiz satırı kapanırken istenen kilit satır yeniden açıldıktan sonra gelebilir: yazarken imleç serbest
      // kalsın (kilitliyken Esc tarayıcıya gider, satırı kapatamaz)
      if (locked && (this.chat?.open || this.matchHud?.chat?.open)) {
        this.input.exitLock();
        return;
      }
      // Konsol ve telsiz satırı imleci bilerek serbest bırakır: o zaman duraklatma
      if (!locked && !selfExit && this.state === 'playing' && !this.console.open && !this.chat?.open && !this.matchHud?.chat?.open && !this.input.touch.active && !this.matchHud?.overlayOpen) this.pause();
    };
    this.clickToPlay = document.getElementById('clickToPlay');
    this.clickToPlay.addEventListener('click', () => {
      this.audio.init();
      this.input.requestLock();
    });
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
    window.addEventListener('touchstart', () => this.enableTouch(), { passive: true, once: true });
    if (this.isTouch) this.enableTouch();
    this.applySettings();
    this.resize();
  }

  // Hazır asker modeli: gelmezse (dosya yok, ağ hatası, zaman aşımı) prosedürel askerle devam edilir
  async loadCharacters() {
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('zaman aşımı')), CHARACTER_TIMEOUT_MS));
    // Savaş robotu askerle birlikte iner (gelmezse robotlar ağır asker görünümünde savaşır)
    const robot = Promise.race([preloadRobot(), timeout]).catch((err) => warnOnce('robot-model', `Robot modeli yüklenemedi (${err.message})`));
    try {
      await Promise.race([preloadSoldier(), timeout]);
    } catch (err) {
      warnOnce('soldier-model', `Asker modeli yüklenemedi, basit asker kullanılıyor (${err.message})`);
    }
    await robot;
  }

  // Hazır araç modelleri (Sketchfab): gelmezse prosedürel modelle devam edilir; açılışı bekletmesin diye kısa süre sınırı
  async loadProps() {
    for (const [id, install] of [['fpsArms', setFpsArmProp]]) {
      try { install(await loadPropAsset(id)); if (id === 'fpsArms') this.viewmodel.refreshArms(); }
      catch (err) { warnOnce(`${id}-model`, `${id} modeli yüklenemedi (${err.message})`); }
    }

    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('zaman aşımı')), CHARACTER_TIMEOUT_MS));
    try {
      const scene = await Promise.race([loadPropAsset('helicopter'), timeout]);
      setHelicopterProp(scene, PROP_ASSETS.helicopter);
    } catch (err) {
      warnOnce('heli-model', `Helikopter modeli yüklenemedi, basit model kullanılıyor (${err.message})`);
    }
    // Ağaç (Sketchfab çamı): haritalardaki tüm ağaçlar; gelmezse prosedürel ağaç
    try {
      const scene = await Promise.race([loadPropAsset('pine'), timeout]);
      setTreeProp(scene, PROP_ASSETS.pine, TREES.alphaTest);
    } catch (err) {
      warnOnce('tree-model', `Ağaç modeli yüklenemedi, basit ağaç kullanılıyor (${err.message})`);
    }
    // Konteyner (Sketchfab, beş renk): haritalardaki tüm konteynerler; gelmezse kutu konteyner
    try {
      const scene = await Promise.race([loadPropAsset('containers'), timeout]);
      setContainerProp(scene, PROP_ASSETS.containers);
    } catch (err) {
      warnOnce('container-model', `Konteyner modeli yüklenemedi, basit konteyner kullanılıyor (${err.message})`);
    }
  }

  // Durağan eşyalar (staticProps.js) yalnız Eğitim Merkezi'nde: ilk açılışta bir kez iner, sonra önbellekte
  async loadTrainingProps() {
    const missing = STATIC_PROP_IDS.filter((id) => !getStaticProp(id));
    if (!missing.length) return;
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('zaman aşımı')), CHARACTER_TIMEOUT_MS));
    await Promise.all(missing.map((id) => Promise.race([loadPropAsset(id), timeout])
      .then((scene) => setStaticProp(id, scene))
      .catch((err) => warnOnce(`static-${id}`, `${id} modeli yüklenemedi, basit kutu çiziliyor (${err.message})`))));
  }

  // Gölgelendiricileri yükleme ekranı açıkken derle: ilk karede telefonda saniyelerce donma olmasın.
  // KHR_parallel_shader_compile yoksa derleme yine olur ama zaman aşımı sonsuz beklemeyi önler.
  precompile() {
    // Süren derleme bitmeden sahne değişirse (malzemeler atılırsa) three.js zamanlayıcısı çöker:
    // startMode bu sözü bekler
    this.compiling = this.precompileNow();
    return this.compiling;
  }

  async precompileNow() {
    const r = this.renderer;
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    try {
      this.camera.updateMatrixWorld();
      if (this.worldRT) this.post.precompile();
      // Zaman aşımı kazansa da derleme arka planda sürer: bitene dek bu sahnenin malzemeleri atılmaz
      // Dünya ara hedefe çiziliyorsa gölgelendiriciler o hedefin ayarlarıyla (ton eşlemesiz) derlenmeli
      r.setRenderTarget(this.worldRT);
      const p = r.compileAsync(this.scene, this.camera);
      r.setRenderTarget(null);
      this.sceneCompile = p;
      p.then(() => {
        if (this.sceneCompile === p) this.sceneCompile = null;
      });
      await Promise.race([p, wait(PRECOMPILE_TIMEOUT_MS)]);
      if (this.mode !== 'menu') await Promise.race([r.compileAsync(this.viewmodel.scene, this.viewmodel.camera), wait(PRECOMPILE_TIMEOUT_MS / 2)]);
      // Telsiz çekiminin stüdyo köşesi ve süzgeci (ilk konuşmada kare takılmasın)
      if (this.mode === 'mission') this.comms.precompile(r);
    } catch (err) {
      warnOnce('precompile', `Gölgelendirici ön derlemesi atlandı (${err.message})`);
    }
  }

  // Silahların metal yüzeyleri için haritanın gökyüzünden ortam yansıma haritası
  buildEnvMap(env = MAPS.kizilkum.env) {
    const envScene = new THREE.Scene();
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: {
          ...skyUniforms(env.sky, this.sunDir),
          zenith: { value: new THREE.Color(env.reflect[0]) },
          horizon: { value: new THREE.Color(env.reflect[1]) },
          ground: { value: new THREE.Color(env.reflect[2]) },
        },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    envScene.add(sky);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const tex = pmrem.fromScene(envScene, 0.02).texture;
    pmrem.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
    return tex;
  }

  // Harita değişince yansıma haritası, silah görünümü ışıkları ve pozlama yeni ortama uyar
  applyEnvironment(key) {
    const env = MAPS[key]?.env || MAPS.kizilkum.env;
    this.env = env;
    this.sunDir.set(env.sunDir[0], env.sunDir[1], env.sunDir[2]).normalize();
    // Ayakta askerin gölge boyu (güneş alçaldıkça uzar): bu kadar ötede görüş konisine giren asker gölge düşürür
    const sy = Math.max(0.1, this.sunDir.y);
    this.shadowReach = Math.min(RENDER.shadowReachMax, (1.9 * Math.sqrt(1 - sy * sy)) / sy) + RENDER.shadowReachPad;
    this.renderer.toneMappingExposure = env.exposure;
    this.post?.setGrade(env.grade);
    if (this.envKey !== key) {
      this.envKey = key;
      this.envMap?.dispose();
      this.envMap = this.buildEnvMap(env);
      this.viewmodel.setEnvironment(this.envMap);
      this.viewmodel.setLighting(env.view);
    }
    setSoldierEnvironment(this.envMap, this.renderer.shadowMap.enabled && (this.renderQuality || 'medium') !== 'low');
    setPropEnvironment(this.envMap);
    setRobotEnvironment(this.envMap);
    this.effects?.setEnvironment(this.envMap);
    return env;
  }

  freshStats() {
    return { kills: 0, headshots: 0, shots: 0, hits: 0, deaths: 0, score: 0, time: 0, grenades: 0, damageTaken: 0, explosions: 0, friendlyDamage: 0, ttd: [] };
  }

  enableTouch() {
    this.isTouch = true;
    document.body.classList.add('touch');
    if (this.state === 'playing') this.input.enableTouch(true);
    this.voice?.refresh(this.settings); // mikrofon ipucu: telefonda "Basılı tut", PC'de "N · basılı tut"
  }

  // En büyük doku kenarı (px, 0 sınırsız): Ayarlar → Doku kalitesi, cihaz, bellek, bağlam kaybı kademesi
  textureCap() {
    const S = this.settings;
    return resolveTextureCap({ setting: S.textureQuality, quality: this.quality, touch: this.isTouch, memoryGb: navigator.deviceMemory || 0, safeLevel: S.gpuSafe }, RENDER);
  }

  applySettings() {
    const S = this.settings;
    // Doku sınırı yeni yüklenen dokulara işler (yüklü olanlar yeniden açılışta)
    setTextureCap(this.textureCap());
    // Mağaza sürümünde silahlar hep kurgusal adlı (gerçek üretici ve model adları tescilli marka: Docs/STORE_RELEASE.md)
    setRealNames(S.realNames && !STORE_BUILD);
    if (this.weapons?.current) this.events.emit('weapon', this.weapons.current);
    // Sessiz anahtarı ana sesi sıfırlar; kaydırıcılar korunur (açınca eski düzey geri gelir)
    // Telsiz kanalı ana sesi atlar: oyun sesi kapalıyken de telsiz konuşmaları duyulur (kendi anahtarı ve düzeyi)
    this.audio.setVolumes({ master: S.muted ? 0 : S.masterVolume, sfx: S.sfxVolume, ambient: S.ambientVolume, radio: S.radioVoice === false ? 0 : S.radioVolume ?? 1 });
    if (S.radioVoice === false) this.radioVoice?.cancel();
    if (S.commsCam === false) this.comms?.hide();
    this.updateSoundButtons();
    this.hud.applySettings(S);
    this.voice?.refresh(S);
    applyButtonIcons(S.buttonIcons);
    if (this.effects) this.effects.bloodOn = S.blood;
    this.physics.setEnabled(S.physics !== false);
    const q = resolveQuality(S.quality, this.isTouch);
    this.renderQuality = q;
    this.fpsCap = resolveFpsCap(S.fpsCap, this.isTouch, FRAME);
    this.frameLimiter.reset();
    // Elle seçilen çözünürlükte uyarlama yok; kalite değişince ölçek baştan
    if (q !== this.dynResQuality || (S.renderScale && S.renderScale !== 'auto')) this.dynRes.reset();
    this.dynResQuality = q;
    if (this.sun) this.sun.castShadow = q !== 'low' && this.renderer.shadowMap.enabled;
    if (this.envMap) setSoldierEnvironment(this.envMap, q !== 'low' && this.renderer.shadowMap.enabled);
    this.resize();
  }

  // Oyun sesini aç/kapat (lobi hoparlörü, duraklatma menüsü): kayda hemen yazılır
  toggleSound() {
    const S = this.settings;
    S.muted = !S.muted;
    saveSettings(S);
    // Ses bağlamı ancak kullanıcı dokunuşuyla açılır: düğme basışı bu fırsattır
    if (!S.muted) {
      this.audio.init();
      if (this.state === 'menu') this.audio.startMenuMusic();
    }
    this.applySettings();
    if (!S.muted) this.audio.uiClick();
  }

  updateSoundButtons() {
    const muted = !!this.settings.muted;
    document.body.classList.toggle('muted', muted);
    const p = document.getElementById('btnPauseSound');
    if (p) p.textContent = muted ? 'Ses: kapalı · aç' : 'Ses: açık · kapat';
    const b = document.getElementById('btnSound');
    if (b) {
      b.setAttribute('aria-pressed', muted ? 'true' : 'false');
      b.title = muted ? 'Ses kapalı · açmak için dokun' : 'Ses açık · kapatmak için dokun';
    }
  }

  // Tuval tam cihaz çözünürlüğünde (eller ve silah); dünya kaliteye ve "Dünya çözünürlüğü" ayarına göre
  // ölçekli hedefe çizilir. Dünya tam çözünürlükteyse ara hedef kullanılmaz (ek maliyet yok).
  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.width = w;
    this.height = h;
    const dpr = window.devicePixelRatio || 1;
    const canvasPR = Math.min(dpr, RENDER.maxPixelRatio);
    const q = this.renderQuality || resolveQuality(this.settings.quality, this.isTouch);
    const scale = this.settings.renderScale;
    const table = this.isTouch ? RENDER.touchWorldPixelRatio : RENDER.worldPixelRatio;
    // Otomatik: kalitenin oranı × uyarlanır ölçek (kare süresi hedefi aşınca küçülür; framePacing.js)
    const auto = scale === 'auto' || !scale;
    const worldPR = Math.min(canvasPR, auto ? Math.min(dpr, table[q]) * this.dynRes.scale : canvasPR * parseFloat(scale));
    this.renderer.setPixelRatio(canvasPR);
    this.renderer.setSize(w, h, false);
    this.worldPR = worldPR;
    this.autoRes = auto;
    const rw = Math.max(1, Math.round(w * worldPR));
    const rh = Math.max(1, Math.round(h * worldPR));
    // Son işlem (parlama, renk düzeni) dünyanın HDR hedefe çizilmesini ister; kapalıysa ve dünya tam çözünürlükteyse
    // ara hedef yok (ek maliyet yok)
    const post = this.settings.postFx !== false && q !== 'low';
    const scaled = worldPR < canvasPR - 0.01;
    if (scaled || post) {
      const samples = (this.isTouch ? RENDER.touchMsaa : RENDER.msaa)[q];
      if (!this.worldRT || this.worldRT.samples !== samples) {
        this.worldRT?.dispose();
        this.worldRT = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, samples });
      } else if (this.worldRT.width !== rw || this.worldRT.height !== rh) this.worldRT.setSize(rw, rh);
      const S = POST.sharpen;
      const up = canvasPR / worldPR - 1;
      this.post.configure({ quality: q, isTouch: this.isTouch, enabled: post, sharpen: scaled ? Math.min(S.max, S.base + up * S.perScale) : 0 });
      if (this.post.width !== rw || this.post.height !== rh) this.post.resize(rw, rh);
    } else if (this.worldRT) {
      this.worldRT.dispose();
      this.worldRT = null;
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewmodel.resize(w / h);
    if (this.effects) this.effects.setScale(h * worldPR, this.camera.fov);
  }

  // Nokta (göğüs yüksekliği) görüş konisinde mi: askerin iskeleti görünmüyorsa seyrek güncellenir
  inView(pos) {
    _viewSphere.center.set(pos.x, pos.y + 1, pos.z);
    return this.viewFrustum.intersectsSphere(_viewSphere);
  }

  // Askerin gölgesi ekrana düşebilir mi: görüş konisine gölge boyu kadar yakın mı (applyEnvironment → shadowReach)
  inShadowReach(pos) {
    _shadowSphere.center.set(pos.x, pos.y + 1, pos.z);
    _shadowSphere.radius = this.shadowReach;
    return this.viewFrustum.intersectsSphere(_shadowSphere);
  }

  // Güneş gölgesi çizilmeden hemen önce (gölgenin matris güncellemesi) asker ve ağaç gövdeleri sade geometriye geçer,
  // sahne çizimi bitince geri döner (soldier.js → shadowSwaps, world.js → beginShadowPass)
  beginShadowPass() {
    this.shadowSwapped = true;
    beginSoldierShadowPass();
    this.world?.beginShadowPass();
  }

  endShadowPass() {
    if (!this.shadowSwapped) return;
    this.shadowSwapped = false;
    endSoldierShadowPass();
    this.world?.endShadowPass();
  }

  // Dünyayı çiz: HDR hedefe (ton eşleme yok, doğrusal), sonra son işlemle tuvale (parlama, ACES + sRGB, renk düzeni;
  // postfx.js). Son işlem kapalı ve ölçek 1 ise doğrudan tuvale.
  drawWorld(cam) {
    const r = this.renderer;
    // Ağaçlar uzaklığa göre sade gövdeye geçer, uzakta gölge düşürmez; uzak çimen çizilmez
    this.world?.updateDetail(cam.position);
    // Dokunmatik cihazda gölge haritası her N karede bir yenilenir (gölge geçişi sahneyi bir kez daha çizer;
    // gölge kamerası da yalnız yenilenen karede taşınır, eski harita yeni matrisle karışmaz)
    const every = this.isTouch ? RENDER.touchShadowEvery : 1;
    r.shadowMap.autoUpdate = every <= 1;
    if (every > 1 && (this.shadowFrame = ((this.shadowFrame || 0) + 1) % every) === 0) r.shadowMap.needsUpdate = true;
    if (this.worldRT) {
      r.setRenderTarget(this.worldRT);
      r.clear();
      r.render(this.scene, cam);
      this.post.render(this.worldRT);
    } else {
      r.clear();
      r.render(this.scene, cam);
    }
  }

  // --- Sahne kurulumu ---
  // Menü ve poligon Kızılkum'u kullanır; görev seviyesi kendi haritasının ortamını
  mapKey(mode) {
    if (mode === 'online') return ARENAS[this.net?.welcome?.map]?.env || 'harbor';
    // Seviye aynı haritayı başka bir ortamda oynatabilir (gece, fırtına: config.js → LEVELS[].env)
    return mode === 'mission' ? this.level.env || this.level.map || 'kizilkum' : 'training';
  }

  buildScene(mode) {
    this.intro?.dispose();
    this.training?.clear();
    if (this.scene) this.disposeScene();
    const env = this.applyEnvironment(this.mapKey(mode));
    const scene = new THREE.Scene();
    this.scene = scene;
    const horizon = new THREE.Color(env.sky.horizon);
    scene.fog = new THREE.Fog(horizon, env.fog[0], env.fog[1]);
    scene.background = horizon;
    // Sisin bittiği yerden ötesi ufuk rengiyle aynı: çizmeye gerek yok (gökyüzü uzak düzlemde, kırpılmaz)
    this.camera.far = env.fog[1] + RENDER.farPastFog;
    this.camera.updateProjectionMatrix();
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(900, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: skyUniforms(env.sky, this.sunDir),
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    );
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
    this.sky = sky;
    const hemi = new THREE.HemisphereLight(env.hemi[0], env.hemi[1], env.hemi[2]);
    scene.add(hemi);
    this.hemi = hemi;
    this.indoor?.reset();
    const sun = new THREE.DirectionalLight(env.sun[0], env.sun[1]);
    sun.castShadow = this.renderer.shadowMap.enabled;
    const size = this.quality === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(size, size);
    const s = 48;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 320 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    // Gölge geçişi başında sade geometriler (beginShadowPass); sahne çizimi bitince geri alınır
    const shadowMatrices = sun.shadow.updateMatrices.bind(sun.shadow);
    sun.shadow.updateMatrices = (light, vp) => {
      this.beginShadowPass();
      shadowMatrices(light, vp);
    };
    scene.onAfterRender = () => this.endShadowPass();
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    // Eski haritanın fizik dünyası atılır; yeni harita kurulunca (startMode/startOnline) bağlanır
    this.physics.clear();
    this.world = new World(scene, this.textures);
    this.effects = new Effects(scene, this.textures, this.audio, this.quality);
    this.effects.physics = this.physics;
    this.effects.bloodOn = this.settings.blood;
    this.effects.setEnvironment(this.envMap);
    this.enemies = new EnemyManager(this);
    this.allies = new AllyManager(this);
    this.grenades = new GrenadeSystem(this);
    this.weapons = new PlayerWeapons(this);
    this.vehicles?.clear();
    this.mission?.flight?.stop();
    this.vehicles = new VehicleSystem(this);
    this.barrels = [];
    this.debris = [];
    // Menü arka planı Kızılkum'un köy bölümü (toplar göğe ateş eder)
    this.mission = new Mission(this, mode, mode === 'mission' ? this.level : MENU_LEVEL);
    if (env.weather) this.effects.addEmitter(weatherEmitter(env.weather, this));
    this.resize();
  }

  disposeScene() {
    this.endShadowPass();
    clearSoldierShadowSwaps();
    this.scene.traverse((o) => {
      if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    });
    if (this.world) {
      const mats = Object.values(this.world.materials);
      const dispose = () => mats.forEach((m) => m.dispose());
      if (this.sceneCompile) this.sceneCompile.then(dispose);
      else dispose();
      this.sceneCompile = null;
    }
    this.audio.stopRotor();
    this.scene = null;
  }

  buildNav() {
    this.nav = new NavGrid(this.world, this.world.navigationRegion ? .38 : .35);
    this.nav.generateCovers();
  }

  // Menü arka planı: haritanın üzerinde yavaş kamera turu
  async showMenu() {
    this.nadeAim?.hide();
    this.aimTag?.show('');
    this.state = 'menu';
    this.radioVoice?.cancel();
    this.comms?.hide();
    this.voice?.setTalk(false);
    this.mode = 'menu';
    this.input.enabled = false;
    this.input.enableTouch(false);
    document.body.classList.remove('playing');
    this.hud.show(false);
    this.clickToPlay.hidden = true;
    this.buildScene('menu');
    this.mission.data = null;
    this.buildMenuWorld();
    this.menus.show('menu', false);
    this.menus.stack = [];
    this.menus.needName();
    this.social.setPresence('menu');
    this.menus.notice(this.pendingNotice);
    this.pendingNotice = null;
  }

  buildMenuWorld() {
    // Görev haritası, düşmansız (yalnızca uçaksavarlar göğe ateş eder)
    const M = this.mission;
    M.mode = 'mission';
    M.build();
    this.enemies.clear();
    this.allies.clear();
    for (const a of M.aa || []) a.gunner = null; // nişancısız toplar göğe ateş etmeyi sürdürür
    M.objectives = [];
    M.radioQueue.length = 0;
    M.interactables.length = 0;
    this.menuT = 0;
    // Lobi operatörü: tim askeri, silahıyla kameraya dönük durur (zemin yüksekliği ışınla)
    this.lobbyOperatorId = currentChoice(this.settings).player;
    const op = createSoldier(LOBBY.type, ALLY.colors, operatorById(this.lobbyOperatorId)?.model || LOBBY.model, LOBBY.gun);
    const pos = new THREE.Vector3(LOBBY.op[0], 0, LOBBY.op[1]);
    const hit = this.world.raycast(_lobbyO.set(pos.x, 8, pos.z), _lobbyD.set(0, -1, 0), 12);
    if (hit) pos.y = hit.point.y;
    this.scene.add(op.root);
    this.lobbyOp = op;
    this.lobbyState = { pos, yaw: LOBBY.opYaw, vel: { x: 0, z: 0 }, crouch: false, aimPitch: 0, stance: 'alert', reload: -1, throw: -1, dist: LOBBY.camDist, mount: null, hideGun: false, offscreen: false };
  }

  // Operatör seçimini uygula: tim yuvaları (squad.json) ve kol kumaşı; kollar kuruluysa yeniden kurulur
  applyOperators() {
    const c = currentChoice(this.settings);
    applySquad(c.squad);
    const sleeve = sleeveColor(c.player);
    if (sleeve !== this.armSleeve) {
      this.armSleeve = sleeve;
      setArmSleeve(sleeve);
      this.viewmodel?.refreshArms();
    }
    return c;
  }

  // Lobideki operatör (operatör ekranında seçilen ya da önizlenen asker)
  setLobbyOperator(id) {
    if (!this.lobbyState || !this.lobbyOp || id === this.lobbyOperatorId) return;
    const op = operatorById(id);
    if (!op) return;
    this.lobbyOp.dispose();
    const s = createSoldier(LOBBY.type, ALLY.colors, op.model, LOBBY.gun);
    this.scene.add(s.root);
    this.lobbyOp = s;
    this.lobbyOperatorId = id;
  }

  // Bonus görev takibi: görev başında kurulur (tekrar oynamada ayara göre farklı bonuslar)
  startRun(mode) {
    this.commands.clear();
    this.wheel.close(false);
    this.ping.clear();
    // Yörünge noktaları yeni sahneye: ön derlemeden önce sahnede olsun (ilk pişirmede gölgelendirici derlenmesin)
    this.nadeAim.ensure();
    this.nadeAim.hide();
    this.chat.clear();
    this.run?.tracker.dispose();
    this.run = null;
    this.missionHud.hide();
    if (mode !== 'mission') return;
    const id = String(this.level.id);
    const record = this.save.data.missions[id] || null;
    const mission = levelMission(id, { reroll: !!this.settings.rerollBonuses && !!record?.completed });
    if (!mission) return;
    const tracker = new MissionTracker(this.events, mission, (i, kind) => this.missionHud.onChange(i, kind));
    this.run = { mission, tracker, record, levelId: id, difficulty: this.difficultyKey };
    this.missionHud.setup(mission, tracker, record, this.difficultyKey);
    this.events.emit(EV.MISSION_STARTED, { missionId: id, difficulty: this.difficultyKey });
  }

  // Görev sonu: bonuslar onaylanır, kredi verilir, sonuç kayda yazılır → ödül dökümü
  settleRun(success) {
    const R = this.run;
    if (!R) return null;
    this.run = null;
    this.missionHud.hide();
    const timeSec = this.mission.time;
    const results = R.tracker.finish(success, timeSec);
    const rw = computeRewards({ mission: R.mission, success, results, kills: this.stats.kills, difficulty: R.difficulty, record: R.record });
    if (rw.total > 0) this.economy.add(rw.total, success ? `Görev ${R.levelId} ödülü` : `Görev ${R.levelId} teselli`);
    this.save.update((d) => {
      d.missions[R.levelId] = mergeRecord(d.missions[R.levelId], { success, stars: rw.stars, results, timeSec });
      if (success) d.stats.missionsCompleted = (d.stats.missionsCompleted || 0) + 1;
      d.stats.kills = (d.stats.kills || 0) + this.stats.kills;
      // Yere düşme süreleri (§10): son örnekler ve ortalaması denge izlemesi için kayıtta
      if (this.stats.ttd.length) {
        d.stats.ttdSamples = [...(d.stats.ttdSamples || []), ...this.stats.ttd].slice(-BALANCE.ttdKeep);
        d.stats.ttdAvg = Math.round((d.stats.ttdSamples.reduce((a, b) => a + b, 0) / d.stats.ttdSamples.length) * 100) / 100;
      }
    }, { now: true });
    const ttd = this.stats.ttd.length ? this.stats.ttd.reduce((a, b) => a + b, 0) / this.stats.ttd.length : null;
    this.events.emit(EV.MISSION_ENDED, { missionId: R.levelId, success, timeSec, total: rw.total, stars: rw.stars, ttdAvg: ttd });
    return { ...rw, results };
  }

  // Bonus görev "Baskı Ustası": düşman timin baskı ateşi altında mı öldü?
  squadSuppressing(enemy) {
    return this.allies.isSuppressing(enemy);
  }

  // Kayıttaki teçhizat: { primary, secondary, armor, helmet, slots }
  get loadout() {
    return this.save.data.loadout;
  }

  setLoadout(primary, secondary) {
    this.loadouts.selectWeapon('primary', primary);
    this.loadouts.selectWeapon('secondary', secondary);
  }

  async startMode(mode, diffKey = 'normal', levelId = this.level.id) {
    await this.compiling;
    // Arkadaşlar "oyunda" görür
    this.social.setPresence('playing');
    this.audio.init();
    this.audio.stopMenuMusic();
    this.menus.hideAll();
    // Teçhizat ekranının silah stüdyosu (ikinci WebGL bağlamı, bütün silah dokuları) görevde bellek tutmasın
    releaseStudio();
    const L = loadingScreen();
    const level = LEVELS.find((l) => l.id === levelId) || LEVELS[0];
    const mapName = mode === 'mission' ? MAPS[level.map]?.name : MAPS.training.name;
    L.show(`${(mapName || 'Harita').toLocaleUpperCase('tr-TR')} İNŞA EDİLİYOR`);
    this.state = 'loading';
    try {
      if (mode === 'mission' && level.map === 'municipality') {
        L.step('Belediye binası yükleniyor', .15);
        setMunicipalityProp(await loadPropAsset('municipality'));
      }
      // Sketchfab araçları (giriş helikopterleri, tank, haritaya özgü modeller): gelmezse prosedürel model
      if (mode === 'mission') {
        L.step('Araç modelleri yükleniyor', 0.2);
        await this.loadVehiclesFor(level.map, true);
      }
      // Eğitim Merkezi'nin Sketchfab eşyaları (hedefler, kum torbası, çadır, kule…): gelmeyen yedek kutuyla çizilir
      if (mode === 'range') {
        L.step('Eğitim Merkezi kuruluyor', 0.15);
        // Araç sahasının eğitim tankı da Sketchfab T-90 (kurstan önce yüklü olmalı: tank sahne kurulurken yapılır)
        await Promise.all([this.loadTrainingProps(), this.loadVehiclesFor('training', false)]);
      }
      L.step('Harita ve düşmanlar yerleştiriliyor', 0.25);
      await nextPaint();
      this.mode = mode;
      this.difficultyKey = diffKey;
      this.level = level;
      const base = DIFFICULTY[diffKey] || DIFFICULTY.normal;
      this.difficulty = mode === 'mission' ? levelDifficulty(base, this.level) : base;
      this.stats = this.freshStats();
      this.cheats.god = false;
      this.buildScene(mode);
      this.mission.build();
      this.physics.setMap(this.world);
      L.step('Teçhizat hazırlanıyor', 0.6);
      await nextPaint();
      this.startRun(mode);
      // Sarf yuvaları silahlardan önce: satın alınmış el bombaları bomba sayısına eklenir
      this.kit.reset(mode === 'mission' ? this.loadouts.missionKit() : null);
      this.weapons.reset(this.mission.defaultLoadout());
      // Seviyenin başlangıç kontrol noktasını teçhizatla birlikte sessizce yeniden kaydet
      this.mission.saveCheckpoint(this.mission.checkpoint?.idx ?? 0, true);
      this.hud.bakeMinimap();
      this.player.applyCamera(this.camera, 0);
      L.step('Gölgelendiriciler derleniyor', 0.8);
      await nextPaint();
      // Giriş/deniz sahnesinin araçları (Seahawk, Tiger, gemiler, uçaklar) sonradan sahneye girer: gölgelendiricileri
      // derlenmemişse giriş sinematiğinin ortasında kare donuyordu (telefonda yarım saniyeyi aşar). Her birinin
      // gizli bir kopyası ön derleme süresince sahnede durur
      const warm = this.warmVehicles(mode === 'mission' ? this.vehiclesFor(level.map, true) : mode === 'range' ? this.vehiclesFor('training', false) : []);
      await this.precompile();
      this.warmFrame(warm);
      warm?.removeFromParent();
      // Yedek helikopter yalnız gölgelendiricisi derlensin diye sahnedeydi: her karede ~40 bin üçgen boşa çizilmesin
      if (this.mission.heliSpare) this.mission.heliSpare.root.visible = false;
    } catch (err) {
      // Yarım kalmış sahne oynatılmaz; oyuncu menüye dönüp yeniden deneyebilir
      L.fail('Harita açılamadı', err, 'Ana menüye dönüp yeniden dene. Sorun sürerse düşük grafikle açmayı dene.', true);
      return;
    }
    this.hud.resetTransient();
    this.hud.show(true);
    this.hud.setHealth(this.player.health.hp, this.player.health.max);
    this.events.emit('interact', null, 0);
    L.hide();
    this.state = 'playing';
    this.input.enabled = true;
    this.input.enableTouch(this.isTouch);
    document.body.classList.add('playing');
    this.audio.startAmbient(this.env.ambient);
    // Bölüm girişi sinematiği (ayar kapalıysa eski bölüm kartı)
    if (mode === 'mission' && this.settings.levelIntro !== false) this.intro.start();
    else if (mode === 'mission') this.hud.intro();
    this.input.requestLock();
  }

  // Görev ya da arena için Sketchfab araçlarını yükle (önbellekte kalır; ikinci açılışta beklemez)
  vehiclesFor(mapId, intro) {
    return [...new Set([...(intro ? VEHICLE_PROPS.always : ['t90']), ...(VEHICLE_PROPS.maps[mapId] || [])])];
  }

  async loadVehiclesFor(mapId, intro) {
    await Promise.all(this.vehiclesFor(mapId, intro).map((id) => loadVehicle(id, loadPropAsset)));
  }

  // Yükleme ekranının arkasında bir gerçek kare: compileAsync gölge geçişinin (derinlik) ve son işlemin bazı
  // gölgelendiricilerini derlemez; bunlar giriş sinematiğinin ilk karelerinde 6–7 gölgelendirici birden derleniyordu.
  // Araç kopyaları kameranın önüne, gölge haritasının içine gelir; kare çizilir, sonra sahneden çıkarılır
  warmFrame(warm) {
    try {
      if (warm) {
        this.camera.getWorldDirection(_sunFwd);
        _sunFwd.y = 0;
        _sunFwd.normalize();
        warm.position.copy(this.player.pos).addScaledVector(_sunFwd, VEHICLE_PROPS.warmAhead);
        warm.position.y = this.player.pos.y;
        warm.updateMatrixWorld(true);
      }
      this.renderer.shadowMap.needsUpdate = true;
      // compileAsync gölge derinliği çeşitlerini derlemez; bu kare derler. Gölge kamerası normalde ±48 m: uzaktaki
      // eşyanın (Eğitim Merkezi'nde devrilen çelik, manken) derinlik gölgelendiricisi oyuncu yaklaşınca oyunun
      // ortasında derleniyordu. Bu tek karede gölge bütün haritayı kapsar, uzakta gölgesi kapalı hücreler de girer
      const cam = this.sun?.shadow.camera;
      const B = this.world?.bounds;
      const keep = cam && { left: cam.left, right: cam.right, top: cam.top, bottom: cam.bottom, near: cam.near, far: cam.far };
      if (cam && B) {
        const ext = Math.max(B.maxx - B.minx, B.maxz - B.minz);
        Object.assign(cam, { left: -ext, right: ext, top: ext, bottom: -ext, near: -ext, far: ext + keep.far });
        cam.updateProjectionMatrix();
      }
      this.world?.warmShadows(true);
      try {
        this.renderFrame();
      } finally {
        this.world?.warmShadows(false);
        if (keep) {
          Object.assign(cam, keep);
          cam.updateProjectionMatrix();
          this.renderer.shadowMap.needsUpdate = true;
        }
      }
    } catch (err) {
      warnOnce('warmframe', `Isınma karesi atlandı (${err.message})`);
    }
  }

  // Ön derleme için araçların gizli kopyaları: oyuncunun görmediği yerde (haritanın çok altında) ama görünür, çünkü
  // compileAsync yalnız görünür nesneleri derler. Ön derlemeden hemen sonra sahneden çıkar
  warmVehicles(ids) {
    const group = new THREE.Group();
    group.position.set(this.player.pos.x, this.player.pos.y - VEHICLE_PROPS.warmDepth, this.player.pos.z);
    for (const id of ids) if (vehicleReady(id)) group.add(buildVehicle(id).root);
    if (!group.children.length) return null;
    this.scene.add(group);
    return group;
  }

  // Çevrim içi ısınma: maçta görülecek her asker görünümünden bir kopya (yakın ve uzak ağ, ayak gölgesi, elde silah)
  // ön derlemede ve ısınma karesinde çizilir, sonra atılır. Geometri ve dokular şablonla ortak: GPU'da kalır
  warmOnline(net) {
    const group = new THREE.Group();
    group.position.set(this.player.pos.x, this.player.pos.y - VEHICLE_PROPS.warmDepth, this.player.pos.z);
    const soldiers = [];
    for (const look of net.remotes.warmLooks(net.roster, net.slot)) {
      const s = createSoldier(...look);
      s.root.traverse((o) => {
        if (o.isSkinnedMesh) o.visible = true;
      });
      if (s.blob) s.blob.visible = true;
      s.root.visible = true;
      group.add(s.root);
      soldiers.push(s);
    }
    group.userData.soldiers = soldiers;
    this.scene.add(group);
    return group;
  }

  dropWarm(warm) {
    if (!warm) return;
    for (const s of warm.userData.soldiers || []) s.dispose();
    warm.removeFromParent();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    // Açık komut çarkı ve telsiz satırı duraklatma ekranında asılı kalmasın; dönen namlunun sesi kesilsin
    this.wheel.close(false);
    this.nadeAim.hide();
    this.aimTag.show('');
    this.audio.minigun(0, false);
    this.chat.closeChat();
    // Telsiz duraklatma ekranında konuşmasın; konuşma kipi dinlemeyi bırakır (sürdürünce yeniden dinler)
    this.radioVoice.cancel();
    this.comms.hide();
    this.voice.stop();
    this.input.exitLock();
    this.clickToPlay.hidden = true;
    this.menus.showPause();
  }

  resume() {
    this.menus.hideAll();
    this.state = 'playing';
    this.input.requestLock();
  }

  respawn() {
    this.vehicles?.exit(false, true);
    this.menus.hideAll();
    this.effects.add.clear();
    this.effects.smoke.clear();
    this.mission.restoreCheckpoint();
    this.hud.setHealth(this.player.health.hp, this.player.health.max);
    this.state = 'playing';
    this.input.requestLock();
  }

  toMenu() {
    if (this.net) return this.leaveOnline();
    // Görev yarıda bırakıldı: bonus yok, öldürme başına teselli (§6.3)
    const rw = this.state !== 'victory' ? this.settleRun(false) : null;
    this.menus.hideAll();
    this.pendingNotice = rw && rw.total > 0 ? `Görev yarıda kaldı · teselli ödülü +${rw.total.toLocaleString('tr-TR')} KR` : null;
    this.audio.stopAmbient();
    this.audio.startMenuMusic();
    this.showMenu();
  }

  // --- Çevrim içi maç (S4–S6) ---
  // Eşleşme ya da takım liderinin deneme odası: menüdeyse doğrudan katıl, oyundaysa kart göster
  onMatchFound(m) {
    if (this.net || !m) return;
    if (this.state === 'menu') this.joinMatch(m);
    else this.online.toast({ id: `mf${m.room}`, kind: 'match_found', payload: m, live: true });
  }

  joinMatch(m) {
    if (this.net || this.state === 'loading') return;
    if (this.mode !== 'menu') {
      // Tek oyunculu görev yarıda kalır (teselli ödülü, toMenu ile aynı)
      this.settleRun(false);
      this.audio.stopAmbient();
      this.menus.hideAll();
    }
    this.startOnline(m);
  }

  // Maçtaki silahlar: sunucunun onayladığı teçhizat (karşılama, sonra maç öncesi panelinin seçimi; roket ve el
  // bombası yok)
  onlineLoadout() {
    // Rekabetçide ana silah satın alınmadıysa yalnız tabanca (sunucu da aynı sırayı kurar: yuva dizinleri eşleşir)
    const ids = (this.net?.loadout || [ONLINE.defaultPrimary, ONLINE.defaultSecondary]).filter(Boolean);
    const weapons = {};
    const mods = {};
    // Eklentiler sunucuya gönderilenle aynı (sunucu aynı kuralla doğrular: shared/sim/mods.js)
    for (const id of ids) {
      weapons[id] = null;
      // Silah Yarışı'nda eklenti yok (sunucu merdivenin silahını eklentisiz kurar)
      mods[id] = this.net?.race ? null : this.gunsmith.modsFor(id);
    }
    return { weapons, slots: ids, grenades: this.net?.nades ? this.net.nades.frag : ONLINE.nades.fragCount, current: ids[0], mods };
  }

  matchTitle() {
    const W = this.net?.welcome;
    if (!W) return '';
    return `${modeTitle(W.mode)} · ${ARENAS[W.map]?.name || W.map}`;
  }

  async startOnline(match) {
    if (this.net || this.state === 'loading') return;
    await this.compiling;
    this.audio.init();
    this.audio.stopMenuMusic();
    this.menus.hideAll();
    releaseStudio();
    const L = loadingScreen();
    L.show(match.kind === 'sandbox' ? 'DENEME ODASI' : match.kind === 'campaign' ? 'GÖREVE BAĞLANILIYOR' : 'MAÇA BAĞLANILIYOR');
    this.state = 'loading';
    L.step(!match.p2p ? 'Sunucuya bağlanılıyor' : this.p2p.role === 'guest' ? 'Oda sahibine bağlanılıyor' : 'Oda hazırlanıyor', 0.1);
    const net = new GameClient(this, match);
    try {
      await net.connect();
    } catch (e) {
      net.close();
      L.fail(e.title || 'Bağlanılamadı', null, e.text, true);
      return;
    }
    this.net = net;
    this.social.setPresence('playing');
    try {
      L.step('Arena kuruluyor', 0.35);
      await this.loadVehiclesFor(net.welcome?.map || 'depo', false);
      await nextPaint();
      this.mode = 'online';
      this.difficultyKey = 'normal';
      this.difficulty = DIFFICULTY.normal;
      this.stats = this.freshStats();
      this.cheats.god = false;
      this.cheats.infiniteAmmo = false;
      this.timeScale = 1;
      this.startRun('online');
      this.buildScene('online');
      this.mission.build();
      this.physics.setMap(this.world);
      this.kit.resetOnline(net.nades?.smoke, net.nades?.flash);
      this.weapons.reset(this.onlineLoadout());
      this.hud.bakeMinimap();
      this.player.applyCamera(this.camera, 0);
      L.step('Gölgelendiriciler derleniyor', 0.8);
      // Oyuncu listesi bağlandıktan hemen sonra gelir: rakiplerin görünümleri ısınma karesine girsin
      await net.rosterArrived(ONLINE.warmRosterMs);
      const warm = this.warmOnline(net);
      await nextPaint();
      await this.precompile();
      this.warmFrame(warm);
      this.dropWarm(warm);
    } catch (err) {
      this.net = null;
      net.leave();
      L.fail('Arena açılamadı', err, 'Ana menüye dönüp yeniden dene.', true);
      return;
    }
    if (net.state === 'closed') {
      // Yüklenirken bağlantı koptu
      this.net = null;
      const e = net.error || net.errorOf('lost');
      L.fail(e.title, null, e.text, true);
      return;
    }
    this.hud.resetTransient();
    this.hud.show(true);
    this.hud.setHealth(this.player.health.hp, this.player.health.max);
    this.events.emit('interact', null, 0);
    L.hide();
    this.state = 'playing';
    this.input.enabled = true;
    this.input.enableTouch(this.isTouch);
    document.body.classList.add('playing');
    this.audio.startAmbient(this.env.ambient);
    this.matchHud.start(net);
    net.ready();
    this.input.requestLock();
  }

  // Oylamayla açılan sıradaki maç: eski odadan ayrıl, aynı oyuncuların ayrıldığı yeni odaya bağlan
  nextOnline(m) {
    const net = this.net;
    if (!net) return;
    this.net = null;
    net.leave();
    this.matchHud.stop();
    this.audio.stopAmbient();
    this.startOnline({ room: m.room, kind: 'match', mode: m.mode, map: m.map, p2p: !!net.match.p2p });
  }

  // Bağlantı koptu ya da oda kapandı. Maç bittiyse sonuç ekranı kalır (oyuncu düğmeyle döner)
  onNetClosed(err) {
    const net = this.net;
    if (!net) return;
    if (net.result) return;
    if (this.state === 'loading') return; // startOnline yüklemeden sonra görür
    this.leaveOnline(err);
  }

  leaveOnline(err = null) {
    const net = this.net;
    if (!net) return;
    this.net = null;
    const r = net.result;
    net.leave();
    this.matchHud.stop();
    this.menus.hideAll();
    this.audio.stopAmbient();
    this.audio.startMenuMusic();
    if (err) this.pendingNotice = `${err.title}: ${err.text}`;
    else if (r) this.pendingNotice = `Maç bitti · ${this.stats.kills} öldürme`;
    else this.pendingNotice = null;
    this.showMenu();
  }

  // --- Oyun olayları ---
  makeNoise(pos, radius, type) {
    this.enemies.onNoise(pos, radius, type);
  }

  // source: patlayanın türü (yalnız 'frag' el bombası; Eğitim Merkezi'nin bomba kursu roketi saymaz)
  explode(pos, radius, damage, owner, scale = 1, source = null) {
    this.stats.explosions++;
    this.effects.explosion(pos, scale);
    this.audio.explosion(pos, scale);
    applyRadialDamage(this, pos, radius, damage, owner);
    // Fizik: ölenlerin ragdoll'u (yukarıda kuruldu), yerdeki eşya ve kovanlar savrulur; zeminden parçalar saçılır
    this.physics.blast(pos, radius);
    this.effects.blastChunks(pos, scale, this.world.groundSurface(pos.x, pos.z));
    this.mission?.onExplosion?.(pos, radius, damage, owner);
    this.training?.onExplosion(pos, owner, source);
    this.makeNoise(pos, 90, 'explosion');
    // Yakındaki patlama görüşü beyazlatır
    const d = pos.distanceTo(this.player.pos);
    if (d < radius * 2.5) this.player.shake(clamp(1 - d / (radius * 2.5), 0, 1));
  }

  // Patlamanın görüntüsü, sesi ve fiziği (hasarsız): çevrim içinde hasar sunucudan gelir (grenades.netBlast)
  blastFx(pos, radius, scale = 1) {
    this.effects.explosion(pos, scale);
    this.audio.explosion(pos, scale);
    this.physics.blast(pos, radius);
    this.effects.blastChunks(pos, scale, this.world.groundSurface(pos.x, pos.z));
    const d = pos.distanceTo(this.player.pos);
    if (d < radius * 2.5) this.player.shake(clamp(1 - d / (radius * 2.5), 0, 1));
  }

  addScore(pts, label, head = false) {
    this.stats.score += pts;
    this.events.emit('score', pts, label, head);
  }

  onEnemyKilled(enemy, info) {
    if (info.source === 'player') {
      this.stats.kills++;
      const head = info.zone === 'head';
      if (head) this.stats.headshots++;
      // Öldürme yazısında askerin oyun adı: "+100  KAFA VURUŞU · FROST"
      const who = enemy.name ? ` · ${enemy.name.toLocaleUpperCase('en-US')}` : '';
      if (info.weapon !== 'melee') this.addScore(SCORE.kill + (head ? SCORE.headshot : 0), (head ? 'KAFA VURUŞU' : 'ETKİSİZ') + who, head);
    }
    if (enemy.robot) {
      if (info.source === 'player') this.addScore(ROBOT.score, 'ROBOT İMHA EDİLDİ');
      this.stats.robots = (this.stats.robots || 0) + 1;
    } else if (this.mode === 'mission' && Math.random() < 0.5) this.mission.spawnPouch(enemy.pos);
    this.events.emit('enemyKilled', enemy, info);
    const byPlayer = info.source === 'player';
    this.events.emit(EV.ENEMY_KILLED, {
      enemy,
      weaponId: info.weapon,
      slot: byPlayer ? WEAPONS[info.weapon]?.category || (info.weapon === 'melee' ? 'melee' : 'other') : null,
      headshot: info.zone === 'head',
      distance: enemy.pos.distanceTo(this.player.pos),
      armorBroken: !!enemy.armorBrokenBy,
      underSuppression: !!this.squadSuppressing?.(enemy),
      killer: byPlayer ? 'player' : info.source === 'ally' ? info.attacker?.callsign || 'ally' : info.source,
      enemyType: enemy.type,
      enemyName: enemy.name || '',
      inVehicle: byPlayer && !!this.vehicles?.driving,
    });
  }

  onPlayerDeath() {
    this.stats.deaths++;
    this.events.emit(EV.PLAYER_DIED, {});
    this.state = 'dying';
    this.deathT = 0;
    this.audio.hurt();
  }

  onMissionComplete() {
    this.state = 'victory';
    this.stats.time = this.mission.time;
    this.input.exitLock();
    this.clickToPlay.hidden = true;
    this.hud.show(false);
    this.input.enableTouch(false);
    // Sonraki seviyenin kilidi açılır; en iyi puan saklanır
    const lv = this.level;
    const P = this.progress;
    const {next, firstClear} = completeCampaignLevel(P, lv.id);
    const prev = P.best[lv.id];
    if (!prev || this.stats.score > prev.score) P.best[lv.id] = { score: this.stats.score, time: Math.round(this.stats.time), diff: this.difficultyKey };
    this.save.update(null, { now: true }); // P, kaydın progress nesnesinin kendisi
    const rewards = this.settleRun(true);
    this.menus.showVictory(this.stats, DIFFICULTY[this.difficultyKey]?.label || '', lv, next, firstClear, rewards);
  }

  // Konsol ve testler için: tüm seviyeleri aç
  unlockAllLevels() {
    this.progress.unlocked = LEVELS.length;
    this.save.update(null, { now: true });
  }

  findInteractable(eye, fwd) {
    return this.mission ? this.mission.findInteractable(eye, fwd) : null;
  }

  addDebris(mesh, vel, radius = 0.1) {
    // Fizik motoru varsa duvara/zemine çarpıp seken gerçek gövde; yoksa basit sekme (aşağıda)
    if (this.physics.addDebris(mesh, vel)) return;
    this.debris.push({ mesh, vel, radius, spin: new THREE.Vector3(rand(-8, 8), rand(-8, 8), rand(-8, 8)), rest: false });
    if (this.debris.length > 20) {
      const old = this.debris.shift();
      old.mesh.removeFromParent();
    }
  }

  updateDebris(dt) {
    for (const d of this.debris) {
      if (d.rest) continue;
      d.vel.y -= 14 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.z += d.spin.z * dt;
      if (d.mesh.position.y < d.radius) {
        d.mesh.position.y = d.radius;
        d.vel.y *= -0.35;
        d.vel.x *= 0.6;
        d.vel.z *= 0.6;
        d.spin.multiplyScalar(0.5);
        if (Math.abs(d.vel.y) < 0.4) d.rest = true;
      }
    }
  }

  // Konsol: seviyenin n. hedefine atla (test amaçlı)
  debugSkipTo(n) {
    this.menus.hideAll();
    this.state = 'playing';
    this.mission.skipTo(n);
  }

  // --- Ana döngü ---
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    // Kare hızı sınırı (Ayarlar; dokunmatikte otomatik 60): atlanan karede hiçbir şey güncellenmez, süre birikir
    if (!this.frameLimiter.ready(now, this.fpsCap)) return;
    const last = this.lastNow ?? now;
    // Zaman ilerlemediyse (Safari aynı zaman damgasıyla iki kare verebilir) kare atlanır: sıfır adımlı
    // güncellemeler bölmelerde NaN üretir, çizilecek yeni bir şey de yoktur
    if (this.lastNow !== undefined && !(now > last)) return;
    this.lastNow = now;
    // Uyarlanır dünya çözünürlüğü yalnız oyun sürerken ölçer (menü kendi sınırında, duraklatma ölçümü bozmasın)
    if (this.state === 'playing' && this.autoRes) {
      if (this.dynResIdle) {
        this.dynRes.restart();
        this.dynResIdle = false;
      } else if (this.dynRes.sample(now - last, targetFrameMs(this.fpsCap, FRAME))) this.resize();
    } else this.dynResIdle = true;
    let dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    // Komut çarkı açıkken oyun yavaşlar (ayar); çarkın kendisi gerçek girdilerle çalışır
    // Telsize yazarken de yavaşlar (ayar)
    const slow = this.state === 'playing' ? this.wheel.slow * (this.chat.open ? this.settings.chatSlowMo ?? 0.3 : 1) : 1;
    // Çevrim içinde oyun saati gerçek saattir (maç sunucuda sürer)
    if (!this.net) dt *= this.timeScale * slow;
    const I = this.input;
    try {
      // Telsiz seslendirmesi her durumda ilerler (duraklatmada yeni satır başlamaz: kuyruk orada boşaltılır)
      this.radioVoice.update(dt);
      this.voice.update(dt);
      this.comms.update(dt);
      I.pollGamepad(dt, this.settings.sensitivity);
      if (I.pressed('console') && (this.state === 'playing' || this.state === 'paused')) this.console.toggle();
      switch (this.state) {
        case 'menu':
          // Lobi durağan bir sahne: telefonda pil ve ısınma için en çok LOBBY.maxFps kare (ekran 60/120 Hz olsa da)
          this.menuAcc = (this.menuAcc || 0) + dt;
          if (this.menuAcc >= 1 / LOBBY.maxFps - 0.002) {
            this.updateMenu(this.menuAcc);
            this.menuAcc = 0;
          }
          break;
        case 'playing':
        case 'dying':
          this.updatePlaying(dt);
          break;
        case 'paused':
          // Çevrim içinde duraklatma menüsü açıkken de maç akar (oyuncu durur)
          if (this.net) this.updatePlaying(dt);
          else this.renderFrame();
          break;
        case 'dead':
        case 'victory':
          this.renderFrame();
          break;
        default:
          break;
      }
      this.errorStreak = 0;
    } catch (err) {
      console.error(err);
      this.lastError = err;
      // Her karede tekrarlayan hata oyunu dondurur: sessiz kalmak yerine ekrana yaz
      this.errorStreak = (this.errorStreak || 0) + 1;
      if (this.errorStreak === FRAME_ERROR_LIMIT) {
        this.state = 'error';
        this.input.exitLock();
        loadingScreen().fail('Oyun döngüsü durdu', err, 'Ana menüye dönüp yeniden dene.', true);
      }
    }
    I.endFrame();
  }

  updateMenu(dt) {
    this.time += dt;
    updateWind(this.time);
    this.menuT = (this.menuT || 0) + dt;
    const t = this.menuT;
    const cam = this.camera;
    // Lobi kamerası operatörün önünde; çok hafif nefes salınımı (CODM lobisi gibi durağan, canlı)
    const st = this.lobbyState;
    if (st) {
      const fx = -Math.sin(st.yaw);
      const fz = -Math.cos(st.yaw);
      const sw = Math.sin(t * LOBBY.swaySpeed) * LOBBY.swayAmp;
      cam.position.set(st.pos.x + fx * LOBBY.camDist + fz * sw, st.pos.y + LOBBY.camHeight + Math.sin(t * LOBBY.swaySpeed * 0.7) * LOBBY.swayAmp * 0.4, st.pos.z + fz * LOBBY.camDist - fx * sw);
      // Bakış noktası operatörün solunda (kameradan bakınca): operatör ekranın sağına kayar
      cam.lookAt(st.pos.x - fz * LOBBY.side, st.pos.y + LOBBY.lookHeight, st.pos.z + fx * LOBBY.side);
      this.lobbyOp.animate(dt, st);
    }
    if (Math.abs(cam.fov - LOBBY.fov) > 0.1) {
      cam.fov = LOBBY.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    this.audio.setListener(cam.position.x, cam.position.y, cam.position.z, 0);
    if (this.mission.aa) for (const a of this.mission.aa) a.update(dt);
    this.effects.update(dt, cam.position);
    this.followSun(cam.position);
    this.effects.setScale(this.height * this.worldPR, cam.fov);
    this.drawWorld(cam);
  }

  updatePlaying(dt) {
    const I = this.input;
    this.time += dt;
    updateWind(this.time);
    this.net?.frame(dt);
    // Maç öncesi teçhizat paneli açıkken Esc paneli kapatır (haritaya bak), duraklatmaz
    const prep = this.matchHud.prep;
    // Rekabetçi satın alma menüsü de öyle
    const buy = this.matchHud.comp.buyScreen;
    if (prep.open && I.pressed('pause')) prep.close(true);
    else if (buy.open && I.pressed('pause')) buy.close(true);
    else if (this.state === 'playing' && I.pressed('pause') && !this.console.open && this.intro.active) this.intro.skip();
    else if (this.state === 'playing' && I.pressed('pause') && !this.console.open) {
      this.pause();
      this.renderFrame();
      return;
    }
    // Kalkış sahnesinde oyuncu helikopterin içinde: kontrol yok, kamera kabinden bakar
    const cine = !!this.mission.takeoff || this.intro.active;
    // Telsize yazarken oyuncu durur (tuşlar yazı alanına gider)
    const netChat = this.matchHud.chat;
    const canAct = this.player.alive && !this.console.open && !this.chat.open && !netChat.open && this.state === 'playing' && !cine && !this.matchHud.overlayOpen;
    if (this.mode === 'mission' && canAct && !this.wheel.open && I.pressed('chat')) this.chat.openChat();
    // Çevrim içi maç sohbeti (M8): Y herkese, U ve Enter takıma (ölüyken de yazılır)
    if (this.net && netChat.active && !netChat.open && !netChat.wheel.open && !this.console.open && this.state === 'playing' && !this.matchHud.overlayOpen) {
      if (I.pressed('chatAll')) netChat.openInput(false);
      else if (I.pressed('chatTeam') || I.pressed('chat')) netChat.openInput(true);
    }
    if (this.console.open || cine) I.consumeLook();
    const driving = this.vehicles.driving || (this.mission.flight?.active ? this.mission.flight : null);
    if (cine) {
      if (driving) this.vehicles.exit(false, true);
      this.player.update(dt, NULL_INPUT);
      this.player.applyCamera(this.camera, dt); // görüş açısı (dürbün kapanır) ve dinleyici güncel kalsın
      if (this.intro.active) this.intro.applyCamera(this.camera);
      else this.mission.takeoffCamera(this.camera);
      const c = this.camera.position;
      this.audio.setListener(c.x, c.y, c.z, this.player.yaw);
    } else if (this.mission.flight?.active) {
      // Tahliye helikopterinde: pilot ya da kapı makinelisi (heliFlight.js)
      if (this.wheel.open) this.wheel.close(false);
      this.mission.flight.update(dt, canAct ? I : NULL_INPUT);
    } else if (driving) {
      // Araçta: oyuncunun yerine araç sürülür, kamera arkadan (vehicle.js); komut çarkı kapalı
      if (this.wheel.open) this.wheel.close(false);
      this.vehicles.drive(dt, canAct ? I : NULL_INPUT);
    } else {
      // Komut çarkı (T): açıkken fare dilim seçer (bakış dönmez), 1–4 ve tekerlek muhatap seçer
      const cmdOk = canAct && this.mode === 'mission';
      if (cmdOk) this.wheel.update(dt, I);
      else if (this.wheel.open) this.wheel.close(false);
      // Çevrim içi telsiz çarkı (T): aynı çark, telsiz kalıplarıyla; oyun yavaşlamaz
      if (canAct && this.net) netChat.wheel.update(dt, I);
      else if (netChat.wheel.open) netChat.wheel.close(false);
      this.player.update(dt, canAct ? I : NULL_INPUT);
      this.player.applyCamera(this.camera, dt);
      // Rekabetçi: ölüyken canlı bir takım arkadaşının gözünden izle (raunt içinde doğuş yok)
      if (this.net?.comp) this.matchHud.comp.updateCamera(dt, this.console.open ? NULL_INPUT : I);
    }
    this.camera.updateMatrixWorld();
    // Görüş konisi (askerler görüş dışındayken iskeletlerini seyrek günceller: inView)
    _projView.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.viewFrustum.setFromProjectionMatrix(_projView);
    const wheelOpen = this.wheel.open || netChat.wheel.open;
    // Sarf malzemesi takılırken silah kullanılmaz (kit kendi tuşlarını ve iptali okur); çark açıkken 3/4 muhatap seçer
    // Çevrim içinde geri sayım ve maç sonunda sis de atılmaz (sunucu kabul etmez; yuvadaki adet boşa düşmesin)
    const netHold = !!(this.net && (this.net.frozen || this.net.state !== 'playing'));
    this.kit.update(dt, canAct && !wheelOpen && !driving && !netHold ? I : NULL_INPUT, canAct && !driving);
    if (canAct && this.mode === 'mission' && !wheelOpen) {
      for (const action in SHORTCUTS) if (I.pressed(action)) this.commands.issue(SHORTCUTS[action], this.commands.addressee, { inputMethod: 'shortcut' });
      // Bağlamsal işaret (Z): nişangâhın baktığı şeye göre saldır / git / kaldır / temizle; çift basış iptal
      if (I.pressed('ping') && !this.player.down) this.ping.press();
      // Sesli komut: N basılıyken dinler, bırakınca tanınan cümle ayrıştırıcıya gider
      if (this.settings.voiceCommands && I.pressed('voice') && !this.voice.talk) this.voice.start();
      // Eller serbest konuşma kipi (K): aç/kapat
      if (I.pressed('talk')) this.voice.setTalk(!this.voice.talk);
    }
    // Çevrim içi takım işareti (Z; çift basış "düşman burada")
    if (canAct && this.net && !wheelOpen && I.pressed('ping')) netChat.markPressed();
    if (this.net) netChat.update();
    if (I.released('voice') && !this.voice.talk) this.voice.stop();
    this.chat.update(dt);
    this.commands.update();
    this.ping.update(dt);
    // Çevrim içinde geri sayım ve maç sonunda silah kullanılmaz (sunucu da kabul etmez)
    const armed = canAct && !driving && !this.kit.using && !wheelOpen && !netHold;
    this.weapons.update(dt, armed ? I : NULL_INPUT, armed);
    this.nadeAim.update();
    this.aimTag.update(dt);
    this.enemies.update(dt);
    this.allies.update(dt);
    this.grenades.update(dt);
    // Giriş sinematiğinde görev saati durur: bonus süresi ve açılış telsizi girişten sonra başlar
    if (!this.intro.active) this.mission.update(dt);
    if (this.mode === 'range') this.training.update(dt);
    this.intro.update(dt);
    this.mission.naval?.update(dt);
    this.physics.update(dt);
    this.updateDebris(dt);
    if (this.hitboxDebug?.on) this.hitboxDebug.update();
    this.effects.update(dt, this.camera.position);
    this.effects.setScale(this.height * this.worldPR, this.camera.fov);
    this.viewmodel.update(dt);
    this.hud.update(dt);
    if (this.net) {
      this.net.remotes.updateTags(this.hud, this.width, this.height);
      this.matchHud.comp.updateTags(this.hud, this.width, this.height);
      this.matchHud.coop.updateTags(this.hud, this.width, this.height);
      netChat.updateTags(this.hud, this.width, this.height);
      this.matchHud.streaks.updateMarks(this.hud, this.width, this.height);
      this.matchHud.update(dt, this.console.open ? NULL_INPUT : I);
    }
    this.netGraph.update(dt);
    this.missionHud.update(dt, canAct ? I : NULL_INPUT);
    this.audio.updateAmbient();
    this.stats.time = this.mission.time;
    this.indoor.update(dt);
    const lockMissing = this.state === 'playing' && !I.locked && !I.lockFailed && !I.touch.active && !this.console.open && !this.chat.open && !netChat.open && !cine && !this.matchHud.overlayOpen;
    this.clickToPlay.hidden = !lockMissing;
    if (this.state === 'dying') {
      this.deathT += dt;
      if (this.deathT > 2.2) {
        this.state = 'dead';
        this.input.exitLock();
        this.clickToPlay.hidden = true;
        this.menus.showDeath(this.deathCause === 'sea' ? SEA.tip : this.mission.randomTip());
        this.deathCause = null;
      }
    }
    this.renderFrame();
  }

  followSun(center) {
    const sun = this.sun;
    const snap = 2;
    // Gölge haritası bakılan yere: merkez oyuncunun önüne kayar (arkada kalan yer haritadan çıkar, çözünürlük
    // görünen alana harcanır, arkadaki nesneler gölge geçişinde çizilmez)
    this.camera.getWorldDirection(_sunFwd);
    _sunFwd.y = 0;
    const len = _sunFwd.length();
    const ahead = len > 1e-3 ? RENDER.shadowAhead / len : 0;
    const cx = Math.round((center.x + _sunFwd.x * ahead) / snap) * snap;
    const cz = Math.round((center.z + _sunFwd.z * ahead) / snap) * snap;
    sun.target.position.set(cx, 0, cz);
    sun.position.set(cx + this.sunDir.x * 150, this.sunDir.y * 150, cz + this.sunDir.z * 150);
    this.sky.position.copy(this.camera.position);
  }

  renderFrame() {
    // Bağlam düşükken (gpuGuard.js) çizim yok: üstteki bilgi perdesi görünür, oyun sürer
    if (this.gpu?.lost) return;
    const r = this.renderer;
    this.followSun(this.player.pos);
    this.drawWorld(this.camera);
    if (this.mode !== 'menu' && this.player.alive && this.state !== 'victory' && !this.mission?.takeoff && !this.mission?.flight?.active && !this.intro.active && !this.vehicles?.driving) this.viewmodel.render(r);
    this.comms.render(r);
  }
}

// Gökyüzü gölgelendiricisinin renk uniform'ları (ortam tablosundan)
function skyUniforms(sky, sunDir) {
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  return {
    sunDir: { value: sunDir },
    zenith: { value: new THREE.Color(sky.zenith) },
    horizon: { value: new THREE.Color(sky.horizon) },
    ground: { value: new THREE.Color(sky.ground) },
    glowCol: { value: v3(sky.glow) },
    discCol: { value: v3(sky.disc) },
    bandCol: { value: v3(sky.band) },
    stars: { value: sky.stars },
  };
}

// Hava durumu: kameranın çevresinde düşen kar ya da savrulan kül (duman havuzundan; ışık eklemez). Yoğunluk grafik
// kalitesine göre: düşük kalitede parçacık havuzu küçük. Yağmur ayrı: çizgiler (rain.js)
const WEATHER = {
  snow: { rate: 140, color: 0xf4f8ff, size: 0.07, fall: [-1.6, -0.9], drift: 0.6, life: 4.5, alpha: 0.9 },
  ash: { rate: 45, color: 0x7a7672, size: 0.06, fall: [-0.5, -0.15], drift: 0.9, life: 6, alpha: 0.7 },
};
function weatherEmitter(kind, game) {
  if (kind === 'rain') return rainStreaks(game.scene, game.quality);
  const W = WEATHER[kind];
  if (!W) return { rate: 0, spawn() {} };
  const low = game.quality === 'low';
  return {
    rate: W.rate * (low ? 0.35 : 1),
    spawn: (fx) => {
      const c = game.camera.position;
      const x = c.x + rand(-16, 16);
      const z = c.z + rand(-16, 16);
      const y = c.y + rand(1, 9);
      fx.smoke.spawn(x, y, z, rand(-W.drift, W.drift), rand(W.fall[0], W.fall[1]), rand(-W.drift, W.drift), W.life, W.size, W.size, fx._c.setHex(W.color), W.alpha, 0, 0, 0, 0.15);
    },
  };
}

// Menü arka planı için sahte seviye: Kızılkum'un köy bölümü, düşmansız
const MENU_LEVEL = { ...LEVELS[1], id: 0 };

// Konsol açıkken ya da ölüyken oyuncu girdisi yok
const NULL_INPUT = {
  isDown: () => false,
  pressed: () => false,
  released: () => false,
  move: () => ({ x: 0, y: 0 }),
  consumeLook: () => ({ dx: 0, dy: 0 }),
  touch: { active: false, sprint: false },
};

async function boot() {
  const L = loadingScreen();
  // PWA sürümünde yükleme düğmesi ve güncelleme satırı (diğer sürümlerde null)
  const pwa = setupPwa();
  L.step('Grafik sistemi başlatılıyor', 0.15);
  await nextPaint();
  let game;
  try {
    game = new Game();
  } catch (err) {
    const webgl = /webgl|context/i.test(String(err && err.message));
    L.fail(
      webgl ? '3B grafik açılamadı' : 'Oyun başlatılamadı',
      err,
      webgl
        ? 'Tarayıcı WebGL grafik bağlamı oluşturamadı. Donanım hızlandırmayı açıp, açık oyun sekmelerini kapatıp yeniden dene.'
        : null
    );
    return;
  }
  window.__game = game;
  game.pwa = pwa;
  let invited = '';
  try {
    L.step('Asker modelleri yükleniyor', 0.4);
    await nextPaint();
    await game.loadCharacters();
    L.step('Araç modelleri yükleniyor', 0.5);
    await nextPaint();
    await game.loadProps();
    L.step('Harita inşa ediliyor', 0.6);
    await nextPaint();
    // Davet bağlantısı (?sunucu=): sunucu Ayarlar'a kaydedilir, menüden sonra Çevrim içi ekranı açılır
    invited = game.social.consumeInvite();
    // Oda davet bağlantısı (?oda=123456): ad varsa açılıştan sonra odaya katılınır, yoksa ad girilince
    const roomInvite = game.p2p.consumeInvite();
    if (invited) game.pendingNotice = 'Sunucu bağlantısı kaydedildi; Çevrim içi bölümünden bağlanılıyor.';
    else if (roomInvite) game.pendingNotice = `Oda ${roomInvite.slice(0, 3)} ${roomInvite.slice(3)} davetine katılınıyor.`;
    // Ana kayıt bozuktu, çevrim dışı yedekten kurtarıldı (saveBackup.js): oyuncu adı ve çevrim içi hesap yedekte yok
    else if (game.save.recoveredFromBackup) game.pendingNotice = 'Kayıt bozulmuştu; ilerleme yedekten kurtarıldı. Çevrim içi hesap için yeniden bağlan.';
    game.showMenu();
    L.step('Gölgelendiriciler derleniyor', 0.85);
    await nextPaint();
    await game.precompile();
  } catch (err) {
    L.fail('Oyun başlatılamadı', err);
    return;
  }
  L.ready();
  // Çevrim içi: sunucu adresi ve ad varsa bağlan (yoksa durum "kapalı"; ad girilince kendiliğinden başlar).
  // Gölgelendirici derlemesinden sonra: derleme ana iş parçacığını uzun süre tutar, sunucu yoklaması süresini
  // doldurup "ulaşılamıyor" sayılır ve yeniden deneme aralığı büyür (yavaş telefonda bağlanma gecikirdi)
  game.social.start();
  // Fizik motoru (~4 MB WebAssembly) açılışı bekletmeden yüklenir; gelene dek ölüm ve sekme eski yoldan
  game.physics.init();
  if (invited && game.save.data.profile.name) game.online.open();
  else game.p2p.tryPendingJoin();
  pwa?.register();
  // Mağaza uygulaması: Android geri tuşu (duraklat / geri dön / çift basışla çık)
  game.native = setupNative(game);
  requestAnimationFrame((t) => game.frame(t));
  // Ses ve telsiz konuşması tarayıcıda ancak bir dokunuşun/tıklamanın/tuşun içinde başlar: iOS Safari ikisini de,
  // Chrome konuşmayı engeller; görev yüklenirken (bekleme sonrası) açılan ses askıda kalıyordu, iOS arka plandan
  // dönünce de askıya alır. Her etkileşimde açılır/sürdürülür; ilk etkileşimde menüdeyse müzik başlar
  let music = false;
  const unlockAudio = () => {
    game.audio.unlock();
    game.radioVoice.unlock();
    if (!music && game.state === 'menu') {
      music = true;
      game.audio.startMenuMusic();
    }
  };
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, unlockAudio, { capture: true, passive: true });
  window.claude?.hot?.snapshot?.(() => ({ settings: game.settings }));
  void saveSettings;
}

// Artifact çalışma ortamı sıcak yeniden yükleme için hot.ready sunar; geri çağrı gelmezse
// oyun yine de açılsın diye kısa bir süre sonra kendimiz başlatırız (bir kez).
let started = false;
function start() {
  if (started) return;
  started = true;
  boot();
}
const hot = typeof window !== 'undefined' ? window.claude?.hot : null;
if (hot?.ready) {
  hot.ready(start);
  setTimeout(start, HOT_READY_FALLBACK_MS);
} else start();
