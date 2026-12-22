// Prosedürel modeller: silahlar (birinci şahıs ve düşman), kollar, askerler, araçlar, görev nesneleri.
// Sketchfab asset'leri gelene kadar yer tutucu değil, oyunun kendi görsel dili.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WIND, HAND_VIEW, FOLIAGE } from './config.js';
import { vehicleReady, buildVehicle, partPoint } from './vehicleProps.js';

const matCache = new Map();
export function mat(color, rough = 0.7, metal = 0.1, extra = null) {
  const key = `${color}|${rough}|${metal}|${extra ? JSON.stringify(extra) : ''}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(extra || {}) });
    matCache.set(key, m);
  }
  return m;
}

const boxGeoCache = new Map();
function boxGeo(w, h, d) {
  const k = `${w}|${h}|${d}`;
  let g = boxGeoCache.get(k);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    boxGeoCache.set(k, g);
  }
  return g;
}

function part(parent, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
const B = (parent, w, h, d, material, x, y, z, rx, ry, rz) => part(parent, boxGeo(w, h, d), material, x, y, z, rx, ry, rz);
// Z eksenli silindir (namlu vb.)
function cylZ(parent, r, len, material, x, y, z, seg = 12, open = false) {
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, open);
  g.rotateX(Math.PI / 2);
  return part(parent, g, material, x, y, z);
}

// Kodla kurulan modelin sabit parçalarını birleştirir: her düğümde aynı malzemeyi paylaşan, çocuksuz, görünür
// meshler tek meshe iner (düğümün kendi uzayında). Dönen/oynayan pivotlar (Group) ve keep'teki meshler (görünmez
// zırh kutuları, kodun eriştiği parçalar) ayrı kalır. Ağır makineli mevzi 30 → ~8 çizim çağrısı
export function mergeStaticParts(root, keep = []) {
  const skip = new Set(keep);
  const nodes = [];
  root.traverse((n) => nodes.push(n));
  for (const n of nodes) {
    const byMat = new Map();
    for (const c of n.children) {
      if (!c.isMesh || c.isSkinnedMesh || c.isInstancedMesh || skip.has(c) || c.children.length || !c.visible || Array.isArray(c.material) || c.material.transparent) continue;
      const g = c.geometry;
      if (!g.index || !g.attributes.normal) continue;
      if (!byMat.has(c.material)) byMat.set(c.material, []);
      byMat.get(c.material).push(c);
    }
    for (const [material, list] of byMat) {
      if (list.length < 2) continue;
      const geos = list.map((c) => {
        c.updateMatrix();
        const g = c.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        return g.applyMatrix4(c.matrix);
      });
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const m = new THREE.Mesh(merged, material);
      m.castShadow = list.some((c) => c.castShadow);
      m.receiveShadow = list.some((c) => c.receiveShadow);
      for (const c of list) n.remove(c);
      n.add(m);
    }
  }
  return root;
}

// Hiç oynamayan modeli (yerdeki silah) malzeme başına tek ağa indirir: bütün alt düğümlerin dönüşleri köke göre
// geometriye işlenir. Ayrıntılı silah modeli 10–30 parçadır; her parça ayrı çizim çağrısıydı (gölge geçişinde bir
// daha). Dizi malzemeli ya da saydam parçalar olduğu gibi kalır
export function bakeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map();
  const keep = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) return;
    for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return;
    if (Array.isArray(o.material) || o.material.transparent || !o.geometry.attributes.normal) {
      keep.push(o);
      return;
    }
    // Aynı görünümlü malzemeler tek grupta (ad değil görünüm: Blender çıktısında "Çelik", "Çelik.001" gibi aynı
    // malzemenin kopyaları olur, yükleyici de her parçaya ayrı nesne verebilir)
    const M = o.material;
    const key = [M.type, M.color?.getHex(), M.emissive?.getHex(), M.map?.uuid, M.normalMap?.uuid, M.roughnessMap?.uuid, M.metalnessMap?.uuid, M.emissiveMap?.uuid, M.aoMap?.uuid, M.roughness?.toFixed(2), M.metalness?.toFixed(2), M.opacity, M.side, M.vertexColors, M.flatShading].join('|');
    if (!byMat.has(key)) byMat.set(key, []);
    byMat.get(key).push(o);
  });
  const out = new THREE.Group();
  for (const list of byMat.values()) {
    const material = list[0].material;
    let geos = list.map((o) => {
      const g = o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      return g.applyMatrix4(_bakeM.multiplyMatrices(inv, o.matrixWorld));
    });
    // Birleştirme için hepsi aynı biçimde: biri dizinsizse hepsi dizinsiz
    if (geos.some((g) => !g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    const merged = mergeGeometries(geos, false);
    if (!merged) {
      keep.push(...list);
      continue;
    }
    const m = new THREE.Mesh(merged, material);
    m.castShadow = list.some((o) => o.castShadow);
    m.receiveShadow = list.some((o) => o.receiveShadow);
    out.add(m);
  }
  for (const o of keep) {
    const c = o.clone();
    _bakeM.multiplyMatrices(inv, o.matrixWorld).decompose(c.position, c.quaternion, c.scale);
    out.add(c);
  }
  // Geometri kökün kendi uzayında: kökün yerel dönüşümü (yön, ölçek) gruba taşınır
  out.position.copy(root.position);
  out.quaternion.copy(root.quaternion);
  out.scale.copy(root.scale);
  return out;
}
const _bakeM = new THREE.Matrix4();

// Grubun tüm meshlerini tek geometriye (köşe renkli) birleştirir: çizim çağrısını azaltır.
export function mergeGroup(group, material) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const pos = [];
  const nor = [];
  const col = [];
  const idx = [];
  const v = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    m4.multiplyMatrices(inv, o.matrixWorld);
    nm.getNormalMatrix(m4);
    const c = o.material.color;
    const base = pos.length / 3;
    const P = g.attributes.position;
    const N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m4);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      nor.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) idx.push(base + i);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, material);
}

// --- Silahlar ---
// Yerel eksen: köken tabanca kabzasının üstü (sağ el), namlu -Z yönünde.
// Dönüş: { root, parts, muzzle, sight, leftHand, rightHand, eject }. Nişangâh işaretleri görünüm modelinde (reticles.js)
export function buildRifle() {
  const root = new THREE.Group();
  const tan = mat(0x8a7556, 0.75, 0.05);
  const blk = mat(0x1f2123, 0.45, 0.6);
  const blk2 = mat(0x2c2f31, 0.6, 0.35);
  B(root, 0.055, 0.07, 0.34, blk, 0, 0.045, -0.12);
  B(root, 0.05, 0.05, 0.2, blk2, 0, -0.005, -0.1);
  B(root, 0.046, 0.05, 0.075, blk2, 0, -0.045, -0.14);
  B(root, 0.032, 0.1, 0.045, tan, 0, -0.058, 0.025, -0.3);
  B(root, 0.008, 0.03, 0.05, blk2, 0, -0.035, -0.035); // tetik korkuluğu
  cylZ(root, 0.015, 0.12, blk, 0, 0.04, 0.1);
  B(root, 0.046, 0.075, 0.16, tan, 0, 0.022, 0.2);
  B(root, 0.05, 0.12, 0.022, blk2, 0, 0.0, 0.285);
  B(root, 0.062, 0.062, 0.26, tan, 0, 0.045, -0.42);
  B(root, 0.022, 0.012, 0.5, blk, 0, 0.083, -0.25);
  for (let i = 0; i < 5; i++) B(root, 0.064, 0.01, 0.018, blk2, 0, 0.045, -0.33 - i * 0.045);
  cylZ(root, 0.011, 0.16, blk, 0, 0.045, -0.63);
  cylZ(root, 0.017, 0.055, blk, 0, 0.045, -0.735, 8);
  B(root, 0.03, 0.07, 0.035, tan, 0, -0.018, -0.46, 0.2); // ön tutamak
  B(root, 0.004, 0.035, 0.07, blk2, 0.03, 0.045, -0.08); // kovan penceresi
  // Kobra tipi kolimatör: sol yan kızağa bağlanan ayak, kutu gövde, üstte siper; pencere ortası gez noktası.
  // İşaret (kırmızı ok) görünüm modelinde çizilir (reticles.js). Ayrı parça: eklenti optiği takılınca gizlenir
  const optic = new THREE.Group();
  optic.name = 'optic';
  root.add(optic);
  B(optic, 0.01, 0.05, 0.07, blk, -0.033, 0.072, -0.075); // yan kızak ayağı
  B(optic, 0.052, 0.01, 0.075, blk, -0.005, 0.101, -0.08); // taban
  B(optic, 0.034, 0.006, 0.06, blk2, 0, 0.109, -0.083); // pencere altı
  B(optic, 0.007, 0.042, 0.064, blk, -0.0205, 0.131, -0.083); // sol duvar (pil ve parlaklık düğmesi tarafı)
  B(optic, 0.005, 0.042, 0.064, blk, 0.0195, 0.131, -0.083); // sağ duvar
  B(optic, 0.046, 0.006, 0.07, blk, 0, 0.1545, -0.086); // üst siper
  B(optic, 0.014, 0.026, 0.03, blk2, -0.031, 0.12, -0.105); // pil yuvası (önde: nişan alırken görüşü kapatmaz)
  cylZ(optic, 0.006, 0.01, blk2, -0.029, 0.14, -0.1, 10); // parlaklık düğmesi
  const lens = new THREE.Mesh(
    new THREE.PlaneGeometry(0.034, 0.035),
    new THREE.MeshBasicMaterial({ color: 0xd8a04a, transparent: true, opacity: 0.1, depthWrite: false })
  );
  lens.position.set(0, 0.133, -0.114);
  optic.add(lens);
  const mag = new THREE.Group();
  mag.position.set(0, -0.07, -0.145);
  B(mag, 0.03, 0.17, 0.065, tan, 0, -0.06, 0.012, 0.25);
  root.add(mag);
  const charging = new THREE.Group();
  charging.position.set(0, 0.076, 0.045);
  B(charging, 0.045, 0.012, 0.02, blk2, 0, 0, 0);
  root.add(charging);
  return {
    root,
    parts: { mag, charging, optic },
    muzzle: new THREE.Vector3(0, 0.045, -0.77),
    sight: new THREE.Vector3(0, 0.13, -0.08),
    leftHand: new THREE.Vector3(-0.005, -0.03, -0.45),
    rightHand: new THREE.Vector3(0, -0.035, 0.03),
    eject: new THREE.Vector3(0.03, 0.045, -0.08),
  };
}

export function buildPistol() {
  const root = new THREE.Group();
  const slideM = mat(0x2b2d30, 0.4, 0.65);
  const frame = mat(0x1a1b1d, 0.7, 0.1);
  const slide = new THREE.Group();
  root.add(slide);
  B(slide, 0.03, 0.035, 0.19, slideM, 0, 0.032, -0.08);
  for (let i = 0; i < 5; i++) B(slide, 0.032, 0.03, 0.004, frame, 0, 0.032, 0.0 - i * 0.008);
  B(slide, 0.004, 0.009, 0.006, frame, 0, 0.054, -0.165); // arpacık
  B(slide, 0.005, 0.007, 0.005, frame, -0.0072, 0.053, 0.004); // gez
  B(slide, 0.005, 0.007, 0.005, frame, 0.0072, 0.053, 0.004);
  B(root, 0.028, 0.022, 0.16, frame, 0, 0.005, -0.075);
  cylZ(root, 0.0065, 0.02, slideM, 0, 0.032, -0.18, 8);
  B(root, 0.028, 0.11, 0.045, frame, 0, -0.05, 0.012, -0.25);
  B(root, 0.006, 0.025, 0.035, frame, 0, -0.018, -0.03);
  const mag = new THREE.Group();
  mag.position.set(0, -0.02, 0.005);
  B(mag, 0.022, 0.1, 0.035, slideM, 0, -0.045, 0.01, -0.25);
  B(mag, 0.03, 0.01, 0.048, frame, 0, -0.098, 0.024, -0.25);
  root.add(mag);
  return {
    root,
    parts: { slide, mag },
    muzzle: new THREE.Vector3(0, 0.032, -0.19),
    sight: new THREE.Vector3(0, 0.0565, 0.004),
    front: new THREE.Vector3(0, 0.0585, -0.165),
    leftHand: new THREE.Vector3(-0.022, -0.055, 0.012),
    rightHand: new THREE.Vector3(0, -0.04, 0.015),
    eject: new THREE.Vector3(0.018, 0.04, -0.05),
  };
}

export function buildShotgun() {
  const root = new THREE.Group();
  const blk = mat(0x1f2123, 0.45, 0.6);
  const furn = mat(0x4a4f3a, 0.8, 0.05);
  B(root, 0.05, 0.075, 0.24, blk, 0, 0.035, -0.08);
  cylZ(root, 0.013, 0.52, blk, 0, 0.06, -0.45);
  cylZ(root, 0.014, 0.42, blk, 0, 0.022, -0.4);
  B(root, 0.008, 0.005, 0.5, blk, 0, 0.0755, -0.45);
  // Arpacık direği ve boncuk; gez halkası alıcının üstünde (nişan hattı alıcının üzerinden geçer)
  B(root, 0.004, 0.026, 0.01, blk, 0, 0.087, -0.685);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 6), mat(0xe8d48a, 0.3, 0.7));
  bead.position.set(0, 0.101, -0.685);
  root.add(bead);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0028, 6, 18), blk);
  ring.position.set(0, 0.101, 0.0);
  root.add(ring);
  B(root, 0.004, 0.02, 0.008, blk, 0, 0.082, 0.0);
  B(root, 0.03, 0.006, 0.03, blk, 0, 0.075, 0.0);
  B(root, 0.032, 0.1, 0.045, furn, 0, -0.058, 0.025, -0.3);
  B(root, 0.046, 0.085, 0.26, furn, 0, -0.008, 0.2);
  B(root, 0.05, 0.12, 0.022, blk, 0, -0.02, 0.33);
  B(root, 0.006, 0.028, 0.045, blk, 0, -0.022, -0.03);
  const pump = new THREE.Group();
  pump.position.set(0, 0.022, -0.34);
  B(pump, 0.052, 0.05, 0.16, furn, 0, 0, 0);
  for (let i = 0; i < 4; i++) B(pump, 0.054, 0.052, 0.008, blk, 0, 0, -0.06 + i * 0.04);
  root.add(pump);
  return {
    root,
    parts: { pump },
    muzzle: new THREE.Vector3(0, 0.06, -0.72),
    sight: new THREE.Vector3(0, 0.101, 0.0),
    front: new THREE.Vector3(0, 0.1042, -0.685),
    leftHand: new THREE.Vector3(0, -0.012, -0.34),
    rightHand: new THREE.Vector3(0, -0.035, 0.03),
    eject: new THREE.Vector3(0.03, 0.04, -0.06),
  };
}

// Kompakt hafif makineli (SMG-9 Akrep): katlanır dipçik, refleks nişangah
export function buildSMG() {
  const root = new THREE.Group();
  const poly = mat(0x26282a, 0.65, 0.1);
  const metal = mat(0x1c1e20, 0.45, 0.6);
  const olive = mat(0x5a5f44, 0.8, 0.05);
  B(root, 0.05, 0.068, 0.26, poly, 0, 0.034, -0.085);
  B(root, 0.046, 0.02, 0.2, metal, 0, 0.074, -0.09);
  cylZ(root, 0.021, 0.13, olive, 0, 0.034, -0.27, 10);
  cylZ(root, 0.009, 0.06, metal, 0, 0.034, -0.36, 8);
  B(root, 0.03, 0.1, 0.042, poly, 0, -0.056, 0.022, -0.28);
  B(root, 0.006, 0.026, 0.04, metal, 0, -0.018, -0.03);
  B(root, 0.024, 0.06, 0.03, olive, 0, -0.03, -0.24, 0.15); // el dayanağı
  // Katlanır dipçik: iki çubuk + omuz plakası
  B(root, 0.008, 0.008, 0.22, metal, 0.02, 0.03, 0.13);
  B(root, 0.008, 0.008, 0.22, metal, -0.02, 0.01, 0.13);
  B(root, 0.05, 0.09, 0.014, poly, 0, 0.012, 0.245);
  // Refleks nişangah: açık çerçeve (ayrı parça: eklenti optiği takılınca gizlenir)
  const sy = 0.108;
  const optic = new THREE.Group();
  optic.name = 'optic';
  root.add(optic);
  B(optic, 0.032, 0.012, 0.05, metal, 0, 0.088, -0.06);
  B(optic, 0.004, 0.034, 0.008, metal, -0.02, sy, -0.075);
  B(optic, 0.004, 0.034, 0.008, metal, 0.02, sy, -0.075);
  B(optic, 0.044, 0.004, 0.008, metal, 0, sy + 0.017, -0.075);
  const lens = new THREE.Mesh(
    new THREE.PlaneGeometry(0.036, 0.03),
    new THREE.MeshBasicMaterial({ color: 0x7fb0a0, transparent: true, opacity: 0.12, depthWrite: false })
  );
  lens.position.set(0, sy, -0.075);
  optic.add(lens);
  const mag = new THREE.Group();
  mag.position.set(0, -0.02, -0.1);
  B(mag, 0.028, 0.17, 0.045, poly, 0, -0.08, 0, 0.06);
  root.add(mag);
  const charging = new THREE.Group();
  charging.position.set(0, 0.07, 0.03);
  B(charging, 0.05, 0.01, 0.016, metal, 0, 0, 0);
  root.add(charging);
  return {
    root,
    parts: { mag, charging, optic },
    muzzle: new THREE.Vector3(0, 0.034, -0.39),
    sight: new THREE.Vector3(0, sy, -0.04),
    leftHand: new THREE.Vector3(0, -0.02, -0.25),
    rightHand: new THREE.Vector3(0, -0.035, 0.03),
    eject: new THREE.Vector3(0.028, 0.04, -0.06),
  };
}

// Omuzdan atılan roketatar (RK-7 Yıldırım)
export function buildLauncher() {
  const root = new THREE.Group();
  const tube = mat(0x4f5638, 0.75, 0.2);
  const dark = mat(0x1d1e1c, 0.6, 0.4);
  const wood = mat(0x6a4a2e, 0.8, 0.05);
  cylZ(root, 0.042, 1.0, tube, 0, 0.06, -0.2, 16);
  const venturi = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.046, 0.14, 16, 1, true), mat(0x3c422b, 0.7, 0.3, { side: THREE.DoubleSide }));
  venturi.rotation.x = -Math.PI / 2;
  venturi.position.set(0, 0.06, 0.37);
  root.add(venturi);
  B(root, 0.09, 0.018, 0.36, wood, 0, 0.012, -0.02); // ısı kalkanı
  B(root, 0.032, 0.1, 0.045, dark, 0, -0.056, 0.02, -0.25);
  B(root, 0.03, 0.09, 0.04, dark, 0, -0.04, -0.3, 0.15);
  B(root, 0.006, 0.026, 0.04, dark, 0, -0.012, -0.03);
  // Nişangah tüpün sol üstünde: göz tüpün yanında kalır, arka huni omzun arkasında
  const sy = 0.11;
  const sx = -0.072;
  B(root, 0.04, 0.012, 0.3, dark, sx * 0.55, 0.095, -0.36); // nişangah kızağı
  B(root, 0.026, 0.028, 0.008, dark, sx, sy - 0.012, -0.24);
  B(root, 0.008, 0.012, 0.008, dark, sx - 0.009, sy + 0.004, -0.24);
  B(root, 0.008, 0.012, 0.008, dark, sx + 0.009, sy + 0.004, -0.24);
  B(root, 0.01, 0.026, 0.008, dark, sx, sy - 0.012, -0.5);
  B(root, 0.003, 0.012, 0.005, dark, sx, sy + 0.004, -0.5);
  const warhead = new THREE.Group();
  warhead.position.set(0, 0.06, -0.7);
  const wbody = mat(0x3f5a3a, 0.6, 0.3);
  cylZ(warhead, 0.05, 0.14, wbody, 0, 0, -0.05, 14);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 14), wbody);
  cone.rotation.x = -Math.PI / 2;
  cone.position.set(0, 0, -0.22);
  warhead.add(cone);
  cylZ(warhead, 0.012, 0.05, dark, 0, 0, -0.34, 8);
  cylZ(warhead, 0.022, 0.06, mat(0x9a8a5a, 0.5, 0.6), 0, 0, 0.03, 10);
  root.add(warhead);
  return {
    root,
    parts: { warhead },
    muzzle: new THREE.Vector3(0, 0.06, -0.72),
    sight: new THREE.Vector3(sx, sy + 0.004, -0.24),
    leftHand: new THREE.Vector3(0, -0.035, -0.3),
    rightHand: new THREE.Vector3(0, -0.035, 0.025),
    eject: new THREE.Vector3(0, 0.06, 0.4),
  };
}

// Pompalı nişancı tüfeği (PR-10 Tayfun, Lightning tipi): sekizgen uzun namlu, altında tüp şarjör, ahşap pompa
// ve dipçik, eski tip uzun dürbün (iki halka). Dürbün göz merceği gez noktası; pompa ayrı parça (her atışta çekilir)
export function buildPumpRifle() {
  const root = new THREE.Group();
  const blued = mat(0x22262b, 0.38, 0.75);
  const steel = mat(0x3a3f44, 0.32, 0.8);
  const wood = mat(0x6b4426, 0.62, 0.05);
  const woodDark = mat(0x4a2e18, 0.7, 0.05);
  B(root, 0.036, 0.062, 0.21, blued, 0, 0.034, -0.05); // gövde
  B(root, 0.004, 0.026, 0.06, steel, 0.0185, 0.045, -0.06); // kovan penceresi
  cylZ(root, 0.0105, 0.52, blued, 0, 0.046, -0.41, 8); // sekizgen namlu
  cylZ(root, 0.0125, 0.03, steel, 0, 0.046, -0.66, 8); // namlu ağzı bileziği
  cylZ(root, 0.0085, 0.42, steel, 0, 0.022, -0.37, 10); // tüp şarjör
  cylZ(root, 0.0095, 0.02, blued, 0, 0.022, -0.585, 10); // şarjör kapağı
  B(root, 0.004, 0.012, 0.008, steel, 0, 0.061, -0.645); // arpacık
  B(root, 0.006, 0.03, 0.05, blued, 0, -0.012, -0.012); // tetik korkuluğu
  B(root, 0.004, 0.018, 0.006, steel, 0, -0.006, -0.012); // tetik
  // Dipçik: bilek ve kundak, lastik pabuç
  B(root, 0.03, 0.05, 0.1, wood, 0, -0.005, 0.1, -0.22);
  B(root, 0.038, 0.11, 0.17, wood, 0, -0.035, 0.22, -0.08);
  B(root, 0.04, 0.115, 0.012, mat(0x161616, 0.9, 0), 0, -0.04, 0.31, -0.08);
  // Eski tip dürbün: uzun ince gövde, geniş objektif, göz merceği, iki halka ve ayar kuleleri
  const sy = 0.104;
  cylZ(root, 0.0115, 0.3, blued, 0, sy, -0.12, 18);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.0115, 0.06, 18), blued);
  bell.rotation.x = -Math.PI / 2;
  bell.position.set(0, sy, -0.3);
  root.add(bell);
  cylZ(root, 0.02, 0.03, blued, 0, sy, -0.345, 18);
  cylZ(root, 0.016, 0.05, blued, 0, sy, 0.045, 18);
  const elev = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10), steel); // yükseklik kulesi
  elev.position.set(0, sy + 0.016, -0.12);
  root.add(elev);
  const wind = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10), steel); // yan kule
  wind.rotation.z = Math.PI / 2;
  wind.position.set(0.016, sy, -0.12);
  root.add(wind);
  for (const z of [-0.2, -0.04]) {
    B(root, 0.026, 0.006, 0.014, steel, 0, sy - 0.014, z); // halka
    B(root, 0.012, 0.03, 0.012, steel, 0, sy - 0.034, z); // ayak
  }
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0185, 18), new THREE.MeshBasicMaterial({ color: 0x7a6a3a, transparent: true, opacity: 0.35, depthWrite: false }));
  lens.position.set(0, sy, -0.3605);
  lens.rotation.y = Math.PI;
  root.add(lens);
  // Pompa: kanallı ahşap el kundağı, tüp şarjörün üstünde kayar
  const pump = new THREE.Group();
  pump.position.set(0, 0.024, -0.3);
  B(pump, 0.038, 0.034, 0.17, wood, 0, 0, 0);
  for (let i = 0; i < 6; i++) B(pump, 0.04, 0.036, 0.006, woodDark, 0, 0, -0.07 + i * 0.028);
  root.add(pump);
  return {
    root,
    parts: { pump },
    muzzle: new THREE.Vector3(0, 0.046, -0.68),
    sight: new THREE.Vector3(0, sy, 0.07),
    leftHand: new THREE.Vector3(0, -0.012, -0.3),
    rightHand: new THREE.Vector3(0, -0.035, 0.03),
    eject: new THREE.Vector3(0.022, 0.05, -0.06),
  };
}

// Uçan roket (dünya sahnesi)
export function buildRocket() {
  const g = new THREE.Group();
  const wbody = mat(0x3f5a3a, 0.6, 0.3);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 10), wbody);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 10), wbody);
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = -0.25;
  g.add(cone);
  for (let i = 0; i < 4; i++) {
    const fin = B(g, 0.004, 0.09, 0.08, mat(0x2a2c26, 0.7, 0.3), 0, 0, 0.16);
    fin.rotation.z = (i * Math.PI) / 2;
  }
  return g;
}

// Bıçak (hazır model inmezse): köken sapın ortası, uç -Z, ağız -Y; sap, balçak ve sırtı düz ağız
export function buildKnife() {
  const root = new THREE.Group();
  const steel = mat(0x8c9196, 0.28, 0.85);
  const grip = mat(0x1d1f1c, 0.85, 0.05);
  B(root, 0.024, 0.032, 0.12, grip, 0, 0, 0.01); // sap
  B(root, 0.03, 0.05, 0.008, steel, 0, -0.002, -0.054); // balçak
  B(root, 0.005, 0.03, 0.16, steel, 0, 0.002, -0.138); // ağız
  B(root, 0.004, 0.016, 0.04, steel, 0, 0.004, -0.226, 0.35); // uç
  return {
    root,
    parts: {},
    muzzle: new THREE.Vector3(0, 0.005, -0.24),
    sight: new THREE.Vector3(0, 0, 0),
    leftHand: new THREE.Vector3(0, 0, 0),
    rightHand: new THREE.Vector3(0, 0, 0),
    eject: new THREE.Vector3(0, 0, 0),
  };
}

export function buildWeapon(id) {
  if (id === 'knife') return buildKnife();
  if (id === 'pr10') return buildPumpRifle();
  if (id === 'pistol' || id === 'd50') return buildPistol();
  if (id === 'shotgun') return buildShotgun();
  if (id === 'smg') return buildSMG();
  if (id === 'rpg') return buildLauncher();
  return buildRifle();
}

// Düşman silahları (tek mesh'e birleştirilir). Yerel eksen: köken kabza üstü, namlu -Z.
// Kurgusal, modern çizgili: siyah polimer gövde, koyu metal namlu.
export function buildEnemyGun(kind) {
  const g = new THREE.Group();
  const blk = mat(0x1b1c1e, 0.55, 0.35);
  const metal = mat(0x2f3235, 0.4, 0.7);
  const tan = mat(0x7d6a4e, 0.8, 0.05);
  const olive = mat(0x3d4231, 0.8, 0.1);
  const glass = mat(0x223a3a, 0.15, 0.6);
  const grip = () => B(g, 0.03, 0.1, 0.045, blk, 0, -0.06, 0.03, -0.32);
  if (kind === 'shotgun') {
    // Pompalı: uzun namlu, altında şarjör tüpü ve pompa
    B(g, 0.052, 0.075, 0.26, blk, 0, 0.03, -0.07);
    cylZ(g, 0.013, 0.56, metal, 0, 0.052, -0.47, 8);
    cylZ(g, 0.012, 0.44, blk, 0, 0.018, -0.41, 8);
    B(g, 0.056, 0.05, 0.17, olive, 0, 0.016, -0.37);
    for (let i = 0; i < 4; i++) B(g, 0.058, 0.006, 0.012, blk, 0, 0.016, -0.31 - i * 0.035);
    B(g, 0.01, 0.012, 0.012, metal, 0, 0.066, -0.74); // arpacık
    grip();
    B(g, 0.046, 0.085, 0.24, olive, 0, 0.005, 0.17, 0.08);
    B(g, 0.05, 0.1, 0.025, blk, 0, -0.005, 0.295, 0.08);
  } else if (kind === 'lmg') {
    // Hafif makineli: kalın gövde, delikli namlu ceketi, yan kutu şarjör, taşıma sapı, katlı iki ayak
    B(g, 0.075, 0.1, 0.44, blk, 0, 0.04, -0.12);
    B(g, 0.068, 0.068, 0.24, metal, 0, 0.045, -0.44);
    for (let i = 0; i < 5; i++) B(g, 0.07, 0.02, 0.016, blk, 0, 0.045, -0.35 - i * 0.045);
    cylZ(g, 0.016, 0.3, metal, 0, 0.045, -0.7, 8);
    cylZ(g, 0.022, 0.06, blk, 0, 0.045, -0.86, 8);
    B(g, 0.1, 0.12, 0.14, olive, -0.075, -0.035, -0.11);
    B(g, 0.02, 0.05, 0.16, blk, 0, 0.12, -0.14); // taşıma sapı ayağı
    B(g, 0.02, 0.012, 0.2, blk, 0, 0.15, -0.14);
    grip();
    B(g, 0.05, 0.1, 0.24, blk, 0, 0.02, 0.19);
    B(g, 0.054, 0.12, 0.025, blk, 0, 0.01, 0.315);
    B(g, 0.012, 0.012, 0.22, metal, 0.03, 0.01, -0.62, 0.12, 0, 0);
    B(g, 0.012, 0.012, 0.22, metal, -0.03, 0.01, -0.62, 0.12, 0, 0);
  } else if (kind === 'sniper') {
    // Keskin nişancı: uzun ağır namlu, büyük dürbün, başparmak delikli dipçik, iki ayak
    B(g, 0.052, 0.075, 0.38, blk, 0, 0.03, -0.1);
    B(g, 0.06, 0.06, 0.26, tan, 0, 0.03, -0.4);
    cylZ(g, 0.013, 0.62, metal, 0, 0.045, -0.72, 8);
    cylZ(g, 0.02, 0.07, blk, 0, 0.045, -1.04, 8);
    cylZ(g, 0.021, 0.3, blk, 0, 0.12, -0.1, 10);
    cylZ(g, 0.032, 0.07, blk, 0, 0.12, -0.29, 12);
    cylZ(g, 0.027, 0.05, blk, 0, 0.12, 0.07, 10);
    B(g, 0.05, 0.004, 0.004, glass, 0, 0.12, -0.326);
    B(g, 0.03, 0.05, 0.03, blk, 0, 0.085, -0.02);
    B(g, 0.03, 0.05, 0.03, blk, 0, 0.085, -0.17);
    B(g, 0.025, 0.1, 0.06, blk, 0, -0.07, -0.13); // şarjör
    grip();
    B(g, 0.05, 0.13, 0.3, tan, 0, -0.005, 0.2);
    B(g, 0.055, 0.14, 0.025, blk, 0, -0.01, 0.36);
    B(g, 0.012, 0.012, 0.24, metal, 0.03, 0.0, -0.66, 0.1, 0, 0);
    B(g, 0.012, 0.012, 0.24, metal, -0.03, 0.0, -0.66, 0.1, 0, 0);
  } else {
    // Piyade tüfeği: üst/alt gövde, kavisli şarjör, raylı el kundağı, katlanır dipçik, red dot
    B(g, 0.052, 0.062, 0.3, blk, 0, 0.036, -0.08);
    B(g, 0.046, 0.046, 0.18, blk, 0, -0.01, -0.06);
    B(g, 0.03, 0.09, 0.07, tan, 0, -0.078, -0.12, 0.12);
    B(g, 0.03, 0.08, 0.066, tan, 0, -0.155, -0.105, 0.35);
    grip();
    cylZ(g, 0.015, 0.14, blk, 0, 0.032, 0.12, 8);
    B(g, 0.044, 0.075, 0.15, tan, 0, 0.012, 0.22);
    B(g, 0.05, 0.11, 0.024, blk, 0, 0.0, 0.3);
    B(g, 0.056, 0.056, 0.3, blk, 0, 0.036, -0.38);
    for (let i = 0; i < 6; i++) B(g, 0.058, 0.008, 0.016, metal, 0, 0.066, -0.27 - i * 0.045);
    cylZ(g, 0.01, 0.17, metal, 0, 0.036, -0.6, 8);
    cylZ(g, 0.016, 0.05, blk, 0, 0.036, -0.7, 8);
    B(g, 0.028, 0.06, 0.035, tan, 0, -0.02, -0.44, 0.15); // ön tutamak
    B(g, 0.032, 0.03, 0.06, blk, 0, 0.083, -0.07);
    cylZ(g, 0.018, 0.05, blk, 0, 0.11, -0.07, 10);
    B(g, 0.03, 0.004, 0.004, glass, 0, 0.11, -0.096);
  }
  return g;
}

// Düşman silahında el ve namlu noktaları (silah uzayında). grip/fore: bilek hedefleri (IK),
// stock: dipçik ucu (omuza dayanır), magWell: şarjör yuvası (şarjör değiştirirken sol el buraya gider)
export const ENEMY_GUN_POINTS = {
  rifle: { muzzle: [0, 0.036, -0.73], grip: [0.025, -0.035, 0.1], fore: [-0.035, -0.06, -0.26], magWell: [-0.03, -0.09, -0.1], stock: 0.31 },
  shotgun: { muzzle: [0, 0.052, -0.76], grip: [0.025, -0.035, 0.1], fore: [-0.04, -0.05, -0.26], magWell: [-0.03, -0.03, -0.1], stock: 0.31 },
  lmg: { muzzle: [0, 0.045, -0.89], grip: [0.025, -0.035, 0.1], fore: [-0.05, -0.05, -0.28], magWell: [-0.1, -0.05, -0.1], stock: 0.33 },
  sniper: { muzzle: [0, 0.045, -1.08], grip: [0.025, -0.035, 0.1], fore: [-0.04, -0.05, -0.28], magWell: [-0.03, -0.1, -0.12], stock: 0.37 },
};

// --- Birinci şahıs kollar ---
// Birinci şahıs kollar: kumaş dokulu konik ön kol, katlanmış kol ağzı, eldivenli el (yuvarlatılmış avuç,
// iki boğumlu bükülü dört parmak, başparmak). El parçaları tek geometride birleştirilir (tek çizim çağrısı).
// side: 1 sağ, -1 sol (başparmak iç tarafta)
let fpsArmProp = null;
export function setFpsArmProp(scene) {
  // Kol ağzı açık bir tüp: dirsek kameranın yanından geçerken yakın düzlem kesitinde içi görünür; çift yüzlü kumaş
  // yırtık görünmesin diye
  scene.traverse(o => { if (o.isMesh) { o.geometry.userData.shared = true; o.frustumCulled = false; if (/Fore/.test(o.name)) o.material.side = THREE.DoubleSide; } });
  fpsArmProp = scene;
}
// Kol kumaşının rengi: oyuncunun operatörüne göre (operators.json → sleeve; çarpan, doku korunur)
let armSleeve = 0xffffff;
const sleeveMats = new Map();
export function setArmSleeve(hex) {
  armSleeve = hex;
}
function sleeveMaterial(base) {
  if (armSleeve === 0xffffff) return base;
  const key = `${base.uuid}:${armSleeve}`;
  let m = sleeveMats.get(key);
  if (!m) {
    m = base.clone();
    m.color.multiply(new THREE.Color(armSleeve));
    sleeveMats.set(key, m);
  }
  return m;
}
function naturalArms() {
  const make = (name, side) => {
    const g = new THREE.Group(), hand = new THREE.Group();
    const mesh = fpsArmProp.getObjectByName(`${name}Hand`).clone();
    mesh.scale.fromArray(HAND_VIEW.naturalScale); hand.add(mesh);
    const fore = fpsArmProp.getObjectByName(`${name}Fore`).clone();
    fore.material = sleeveMaterial(fore.material);
    // Kumaş bileğe kadar ulaşır; görünüm animasyonu uzunluğu dirsekten hesaplar.
    fore.geometry = fore.geometry.clone(); fore.geometry.userData.shared = false;
    fore.geometry.computeBoundingBox(); const b = fore.geometry.boundingBox;
    fore.geometry.translate(0, 0, -b.min.z); fore.geometry.scale(1, 1, 1 / (b.max.z - b.min.z));
    g.add(fore, hand); return { g, fore, hand, side, natural: true };
  };
  return { left: make('Left', -1), right: make('Right', 1) };
}
export function buildArms(textures = null) {
  if (fpsArmProp) return naturalArms();
  const sleeveMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x5f6948).multiply(new THREE.Color(armSleeve)), roughness: 0.92, metalness: 0, map: textures?.canvas || null });
  if (sleeveMat.map) {
    sleeveMat.map = sleeveMat.map.clone();
    sleeveMat.map.repeat.set(2, 3);
    sleeveMat.map.needsUpdate = true;
  }
  const gloveMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.05 });
  // Ön kol: z = 0 (dirsek) → 1 (bilek), boyu poseArm'da ölçeklenir
  const foreGeo = new THREE.CylinderGeometry(0.041, 0.054, 1, 14, 1, true);
  foreGeo.rotateX(Math.PI / 2);
  foreGeo.translate(0, 0, 0.5);
  const mk = (side) => {
    const g = new THREE.Group();
    const fore = new THREE.Mesh(foreGeo, sleeveMat);
    g.add(fore);
    const hand = new THREE.Group();
    const parts = new THREE.Group();
    const leather = mat(0x2b2724, 0.58, 0.05);
    const pad = mat(0x3b352f, 0.6, 0.05);
    const cuff = mat(0x4f5739, 0.95, 0);
    // Katlanmış kol ağzı ve eldiven bileği
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14), cuff);
    roll.rotation.x = Math.PI / 2;
    roll.position.z = -0.045;
    parts.add(roll);
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.05, 12), leather);
    wrist.rotation.x = Math.PI / 2;
    wrist.position.z = -0.01;
    parts.add(wrist);
    // Avuç: yuvarlatılmış kutu; üstte (el sırtı, +Y) boğum koruması
    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.032, 0.088, 2, 0.012), leather);
    palm.position.set(0, 0, 0.05);
    parts.add(palm);
    const knuckle = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.012, 0.022, 2, 0.005), pad);
    knuckle.position.set(0, 0.018, 0.084);
    parts.add(knuckle);
    // Parmaklar: kavrama pozu (avuç tarafına, -Y'ye bükülü)
    const seg = (len, r) => {
      const geo = new THREE.CapsuleGeometry(r, len, 3, 8);
      geo.rotateX(Math.PI / 2);
      geo.translate(0, 0, len / 2 + r);
      return geo;
    };
    const lens = [0.03, 0.034, 0.032, 0.026];
    for (let i = 0; i < 4; i++) {
      const x = (-0.027 + i * 0.018) * side;
      const base = new THREE.Group();
      base.position.set(x, 0, 0.092);
      base.rotation.x = 1.05; // boğumdan aşağı bükülür
      const p1 = new THREE.Mesh(seg(lens[i], 0.0085), leather);
      base.add(p1);
      const mid = new THREE.Group();
      mid.position.z = lens[i] + 0.012;
      mid.rotation.x = 1.0;
      mid.add(new THREE.Mesh(seg(lens[i] * 0.8, 0.008), leather));
      base.add(mid);
      parts.add(base);
    }
    // Başparmak: iç yanda, öne ve avuca doğru
    const thumb = new THREE.Group();
    thumb.position.set(-0.04 * side, -0.006, 0.03);
    thumb.rotation.set(0.55, -0.7 * side, 0);
    thumb.add(new THREE.Mesh(seg(0.028, 0.0095), leather));
    const tip = new THREE.Group();
    tip.position.z = 0.04;
    tip.rotation.x = 0.5;
    tip.add(new THREE.Mesh(seg(0.022, 0.009), leather));
    thumb.add(tip);
    parts.add(thumb);
    const merged = mergeGroup(parts, gloveMat);
    hand.add(merged);
    g.add(hand);
    return { g, fore, hand, side };
  };
  return { left: mk(-1), right: mk(1) };
}

// Kolu dirsekten ele yerleştirir. up: el sırtının bakacağı yön ipucu (kamera uzayında); verilmezse yukarı.
// Yön tabanı hem ön kola hem ele uygulanır: kumaş dokusu dönmez, parmaklar kabzaya sarılır.
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _bx = new THREE.Vector3();
const _by = new THREE.Vector3();
const _bm = new THREE.Matrix4();
const UP_DEFAULT = new THREE.Vector3(0, 1, 0);
export function poseArm(arm, elbow, hand, up = UP_DEFAULT, grip = null, gripBlend = 1) {
  _dir.subVectors(hand, elbow);
  const len = _dir.length();
  _dir.divideScalar(len || 1);
  _by.copy(up).addScaledVector(_dir, -up.dot(_dir));
  if (_by.lengthSq() < 1e-6) _by.set(0, 1, 0).addScaledVector(_dir, -_dir.y);
  if (_by.lengthSq() < 1e-6) _by.set(1, 0, 0);
  _by.normalize();
  _bx.crossVectors(_by, _dir);
  _bm.makeBasis(_bx, _by, _dir);
  _q.setFromRotationMatrix(_bm);
  if (grip) {
    // Avuç silahın tutamağına göre döner; dirsek hareketi parmakları nişangâha kaldıramaz.
    _q.slerp(grip, gripBlend);
    arm.hand.quaternion.copy(_q);
    arm.hand.position.copy(hand).addScaledVector(_by.set(0, 0, 1).applyQuaternion(_q), -HAND_VIEW.palmCenter);
    // Ön kolu yeni bileğe bağla: tutuş yönü değişirken eldiven ile kol arasında boşluk kalmasın.
    _dir.copy(arm.hand.position).addScaledVector(_by, -(arm.natural ? HAND_VIEW.naturalCuffBack : HAND_VIEW.cuffBack)).sub(elbow);
    const foreLen = _dir.length();
    _dir.divideScalar(foreLen || 1);
    // Kumaşın dönüşü bileğin anatomik sırtını izler; bağımsız up ekseni bileği burup sivri uç çıkarıyordu.
    if (arm.natural) _by.set(0, 1, 0).applyQuaternion(arm.hand.quaternion);
    else _by.copy(up);
    _by.addScaledVector(_dir, -_by.dot(_dir));
    if (_by.lengthSq() < 1e-6) _by.set(0, 1, 0).addScaledVector(_dir, -_dir.y);
    if (_by.lengthSq() < 1e-6) _by.set(1, 0, 0);
    _by.normalize();
    _bx.crossVectors(_by, _dir);
    arm.fore.position.copy(elbow);
    arm.fore.quaternion.setFromRotationMatrix(_bm.makeBasis(_bx, _by, _dir));
    arm.fore.scale.set(1, 1, Math.max(0.01, foreLen));
    return;
  }
  arm.fore.position.copy(elbow);
  arm.fore.quaternion.copy(_q);
  arm.fore.scale.set(1, 1, Math.max(0.01, len - 0.05));
  arm.hand.position.copy(hand).addScaledVector(_dir, -0.05);
  arm.hand.quaternion.copy(_q);
}

// --- Düşman askeri ---
// Hiyerarşi: root(ayak) > pelvis > [thighL>shinL, thighR>shinR, spine > head, helmet]
const enemyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05 });
const _limbTmp = new THREE.Vector3();

function limbBetween(parent, a, b, t, material) {
  _limbTmp.subVectors(b, a);
  const len = _limbTmp.length();
  const m = B(parent, t, t, len, material, 0, 0, 0);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(_z, _limbTmp.normalize());
  return m;
}

export function buildSoldier(type, colors) {
  const C = colors;
  const uni = mat(C.uniform, 0.95, 0);
  const vest = mat(C.vest, 0.9, 0);
  const skin = mat(C.skin, 0.8, 0);
  const boot = mat(0x2a241e, 0.9, 0);
  const band = mat(C.band, 0.9, 0);
  const glove = mat(0x252320, 0.9, 0);
  const scarf = mat(0x3a352c, 0.95, 0);

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.95;
  root.add(pelvis);

  // Kalça (tek mesh)
  const hipsG = new THREE.Group();
  B(hipsG, 0.34, 0.2, 0.22, uni, 0, 0, 0);
  B(hipsG, 0.36, 0.05, 0.24, vest, 0, 0.08, 0);
  const hips = mergeGroup(hipsG, enemyMat);
  pelvis.add(hips);

  const mkLeg = (side) => {
    const thigh = new THREE.Group();
    thigh.position.set(0.1 * side, -0.06, 0);
    const tg = new THREE.Group();
    B(tg, 0.15, 0.46, 0.17, uni, 0, -0.23, 0);
    B(tg, 0.05, 0.12, 0.1, vest, 0.08 * side, -0.25, 0); // cep
    const tMesh = mergeGroup(tg, enemyMat);
    thigh.add(tMesh);
    const shin = new THREE.Group();
    shin.position.set(0, -0.44, 0);
    const sg = new THREE.Group();
    B(sg, 0.13, 0.42, 0.15, uni, 0, -0.2, 0);
    B(sg, 0.14, 0.12, 0.26, boot, 0, -0.44, -0.04);
    B(sg, 0.14, 0.09, 0.16, vest, 0, -0.02, -0.02); // dizlik
    const sMesh = mergeGroup(sg, enemyMat);
    shin.add(sMesh);
    thigh.add(shin);
    pelvis.add(thigh);
    return { thigh, shin, meshes: [tMesh, sMesh] };
  };
  const legL = mkLeg(-1);
  const legR = mkLeg(1);

  const spine = new THREE.Group();
  spine.position.y = 0.08;
  pelvis.add(spine);
  const sg = new THREE.Group();
  B(sg, 0.4, 0.52, 0.24, uni, 0, 0.26, 0);
  B(sg, 0.44, 0.36, 0.3, vest, 0, 0.3, 0);
  B(sg, 0.1, 0.12, 0.06, vest, -0.12, 0.24, -0.17);
  B(sg, 0.1, 0.12, 0.06, vest, 0.0, 0.24, -0.17);
  B(sg, 0.1, 0.12, 0.06, vest, 0.12, 0.24, -0.17);
  B(sg, 0.3, 0.3, 0.12, vest, 0, 0.3, 0.2); // sırt çantası
  B(sg, 0.13, 0.05, 0.13, band, -0.25, 0.37, 0); // kol bandı
  // Kollar sabit tüfek tutuş pozunda
  const shR = new THREE.Vector3(0.22, 0.45, 0.0);
  const shL = new THREE.Vector3(-0.22, 0.45, 0.0);
  const grip = new THREE.Vector3(0.09, 0.34, -0.14);
  const fore = new THREE.Vector3(0.07, 0.33, -0.52);
  const elR = new THREE.Vector3(0.28, 0.2, -0.04);
  const elL = new THREE.Vector3(-0.13, 0.2, -0.32);
  limbBetween(sg, shR, elR, 0.12, uni);
  limbBetween(sg, elR, grip, 0.105, uni);
  limbBetween(sg, shL, elL, 0.12, uni);
  limbBetween(sg, elL, fore, 0.105, uni);
  B(sg, 0.08, 0.08, 0.1, glove, grip.x, grip.y, grip.z);
  B(sg, 0.08, 0.08, 0.1, glove, fore.x, fore.y, fore.z);
  const gun = buildEnemyGun(ENEMY_GUN_KIND[type] || 'rifle');
  gun.position.copy(grip).add(new THREE.Vector3(0, 0.02, 0.02));
  sg.add(gun);
  const spineMesh = mergeGroup(sg, enemyMat);
  spine.add(spineMesh);

  const head = new THREE.Group();
  head.position.y = 0.56;
  spine.add(head);
  const hg = new THREE.Group();
  B(hg, 0.09, 0.08, 0.09, skin, 0, 0.02, 0); // boyun
  B(hg, 0.19, 0.22, 0.21, skin, 0, 0.14, 0);
  B(hg, 0.2, 0.1, 0.22, scarf, 0, 0.08, -0.005); // yüz örtüsü
  B(hg, 0.16, 0.03, 0.02, mat(0x111111, 0.3, 0.2), 0, 0.17, -0.105); // gözlük
  const headMesh = mergeGroup(hg, enemyMat);
  head.add(headMesh);
  const helmetG = new THREE.Group();
  const hs = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(C.helmet, 0.8, 0.1));
  hs.scale.set(1, 0.9, 1.08);
  helmetG.add(hs);
  B(helmetG, 0.3, 0.02, 0.32, mat(C.helmet, 0.8, 0.1), 0, 0.005, 0);
  const helmet = mergeGroup(helmetG, enemyMat);
  helmet.position.y = 0.2;
  head.add(helmet);

  // Muzzle noktası (spine uzayında): namlu ucu
  const muzzleLocal = new THREE.Vector3(grip.x, grip.y + 0.07, grip.z - (type === 'heavy' ? 0.82 : type === 'sniper' ? 0.9 : 0.72));

  const bodyMeshes = [hips, legL.meshes[0], legL.meshes[1], legR.meshes[0], legR.meshes[1], spineMesh, headMesh, helmet];
  hips.userData.zone = 'torso';
  spineMesh.userData.zone = 'torso';
  headMesh.userData.zone = 'head';
  helmet.userData.zone = 'head';
  for (const m of [...legL.meshes, ...legR.meshes]) m.userData.zone = 'limb';
  for (const m of bodyMeshes) {
    m.castShadow = true;
    m.receiveShadow = false;
  }
  if (C.scale) root.scale.setScalar(C.scale);
  return { root, pelvis, spine, head, helmet, legL, legR, meshes: bodyMeshes, muzzleLocal };
}
export const ENEMY_GUN_KIND = { rifleman: 'rifle', shotgunner: 'shotgun', heavy: 'lmg', sniper: 'sniper', dummy: 'rifle', gunner: 'rifle', aaGunner: 'rifle', allyGunner: 'lmg' };

// --- Görev nesneleri ---
export function buildAAGun() {
  const root = new THREE.Group();
  const olive = mat(0x4f5a3c, 0.8, 0.3);
  const dark = mat(0x2a2d2b, 0.6, 0.5);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.5, 12), olive);
  base.position.y = 0.25;
  root.add(base);
  const turret = new THREE.Group();
  turret.position.y = 0.5;
  root.add(turret);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.4, 12), dark);
  ring.position.y = 0.2;
  turret.add(ring);
  B(turret, 1.4, 0.9, 1.0, olive, 0, 0.85, 0);
  B(turret, 0.08, 0.9, 1.1, olive, 0.75, 1.0, 0);
  B(turret, 0.08, 0.9, 1.1, olive, -0.75, 1.0, 0);
  // Nişancının tuttuğu kumanda kolları (koltuk yok: nişancı taretin arkasında ayakta durur)
  B(turret, 0.7, 0.04, 0.04, dark, 0, 1.05, 0.5);
  for (const sx of [-0.28, 0.28]) B(turret, 0.04, 0.14, 0.04, dark, sx, 0.98, 0.5);
  const guns = new THREE.Group();
  guns.position.set(0, 1.3, -0.1);
  guns.rotation.x = 0.7;
  turret.add(guns);
  for (const sx of [-0.35, 0.35]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.2, 8), dark);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(sx, 0, -1.7);
    guns.add(bar);
    B(guns, 0.3, 0.35, 0.8, olive, sx, 0, -0.1);
  }
  for (let i = 0; i < 3; i++) B(root, 0.5, 0.3, 0.35, mat(0x4d5234, 0.8, 0.2), 1.9, 0.15 + i * 0.3, -0.6 + (i % 2) * 0.1);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  mergeStaticParts(root);
  return { root, turret, guns };
}

// Düşman tankı (Sketchfab modeli gelene kadar prosedürel yer tutucu). Üç hareketli grup: gövde (root),
// taret (Y ekseninde döner), top (X ekseninde eğilir). Her grup tek geometriye birleştirilir (köşe renkli).
// Yerel eksen: burun -Z. points: namlu ağzı ve eş eksenli makineli (top grubunda), nişancı gözü (taret grubunda)
const tankMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.35 });
const tankBurnt = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x2e2a26, roughness: 0.95, metalness: 0.2 });
// Hazır tank (Sketchfab T-90AM, kullanıcı yükledi): taret ve namlu üçgen bölgesiyle ayrılmış (vehicleProps.js);
// tank.js'in beklediği arayüz aynı: { root, turret (Y'de döner), gun (X'te eğilir), meshes, burnt, points }
const tankPropBurnt = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.95, metalness: 0.2 });
function buildTankProp() {
  const v = buildVehicle('t90');
  const meshes = [];
  v.root.traverse((o) => o.isMesh && meshes.push(o));
  return {
    root: v.root,
    turret: v.parts.turret,
    gun: v.parts.gun,
    meshes,
    burnt: tankPropBurnt,
    points: { muzzle: partPoint(v, 'gun', 'muzzle'), coax: partPoint(v, 'gun', 'coax'), sight: partPoint(v, 'turret', 'sight') },
  };
}

export function buildTank(T) {
  if (vehicleReady('t90')) return buildTankProp();
  const root = new THREE.Group();
  const olive = mat(0x59623f, 0.75, 0.3);
  const olive2 = mat(0x4b5436, 0.8, 0.3);
  const sand = mat(0x8a7d5a, 0.85, 0.2); // bozuk kamuflaj lekeleri
  const steel = mat(0x2b2e2f, 0.5, 0.6);
  const rubber = mat(0x1a1a19, 0.95, 0.05);
  const L = T.hullLen;
  const Wd = T.hullWidth;
  const hull = new THREE.Group();
  // Alt gövde, üst gövde, eğimli ön zırh, motor güvertesi
  B(hull, Wd - 1.1, 0.7, L - 0.6, olive2, 0, 0.75, 0);
  B(hull, Wd, 0.55, L - 1.4, olive, 0, 1.35, 0.3);
  B(hull, Wd - 0.1, 0.14, 1.6, olive, 0, 1.18, -L / 2 + 0.95, -0.52);
  B(hull, Wd - 0.2, 0.5, 0.9, olive2, 0, 0.85, -L / 2 + 0.55, 0.85);
  B(hull, Wd - 0.3, 0.12, 2.2, steel, 0, 1.66, L / 2 - 1.3); // motor ızgarası
  for (let i = 0; i < 5; i++) B(hull, Wd - 0.5, 0.03, 0.08, olive2, 0, 1.73, L / 2 - 2.2 + i * 0.4);
  B(hull, 0.5, 0.35, 0.3, steel, -Wd / 2 + 0.5, 1.2, L / 2 - 0.1); // egzoz
  B(hull, 0.5, 0.35, 0.3, steel, Wd / 2 - 0.5, 1.2, L / 2 - 0.1);
  // Paletler: çamurluk, palet kuşağı, yol tekerlekleri, ön avara ve arka zincir dişlisi
  for (const sx of [-1, 1]) {
    const x = sx * (Wd / 2 - 0.35);
    B(hull, 0.72, 0.08, L, olive, x, 1.1, 0); // çamurluk
    B(hull, 0.1, 0.55, L - 1.0, olive2, sx * (Wd / 2 - 0.02), 0.8, 0.1); // yan etek
    B(hull, 0.66, 0.12, L - 0.9, rubber, x, 0.06, 0); // alt palet
    B(hull, 0.66, 0.1, L - 1.2, rubber, x, 1.0, 0); // üst palet
    for (let i = 0; i < 6; i++) {
      const w = new THREE.CylinderGeometry(0.36, 0.36, 0.5, 14);
      w.rotateZ(Math.PI / 2);
      part(hull, w, steel, x, 0.42, -L / 2 + 1.25 + i * ((L - 2.5) / 5));
    }
    for (const [z, r, y] of [[-L / 2 + 0.45, 0.34, 0.6], [L / 2 - 0.45, 0.4, 0.62]]) {
      const w = new THREE.CylinderGeometry(r, r, 0.56, 12);
      w.rotateZ(Math.PI / 2);
      part(hull, w, rubber, x, y, z);
    }
    // Paletin ön ve arka kıvrımı
    B(hull, 0.66, 0.1, 0.9, rubber, x, 0.55, -L / 2 + 0.2, 1.1);
    B(hull, 0.66, 0.1, 0.9, rubber, x, 0.55, L / 2 - 0.2, -1.1);
  }
  // Kamuflaj lekeleri, çeki halatı, yedek yakıt varilleri
  B(hull, 1.0, 0.02, 0.8, sand, -0.6, 1.63, 0.6, 0, 0.3);
  B(hull, 0.7, 0.02, 1.1, sand, 0.9, 1.63, -0.9, 0, -0.4);
  for (const sx of [-0.6, 0.6]) {
    const b = new THREE.CylinderGeometry(0.28, 0.28, 0.9, 12);
    b.rotateZ(Math.PI / 2);
    part(hull, b, olive2, sx, 1.5, L / 2 + 0.1);
  }
  const hullMesh = mergeGroup(hull, tankMat);
  root.add(hullMesh);

  // Taret: altıgen gövde, arka sepet, komutan kapağı, sis havan tüpleri, anten
  const turret = new THREE.Group();
  turret.position.set(0, T.turretY, T.turretZ);
  root.add(turret);
  const tg = new THREE.Group();
  const hex = new THREE.CylinderGeometry(1.35, 1.55, 0.78, 6);
  hex.scale(1, 1, 1.25);
  part(tg, hex, olive, 0, 0.39, 0.1, 0, Math.PI / 6);
  B(tg, 2.0, 0.6, 1.1, olive2, 0, 0.35, 1.75); // sepet
  B(tg, 2.1, 0.08, 1.2, steel, 0, 0.72, 1.75); // sepet ızgarası
  B(tg, 1.2, 0.02, 0.9, sand, -0.4, 0.79, -0.2, 0, 0.5);
  const cup = new THREE.CylinderGeometry(0.42, 0.46, 0.3, 12);
  part(tg, cup, olive2, 0.55, 0.93, 0.45);
  part(tg, new THREE.CylinderGeometry(0.4, 0.4, 0.08, 12), steel, 0.55, 1.12, 0.45);
  for (let i = 0; i < 6; i++) B(tg, 0.12, 0.08, 0.12, steel, 0.55 + Math.cos(i) * 0.36, 1.02, 0.45 + Math.sin(i) * 0.36);
  B(tg, 0.4, 0.1, 0.45, olive2, -0.6, 0.83, 0.5); // yükleyici kapağı
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const tube = new THREE.CylinderGeometry(0.07, 0.07, 0.35, 8);
      tube.rotateX(-1.1);
      part(tg, tube, steel, sx * (1.05 + i * 0.12), 0.7, -0.55 + i * 0.05);
    }
  }
  const ant = new THREE.CylinderGeometry(0.012, 0.02, 2.4, 5);
  part(tg, ant, steel, -0.8, 1.9, 1.9);
  const turretMesh = mergeGroup(tg, tankMat);
  turret.add(turretMesh);

  // Top: kalkan (mantle), namlu, duman tahliye silindiri, namlu freni; yanında eş eksenli makineli
  const gun = new THREE.Group();
  gun.position.set(0, T.gunY, T.gunZ);
  turret.add(gun);
  const gg = new THREE.Group();
  B(gg, 1.1, 0.62, 0.6, olive2, 0, 0, -0.1);
  cylZ(gg, 0.13, T.barrelLen, steel, 0, 0, -T.barrelLen / 2 - 0.3, 14);
  cylZ(gg, 0.2, 0.9, steel, 0, 0, -T.barrelLen * 0.55, 14);
  cylZ(gg, 0.19, 0.45, steel, 0, 0, -T.barrelLen - 0.3, 10);
  cylZ(gg, 0.04, 0.5, steel, T.coaxX, 0.05, -0.55, 8);
  const gunMesh = mergeGroup(gg, tankMat);
  gun.add(gunMesh);

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  const meshes = [hullMesh, turretMesh, gunMesh];
  return {
    root, turret, gun, meshes, burnt: tankBurnt,
    points: {
      muzzle: new THREE.Vector3(0, 0, -T.barrelLen - 0.6),
      coax: new THREE.Vector3(T.coaxX, 0.05, -0.85),
      sight: new THREE.Vector3(0.55, 1.3, 0.45), // komutan kapağı (taret uzayı): görüş ve ışın başlangıcı
    },
  };
}

export function buildBarrel() {
  const g = new THREE.Group();
  const red = mat(0x8e2418, 0.6, 0.35);
  const band = mat(0x2b1f1a, 0.7, 0.4);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14), red);
  body.position.y = 0.45;
  g.add(body);
  for (const y of [0.2, 0.7]) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 14), band);
    r.position.y = y;
    g.add(r);
  }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.02, 14), mat(0xd9a126, 0.6, 0.3));
  top.position.y = 0.905;
  g.add(top);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

export function buildLaptop() {
  const g = new THREE.Group();
  const body = mat(0x2a2c2e, 0.5, 0.4);
  B(g, 0.36, 0.02, 0.25, body, 0, 0.01, 0);
  const lid = new THREE.Group();
  lid.position.set(0, 0.02, 0.12);
  lid.rotation.x = -0.35;
  B(lid, 0.36, 0.24, 0.015, body, 0, 0.12, 0);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.33, 0.21),
    new THREE.MeshStandardMaterial({ color: 0x0a1a12, emissive: 0x3dd68c, emissiveIntensity: 0.9 })
  );
  screen.position.set(0, 0.12, -0.009);
  screen.rotation.y = Math.PI;
  lid.add(screen);
  g.add(lid);
  return { root: g, screen };
}

export function buildAmmoCrate() {
  const g = new THREE.Group();
  const green = mat(0x4a5638, 0.8, 0.15);
  const dark = mat(0x2d3322, 0.8, 0.2);
  B(g, 1.0, 0.45, 0.55, green, 0, 0.225, 0);
  B(g, 1.04, 0.06, 0.59, dark, 0, 0.47, 0);
  B(g, 0.2, 0.08, 0.04, mat(0xc9a227, 0.6, 0.3), 0, 0.3, -0.28);
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

export function buildPouch() {
  const g = new THREE.Group();
  B(g, 0.28, 0.14, 0.18, mat(0x4d5436, 0.9, 0.05), 0, 0.07, 0);
  B(g, 0.3, 0.04, 0.2, mat(0x3a402a, 0.9, 0.05), 0, 0.15, 0);
  B(g, 0.06, 0.04, 0.02, mat(0xc9a227, 0.5, 0.4), 0, 0.1, -0.1);
  return g;
}

export function buildGrenade() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mat(0x3f4a2e, 0.7, 0.2));
  body.scale.set(1, 1.2, 1);
  g.add(body);
  B(g, 0.03, 0.04, 0.03, mat(0x8a8d8f, 0.4, 0.8), 0, 0.06, 0);
  B(g, 0.012, 0.07, 0.02, mat(0x8a8d8f, 0.4, 0.8), 0.022, 0.04, 0);
  return g;
}

// Sis bombası: silindir gövde, üstte fünye; el bombasından ayırt edilsin diye açık gri ve renk bantlı
export function buildSmokeGrenade() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.11, 12), mat(0x8c8f88, 0.6, 0.3));
  g.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0335, 0.0335, 0.018, 12), mat(0xd8d2c0, 0.6, 0.1));
  band.position.y = 0.025;
  g.add(band);
  B(g, 0.022, 0.03, 0.022, mat(0x6d7072, 0.4, 0.8), 0, 0.07, 0);
  B(g, 0.012, 0.06, 0.02, mat(0x6d7072, 0.4, 0.8), 0.02, 0.05, 0);
  return g;
}

// Flaş bombası (çevrim içi): sis bombasıyla aynı silindir, gövde koyu, delikli açık bantlarla ayırt edilir
export function buildFlashGrenade() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 12), mat(0x3a3d40, 0.5, 0.5)));
  const bandMat = mat(0xcfd4d8, 0.4, 0.3);
  for (const y of [-0.025, 0.025]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0315, 0.0315, 0.012, 12), bandMat);
    band.position.y = y;
    g.add(band);
  }
  B(g, 0.022, 0.03, 0.022, mat(0x6d7072, 0.4, 0.8), 0, 0.065, 0);
  B(g, 0.012, 0.06, 0.02, mat(0x6d7072, 0.4, 0.8), 0.02, 0.045, 0);
  return g;
}

export function buildC4() {
  const g = new THREE.Group();
  B(g, 0.22, 0.08, 0.14, mat(0xcfc6a8, 0.9, 0), 0, 0.04, 0);
  B(g, 0.08, 0.03, 0.06, mat(0x222222, 0.6, 0.3), 0, 0.095, 0);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2010 }));
  light.position.set(0.02, 0.115, 0);
  g.add(light);
  return { root: g, light };
}

// Hazır helikopter modeli (Sketchfab, propAssets.json → helicopter). Yüklenince buildHelicopter onu kopyalar;
// yüklenemezse (dosya yok, ağ hatası) aşağıdaki prosedürel helikopter kullanılır
let heliProp = null;
let propEnv = null;
const PROP_ENV_INTENSITY = 0.6; // ortam yansıması: gövde gökyüzünü hafifçe yansıtsın, karanlıkta simsiyah kalmasın
// Modelin burnunun baktığı eksen → oyunda burnu -Z'ye çeviren dönüş
const PROP_YAW = { '+z': Math.PI, '-z': 0, '+x': Math.PI / 2, '-x': -Math.PI / 2 };

function applyPropEnv(m) {
  m.envMap = propEnv;
  m.envMapIntensity = PROP_ENV_INTENSITY;
  m.needsUpdate = true;
}

// Şablonu bir kez hazırla: askerî renk, gölgeler, ortam yansıması (kopyalar malzemeyi paylaşır)
export function setHelicopterProp(scene, info) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const hex = info.tint?.[o.material.name];
    if (hex) o.material.color.set(hex);
    if (propEnv) applyPropEnv(o.material);
  });
  heliProp = { scene, info };
}

export function hasHelicopterProp() {
  return !!heliProp;
}

export function setPropEnvironment(tex) {
  propEnv = tex;
  heliProp?.scene.traverse((o) => o.isMesh && applyPropEnv(o.material));
  for (const p of treeProp?.parts || []) applyPropEnv(p.material);
  for (const p of Object.values(containerProp?.variants || {})) applyPropEnv(p.material);
}

// Ağaç şablonu (Sketchfab çamı): her mesh'i ve model içindeki dönüşümü bir kez çıkarılır; harita ağaçları bunlarla
// InstancedMesh olarak çizilir (world.js → addTree). Yaprak kartları alfa kesmeli, iki yüzlü; geometri sahneler
// arasında paylaşılır (disposeScene atmasın)
let treeProp = null;
export function setTreeProp(scene, info, alphaTest) {
  const parts = [];
  scene.updateMatrixWorld(true);
  // Rüzgâr: ağacın boyuna göre yükseldikçe artan salınım (gövde az, yapraklar çok); örnek konumu evreyi değiştirir
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const foliage = m.alphaTest > 0 || m.transparent;
    if (foliage) {
      m.alphaTest = Math.max(m.alphaTest, alphaTest);
      m.transparent = false;
      m.side = THREE.DoubleSide;
    }
    // Geometri yerel birimi model birimiyle aynı değil (düğüm ölçeği): boy, geometrinin kendi sınırından
    o.geometry.computeBoundingBox();
    const gb = o.geometry.boundingBox;
    addWind(m, foliage ? WIND.treeFoliage : WIND.treeTrunk, gb.min.y, Math.max(1e-3, gb.max.y - gb.min.y));
    if (foliage) addAlphaBoost(m);
    if (propEnv) applyPropEnv(m);
    o.geometry.userData.shared = true;
    parts.push({ geometry: o.geometry, material: m, matrix: o.matrixWorld.clone(), foliage });
  });
  treeProp = parts.length ? { parts, info } : null;
}

export function getTreeProp() {
  return treeProp;
}

// Rüzgâr salınımı (ağaç ve çimen): bütün malzemeler tek zaman uniform'unu paylaşır (main.js her karede günceller).
// Yerel yükseklik oranının karesiyle artan yatay kayma; evre örneğin dünya konumundan (her ağaç ayrı salınır)
const windTime = { value: 0 };
export function updateWind(t) {
  windTime.value = t;
}
export function addWind(material, amp, y0, h) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, r) => {
    prev?.(shader, r);
    shader.uniforms.windTime = windTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float windTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float wk = clamp((transformed.y - (${y0.toFixed(4)})) / ${h.toFixed(4)}, 0.0, 1.0);
          wk *= wk;
          vec3 ip = vec3(0.0);
          #ifdef USE_INSTANCING
            ip = instanceMatrix[3].xyz;
          #endif
          float ph = ip.x * 0.37 + ip.z * 0.23;
          float sw = sin(windTime * ${WIND.speed.toFixed(3)} + ph) + 0.35 * sin(windTime * ${(WIND.speed * 2.7).toFixed(3)} + ph * 1.7);
          transformed.x += sw * wk * ${(amp * h).toFixed(5)};
          transformed.z += cos(windTime * ${(WIND.speed * 0.8).toFixed(3)} + ph) * wk * ${(amp * h * 0.6).toFixed(5)};
        }`
      );
  };
  // Aynı malzeme farklı genlikle iki kez derlenmesin: önbellek anahtarı genliği içerir
  material.customProgramCacheKey = () => `wind${amp}|${y0.toFixed(3)}|${h.toFixed(3)}`;
  material.needsUpdate = true;
}

