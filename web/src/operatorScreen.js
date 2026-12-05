// Operatörler ekranı (CODM düzeni; kullanıcı isteği "Asker seçebilelim. Gerçek isimleri olsun"): solda kartlar ve
// ayrıntı, sağda lobideki 3B operatör seçilen kartı gösterir. İki sekme: kendi operatörün (lobide ve çevrim içinde
// sen) ve Alfa Timi'nin üç yuvası (görevde yanına gelen askerler). Kurallar operators.js'te.
import { OPERATORS, operatorById, fullName, currentChoice, pickPlayer, pickSquad, saveChoice } from './operators.js';
import SQUAD from './data/squad.json' with { type: 'json' };
import { ALLY_TIERS } from './config.js';

const $ = (id) => document.getElementById(id);

export class OperatorScreen {
  constructor(game, menus) {
    this.game = game;
    this.menus = menus;
    this.tab = 'me';
    this.slot = 0;
    this.focus = null; // önizlenen operatör
    const click = (id, fn) => $(id)?.addEventListener('click', () => {
      game.audio.uiClick();
      fn();
    });
    click('opTabMe', () => this.setTab('me'));
    click('opTabSquad', () => this.setTab('squad'));
    click('opSelect', () => this.select(this.focus));
  }

  open() {
    this.choice = currentChoice(this.game.settings);
    this.tab = 'me';
    this.focus = this.choice.player;
    this.menus.show('operatorScreen');
    this.render();
  }

  // Ekrandan çıkarken lobide yine oyuncunun kendi operatörü durur
  close() {
    this.game.setLobbyOperator(currentChoice(this.game.settings).player);
  }

  setTab(tab) {
    this.tab = tab;
    this.focus = tab === 'me' ? this.choice.player : this.choice.squad[this.slot];
    this.render();
  }

  setSlot(i) {
    this.slot = i;
    this.focus = this.choice.squad[i];
    this.render();
  }

  // Seçili sekmede operatörü ata ve kaydet
  select(id) {
    if (!id) return;
    const before = this.choice;
    this.choice = this.tab === 'me' ? pickPlayer(before, id) : pickSquad(before, this.slot, id);
    this.choice = saveChoice(this.game, this.choice);
    this.game.applyOperators();
    this.game.audio.mech('equip');
    this.render();
  }

  preview(id) {
    this.focus = id;
    this.render();
  }

  render() {
    const c = this.choice;
    $('opTabMe').classList.toggle('on', this.tab === 'me');
    $('opTabSquad').classList.toggle('on', this.tab === 'squad');
    $('opTabMe').setAttribute('aria-selected', String(this.tab === 'me'));
    $('opTabSquad').setAttribute('aria-selected', String(this.tab === 'squad'));
    $('opTitle').textContent = this.tab === 'me' ? 'Operatörün' : 'Alfa Timi';
    $('opHint').textContent = this.tab === 'me'
      ? 'Lobide ve çevrim içi maçta seni bu asker temsil eder; kolların onun üniformasını giyer.'
      : 'Görevde yanına gelecek üç asker. Yuvanın rolü ve silahı aynı kalır; telsizde soyadıyla çağrılır.';
    // Tim yuvaları
    const slots = $('opSlots');
    slots.hidden = this.tab !== 'squad';
    if (this.tab === 'squad') {
      slots.replaceChildren(...SQUAD.members.map((m, i) => {
        const op = operatorById(c.squad[i]);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `opsSlot${i === this.slot ? ' on' : ''}`;
        b.style.setProperty('--sc', m.color);
        const cs = document.createElement('small');
        cs.textContent = `${m.callsign} · ${m.roleLabel}`;
        const nm = document.createElement('b');
        nm.textContent = fullName(op);
        b.append(cs, nm);
        b.addEventListener('click', () => {
          this.game.audio.uiClick();
          this.setSlot(i);
        });
        return b;
      }));
    }
    // Kartlar
    const grid = $('opGrid');
    grid.replaceChildren(...OPERATORS.map((op) => {
      const b = document.createElement('button');
      b.type = 'button';
      const slotOf = c.squad.indexOf(op.id);
      const isMe = op.id === c.player;
      const locked = this.tab === 'squad' && isMe;
      const chosen = this.tab === 'me' ? isMe : slotOf === this.slot;
      b.className = `opsCard${op.id === this.focus ? ' focus' : ''}${chosen ? ' chosen' : ''}${locked ? ' locked' : ''}`;
      b.dataset.op = op.id;
      const nm = document.createElement('b');
      nm.textContent = fullName(op);
      const sp = document.createElement('span');
      sp.className = 'opsSpec';
      sp.textContent = op.specialty;
      // Üst satır: birlik ve rozet (SEN / ALFA-n) yan yana; birlik adı sığmazsa kısalır, rozetin altına girmez
      const top = document.createElement('span');
      top.className = 'opsTop';
      const un = document.createElement('small');
      un.textContent = op.unit;
      top.appendChild(un);
      const badge = isMe ? 'SEN' : slotOf >= 0 ? SQUAD.members[slotOf].callsign.toLocaleUpperCase('tr-TR') : '';
      if (badge) {
        const i = document.createElement('i');
        i.textContent = badge;
        top.appendChild(i);
      }
      b.append(top, nm, sp);
      b.addEventListener('click', () => {
        this.game.audio.uiClick();
        this.preview(op.id);
      });
      b.addEventListener('dblclick', () => this.select(op.id));
      return b;
    }));
    // Ayrıntı
    const op = operatorById(this.focus);
    $('opName').textContent = fullName(op);
    $('opMeta').textContent = op ? `${op.unit} · ${op.specialty}` : '';
    $('opBio').textContent = op?.bio || '';
    const tiers = Object.values(ALLY_TIERS);
    $('opRank').textContent = this.tab === 'me'
      ? 'Rütben görevlerle kazandığın seviyeden gelir.'
      : `Rütbesi bölümler ilerledikçe yükselir: ${tiers[0].rank} → ${tiers[tiers.length - 1].rank}.`;
    const isMe = op && op.id === c.player;
    const btn = $('opSelect');
    const chosen = this.tab === 'me' ? isMe : op && c.squad[this.slot] === op.id;
    btn.disabled = !op || chosen || (this.tab === 'squad' && isMe);
    btn.textContent = chosen ? 'SEÇİLİ' : this.tab === 'squad' && isMe ? 'BU SENSİN' : this.tab === 'me' ? 'OPERATÖRÜM YAP' : `${SQUAD.members[this.slot].callsign.toLocaleUpperCase('tr-TR')} YAP`;
    this.game.setLobbyOperator(this.focus);
  }
}
