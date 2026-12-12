import * as THREE from 'three';
import { BUILDINGS, INITIAL_VEHICLES, NPC_PLACEMENTS, PALM_TREES, ROAD_RECTS, STREET_LIGHTS, WATER_RECT, WORLD_WIDTH, type Rect } from './cityLayout';

const seeded=(seed:number)=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const UP=new THREE.Vector3(0,1,0);
const leafMat=()=>new THREE.MeshStandardMaterial({vertexColors:true,roughness:.89,side:THREE.DoubleSide,metalness:0});
const palmCache=new Map<number,{trunk:THREE.BufferGeometry; crown:THREE.BufferGeometry}>();

/** Curved ring-scarred trunk with tapered individual pinnate palm leaflets,
 * rather than billboard leaves. Cached by variant and rendered in two draw calls. */
function palmGeometries(variant:number) {
  const cached=palmCache.get(variant);
  if(cached) return cached;
  const rnd=seeded(7149+variant*5203);
  const pos:number[]=[],colors:number[]=[],indices:number[]=[];
  const ringCount=48, sides=12;
  const tan=new THREE.Color(0x8e7660), bark=new THREE.Color(0x4c4034);
  const tilt=.45+variant*.18, height=7.25+variant*.17;
  const center=(t:number)=>new THREE.Vector3(tilt*t*t,height*t,.22*Math.sin(t*Math.PI*.7));
  for(let i=0;i<=ringCount;i++) {
    const t=i/ringCount,c=center(t);
    const radius=(.26-.115*t)+(i%4===0?.034:0)+.05*Math.exp(-12*t);
    for(let j=0;j<sides;j++) {
      const a=j/sides*Math.PI*2;
      pos.push(c.x+radius*Math.cos(a),c.y,c.z+radius*Math.sin(a));
      const tone=tan.clone().lerp(bark,(i%4===0?.52:.12)+rnd()*.16);
      colors.push(tone.r,tone.g,tone.b);
      if(i<ringCount) {
        const a=i*sides+j,b=i*sides+(j+1)%sides;
        indices.push(a,a+sides,b,b,a+sides,b+sides);
      }
    }
  }
  const trunk=new THREE.BufferGeometry();
  trunk.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  trunk.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  trunk.setIndex(indices);trunk.computeVertexNormals();trunk.computeBoundingSphere();

  const crownP:number[]=[],crownC:number[]=[];
  const dark=new THREE.Color(0x123421),fresh=new THREE.Color(0x4d7834);
  const triangle=(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3,shades:number[])=>{
    [a,b,c].forEach((v,i)=>{
      crownP.push(v.x,v.y,v.z);
      const tint=dark.clone().lerp(fresh,THREE.MathUtils.clamp(shades[i],0,1));
      crownC.push(tint.r,tint.g,tint.b);
    });
  };
  // Three staggered tiers prevent a flat umbrella silhouette.
  for(let f=0;f<13;f++) {
    const a=f*Math.PI*2/13 + rnd()*.21;
    const radial=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
    const across=new THREE.Vector3(-Math.sin(a),0,Math.cos(a));
    const len=2.5+rnd()*1.35;
    const rise=f%3===0?1.65:f%3===1?.83:.33;
    const drop=f%3===0?.68:1.25;
    const spine=(t:number)=>radial.clone().multiplyScalar(len*t).addScaledVector(UP,rise*Math.sin(Math.PI*t*.86)-drop*t*t);
    // Central frond midrib with a subtle yellow-green ridge.
    for(let j=0;j<16;j++) {
      const t=j/16,u=(j+1)/16;
      const p=spine(t),q=spine(u),wide=.058*(1-t)+.006;
      const l=p.clone().addScaledVector(across,wide),r=p.clone().addScaledVector(across,-wide);
      const ll=q.clone().addScaledVector(across,wide*.9),rr=q.clone().addScaledVector(across,-wide*.9);
      triangle(l,r,ll,[.60,.69,.58]);triangle(r,rr,ll,[.69,.56,.58]);
    }
    // Each feather-like frond consists of narrow, bent paired leaflets.
    for(let i=0;i<17;i++) {
      const t=.10+i*.0515;
      const p=spine(t);
      for(const side of [-1,1]) {
        const spread=(.25+.76*Math.pow(Math.sin(t*Math.PI),.65))*(.82+rnd()*.32)*(1-t*.28);
        const tip=p.clone().addScaledVector(across,side*spread)
          .addScaledVector(radial,.34+.35*t).addScaledVector(UP,-.19-.33*t);
        const mid=p.clone().lerp(tip,.52).addScaledVector(UP,.075);
        const width=(.094+.057*Math.sin(Math.PI*t))*(.82+rnd()*.3);
        const edgeA=mid.clone().addScaledVector(radial,width).addScaledVector(UP,-.055);
        const edgeB=mid.clone().addScaledVector(radial,-width).addScaledVector(UP,-.055);
        const color=.38+rnd()*.27;
        triangle(p,edgeA,mid,[color-.14,color+.12,color+.19]);
        triangle(p,mid,edgeB,[color-.14,color+.19,color-.06]);
        triangle(mid,edgeA,tip,[color+.19,color+.12,color-.03]);
        triangle(mid,tip,edgeB,[color+.19,color-.03,color-.06]);
      }
    }
  }
  const crown=new THREE.BufferGeometry();
  crown.setAttribute('position',new THREE.Float32BufferAttribute(crownP,3));
  crown.setAttribute('color',new THREE.Float32BufferAttribute(crownC,3));
  crown.computeVertexNormals();crown.computeBoundingSphere();
  const result={trunk,crown};palmCache.set(variant,result);return result;
}

