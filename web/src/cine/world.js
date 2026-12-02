// Ara sahne dünyası: gökyüzü, çöl, bilim kurgu koridor ve hangar, brifing odası, uzay, gemi, karakterler.
// Hepsi özgün, kodla üretilir; asker, robot ve helikopter oyunun kendi modelleridir.
import * as THREE from "three";
import { clone as skClone } from "three/addons/utils/SkeletonUtils.js";
import { loadCharacterAsset, loadRobotAsset, loadPropAsset, PROP_ASSETS } from "../assets.js";

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);

// Tohumlu rastgele (sahneler her oynatışta aynı görünsün)
export function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function vnoise(x, y) {
  const h = (i, j) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi),
    b = h(xi + 1, yi),
    c = h(xi, yi + 1),
    d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 4) {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < o; i++) {
    s += a * vnoise(x * f, y * f);
    f *= 2;
    a *= 0.5;
  }
  return s;
}

// ——— Doku üreticileri (canvas) ———
function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 4;
  return t;
}

// Bilim kurgu duvar paneli: altıgen kabartma, oluklar, küçük ışık noktaları
export function panelTexture(tint = "#2a3038", glow = "#4fd7ff") {
  return canvasTex(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = tint;
      g.fillRect(0, 0, w, h);
      const r = seeded(7);
      // büyük paneller
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const x = i * 128,
            y = j * 128;
          const l = 30 + r() * 14;
          g.fillStyle = `hsl(210,8%,${l}%)`;
          g.fillRect(x + 4, y + 4, 120, 120);
          g.strokeStyle = "rgba(0,0,0,.55)";
          g.lineWidth = 3;
          g.strokeRect(x + 4, y + 4, 120, 120);
          g.strokeStyle = "rgba(255,255,255,.08)";
          g.lineWidth = 1;
          g.strokeRect(x + 8, y + 8, 112, 112);
          if (r() < 0.45) {
            // altıgen ızgara
            g.strokeStyle = "rgba(0,0,0,.35)";
            const s = 10;
            for (let yy = 0; yy < 7; yy++)
              for (let xx = 0; xx < 7; xx++) {
                const cx = x + 14 + xx * s * 1.6 + (yy % 2) * s * 0.8,
                  cy = y + 16 + yy * s * 1.4;
                if (cx > x + 118 || cy > y + 118) continue;
                g.beginPath();
                for (let k = 0; k < 6; k++) {
                  const a = (Math.PI / 3) * k + Math.PI / 6;
                  g.lineTo(cx + Math.cos(a) * s * 0.75, cy + Math.sin(a) * s * 0.75);
                }
                g.closePath();
                g.stroke();
              }
          }
          if (r() < 0.3) {
            g.fillStyle = glow;
            g.fillRect(x + 20, y + 100, 30, 4);
          }
        }
      // kir ve çizik
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(0,0,0,${r() * 0.12})`;
        g.fillRect(r() * w, r() * h, r() * 3, r() * 12);
      }
    },
    { repeat: [1, 1] }
  );
}
// Panelin parlak bölgeleri (emissive harita)
export function panelEmissive(glow = "#4fd7ff") {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    const r = seeded(7);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        r();
        if (r() < 0.45) for (let k = 0; k < 49; k++);
        // aynı tohum sırası kaymasın diye yaklaşık; parlak şeritler ayrıca çizilir
      }
    g.fillStyle = glow;
    for (let i = 0; i < 4; i++) g.fillRect(i * 128 + 20, 4 * 128 - 28, 30, 4);
  });
}
export function grateTexture() {
  return canvasTex(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = "#1b1f24";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#3a4048";
      for (let i = 0; i < 16; i++) g.fillRect(0, i * 16, w, 9);
      g.fillStyle = "#0c0e11";
      for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) g.fillRect(j * 32 + 2, i * 16 + 2, 26, 5);
      g.fillStyle = "#555c64";
      g.fillRect(0, 0, 4, h);
      g.fillRect(w - 4, 0, 4, h);
    },
    { repeat: [1, 4] }
  );
}
function hangarFloorTexture() {
  return canvasTex(
    1024,
    1024,
    (g, w, h) => {
      g.fillStyle = "#30353b";
      g.fillRect(0, 0, w, h);
      const r = seeded(3);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 8; j++) {
          g.fillStyle = `hsl(210,6%,${20 + r() * 6}%)`;
          g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
        }
      // iniş pisti işaretleri
      g.strokeStyle = "#e0a52a";
      g.lineWidth = 10;
      g.beginPath();
      g.arc(512, 512, 330, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 6;
      g.setLineDash([40, 30]);
      g.beginPath();
      g.arc(512, 512, 380, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = "#e0a52a";
      g.font = "bold 120px sans-serif";
      g.textAlign = "center";
      g.fillText("P-1", 512, 560);
      for (let i = 0; i < 2000; i++) {
        g.fillStyle = `rgba(0,0,0,${r() * 0.15})`;
        g.fillRect(r() * w, r() * h, r() * 6, r() * 6);
      }
    },
    { repeat: [1, 1] }
  );
}
function screenTexture(color = "#4fd7ff", seed = 1) {
  return canvasTex(512, 320, (g, w, h) => {
    const r = seeded(seed);
    g.fillStyle = "#020a10";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = color;
    g.fillStyle = color;
    g.globalAlpha = 0.9;
    g.lineWidth = 2;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.font = "bold 22px monospace";
    g.fillText("ALFA · KOMUTA AĞI", 24, 42);
    g.globalAlpha = 0.6;
    for (let i = 0; i < 9; i++) g.fillRect(24, 70 + i * 22, 80 + r() * 220, 8);
    g.beginPath();
    g.moveTo(330, 260);
    for (let i = 0; i < 16; i++) g.lineTo(330 + i * 10, 260 - r() * 150);
    g.stroke();
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(410, 110, 50, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(410, 110);
    g.lineTo(450, 80);
    g.stroke();
  });
}
function planetTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = x / w,
          v = y / h;
        const n = fbm(u * 8 + Math.sin(v * 3), v * 8, 5);
        const lat = Math.abs(v - 0.5) * 2;
        let r, gg, b;
        if (lat > 0.9 + (fbm(u * 20, v * 4, 3) - 0.5) * 0.12) [r, gg, b] = [215, 224, 234];
        else if (n > 0.56) {
          const m = Math.min(1, (n - 0.56) * 5);
          [r, gg, b] = [52 + m * 70, 78 + m * 30, 40 + m * 15];
          if (lat < 0.4 && n > 0.62) [r, gg, b] = [150, 118, 78];
        } else [r, gg, b] = [8 + n * 20, 28 + n * 50, 70 + n * 90];
        // bulutlar: ayrı gürültü, ince ve yırtık
        const cl = fbm(u * 14 + 40, v * 22, 5);
        const ca = Math.max(0, (cl - 0.55) * 3.2) * 0.85;
        r = r + (240 - r) * ca;
        gg = gg + (244 - gg) * ca;
        b = b + (250 - b) * ca;
        const i = (y * w + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = gg;
        img.data[i + 2] = b;
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
  });
}
export function glowSprite(color = "#ffb050") {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    const c = new THREE.Color(color);
    const s = `${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0}`;
    gr.addColorStop(0, `rgba(255,255,255,1)`);
    gr.addColorStop(0.15, `rgba(${s},0.9)`);
    gr.addColorStop(0.5, `rgba(${s},0.25)`);
    gr.addColorStop(1, `rgba(${s},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}
function smokeSprite() {
  return canvasTex(128, 128, (g) => {
    const r = seeded(5);
    for (let i = 0; i < 30; i++) {
      const x = 64 + (r() - 0.5) * 50,
        y = 64 + (r() - 0.5) * 50,
        rad = 18 + r() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, "rgba(255,255,255,.18)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    }
  });
}

// ——— Gökyüzü ———
export function makeSky({ zenith = "#2a3a5a", horizon = "#e8a060", ground = "#4a3a2a", sunDir = V(0.3, 0.15, -1), sunColor = "#ffd29a", sunSize = 0.9995, stars = 0 } = {}) {
  const geo = new THREE.SphereGeometry(900, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zen: { value: new THREE.Color(zenith) },
      hor: { value: new THREE.Color(horizon) },
      gnd: { value: new THREE.Color(ground) },
      sun: { value: sunDir.clone().normalize() },
      sunC: { value: new THREE.Color(sunColor) },
      sunS: { value: sunSize },
      stars: { value: stars },
    },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 zen,hor,gnd,sunC,sun; uniform float sunS,stars; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453); }
      void main(){ vec3 d=normalize(vD); float y=d.y;
        vec3 c = y>0. ? mix(hor,zen,pow(clamp(y,0.,1.),0.55)) : mix(hor,gnd,pow(clamp(-y*3.,0.,1.),0.6));
        float sd = max(dot(d,normalize(sun)),0.);
        c += sunC*pow(sd,8.)*0.45 + sunC*pow(sd,64.)*0.6;
        c += sunC*smoothstep(sunS,sunS+0.0004,sd)*3.;
        if(stars>0. && y>0.){ vec3 q=floor(d*420.); float s=h(q); c += vec3(step(0.9975,s))*stars*smoothstep(0.,0.3,y)*(0.5+0.5*h(q+1.)); }
        gl_FragColor=vec4(c,1.); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

// ——— Çöl vadisi ———
export function makeDesert({ size = 600, color = "#b48a5a", dark = "#6b4a2e", seed = 2 } = {}) {
  const grp = new THREE.Group();
  const geo = new THREE.PlaneGeometry(size, size, 160, 160);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cols = [];
  const c1 = new THREE.Color(color),
    c2 = new THREE.Color(dark),
    tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const d = Math.hypot(x, z);
    // vadi: ortası düz, kenarlar yükselir
    let y = fbm(x * 0.02 + seed, z * 0.02, 4) * 6 - 3;
    y += Math.max(0, Math.abs(x) - 40) * 0.12 * (0.6 + fbm(x * 0.01, z * 0.01));
    y += Math.max(0, d - 200) * 0.25;
    pos.setY(i, y);
    tmp.copy(c1).lerp(c2, Math.min(1, Math.max(0, fbm(x * 0.05, z * 0.05 + 9, 3) * 1.2 - 0.2 + y * 0.01)));
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  ground.receiveShadow = true;
  grp.add(ground);
  // uzak kızıl kayalık sırtlar
  const r = seeded(seed + 10);
  const rockM = new THREE.MeshStandardMaterial({ color: "#8a5236", roughness: 1, flatShading: true });
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = 150 + r() * 160;
    const h = 20 + r() * 50;
    const g = new THREE.CylinderGeometry(8 + r() * 20, 18 + r() * 30, h, 7, 3);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) * (0.8 + r() * 0.4));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rockM);
    m.position.set(Math.cos(a) * d, h / 2 - 4, Math.sin(a) * d);
    m.rotation.y = r() * 6;
    grp.add(m);
  }
  // kaya ve çalı
  const stoneM = new THREE.MeshStandardMaterial({ color: "#7d6650", roughness: 1, flatShading: true });
  for (let i = 0; i < 120; i++) {
    const s = 0.3 + r() * 1.6;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), stoneM);
    const x = (r() - 0.5) * 160,
      z = (r() - 0.5) * 220;
    m.position.set(x, heightAt(x, z, seed) + s * 0.3, z);
    m.rotation.set(r() * 3, r() * 3, r() * 3);
    m.castShadow = true;
    grp.add(m);
  }
  grp.userData.height = (x, z) => heightAt(x, z, seed);
  return grp;
}
export function heightAt(x, z, seed = 2) {
  const d = Math.hypot(x, z);
  let y = fbm(x * 0.02 + seed, z * 0.02, 4) * 6 - 3;
  y += Math.max(0, Math.abs(x) - 40) * 0.12 * (0.6 + fbm(x * 0.01, z * 0.01));
  y += Math.max(0, d - 200) * 0.25;
  return y;
}

