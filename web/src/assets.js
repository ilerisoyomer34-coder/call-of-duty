// Harici modeller ve dokular: Blender'dan dışa aktarılan silahlar ve asset kütüphanesinden gelen
// iskeletli asker. Bağımsız sürümde base64 olarak pakete gömülür (tek dosya, çevrimdışı);
// Artifact sürümünde sayfanın yanında yayımlanan dosyalardan okunur. Yüklenemezse prosedürel
// model yerinde kalır, oyun açılmaya devam eder.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import WEAPON_ASSETS from './weaponAssets.json';
import CHARACTER_ASSETS from './characterAssets.json';
import PROP_ASSETS from './propAssets.json';
import GAME_ASSETS from 'virtual:game-assets';
import { warnOnce } from './util.js';

export { WEAPON_ASSETS, CHARACTER_ASSETS, PROP_ASSETS };
const cache = new Map();
const loader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();
const FETCH_TIMEOUT_MS = 20000;
// Donanımın en yüksek anizotropisi (Game kurulurken bildirilir): silah ve asker dokuları eğik açıda keskin kalsın
let maxAniso = 4;
export function setMaxAnisotropy(n) {
  maxAniso = n;
}

function decodeBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

// path: 'assets/weapons/mar556.glb' gibi → ArrayBuffer
export async function readBinary(path) {
  const src = GAME_ASSETS.files[path];
  if (!src) throw new Error(`${path} pakette yok`);
  if (GAME_ASSETS.mode === 'embed') return decodeBase64(src);
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(src, ctl ? { signal: ctl.signal } : undefined);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    // Artifact .glb sunmaz: GLB'ler base64 metin olarak (.glb.txt) yayımlanır
    return src.endsWith('.txt') ? decodeBase64((await res.text()).trim()) : await res.arrayBuffer();
  } finally {
    clearTimeout(timer);
  }
}

function parseGltf(buffer) {
  return new Promise((resolve, reject) => loader.parse(buffer, '', resolve, reject));
}

// Hazır görsel (ör. assets/ui/weapons/<id>.png): pakette varsa <img> adresi, yoksa null
export function assetImageUrl(path) {
  const src = GAME_ASSETS.files[path];
  if (!src) return null;
  if (GAME_ASSETS.mode !== 'embed') return src;
  return `data:${/\.png$/i.test(path) ? 'image/png' : 'image/jpeg'};base64,${src}`;
}

// Doku boyu üst sınırı (px; 0 = sınır yok). Telefonda ve düşük kalitede silah/asker dokuları (2048 px) bu boya
// küçültülerek yüklenir: GPU belleği dörtte bir; küçük ekranda fark görünmez. Bellek dolunca yeni dokular
// yüklenemiyor, yüzeyler kararıyordu
let textureCap = 0;
export function setTextureCap(px) {
  textureCap = px || 0;
}

function capImage(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!textureCap || typeof document === 'undefined' || Math.max(w, h) <= textureCap) return img;
  const k = textureCap / Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// Doku <img> ile yüklenir (blob/fetch gerektirmez): gömülüde data: adresi, Artifact'ta göreli dosya
export function loadTexture(path, { srgb = true, flipY = false } = {}) {
  const src = GAME_ASSETS.files[path];
  if (!src) return Promise.reject(new Error(`${path} pakette yok`));
  const mime = /\.png$/i.test(path) ? 'image/png' : 'image/jpeg';
  const url = GAME_ASSETS.mode === 'embed' ? `data:${mime};base64,${src}` : src;
  return textureLoader.loadAsync(url).then((t) => {
    t.image = capImage(t.image);
    t.flipY = flipY; // glTF UV'leri üstten başlar
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = maxAniso;
    t.needsUpdate = true;
    return t;
  });
}

// Malzeme düzeltmeleri: cam/lens saydam olsun, dürbün içinden görülebilsin
function prepareWeapon(scene) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
    o.frustumCulled = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (/cam|glass|lens/i.test(m.name)) {
        m.transparent = true;
        m.opacity = 0.18;
        m.depthWrite = false;
        m.metalness = 0.2;
        m.roughness = 0.05;
      }
      // Blender'da çok koyu tabanlı metaller ortam yansımasıyla okunur hale gelsin
      m.envMapIntensity = 1.0;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m[k]) m[k].anisotropy = maxAniso;
      if ('transmission' in m) m.transmission = 0;
    }
  });
  return scene;
}

