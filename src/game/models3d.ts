import * as THREE from 'three';
import { sculptedPositions } from './sculptedMeshes.generated';

type SculptedPart = keyof typeof sculptedPositions;
const sculptedGeometry = new Map<SculptedPart, THREE.BufferGeometry>();
/** Baked, watertight Sculta meshes, shared by all instances at runtime. */
function sculpt(part: SculptedPart, material: THREE.Material, x: number, y: number, z: number) {
  let geometry = sculptedGeometry.get(part);
  if (!geometry) {
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(sculptedPositions[part], 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    sculptedGeometry.set(part, geometry);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(x, y, z);
  return mesh;
}

/** One draw per material for repeated architectural detailing. */
function boxBatch(group: THREE.Group, material: THREE.Material,
  boxes: Array<[number, number, number, number, number, number]>) {
  if (!boxes.length) return;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, boxes.length);
  const m = new THREE.Matrix4();
  boxes.forEach(([x,y,z,w,h,d], i) => {
    m.makeScale(w,h,d).setPosition(x,y,z);
    mesh.setMatrixAt(i,m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
}


const glowTextures = new WeakMap<THREE.Texture, THREE.CanvasTexture>();
export function createLightFalloff(sceneKey: THREE.Texture) {
  let tex = glowTextures.get(sceneKey);
  if (!tex) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d')!;
    const g=ctx.createRadialGradient(64,64,0,64,64,62);
    g.addColorStop(0,'rgba(255,255,255,.85)');
    g.addColorStop(.38,'rgba(255,255,255,.38)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
    tex=new THREE.CanvasTexture(canvas);
    glowTextures.set(sceneKey,tex);
  }
  return tex;
}

export interface CharacterRig {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  ringMesh?: THREE.Mesh;
}

export interface VehicleRig {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  sirenRed?: THREE.Mesh;
  sirenBlue?: THREE.Mesh;
  headlightGlow?: THREE.Mesh;
  underglowMat: THREE.MeshStandardMaterial;
}

/** Soft radial ground contact shadow texture */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Articulated composite 3D humanoid character (10+ distinct PBR parts)
 * Pivots at bottom-center (y = 0) so boots sit flush on the sidewalk.
 */
export function createCharacterModel(
  variant: 'player' | 'marco' | 'elena' | 'marcus',
  shadowTex: THREE.Texture
): CharacterRig {
  const group = new THREE.Group();

  const palette = {
    player: {
      jacket: 0x0f172a,
      accent: 0x22d3ee,
      pants: 0x1e293b,
      skin: 0xe6be9c,
      hair: 0x111827,
      ring: 0x22d3ee,
    },
    marco: {
      jacket: 0x2b2d26,
      accent: 0x22d3ee,
      pants: 0x1c1e1b,
      skin: 0xd9a882,
      hair: 0x27272a,
      ring: 0x22d3ee,
    },
    elena: {
      jacket: 0x3b2f2f,
      accent: 0xf59e0b,
      pants: 0x1f2438,
      skin: 0xf0cbb0,
      hair: 0x291a16,
      ring: 0xf59e0b,
    },
    marcus: {
      jacket: 0x1a1c29,
      accent: 0xf43f8e,
      pants: 0x11131d,
      skin: 0xc69572,
      hair: 0x111116,
      ring: 0xf43f8e,
    },
  }[variant];

  const jacketMat = new THREE.MeshStandardMaterial({
    color: palette.jacket,
    roughness: variant === 'player' ? 0.62 : 0.85,
    metalness: variant === 'player' ? 0.25 : 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: palette.accent,
    emissive: palette.accent,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.4,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: palette.pants,
    roughness: 0.82,
    metalness: 0.05,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x090a10,
    roughness: 0.35,
    metalness: 0.25,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: palette.skin,
    roughness: 0.68,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: palette.hair,
    roughness: 0.85,
    metalness: 0.05,
  });

  // Ground contact shadow disc
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.55, 1.55),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  group.add(shadowPlane);

  // Subtle neon ground locator ring for NPCs & player
  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.88, 32),
    new THREE.MeshBasicMaterial({
      color: palette.ring,
      transparent: true,
      opacity: variant === 'player' ? 0.45 : 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.04;
  group.add(ringMesh);

  // Articulated Left & Right Legs (pivoting at hip y = 0.84)
  const makeLeg = (xOffset: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOffset, 0.84, 0);

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.115, 0.48, 6, 10),
      pantsMat
    );
    thigh.position.y = -0.36;
    thigh.castShadow = true;
    legPivot.add(thigh);

    const boot = sculpt('boot', bootMat, 0.24, 0.18, 0.37);
    boot.position.set(0, -0.76, 0.05);
    boot.castShadow = true;
    legPivot.add(boot);
    const sole = sculpt('chamfer', bootMat, .25, .045, .38);
    sole.position.set(0, -.817, .05);
    legPivot.add(sole);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(.107, 10, 8), pantsMat);
    knee.scale.set(1, .95, .9);
    knee.position.set(0,-.42,.018);
    legPivot.add(knee);
    return legPivot;
  };

  const leftLeg = makeLeg(-0.17);
  const rightLeg = makeLeg(0.17);
  group.add(leftLeg, rightLeg);

  // Upper Body Torso Group
  const torso = new THREE.Group();
  torso.position.y = 0.84;
  group.add(torso);

  // Main jacket torso
  const chest = sculpt('jacket', jacketMat, 0.70, 0.76, 0.40);
  chest.position.y = 0.39;
  chest.castShadow = true;
  torso.add(chest);

  // Character-specific garment silhouette details
  if (variant === 'marcus') {
    // Long noir trench coat skirt + upturned collar
    const coatTail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 0.56, 12, 1, false),
      jacketMat
    );
    coatTail.position.y = -0.08;
    coatTail.castShadow = true;
    torso.add(coatTail);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.14, 12),
      jacketMat
    );
    collar.position.y = 0.78;
    torso.add(collar);
  } else if (variant === 'elena') {
    // Barista canvas apron front panel + amber pin
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.84, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x4b4237, roughness: 0.9 })
    );
    apron.position.set(0, 0.16, 0.17);
    torso.add(apron);
  }

  // Neck, collar, central fastening, pockets and individual costume details.
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.095,.12,.19,12), skinMat);
  neck.position.y = .80;
  torso.add(neck);
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x111722, roughness: .84 });
  const clothDetails: Array<[number,number,number,number,number,number]> = [
    [0,.40,.205,.023,.57,.017],
    [-.18,.34,.19,.14,.045,.027],
    [.18,.34,.19,.14,.045,.027],
    [0,.07,.17,.50,.08,.04],
  ];
  boxBatch(torso,seamMat,clothDetails);
  const lapel = sculpt('chamfer', accentMat, .055,.20,.035);
  lapel.position.set(-.12,.64,.17);
  lapel.rotation.z = -.42;
  torso.add(lapel);
  const badge = sculpt('chamfer', accentMat, .095,.075,.035);
  badge.position.set(.19,.53,.195);
  torso.add(badge);


  // Shoulder pads
  const shoulderGeo = new THREE.SphereGeometry(0.14, 10, 8);
  const leftShoulder = new THREE.Mesh(shoulderGeo, jacketMat);
  leftShoulder.position.set(-0.36, 0.66, 0);
  const rightShoulder = new THREE.Mesh(shoulderGeo, jacketMat);
  rightShoulder.position.set(0.36, 0.66, 0);
  torso.add(leftShoulder, rightShoulder);

  // Articulated Arms
  const makeArm = (
    xOffset: number,
    prop: 'none' | 'wrench' | 'espresso'
  ) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOffset, 0.66, 0);

    const sleeve = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.095, 0.42, 6, 10),
      jacketMat
    );
    sleeve.position.y = -0.28;
    sleeve.castShadow = true;
    armPivot.add(sleeve);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), skinMat);
    hand.position.y = -0.56;
    armPivot.add(hand);

    if (prop === 'wrench') {
      // Marco's metallic chrome wrench prop
      const wrenchMat = new THREE.MeshStandardMaterial({
        color: 0xd1d5db,
        metalness: 0.92,
        roughness: 0.18,
      });
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.05, 0.44),
        wrenchMat
      );
      handle.position.set(0, -0.56, 0.18);
      armPivot.add(handle);
      const jaw = new THREE.Mesh(
        new THREE.TorusGeometry(0.08, 0.025, 6, 12, Math.PI * 1.45),
        wrenchMat
      );
      jaw.rotation.x = Math.PI / 2;
      jaw.position.set(0, -0.56, 0.4);
      armPivot.add(jaw);
    } else if (prop === 'espresso') {
      // Elena's glowing Midnight Synth espresso cup
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.055, 0.16, 10),
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          roughness: 0.5,
        })
      );
      cup.position.set(0, -0.56, 0.12);
      const sleeveBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.074, 0.064, 0.06, 10),
        accentMat
      );
      sleeveBand.position.set(0, -0.56, 0.12);
      armPivot.add(cup, sleeveBand);
    }

    return armPivot;
  };

  const leftArm = makeArm(-0.38, 'none');
  const rightArm = makeArm(
    0.38,
    variant === 'marco'
      ? 'wrench'
      : variant === 'elena'
        ? 'espresso'
        : 'none'
  );
  torso.add(leftArm, rightArm);

  // Articulated Head Pivot (allows nodding, shaking, suspicious tilt, panicked glances)
  const head = new THREE.Group();
  head.position.set(0, 0.98, 0);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.23, 18, 14), skinMat);
  skull.scale.set(.88, 1.14, .94);
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.242, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hair.position.set(0, 0.02, -0.02);
  head.add(hair);

  if (variant === 'elena') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), hairMat);
    bun.position.set(0, 0.14, -0.18);
    head.add(bun);
  } else if (variant === 'marcus') {
    // Undercover tactical earpiece LED
    const earpiece = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 8, 8),
      accentMat
    );
    earpiece.position.set(0.22, -0.02, 0.02);
    head.add(earpiece);
  }

  // Small ears and facial geometry leave each NPC with a distinct silhouette.
  for (const side of [-1,1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(.052, 8, 6), skinMat);
    ear.scale.set(.65,1,.68);
    ear.position.set(side*.205,-.015,0);
    head.add(ear);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(.047,8,6),skinMat);
  nose.scale.set(.68,1.2,1.1);
  nose.position.set(0,-.018,.225);
  head.add(nose);
  const mouth = sculpt('chamfer',new THREE.MeshStandardMaterial({color:0x734c42,roughness:.85}),.095,.018,.022);
  mouth.position.set(0,-.105,.185);
  head.add(mouth);

  // Dark lenses for player and detective; expressive eyes on other NPCs.
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.085, 0.09),
    new THREE.MeshStandardMaterial({
      color: 0x050814,
      emissive: palette.accent,
      emissiveIntensity: variant === 'player' ? 0.55 : 0.25,
      roughness: 0.12,
      metalness: 0.9,
    })
  );
  visor.position.set(0, 0.02, 0.19);
  if (variant === 'player' || variant === 'marcus') {
    visor.scale.set(1,.85,.65);
    head.add(visor);
  } else {
    visor.geometry.dispose();
    (visor.material as THREE.Material).dispose();
    const eyeMat = new THREE.MeshStandardMaterial({color:0xe3e5de,roughness:.4});
    const irisMat = new THREE.MeshStandardMaterial({color:0x293540,roughness:.45});
    for (const side of [-1,1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.036,10,8),eyeMat);
      eye.scale.set(1,.65,.5);
      eye.position.set(side*.081,.025,.202);
      head.add(eye);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(.017,8,6),irisMat);
      iris.position.set(side*.081,.025,.222);
      head.add(iris);
    }
  }

  return { group, leftLeg, rightLeg, leftArm, rightArm, torso, head, ringMesh };
}