// ——— Bilim kurgu koridor: sekizgen kesitli modüller, kaburgalar, ışık şeritleri ———
export function makeCorridor({ segments = 12, len = 4, width = 6, height = 5, glow = "#4fd7ff", tint = "#2a3038" } = {}) {
  const grp = new THREE.Group();
  const panel = panelTexture(tint, glow);
  panel.repeat.set(1, 1);
  const wallM = new THREE.MeshStandardMaterial({ map: panel, roughness: 0.55, metalness: 0.6, color: "#c8d0d8" });
  const floorT = grateTexture();
  const floorM = new THREE.MeshStandardMaterial({ map: floorT, roughness: 0.7, metalness: 0.7 });
  const ribM = new THREE.MeshStandardMaterial({ color: "#3b424b", roughness: 0.4, metalness: 0.85 });
  const lightM = new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color(glow), emissiveIntensity: 3 });
  const warmM = new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color("#ff9a3a"), emissiveIntensity: 2.2 });
  // sekizgen kesit noktaları (yerden saat yönünde)
  const w = width / 2,
    h = height,
    c = 1.2;
  const pts = [
    [-w + c, 0],
    [w - c, 0],
    [w, c],
    [w, h - c],
    [w - c, h],
    [-w + c, h],
    [-w, h - c],
    [-w, c],
  ];
  const total = segments * len;
  for (let s = 0; s < segments; s++) {
    const z0 = -s * len;
    // yüzeyler
    for (let k = 0; k < 8; k++) {
      const a = pts[k],
        b = pts[(k + 1) % 8];
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const g = new THREE.PlaneGeometry(seg, len);
      const m = new THREE.Mesh(g, k === 0 ? floorM : wallM);
      const mx = (a[0] + b[0]) / 2,
        my = (a[1] + b[1]) / 2;
      m.position.set(mx, my, z0 - len / 2);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      m.rotation.order = "YXZ";
      // düzlemi kesit çizgisine hizala, normal içeri baksın
      m.rotation.set(0, 0, 0);
      m.lookAt(mx - Math.sin(ang) * -1, my + Math.cos(ang) * 1, z0 - len / 2);
      m.rotateX(0);
      const q = new THREE.Quaternion();
      const nrm = V(-(b[1] - a[1]), b[0] - a[0], 0).normalize(); // içe bakan normal
      const tang = V(b[0] - a[0], b[1] - a[1], 0).normalize();
      const mtx = new THREE.Matrix4().makeBasis(tang, V(0, 0, 1).cross(tang).normalize().multiplyScalar(0).add(V(0, 0, -1)), nrm);
      // basis: x=tang, y=-z (koridor boyu), z=normal
      const yAxis = nrm.clone().cross(tang).normalize();
      mtx.makeBasis(tang, yAxis, nrm);
      q.setFromRotationMatrix(mtx);
      m.quaternion.copy(q);
      m.receiveShadow = true;
      grp.add(m);
    }
    // kaburga çerçevesi
    const rib = new THREE.Group();
    for (let k = 0; k < 8; k++) {
      const a = pts[k],
        b = pts[(k + 1) % 8];
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bx = new THREE.Mesh(new THREE.BoxGeometry(seg + 0.25, 0.32, 0.45), ribM);
      bx.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
      bx.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
      // içe doğru biraz çıkıntı
      const nrm = V(-(b[1] - a[1]), b[0] - a[0], 0).normalize();
      bx.position.addScaledVector(nrm, 0.12);
      rib.add(bx);
    }
    rib.position.z = z0;
    grp.add(rib);
    // ışık şeritleri: tavan köşeleri ve yer kenarı
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len * 0.8), lightM);
      strip.position.set(side * (w - c * 0.5 - 0.05), h - c * 0.5 - 0.05, z0 - len / 2);
      grp.add(strip);
      const low = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, len * 0.7), s % 3 === 1 ? warmM : lightM);
      low.position.set(side * (w - c * 0.3), c * 0.35, z0 - len / 2);
      grp.add(low);
    }
    if (s % 2 === 0) {
      const pl = new THREE.PointLight(glow, 6, 9, 1.6);
      pl.position.set(0, h - 0.6, z0 - len / 2);
      grp.add(pl);
    }
  }
  // sonda sürgülü kapı
  const door = makeDoor(width, height, glow);
  door.position.z = -total;
  grp.add(door);
  grp.userData.door = door;
  grp.userData.length = total;
  return grp;
}

