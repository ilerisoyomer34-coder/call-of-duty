# KOMUTA: Gizli Operasyon

Unreal Engine 5 ile geliştirilen; rütbe sistemi, takım yönetimi, gizli operasyonlar ve büyük askerî
harekâtları bir araya getiren üçüncü şahıs (TPS) taktiksel aksiyon oyunu.

| | |
|---|---|
| Motor | Unreal Engine 5.4+ (C++), Lumen, Nanite, Virtual Shadow Maps, TSR, donanımsal ışın izleme |
| 3D asset kaynağı | Sketchfab (otomatik arama + indirme + UE içe aktarma hattı) |
| Çok oyunculu | 6 haneli oda kodu ile co-op (Steam üzerinden internet, ya da LAN) |
| Kampanya | **60 görev**, her 5 görevde bir **özel operasyon** |
| Haritalar | **25 harita** (afişteki 9 + 16 yeni) |

Tam görev ve harita listesi: **[Docs/GOREVLER.md](Docs/GOREVLER.md)**

**Tarayıcı prototipi:** `Web/komuta.html` — oda kodu, 60 bölüm ve özel operasyonlar tepeden görünümlü olarak tarayıcıda oynanabilir. Dosyadan açıldığında çok oyunculu, aynı tarayıcıdaki sekmeler arasında çalışır (test modu).

---

## 1. Çok oyunculu oda sistemi (6 haneli kod)

```
 Oyuncu A (host)                                Oyuncu B (arkadaş)
 ───────────────                                ──────────────────
 Ana menü → "ODA OLUŞTUR"
   └─ 6 haneli kod üretilir (ör. 482 913)
   └─ Oturum bu kodla yayınlanır
   └─ Lobi açılır, kod ekranda büyükçe görünür
      [Kopyala] → kodu arkadaşına gönderir  ───▶  Ana menü → kodu yazar → "KATIL"
                                                   └─ ROOMCODE = 482913 olan oda aranır
                                                   └─ Bulununca host'un lobisine bağlanır
 Lobide bölüm seçer (sadece açık bölümler)
 "BAŞLAT" → herkes birlikte o bölüme geçer
 Bölüm bitince herkes otomatik sonraki bölüme geçer
```

- Kod `000000–999999` aralığında, baştaki sıfırlar korunur; `482 913`, `482-913` gibi yazımlar da kabul edilir.
- Oda kurulmadan önce aynı kodun kullanımda olup olmadığı kontrol edilir; doluysa yeni kod üretilir.
- Görev sırasında da kodla katılınabilir (join in progress). Oda kodu oyun içi HUD'un köşesinde de görünür.
- Oda dolu / bulunamadı / geçersiz kod durumları için Türkçe hata mesajları vardır.
- Varsayılan en fazla 4 oyuncu (2–8 ayarlanabilir).

Kod: `Source/Komuta/Multiplayer/KomutaSessionSubsystem.*`, `KomutaRoomCode.*`, arayüz: `Source/Komuta/UI/`.

## 2. Kampanya: 60 görev, her 5'te bir özel operasyon

Görevler veri dosyasından okunur (`Content/Komuta/Data/Missions.json`), C++ derlemeden düzenlenebilir.
Veriyi yeniden üretmek için: `python3 Tools/data/generate_campaign.py`

**Özel operasyonlar (5, 10, 15 … 60)** sahnede şunları kurar (`KomutaMissionDirector`):

