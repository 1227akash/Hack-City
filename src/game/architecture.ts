import * as THREE from 'three';
import type { CityBuilding } from './cityLayout';
import { sculptedPositions } from './sculptedMeshes.generated';

type Style = 'deco' | 'glass' | 'warehouse' | 'hotel' | 'cafe' | 'garage' | 'entertainment' | 'motel' | 'retail';
interface Design { style: Style; floors: number; floor: number; ground: number; stone: number; trim: number; glass: number; roof: number; }
const designs: Record<string, Design> = {
  'downtown-bank': {style:'deco',floors:5,floor:3.0,ground:4.1,stone:0xb1aba1,trim:0x686f78,glass:0x263f50,roof:0x59616b},
  'rooftop-tower': {style:'glass',floors:8,floor:3.0,ground:4,stone:0x4c5a6a,trim:0x8a9ba8,glass:0x18394f,roof:0x3e4c5c},
  'neon-arcade': {style:'entertainment',floors:3,floor:3.1,ground:3.8,stone:0x696b78,trim:0x414f62,glass:0x223a4d,roof:0x444b59},
  'club-mirage': {style:'entertainment',floors:2,floor:3.4,ground:4.0,stone:0x59555e,trim:0x9e8c97,glass:0x302b45,roof:0x494451},
  'dock-warehouse': {style:'warehouse',floors:1,floor:3.3,ground:4.9,stone:0x586770,trim:0x34444e,glass:0x233e4c,roof:0x42515a},
  'cyber-hotel': {style:'hotel',floors:6,floor:3.0,ground:4.3,stone:0xb1a698,trim:0x716e6c,glass:0x28474d,roof:0x797972},
  'midnight-cafe': {style:'cafe',floors:1,floor:3.2,ground:3.7,stone:0xc2aa91,trim:0x654b42,glass:0x314647,roof:0x6f6159},
  'ocean-motel': {style:'motel',floors:3,floor:2.8,ground:3.2,stone:0xb9a787,trim:0x566f6e,glass:0x294850,roof:0x888379},
  'neon-garage': {style:'garage',floors:1,floor:2.8,ground:4.6,stone:0x626f75,trim:0x344e5c,glass:0x1c3b4b,roof:0x364953},
  'marina-lounge': {style:'retail',floors:2,floor:3.2,ground:3.8,stone:0x9b8c88,trim:0x4d5360,glass:0x224253,roof:0x565b66},
  'synth-records': {style:'retail',floors:1,floor:3.0,ground:3.7,stone:0xac9a8d,trim:0x655550,glass:0x2a4055,roof:0x6a625a},
};
type Box = [x:number,y:number,z:number,w:number,h:number,d:number];
function batch(group:THREE.Group, material:THREE.Material, boxes:Box[], shadow=false) {
  if(!boxes.length) return;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,boxes.length);
  const matrix=new THREE.Matrix4();
  for(let i=0;i<boxes.length;i++) {
    const [x,y,z,w,h,d]=boxes[i];
    mesh.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,y,z));
  }
  mesh.instanceMatrix.needsUpdate=true;
  mesh.castShadow=shadow; mesh.receiveShadow=true;
  mesh.computeBoundingSphere();
  group.add(mesh);
}
function material(color:number,roughness=.7,metalness=.1) {
  return new THREE.MeshStandardMaterial({color,roughness,metalness});
}