// Ayrı JPEG dokuları malzeme adına göre bağla (Sketchfab silahları: renk, normal, pürüz/metal, ortam gölgesi, ışıma).
// GLB dokusuz gelir (Artifact CSP blob adresine izin vermez); doku inmezse malzeme düz renkte kalır
// Doku önbelleği bütün modeller için ortak: renk çeşitleri (Bora Timi) aynı normal/ORM dokusunu paylaşır,
// her şablon kendi kopyasını yüklese bellekte iki, üç kez dururdu
const texCache = new Map();
async function applyTextureSpec(scene, materials) {
  if (!materials) return;
  const tex = (path, srgb) => {
    if (!path) return Promise.resolve(null);
    const k = `${path}|${srgb}`;
    if (!texCache.has(k)) texCache.set(k, loadTexture(path, { srgb }).catch((e) => (warnOnce(`tex-${path}`, `${path} yüklenemedi (${e.message})`), null)));
    return texCache.get(k);
  };
  const done = new Set();
  const jobs = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const spec = materials[m.name];
    if (!spec || done.has(m)) return;
    done.add(m);
    const tangents = !!o.geometry.attributes.tangent;
    jobs.push(
      Promise.all([tex(spec.map, true), tex(spec.normalMap, false), tex(spec.ormMap, false), tex(spec.aoMap, false), tex(spec.emissiveMap, true)]).then(([map, normalMap, orm, ao, emissive]) => {
        if (map) m.map = map;
        if (normalMap) {
          m.normalMap = normalMap;
          // glTF normal haritası: teğet yoksa three.js türev teğetlerle Y'yi ters okur (GLTFLoader da böyle düzeltir)
          if (!tangents) m.normalScale.y = -Math.abs(m.normalScale.y);
        }
        if (orm) {
          m.roughnessMap = orm; // yeşil kanal
          m.metalnessMap = orm; // mavi kanal
        }
        if (ao) m.aoMap = ao; // kırmızı kanal
        if (emissive) m.emissiveMap = emissive;
        m.needsUpdate = true;
      })
    );
  });
  await Promise.all(jobs);
}

// assetId → Promise<THREE.Group> (her çağrıda bağımsız kopya)
export function loadWeaponAsset(assetId) {
  const key = `weapon:${assetId}`;
  if (!cache.has(key)) {
    const entry = WEAPON_ASSETS[assetId];
    const p = entry
      ? readBinary(entry.file)
          .then(parseGltf)
          .then(async (g) => {
            await applyTextureSpec(g.scene, entry.materials);
            return prepareWeapon(g.scene);
          })
      : Promise.reject(new Error(`${assetId} kaydı yok`));
    cache.set(key, p);
  }
  return cache.get(key).then((scene) => scene.clone(true));
}

export function assetIdFor(weaponData) {
  return weaponData.asset || weaponData.id;
}

// Görünüm modeli için yardımcı noktalar (oyun koordinatları)
export function rigFor(assetId) {
  const r = WEAPON_ASSETS[assetId];
  if (!r) return null;
  const v = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  // Ateşli silah olmayan (bıçak: yalnız uç ve balçak noktası) modelde eksik noktalar kökende: namlu yerine uç
  const p = r.points;
  const o = [0, 0, 0];
  return {
    muzzle: v(p.muzzle || p.tip || o),
    sight: v(p.sight || o),
    leftHand: v(p.leftHand || o),
    eject: v(p.eject || o),
    // Arpacık (isteğe bağlı): gez → arpacık çizgisi nişanda kamera eksenine oturur (viewmodel.js)
    front: p.front ? v(p.front) : null,
    // Sürgülü tüfekte sürgünün dönme ekseni ve kolu (isteğe bağlı): sürgü çekilirken sağ el kola gider
    boltAxis: p.boltAxis ? v(p.boltAxis) : null,
    boltHandle: p.boltHandle ? v(p.boltHandle) : null,
    length: r.length,
  };
}

