@echo off
rem Demir Safak - Trendyol-TTS ile Turkce telsiz seslerini uretir (Windows; NVIDIA ekran karti gerekir).
rem Ayrinti: Docs\TTS_TR.md. Cift tikla. Ilk calismada Python paketleri ve model (~5 GB) iner.
chcp 65001 >nul
title Demir Safak - Trendyol-TTS sesleri
cd /d "%~dp0web"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kur.
  pause & exit /b 1
)
set PY=
where py >nul 2>nul && set PY=py -3.11
if not defined PY where python >nul 2>nul && set PY=python
if not defined PY (
  echo Python 3.11 bulunamadi. https://www.python.org/downloads/ adresinden kur ^(Add to PATH isaretli^).
  pause & exit /b 1
)
if not exist "tools\tts\.venv\Scripts\python.exe" (
  echo Python sanal ortami kuruluyor, bir kez yapilir...
  %PY% -m venv tools\tts\.venv || (echo Sanal ortam kurulamadi. & pause & exit /b 1)
)
set VPY=%cd%\tools\tts\.venv\Scripts\python.exe
"%VPY%" -c "import voxcpm, soundfile, torch" >nul 2>nul
if errorlevel 1 (
  echo Trendyol-TTS paketleri kuruluyor ^(PyTorch CUDA, VoxCPM^). Bu biraz surer...
  "%VPY%" -m pip install --upgrade pip
  "%VPY%" -m pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124 || (echo PyTorch kurulamadi. & pause & exit /b 1)
  "%VPY%" -m pip install voxcpm soundfile || (echo VoxCPM kurulamadi. & pause & exit /b 1)
)
"%VPY%" -c "import torch,sys; sys.exit(0 if torch.cuda.is_available() else 3)"
if errorlevel 3 (
  echo UYARI: NVIDIA ekran karti ^(CUDA^) bulunamadi. Islemciyle uretim cok yavas olur ^(satir basina dakikalar^).
  choice /m "Yine de devam edeyim mi"
  if errorlevel 2 exit /b 1
)
call node tools\tts-lines.mjs || (pause & exit /b 1)
echo Sesler uretiliyor. Yarida kesebilirsin; yeniden acinca kaldigi yerden surer.
"%VPY%" tools\tts\trendyol_tts.py batch || (echo Uretim durdu. & pause & exit /b 1)
call node tools\tts-manifest.mjs
call node tools\tts-hostenv.mjs "%VPY%"
echo.
echo Bitti. Seslerin oyunda calmasi icin:
echo   1^) cd web ^&^& npm run build
echo   2^) git add web/assets/voice web/src/data/voiceClips.json web/dist ^&^& git commit -m "Telsiz sesleri" ^&^& git push
echo Ev sunucusu ^(Sunucuyu-Baslat^) artik dinamik satirlari da bu sesle okur.
pause
