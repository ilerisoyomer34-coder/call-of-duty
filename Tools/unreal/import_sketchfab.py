"""Unreal Editor içinde çalıştırılır: Assets/Sketchfab altındaki glTF/GLB dosyalarını içe aktarır.

Editor > Tools > Execute Python Script... > bu dosya
(PythonScriptPlugin ve EditorScriptingUtilities eklentileri .uproject içinde açıktır.)

Her model /Game/Komuta/Sketchfab/<Kategori>/<ANAHTAR>/ altına aktarılır.
Statik meshlerde Nanite otomatik açılır (araçlar, binalar, silahlar). Karakterler
iskelet mesh olarak gelir; UE5 Manny/Quinn iskeletine IK Retargeter ile bağlanmalıdır.
"""
import json
import os

import unreal

PROJECT_DIR = unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir())
SOURCE_DIR = os.path.join(PROJECT_DIR, "Assets", "Sketchfab")
DEST_ROOT = "/Game/Komuta/Sketchfab"
NANITE_CATEGORIES = {"Vehicles", "Environment", "Props", "Weapons", "Equipment"}


def find_model_file(folder):
    for name in ("model.glb", "scene.gltf"):
        p = os.path.join(folder, name)
        if os.path.exists(p):
            return p
    for dirpath, _, files in os.walk(folder):
        for f in files:
            if f.lower().endswith((".glb", ".gltf", ".fbx")):
                return os.path.join(dirpath, f)
    return None


def import_file(path, dest):
    task = unreal.AssetImportTask()
    task.filename = path
    task.destination_path = dest
    task.automated = True
    task.replace_existing = True
    task.save = True
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    return list(task.imported_object_paths or [])


def enable_nanite(asset_paths):
    for p in asset_paths:
        asset = unreal.load_asset(p)
        if isinstance(asset, unreal.StaticMesh):
            settings = asset.get_editor_property("nanite_settings")
            if not settings.enabled:
                settings.enabled = True
                asset.set_editor_property("nanite_settings", settings)
                unreal.EditorAssetLibrary.save_loaded_asset(asset)


def main():
    if not os.path.isdir(SOURCE_DIR):
        unreal.log_error(f"{SOURCE_DIR} yok. Önce Tools/sketchfab/sketchfab_fetch.py çalıştırın.")
        return
    jobs = []
    for category in sorted(os.listdir(SOURCE_DIR)):
        cat_dir = os.path.join(SOURCE_DIR, category)
        if not os.path.isdir(cat_dir):
            continue
        for key in sorted(os.listdir(cat_dir)):
            model = find_model_file(os.path.join(cat_dir, key))
            if model:
                jobs.append((category, key, model))

    with unreal.ScopedSlowTask(len(jobs), "Sketchfab asset'leri içe aktarılıyor") as task:
        task.make_dialog(True)
        for category, key, model in jobs:
            if task.should_cancel():
                break
            task.enter_progress_frame(1, f"{category}/{key}")
            dest = f"{DEST_ROOT}/{category}/{key}"
            imported = import_file(model, dest)
            if category in NANITE_CATEGORIES:
                enable_nanite(imported)
            unreal.log(f"[Komuta] {key}: {len(imported)} asset -> {dest}")

    unreal.log(f"[Komuta] Tamamlandı: {len(jobs)} model.")


main()
