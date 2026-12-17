# Asker animasyonları (Blender): oyunun asker iskeletinde (web/assets/characters/soldier.glb, Mixamo adlı 49 kemik)
# bütün askerlerin paylaştığı klipler. Her poz armatür uzayında kurulur (kalça kökten, omurga/baş dünya eksenlerinde
# dönüş, bacaklar iki kemikli IK + diz kutbu, ayak eğimi ve parmak bükülmesi, kollar IK), her karenin kemik
# dönüşleri Blender eylemine anahtarlanır, glTF olarak dışa aktarılır: web/assets/characters/soldier_anims.glb.
# Oyunun kullandığı adım uzunlukları (config.js → SOLDIER_ANIM.walkStride/runStride/strafeStride/crouchStride) ile
# yürüyüş döngüleri aynı yolu alır: ayak yerde kaymaz.
#
# Klipler: Idle, Walk, Run, StrafeLeft, StrafeRight, CrouchIdle, CrouchWalk, Throw, HitFront, DeathBack,
# DeathForward, Rappel.
#
# Kullanım (depo kökünden; Python 3.11 + pip install bpy==5.0.1):
#   python Tools/blender/make_soldier_anims.py [--preview klasör]
import bpy, sys, math, os
from mathutils import Vector as V, Quaternion as Q, Matrix as M

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SKELETON = os.path.join(REPO, 'web/assets/characters/soldier.glb')
OUT = os.path.join(REPO, 'web/assets/characters/soldier_anims.glb')
FPS = 30
# Oyunun adım uzunlukları (m / döngü): config.js ile aynı tutulmalı
WALK_STRIDE, RUN_STRIDE, STRAFE_STRIDE, CROUCH_STRIDE = 1.7, 2.94, 0.6, 1.1

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = args[args.index('--preview') + 1] if '--preview' in args else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SKELETON)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
arm.animation_data_clear()
arm.animation_data_create()
for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
    pb.matrix_basis = M.Identity(4)
bpy.context.scene.render.fps = FPS

S = arm.matrix_world.to_scale()[0]  # armatür uzayı santimetre: metre → birim
U = 1 / S
BONES = arm.data.bones
REST = {b.name: b.matrix_local.copy() for b in BONES}
RESTI = {k: m.inverted() for k, m in REST.items()}
ORDER = []
def walk(b):
    ORDER.append(b.name)
    for c in b.children:
        walk(c)
for b in BONES:
    if b.parent is None:
        walk(b)
HEAD = {k: m.to_translation() for k, m in REST.items()}

# Karakter çerçevesi (armatür uzayında): içe aktarılan armatür nesnesi glTF'in Y-yukarı dönüşünü taşır (armatür
# uzayında yukarı −Y): yukarı dünya +Z'nin armatür uzayındaki karşılığı, ileri ayak ucu yönü, sağ = ileri × yukarı
UP = (arm.matrix_world.to_3x3().normalized().inverted() @ V((0, 0, 1))).normalized()
FWD = (HEAD['LeftToeBase'] - HEAD['LeftFoot'])
FWD = (FWD - UP * FWD.dot(UP)).normalized()
RIGHT = FWD.cross(UP).normalized()
if (HEAD['LeftArm'] - HEAD['RightArm']).dot(RIGHT) > 0:  # sol kol sağda çıktıysa yönü çevir
    RIGHT = -RIGHT
    FWD = UP.cross(RIGHT).normalized()
def cs(x, y, z):
    # karakter uzayı (sağ, ileri, yukarı; metre) → armatür uzayı (birim)
    return (RIGHT * x + FWD * y + UP * z) * U
CHILD = {'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck', 'Neck': 'Head'}
for s in ('Left', 'Right'):
    CHILD.update({f'{s}Shoulder': f'{s}Arm', f'{s}Arm': f'{s}ForeArm', f'{s}ForeArm': f'{s}Hand', f'{s}Hand': f'{s}HandMiddle1',
                  f'{s}UpLeg': f'{s}Leg', f'{s}Leg': f'{s}Foot', f'{s}Foot': f'{s}ToeBase'})
