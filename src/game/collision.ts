import { BUILDINGS, CHECKPOINT_BARRICADES, PALM_TREES, STREET_LIGHTS, WATER_RECT, WORLD_WIDTH, WORLD_HEIGHT, PIER_RECT, type Rect } from './cityLayout';
import { getStreetDecorations } from './landscaping';

export interface Point { x:number; y:number }
export interface Circle extends Point { kind:'circle'; radius:number }
export interface OrientedBox extends Point { kind:'box'; halfLength:number; halfWidth:number; angle:number }
export type Collider = Circle | OrientedBox;
export interface Body { id:string; shape:Collider }
export interface VehiclePose extends Point { angle:number }
export interface TrafficVehicle extends VehiclePose {
  id:string; vx:number; vy:number; color:string; isPolice:boolean;
}

// All collision measurements use layout pixels (10 px = 1 world metre).
export const PLAYER_RADIUS=7.5;
export const NPC_RADIUS=7;
export const SPORTS_CAR={halfLength:25.5,halfWidth:12.4};
export const AMBIENT_CAR={halfLength:23.5,halfWidth:11.8};
const STEP=2.5;
const EPS=1e-6;
export const circle=(x:number,y:number,radius:number):Circle=>({kind:'circle',x,y,radius});
export const box=(x:number,y:number,halfLength:number,halfWidth:number,angle=0):OrientedBox=>({kind:'box',x,y,halfLength,halfWidth,angle});
export const vehicleShape=(pose:VehiclePose,ambient=false):OrientedBox=>{
  const size=ambient?AMBIENT_CAR:SPORTS_CAR;
  return box(pose.x,pose.y,size.halfLength,size.halfWidth,pose.angle);
};
export function bounds(s:Collider):Rect {
  if(s.kind==='circle')return {x:s.x-s.radius,y:s.y-s.radius,w:2*s.radius,h:2*s.radius};
  const c=Math.abs(Math.cos(s.angle)),q=Math.abs(Math.sin(s.angle));
  const hx=s.halfLength*c+s.halfWidth*q,hy=s.halfLength*q+s.halfWidth*c;
  return {x:s.x-hx,y:s.y-hy,w:2*hx,h:2*hy};
}
const rectsOverlap=(a:Rect,b:Rect)=>a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y;
function circleBox(c:Circle,b:OrientedBox) {
  const dx=c.x-b.x,dy=c.y-b.y,co=Math.cos(b.angle),si=Math.sin(b.angle);
  const u=dx*co+dy*si,v=-dx*si+dy*co;
  const du=Math.max(Math.abs(u)-b.halfLength,0),dv=Math.max(Math.abs(v)-b.halfWidth,0);
  return du*du+dv*dv<c.radius*c.radius-EPS;
}
/** SAT on the two cars' real oriented footprints, with exact circle/box contacts for walkers. */
export function overlaps(a:Collider,b:Collider):boolean {
  if(!rectsOverlap(bounds(a),bounds(b)))return false;
  if(a.kind==='circle'&&b.kind==='circle')return (a.x-b.x)**2+(a.y-b.y)**2<(a.radius+b.radius)**2-EPS;
  if(a.kind==='circle'&&b.kind==='box')return circleBox(a,b);
  if(a.kind==='box'&&b.kind==='circle')return circleBox(b,a);
  if(a.kind!=='box'||b.kind!=='box')return false;
  const ca=Math.cos(a.angle),sa=Math.sin(a.angle),cb=Math.cos(b.angle),sb=Math.sin(b.angle);
  const dx=b.x-a.x,dy=b.y-a.y;
  const axes=[[ca,sa],[-sa,ca],[cb,sb],[-sb,cb]];
  for(const [u,v] of axes){
    const ra=a.halfLength*Math.abs(u*ca+v*sa)+a.halfWidth*Math.abs(-u*sa+v*ca);
    const rb=b.halfLength*Math.abs(u*cb+v*sb)+b.halfWidth*Math.abs(-u*sb+v*cb);
    if(Math.abs(dx*u+dy*v)>=ra+rb-EPS)return false;
  }
  return true;
}
const rectBox=(r:Rect)=>box(r.x+r.w/2,r.y+r.h/2,r.w/2,r.h/2);
interface StaticBody extends Body { checkpointOnly?:boolean }
export function createStaticColliders(scale=10):StaticBody[] {
  const staticBodies:StaticBody[]=[
    ...BUILDINGS.map(b=>({id:b.id,shape:rectBox(b)})),
    ...CHECKPOINT_BARRICADES.map((r,i)=>({id:'checkpoint-'+i,shape:rectBox(r),checkpointOnly:true})),
    ...PALM_TREES.map((p,i)=>{
      const factor=.88+(p.radius-21)*.08;
      return {id:'tree-'+i,shape:circle(p.x,p.y,.39*scale*factor)};
    }),
    ...STREET_LIGHTS.map((p,i)=>({id:'streetlight-'+i,shape:circle(p.x,p.y,.39*scale)})),
    ...getStreetDecorations(scale).map((p,i)=>({
      id:p.kind+'-'+i,
      shape:box(p.x*scale,p.z*scale,(p.kind==='flowers'?1.36:1.08)*scale,(p.kind==='flowers'?.59:.43)*scale,-p.yaw),
    })),
  ];
  return staticBodies;
}
/** Static grid built once; broad-phase queries only touch neighbouring cells. */
export function createCollisionWorld(scale=10) {
  const colliders=createStaticColliders(scale),cellSize=100;
  const cells=new Map<string,StaticBody[]>();
  const eachCell=(r:Rect,visit:(key:string)=>boolean)=>{
    for(let i=Math.floor(r.x/cellSize);i<=Math.floor((r.x+r.w)/cellSize);i++)
      for(let j=Math.floor(r.y/cellSize);j<=Math.floor((r.y+r.h)/cellSize);j++)
        if(visit(i+':'+j))return true;
    return false;
  };
  for(const body of colliders)eachCell(bounds(body.shape),key=>{
    const list=cells.get(key)??[];list.push(body);cells.set(key,list);return false;
  });
  function blocked(shape:Collider, options:{checkpoint?:boolean;allowPier?:boolean;ambient?:boolean;dynamic?:readonly Body[]}={}):boolean {
    const r=bounds(shape);
    if(!options.ambient&&(r.x<18||r.x+r.w>WORLD_WIDTH-18||r.y<18||r.y+r.h>WORLD_HEIGHT-18))return true;
    if(r.y+r.h>WATER_RECT.y) {
      const onPier=options.allowPier&&r.x>=PIER_RECT.x+6&&r.x+r.w<=PIER_RECT.x+PIER_RECT.w-6&&r.y+r.h<=PIER_RECT.y+PIER_RECT.h-6;
      if(!onPier)return true;
    }
    if(eachCell(r,key=>(cells.get(key)??[]).some(b=>(!b.checkpointOnly||options.checkpoint)&&overlaps(shape,b.shape))))return true;
    return (options.dynamic??[]).some(b=>overlaps(shape,b.shape));
  }
  return {colliders,blocked};
}
export type CollisionWorld=ReturnType<typeof createCollisionWorld>;