/**
 * Composite 12-part 3D Retro-Futuristic Vice City Sports Car / Police Cruiser
 * Faces +Z locally (so rotation.y aligns naturally with Math.atan2(dx, dz)).
 */
export function createVehicleModel(options: {
  bodyHex: string;
  accentHex: string;
  isPolice?: boolean;
  isSports?: boolean;
  shadowTex: THREE.Texture;
}): VehicleRig {
  const group = new THREE.Group();
  const len = options.isSports ? 4.8 : 4.4;
  const wid = options.isSports ? 2.15 : 2.0;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(options.bodyHex),
    roughness: 0.27,
    metalness: 0.52,
    clearcoat: 0.9,
    clearcoatRoughness: 0.15,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x070b14,
    roughness: 0.1,
    metalness: 0.92,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x11131f,
    roughness: 0.75,
    metalness: 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options.accentHex),
    emissive: new THREE.Color(options.accentHex),
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.3,
  });

  // Contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(wid * 1.45, len * 1.25),
    new THREE.MeshBasicMaterial({
      map: options.shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // Lower sculpted chassis
  const lowerBody = sculpt('car-body', bodyMat, wid, .67, len);
  lowerBody.position.y = 0.62;
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  group.add(lowerBody);

  // Sloped hood deck
  const hood = sculpt('chamfer', bodyMat, wid * .89, .19, len * .42);
  hood.position.set(0, 0.92, len * 0.22);
  hood.rotation.x = 0.08;
  group.add(hood);

  // Upper cabin & tinted greenhouse
  const cabin = sculpt('car-cabin', glassMat, wid * .85, options.isSports ? .55 : .7, len * .48);
  cabin.position.set(0, 1.12, -len * 0.06);
  cabin.castShadow = true;
  group.add(cabin);

  // Roof cap
  const roof = sculpt('chamfer', bodyMat, wid * .66, .105, len * .30);
  roof.position.set(0, options.isSports ? 1.42 : 1.49, -len * .085);
  group.add(roof);

  // Front & rear bumpers
  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(wid * 1.02, 0.22, 0.22),
    trimMat
  );
  frontBumper.position.set(0, 0.44, len / 2);
  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(wid * 1.02, 0.24, 0.22),
    trimMat
  );
  rearBumper.position.set(0, 0.45, -len / 2);
  group.add(frontBumper, rearBumper);
  // PBR rocker panels, air intakes, mirrors and door seams.
  const grilleMat = new THREE.MeshStandardMaterial({ color: 0x06090e,roughness:.82 });
  const grilleBoxes: Array<[number,number,number,number,number,number]> = [
    [0,.6,len*.488,wid*.42,.20,.07],
    [0,.49,-len*.49,wid*.70,.09,.06],
  ];
  for (const side of [-1,1]) {
    grilleBoxes.push([side*wid*.48,.57,0,.035,.13,len*.33],
      [side*wid*.47,.78,-len*.06,.045,.045,.24]);
    const mirror = sculpt('chamfer', bodyMat, .24,.15,.24);
    mirror.position.set(side*wid*.47,1.08,len*.12);
    group.add(mirror);
  }
  boxBatch(group,grilleMat,grilleBoxes);
  const stripeBoxes: Array<[number,number,number,number,number,number]> = [];
  for (const side of [-1,1]) stripeBoxes.push([side*wid*.495,.76,0,.022,.048,len*.39]);
  boxBatch(group,accentMat,stripeBoxes);


  // Racing stripe / side neon underglow strip
  const underglow = new THREE.Mesh(
    new THREE.BoxGeometry(wid * 0.96, 0.05, len * 0.78),
    accentMat
  );
  underglow.position.y = 0.28;
  group.add(underglow);

  // Sports rear spoiler + twin chrome exhausts
  if (options.isSports) {
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(wid * 0.94, 0.08, 0.34),
      bodyMat
    );
    wing.position.set(0, 1.15, -len * 0.44);
    const strutGeo = new THREE.BoxGeometry(0.1, 0.26, 0.16);
    const leftStrut = new THREE.Mesh(strutGeo, trimMat);
    leftStrut.position.set(-wid * 0.34, 1.0, -len * 0.44);
    const rightStrut = new THREE.Mesh(strutGeo, trimMat);
    rightStrut.position.set(wid * 0.34, 1.0, -len * 0.44);
    group.add(wing, leftStrut, rightStrut);
  }

  // Headlights (+Z front) & full-width Vice City tail lightbar (-Z rear)
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xf0f9ff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.2,
  });
  const hlGeo = new THREE.BoxGeometry(0.42, 0.14, 0.08);
  const hlLeft = new THREE.Mesh(hlGeo, headMat);
  hlLeft.position.set(-wid * 0.32, 0.66, len / 2 + 0.02);
  const hlRight = new THREE.Mesh(hlGeo, headMat);
  hlRight.position.set(wid * 0.32, 0.66, len / 2 + 0.02);
  group.add(hlLeft, hlRight);

  const tailBar = new THREE.Mesh(
    new THREE.BoxGeometry(wid * 0.88, 0.12, 0.08),
    new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 2.0,
    })
  );
  tailBar.position.set(0, 0.68, -len / 2 - 0.02);
  group.add(tailBar);

  // Soft headlight projection plane on asphalt ahead of car
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  beamMat.map = createLightFalloff(options.shadowTex);
  beamMat.blending = THREE.AdditiveBlending;
  beamMat.opacity = .32;
  const headlightGlow = new THREE.Mesh(new THREE.PlaneGeometry(wid*2.1, 7.8), beamMat);
  headlightGlow.rotation.x = -Math.PI / 2;
  headlightGlow.position.set(0, .056, len / 2 + 3.1);
  group.add(headlightGlow);

  // 4 Rotating 3D Wheels (Tire + Metallic Rim)
  const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.30, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x090a0f,
    roughness: 0.9,
    metalness: 0.05,
  });
  const rimGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.324, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.2,
    metalness: 0.9,
  });

  const wheelOffsets: Array<[number, number]> = [
    [-wid / 2 + 0.04, len * 0.31],
    [wid / 2 - 0.04, len * 0.31],
    [-wid / 2 + 0.04, -len * 0.31],
    [wid / 2 - 0.04, -len * 0.31],
  ];

  const wheels: THREE.Mesh[] = [];
  for (const [wx, wz] of wheelOffsets) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(wx, 0.38, wz);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tire.add(rim);
    const spokes = new THREE.InstancedMesh(new THREE.BoxGeometry(.026,.05,.19),trimMat,5);
    const matrix = new THREE.Matrix4();
    for (let i=0;i<5;i++) {
      matrix.makeRotationX(i*Math.PI*2/5);
      matrix.setPosition(Math.sign(wx)*.172,0,0);
      spokes.setMatrixAt(i,matrix);
    }
    spokes.instanceMatrix.needsUpdate = true;
    tire.add(spokes);
    group.add(tire);
    wheels.push(tire);
  }

  let sirenRed: THREE.Mesh | undefined;
  let sirenBlue: THREE.Mesh | undefined;
  if (options.isPolice) {
    const barBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.1, 0.28),
      trimMat
    );
    barBase.position.set(0, 1.46, -0.1);
    group.add(barBase);

    sirenRed = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.14, 0.24),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 2.5,
      })
    );
    sirenRed.position.set(-0.3, 1.52, -0.1);
    sirenBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.14, 0.24),
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x3b82f6,
        emissiveIntensity: 2.5,
      })
    );
    sirenBlue.position.set(0.3, 1.52, -0.1);
    group.add(sirenRed, sirenBlue);
  }

  return {
    group,
    wheels,
    sirenRed,
    sirenBlue,
    headlightGlow,
    underglowMat: accentMat,
  };
}