LEN = {k: (HEAD[c] - HEAD[k]).length for k, c in CHILD.items() if c in HEAD}
HIP_H = HEAD['Hips'].dot(UP) * S  # dinlenmede kalça yüksekliği (m)
ANKLE_H = HEAD['LeftFoot'].dot(UP) * S
TOE_FWD = (HEAD['LeftToeBase'] - HEAD['LeftFoot']).dot(FWD) * S

def axis_angle(axis, deg):
    return Q(axis, math.radians(deg))
def about(p, q):
    return M.Translation(p) @ q.to_matrix().to_4x4() @ M.Translation(-p)
def swing(W, name, target_dir):
    # kemiği (baş → birincil çocuk) hedef yöne en kısa dönüşle çevir
    cur = (W.to_3x3() @ (REST[name].to_3x3().inverted() @ (HEAD[CHILD[name]] - HEAD[name]))).normalized()
    return about(W.to_translation(), cur.rotation_difference(target_dir.normalized())) @ W
def knee_point(hip, ankle, l1, l2, pole):
    d_vec = ankle - hip
    d = min(d_vec.length, (l1 + l2) * 0.999)
    dn = d_vec.normalized()
    a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    h = math.sqrt(max(0.0, l1 * l1 - a * a))
    perp = (pole - dn * pole.dot(dn)).normalized()
    return hip + dn * a + perp * h, hip + dn * d

def solve(P):
    """P: poz sözlüğü (karakter uzayı, metre/derece):
       hips: (x, y, z yükseklik), hipRot: [(eksen, derece)...] dünya eksenlerinde
       rot: {kemik: [(eksen, derece)...]} omurga/baş/omuz/el (dünya eksenleri, kemik başı çevresinde)
       feet: {Left/Right: (ayak bileği konumu (x,y,z), eğim derece (+ uç yukarı), parmak bükme, yan dönüş)}
       hands: {Left/Right: (bilek konumu, dirsek kutbu yönü)}  — yoksa kollar FK (rot ile)
       ikLegs: False → bacaklar FK (rot ile; ölüm)"""
    W = {}
    hx, hy, hz = P.get('hips', (0, 0, HIP_H))
    hipM = M.Translation(cs(hx, hy, hz) - HEAD['Hips'])
    q = Q()
    for ax, deg in P.get('hipRot', []):
        q = axis_angle(ax, deg) @ q
    feet = P.get('feet', {})
    hands = P.get('hands', {})
    rot = P.get('rot', {})
    knees = {}
    elbows = {}
    for name in ORDER:
        b = BONES[name]
        if b.parent:
            Wp = W[b.parent.name]
            Wb = Wp @ RESTI[b.parent.name] @ REST[name]
        else:
            Wb = REST[name].copy()
        if name == 'Hips':
            Wb = hipM @ about(HEAD['Hips'], q) @ Wb
        for ax, deg in rot.get(name, []):
            Wb = about(Wb.to_translation(), axis_angle(ax, deg)) @ Wb
        side = 'Left' if name.startswith('Left') else 'Right' if name.startswith('Right') else None
        if side and P.get('ikLegs', True) and side in feet:
            ft = feet[side]
            ankle = cs(*ft[0])
            if name == f'{side}UpLeg':
                pole = FWD * 1.0 + RIGHT * (0.15 if side == 'Right' else -0.15) + (cs(*ft[4]) if len(ft) > 4 else V())
                k, a = knee_point(Wb.to_translation(), ankle, LEN[f'{side}UpLeg'], LEN[f'{side}Leg'], pole)
                knees[side] = (k, a)
                Wb = swing(Wb, name, k - Wb.to_translation())
            elif name == f'{side}Leg':
                k, a = knees[side]
                Wb = swing(Wb, name, a - Wb.to_translation())
            elif name == f'{side}Foot':
                # Ayak dünyada: dinlenme yönü × eğim (sağ eksen) × yan dönüş (yukarı eksen); bilek IK'nın vardığı yerde
                fq = axis_angle(UP, ft[3] if len(ft) > 3 else 0) @ axis_angle(RIGHT, ft[1])
                rq = REST[name].to_quaternion()
                Wb = M.Translation(knees[side][1]) @ (fq @ rq).to_matrix().to_4x4()
            elif name == f'{side}ToeBase':
                Wb = about(Wb.to_translation(), axis_angle(RIGHT, ft[2])) @ Wb
        if side and side in hands:
            hd = hands[side]
            wrist = cs(*hd[0])
            if name == f'{side}Arm':
                pole = cs(*hd[1])
                e, w = knee_point(Wb.to_translation(), wrist, LEN[f'{side}Arm'], LEN[f'{side}ForeArm'], pole)
                elbows[side] = (e, w)
                Wb = swing(Wb, name, e - Wb.to_translation())
            elif name == f'{side}ForeArm':
                e, w = elbows[side]
                Wb = swing(Wb, name, w - Wb.to_translation())
            elif name == f'{side}Hand' and len(hd) > 2:
                Wb = swing(Wb, name, cs(*hd[2]))
        W[name] = Wb
    return W

