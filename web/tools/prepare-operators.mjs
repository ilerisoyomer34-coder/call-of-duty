// Yüklenen iskeletli asker modellerini (Sketchfab, CC BY 4.0) oyunun asker iskeletine taşır: Alfa Timi'nin
// yeni askerleri ve Bora Timi (destek). prepare-squad.mjs'in genelleştirilmişi; farkları:
//  - Kaynağın kendi dinlenme (bağlanma) pozundan çalışır: köşeler ham hâlleriyle, kemikler ters bağlanma
//    matrislerinden. Düğüm pozu çoğu dosyada bir animasyonun ilk karesi (silah tutan duruş); bağlanma pozu ise
//    T/A pozudur ve oyunun T pozuna en yakın olanıdır.
//  - Eksenler iskeletten bulunur (kalça → baş yukarı, sağ omuz → sol omuz karakterin solu): Z yukarı FBX
//    dışa aktarımı ya da +Z'ye bakan model aynı yoldan oyunun düzenine (yukarı +Y, -Z'ye bakar) döner.
//  - Kemik adları eşleme tablosuyla (Mixamo: "mixamorig:Hips_64" → "Hips"; Character Creator: "CC_Base_L_Thigh"
//    → "LeftUpLeg"). Eşlenmeyen kemiklerin (burkulma, cep, parmak ucu, yüz) ağırlığı eşlenen ilk atasına gider.
//  - Malzemeler tek bir 2048 px doku atlasına toplanır (renk, normal, ORM): 7–14 malzemenin her biri üç dokuyla
//    telefonun belleğini dolduruyordu, asker başına 10+ çizim çağrısı da tek çağrıya iner. UV'si 0–1 dışına
//    taşan (döşenen) ve saydam malzemeler ayrı kalır.
//  - Renk çeşitleri: aynı modelin atlası seçili malzemelerde renk çarpanıyla yeniden yazılır (Bora Timi).
// Çıktı her asker için prepare-squad ile aynı biçim: soldier.glb iskeletinin kopyası (aynı adlar, aynı yerel
// dönüşler, yeni kemik konumları), klipler oyunda soldier şablonundan (characterAssets.json → clipsFrom).
//
// Kullanım (web/ içinden):  node tools/prepare-operators.mjs [kimlik ...]
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { readFileSync, writeFileSync, statSync, existsSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..');
const SKELETON = 'assets/characters/soldier.glb';
const ATLAS = 2048;
const SOLDIER_HEIGHT = 1.83; // düşman askerinin (soldier.glb) boyu, kask tepesine
const QUANT = { quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 };

// Character Creator iskeleti → oyunun (Mixamo adlı) iskeleti. Sol/sağ karakterin kendi yanı
const CC_MAP = { CC_Base_Hip: 'Hips', CC_Base_Waist: 'Spine', CC_Base_Spine01: 'Spine1', CC_Base_Spine02: 'Spine2', CC_Base_NeckTwist01: 'Neck', CC_Base_Head: 'Head' };
for (const [cc, s] of [['L', 'Left'], ['R', 'Right']]) {
  Object.assign(CC_MAP, {
    [`CC_Base_${cc}_Clavicle`]: `${s}Shoulder`,
    [`CC_Base_${cc}_Upperarm`]: `${s}Arm`,
    [`CC_Base_${cc}_Forearm`]: `${s}ForeArm`,
    [`CC_Base_${cc}_Hand`]: `${s}Hand`,
    [`CC_Base_${cc}_Thigh`]: `${s}UpLeg`,
    [`CC_Base_${cc}_Calf`]: `${s}Leg`,
    [`CC_Base_${cc}_Foot`]: `${s}Foot`,
    [`CC_Base_${cc}_ToeBase`]: `${s}ToeBase`,
  });
  for (const [f, g] of [['Thumb', 'Thumb'], ['Index', 'Index'], ['Mid', 'Middle'], ['Ring', 'Ring'], ['Pinky', 'Pinky']])
    for (let i = 1; i <= 3; i++) CC_MAP[`CC_Base_${cc}_${f}${i}`] = `${s}Hand${g}${i}`;
}
const RIGS = {
  // Sketchfab düğüm adına sıra eki koyar ("_64"); Mixamo adları oyunun adlarıyla aynı
  mixamo: (n) => n.replace(/^mixamorig:/, '').replace(/_\d+$/, ''),
  cc: (n) => CC_MAP[n.replace(/_\d+$/, '')] || null,
};

// Kaynaklar. variants: çeşit kimliği → { malzeme adı kalıbı: { color: [r, g, b] (0–1), mix } } (yalnız atlasın rengi).
// paint: [malzeme, x, y, w, h, [renk örneğinin x, y]] özgün doku pikselinde (etiket, bayrak, yazı örtülür).
// separate: atlasa girmeyen malzemeler (UV'si döşenen ya da göz gibi kendi dokusu yeterli küçük parça)
const SOURCES = {
  op_suit: {
    src: 'SourceAssets/Characters/milsuit_danlyvostok/original/military_tactical_suit_lowpolygameready.glb',
    rig: 'mixamo',
    pose: 'node',
    // Kaynakta kulaklık kepin ~20 cm üstünde duruyor: ortası kulak hizasına (kafa ekleminin 7,5 cm üstü) indirilir
    snap: [{ material: 'HeadphonesT', joint: 'Head', offset: [0, 0.075, 0.01] }],
    height: 1.82,
    tris: 20000,
    lod: 3500,
  },
  op_gear: {
    src: 'SourceAssets/Characters/fullgear_danlyvostok/original/soldier_full_tactical_gear.glb',
    rig: 'cc',
    pose: 'node',
    height: 1.84,
    tris: 22000,
    lod: 4000,
    separate: ['Mark_Eye'],
    // Kask örtüsündeki iki "РОССИЯ" bayrak arması ve yuvarlak arma (1024 px dokuda): yerine cırt cırt zemin rengi
    paint: [
      ['Mark_Helmet1', 916, 640, 108, 70, [960, 600]],
      ['Mark_Helmet1', 66, 862, 74, 118, [40, 845]],
      ['Mark_Helmet1', 2, 744, 62, 62, [30, 720]],
    ],
  },
  // İskeletsiz Tripo modeli: Tools/blender/rig_tacsoldier.py Blender'da iskelete bağlar (A pozu, adlar oyunun adları)
  op_tac: {
    src: 'SourceAssets/Sketchfab/tacsoldier_itskrish/original/rigged.glb',
    rig: 'mixamo',
    height: 1.82,
    tris: 22000,
    lod: 4000,
    info: false, // asset_info.json heykel kullanımıyla ortak: elle güncellenir
  },
  op_swat: {
    src: 'SourceAssets/Characters/swat_jeandiz/original/s_w_a_t__operator_2.glb',
    rig: 'mixamo',
    height: 1.84,
    tris: 22000,
    lod: 4000,
    separate: ['lambert1.003', 'eyes'],
    drop: ['patch'], // "S.W.A.T." ve şehir armaları (deriye bağlı değil, zaten düşer)
    // Gece görüş gözlüğündeki üretici/seri no etiketleri ve logo
    paint: [
      ['night_vis_goggles', 796, 106, 60, 52, [826, 168]],
      ['night_vis_goggles', 744, 336, 104, 56, [730, 360]],
      ['night_vis_goggles', 926, 918, 94, 94, [900, 960]],
    ],
    variants: {
      // Bora Timi: siyah özel harekât, haki ve kum rengi takımlar
      op_swat_olive: { 'uniform|pouch|helmet': { color: [0.33, 0.34, 0.26], mix: 0.75 } },
      op_swat_tan: { 'uniform|pouch|helmet': { color: [0.55, 0.47, 0.34], mix: 0.85 } },
    },
  },
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const M4 = (a) => new THREE.Matrix4().fromArray(a);

// --- Hedef iskelet: dinlenme pozunda dünya konumları (m) ---
const oldDoc = await io.read(join(root, SKELETON));
const oldPos = {};
for (const n of oldDoc.getRoot().listNodes()) oldPos[n.getName()] = new THREE.Vector3().setFromMatrixPosition(M4(n.getWorldMatrix()));
const oldJoint = new Set(oldDoc.getRoot().listSkins().find((sk) => sk.listJoints().length > 10).listJoints().map((j) => j.getName()));
const hipOld = oldPos.Hips.y;
// Hizalama: hedef kemik → yönünü veren hedef çocuk (zincirin sonu bir öncekinin dönüşünü alır)
const CHILD = { Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head' };
for (const s of ['Left', 'Right']) {
  Object.assign(CHILD, { [`${s}Shoulder`]: `${s}Arm`, [`${s}Arm`]: `${s}ForeArm`, [`${s}ForeArm`]: `${s}Hand`, [`${s}UpLeg`]: `${s}Leg`, [`${s}Leg`]: `${s}Foot`, [`${s}Foot`]: `${s}ToeBase` });
  for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let i = 1; i < 3; i++) CHILD[`${s}Hand${f}${i}`] = `${s}Hand${f}${i + 1}`;
}
const basis = (left, up) => {
  const y = up.clone().normalize();
  const x = left.clone().addScaledVector(y, -left.dot(y)).normalize();
  return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
};
const tBasis = basis(oldPos.LeftArm.clone().sub(oldPos.RightArm), oldPos.Head.clone().sub(oldPos.Hips));

// Yumuşak köşe normalleri (uzak model): alanla ağırlıklı üçgen normallerinin toplamı
function smoothNormals(prim) {
  const P = prim.getAttribute('POSITION').getArray();
  const I = prim.getIndices().getArray();
  const N = new Float32Array(P.length);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < I.length; t += 3) {
    a.fromArray(P, I[t] * 3);
    b.fromArray(P, I[t + 1] * 3).sub(a);
    c.fromArray(P, I[t + 2] * 3).sub(a);
    b.cross(c);
    for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) N[I[t + k] * 3 + e] += b.getComponent(e);
  }
  for (let i = 0; i < N.length; i += 3) a.fromArray(N, i).normalize().toArray(N, i);
  return N;
}