- **Helikopterden inen takviye:** Nakliye helikopteri haritaya girer, iniş bölgesinin üzerinde alçalır,
  askerler iki yandan sırayla halatla iner ve hedefe saldırıya katılır; helikopter sonra uzaklaşır.
  Dalga sayısı ilerledikçe artar (görev 60'ta 5 dalga × 10 asker).
- **Kalabalık saldırı:** Oyuncularla birlikte 16–38 dost asker hedefe ilerler.
- **İçerideki düşmanlar:** Düşmanların bir kısmı bina içinde mevzi tutar, ölenlerin yerine içeriden yenileri çıkar
  (aynı anda en fazla 45, performans için); elit düşmanlar 3 kat dayanıklıdır.
- **Zırhlı birlikler:** Tank, zırhlı personel taşıyıcı, 8×8 zırhlı araç hedefe ilerler ve taretle düşmana ateş eder.

Oyuncu **takım komutu** verebilir (varsayılan tuş ataması size kalmış): nişan alınan noktaya yakındaki dost askerleri gönderir.
Düşman sayısı oyuncu sayısına göre ölçeklenir. Rütbeler (Aday Tim Lideri → Orgeneral) tamamlanan göreve göre açılır
(`Content/Komuta/Data/Ranks.json`).

## 3. Sketchfab asset hattı

Her görevin ihtiyaç duyduğu modeller `Tools/sketchfab/assets_manifest.json` içinde tanımlı
(76 asset: tank, taarruz/nakliye helikopteri, zırhlı araçlar, tırlar, askerler, silahlar, binalar, haritalara özel yapılar).

```bash
# 1) Sketchfab hesabı → Settings → Password & API → API Token
export SKETCHFAB_TOKEN=...        # koda veya depoya yazmayın

# 2) Adayları gözden geçir (indirmez)
python3 Tools/sketchfab/sketchfab_fetch.py --mission 5 --list

# 3) İndir: tek görev, aralık veya hepsi (tekrarlananlar bir kez indirilir)
python3 Tools/sketchfab/sketchfab_fetch.py --mission 1-60

# Beğenmediğin bir modeli değiştir
python3 Tools/sketchfab/sketchfab_fetch.py --asset ANA_MUHAREBE_TANKI --pick 3
```

4) Unreal Editor → **Tools → Execute Python Script** → `Tools/unreal/import_sketchfab.py`
   → modeller `/Game/Komuta/Sketchfab/<Kategori>/<ANAHTAR>` altına gelir, statik meshlerde **Nanite** otomatik açılır.

**Lisans:** Betik sadece ticari kullanıma izin veren **CC0** ve **CC-BY** lisanslı, indirilebilir modelleri seçer.
CC-BY modeller için yazara atıf zorunludur; atıflar otomatik olarak `Assets/Sketchfab/CREDITS.md` dosyasına yazılır,
bunu oyunun "Emeği Geçenler" ekranına ekleyin. Gerçek silah/araç markaları için oyunda "benzeri" adlandırma kullanılır.

> Ham indirilen dosyalar (`Assets/Sketchfab/`) büyük olduğu için Git'e eklenmez; içe aktarılan `.uasset`'ler Git LFS ile saklanır.

## 4. Grafik

`Config/DefaultEngine.ini`: Lumen GI + yansımalar, donanımsal ışın izleme, Nanite, Virtual Shadow Maps, TSR, DX12/SM6.
`UKomutaGameInstance::ApplyGraphicsPreset` dört ön ayar sunar: **Performans / Yüksek / Ultra / Sinematik**.
İlk açılışta donanım ölçülür; güçlü sistemlerde otomatik olarak **Sinematik** seçilir
(Cinematic ölçeklenebilirlik + Lumen HWRT + hit lighting yansımaları).

---

## Kurulum (geliştirici)

1. Unreal Engine 5.4 veya üstü + Visual Studio 2022 (C++ oyun geliştirme iş yükü) kurun. `git lfs install`.
2. `Komuta.uproject` → sağ tık → *Generate Visual Studio project files* → derleyip editörü açın.
3. Editörde aşağıdaki asset'leri oluşturun (C++ sınıflarından türetilmiş Blueprint'ler):

