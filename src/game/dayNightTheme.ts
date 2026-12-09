import type { WeatherOption } from '../types/simulation';

export type DayNightPhaseKey =
  | 'midnight'
  | 'dawn'
  | 'daylight'
  | 'sunset'
  | 'dusk';

export interface DayNightTheme {
  phaseKey: DayNightPhaseKey;
  phaseLabel: string;
  /** CSS sky gradient stops for HackCityWorld container */
  skyTop: string;
  skyMid: string;
  skyLow: string;
  skyHorizon: string;
  /** Radial sun/moon horizon glow */
  horizonGlow: string;
  /** Overall theme lighting overlay tints (non-blocking atmospheric color grade) */
  lightingVeilTop: string;
  lightingVeilBottom: string;
  hudAccentHex: string;
  /** 0 = pure daylight, 1 = deep midnight */
  nightFactor: number;
  /** 0..1 peak at Neon Sunset */
  sunsetFactor: number;
  /** Three.js scene lighting & fog parameters */
  fogHex: number;
  fogDensityMult: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  keyLightHex: number;
  keyLightIntensity: number;
  keyLightPos: [number, number, number];
  rimLightHex: number;
  rimLightIntensity: number;
  oceanHex: number;
  exposure: number;
  neonGlowMult: number;
}

interface ColorRGB {
  r: number;
  g: number;
  b: number;
}

interface TimeKeyframe {
  minute: number;
  skyTop: ColorRGB;
  skyMid: ColorRGB;
  skyLow: ColorRGB;
  skyHorizon: ColorRGB;
  horizonGlow: ColorRGB;
  horizonGlowAlpha: number;
  veilTop: ColorRGB;
  veilTopAlpha: number;
  veilBottom: ColorRGB;
  veilBottomAlpha: number;
  fog: ColorRGB;
  fogDensityMult: number;
  hemiSky: ColorRGB;
  hemiGround: ColorRGB;
  hemiIntensity: number;
  keyLight: ColorRGB;
  keyLightIntensity: number;
  keyPos: [number, number, number];
  rimLight: ColorRGB;
  rimLightIntensity: number;
  ocean: ColorRGB;
  exposure: number;
  neonGlowMult: number;
  nightFactor: number;
  sunsetFactor: number;
}