// --- Doku yardımcıları ---
const rawOf = async (tex, size) => (tex ? sharp(Buffer.from(tex.getImage())).removeAlpha().resize(size, size, { fit: 'fill' }).raw().toBuffer() : null);
// Etiket/bayrak örtme: kutuyu verilen noktanın rengiyle doldurur (özgün piksel ölçüsünde)
async function paintTexture(tex, boxes) {
  const img = sharp(Buffer.from(tex.getImage())).removeAlpha();
  const { width, height } = await img.metadata();
  const buf = await img.raw().toBuffer();
  const k = width / 1024; // kutular 1024 px dokuya göre yazıldı (2K/4K kaynakta ölçeklenir)
  for (const [x, y, w, h, [sx, sy]] of boxes) {
    const si = (Math.round(sy * k) * width + Math.round(sx * k)) * 3;
    for (let yy = Math.round(y * k); yy < Math.min(height, Math.round((y + h) * k)); yy++)
      for (let xx = Math.round(x * k); xx < Math.min(width, Math.round((x + w) * k)); xx++) {
        const di = (yy * width + xx) * 3;
        buf[di] = buf[si];
        buf[di + 1] = buf[si + 1];
        buf[di + 2] = buf[si + 2];
      }
  }
  tex.setImage(new Uint8Array(await sharp(buf, { raw: { width, height, channels: 3 } }).png().toBuffer()));
}