// İskeletli karakter: { scene, animations } şablonu (kopyalamak için SkeletonUtils.clone kullanılır).
// Dokular malzeme adına göre characterAssets.json'dan bağlanır; doku inmezse model dokusuz kalır.
export function loadCharacterAsset(id) {
  const key = `character:${id}`;
  if (!cache.has(key)) {
    const entry = CHARACTER_ASSETS[id];
    const p = (async () => {
      if (!entry) throw new Error(`${id} kaydı yok`);
      const gltf = await parseGltf(await readBinary(entry.file));
      const texCache = new Map();
      const tex = (path, srgb) => {
        if (!path) return Promise.resolve(null);
        const k = `${path}|${srgb}`;
        if (!texCache.has(k))
          texCache.set(k, loadTexture(path, { srgb }).catch((e) => (warnOnce(`tex-${path}`, `${path} yüklenemedi (${e.message})`), null)));
        return texCache.get(k);
      };
      const jobs = [];
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        const spec = entry.materials[m.name];
        if (!spec) return;
        const tangents = !!o.geometry.attributes.tangent;
        jobs.push(
          Promise.all([tex(spec.map, true), tex(spec.normalMap, false), tex(spec.ormMap, false)]).then(([map, normalMap, orm]) => {
            if (map) {
              m.map = map;
              m.color.setRGB(1, 1, 1);
            }
            if (normalMap) {
              m.normalMap = normalMap;
              // glTF normal haritası: teğet yoksa türev teğetlerle Y ters okunur (GLTFLoader da böyle düzeltir)
              if (!tangents) m.normalScale.y = -Math.abs(m.normalScale.y);
            }
            // glTF pürüz/metal dokusu: yeşil kanal pürüz, mavi metal
            if (orm) {
              m.roughnessMap = orm;
              m.metalnessMap = orm;
            }
            m.needsUpdate = true;
          })
        );
      });
      await Promise.all(jobs);
      return { scene: gltf.scene, animations: gltf.animations };
    })();
    cache.set(key, p);
  }
  return cache.get(key);
}

// Karakterin uzak modeli (tools/prepare-character.mjs → <id>_lod.glb): yalnız ağ geometrileri, ad → geometri.
// Dokular ve malzeme ana modelden gelir (askerin malzemesi paylaşılır, yeni gölgelendirici derlenmez)
export function loadCharacterLod(id) {
  const key = `character-lod:${id}`;
  if (!cache.has(key)) {
    const entry = CHARACTER_ASSETS[id]?.lod;
    cache.set(
      key,
      (async () => {
        if (!entry) throw new Error(`${id} uzak modeli yok`);
        const gltf = await parseGltf(await readBinary(entry.file));
        const geos = new Map();
        gltf.scene.traverse((o) => {
          if (o.isSkinnedMesh) geos.set(o.name, o.geometry);
        });
        return geos;
      })()
    );
  }
  return cache.get(key);
}

// Savaş robotu (tools/prepare-robot.mjs): sert parçalı sahne şablonu, dokular malzeme adına göre ayrı JPEG'lerden
export function loadRobotAsset() {
  const key = 'character:robot';
  if (!cache.has(key)) {
    const entry = CHARACTER_ASSETS.robot;
    cache.set(
      key,
      (async () => {
        if (!entry) throw new Error('robot kaydı yok');
        const gltf = await parseGltf(await readBinary(entry.file));
        await applyTextureSpec(gltf.scene, entry.materials);
        return gltf.scene;
      })()
    );
  }
  return cache.get(key);
}

// Hazır araç/eşya modeli (Sketchfab, tools/prepare-prop.mjs): sahne şablonu. İskelet yok; kopyası
// Object3D.clone ile alınır, malzemeler kopyalar arasında paylaşılır
export function loadPropAsset(id) {
  const key = `prop:${id}`;
  if (!cache.has(key)) {
    const entry = PROP_ASSETS[id];
    cache.set(
      key,
      (async () => {
        if (!entry) throw new Error(`${id} kaydı yok`);
        const gltf = await parseGltf(await readBinary(entry.file));
        await applyTextureSpec(gltf.scene, entry.materials);
        return gltf.scene;
      })()
    );
  }
  return cache.get(key);
}
