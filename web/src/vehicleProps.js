// Kullanıcının yüklediği Sketchfab araçları (SH-60B Seahawk, Tiger, V-22 Osprey, T-90AM, Kiev sınıfı gemi;
// CC BY 4.0, Muhamad Mirza Arrafi). Kaynak modellerde rotor ve taret ayrı düğüm değil (OBJ'den malzemeye göre
// birleştirilmiş), bu yüzden oynayan parçalar açılışta bir kez üçgen bölgesiyle ayrılır (propAssets.json → parts,
// bölgeler modelin özgün biriminde). Şablon bir kez kurulur; her kopya geometri ve malzemeyi paylaşır.
// Çıktı çerçevesi oyununki: burun -Z, yukarı +Y, gövde tabanı y = 0, gövde ortası orijin. Parça dönüş eksenleri
// ('x' yanal, 'y' dikey, 'z' boyuna) bu çerçevededir; tank.js taret Y'de, namluyu X'te döndürür.
import * as THREE from 'three';
import PROP_ASSETS from './propAssets.json' with { type: 'json' };
import { bakeFarProxy } from './lod.js';
import { VEHICLE_PROPS } from './config.js';

const PROP_YAW = { '+z': Math.PI, '-z': 0, '+x': Math.PI / 2, '-x': -Math.PI / 2 };
const templates = new Map(); // id → { root, info, parts: Map(ad → { axis, spin }), points }
const loading = new Map();

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();

export function vehicleInfo(id) {
  return PROP_ASSETS[id] || null;
}

export function vehicleReady(id) {
  return templates.has(id);
}

// Görev başında (main.startMode) gereken araçlar yüklenir; yüklenemezse eski prosedürel model kullanılır.
// load: assets.js → loadPropAsset (burada içe aktarılmaz: models.js'i okuyan Node testleri GLB yükleyicisini görmesin)
export function loadVehicle(id, load) {
  if (templates.has(id)) return Promise.resolve(true);
  if (!PROP_ASSETS[id]) return Promise.resolve(false);
  if (!loading.has(id)) {
    loading.set(
      id,
      load(id)
        .then((scene) => {
          templates.set(id, makeTemplate(scene, PROP_ASSETS[id]));
          return true;
        })
        .catch((err) => {
          console.warn(`[araç] ${id} yüklenemedi: ${err.message}`);
          loading.delete(id);
          return false;
        })
    );
  }
  return loading.get(id);
}

function inRegion(R, p, nodeName) {
  if (R.node) return nodeName === R.node;
  if (R.x && (p.x < R.x[0] || p.x > R.x[1])) return false;
  if (R.y && (p.y < R.y[0] || p.y > R.y[1])) return false;
  if (R.z && (p.z < R.z[0] || p.z > R.z[1])) return false;
  if (R.r) {
    const d = Math.hypot(p.x - R.r.c[0], p.z - R.r.c[1]);
    if (d < (R.r.min ?? 0) || d > (R.r.max ?? Infinity)) return false;
  }
  return true;
}

// Mesh'in glTF düğüm adı (Sketchfab dışa aktarımı: Object_N; mesh ya da ebeveyni taşır)
function nodeNameOf(mesh) {
  for (let o = mesh; o; o = o.parent) if (/^Object_\d+$/.test(o.name)) return o.name;
  return mesh.name;
}

