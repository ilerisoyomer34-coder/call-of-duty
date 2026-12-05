// Çevrim içi ekranı (çok oyunculu S2–S3): arkadaşlar, oyuncu arama, istekler, takım paneli ve oyunun her yerinde
// görünen bildirim kartları (arkadaşlık isteği, kabul, takım daveti). Veri social.js'ten, olaylarla gelir.
// Kullanıcı metni hep textContent ile yazılır (adlar sunucudan gelir, HTML olarak yorumlanmaz).
import { NET } from './config.js';
import { EV } from './events.js';
import { displayName } from '../shared/names.js';
import { errorText, banText } from './net/social.js';
import { rankEmblem } from './lobby.js';
import ARENAS from './data/arenas.json' with { type: 'json' };
import { inviteUrl, probeServer, serverInputError } from './net/servers.js';
import { saveSettings } from './settings.js';
import MODES from './data/modes.json' with { type: 'json' };
import { COOP_LEVELS, COOP_LEVEL_IDS } from '../shared/sim/coop.js';

// Seviye seçilerek başlatılan mod (Kampanya Co-op'u): eşleştirme kuyruğu yerine "Görevi başlat"
const isCampaignMode = (id) => !!MODES.modes.find((m) => m.id === id)?.campaign;

const $ = (id) => document.getElementById(id);
const STATUS_TEXT = { menu: 'Menüde', playing: 'Oyunda', offline: 'Çevrim dışı' };
const modeName = (id) => MODES.modes.find((m) => m.id === id)?.name || id;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(text, fn, cls = 'btn small') {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}

// Satır: durum noktası, ad, etiket, durum metni, eylem düğmeleri
function row(p, statusText, actions = []) {
  const r = el('div', 'onRow');
  r.dataset.id = p.id;
  r.append(el('i', `dot ${p.status || 'offline'}`), el('span', 'nm', p.name), el('span', 'tg', `#${p.tag}`));
  if (statusText) r.append(el('span', 'st', statusText));
  const a = el('div', 'acts');
  for (const x of actions) a.append(x);
  r.append(a);
  return r;
}

