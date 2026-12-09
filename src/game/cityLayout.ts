import type { NpcId } from '../types/simulation';

export const WORLD_WIDTH = 2200;
export const WORLD_HEIGHT = 1500;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CityBuilding extends Rect {
  id: string;
  label?: string;
  neonColor: string;
  roofColor: string;
  wallColor: string;
  heightOffset: number;
  isLandmark?: boolean;
  landmarkType?: 'garage' | 'cafe' | 'rooftop' | 'bank';
}

export interface NpcWorldPlacement {
  id: NpcId;
  x: number;
  y: number;
  facing: number;
  spawnPlayerX: number;
  spawnPlayerY: number;
  zoneLabel: string;
  accentHex: string;
}

export interface ParkedVehicle {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  bodyColor: string;
  stripeColor: string;
  glowColor: string;
  speed: number;
  maxSpeed: number;
}

export interface PalmTree {
  x: number;
  y: number;
  radius: number;
  phase: number;
}

export interface StreetLight {
  x: number;
  y: number;
  color: string;
}

/** Water harbor along the southwest / southern waterfront */
export const WATER_RECT: Rect = {
  x: 0,
  y: 1240,
  w: 2200,
  h: 260,
};

/** Harbor Pier 9 extending over the water near Marco's garage */
export const PIER_RECT: Rect = {
  x: 190,
  y: 1210,
  w: 170,
  h: 230,
};

/** Main drivable asphalt road corridors */
export const ROAD_RECTS: Rect[] = [
  // East-West Neon Boulevard (North)
  { x: 0, y: 240, w: 2200, h: 170 },
  // East-West Vice Strip (Center-South)
  { x: 0, y: 780, w: 2200, h: 180 },
  // North-South Harbor Avenue (West)
  { x: 500, y: 0, w: 170, h: 1240 },
  // North-South Palm Avenue (Center)
  { x: 1120, y: 0, w: 180, h: 1240 },
  // North-South Ocean Drive (East)
  { x: 1760, y: 0, w: 160, h: 1240 },
];

/** Sidewalk margins around blocks */
export const BUILDINGS: CityBuilding[] = [
  // Northwest: Vice City Downtown Bank (Heist Landmark)
  {
    id: 'downtown-bank',
    label: 'VICE CITY BANK',
    x: 90,
    y: 40,
    w: 340,
    h: 165,
    neonColor: '#F43F8E',
    roofColor: '#1E1A36',
    wallColor: '#120F24',
    heightOffset: 24,
    isLandmark: true,
    landmarkType: 'bank',
  },
  // North-Center: Rooftop Overlook Tower (Detective Marcus Cole)
  {
    id: 'rooftop-tower',
    label: 'ROOFTOP OVERLOOK',
    x: 730,
    y: 45,
    w: 330,
    h: 155,
    neonColor: '#E879F9',
    roofColor: '#231B3F',
    wallColor: '#141029',
    heightOffset: 28,
    isLandmark: true,
    landmarkType: 'rooftop',
  },
  // North-East: Synth Plaza Towers
  {
    id: 'neon-arcade',
    label: 'NIGHTSHADE ARCADE',
    x: 1360,
    y: 45,
    w: 330,
    h: 160,
    neonColor: '#22D3EE',
    roofColor: '#1B1833',
    wallColor: '#100E22',
    heightOffset: 22,
  },
  {
    id: 'club-mirage',
    label: 'CLUB MIRAGE',
    x: 1960,
    y: 50,
    w: 190,
    h: 155,
    neonColor: '#F43F8E',
    roofColor: '#201634',
    wallColor: '#120D22',
    heightOffset: 20,
  },
  // Mid-West: Harbor Warehouse
  {
    id: 'dock-warehouse',
    label: 'HARBOR STORAGE',
    x: 80,
    y: 460,
    w: 350,
    h: 255,
    neonColor: '#38BDF8',
    roofColor: '#181A2E',
    wallColor: '#0E101E',
    heightOffset: 18,
  },
  // Mid-Center: Neon Plaza Commercial Block
  {
    id: 'cyber-hotel',
    label: 'STARLIGHT HOTEL',
    x: 730,
    y: 455,
    w: 325,
    h: 265,
    neonColor: '#F43F8E',
    roofColor: '#21183A',
    wallColor: '#130E24',
    heightOffset: 26,
  },
  // Mid-East: Midnight Synth Café (Elena Rostova)
  {
    id: 'midnight-cafe',
    label: 'MIDNIGHT SYNTH CAFÉ',
    x: 1365,
    y: 460,
    w: 325,
    h: 250,
    neonColor: '#F59E0B',
    roofColor: '#241B30',
    wallColor: '#151021',
    heightOffset: 16,
    isLandmark: true,
    landmarkType: 'cafe',
  },
  // Far East Block
  {
    id: 'ocean-motel',
    label: 'PALM MOTEL',
    x: 1970,
    y: 460,
    w: 180,
    h: 265,
    neonColor: '#22D3EE',
    roofColor: '#1A1733',
    wallColor: '#100E22',
    heightOffset: 18,
  },
  // South-West: Neon Docks Garage (Marco "Wrench" Vance)
  {
    id: 'neon-garage',
    label: 'NEON DOCKS GARAGE',
    x: 85,
    y: 1005,
    w: 345,
    h: 175,
    neonColor: '#22D3EE',
    roofColor: '#161F30',
    wallColor: '#0D1320',
    heightOffset: 16,
    isLandmark: true,
    landmarkType: 'garage',
  },
  // South-Center: Waterfront Club
  {
    id: 'marina-lounge',
    label: 'MARINA LOUNGE',
    x: 735,
    y: 1010,
    w: 320,
    h: 170,
    neonColor: '#A855F7',
    roofColor: '#1E1734',
    wallColor: '#110D22',
    heightOffset: 18,
  },
  // South-East: Boardwalk Shops
  {
    id: 'synth-records',
    label: 'VICE VINYL',
    x: 1370,
    y: 1010,
    w: 325,
    h: 170,
    neonColor: '#F43F8E',
    roofColor: '#1F1630',
    wallColor: '#120D20',
    heightOffset: 16,
  },
];