// Alfa kesmeli yaprak ve çimen: doku küçük katmanına indikçe (uzak, eğik bakış) saydamlık güçlenir (FOLIAGE). Kesme
// eşiği ortalama saydamlığa yakın dokuda küçük katmanlarda bütün kümeler eşiğin altına düşüp kayboluyordu. Katman,
// ekran türevlerinden (dFdx/dFdy) doku boyutuyla hesaplanır; gölge geçişi etkilenmez
export function addAlphaBoost(material) {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, r) => {
    prev?.(shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
      {
        vec2 tuv = vMapUv * vec2(textureSize(map, 0));
        vec2 ddx = dFdx(tuv);
        vec2 ddy = dFdy(tuv);
        float mipLevel = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
        diffuseColor.a *= min(1.0 + mipLevel * ${FOLIAGE.mipBoost.toFixed(3)}, ${FOLIAGE.maxBoost.toFixed(3)});
      }
      #endif`
    );
  };
  material.customProgramCacheKey = () => `${prevKey()}|alphaBoost`;
  material.needsUpdate = true;
}

// Konteyner şablonu (Sketchfab, beş renk çeşidi): her çeşit tek kutu mesh'i; ad oyunun malzeme adıdır (contRed…).
// box: çeşidin model içi dönüşümle sahne uzayındaki sınırı (world.js → buildContainers bunu oyundaki kutuya oturtur)
let containerProp = null;
export function setContainerProp(scene, info) {
  const variants = {};
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh || !info.variants.includes(o.name)) return;
    if (propEnv) applyPropEnv(o.material);
    o.geometry.userData.shared = true;
    variants[o.name] = { geometry: o.geometry, material: o.material, matrix: o.matrixWorld.clone(), box: new THREE.Box3().setFromObject(o) };
  });
  containerProp = Object.keys(variants).length ? { variants, info } : null;
}

