import * as THREE from 'three';
import { ROAD_RECTS, type Rect } from './cityLayout';

type Surface = 'asphalt' | 'paving' | 'wood' | 'water';
/** Small, deterministic, mipmapped, tileable materials. No external downloads. */
export function createSurfaceTexture(kind: Surface, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(256,256);
  let seed = 14937;
  const random = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296);
  for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
    let base:number[], noise = (random()-.5)*17;
    if(kind==='asphalt') {
      base = [108,113,123];
      noise += random()>.985 ? 25 : 0;
    } else if(kind==='paving') {
      const seam = x%64<2 || (y+(Math.floor(x/64)%2)*32)%64<2;
      base = seam ? [75,78,88] : [133,135,147];
    } else if(kind==='wood') {
      const seam = x%32<2 || (y+Math.floor(x/32)*64)%256<2;
      noise += Math.sin(x*.46 + 2*Math.sin(y*Math.PI/128))*12;
      base = seam ? [58,44,41] : [133,102,87];
    } else {
      const ripple = Math.sin(y*Math.PI/16+Math.sin(x*Math.PI/64)*1.8)
        + Math.sin(y*Math.PI/32-x*Math.PI/32)*.5;
      base = [111,145,165];
      noise = ripple*12;
    }
    const i=(y*256+x)*4;
    for(let c=0;c<3;c++) image.data[i+c]=Math.min(255,Math.max(0,base[c]+noise));
    image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8,anisotropy);
  return texture;
}

/** Top face of a BoxGeometry gets metre-scaled UVs instead of stretching one tile. */
export function tileTop(geo: THREE.BoxGeometry, width: number, depth: number, tile: number) {
  const uv=geo.getAttribute('uv');
  for(let i=8;i<12;i++) uv.setXY(i,uv.getX(i)*width/tile,uv.getY(i)*depth/tile);
  uv.needsUpdate=true;
  return geo;
}

type Mark = [number,number,number,number];
function roadMarkBatch(marks: Mark[], mat: THREE.Material, height:number) {
  const geo=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const mesh=new THREE.InstancedMesh(geo,mat,marks.length);
  const m = new THREE.Matrix4();
  marks.forEach(([x,z,w,d],i)=>{
    m.makeScale(w,1,d).setPosition(x,height,z);
    mesh.setMatrixAt(i,m);
  });
  mesh.instanceMatrix.needsUpdate=true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Render the existing collision map, with no changes to drivable footprints. */
export function createRoadNetwork(scale:number, asphalt:THREE.Texture) {
  const group=new THREE.Group();
  const material=new THREE.MeshStandardMaterial({
    color:0x515a69,map:asphalt,bumpMap:asphalt,bumpScale:.025,
    roughness:.7,metalness:.08,
  });
  const horizontal=ROAD_RECTS.filter(r=>r.w>r.h);
  const vertical=ROAD_RECTS.filter(r=>r.w<r.h);
  function strip(r:Rect) {
    if(r.w<=0 || r.h<=0) return;
    const w=r.w/scale,d=r.h/scale;
    const geo=new THREE.PlaneGeometry(w,d);
    const uv=geo.getAttribute('uv');
    for(let i=0;i<uv.count;i++) uv.setXY(i,(r.x/scale+uv.getX(i)*w)/4,(r.y/scale+(1-uv.getY(i))*d)/4);
    geo.rotateX(-Math.PI/2);
    const mesh=new THREE.Mesh(geo,material);
    mesh.position.set((r.x+r.w/2)/scale,.025,(r.y+r.h/2)/scale);
    mesh.receiveShadow=true; group.add(mesh);
  }
  // Remove coplanar overlaps at junctions, eliminating intersection z-fighting.
  horizontal.forEach(strip);
  for(const r of vertical) {
    let y=r.y;
    for(const h of [...horizontal].sort((a,b)=>a.y-b.y)) {
      if(h.y>y) strip({...r,y,h:Math.min(h.y,r.y+r.h)-y});
      y=Math.max(y,h.y+h.h);
    }
    strip({...r,y,h:r.y+r.h-y});
  }

  const amber:Mark[]=[], white:Mark[]=[], curbs:Mark[]=[];
  for(const r of ROAD_RECTS) {
    const alongX=r.w>r.h;
    const start=(alongX?r.x:r.y)/scale;
    const end=start+(alongX?r.w:r.h)/scale;
    const across=(alongX?r.y:r.x)/scale;
    const width=(alongX?r.h:r.w)/scale;
    const cross=alongX? vertical:horizontal;
    const blocked=(p:number,pad=0)=>cross.some(c=>{
      const a=(alongX?c.x:c.y)/scale;
      const b=a+(alongX?c.w:c.h)/scale;
      return p>=a-pad&&p<=b+pad;
    });
    const add=(arr:Mark[],p:number,q:number,len:number,thickness:number)=>{
      arr.push(alongX?[p,q,len,thickness]:[q,p,thickness,len]);
    };
    // Dash lines and continuous-looking, segmented edge paint/curbs.
    for(let p=start+2.5;p<end-2.5;p+=5) {
      if(blocked(p,3)) continue;
      add(amber,p,across+width*.5,2.6,.16);
      for(const side of [0,1]) {
        add(white,p,across+(side===0?.63:width-.63),4.98,.13);
        add(curbs,p,across+(side===0?-.15:width+.15),4.98,.3);
      }
    }
    // Zebra crossings on each approach, leaving the central junction clear.
    for(const c of cross) {
      const a=(alongX?c.x:c.y)/scale;
      const b=a+(alongX?c.w:c.h)/scale;
      for(const p of [a-1.45,b+1.45]) {
        if(p<start+1.1 || p>end-1.1) continue;
        for(let q=across+1.15;q<across+width-.8;q+=1.30) add(white,p,q,1.7,.65);
      }
    }
  }
  group.add(
    roadMarkBatch(amber,new THREE.MeshStandardMaterial({color:0xe7aa38,roughness:.83}),.041),
    roadMarkBatch(white,new THREE.MeshStandardMaterial({color:0xcad1d5,roughness:.85}),.043),
    roadMarkBatch(curbs,new THREE.MeshStandardMaterial({color:0x778297,roughness:.95}),.012)
  );
  return {group,material};
}