function hex(h: number): ColorRGB {
  return {
    r: (h >> 16) & 0xff,
    g: (h >> 8) & 0xff,
    b: h & 0xff,
  };
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(a: ColorRGB, b: ColorRGB, t: number): ColorRGB {
  return {
    r: Math.round(lerpNum(a.r, b.r, t)),
    g: Math.round(lerpNum(a.g, b.g, t)),
    b: Math.round(lerpNum(a.b, b.b, t)),
  };
}

function rgbToHexNum(c: ColorRGB): number {
  return ((c.r & 0xff) << 16) | ((c.g & 0xff) << 8) | (c.b & 0xff);
}

function rgbToCssHex(c: ColorRGB): string {
  return `#${rgbToHexNum(c).toString(16).padStart(6, '0')}`;
}

function rgbToRgba(c: ColorRGB, alpha: number): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha.toFixed(3)})`;
}

// 24-hour keyframe cycle (0..1440m) with rich Vice City Neon Sunset -> Deep Midnight sweep
const KEYFRAMES: TimeKeyframe[] = [
  // 00:00 — Deep Midnight
  {
    minute: 0,
    skyTop: hex(0x04030d),
    skyMid: hex(0x09071a),
    skyLow: hex(0x110c2a),
    skyHorizon: hex(0x1a123d),
    horizonGlow: hex(0x38bdf8),
    horizonGlowAlpha: 0.14,
    veilTop: hex(0x1e1b4b),
    veilTopAlpha: 0.14,
    veilBottom: hex(0x06b6d4),
    veilBottomAlpha: 0.05,
    fog: hex(0x0a081b),
    fogDensityMult: 1.05,
    hemiSky: hex(0x6366f1),
    hemiGround: hex(0x151130),
    hemiIntensity: 0.88,
    keyLight: hex(0xc7d2fe),
    keyLightIntensity: 1.25,
    keyPos: [120, 98, 60],
    rimLight: hex(0xf43f8e),
    rimLightIntensity: 0.58,
    ocean: hex(0x061326),
    exposure: 1.12,
    neonGlowMult: 1.15,
    nightFactor: 1.0,
    sunsetFactor: 0.0,
  },
  // 03:30 — Deep Midnight (late night hold)
  {
    minute: 210,
    skyTop: hex(0x04030e),
    skyMid: hex(0x0a081d),
    skyLow: hex(0x120e2e),
    skyHorizon: hex(0x1e1545),
    horizonGlow: hex(0x6366f1),
    horizonGlowAlpha: 0.16,
    veilTop: hex(0x1e1b4b),
    veilTopAlpha: 0.13,
    veilBottom: hex(0x22d3ee),
    veilBottomAlpha: 0.05,
    fog: hex(0x0b091e),
    fogDensityMult: 1.02,
    hemiSky: hex(0x6366f1),
    hemiGround: hex(0x181338),
    hemiIntensity: 0.9,
    keyLight: hex(0xdbeafe),
    keyLightIntensity: 1.28,
    keyPos: [135, 92, 65],
    rimLight: hex(0xf43f8e),
    rimLightIntensity: 0.56,
    ocean: hex(0x07152b),
    exposure: 1.13,
    neonGlowMult: 1.12,
    nightFactor: 0.98,
    sunsetFactor: 0.0,
  },
  // 05:45 — Cyber Dawn
  {
    minute: 345,
    skyTop: hex(0x151038),
    skyMid: hex(0x461c63),
    skyLow: hex(0xb83280),
    skyHorizon: hex(0xf59e0b),
    horizonGlow: hex(0xfdba74),
    horizonGlowAlpha: 0.42,
    veilTop: hex(0x6b21a8),
    veilTopAlpha: 0.12,
    veilBottom: hex(0xf59e0b),
    veilBottomAlpha: 0.14,
    fog: hex(0x3a1c4d),
    fogDensityMult: 0.85,
    hemiSky: hex(0xf472b6),
    hemiGround: hex(0x2d1740),
    hemiIntensity: 1.12,
    keyLight: hex(0xfdba74),
    keyLightIntensity: 1.72,
    keyPos: [175, 42, 40],
    rimLight: hex(0x38bdf8),
    rimLightIntensity: 0.65,
    ocean: hex(0x1c173d),
    exposure: 1.19,
    neonGlowMult: 0.78,
    nightFactor: 0.42,
    sunsetFactor: 0.55,
  },
  // 10:00 — Synth Daylight
  {
    minute: 600,
    skyTop: hex(0x0f2b66),
    skyMid: hex(0x1d5fa8),
    skyLow: hex(0x38bdf8),
    skyHorizon: hex(0xf9a8d4),
    horizonGlow: hex(0xfef08a),
    horizonGlowAlpha: 0.3,
    veilTop: hex(0x38bdf8),
    veilTopAlpha: 0.08,
    veilBottom: hex(0xf9a8d4),
    veilBottomAlpha: 0.07,
    fog: hex(0x2d5e94),
    fogDensityMult: 0.62,
    hemiSky: hex(0x7dd3fc),
    hemiGround: hex(0x332854),
    hemiIntensity: 1.38,
    keyLight: hex(0xfff4d9),
    keyLightIntensity: 2.1,
    keyPos: [95, 130, 55],
    rimLight: hex(0xfb7185),
    rimLightIntensity: 0.44,
    ocean: hex(0x0c345c),
    exposure: 1.24,
    neonGlowMult: 0.5,
    nightFactor: 0.0,
    sunsetFactor: 0.0,
  },
  // 15:00 — Late Afternoon Golden Warmth
  {
    minute: 900,
    skyTop: hex(0x17255e),
    skyMid: hex(0x37478f),
    skyLow: hex(0x9d4edd),
    skyHorizon: hex(0xfda4af),
    horizonGlow: hex(0xfbbf24),
    horizonGlowAlpha: 0.34,
    veilTop: hex(0x6366f1),
    veilTopAlpha: 0.09,
    veilBottom: hex(0xfb923c),
    veilBottomAlpha: 0.1,
    fog: hex(0x3b356e),
    fogDensityMult: 0.72,
    hemiSky: hex(0xc084fc),
    hemiGround: hex(0x36224d),
    hemiIntensity: 1.28,
    keyLight: hex(0xfde68a),
    keyLightIntensity: 1.98,
    keyPos: [-65, 105, 85],
    rimLight: hex(0xf43f8e),
    rimLightIntensity: 0.58,
    ocean: hex(0x16264f),
    exposure: 1.22,
    neonGlowMult: 0.68,
    nightFactor: 0.15,
    sunsetFactor: 0.32,
  },
  // 18:30 — NEON SUNSET (Peak Vice City Magenta / Amber Horizon)
  {
    minute: 1110,
    skyTop: hex(0x1b0836),
    skyMid: hex(0x721567),
    skyLow: hex(0xd91c6e),
    skyHorizon: hex(0xfb923c),
    horizonGlow: hex(0xfde047),
    horizonGlowAlpha: 0.52,
    veilTop: hex(0xc026d3),
    veilTopAlpha: 0.15,
    veilBottom: hex(0xf97316),
    veilBottomAlpha: 0.18,
    fog: hex(0x52194a),
    fogDensityMult: 0.84,
    hemiSky: hex(0xf43f8e),
    hemiGround: hex(0x3b133d),
    hemiIntensity: 1.24,
    keyLight: hex(0xff9c57),
    keyLightIntensity: 1.96,
    keyPos: [-165, 36, 125],
    rimLight: hex(0xfbbf24),
    rimLightIntensity: 0.92,
    ocean: hex(0x28113b),
    exposure: 1.23,
    neonGlowMult: 0.92,
    nightFactor: 0.35,
    sunsetFactor: 1.0,
  },
  // 20:30 — Electric Dusk (Twilight transition into Deep Midnight)
  {
    minute: 1230,
    skyTop: hex(0x0c0721),
    skyMid: hex(0x250e42),
    skyLow: hex(0x581766),
    skyHorizon: hex(0x881648),
    horizonGlow: hex(0xf43f8e),
    horizonGlowAlpha: 0.3,
    veilTop: hex(0x4c1d95),
    veilTopAlpha: 0.15,
    veilBottom: hex(0xf43f8e),
    veilBottomAlpha: 0.1,
    fog: hex(0x200d38),
    fogDensityMult: 0.96,
    hemiSky: hex(0x9333ea),
    hemiGround: hex(0x1e1136),
    hemiIntensity: 1.02,
    keyLight: hex(0xd8b4fe),
    keyLightIntensity: 1.48,
    keyPos: [-85, 68, 110],
    rimLight: hex(0xf43f8e),
    rimLightIntensity: 0.76,
    ocean: hex(0x121030),
    exposure: 1.16,
    neonGlowMult: 1.06,
    nightFactor: 0.78,
    sunsetFactor: 0.42,
  },
  // 22:30 — Deep Midnight
  {
    minute: 1350,
    skyTop: hex(0x04030d),
    skyMid: hex(0x09071a),
    skyLow: hex(0x110c2a),
    skyHorizon: hex(0x1a123d),
    horizonGlow: hex(0x38bdf8),
    horizonGlowAlpha: 0.15,
    veilTop: hex(0x1e1b4b),
    veilTopAlpha: 0.14,
    veilBottom: hex(0x06b6d4),
    veilBottomAlpha: 0.05,
    fog: hex(0x0a081b),
    fogDensityMult: 1.05,
    hemiSky: hex(0x6366f1),
    hemiGround: hex(0x151130),
    hemiIntensity: 0.88,
    keyLight: hex(0xc7d2fe),
    keyLightIntensity: 1.25,
    keyPos: [105, 96, 65],
    rimLight: hex(0xf43f8e),
    rimLightIntensity: 0.58,
    ocean: hex(0x061326),
    exposure: 1.12,
    neonGlowMult: 1.15,
    nightFactor: 1.0,
    sunsetFactor: 0.0,
  },
  // 24:00 — Wrap back to 00:00 Deep Midnight
  {
    minute: 1440,
    skyTop: hex(0x04030d),
    skyMid: hex(0x09071a),
    skyLow: hex(0x110c2a),
    skyHorizon: hex(0x1a123d),
    horizonGlow: hex(0x38bdf8),
    horizonGlowAlpha: 0.14,
    veilTop: hex(0x1e1b4b),
    veilTopAlpha: 0.14,
    veilBottom: hex(0x06b6d4),
    veilBottomAlpha: 0.05,
    fog: hex(0x0a081b),
    fogDensityMult: 1.05,
    hemiSky: hex(0x6366f1),
    hemiGround: hex(0x151130),
    hemiIntensity: 0.88,
    keyLight: hex(0xc7d2fe),
    keyLightIntensity: 1.25,
    keyPos: [120, 98, 60],
    rimLight: hex(0xf43f8e),
    rimLightIntensity: 0.58,
    ocean: hex(0x061326),
    exposure: 1.12,
    neonGlowMult: 1.15,
    nightFactor: 1.0,
    sunsetFactor: 0.0,
  },
];

function getPhaseInfo(minute: number): {
  phaseKey: DayNightPhaseKey;
  phaseLabel: string;
  hudAccentHex: string;
} {
  if (minute >= 1020 && minute < 1185) {
    return {
      phaseKey: 'sunset',
      phaseLabel: 'Neon Sunset',
      hudAccentHex: '#FB923C',
    };
  }
  if (minute >= 1185 && minute < 1305) {
    return {
      phaseKey: 'dusk',
      phaseLabel: 'Electric Dusk',
      hudAccentHex: '#F43F8E',
    };
  }
  if (minute >= 270 && minute < 435) {
    return {
      phaseKey: 'dawn',
      phaseLabel: 'Cyber Dawn',
      hudAccentHex: '#F59E0B',
    };
  }
  if (minute >= 435 && minute < 1020) {
    return {
      phaseKey: 'daylight',
      phaseLabel: 'Synth Daylight',
      hudAccentHex: '#38BDF8',
    };
  }
  return {
    phaseKey: 'midnight',
    phaseLabel: 'Deep Midnight',
    hudAccentHex: '#818CF8',
  };
}

export function computeDayNightTheme(
  clockMinutes: number,
  weather: WeatherOption
): DayNightTheme {
  const m = ((clockMinutes % 1440) + 1440) % 1440;

  let a = KEYFRAMES[0];
  let b = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (m >= KEYFRAMES[i].minute && m <= KEYFRAMES[i + 1].minute) {
      a = KEYFRAMES[i];
      b = KEYFRAMES[i + 1];
      break;
    }
  }

  const span = Math.max(1, b.minute - a.minute);
  const linearT = Math.min(1, Math.max(0, (m - a.minute) / span));
  // Smoothstep for gentle natural easing around horizon transitions
  const t = linearT * linearT * (3 - 2 * linearT);

  let skyTop = lerpColor(a.skyTop, b.skyTop, t);
  let skyMid = lerpColor(a.skyMid, b.skyMid, t);
  let skyLow = lerpColor(a.skyLow, b.skyLow, t);
  let skyHorizon = lerpColor(a.skyHorizon, b.skyHorizon, t);
  const horizonGlowRgb = lerpColor(a.horizonGlow, b.horizonGlow, t);
  let horizonGlowAlpha = lerpNum(a.horizonGlowAlpha, b.horizonGlowAlpha, t);
  const veilTopRgb = lerpColor(a.veilTop, b.veilTop, t);
  let veilTopAlpha = lerpNum(a.veilTopAlpha, b.veilTopAlpha, t);
  const veilBottomRgb = lerpColor(a.veilBottom, b.veilBottom, t);
  let veilBottomAlpha = lerpNum(a.veilBottomAlpha, b.veilBottomAlpha, t);

  let fog = lerpColor(a.fog, b.fog, t);
  let fogDensityMult = lerpNum(a.fogDensityMult, b.fogDensityMult, t);
  let hemiSky = lerpColor(a.hemiSky, b.hemiSky, t);
  const hemiGround = lerpColor(a.hemiGround, b.hemiGround, t);
  let hemiIntensity = lerpNum(a.hemiIntensity, b.hemiIntensity, t);
  const keyLight = lerpColor(a.keyLight, b.keyLight, t);
  let keyLightIntensity = lerpNum(a.keyLightIntensity, b.keyLightIntensity, t);
  const keyLightPos: [number, number, number] = [
    lerpNum(a.keyPos[0], b.keyPos[0], t),
    lerpNum(a.keyPos[1], b.keyPos[1], t),
    lerpNum(a.keyPos[2], b.keyPos[2], t),
  ];
  const rimLight = lerpColor(a.rimLight, b.rimLight, t);
  const rimLightIntensity = lerpNum(a.rimLightIntensity, b.rimLightIntensity, t);
  const ocean = lerpColor(a.ocean, b.ocean, t);
  let exposure = lerpNum(a.exposure, b.exposure, t);
  const neonGlowMult = lerpNum(a.neonGlowMult, b.neonGlowMult, t);
  const nightFactor = lerpNum(a.nightFactor, b.nightFactor, t);
  const sunsetFactor = lerpNum(a.sunsetFactor, b.sunsetFactor, t);

  // Weather atmospheric tint modulation
  if (weather === 'Heavy Neon Rain') {
    skyTop = lerpColor(skyTop, hex(0x060714), 0.25);
    skyMid = lerpColor(skyMid, hex(0x0e132b), 0.22);
    skyHorizon = lerpColor(skyHorizon, hex(0x162447), 0.18);
    fog = lerpColor(fog, hex(0x090b1c), 0.28);
    fogDensityMult *= 1.25;
    keyLightIntensity *= 0.84;
    horizonGlowAlpha *= 0.72;
    veilTopAlpha += 0.03;
  } else if (weather === 'Heatwave') {
    skyLow = lerpColor(skyLow, hex(0xb8296a), 0.22);
    skyHorizon = lerpColor(skyHorizon, hex(0xf59e0b), 0.26);
    fog = lerpColor(fog, hex(0x2e112e), 0.24);
    hemiSky = lerpColor(hemiSky, hex(0xf59e0b), 0.28);
    fogDensityMult *= 1.12;
    veilBottomAlpha += 0.05;
    exposure += 0.04;
  }

  const phase = getPhaseInfo(m);

  return {
    phaseKey: phase.phaseKey,
    phaseLabel: phase.phaseLabel,
    skyTop: rgbToCssHex(skyTop),
    skyMid: rgbToCssHex(skyMid),
    skyLow: rgbToCssHex(skyLow),
    skyHorizon: rgbToCssHex(skyHorizon),
    horizonGlow: rgbToRgba(horizonGlowRgb, horizonGlowAlpha),
    lightingVeilTop: rgbToRgba(veilTopRgb, veilTopAlpha),
    lightingVeilBottom: rgbToRgba(veilBottomRgb, veilBottomAlpha),
    hudAccentHex: phase.hudAccentHex,
    nightFactor,
    sunsetFactor,
    fogHex: rgbToHexNum(fog),
    fogDensityMult,
    hemiSkyHex: rgbToHexNum(hemiSky),
    hemiGroundHex: rgbToHexNum(hemiGround),
    hemiIntensity,
    keyLightHex: rgbToHexNum(keyLight),
    keyLightIntensity,
    keyLightPos,
    rimLightHex: rgbToHexNum(rimLight),
    rimLightIntensity,
    oceanHex: rgbToHexNum(ocean),
    exposure,
    neonGlowMult,
  };
}