/**
 * 3D Curved Street Lamp Post with Emissive Neon Head
 */
export function createStreetLamp3D(colorHex: string): THREE.Group {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.78,
    roughness: 0.32,
  });

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.15, 7.2, 8),
    poleMat
  );
  pole.position.y = 3.6;
  group.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), poleMat);
  arm.position.set(0.75, 7.1, 0);
  group.add(arm);

  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.14, 0.28),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 2.6,
    })
  );
  bulb.position.set(1.4, 7.0, 0);
  group.add(bulb);
  const housing = sculpt('chamfer',poleMat,.95,.24,.42);
  housing.position.set(1.32,7.17,0);
  group.add(housing);
  const base = sculpt('chamfer',poleMat,.53,.65,.53);
  base.position.y=.325;
  group.add(base);
  return group;
}

/**
 * 3D Police Helicopter patrolling overhead during Downtown Bank Heist
 */
export function createPoliceChopper3D(): {
  group: THREE.Group;
  rotor: THREE.Group;
  beam: THREE.Mesh;
} {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.6,
    roughness: 0.3,
  });

  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.3, 4.2), darkMat);
  const tailBoom = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 4.0), darkMat);
  tailBoom.position.set(0, 0.2, -3.6);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.4, 0.9), darkMat);
  tailFin.position.set(0, 0.7, -5.3);
  group.add(fuselage, tailBoom, tailFin);

  const rotor = new THREE.Group();
  rotor.position.y = 0.95;
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.8,
    roughness: 0.25,
  });
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.06, 0.32), bladeMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 7.2), bladeMat);
  rotor.add(b1, b2);
  group.add(rotor);

  // Volumetric spotlight cone sweeping downward
  const beamGeo = new THREE.ConeGeometry(8.5, 29, 20, 1, true);
  beamGeo.translate(0, -14.5, 0);
  const beam = new THREE.Mesh(
    beamGeo,
    new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  beam.position.set(0, -0.5, 1.2);
  group.add(beam);

  return { group, rotor, beam };
}

