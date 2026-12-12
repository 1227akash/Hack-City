import { useEffect, useRef, useState, type CSSProperties } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  MessageSquare,
  Moon,
  Navigation,
  Sunset,
} from 'lucide-react';
import { computeDayNightTheme } from '../game/dayNightTheme';
import { createRoadNetwork, createSurfaceTexture, tileTop } from '../game/citySurfaces';
import { createCityBuilding, cityBuildingHeight } from '../game/architecture';
import { behindYaw, cameraClearance, cameraElevation, createFollowCamera, orbitCamera, recenterFollowCamera,
  updateCameraClearance, updateFollowCamera, walkInput, wrapAngle } from '../game/followCamera';
import { createPalmTree3D, createStreetLandscaping } from '../game/landscaping';
import {
  PLAYER_RADIUS, NPC_RADIUS, advanceTraffic, circle, clearSegment, createAmbientTraffic, createCollisionWorld,
  findVehicleExit, moveVehicle, moveWalker, nearestClear, overlaps, planWalk, vehicleShape,
  type Body, type Point, type TrafficVehicle, type VehiclePose,
} from '../game/collision';
import { EMOTION_STYLES, NPC_ORDER, NPC_PROFILES } from '../data/npcs';
import {
  BUILDINGS,
  CHECKPOINT_BARRICADES,
  INITIAL_VEHICLES,
  NPC_PLACEMENTS,
  PALM_TREES,
  PIER_RECT,
  ROAD_RECTS,
  STREET_LIGHTS,
  WATER_RECT,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type ParkedVehicle,
} from '../game/cityLayout';
import {
  createCharacterModel,
  createContactShadowTexture,
  createGetawayBoat3D,
  createLightFalloff,
  createPoliceChopper3D,
  createQuestBeacon3D,
  createStreetLamp3D,
  createVehicleModel,
  type CharacterRig,
  type VehicleRig,
} from '../game/models3d';
import type {
  NpcEmotion,
  NpcId,
  NpcRuntimeState,
  SideQuest,
  SpatialObservationType,
  WorldEffectsState,
  WorldState,
} from '../types/simulation';

const SCALE = 10; // 10 layout pixels = 1 Three.js meter (220m x 150m city)
const PIER9_INTERCEPT_POS = { x: 420, y: 1345 };
const cityPhysics = createCollisionWorld(SCALE);

const EMOTION_RING_HEX: Record<NpcEmotion, number> = {
  Neutral: 0x38bdf8,
  Friendly: 0x10b981,
  Suspicious: 0xf59e0b,
  Angry: 0xef4444,
  Panicked: 0xf43f8e,
};

const NPC_PATROL_ROUTES: Record<
  NpcId,
  {
    patrol: Array<{ x: number; y: number }>;
    shelter: { x: number; y: number };
  }
> = {
  marco: {
    patrol: [
      { x: 455, y: 1085 },
      { x: 486, y: 1126 },
      { x: 438, y: 1110 },
    ],
    shelter: { x: 448, y: 1072 },
  },
  elena: {
    patrol: [
      { x: 1525, y: 735 },
      { x: 1554, y: 762 },
      { x: 1495, y: 752 },
    ],
    shelter: { x: 1515, y: 726 },
  },
  marcus: {
    patrol: [
      { x: 1070, y: 260 },
      { x: 1105, y: 274 },
      { x: 1045, y: 272 },
    ],
    shelter: { x: 1068, y: 252 },
  },
};

function getAmbientBark(
  id: NpcId,
  emotion: NpcEmotion,
  weather: WorldState['weather'],
  cityEvent: WorldState['cityEvent'],
  inCarName: string | null,
  pier9Active: boolean
): string {
  if (inCarName) {
    if (id === 'marco') return `Nice ${inCarName.split(' ').pop()} — pop the hood if you want real torque.`;
    if (id === 'elena') return 'Whoa, watch the wet curb! Want an espresso to-go?';
    return 'Nice wheels. Hope those plates are clean tonight.';
  }
  if (pier9Active && id === 'marcus') {
    return 'Getaway boat is at Harbor Pier 9 — move in now!';
  }
  if (emotion === 'Angry') {
    if (id === 'marco') return 'Back off before I swing this wrench.';
    if (id === 'elena') return 'Please leave my café alone!';
    return 'Watch yourself. You are one step from cuffs.';
  }
  if (emotion === 'Panicked') {
    if (id === 'elena') return 'Did you hear those sirens? Stay low!';
    if (id === 'marco') return 'Too much heat on the docks tonight…';
    return 'My cover might be blown. Keep moving.';
  }
  if (weather === 'Heavy Neon Rain') {
    if (id === 'marco') return 'Acid rain rusts good chrome. Step under the bay.';
    if (id === 'elena') return 'Brutal downpour — hot oat espresso inside!';
    return 'Rain washes away tracks, not motives.';
  }
  if (cityEvent === 'Police Checkpoint Lockdown') {
    if (id === 'marco') return 'VCPD locked the bridges. Bad night for loud exhausts.';
    if (id === 'elena') return 'Checkpoint lights everywhere tonight…';
    return 'Lockdown holds the rat in the cage.';
  }
  if (emotion === 'Friendly') {
    if (id === 'marco') return 'Hey, good to see someone who respects real steel.';
    if (id === 'elena') return 'Hey friend! Fresh midnight roast just finished.';
    return 'Good timing. Got fresh intel for the case?';
  }
  if (id === 'marco') return 'You buying parts or wasting my midnight?';
  if (id === 'elena') return 'Late night in Hack City — rough shift out there?';
  return 'Step into the light. Let me see who you are.';
}

// Pre-allocated scratch vectors (zero GC in render loop)
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camAnchor = new THREE.Vector3();
const CAMERA_OBSTACLES = BUILDINGS.map(b => ({
  min: { x: b.x / SCALE - .12, y: 0, z: b.y / SCALE - .12 },
  max: { x: (b.x + b.w) / SCALE + .12, y: cityBuildingHeight(b), z: (b.y + b.h) / SCALE + .12 },
}));
const _projVec = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();
const _rayHit = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _targetFogColor = new THREE.Color();
const _targetHemiSky = new THREE.Color();
const _targetHemiGround = new THREE.Color();
const _targetKeyColor = new THREE.Color();
const _targetRimColor = new THREE.Color();
const _targetOceanColor = new THREE.Color();

interface HackCityWorldProps {
  world: WorldState;
  activeNpcId: NpcId;
  npcs: Record<NpcId, NpcRuntimeState>;
  worldEffects: WorldEffectsState;
  activeQuest: SideQuest | null;
  npcSpeechBubbles: Partial<Record<NpcId, { text: string; expiresAt: number }>>;
  teleportTarget: { npcId: NpcId; nonce: number } | null;
  onTalkToNpc: (npcId: NpcId) => void;
  onFocusNpc: (npcId: NpcId) => void;
  onVehicleChange?: (vehicleName: string | null) => void;
  onCompletePier9Sting?: () => void;
  onCompleteSideQuest?: (questId: string) => void;
  onSpatialObservation?: (obs: {
    type: SpatialObservationType;
    npcId: NpcId;
    summary: string;
  }) => void;
  onSetClockMinutes?: (minutes: number) => void;
}

interface ProjectedNpcLabel {
  id: NpcId;
  x: number;
  y: number;
  visible: boolean;
  bubbleText: string | null;
}

interface HudState {
  nearbyNpcId: NpcId | null;
  nearbyVehicleName: string | null;
  inVehicleName: string | null;
  nearPier9Sting: boolean;
  nearActiveQuest: boolean;
  espressoSecondsLeft: number;
  districtName: string;
  speedMph: number;
  cameraMode: 'chase' | 'aerial';
  labels: Record<NpcId, ProjectedNpcLabel>;
}

