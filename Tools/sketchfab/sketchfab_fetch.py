#!/usr/bin/env python3
"""Sketchfab'tan görev görev asset arar ve indirir.

Her görevin ihtiyaç duyduğu asset'ler assets_manifest.json içinde tanımlıdır
(generate_campaign.py üretir). Betik:
  1. Her asset anahtarı için Sketchfab Data API v3 üzerinde arama yapar
     (sadece indirilebilir + ticari kullanıma izin veren lisanslar: CC0, CC-BY),
  2. En iyi adayı seçer (beğeni sayısı, poligon sınırı),
  3. glTF/GLB arşivini indirir ve Assets/Sketchfab/<Kategori>/<ANAHTAR>/ altına açar,
  4. Lisans/atıf bilgisini Assets/Sketchfab/CREDITS.md ve selection.json'a yazar.

Gerekli: Sketchfab hesabı ve API token'ı (https://sketchfab.com/settings/password -> API Token).
Token'ı ortam değişkeni olarak verin, koda yazmayın:

  export SKETCHFAB_TOKEN=xxxxxxxx
  python3 Tools/sketchfab/sketchfab_fetch.py --list                 # sadece adayları göster
  python3 Tools/sketchfab/sketchfab_fetch.py --mission 5            # 5. görevin asset'leri
  python3 Tools/sketchfab/sketchfab_fetch.py --mission 1-60         # tüm görevler (tekrarsız)
  python3 Tools/sketchfab/sketchfab_fetch.py --asset ANA_MUHAREBE_TANKI --pick 2

Seçimi elle değiştirmek için Assets/Sketchfab/selection.json içindeki uid'i düzenleyip
--use-selection ile tekrar çalıştırın.

NOT: CC-BY lisanslı modeller oyunda/creditlerde yazara atıf ister; CREDITS.md'yi
oyunun "Emeği Geçenler" ekranına ekleyin. NC (ticari olmayan) lisanslar bilerek dışarıda bırakılır.
"""
import argparse
import json
import os
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

API = "https://api.sketchfab.com/v3"
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT_DIR = os.path.join(ROOT, "Assets", "Sketchfab")
SELECTION_FILE = os.path.join(OUT_DIR, "selection.json")
CREDITS_FILE = os.path.join(OUT_DIR, "CREDITS.md")
USER_AGENT = "KomutaAssetFetcher/1.0"


def http_json(url, token=None, retries=4):
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Token {token}"
    delay = 2.0
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500:  # hız sınırı / sunucu hatası -> bekle, tekrar dene
                time.sleep(delay)
                delay *= 2
                continue
            body = e.read().decode("utf-8", "replace")[:300]
            raise RuntimeError(f"HTTP {e.code} {url}: {body}") from None
        except urllib.error.URLError as e:
            if attempt == retries - 1:
                raise RuntimeError(f"Bağlantı hatası {url}: {e.reason}") from None
            time.sleep(delay)
            delay *= 2
    raise RuntimeError(f"Çok fazla deneme: {url}")