function makeTemplate(scene, info) {
  scene.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  const meshes = [];
  scene.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  // 1) Parçaların üçgenlerini ayır (sıra önemli: önce yazılan parça üçgeni alır)
  const raw = []; // { name, spec, pieces: [{ geometry, material, M }] }
  for (const [name, spec] of Object.entries(info.parts || {})) {
    const pieces = [];
    for (const mesh of meshes) {
      const g = mesh.geometry;
      const pos = g.attributes.position;
      const M = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
      const idx = g.index ? g.index.array : null;
      const n = idx ? idx.length : pos.count;
      const node = nodeNameOf(mesh);
      const keep = [];
      const take = [];
      for (let t = 0; t < n; t += 3) {
        const i0 = idx ? idx[t] : t;
        const i1 = idx ? idx[t + 1] : t + 1;
        const i2 = idx ? idx[t + 2] : t + 2;
        _a.fromBufferAttribute(pos, i0).applyMatrix4(M);
        _b.fromBufferAttribute(pos, i1).applyMatrix4(M);
        _c.fromBufferAttribute(pos, i2).applyMatrix4(M);
        _a.add(_b).add(_c).divideScalar(3);
        const hit = spec.regions.some((R) => inRegion(R, _a, node));
        (hit ? take : keep).push(i0, i1, i2);
      }
      if (!take.length) continue;
      const big = pos.count > 65535;
      const g2 = new THREE.BufferGeometry();
      for (const k in g.attributes) g2.setAttribute(k, g.attributes[k]);
      g2.setIndex(new THREE.BufferAttribute(big ? new Uint32Array(take) : new Uint16Array(take), 1));
      g.setIndex(new THREE.BufferAttribute(big ? new Uint32Array(keep) : new Uint16Array(keep), 1));
      g2.userData.shared = true;
      pieces.push({ geometry: g2, material: mesh.material, M });
    }
    raw.push({ name, spec, pieces });
  }
  // 2) Gövde kutusu (dönen parçalar hariç, taret/namlu dahil) → ölçek, yön, taban
  const box = new THREE.Box3();
  const lenBox = new THREE.Box3();
  const grow = (geo, M) => {
    const pos = geo.attributes.position;
    const idx = geo.index ? geo.index.array : null;
    const n = idx ? idx.length : pos.count;
    for (let t = 0; t < n; t++) {
      _a.fromBufferAttribute(pos, idx ? idx[t] : t).applyMatrix4(M);
      box.expandByPoint(_a);
      if (!info.lengthRegion || inRegion(info.lengthRegion, _a, '')) lenBox.expandByPoint(_a);
    }
  };
  for (const mesh of meshes) {
    if (mesh.geometry.index && mesh.geometry.index.count === 0) continue;
    grow(mesh.geometry, _m.multiplyMatrices(rootInv, mesh.matrixWorld));
  }
  for (const r of raw) if (!r.spec.spin) for (const p of r.pieces) grow(p.geometry, p.M);
  const size = lenBox.getSize(new THREE.Vector3());
  const yaw = PROP_YAW[info.forward] ?? 0;
  const along = info.forward?.includes('x') ? size.x : size.z;
  // Heykel askerlerde boy verilir (yükseklik), araçlarda gövde uzunluğu
  const scale = info.height ? info.height / (box.max.y - box.min.y || 1) : (info.length || along) / (along || 1);
  // inner: modelin özgün uzayı → oyun çerçevesi (yön, ölçek, gövde ortası orijinde, taban y = 0)
  // Yatayda gövdenin ortası (lengthRegion varsa yalnız gövde: tankta namlu ortayı öne kaydırmasın, çarpışma
  // kutuları gövdeyi ortalar); taban bütün modelden
  const center = (info.lengthRegion ? lenBox : box).getCenter(new THREE.Vector3());
  const T = new THREE.Matrix4()
    .makeRotationY(yaw)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  const root = new THREE.Group();
  const inner = new THREE.Group();
  inner.matrixAutoUpdate = false;
  inner.matrix.copy(T).multiply(rootInv);
  inner.add(scene);
  root.add(inner);
  scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.geometry.userData.shared = true;
      // Dünyada ortam yansıması yok: yüksek metallik yüzeyi kapkara yapar (gemilerin adası siyah görünüyordu)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m.metalness > 0.35) m.metalness = 0.35;
        if (m.metalnessMap) m.metalness = Math.min(m.metalness, 0.25);
      }
    }
  });
  // 3) Parça eksenleri (oyun çerçevesinde, merkez göbek); iç içe parçalar ebeveynin yerine göre
  const pivots = new Map();
  const outCenter = (r) => new THREE.Vector3(...r.spec.center).applyMatrix4(T);
  for (const r of raw) {
    const pivot = new THREE.Group();
    pivot.name = `part_${r.name}`;
    pivot.position.copy(outCenter(r));
    pivots.set(r.name, { pivot, r });
  }
  for (const { pivot, r } of pivots.values()) {
    const parent = r.spec.parent && pivots.get(r.spec.parent);
    if (parent) {
      parent.pivot.add(pivot);
      pivot.position.sub(outCenter(parent.r));
    } else root.add(pivot);
  }
  root.updateMatrixWorld(true);
  for (const { pivot, r } of pivots.values()) {
    const inv = new THREE.Matrix4().copy(pivot.matrixWorld).invert();
    for (const p of r.pieces) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.matrix.multiplyMatrices(inv, new THREE.Matrix4().multiplyMatrices(T, p.M));
      mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      pivot.add(mesh);
    }
  }
  // Ölçülen noktalar (tank: namlu ucu namlu uzayında, nişan kapağı taret uzayında)
  const points = {};
  for (const [k, v] of Object.entries(info.points || {})) points[k] = new THREE.Vector3(...v).applyMatrix4(T);
  const finalSize = new THREE.Vector3((box.max.x - box.min.x) * scale, (box.max.y - box.min.y) * scale, (box.max.z - box.min.z) * scale);
  if (yaw % Math.PI) [finalSize.x, finalSize.z] = [finalSize.z, finalSize.x];
  return { root, info, scale, size: finalSize, points, parts: Object.fromEntries(raw.map((r) => [r.name, { axis: r.spec.axis, spin: r.spec.spin || 0, center: outCenter(r) }])) };
}

