// Camera motion is independent of the physics tick and uses radians / world metres.
export interface FollowCamera {
  yaw: number;
  targetYaw: number;
  manualUntil: number;
  inputSignature: number;
  inputYaw: number;
  subject: string;
  reverse: boolean;
  distance: number;
  height: number;
  lead: number;
  clearance: number;
}

export interface CameraPoint { x: number; y: number; z: number }
export interface CameraObstacle { min: CameraPoint; max: CameraPoint }

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const behindYaw = (heading: number) => wrapAngle(-Math.PI / 2 - heading);
const damp = (a: number, b: number, rate: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-rate * dt));

export function createFollowCamera(heading: number, zoom = 14.5): FollowCamera {
  const yaw = behindYaw(heading);
  return {
    yaw, targetYaw: yaw, manualUntil: 0, inputSignature: 0, inputYaw: yaw,
    subject: 'walk', reverse: false, distance: zoom, height: 7.6, lead: 1.4,
    clearance: 1,
  };
}

export function recenterFollowCamera(state: FollowCamera, heading: number) {
  state.targetYaw = behindYaw(heading);
  state.manualUntil = 0;
  state.inputSignature = 0;
  state.reverse = false;
}

export function orbitCamera(state: FollowCamera, delta: number, now: number) {
  state.targetYaw = wrapAngle(state.targetYaw + delta);
  state.manualUntil = now + 900;
}

// Keep a held directional input on its original world bearing while the automatic
// camera turns. Otherwise camera-relative A/D/S would feed back into a circular path.
export function walkInput(state: FollowCamera, up: boolean, down: boolean,
  left: boolean, right: boolean, manualOrbit: boolean) {
  const x = Number(right) - Number(left);
  const z = Number(down) - Number(up);
  const signature = x === 0 && z === 0 ? 0 : (x + 1) * 3 + z + 2;
  if (signature !== state.inputSignature || manualOrbit) state.inputYaw = state.yaw;
  state.inputSignature = signature;
  const sin = Math.sin(state.inputYaw), cos = Math.cos(state.inputYaw);
  return { vx: sin * z + cos * x, vy: cos * z - sin * x };
}

export function updateFollowCamera(state: FollowCamera, options: {
  heading: number; moved: boolean; subject: string; driving: boolean;
  signedSpeed: number; speedRatio: number; mode: 'chase' | 'aerial';
  zoom: number; manualOrbit: boolean; now: number; dt: number;
}) {
  const { heading, moved, subject, driving, signedSpeed, speedRatio, mode,
    zoom, manualOrbit, now, dt } = options;
  const changed = subject !== state.subject;
  if (changed) {
    state.subject = subject;
    state.inputSignature = 0;
    state.reverse = false;
    if (!manualOrbit) state.manualUntil = 0;
  }
  // Hysteresis: don't flip the view at zero speed or on a collision.
  if (driving && moved && Math.abs(signedSpeed) > 12) state.reverse = signedSpeed < 0;
  if (manualOrbit) state.manualUntil = now + 900;
  else if ((moved || changed) && now >= state.manualUntil) {
    state.targetYaw = behindYaw(heading + (driving && state.reverse ? Math.PI : 0));
  }
  const error = wrapAngle(state.targetYaw - state.yaw);
  const maxStep = (manualOrbit ? 8 : 5) * dt;
  const step = error * (1 - Math.exp(-(manualOrbit ? 14 : 7) * dt));
  state.yaw = wrapAngle(state.yaw + Math.max(-maxStep, Math.min(maxStep, step)));

  const aerial = mode === 'aerial';
  state.distance = damp(state.distance, aerial ? zoom * 1.65 * .65 :
    zoom + (driving ? 2.5 + speedRatio * 2.2 : 0), 5.5, dt);
  state.height = damp(state.height, aerial ? zoom * 1.65 * 1.25 :
    driving ? 6.4 + speedRatio * .6 : 7.6, 5.5, dt);
  state.lead = damp(state.lead, aerial ? 1.2 :
    driving ? 2 + speedRatio * 3 : 1.4, 5, dt);
}

// Pick the nearest wall along the focus-to-camera ray using slab intersections.
// Solids are conservative world-space bounds; this avoids expensive mesh raycasts.
export function cameraClearance(from: CameraPoint, to: CameraPoint, obstacles: readonly CameraObstacle[]) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const length = Math.hypot(dx, dy, dz);
  if (length < .001) return 1;
  let fraction = 1;
  for (const box of obstacles) {
    let enter = 0, exit = 1;
    for (const axis of ['x', 'y', 'z'] as const) {
      const origin = from[axis], delta = to[axis] - origin;
      if (Math.abs(delta) < 1e-8) {
        if (origin < box.min[axis] || origin > box.max[axis]) { enter = Infinity; break; }
        continue;
      }
      const a = (box.min[axis] - origin) / delta;
      const b = (box.max[axis] - origin) / delta;
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (enter > exit) break;
    }
    if (enter <= exit && enter <= 1 && exit >= 0) {
      fraction = Math.min(fraction, Math.max(0, enter - .32 / length));
    }
  }
  // Keep a non-degenerate view even in the unlikely event of a bad spawn.
  return Math.max(.015, fraction);
}

export function updateCameraClearance(state: FollowCamera, allowed: number, dt: number) {
  state.clearance = Math.min(allowed, damp(state.clearance, allowed, 5, dt));
  return state.clearance;
}

// A wall can leave less than a metre of horizontal clearance. Keep the view
// above the actor instead of pushing the lens into their head or car chassis.
export function cameraElevation(focusHeight: number, desiredHeight: number, clearance: number) {
  return focusHeight + Math.max((desiredHeight - focusHeight) * clearance, 4.8 * (1 - clearance));
}
