// Run with: node --import tsx tools/tests/landscaping.mjs
import assert from 'node:assert/strict';
import { createPalmTree3D, getStreetDecorations, createStreetLandscaping } from '../../src/game/landscaping.ts';
import { BUILDINGS, ROAD_RECTS, WATER_RECT, WORLD_WIDTH, PALM_TREES } from '../../src/game/cityLayout.ts';
const scale=10, spots=getStreetDecorations(scale);
const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
assert.deepEqual(spots,getStreetDecorations(scale),'Decoration placement must be deterministic');
assert.ok(spots.some(p=>p.kind==='bench')&&spots.some(p=>p.kind==='flowers'));
const footprints=[];
for(const s of spots) {
  const long=s.kind==='flowers'?2.65:2.10,short=s.kind==='flowers'?1.12:.78;
  const alignX=Math.abs(Math.cos(s.yaw))>.5;
  const w=alignX?long:short,h=alignX?short:long;
  const shape={x:(s.x-w/2)*scale,y:(s.z-h/2)*scale,w:w*scale,h:h*scale};
  assert.ok(shape.x>=0&&shape.y>=0&&shape.x+shape.w<=WORLD_WIDTH&&shape.y+shape.h<=WATER_RECT.y);
  assert.ok(![...ROAD_RECTS,...BUILDINGS,...footprints].some(r=>overlaps(shape,r)), 'Decoration intersects an occupied area');
  footprints.push(shape);
}
for(let i=0;i<3;i++) {
  const {group,crown}=createPalmTree3D(i);
  assert.ok(group.children.includes(crown));
  group.traverse(o=>{
    if(!o.isMesh)return;
    assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(o.geometry.attributes.normal.array.every(Number.isFinite));
  });
}
const landscape=createStreetLandscaping(scale);
let meshes=0;
landscape.traverse(o=>{
  if(!o.isInstancedMesh)return;
  meshes++;
  assert.ok(o.instanceMatrix.array.every(Number.isFinite));
  assert.ok(o.boundingSphere&&Number.isFinite(o.boundingSphere.radius));
});
assert.ok(meshes>0);
console.log(`PASS: ${PALM_TREES.length} palm locations, ${spots.filter(s=>s.kind==='flowers').length} flowering planters, ${spots.filter(s=>s.kind==='bench').length} benches; ${meshes} bounded instance batches, no decoration overlaps roads/buildings.`);
