#!/usr/bin/env python3
# Demir Şafak · Trendyol-TTS seslendirici (kullanıcı isteği "Türkçe konuşsunlar, Trendyol-TTS kullan").
# Model: Trendyol/Trendyol-TTS (Hugging Face; VoxCPM2 tabanlı, ~2 milyar parametre, NVIDIA GPU önerilir).
# Kurulum ve çalıştırma Sesleri-Uret.bat / Sesleri-Uret.command ile (Docs/TTS_TR.md). İki kip:
#   batch  : tools/tts/lines.json'daki bütün telsiz satırlarını konuşmacı başına üretir → assets/voice/<konuşmacı>/
#            <özet>.ogg (oyun paketine girer, çevrimdışı da konuşur). Var olan dosya atlanır (kaldığı yerden sürer).
#   serve  : ev sunucusu için kalıcı süreç (server/tts.js); stdin'den JSON satır { id, speaker, text, file },
#            stdout'a { id, ok } yazar. Oyunda dinamik satırlar (mesafe, ad) böyle canlı seslendirilir.
# Ses tutarlılığı: her konuşmacının ilk satırı voices.json'daki tarifle (ses tasarımı) üretilir ve
# tools/tts/refs/<konuşmacı>.wav olarak saklanır; sonraki satırlar bu örnekle klonlanır.
import argparse
import json
import os
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.abspath(os.path.join(HERE, '..', '..'))
VOICES = json.load(open(os.path.join(HERE, 'voices.json'), encoding='utf-8'))
REF_TEXT = 'Burası Demir Şafak, telsiz kontrolü. Beni net duyuyor musunuz, tamam.'


def normalize_line(text):
    # src/voiceClips.js → normalizeLine ile aynı kural (özet eşleşmeli)
    s = str(text or '')
    s = s.replace('I', 'ı').replace('İ', 'i').lower()
    s = ''.join(ch if (unicodedata.category(ch)[0] in 'LN' or ch == ' ') else ' ' for ch in s)
    return ' '.join(s.split())


def voice_hash(text):
    s = normalize_line(text)
    h = 0x811C9DC5
    # JS charCodeAt: UTF-16 kod birimleri
    units = []
    for ch in s:
        cp = ord(ch)
        if cp > 0xFFFF:
            cp -= 0x10000
            units += [0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF)]
        else:
            units.append(cp)
    for u in units:
        h ^= u
        h = (h * 0x01000193) & 0xFFFFFFFF
    return '%08x' % h


def log(*a):
    print(*a, file=sys.stderr, flush=True)


class Speaker:
    def __init__(self):
        import torch  # noqa: F401  (kurulum denetimi)
        from voxcpm.core import VoxCPM
        log('Trendyol-TTS yükleniyor (ilk açılışta model indirilir, birkaç dakika sürebilir)...')
        self.model = VoxCPM.from_pretrained(hf_model_id=VOICES['model'], load_denoiser=False, optimize=True)
        self.rate = self.model.tts_model.sample_rate
        os.makedirs(os.path.join(HERE, 'refs'), exist_ok=True)

    def ref_for(self, speaker):
        path = os.path.join(HERE, 'refs', speaker + '.wav')
        if os.path.exists(path):
            return path
        import soundfile as sf
        v = VOICES['speakers'][speaker]
        try:
            import torch
            torch.manual_seed(v.get('seed', 1))
        except Exception:
            pass
        audio = self.model.generate(text='(%s)%s' % (v['description'], REF_TEXT), cfg_value=VOICES['cfg'],
                                    inference_timesteps=VOICES['steps'], max_len=4096, normalize=True, denoise=False)
        sf.write(path, audio, self.rate)
        return path

    def synth(self, speaker, text):
        ref = self.ref_for(speaker)
        try:
            return self.model.generate(text=text, prompt_wav_path=ref, prompt_text=REF_TEXT, reference_wav_path=ref,
                                       cfg_value=VOICES['cfg'], inference_timesteps=VOICES['steps'], max_len=4096,
                                       normalize=True, denoise=False)
        except TypeError:
            # Eski VoxCPM: reference_wav_path yok
            return self.model.generate(text=text, prompt_wav_path=ref, prompt_text=REF_TEXT, cfg_value=VOICES['cfg'],
                                       inference_timesteps=VOICES['steps'], max_len=4096, normalize=True, denoise=False)


def batch(args):
    import soundfile as sf
    lines = json.load(open(os.path.join(HERE, 'lines.json'), encoding='utf-8'))
    sp = Speaker()
    total = sum(len(v) for v in lines['speakers'].values())
    done = 0
    for speaker, texts in lines['speakers'].items():
        out_dir = os.path.join(WEB, 'assets', 'voice', speaker)
        os.makedirs(out_dir, exist_ok=True)
        for text in texts:
            done += 1
            path = os.path.join(out_dir, voice_hash(text) + '.ogg')
            if os.path.exists(path):
                continue
            audio = sp.synth(speaker, text)
            # OGG Vorbis: küçük dosya, bütün tarayıcılar çözer (Safari 17+)
            sf.write(path, audio, sp.rate, format='OGG', subtype='VORBIS')
            log('[%d/%d] %s: %s' % (done, total, speaker, text[:60]))
            if args.limit and done >= args.limit:
                return


def serve(args):
    import soundfile as sf
    sp = Speaker()
    try:
        import torch
        device = 'cuda' if torch.cuda.is_available() else 'cpu'
    except Exception:
        device = '?'
    print(json.dumps({'ready': True, 'device': device}), flush=True)
    cache = os.path.abspath(args.cache)
    for raw in sys.stdin:
        try:
            m = json.loads(raw)
            path = os.path.abspath(m['file'])
            # Yalnız önbellek klasörüne yazılır (sunucu dışından yol gelmesin)
            if not path.startswith(cache + os.sep) or m['speaker'] not in VOICES['speakers']:
                raise ValueError('yol')
            os.makedirs(os.path.dirname(path), exist_ok=True)
            audio = sp.synth(m['speaker'], str(m['text'])[:300])
            tmp = path + '.part'
            sf.write(tmp, audio, sp.rate, format='WAV')
            os.replace(tmp, path)
            print(json.dumps({'id': m.get('id'), 'ok': True}), flush=True)
        except Exception as e:  # satır hatası süreci düşürmez
            log('hata:', e)
            print(json.dumps({'id': (m.get('id') if isinstance(m, dict) else None), 'ok': False}), flush=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['batch', 'serve', 'hash'])
    ap.add_argument('--cache', default=os.path.join(WEB, 'server', 'data', 'tts-cache'))
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('text', nargs='?')
    a = ap.parse_args()
    if a.mode == 'hash':
        print(voice_hash(a.text))
    elif a.mode == 'batch':
        batch(a)
    else:
        serve(a)
