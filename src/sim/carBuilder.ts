import * as THREE from 'three';
import { VehicleCategory } from '../data/parkingData';
import {
  createBrakeRotorTextures,
  createBrushedMetalTextures,
  createCarbonWeaveTextures,
  createCarPaintTextures,
  createGlassTintTexture,
  createLedMatrixTexture,
  createLicensePlateTexture,
  createTireTextures,
} from './proceduralTextures';

export interface HeroVehicleRig {
  root: THREE.Group;
  wheels: THREE.Group[];
  frontLeftKnuckle: THREE.Group;
  frontRightKnuckle: THREE.Group;
  brakeLightMaterial: THREE.MeshStandardMaterial;
  reverseLightMaterial: THREE.MeshStandardMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  headlightBeamLeft: THREE.Mesh;
  headlightBeamRight: THREE.Mesh;
  dispose: () => void;
}

interface VehicleStyle {
  front: number;
  rear: number;
  width: number;
  rideHeight: number;
  shoulderHeight: number;
  roofHeight: number;
  roofFront: number;
  roofRear: number;
  cabinFront: number;
  cabinRear: number;
  frontWheel: number;
  rearWheel: number;
  wheelRadius: number;
  paint: string;
}

const VEHICLE_STYLES: Record<VehicleCategory, VehicleStyle> = {
  electric: {
    front: -2.3, rear: 2.3, width: 1.86, rideHeight: 0.34,
    shoulderHeight: 0.94, roofHeight: 1.36, roofFront: -0.78,
    roofRear: 0.95, cabinFront: -1.04, cabinRear: 1.72,
    frontWheel: -1.4, rearWheel: 1.4, wheelRadius: 0.35, paint: '#dce6ee',
  },
  hatchback: {
    front: -2.06, rear: 2.08, width: 1.76, rideHeight: 0.32,
    shoulderHeight: 0.86, roofHeight: 1.26, roofFront: -0.72,
    roofRear: 0.64, cabinFront: -0.98, cabinRear: 1.48,
    frontWheel: -1.25, rearWheel: 1.28, wheelRadius: 0.33, paint: '#2f80ff',
  },
  sedan: {
    front: -2.28, rear: 2.28, width: 1.82, rideHeight: 0.34,
    shoulderHeight: 0.92, roofHeight: 1.34, roofFront: -0.77,
    roofRear: 0.92, cabinFront: -1.06, cabinRear: 1.75,
    frontWheel: -1.4, rearWheel: 1.4, wheelRadius: 0.35, paint: '#475569',
  },
  suv: {
    front: -2.35, rear: 2.38, width: 1.98, rideHeight: 0.4,
    shoulderHeight: 1.12, roofHeight: 1.62, roofFront: -0.88,
    roofRear: 1.25, cabinFront: -1.18, cabinRear: 1.9,
    frontWheel: -1.45, rearWheel: 1.45, wheelRadius: 0.4, paint: '#64748b',
  },
  offroad: {
    front: -2.2, rear: 2.2, width: 1.92, rideHeight: 0.46,
    shoulderHeight: 1.18, roofHeight: 1.72, roofFront: -0.88,
    roofRear: 1.28, cabinFront: -1.16, cabinRear: 1.82,
    frontWheel: -1.4, rearWheel: 1.4, wheelRadius: 0.43, paint: '#53634d',
  },
  luxury: {
    front: -2.52, rear: 2.55, width: 1.94, rideHeight: 0.36,
    shoulderHeight: 0.98, roofHeight: 1.44, roofFront: -0.98,
    roofRear: 1.12, cabinFront: -1.28, cabinRear: 1.98,
    frontWheel: -1.58, rearWheel: 1.58, wheelRadius: 0.37, paint: '#172554',
  },
  sports: {
    front: -2.32, rear: 2.18, width: 1.92, rideHeight: 0.28,
    shoulderHeight: 0.78, roofHeight: 1.12, roofFront: -0.55,
    roofRear: 0.78, cabinFront: -0.83, cabinRear: 1.42,
    frontWheel: -1.4, rearWheel: 1.34, wheelRadius: 0.34, paint: '#b91c1c',
  },
};

