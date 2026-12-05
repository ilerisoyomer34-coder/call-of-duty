#!/bin/bash
# Demir Şafak · Trendyol-TTS ile Türkçe telsiz seslerini üretir (macOS/Linux; NVIDIA GPU'lu Linux önerilir,
# Mac'te işlemciyle çok yavaş). Ayrıntı: Docs/TTS_TR.md
cd "$(dirname "$0")/web" || exit 1
command -v node >/dev/null || { echo "Node.js bulunamadı: https://nodejs.org"; exit 1; }
PY=$(command -v python3.11 || command -v python3)
[ -n "$PY" ] || { echo "Python 3.11 bulunamadı: https://www.python.org/downloads/"; exit 1; }
[ -x tools/tts/.venv/bin/python ] || "$PY" -m venv tools/tts/.venv || exit 1
VPY="$PWD/tools/tts/.venv/bin/python"
if ! "$VPY" -c "import voxcpm, soundfile, torch" 2>/dev/null; then
  echo "Trendyol-TTS paketleri kuruluyor (PyTorch, VoxCPM)..."
  "$VPY" -m pip install --upgrade pip && "$VPY" -m pip install torch torchaudio voxcpm soundfile || exit 1
fi
"$VPY" -c "import torch,sys; sys.exit(0 if torch.cuda.is_available() else 3)" || echo "UYARI: CUDA yok; üretim çok yavaş olur."
node tools/tts-lines.mjs || exit 1
"$VPY" tools/tts/trendyol_tts.py batch || exit 1
node tools/tts-manifest.mjs
node tools/tts-hostenv.mjs "$VPY"
echo "Bitti. Sonra: cd web && npm run build; git add web/assets/voice web/src/data/voiceClips.json web/dist; git commit; git push"
