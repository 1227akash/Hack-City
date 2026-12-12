import assert from 'node:assert/strict';
import {
  behindYaw, cameraClearance, cameraElevation, createFollowCamera, orbitCamera, recenterFollowCamera,
  updateCameraClearance, updateFollowCamera, walkInput, wrapAngle,
} from '../../src/game/followCamera.ts';

let checks = 0;
const check = (condition, label) => { assert.ok(condition, label); checks++; };
const close = (a, b, eps = .001) => Math.abs(a - b) < eps;
const angleClose = (a, b, eps = .01) => close(wrapAngle(a - b), 0, eps);
const defaults = { heading: 0, moved: true, subject: 'walk', driving: false,
  signedSpeed: 0, speedRatio: 0, mode: 'chase', zoom: 14.5, manualOrbit: false, now: 0, dt: 1 / 60 };
const tick = (s, opts = {}) => updateFollowCamera(s, { ...defaults, ...opts });
const settle = (s, opts = {}, frames = 180) => {
  for (let i = 0; i < frames; i++) tick(s, { now: 2000 + i * 1000 / 60, ...opts });
};

for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2, .7, -2.1]) {
  const s = createFollowCamera(heading);
  check(close(Math.sin(s.yaw), -Math.cos(heading)), 'behind X');
  check(close(Math.cos(s.yaw), -Math.sin(heading)), 'behind Z');
  const w = walkInput(s, true, false, false, false, false);
  check(close(w.vx, Math.cos(heading)) && close(w.vy, Math.sin(heading)), 'W forward');
}
for (const dt of [1/120, 1/60, 1/30, .05]) {
  for (const angle of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const s = createFollowCamera(0);
    let previous = s.yaw;
    for (let i = 0; i < Math.ceil(3/dt); i++) {
      tick(s, { heading: angle, dt, now: 2000 + i * dt * 1000 });
      check(Math.abs(wrapAngle(s.yaw - previous)) <= 5 * dt + 1e-9, 'bounded angular velocity');
      check(close(s.distance, 14.5), 'orbit radius stable during turn');
      previous = s.yaw;
    }
    check(angleClose(s.yaw, behindYaw(angle)), 'converges to turn');
  }
}
{
  const s = createFollowCamera(-Math.PI / 2 - 3.1);
  const initial = s.yaw;
  tick(s, { heading: -Math.PI / 2 + 3.1 });
  check(wrapAngle(s.yaw - initial) > 0, 'takes shortest route across angle wrap');
}
for (const keys of [[false, false, true, false], [false, true, false, false],
  [false, false, false, true], [true, false, true, false]]) {
  const s = createFollowCamera(0);
  const initial = walkInput(s, ...keys, false);
  for (let i = 0; i < 240; i++) {
    const v = walkInput(s, ...keys, false);
    check(close(initial.vx, v.vx) && close(initial.vy, v.vy), 'held input keeps bearing');
    tick(s, { heading: Math.atan2(v.vy, v.vx), now: i * 1000 / 60 });
  }
  walkInput(s, false, false, false, false, false);
  const w = walkInput(s, true, false, false, false, false);
  check(angleClose(Math.atan2(w.vy, w.vx), Math.atan2(initial.vy, initial.vx)), 'released input uses aligned camera');
}
{
  const s = createFollowCamera(0);
  orbitCamera(s, .8, 0);
  settle(s, { moved: false });
  check(angleClose(s.yaw, behindYaw(0) + .8), 'manual orbit persists while idle');
  tick(s, { now: 500, manualOrbit: true, heading: Math.PI });
  check(angleClose(s.targetYaw, behindYaw(0) + .8), 'manual orbit takes priority');
  settle(s, { heading: Math.PI });
  check(angleClose(s.yaw, behindYaw(Math.PI)), 'auto resumes on movement');
  recenterFollowCamera(s, Math.PI / 2);
  settle(s, { moved: false, heading: Math.PI / 2 });
  check(angleClose(s.yaw, behindYaw(Math.PI / 2)), 'fast travel recenters even while idle');
}
{
  const s = createFollowCamera(0);
  const car = { subject: 'car-1', driving: true, heading: Math.PI / 2, signedSpeed: 100, speedRatio: .6 };
  settle(s, car);
  check(angleClose(s.yaw, behindYaw(car.heading)), 'driving follows actual heading');
  check(s.distance > 17 && s.lead > 3, 'speed dependent zoom and lead');
  settle(s, { ...car, heading: 2 });
  check(angleClose(s.yaw, behindYaw(2)), 'follows vehicle steering');
  settle(s, { ...car, signedSpeed: -70 });
  check(s.reverse && angleClose(s.yaw, behindYaw(car.heading + Math.PI)), 'reverse follows travel direction');
  settle(s, { ...car, signedSpeed: 2, moved: false });
  check(s.reverse && angleClose(s.yaw, behindYaw(car.heading + Math.PI)), 'stopped car keeps reverse view');
  settle(s, { ...car, signedSpeed: 100, mode: 'aerial' });
  check(!s.reverse && angleClose(s.yaw, behindYaw(car.heading)) && s.height > 28, 'aerial follows forward driving');
  settle(s, { heading: -1, moved: false });
  check(angleClose(s.yaw, behindYaw(-1)) && !s.reverse && close(s.distance, 14.5), 'exit recenters to walking view');
}
{
  const s = createFollowCamera(0);
  const from = { x: 0, y: 1.7, z: 0 }, to = { x: 10, y: 7.6, z: 0 };
  const near = { min: { x: 3, y: 0, z: -2 }, max: { x: 5, y: 15, z: 2 } };
  const far = { min: { x: 6, y: 0, z: -2 }, max: { x: 8, y: 15, z: 2 } };
  const off = { min: { x: 3, y: 0, z: 2 }, max: { x: 5, y: 15, z: 4 } };
  const low = { min: { x: 3, y: 0, z: -1 }, max: { x: 5, y: 1, z: 1 } };
  check(cameraClearance(from, to, [off, low]) === 1, 'clear / over low obstacle');
  const clipped = cameraClearance(from, to, [far, near]);
  check(clipped < .3 && clipped > .2, 'nearest obstacle wins');
  check(updateCameraClearance(s, clipped, 1/60) === clipped, 'immediate collision avoidance');
  const recover = updateCameraClearance(s, 1, 1/60);
  check(recover > clipped && recover < 1, 'smooth recovery');
  for(let i=0; i<180; i++) updateCameraClearance(s, 1, 1/60);
  check(close(s.clearance, 1), 'restores normal view');
  check(close(cameraElevation(1.7, 7.6, 1), 7.6), 'normal elevation in open streets');
  check(cameraElevation(1.7, 7.6, .025) > 6, 'close wall lifts camera above player');
  check(cameraElevation(1.2, 6.4, .025) > 5.5, 'close wall lifts camera above car');
}
console.log(`PASS: ${checks} camera assertions (follow, input, orbit, driving, aerial, occlusion)`);