let facadeMap:THREE.CanvasTexture|undefined;
function surfaceTexture(maxAniso:number) {
  if(facadeMap) return facadeMap;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d')!,image=ctx.createImageData(128,128);
  let seed=6621;
  for(let y=0;y<128;y++)for(let x=0;x<128;x++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const grain=(seed/4294967296-.5)*22;
    const seam=y%43===0?-8:0;
    const tone=225+grain+seam;
    const index=(y*128+x)*4;
    image.data[index]=tone;image.data[index+1]=tone;image.data[index+2]=tone;image.data[index+3]=255;
  }
  ctx.putImageData(image,0,0);
  facadeMap=new THREE.CanvasTexture(canvas);
  facadeMap.wrapS=facadeMap.wrapT=THREE.RepeatWrapping;
  facadeMap.colorSpace=THREE.SRGBColorSpace;facadeMap.anisotropy=Math.min(8,maxAniso);
  return facadeMap;
}
function tiledBuildingGeometry(w:number,h:number,d:number) {
  const geo=new THREE.BoxGeometry(w,h,d);
  const uv=geo.getAttribute('uv');
  for(let i=0;i<uv.count;i++){
    const side=Math.floor(i/4);
    const sx=side<2?d:w,sy=side===2||side===3?d:h;
    uv.setXY(i,uv.getX(i)*sx/3.5,uv.getY(i)*sy/3.5);
  }
  return geo;
}
function signTexture(label:string, accent:string, aniso:number) {
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=80;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#17212a';c.fillRect(0,0,512,80);
  c.fillStyle='#283640';c.fillRect(0,0,512,3);
  c.fillStyle=accent;c.fillRect(12,65,488,3);
  c.fillStyle='#f4f2df';
  c.font='600 36px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';
  c.fillText(label,256,35,476);
  const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=aniso;
  return t;
}
let canopyGeometry: THREE.BufferGeometry | undefined;
function canopyMesh(mat:THREE.Material,width:number) {
  if(!canopyGeometry) {
    canopyGeometry=new THREE.BufferGeometry();
    canopyGeometry.setAttribute('position',new THREE.Float32BufferAttribute(sculptedPositions.awning,3));
    canopyGeometry.computeVertexNormals();canopyGeometry.computeBoundingSphere();
  }
  const mesh=new THREE.Mesh(canopyGeometry,mat);
  mesh.scale.set(width,.38,1.4);mesh.castShadow=true;return mesh;
}

// Conservative height for camera occlusion (including roof details).
export function cityBuildingHeight(b: CityBuilding) {
  const profile = designs[b.id] ?? designs['synth-records'];
  return profile.ground + profile.floors * profile.floor +
    (profile.style === 'glass' ? 4.7 : 2.7);
}

/** Each landmark has a distinct architectural language, floor heights and real 3D fenestration.
 * Batched glass, mullions, stonework and roof details keep draw calls bounded by material. */