function getDistrictLabel(x: number, y: number): string {
  if (y > 930 && x < 700) return 'Neon Docks · Pier 9';
  if (y < 420 && x < 680) return 'Downtown Bank Plaza';
  if (y < 420 && x >= 680 && x < 1300) return 'Rooftop Overlook';
  if (x >= 1300 && y >= 420 && y <= 960) return 'Midnight Synth Strip';
  if (y > 950) return 'Vice Harbor Waterfront';
  return 'Hack City Boulevard';
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function HackCityWorld({
  world,
  activeNpcId,
  npcs,
  worldEffects,
  activeQuest,
  npcSpeechBubbles,
  teleportTarget,
  onTalkToNpc,
  onFocusNpc,
  onVehicleChange,
  onCompletePier9Sting,
  onCompleteSideQuest,
  onSpatialObservation,
  onSetClockMinutes,
}: HackCityWorldProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const radarRef = useRef<HTMLCanvasElement | null>(null);

  const worldRef = useRef(world);
  worldRef.current = world;

  const npcsRef = useRef(npcs);
  npcsRef.current = npcs;

  const worldEffectsRef = useRef(worldEffects);
  worldEffectsRef.current = worldEffects;

  const activeQuestRef = useRef<SideQuest | null>(activeQuest);
  activeQuestRef.current = activeQuest;

  const speechBubblesRef = useRef(npcSpeechBubbles);
  speechBubblesRef.current = npcSpeechBubbles;

  const onTalkRef = useRef(onTalkToNpc);
  onTalkRef.current = onTalkToNpc;

  const onFocusRef = useRef(onFocusNpc);
  onFocusRef.current = onFocusNpc;

  const onVehicleChangeRef = useRef(onVehicleChange);
  onVehicleChangeRef.current = onVehicleChange;

  const onCompletePier9Ref = useRef(onCompletePier9Sting);
  onCompletePier9Ref.current = onCompletePier9Sting;

  const onCompleteQuestRef = useRef(onCompleteSideQuest);
  onCompleteQuestRef.current = onCompleteSideQuest;

  const onSpatialObsRef = useRef(onSpatialObservation);
  onSpatialObsRef.current = onSpatialObservation;

  const spatialCooldownRef = useRef<Record<string, number>>({});

  const [webglLost, setWebglLost] = useState(false);

  const keysRef = useRef<Set<string>>(new Set());
  const dpadRef = useRef({ up: false, down: false, left: false, right: false });

  // Dynamic NPC live positions & patrol state
  const npcAgentsRef = useRef<
    Record<
      NpcId,
      {
        x: number;
        y: number;
        waypointIdx: number;
        waitTimer: number;
        walkCycle: number;
        barkText: string | null;
        barkUntil: number;
        lastBarkAt: number;
      }
    >
  >({
    marco: {
      x: NPC_PLACEMENTS.marco.x,
      y: NPC_PLACEMENTS.marco.y,
      waypointIdx: 0,
      waitTimer: 2.0,
      walkCycle: 0,
      barkText: null,
      barkUntil: 0,
      lastBarkAt: 0,
    },
    elena: {
      x: NPC_PLACEMENTS.elena.x,
      y: NPC_PLACEMENTS.elena.y,
      waypointIdx: 0,
      waitTimer: 3.0,
      walkCycle: 0,
      barkText: null,
      barkUntil: 0,
      lastBarkAt: 0,
    },
    marcus: {
      x: NPC_PLACEMENTS.marcus.x,
      y: NPC_PLACEMENTS.marcus.y,
      waypointIdx: 0,
      waitTimer: 1.5,
      walkCycle: 0,
      barkText: null,
      barkUntil: 0,
      lastBarkAt: 0,
    },
  });

  // Playable character & camera mutable 3D state
  const playerRef = useRef({
    x: NPC_PLACEMENTS[activeNpcId].spawnPlayerX,
    y: NPC_PLACEMENTS[activeNpcId].spawnPlayerY,
    angle: Math.PI, // 2D heading in radians (0 = +X, PI/2 = +Z)
    walkCycle: 0,
    inVehicleId: null as string | null,
  });

  const cameraCtrlRef = useRef({
    mode: 'chase' as 'chase' | 'aerial',
    follow: createFollowCamera(playerRef.current.angle),
    distance: 14.5,
    dragging: false,
    lastMouseX: 0,
  });

  const waypointRef = useRef<{ x: number; y: number } | null>(null);
  const vehiclesRef = useRef<ParkedVehicle[]>(
    INITIAL_VEHICLES.map((v) => ({ ...v }))
  );

  const trafficRef = useRef<TrafficVehicle[]>(createAmbientTraffic());
  // Every moving actor queries the most recent positions of every other actor.
  const dynamicBodies = (ignore:string):Body[] => {
    const bodies:Body[]=[];
    for (const v of vehiclesRef.current) {
      const id='vehicle:'+v.id;
      if(id!==ignore)bodies.push({id,shape:vehicleShape(v)});
    }
    for(const v of trafficRef.current)if(v.id!==ignore)bodies.push({id:v.id,shape:vehicleShape(v,true)});
    for(const id of NPC_ORDER) {
      const key='npc:'+id,agent=npcAgentsRef.current[id];
      if(key!==ignore)bodies.push({id:key,shape:circle(agent.x,agent.y,NPC_RADIUS)});
    }
    const p=playerRef.current;
    if(ignore!=='player'&&!p.inVehicleId)bodies.push({id:'player',shape:circle(p.x,p.y,PLAYER_RADIUS)});
    return bodies;
  };
  const checkpointActive=()=>worldRef.current.cityEvent==='Police Checkpoint Lockdown';
  const walkerBlocked=(id:string,radius:number,checkpoint=checkpointActive())=>{
    const dynamic=dynamicBodies(id);
    return (pos:Point)=>cityPhysics.blocked(circle(pos.x,pos.y,radius),{checkpoint,allowPier:true,dynamic});
  };
  const carBlocked=(id:string,ambient=false,checkpoint=checkpointActive())=>{
    const dynamic=dynamicBodies(id);
    return (pos:VehiclePose)=>cityPhysics.blocked(vehicleShape(pos,ambient),{checkpoint,ambient,dynamic});
  };
  const doorCorridorBlocked=(carId:string,checkpoint=checkpointActive())=>{
    const dynamic=dynamicBodies('player').filter(body=>body.id!=='vehicle:'+carId);
    return (pos:Point)=>cityPhysics.blocked(circle(pos.x,pos.y,PLAYER_RADIUS),{checkpoint,allowPier:true,dynamic});
  };
  const reachableCar=(p:Point,checkpoint=checkpointActive())=>{
    let best:ParkedVehicle|null=null,bestDist=72;
    for(const car of vehiclesRef.current) {
      const dist=Math.hypot(car.x-p.x,car.y-p.y);
      // Do not let the enter-car interaction teleport through a bench or wall.
      if(dist<bestDist&&clearSegment(p,car,doorCorridorBlocked(car.id,checkpoint))){
        best=car;bestDist=dist;
      }
    }
    return best;
  };
  // Cached navigation paths are calculated only when a goal changes or a route is obstructed.
  const routesRef=useRef(new Map<string,{goal:Point;points:Point[]|null;retryAt:number}>());
  const routePoint=(id:string,from:Point,goal:Point,blocked:(p:Point)=>boolean,now:number)=>{
    let route=routesRef.current.get(id);
    if(!route||route.goal.x!==goal.x||route.goal.y!==goal.y||(!route.points&&now>=route.retryAt)) {
      route={goal:{...goal},points:planWalk(from,goal,blocked),retryAt:now+900};
      routesRef.current.set(id,route);
    }
    if(!route.points)return {point:null,done:false};
    while(route.points.length&&Math.hypot(route.points[0].x-from.x,route.points[0].y-from.y)<4)route.points.shift();
    return {point:route.points[0]??null,done:route.points.length===0};
  };
  const replanIfBlocked=(id:string,now:number)=>{
    const route=routesRef.current.get(id);
    if(route&&now>=route.retryAt){route.points=null;route.retryAt=now;}
  };
  const exitDrivenCar=()=>{
    const p=playerRef.current;
    if(!p.inVehicleId)return true;
    const car=vehiclesRef.current.find(v=>v.id===p.inVehicleId);
    if(!car){p.inVehicleId=null;onVehicleChangeRef.current?.(null);return true;}
    car.speed=0;
    const exit=findVehicleExit(car,walkerBlocked('player',PLAYER_RADIUS),doorCorridorBlocked(car.id));
    // Stay safely seated when all doors are obstructed.
    if(!exit)return false;
    p.x=exit.x;p.y=exit.y;p.inVehicleId=null;
    onVehicleChangeRef.current?.(null);
    waypointRef.current=null;routesRef.current.delete('player');
    return true;
  };
  const startWalkTo=(point:Point)=>{
    if(!exitDrivenCar())return false;
    waypointRef.current=point;routesRef.current.delete('player');return true;
  };

  const [hud, setHud] = useState<HudState>({
    nearbyNpcId: activeNpcId,
    nearbyVehicleName: null,
    inVehicleName: null,
    nearPier9Sting: false,
    nearActiveQuest: false,
    espressoSecondsLeft: 0,
    districtName: getDistrictLabel(
      NPC_PLACEMENTS[activeNpcId].spawnPlayerX,
      NPC_PLACEMENTS[activeNpcId].spawnPlayerY
    ),
    speedMph: 0,
    cameraMode: 'chase',
    labels: {
      marco: { id: 'marco', x: 0, y: 0, visible: false, bubbleText: null },
      elena: { id: 'elena', x: 0, y: 0, visible: false, bubbleText: null },
      marcus: { id: 'marcus', x: 0, y: 0, visible: false, bubbleText: null },
    },
  });

  // Fast-travel when selecting an NPC card in sidebar
  useEffect(() => {
    if (!teleportTarget) return;
    const spot = NPC_PLACEMENTS[teleportTarget.npcId];
    const agent = npcAgentsRef.current[teleportTarget.npcId];
    const p=playerRef.current;
    const safe=nearestClear({x:spot.spawnPlayerX,y:spot.spawnPlayerY},walkerBlocked('player',PLAYER_RADIUS),130);
    if(!safe)return;
    const oldCar=vehiclesRef.current.find(v=>v.id===p.inVehicleId);
    if(oldCar)oldCar.speed=0;
    p.inVehicleId=null;
    onVehicleChangeRef.current?.(null);
    p.x=safe.x;p.y=safe.y;
    p.angle=Math.atan2(agent.y-safe.y,agent.x-safe.x);
    recenterFollowCamera(cameraCtrlRef.current.follow,p.angle);
    waypointRef.current=null;
    routesRef.current.delete('player');
  }, [teleportTarget]);

  const toggleVehicleAction = () => {
    const p = playerRef.current;
    if (p.inVehicleId) {
      exitDrivenCar();
      return;
    }

    const best=reachableCar(p);
    if (best) {
      p.inVehicleId = best.id;
      p.x = best.x;
      p.y = best.y;
      p.angle = best.angle;
      onVehicleChangeRef.current?.(best.name);
      waypointRef.current = null;
      routesRef.current.delete('player');
    }
  };

  const triggerTalkAction = () => {
    const p = playerRef.current;
    // Check Harbor Pier 9 Sting intercept first
    if (
      worldEffectsRef.current.pier9StingActive &&
      !worldEffectsRef.current.pier9Arrested
    ) {
      const pierDist = Math.hypot(
        PIER9_INTERCEPT_POS.x - p.x,
        PIER9_INTERCEPT_POS.y - p.y
      );
      if (pierDist < 145) {
        onCompletePier9Ref.current?.();
        return;
      }
    }

    // Check active dynamic side-quest beacon arrival
    const q = activeQuestRef.current;
    if (q && q.status === 'active') {
      const qDist = Math.hypot(q.targetX - p.x, q.targetY - p.y);
      if (qDist < 125) {
        onCompleteQuestRef.current?.(q.id);
        return;
      }
    }

    let nearest: NpcId | null = null;
    let bestDist = 125;
    for (const id of NPC_ORDER) {
      const agent = npcAgentsRef.current[id];
      const d = Math.hypot(agent.x - p.x, agent.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = id;
      }
    }
    if (nearest) {
      onTalkRef.current(nearest);
    }
  };

  const toggleCameraMode = () => {
    cameraCtrlRef.current.mode =
      cameraCtrlRef.current.mode === 'chase' ? 'aerial' : 'chase';
    setHud((prev) => ({
      ...prev,
      cameraMode: cameraCtrlRef.current.mode,
    }));
  };

  // Keyboard listener (ignores inputs/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toLowerCase();
      if (
        [
          'w',
          'a',
          's',
          'd',
          'q',
          'r',
          'arrowup',
          'arrowdown',
          'arrowleft',
          'arrowright',
          'shift',
        ].includes(key)
      ) {
        keysRef.current.add(key);
        if (key !== 'q' && key !== 'r') waypointRef.current = null;
      } else if (key === 'e') {
        e.preventDefault();
        triggerTalkAction();
      } else if (key === 'f') {
        e.preventDefault();
        toggleVehicleAction();
      } else if (key === 'c') {
        e.preventDefault();
        toggleCameraMode();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Main Three.js WebGL 3D Scene Initialization & Loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglLost(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0x000000, 0);
    const mobile = matchMedia('(pointer: coarse)').matches;
    const maxPixelRatio = isSoftwareGl ? .85 : Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75);
    const minPixelRatio = Math.min(maxPixelRatio, isSoftwareGl ? .55 : .70);
    let pixelRatio = maxPixelRatio;
    renderer.setPixelRatio(pixelRatio);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => {
      setWebglLost(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const initialTheme = computeDayNightTheme(
      worldRef.current.clockMinutes,
      worldRef.current.weather
    );
    const scene = new THREE.Scene();
    scene.background = null;
    scene.fog = new THREE.FogExp2(initialTheme.fogHex, 0.0078);

    // Mandatory studio environment map for metallic cars & neon glass
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environmentRoom = new RoomEnvironment();
    const envTarget = pmrem.fromScene(environmentRoom, .04);
    const envTex = envTarget.texture;
    scene.environment = envTex;
    environmentRoom.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(56, 1, 0.12, 420);
    const initX = playerRef.current.x / SCALE;
    const initZ = playerRef.current.y / SCALE;
    const initYaw = behindYaw(playerRef.current.angle);
    camera.position.set(initX + Math.sin(initYaw) * 14.5, 7.6, initZ + Math.cos(initYaw) * 14.5);
    camera.lookAt(initX, 1.5, initZ);

    // Balanced 3-Point Warm/Cool Vice City Night Lighting
    const hemiLight = new THREE.HemisphereLight(0x6366f1, 0x1e1b4b, 0.95);
    scene.add(hemiLight);

    const moonKey = new THREE.DirectionalLight(0xe0e7ff, 1.35);
    moonKey.position.set(130, 95, 65);
    moonKey.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      moonKey.shadow.mapSize.set(mobile ? 1024 : 1536, mobile ? 1024 : 1536);
      moonKey.shadow.camera.near = 20;
      moonKey.shadow.camera.far = 260;
      moonKey.shadow.camera.left = -48;
      moonKey.shadow.camera.right = 48;
      moonKey.shadow.camera.top = 48;
      moonKey.shadow.camera.bottom = -48;
      moonKey.shadow.bias = -0.0005;
      moonKey.shadow.normalBias = 0.04;
    }
    scene.add(moonKey, moonKey.target);
    const keyOffset = moonKey.position.clone();

    const neonRimLight = new THREE.DirectionalLight(0xf43f8e, 0.55);
    neonRimLight.position.set(-80, 45, 160);
    scene.add(neonRimLight);

    // Dynamic landmark point lights (limited count for fast shaders)
    const bankStrobeLight = new THREE.PointLight(0xef4444, 0, 45, 1.5);
    bankStrobeLight.position.set(26, 7.5, 22);
    scene.add(bankStrobeLight);

    const cafeGlow = new THREE.PointLight(0xf59e0b, 14, 34, 1.6);
    cafeGlow.position.set(152.5, 5.5, 73.5);
    scene.add(cafeGlow);

    const garageGlow = new THREE.PointLight(0x22d3ee, 14, 34, 1.6);
    garageGlow.position.set(45.5, 5.5, 108.5);
    scene.add(garageGlow);

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const shadowTex = createContactShadowTexture();
    const asphaltTex = createSurfaceTexture('asphalt',maxAniso);
    const pavingTex = createSurfaceTexture('paving',maxAniso);
    const woodTex = createSurfaceTexture('wood',maxAniso);
    const waterTex = createSurfaceTexture('water',maxAniso);
    waterTex.repeat.set(140,140);

    // ==================== GROUND, ROADS & EXPANSIVE OCEAN ====================
    // Infinite-feeling coastal ocean extending far into horizon fog (no floating box!)
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x061326,
      map: waterTex,
      bumpMap: waterTex,
      bumpScale: .064,
      roughness: 0.28,
      metalness: 0.44,
    });
    const oceanMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400),
      oceanMat
    );
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.set(WORLD_WIDTH / (2 * SCALE), -0.45, WORLD_HEIGHT / (2 * SCALE));
    scene.add(oceanMesh);

    // City landmass sidewalk slab
    const sidewalkMesh = new THREE.Mesh(
      tileTop(new THREE.BoxGeometry(WORLD_WIDTH / SCALE, .6, WATER_RECT.y / SCALE), WORLD_WIDTH/SCALE,WATER_RECT.y/SCALE,4),
      new THREE.MeshStandardMaterial({
        color: 0x65687a,
        map:pavingTex,
        bumpMap:pavingTex,
        bumpScale:.033,
        roughness: 0.86,
        metalness: 0.08,
      })
    );
    sidewalkMesh.position.set(
      WORLD_WIDTH / (2 * SCALE),
      -0.3,
      WATER_RECT.y / (2 * SCALE)
    );
    sidewalkMesh.receiveShadow = true;
    scene.add(sidewalkMesh);

    // Harbor Pier 9 Wooden Deck extending into the ocean
    const pierMesh = new THREE.Mesh(
      tileTop(new THREE.BoxGeometry(PIER_RECT.w / SCALE, .5, PIER_RECT.h / SCALE),PIER_RECT.w/SCALE,PIER_RECT.h/SCALE,4),
      new THREE.MeshStandardMaterial({
        color: 0x978077,
        map:woodTex,
        bumpMap:woodTex,
        bumpScale:.034,
        roughness: 0.88,
        metalness: 0.05,
      })
    );
    pierMesh.position.set(
      (PIER_RECT.x + PIER_RECT.w / 2) / SCALE,
      -0.24,
      (PIER_RECT.y + PIER_RECT.h / 2) / SCALE
    );
    pierMesh.receiveShadow = true;
    scene.add(pierMesh);

    const { group: roadNetwork, material: roadMat } = createRoadNetwork(SCALE,asphaltTex);
    scene.add(roadNetwork);

    // ==================== 3D BUILDINGS, PALMS & LAMPS ====================
    for (const b of BUILDINGS) scene.add(createCityBuilding(b,SCALE,maxAniso));
    scene.add(createStreetLandscaping(SCALE));

    // Distant Perimeter Skyline Silhouette Towers (prevents harsh empty horizon)
    const silhouetteMat = new THREE.MeshStandardMaterial({
      color: 0x0e0b1f,
      roughness: 0.9,
      metalness: 0.1,
    });
    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 1.15 - Math.PI * 1.08;
      const dist = 165 + (i % 3) * 24;
      const h = 24 + (i % 5) * 14;
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(16 + (i % 4) * 5, h, 16 + (i % 3) * 4),
        silhouetteMat
      );
      tower.position.set(
        WORLD_WIDTH / (2 * SCALE) + Math.cos(angle) * dist,
        h / 2 - 1,
        WORLD_HEIGHT / (2 * SCALE) + Math.sin(angle) * dist - 20
      );
      scene.add(tower);
    }

    // 3D Swaying Palm Trees
    const palmGroups: Array<{ group: THREE.Group; crown: THREE.Group; phase: number }> = [];
    for (const [index,pt] of PALM_TREES.entries()) {
      const {group:palm,crown} = createPalmTree3D(index);
      palm.position.set(pt.x / SCALE, 0, pt.y / SCALE);
      palm.rotation.y = pt.phase * 2.1;
      const s = 0.88 + (pt.radius - 21) * 0.08;
      palm.scale.setScalar(s);
      scene.add(palm);
      palmGroups.push({ group: palm, crown, phase: pt.phase });
    }

    // Street lamps with soft baked neon light pools (no extra dynamic point lights).
    const lampGlowGeometry = new THREE.PlaneGeometry(9,9).rotateX(-Math.PI/2);
    const lampGlowMaterials = new Map<string,THREE.MeshBasicMaterial>();
    for (const sl of STREET_LIGHTS) {
      const lamp = createStreetLamp3D(sl.color);
      lamp.position.set(sl.x / SCALE,0,sl.y / SCALE);
      scene.add(lamp);
      let glowMat=lampGlowMaterials.get(sl.color);
      if(!glowMat) {
        glowMat=new THREE.MeshBasicMaterial({color:sl.color,map:createLightFalloff(shadowTex),
          transparent:true,opacity:.28,depthWrite:false,blending:THREE.AdditiveBlending});
        lampGlowMaterials.set(sl.color,glowMat);
      }
      const pool=new THREE.Mesh(lampGlowGeometry,glowMat);
      pool.position.set(sl.x/SCALE+1.3,.052,sl.y/SCALE);
      scene.add(pool);
    }

    // 3D Police Checkpoint Barricades (toggled dynamically by cityEvent)
    const checkpointGroup = new THREE.Group();
    const barBaseMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.6,
    });
    const barHazardMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.6,
    });
    for (const bar of CHECKPOINT_BARRICADES) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(bar.w / SCALE, 1.15, bar.h / SCALE),
        barBaseMat
      );
      body.position.y = 0.58;
      const topBar = new THREE.Mesh(
        new THREE.BoxGeometry(bar.w / SCALE, 0.25, bar.h / SCALE + 0.08),
        barHazardMat
      );
      topBar.position.y = 1.05;
      g.add(body, topBar);
      g.position.set(
        (bar.x + bar.w / 2) / SCALE,
        0,
        (bar.y + bar.h / 2) / SCALE
      );
      checkpointGroup.add(g);
    }
    scene.add(checkpointGroup);

    // ==================== 3D PLAYABLE CHARACTER & 3 NPCs ====================
    const playerRig = createCharacterModel('player', shadowTex);
    playerRig.group.position.set(initX, 0, initZ);
    scene.add(playerRig.group);

    const npcRigs: Record<NpcId, CharacterRig> = {
      marco: createCharacterModel('marco', shadowTex),
      elena: createCharacterModel('elena', shadowTex),
      marcus: createCharacterModel('marcus', shadowTex),
    };
    for (const id of NPC_ORDER) {
      const spot = NPC_PLACEMENTS[id];
      npcRigs[id].group.position.set(spot.x / SCALE, 0, spot.y / SCALE);
      npcRigs[id].group.rotation.y = Math.atan2(
        Math.cos(spot.facing),
        Math.sin(spot.facing)
      );
      scene.add(npcRigs[id].group);
    }

    // Click-to-Walk 3D Waypoint Ring
    const waypointMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 24),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    waypointMesh.rotation.x = -Math.PI / 2;
    waypointMesh.position.y = 0.06;
    waypointMesh.visible = false;
    scene.add(waypointMesh);

    // ==================== DRIVABLE 3D CARS & TRAFFIC ====================
    const drivableRigs = new Map<string, VehicleRig>();
    for (const v of vehiclesRef.current) {
      const rig = createVehicleModel({
        bodyHex: v.bodyColor,
        accentHex: v.stripeColor,
        isSports: true,
        shadowTex,
      });
      rig.group.position.set(v.x / SCALE, 0, v.y / SCALE);
      rig.group.rotation.y = Math.atan2(Math.cos(v.angle), Math.sin(v.angle));
      scene.add(rig.group);
      drivableRigs.set(v.id, rig);
    }

    const trafficList=trafficRef.current.map((car)=>{
      const rig=createVehicleModel({
        bodyHex:car.color,accentHex:car.isPolice?'#38BDF8':'#E2E8F0',isPolice:car.isPolice,shadowTex,
      });
      rig.group.position.set(car.x/SCALE,0,car.y/SCALE);
      rig.group.rotation.y=Math.atan2(Math.cos(car.angle),Math.sin(car.angle));
      scene.add(rig.group);
      return {car,rig};
    });

    // 3D Police Helicopter for Downtown Bank Heist
    const chopper = createPoliceChopper3D();
    chopper.group.position.set(58, 28, 48);
    scene.add(chopper.group);

    // 3D Harbor Pier 9 Getaway Speedboat & Sting Beacon
    const getawayBoat = createGetawayBoat3D();
    getawayBoat.group.position.set(
      PIER9_INTERCEPT_POS.x / SCALE,
      -0.35,
      (PIER9_INTERCEPT_POS.y + 42) / SCALE
    );
    getawayBoat.group.rotation.y = Math.PI * 0.15;
    getawayBoat.group.visible = false;
    scene.add(getawayBoat.group);

    // 3D Dynamic Side-Quest Beacon
    const questBeacon = createQuestBeacon3D();
    questBeacon.group.visible = false;
    scene.add(questBeacon.group);

    // 3D Falling Neon Rain Streaks around camera
    const RAIN_COUNT = 420;
    const rainPositions = new Float32Array(RAIN_COUNT * 2 * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const rx = (Math.random() - 0.5) * 70;
      const ry = Math.random() * 28;
      const rz = (Math.random() - 0.5) * 70;
      rainPositions[i * 6] = rx;
      rainPositions[i * 6 + 1] = ry;
      rainPositions[i * 6 + 2] = rz;
      rainPositions[i * 6 + 3] = rx - 0.25;
      rainPositions[i * 6 + 4] = ry - 1.45;
      rainPositions[i * 6 + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3).setUsage(THREE.DynamicDrawUsage));
    const rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({
        color: 0xa5f3fc,
        transparent: true,
        opacity: 0.42,
      })
    );
    scene.add(rainLines);

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ==================== POINTER INTERACTION (RAYCAST + ORBIT) ====================
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      if (e.button === 2 || e.altKey) {
        cameraCtrlRef.current.dragging = true;
        cameraCtrlRef.current.lastMouseX = e.clientX;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!cameraCtrlRef.current.dragging) return;
      const dx = e.clientX - cameraCtrlRef.current.lastMouseX;
      cameraCtrlRef.current.lastMouseX = e.clientX;
      orbitCamera(cameraCtrlRef.current.follow, -dx * 0.007, performance.now());
    };

    const onPointerUp = (e: PointerEvent) => {
      if (cameraCtrlRef.current.dragging) {
        cameraCtrlRef.current.dragging = false;
        orbitCamera(cameraCtrlRef.current.follow, 0, performance.now());
        return;
      }
      if (e.button !== 0) return;
      const moved = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (moved > 8) return;

      const rect = canvas.getBoundingClientRect();
      _rayMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_rayMouse, camera);

      if (raycaster.ray.intersectPlane(_groundPlane, _rayHit)) {
        const wx = _rayHit.x * SCALE;
        const wy = _rayHit.z * SCALE;

        // Check if clicked near an NPC in 3D space
        for (const id of NPC_ORDER) {
          const agent = npcAgentsRef.current[id];
          if (Math.hypot(wx - agent.x, wy - agent.y) < 46) {
            if (
              Math.hypot(
                playerRef.current.x - agent.x,
                playerRef.current.y - agent.y
              ) < 130
            ) {
              onTalkRef.current(id);
              return;
            }
            startWalkTo({ x: agent.x + 28, y: agent.y + 28 });
            return;
          }
        }

        if (!playerRef.current.inVehicleId) {
          startWalkTo({ x: wx, y: wy });
        }
      }
    };

    const cancelOrbit = () => {
      if (cameraCtrlRef.current.dragging) {
        cameraCtrlRef.current.dragging = false;
        orbitCamera(cameraCtrlRef.current.follow, 0, performance.now());
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraCtrlRef.current.distance = THREE.MathUtils.clamp(
        cameraCtrlRef.current.distance + e.deltaY * 0.012,
        8.5,
        28
      );
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', cancelOrbit);
    window.addEventListener('blur', cancelOrbit);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);

    // ResizeObserver for crisp viewport sizing
    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    // ==================== MAIN ANIMATION LOOP ====================
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let hudTimer = .065;
    let lastNearbyNpcId: NpcId | null = null;
    let frameCount=0, sampleFrames=0, sampleStart=performance.now(), lastQualityChange=sampleStart;
    let elapsed=0;
    let lastFrameAt=performance.now();
    const updateQuality = (now:number) => {
      sampleFrames++;
      const duration=now-sampleStart;
      if(duration<2000) return;
      const fps=sampleFrames*1000/duration;
      sampleFrames=0; sampleStart=now;
      if(now-lastQualityChange<2500) return;
      const next=fps<43 ? Math.max(minPixelRatio,pixelRatio-.15)
        : fps>57 ? Math.min(maxPixelRatio,pixelRatio+.10) : pixelRatio;
      if(Math.abs(next-pixelRatio)>.025) {
        pixelRatio=next; renderer.setPixelRatio(pixelRatio); lastQualityChange=now;
      }
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = requestAnimationFrame(cb);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let previousCheckpoint=false;
    function resolveNewCheckpoint() {
      const barriers=cityPhysics.colliders.filter(body=>body.checkpointOnly);
      const touches=(shape:Body['shape'])=>barriers.some(body=>overlaps(shape,body.shape));
      for(const car of vehiclesRef.current) {
        if(!touches(vehicleShape(car)))continue;
        const blocked=carBlocked('vehicle:'+car.id,false,true);
        const safe=nearestClear(car,p=>blocked({...p,angle:car.angle}),180);
        if(!safe)continue;
        car.x=safe.x;car.y=safe.y;car.speed=0;
        const rig=drivableRigs.get(car.id);
        if(rig)rig.group.position.set(car.x/SCALE,0,car.y/SCALE);
      }
      for(const car of trafficRef.current) {
        if(!touches(vehicleShape(car,true)))continue;
        const blocked=carBlocked(car.id,true,true);
        // Retreat to a clear point on the same lane, like a car waiting behind the barricade.
        let safe:Point|null=null;
        for(let distance=4;distance<=180&&!safe;distance+=4) {
          for(const direction of [-1,1]) {
            const p={x:car.x+Math.cos(car.angle)*distance*direction,y:car.y+Math.sin(car.angle)*distance*direction};
            if(!blocked({...p,angle:car.angle})){safe=p;break;}
          }
        }
        if(safe){car.x=safe.x;car.y=safe.y;}
      }
      for(const id of NPC_ORDER) {
        const agent=npcAgentsRef.current[id];
        if(touches(circle(agent.x,agent.y,NPC_RADIUS))) {
          const safe=nearestClear(agent,walkerBlocked('npc:'+id,NPC_RADIUS,true),130);
          if(safe){agent.x=safe.x;agent.y=safe.y;}
        }
      }
      const p=playerRef.current;
      if(p.inVehicleId) {
        const car=vehiclesRef.current.find(v=>v.id===p.inVehicleId);
        if(car){p.x=car.x;p.y=car.y;}
      } else if(touches(circle(p.x,p.y,PLAYER_RADIUS))) {
        const safe=nearestClear(p,walkerBlocked('player',PLAYER_RADIUS,true),130);
        if(safe){p.x=safe.x;p.y=safe.y;}
      }
      routesRef.current.clear();
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      elapsed += dt;
      const frameNow=performance.now();
      if(document.hidden) {
        sampleStart=frameNow; sampleFrames=0; lastFrameAt=frameNow;
        frameId=requestAnimationFrame(tick); return;
      }
      if(frameNow-lastFrameAt>1500) {sampleStart=frameNow;sampleFrames=0;}
      lastFrameAt=frameNow;
      updateQuality(frameNow);

      const wState = worldRef.current;
      const isRain = wState.weather === 'Heavy Neon Rain';
      const isHeat = wState.weather === 'Heatwave';
      const isHeist = wState.cityEvent === 'Downtown Bank Heist in Progress';
      const isCheckpoint = wState.cityEvent === 'Police Checkpoint Lockdown';
      if(isCheckpoint&&!previousCheckpoint)resolveNewCheckpoint();
      if(isCheckpoint!==previousCheckpoint)routesRef.current.clear();
      previousCheckpoint=isCheckpoint;

      // Dynamic Day/Night (Neon Sunset <-> Deep Midnight) & Weather Lighting
      const dayNight = computeDayNightTheme(wState.clockMinutes, wState.weather);
      const blendRate = Math.min(1, dt * 2.6);

      _targetFogColor.setHex(dayNight.fogHex);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(_targetFogColor, blendRate);
        const baseFogDensity = isRain ? 0.0082 : isHeat ? 0.0072 : 0.0052;
        scene.fog.density = THREE.MathUtils.damp(
          scene.fog.density,
          baseFogDensity * dayNight.fogDensityMult,
          2.6,
          dt
        );
      }

      _targetHemiSky.setHex(dayNight.hemiSkyHex);
      _targetHemiGround.setHex(dayNight.hemiGroundHex);
      hemiLight.color.lerp(_targetHemiSky, blendRate);
      hemiLight.groundColor.lerp(_targetHemiGround, blendRate);
      hemiLight.intensity = THREE.MathUtils.damp(
        hemiLight.intensity,
        dayNight.hemiIntensity,
        2.6,
        dt
      );

      _targetKeyColor.setHex(dayNight.keyLightHex);
      moonKey.color.lerp(_targetKeyColor, blendRate);
      moonKey.intensity = THREE.MathUtils.damp(
        moonKey.intensity,
        dayNight.keyLightIntensity,
        2.6,
        dt
      );
      keyOffset.x = THREE.MathUtils.damp(
        keyOffset.x,
        dayNight.keyLightPos[0],
        2.2,
        dt
      );
      keyOffset.y = THREE.MathUtils.damp(
        keyOffset.y,
        dayNight.keyLightPos[1],
        2.2,
        dt
      );
      keyOffset.z = THREE.MathUtils.damp(
        keyOffset.z,
        dayNight.keyLightPos[2],
        2.2,
        dt
      );

      // Follow the player with a snapped shadow volume instead of baking the entire city.
      moonKey.target.position.set(Math.round(playerRef.current.x/(SCALE*2))*2,0,
        Math.round(playerRef.current.y/(SCALE*2))*2);
      moonKey.position.copy(moonKey.target.position).add(keyOffset);

      _targetRimColor.setHex(dayNight.rimLightHex);
      neonRimLight.color.lerp(_targetRimColor, blendRate);
      neonRimLight.intensity = THREE.MathUtils.damp(
        neonRimLight.intensity,
        dayNight.rimLightIntensity,
        2.6,
        dt
      );

      _targetOceanColor.setHex(dayNight.oceanHex);
      oceanMat.color.lerp(_targetOceanColor, blendRate);
      for(const glow of lampGlowMaterials.values()) glow.opacity=.26*dayNight.neonGlowMult;
      waterTex.offset.set(elapsed*.026%1,elapsed*.019%1);

      cafeGlow.intensity = THREE.MathUtils.damp(
        cafeGlow.intensity,
        14 * dayNight.neonGlowMult,
        2.6,
        dt
      );
      garageGlow.intensity = THREE.MathUtils.damp(
        garageGlow.intensity,
        14 * dayNight.neonGlowMult,
        2.6,
        dt
      );

      renderer.toneMappingExposure = THREE.MathUtils.damp(
        renderer.toneMappingExposure,
        dayNight.exposure,
        2.6,
        dt
      );

      roadMat.roughness = THREE.MathUtils.damp(
        roadMat.roughness,
        isRain ? 0.24 : 0.68,
        3,
        dt
      );

      checkpointGroup.visible = isCheckpoint;

      const effects = worldEffectsRef.current;
      const nowMs = Date.now();
      const espressoActive = effects.espressoBoostUntil > nowMs;

      // Update Harbor Pier 9 Getaway Boat & Sting Beacon
      const showStingBoat = effects.pier9StingActive && !effects.pier9Arrested;
      getawayBoat.group.visible = showStingBoat;
      if (showStingBoat) {
        getawayBoat.boatHull.position.y = Math.sin(elapsed * 2.5) * 0.14;
        getawayBoat.boatHull.rotation.z = Math.sin(elapsed * 1.9) * 0.045;
        const bPulse = 1 + Math.sin(elapsed * 5.5) * 0.16;
        getawayBoat.beaconRing.scale.set(bPulse, bPulse, 1);
      }

      // Bank Heist Emergency Strobes & Helicopter (locks onto Pier 9 during Sting!)
      chopper.group.visible = isHeist || showStingBoat;
      if (isHeist || showStingBoat) {
        const flashRed = Math.floor(elapsed * 8) % 2 === 0;
        bankStrobeLight.color.setHex(flashRed ? 0xef4444 : 0x3b82f6);
        bankStrobeLight.intensity = 28;

        const orbitCenterX = showStingBoat ? PIER9_INTERCEPT_POS.x / SCALE : 62;
        const orbitCenterZ = showStingBoat ? PIER9_INTERCEPT_POS.y / SCALE : 54;
        const orbitRadius = showStingBoat ? 18 : 38;
        const cx = orbitCenterX + Math.cos(elapsed * 0.45) * orbitRadius;
        const cz = orbitCenterZ + Math.sin(elapsed * 0.38) * (orbitRadius * 0.75);
        const nextCx = orbitCenterX + Math.cos((elapsed + 0.1) * 0.45) * orbitRadius;
        const nextCz = orbitCenterZ + Math.sin((elapsed + 0.1) * 0.38) * (orbitRadius * 0.75);
        chopper.group.position.set(cx, 27 + Math.sin(elapsed * 2) * 0.6, cz);
        chopper.group.rotation.y = Math.atan2(nextCx - cx, nextCz - cz);
        chopper.rotor.rotation.y += dt * 26;
        chopper.beam.rotation.x = Math.sin(elapsed * 1.1) * 0.22;
      } else {
        bankStrobeLight.intensity = 0;
      }

      // Update Marco's Tuned Turbo Banshee glow visuals
      const bansheeRig = drivableRigs.get('banshee');
      if (bansheeRig) {
        bansheeRig.underglowMat.color.setHex(
          effects.bansheeTuned ? 0x00ffff : 0x22d3ee
        );
        bansheeRig.underglowMat.emissive.setHex(
          effects.bansheeTuned ? 0x00ffff : 0x22d3ee
        );
        bansheeRig.underglowMat.emissiveIntensity = effects.bansheeTuned
          ? 2.8 + Math.sin(elapsed * 8) * 0.6
          : 1.4;
      }

      // Keyboard Camera Orbit Q / R
      const keys = keysRef.current;
      const cameraCtrl = cameraCtrlRef.current;
      const manualOrbit = cameraCtrl.dragging || keys.has('q') || keys.has('r');
      if (keys.has('q')) orbitCamera(cameraCtrl.follow, dt * 1.8, frameNow);
      if (keys.has('r')) orbitCamera(cameraCtrl.follow, -dt * 1.8, frameNow);

      const dpad = dpadRef.current;
      const up = keys.has('w') || keys.has('arrowup') || dpad.up;
      const down = keys.has('s') || keys.has('arrowdown') || dpad.down;
      const left = keys.has('a') || keys.has('arrowleft') || dpad.left;
      const right = keys.has('d') || keys.has('arrowright') || dpad.right;
      const boost = keys.has('shift');

      const p = playerRef.current;
      const frameStartX = p.x, frameStartY = p.y, frameStartAngle = p.angle;

      // 1. Update Player or Driven 3D Vehicle
      if (p.inVehicleId) {
        playerRig.group.visible = false;
        const car = vehiclesRef.current.find((v) => v.id === p.inVehicleId);
        if (car) {
          const isTunedBanshee = car.id === 'banshee' && effects.bansheeTuned;
          const speedBonus = isTunedBanshee ? 1.35 : 1;
          const accel = (boost ? 580 : 410) * speedBonus;
          const topSpeed = (boost ? car.maxSpeed * 1.25 : car.maxSpeed) * speedBonus;
          if (up) {
            car.speed = Math.min(topSpeed, car.speed + accel * dt);
          } else if (down) {
            car.speed = Math.max(-160, car.speed - 480 * dt);
          } else {
            car.speed *= Math.pow(0.18, dt);
            if (Math.abs(car.speed) < 5) car.speed = 0;
          }

          let turn=0;
          if(Math.abs(car.speed)>1) {
            const steerDir=car.speed>=0?1:-1;
            const turnRate=2.6*Math.min(1,Math.max(.17,Math.abs(car.speed)/140));
            turn=((right?1:0)-(left?1:0))*turnRate*steerDir*dt;
          }
          const preImpactSpeed=Math.abs(car.speed),direction=Math.sign(car.speed);
          const movement=moveVehicle(car,car.speed*dt,turn,carBlocked('vehicle:'+car.id,false,isCheckpoint));
          car.x=movement.x;car.y=movement.y;car.angle=movement.angle;
          const crashed=movement.hit&&preImpactSpeed>95;
          if(movement.hit)car.speed=0;

          // Spatial Awareness: Detect crashes or high-speed flybys near any NPC!
          const obsNow = Date.now();
          for (const id of NPC_ORDER) {
            const agent = npcAgentsRef.current[id];
            const npcDist = Math.hypot(agent.x - car.x, agent.y - car.y);
            if (crashed && npcDist < 210) {
              const cdKey = `crash-${id}`;
              if (obsNow - (spatialCooldownRef.current[cdKey] ?? 0) > 15000) {
                spatialCooldownRef.current[cdKey] = obsNow;
                agent.barkText =
                  id === 'marco'
                    ? 'Arey! Watch the bodywork near my garage!'
                    : id === 'elena'
                      ? 'Whoa! You almost smashed my café window!'
                      : 'Reckless driving right in front of an officer!';
                agent.barkUntil = obsNow + 5500;
                agent.lastBarkAt = obsNow;
                onSpatialObsRef.current?.({
                  type: 'crash',
                  npcId: id,
                  summary: `Player crashed the ${car.name} loudly right outside ${NPC_PROFILES[id].location}.`,
                });
              }
            } else if (Math.abs(car.speed) > 175 && npcDist < 175) {
              const cdKey = `speed-${id}`;
              if (obsNow - (spatialCooldownRef.current[cdKey] ?? 0) > 16000) {
                spatialCooldownRef.current[cdKey] = obsNow;
                agent.barkText =
                  id === 'marco'
                    ? 'Whoa—easy on the turbo through the docks!'
                    : id === 'elena'
                      ? 'Slow down! That road is slick!'
                      : 'Speeding past my overlook—you running from someone?';
                agent.barkUntil = obsNow + 5000;
                agent.lastBarkAt = obsNow;
                onSpatialObsRef.current?.({
                  type: 'speeding',
                  npcId: id,
                  summary: `Player tore past ${NPC_PROFILES[id].location} at high speed in a ${car.name}.`,
                });
              }
            } else if (Math.abs(car.speed) < 20 && npcDist < 130) {
              const cdKey = `arrive-${id}-${car.id}`;
              if (obsNow - (spatialCooldownRef.current[cdKey] ?? 0) > 45000) {
                spatialCooldownRef.current[cdKey] = obsNow;
                onSpatialObsRef.current?.({
                  type: 'vehicle_arrival',
                  npcId: id,
                  summary: `Player pulled up to ${NPC_PROFILES[id].location} driving a ${car.name}.`,
                });
              }
            }
          }

          p.x = car.x;
          p.y = car.y;
          p.angle = car.angle;

          const rig = drivableRigs.get(car.id);
          if (rig) {
            rig.group.position.set(car.x / SCALE, 0, car.y / SCALE);
            rig.group.rotation.y = Math.atan2(
              Math.cos(car.angle),
              Math.sin(car.angle)
            );
            for (const wheel of rig.wheels) {
              wheel.rotation.x += direction * movement.distance / SCALE * 2.2;
            }
          }
        }
      } else {
        playerRig.group.visible = true;
        if (playerRig.ringMesh) {
          (playerRig.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(
            espressoActive ? 0xf59e0b : 0x22d3ee
          );
        }

        // Camera-relative input is latched while held, preventing auto-orbit
        // feedback from changing the direction of a single movement command.
        let { vx, vy } = walkInput(cameraCtrl.follow, up, down, left, right, manualOrbit);

        const blocked=walkerBlocked('player',PLAYER_RADIUS,isCheckpoint);
        let autoDistance=Infinity;
        if(vx===0&&vy===0&&waypointRef.current) {
          const route=routePoint('player',p,waypointRef.current,blocked,nowMs);
          if(route.done){waypointRef.current=null;routesRef.current.delete('player');}
          else if(route.point){
            const dx=route.point.x-p.x,dy=route.point.y-p.y;
            autoDistance=Math.hypot(dx,dy);
            if(autoDistance>0){vx=dx/autoDistance;vy=dy/autoDistance;}
          }
        } else if(vx!==0||vy!==0) {
          waypointRef.current=null;routesRef.current.delete('player');
        }

        const mag=Math.hypot(vx,vy);
        let walkDistance=0;
        if(mag>.01) {
          const espressoMult=espressoActive?1.45:1;
          const moveSpeed=(boost?265:185)*espressoMult;
          const step=Math.min(autoDistance,moveSpeed*dt);
          const movement=moveWalker(p,vx/mag*step,vy/mag*step,blocked);
          p.x=movement.x;p.y=movement.y;walkDistance=movement.distance;
          if(walkDistance>.01) p.angle=Math.atan2(p.y-frameStartY,p.x-frameStartX);
          if(movement.hit&&movement.distance<step*.45)replanIfBlocked('player',nowMs);
        }
        if(walkDistance>.01) {
          p.walkCycle+=dt*(boost||espressoActive?13.5:9.5);
          // Articulated 3D Walk Stride
          const swing = Math.sin(p.walkCycle) * 0.65;
          playerRig.leftLeg.rotation.x = swing;
          playerRig.rightLeg.rotation.x = -swing;
          playerRig.leftArm.rotation.x = -swing * 0.75;
          playerRig.rightArm.rotation.x = swing * 0.75;
          playerRig.torso.position.y = 0.84 + Math.abs(Math.cos(p.walkCycle)) * 0.06;
        } else {
          // Smooth return to idle breathing stance
          playerRig.leftLeg.rotation.x = THREE.MathUtils.damp(playerRig.leftLeg.rotation.x, 0, 10, dt);
          playerRig.rightLeg.rotation.x = THREE.MathUtils.damp(playerRig.rightLeg.rotation.x, 0, 10, dt);
          playerRig.leftArm.rotation.x = THREE.MathUtils.damp(playerRig.leftArm.rotation.x, 0, 10, dt);
          playerRig.rightArm.rotation.x = THREE.MathUtils.damp(playerRig.rightArm.rotation.x, 0, 10, dt);
          playerRig.torso.position.y = 0.84 + Math.sin(elapsed * 2.4) * 0.025;
        }

        playerRig.group.position.set(p.x / SCALE, 0, p.y / SCALE);
        const targetRotY = Math.atan2(Math.cos(p.angle), Math.sin(p.angle));
        let diff = targetRotY - playerRig.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        playerRig.group.rotation.y += diff * Math.min(1, dt * 12);
      }

      // Waypoint ring pulse
      if (waypointRef.current && !p.inVehicleId) {
        waypointMesh.visible = true;
        waypointMesh.position.set(
          waypointRef.current.x / SCALE,
          0.06,
          waypointRef.current.y / SCALE
        );
        const pulse = 1 + Math.sin(elapsed * 7) * 0.16;
        waypointMesh.scale.set(pulse, pulse, 1);
      } else {
        waypointMesh.visible = false;
      }

      // 2. Animate 3D NPCs: Autonomous City Routines + Weather/Lockdown Reactions + Emotion Body Language
      const currentCarName = p.inVehicleId
        ? vehiclesRef.current.find((v) => v.id === p.inVehicleId)?.name ?? null
        : null;

      for (const id of NPC_ORDER) {
        const agent = npcAgentsRef.current[id];
        const rig = npcRigs[id];
        const rt = npcsRef.current[id];
        const emotion = rt.emotion;
        const route = NPC_PATROL_ROUTES[id];
        const dist = Math.hypot(agent.x - p.x, agent.y - p.y);
        const playerClose = dist < 145;

        // Trigger occasional contextual ambient bark when player walks/drives up
        if (
          dist < 120 &&
          nowMs - agent.lastBarkAt > 14000 &&
          !(speechBubblesRef.current[id] && speechBubblesRef.current[id]!.expiresAt > nowMs)
        ) {
          agent.barkText = getAmbientBark(
            id,
            emotion,
            wState.weather,
            wState.cityEvent,
            currentCarName,
            showStingBoat
          );
          agent.barkUntil = nowMs + 5500;
          agent.lastBarkAt = nowMs;
        }

        // Autonomous movement target: shelter in Heavy Neon Rain / Lockdown, else landmark patrol
        let isMoving = false;
        if (!playerClose) {
          const targetPt =
            isRain || (isCheckpoint && id !== 'marcus')
              ? route.shelter
              : route.patrol[agent.waypointIdx % route.patrol.length];
          const routeId='npc:'+id;
          const blocked=walkerBlocked(routeId,NPC_RADIUS,isCheckpoint);
          const navigation=routePoint(routeId,agent,targetPt,blocked,nowMs);
          if(navigation.point) {
            const dx=navigation.point.x-agent.x,dy=navigation.point.y-agent.y;
            const dTarget=Math.hypot(dx,dy);
            const npcSpeed=emotion==='Panicked'?58:isRain?44:30;
            const step=Math.min(dTarget,npcSpeed*dt);
            const movement=moveWalker(agent,dx/dTarget*step,dy/dTarget*step,blocked);
            const mx=movement.x-agent.x,my=movement.y-agent.y;
            agent.x=movement.x;agent.y=movement.y;
            isMoving=movement.distance>.01;
            if(movement.hit&&movement.distance<step*.45)replanIfBlocked(routeId,nowMs);
            if(isMoving) {
              agent.walkCycle+=dt*(emotion==='Panicked'?9:5.5);
              const moveYaw=Math.atan2(mx,my);
              let dRot=moveYaw-rig.group.rotation.y;
              while(dRot>Math.PI)dRot-=Math.PI*2;
              while(dRot< -Math.PI)dRot+=Math.PI*2;
              rig.group.rotation.y+=dRot*Math.min(1,dt*6);
            }
          } else if (navigation.done && !isRain && !(isCheckpoint && id !== 'marcus')) {
            agent.waitTimer -= dt;
            if (agent.waitTimer <= 0) {
              agent.waypointIdx = (agent.waypointIdx + 1) % route.patrol.length;
              agent.waitTimer = 3.2 + (id === 'marco' ? 1.5 : id === 'elena' ? 1.0 : 0.6);
            }
          }
        } else {
          // Turn body smoothly to face nearby player
          const lookAngle = Math.atan2(p.x - agent.x, p.y - agent.y);
          let dRot = lookAngle - rig.group.rotation.y;
          while (dRot > Math.PI) dRot -= Math.PI * 2;
          while (dRot < -Math.PI) dRot += Math.PI * 2;
          rig.group.rotation.y += dRot * Math.min(1, dt * 6.5);
        }

        rig.group.position.set(agent.x / SCALE, 0, agent.y / SCALE);

        // Articulated Legs
        if (isMoving) {
          const swing = Math.sin(agent.walkCycle) * 0.45;
          rig.leftLeg.rotation.x = swing;
          rig.rightLeg.rotation.x = -swing;
          rig.torso.position.y = 0.84 + Math.abs(Math.cos(agent.walkCycle)) * 0.04;
        } else {
          rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 8, dt);
          rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 8, dt);
          const breathSpeed = emotion === 'Panicked' ? 6.5 : emotion === 'Angry' ? 4.2 : 2.2;
          rig.torso.position.y = 0.84 + Math.sin(elapsed * breathSpeed + agent.x) * 0.028;
        }

        // Expressive Emotion & Weather Body Language (Arms, Torso Lean, Articulated Head)
        let targetLeftArmX = isMoving ? -Math.sin(agent.walkCycle) * 0.35 : 0;
        let targetLeftArmZ = 0;
        let targetRightArmX = isMoving ? Math.sin(agent.walkCycle) * 0.35 : 0;
        let targetRightArmZ = 0;
        let targetTorsoX = 0;
        let targetHeadX = 0;
        let targetHeadY = 0;
        let targetHeadZ = 0;

        if (emotion === 'Friendly') {
          if (playerClose) {
            // Warm friendly wave + affirmative head nod
            targetRightArmX = -2.35;
            targetRightArmZ = -0.35 + Math.sin(elapsed * 7.5) * 0.25;
            targetHeadX = Math.sin(elapsed * 4.0) * 0.14;
          } else {
            targetHeadX = Math.sin(elapsed * 1.8) * 0.05;
          }
        } else if (emotion === 'Suspicious') {
          // Guarded crossed-arm posture + suspicious head tilt
          targetLeftArmX = -0.82;
          targetLeftArmZ = 0.45;
          targetRightArmX = -0.82;
          targetRightArmZ = -0.45;
          targetHeadZ = 0.16;
          targetHeadY = Math.sin(elapsed * 1.6) * 0.22;
        } else if (emotion === 'Angry') {
          // Aggressive forward lean + shaking wrench/fist + head shake
          targetTorsoX = 0.12;
          targetRightArmX = -1.35 + Math.sin(elapsed * 9.5) * 0.35;
          targetLeftArmX = -0.45;
          targetHeadY = Math.sin(elapsed * 8.0) * 0.26;
        } else if (emotion === 'Panicked') {
          // Rapid anxious left-right glances + defensive raised hands
          targetLeftArmX = -1.15 + Math.sin(elapsed * 8) * 0.1;
          targetRightArmX = -1.15 - Math.sin(elapsed * 8) * 0.1;
          targetLeftArmZ = -0.22;
          targetRightArmZ = 0.22;
          targetHeadY = Math.sin(elapsed * 6.5) * 0.52;
        } else {
          // Neutral signature work idles
          if (id === 'marco') {
            targetRightArmX = -0.42 + Math.sin(elapsed * 2.6) * 0.14;
          } else if (id === 'elena') {
            targetRightArmX = -0.58 + Math.sin(elapsed * 1.8) * 0.06;
          } else if (id === 'marcus') {
            targetLeftArmX = -0.25;
            targetHeadY = Math.sin(elapsed * 1.2) * 0.28;
          }
          // Subtle rain shield gesture when out in Heavy Neon Rain
          if (isRain && !playerClose) {
            targetLeftArmX = -1.85;
            targetHeadX = 0.12;
          }
        }

        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, targetLeftArmX, 8, dt);
        rig.leftArm.rotation.z = THREE.MathUtils.damp(rig.leftArm.rotation.z, targetLeftArmZ, 8, dt);
        rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, targetRightArmX, 8, dt);
        rig.rightArm.rotation.z = THREE.MathUtils.damp(rig.rightArm.rotation.z, targetRightArmZ, 8, dt);
        rig.torso.rotation.x = THREE.MathUtils.damp(rig.torso.rotation.x, targetTorsoX, 8, dt);
        rig.head.rotation.x = THREE.MathUtils.damp(rig.head.rotation.x, targetHeadX, 9, dt);
        rig.head.rotation.y = THREE.MathUtils.damp(rig.head.rotation.y, targetHeadY, 9, dt);
        rig.head.rotation.z = THREE.MathUtils.damp(rig.head.rotation.z, targetHeadZ, 9, dt);

        if (rig.ringMesh) {
          const ringMat = rig.ringMesh.material as THREE.MeshBasicMaterial;
          ringMat.color.setHex(EMOTION_RING_HEX[emotion]);
          const pulseRate = emotion === 'Panicked' || emotion === 'Angry' ? 9.5 : 5.5;
          const s = dist < 120 ? 1.26 + Math.sin(elapsed * pulseRate) * 0.1 : 1;
          rig.ringMesh.scale.set(s, s, 1);
        }
      }

      // 3. Animate Ambient 3D Traffic & Police Cruisers
      for(const {car,rig} of trafficList) {
        const speedMult=car.isPolice&&(isHeist||isCheckpoint)?1.55:1;
        const distance=advanceTraffic(car,dt,speedMult,carBlocked(car.id,true,isCheckpoint));
        for(const wheel of rig.wheels)wheel.rotation.x+=distance/SCALE*2.2;
        rig.group.position.set(car.x/SCALE,0,car.y/SCALE);
        if(car.isPolice&&rig.sirenRed&&rig.sirenBlue) {
          const active=isHeist||isCheckpoint;
          const flash=Math.floor(elapsed*10)%2===0;
          (rig.sirenRed.material as THREE.MeshStandardMaterial).emissiveIntensity=active?(flash?3.5:.2):.15;
          (rig.sirenBlue.material as THREE.MeshStandardMaterial).emissiveIntensity=active?(flash?.2:3.5):.15;
        }
      }

      // 4. Gentle 3D Palm Sway
      for (const pt of palmGroups) {
        pt.group.rotation.z = Math.sin(elapsed * 1.1 + pt.phase) * .012;
        pt.crown.rotation.z = Math.sin(elapsed * 1.6 + pt.phase) * .045;
      }

      // 5. Smooth Third-Person GTA Chase Camera / Aerial Camera
      const px3 = p.x / SCALE;
      const pz3 = p.y / SCALE;
      const activeCar = p.inVehicleId
        ? vehiclesRef.current.find((v) => v.id === p.inVehicleId) || null
        : null;

      // Dynamic FOV widening on boost/speed
      const speedRatio = activeCar
        ? Math.min(1, Math.abs(activeCar.speed) / activeCar.maxSpeed)
        : 0;
      const targetFov = 54 + speedRatio * 10;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5, dt);
        camera.updateProjectionMatrix();
      }

      const dx = p.x - frameStartX, dz = p.y - frameStartY;
      const moved = Math.hypot(dx, dz) > .025;
      const turned = !!activeCar && Math.abs(wrapAngle(p.angle - frameStartAngle)) > .005;
      updateFollowCamera(cameraCtrl.follow, {
        heading: p.angle, moved: moved || turned,
        subject: activeCar ? activeCar.id : 'walk', driving: !!activeCar,
        signedSpeed: dt > 0 ? (dx * Math.cos(p.angle) + dz * Math.sin(p.angle)) / dt : 0,
        speedRatio, mode: cameraCtrl.mode, zoom: cameraCtrl.distance,
        manualOrbit, now: frameNow, dt,
      });
      const follow = cameraCtrl.follow;
      const sin = Math.sin(follow.yaw), cos = Math.cos(follow.yaw);
      const focusHeight = activeCar ? 1.2 : 1.7;
      // Smooth the orbit angle and radius rather than world coordinates; a 180°
      // turn must go around the player, never through them or leave them behind.
      _camAnchor.set(px3, focusHeight, pz3);
      _camDesired.set(px3 + sin * follow.distance, follow.height, pz3 + cos * follow.distance);
      const clearance = updateCameraClearance(follow,
        cameraClearance(_camAnchor, _camDesired, CAMERA_OBSTACLES), dt);
      camera.position.copy(_camAnchor).lerp(_camDesired, clearance);
      camera.position.y = cameraElevation(focusHeight, follow.height, clearance);
      // Look slightly ahead in the current view, keeping the actor in frame.
      const lead = follow.lead * clearance;
      _camTarget.set(px3 - sin * lead, focusHeight, pz3 - cos * lead);
      camera.lookAt(_camTarget);

      // 6. Animate 3D Falling Neon Rain Volume around Player
      rainLines.visible = isRain;
      if (isRain) {
        rainLines.position.set(px3, 0, pz3);
        const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const fall = dt * 36;
        for (let i = 0; i < RAIN_COUNT; i++) {
          let yTop = arr[i * 6 + 1] - fall;
          if (yTop < 0) yTop = 26 + Math.random() * 4;
          arr[i * 6 + 1] = yTop;
          arr[i * 6 + 4] = yTop - 1.45;
        }
        posAttr.needsUpdate = true;
      }

      // Animate 3D Active Side-Quest Beacon
      const liveQuest = activeQuestRef.current;
      if (liveQuest && liveQuest.status === 'active') {
        questBeacon.group.visible = true;
        questBeacon.group.position.set(
          liveQuest.targetX / SCALE,
          0,
          liveQuest.targetY / SCALE
        );
        questBeacon.crystal.rotation.y = elapsed * 2.4;
        questBeacon.crystal.position.y = 2.6 + Math.sin(elapsed * 3.2) * 0.35;
        const qPulse = 1 + Math.sin(elapsed * 5) * 0.14;
        questBeacon.ring.scale.set(qPulse, qPulse, 1);
      } else {
        questBeacon.group.visible = false;
      }

      // Reuse the shadow atlas across frames; refresh at the chosen quality cadence.
      if (!isSoftwareGl && frameCount++ % (pixelRatio < 1 ? 3 : 2) === 0) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);

      // Update React HUD & Projected 3D NPC Nameplates + Floating Speech Bubbles at ~15 Hz
      hudTimer += dt;
      if (hudTimer >= 0.065) {
        hudTimer = 0;
        // Update Corner Radar Minimap
        if (radarRef.current) {
          drawRadarOverlay(
            radarRef.current,
            p.x,
            p.y,
            p.angle,
            isHeist,
            showStingBoat,
            liveQuest && liveQuest.status === 'active'
              ? { x: liveQuest.targetX, y: liveQuest.targetY }
              : null,
            vehiclesRef.current,
            npcAgentsRef.current
          );
        }

        const rect = canvas.getBoundingClientRect();
        const labels = {} as Record<NpcId, ProjectedNpcLabel>;
        for (const id of NPC_ORDER) {
          const agent = npcAgentsRef.current[id];
          _projVec.set(agent.x / SCALE, 2.62, agent.y / SCALE);
          _projVec.project(camera);
          const inFront = _projVec.z < 1;
          const sx = (_projVec.x * 0.5 + 0.5) * rect.width;
          const sy = (-_projVec.y * 0.5 + 0.5) * rect.height;
          const onScreen =
            inFront &&
            sx > -40 &&
            sx < rect.width + 40 &&
            sy > 10 &&
            sy < rect.height - 20;

          const activeSpeech = speechBubblesRef.current[id];
          const bubbleText =
            activeSpeech && activeSpeech.expiresAt > nowMs
              ? activeSpeech.text
              : agent.barkText && agent.barkUntil > nowMs
                ? agent.barkText
                : null;

          labels[id] = { id, x: sx, y: sy, visible: onScreen, bubbleText };
        }

        let nearbyNpcId: NpcId | null = null;
        let bestNpcDist = 125;
        for (const id of NPC_ORDER) {
          const agent = npcAgentsRef.current[id];
          const d = Math.hypot(agent.x - p.x, agent.y - p.y);
          if (d < bestNpcDist) {
            bestNpcDist = d;
            nearbyNpcId = id;
          }
        }

        const nearPier9Sting =
          showStingBoat &&
          Math.hypot(
            PIER9_INTERCEPT_POS.x - p.x,
            PIER9_INTERCEPT_POS.y - p.y
          ) < 145;

        const nearActiveQuest = Boolean(
          liveQuest &&
            liveQuest.status === 'active' &&
            Math.hypot(liveQuest.targetX - p.x, liveQuest.targetY - p.y) < 125
        );

        const nearbyVehicleName=p.inVehicleId?null:reachableCar(p,isCheckpoint)?.name??null;

        const nextDistrict = getDistrictLabel(p.x, p.y);
        const speedMph = activeCar
          ? Math.round(Math.abs(activeCar.speed) * 0.24)
          : 0;
        const espressoSecondsLeft = espressoActive
          ? Math.max(0, Math.ceil((effects.espressoBoostUntil - nowMs) / 1000))
          : 0;

        if (nearbyNpcId && nearbyNpcId !== lastNearbyNpcId) {
          onFocusRef.current(nearbyNpcId);
        }
        lastNearbyNpcId = nearbyNpcId;

        setHud({
          nearbyNpcId,
          nearbyVehicleName,
          inVehicleName: activeCar?.name ?? null,
          nearPier9Sting,
          nearActiveQuest,
          espressoSecondsLeft,
          districtName: nextDistrict,
          speedMph,
          cameraMode: cameraCtrlRef.current.mode,
          labels,
        });
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', cancelOrbit);
      window.removeEventListener('blur', cancelOrbit);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>([shadowTex,asphaltTex,pavingTex,woodTex,waterTex]);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          geometries.add(obj.geometry);
          for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
            materials.add(mat);
            for(const value of Object.values(mat)) if(value instanceof THREE.Texture && value!==envTex) textures.add(value);
          }
        }
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      geometries.forEach(g=>g.dispose());
      materials.forEach(m=>m.dispose());
      textures.forEach(t=>t.dispose());
      envTarget.dispose();
      moonKey.shadow.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  const nearbyNpc = hud.nearbyNpcId ? NPC_PROFILES[hud.nearbyNpcId] : null;
  const nearbyRuntime = hud.nearbyNpcId ? npcs[hud.nearbyNpcId] : null;
  const nearbyEmotionStyle = nearbyRuntime
    ? EMOTION_STYLES[nearbyRuntime.emotion]
    : null;

  const dayNight = computeDayNightTheme(world.clockMinutes, world.weather);
  const isSunsetWindow =
    dayNight.phaseKey === 'sunset' || dayNight.phaseKey === 'dusk';

  const containerThemeVars = {
    '--hc-sky-top': dayNight.skyTop,
    '--hc-sky-mid': dayNight.skyMid,
    '--hc-sky-low': dayNight.skyLow,
    '--hc-sky-horizon': dayNight.skyHorizon,
    '--hc-horizon-glow': dayNight.horizonGlow,
    '--hc-veil-top': dayNight.lightingVeilTop,
    '--hc-veil-bottom': dayNight.lightingVeilBottom,
  } as CSSProperties;

  return (
    <main
      data-time-phase={dayNight.phaseKey}
      style={containerThemeVars}
      className="flex-1 min-w-0 h-full relative hack-city-sky overflow-hidden select-none"
    >
      {/* Dedicated Transparent WebGL Mount Container */}
      <div ref={mountRef} className="relative z-[1] w-full h-full cursor-crosshair" />

      {/* Atmospheric Theme Lighting Overlay (Neon Sunset <-> Deep Midnight) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[5] hack-city-lighting-veil"
      />

      {/* Graceful WebGL Fallback */}
      {webglLost && (
        <div className="absolute inset-0 z-30 hack-city-sky flex flex-col items-center justify-center p-6 text-center">
          <p className="font-display text-lg font-semibold text-white">
            3D WebGL Context Unavailable
          </p>
          <p className="text-xs text-slate-400 mt-1 max-w-sm">
            Your browser temporarily paused WebGL. You can still talk to every
            NPC using the compact Chat panel on the right.
          </p>
        </div>
      )}

      {/* Projected 3D Floating NPC Nameplates & Comic Speech Bubbles (Semantic DOM) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {NPC_ORDER.map((id) => {
          const lbl = hud.labels[id];
          if (!lbl || !lbl.visible) return null;
          const prof = NPC_PROFILES[id];
          const rt = npcs[id];
          const emStyle = EMOTION_STYLES[rt.emotion];
          return (
            <div
              key={id}
              style={{
                transform: `translate(-50%, -100%) translate3d(${lbl.x}px, ${lbl.y}px, 0)`,
              }}
              className="absolute top-0 left-0 flex flex-col items-center gap-1.5"
            >
              {lbl.bubbleText && (
                <div className="max-w-[225px] px-2.5 py-1.5 rounded-xl bg-[#100D20]/95 border border-cyan-400/50 text-[11px] leading-snug text-slate-100 shadow-lg text-center line-clamp-2">
                  &ldquo;{lbl.bubbleText}&rdquo;
                </div>
              )}
              <button
                type="button"
                onClick={() => onTalkToNpc(id)}
                className="pointer-events-auto px-2.5 py-1 rounded-lg bg-[#0B0917]/90 border border-slate-400/30 hover:border-cyan-400/70 transition-colors text-left"
              >
                <div className="font-display text-[11px] font-semibold text-white whitespace-nowrap leading-tight">
                  {prof.shortName}
                </div>
                <div className="text-[10px] font-mono tabular-nums whitespace-nowrap flex items-center gap-1.5">
                  <span className={emStyle.textClass}>{rt.emotion}</span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-300">{rt.trust}%</span>
                </div>
              </button>
            </div>
          );
        })}
      </div>

      <div className="pointer-events-none absolute top-4 inset-x-4 z-20 flex flex-wrap items-start justify-between gap-2">
      {/* District, Speed & Active World Buffs Readout */}
      <div className="flex flex-col items-start gap-2 min-w-0">
        <div className="bg-[#0B0917]/92 border border-slate-400/20 rounded-xl px-3.5 py-2 flex items-center gap-2.5">
          <Compass className="w-4 h-4 text-cyan-400 shrink-0" />
          <div className="leading-tight">
            <div className="font-display text-sm font-semibold text-white flex flex-wrap items-center gap-2">
              <span>{hud.districtName}</span>
              <span
                className="text-[10px] font-mono font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10"
                style={{ color: dayNight.hudAccentHex }}
              >
                {dayNight.phaseLabel}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
              {hud.inVehicleName
                ? `${hud.inVehicleName} · ${hud.speedMph} MPH`
                : '3D Free Roam · WASD or Click'}
            </div>
          </div>
        </div>

        {(worldEffects.bansheeTuned ||
          hud.espressoSecondsLeft > 0 ||
          worldEffects.pier9StingActive ||
          worldEffects.pier9Arrested ||
          (activeQuest && activeQuest.status === 'active')) && (
          <div className="flex flex-wrap items-center gap-1.5 max-w-[340px]">
            {activeQuest && activeQuest.status === 'active' && (
              <span className="px-2 py-0.5 rounded-md bg-cyan-500/25 border border-cyan-300/60 text-[11px] font-semibold text-cyan-100">
                Quest: {activeQuest.title} ({activeQuest.targetLabel})
              </span>
            )}
            {worldEffects.bansheeTuned && (
              <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/45 text-[11px] font-medium text-cyan-200">
                Turbo Banshee Tuned (+35%)
              </span>
            )}
            {hud.espressoSecondsLeft > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/45 text-[11px] font-medium text-amber-200 font-mono tabular-nums">
                Espresso Sprint {hud.espressoSecondsLeft}s
              </span>
            )}
            {worldEffects.pier9StingActive && !worldEffects.pier9Arrested && (
              <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/25 border border-fuchsia-400/60 text-[11px] font-semibold text-fuchsia-100">
                Objective: Intercept Boat at Pier 9
              </span>
            )}
            {worldEffects.pier9Arrested && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/55 text-[11px] font-semibold text-emerald-200">
                Case Closed · Heist Crew Arrested
              </span>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Time Theme Toggle, Camera Angle & Quick Walk Waypoints */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 ml-auto max-w-full">
        {onSetClockMinutes && (
          <button
            type="button"
            onClick={() => onSetClockMinutes(isSunsetWindow ? 105 : 1110)}
            title={
              isSunsetWindow
                ? 'Shift city to Deep Midnight (01:45 AM)'
                : 'Shift city to Neon Sunset (06:30 PM)'
            }
            className={`px-2.5 py-1.5 rounded-lg bg-[#0B0917]/92 border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              isSunsetWindow
                ? 'border-amber-400/55 text-amber-200 hover:border-indigo-400/60'
                : 'border-indigo-400/40 text-slate-200 hover:border-amber-400/60'
            }`}
          >
            {isSunsetWindow ? (
              <Sunset className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-indigo-300" />
            )}
            <span>{isSunsetWindow ? 'Deep Midnight' : 'Neon Sunset'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={toggleCameraMode}
          title="Switch 3D camera angle (C)"
          className="px-2.5 py-1.5 rounded-lg bg-[#0B0917]/92 border border-slate-400/20 hover:border-cyan-400/50 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Camera className="w-3.5 h-3.5 text-cyan-400" />
          <span>{hud.cameraMode === 'chase' ? 'Chase Cam' : 'Aerial Cam'}</span>
        </button>

        <div className="hidden lg:flex items-center gap-1 bg-[#0B0917]/92 border border-slate-400/20 rounded-lg p-1">
          <span className="text-[11px] text-slate-400 px-1.5 inline-flex items-center gap-1">
            <Navigation className="w-3 h-3 text-cyan-400" />
            Go:
          </span>
          {NPC_ORDER.map((id) => {
            const prof = NPC_PROFILES[id];
            const spot = NPC_PLACEMENTS[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if(startWalkTo({x:spot.spawnPlayerX,y:spot.spawnPlayerY}))onFocusNpc(id);
                }}
                className="px-2 py-1 rounded text-xs font-medium text-slate-200 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                {prof.shortName.split(' ')[0]}
              </button>
            );
          })}
          {activeQuest && activeQuest.status === 'active' && (
            <button
              type="button"
              onClick={() => {
                startWalkTo({x:activeQuest.targetX,y:activeQuest.targetY});
              }}
              className="px-2 py-1 rounded text-xs font-semibold text-cyan-200 bg-cyan-500/20 hover:bg-cyan-500/35 transition-colors whitespace-nowrap"
            >
              Quest
            </button>
          )}
          {worldEffects.pier9StingActive && !worldEffects.pier9Arrested && (
            <button
              type="button"
              onClick={() => {
                startWalkTo({x:PIER9_INTERCEPT_POS.x,y:PIER9_INTERCEPT_POS.y-35});
              }}
              className="px-2 py-1 rounded text-xs font-semibold text-amber-200 bg-amber-500/20 hover:bg-amber-500/35 transition-colors whitespace-nowrap"
            >
              Pier 9
            </button>
          )}
        </div>
      </div>

      </div>

      {/* Bottom-Left Corner Radar Minimap */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-20 rounded-xl overflow-hidden border border-cyan-400/35 bg-[#0B0917]/92">
        <canvas ref={radarRef} width={164} height={112} className="block" />
      </div>

      {/* Bottom-Center Interaction Prompts (Pier 9 Bust / Talk [E] / Drive [F]) */}
      <div className="absolute bottom-32 sm:bottom-14 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-20 max-w-[94%] w-max">
        {hud.nearPier9Sting && (
          <button
            type="button"
            onClick={() => onCompletePier9Ref.current?.()}
            className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-left transition-colors shadow-xl"
          >
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-950 text-amber-300 shrink-0">
              E
            </span>
            <div className="min-w-0">
              <div className="text-sm font-display font-bold whitespace-nowrap">
                Intercept Getaway Crew
              </div>
              <div className="text-xs text-slate-900/80 whitespace-nowrap">
                Spring Inspector Arjun&apos;s Harbor Pier 9 Sting
              </div>
            </div>
          </button>
        )}

        {hud.nearActiveQuest && activeQuest && !hud.nearPier9Sting && (
          <button
            type="button"
            onClick={() => onCompleteQuestRef.current?.(activeQuest.id)}
            className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-left transition-colors shadow-xl"
          >
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-950 text-cyan-300 shrink-0">
              E
            </span>
            <div className="min-w-0">
              <div className="text-sm font-display font-bold whitespace-nowrap">
                Complete: {activeQuest.title}
              </div>
              <div className="text-xs text-slate-900/80 truncate max-w-[260px]">
                {activeQuest.objectiveText}
              </div>
            </div>
          </button>
        )}

        {nearbyNpc &&
          nearbyRuntime &&
          nearbyEmotionStyle &&
          !hud.nearPier9Sting &&
          !hud.nearActiveQuest && (
          <button
            type="button"
            onClick={() => onTalkToNpc(nearbyNpc.id)}
            className="max-w-full flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 rounded-xl bg-[#100D20]/95 hover:bg-[#1B1636] border border-cyan-400/55 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-cyan-500 text-slate-950 shrink-0">
              E
            </span>
            <div className="min-w-0">
              <div className="text-sm font-display font-semibold text-white flex items-center gap-2 whitespace-nowrap">
                <span>Talk to {nearbyNpc.shortName}</span>
                <span className={`hidden sm:inline text-xs font-sans font-medium ${nearbyEmotionStyle.textClass}`}>
                  {nearbyRuntime.emotion}
                </span>
              </div>
              <div className="text-xs text-slate-400 truncate">
                {nearbyNpc.role} · Trust {nearbyRuntime.trust}%
              </div>
            </div>
            <MessageSquare className="w-4 h-4 text-cyan-400 shrink-0 ml-1" />
          </button>
        )}

        {(hud.nearbyVehicleName || hud.inVehicleName) && (
          <button
            type="button"
            onClick={toggleVehicleAction}
            className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#100D20]/95 hover:bg-[#1B1636] border border-fuchsia-400/50 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400"
          >
            <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-fuchsia-500 text-white">
              F
            </span>
            <Car className="w-3.5 h-3.5 text-fuchsia-300" />
            <span>
              {hud.inVehicleName
                ? `Exit ${hud.inVehicleName}`
                : `Drive ${hud.nearbyVehicleName}`}
            </span>
          </button>
        )}
      </div>

      {/* Bottom-Right Compact Controls Legend & Mobile D-Pad */}
      <div className="absolute bottom-4 right-4 z-20 flex flex-col items-end gap-2">
        <div className="grid grid-cols-3 gap-1 sm:hidden bg-[#0B0917]/90 p-1.5 rounded-xl border border-slate-400/20">
          <div />
          <button
            type="button"
            onPointerDown={() => (dpadRef.current.up = true)}
            onPointerUp={() => (dpadRef.current.up = false)}
            onPointerLeave={() => (dpadRef.current.up = false)}
            onPointerCancel={() => (dpadRef.current.up = false)}
            aria-label="Move Forward"
            className="touch-none w-10 h-10 rounded-lg bg-[#17132B] text-slate-200 flex items-center justify-center active:bg-cyan-500 active:text-slate-950"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <div />
          <button
            type="button"
            onPointerDown={() => (dpadRef.current.left = true)}
            onPointerUp={() => (dpadRef.current.left = false)}
            onPointerLeave={() => (dpadRef.current.left = false)}
            onPointerCancel={() => (dpadRef.current.left = false)}
            aria-label="Move Left"
            className="touch-none w-10 h-10 rounded-lg bg-[#17132B] text-slate-200 flex items-center justify-center active:bg-cyan-500 active:text-slate-950"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onPointerDown={() => (dpadRef.current.down = true)}
            onPointerUp={() => (dpadRef.current.down = false)}
            onPointerLeave={() => (dpadRef.current.down = false)}
            onPointerCancel={() => (dpadRef.current.down = false)}
            aria-label="Move Back"
            className="touch-none w-10 h-10 rounded-lg bg-[#17132B] text-slate-200 flex items-center justify-center active:bg-cyan-500 active:text-slate-950"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
          <button
            type="button"
            onPointerDown={() => (dpadRef.current.right = true)}
            onPointerUp={() => (dpadRef.current.right = false)}
            onPointerLeave={() => (dpadRef.current.right = false)}
            onPointerCancel={() => (dpadRef.current.right = false)}
            aria-label="Move Right"
            className="touch-none w-10 h-10 rounded-lg bg-[#17132B] text-slate-200 flex items-center justify-center active:bg-cyan-500 active:text-slate-950"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="hidden lg:flex items-center gap-2 bg-[#0B0917]/92 border border-slate-400/20 rounded-lg px-3 py-1.5 text-[11px] text-slate-400 font-mono">
          <span>WASD Move</span>
          <span aria-hidden="true">·</span>
          <span>R-Drag Orbit</span>
          <span aria-hidden="true">·</span>
          <span>F Car</span>
          <span aria-hidden="true">·</span>
          <span>E Talk</span>
          <span aria-hidden="true">·</span>
          <span>C Cam</span>
        </div>
      </div>
    </main>
  );
}

function drawRadarOverlay(
  canvas: HTMLCanvasElement,
  px: number,
  py: number,
  pAngle: number,
  isHeist: boolean,
  pier9StingActive: boolean,
  activeQuestPos: { x: number; y: number } | null,
  vehicles: ParkedVehicle[],
  npcAgents: Record<NpcId, { x: number; y: number }>
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const sx = w / WORLD_WIDTH;
  const sy = h / WORLD_HEIGHT;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0B0917';
  ctx.fillRect(0, 0, w, h);

  // Water
  ctx.fillStyle = 'rgba(14, 116, 144, 0.35)';
  ctx.fillRect(0, WATER_RECT.y * sy, w, WATER_RECT.h * sy);

  // Roads
  ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
  for (const r of ROAD_RECTS) {
    ctx.fillRect(r.x * sx, r.y * sy, r.w * sx, r.h * sy);
  }

  // Bank heist alert dot
  if (isHeist) {
    ctx.fillStyle = 'rgba(244, 63, 142, 0.85)';
    ctx.beginPath();
    ctx.arc(260 * sx, 125 * sy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pier 9 Sting Objective Target Blip
  if (pier9StingActive) {
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(
      PIER9_INTERCEPT_POS.x * sx,
      PIER9_INTERCEPT_POS.y * sy,
      5.2,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Active Dynamic Side-Quest Beacon Blip
  if (activeQuestPos) {
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.arc(activeQuestPos.x * sx, activeQuestPos.y * sy, 4.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drivable cars
  ctx.fillStyle = '#94A3B8';
  for (const v of vehicles) {
    ctx.fillRect(v.x * sx - 2, v.y * sy - 2, 4, 4);
  }

  // 3 Live Moving NPC blips
  for (const id of NPC_ORDER) {
    const spot = NPC_PLACEMENTS[id];
    const agent = npcAgents[id];
    ctx.fillStyle = spot.accentHex;
    ctx.beginPath();
    ctx.arc(agent.x * sx, agent.y * sy, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player directional arrow
  ctx.save();
  ctx.translate(px * sx, py * sy);
  ctx.rotate(pAngle);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(5.5, 0);
  ctx.lineTo(-4, -3.5);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
