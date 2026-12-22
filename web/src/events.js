// Olay adları (Operasyon Güncellemesi §6.4, §9.2). Sistemler birbirini doğrudan çağırmaz: game.events
// (util.js → Emitter) üzerinden bu adlarla yayımlar ve dinler. Adlar tek yerde durur ki yazım hatası
// sessizce hiç tetiklenmeyen bir dinleyici bırakmasın.
//  Eski olaylar (enemyKilled, allyDown, objective…) kendi adlarıyla sürer; yeni sistemler (görev, ekonomi,
//  yere düşme, komut) aşağıdaki adları kullanır. Yükler düz nesnedir: { alan: değer }.
export const EV = Object.freeze({
  MISSION_STARTED: 'MISSION_STARTED', // { missionId, levelId, difficulty }
  MISSION_ENDED: 'MISSION_ENDED', // { missionId, levelId, success, timeSec }
  ENEMY_KILLED: 'ENEMY_KILLED', // { weaponId, slot, headshot, distance, armorBroken, underSuppression, killer, enemyType }
  DAMAGE_TAKEN: 'DAMAGE_TAKEN', // { target, targetType, rawDamage, absorbed, healthDamage, hitZone }
  ARMOR_BROKEN: 'ARMOR_BROKEN', // { target, targetType, piece, by }
  PLAYER_DOWNED: 'PLAYER_DOWNED', // { downCount }
  PLAYER_REVIVED: 'PLAYER_REVIVED', // { by }  ('adrenaline' ya da asker çağrı kodu)
  PLAYER_DIED: 'PLAYER_DIED', // { reason }
  ALLY_DOWNED: 'ALLY_DOWNED', // { allyId }
  ALLY_REVIVED: 'ALLY_REVIVED', // { allyId, by }  ('player' ya da asker çağrı kodu)
  ALLY_DIED: 'ALLY_DIED', // { allyId }
  COMMAND_ISSUED: 'COMMAND_ISSUED', // { commandId, addressees, target, inputMethod, sourceText }
  COMMAND_COMPLETED: 'COMMAND_COMPLETED', // { commandId, addressees }
  COMMAND_FAILED: 'COMMAND_FAILED', // { commandId, addressees, reason }
  ITEM_USED: 'ITEM_USED', // { itemId }
  GRENADE_THROWBACK: 'GRENADE_THROWBACK', // { stage: 'pick' | 'throw' | 'cancel' } (geri atış ve İPTAL)
  OBJECTIVE_COMPLETED: 'OBJECTIVE_COMPLETED', // { objectiveId }
  // Araçlar (vehicle.js): tank; ileride helikopter
  TANK_ABANDONED: 'TANK_ABANDONED', // { tank }  (mürettebat kaçtı, binilebilir)
  VEHICLE_ENTERED: 'VEHICLE_ENTERED', // { vehicle }
  VEHICLE_EXITED: 'VEHICLE_EXITED', // { vehicle, destroyed }
  VEHICLE_FIRED: 'VEHICLE_FIRED', // { vehicle, weapon }
  CREDITS_CHANGED: 'CREDITS_CHANGED', // { credits, delta, reason }
  // Çevrim içi ve kimlik (çok oyunculu S1–S3)
  PROFILE_CHANGED: 'PROFILE_CHANGED', // { name, tag }
  SOCIAL_STATUS: 'SOCIAL_STATUS', // { status: 'off' | 'connecting' | 'online' | 'error', reason }
  FRIENDS_CHANGED: 'FRIENDS_CHANGED', // { friends, incoming, outgoing }
  NOTIFICATION: 'NOTIFICATION', // { id, kind, from, payload }
  PARTY_CHANGED: 'PARTY_CHANGED', // { party | null }
  P2P_CHANGED: 'P2P_CHANGED', // sunucusuz oda (net/p2p.js): party görünümü | null (durum game.p2p.state)
  // Çevrim içi maç (S4–S6)
  QUEUE_CHANGED: 'QUEUE_CHANGED', // { queue: { mode, since } | null }
  MATCH_FOUND: 'MATCH_FOUND', // { room, kind: 'sandbox'|'match', mode, map, side, by? }
  NET_ROSTER: 'NET_ROSTER', // [{ slot, id, name, tag, side, flags, kills, deaths, score, ping, party }]
  WEAPON_MODS_CHANGED: 'WEAPON_MODS_CHANGED', // { weaponId, mods }: silah eklentisi takıldı/çıkarıldı (gunsmith.js)
  NET_LOADOUT: 'NET_LOADOUT', // { primary, secondary, now }: sunucunun kuşandırdığı çevrim içi teçhizat
  NET_VOTE: 'NET_VOTE', // maç sonu oylaması: { left, counts, winner, mine }
  NET_NEXT: 'NET_NEXT', // sıradaki maç: { room, map, mode }
  NET_PHASE: 'NET_PHASE', // { phase, prev }
  NET_KILL: 'NET_KILL', // { killer, victim, weapon, head, mine, me }
  NET_SPAWN: 'NET_SPAWN', // { pos, yaw } (yerel oyuncu)
  NET_DEATH: 'NET_DEATH', // { killer } (yerel oyuncu)
  NET_ROUND: 'NET_ROUND', // { code: 1 maç başladı | 2 maç bitti, value }
  NET_ROUND_STATE: 'NET_ROUND_STATE', // Rekabetçi: { round, state (satın alma/raunt/sonu), attackSide, winner, reason }
  NET_BOMB: 'NET_BOMB', // Rekabetçi: { state, slot, site, pos } bombanın durumu değişti
  NET_STREAK: 'NET_STREAK', // seri ödülü: { slot, kind, state (0 hazır, 1 kullanıldı), pos, yaw }
  NET_FLASHED: 'NET_FLASHED', // flaş bombasıyla kör oldun: { sec, strength }
  NET_RACE: 'NET_RACE', // Silah Yarışı: { slot, tier, flags (RACE_FLAG) }
  NET_COOP: 'NET_COOP', // Kampanya Co-op'u: { stage, state (shared/sim/coop.js → COOP_STATE), left, mask }
  NET_MATCH_END: 'NET_MATCH_END', // { winner, reason, scoreA, scoreB }
  NET_CHAT: 'NET_CHAT', // maç içi sohbet satırı: { slot, flags (CHAT_FLAG), text?, radio? (kalıp dizini) }
  NET_MARK: 'NET_MARK', // takım işareti: { slot, kind (MARK_KIND), pos }
  // Oyuncu ilerlemesi (progression.js)
  XP_GAINED: 'XP_GAINED', // { amount, reason, level, frac }
  LEVEL_UP: 'LEVEL_UP', // { level, rank: { name, short }, credits }
  CHALLENGE_DONE: 'CHALLENGE_DONE', // { id, name, credits, xp }
  DAILY_CLAIMED: 'DAILY_CLAIMED', // { day, credits, xp }
});