function createVehicleSideShape(
  style: VehicleStyle,
  cabinOnly = false,
): THREE.Shape {
  const shape = new THREE.Shape();
  if (cabinOnly) {
    shape.moveTo(style.roofFront, style.shoulderHeight + 0.08);
    shape.quadraticCurveTo(
      style.roofFront + 0.16,
      style.roofHeight,
      (style.roofFront + style.roofRear) / 2,
      style.roofHeight,
    );
    shape.quadraticCurveTo(
      style.roofRear - 0.18,
      style.roofHeight,
      style.roofRear,
      style.shoulderHeight + 0.08,
    );
    shape.lineTo(style.cabinRear, style.shoulderHeight + 0.02);
    shape.lineTo(style.cabinFront, style.shoulderHeight + 0.02);
    shape.closePath();
    return shape;
  }

  shape.moveTo(style.front, style.rideHeight);
  shape.lineTo(style.front + 0.08, style.shoulderHeight - 0.24);
  shape.quadraticCurveTo(
    style.front + 0.36,
    style.shoulderHeight,
    style.cabinFront,
    style.shoulderHeight,
  );
  shape.lineTo(style.roofFront, style.shoulderHeight + 0.18);
  shape.quadraticCurveTo(
    style.roofFront + 0.2,
    style.roofHeight,
    (style.roofFront + style.roofRear) / 2,
    style.roofHeight,
  );
  shape.quadraticCurveTo(
    style.roofRear - 0.18,
    style.roofHeight,
    style.roofRear,
    style.shoulderHeight + 0.12,
  );
  shape.lineTo(style.cabinRear, style.shoulderHeight);
  shape.lineTo(style.rear - 0.12, style.shoulderHeight - 0.02);
  shape.lineTo(style.rear, style.shoulderHeight - 0.28);
  shape.lineTo(style.rear - 0.06, style.rideHeight);
  shape.closePath();
  return shape;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 256, 40, 128, 256, 210);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.38)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildHeroVehicle(
  isSoftwareGl: boolean,
  maxAnisotropy = 4,
  plateText = 'EV-842K',
  category: VehicleCategory = 'electric',
  isElectric = true,
): HeroVehicleRig {
  const root = new THREE.Group();
  const style = VEHICLE_STYLES[category];
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Procedural PBR texture sets
  const paintTextures = track(createCarPaintTextures(style.paint, maxAnisotropy, 0.55));
  const carbonTextures = track(createCarbonWeaveTextures(maxAnisotropy));
  const glassTextures = track(createGlassTintTexture(maxAnisotropy));
  const alloyTextures = track(createBrushedMetalTextures(maxAnisotropy));
  const tireTextures = track(createTireTextures(maxAnisotropy));
  const rotorTextures = track(createBrakeRotorTextures(maxAnisotropy));
  const headlightLensTex = track(createLedMatrixTexture('#eff6ff', '#bfdbfe', maxAnisotropy));
  const tailLensTex = track(createLedMatrixTexture('#7f1d1d', '#ef4444', maxAnisotropy));
  const plateTex = track(createLicensePlateTexture(plateText, maxAnisotropy));

  // Materials (PBR with varied roughness & metalness >= 0.25 contrast)
  const bodyPaintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: paintTextures.map,
      bumpMap: paintTextures.bumpMap,
      bumpScale: 0.008,
      roughnessMap: paintTextures.roughnessMap,
      metalness: 0.74,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }),
  );

  const trimDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: carbonTextures.map,
      bumpMap: carbonTextures.bumpMap,
      bumpScale: 0.014,
      roughnessMap: carbonTextures.roughnessMap,
      metalness: 0.28,
      roughness: 0.74,
    }),
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: glassTextures.map,
      metalness: 0.12,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: isSoftwareGl ? 0.58 : 0.8,
    }),
  );

  const alloyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: alloyTextures.map,
      roughnessMap: alloyTextures.roughnessMap,
      metalness: 0.92,
      roughness: 0.22,
    }),
  );

  const rotorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rotorTextures.map,
      bumpMap: rotorTextures.bumpMap,
      bumpScale: 0.015,
      metalness: 0.84,
      roughness: 0.34,
    }),
  );

  const tireMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tireTextures.map,
      bumpMap: tireTextures.bumpMap,
      bumpScale: 0.028,
      roughnessMap: tireTextures.roughnessMap,
      metalness: 0.05,
      roughness: 0.88,
    }),
  );

  const caliperMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2f80ff,
      roughnessMap: alloyTextures.roughnessMap,
      metalness: 0.58,
      roughness: 0.32,
    }),
  );

  const headlightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      map: headlightLensTex,
      emissiveMap: headlightLensTex,
      emissive: new THREE.Color(0xdbeafe),
      emissiveIntensity: 3.2,
      roughness: 0.1,
    }),
  );

  const brakeLightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      map: tailLensTex,
      emissiveMap: tailLensTex,
      emissive: new THREE.Color(0xef4444),
      emissiveIntensity: 1.2,
      roughness: 0.18,
    }),
  );

  const reverseLightMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: headlightLensTex,
      emissiveMap: headlightLensTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.0,
      roughness: 0.15,
    }),
  );

  // 1. Soft Ground Contact Shadow (sits at y = 0.022 above asphalt)
  const shadowTex = track(createContactShadowTexture());
  const shadowPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(style.width + 0.9, style.rear - style.front + 0.9)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      }),
    ),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.022;
  root.add(shadowPlane);

  // 2. Category-specific production-car silhouettes (front = -Z, rear = +Z)
  const sideShape = createVehicleSideShape(style);
  const bodyGeo = track(
    new THREE.ExtrudeGeometry(sideShape, {
      depth: style.width,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.09,
      bevelSegments: 4,
      curveSegments: 14,
    }),
  );
  bodyGeo.translate(0, 0, -style.width / 2);
  bodyGeo.rotateY(-Math.PI / 2);

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyPaintMat);
  bodyMesh.castShadow = !isSoftwareGl;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  // 3. Lower Carbon-Fiber Rocker Skirts, Front Splitter & Rear Diffuser Trim
  const skirtGeo = track(
    new THREE.BoxGeometry(style.width + 0.12, 0.14, style.rear - style.front - 0.12),
  );
  const skirtMesh = new THREE.Mesh(skirtGeo, trimDarkMat);
  skirtMesh.position.set(0, style.rideHeight - 0.03, 0);
  skirtMesh.castShadow = !isSoftwareGl;
  root.add(skirtMesh);

  const frontSplitter = new THREE.Mesh(
    track(new THREE.BoxGeometry(style.width - 0.02, 0.05, 0.28)),
    trimDarkMat,
  );
  frontSplitter.position.set(0, style.rideHeight - 0.08, style.front - 0.02);
  root.add(frontSplitter);

  // 4. Panoramic Tinted Canopy & Cabin Glasshouse
  const canopyShape = createVehicleSideShape(style, true);
  const canopyGeo = track(
    new THREE.ExtrudeGeometry(canopyShape, {
      depth: style.width - 0.3,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 3,
      curveSegments: 12,
    }),
  );
  canopyGeo.translate(0, 0, -(style.width - 0.3) / 2);
  canopyGeo.rotateY(-Math.PI / 2);
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
  canopyMesh.position.set(0, 0.025, 0);
  root.add(canopyMesh);

  // 5. Aerodynamic Side Mirrors (Painted Cap + Carbon Stem)
  const mirrorGeo = track(new THREE.BoxGeometry(0.24, 0.12, 0.18));
  const leftMirror = new THREE.Mesh(mirrorGeo, bodyPaintMat);
  leftMirror.position.set(
    -style.width / 2 - 0.08,
    style.shoulderHeight + 0.08,
    style.cabinFront + 0.2,
  );
  const rightMirror = new THREE.Mesh(mirrorGeo, bodyPaintMat);
  rightMirror.position.set(
    style.width / 2 + 0.08,
    style.shoulderHeight + 0.08,
    style.cabinFront + 0.2,
  );
  root.add(leftMirror, rightMirror);

  const doorDetailGeo = track(new THREE.BoxGeometry(0.018, 0.52, 0.024));
  const doorHandleGeo = track(new THREE.BoxGeometry(0.035, 0.035, 0.16));
  [-1, 1].forEach((side) => {
    [-0.38, 0.9].forEach((zOffset) => {
      const seam = new THREE.Mesh(doorDetailGeo, trimDarkMat);
      seam.position.set(
        side * (style.width / 2 + 0.008),
        style.shoulderHeight - 0.32,
        zOffset,
      );
      root.add(seam);
    });
    const handle = new THREE.Mesh(doorHandleGeo, alloyMat);
    handle.position.set(
      side * (style.width / 2 + 0.018),
      style.shoulderHeight - 0.12,
      0.22,
    );
    root.add(handle);
  });

  // 6. Distinct EV light bar, conventional grille, and paired headlamp assemblies
  const frontLightBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(style.width * 0.78, 0.055, 0.06)),
    headlightMaterial,
  );
  frontLightBar.position.set(0, style.shoulderHeight - 0.22, style.front - 0.04);
  frontLightBar.visible = isElectric;
  const headlampGeo = track(new THREE.BoxGeometry(0.42, 0.15, 0.08));
  const leftHeadlamp = new THREE.Mesh(headlampGeo, headlightMaterial);
  leftHeadlamp.position.set(
    -style.width * 0.32,
    style.shoulderHeight - 0.18,
    style.front - 0.04,
  );
  const rightHeadlamp = new THREE.Mesh(headlampGeo, headlightMaterial);
  rightHeadlamp.position.set(
    style.width * 0.32,
    style.shoulderHeight - 0.18,
    style.front - 0.04,
  );
  const grille = new THREE.Mesh(
    track(new THREE.BoxGeometry(style.width * 0.44, 0.2, 0.045)),
    trimDarkMat,
  );
  grille.position.set(0, style.shoulderHeight - 0.39, style.front - 0.035);
  grille.visible = !isElectric;
  root.add(frontLightBar, leftHeadlamp, rightHeadlamp, grille);

  // Volumetric Headlight Cones on Asphalt
  const beamGeo = track(new THREE.ConeGeometry(1.35, 8.2, 20, 1, true));
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xbfdbfe,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const headlightBeamLeft = new THREE.Mesh(beamGeo, beamMat);
  headlightBeamLeft.position.set(
    -style.width * 0.3,
    style.rideHeight + 0.01,
    style.front - 4.0,
  );
  const headlightBeamRight = new THREE.Mesh(beamGeo, beamMat);
  headlightBeamRight.position.set(
    style.width * 0.3,
    style.rideHeight + 0.01,
    style.front - 4.0,
  );
  root.add(headlightBeamLeft, headlightBeamRight);

  // 7. Rear LED Matrix Tail Light Bar & Reverse Lamps
  const tailBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(style.width * 0.84, 0.065, 0.06)),
    brakeLightMaterial,
  );
  tailBar.position.set(0, style.shoulderHeight - 0.1, style.rear + 0.015);
  tailBar.visible = isElectric;
  const tailLampGeo = track(new THREE.BoxGeometry(0.28, 0.2, 0.07));
  const leftTailLamp = new THREE.Mesh(tailLampGeo, brakeLightMaterial);
  leftTailLamp.position.set(
    -style.width * 0.36,
    style.shoulderHeight - 0.12,
    style.rear + 0.015,
  );
  const rightTailLamp = new THREE.Mesh(tailLampGeo, brakeLightMaterial);
  rightTailLamp.position.set(
    style.width * 0.36,
    style.shoulderHeight - 0.12,
    style.rear + 0.015,
  );
  root.add(tailBar, leftTailLamp, rightTailLamp);

  const reverseLampGeo = track(new THREE.BoxGeometry(0.26, 0.045, 0.05));
  const revLeft = new THREE.Mesh(reverseLampGeo, reverseLightMaterial);
  revLeft.position.set(
    -style.width * 0.24,
    style.shoulderHeight - 0.2,
    style.rear + 0.02,
  );
  const revRight = new THREE.Mesh(reverseLampGeo, reverseLightMaterial);
  revRight.position.set(
    style.width * 0.24,
    style.shoulderHeight - 0.2,
    style.rear + 0.02,
  );
  root.add(revLeft, revRight);

  // 8. License plates and fuel-type-specific exterior details
  const plateMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: plateTex,
      roughness: 0.36,
      metalness: 0.15,
    }),
  );
  const rearPlateMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.48, 0.125, 0.03)),
    plateMat,
  );
  rearPlateMesh.position.set(0, style.shoulderHeight - 0.37, style.rear + 0.02);
  const frontPlateMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.46, 0.12, 0.03)),
    plateMat,
  );
  frontPlateMesh.position.set(0, style.shoulderHeight - 0.42, style.front - 0.02);
  root.add(rearPlateMesh, frontPlateMesh);

  if (isElectric) {
    const portMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: new THREE.Color(0x2563eb),
        emissiveIntensity: 0.6,
        metalness: 0.3,
      }),
    );
    const port = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.13, 0.13, 0.035, 20)),
      portMat,
    );
    port.rotation.z = Math.PI / 2;
    port.position.set(
      -style.width / 2 - 0.015,
      style.shoulderHeight - 0.22,
      style.rear - 0.55,
    );
    root.add(port);
  } else {
    const exhaustMat = track(
      new THREE.MeshStandardMaterial({ color: 0x8b96a3, metalness: 0.82, roughness: 0.26 }),
    );
    const exhaustGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 12));
    exhaustGeo.rotateX(Math.PI / 2);
    [-0.34, 0.34].forEach((x) => {
      const exhaust = new THREE.Mesh(exhaustGeo, exhaustMat);
      exhaust.position.set(x, 0.16, style.rear + 0.1);
      root.add(exhaust);
    });
  }

  // 9. Four Composite Multi-Spoke Wheels + Cross-Drilled Brake Rotors & Calipers (bottom flush at y = 0)
  const tireGeo = track(
    new THREE.CylinderGeometry(style.wheelRadius, style.wheelRadius, 0.24, 24),
  );
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = track(
    new THREE.CylinderGeometry(
      style.wheelRadius * 0.66,
      style.wheelRadius * 0.66,
      0.246,
      16,
    ),
  );
  rimGeo.rotateZ(Math.PI / 2);
  const rotorGeo = track(
    new THREE.CylinderGeometry(
      style.wheelRadius * 0.54,
      style.wheelRadius * 0.54,
      0.035,
      20,
    ),
  );
  rotorGeo.rotateZ(Math.PI / 2);
  const spokeGeo = track(
    new THREE.BoxGeometry(0.258, style.wheelRadius * 1.08, 0.045),
  );
  const hubGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.27, 12));
  hubGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.14, 0.14, 0.09));

  const createWheelAssembly = (isLeft: boolean): THREE.Group => {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = !isSoftwareGl;
    const rim = new THREE.Mesh(rimGeo, alloyMat);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = isLeft ? 0.03 : -0.03;
    const hub = new THREE.Mesh(hubGeo, trimDarkMat);
    wheelGroup.add(tire, rim, rotor, hub);
    for (let s = 0; s < 5; s += 1) {
      const spoke = new THREE.Mesh(spokeGeo, alloyMat);
      spoke.rotation.x = (s * Math.PI) / 5;
      wheelGroup.add(spoke);
    }
    return wheelGroup;
  };

  const frontLeftKnuckle = new THREE.Group();
  frontLeftKnuckle.position.set(
    -style.width / 2 - 0.02,
    style.wheelRadius,
    style.frontWheel,
  );
  const flWheel = createWheelAssembly(true);
  const flCaliper = new THREE.Mesh(caliperGeo, caliperMat);
  flCaliper.position.set(0.05, 0.04, 0.13);
  frontLeftKnuckle.add(flWheel, flCaliper);

  const frontRightKnuckle = new THREE.Group();
  frontRightKnuckle.position.set(
    style.width / 2 + 0.02,
    style.wheelRadius,
    style.frontWheel,
  );
  const frWheel = createWheelAssembly(false);
  const frCaliper = new THREE.Mesh(caliperGeo, caliperMat);
  frCaliper.position.set(-0.05, 0.04, 0.13);
  frontRightKnuckle.add(frWheel, frCaliper);

  const rlWheel = createWheelAssembly(true);
  rlWheel.position.set(
    -style.width / 2 - 0.02,
    style.wheelRadius,
    style.rearWheel,
  );
  const rrWheel = createWheelAssembly(false);
  rrWheel.position.set(
    style.width / 2 + 0.02,
    style.wheelRadius,
    style.rearWheel,
  );

  root.add(frontLeftKnuckle, frontRightKnuckle, rlWheel, rrWheel);

  return {
    root,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    frontLeftKnuckle,
    frontRightKnuckle,
    brakeLightMaterial,
    reverseLightMaterial,
    headlightMaterial,
    headlightBeamLeft,
    headlightBeamRight,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function buildHeroElectricSedan(
  isSoftwareGl: boolean,
  maxAnisotropy = 4,
  plateText = 'EV-842K',
): HeroVehicleRig {
  return buildHeroVehicle(
    isSoftwareGl,
    maxAnisotropy,
    plateText,
    'electric',
    true,
  );
}

export function buildNeighborSedan(
  colorHex: number,
  isSoftwareGl: boolean,
  maxAnisotropy = 4,
  category: VehicleCategory = 'sedan',
  isElectric = false,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const style = VEHICLE_STYLES[category];
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const hexCss = `#${colorHex.toString(16).padStart(6, '0')}`;
  const paintTex = track(createCarPaintTextures(hexCss, maxAnisotropy, 1));
  const glassTex = track(createGlassTintTexture(maxAnisotropy));
  const tireTex = track(createTireTextures(maxAnisotropy));
  const alloyTex = track(createBrushedMetalTextures(maxAnisotropy));
  const tailTex = track(createLedMatrixTexture('#7f1d1d', '#dc2626', maxAnisotropy));

  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: paintTex.map,
      bumpMap: paintTex.bumpMap,
      bumpScale: 0.006,
      roughnessMap: paintTex.roughnessMap,
      metalness: 0.65,
      roughness: 0.32,
      clearcoat: 0.85,
      clearcoatRoughness: 0.15,
    }),
  );
  const cabinMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: glassTex.map,
      metalness: 0.2,
      roughness: 0.12,
    }),
  );
  const wheelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tireTex.map,
      bumpMap: tireTex.bumpMap,
      roughnessMap: tireTex.roughnessMap,
      bumpScale: 0.02,
      roughness: 0.85,
    }),
  );
  const rimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: alloyTex.map,
      metalness: 0.85,
      roughness: 0.25,
    }),
  );
  const tailMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      map: tailTex,
      emissiveMap: tailTex,
      emissive: new THREE.Color(0xef4444),
      emissiveIntensity: 0.65,
      roughness: 0.25,
    }),
  );
  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: new THREE.Color(0xbfdbfe),
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );

  const bodyGeo = track(
    new THREE.ExtrudeGeometry(createVehicleSideShape(style), {
      depth: style.width,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  bodyGeo.translate(0, 0, -style.width / 2);
  bodyGeo.rotateY(-Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, paintMat);
  body.castShadow = !isSoftwareGl;
  body.receiveShadow = true;

  const cabinGeo = track(
    new THREE.ExtrudeGeometry(createVehicleSideShape(style, true), {
      depth: style.width - 0.3,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 2,
      curveSegments: 8,
    }),
  );
  cabinGeo.translate(0, 0, -(style.width - 0.3) / 2);
  cabinGeo.rotateY(-Math.PI / 2);
  const cabin = new THREE.Mesh(cabinGeo, cabinMat);
  const skirt = new THREE.Mesh(
    track(new THREE.BoxGeometry(style.width + 0.08, 0.12, style.rear - style.front - 0.15)),
    paintMat,
  );
  skirt.position.y = style.rideHeight - 0.02;

  const headlampGeo = track(new THREE.BoxGeometry(0.32, 0.12, 0.06));
  const leftHeadlamp = new THREE.Mesh(headlampGeo, headlightMat);
  leftHeadlamp.position.set(-style.width * 0.3, style.shoulderHeight - 0.2, style.front - 0.03);
  const rightHeadlamp = new THREE.Mesh(headlampGeo, headlightMat);
  rightHeadlamp.position.set(style.width * 0.3, style.shoulderHeight - 0.2, style.front - 0.03);
  const grille = new THREE.Mesh(
    track(new THREE.BoxGeometry(style.width * 0.4, 0.16, 0.04)),
    rimMat,
  );
  grille.position.set(0, style.shoulderHeight - 0.4, style.front - 0.02);
  grille.visible = !isElectric;

  const tailStrip = new THREE.Mesh(
    track(new THREE.BoxGeometry(style.width * 0.74, 0.065, 0.04)),
    tailMat,
  );
  tailStrip.position.set(0, style.shoulderHeight - 0.12, style.rear + 0.02);

  const mirrorGeo = track(new THREE.BoxGeometry(0.18, 0.1, 0.14));
  const mirrors = [-1, 1].map((side) => {
    const mirror = new THREE.Mesh(mirrorGeo, paintMat);
    mirror.position.set(
      side * (style.width / 2 + 0.07),
      style.shoulderHeight + 0.07,
      style.cabinFront + 0.18,
    );
    return mirror;
  });

  const doorGeo = track(new THREE.BoxGeometry(0.018, 0.4, 0.02));
  const doors: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    [-0.35, 0.88].forEach((z) => {
      const seam = new THREE.Mesh(doorGeo, rimMat);
      seam.position.set(side * (style.width / 2 + 0.008), 0.62, z);
      doors.push(seam);
    });
  });

  if (isElectric) {
    const portMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1e3a8a,
        emissive: new THREE.Color(0x2563eb),
        emissiveIntensity: 0.5,
      }),
    );
    const portGeo = track(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 12));
    portGeo.rotateZ(Math.PI / 2);
    const port = new THREE.Mesh(portGeo, portMat);
    port.position.set(-style.width / 2 - 0.02, style.shoulderHeight - 0.22, style.rear - 0.5);
    group.add(port);
  } else {
    const exhaustGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10));
    exhaustGeo.rotateX(Math.PI / 2);
    [-0.3, 0.3].forEach((x) => {
      const exhaust = new THREE.Mesh(exhaustGeo, rimMat);
      exhaust.position.set(x, 0.14, style.rear + 0.08);
      group.add(exhaust);
    });
  }

  const wheelGeo = track(
    new THREE.CylinderGeometry(style.wheelRadius, style.wheelRadius, 0.22, 20),
  );
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = track(
    new THREE.CylinderGeometry(style.wheelRadius * 0.62, style.wheelRadius * 0.62, 0.23, 12),
  );
  hubGeo.rotateZ(Math.PI / 2);
  [
    [-style.width / 2 - 0.02, style.frontWheel],
    [style.width / 2 + 0.02, style.frontWheel],
    [-style.width / 2 - 0.02, style.rearWheel],
    [style.width / 2 + 0.02, style.rearWheel],
  ].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, style.wheelRadius, wz);
    const hub = new THREE.Mesh(hubGeo, rimMat);
    hub.position.set(wx, style.wheelRadius, wz);
    group.add(w, hub);
  });

  group.add(body, cabin, skirt, leftHeadlamp, rightHeadlamp, grille, tailStrip, ...mirrors, ...doors);
  return {
    group,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