def key(W, frame):
    for name in ORDER:
        b = BONES[name]
        pb = arm.pose.bones[name]
        if b.parent:
            base = W[b.parent.name] @ RESTI[b.parent.name] @ REST[name]
        else:
            base = REST[name]
        pb.matrix_basis = base.inverted() @ W[name]
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        if name == 'Hips':
            pb.keyframe_insert('location', frame=frame)

def make_clip(name, frames, pose_fn, loop=True):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for f in range(frames + 1):
        t = f / frames
        key(solve(pose_fn(t)), f)
    # Döngüde son kare ilkine eşit (pose_fn periyodik); dönüşler kısa yoldan aradeğerlensin
    for fc in act.fcurves if hasattr(act, 'fcurves') else []:
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, act)
    arm.animation_data.action = None
    return act

# --- Yardımcı eğriler ---
def ease(u):  # en az sarsıntılı geçiş 0 → 1
    u = max(0.0, min(1.0, u))
    return u * u * u * (u * (u * 6 - 15) + 10)
def smooth(a, b, u):
    return a + (b - a) * ease(u)
def bell(u):
    return math.sin(math.pi * max(0.0, min(1.0, u)))
def keys(t, pts):
    # (zaman, değer) noktaları arasında yumuşak geçiş
    for (t0, v0), (t1, v1) in zip(pts, pts[1:]):
        if t <= t1:
            return smooth(v0, v1, (t - t0) / max(1e-6, t1 - t0))
    return pts[-1][1]

# --- Tüfek tutuşu (kollar): oyunda IK silaha bağlar; menüde, telsiz görüntüsünde ve düşmeden önce de doğal dursun
def rifle_hands(hz, lean=0.0, yaw=0.0):
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    def r(x, y, z):
        return (x * c - y * s, x * s + y * c, z)
    sh = hz + 0.43  # göğüs yüksekliği
    return {
        'Right': (r(0.12, 0.18 + lean * 0.3, sh - 0.12), (0.6, -0.4, -1.0)),
        'Left': (r(-0.02, 0.48 + lean * 0.4, sh - 0.02), (-1.0, -0.2, -0.9)),
    }