// Atlas yerleşimi: her malzemeye yüzey alanı payına göre 2'nin kuvveti kare (256–1024), büyükten küçüğe
// dörtlü ağaçla yerleştirilir. Toplam sığmazsa en büyükler bir kademe küçülür
function packAtlas(items) {
  // Tek malzemeli modelde kare atlasın tamamı (2048), çok malzemelide en büyük kare 1024
  const cap = items.length === 1 ? ATLAS : 1024;
  const side = (a) => Math.min(cap, Math.max(256, 2 ** Math.round(Math.log2(ATLAS * Math.sqrt(a)))));
  const total = items.reduce((s, it) => s + it.area, 0);
  for (const it of items) it.size = side(it.area / total);
  const fits = () => items.reduce((s, it) => s + it.size * it.size, 0) <= ATLAS * ATLAS;
  while (!fits()) {
    const big = items.reduce((m, it) => (it.size > m.size ? it : m));
    big.size /= 2;
  }
  // Atlasta yer kaldıysa büyük alanlılardan başlayarak kareler bir kademe büyür (sığdığı sürece)
  for (let grew = true; grew; ) {
    grew = false;
    for (const it of [...items].sort((a, b) => b.area / b.size ** 2 - a.area / a.size ** 2)) {
      if (it.size * 2 > cap) continue;
      it.size *= 2;
      if (fits()) {
        grew = true;
        break;
      }
      it.size /= 2;
    }
  }
  // Boş kareler listesi: yerleştirilen kare boş karenin köşesine, artanı üç kareye bölünür
  const free = [{ x: 0, y: 0, s: ATLAS }];
  for (const it of [...items].sort((a, b) => b.size - a.size)) {
    free.sort((a, b) => a.s - b.s || a.y - b.y || a.x - b.x);
    let i = free.findIndex((f) => f.s >= it.size);
    let f = free.splice(i, 1)[0];
    while (f.s > it.size) {
      const h = f.s / 2;
      free.push({ x: f.x + h, y: f.y, s: h }, { x: f.x, y: f.y + h, s: h }, { x: f.x + h, y: f.y + h, s: h });
      f = { x: f.x, y: f.y, s: h };
    }
    it.x = f.x;
    it.y = f.y;
  }
}

// Atlasın üç dokusu. Kare içinde kenar payı: kenar pikselleri uzatılır, küçük mip katmanında komşu renk sızmasın
async function buildAtlas(items, tints = {}, kinds = ['color', 'normal', 'orm']) {
  const make = async (kind) => {
    const layers = [];
    for (const it of items) {
      const pad = Math.max(2, it.size / 64);
      const inner = it.size - pad * 2;
      const m = it.mat;
      let raw;
      if (kind === 'color') {
        const f = m.getBaseColorFactor();
        raw = (await rawOf(m.getBaseColorTexture(), inner)) || Buffer.alloc(inner * inner * 3, 255);
        for (let i = 0; i < raw.length; i += 3) for (let c = 0; c < 3; c++) raw[i + c] = Math.min(255, Math.round(raw[i + c] * f[c]));
        // Yeniden boyama: parlaklık korunur, ortalama piksel hedef renge oturur (koyu kumaşta çarpan işe yaramıyordu)
        const tint = Object.entries(tints).find(([re]) => new RegExp(`^(${re})$`).test(m.getName()))?.[1];
        if (tint) {
          const lum = (i) => 0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2];
          let mean = 0;
          for (let i = 0; i < raw.length; i += 3) mean += lum(i);
          mean = Math.max(1, mean / (raw.length / 3));
          for (let i = 0; i < raw.length; i += 3) {
            const l = lum(i) / mean;
            for (let c = 0; c < 3; c++) raw[i + c] = Math.min(255, Math.round(raw[i + c] * (1 - tint.mix) + tint.color[c] * 255 * l * tint.mix));
          }
        }
      } else if (kind === 'normal') {
        raw = await rawOf(m.getNormalTexture(), inner);
        if (!raw) {
          raw = Buffer.alloc(inner * inner * 3);
          for (let i = 0; i < raw.length; i += 3) (raw[i] = 128), (raw[i + 1] = 128), (raw[i + 2] = 255);
        }
      } else {
        // R: ortam örtmesi (yoksa 255), G: pürüz × çarpan, B: metal × çarpan (glTF ORM düzeni)
        const mr = await rawOf(m.getMetallicRoughnessTexture(), inner);
        const ao = await rawOf(m.getOcclusionTexture(), inner);
        raw = Buffer.alloc(inner * inner * 3);
        const rf = m.getRoughnessFactor();
        const mf = m.getMetallicFactor();
        for (let i = 0; i < raw.length; i += 3) {
          raw[i] = ao ? ao[i] : 255;
          raw[i + 1] = Math.round((mr ? mr[i + 1] : 255) * rf);
          raw[i + 2] = Math.round((mr ? mr[i + 2] : 255) * mf);
        }
      }
      const tile = await sharp(raw, { raw: { width: inner, height: inner, channels: 3 } }).extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: 'copy' }).png().toBuffer();
      layers.push({ input: tile, left: it.x, top: it.y });
    }
    return sharp({ create: { width: ATLAS, height: ATLAS, channels: 3, background: kind === 'normal' ? { r: 128, g: 128, b: 255 } : { r: 128, g: 128, b: 128 } } }).composite(layers);
  };
  const out = {};
  for (const k of kinds) out[k] = await make(k);
  return out;
}

const dataFile = join(root, 'src/characterAssets.json');
const data = existsSync(dataFile) ? JSON.parse(readFileSync(dataFile, 'utf8')) : {};
const only = process.argv.slice(2);

