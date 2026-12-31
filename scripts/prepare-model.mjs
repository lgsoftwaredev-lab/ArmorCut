#!/usr/bin/env node
/**
 * ArmorCut 3D — Standardized GLB Model Preparation CLI
 *
 * Usage:
 *   Inspect only (no writes):
 *     npm run model:prepare -- --inspect public/models/golf_gti_mk7.glb
 *
 *   Optimize & prepare a new vehicle .glb for /configurador:
 *     npm run model:prepare -- ../Resources/nuevo_auto.glb public/models/nuevo_auto.glb
 *
 * What it does:
 *   1. Inspects triangles, draw calls, bounding box, and materials.
 *   2. Prunes hidden internal/mechanical junk (interior, seats, dash, engine, suspension, caliper micro-bolts).
 *   3. Selectively decimates ONLY non-paint/non-glass/non-light secondary meshes (100% preserving carpaint, UVs, glass, optics, and wheels).
 *   4. Prints a ready-to-paste VEHICLE_CATALOG snippet for src/data/materialsAndPanels.ts.
 */

import fs from 'fs';
import path from 'path';
import { NodeIO } from '@gltf-transform/core';
import { dedup, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const DISCARD_KEYWORDS = [
  'collider', 'colider', 'collision', 'hitbox', 'shadowmesh', 'shadow_mesh',
  'interior', 'seat', 'dash', 'steering', 'pedal', 'engine', 'engbay',
  'driveshaft', 'halfshaft', 'subframe', 'swaybar', 'tierod', 'transfercase',
  'transmission', 'fueltank', 'heatshield', 'intercooler', 'radiator',
  'lowerarm', 'upperarm', 'shock_', 'spring_', 'strut_', 'carpet', 'headliner',
  'speaker', 'seatbelt', 'cluster_', 'gauge', 'needle_',
];

const PROTECT_KEYWORDS = [
  'armorcut_', 'carpaint', 'car_paint', 'body_paint', 'body_color', 'paint',
  'primary', 'coat', 'glass', 'window', 'windshield', 'headlight', 'taillight',
  'light', 'wheel', 'tire', 'tyre', 'rim',
];

function getStats(doc) {
  let tris = 0;
  let drawCalls = 0;
  for (const n of doc.getRoot().listNodes()) {
    const m = n.getMesh();
    if (!m) continue;
    for (const p of m.listPrimitives()) {
      drawCalls++;
      const idx = p.getIndices();
      const pos = p.getAttribute('POSITION');
      tris += idx ? idx.getCount() / 3 : pos.getCount() / 3;
    }
  }
  return { tris: Math.round(tris), drawCalls };
}

function simplifyPrimitive(prim, ratio = 0.2, error = 0.015) {
  const posAcc = prim.getAttribute('POSITION');
  const idxAcc = prim.getIndices();
  if (!posAcc || !idxAcc) return false;
  const idxArr = idxAcc.getArray();
  const posArr = posAcc.getArray();
  if (!idxArr || !posArr || idxArr.length < 300) return false;

  const indices = idxArr instanceof Uint32Array ? idxArr : new Uint32Array(idxArr);
  const positions = posArr instanceof Float32Array ? posArr : new Float32Array(posArr);
  const targetCount = Math.max(30, Math.floor((indices.length / 3) * ratio) * 3);

  const [newIndices] = MeshoptSimplifier.simplify(
    indices,
    positions,
    3,
    targetCount,
    error,
    ['LockBorder']
  );

  if (newIndices && newIndices.length >= 3 && newIndices.length < indices.length) {
    idxAcc.setArray(idxArr instanceof Uint16Array ? new Uint16Array(newIndices) : newIndices);
    return true;
  }
  return false;
}

async function main() {
  const args = process.argv.slice(2);
  const inspectOnly = args.includes('--inspect');
  const positional = args.filter((a) => !a.startsWith('--'));

  if (positional.length === 0) {
    console.log('Uso:');
    console.log('  npm run model:prepare -- --inspect <archivo.glb>');
    console.log('  npm run model:prepare -- <entrada.glb> <salida.glb>');
    process.exit(1);
  }

  const inputPath = path.resolve(positional[0]);
  const outputPath = positional[1] ? path.resolve(positional[1]) : inputPath;

  if (!fs.existsSync(inputPath)) {
    console.error(`No se encontró el archivo: ${inputPath}`);
    process.exit(1);
  }

  const io = new NodeIO();
  const doc = await io.read(inputPath);
  const before = getStats(doc);
  const beforeMB = (fs.statSync(inputPath).size / 1048576).toFixed(2);

  // Material breakdown
  const matCounts = {};
  for (const m of doc.getRoot().listMeshes()) {
    for (const p of m.listPrimitives()) {
      const mat = p.getMaterial()?.getName() || 'UNNAMED';
      const idx = p.getIndices();
      const pos = p.getAttribute('POSITION');
      const tris = Math.round((idx ? idx.getCount() : pos.getCount()) / 3);
      if (!matCounts[mat]) matCounts[mat] = { meshes: 0, tris: 0 };
      matCounts[mat].meshes++;
      matCounts[mat].tris += tris;
    }
  }

  console.log(`\n=== ARMORCUT MODEL INSPECTOR: ${path.basename(inputPath)} ===`);
  console.log(`Original: ${before.tris.toLocaleString()} tris | ${before.drawCalls} draw calls | ${beforeMB} MB`);
  console.log('Top materiales:');
  Object.entries(matCounts)
    .sort((a, b) => b[1].tris - a[1].tris)
    .slice(0, 10)
    .forEach(([mat, info]) => {
      console.log(`  - ${mat}: ${info.tris.toLocaleString()} tris (${info.meshes} meshes)`);
    });

  if (inspectOnly) {
    console.log('\nModo --inspect finalizado (no se modificó ningún archivo).');
    return;
  }

  await MeshoptSimplifier.ready;
  let prunedNodes = 0;
  let protectedPrims = 0;
  let simplifiedPrims = 0;

  // Pass 1: Prune hidden interior, mechanical junk, and tiny caliper micro-bolts
  for (const n of doc.getRoot().listNodes()) {
    const m = n.getMesh();
    if (!m) continue;
    const mName = (m.getName() || n.getName() || '').toLowerCase();
    const firstMat = (m.listPrimitives()[0]?.getMaterial()?.getName() || '').toLowerCase();

    if (DISCARD_KEYWORDS.some((kw) => mName.includes(kw) || firstMat.includes(kw))) {
      n.setMesh(null);
      prunedNodes++;
      continue;
    }

    if (firstMat.includes('calliper') || firstMat.includes('caliper')) {
      const p = m.listPrimitives()[0];
      const tris = ((p.getIndices()?.getCount() || p.getAttribute('POSITION')?.getCount() || 0)) / 3;
      if (tris < 60) {
        n.setMesh(null);
        prunedNodes++;
      }
    }
  }

  // Pass 2: Only simplify non-protected secondary meshes if model is STILL heavy (> 140k tris)
  const afterPrune = getStats(doc);
  if (afterPrune.tris > 140000) {
    for (const n of doc.getRoot().listNodes()) {
      const m = n.getMesh();
      if (!m) continue;
      const mName = (m.getName() || n.getName() || '').toLowerCase();
      for (const p of m.listPrimitives()) {
        const matName = (p.getMaterial()?.getName() || '').toLowerCase();
        const isProtected = PROTECT_KEYWORDS.some(
          (kw) => mName.includes(kw) || matName.includes(kw)
        );
        if (isProtected) {
          protectedPrims++;
        } else if (simplifyPrimitive(p, 0.35, 0.008)) {
          simplifiedPrims++;
        }
      }
    }
  }

  await doc.transform(dedup(), prune());
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await io.write(outputPath, doc);

  const after = getStats(doc);
  const afterMB = (fs.statSync(outputPath).size / 1048576).toFixed(2);
  const slug = path.basename(outputPath, '.glb').toLowerCase().replace(/[^a-z0-9]+/g, '_');

  console.log(`\n=== OPTIMIZACIÓN COMPLETADA ===`);
  console.log(`Resultado: ${after.tris.toLocaleString()} tris | ${after.drawCalls} draw calls | ${afterMB} MB`);
  console.log(`Detalle: podados=${prunedNodes} nodos | protegidos=${protectedPrims} | simplificados=${simplifiedPrims}`);
  console.log(`\nSnippet listo para src/data/materialsAndPanels.ts (VEHICLE_CATALOG):`);
  console.log(`
  ${slug}: {
    id: '${slug}',
    name: 'Marca Modelo',
    brand: 'Marca',
    year: 2024,
    badge: 'Versión',
    category: 'HATCHBACK', // HATCHBACK | SUV | COUPE_SUPERCAR | SEDAN | PICKUP
    lengthMeters: 4.40,
    widthMeters: 1.85,
    scaleFactor: 1.0,
    model3dPath: '/models/${path.basename(outputPath)}',
    features: ['Cobertura PPF completa sobre plano 3D'],
  },`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