export function getContainerProp() {
  return containerProp;
}

// Hazır modelden helikopter: burun -Z, kızaklar y=0'da, gövde (pervaneler hariç) info.length boyunda.
// Pervaneler dönme eksenindeki birer pivota bağlanır (rotor: y ekseni, tail: tailAxis ekseni).
// seat: kalkış kamerasının yeri (sağ kapının hemen dışı; sol kapı için x işareti çevrilir)
function buildHelicopterProp({ scene, info }) {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  const model = scene.clone(true);
  inner.add(model);
  const yaw = PROP_YAW[info.forward] ?? 0;
  inner.rotation.y = yaw;
  root.add(inner);
  const find = (name) => model.getObjectByName(name);
  const rotorRoots = [...info.rotors.main, ...info.rotors.tail].map(find).filter(Boolean);
  const underRotor = (o) => {
    for (let p = o; p; p = p.parent) if (rotorRoots.includes(p)) return true;
    return false;
  };
  const bodyBox = (out) => {
    root.updateMatrixWorld(true);
    out.makeEmpty();
    model.traverse((o) => {
      if (o.isMesh && !underRotor(o)) out.expandByObject(o);
    });
    return out;
  };
  const box = bodyBox(new THREE.Box3());
  const size = box.getSize(new THREE.Vector3());
  inner.scale.setScalar(info.length / Math.max(size.x, size.z));
  bodyBox(box);
  const all = new THREE.Box3().setFromObject(inner);
  const c = box.getCenter(new THREE.Vector3());
  inner.position.set(-c.x, -all.min.y, -c.z);
  root.updateMatrixWorld(true);
  bodyBox(box);
  // Pervane pivotları: ilk düğümün kökeni göbek merkezidir; attach dünya dönüşümünü korur
  const pivot = (names) => {
    const nodes = names.map(find).filter(Boolean);
    const p = new THREE.Group();
    root.add(p);
    if (nodes.length) nodes[0].getWorldPosition(p.position);
    p.updateMatrixWorld(true);
    for (const n of nodes) p.attach(n);
    return p;
  };
  const rotor = pivot(info.rotors.main);
  const tail = pivot(info.rotors.tail);
  // Model yan döndürüldüyse kuyruk pervanesinin x ekseni oyunda z olur
  const quarter = Math.abs(Math.abs(yaw) - Math.PI / 2) < 1e-3;
  const tailAxis = quarter ? { x: 'z', z: 'x' }[info.axes.tail] || info.axes.tail : info.axes.tail;
  // Kapı hizası: kapı düğümleri varsa onların ortası, yoksa gövdenin ön yarısı
  const door = new THREE.Box3();
  for (const name of ['DoorFront', 'DoorRear']) {
    const d = find(name);
    if (d) door.expandByObject(d);
  }
  const dc = door.isEmpty() ? new THREE.Vector3(0, box.min.y + 1.4, box.min.z * 0.3) : door.getCenter(new THREE.Vector3());
  const seat = new THREE.Vector3(box.max.x + 0.3, dc.y + 0.25, dc.z);
  return { root, rotor, tail, tailAxis, seat, prop: true };
}