/**
 * 3D Heist Getaway Speedboat & Pulsing Intercept Beacon at Harbor Pier 9
 */
export function createGetawayBoat3D(): {
  group: THREE.Group;
  boatHull: THREE.Group;
  beacon: THREE.Mesh;
  beaconRing: THREE.Mesh;
} {
  const group = new THREE.Group();
  const boatHull = new THREE.Group();
  group.add(boatHull);

  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.2,
    metalness: 0.7,
    clearcoat: 0.9,
  });
  const neonMat = new THREE.MeshStandardMaterial({
    color: 0xf43f8e,
    emissive: 0xf43f8e,
    emissiveIntensity: 2.0,
  });

  const mainHull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 6.2), hullMat);
  mainHull.position.y = 0.25;
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.4, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(0, 0.25, 4.1);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.65, 1.4),
    new THREE.MeshStandardMaterial({
      color: 0x050814,
      roughness: 0.1,
      metalness: 0.9,
    })
  );
  windshield.position.set(0, 0.95, 0.8);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 5.8), neonMat);
  stripe.position.y = 0.55;

  const duffel = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.55, 0.75),
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 0.35,
      roughness: 0.7,
    })
  );
  duffel.position.set(0, 0.85, -1.4);

  boatHull.add(mainHull, bow, windshield, stripe, duffel);

  // Tall translucent amber intercept beacon column visible across the harbor
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.5, 22, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  beacon.position.y = 11;
  group.add(beacon);

  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(2.4, 3.1, 32),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.12;
  group.add(beaconRing);

  return { group, boatHull, beacon, beaconRing };
}

/**
 * Composite 3D Dynamic Side-Quest Beacon (Ground Ring + Translucent Pillar + Spinning Crystal)
 */
export function createQuestBeacon3D(): {
  group: THREE.Group;
  crystal: THREE.Mesh;
  ring: THREE.Mesh;
} {
  const group = new THREE.Group();

  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.9, 14, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  pillar.position.y = 7;
  group.add(pillar);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.65, 28),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.65, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.9,
      roughness: 0.18,
      metalness: 0.7,
    })
  );
  crystal.position.y = 2.6;
  group.add(crystal);

  return { group, crystal, ring };
}