export class OnlineScreen {
  constructor(game, menus) {
    this.game = game;
    this.menus = menus;
    this.social = game.social;
    this.tab = 'friends';
    this.results = [];
    this.searchTimer = null;
    this.confirmRemove = null;
    this.modFor = null; // "⋯" ile bildir/engelle şeridi açık olan oyuncu
    $('btnOnline').addEventListener('click', () => {
      game.audio.init();
      game.audio.uiClick();
      this.open();
    });
    for (const t of document.querySelectorAll('.onTab')) t.addEventListener('click', () => this.setTab(t.dataset.tab));
    $('onSearchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.search(true);
    });
    $('onSearchInput').addEventListener('input', () => {
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.search(false), NET.searchDebounceMs);
    });
    $('btnOnRetry').addEventListener('click', () => this.social.start());
    $('onServerForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.connectServer();
    });
    $('btnSrvCopy').addEventListener('click', () => this.copyInvite());
    $('onServerInput').addEventListener('input', () => {
      if (!this.serverError) return;
      this.serverError = '';
      this.renderServer();
    });
    // Ekran açıkken bağlı sunucunun oyuncu sayısı tazelenir
    setInterval(() => this.refreshInfo(), NET.infoRefreshSec * 1000);
    $('btnPartyLeave').addEventListener('click', () => this.act(() => this.social.leaveParty(), 'Takımdan ayrıldın'));
    // Maç ara / iptal: takımda lider arar (üyeler iptal edebilir); takımsız oyuncu kendi seçtiği modla
    $('btnPartyFind').addEventListener('click', () => {
      const S = this.social;
      if (S.queue) this.act(() => S.cancelQueue(), 'Arama iptal edildi');
      // Kampanya kuyruğa girmez: lider seçtiği seviyeyi takımla hemen açar
      else if (isCampaignMode(this.currentMode())) this.act(() => S.startCampaign(this.coopLevel()));
      else this.act(() => S.queueMatch(this.currentMode()));
    });
    $('btnSandbox').addEventListener('click', () => this.act(() => this.social.openSandbox()));
    $('btnRoomCreate').addEventListener('click', () => this.act(() => this.social.openRoom(), 'Oda açıldı: kodu arkadaşına gönder'));
    $('ppJoinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = $('ppJoinInput');
      const code = inp.value.replace(/\D/g, '');
      if (code.length !== 6) return this.msg(errorText('bad_code'), 'bad');
      this.act(() => this.social.joinRoom(code), 'Odaya girdin').then(() => (inp.value = ''));
    });
    $('btnCodeCopy').addEventListener('click', () => this.copyCode());
    const ev = game.events;
    ev.on(EV.QUEUE_CHANGED, () => this.renderParty());
    ev.on(EV.SOCIAL_STATUS, (e) => {
      this.render();
      // Bağlanınca oyuncu sayısı kendini de içersin (bağlanmadan önce okunmuştu)
      if (e?.status === 'online') this.refreshInfo();
    });
    ev.on(EV.FRIENDS_CHANGED, () => this.render());
    ev.on(EV.PARTY_CHANGED, (e) => this.onParty(e?.party));
    ev.on(EV.PROFILE_CHANGED, () => this.renderHead());
    ev.on(EV.NOTIFICATION, (n) => {
      if (n) this.toast(n);
      this.renderBadges();
      if (this.isOpen) this.renderRequests();
    });
    this.render();
    // Kuyruk süresi saniyede bir (yalnız arama sürerken)
    setInterval(() => {
      if (this.social.queue && !$('partyPanel').hidden) this.renderQueue();
    }, 1000);
  }

  get isOpen() {
    return this.menus.current === 'onlineScreen';
  }

  open(tab) {
    if (tab) this.tab = tab;
    this.menus.show('onlineScreen');
    this.setTab(this.tab);
    this.render();
    this.social.markSeen();
  }

  setTab(tab) {
    this.tab = tab;
    for (const t of document.querySelectorAll('.onTab')) t.classList.toggle('on', t.dataset.tab === tab);
    for (const p of document.querySelectorAll('.onPane')) p.hidden = p.dataset.pane !== tab;
    if (tab === 'search' && !this.game.input.touch.active) setTimeout(() => $('onSearchInput').focus({ preventScroll: true }), 30);
    if (tab === 'requests') this.social.markSeen();
    if (tab === 'profile') this.renderProfile();
  }

  // Çevrim içi rütbe (sunucunun yazdığı çevrim içi XP), toplamlar ve son maçlar (GET /api/stats)
  async renderProfile() {
    const root = $('onProfile');
    if (this.social.status !== 'online') {
      root.textContent = 'İstatistikler için sunucuya bağlan.';
      return;
    }
    root.textContent = 'Yükleniyor…';
    let s;
    try {
      s = await this.social.stats();
    } catch (e) {
      root.textContent = errorText(e.code);
      return;
    }
    root.textContent = '';
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const head = el('div', 'opHead');
    const who = el('div');
    const xp = el('div', 'opXp');
    const bar = el('i');
    bar.style.width = `${Math.round(s.frac * 100)}%`;
    xp.append(bar);
    who.append(el('b', null, `${s.rank} · Seviye ${s.level}`), el('small', null, `Çevrim içi rütbe · ${s.xp.toLocaleString('tr-TR')} XP`), xp);
    head.append(rankEmblem(s.rankIndex), who);
    const kd = s.deaths ? (s.kills / s.deaths).toFixed(2) : s.kills.toFixed(2);
    const grid = el('div', 'opGrid');
    const winPct = s.matches ? Math.round((s.wins / s.matches) * 100) : 0;
    for (const [v, label] of [
      [s.matches, 'MAÇ'],
      [`%${winPct}`, 'GALİBİYET'],
      [s.kills, 'ÖLDÜRME'],
      [s.deaths, 'ÖLÜM'],
      [kd.replace('.', ','), 'Ö/Ö ORANI'],
      [s.headshots, 'KAFADAN'],
      [s.best_streak, 'EN İYİ SERİ'],
      [s.streaks_used, 'SERİ ÖDÜLÜ'],
    ]) {
      const c = el('div');
      c.append(el('b', null, String(v)), el('small', null, label));
      grid.append(c);
    }
    const hist = el('div', 'opHist');
    hist.append(el('h3', null, 'SON MAÇLAR'));
    if (!s.history.length) hist.append(el('p', 'tip', 'Henüz çevrim içi maç yok.'));
    const RES = { win: 'ZAFER', loss: 'YENİLGİ', draw: 'BERABERE' };
    for (const h of s.history) {
      const r = el('div', 'opRow');
      const mode = MODES.modes.find((m) => m.id === h.mode)?.short || h.mode;
      r.append(el('span', h.result, RES[h.result] || h.result), el('span', null, `${mode} · ${ARENAS[h.map]?.name || h.map}`), el('span', null, `${h.kills}/${h.deaths}`), el('span', null, `+${h.xp} XP`));
      hist.append(r);
    }
    root.append(head, grid, hist);
  }

  msg(text, kind = '') {
    const m = $('onMsg');
    m.textContent = text || '';
    m.className = `onMsg ${kind}`;
  }

  // Eylem: düğmeleri kilitlemeden çağır, hata ya da başarı satırı yaz
  async act(fn, okText) {
    try {
      const r = await fn();
      if (okText) this.msg(okText, 'good');
      return r;
    } catch (e) {
      this.msg(errorText(e.code), 'bad');
      return null;
    }
  }

  // Oyuncu satırının eylemleri: "⋯" basılınca yerlerini bildir/engelle şeridi alır (App Store 1.2: kullanıcı
  // içeriği olan uygulamada şikâyet ve engelleme). Şikâyet sunucu sahibine gider, engellenen seni bulamaz
  withMod(p, acts) {
    const S = this.social;
    const redraw = () => {
      this.renderFriends();
      this.renderResults();
      this.renderRequests();
    };
    if (this.modFor !== p.id) {
      const more = button('⋯', () => {
        this.modFor = p.id;
        redraw();
      }, 'btn small more');
      more.title = 'Bildir ya da engelle';
      more.setAttribute('aria-label', `${p.name}: bildir ya da engelle`);
      return [...acts, more];
    }
    const done = () => {
      this.modFor = null;
      redraw();
    };
    return [
      button('Adı bildir', () => this.act(() => S.report(p.id, 'name'), 'Şikâyetin sunucu sahibine iletildi').then(done)),
      button('Taciz / hile bildir', () => this.act(() => S.report(p.id, 'abuse'), 'Şikâyetin sunucu sahibine iletildi').then(done)),
      button('Engelle', () => this.act(() => S.block(p.id), `${displayName(p.name, p.tag)} engellendi`).then(() => {
        this.results = this.results.filter((x) => x.id !== p.id);
        done();
      }), 'btn small danger'),
      button('Vazgeç', done),
    ];
  }

  render() {
    this.renderHead();
    this.renderFriends();
    this.renderRequests();
    this.renderParty();
    this.renderBadges();
    if (this.results.length) this.renderResults();
  }

  // Yapıştırılan bağlantıyla bağlan: geçersizse gerekçe, geçerliyse yeni adres kaydedilip yeniden bağlanılır
  async connectServer() {
    const input = $('onServerInput');
    const r = await this.social.useServer(input.value);
    if (!r.ok) {
      this.serverError = serverInputError(r.error);
      this.renderServer();
      return;
    }
    this.serverError = '';
    input.value = r.url;
    input.blur();
    this.renderServer();
  }

  async copyInvite() {
    const link = inviteUrl(this.social.serverUrl, NET.gameUrl);
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      /* pano izni yok: bağlantı alana yazılıp seçilir */
    }
    const input = $('onServerInput');
    if (!ok) {
      input.value = link;
      input.select();
    }
    this.msg(ok ? 'Davet bağlantısı kopyalandı; arkadaşına gönder.' : 'Bağlantı alanda seçildi; kopyalayıp gönder.');
  }

  async refreshInfo() {
    const S = this.social;
    if (!this.isOpen || S.status !== 'online') return;
    const url = S.serverUrl;
    const info = await probeServer(url);
    if (info && url === S.serverUrl && S.status === 'online') {
      S.info = { ...S.info, ...info };
      this.renderServer();
    }
  }

  renderServer() {
    const S = this.social;
    const input = $('onServerInput');
    if (document.activeElement !== input && !this.serverError) input.value = S.serverUrl;
    const box = $('onSrvText').parentElement;
    const t = $('onSrvText');
    t.textContent = '';
    box.classList.toggle('bad', !!this.serverError);
    if (this.serverError) t.textContent = this.serverError;
    else if (S.status === 'online' && S.info) {
      t.append(el('b', '', `Bağlı: ${S.info.name || 'sunucu'}`), document.createTextNode(` · ${Math.max(1, S.info.online)} oyuncu çevrim içi`));
    } else if (S.status === 'connecting') t.textContent = 'Bağlanılıyor…';
    $('btnSrvCopy').hidden = !(S.status === 'online' && /^https:/.test(S.serverUrl));
  }

  renderHead() {
    const S = this.social;
    this.renderServer();
    $('onMeName').textContent = S.me() || 'Adsız';
    const st = S.status;
    $('onDot').className = `dot ${st === 'online' ? 'online' : st}`;
    $('onState').textContent = st === 'online' ? 'çevrim içi' : st === 'connecting' ? 'bağlanıyor…' : st === 'error' ? 'bağlantı yok' : 'çevrim dışı';
    const off = $('onOff');
    off.hidden = st === 'online';
    let title = '';
    let text = '';
    let retry = false;
    if (st === 'off' && S.reason === 'noname') {
      title = 'Önce oyuncu adını gir.';
    } else if (st === 'off') {
      title = 'Sunucu seçilmedi.';
      text = 'Sunucu sahibinin gönderdiği bağlantıyı yukarıdaki alana yapıştır ya da bağlantıya tıkla. Adın ve tek oyunculu ilerlemen bu cihazda saklı.';
    } else if (st === 'connecting') {
      title = 'Sunucuya bağlanılıyor…';
    } else if (st === 'error') {
      title = S.reason === 'lost' ? 'Sunucu bağlantısı koptu.' : 'Sunucu kapalı ya da ulaşılamıyor.';
      text = S.reason === 'lost' ? 'Yeniden deneniyor.' : 'Sunucu bilgisayarı kapalı olabilir ya da bağlantı eskimiş olabilir (sunucu her açılışta yeni bağlantı verir): sahibinden yeni bağlantıyı iste. Birkaç saniyede bir yeniden denenecek.';
      retry = true;
    }
    $('onOffTitle').textContent = title;
    $('onOffText').textContent = text;
    $('btnOnRetry').hidden = !retry;
    const sub = $('btnOnlineSub');
    if (sub) sub.textContent = st === 'online' ? `${S.lists.friends.filter((f) => f.status !== 'offline').length} arkadaş çevrim içi` : 'Arkadaşlar, istekler ve takım';
  }

  renderBadges() {
    const n = this.social.pendingCount();
    for (const id of ['onBadge', 'cntRequests']) {
      const b = $(id);
      b.hidden = !n;
      b.textContent = String(n);
    }
    $('cntFriends').textContent = this.social.lists.friends.length ? String(this.social.lists.friends.length) : '';
  }

  renderFriends() {
    const box = $('onFriends');
    box.textContent = '';
    const S = this.social;
    if (S.status !== 'online') return;
    const list = [...S.lists.friends].sort((a, b) => (a.status === 'offline') - (b.status === 'offline') || a.name.localeCompare(b.name, 'tr'));
    if (!list.length) {
      box.append(el('div', 'onEmpty', 'Henüz arkadaşın yok. "Oyuncu ara" sekmesinden arkadaşının adını yazıp istek gönder.'));
      return;
    }
    const inParty = new Set(S.party?.members.map((m) => m.id) || []);
    for (const f of list) {
      const acts = [];
      if (f.status !== 'offline' && !inParty.has(f.id)) acts.push(button('Davet et', () => this.act(() => this.social.invite(f.id), `${f.name} takıma davet edildi`)));
      if (inParty.has(f.id)) acts.push(el('span', 'st', 'Takımda'));
      const sure = this.confirmRemove === f.id;
      acts.push(
        button(sure ? 'Emin misin?' : 'Çıkar', () => {
          if (!sure) {
            this.confirmRemove = f.id;
            this.renderFriends();
            return;
          }
          this.confirmRemove = null;
          this.act(() => this.social.remove(f.id), `${f.name} arkadaşlıktan çıkarıldı`);
        })
      );
      box.append(row(f, STATUS_TEXT[f.status] || '', this.withMod(f, acts)));
    }
  }

  async search(force) {
    const q = $('onSearchInput').value.trim();
    if (this.social.status !== 'online') return;
    if (q.replace('#', '').length < NET.searchMin) {
      if (force) this.msg(errorText('query_short'), 'bad');
      this.results = [];
      $('onResults').textContent = '';
      return;
    }
    const r = await this.act(() => this.social.search(q));
    if (!r) return;
    this.results = r;
    this.msg(r.length ? '' : 'Bu adla oyuncu bulunamadı');
    this.renderResults();
  }

  // Arama sonuçları ilişkiye göre: istek gönder / gönderildi · iptal / kabul et · reddet / arkadaşsın
  renderResults() {
    const box = $('onResults');
    box.textContent = '';
    const S = this.social;
    const rel = (p) => {
      if (S.lists.friends.some((f) => f.id === p.id)) return 'friend';
      if (S.lists.outgoing.some((f) => f.id === p.id)) return 'outgoing';
      if (S.lists.incoming.some((f) => f.id === p.id)) return 'incoming';
      return 'none';
    };
    for (const p of this.results) {
      const r = rel(p);
      const acts = [];
      if (r === 'none') acts.push(button('İstek gönder', () => this.act(() => S.request(p.id), `${displayName(p.name, p.tag)} kişisine istek gönderildi`), 'btn small primary'));
      else if (r === 'outgoing') {
        const sent = el('span', 'st', 'İstek gönderildi');
        acts.push(sent, button('İptal', () => this.act(() => S.remove(p.id), 'İstek geri alındı')));
      } else if (r === 'incoming') {
        acts.push(button('Kabul et', () => this.act(() => S.respond(p.id, true), `${p.name} ile artık arkadaşsınız`), 'btn small primary'), button('Reddet', () => this.act(() => S.respond(p.id, false), 'İstek reddedildi')));
      } else acts.push(el('span', 'st', 'Arkadaşsın'));
      box.append(row(p, STATUS_TEXT[p.status] || '', this.withMod(p, acts)));
    }
  }

  renderRequests() {
    const box = $('onRequests');
    box.textContent = '';
    const S = this.social;
    if (S.status !== 'online') return;
    const now = Date.now();
    const invites = S.invites.filter((x) => x.expires > now);
    for (const inv of invites) {
      box.append(row({ ...inv.from, status: 'menu' }, `Takım daveti · ${modeName(inv.mode)}`, [button('Katıl', () => this.act(() => S.respondInvite(inv.id, true), 'Takıma katıldın'), 'btn small primary'), button('Reddet', () => this.act(() => S.respondInvite(inv.id, false)))]));
    }
    for (const p of S.lists.incoming) {
      box.append(row({ ...p, status: 'offline' }, 'Arkadaşlık isteği', this.withMod(p, [button('Kabul et', () => this.act(() => S.respond(p.id, true), `${p.name} ile artık arkadaşsınız`), 'btn small primary'), button('Reddet', () => this.act(() => S.respond(p.id, false), 'İstek reddedildi'))])));
    }
    for (const p of S.lists.outgoing) {
      box.append(row({ ...p, status: 'offline' }, 'Yanıt bekleniyor', [button('İptal', () => this.act(() => S.remove(p.id), 'İstek geri alındı'))]));
    }
    // Son bildirimler (kabul edilen istekler)
    for (const n of S.notifications.filter((x) => x.kind === 'friend_accepted' && x.from).slice(0, 5)) {
      box.append(row({ ...n.from, status: 'offline' }, 'isteğini kabul etti'));
    }
    if (!box.children.length) box.append(el('div', 'onEmpty', 'Bekleyen istek ya da davet yok.'));
    // Engellenenler: engel buradan kaldırılır
    if (S.lists.blocked?.length) {
      box.append(el('div', 'onSub', 'Engellediklerin'));
      for (const p of S.lists.blocked) box.append(row({ ...p, status: 'offline' }, 'Engelli', [button('Engeli kaldır', () => this.act(() => S.unblock(p.id), 'Engel kaldırıldı'))]));
    }
  }

  onParty(party) {
    const before = this.lastPartyId;
    this.lastPartyId = party?.id || null;
    if (party && party.id !== before && party.leader !== this.social.myId) this.toast({ id: `pj${party.id}`, kind: 'party_joined', live: true, payload: party });
    this.renderParty();
    this.renderFriends();
  }

  // Takımda mod liderin seçimi; takımsızken oyuncunun kendi seçimi (ayar)
  currentMode() {
    const S = this.social;
    if (S.party) return S.party.mode;
    const m = this.game.settings.onlineMode;
    return MODES.modes.some((x) => x.id === m && x.available) ? m : MODES.modes.find((x) => x.available)?.id || MODES.modes[0].id;
  }

  // Kampanya Co-op'unun seviyesi (liderin seçimi, ayar)
  coopLevel() {
    const id = String(this.game.settings.coopLevel || '');
    return COOP_LEVELS[id] ? id : COOP_LEVEL_IDS[0];
  }

  renderLevels(leader) {
    const box = $('ppLevels');
    box.textContent = '';
    const cur = this.coopLevel();
    for (const id of COOP_LEVEL_IDS) {
      const L = COOP_LEVELS[id];
      const b = el('button', `ppLevel${id === cur ? ' on' : ''}`);
      b.type = 'button';
      b.dataset.level = id;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(id === cur));
      b.append(el('b', '', id), document.createTextNode(L.name), el('small', '', `${L.stages.length} aşama`));
      b.disabled = !leader;
      b.addEventListener('click', () => {
        this.game.settings.coopLevel = id;
        saveSettings(this.game.settings);
        this.renderParty();
      });
      box.append(b);
    }
  }

  setSoloMode(id) {
    this.game.settings.onlineMode = id;
    saveSettings(this.game.settings);
    this.renderParty();
  }

  // Oyun paneli: çevrim içiyken hep görünür. Takımdaysa üyeler, modu lider seçer; takımsızken tek başına
  renderParty() {
    const S = this.social;
    const online = S.status === 'online';
    $('partyPanel').hidden = !online;
    if (!online) return;
    const p = S.party;
    const leader = !p || p.leader === S.myId;
    const modeId = this.currentMode();
    $('ppTitle').textContent = p ? 'Takım' : 'Oyna';
    $('ppCount').textContent = p ? `${p.members.length} kişi · ${modeName(p.mode)}` : `Tek başına · ${modeName(modeId)}`;
    const box = $('ppMembers');
    box.textContent = '';
    if (p) {
      for (const m of p.members) {
        const acts = [];
        if (m.id === p.leader) acts.push(el('span', 'st', '★ Lider'));
        if (leader && m.id !== S.myId) acts.push(button('Çıkar', () => this.act(() => S.kick(m.id))));
        box.append(row(m, m.id === S.myId ? 'sen' : STATUS_TEXT[m.status] || '', acts));
      }
    }
    box.hidden = !p;
    this.renderRoom(p, leader);
    const modes = $('ppModes');
    modes.textContent = '';
    for (const md of MODES.modes) {
      const b = el('button', `ppMode${md.id === modeId ? ' on' : ''}`);
      b.type = 'button';
      b.dataset.mode = md.id;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(md.id === modeId));
      b.append(document.createTextNode(md.name), el('small', '', `${md.players} · ${md.available ? 'hazır' : 'yakında'}`));
      b.disabled = !leader || !!S.queue;
      b.addEventListener('click', () => (p ? this.act(() => S.setMode(md.id)) : this.setSoloMode(md.id)));
      modes.append(b);
    }
    const mode = MODES.modes.find((m) => m.id === modeId);
    const camp = !!mode?.campaign;
    $('ppLevels').hidden = !camp;
    if (camp) this.renderLevels(leader);
    const find = $('btnPartyFind');
    find.textContent = S.queue ? 'İptal' : camp ? 'Görevi başlat' : 'Maç ara';
    find.disabled = S.queue ? false : !(leader && mode?.available);
    $('btnSandbox').disabled = !leader || !!S.queue;
    $('btnPartyLeave').hidden = !p;
    this.renderQueue();
    $('ppNote').textContent = camp
      ? leader
        ? `"Görevi başlat": seçtiğin görevi ${p ? 'takımınla' : 'tek başına'} baştan sona oynarsın; eksik yerlerde Alfa Timi. Hedefler sırayla, ölen toplanma noktasında doğar.`
        : 'Görevi takım lideri seçip başlatır.'
      : mode?.available
      ? leader
        ? `"Maç ara": karışık oyuncularla eşleşirsin${p ? 'iz; takımın aynı tarafta' : ''}, eksik yerleri yapay zekâ doldurur. "Deneme odası": ${p ? 'takımınla' : 'tek başına'} serbest atış alanı.`
        : 'Maçı ve deneme odasını takım lideri başlatır.'
      : `${mode?.name || 'Bu mod'} çok yakında. Şimdilik Takım Ölüm Maçı, Ölüm Maçı ve Co-op hazır.`;
  }

  // Oda kodu kutusu: kod varsa büyük yazılır, yoksa Oda oluştur + kodla katıl
  renderRoom(p, leader) {
    const code = p?.code || '';
    $('ppCodeBox').hidden = !code;
    $('ppCode').textContent = code ? `${code.slice(0, 3)} ${code.slice(3)}` : '';
    $('btnRoomCreate').hidden = !!code || !leader;
    $('ppJoinForm').hidden = !!p && p.members.length > 1;
  }

  async copyCode() {
    const code = this.social.party?.code;
    if (!code) return;
    const text = `Demir Şafak odama gel! Çevrim içi → Oda kodu: ${code}`;
    let ok = false;
    try {
      if (navigator.share && this.game.isTouch) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch {
      /* paylaşım iptal ya da pano izni yok */
    }
    this.msg(ok ? 'Oda kodu kopyalandı; arkadaşına gönder.' : `Oda kodu: ${code}`, ok ? 'good' : '');
  }

  renderQueue() {
    const q = this.social.queue;
    $('ppQueue').hidden = !q;
    if (!q) return;
    const sec = Math.max(0, Math.floor((Date.now() - q.since) / 1000));
    $('ppQueueText').textContent = `Maç aranıyor · ${modeName(q.mode)} · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }

  // --- Bildirim kartları (menüde ve görevde) ---
  toast(n) {
    const S = this.social;
    const box = $('socialToasts');
    const who = n.from ? displayName(n.from.name, n.from.tag) : '';
    const t = el('div', 'sToast');
    const text = el('div');
    const strong = (s) => el('b', '', s);
    const acts = el('div', 'row');
    let action = false;
    const close = () => t.remove();
    switch (n.kind) {
      case 'friend_request':
        text.append(strong(who), document.createTextNode(' arkadaşlık isteği gönderdi'));
        acts.append(
          button('Kabul et', async () => {
            close();
            await this.act(() => S.respond(n.from.id, true), `${n.from.name} ile artık arkadaşsınız`);
          }, 'btn small primary'),
          button('Reddet', async () => {
            close();
            await this.act(() => S.respond(n.from.id, false));
          })
        );
        action = true;
        break;
      case 'friend_accepted':
        text.append(strong(who), document.createTextNode(' arkadaşlık isteğini kabul etti'));
        break;
      case 'teamkill_ban':
        // Maç sonunda verilen takım arkadaşı öldürme yasağı (sunucu: server/index.js → banTeamKiller)
        text.append(strong('Maç yasağı'), document.createTextNode(` · ${banText(n.payload?.until || 0)} (${n.payload?.strikes || 1}. kez)`));
        break;
      case 'friend_declined':
        text.append(strong(who), document.createTextNode(' arkadaşlık isteğini reddetti'));
        break;
      case 'party_invite':
        text.append(strong(who), document.createTextNode(` seni takımına çağırıyor · ${modeName(n.payload?.mode)}`));
        acts.append(
          button('Katıl', async () => {
            close();
            await this.act(() => S.respondInvite(n.payload.id, true), 'Takıma katıldın');
          }, 'btn small primary'),
          button('Reddet', async () => {
            close();
            await this.act(() => S.respondInvite(n.payload.id, false));
          })
        );
        action = true;
        break;
      case 'party_invite_declined':
        text.append(strong(who), document.createTextNode(' takım davetini reddetti'));
        break;
      case 'party_joined':
        text.append(document.createTextNode('Takıma katıldın · '), strong(modeName(n.payload?.mode)));
        break;
      case 'match_found': {
        const m = n.payload;
        const head = m.kind === 'sandbox' ? 'Deneme odası açıldı' : m.kind === 'campaign' ? 'Görev başlıyor' : 'Maç bulundu';
        const sub = m.kind === 'sandbox' ? 'takımın bekliyor' : m.kind === 'campaign' ? `${modeName(m.mode)} · ${COOP_LEVELS[m.level]?.name || ''}` : modeName(m.mode);
        text.append(strong(head), document.createTextNode(` · ${sub}`));
        acts.append(
          button('Katıl', () => {
            close();
            this.game.joinMatch(m);
          }, 'btn small primary')
        );
        action = true;
        break;
      }
      default:
        return;
    }
    // Kayıttan gelen eski bildirim kart olarak açılmaz; yalnız rozet ve İstekler sekmesi
    if (!n.live) return;
    t.dataset.kind = n.kind;
    t.append(text);
    if (action) t.append(acts);
    box.prepend(t);
    while (box.children.length > NET.toastMax) box.lastElementChild.remove();
    setTimeout(close, (action ? NET.toastActionSec : NET.toastSec) * 1000);
  }
}