export function buildHelicopter() {
  if (heliProp) return buildHelicopterProp(heliProp);
  const root = new THREE.Group();
  const body = mat(0x3b4331, 0.7, 0.3);
  const dark = mat(0x1d2019, 0.6, 0.4);
  const glass = mat(0x1a2a30, 0.1, 0.8);
  B(root, 2.6, 2.1, 6.0, body, 0, 1.9, 0);
  B(root, 2.3, 1.6, 1.6, glass, 0, 2.0, -3.3);
  B(root, 2.0, 1.0, 1.2, body, 0, 3.3, 0.4);
  B(root, 0.7, 0.8, 7.5, body, 0, 2.6, 6.6);
  B(root, 0.15, 2.0, 1.2, body, 0, 3.6, 10.0);
  B(root, 2.4, 0.12, 0.8, body, 0, 2.7, 9.6);
  for (const sx of [-1.2, 1.2]) {
    B(root, 0.1, 0.1, 5.2, dark, sx, 0.1, 0);
    B(root, 0.08, 0.8, 0.08, dark, sx, 0.5, -1.6);
    B(root, 0.08, 0.8, 0.08, dark, sx, 0.5, 1.6);
  }
  // Açık yan kapı boşluğu (koyu iç)
  B(root, 2.62, 1.5, 2.0, mat(0x0e100c, 1, 0), 0, 1.8, 0.4);
  const rotor = new THREE.Group();
  rotor.position.set(0, 4.0, 0.3);
  root.add(rotor);
  B(rotor, 0.3, 0.3, 0.3, dark, 0, 0, 0);
  for (let i = 0; i < 4; i++) {
    const blade = B(rotor, 0.35, 0.05, 7.5, dark, 0, 0.1, 0);
    blade.rotation.y = (i * Math.PI) / 2;
    blade.geometry = boxGeo(0.35, 0.05, 7.5);
    blade.position.set(Math.sin((i * Math.PI) / 2) * 3.75, 0.1, Math.cos((i * Math.PI) / 2) * 3.75);
  }
  const tail = new THREE.Group();
  tail.position.set(0.25, 3.5, 10.2);
  root.add(tail);
  for (let i = 0; i < 2; i++) {
    const b = B(tail, 0.05, 1.8, 0.2, dark, 0, 0, 0);
    b.rotation.x = (i * Math.PI) / 2;
  }
  root.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return { root, rotor, tail };
}

