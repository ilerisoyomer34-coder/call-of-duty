"""prepare-weapon-glb.mjs için isteğe bağlı, tarayıcısız Pillow doku dönüşümü."""
import base64
import io
import json
from pathlib import Path
import sys
from PIL import Image, ImageDraw

request = json.load(sys.stdin)
root = Path(request['root'])
for job in request['jobs']:
    image = Image.open(io.BytesIO(base64.b64decode(job['image']))).convert('RGB')
    draw = ImageDraw.Draw(image)
    for x, y, w, h, sx, sy in job['paint']:
        color = image.getpixel((sx, sy))
        draw.rectangle((x, y, x + w - 1, y + h - 1), fill=color)
    plain = job.get('plain')
    if plain:
        # Tarayıcı yolundaki "plain" ile aynı: doygun (kaplama deseni) pikseller düz boyaya
        pr, pg, pb = (int(plain['color'][i:i + 2], 16) for i in (1, 3, 5))
        px = image.load()
        for yy in range(image.height):
            for xx in range(image.width):
                r, g, b = px[xx, yy]
                mx, mn = max(r, g, b), min(r, g, b)
                if mx < 8 or (mx - mn) / mx < plain['minSat']:
                    continue
                k = 1 + ((r + g + b) / 765 - 0.5) * plain['keep']
                px[xx, yy] = (min(255, round(pr * k)), min(255, round(pg * k)), min(255, round(pb * k)))
    orm = job.get('orm')
    if orm:
        # Tarayıcı yolundaki "orm" ile aynı: pürüz kanalı (G) roughMin'den başlar
        r, g, b = image.convert('RGB').split()
        lo = orm['roughMin'] * 255
        g = g.point(lambda v: round(lo + v * (1 - orm['roughMin'])))
        image = Image.merge('RGB', (r, g, b))
    scale = min(1, job['max'] / max(image.size))
    if scale < 1:
        image = image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.LANCZOS)
    image.save(root / job['file'], quality=round(job['quality'] * 100), subsampling=0, optimize=True)
