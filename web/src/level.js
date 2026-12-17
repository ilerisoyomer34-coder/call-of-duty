// Harita seçimi: görev haritaları maps/ altında (her biri build(W) → veri), atış poligonu maps/training.js.
// Düşman, hedef ve kontrol noktası verileri haritanın kendi dosyasındadır.
import { buildTraining } from './maps/training.js';
import { MAP_BUILDERS } from './maps/index.js';

export function buildMission(W, mapId = 'kizilkum') {
  const build = MAP_BUILDERS[mapId];
  if (!build) throw new Error(`Harita bulunamadı: ${mapId}`);
  return build(W);
}

// ------------------------------------------------------------
// ATIŞ POLİGONU → Eğitim Merkezi (maps/training.js): ortada eski serbest atış hattı, çevresinde kurslar
// ------------------------------------------------------------
export function buildRange(W) {
  return buildTraining(W);
}
