import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { writeFileSync } from 'node:fs';
const [src, out] = process.argv.slice(2);
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(src);
const pts = [];
for (const node of doc.getRoot().listNodes()) { const mesh = node.getMesh(); if (!mesh) continue; const M = node.getWorldMatrix();
  for (const p of mesh.listPrimitives()) { const pos = p.getAttribute('POSITION'); const a=[0,0,0];
    for (let i = 0; i < pos.getCount(); i += 2) { pos.getElement(i, a); const [x,y,z]=a; pts.push([M[0]*x+M[4]*y+M[8]*z+M[12], M[1]*x+M[5]*y+M[9]*z+M[13], M[2]*x+M[6]*y+M[10]*z+M[14], node.getName()+'#'+(p.getMaterial()?.getName()||'')]); } } }
writeFileSync(out, JSON.stringify(pts)); console.log(pts.length);