/** Continuous-ish swept movement, sliced into tiny safe increments to avoid tunnelling.
 * Walkers slide along solid edges instead of stopping their entire diagonal motion. */
export function moveWalker(start:Point,dx:number,dy:number,blocked:(p:Point)=>boolean) {
  let x=start.x,y=start.y,hit=false;
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dy)/STEP));
  const sx=dx/count,sy=dy/count;
  for(let i=0;i<count;i++) {
    if(!blocked({x:x+sx,y:y+sy})){x+=sx;y+=sy;continue;}
    hit=true;
    if(sx!==0&&!blocked({x:x+sx,y}))x+=sx;
    if(sy!==0&&!blocked({x,y:y+sy}))y+=sy;
  }
  return {x,y,hit,distance:Math.hypot(x-start.x,y-start.y)};
}
/** Substep translation AND steering, testing the whole rotated chassis at each step. */
export function moveVehicle(start:VehiclePose,distance:number,turn:number,blocked:(p:VehiclePose)=>boolean) {
  let x=start.x,y=start.y,angle=start.angle,hit=false,travel=0;
  const count=Math.max(1,Math.ceil((Math.abs(distance)+Math.abs(turn)*Math.hypot(SPORTS_CAR.halfLength,SPORTS_CAR.halfWidth))/STEP));
  const advance=distance/count,rotate=turn/count;
  for(let i=0;i<count;i++) {
    const a=angle+rotate,nx=x+Math.cos(a)*advance,ny=y+Math.sin(a)*advance;
    if(blocked({x:nx,y:ny,angle:a})){
      hit=true;
      // Steering alone can still be possible when a bumper is touching something.
      if(rotate!==0&&!blocked({x,y,angle:a}))angle=a;
      break;
    }
    x=nx;y=ny;angle=a;travel+=Math.abs(advance);
  }
  return {x,y,angle,hit,distance:travel};
}
export function nearestClear(origin:Point,blocked:(p:Point)=>boolean,maxRadius=100):Point|null {
  if(!blocked(origin))return {x:origin.x,y:origin.y};
  for(let r=5;r<=maxRadius;r+=5) {
    const count=Math.max(8,Math.ceil(2*Math.PI*r/7));
    for(let i=0;i<count;i++){
      const angle=i/count*2*Math.PI,p={x:origin.x+Math.cos(angle)*r,y:origin.y+Math.sin(angle)*r};
      if(!blocked(p))return p;
    }
  }
  return null;
}