def download(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    tmp = dest + ".part"
    with urllib.request.urlopen(req, timeout=600) as r, open(tmp, "wb") as f:
        shutil.copyfileobj(r, f, length=1 << 20)
    os.replace(tmp, dest)


def search(asset, licenses, count=12):
    results = []
    for lic in licenses:
        params = {
            "type": "models",
            "q": asset["query"],
            "downloadable": "true",
            "license": lic,
            "max_face_count": str(asset["maxFaceCount"]),
            "sort_by": "-likeCount",
            "count": str(count),
        }
        data = http_json(f"{API}/search?{urllib.parse.urlencode(params)}")
        for m in data.get("results", []):
            lic_info = m.get("license") or {}
            results.append({
                "uid": m["uid"],
                "name": m.get("name", ""),
                "author": (m.get("user") or {}).get("username", ""),
                "authorUrl": (m.get("user") or {}).get("profileUrl", ""),
                "url": m.get("viewerUrl", f"https://sketchfab.com/3d-models/{m['uid']}"),
                "license": lic_info.get("label", lic) if isinstance(lic_info, dict) else lic,
                "licenseSlug": lic,
                "faces": m.get("faceCount", 0),
                "likes": m.get("likeCount", 0),
                "animated": bool(m.get("isAnimated")),
            })
    results.sort(key=lambda r: r["likes"], reverse=True)
    return results


def fetch_model(uid, token, dest_dir):
    info = http_json(f"{API}/models/{uid}/download", token=token)
    fmt = "glb" if "glb" in info else "gltf"
    if fmt not in info:
        raise RuntimeError(f"{uid} için glTF/GLB indirme bağlantısı yok (formatlar: {list(info)})")
    os.makedirs(dest_dir, exist_ok=True)
    url = info[fmt]["url"]
    if fmt == "glb":
        download(url, os.path.join(dest_dir, "model.glb"))
    else:
        archive = os.path.join(dest_dir, "model.zip")
        download(url, archive)
        with zipfile.ZipFile(archive) as z:
            root = os.path.realpath(dest_dir)
            for member in z.namelist():  # zip-slip koruması
                target = os.path.realpath(os.path.join(dest_dir, member))
                if not target.startswith(root + os.sep) and target != root:
                    raise RuntimeError(f"Güvensiz arşiv yolu: {member}")
            z.extractall(dest_dir)
        os.remove(archive)
    return fmt


def parse_range(text, maximum):
    out = set()
    for part in text.split(","):
        if "-" in part:
            a, b = part.split("-", 1)
            out.update(range(int(a), int(b) + 1))
        else:
            out.add(int(part))
    return sorted(i for i in out if 1 <= i <= maximum)


def load_json(path, default):
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    return default


def write_credits(selection):
    lines = ["# Sketchfab Asset Atıfları", "",
             "Bu dosya sketchfab_fetch.py tarafından üretilir. CC-BY modeller için oyunda atıf zorunludur.", "",
             "| Anahtar | Model | Yazar | Lisans |", "|---|---|---|---|"]
    for key in sorted(selection):
        s = selection[key]
        lines.append(f"| {key} | [{s['name']}]({s['url']}) | {s['author']} | {s['license']} |")
    with open(CREDITS_FILE, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def main():
    ap = argparse.ArgumentParser(description="KOMUTA Sketchfab asset indirici")
    ap.add_argument("--mission", help="Görev numarası veya aralığı: 5, 1-10, 5,10,15")
    ap.add_argument("--asset", help="Tek bir asset anahtarı, ör. ANA_MUHAREBE_TANKI")
    ap.add_argument("--list", action="store_true", help="Sadece adayları listele, indirme yapma")
    ap.add_argument("--pick", type=int, default=1, help="--asset ile kaçıncı adayın seçileceği (1 = en çok beğenilen)")
    ap.add_argument("--use-selection", action="store_true", help="selection.json'daki uid'leri kullan, arama yapma")
    ap.add_argument("--force", action="store_true", help="Zaten indirilmiş olsa bile tekrar indir")
    args = ap.parse_args()

    manifest = load_json(os.path.join(HERE, "assets_manifest.json"), None)
    if manifest is None:
        sys.exit("assets_manifest.json yok. Önce: python3 Tools/data/generate_campaign.py")

    if args.asset:
        keys = [args.asset]
    elif args.mission:
        idx = set(parse_range(args.mission, len(manifest["missions"])))
        keys = []
        for m in manifest["missions"]:
            if m["index"] in idx:
                keys += [k for k in m["assets"] if k not in keys]
    else:
        ap.error("--mission veya --asset verin")

    unknown = [k for k in keys if k not in manifest["assets"]]
    if unknown:
        sys.exit(f"Bilinmeyen asset anahtarı: {unknown}")

    token = os.environ.get("SKETCHFAB_TOKEN", "").strip()
    if not args.list and not token:
        sys.exit("SKETCHFAB_TOKEN ortam değişkeni gerekli (indirme için). Sadece listelemek için --list kullanın.")

    os.makedirs(OUT_DIR, exist_ok=True)
    selection = load_json(SELECTION_FILE, {})
    licenses = manifest.get("licenses", ["cc0", "by"])
    print(f"{len(keys)} asset işlenecek.")

    for n, key in enumerate(keys, 1):
        asset = manifest["assets"][key]
        dest = os.path.join(OUT_DIR, asset["category"], key)
        print(f"[{n}/{len(keys)}] {key}  ({asset['query']})")

        if args.use_selection and key in selection:
            chosen = selection[key]
        else:
            try:
                candidates = search(asset, licenses)
            except RuntimeError as e:
                print(f"   ! arama başarısız: {e}")
                continue
            if not candidates:
                print("   ! uygun lisanslı indirilebilir model bulunamadı, sorguyu manifest'te değiştirin")
                continue
            if args.list:
                for i, c in enumerate(candidates[:8], 1):
                    print(f"   {i}. {c['name']} — {c['author']} — {c['license']} — {c['faces']} poligon — {c['likes']} beğeni")
                    print(f"      {c['url']}")
                continue
            chosen = candidates[min(max(args.pick, 1), len(candidates)) - 1]

        if args.list:
            continue
        if os.path.isdir(dest) and os.listdir(dest) and not args.force and selection.get(key, {}).get("uid") == chosen["uid"]:
            print("   = zaten indirilmiş")
            continue
        if os.path.isdir(dest):
            shutil.rmtree(dest)
        try:
            fmt = fetch_model(chosen["uid"], token, dest)
        except RuntimeError as e:
            print(f"   ! indirme başarısız: {e}")
            continue
        chosen = dict(chosen, key=key, category=asset["category"], format=fmt)
        selection[key] = chosen
        with open(os.path.join(dest, "LICENSE.json"), "w", encoding="utf-8") as f:
            json.dump(chosen, f, ensure_ascii=False, indent=2)
        with open(SELECTION_FILE, "w", encoding="utf-8") as f:
            json.dump(selection, f, ensure_ascii=False, indent=2)
        print(f"   + {chosen['name']} ({chosen['license']}, {chosen['author']}) -> {os.path.relpath(dest, ROOT)}")
        time.sleep(1.0)  # API'ye nazik davran

    if selection:
        write_credits(selection)
        print(f"Atıflar: {os.path.relpath(CREDITS_FILE, ROOT)}")
    print("Sonraki adım: Unreal Editor > Tools > Execute Python Script > Tools/unreal/import_sketchfab.py")


if __name__ == "__main__":
    main()