| Blueprint | Üst sınıf | Atanacaklar |
|---|---|---|
| `BP_Player` | `KomutaPlayerCharacter` | Mesh (Sketchfab ASKER_TAKTIK → Manny'ye retarget), silah mesh'i, Input Action'lar, FX |
| `BP_Enemy`, `BP_EnemyElite` | `KomutaSoldier` (TeamId 1) | DUSMAN_MILIS / MAFYA_KORUMA mesh'leri |
| `BP_Ally`, `BP_HeliTrooper` | `KomutaSoldier` (TeamId 0) | OZEL_KUVVET mesh'i |
| `BP_TransportHeli` | `KomutaReinforcementHelicopter` | NAKLIYE_HELIKOPTERI gövde + rotorlar, rotor sesi |
| `BP_Tank`, `BP_APC`, `BP_AFV`, `BP_LightArmor` | `KomutaArmoredVehicle` | Gövde + taret mesh'leri, top FX |
| `BP_MissionDirector` | `KomutaMissionDirector` | Yukarıdaki sınıflar, `ArmorClasses` eşlemesi (ANA_MUHAREBE_TANKI → BP_Tank …) |
| `BP_CoopGameMode` | `KomutaCoopGameMode` | DefaultPawn = BP_Player, DirectorClass = BP_MissionDirector, PC = BP_PlayerController |
| `BP_PlayerController` / `BP_LobbyPlayerController` | `KomutaPlayerController` | ScreenWidgetClass = WBP_HUD / WBP_Room |
| `WBP_MainMenu` | `KomutaMainMenuWidget` | `CreateRoomButton`, `JoinRoomButton`, `CodeInput`, `StatusText` |
| `WBP_Room` | `KomutaRoomWidget` | `RoomCodeText`, `CopyCodeButton`, `PlayerList`, `MissionText`, `StartButton` … |
| `WBP_HUD` | `KomutaHUDWidget` | `RoomCodeText`, `EnemiesText`, `ReinforcementText`, `HealthBar`, `AmmoText` … |

4. Haritalar `/Game/Komuta/Maps/` altında: `M_MainMenu`, `M_Lobby` (GameMode = `KomutaLobbyGameMode`),
   `M_Transition` (boş) ve [Docs/GOREVLER.md](Docs/GOREVLER.md)'deki 25 görev haritası (`M_LIMAN`, `M_BOGAZ_KOPRU` …).
   Her görev haritasına:
   - **NavMeshBoundsVolume** (yapay zekâ yürüyebilsin),
   - **PlayerStart**,
   - **KomutaSpawnPoint** işaretleri: `EnemyInterior` (bina içi), `EnemyExterior`, `AllyAssault`, `HeliEntry`,
     `HeliLandingZone`, `VehicleSpawn`, `Objective`. Bir işaret `OnlyForMissions` ile sadece belirli görevlere atanabilir
     (aynı harita birden çok görevde farklı kurulabilir). İşaret yoksa yönetici NavMesh üzerinde otomatik konum seçer.
5. İki kişilik test: Editörde *Play → Number of Players: 2, Net Mode: Play As Listen Server*;
   ya da `DefaultPlatformService=Null` yapıp aynı ağdaki iki bilgisayarda paketlenmiş oyunu açın.
   İnternet testi için iki bilgisayarda da Steam açık olmalı (geliştirme App ID'si 480).

## Proje yapısı

```
Komuta.uproject
Config/                         Motor, grafik, ağ (Steam) ayarları
Content/Komuta/Data/            Maps.json, Missions.json, Ranks.json (oyun bunları çalışırken okur)
Source/Komuta/
  Multiplayer/                  Oda kodu, oturum kur/ara/katıl
  Campaign/                     60 görev, harita, rütbe, kayıt
  Gameplay/                     Oyun modları, görev yöneticisi, helikopter, zırhlı araç, spawn noktaları
  Characters/                   Asker tabanı, oyuncu (TPS), yapay zekâ
  UI/                           Ana menü, oda ekranı, HUD
  Core/                         Takımlar, grafik ön ayarları
Tools/data/generate_campaign.py Görev/harita/asset verisi üreticisi
Tools/sketchfab/                Asset manifest'i + indirme betiği
Tools/unreal/                   Editör içi içe aktarma betiği
Docs/GOREVLER.md                25 harita + 60 görev tablosu
```