export function createAmbientTraffic():TrafficVehicle[] {
  return [
    {id:'traffic-0',x:200,y:285,vx:115,vy:0,angle:0,color:'#38BDF8',isPolice:false},
    {id:'traffic-1',x:1650,y:365,vx:-125,vy:0,angle:Math.PI,color:'#F472B6',isPolice:false},
    // Shift the eastbound lane slightly away from the parked Synthline GT.
    {id:'traffic-2',x:450,y:854,vx:135,vy:0,angle:0,color:'#F59E0B',isPolice:false},
    {id:'traffic-3',x:1920,y:915,vx:-110,vy:0,angle:Math.PI,color:'#818CF8',isPolice:false},
    {id:'traffic-4',x:1165,y:120,vx:0,vy:125,angle:Math.PI/2,color:'#0F172A',isPolice:true},
    {id:'traffic-5',x:625,y:1050,vx:0,vy:-120,angle:-Math.PI/2,color:'#0F172A',isPolice:true},
  ];
}
/** Ambient traffic shares the same collision checks as player cars.
 * Re-enter the route only if the spawn footprint is free; never teleport into another vehicle. */
export function advanceTraffic(car:TrafficVehicle,dt:number,multiplier:number,blocked:(p:VehiclePose)=>boolean) {
  const horizontal=car.vx!==0,dir=Math.sign(horizontal?car.vx:car.vy);
  const limitLow=-65,limitHigh=horizontal?WORLD_WIDTH+65:WATER_RECT.y-AMBIENT_CAR.halfLength-5;
  const coord=horizontal?car.x:car.y,remaining=Math.max(0,dir>0?limitHigh-coord:coord-limitLow);
  const distance=Math.min(remaining,Math.hypot(car.vx,car.vy)*multiplier*dt);
  const next=moveVehicle(car,distance,0,blocked);
  car.x=next.x;car.y=next.y;
  if(!next.hit&&remaining-distance<EPS) {
    const spawn=horizontal?{x:dir>0?limitLow:limitHigh,y:car.y,angle:car.angle}:{x:car.x,y:dir>0?limitLow:limitHigh,angle:car.angle};
    if(!blocked(spawn)){car.x=spawn.x;car.y=spawn.y;}
  }
  return next.distance;
}

/** Check a segment, including narrow obstacles between grid nodes. */
export function clearSegment(from:Point,to:Point,blocked:(p:Point)=>boolean):boolean {
  const n=Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)/4));
  for(let i=1;i<=n;i++){
    const t=i/n;
    if(blocked({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t}))return false;
  }
  return true;
}