export function makeDoor(width = 6, height = 5, glow = "#4fd7ff") {
  const grp = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: "#4a525c", roughness: 0.35, metalness: 0.85 });
  const stripe = new THREE.MeshStandardMaterial({ color: "#d39a22", roughness: 0.6 });
  const lm = new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color(glow), emissiveIntensity: 3 });
  const halves = [];
  for (const side of [-1, 1]) {
    const h = new THREE.Group();
    const p = new THREE.Mesh(new THREE.BoxGeometry(width / 2, height, 0.4), m);
    p.position.x = (side * width) / 4;
    h.add(p);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(width / 2 - 0.4, 0.18, 0.05), stripe);
      s.position.set((side * width) / 4, 0.8 + i * 0.75, 0.22);
      s.rotation.z = side * 0.5;
      h.add(s);
    }
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, height * 0.8, 0.06), lm);
    l.position.set(side * 0.06, height / 2, 0.23);
    h.add(l);
    p.position.y = height / 2;
    grp.add(h);
    halves.push({ g: h, side });
  }
  grp.userData.open = (k) => {
    for (const { g, side } of halves) g.position.x = side * k * (width / 2 + 0.1);
  };
  return grp;
}

// ——— Hangar: büyük kapalı alan, uçta açılan dev kapı ———
export function makeHangar({ w = 70, h = 32, d = 140, glow = "#4fd7ff" } = {}) {
  const grp = new THREE.Group();
  const wallT = panelTexture("#262b31", glow);
  wallT.repeat.set(8, 3);
  const wallM = new THREE.MeshStandardMaterial({ map: wallT, roughness: 0.6, metalness: 0.6, color: "#aab4bd", side: THREE.DoubleSide });
  // Duvarlar ayrı düzlemler: arka duvar dev kapının çevresindeki çerçeve olur, kapı açılınca dışarısı görünür
  const shell = new THREE.Group();
  const side = (geo, pos, rot) => {
    const m = new THREE.Mesh(geo, wallM);
    m.position.copy(pos);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.receiveShadow = true;
    shell.add(m);
  };
  side(new THREE.PlaneGeometry(d, h), V(-w / 2, h / 2, -d / 2), [0, Math.PI / 2, 0]);
  side(new THREE.PlaneGeometry(d, h), V(w / 2, h / 2, -d / 2), [0, -Math.PI / 2, 0]);
  side(new THREE.PlaneGeometry(w, d), V(0, h, -d / 2), [Math.PI / 2, 0, 0]);
  // ön duvar: ortasında 6×5 m'lik koridor ağzı
  const ow = 6,
    oh = 5;
  side(new THREE.PlaneGeometry((w - ow) / 2, h), V(-(w + ow) / 4, h / 2, 0), [0, Math.PI, 0]);
  side(new THREE.PlaneGeometry((w - ow) / 2, h), V((w + ow) / 4, h / 2, 0), [0, Math.PI, 0]);
  side(new THREE.PlaneGeometry(ow, h - oh), V(0, oh + (h - oh) / 2, 0), [0, Math.PI, 0]);
  // arka çerçeve: yalnız kapının üstündeki kuşak
  side(new THREE.PlaneGeometry(w, 2.2), V(0, h - 1.1, -d), [0, 0, 0]);
  grp.add(shell);
  const floorT = hangarFloorTexture();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: floorT, roughness: 0.55, metalness: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.02, -d / 2);
  floor.receiveShadow = true;
  floorT.repeat.set(1, 2);
  floorT.wrapS = floorT.wrapT = THREE.RepeatWrapping;
  grp.add(floor);
  // çatı kirişleri ve ışık bantları
  const beamM = new THREE.MeshStandardMaterial({ color: "#353c45", metalness: 0.8, roughness: 0.4 });
  const lightM = new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color("#dff4ff"), emissiveIntensity: 2.2 });
  for (let z = -6; z > -d; z -= 12) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, 1.2), beamM);
    b.position.set(0, h - 1.6, z);
    grp.add(b);
    const l = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.15, 0.5), lightM);
    l.position.set(0, h - 2.4, z);
    grp.add(l);
    for (const s of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.6, h, 1.6), beamM);
      col.position.set(s * (w / 2 - 0.8), h / 2, z);
      grp.add(col);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.1, h * 0.6, 0.1), new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color(glow), emissiveIntensity: 2.5 }));
      gl.position.set(s * (w / 2 - 1.7), h * 0.4, z);
      grp.add(gl);
    }
  }
  // asma yürüme yolları
  const cat = new THREE.MeshStandardMaterial({ color: "#2b3036", metalness: 0.8, roughness: 0.5 });
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, d * 0.9), cat);
    c.position.set(s * (w / 2 - 3), 9, -d / 2);
    grp.add(c);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, d * 0.9), cat);
    rail.position.set(s * (w / 2 - 5), 9.7, -d / 2);
    grp.add(rail);
  }
  // konteyner ve yakıt tankları
  const r = seeded(21);
  const cm = [new THREE.MeshStandardMaterial({ color: "#5a6b4a", roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: "#7a4b2a", roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: "#3a4a5a", roughness: 0.8 })];
  for (let i = 0; i < 18; i++) {
    const s = r() < 0.5 ? -1 : 1;
    const bx = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 6), cm[i % 3]);
    bx.position.set(s * (w / 2 - 6 - r() * 6), 1.3 + (r() < 0.25 ? 2.6 : 0), -10 - r() * (d - 30));
    bx.rotation.y = (r() - 0.5) * 0.3;
    bx.castShadow = bx.receiveShadow = true;
    grp.add(bx);
  }
  // dev bölme kapısı (arka duvar): iki kanat yukarı/aşağı değil, yanlara açılır
  const bay = new THREE.Group();
  const bayM = new THREE.MeshStandardMaterial({ color: "#3e464f", metalness: 0.8, roughness: 0.45 });
  const halves = [];
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w / 2, h - 2, 1.5), bayM);
    p.position.set((s * w) / 4, (h - 2) / 2, 0);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, h - 3, 1.6), new THREE.MeshStandardMaterial({ color: "#d39a22" }));
    stripe.position.set((s * w) / 4 - s * (w / 4 - 0.4), (h - 2) / 2, 0);
    const g = new THREE.Group();
    g.add(p, stripe);
    bay.add(g);
    halves.push({ g, s });
  }
  bay.position.z = -d + 0.8;
  grp.add(bay);
  grp.userData.openBay = (k) => {
    for (const { g, s } of halves) g.position.x = s * k * (w / 2);
  };
  // dışarı açılan gökyüzü (kapının ardında) — duvarı kapı açıkken görünmez yapmak için arka yüz delik
  grp.userData.shell = shell;
  // ışıklar
  const hemi = new THREE.HemisphereLight("#cfe6ff", "#20242a", 0.9);
  grp.add(hemi);
  for (let z = -15; z > -d; z -= 30) {
    const sl = new THREE.SpotLight("#e8f4ff", 420, 60, 0.8, 0.5, 1.5);
    sl.position.set(0, h - 3, z);
    sl.target.position.set(0, 0, z);
    grp.add(sl, sl.target);
  }
  return grp;
}