# --- Yürüyüş üreteci: ayaklar karakter uzayında, kalça yerinde (kök hareketi yok) ---
def gait(t, stride, duty, lift, width, hip_h, bob, sway, lean, yaw_amp, roll_amp, heel=14, toe=-28, axis='fwd', lead_side=None, bob_phase=0.0):
    pose = {'feet': {}, 'rot': {}}
    travel = duty * stride
    for side, off in (('Left', 0.0), ('Right', 0.5)):
        p = (t + off) % 1.0
        sx = -1 if side == 'Left' else 1
        if p < duty:  # basma: ayak yerde, gövdeye göre geri kayar
            s = p / duty
            along = (0.5 - s) * travel
            h = 0.0
            pitch = heel * (1 - ease(s / 0.18)) if s < 0.18 else 0.0
            if s > 0.72:  # topuk kalkar (parmak üstünde itme)
                pitch = toe * ease((s - 0.72) / 0.28)
            toe_bend = -pitch * 0.9 if pitch < 0 else 0.0
        else:  # salınım: arkadan öne kavis
            u = (p - duty) / (1 - duty)
            along = -0.5 * travel + travel * ease(u)
            h = lift * bell(u) ** 1.3
            pitch = toe * (1 - ease(u / 0.35)) if u < 0.35 else heel * ease((u - 0.55) / 0.45) if u > 0.55 else 0.0
            toe_bend = -pitch * 0.6 if pitch < 0 else 0.0
        # Topuk kalkınca bilek, parmak ucunun çevresinde yükselir
        ank_up = TOE_FWD * math.sin(math.radians(-pitch)) if pitch < 0 else 0.0
        if axis == 'fwd':
            pos = (sx * width, along, ANKLE_H + h + ank_up)
        else:  # yana adım: ilerleme ekseni sağa (axis = 'right') ya da sola
            k = 1 if axis == 'right' else -1
            pos = (sx * width + k * along, 0.03 * sx, ANKLE_H + h + ank_up)
        pose['feet'][side] = (pos, pitch, toe_bend, -4 * sx)
    ph = 2 * math.pi * t
    hz = hip_h - bob * (0.5 + 0.5 * math.cos(2 * ph * 1 + bob_phase))
    hx = sway * math.sin(ph)
    pose['hips'] = (hx, 0.0, hz)
    pose['hipRot'] = [(UP, yaw_amp * math.sin(ph)), (FWD, roll_amp * math.sin(ph)), (RIGHT, -lean * 0.35)]
    pose['rot'] = {
        'Spine': [(UP, -yaw_amp * 0.6 * math.sin(ph)), (RIGHT, -lean * 0.35)],
        'Spine1': [(UP, -yaw_amp * 0.5 * math.sin(ph)), (RIGHT, -lean * 0.3)],
        'Spine2': [(FWD, -roll_amp * 0.5 * math.sin(ph))],
        'Neck': [(RIGHT, lean * 0.4)],
        'Head': [(RIGHT, lean * 0.45), (UP, yaw_amp * 0.3 * math.sin(ph))],
    }
    pose['hands'] = rifle_hands(hz, lean / 20)
    return pose

def strafe(t, k):
    """Yana adım-kapat yürüyüşü (k = +1 sağa, -1 sola): öndeki ayak dışa adım atar (φ 0–0,3), arkadaki
    yaklaşır (φ 0,5–0,8) ama hiç çaprazlanmaz; yerdeyken ikisi birlikte gövdeye göre geri kayar."""
    S, stance, gap = STRAFE_STRIDE, 0.7, 0.16
    slide = stance * S
    approach = (0.5 / stance) * slide  # öndeki ayak, arkadaki inene dek bu kadar kayar
    f_lead = (slide + approach + gap) / 2 + 0.0  # ayakların ortalaması gövdenin altında
    f_trail = f_lead - approach - gap
    def foot(phase0, front):
        p = (t - phase0) % 1.0
        if p < 1 - stance:  # salınım
            u = p / (1 - stance)
            return front - slide + slide * ease(u), 0.07 * bell(u), 8 * bell(u)
        u = (p - (1 - stance)) / stance
        return front - slide * u, 0.0, 0.0
    lead, trail = ('Right', 'Left') if k > 0 else ('Left', 'Right')
    xl, hl, pl = foot(0.0, f_lead)
    xt, ht, pt = foot(0.5, f_trail)
    feet = {}
    for side, x, h, p in ((lead, xl, hl, pl), (trail, xt, ht, pt)):
        sx = -1 if side == 'Left' else 1
        feet[side] = ((k * x, 0.06 if side == 'Left' else -0.04, ANKLE_H + h), -p * 0.5, 0, -6 * sx)
    ph = 2 * math.pi * t
    hz = HIP_H - 0.07 - 0.012 * (0.5 + 0.5 * math.cos(2 * ph))
    return {
        'hips': (0, 0, hz),
        'hipRot': [(UP, -6), (FWD, 2.5 * k * math.sin(2 * ph)), (RIGHT, -3)],
        'feet': feet,
        'rot': {'Spine': [(UP, 4), (RIGHT, -3)], 'Spine1': [(FWD, -1.5 * k * math.sin(2 * ph))], 'Head': [(UP, -3)]},
        'hands': rifle_hands(hz, 0.1, 0),
    }