// Ağır makineli mevzi silahı ("AM-12 Mevzi Makineli", kurgusal). Kök: mevzi merkezi, zemin seviyesi.
// yaw (Y ekseninde döner) → pitch (X ekseninde yükselir). Kalkan yaw düğümüne bağlı: silahla birlikte döner
// ama namlu kalkınca eğilmez. armor: oyuncu/dost mermisini durduran görünmez kutular (kalkan, gövde).
// points (pitch uzayında): muzzle, gripL/gripR (nişancının elleri; iki kürek tutamak)
export function buildHeavyMG(H) {
  const root = new THREE.Group();
  const steel = mat(0x2c3032, 0.5, 0.65);
  const dark = mat(0x181a1b, 0.55, 0.6);
  const olive = mat(0x4a5238, 0.8, 0.3);
  const brass = mat(0xb08a3a, 0.4, 0.8);
  const h = H.pivotH;
  // Sehpa: orta dikme + üç yayvan ayak
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, h - 0.12, 8), steel);
  post.position.y = (h - 0.12) / 2;
  root.add(post);
  for (const [x, z] of [[-0.55, -0.5], [0.55, -0.5], [0, 0.75]]) {
    const len = Math.hypot(x, z, 0.62);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, len, 6), steel);
    leg.position.set(x / 2, 0.31, z / 2);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-x, 0.62, -z).normalize());
    root.add(leg);
  }
  const yaw = new THREE.Group();
  yaw.position.y = h;
  root.add(yaw);
  B(yaw, 0.26, 0.1, 0.26, steel, 0, -0.08, 0); // döner tabla
  B(yaw, 0.05, 0.22, 0.12, steel, -0.13, 0, 0); // beşik yanakları
  B(yaw, 0.05, 0.22, 0.12, steel, 0.13, 0, 0);
  // Kalkan: ortada namlu için boşluk, iki plaka; hafif geriye yatık
  const S = H.shield;
  const sy = S.y - h + S.h / 2;
  const plateW = (S.w - 0.14) / 2;
  for (const sx of [-1, 1]) B(yaw, plateW, S.h, 0.035, olive, sx * (0.07 + plateW / 2), sy, -S.ahead, 0.12);
  B(yaw, 0.14, S.h * 0.35, 0.035, olive, 0, sy - S.h * 0.32, -S.ahead, 0.12);
  const pitch = new THREE.Group();
  yaw.add(pitch);
  // Gövde, kapak, soğutma ceketi (delikli görünüm için halkalar), namlu, ağız freni
  B(pitch, 0.19, 0.2, 0.78, dark, 0, 0.02, 0.1);
  B(pitch, 0.2, 0.05, 0.5, steel, 0, 0.14, 0.05);
  cylZ(pitch, 0.058, 0.95, steel, 0, 0.02, -0.76, 14);
  for (let i = 0; i < 6; i++) cylZ(pitch, 0.064, 0.03, dark, 0, 0.02, -0.38 - i * 0.15, 14);
  cylZ(pitch, 0.024, 0.34, dark, 0, 0.02, -1.38, 8);
  cylZ(pitch, 0.045, 0.1, steel, 0, 0.02, -1.58, 8);
  // Arka plaka ve iki kürek tutamak
  B(pitch, 0.24, 0.16, 0.04, steel, 0, 0.0, 0.5);
  for (const sx of [-1, 1]) {
    B(pitch, 0.03, 0.03, 0.14, steel, sx * 0.1, -0.02, 0.56);
    B(pitch, 0.035, 0.12, 0.035, dark, sx * 0.1, -0.02, H.gripBack);
  }
  // Gez-arpacık, fişek kutusu, şerit
  B(pitch, 0.02, 0.07, 0.02, steel, 0, 0.1, -1.2);
  B(pitch, 0.05, 0.08, 0.05, steel, 0, 0.19, 0.3);
  B(pitch, 0.2, 0.2, 0.3, olive, -0.22, -0.06, 0.0);
  B(pitch, 0.08, 0.02, 0.16, brass, -0.12, 0.05, 0.0, 0, 0, 0.5);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  // Zırh (görünmez): kalkan yaw ile döner, gövde pitch ile
  const armor = [];
  const shieldBox = new THREE.Mesh(boxGeo(S.w, S.h, 0.08), steel);
  shieldBox.position.set(0, sy, -S.ahead);
  shieldBox.visible = false;
  yaw.add(shieldBox);
  armor.push(shieldBox);
  const bodyBox = new THREE.Mesh(boxGeo(0.22, 0.24, 1.9), steel);
  bodyBox.position.set(0, 0.02, -0.45);
  bodyBox.visible = false;
  pitch.add(bodyBox);
  armor.push(bodyBox);
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  mergeStaticParts(root, armor);
  return { root, yaw, pitch, armor, points: { muzzle: v(0, 0.02, -1.64), gripL: v(-0.1, -0.02, H.gripBack), gripR: v(0.1, -0.02, H.gripBack) } };
}