export function createCityBuilding(b:CityBuilding, scale:number, maxAniso:number) {
  const profile=designs[b.id]??designs['synth-records'];
  const w=b.w/scale,d=b.h/scale;
  const h=profile.ground+profile.floors*profile.floor;
  const group=new THREE.Group();
  group.name=b.id;
  group.position.set((b.x+b.w/2)/scale,0,(b.y+b.h/2)/scale);
  const wall=material(profile.stone,.84,.04);
  wall.map=surfaceTexture(maxAniso);wall.bumpMap=wall.map;wall.bumpScale=.045;
  const trim=material(profile.trim,.62,.24);
  const roof=material(profile.roof,.85,.12);
  const glass=material(profile.glass,.24,.52);
  glass.envMapIntensity=.68;
  const lit=new THREE.MeshStandardMaterial({color:0xc1a784,emissive:0xe8bd79,emissiveIntensity:.35,roughness:.44,metalness:.12});
  const inset=material(0x182631,.8,.06);
  const neon=new THREE.MeshStandardMaterial({color:b.neonColor,emissive:b.neonColor,emissiveIntensity:1.15,roughness:.45});
  const body=new THREE.Mesh(tiledBuildingGeometry(w,h,d),wall);
  body.position.y=h/2;body.castShadow=true;body.receiveShadow=true;group.add(body);
  const frame:Box[]=[],panes:Box[]=[],occupied:Box[]=[],recess:Box[]=[],roofParts:Box[]=[],lights:Box[]=[],stoneParts:Box[]=[];
  const industrial=profile.style==='garage'||profile.style==='warehouse';
  const low=industrial||profile.style==='cafe'||profile.style==='retail';
  const tower=profile.style==='glass';
  const hospitality=profile.style==='hotel'||profile.style==='motel';
  const facade=(side:number,u:number,y:number,span:number,height:number,depth:number,offset:number):Box=>{
    if(side===0||side===2) return [u,y,(side===0?1:-1)*(d/2+offset),span,height,depth];
    return [(side===1?1:-1)*(w/2+offset),y,u,depth,height,span];
  };
  // Ground plinth and narrow roof parapet. All main solids remain within original footprint.
  for(let side=0;side<4;side++) {
    const width=side%2===0?w:d;
    const p=(arr:Box[],u:number,y:number,span:number,ht:number,depth=.12,offset=.04)=>arr.push(facade(side,u,y,span,ht,depth,offset));
    p(stoneParts,0,.16,width,.32,.14,.045);
    p(frame,0,profile.ground-.12,width,.22,.18,.06);
    p(frame,0,h-.13,width,.27,.20,.06);
    p(roofParts,0,h+.24,width,.48,.21,.02);

    // Upper storeys use glass panes rather than a repetitive painted window texture.
    const target=industrial?3.4:tower?1.8:profile.style==='deco'?2.6:2.7;
    const columns=Math.max(3,Math.floor((width-1)/target));
    const pitch=(width-1.0)/columns;
    for(let f=0;f<profile.floors;f++) {
      const cy=profile.ground+(f+.5)*profile.floor;
      if(!industrial) {
        p(stoneParts,0,profile.ground+f*profile.floor+.12,width,.16,.16,.065);
      }
      for(let c=0;c<columns;c++) {
        const u=(c-(columns-1)/2)*pitch;
        const tall=tower||profile.style==='deco';
        const ph=industrial?.92:profile.floor*(tall?.78:.64);
        const pw=pitch*(tower?.88:industrial?.82:hospitality?.66:.69);
        p(recess,u,cy,pw+.13,ph+.16,.10,.045);
        const litWindow=((c*17+f*23+side*13+b.id.length*7)%19)<(industrial?2:5);
        p(litWindow?occupied:panes,u,cy,pw,ph,.08,.115);
        p(frame,u,cy,.06,ph,.10,.165);
        if(!industrial) p(frame,u,cy-ph/2-.06,pw+.17,.10,.22,.13);
        if(hospitality && (side===0||side===2) && f>0) {
          p(stoneParts,u,cy-ph/2-.23,pw+.24,.18,.62,.31);
          p(frame,u,cy-ph/2+.13,pw+.24,.055,.055,.61);
          p(frame,u-pw*.47,cy-ph/2-.02,.045,.32,.055,.61);
          p(frame,u+pw*.47,cy-ph/2-.02,.045,.32,.055,.61);
        }
      }
      if(tower) p(frame,0,profile.ground+f*profile.floor,width,.105,.22,.04);
    }
    // Vertical corner and structural pilasters give facades depth.
    if(!industrial) {
      const pilasters=profile.style==='deco'?Math.max(4,Math.floor(width/4.5)):tower?columns+1:Math.max(3,Math.floor(width/6));
      for(let i=0;i<pilasters;i++) {
        const u=(i/(pilasters-1)-.5)*(width-.46);
        p(frame,u,(h+profile.ground)/2,profile.style==='deco'?.38:.14,h-profile.ground,.17,.11);
      }
    } else {
      // Corrugated metal cladding and loading bays distinguish industrial buildings.
      for(let u=-width*.5+.28;u<width*.5;u+=.71) p(frame,u,profile.ground*.54,.045,profile.ground*.80,.07,.055);
    }

    const mainFace = side===0 || (side===1 && industrial);
    if(industrial && mainFace) {
      const bays=Math.max(2,Math.min(5,Math.floor(width/5.5)));
      const pitch=(width-1.8)/bays;
      for(let i=0;i<bays;i++) {
        const u=(i-(bays-1)/2)*pitch,bw=pitch*.76;
        p(recess,u,1.82,bw,3.35,.13,.10);
        for(let row=0;row<10;row++) p(frame,u,.35+row*.30,bw-.15,.21,.09,.19);
        p(stoneParts,u,3.58,bw+.28,.18,.28,.14);
        p(lights,u,3.78,bw*.50,.065,.11,.20);
      }
    } else {
      // Storefront windows and recessed doors on street-level retail / office bases.
      const cols=Math.max(3,Math.floor((width-1.4)/3.2));
      const pitch=(width-1.2)/cols;
      for(let i=0;i<cols;i++) {
        const u=(i-(cols-1)/2)*pitch;
        const entrance=mainFace&&i===Math.floor(cols/2);
        const gh=entrance?2.80:profile.ground*.58;
        const yy=entrance?gh*.5+.13:gh*.5+.54;
        const span=pitch*.77;
        p(recess,u,yy,span+.14,gh+.16,.11,.045);
        p((profile.style==='cafe'&&mainFace&&!entrance)?occupied:panes,u,yy,span,gh,.09,.125);
        p(frame,u,yy,.075,gh,.10,.18);
        p(frame,u,yy+.35,span,.065,.10,.18);
        if(entrance) {
          p(frame,u-span*.10,1.18,.045,.38,.12,.21);
          p(frame,u+span*.10,1.18,.045,.38,.12,.21);
        }
      }
      if(profile.style==='deco'&&mainFace) {
        for(let i=-3;i<=3;i++) p(stoneParts,i*width*.13,profile.ground*.5,.52,profile.ground,.46,.20);
      }
      if(mainFace) p(stoneParts,0,profile.ground-.33,width*.92,.27,.46,.18);
    }
  }
  // Rooftops: layered crowns, roof equipment, and thin accent lines, not neon boxes.
  roofParts.push([0,h+.29,0,w*.76,.58,d*.72]);
  if(tower||profile.style==='deco'||profile.style==='hotel') {
    roofParts.push([0,h+1.24,0,w*.58,1.40,d*.60],[w*.06,h+2.28,-d*.05,w*.35,.68,d*.39]);
    if(tower) {
      roofParts.push([w*.07,h+3.3,-d*.05,.18,2.45,.18]);
      lights.push([w*.07,h+4.54,-d*.05,.28,.19,.28]);
    }
  } else {
    const count=Math.max(2,Math.floor(w/7));
    for(let i=0;i<count;i++) {
      const x=(i-(count-1)/2)*3.1;
      roofParts.push([x,h+.85,-d*.18,1.8,1.05,1.65]);
      for(let j=0;j<4;j++) frame.push([x,h+.85,-d*.18-.84+j*.09,1.5,.10,.05]);
    }
  }
  if(low||profile.style==='entertainment'||hospitality) {
    const canopy=canopyMesh(trim,Math.min(w*.62,12));
    canopy.position.set(0,profile.ground-.58,d/2+.54);group.add(canopy);
    lights.push([0,profile.ground-.67,d/2+1.13,Math.min(w*.59,11.5),.055,.07]);
  }
  // Refined sign mounted over entrance, not oversized lettering across the windows.
  if(b.label) {
    const sw=Math.min(w*.64,Math.max(5.4,b.label.length*.36));
    const sh=sw*80/512;
    const signMat=new THREE.MeshBasicMaterial({map:signTexture(b.label,b.neonColor,maxAniso)});
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(sw,sh),signMat);
    const y=profile.ground+.26;
    sign.position.set(0,y,d/2+.24);group.add(sign);
    if(industrial) {
      const sideSign=sign.clone();sideSign.rotation.y=Math.PI/2;
      sideSign.position.set(w/2+.24,y,0);group.add(sideSign);
    }
  }
  batch(group,trim,frame);
  batch(group,glass,panes);
  batch(group,lit,occupied);
  batch(group,inset,recess);
  batch(group,roof,roofParts,true);
  batch(group,wall,stoneParts);
  batch(group,neon,lights);
  return group;
}