export function createPalmTree3D(variant=0):{group:THREE.Group;crown:THREE.Group} {
  const style=variant%3,{trunk,crown}=palmGeometries(style);
  const group=new THREE.Group(),crownRig=new THREE.Group();
  const stem=new THREE.Mesh(trunk,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96}));
  stem.castShadow=true;stem.receiveShadow=true;group.add(stem);
  crownRig.position.set(.45+style*.18,7.25+style*.17,.22*Math.sin(Math.PI*.7));
  const leaves=new THREE.Mesh(crown,leafMat());leaves.castShadow=true;
  crownRig.add(leaves);
  // Dense crown core and dried petiole bases hide exposed stem tips.
  const core=new THREE.Mesh(new THREE.SphereGeometry(.32,10,6),new THREE.MeshStandardMaterial({color:0x5b6b35,roughness:.88}));
  core.scale.set(.92,1.45,.92);core.position.y=-.16;crownRig.add(core);
  group.add(crownRig);return {group,crown:crownRig};
}

export interface StreetDecoration { kind:'flowers'|'bench'; x:number; z:number; yaw:number; color:number; }
export function getStreetDecorations(scale:number):StreetDecoration[] {
  // All positions in game metres; use exact map rectangles for guaranteed road clearance.
  const road=ROAD_RECTS.map(r=>({x:r.x/scale,y:r.y/scale,w:r.w/scale,h:r.h/scale}));
  const buildings=BUILDINGS.map(r=>({x:r.x/scale,y:r.y/scale,w:r.w/scale,h:r.h/scale}));
  const spots:StreetDecoration[]=[];
  const reserved=[
    ...PALM_TREES.map(p=>({x:p.x/scale,z:p.y/scale,r:.95})),
    ...STREET_LIGHTS.map(p=>({x:p.x/scale,z:p.y/scale,r:.85})),
    ...Object.values(NPC_PLACEMENTS).flatMap(p=>[{x:p.x/scale,z:p.y/scale,r:2.25},{x:p.spawnPlayerX/scale,z:p.spawnPlayerY/scale,r:2.3}]),
    ...INITIAL_VEHICLES.map(p=>({x:p.x/scale,z:p.y/scale,r:2.5})),
  ];
  const palettes=[0xee6695,0xffb45b,0xe5d9bf,0xa682e5,0xe35c58];
  const overlap=(a:Rect,b:Rect,gap=0)=>a.x<b.x+b.w+gap&&a.x+a.w>b.x-gap&&a.y<b.y+b.h+gap&&a.y+a.h>b.y-gap;
  function attempt(x:number,z:number,yaw:number,kind:StreetDecoration['kind']) {
    // Two-metre pedestrian clearance behind fixtures; all decorations outside road.
    const alongX=Math.abs(Math.cos(yaw))>.5;
    const len=kind==='flowers'?2.65:2.10,dep=kind==='flowers'?1.12:.78;
    const w=alongX?len:dep,d=alongX?dep:len;
    const shape={x:x-w/2,y:z-d/2,w,h:d};
    if(shape.x<1.2||shape.y<1.2||shape.x+w>WORLD_WIDTH/scale-1.2||shape.y+d>WATER_RECT.y/scale-1.2) return;
    if(road.some(r=>overlap(shape,r,.26))||buildings.some(r=>overlap(shape,r,1.65))) return;
    if(reserved.some(p=>Math.hypot(x-p.x,z-p.z)<p.r+Math.max(w,d)*.5)) return;
    if(spots.some(p=>Math.hypot(x-p.x,z-p.z)<3.7)) return;
    spots.push({kind,x,z,yaw,color:palettes[spots.length%palettes.length]});
  }
  // Place periodic seating and flowerbeds along both sides of each road, never in intersections.
  road.forEach((r,i)=>{
    const alongX=r.w>r.h;
    const len=alongX?r.w:r.h;
    for(const side of [-1,1]) {
      for(let t=7+(i%2)*2;t<len-5;t+=13.8) {
        const kind=Math.round(t/13.8+i+(side===1?1:0))%3===0?'bench':'flowers';
        const offset=1.15;
        if(alongX) attempt(r.x+t,side<0?r.y-offset:r.y+r.h+offset,side<0?0:Math.PI,kind);
        else attempt(side<0?r.x-offset:r.x+r.w+offset,r.y+t,side<0?Math.PI/2:-Math.PI/2,kind);
      }
    }
  });
  // A seat at the garage's approach, clear of the NPC and vehicle spawn.
  attempt(488.5/scale,1112/scale,Math.PI/2,'bench');
  return spots;
}
type Instance={position:THREE.Vector3;scale:THREE.Vector3;rotation:THREE.Quaternion;color?:number};
function instanced(group:THREE.Group,geo:THREE.BufferGeometry,mat:THREE.Material,instances:Instance[],shadow=false) {
  if(!instances.length){geo.dispose();mat.dispose();return;}
  const mesh=new THREE.InstancedMesh(geo,mat,instances.length),m=new THREE.Matrix4();
  instances.forEach((v,i)=>{
    m.compose(v.position,v.rotation,v.scale);mesh.setMatrixAt(i,m);
    if(v.color!==undefined)mesh.setColorAt(i,new THREE.Color(v.color));
  });
  mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh);
}