def idle_pose(t):
    ph = 2 * math.pi * t
    hz = HIP_H - 0.035 - 0.004 * math.sin(ph * 2)
    pose = {
        'hips': (0.012 * math.sin(ph), -0.01, hz),
        # Sol ayak hafif önde (tüfek duruşu) ama uyluk dik kalsın: makineli tüfekçinin aşağı bakan uzun namlusu uyluğa giriyordu
        'hipRot': [(UP, -4), (FWD, 1.2 * math.sin(ph))],
        'feet': {
            'Left': ((-0.13, 0.06, ANKLE_H), 0, 0, 6),
            'Right': ((0.14, -0.04, ANKLE_H), 0, 0, -14),
        },
        'rot': {
            'Spine': [(UP, 6), (RIGHT, -2 - 1.0 * math.sin(ph * 2))],
            'Spine1': [(UP, 3), (RIGHT, -1.2 * math.sin(ph * 2 + 0.6))],
            'Spine2': [(RIGHT, -0.8 * math.sin(ph * 2 + 1.0))],
            'Head': [(UP, 4 * math.sin(ph)), (RIGHT, 2)],
        },
        'hands': rifle_hands(hz, 0, 0),
    }
    return pose

def crouch_idle(t):
    ph = 2 * math.pi * t
    hz = HIP_H - 0.44 + 0.006 * math.sin(ph * 2)
    return {
        'hips': (0.01 * math.sin(ph), -0.12, hz),
        'hipRot': [(UP, -12), (RIGHT, -14)],
        'feet': {
            # Sol ayak önde düz basar, sağ ayak geride parmak üstünde (diz yere yakın)
            'Left': ((-0.16, 0.28, ANKLE_H), 0, 0, 8),
            'Right': ((0.16, -0.30, ANKLE_H + 0.06), -38, 34, -14),
        },
        'rot': {
            'Spine': [(RIGHT, -8), (UP, 6)],
            'Spine1': [(RIGHT, -6 - 1.0 * math.sin(ph * 2))],
            'Neck': [(RIGHT, 10)],
            'Head': [(RIGHT, 10), (UP, 5 * math.sin(ph))],
        },
        'hands': rifle_hands(hz + 0.02, 0.6, 0),
    }

def throw_pose(t):
    # Sol elle atış: kurulma (gövde sağa döner, ağırlık arka ayağa), salma (öne döner, eğilir), toparlanma
    yaw = keys(t, [(0, 0), (0.38, -28), (0.55, 34), (0.8, 18), (1, 0)])
    pitch = keys(t, [(0, 0), (0.38, 8), (0.55, -16), (0.8, -8), (1, 0)])
    shift = keys(t, [(0, 0), (0.38, -0.08), (0.55, 0.1), (0.8, 0.05), (1, 0)])
    hz = HIP_H - 0.04 - keys(t, [(0, 0), (0.38, 0.05), (0.55, 0.02), (1, 0)])
    return {
        'hips': (0, shift, hz),
        'hipRot': [(UP, yaw * 0.35)],
        'feet': {'Left': ((-0.14, 0.2, ANKLE_H), 0, 0, 8), 'Right': ((0.15, -0.12, ANKLE_H), 0, 0, -16)},
        'rot': {'Spine': [(UP, yaw * 0.3), (RIGHT, pitch * 0.4)], 'Spine1': [(UP, yaw * 0.35), (RIGHT, pitch * 0.35)], 'Spine2': [(UP, yaw * 0.2), (RIGHT, pitch * 0.25)], 'Head': [(UP, -yaw * 0.6)]},
        'hands': {
            'Right': ((0.14, 0.15, hz + 0.3), (0.6, -0.4, -1.0)),
            'Left': ((keys(t, [(0, -0.05), (0.38, -0.32), (0.55, -0.1), (0.8, 0.05), (1, -0.05)]), keys(t, [(0, 0.4), (0.38, -0.25), (0.55, 0.7), (0.8, 0.45), (1, 0.4)]), hz + keys(t, [(0, 0.4), (0.38, 0.62), (0.55, 0.7), (0.8, 0.35), (1, 0.4)])), (-1.0, -0.5, -0.4)),
        },
    }

