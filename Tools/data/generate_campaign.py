#!/usr/bin/env python3
"""KOMUTA: Gizli Operasyon - kampanya verisi üreticisi.

Bu betik şu dosyaları üretir:
  Content/Komuta/Data/Maps.json        -> 25 harita
  Content/Komuta/Data/Missions.json    -> 60 görev (her 5. görev ÖZEL OPERASYON)
  Content/Komuta/Data/Ranks.json       -> rütbe sistemi
  Tools/sketchfab/assets_manifest.json -> her görev için Sketchfab asset listesi

Kullanım:  python3 Tools/data/generate_campaign.py
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATA_DIR = os.path.join(ROOT, "Content", "Komuta", "Data")
SKETCHFAB_DIR = os.path.join(ROOT, "Tools", "sketchfab")

# ---------------------------------------------------------------------------
# 1) Sketchfab asset kataloğu: anahtar -> (kategori, arama sorgusu, en fazla poligon)
# ---------------------------------------------------------------------------
ASSETS = {
    # Araçlar ve operasyon varlıkları (afişteki araçlar)
    "ANA_MUHAREBE_TANKI":        ("Vehicles", "main battle tank leopard", 400000),
    "TAARRUZ_HELIKOPTERI":       ("Vehicles", "attack helicopter", 300000),
    "NAKLIYE_HELIKOPTERI":       ("Vehicles", "military transport helicopter black hawk", 300000),
    "ZIRHLI_PERSONEL_TASIYICI":  ("Vehicles", "mrap armored personnel carrier", 250000),
    "ZIRHLI_MUHAREBE_ARACI":     ("Vehicles", "8x8 armored fighting vehicle", 300000),
    "ASKERI_LOJISTIK_TIR":       ("Vehicles", "military cargo truck", 200000),
    "MAFYA_TIRI":                ("Vehicles", "semi truck trailer", 200000),
    "OPERASYON_SUV":             ("Vehicles", "black suv car", 150000),
    "HAFIF_ZIRHLI_ARAC":         ("Vehicles", "light armored vehicle 4x4", 200000),
    "POLIS_ARACI":               ("Vehicles", "police car", 150000),
    "SIVIL_ARACLAR":             ("Vehicles", "low poly city car pack", 200000),
    "KARGO_GEMISI":              ("Vehicles", "cargo container ship", 400000),
    "YOLCU_UCAGI":               ("Vehicles", "airliner airplane", 300000),
    "SAVAS_UCAGI":               ("Vehicles", "fighter jet", 300000),
    "YOLCU_TRENI":               ("Vehicles", "passenger train locomotive", 300000),
    "METRO_VAGONU":              ("Vehicles", "subway train car", 200000),
    "KESIF_DRONU":               ("Vehicles", "military drone quadcopter", 80000),
    "SURAT_TEKNESI":             ("Vehicles", "speedboat", 120000),
    # Karakterler (rig'li olmalı -> UE5 Mannequin'e retarget edilir)
    "ASKER_TAKTIK":              ("Characters", "tactical soldier rigged", 120000),
    "OZEL_KUVVET":               ("Characters", "special forces operator rigged", 120000),
    "DUSMAN_MILIS":              ("Characters", "militia soldier rigged", 120000),
    "MAFYA_KORUMA":              ("Characters", "bodyguard suit man rigged", 100000),
    "CEVIK_KUVVET":              ("Characters", "riot police rigged", 120000),
    "SIVIL_KARAKTER":            ("Characters", "civilian man rigged", 80000),
    "PILOT":                     ("Characters", "helicopter pilot rigged", 100000),
    # Silahlar ve ekipman
    "M4A1":                      ("Weapons", "m4a1 rifle", 60000),
    "HK416":                     ("Weapons", "hk416 rifle", 60000),
    "G3":                        ("Weapons", "g3 battle rifle", 60000),
    "P226":                      ("Weapons", "p226 pistol", 40000),
    "MP5":                       ("Weapons", "mp5 submachine gun", 50000),
    "M240":                      ("Weapons", "m240 machine gun", 70000),
    "BALISTIK_KALKAN":           ("Equipment", "ballistic shield", 30000),
    "GECE_GORUS":                ("Equipment", "night vision goggles", 30000),
    "TELSIZ":                    ("Equipment", "military radio", 20000),
    "ILK_YARDIM":                ("Equipment", "first aid kit", 15000),
    "C4_PATLAYICI":              ("Equipment", "c4 explosive", 15000),
    "TAKTIK_KASK":               ("Equipment", "tactical helmet", 30000),
    "TAKTIK_YELEK":              ("Equipment", "plate carrier vest", 40000),
    # Ortak çevre parçaları
    "BETON_BARIYER":             ("Props", "concrete jersey barrier", 10000),
    "KUM_TORBASI":               ("Props", "sandbag wall", 20000),
    "ASKERI_SANDIK":             ("Props", "military ammo crate", 15000),
    "VARIL":                     ("Props", "oil barrel", 8000),
    "ENKAZ":                     ("Props", "rubble debris pile", 50000),
    "SOKAK_LAMBASI":             ("Props", "street lamp", 8000),
    "KONTEYNER":                 ("Props", "shipping container", 10000),
    # Harita yapıları
    "KOMUTA_MERKEZI_IC":         ("Environment", "military command center interior screens", 500000),
    "MODERN_BINALAR":            ("Environment", "modern city building", 300000),
    "GOKDELEN":                  ("Environment", "skyscraper", 300000),
    "ESKI_SEHIR_EVLERI":         ("Environment", "old town street houses", 400000),
    "OFIS_IC_MEKAN":             ("Environment", "office interior", 400000),
    "LUKS_LOBI":                 ("Environment", "luxury hotel lobby interior", 400000),
    "DEPO_IC":                   ("Environment", "warehouse interior", 300000),
    "LIMAN_RIHTIM":              ("Environment", "harbor dock pier", 300000),
    "LIMAN_VINCI":               ("Environment", "port container crane", 200000),
    "FABRIKA":                   ("Environment", "industrial factory building", 400000),
    "RAFINERI":                  ("Environment", "oil refinery", 500000),
    "ASKERI_US_YAPILARI":        ("Environment", "military base barracks", 300000),
    "GOZETLEME_KULESI":          ("Environment", "military watchtower", 60000),
    "HELIPAD":                   ("Environment", "helipad", 30000),
    "GECEKONDU_EVLERI":          ("Environment", "slum shanty houses", 300000),
    "ASMA_KOPRU":                ("Environment", "suspension bridge", 500000),
    "HAVALIMANI_TERMINAL":       ("Environment", "airport terminal", 500000),
    "METRO_ISTASYONU":           ("Environment", "subway station", 400000),
    "TREN_GARI":                 ("Environment", "train station platform", 400000),
    "INSAAT_ISKELE":             ("Environment", "construction site scaffolding", 300000),
    "TERSANE_HAVUZ":             ("Environment", "shipyard dry dock", 400000),
    "DAG_KOYU_EVLERI":           ("Environment", "stone village house", 200000),
    "KARLI_KARAKOL":             ("Environment", "snow military outpost", 300000),
    "BARAJ":                     ("Environment", "concrete dam", 400000),
    "SINIR_KAPISI":              ("Environment", "border checkpoint", 300000),
    "OTOYOL":                    ("Environment", "highway road", 300000),
    "HASTANE_IC":                ("Environment", "abandoned hospital interior", 400000),
    "COL_HANGAR":                ("Environment", "desert airbase hangar", 300000),
    "TARIHI_CAMI":               ("Environment", "ottoman mosque", 500000),
    "SUR_DUVARI":                ("Environment", "medieval city walls", 300000),
    "SUNUCU_ODASI":              ("Environment", "server room data center", 300000),
}

# Her görevde kullanılan temel paket
BASE_ASSETS = ["ASKER_TAKTIK", "OZEL_KUVVET", "DUSMAN_MILIS", "M4A1", "HK416", "P226",
               "TAKTIK_KASK", "TAKTIK_YELEK", "TELSIZ", "ILK_YARDIM",
               "BETON_BARIYER", "ASKERI_SANDIK", "VARIL", "SOKAK_LAMBASI"]

# Özel operasyonlarda (her 5. görev) eklenen büyük harekât paketi
SPECIAL_ASSETS = ["NAKLIYE_HELIKOPTERI", "TAARRUZ_HELIKOPTERI", "PILOT", "M240", "G3",
                  "KESIF_DRONU", "KUM_TORBASI", "ENKAZ", "BALISTIK_KALKAN", "C4_PATLAYICI", "CEVIK_KUVVET"]

# ---------------------------------------------------------------------------
# 2) Haritalar (9 afişteki + 16 yeni)
# ---------------------------------------------------------------------------
# id, ad, açıklama, zaman, hava, yeni mi, asset listesi
MAPS = [
    ("OPS_MERKEZ", "Operasyon Merkezi", "Komuta katı, harekât masası ve brifing odası.", "Gece", "Kapalı alan", False,
     ["KOMUTA_MERKEZI_IC", "SUNUCU_ODASI", "HELIPAD", "OPERASYON_SUV"]),
    ("SEHIR_MERKEZI", "Modern Şehir Merkezi", "Cam cepheli gökdelenler, geniş bulvarlar, yoğun trafik.", "Gece", "Yağmurlu", False,
     ["MODERN_BINALAR", "GOKDELEN", "SIVIL_ARACLAR", "POLIS_ARACI", "OPERASYON_SUV"]),
    ("ESKI_SEHIR", "Eski Şehir Sokakları", "Dar taş sokaklar, cumbalı evler, çatı geçişleri.", "Alacakaranlık", "Sisli", False,
     ["ESKI_SEHIR_EVLERI", "SIVIL_ARACLAR", "SIVIL_KARAKTER"]),
    ("OFIS", "Ofis Binası", "30 katlı plaza, kat kat ilerleme ve asansör boşlukları.", "Gece", "Açık", False,
     ["OFIS_IC_MEKAN", "LUKS_LOBI", "MAFYA_KORUMA", "SIVIL_KARAKTER"]),
    ("MAFYA_KARARGAH", "Mafya Karargâhı", "Lüks otel görünümlü karargâh, gizli depo katları.", "Gece", "Yağmurlu", False,
     ["LUKS_LOBI", "DEPO_IC", "MAFYA_KORUMA", "MAFYA_TIRI", "OPERASYON_SUV"]),
    ("LIMAN", "Liman", "Konteyner koridorları, vinçler ve kargo gemisi.", "Gece", "Yağmurlu", False,
     ["LIMAN_RIHTIM", "LIMAN_VINCI", "KONTEYNER", "KARGO_GEMISI", "MAFYA_TIRI", "SURAT_TEKNESI"]),
    ("ENDUSTRI", "Endüstri Tesisi", "Fabrika hatları, boru köprüleri, yüksek bacalar.", "Şafak", "Dumanlı", False,
     ["FABRIKA", "DEPO_IC", "VARIL", "ASKERI_LOJISTIK_TIR"]),
    ("ASKERI_US", "Askeri Üs", "Hangarlar, kışlalar, helikopter pisti ve cephanelik.", "Gün batımı", "Açık", False,
     ["ASKERI_US_YAPILARI", "GOZETLEME_KULESI", "HELIPAD", "ANA_MUHAREBE_TANKI", "ASKERI_LOJISTIK_TIR"]),
    ("GECEKONDU", "Gecekondu Bölgesi", "Dik yokuşlar, iç içe evler, dar geçitler.", "Gece", "Açık", False,
     ["GECEKONDU_EVLERI", "ENKAZ", "SIVIL_ARACLAR", "SIVIL_KARAKTER"]),
    # --- YENİ HARİTALAR ---
    ("BOGAZ_KOPRU", "Boğaz Köprüsü", "Asma köprü üzerinde kilitlenmiş trafik ve halat kuleleri.", "Gece", "Rüzgârlı", True,
     ["ASMA_KOPRU", "SIVIL_ARACLAR", "MAFYA_TIRI", "POLIS_ARACI", "SURAT_TEKNESI"]),
    ("HAVALIMANI", "Havalimanı", "Terminal, bagaj tünelleri, pist ve uçak içi çatışma.", "Gece", "Açık", True,
     ["HAVALIMANI_TERMINAL", "YOLCU_UCAGI", "SIVIL_KARAKTER", "OPERASYON_SUV"]),
    ("METRO", "Metro Hattı", "Yer altı istasyonu, servis tünelleri ve hareketli vagonlar.", "Gece", "Kapalı alan", True,
     ["METRO_ISTASYONU", "METRO_VAGONU", "SIVIL_KARAKTER"]),
    ("TREN_GARI", "Tren Garı", "Tarihî gar binası, peronlar ve yük vagonları.", "Şafak", "Sisli", True,
     ["TREN_GARI", "YOLCU_TRENI", "KONTEYNER", "ASKERI_LOJISTIK_TIR"]),
    ("INSAAT", "Gökdelen İnşaatı", "Yarım kalmış kule, iskeleler, kuleli vinçler.", "Gün batımı", "Rüzgârlı", True,
     ["INSAAT_ISKELE", "GOKDELEN", "ENKAZ", "ASKERI_LOJISTIK_TIR"]),
    ("RAFINERI", "Rafineri", "Depolama tankları, alev bacaları, boru hatları.", "Gece", "Dumanlı", True,
     ["RAFINERI", "VARIL", "ASKERI_LOJISTIK_TIR", "FABRIKA"]),
    ("TERSANE", "Tersane", "Kuru havuzda savaş gemisi gövdesi ve kaynak atölyeleri.", "Şafak", "Yağmurlu", True,
     ["TERSANE_HAVUZ", "KARGO_GEMISI", "LIMAN_VINCI", "KONTEYNER"]),
    ("DAG_KOYU", "Dağ Köyü", "Taş evler, ormanlık yamaçlar ve dere geçidi.", "Sabah", "Sisli", True,
     ["DAG_KOYU_EVLERI", "HAFIF_ZIRHLI_ARAC", "SIVIL_KARAKTER"]),
    ("KAR_US", "Karlı Dağ Karakolu", "Tipi altında yüksek irtifa karakolu ve mağaralar.", "Gece", "Kar fırtınası", True,
     ["KARLI_KARAKOL", "GOZETLEME_KULESI", "HAFIF_ZIRHLI_ARAC", "KUM_TORBASI"]),
    ("BARAJ", "Baraj", "Baraj gövdesi, türbin salonu ve su kapakları.", "Gün batımı", "Açık", True,
     ["BARAJ", "FABRIKA", "HAFIF_ZIRHLI_ARAC"]),
    ("SINIR_KAPISI", "Sınır Kapısı", "Gümrük sahası, tır kuyrukları ve gözetleme kuleleri.", "Gece", "Tozlu", True,
     ["SINIR_KAPISI", "MAFYA_TIRI", "ASKERI_LOJISTIK_TIR", "GOZETLEME_KULESI"]),
    ("OTOYOL", "Otoyol Konvoy Hattı", "Viyadükler, tünel ağızları, hareketli konvoy.", "Öğle", "Açık", True,
     ["OTOYOL", "ASKERI_LOJISTIK_TIR", "ZIRHLI_PERSONEL_TASIYICI", "SIVIL_ARACLAR"]),
    ("HASTANE", "Terk Edilmiş Hastane", "Karanlık koridorlar, ameliyathaneler, çatı helipadı.", "Gece", "Yağmurlu", True,
     ["HASTANE_IC", "HELIPAD", "SIVIL_KARAKTER"]),
    ("COL_HAVA_US", "Çöl Hava Üssü", "Kum fırtınası altındaki hangarlar ve pist.", "Öğle", "Kum fırtınası", True,
     ["COL_HANGAR", "SAVAS_UCAGI", "ZIRHLI_MUHAREBE_ARACI", "ASKERI_LOJISTIK_TIR"]),
    ("TARIHI_YARIMADA", "Tarihî Yarımada", "Sur duvarları, kubbeler ve kapalı çarşı.", "Gece", "Açık", True,
     ["TARIHI_CAMI", "SUR_DUVARI", "ESKI_SEHIR_EVLERI", "SIVIL_KARAKTER"]),
    ("VERI_MERKEZI", "Veri Merkezi", "Soğutma salonları ve sunucu kafesleri.", "Gece", "Kapalı alan", True,
     ["SUNUCU_ODASI", "OFIS_IC_MEKAN", "MAFYA_KORUMA"]),
]

# ---------------------------------------------------------------------------
# 3) 60 görev: (başlık, harita, tür, brifing)
#    Türler: Gizli, Baskin, Kurtarma, Kontrol, Savunma, Konvoy, BuyukOperasyon
# ---------------------------------------------------------------------------
MISSIONS = [
    ("İlk Emir", "OFIS", "Gizli", "Ofis binasına sız, hedefin bilgisayarından ilk izi bul."),
    ("Kayıp Ajan", "ESKI_SEHIR", "Kurtarma", "Bağlantısı kesilen ajanı bul ve sağ salim çıkar."),
    ("Gece Operasyonu", "LIMAN", "Gizli", "Depoda kanıt topla, alarm çalmadan çekil."),
    ("Çelik Kuvvet", "SEHIR_MERKEZI", "Kontrol", "Çelik Kuvvet ile geniş tahliye alanını güvene al."),
    ("Şehirde Kriz", "SEHIR_MERKEZI", "BuyukOperasyon", "Çevik Kuvvet desteğiyle şehir merkezini geri al; helikopterler takviye indiriyor."),
    ("Mafya Binası", "MAFYA_KARARGAH", "Baskin", "Çok katlı mafya binasına kat kat baskın."),
    ("Kırmızı Bölge", "GECEKONDU", "Kontrol", "Şehir bölgesini sokak sokak temizle."),
    ("Elit Birlik", "ASKERI_US", "Savunma", "Bordo Bereliler gelene kadar üssü savun."),
    ("Sessiz Konteyner", "LIMAN", "Gizli", "Kaçak silah konteynerini işaretle."),
    ("Liman Kuşatması", "LIMAN", "BuyukOperasyon", "Tank, nakliye helikopteri ve 20+ askerle limana çıkarma."),
    ("Köprüdeki Gölge", "BOGAZ_KOPRU", "Gizli", "Köprüde kilitlenen trafikte kuryeyi bul."),
    ("Kara Yolcu", "HAVALIMANI", "Kurtarma", "Uçağa bindirilmek istenen rehineyi kurtar."),
    ("Yeraltı", "METRO", "Baskin", "Servis tünelindeki silah deposunu bas."),
    ("Son Sefer", "TREN_GARI", "Konvoy", "Kanıt yüklü vagonu gardan çıkar."),
    ("Boğaz Fırtınası", "BOGAZ_KOPRU", "BuyukOperasyon", "Köprüyü iki yakadan kuşat; helikopterden halatla iniş."),
    ("Demir İskele", "INSAAT", "Baskin", "İnşaat kulesinde kat kat ilerle."),
    ("Kızıl Vana", "RAFINERI", "Gizli", "Sabotaj düzeneğini etkisiz hâle getir."),
    ("Gece Vardiyası", "ENDUSTRI", "Savunma", "Fabrikadaki tanığı saldırı dalgalarına karşı koru."),
    ("Kuru Havuz", "TERSANE", "Kurtarma", "Gemi gövdesinde tutulan mühendisleri kurtar."),
    ("Ateş Çemberi", "RAFINERI", "BuyukOperasyon", "Rafineriyi ele geçir: zırhlı araçlar ve taarruz helikopteri destekte."),
    ("Dağdaki Ses", "DAG_KOYU", "Kurtarma", "Köyde mahsur kalan timi bul."),
    ("Beyaz Sessizlik", "KAR_US", "Gizli", "Tipi altında karakola sız ve telsizi kopyala."),
    ("Su Kapakları", "BARAJ", "Savunma", "Barajın kapaklarını sabotajcılara karşı koru."),
    ("Sınırda Nöbet", "SINIR_KAPISI", "Kontrol", "Gümrük sahasında kaçakçı tırları durdur."),
    ("Zirve Harekâtı", "KAR_US", "BuyukOperasyon", "Karakolu geri al: helikopter dalgaları ve dağ birlikleri."),
    ("Konvoy", "OTOYOL", "Konvoy", "Zırhlı konvoyu pusuya karşı tünele ulaştır."),
    ("Karantina", "HASTANE", "Kurtarma", "Hastanede tutulan doktoru çatıdan tahliye et."),
    ("Kum Fırtınası", "COL_HAVA_US", "Baskin", "Fırtına örtüsünde hangarı bas."),
    ("Veri Avı", "VERI_MERKEZI", "Gizli", "Sunucudan şebekenin finans kayıtlarını indir."),
    ("Çöl Kartalı", "COL_HAVA_US", "BuyukOperasyon", "Hava üssüne zırhlı taarruz; pistten helikopter takviyesi."),
    ("Eski Defterler", "TARIHI_YARIMADA", "Gizli", "Kapalı çarşıda muhbirle buluş."),
    ("Kayıp Kurye", "ESKI_SEHIR", "Kurtarma", "Çatılarda kaçan kuryeyi yakala."),
    ("Çatı Katı", "OFIS", "Baskin", "Plazanın çatı katındaki toplantıyı bas."),
    ("Mahalle Baskısı", "GECEKONDU", "Kontrol", "Mahalleyi çeteden temizle, sivilleri koru."),
    ("Kale Kapısı", "TARIHI_YARIMADA", "BuyukOperasyon", "Sur kapılarından çoklu birlik girişi."),
    ("Mühimmat Deposu", "ASKERI_US", "Baskin", "Ele geçirilen cephaneliği geri al."),
    ("Hayalet Uçuş", "HAVALIMANI", "Gizli", "Kayıt dışı kargo uçağını tespit et."),
    ("Son Vagon", "TREN_GARI", "Konvoy", "Hareket eden trende vagon vagon ilerle."),
    ("Derin Tünel", "METRO", "Savunma", "Tünel ağzını takviye gelene kadar tut."),
    ("Hava Köprüsü", "HAVALIMANI", "BuyukOperasyon", "Havalimanını kuşat; helikopterlerle terminal çatısına iniş."),
    ("Gölge Ortak", "MAFYA_KARARGAH", "Gizli", "Karargâhtaki köstebeği belirle."),
    ("Kirli Para", "SEHIR_MERKEZI", "Baskin", "Banka kasasındaki kara parayı ele geçir."),
    ("Sızıntı", "VERI_MERKEZI", "Savunma", "Veri aktarımı bitene kadar salonu savun."),
    ("Kanlı Rıhtım", "TERSANE", "Baskin", "Tersanedeki silah sevkiyatını durdur."),
    ("Demir Yumruk", "ENDUSTRI", "BuyukOperasyon", "Tank birlikleriyle sanayi bölgesine taarruz."),
    ("Kar Körü", "KAR_US", "Kurtarma", "Çığ altında kalan timi kurtar."),
    ("Baraj Gölü", "BARAJ", "Gizli", "Türbin salonuna yerleştirilen bombayı bul."),
    ("Köy Yolu", "DAG_KOYU", "Konvoy", "Yaralıları köy yolundan tahliye et."),
    ("Kapı Kapanıyor", "SINIR_KAPISI", "Savunma", "Sınır kapısını büyük saldırıya karşı tut."),
    ("Sınır Ötesi", "SINIR_KAPISI", "BuyukOperasyon", "Tüm birliklerle sınır hattını temizle."),
    ("Komuta Sızıntısı", "OPS_MERKEZ", "Savunma", "Operasyon merkezine yapılan baskını püskürt."),
    ("İhanet", "OFIS", "Kurtarma", "Kaçırılan komutanı plazadan çıkar."),
    ("Gökdelen", "INSAAT", "Baskin", "Vinç kabinindeki keskin nişancıları temizle."),
    ("Otoyol Pususu", "OTOYOL", "Konvoy", "Viyadükteki pusuyu kır."),
    ("Karanlık Mahalle", "GECEKONDU", "BuyukOperasyon", "Elektrikleri kesilmiş bölgede gece görüşüyle büyük harekât."),
    ("Son Kale", "MAFYA_KARARGAH", "Baskin", "Şebekenin son karargâhına kat kat baskın."),
    ("Boğazdaki Gemi", "LIMAN", "Kurtarma", "Kargo gemisindeki rehineleri kurtar."),
    ("Kırmızı Kod", "VERI_MERKEZI", "Gizli", "Son emir kodlarını ele geçir."),
    ("Son Gece", "ESKI_SEHIR", "Savunma", "Final öncesi sığınağı savun."),
    ("Son Emir", "SEHIR_MERKEZI", "BuyukOperasyon", "Tüm birlikler, tanklar ve helikopterlerle şehirde final harekâtı."),
]
assert len(MISSIONS) == 60

INTERIOR_RATIO = {"Gizli": 0.55, "Baskin": 0.75, "Kurtarma": 0.6, "Kontrol": 0.3,
                  "Savunma": 0.2, "Konvoy": 0.15, "BuyukOperasyon": 0.45}

# Özel operasyonlarda sahaya inen zırhlı birlikler (sırayla dönüşümlü)
SPECIAL_ARMOR = [
    ["ZIRHLI_PERSONEL_TASIYICI", "POLIS_ARACI"],
    ["ANA_MUHAREBE_TANKI", "ZIRHLI_PERSONEL_TASIYICI"],
    ["ZIRHLI_MUHAREBE_ARACI", "HAFIF_ZIRHLI_ARAC"],
    ["ANA_MUHAREBE_TANKI", "ZIRHLI_MUHAREBE_ARACI"],
    ["HAFIF_ZIRHLI_ARAC", "ZIRHLI_PERSONEL_TASIYICI"],
    ["ANA_MUHAREBE_TANKI", "ANA_MUHAREBE_TANKI", "HAFIF_ZIRHLI_ARAC"],
    ["ZIRHLI_MUHAREBE_ARACI", "ZIRHLI_PERSONEL_TASIYICI"],
    ["ZIRHLI_MUHAREBE_ARACI", "ZIRHLI_MUHAREBE_ARACI"],
    ["ANA_MUHAREBE_TANKI", "ANA_MUHAREBE_TANKI"],
    ["ANA_MUHAREBE_TANKI", "ZIRHLI_MUHAREBE_ARACI", "HAFIF_ZIRHLI_ARAC"],
    ["HAFIF_ZIRHLI_ARAC", "ZIRHLI_PERSONEL_TASIYICI", "ZIRHLI_PERSONEL_TASIYICI"],
    ["ANA_MUHAREBE_TANKI", "ANA_MUHAREBE_TANKI", "ZIRHLI_MUHAREBE_ARACI", "ZIRHLI_PERSONEL_TASIYICI"],
]

OBJECTIVES = {
    "Gizli": ["Binaya sız", "Hedef bilgiyi ele geçir", "Fark edilmeden çık"],
    "Baskin": ["Giriş noktasını aç", "Kat kat temizle", "Hedefi etkisiz hâle getir"],
    "Kurtarma": ["Rehinenin yerini bul", "Muhafızları etkisiz hâle getir", "Tahliye noktasına ulaş"],
    "Kontrol": ["Bölgeye gir", "Kontrol noktalarını ele geçir", "Bölgeyi temizle"],
    "Savunma": ["Mevzilen", "Saldırı dalgalarını püskürt", "Takviye gelene kadar dayan"],
    "Konvoy": ["Konvoya katıl", "Pusuyu kır", "Varış noktasına ulaş"],
    "BuyukOperasyon": ["Helikopter takviyesini karşıla", "Zırhlı birliklerle ilerle",
                       "İçerideki düşman unsurlarını temizle", "Elit hedefi etkisiz hâle getir"],
}


def build_ranks():
    return [
        {"Name": "R0", "RankName": "Aday Tim Lideri", "RequiredMissions": 0, "UnlockedUnit": "1 gizli ajan", "MaxSquadSize": 1},
        {"Name": "R1", "RankName": "Teğmen", "RequiredMissions": 5, "UnlockedUnit": "3 kişilik operasyon ekibi", "MaxSquadSize": 3},
        {"Name": "R2", "RankName": "Üsteğmen", "RequiredMissions": 10, "UnlockedUnit": "5 kişilik tim, gelişmiş ekipman", "MaxSquadSize": 5},
        {"Name": "R3", "RankName": "Yüzbaşı", "RequiredMissions": 15, "UnlockedUnit": "Çelik Kuvvet (özel destek birimi)", "MaxSquadSize": 6},
        {"Name": "R4", "RankName": "Binbaşı", "RequiredMissions": 20, "UnlockedUnit": "Çevik Kuvvet, zırhlı araçlar", "MaxSquadSize": 8},
        {"Name": "R5", "RankName": "Yarbay", "RequiredMissions": 30, "UnlockedUnit": "Özel Harekât timleri", "MaxSquadSize": 10},
        {"Name": "R6", "RankName": "Albay", "RequiredMissions": 40, "UnlockedUnit": "Bordo Bereliler (elit özel kuvvet)", "MaxSquadSize": 12},
        {"Name": "R7", "RankName": "Tuğgeneral", "RequiredMissions": 50, "UnlockedUnit": "Çoklu birlik komutası", "MaxSquadSize": 16},
        {"Name": "R8", "RankName": "Orgeneral", "RequiredMissions": 60, "UnlockedUnit": "Tüm birliklere komuta", "MaxSquadSize": 24},
    ]


def unique(seq):
    seen, out = set(), []
    for s in seq:
        if s not in seen:
            seen.add(s)
            out.append(s)
    return out


def build():
    maps_by_id = {}
    maps_json = []
    for (mid, name, desc, tod, weather, is_new, assets) in MAPS:
        for a in assets:
            assert a in ASSETS, a
        maps_by_id[mid] = assets
        maps_json.append({
            "Name": mid, "Id": mid, "DisplayName": name, "Description": desc,
            "MapPath": f"/Game/Komuta/Maps/M_{mid}",
            "TimeOfDay": tod, "Weather": weather, "bIsNewMap": is_new,
            "SketchfabAssetKeys": assets,
        })

    missions_json = []
    manifest_missions = []
    special_no = 0
    for i, (title, map_id, mtype, brief) in enumerate(MISSIONS, start=1):
        assert map_id in maps_by_id, map_id
        special = (i % 5 == 0)
        chapter = (i - 1) // 5 + 1
        if special:
            assert mtype == "BuyukOperasyon", (i, title)
            armor = SPECIAL_ARMOR[special_no]
            special_no += 1
            enemies = 40 + i
            elites = 3 + i // 10
            allies = 14 + chapter * 2
            heli_waves = 2 + i // 20
            soldiers_per_heli = 6 + i // 15
            first_heli = 20.0
            heli_interval = 75.0
            players = 4
        else:
            armor = []
            enemies = 12 + int(i * 0.6)
            elites = 1 if i > 10 and mtype in ("Baskin", "Kurtarma") else 0
            allies = {"Gizli": 0, "Baskin": 4, "Kurtarma": 3, "Kontrol": 6,
                      "Savunma": 6, "Konvoy": 5}[mtype] + i // 10
            heli_waves = 1 if (i > 5 and mtype in ("Baskin", "Kurtarma", "Savunma")) else 0
            soldiers_per_heli = 4 + i // 20
            first_heli = 60.0
            heli_interval = 90.0
            players = 2 if mtype == "Gizli" else 4

        mission_assets = unique(BASE_ASSETS + maps_by_id[map_id] + armor + (SPECIAL_ASSETS if special else [])
                                + (["NAKLIYE_HELIKOPTERI"] if heli_waves else [])
                                + (["GECE_GORUS", "MP5"] if mtype == "Gizli" else []))
        missions_json.append({
            "Name": f"M{i:02d}",
            "Index": i,
            "Chapter": chapter,
            "Title": title,
            "Briefing": brief,
            "MapId": map_id,
            "Type": mtype,
            "bIsSpecial": special,
            "EnemyCount": enemies,
            "InteriorEnemyRatio": INTERIOR_RATIO[mtype],
            "EliteEnemyCount": elites,
            "AllyAssaultCount": allies,
            "HeliWaves": heli_waves,
            "SoldiersPerHeli": soldiers_per_heli,
            "FirstHeliDelay": first_heli,
            "HeliWaveInterval": heli_interval,
            "ArmorUnits": armor,
            "Objectives": OBJECTIVES[mtype],
            "RecommendedPlayers": players,
            "SketchfabAssetKeys": mission_assets,
        })
        manifest_missions.append({"index": i, "title": title, "map": map_id, "special": special,
                                  "assets": mission_assets})

    manifest = {
        "_readme": "Tools/sketchfab/sketchfab_fetch.py bu dosyayı okur. 'assets' -> arama sorguları, "
                   "'missions' -> her görevin ihtiyaç duyduğu asset anahtarları.",
        "licenses": ["cc0", "by"],
        "assets": {k: {"category": c, "query": q, "maxFaceCount": f} for k, (c, q, f) in ASSETS.items()},
        "missions": manifest_missions,
    }

    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(SKETCHFAB_DIR, exist_ok=True)
    dump = lambda path, obj: open(path, "w", encoding="utf-8").write(json.dumps(obj, ensure_ascii=False, indent=2) + "\n")
    dump(os.path.join(DATA_DIR, "Maps.json"), maps_json)
    dump(os.path.join(DATA_DIR, "Missions.json"), missions_json)
    dump(os.path.join(DATA_DIR, "Ranks.json"), build_ranks())
    dump(os.path.join(SKETCHFAB_DIR, "assets_manifest.json"), manifest)

    write_docs(maps_json, missions_json)

    used = set()
    for m in missions_json:
        used.update(m["SketchfabAssetKeys"])
    print(f"{len(maps_json)} harita ({sum(1 for m in maps_json if m['bIsNewMap'])} yeni), "
          f"{len(missions_json)} görev ({sum(1 for m in missions_json if m['bIsSpecial'])} özel), "
          f"{len(ASSETS)} asset tanımı ({len(used)} kullanılıyor)")
    unused = sorted(set(ASSETS) - used)
    if unused:
        print("Kullanılmayan asset anahtarları:", ", ".join(unused))


TYPE_LABEL = {"Gizli": "Gizli görev", "Baskin": "Baskın", "Kurtarma": "Kurtarma", "Kontrol": "Bölge kontrolü",
              "Savunma": "Savunma", "Konvoy": "Konvoy", "BuyukOperasyon": "★ BÜYÜK OPERASYON"}


def write_docs(maps_json, missions_json):
    names = {m["Id"]: m["DisplayName"] for m in maps_json}
    out = ["# KOMUTA — Haritalar ve 60 Görev", "",
           "> Bu dosya `Tools/data/generate_campaign.py` tarafından üretilir; elle düzenlemeyin.", "",
           f"## Haritalar ({len(maps_json)})", "",
           "| # | Harita | Zaman / Hava | Açıklama | Durum |", "|---|---|---|---|---|"]
    for i, m in enumerate(maps_json, 1):
        out.append(f"| {i} | **{m['DisplayName']}** (`{m['MapPath']}`) | {m['TimeOfDay']} / {m['Weather']} | "
                   f"{m['Description']} | {'🆕 Yeni' if m['bIsNewMap'] else 'Afişte'} |")
    out += ["", "## Görevler", "",
            "Her 5. görev (5, 10, 15 … 60) **özel operasyondur**: helikopterden halatla inen takviye askerler, "
            "kalabalık dost saldırı birliği, tank/zırhlı araçlar, bina içinde elit düşmanlar.", "",
            "| # | Görev | Harita | Tür | Düşman | Elit | Dost birlik | Helikopter dalgası × asker | Zırhlı birlikler |",
            "|---|---|---|---|---|---|---|---|---|"]
    for m in missions_json:
        title = f"**{m['Title']}**" if m["bIsSpecial"] else m["Title"]
        heli = f"{m['HeliWaves']} × {m['SoldiersPerHeli']}" if m["HeliWaves"] else "—"
        armor = ", ".join(m["ArmorUnits"]) or "—"
        out.append(f"| {m['Index']} | {title} | {names[m['MapId']]} | {TYPE_LABEL[m['Type']]} | {m['EnemyCount']} | "
                   f"{m['EliteEnemyCount'] or '—'} | {m['AllyAssaultCount'] or '—'} | {heli} | {armor} |")
    os.makedirs(os.path.join(ROOT, "Docs"), exist_ok=True)
    with open(os.path.join(ROOT, "Docs", "GOREVLER.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")


if __name__ == "__main__":
    build()
