# Modern Tactical Soldier (ItsKrish7, CC BY 4.0; Tripo ile üretilmiş, iskeletsiz tek kabuk) → oyunun asker iskeleti.
# 1) Model tek ağa birleşir, yüzü +Y'ye (glTF'de -Z) döner, 1,82 m'ye ölçeklenir, 32 bin yüze sadeleşir.
# 2) Düşman askerinin (soldier.glb) iskeleti alınır, kemik başları ön/yan ızgara görüntülerinden ölçülen eklem
#    yerlerine taşınır (A pozu), Blender'ın otomatik ağırlıklarıyla (kemik ısısı) deriye bağlanır.
# Çıktı bağlanma pozu A pozudur; web/tools/prepare-operators.mjs (op_tac) oyunun T pozuna büker.
# Kullanım (depo kökünden; Python 3.11 + pip install bpy==5.0.1):
#   python Tools/blender/rig_tacsoldier.py
import bpy, sys, math, mathutils, os
from mathutils import Vector as V
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(REPO, 'SourceAssets/Sketchfab/tacsoldier_itskrish/original/modern_tactical_soldier.glb')
OUT = os.path.join(REPO, 'SourceAssets/Sketchfab/tacsoldier_itskrish/original/rigged.glb')
SKELETON = os.path.join(REPO, 'web/assets/characters/soldier.glb')
FACE_TURN = 90  # kaynak -X'e bakıyor: +Y'ye
TRIS = 32000
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
for o in list(bpy.context.scene.objects):
    if o.type == 'EMPTY': bpy.data.objects.remove(o)
# Yüzü +Y'ye (Blender; glTF'de -Z, oyunun ileri yönü)
ob.data.transform(mathutils.Matrix.Rotation(math.radians(FACE_TURN), 4, 'Z'))
ob.select_set(True); bpy.context.view_layer.objects.active = ob
vs = [v.co for v in ob.data.vertices]
mn = mathutils.Vector([min(v[i] for v in vs) for i in range(3)]); mx = mathutils.Vector([max(v[i] for v in vs) for i in range(3)])
s = 1.82 / (mx.z - mn.z)
ob.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)
vs = [v.co for v in ob.data.vertices]
mn = mathutils.Vector([min(v[i] for v in vs) for i in range(3)]); mx = mathutils.Vector([max(v[i] for v in vs) for i in range(3)])
ob.location = (-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z); bpy.ops.object.transform_apply(location=True)
# Kaynaştır + sadeleştir
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0005); bpy.ops.object.mode_set(mode='OBJECT')
d = ob.modifiers.new('dec', 'DECIMATE'); d.ratio = TRIS / len(ob.data.polygons)
bpy.ops.object.modifier_apply(modifier='dec')
print('TRIS', len(ob.data.polygons), 'dims', [round(x, 3) for x in ob.dimensions])
ob.name = 'tac'

tac = ob
bpy.ops.import_scene.gltf(filepath=SKELETON)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH' and o is not tac: bpy.data.objects.remove(o)
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
if arm.animation_data: arm.animation_data_clear()
for pb in arm.pose.bones:
    pb.location = (0, 0, 0); pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0); pb.scale = (1, 1, 1)

J = {
  'Hips': (0, 0.12, 0.95), 'Spine': (0, 0.11, 1.05), 'Spine1': (0, 0.10, 1.17), 'Spine2': (0, 0.10, 1.30),
  'Neck': (0, 0.13, 1.48), 'Head': (0, 0.16, 1.56),
}
def side(s, sx):
    sh = V((sx * 0.07, 0.12, 1.42)); a = V((sx * 0.22, 0.12, 1.37)); el = V((sx * 0.37, 0.11, 1.10)); wr = V((sx * 0.43, 0.14, 0.91))
    J[f'{s}Shoulder'] = sh; J[f'{s}Arm'] = a; J[f'{s}ForeArm'] = el; J[f'{s}Hand'] = wr
    d = (wr - el).normalized()
    inward = V((-sx, 0, 0))
    m1 = wr + d * 0.09
    for f, off in [('Index', V((0, 0.028, 0))), ('Middle', V((0, 0.008, 0))), ('Ring', V((0, -0.012, 0))), ('Pinky', V((0, -0.03, -0.005)))]:
        for i in range(1, 4): J[f'{s}Hand{f}{i}'] = m1 + off + d * (0.032 * (i - 1))
    t1 = wr + d * 0.025 + inward * 0.02 + V((0, 0.03, 0))
    for i in range(1, 4): J[f'{s}HandThumb{i}'] = t1 + (d * 0.6 + V((0, 0.5, 0))).normalized() * (0.03 * (i - 1))
    J[f'{s}UpLeg'] = V((sx * 0.10, 0.12, 0.93)); J[f'{s}Leg'] = V((sx * 0.245, 0.17, 0.51))
    J[f'{s}Foot'] = V((sx * 0.325, 0.10, 0.13)); J[f'{s}ToeBase'] = V((sx * 0.335, 0.24, 0.03))
side('Left', -1); side('Right', 1)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
inv = arm.matrix_world.inverted()
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for b in eb: b.use_connect = False
for name, p in J.items():
    if name in eb: eb[name].head = inv @ V(p)
# Kuyruk: birincil çocuğun başı; uç kemikte ebeveyn yönünde kısa uzantı
for b in eb:
    kids = [c for c in b.children if c.name in J]
    pref = {'Hips': 'Spine', 'Spine2': 'Neck', 'LeftHand': 'LeftHandMiddle1', 'RightHand': 'RightHandMiddle1'}
    k = next((c for c in kids if c.name == pref.get(b.name)), kids[0] if kids else None)
    if k is not None and (k.head - b.head).length > 1e-4:
        b.tail = k.head
    else:
        par = b.parent
        d = (b.head - par.head).normalized() if par else V((0, 0, 1))
        b.tail = b.head + d * (0.08 if b.name == 'Head' else 0.02) / arm.matrix_world.to_scale()[0]
missing = [b.name for b in eb if b.name not in J]
bpy.ops.object.mode_set(mode='OBJECT')
print('UNPLACED', missing)
# Otomatik ağırlık (kemik ısısı). İçe aktarılan iskelet Idle klibinin pozunda kalmıştı (kalça 45° dönük): yukarıda sıfırlandı
bpy.ops.object.select_all(action='DESELECT')
tac.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
groups = {g.index: g.name for g in tac.vertex_groups}
unw = sum(1 for v in tac.data.vertices if not any(g.weight > 0.01 for g in v.groups))
print('GROUPS', len(groups), 'UNWEIGHTED', unw, 'of', len(tac.data.vertices))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False, export_animations=False, export_skins=True, export_yup=True)