/** Landscaped sidewalks: concrete planters, leafy blooming shrubs and wood/steel benches.
 * Repeated details use instancing, with no runtime assets or extra dynamic lights. */
function buildDecorationChunk(decorations:StreetDecoration[],seed:number) {
  const group=new THREE.Group();
  const stone:Instance[]=[],soil:Instance[]=[],wood:Instance[]=[],metal:Instance[]=[];
  const foliage:Instance[]=[],leaves:Instance[]=[],petals:Instance[]=[],centers:Instance[]=[];
  const rnd=seeded(318345+seed),green=[0x254c29,0x356339,0x46763a,0x1e4a30,0x5c843c];
  for(const spot of decorations) {
    const q=new THREE.Quaternion().setFromAxisAngle(UP,spot.yaw);
    const put=(arr:Instance[],x:number,y:number,z:number,w:number,h:number,d:number,color?:number,rotation?:THREE.Quaternion)=>{
      const position=new THREE.Vector3(x,y,z).applyQuaternion(q).add(new THREE.Vector3(spot.x,0,spot.z));
      const rot=rotation?q.clone().multiply(rotation):q;
      arr.push({position,scale:new THREE.Vector3(w,h,d),rotation:rot,color});
    };
    if(spot.kind==='bench') {
      // Seat and gently inclined slatted back, dark powder-coated steel legs.
      for(let j=0;j<4;j++)put(wood,0,.49,(j-1.5)*.145,2.04,.075,.135);
      const backQ=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.14,0,0));
      for(let j=0;j<3;j++)put(wood,0,.70+j*.15,-.32-j*.021,2.04,.137,.065,undefined,backQ);
      for(const side of [-1,1]) {
        const x=side*.79;
        put(metal,x,.25,.21,.085,.48,.09);
        put(metal,x,.51,-.31,.085,1.01,.09,undefined,backQ);
        put(metal,x,.455,0,.12,.10,.62);
        put(metal,x,.65,.16,.07,.32,.075);
        put(metal,x,.79,.00,.075,.075,.49);
      }
      continue;
    }
    // Raised planter, coping and dark soil inset. Bushes stay below sight lines.
    put(stone,0,.16,0,2.58,.31,1.04);
    for(const side of [-1,1]) {
      put(stone,0,.36,side*.48,2.64,.16,.13);
      put(stone,side*1.25,.36,0,.14,.16,1.06);
    }
    put(soil,0,.37,0,2.40,.05,.82);
    // Dense irregular leaf clusters instead of smooth green spheres.
    for(let k=0;k<18;k++) {
      const x=(k%6-2.5)*.36+(rnd()-.5)*.17;
      const z=(Math.floor(k/6)-1)*.25+(rnd()-.5)*.09;
      put(foliage,x,.60+rnd()*.14,z,.26+rnd()*.12,.27+rnd()*.15,.24+rnd()*.1,green[k%green.length]);
    }
    // Sides as well as top of the hedge are covered in distinct, pointed leaves.
    for(let k=0;k<94;k++) {
      const x=(rnd()-.5)*2.26;
      const angle=rnd()*Math.PI*2;
      const z=Math.sin(angle)*(.34+rnd()*.12);
      const y=.66+Math.max(0,Math.cos(angle))*.43+rnd()*.10;
      const rot=new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd()-.5)*2,rnd()*Math.PI*2,(rnd()-.5)*2));
      put(leaves,x,y,z,.09+rnd()*.065,.075,.17+rnd()*.105,green[Math.floor(rnd()*green.length)],rot);
    }
    // Five-petal flowering clusters are placed above and on the outside of the foliage.
    for(let j=0;j<18;j++) {
      const row=Math.floor(j/6);
      const x=(j%6-2.5)*.38+(rnd()-.5)*.12;
      const z=(row-1)*.38+(rnd()-.5)*.08;
      const y=(row===1?1.18:1.02)+rnd()*.16;
      const bloomQ=new THREE.Quaternion().setFromEuler(new THREE.Euler(z*1.9,(rnd()-.5)*.65,(rnd()-.5)*.85));
      for(let k=0;k<5;k++) {
        const a=k*Math.PI*2/5;
        const offset=new THREE.Vector3(Math.sin(a)*.109,0,Math.cos(a)*.109).applyQuaternion(bloomQ);
        const spin=bloomQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP,a));
        put(petals,x+offset.x,y+offset.y,z+offset.z,.095,.043,.135,spot.color,spin);
      }
      put(centers,x,y+.038,z,.06,.039,.06,0xe4b23a,bloomQ);
    }
  }
  const std=(color:number,roughness:number,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  instanced(group,new THREE.BoxGeometry(1,1,1),std(0x777b79,.88),stone,true);
  instanced(group,new THREE.BoxGeometry(1,1,1),std(0x554233,.98),soil);
  instanced(group,new THREE.BoxGeometry(1,1,1),std(0xa7744b,.78),wood,true);
  instanced(group,new THREE.BoxGeometry(1,1,1),std(0x3f4a50,.53,.50),metal);
  instanced(group,new THREE.IcosahedronGeometry(1,0),std(0xffffff,.96),foliage);
  // A veined, folded leaf silhouette: four triangles rather than a high-poly sphere.
  const leaf=new THREE.BufferGeometry();
  leaf.setAttribute('position',new THREE.Float32BufferAttribute([
    0,0,-1,-1,-.2,0,0,.45,0, 0,0,-1,0,.45,0,1,-.2,0,
    0,.45,0,-1,-.2,0,0,0,1, 0,.45,0,0,0,1,1,-.2,0,
  ],3));leaf.computeVertexNormals();
  instanced(group,leaf,new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88,side:THREE.DoubleSide}),leaves);
  instanced(group,new THREE.IcosahedronGeometry(1,0),std(0xffffff,.75),petals);
  instanced(group,new THREE.IcosahedronGeometry(1,0),std(0xffffff,.83),centers);
  return group;
}

