# Emeği geçenler

- **Tasarım:** Tarık Kerem Öz
- **Yazılım ve işleyiş:** Ömer İlerisoy

Oyundaki "Emeği geçenler" ekranı yalnız bu iki rolü gösterir. Aşağıdaki üçüncü taraf içeriğin lisans atıfları oyunda ayrı "Lisanslar" ekranındadır (Emeği geçenler → Lisanslar).

## Lisanslar ve üçüncü taraf içerik

### Silah modelleri (SourceAssets/Weapons)

| Oyundaki ad | Kaynak dosya | Sahibi | Lisans |
|---|---|---|---|
| MAR-556 | mar_556_1.blend | Oyuncunun kendi modeli | Kullanıcıya ait (doğrulanmalı) |
| MG-43 | MG43.blend (dokulu, 3 Kasım 2026) | Kullanıcının kendi modeli (Tarık Kerem Öz) | Kullanıcıya ait |
| MR-82 Marret | marret_m82.blend1 | Oyuncunun kendi modeli | Kullanıcıya ait (doğrulanmalı) |
| D-50 Kartal | golden_dessert_eagle_1.blend | Oyuncunun kendi modeli | Kullanıcıya ait (doğrulanmalı) |

Bu dört model başka bir kaynaktan indirildiyse yazar, bağlantı ve lisans bilgisi ilgili `asset_info.json` dosyasına yazılmalı; CC BY-NC, CC BY-ND ve Editorial lisanslı modeller ticari sürümde kullanılamaz (bkz. Docs/MASTER_PROMPT.md §4.2).

### Karakterler (SourceAssets/Characters)

| Oyunda | Kaynak | Sahibi | Lisans |
|---|---|---|---|
| Düşman askerleri (tüm türler) | [three.js örnek deposu — Soldier.glb](https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/Soldier.glb) | Mixamo (Adobe), "Vanguard" karakteri ve Idle / Walk / Run animasyonları | Adobe Mixamo kullanım koşulları |

Mixamo koşulları özetle: karakter ve animasyonlar kişisel ve ticari projelerde (oyunlar dahil) telifsiz kullanılabilir, ancak tek başına ham dosya olarak satılamaz veya dağıtılamaz. Depo herkese açıksa ham GLB'nin depoda durması bu kısıtla çelişebilir; ticari sürümden önce karakter kendi Adobe hesabıyla Mixamo'dan indirilmeli ya da CC0 bir modelle değiştirilmeli. Ayrıntı: `SourceAssets/Characters/soldier_vanguard/asset_info.json`.

### Alfa Timi askerleri ve savaş robotu (SourceAssets/Characters)