// ——— Brifing odası: yuvarlak holo masa ———
export function makeBriefing({ glow = "#4fd7ff" } = {}) {
  const grp = new THREE.Group();
  const wallT = panelTexture("#1f242a", glow);
  wallT.repeat.set(4, 1);
  const room = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 7, 12, 1, true), new THREE.MeshStandardMaterial({ map: wallT, side: THREE.BackSide, metalness: 0.6, roughness: 0.5, color: "#99a3ad" }));
  room.position.y = 3.5;
  grp.add(room);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 12), new THREE.MeshStandardMaterial({ map: grateTexture(), metalness: 0.7, roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2;
  grp.add(floor);
  const ceil = new THREE.Mesh(new THREE.CircleGeometry(12, 12), new THREE.MeshStandardMaterial({ color: "#14181c", side: THREE.BackSide }));
  ceil.rotation.x = -Math.PI / 2;
  ceil.position.y = 7;
  grp.add(ceil);
  // masa
  const tableM = new THREE.MeshStandardMaterial({ color: "#2b3138", metalness: 0.85, roughness: 0.35 });
  const table = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.2, 1, 24), tableM);
  table.position.y = 0.5;
  grp.add(table);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.05, 8, 64), new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color(glow), emissiveIntensity: 3 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.02;
  grp.add(ring);
  // hologram: tel kafes arazi + dönen gezegen + yörünge
  const holo = new THREE.Group();
  const hm = new THREE.MeshBasicMaterial({ color: glow, wireframe: true, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false });
  const terrain = new THREE.PlaneGeometry(3.6, 3.6, 28, 28);
  terrain.rotateX(-Math.PI / 2);
  const tp = terrain.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setY(i, fbm(tp.getX(i) * 0.9, tp.getZ(i) * 0.9, 3) * 0.7 * Math.max(0, 1 - Math.hypot(tp.getX(i), tp.getZ(i)) / 1.9));
  const ter = new THREE.Mesh(terrain, hm);
  ter.position.y = 1.15;
  holo.add(ter);
  const planet = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 2), hm.clone());
  planet.position.y = 2.6;
  holo.add(planet);
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.01, 6, 80), hm.clone());
  orbit.position.y = 2.6;
  orbit.rotation.x = 1.2;
  holo.add(orbit);
  const blip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: "#ff5040" }));
  holo.add(blip);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 2.4, 32, 1, true), new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.025, blending: THREE.AdditiveBlending, side: THREE.FrontSide, depthWrite: false }));
  beam.position.y = 2.2;
  holo.add(beam);
  grp.add(holo);
  const hl = new THREE.PointLight(glow, 5, 10, 1.4);
  hl.position.y = 2.4;
  grp.add(hl);
  // duvar ekranları
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45 + Math.PI;
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2), new THREE.MeshBasicMaterial({ map: screenTexture(i === 2 ? "#ff6a3a" : glow, i + 1) }));
    sc.position.set(Math.sin(a) * 11.5, 3.4, Math.cos(a) * 11.5);
    sc.lookAt(0, 3.4, 0);
    grp.add(sc);
  }
  grp.add(new THREE.HemisphereLight("#5a7a9a", "#101418", 0.5));
  const key = new THREE.SpotLight("#ffd8a8", 60, 30, 0.6, 0.6, 1.2);
  key.position.set(4, 6.5, 4);
  key.target.position.set(0, 1, 0);
  grp.add(key, key.target);
  grp.userData.update = (t) => {
    planet.rotation.y = t * 0.4;
    orbit.rotation.z = t * 0.3;
    blip.position.set(Math.cos(t * 0.8) * 0.95, 2.6 + Math.sin(t * 0.8) * 0.95 * Math.cos(1.2), Math.sin(t * 0.8) * 0.95 * Math.sin(1.2));
    ter.material.opacity = 0.28 + Math.sin(t * 7) * 0.04;
    beam.material.opacity = 0.022 + Math.sin(t * 3) * 0.008;
  };
  grp.userData.planet = planet;
  return grp;
}

