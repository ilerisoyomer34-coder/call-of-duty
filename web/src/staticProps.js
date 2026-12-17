// Durağan Sketchfab eşyaları (Eğitim Merkezi: hedefler, kum torbası, çadır, kule…). tools/prepare-prop.mjs bunları
// oyun çerçevesine çevirir (ön yüz -Z, taban y 0, x/z ortası orijin, metre), parçaları malzeme başına birleştirir.
// Harita yalnız konum kaydeder (World.addProp); çizim World.finalize'da hücre başına InstancedMesh. Çarpıştırıcılar
// harita kodundaki kutulardır: Node ve sunucu aynı veriyi görür, model inmese de oyun aynı oynar
import * as THREE from 'three';
import PROP_ASSETS from './propAssets.json' with { type: 'json' };
import { RENDER, PROP_DETAIL } from './config.js';
import { lodAvailable, simplifyGeometry } from './lod.js';

const props = new Map(); // kimlik → { parts: [{ geometry, material, matrix }], info }

export const STATIC_PROP_IDS = Object.freeze(Object.keys(PROP_ASSETS).filter((id) => PROP_ASSETS[id].kind === 'static'));

// Yüklenen sahneyi parçalarına ayır (her mesh'in sahne köküne göre matrisi; hazırlıkta çoğu birim matris)
export function setStaticProp(id, scene) {
  scene.updateMatrixWorld(true);
  const parts = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    // Sahne değişince atılmasın (main.disposeScene): aynı geometri sonraki poligon açılışında yeniden kullanılır
    o.geometry.userData.shared = true;
    parts.push({ geometry: o.geometry, material: o.material, matrix: o.matrixWorld.clone() });
  });
  props.set(id, { parts, info: PROP_ASSETS[id] });
}

export function getStaticProp(id) {
  return props.get(id) || null;
}

export function staticPropSize(id) {
  return PROP_ASSETS[id]?.size || null;
}

// Tek kopya (oynayan hedef: açılır-kapanır siluet). Geometri ve malzeme paylaşılır; malzeme değişecekse çağıran kopyalar
export function cloneStaticProp(id) {
  const p = props.get(id);
  if (!p) return null;
  const g = new THREE.Group();
  for (const part of p.parts) {
    const m = new THREE.Mesh(part.geometry, part.material);
    m.matrixAutoUpdate = false;
    m.matrix.copy(part.matrix);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const KEEP = new Set(PROP_DETAIL.keep);

function triCount(geo) {
  return (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
}

// Parçanın sade kopyası (uzak hücreler ve gölge geçişi): şablonda bir kez; sadeleştirici hazır değilse sonra yeniden
// denenir, azaltılamıyorsa (null) hiç
function partLod(part) {
  if (part.lod !== undefined) return part.lod;
  if (!lodAvailable()) return null;
  part.lod = triCount(part.geometry) >= PROP_DETAIL.lodMinTris ? simplifyGeometry(part.geometry, PROP_DETAIL.lod.ratio, PROP_DETAIL.lod.error) : null;
  return part.lod;
}

// Harita örnekleri: eşya × harita hücresi × parça başına bir InstancedMesh (görüş konisi hücre hücre kırpar).
// list: [{ id, x, y, z, yaw, s }]; dönen ağlar sahneye eklenmiş olur. Her hücre ayrıca uzaklık kaydı taşır
// (World.updateDetail): yakında tam model, PROP_DETAIL.lodDist ötesinde sade kopya, çizim uzaklığı ötesinde hiç
export function buildStaticInstances(scene, list) {
  const cell = RENDER.instanceCell;
  const groups = new Map();
  for (const it of list) {
    if (!props.has(it.id)) continue;
    const k = `${it.id}|${Math.floor(it.x / cell)},${Math.floor(it.z / cell)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const meshes = [];
  const cells = [];
  for (const [k, items] of groups) {
    const id = k.split('|')[0];
    const p = props.get(id);
    const size = p.info.size || [1, 1, 1];
    const scale = Math.max(...items.map((it) => it.s || 1));
    // Hücre sınırı: örneklerin konumu ± modelin yatay yarı köşegeni
    const pad = (Math.hypot(size[0], size[2]) / 2) * scale;
    const c = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, parts: [], far: false, shown: true, shadow: true, d: 0 };
    for (const it of items) {
      c.x0 = Math.min(c.x0, it.x - pad);
      c.z0 = Math.min(c.z0, it.z - pad);
      c.x1 = Math.max(c.x1, it.x + pad);
      c.z1 = Math.max(c.z1, it.z + pad);
    }
    c.draw = KEEP.has(id) ? Infinity : Math.max(PROP_DETAIL.drawMin, Math.max(...size) * scale * PROP_DETAIL.drawPerMeter);
    for (const part of p.parts) {
      const mk = (geo) => {
        const mesh = new THREE.InstancedMesh(geo, part.material, items.length);
        items.forEach((it, i) => {
          _q.setFromAxisAngle(_up, it.yaw || 0);
          _s.setScalar(it.s || 1);
          _p.set(it.x, it.y || 0, it.z);
          _m4.compose(_p, _q, _s).multiply(part.matrix);
          mesh.setMatrixAt(i, _m4);
        });
        // Delikli (alphaTest) tel ve kâğıt da gölge düşürür: three.js derinlik geçişi alphaTest'i okur
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.prop = id;
        mesh.computeBoundingSphere();
        scene.add(mesh);
        meshes.push(mesh);
        return mesh;
      };
      const hi = mk(part.geometry);
      const lodGeo = partLod(part);
      const lo = lodGeo ? mk(lodGeo) : null;
      if (lo) {
        lo.visible = false;
        lo.userData.lod = true;
      }
      c.parts.push({ hi, lo, full: part.geometry, lodGeo });
    }
    cells.push(c);
  }
  return { meshes, cells };
}

// Yön: x,z'den hedefe bakan eşyanın dönüşü (ön yüz -Z)
export function faceYaw(x, z, tx, tz) {
  return Math.atan2(-(tx - x), -(tz - z));
}
