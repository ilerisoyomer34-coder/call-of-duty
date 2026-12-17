# Trendyol-TTS ile Türkçe telsiz sesleri

Oyundaki her telsiz satırı (Alfa ve Bora askerleri, karargâh, pilot) önce Trendyol-TTS sesiyle okunur. Bu ses yoksa oyun tarayıcının Türkçe sesini kullanır.

Model: [Trendyol/Trendyol-TTS](https://huggingface.co/Trendyol/Trendyol-TTS). VoxCPM2 tabanlıdır, yaklaşık 2 milyar parametrelidir ve model kartında MIT lisansı yazar. Hesaplama için NVIDIA ekran kartı (CUDA) gerekir; bu yüzden sesler bulut ortamında değil, senin bilgisayarında üretilir.

## Bir kerelik üretim (çevrimdışı da konuşur)

1. Python 3.11 ve Node.js kurulu olmalı.
2. Depo kökündeki **Sesleri-Uret.bat** dosyasına çift tıkla. macOS/Linux'ta **Sesleri-Uret.command** dosyasını kullan.
   - İlk çalışmada `web/tools/tts/.venv` sanal ortamı kurulur. Buraya PyTorch (CUDA), VoxCPM ve soundfile yüklenir.
   - Model ilk açılışta Hugging Face'ten iner (birkaç GB).
3. Betik şunları yapar:
   - `tools/tts-lines.mjs` satırları toplar. Bunlar asker replikleri, "Anlaşıldı, …" onayları, karargâh ve pilot telsizidir: 17 konuşmacı için yaklaşık 1.700 satır.
   - `trendyol_tts.py batch` sesleri `web/assets/voice/<konuşmacı>/<özet>.ogg` dosyalarına yazar. Yarıda kesersen, yeniden açtığında kaldığı yerden sürer.
   - `tools/tts-manifest.mjs`, `web/src/data/voiceClips.json` eşlemesini yazar.
4. Oyunun yeni sesleri kullanması için:
   ```
   cd web && npm run build
   git add web/assets/voice web/src/data/voiceClips.json web/dist
   git commit -m "Telsiz sesleri" && git push
   ```
   PWA'da sesler kurulumda inmez; her ses ilk çalındığında önbelleğe alınır.

## Ses tutarlılığı

`web/tools/tts/voices.json` her konuşmacının ses tarifini (ses tasarımı) tutar. Her konuşmacının ilk satırı bu tarifle üretilir ve `tools/tts/refs/<konuşmacı>.wav` dosyasına kaydedilir. Sonraki bütün satırlar bu örnekle klonlanır, böylece askerin sesi hep aynı kalır.

Bir sesi beğenmezsen:

1. `refs/<konuşmacı>.wav` dosyasını ve `assets/voice/<konuşmacı>/` klasörünü sil.
2. İstersen `voices.json` içindeki tarifi ya da `seed` değerini değiştir.
3. Betiği yeniden çalıştır.

## Canlı seslendirme (ev sunucusu)

Mesafe, saat yönü ve düşman adı gibi bilgiler satırdan satıra değişir. Bu değişken satırlar önceden üretilemez.

1. Sesleri-Uret, `web/server/host.env` dosyasına `TTS_PYTHON=` satırını kendisi yazar.
2. Sunucuyu-Baslat açılınca `server/tts.js` modeli bir kez yükler.
3. Bu sunucuya bağlı oyuncuların değişken satırları canlı seslendirilir:
   - Oyun `POST /api/tts` isteği gönderir.
   - Sonuç `server/data/tts-cache/` klasöründe önbelleğe alınır.
4. Sınırlar `server/limits.js` dosyasındadır: oyuncu başına dakikada 40 satır, sunucu başına 240 satır, satır başına en çok 280 karakter.

## Ses yoksa

Ses dosyası yoksa ya da sunucu 4 saniyede cevap vermezse satır tarayıcının Türkçe sesiyle okunur (eski davranış). Ayarlar → "Telsiz konuşmaları sesli" ikisini birden açıp kapatır.