def hit_front(t):
    k = keys(t, [(0, 0), (0.18, 1), (1, 0)])
    hz = HIP_H - 0.035 - 0.05 * k
    return {
        'hips': (0, -0.07 * k, hz),
        'hipRot': [(UP, -10), (RIGHT, 6 * k)],
        'feet': {'Left': ((-0.13, 0.12, ANKLE_H), 0, 0, 6), 'Right': ((0.14, -0.06, ANKLE_H), 0, 0, -18)},
        'rot': {'Spine': [(RIGHT, 10 * k), (UP, 6)], 'Spine1': [(RIGHT, 8 * k)], 'Spine2': [(RIGHT, 6 * k)], 'Head': [(RIGHT, 14 * k)]},
        'hands': rifle_hands(hz, 0, 0),
    }

def limp_arms(k, spread):
    # Ölümde kollar: omuzdan aşağı sarkar, düşüş yönüne savrulur
    return {
        'LeftArm': [(FWD, -70 + spread), (RIGHT, -10 * k)],
        'RightArm': [(FWD, 70 - spread), (RIGHT, -10 * k)],
        'LeftForeArm': [(RIGHT, 25 * k)],
        'RightForeArm': [(RIGHT, 25 * k)],
    }

def death_back(t):
    # Dizler çöker, kalça geriye düşer, sırtüstü yere serilir
    buckle = keys(t, [(0, 0), (0.25, 1), (1, 1)])
    fall = keys(t, [(0, 0), (0.15, 0), (0.75, 1), (0.85, 1.04), (1, 1)])
    hz = smooth(HIP_H, 0.16, fall) - 0.12 * buckle * (1 - fall)
    rot = limp_arms(fall, 40 * fall)
    rot.update({
        'Spine': [(RIGHT, -12 * fall)], 'Spine1': [(RIGHT, -10 * fall)], 'Neck': [(RIGHT, 18 * fall)], 'Head': [(RIGHT, 22 * fall), (UP, 25 * fall)],
        'LeftUpLeg': [(RIGHT, 55 * buckle * (1 - fall) + 20 * fall)], 'RightUpLeg': [(RIGHT, 40 * buckle * (1 - fall) + 8 * fall)],
        'LeftLeg': [(RIGHT, -80 * buckle * (1 - fall) - 25 * fall)], 'RightLeg': [(RIGHT, -60 * buckle * (1 - fall) - 10 * fall)],
    })
    return {'hips': (0.05 * fall, -0.75 * fall, hz), 'hipRot': [(RIGHT, 92 * fall), (FWD, 10 * fall)], 'rot': rot, 'ikLegs': False}