// Yeni kopya: { root, parts: { ad: Object3D }, rotors: [{ obj, axis, spin }], size, info, points }
// points oyun çerçevesindedir; parçaya göre yerel nokta için partPoint kullanılır
export function buildVehicle(id) {
  const t = templates.get(id);
  if (!t) return null;
  const root = t.root.clone(true);
  const parts = {};
  const rotors = [];
  for (const [name, p] of Object.entries(t.parts)) {
    const obj = root.getObjectByName(`part_${name}`);
    parts[name] = obj;
    if (p.spin) rotors.push({ obj, axis: p.axis, spin: p.spin });
  }
  return { root, parts, rotors, size: t.size, info: t.info, points: t.points, template: t };
}

// Uzak görünüm: tek çizim çağrılı, köşe renkli sade kopya (lod.js → bakeFarProxy). Şablon başına bir kez pişer,
// kopyalar geometriyi ve malzemeyi paylaşır. Kurulamazsa null (tam model kalır)
const farCache = new Map();
export function buildFarVehicle(id) {
  const t = templates.get(id);
  if (!t) return null;
  if (!farCache.has(id)) {
    const geo = bakeFarProxy(t.root, VEHICLE_PROPS.far);
    farCache.set(id, geo && { geo, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1 }) });
    if (geo) farCache.get(id).mat.userData.shared = true;
  }
  const f = farCache.get(id);
  if (!f) return null;
  const mesh = new THREE.Mesh(f.geo, f.mat);
  mesh.name = 'farProxy';
  return mesh;
}

// Oyun çerçevesindeki ölçülmüş noktayı parçanın yerel uzayına çevir (parça dönmeden önce; şablonda dönüş yok)
export function partPoint(v, name, point, out = new THREE.Vector3()) {
  const t = v.template;
  return out.copy(t.points[point]).sub(t.parts[name].center);
}

// Dönen parçaları çevir (rad/sn ölçeğinde hız)
export function spinRotors(v, dt, rate = 28) {
  for (const r of v.rotors) r.obj.rotation[r.axis] += dt * rate * r.spin;
}