for (const [id, S] of Object.entries(SOURCES)) {
  if (only.length && !only.includes(id)) continue;
  const src = await io.read(join(repo, S.src));
  const SR = src.getRoot();
  // Blender'dan geçen modelde (op_tac) glTF yazar bilgisi yok: atıf kaynağın asset_info.json'undan
  const infoFile = join(repo, dirname(dirname(S.src)), 'asset_info.json');
  const credit = SR.getAsset().extras?.title ? SR.getAsset().extras : existsSync(infoFile) ? JSON.parse(readFileSync(infoFile, 'utf8')) : {};
  const mapName = RIGS[S.rig];
  // En çok kemikli deri asıl gövdedir; deriye bağlı olmayan ağlar (silah, arma) atılır
  const skin = SR.listSkins().reduce((a, b) => (b.listJoints().length > (a?.listJoints().length || 0) ? b : a), null);
  const joints = skin.listJoints();
  const parentOf = new Map();
  for (const n of SR.listNodes()) for (const c of n.listChildren()) parentOf.set(c, n);
  const mapped = joints.map((j) => {
    const n = mapName(j.getName());
    return n && oldPos[n] ? n : null;
  });
  // Eşlenmeyen kemiğin ağırlığı eşlenen ilk atasına (kök ve kökten yukarısı kalçaya)
  const weightTo = joints.map((j, i) => {
    let n = j;
    while (n) {
      const k = joints.indexOf(n);
      if (k >= 0 && mapped[k] && oldJoint.has(mapped[k])) return mapped[k];
      // İskelette olup deride olmayan uç (sol başparmak 3) ağırlığı bir üstüne verir
      if (k >= 0 && mapped[k] && !oldJoint.has(mapped[k])) {
        n = parentOf.get(n);
        continue;
      }
      n = parentOf.get(n);
    }
    return 'Hips';
  });
  const jByName = {};
  mapped.forEach((n, i) => n && !(n in jByName) && (jByName[n] = i));
  for (const need of ['Hips', 'Head', 'LeftArm', 'RightArm', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'])
    if (!(need in jByName)) throw new Error(`${id}: ${need} kemiği eşlenemedi`);

  // 1) Başlangıç pozu. 'bind': kemiğin dünya matrisi = ters bağlanma matrisinin tersi, köşeler ham (T/A pozu).
  //    'node': düğüm pozu (görüntüleyicilerin çizdiği), köşeler Σ w · (J · IBM) · v ile deriye göre bükülür.
  //    Character Creator dosyasında bazı ters bağlanma matrisleri ağla uyuşmuyor (ön kol ve göz aynı yerde):
  //    orada düğüm pozu doğru olan tek pozdur
  const ibm = skin.getInverseBindMatrices();
  const IBM = joints.map((j, i) => {
    const e = [];
    ibm.getElement(i, e);
    return M4(e);
  });
  const nodePose = S.pose === 'node';
  const Bj = joints.map((j, i) => (nodePose ? M4(j.getWorldMatrix()) : IBM[i].clone().invert()));
  const skinMat = nodePose ? joints.map((j, i) => M4(j.getWorldMatrix()).multiply(IBM[i])) : null;
  const Pj = Bj.map((m) => new THREE.Vector3().setFromMatrixPosition(m));
  // Eksenleri iskeletten: kaynaktan oyuna dönüş
  const sBasis = basis(Pj[jByName.LeftArm].clone().sub(Pj[jByName.RightArm]), Pj[jByName.Head].clone().sub(Pj[jByName.Hips]));
  const R = tBasis.clone().multiply(sBasis.clone().transpose());
  const Rq = new THREE.Quaternion().setFromRotationMatrix(R);

  const drop = new Set(S.drop || []);
  const prims = SR.listNodes()
    .filter((n) => n.getSkin() === skin && n.getMesh())
    .flatMap((n) => n.getMesh().listPrimitives())
    .filter((p) => !drop.has(p.getMaterial()?.getName()));
  const tmp = new THREE.Vector3();
  const meshes = prims.map((p) => {
    const pos = p.getAttribute('POSITION');
    const nor = p.getAttribute('NORMAL');
    const J = p.getAttribute('JOINTS_0');
    const W = p.getAttribute('WEIGHTS_0');
    const n = pos.getCount();
    const P = new Float32Array(n * 3);
    const N = new Float32Array(n * 3);
    const JI = new Uint16Array(n * 4);
    const WI = new Float32Array(n * 4);
    const v = [];
    const ji = [];
    const wi = [];
    const m = new THREE.Matrix4();
    const nm3 = new THREE.Matrix3();
    for (let i = 0; i < n; i++) {
      J.getElement(i, ji);
      W.getElement(i, wi);
      const sum = wi.reduce((a, b) => a + Math.max(0, b), 0);
      for (let k = 0; k < 4; k++) (JI[i * 4 + k] = ji[k]), (WI[i * 4 + k] = sum > 1e-6 ? Math.max(0, wi[k]) / sum : 0);
      if (!(sum > 1e-6)) (JI[i * 4] = jByName.Hips), (WI[i * 4] = 1);
      pos.getElement(i, v);
      tmp.fromArray(v);
      if (nodePose) {
        m.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const w = WI[i * 4 + k];
          if (w > 0) for (let e = 0; e < 16; e++) m.elements[e] += skinMat[JI[i * 4 + k]].elements[e] * w;
        }
        tmp.applyMatrix4(m);
      }
      tmp.applyMatrix4(R).toArray(P, i * 3);
      if (nor) nor.getElement(i, v);
      else v.splice(0, 3, 0, 1, 0);
      tmp.fromArray(v);
      if (nodePose) tmp.applyMatrix3(nm3.getNormalMatrix(m));
      tmp.applyQuaternion(Rq).normalize().toArray(N, i * 3);
    }
    return { p, n, P, N, JI, WI, uv: p.getAttribute('TEXCOORD_0'), idxs: p.getIndices(), mat: p.getMaterial() };
  });
  for (const p of Pj) p.applyMatrix4(R);

  // 2) Kalça ortada, taban y = 0; boy ölçeği
  let minY = Infinity;
  let maxY = -Infinity;
  for (const M of meshes) for (let i = 1; i < M.P.length; i += 3) (minY = Math.min(minY, M.P[i])), (maxY = Math.max(maxY, M.P[i]));
  const off = new THREE.Vector3(-Pj[jByName.Hips].x, -minY, -Pj[jByName.Hips].z);
  for (const M of meshes) for (let i = 0; i < M.n; i++) tmp.fromArray(M.P, i * 3).add(off).toArray(M.P, i * 3);
  for (const p of Pj) p.add(off);
  // Boy kafa kemiğinden: kask, anten ve kulaklık toplam boyu şişirir (telsiz antenli askerde gövde küçülüyordu).
  // Düşman askerinin kafa kemiği 1,83 m boyda 1,569 m'de
  const scale = (oldPos.Head.y * (S.height / SOLDIER_HEIGHT)) / Pj[jByName.Head].y;

  // 3) Oyunun T pozuna bük: yukarıdan aşağı her kemiğin dünya dönüş farkı D ve yeni konumu Pp
  const D = joints.map(() => new THREE.Quaternion());
  const Pp = Pj.map((p) => p.clone());
  const childJ = (name) => (CHILD[name] && CHILD[name] in jByName ? jByName[CHILD[name]] : -1);
  const visit = (j) => {
    const i = joints.indexOf(j);
    const par = parentOf.get(j);
    const pi = par ? joints.indexOf(par) : -1;
    if (pi >= 0) {
      Pp[i].copy(Pj[i]).sub(Pj[pi]).applyQuaternion(D[pi]).add(Pp[pi]);
      D[i].copy(D[pi]);
    }
    const nm = mapped[i];
    // Aynı hedef adı birden çok kaynağa düşerse (olmamalı) yalnız ilki hizalanır
    if (nm && jByName[nm] === i) {
      const c = childJ(nm);
      if (/Hand$/.test(nm) && `${nm}Middle1` in jByName) {
        // El: parmak yönü (bilek → orta parmak kökü) ve parmaklar arası eksen (işaret → serçe) eski elinkine
        const frame = (f, l) => {
          const x = f.clone().normalize();
          const y = l.clone().addScaledVector(x, -l.dot(x)).normalize();
          return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
        };
        const fNew = Pj[jByName[`${nm}Middle1`]].clone().sub(Pj[i]).applyQuaternion(D[i]);
        const lNew = Pj[jByName[`${nm}Index1`]].clone().sub(Pj[jByName[`${nm}Pinky1`]]).applyQuaternion(D[i]);
        const fOld = oldPos[`${nm}Middle1`].clone().sub(oldPos[nm]);
        const lOld = oldPos[`${nm}Index1`].clone().sub(oldPos[`${nm}Pinky1`]);
        D[i].premultiply(new THREE.Quaternion().setFromRotationMatrix(frame(fOld, lOld).multiply(frame(fNew, lNew).transpose())));
      } else if (c >= 0) {
        const cur = Pj[c].clone().sub(Pj[i]).applyQuaternion(D[i]).normalize();
        D[i].premultiply(new THREE.Quaternion().setFromUnitVectors(cur, oldPos[CHILD[nm]].clone().sub(oldPos[nm]).normalize()));
      }
    }
    for (const ch of j.listChildren()) if (joints.includes(ch)) visit(ch);
  };
  for (const j of joints) if (!joints.includes(parentOf.get(j))) visit(j);

  // Köşeler: Σ w · (Pp + D · (v − Pj)); normal D ile döner
  const acc = new THREE.Vector3();
  const accN = new THREE.Vector3();
  const x = new THREE.Vector3();
  for (const M of meshes)
    for (let v = 0; v < M.n; v++) {
      acc.set(0, 0, 0);
      accN.set(0, 0, 0);
      x.fromArray(M.P, v * 3);
      for (let k = 0; k < 4; k++) {
        const w = M.WI[v * 4 + k];
        if (!(w > 0)) continue;
        const j = M.JI[v * 4 + k];
        acc.addScaledVector(tmp.copy(x).sub(Pj[j]).applyQuaternion(D[j]).add(Pp[j]), w);
        accN.addScaledVector(tmp.fromArray(M.N, v * 3).applyQuaternion(D[j]), w);
      }
      acc.multiplyScalar(scale).toArray(M.P, v * 3);
      accN.normalize().toArray(M.N, v * 3);
    }

  if (process.env.DEBUG_BOUNDS) {
    const bad = new Map();
    for (const M of meshes)
      for (let v = 0; v < M.n; v++) {
        const x = M.P[v * 3], y = M.P[v * 3 + 1];
        if (Math.abs(x) > 1.1 || y < -0.05 || (M.mat.getName() === 'Mark_Eye' && v < 3))
          for (let k = 0; k < 4; k++) if (M.WI[v * 4 + k] > 0) { const nm = joints[M.JI[v * 4 + k]].getName(); bad.set(nm, (bad.get(nm) || 0) + 1); }
      }
    console.log('  bad joints', [...bad].sort((a, b) => b[1] - a[1]).slice(0, 12));
    for (const nm of ['CC_Base_L_Eye_046', 'CC_Base_Head_038', 'CC_Base_L_Hand_055', 'CC_Base_L_Forearm_051', 'CC_Base_L_ForearmTwist01_052']) {
      const i = joints.findIndex((j) => j.getName() === nm);
      if (i >= 0) console.log('  ', nm, 'mapped', mapped[i], 'D', D[i].toArray().map((v) => v.toFixed(3)), 'Pj', Pj[i].toArray().map((v) => v.toFixed(0)), 'Pp', Pp[i].toArray().map((v) => v.toFixed(0)), 'parent', parentOf.get(joints[i])?.getName());
    }
  }
  // Yerinde durmayan aksesuar: malzemenin köşeleri sınır kutusunun ortası eklem + ofset olacak biçimde kaydırılır
  for (const fix of S.snap || []) {
    const list = meshes.filter((M) => M.mat.getName() === fix.material);
    const mn = new THREE.Vector3(Infinity, Infinity, Infinity);
    const mx = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    for (const M of list) for (let v = 0; v < M.n; v++) (tmp.fromArray(M.P, v * 3)), mn.min(tmp), mx.max(tmp);
    const want = Pp[jByName[fix.joint]].clone().multiplyScalar(scale).add(new THREE.Vector3(...fix.offset));
    const d = want.sub(mn.add(mx).multiplyScalar(0.5));
    for (const M of list) for (let v = 0; v < M.n; v++) tmp.fromArray(M.P, v * 3).add(d).toArray(M.P, v * 3);
    console.log(`  ${fix.material}: ${d.toArray().map((x) => x.toFixed(3)).join(', ')} m kaydırıldı`);
  }

  // 4) Atlas: malzeme başına 3B yüzey alanı (dokunun ekrandaki payı); döşenen/saydam/ayrı istenenler dışarıda
  const sep = new Set(S.separate || []);
  const byMat = new Map();
  for (const M of meshes) {
    const m = M.mat;
    if (!byMat.has(m)) byMat.set(m, { mat: m, area: 0, meshes: [] });
    const it = byMat.get(m);
    it.meshes.push(M);
    const I = M.idxs.getArray();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let t = 0; t < I.length; t += 3) {
      a.fromArray(M.P, I[t] * 3);
      b.fromArray(M.P, I[t + 1] * 3).sub(a);
      c.fromArray(M.P, I[t + 2] * 3).sub(a);
      it.area += b.cross(c).length() / 2;
    }
  }
  for (const [mname, boxes] of Object.entries(Object.groupBy(S.paint || [], (p) => p[0]))) {
    const m = SR.listMaterials().find((mm) => mm.getName() === mname);
    if (m?.getBaseColorTexture()) await paintTexture(m.getBaseColorTexture(), boxes.map((b) => b.slice(1)));
  }
  const variantsDone = [];
  const atlasItems = [...byMat.values()].filter((it) => !sep.has(it.mat.getName()) && it.mat.getAlphaMode() === 'OPAQUE' && it.meshes.every((M) => !M.uv || inUnit(M.uv)));
  packAtlas(atlasItems);

  // 5) Çıktı(lar): hedef iskeletin kopyası; çeşitler aynı geometriyle yalnız atlas rengi farklı
  // Renk çeşitleri modeli, normal/ORM dokularını ve ayrı malzemeleri ana kimlikle paylaşır: yalnız renk atlası ayrı
  for (const [vid, tints] of Object.entries(S.variants || {})) {
    const file = `assets/characters/${vid}_diffuse.jpg`;
    await (await buildAtlas(atlasItems, tints, ['color'])).color.jpeg({ quality: 86, mozjpeg: true }).toFile(join(root, file));
    variantsDone.push([vid, file]);
  }
  const variants = { [id]: {} };
  for (const [vid, tints] of Object.entries(variants)) {
    const out = await io.read(join(root, SKELETON));
    const OR = out.getRoot();
    for (const a of OR.listAnimations()) {
      for (const c of a.listChannels()) c.dispose();
      for (const sm of a.listSamplers()) sm.dispose();
      a.dispose();
    }
    const nodeBy = Object.fromEntries(OR.listNodes().map((n) => [n.getName(), n]));
    const oskin = OR.listSkins().find((sk) => sk.listJoints().length > 10);
    const ojoints = oskin.listJoints();
    const target = {};
    const at = (nm) => (nm in jByName ? Pp[jByName[nm]].clone().multiplyScalar(scale) : null);
    for (const nm of Object.keys(oldPos)) {
      const p = at(nm);
      if (p) target[nm] = p;
    }
    // Kaynakta olmayan kemikler: omurga ara kemikleri doğrusal, ayak ucu ve parmak uçları eski iskeletin
    // oranıyla (bacak/el boyuna göre ölçeklenir)
    if (!target.Spine1 && target.Spine && target.Spine2) target.Spine1 = target.Spine.clone().lerp(target.Spine2, 0.5);
    if (!target.Spine) target.Spine = target.Hips.clone().lerp(target.Spine2, 0.3);
    for (const s of ['Left', 'Right']) {
      const k = target[`${s}Foot`].distanceTo(target[`${s}UpLeg`]) / oldPos[`${s}Foot`].distanceTo(oldPos[`${s}UpLeg`]);
      if (!target[`${s}ToeBase`]) target[`${s}ToeBase`] = target[`${s}Foot`].clone().add(oldPos[`${s}ToeBase`].clone().sub(oldPos[`${s}Foot`]).multiplyScalar(k));
      const kh = target[`${s}Hand`].distanceTo(target[`${s}ForeArm`]) / oldPos[`${s}Hand`].distanceTo(oldPos[`${s}ForeArm`]);
      for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'])
        for (let i = 1; i <= 3; i++) {
          const nm = `${s}Hand${f}${i}`;
          if (!oldPos[nm] || target[nm]) continue;
          const prev = i === 1 ? `${s}Hand` : `${s}Hand${f}${i - 1}`;
          target[nm] = target[prev].clone().add(oldPos[nm].clone().sub(oldPos[prev]).multiplyScalar(kh));
        }
    }
    const parentOfOut = new Map();
    for (const n of OR.listNodes()) for (const c of n.listChildren()) parentOfOut.set(c, n);
    const setWorld = (n) => {
      const nm = n.getName();
      if (target[nm]) {
        const par = M4(parentOfOut.get(n).getWorldMatrix());
        n.setTranslation(target[nm].clone().applyMatrix4(par.invert()).toArray());
      }
      for (const c of n.listChildren()) setWorld(c);
    };
    setWorld(nodeBy.Hips);
    for (const j of ojoints) if (!target[j.getName()]) throw new Error(`${vid}: ${j.getName()} için konum yok`);
    const ibmArr = new Float32Array(ojoints.length * 16);
    ojoints.forEach((j, i) => M4(j.getWorldMatrix()).invert().toArray(ibmArr, i * 16));
    oskin.setInverseBindMatrices(out.createAccessor().setType('MAT4').setArray(ibmArr).setBuffer(OR.listBuffers()[0]));
    const ojIndex = Object.fromEntries(ojoints.map((j, i) => [j.getName(), i]));
    for (const n of OR.listNodes())
      if (n.getMesh()) {
        n.getMesh().dispose();
        if (n.getSkin() && n.getSkin() !== oskin) n.getSkin().dispose();
        n.dispose();
      }
    for (const m of OR.listMaterials()) m.dispose();
    const scene = OR.listScenes()[0];
    const buf = OR.listBuffers()[0];
    const dir = `assets/characters/${vid}`;
    const materials = {};
    const atlasMat = out.createMaterial(`${vid}_body`).setMetallicFactor(1).setRoughnessFactor(1);
    const atlas = await buildAtlas(atlasItems, tints);
    materials[atlasMat.getName()] = {
      map: await atlas.color.jpeg({ quality: 86, mozjpeg: true }).toFile(join(root, `${dir}_diffuse.jpg`)).then(() => `${dir}_diffuse.jpg`),
      normalMap: await atlas.normal.jpeg({ quality: 90, mozjpeg: true }).toFile(join(root, `${dir}_normal.jpg`)).then(() => `${dir}_normal.jpg`),
      ormMap: await atlas.orm.jpeg({ quality: 88, mozjpeg: true }).toFile(join(root, `${dir}_orm.jpg`)).then(() => `${dir}_orm.jpg`),
    };
    // Atlasa girmeyenler: kendi küçültülmüş dokusuyla (en çok 512 px) ya da dokusuz renkle
    const sepMats = new Map();
    for (const it of byMat.values()) {
      if (atlasItems.includes(it)) continue;
      const m = it.mat;
      const name = `${vid}_${m.getName().replace(/[^\w]/g, '')}`;
      const om = out.createMaterial(name).setBaseColorFactor(m.getBaseColorFactor()).setMetallicFactor(m.getMetallicFactor()).setRoughnessFactor(m.getRoughnessFactor()).setAlphaMode(m.getAlphaMode());
      sepMats.set(m, om);
      if (m.getBaseColorTexture()) {
        const file = `${dir}_${m.getName().replace(/[^\w]/g, '').toLowerCase()}.jpg`;
        await sharp(Buffer.from(m.getBaseColorTexture().getImage())).removeAlpha().resize(512, 512, { fit: 'fill' }).jpeg({ quality: 84, mozjpeg: true }).toFile(join(root, file));
        materials[name] = { map: file };
      }
    }
    // Aynı çıktı malzemesine düşen parçalar tek ağda birleşir: atlas sayesinde asker 1–3 çizim çağrısı
    const groups = new Map();
    for (const M of meshes) {
      const it = byMat.get(M.mat);
      const om = atlasItems.includes(it) ? atlasMat : sepMats.get(M.mat);
      if (!groups.has(om)) groups.set(om, []);
      groups.get(om).push(M);
    }
    for (const [om, list] of groups) {
      const total = list.reduce((s, M) => s + M.n, 0);
      const P = new Float32Array(total * 3);
      const N = new Float32Array(total * 3);
      const UV = new Float32Array(total * 2);
      const JJ = new Uint8Array(total * 4);
      const WW = new Float32Array(total * 4);
      const IDX = [];
      let base = 0;
      for (const M of list) {
        const r = remap(M);
        P.set(M.P, base * 3);
        N.set(M.N, base * 3);
        UV.set(r.uv, base * 2);
        JJ.set(r.JJ, base * 4);
        WW.set(r.WW, base * 4);
        for (const i of M.idxs.getArray()) IDX.push(i + base);
        base += M.n;
      }
      if (process.env.DEBUG_BOUNDS) {
        const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        for (let i = 0; i < P.length; i++) (mn[i % 3] = Math.min(mn[i % 3], P[i])), (mx[i % 3] = Math.max(mx[i % 3], P[i]));
        console.log('  ', om.getName(), total, mn.map((v) => v.toFixed(2)).join(','), mx.map((v) => v.toFixed(2)).join(','));
      }
      const accOf = (type, arr) => out.createAccessor().setType(type).setArray(arr).setBuffer(buf);
      const prim = out.createPrimitive().setMaterial(om);
      prim.setAttribute('POSITION', accOf('VEC3', P));
      prim.setAttribute('NORMAL', accOf('VEC3', N));
      if (list.some((M) => M.uv)) prim.setAttribute('TEXCOORD_0', accOf('VEC2', UV));
      prim.setAttribute('JOINTS_0', accOf('VEC4', JJ));
      prim.setAttribute('WEIGHTS_0', accOf('VEC4', WW));
      prim.setIndices(accOf('SCALAR', new Uint32Array(IDX)));
      const name = om.getName();
      scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)).setSkin(oskin));
    }
    // Parça başına: atlas UV'si ve eski adlara aktarılmış ağırlıklar
    function remap(M) {
      const it = byMat.get(M.mat);
      const inAtlas = atlasItems.includes(it);
      const uv = new Float32Array(M.n * 2);
      if (M.uv) {
        const e = [];
        for (let i = 0; i < M.n; i++) {
          M.uv.getElement(i, e);
          if (inAtlas) {
            const pad = Math.max(2, it.size / 64);
            const inner = it.size - pad * 2;
            uv[i * 2] = (it.x + pad + Math.min(1, Math.max(0, e[0])) * inner) / ATLAS;
            uv[i * 2 + 1] = (it.y + pad + Math.min(1, Math.max(0, e[1])) * inner) / ATLAS;
          } else (uv[i * 2] = e[0]), (uv[i * 2 + 1] = e[1]);
        }
      }
      // Ağırlıklar eski adlara: aynı kemiğe düşenler toplanır, en büyük dördü kalır
      const JJ = new Uint8Array(M.n * 4);
      const WW = new Float32Array(M.n * 4);
      for (let v = 0; v < M.n; v++) {
        const sum = new Map();
        for (let k = 0; k < 4; k++) {
          const w = M.WI[v * 4 + k];
          if (!(w > 0)) continue;
          const oi = ojIndex[weightTo[M.JI[v * 4 + k]]];
          if (oi === undefined) throw new Error(`${vid}: ${joints[M.JI[v * 4 + k]].getName()} eşlenemedi`);
          sum.set(oi, (sum.get(oi) || 0) + w);
        }
        const top = [...sum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
        const tot = top.reduce((s, e) => s + e[1], 0) || 1;
        top.forEach(([oi, w], k) => ((JJ[v * 4 + k] = oi), (WW[v * 4 + k] = w / tot)));
      }
      return { uv, JJ, WW };
    }
    await out.transform(weld(), prune({ keepAttributes: true }));
    const tris = (d) => d.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + p.getIndices().getCount() / 3, 0), 0);
    const ratio = Math.min(1, S.tris / tris(out));
    await out.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004 }), prune({ keepAttributes: true }));
    const file = `${dir}.glb`;
    const hiBytes = await io.writeBinary(out);
    await out.transform(quantize(QUANT));
    await io.write(join(root, file), out);

    // Uzak model: aynı iskelet, aynı ağ adları; normaller atılıp yeniden hesaplanır (köşeler birleşebilsin)
    const ld = await io.readBinary(hiBytes);
    for (const m of ld.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('NORMAL', null);
    await ld.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: S.lod / tris(ld), error: 0.04 }), prune({ keepAttributes: true }));
    for (const m of ld.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('NORMAL', ld.createAccessor().setType('VEC3').setArray(smoothNormals(p)).setBuffer(ld.getRoot().listBuffers()[0]));
    await ld.transform(quantize(QUANT));
    const lodFile = `${dir}_lod.glb`;
    const useLod = tris(ld) < tris(out) * 0.5;
    if (useLod) await io.write(join(root, lodFile), ld);
    else if (existsSync(join(root, lodFile))) unlinkSync(join(root, lodFile));

    const hipRatio = +(target.Hips.y / hipOld).toFixed(4);
    data[vid] = {
      file,
      materials,
      clips: [],
      clipsFrom: 'soldier',
      hipRatio,
      natural: true,
      tris: Math.round(tris(out)),
      bytes: statSync(join(root, file)).size + Object.values(materials).flatMap((m) => Object.values(m)).filter(Boolean).reduce((s, f) => s + statSync(join(root, f)).size, 0),
      lod: useLod ? { file: lodFile, tris: Math.round(tris(ld)), bytes: statSync(join(root, lodFile)).size } : null,
      credit: { title: credit.title || '', author: credit.author || '', license: credit.license || '', source: credit.source || '' },
    };
    console.log(`${vid}: ${data[vid].tris} üçgen (uzak ${data[vid].lod?.tris ?? 'yok'}), ${OR.listMeshes().length} ağ, ${(data[vid].bytes / 1024).toFixed(0)} KB, kalça oranı ${hipRatio}, boy ölçeği ${scale.toFixed(4)}`);
  }
  for (const [vid, file] of variantsDone) {
    const base = data[id];
    const materials = structuredClone(base.materials);
    materials[`${id}_body`].map = file;
    data[vid] = { ...base, materials, variantOf: id, bytes: base.bytes - statSync(join(root, base.materials[`${id}_body`].map)).size + statSync(join(root, file)).size };
    console.log(`${vid}: ${id} modeli, kendi renk atlası`);
  }
  const info = join(repo, dirname(dirname(S.src)), 'asset_info.json');
  if (S.info !== false) writeFileSync(
    info,
    JSON.stringify(
      {
        title: credit.title || '',
        author: credit.author || '',
        license: credit.license || '',
        source: credit.source || '',
        received: '2026-12-03 (kullanıcı sohbete yükledi)',
        sha256: createHash('sha256').update(readFileSync(join(repo, S.src))).digest('hex'),
        originalInGit: false,
        changes: 'web/tools/prepare-operators.mjs: oyunun asker iskeletine taşındı (T pozu, Mixamo adları), dokular tek atlasta, etiket/arma boyandı, sadeleştirildi.',
      },
      null,
      2
    ) + '\n'
  );
}
writeFileSync(dataFile, JSON.stringify(data, null, 2) + '\n');

// UV 0–1 içinde mi (küçük taşmalar kırpılır)
function inUnit(uv) {
  const e = [];
  for (let i = 0; i < uv.getCount(); i++) {
    uv.getElement(i, e);
    if (e[0] < -0.02 || e[0] > 1.02 || e[1] < -0.02 || e[1] > 1.02) return false;
  }
  return true;
}