// Rafineri yakıt pompası (C4 hedefi; uçaksavar yerine). AAGun ile aynı parça adları: turret (motor), guns (boru)
export function buildFuelPump() {
  const root = new THREE.Group();
  const yellow = mat(0xc8962a, 0.6, 0.4);
  const steel = mat(0x7a8084, 0.45, 0.7);
  const dark = mat(0x26292b, 0.6, 0.5);
  const red = mat(0x8e2418, 0.6, 0.35);
  B(root, 3.0, 0.3, 2.0, dark, 0, 0.15, 0); // kızak
  const turret = new THREE.Group();
  turret.position.y = 0.3;
  root.add(turret);
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.3, 14), yellow);
  motor.rotation.z = Math.PI / 2;
  motor.position.set(-0.6, 0.55, 0);
  turret.add(motor);
  for (let i = 0; i < 5; i++) B(turret, 0.04, 1.0, 1.0, yellow, -1.1 + i * 0.25, 0.55, 0); // soğutma kanatları
  B(turret, 0.9, 0.9, 0.9, steel, 0.55, 0.45, 0); // pompa gövdesi
  const guns = new THREE.Group();
  guns.position.set(0.55, 0.9, 0);
  turret.add(guns);
  const pipeV = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 10), steel);
  pipeV.position.y = 0.8;
  guns.add(pipeV);
  cylZ(guns, 0.16, 2.2, steel, 0, 1.55, 0.9, 10);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.04, 6, 16), red);
  wheel.position.set(0, 1.1, -0.3);
  guns.add(wheel);
  // Uyarı şeritleri
  for (let i = 0; i < 4; i++) B(root, 0.3, 0.02, 2.02, i % 2 ? dark : yellow, -1.35 + i * 0.3, 0.31, 0);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  mergeStaticParts(root);
  return { root, turret, guns };
}