/** Subdivide by city blocks so distant decorative vertices are frustum culled together. */
export function createStreetLandscaping(scale:number) {
  const group=new THREE.Group();
  group.name='street-landscaping';
  const cells=new Map<string,StreetDecoration[]>();
  for(const decoration of getStreetDecorations(scale)) {
    const key=Math.floor(decoration.x/55)+':'+Math.floor(decoration.z/42);
    const chunk=cells.get(key)??[];
    chunk.push(decoration);cells.set(key,chunk);
  }
  let i=0;
  for(const chunk of cells.values())group.add(buildDecorationChunk(chunk,++i*17));
  // Tree wells provide roots with a realistic soil inset and clean stone border.
  const soil:Instance[]=[],rim:Instance[]=[];
  for(const pt of PALM_TREES) {
    soil.push({position:new THREE.Vector3(pt.x/scale,.011,pt.y/scale),scale:new THREE.Vector3(.78,.78,.78),rotation:new THREE.Quaternion()});
    rim.push({position:new THREE.Vector3(pt.x/scale,.017,pt.y/scale),scale:new THREE.Vector3(.94,.94,.94),rotation:new THREE.Quaternion()});
  }
  instanced(group,new THREE.CircleGeometry(1,20).rotateX(-Math.PI/2),
    new THREE.MeshStandardMaterial({color:0x584836,roughness:1}),soil);
  instanced(group,new THREE.RingGeometry(.82,1,20).rotateX(-Math.PI/2),
    new THREE.MeshStandardMaterial({color:0x696c67,roughness:.94}),rim);
  return group;
}