// ——— Uzay: yıldızlar, gezegen, atmosfer ———
export function makeSpace() {
  const grp = new THREE.Group();
  const n = 4000;
  const p = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const r = seeded(9);
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1,
      a = r() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    p.set([Math.cos(a) * s * 800, u * 800, Math.sin(a) * s * 800], i * 3);
    const b = 0.5 + r() * 0.5;
    col.set([b, b * (0.9 + r() * 0.1), b * (0.95 + r() * 0.1)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false }));
  grp.add(stars);
  const planet = new THREE.Mesh(new THREE.SphereGeometry(160, 64, 32), new THREE.MeshStandardMaterial({ map: planetTexture(), roughness: 0.9 }));
  planet.position.set(0, -190, -120);
  grp.add(planet);
  const atm = new THREE.Mesh(
    new THREE.SphereGeometry(168, 64, 32),
    new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { c: { value: new THREE.Color("#6ab8ff") } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 c; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(1.-abs(dot(vN,vV)),3.); gl_FragColor=vec4(c*f*1.6,f); }`,
    })
  );
  atm.position.copy(planet.position);
  grp.add(atm);
  const sun = new THREE.DirectionalLight("#fff4e0", 3.2);
  sun.position.set(300, 120, 200);
  grp.add(sun);
  grp.add(new THREE.AmbientLight("#223", 0.4));
  const sunS = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite("#ffe0a0"), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sunS.position.set(500, 200, 330);
  sunS.scale.set(160, 160, 1);
  grp.add(sunS);
  grp.userData.planet = planet;
  return grp;
}

// ——— Özgün uzay gemisi "ANKA": basık gövde, kanatlar, dört motor, arka rampa ———
export function makeShip() {
  const ship = new THREE.Group();
  const hullM = new THREE.MeshStandardMaterial({ color: "#8c939a", metalness: 0.75, roughness: 0.38 });
  const darkM = new THREE.MeshStandardMaterial({ color: "#3a4047", metalness: 0.8, roughness: 0.45 });
  const accentM = new THREE.MeshStandardMaterial({ color: "#c47a1c", metalness: 0.4, roughness: 0.5 });
  const glassM = new THREE.MeshStandardMaterial({ color: "#0b1420", metalness: 1, roughness: 0.08, emissive: new THREE.Color("#2a6a9a"), emissiveIntensity: 0.5 });
  const engM = new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color("#5fd0ff"), emissiveIntensity: 0 });
  // gövde: lathe ile profil, yatay ve basık
  const prof = [];
  const L = 26;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const rr = t < 0.18 ? Math.sin((t / 0.18) * Math.PI * 0.5) * 3.2 : t > 0.85 ? 3.2 - ((t - 0.85) / 0.15) * 0.8 : 3.2 + Math.sin(((t - 0.18) / 0.67) * Math.PI) * 0.6;
    prof.push(new THREE.Vector2(Math.max(0.05, rr), t * L - L / 2));
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 10), hullM);
  body.rotation.x = -Math.PI / 2; // burun -z yönünde
  body.scale.set(1.25, 1, 0.55);
  body.castShadow = true;
  ship.add(body);
  // sırt omurgası
  const spine = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 18), darkM);
  spine.position.set(0, 1.9, 2);
  ship.add(spine);
  // kokpit camı (burun üstü)
  const can = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glassM);
  can.scale.set(1.2, 0.55, 2.2);
  can.position.set(0, 1.05, -8.4);
  ship.add(can);
  // kanatlar: ok başı biçimi
  const wshape = new THREE.Shape();
  wshape.moveTo(0, 0);
  wshape.lineTo(9, 5.5);
  wshape.lineTo(10.5, 9);
  wshape.lineTo(8.5, 10);
  wshape.lineTo(0, 9);
  wshape.lineTo(0, 0);
  const wgeo = new THREE.ExtrudeGeometry(wshape, { depth: 0.5, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 1 });
  wgeo.rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(wgeo, hullM);
    wing.scale.x = s;
    wing.position.set(s * 2.6, 0.1, -3);
    wing.castShadow = true;
    ship.add(wing);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.6, 3), darkM);
    tip.position.set(s * 12.4, 1, 4.6);
    tip.rotation.z = s * -0.25;
    ship.add(tip);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, 0.6), accentM);
    stripe.position.set(s * 6.5, 0.48, 0.6);
    stripe.rotation.y = s * -0.55;
    ship.add(stripe);
    // seyir ışıkları
    const nav = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(s < 0 ? "#ff3030" : "#30ff60"), blending: THREE.AdditiveBlending, depthWrite: false }));
    nav.scale.set(1.4, 1.4, 1);
    nav.position.set(s * 12.6, 2.4, 4.6);
    ship.add(nav);
  }
  // motorlar (dört)
  const engines = [];
  const flames = [];
  for (const [x, y] of [[-4.4, 0.4], [4.4, 0.4], [-2.3, 1.9], [2.3, 1.9]]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 5, 14), darkM);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(x, y, 11.3);
    ship.add(pod);
    const noz = new THREE.Mesh(new THREE.CircleGeometry(0.95, 18), engM);
    noz.position.set(x, y, 13.82);
    ship.add(noz);
    engines.push(noz);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite("#6fd8ff"), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    fl.position.set(x, y, 15);
    fl.scale.set(4, 4, 1);
    ship.add(fl);
    flames.push(fl);
  }
  const engLight = new THREE.PointLight("#6fd8ff", 0, 30, 1.5);
  engLight.position.set(0, 0.5, 16);
  ship.add(engLight);
  // ayrıntı parçaları (greeble)
  const r = seeded(31);
  for (let i = 0; i < 60; i++) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(0.3 + r() * 1.2, 0.15 + r() * 0.4, 0.3 + r() * 1.6), r() < 0.2 ? accentM : darkM);
    const z = -6 + r() * 16;
    const side = r() < 0.5 ? -1 : 1;
    g.position.set(side * (0.6 + r() * 2.6), 1.55 + r() * 0.3 - Math.abs(z) * 0.02, z);
    ship.add(g);
  }
  // iniş takımları
  const gear = new THREE.Group();
  for (const [x, z] of [[-2.6, -6], [2.6, -6], [-3.2, 7], [3.2, 7]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.4, 8), darkM);
    leg.position.set(x, -2.4, z);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.25, 10), darkM);
    pad.position.set(x, -3.6, z);
    gear.add(leg, pad);
  }
  ship.add(gear);
  // arka rampa: menteşe gövde altında
  const hinge = new THREE.Group();
  hinge.position.set(0, -1.6, 7.4);
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 6.2), darkM);
  ramp.position.set(0, 0, 3.1);
  hinge.add(ramp);
  const rampLight = new THREE.Mesh(new THREE.BoxGeometry(3, 0.05, 0.1), new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color("#ffb040"), emissiveIntensity: 3 }));
  rampLight.position.set(0, 0.15, 6.1);
  hinge.add(rampLight);
  ship.add(hinge);
  // iç ışık (rampa açıkken)
  const inside = new THREE.PointLight("#ffcf8a", 0, 10, 1.4);
  inside.position.set(0, -0.2, 6);
  ship.add(inside);
  ship.userData = {
    setRamp(k) {
      // 0 kapalı (yukarıda), 1 açık (yere değer)
      hinge.rotation.x = (1 - k) * -Math.PI * 0.5 + k * 0.33;
      inside.intensity = k * 18;
    },
    setEngines(k, t = 0) {
      for (const e of engines) e.material.emissiveIntensity = k * 3;
      flames.forEach((f, i) => {
        f.material.opacity = Math.min(0.75, k * 0.75);
        const fl = 1 + Math.sin(t * 40 + i) * 0.08;
        f.scale.set(1.8 + k * 2.6 * fl, 1.8 + k * 2.6 * fl, 1);
        f.position.z = 14.5 + k * 1.5;
      });
      engLight.intensity = k * 25;
    },
    setGear(k) {
      gear.position.y = (1 - k) * 2.2;
      gear.visible = k > 0.02;
    },
  };
  ship.userData.setRamp(0);
  ship.userData.setEngines(0);
  ship.userData.setGear(1);
  ship.position.y = 3.6;
  return ship;
}

// ——— Toz / kıvılcım parçacıkları ———
export function makeDust({ count = 600, area = [60, 20, 120], color = "#e8c89a", size = 0.12, center = V(0, 8, -40) } = {}) {
  const p = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) p.set([(Math.random() - 0.5) * area[0], Math.random() * area[1], (Math.random() - 0.5) * area[2]], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  const m = new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, map: glowSprite(color) });
  const pts = new THREE.Points(g, m);
  pts.position.copy(center).add(V(0, -area[1] / 2, 0));
  pts.userData.update = (dt, wind = V(1.2, 0.1, 0.4)) => {
    const a = g.attributes.position;
    for (let i = 0; i < count; i++) {
      let x = a.getX(i) + wind.x * dt,
        y = a.getY(i) + wind.y * dt + Math.sin(i + performance.now() * 0.001) * 0.01,
        z = a.getZ(i) + wind.z * dt;
      if (x > area[0] / 2) x -= area[0];
      if (y > area[1]) y -= area[1];
      if (z > area[2] / 2) z -= area[2];
      a.setXYZ(i, x, y, z);
    }
    a.needsUpdate = true;
  };
  return pts;
}

// Duman bulutu (sprite yığını)
export function makeSmoke(n = 30, color = "#8a8078") {
  const grp = new THREE.Group();
  const tex = smokeSprite();
  const list = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: 0.0, depthWrite: false }));
    s.userData = { life: Math.random(), speed: rnd(0.6, 1.4), x: rnd(-3, 3), z: rnd(-3, 3) };
    grp.add(s);
    list.push(s);
  }
  grp.userData.update = (dt) => {
    for (const s of list) {
      const u = s.userData;
      u.life += dt * 0.12 * u.speed;
      if (u.life > 1) u.life -= 1;
      s.position.set(u.x * (1 + u.life * 2), u.life * 14, u.z * (1 + u.life * 2));
      const sc = 3 + u.life * 10;
      s.scale.set(sc, sc, 1);
      s.material.opacity = Math.sin(u.life * Math.PI) * 0.35;
    }
  };
  return grp;
}

// Patlama: genişleyen küre + ışık + duman
export function makeExplosion() {
  const grp = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: "#ffb050", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite("#ff9a40"), blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false }));
  const light = new THREE.PointLight("#ff8a30", 0, 60, 1.4);
  grp.add(ball, flash, light);
  let t = -1;
  grp.userData.fire = () => (t = 0);
  grp.userData.update = (dt) => {
    if (t < 0) return;
    t += dt;
    const k = Math.min(1, t / 1.4);
    ball.scale.setScalar(1 + k * 9);
    ball.material.opacity = (1 - k) * 0.8;
    ball.material.color.setHSL(0.08 - k * 0.06, 1, 0.6 - k * 0.4);
    flash.scale.setScalar(10 + k * 40);
    flash.material.opacity = Math.max(0, 1 - t * 1.5);
    light.intensity = Math.max(0, 400 * (1 - t / 1.2));
    if (t > 2) t = -1;
  };
  return grp;
}

// ——— Model yükleyici: oyunun kendi varlık yükleyicisi (assets.js). Bağımsız, PWA ve Artifact sürümlerinin
// hepsinde aynı yoldan iner, dokular ve malzemeler oyunla paylaşılır. Paylaşılan geometri/malzeme/doku ara
// sahne bitince atılmasın diye bu nesneler userData.shared ile işaretlenir (engine.js → cleanup)
const markShared = (root) => root.traverse((o) => (o.userData.shared = true));

export async function loadSoldierBase() {
  const g = await loadCharacterAsset('soldier');
  g.scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
    }
  });
  return g;
}

// Asker örneği: animasyon karıştırıcısı ile
export function makeSoldier(base, { clip = "Idle", tint = null, speed = 1, phase = 0 } = {}) {
  const root = skClone(base.scene);
  markShared(root);
  if (tint)
    root.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.material.color = new THREE.Color(tint);
        o.userData.shared = false;
        o.userData.ownMaterialOnly = true;
      }
    });
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const c of base.animations) actions[c.name] = mixer.clipAction(c);
  let cur = null;
  const api = {
    root,
    mixer,
    play(name, fade = 0.3, sp = speed) {
      const a = actions[name];
      if (!a || a === cur) return;
      a.reset().setEffectiveTimeScale(sp).play();
      if (cur) cur.crossFadeTo(a, fade, false);
      cur = a;
    },
    update(dt) {
      mixer.update(dt);
    },
  };
  api.play(clip, 0);
  mixer.update(phase);
  // silah: basit tüfek silueti (karakterin elinde dursun diye sağ el kemiğine iliştirilir)
  const gun = new THREE.Group();
  const gm = new THREE.MeshStandardMaterial({ color: "#1d2024", metalness: 0.6, roughness: 0.5 });
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.75), gm);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.08), gm);
  b2.position.set(0, -0.12, 0.05);
  const b3 = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 6), gm);
  b3.rotation.x = Math.PI / 2;
  b3.position.z = -0.5;
  gun.add(b1, b2, b3);
  let hand = null;
  root.traverse((o) => {
    if (!hand && o.isBone && /hand.*r|r.*hand|righthand/i.test(o.name)) hand = o;
  });
  if (hand) {
    hand.add(gun);
    gun.scale.setScalar(100); // iskelet 0.01 ölçekli
    gun.position.set(0, 8, 2);
    gun.rotation.set(0, Math.PI / 2, Math.PI / 2);
  }
  return api;
}

export async function loadRobot() {
  const tpl = await loadRobotAsset();
  const scene = tpl.clone(true);
  markShared(scene);
  scene.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  const j = {};
  scene.traverse((o) => (j[o.name] = o));
  const base = {};
  for (const k of ["hipL", "hipR", "kneeL", "kneeR", "shoulderL", "shoulderR", "torso", "pelvis"]) if (j[k]) base[k] = j[k].rotation.clone();
  const p0 = j.pelvis ? j.pelvis.position.y : 0;
  return {
    root: scene,
    // yürüme döngüsü (ph 0..∞), aim 0..1 kollar ileri
    pose(ph, { walk = 1, aim = 0 } = {}) {
      const s = Math.sin(ph),
        c = Math.cos(ph);
      if (j.hipL) j.hipL.rotation.x = base.hipL.x + s * 0.45 * walk;
      if (j.hipR) j.hipR.rotation.x = base.hipR.x - s * 0.45 * walk;
      if (j.kneeL) j.kneeL.rotation.x = base.kneeL.x + Math.max(0, -c) * 0.6 * walk;
      if (j.kneeR) j.kneeR.rotation.x = base.kneeR.x + Math.max(0, c) * 0.6 * walk;
      if (j.shoulderL) j.shoulderL.rotation.x = base.shoulderL.x - s * 0.3 * walk * (1 - aim) - aim * 1.2;
      if (j.shoulderR) j.shoulderR.rotation.x = base.shoulderR.x + s * 0.3 * walk * (1 - aim) - aim * 1.2;
      if (j.torso) j.torso.rotation.y = base.torso.y + s * 0.08 * walk;
      if (j.pelvis) j.pelvis.position.y = p0 + Math.abs(c) * 0.06 * walk;
    },
  };
}

export async function loadHeli() {
  const tpl = await loadPropAsset("helicopter");
  const scene = tpl.clone(true);
  markShared(scene);
  const info = PROP_ASSETS.helicopter || {};
  const names = info.rotors || { main: ["RotorMain", "RotorHub"], tail: ["RotorTail"] };
  const rotors = { main: [], tail: [] };
  scene.traverse((o) => {
    if (names.main.includes(o.name)) rotors.main.push(o);
    if (names.tail.includes(o.name)) rotors.tail.push(o);
    if (o.isMesh) o.castShadow = true;
  });
  // uzunluğu ~11 m olacak şekilde ölçekle
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(V());
  const k = 11 / Math.max(size.x, size.z);
  scene.scale.setScalar(k);
  const wrap = new THREE.Group();
  wrap.add(scene);
  return {
    root: wrap,
    spin(t) {
      for (const r of rotors.main) r.rotation.y = t * 28;
      for (const r of rotors.tail) r.rotation.x = t * 40;
    },
  };
}

// ——— Düşman ana gemisi (özgün): koyu, köşeli kama, kırmızı ışık damarları ———
export function makeMothership() {
  const grp = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: "#1a1c22", metalness: 0.9, roughness: 0.35, flatShading: true });
  const red = new THREE.MeshStandardMaterial({ color: "#000", emissive: new THREE.Color("#ff2a18"), emissiveIntensity: 2 });
  const shape = new THREE.Shape();
  shape.moveTo(0, -60);
  shape.lineTo(28, 30);
  shape.lineTo(10, 40);
  shape.lineTo(-10, 40);
  shape.lineTo(-28, 30);
  shape.lineTo(0, -60);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 8, bevelEnabled: true, bevelSize: 3, bevelThickness: 4, bevelSegments: 1 });
  geo.rotateX(Math.PI / 2);
  geo.center();
  const hull = new THREE.Mesh(geo, m);
  grp.add(hull);
  const r = seeded(41);
  for (let i = 0; i < 40; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(2 + r() * 8, 2 + r() * 5, 2 + r() * 10), m);
    b.position.set((r() - 0.5) * 30, 5 + r() * 4, (r() - 0.5) * 60);
    grp.add(b);
  }
  for (let i = 0; i < 14; i++) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 10 + r() * 30), red);
    l.position.set((r() - 0.5) * 36, 4.6, (r() - 0.5) * 50);
    grp.add(l);
  }
  const eye = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite("#ff3020"), blending: THREE.AdditiveBlending, depthWrite: false }));
  eye.scale.set(40, 40, 1);
  eye.position.set(0, 0, -48);
  grp.add(eye);
  return grp;
}
