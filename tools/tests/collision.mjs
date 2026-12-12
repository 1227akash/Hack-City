// Run: node --import tsx tools/tests/collision.mjs
import assert from 'node:assert/strict';
import {
  createCollisionWorld, createAmbientTraffic, circle, box, bounds, overlaps,
  vehicleShape, moveWalker, moveVehicle, advanceTraffic, planWalk, clearSegment,
  findVehicleExit, nearestClear, PLAYER_RADIUS, NPC_RADIUS, SPORTS_CAR,
} from '../../src/game/collision.ts';
import { INITIAL_VEHICLES, NPC_PLACEMENTS, WATER_RECT, WORLD_WIDTH } from '../../src/game/cityLayout.ts';

const world=createCollisionWorld();
const scenery=world.colliders.filter(b=>/^(tree|streetlight|flowers|bench)-/.test(b.id));
assert.equal(scenery.length,16+10+50+25);
let impacts=0;
for(const b of scenery) {
  const shape=b.shape;
  const start={x:shape.x-100,y:shape.y};
  const walk=moveWalker(start,240,0,p=>overlaps(circle(p.x,p.y,PLAYER_RADIUS),shape));
  assert.ok(walk.hit&&walk.x<shape.x&&!overlaps(circle(walk.x,walk.y,PLAYER_RADIUS),shape), `Walking tunneled through ${b.id}`);
  const drive=moveVehicle({...start,angle:0},240,0,p=>overlaps(vehicleShape(p),shape));
  assert.ok(drive.hit&&drive.x<shape.x&&!overlaps(vehicleShape(drive),shape), `Driving tunneled through ${b.id}`);
  impacts+=2;
}

// Chassis length and width both matter; two rotated cars can't interpenetrate on turns.
const parked=vehicleShape({x:130,y:400,angle:Math.PI/2});
const crash=moveVehicle({x:0,y:400,angle:0},300,0,p=>overlaps(vehicleShape(p),parked));
assert.ok(crash.hit&&crash.x<130&&!overlaps(vehicleShape(crash),parked));
const neighbour=vehicleShape({x:100,y:431.5,angle:0});
const turning=moveVehicle({x:100,y:400,angle:0},0,Math.PI/2,p=>overlaps(vehicleShape(p),neighbour));
assert.ok(turning.hit&&!overlaps(vehicleShape(turning),neighbour)&&turning.angle<Math.PI/2);
const walkerNearCar=moveWalker({x:0,y:400},240,0,p=>overlaps(circle(p.x,p.y,PLAYER_RADIUS),parked));
assert.ok(walkerNearCar.hit&&!overlaps(circle(walkerNearCar.x,walkerNearCar.y,PLAYER_RADIUS),parked));

// A diagonal walk should slide smoothly along a wall, but not enter it.
const wall=box(100,100,5,100);
const slide=moveWalker({x:60,y:80},80,75,p=>overlaps(circle(p.x,p.y,PLAYER_RADIUS),wall));
assert.ok(slide.hit&&slide.x<100&&slide.y>120&&!overlaps(circle(slide.x,slide.y,PLAYER_RADIUS),wall));

// Both player and NPC spawn points are still usable, with all new objects.
const traffic=createAmbientTraffic();
const staticActors=[...INITIAL_VEHICLES.map(v=>({id:v.id,shape:vehicleShape(v)})),
  ...Object.values(NPC_PLACEMENTS).map(n=>({id:n.id,shape:circle(n.x,n.y,NPC_RADIUS)}))];
const actors=[...staticActors,...traffic.map(v=>({id:v.id,shape:vehicleShape(v,true)}))];
for(const body of actors)assert.ok(!world.blocked(body.shape,{ambient:body.id.startsWith('traffic'),dynamic:actors.filter(x=>x!==body)}),body.id+' has overlapping spawn');
for(const npc of Object.values(NPC_PLACEMENTS))assert.ok(!world.blocked(circle(npc.spawnPlayerX,npc.spawnPlayerY,PLAYER_RADIUS),{dynamic:actors}));

// Simulate five minutes of moving intersection traffic at 60 Hz, including police speed.
let moved=traffic.map(()=>0);
for(let frame=0;frame<60*300;frame++)for(let i=0;i<traffic.length;i++){
  const car=traffic[i],dynamic=[...staticActors,...traffic.filter(v=>v!==car).map(v=>({id:v.id,shape:vehicleShape(v,true)}))];
  const blocked=p=>world.blocked(vehicleShape(p,true),{ambient:true,dynamic});
  moved[i]+=advanceTraffic(car,1/60,car.isPolice?1.55:1,blocked);
  assert.ok(!blocked(car),`Traffic collision at frame ${frame}: ${car.id}`);
}
assert.ok(moved.every(x=>x>3000),'A traffic lane stopped progressing');

// A car waits for an occupied route spawn instead of teleporting into the other vehicle.
const wrapping={...createAmbientTraffic()[0],x:WORLD_WIDTH+64};
const occupiedSpawn=vehicleShape({x:-65,y:wrapping.y,angle:0},true);
advanceTraffic(wrapping,1,1,p=>overlaps(vehicleShape(p,true),occupiedSpawn));
assert.ok(wrapping.x>WORLD_WIDTH,'Occupied respawn was not blocked');
advanceTraffic(wrapping,1,1,()=>false);
assert.equal(wrapping.x,-65);

// Foot routes detour around scenery rather than walking through it.
const footBlocked=p=>world.blocked(circle(p.x,p.y,PLAYER_RADIUS),{allowPier:true});
const from={x:525,y:1085},to={x:1525,y:825};
const path=planWalk(from,to,footBlocked);
assert.ok(path&&path.length>1,'Expected route around a building');
let previous=from;
for(const waypoint of path){assert.ok(clearSegment(previous,waypoint,footBlocked));previous=waypoint;}
assert.ok(Math.hypot(previous.x-to.x,previous.y-to.y)<1);
const flower=scenery.find(b=>b.id.startsWith('flowers'));
const near=nearestClear(flower.shape,footBlocked,95);
assert.ok(near&&!footBlocked(near),'No safe way to approach requested flower planter');

// Exiting a car must never place the player inside the car, a wall or another car.
const car={x:100,y:100,angle:0};
const carBody=vehicleShape(car);
const exit=findVehicleExit(car,p=>overlaps(circle(p.x,p.y,PLAYER_RADIUS),carBody)||p.y<100);
assert.ok(exit&&exit.y>100&&!overlaps(circle(exit.x,exit.y,PLAYER_RADIUS),carBody));
assert.equal(findVehicleExit(car,()=>true),null);
const checkpoint=world.colliders.find(b=>b.checkpointOnly);
assert.ok(world.blocked(checkpoint.shape,{checkpoint:true}));
const waterCar=vehicleShape({x:500,y:WATER_RECT.y-10,angle:Math.PI/2});
assert.ok(world.blocked(waterCar,{ambient:true}),'Car nose extends into water');
console.log(`PASS: ${impacts} scenery impact cases, rotated car impacts, sliding, safe spawns/exits, obstacle-avoiding paths, occupied traffic respawn, and 300 seconds of traffic (108,000 vehicle updates) without overlapping vehicles.`);