| Oyunda | Kaynak | Yazar | Lisans | Değişiklik |
|---|---|---|---|---|
| Alfa-1 Demir ve lobideki operatör | [Soldier Full Tactical Gear — Sketchfab](https://sketchfab.com/3d-models/soldier-full-tactical-gear-850593a8c7114c188395ba1849a66eb9) | [DanlyVostok](https://sketchfab.com/1799danly) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. Character Creator iskeleti oyunun (Mixamo adlı) iskeletine taşındı, T pozuna büküldü, kask örtüsündeki iki "РОССИЯ" bayrak arması ve yuvarlak arma boyandı, dokular tek 2048 px atlasta, 84 bin → 22 bin üçgen (`web/tools/prepare-operators.mjs`) |
| Alfa-2 Kaya, telsizde karargâh | [Military tactical suit (LowPolyGameReady) — Sketchfab](https://sketchfab.com/3d-models/military-tactical-suit-lowpolygameready-ef698ce36b1545a78ce592dd3db4c7ed) | [DanlyVostok](https://sketchfab.com/1799danly) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. Oyunun iskeletine taşındı, kulaklık kulak hizasına indirildi, dokular tek atlasta (`prepare-operators.mjs`) |
| Alfa-3 Yıldız | [Modern Tactical Soldier — Sketchfab](https://sketchfab.com/3d-models/modern-tactical-soldier-ab88f581b1ba46f2a0bd33de06040533) | [ItsKrish7](https://sketchfab.com/f1ec06ea1594482bb780a65d0f9afb) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. İskeletsiz modele Blender'da oyunun iskeleti takıldı (otomatik ağırlık, `Tools/blender/rig_tacsoldier.py`), 379 bin → 22 bin üçgen, doku atlası (`prepare-operators.mjs`) |
| Bora Timi (destek askerleri, üç renk), telsizde pilot | [S.W.A.T. Operator — Sketchfab](https://sketchfab.com/3d-models/swat-operator-9e82fabf26194896b5ad4a364d864eab) | [Mateusz Woliński](https://sketchfab.com/jeandiz) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. Tüfek ve "S.W.A.T."/şehir armaları atıldı, gece görüş gözlüğündeki üretici etiketleri boyandı, oyunun iskeletine taşındı, dokular tek atlasta, siyah/haki/kum renk çeşitleri, 107 bin → 22 bin üçgen (`prepare-operators.mjs`) |
| Savaş robotu (7–10. bölümler) | [Combat Robot — Sketchfab](https://sketchfab.com/3d-models/combat-robot-55fe65bbb4074979ac0cb44850df4ddc) | [ILUSHANDRO](https://sketchfab.com/ILUSHANDRO) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kaide atıldı, parçalar eklemlere ayrılıp kodla hareketlendirildi, 122 bin → 35 bin üçgen, 2,9 m'ye ölçeklendi, dokular 1024 px JPEG (`web/tools/prepare-robot.mjs`) |

Aynı oturumda yüklenen "Haze Light Skirmisher Mech", "Pelter – Artillery Mech" ve "Centurion Heavy Assault Mech" (Lagst) Sketchfab Standard lisanslı: ham model oyunla birlikte dağıtılamayacağı için alınmadı.

### Araçlar ve eşyalar (SourceAssets/Sketchfab)

| Oyunda | Kaynak | Yazar | Lisans | Değişiklik |
|---|---|---|---|---|
| Konteynerler | [containers estilo ps1/ps2 — Sketchfab](https://sketchfab.com/3d-models/containers-estilo-ps1ps2-c4e722648a024585ba4dbfdb36c65f7c) | [PauloWardson](https://sketchfab.com/PauloWardson) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Sarı çeşit atıldı, yan panellerdeki firma yazısı ve logosu silindi, dokular 512 px'e küçültüldü, 40 fitlik model oyunda 20 fit boya ölçeklenir (`web/tools/prepare-prop.mjs`) |
| Ağaçlar (çam) | [Pine Tree — Sketchfab](https://sketchfab.com/3d-models/pine-tree-d45218a3fab349e5b1de040f29e7b6f9) | [evolveduk](https://sketchfab.com/evolveduk) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | 5,6 bin → 2,3 bin üçgen (yaprak kartları korunarak), dokular 512 px'e küçültüldü, konumlar nicemlendi (`web/tools/prepare-prop.mjs`) |
| Tahliye helikopteri (Şahin-2) | [HELICOPTER — Sketchfab](https://sketchfab.com/3d-models/helicopter-c33f1be4708b422e8750d9b1db9894bf) | [pranav27](https://sketchfab.com/pranav27) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | 290 bin → 49 bin üçgene sadeleştirildi, konumlar nicemlendi, gövde rengi askerî yeşile çevrildi, pervaneler dönecek şekilde ayrıldı (`web/tools/prepare-prop.mjs`) |
| Giriş sinematiği nakliye helikopteri, Kartal Hava Üssü'nde park etmiş helikopter | [SH-60B Seahawk Helicopter — Sketchfab](https://sketchfab.com/3d-models/sh-60b-seahawk-helicopter-558373489bc145e292342efbe4b982ed) | [Muhamad Mirza Arrafi](https://sketchfab.com/nazidefenseforceofficial) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi (3 Aralık 2026). 64 bin → 31 bin üçgen, dokular 1024 px, ana ve kuyruk rotoru üçgen bölgesiyle ayrılıp döndürülür (`web/tools/prepare-prop.mjs`, `web/src/vehicleProps.js`) |
| Giriş sinematiği refakat helikopteri | [Eurocopter Tiger Attack Helicopter — Sketchfab](https://sketchfab.com/3d-models/eurocopter-tiger-attack-helicopter-a8ae9b61995a49a1a2fa2de57e8ce4ef) | [Muhamad Mirza Arrafi](https://sketchfab.com/nazidefenseforceofficial) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. Gövdedeki ulusal işaret ve seri no boyandı, dokular 1024 px, rotorlar ayrıldı |
| Kartal Hava Üssü'nde park etmiş tiltrotor | [Bell Boeing V-22 Osprey Military Helicopter — Sketchfab](https://sketchfab.com/3d-models/bell-boeing-v-22-osprey-military-helicopter-cf00a682505f479a903e9600cce051f7) | [Muhamad Mirza Arrafi](https://sketchfab.com/nazidefenseforceofficial) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. Dokular 1024 px, iki pervane ayrıldı |
| Tanklar (düşman ve sürülebilen) | [Uralvagonzavod T-90AM Main Battle Tank — Sketchfab](https://sketchfab.com/3d-models/uralvagonzavod-t-90am-main-battle-tank-619de9f0908e4c8395fe036ffe6e3884) | [Muhamad Mirza Arrafi](https://sketchfab.com/nazidefenseforceofficial) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. 36 bin → 30 bin üçgen, taret ve namlu üçgen bölgesiyle ayrıldı (oyunda döner ve eğilir), çarpışma kutuları oyunun kendi kutularıdır |
| Liman ve Kıyı'da açıktaki uçak gemisi | [KIEV CLASS AIRCRAFT CARRIER — Sketchfab](https://sketchfab.com/3d-models/kiev-class-aircraft-carrier-f854eda1eab54a40aae8628e6456ae78) | [Muhamad Mirza Arrafi](https://sketchfab.com/nazidefenseforceofficial) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. 46 bin → 29 bin üçgen, armalar ve uçaklardaki ulusal işaretler boyandı, yalnız görünüm (çarpışma yok) |
| Mavi Vatan I: amiral gemisi (üstünde oynanır) | [U.S. Navy Aircraft Carrier USS Hornet (CV-8) — Sketchfab](https://sketchfab.com/3d-models/us-navy-aircraft-carrier-uss-hornetcv-8-858bbf73170b47ccb26407ee86d7fa81) | [全斗焕 (lxyun_2)](https://sketchfab.com/lxyun_2) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi (3 Aralık 2026). Güvertedeki uçaklar ayrıldı, küçük donanım atıldı, 580 bin → 145 bin üçgen, dokular 512 px; güverte çarpışması modelden (`tools/make-deck.mjs`) |
| Mavi Vatan: dost filonun uçakları (kalkış, saldırı) | aynı Hornet modelinin B-25J uçağı | [全斗焕 (lxyun_2)](https://sketchfab.com/lxyun_2) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Gemiden tek uçak olarak çıkarıldı, 26 bin → 9 bin üçgen |
| Mavi Vatan: dost uçak gemisi | [German Super Aircraft Carrier - Oswald Boelcke — Sketchfab](https://sketchfab.com/3d-models/german-super-aircraft-carrier-oswald-boelcke-1514bb7508cd4a0fbe45cb33e4426636) | [全斗焕 (lxyun_2)](https://sketchfab.com/lxyun_2) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. 1,1 milyon → 144 bin üçgen, 1.108 küçük parça atıldı, dokular 512 px |
| Mavi Vatan: dost muhripler | [Japan Destroyer Yukikaze (JMSDF) — Sketchfab](https://sketchfab.com/3d-models/japan-destroyer-yukikazejmsdf-30f5637dd03b4341adc378903bbf6d44) | [全斗焕 (lxyun_2)](https://sketchfab.com/lxyun_2) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. 318 bin → 96 bin üçgen, dokular 512 px |
| Mavi Vatan: düşman muhripleri | [German Destroyer Z-57 — Sketchfab](https://sketchfab.com/3d-models/german-destroyer-z-57-31ca57a960a5491e9d6e1f57ec079c4e) | [全斗焕 (lxyun_2)](https://sketchfab.com/lxyun_2) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. 155 bin → 66 bin üçgen, dokular 512 px |
| Gemi nöbetçileri (heykel) | [Modern Tactical Soldier — Sketchfab](https://sketchfab.com/3d-models/modern-tactical-soldier-ab88f581b1ba46f2a0bd33de06040533) | [ItsKrish7](https://sketchfab.com/f1ec06ea1594482bb780a65d0f9afb) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. 379 bin → 15 bin üçgen, dokular 1024 px; iskeletsiz, yalnız duruş |
| Park etmiş zırhlı araç (Sanayi Mahallesi) | [Russian GAZ TIGR — Sketchfab](https://sketchfab.com/3d-models/russian-gaz-tigr-05422a53305843828f8150e37a645fe9) | [42manako](https://sketchfab.com/42manako) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. Dokular 1024 px |
| Park etmiş kamyon (Sanayi Mahallesi, Demiryolu) | [KAMAZ - 43501 — Sketchfab](https://sketchfab.com/3d-models/kamaz-43501-43501-2dcdf63b539343a8b06d1fdd04644896) | [EREMA_GEP](https://sketchfab.com/EREMA_GEP) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. 56 bin → 45 bin üçgen |
| Avcı Bıçağı (bıçak yuvası) | [Huntsman Knife — Sketchfab](https://sketchfab.com/3d-models/huntsman-knife-349aca4009c1430ebbb95d7205d2aa31) | [Lucas Lauer Gallo](https://sketchfab.com/L_lauer) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Kullanıcı yükledi. Yönlendirildi, ölçeklendi, dokular 2048 px (`tools/prepare-weapon-glb.mjs huntsman`) |

### Silah modelleri (SourceAssets/Sketchfab)

| Oyundaki ad | Kaynak | Yazar | Lisans | Değişiklik |
|---|---|---|---|---|
| K8 Bozkurt | [low-poly C8 IUR](https://sketchfab.com/3d-models/low-poly-c8-iur-0204eaad7005420cb0694d4af81f1485) | [D_U](https://sketchfab.com/DU1701) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Sergi şarjörü ve fişek atıldı, yönlendirildi, ölçeklendi, parçalara ayrıldı |
| KR-4 Atmaca | [low-poly Colt M4A1](https://sketchfab.com/3d-models/low-poly-colt-m4a1-c0313e9f6c164de8903615c4297a2485) | [D_U](https://sketchfab.com/DU1701) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Aynı işlemler |
| MK-4 Doğan | [m4 Carbine Rifle](https://sketchfab.com/3d-models/m4-carbine-rifle-37cafb82ae144484a26e9ab71a0f8f0e) | [Pieter Ferreira](https://sketchfab.com/Badboy17Aiden) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | 588 bin → 138 bin üçgen, dokular 2048 px JPEG, nişangah gövdesi ve şarjör ayrı, dokudaki model yazısı silindi |
| KT-9 Kaplan | [Gun](https://sketchfab.com/3d-models/gun-a66b52ede9af472a9a9e0946154d603c) | [Dries Deryckere](https://sketchfab.com/deryckeredries) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Dokulardaki gerçek marka, seri no, üretici adresi ve bir kişi fotoğrafı silindi; şarjör üçgen düzeyinde ayrı parça (şarjör değiştirme animasyonu) |
| AK-74 Poyraz | [low-poly AK-74M Zenitco](https://sketchfab.com/3d-models/low-poly-ak-74m-zenitco-35ad8e37a513453cbbbd04064fa5fb79) | [D_U](https://sketchfab.com/DU1701) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Sergi şarjörü ve fişekler atıldı, yönlendirildi, 0,94 m'ye ölçeklendi; şarjör, sürgü taşıyıcı ve kolimatör ayrı parça |
| BR-2 Şimşek | [low-poly CZ Bren 2](https://sketchfab.com/3d-models/low-poly-cz-bren-2-90b2de2d55e9458f9c7d8ffeac9003af) | [D_U](https://sketchfab.com/DU1701) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Sergi şarjörü ve fişek atıldı, yönlendirildi, 0,70 m'ye ölçeklendi; şarjör ve kurma kolu ayrı parça |
| NT-33 Şahin | [Sniper](https://sketchfab.com/3d-models/sniper-cdefd833b4b5407ba32c53c9e7f50cae) | [DJMaesen](https://sketchfab.com/bumstrum) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Yönlendirildi, 1,20 m'ye ölçeklendi; şarjör ve sürgü ayrı parça (sürgü animasyonu), dokular 2048 px PNG'den 2048 px JPEG'e çevrildi (dokularda yazı yok) |
| Muharebe Bıçağı (elde tutulan bıçak ve hızlı bıçak) | [Knife](https://sketchfab.com/3d-models/knife-8374ea78a11c4be5a2f145448c17c90e) | [CG Lab34](https://sketchfab.com/tuandesigner.mtc) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Yönlendirildi, 30 cm'ye ölçeklendi, dokular 2048 px PNG'den 2048 px JPEG'e çevrildi (dokularda yazı yok) |
| BZ-20 Yıldırım (bazuka) | [Bazooka M20](https://sketchfab.com/3d-models/bazooka-m20-a53d6716c9c24302a6fdd71ff70a7d63) | [Melvin Stubbe](https://sketchfab.com/MelvinEbbuts) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | Yönlendirildi, 1,35 m'ye ölçeklendi; eski "specular-glossiness" malzemesi metal/pürüz düzenine çevrildi, dokular 1024 px JPEG (dokularda yazı yok) |

M134 Kasırga (minigun) kullanıcının kendi Blender modelidir (`SourceAssets/Weapons/minigun/`, `Tools/blender/export_weapon.py`).

Oyundaki silah adları kurgusaldır; kaynak model adlarındaki gerçek markalar oyunda kullanılmaz. Hazırlama: `web/tools/prepare-weapon-glb.mjs` (ayarlar `web/tools/weapon-glb-map.json`).

CC BY 4.0: yazar ve lisans belirtilerek ticari dahil her amaçla kullanılabilir, değiştirilebilir; değişiklikler belirtilmelidir. Oyun içinde "Lisanslar" ekranında da listelenir (`web/src/propAssets.json`'dan). Ayrıntı: `SourceAssets/Sketchfab/helicopter_pranav27/asset_info.json`.

### Telsiz sesleri (isteğe bağlı, Docs/TTS_TR.md)

Üretildiyse `web/assets/voice/` dosyaları Trendyol-TTS ile kullanıcının bilgisayarında sentezlenir: model Trendyol/Trendyol-TTS (Hugging Face; model kartı MIT, VoxCPM2 tabanlı: OpenBMB, Apache-2.0). Ses tarifleri ve metinler oyunun kendisine aittir; gerçek bir kişinin sesi klonlanmaz.

### Prosedürel içerik

AR-7 Vanguard, SMG-9 Akrep, SG-12 Breaker, P-9 Sentinel, PR-10 Tayfun, bazukanın yedek modeli ve roketi, şarjör değiştirmede elde görünen fişekler, düşman silahları, tanklar, uçaksavarlar, harita, dokular ve seslerin tamamı kodla üretilir. Helikopter modeli yüklenemezse kodla üretilen yedek helikopter kullanılır. Asker modeli yüklenemezse oyun kodla üretilen yedek askerlere döner.

### Kapak görseli

Google Play tanıtım görselindeki "Demir Şafak" posteri proje sahibine aittir (`SourceAssets/Cover/`); üçüncü taraf lisansı yoktur.

### Yazılım ve yazı tipleri

- three.js — MIT lisansı
- meshoptimizer (Arseny Kapoulkine) — MIT lisansı. Oyunda uzak ağaç gövdesi ve tim askerinin elindeki/yerde duran silahın sade kopyası tarayıcıda bununla üretilir (`web/src/lod.js`); araçlarda (`tools/prepare-*.mjs`) model sadeleştirme. Oyunda Emeği geçenler → Lisanslar ekranında da yazar.
- Rapier fizik motoru (`@dimforge/rapier3d-simd-compat` SIMD derlemesi; SIMD'siz tarayıcıda `@dimforge/rapier3d-compat`, Dimforge) — Apache License 2.0. PWA ve mağaza uygulamasında `vendor/rapier-simd.js` ve `vendor/rapier.js` yanında `vendor/rapier-LICENSE.txt`; Artifact sürümü CDN'den (jsDelivr/unpkg) yükler. Oyunda Emeği geçenler → Lisanslar ekranında da yazar.
- PeerJS 1.5.5 — MIT lisansı (https://peerjs.com). Sunucusuz oda (`web/src/net/p2p.js`): WebRTC veri kanalları ve PeerJS'in ücretsiz ortak sinyal sunucusu (`0.peerjs.com`, yalnız el sıkışma) ile TURN aktarıcısı (`*.turn.peerjs.com`). Pakete gömülü bağımlılıkları: webrtc-adapter (BSD 3-Clause), @msgpack/msgpack (ISC), eventemitter3, peerjs-js-binarypack ve sdp (MIT). Oyunda Emeği geçenler → Lisanslar ekranında da yazar. Duman testi yerel sinyal sunucusu için `peer` paketini (MIT, yalnız geliştirmede) kullanır.
- Big Shoulders Stencil Display, Barlow Condensed, Share Tech Mono — SIL Open Font License (Google Fonts). Mağaza uygulaması (`web/dist/app`) bunları kendi içinde taşır: `web/src/fonts/` (lisans metinleri `OFL-*.txt`, `tools/fetch-fonts.mjs`)

Pompalı nişancı tüfeği PR-10 Tayfun kodla üretilir (`web/src/models.js → buildPumpRifle`). Yüklenen "Lightning pump action rifle" modeli Sketchfab Standard lisanslı olduğu için (ham dosya oyunla dağıtılamaz), lokeig'in önceki AK-47 modeli CC BY-NC olduğu için (ticari kullanım yok) alınmadı. Aşağıda eklenen Billy Jackman AK-47 modeli farklıdır ve CC BY 4.0 lisanslıdır.

### Eklenen silahlar (17 Ekim 2026)
Oyun için yön ve ölçek düzenlendi; tutuş/nişan noktaları tanımlandı, şarjör ve hareketli parçalar ayrıldı, dokular paketlendi.
- **AK-47  - Game Ready Assault Rifle Weapon** — Billy Jackman (https://sketchfab.com/billyjackman3d); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/ak-47-game-ready-assault-rifle-weapon-dc58144409534abbb60970638d171f9f).
- **low-poly ADAR 2-15** — D_U (https://sketchfab.com/DU1701); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/low-poly-adar-2-15-fb58636c7cf74912b86f0dab6fe63099).
- **low-poly G95 A1** — D_U (https://sketchfab.com/DU1701); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/low-poly-g95-a1-6e66f2cb28234868b06940669c7d388a).
- **low-poly HK MP7 A1** — D_U (https://sketchfab.com/DU1701); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/low-poly-hk-mp7-a1-4715a09c0d054bdba7c0fbf0929a9878).
- **low-poly STM-556** — D_U (https://sketchfab.com/DU1701); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/low-poly-stm-556-bd1b7c5385724474b6efff71b0b0bb1a).
- **M4 Super 90 (JW2) Brand-Friendly version** — 8sianDude (https://sketchfab.com/haoliu95); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/m4-super-90-jw2-brand-friendly-version-7e472e24152246708cac8b6f1613c7a8).
- **Armalite AR-10(T) Battle Rifle** — 8sianDude (https://sketchfab.com/haoliu95); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/armalite-ar-10t-battle-rifle-415a20e0f50c4e1a9c2da542857c4737).
- **Ithaca Model 37 "Riot" Shotgun** — 8sianDude (https://sketchfab.com/haoliu95); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/ithaca-model-37-riot-shotgun-8caca0af16a74184bb63758f7b58c22a).
- **low-poly UAR-10** — D_U (https://sketchfab.com/DU1701); [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Kaynak](https://sketchfab.com/3d-models/low-poly-uar-10-759c7788575c468d908a59c7a7405c05). Sergi şarjörü ve fişek atıldı; dürbün ayrı parça (tam nişanda dürbün kaplaması çizilir).

AR-10(T) dokularındaki üretici amblemi, adresi ve seri no; M4 Super 90 dokularındaki marka benzeri yazılar `weapon-glb-map.json → textures.paint` ile boyandı.

### Belediye binası ve final görevi

- **House**, Thomas Visonà (TakeAndPlay), [Sketchfab](https://sketchfab.com/3d-models/house-256adc61a3c04654a056d75a48a69d60), **CC BY 4.0**. Kullanıcının verdiği `house.glb` dosyası kullanıldı. Mimari geometri kenarları korunarak sadeleştirildi; mimari renk dokuları 1024, ikincil dokular 512 piksele indirildi. Belediye tabelası, çarpışma modeli ve görev düzeni eklendi. Özgün 377 MB dosyanın SHA-256 özeti `SourceAssets/Sketchfab/house_takeandplay/asset_info.json` içinde; özgün dosya Git'e eklenmez.
- Birinci şahıs taktik eldivenleri ve kolları: **Soldier Full Tactical Gear**, **DanlyVostok**, [Sketchfab](https://sketchfab.com/3d-models/soldier-full-tactical-gear-850593a8c7114c188395ba1849a66eb9), **CC BY 4.0**. Kullanıcının verdiği özgün modelden eldiven ve üniforma ön kolları çıkarıldı. Anatomik avuç/bilek çerçeveleri kuruldu, parmaklar kavrama pozuna büküldü, UV ve PBR dokuları korundu; görünüm modeli koordinatlarına uyarlandı.
- Mevcut **Pine Tree**, **evolveduk**, [Sketchfab](https://sketchfab.com/3d-models/pine-tree-d45218a3fab349e5b1de040f29e7b6f9), **CC BY 4.0**: kaynak modelden daha ayrıntılı 3977 üçgenlik sürüm ve 1024 piksel dokular yeniden üretildi.
- Asker animasyonları (bekleme, yürüme, koşu, yana adım, çömelme, çömelerek yürüme, el bombası atışı, vurulma, iki ölüm, ipte iniş) projede Blender'da yapıldı (`Tools/blender/make_soldier_anims.py`); harici kaynak yok.
- Önceki Alfa Timi modelleri (**3 soldier low poly (outdated)**, buh, CC BY 4.0) oyundan çıkarıldı; `web/tools/prepare-squad.mjs` yeniden üretebilir.