/** On-demand A* for click-to-walk and NPC patrols. Direct clear paths cost no grid search. */
export function planWalk(from:Point,requested:Point,blocked:(p:Point)=>boolean):Point[]|null {
  const goal=nearestClear(requested,blocked,95);
  if(!goal)return null;
  if(clearSegment(from,goal,blocked))return [goal];
  const step=12,cols=Math.ceil(WORLD_WIDTH/step)+1,rows=Math.ceil(WORLD_HEIGHT/step)+1;
  const size=cols*rows,g=new Float64Array(size);g.fill(Infinity);
  const previous=new Int32Array(size);previous.fill(-1);
  const closed=new Uint8Array(size),clear=new Int8Array(size);
  const point=(i:number):Point=>({x:i%cols*step,y:Math.floor(i/cols)*step});
  const valid=(i:number)=>{
    if(clear[i]===0)clear[i]=blocked(point(i))?-1:1;
    return clear[i]===1;
  };
  type Entry={id:number;score:number};
  const heap:Entry[]=[];
  const push=(e:Entry)=>{
    let i=heap.length;heap.push(e);
    while(i>0){const p=(i-1)>>1;if(heap[p].score<=e.score)break;heap[i]=heap[p];i=p;}heap[i]=e;
  };
  const pop=()=>{
    const first=heap[0],last=heap.pop()!;
    if(heap.length){let i=0;while(i*2+1<heap.length){let n=i*2+1;if(n+1<heap.length&&heap[n+1].score<heap[n].score)n++;if(heap[n].score>=last.score)break;heap[i]=heap[n];i=n;}heap[i]=last;}
    return first;
  };
  const heuristic=(p:Point)=>Math.hypot(p.x-goal.x,p.y-goal.y);
  const sx=Math.round(from.x/step),sy=Math.round(from.y/step);
  // A current character need not be standing exactly on the navigation grid.
  for(let y=Math.max(0,sy-2);y<=Math.min(rows-1,sy+2);y++)for(let x=Math.max(0,sx-2);x<=Math.min(cols-1,sx+2);x++){
    const id=y*cols+x,p=point(id);
    if(!valid(id)||!clearSegment(from,p,blocked))continue;
    g[id]=Math.hypot(p.x-from.x,p.y-from.y);push({id,score:g[id]+heuristic(p)});
  }
  let end=-1,visits=0;
  while(heap.length&&visits<20000){
    const {id}=pop();if(closed[id])continue;closed[id]=1;visits++;
    const p=point(id);
    if(heuristic(p)<step*2.2&&clearSegment(p,goal,blocked)){end=id;break;}
    const x=id%cols,y=Math.floor(id/cols);
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      if(!(dx||dy)||x+dx<0||x+dx>=cols||y+dy<0||y+dy>=rows)continue;
      const next=(y+dy)*cols+x+dx;
      if(closed[next]||!valid(next))continue;
      if(dx&&dy&&(!valid(y*cols+x+dx)||!valid((y+dy)*cols+x)))continue;
      const nextG=g[id]+(dx&&dy?Math.SQRT2:1)*step;
      if(nextG>=g[next]||!clearSegment(p,point(next),blocked))continue;
      g[next]=nextG;previous[next]=id;push({id:next,score:nextG+heuristic(point(next))});
    }
  }
  if(end<0)return null;
  const points:Point[]=[goal];
  for(let i=end;i>=0;i=previous[i])points.push(point(i));
  points.reverse();
  // Smooth navigational stair-steps without cutting through solid corners.
  const result:Point[]=[];
  let pos=from,index=0;
  while(index<points.length) {
    let next=index;
    while(next+1<points.length&&clearSegment(pos,points[next+1],blocked))next++;
    result.push(points[next]);pos=points[next];index=next+1;
  }
  return result;
}

export function findVehicleExit(car:VehiclePose,blocked:(p:Point)=>boolean,corridorBlocked?:(p:Point)=>boolean):Point|null {
  const safe=(p:Point)=>!blocked(p)&&(!corridorBlocked||clearSegment(car,p,corridorBlocked));
  for(const distance of [SPORTS_CAR.halfWidth+PLAYER_RADIUS+3,SPORTS_CAR.halfWidth+PLAYER_RADIUS+8]) {
    for(const side of [-1,1]){
      const angle=car.angle+side*Math.PI/2,p={x:car.x+Math.cos(angle)*distance,y:car.y+Math.sin(angle)*distance};
      if(safe(p))return p;
    }
  }
  for(const angle of [car.angle+Math.PI,car.angle]){
    const distance=SPORTS_CAR.halfLength+PLAYER_RADIUS+3,p={x:car.x+Math.cos(angle)*distance,y:car.y+Math.sin(angle)*distance};
    if(safe(p))return p;
  }
  return null;
}