/** Exact outdoor positions where each of the 3 NPCs stands ready for interaction */
export const NPC_PLACEMENTS: Record<NpcId, NpcWorldPlacement> = {
  marco: {
    id: 'marco',
    x: 455,
    y: 1085,
    facing: 0,
    spawnPlayerX: 525,
    spawnPlayerY: 1085,
    zoneLabel: 'Neon Docks Garage',
    accentHex: '#22D3EE',
  },
  elena: {
    id: 'elena',
    x: 1525,
    y: 745,
    facing: Math.PI / 2,
    spawnPlayerX: 1525,
    spawnPlayerY: 825,
    zoneLabel: 'Midnight Synth Café',
    accentHex: '#F59E0B',
  },
  marcus: {
    id: 'marcus',
    x: 895,
    y: 222,
    facing: Math.PI / 2,
    spawnPlayerX: 895,
    spawnPlayerY: 295,
    zoneLabel: 'Rooftop Overlook',
    accentHex: '#F43F8E',
  },
};

export const INITIAL_VEHICLES: ParkedVehicle[] = [
  {
    id: 'turbo-banshee',
    name: "'86 Turbo Banshee",
    x: 565,
    y: 1030,
    angle: -Math.PI / 2,
    bodyColor: '#181826',
    stripeColor: '#22D3EE',
    glowColor: '#22D3EE',
    speed: 0,
    maxSpeed: 420,
  },
  {
    id: 'vice-coupe',
    name: 'Synthline GT',
    x: 1670,
    y: 820,
    angle: Math.PI,
    bodyColor: '#3B0F3D',
    stripeColor: '#F43F8E',
    glowColor: '#F43F8E',
    speed: 0,
    maxSpeed: 390,
  },
];

export const PALM_TREES: PalmTree[] = [
  { x: 470, y: 440, radius: 22, phase: 0.2 },
  { x: 470, y: 745, radius: 24, phase: 1.1 },
  { x: 700, y: 440, radius: 21, phase: 2.3 },
  { x: 700, y: 745, radius: 23, phase: 0.7 },
  { x: 1090, y: 440, radius: 22, phase: 1.9 },
  { x: 1090, y: 745, radius: 24, phase: 3.1 },
  { x: 1335, y: 440, radius: 22, phase: 0.5 },
  { x: 1335, y: 745, radius: 21, phase: 2.8 },
  { x: 1725, y: 440, radius: 24, phase: 1.4 },
  { x: 1725, y: 745, radius: 22, phase: 0.9 },
  { x: 700, y: 995, radius: 23, phase: 1.6 },
  { x: 1090, y: 995, radius: 22, phase: 2.4 },
  { x: 1335, y: 995, radius: 23, phase: 0.3 },
  { x: 1725, y: 995, radius: 21, phase: 2.1 },
  { x: 465, y: 210, radius: 22, phase: 1.2 },
  { x: 1335, y: 210, radius: 23, phase: 2.6 },
];

export const STREET_LIGHTS: StreetLight[] = [
  { x: 488, y: 225, color: '#22D3EE' },
  { x: 682, y: 425, color: '#F43F8E' },
  { x: 1108, y: 225, color: '#22D3EE' },
  { x: 1312, y: 425, color: '#F59E0B' },
  { x: 1748, y: 225, color: '#22D3EE' },
  { x: 488, y: 768, color: '#22D3EE' },
  { x: 682, y: 972, color: '#F43F8E' },
  { x: 1108, y: 768, color: '#F59E0B' },
  { x: 1312, y: 972, color: '#22D3EE' },
  { x: 1748, y: 768, color: '#F43F8E' },
];

/** Barricade obstacles placed only during Police Checkpoint Lockdown */
export const CHECKPOINT_BARRICADES: Rect[] = [
  { x: 1135, y: 775, w: 62, h: 18 },
  { x: 1225, y: 775, w: 62, h: 18 },
  { x: 515, y: 410, w: 58, h: 18 },
];

export function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rect: Rect
): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

export function isPositionBlocked(
  x: number,
  y: number,
  radius: number,
  isCheckpointActive: boolean,
  allowPier: boolean
): boolean {
  if (
    x - radius < 18 ||
    x + radius > WORLD_WIDTH - 18 ||
    y - radius < 18 ||
    y + radius > WORLD_HEIGHT - 18
  ) {
    return true;
  }

  // Harbor water check (except Pier 9 deck when on foot)
  if (y + radius > WATER_RECT.y) {
    const onPier =
      allowPier &&
      x - radius >= PIER_RECT.x + 6 &&
      x + radius <= PIER_RECT.x + PIER_RECT.w - 6 &&
      y + radius <= PIER_RECT.y + PIER_RECT.h - 6;
    if (!onPier) return true;
  }

  for (const b of BUILDINGS) {
    if (circleIntersectsRect(x, y, radius, b)) return true;
  }

  if (isCheckpointActive) {
    for (const bar of CHECKPOINT_BARRICADES) {
      if (circleIntersectsRect(x, y, radius, bar)) return true;
    }
  }

  return false;
}
