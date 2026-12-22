// Çevrim içi ekranı: tam ekran lobi düzeni. Solda mod kartları, ortada operatör ve takım yuvaları,
// sağda arkadaşlar/sunucu paneli, sağ altta büyük MAÇ ARA. Oyunun kendi öğeleri (id'leriyle) taşınır,
// mantık değişmez; yalnız düzen ve görünüm. Sunucusuz odada (#onlineScreen.p2p, net/p2p.js) yuvalar odadakiler,
// boş yuva oda kurar ya da davet bağlantısını paylaşır, Arkadaşlar/Profil sekmeleri gizli (sunucu ister).

const MODES_OFFLINE = [
  { id: "tdm", name: "Takım Ölüm Maçı", players: "4v4", desc: "40 öldürme ya da 8 dakika" },
  { id: "dm", name: "Ölüm Maçı", players: "6", desc: "Herkes herkese karşı" },
  { id: "coop", name: "Co-op: Yapay Zekâya Karşı", players: "1–4", desc: "Takımınla botlara karşı" },
  { id: "competitive", name: "Rekabetçi", players: "5v5", desc: "Bomba kur / imha et" },
  { id: "campaign", name: "Kampanya Co-op", players: "1–4", desc: "Görevleri takımınla oyna" },
];
const ICON = {
  tdm: '<path d="M4 20l7-7M4 14l6 6M20 20l-7-7M20 14l-6 6M8 4h8l-4 6z"/>',
  dm: '<circle cx="12" cy="12" r="7.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  coop: '<circle cx="8" cy="9" r="3"/><circle cx="16.5" cy="9" r="3"/><path d="M2.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5M11.5 19c.6-3 2.6-5 5-5 2.5 0 4.4 1.8 5 5"/>',
  competitive: '<rect x="6" y="9" width="12" height="9" rx="1.5"/><path d="M9 9V6.5a3 3 0 0 1 6 0V9M12 12.5v2"/>',
  campaign: '<path d="M4 20V5l8-2 8 2v15l-8-2z"/><path d="M12 3v15"/>',
};
const icon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id] || ICON.dm}</svg>`;

export function installOnlineLobby(g) {
  const scr = document.getElementById("onlineScreen");
  const sheet = scr?.querySelector(".onlineSheet");
  if (!scr || !sheet || scr.dataset.lobby) return;
  scr.dataset.lobby = "1";
  scr.classList.add("olLobby");
  const $ = (id) => document.getElementById(id);

  // Üst çubuk
  const top = document.createElement("header");
  top.className = "olTop";
  top.innerHTML = `
    <button type="button" class="olBack" aria-label="Geri"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <div class="olTitle"><small>ÇOK OYUNCULU</small><b>ÇEVRİM İÇİ</b></div>
    <nav class="olTabs" role="tablist">
      <button type="button" class="olTab on" data-ol="play">Oyna</button>
      <button type="button" class="olTab" data-ol="friends">Arkadaşlar</button>
      <button type="button" class="olTab" data-ol="profile">Profil</button>
    </nav>
    <div class="olMe"><i class="olDot"></i><span class="olMeName"></span><small class="olMeState"></small></div>`;
  scr.prepend(top);
  top.querySelector(".olBack").addEventListener("click", () => sheet.querySelector("[data-back]")?.click());

  // Sol: mod kartları
  const left = document.createElement("div");
  left.className = "olLeft";
  left.innerHTML = `<div class="olHead"><b>MOD SEÇ</b><small id="olModeHint"></small></div><div class="olModes" id="olModes"></div><div class="olLevelsHost"></div>`;
  scr.append(left);
  const modesHost = left.querySelector("#olModes");
  const ppModes = $("ppModes");
  const ppLevels = $("ppLevels");
  if (ppModes) modesHost.append(ppModes);
  if (ppLevels) left.querySelector(".olLevelsHost").append(ppLevels);
  // Çevrim dışı önizleme kartları (sunucuya bağlanmadan modlar görünsün)
  const offline = document.createElement("div");
  offline.className = "olOffModes";
  offline.innerHTML = MODES_OFFLINE.map((m) => `<button type="button" class="ppMode olOff" data-mode="${m.id}">${m.name}<small>${m.players} · ${m.desc}</small></button>`).join("");
  modesHost.append(offline);
  offline.addEventListener("click", () => focusServer());

  // Orta: takım yuvaları
  const squad = document.createElement("div");
  squad.className = "olSquad";
  scr.append(squad);

  // Sağ alt: büyük düğme ve sıra bilgisi
  const start = document.createElement("div");
  start.className = "olStart";
  start.innerHTML = `<div class="olStartInfo"><small>SEÇİLİ MOD</small><b class="olModeName">—</b><span class="olModeSub"></span></div><button type="button" class="olGo">MAÇ ARA</button>`;
  scr.append(start);
  const go = start.querySelector(".olGo");
  const ppQueue = $("ppQueue");
  if (ppQueue) start.prepend(ppQueue);
  go.addEventListener("click", () => {
    const f = $("btnPartyFind");
    const pp = $("partyPanel");
    if (!pp || pp.hidden) return focusServer();
    if (f && !f.disabled) f.click();
  });

  // ikonlar mod kartlarına
  const decorate = () => {
    for (const b of scr.querySelectorAll(".ppMode")) {
      if (!b.querySelector(".olIco")) {
        const i = document.createElement("i");
        i.className = "olIco";
        i.innerHTML = icon(b.dataset.mode);
        b.prepend(i);
      }
    }
  };

  function focusServer() {
    setTab("play");
    const inp = $("onServerInput");
    sheet.classList.add("flash");
    setTimeout(() => sheet.classList.remove("flash"), 900);
    inp?.focus();
  }
  function setTab(t) {
    for (const b of top.querySelectorAll(".olTab")) b.classList.toggle("on", b.dataset.ol === t);
    scr.dataset.ol = t;
    const map = { play: "friends", friends: "friends", profile: "profile" };
    sheet.querySelector(`.onTab[data-tab="${map[t]}"]`)?.click();
  }
  top.querySelectorAll(".olTab").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.ol)));
  scr.dataset.ol = "play";

  // Durumu yansıt: bağlantı, takım üyeleri, seçili mod, düğme metni
  const sync = () => {
    decorate();
    const pp = $("partyPanel");
    const online = !!pp && !pp.hidden;
    scr.classList.toggle("olOnline", online);
    const me = $("onMeName")?.textContent || g.save?.data?.profile?.name || "Oyuncu";
    top.querySelector(".olMeName").textContent = me;
    top.querySelector(".olMeState").textContent = $("onState")?.textContent || "";
    top.querySelector(".olDot").className = `olDot ${$("onDot")?.className || ""}`;
    const sel = ppModes?.querySelector(".ppMode.on");
    const name = sel ? sel.childNodes[sel.childNodes.length - 2]?.textContent || sel.textContent : null;
    start.querySelector(".olModeName").textContent = online ? (sel ? sel.textContent.replace(sel.querySelector("small")?.textContent || "", "").trim() : "Mod seç") : "Sunucuya bağlan";
    start.querySelector(".olModeSub").textContent = online ? sel?.querySelector("small")?.textContent || "" : "Davet bağlantısını sağdaki alana yapıştır";
    const f = $("btnPartyFind");
    go.textContent = online ? (f?.textContent || "MAÇ ARA").toLocaleUpperCase("tr-TR") : "BAĞLAN";
    go.disabled = online ? !!f?.disabled : false;
    const p2p = scr.classList.contains("p2p");
    left.querySelector("#olModeHint").textContent = !online ? "Önizleme · sunucu gerekli" : p2p ? (g.p2p?.role === "guest" ? "Oda sahibi seçer" : "Sen seçersin") : "Takım lideri seçer";
    // takım yuvaları
    const rows = online ? [...($("ppMembers")?.children || [])] : [];
    const members = rows.map((r) => {
      const n = r.querySelector("b, .nm, strong")?.textContent || r.textContent.split("\n")[0];
      return { name: (n || "").trim().slice(0, 18), lead: /Lider|Oda sahibi/.test(r.textContent), me: /\bsen\b/.test(r.textContent) };
    });
    if (!members.length) members.push({ name: me, me: true, lead: true });
    const slots = [];
    for (let i = 0; i < 4; i++) {
      const m = members[i];
      slots.push(
        m
          ? `<div class="olSlot ${m.me ? "me" : ""}"><i class="olRank">${m.lead ? "★" : i + 1}</i><b>${escapeHtml(m.name)}</b><small>${m.me ? "SEN" : m.lead ? "LİDER" : "HAZIR"}</small></div>`
          : `<button type="button" class="olSlot empty" data-invite><i>+</i><b>DAVET ET</b><small>${p2p ? (g.p2p?.party ? "Bağlantıyı paylaş" : "Oda kur") : "Arkadaşını ekle"}</small></button>`
      );
    }
    // takım arkadaşları solda, sen operatörün önünde
    squad.innerHTML = `<div class="olSide l">${slots[1]}${slots[2]}${slots[3]}</div><div class="olCenter">${slots[0]}</div>`;
    squad.querySelectorAll("[data-invite]").forEach((b) =>
      b.addEventListener("click", () => {
        // Sunucusuz oda: oda yoksa kurulur, varsa davet bağlantısı paylaşılır
        if (scr.classList.contains("p2p")) return g.online?.inviteFromSlot?.();
        setTab("friends");
        sheet.querySelector('.onTab[data-tab="search"]')?.click();
        setTimeout(() => $("onSearchInput")?.focus(), 50);
      })
    );
  };
  const mo = new MutationObserver(() => {
    clearTimeout(mo._t);
    mo._t = setTimeout(sync, 60);
  });
  // Yalnız oyunun güncellediği bölgeler izlenir (kendi yazdıklarımız döngü yaratmasın)
  const opts = { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "disabled"], characterData: true };
  for (const n of [sheet, modesHost, left.querySelector(".olLevelsHost"), ppQueue].filter(Boolean)) mo.observe(n, opts);
  sync();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