def death_forward(t):
    # Dizler üstüne çöker, sonra yüzüstü öne devrilir
    knee = keys(t, [(0, 0), (0.35, 1), (1, 1)])
    fall = keys(t, [(0, 0), (0.3, 0), (0.8, 1), (0.88, 1.03), (1, 1)])
    hz = smooth(HIP_H, 0.62, knee) * (1 - fall) + 0.16 * fall
    rot = limp_arms(fall, -10)
    rot.update({
        'Spine': [(RIGHT, 18 * knee)], 'Spine1': [(RIGHT, 12 * knee)], 'Head': [(RIGHT, -20 * fall), (UP, -30 * fall)],
        'LeftUpLeg': [(RIGHT, 70 * knee * (1 - fall) - 5 * fall)], 'RightUpLeg': [(RIGHT, 80 * knee * (1 - fall) - 10 * fall)],
        'LeftLeg': [(RIGHT, -110 * knee * (1 - fall) - 15 * fall)], 'RightLeg': [(RIGHT, -120 * knee * (1 - fall) - 20 * fall)],
    })
    return {'hips': (0.0, 0.55 * fall, hz), 'hipRot': [(RIGHT, -88 * fall), (FWD, -8 * fall)], 'rot': rot, 'ikLegs': False}

def rappel(t):
    # İpte iniş: gövde ipe sarılmış, hafif geriye yatık, dizler bükük, ayaklar birlikte; sol el yukarıda ipte,
    # sağ el kalçada fren. Küçük salınım (oyun gövdeyi aşağı taşır)
    ph = 2 * math.pi * t
    hz = HIP_H
    sw = math.sin(ph)
    return {
        'hips': (0, 0, hz),
        'hipRot': [(RIGHT, 12 + 2 * sw)],
        'feet': {'Left': ((-0.09, 0.34, 0.26 + 0.02 * sw), 24, 0, 4), 'Right': ((0.09, 0.30, 0.24 - 0.02 * sw), 20, 0, -4)},
        'rot': {'Spine': [(RIGHT, -6)], 'Spine1': [(RIGHT, -4)], 'Neck': [(RIGHT, 12)], 'Head': [(RIGHT, 14), (UP, 18 * math.sin(ph * 0.5))]},
        'hands': {
            'Left': ((-0.02, 0.18, hz + 0.95), (-1.0, 0.3, 0.2), (0.0, 0.0, 1.0)),
            'Right': ((0.12, 0.08, hz - 0.08), (1.0, -0.4, -0.2)),
        },
    }

CLIPS = [
    ('Idle', 60, idle_pose),
    ('Walk', 34, lambda t: gait(t, WALK_STRIDE, 0.62, 0.11, 0.11, HIP_H - 0.04, 0.03, 0.022, 5, 6, 3)),
    ('Run', 22, lambda t: gait(t, RUN_STRIDE, 0.38, 0.26, 0.085, HIP_H - 0.08, 0.05, 0.03, 13, 9, 4, heel=10, toe=-40, bob_phase=math.pi * 0.7)),
    ('StrafeRight', 30, lambda t: strafe(t, 1)),
    ('StrafeLeft', 30, lambda t: strafe(t, -1)),
    ('CrouchIdle', 60, crouch_idle),
    ('CrouchWalk', 36, lambda t: gait(t, CROUCH_STRIDE, 0.66, 0.08, 0.15, HIP_H - 0.36, 0.02, 0.02, 22, 6, 2, heel=10, toe=-30)),
    ('Throw', 36, throw_pose),
    ('HitFront', 15, hit_front),
    ('DeathBack', 42, death_back),
    ('DeathForward', 45, death_forward),
    ('Rappel', 40, rappel),
]
for name, frames, fn in CLIPS:
    make_clip(name, frames, fn)
    print('CLIP', name, frames)

# Yan adım: ayaklar çaprazlanmasın (en yakın an ölçülür)
def min_gap(fn):
    g = 9
    for i in range(60):
        P = fn(i / 60)
        g = min(g, P['feet']['Right'][0][0] - P['feet']['Left'][0][0])  # sağ ayak hep solun sağında
    return g
print('STRAFE_GAP', round(min_gap(CLIPS[3][2]), 3), round(min_gap(CLIPS[4][2]), 3))

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PREVIEW, 'anims.blend'))

# Yalnız iskelet ve klipler: ağlar dışa aktarılmaz (oyun klipleri soldier şablonunun kemik adlarıyla bağlar)
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH':
        bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_skins=False, export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True)
print('OUT', OUT, os.path.getsize(OUT))