// Görev hedefi güç ünitesi (uçaksavar/pompa ile aynı arayüz: root, turret, guns; C4 ile imha edilir):
// 'generator' fabrika jeneratörü (sarı-siyah gövde, radyatör, egzoz, kırmızı uyarı lambası),
// 'reactor' robot üssünün çekirdeği (kafes içinde ışıyan camgöbeği halkalı silindir)
export function buildPowerUnit(kind) {
  const root = new THREE.Group();
  const dark = mat(0x26292b, 0.6, 0.5);
  const steel = mat(0x7a8084, 0.45, 0.7);
  const turret = new THREE.Group();
  root.add(turret);
  const guns = new THREE.Group();
  turret.add(guns);
  if (kind === 'reactor') {
    const glow = new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: 0x3ad8ff, emissiveIntensity: 2.4, roughness: 0.3 });
    B(root, 3.0, 0.35, 3.0, dark, 0, 0.175, 0);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.6, 18), mat(0x1c2a30, 0.25, 0.8));
    core.position.y = 1.65;
    turret.add(core);
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.07, 6, 24), glow);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.75 + i * 0.6;
      turret.add(ring);
    }
    for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) B(root, 0.16, 3.2, 0.16, steel, x, 1.95, z);
    B(root, 2.6, 0.14, 2.6, steel, 0, 3.55, 0);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x2a3438, 0.35, 0.7));
    dome.position.y = 2.95;
    guns.add(dome);
  } else {
    const yellow = mat(0xc8962a, 0.6, 0.4);
    const red = new THREE.MeshStandardMaterial({ color: 0x300808, emissive: 0xff3a24, emissiveIntensity: 2.8 });
    B(root, 3.2, 0.3, 2.0, dark, 0, 0.15, 0); // kızak
    B(turret, 2.6, 1.5, 1.6, yellow, 0, 1.05, 0); // gövde
    for (let i = 0; i < 6; i++) B(turret, 0.06, 1.1, 1.62, dark, -1.0 + i * 0.12, 1.05, 0); // radyatör
    for (let i = 0; i < 5; i++) B(turret, 0.3, 0.02, 1.62, i % 2 ? dark : yellow, 0.3 + i * 0.3, 1.81, 0); // uyarı şeridi
    B(turret, 0.7, 0.5, 1.2, steel, 0.7, 2.05, 0); // kontrol kutusu
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.4, 10), steel);
    stack.position.set(-0.7, 2.4, 0.3);
    guns.add(stack);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 6), red);
    lamp.position.set(0.9, 2.42, 0.4);
    turret.add(lamp);
  }
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { root, turret, guns };
}

export function buildShotgunPickup() {
  const w = buildShotgun();
  w.root.scale.setScalar(1.35);
  return w.root;
}

let municipalityProp = null;
export function setMunicipalityProp(scene) {
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.geometry.userData.shared = true;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      m.side = THREE.DoubleSide;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = 8;
    }
    // Eski bar eşyası yerine belediyenin danışma bankosu kullanılır.
    if (/Wine_Bottle/.test(o.name)) o.visible = false;
  });
  municipalityProp = scene;
}
export function buildMunicipality(x, z) {
  if (!municipalityProp) return null;
  const g = municipalityProp.clone(true); g.scale.set(2, 1, 2); g.position.set(x, -.102425, z);
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 128;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#172b38'; ctx.fillRect(0,0,1024,128);
    ctx.strokeStyle = '#c3b27c'; ctx.lineWidth = 6; ctx.strokeRect(6,6,1012,116);
    ctx.font = 'bold 62px sans-serif'; ctx.fillStyle = '#f2e6c6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('BELEDİYE BAŞKANLIĞI',512,67);
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6,.65), new THREE.MeshStandardMaterial({map:tex,roughness:.72}));
    sign.position.set(0,3.25,4.41); g.add(sign);
  }
  return g;
}
