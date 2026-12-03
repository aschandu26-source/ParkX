import * as THREE from 'three';
import {
  PARKING_LEVELS,
  ParkingLevelConfig,
  ParkingSlot,
  VehicleCategory,
} from '../data/parkingData';
import { buildNeighborSedan } from './carBuilder';
import {
  createAsphaltPBRTextures,
  createBayFloorStencilTexture,
  createBayLineTexture,
  createBrushedMetalTextures,
  createConcreteTextures,
  createLuminaireTexture,
  createRouteChevronTexture,
  createSafetyChevronTexture,
} from './proceduralTextures';

export interface GarageEnvironmentRig {
  root: THREE.Group;
  gateArm: THREE.Group;
  targetBayHalo: THREE.Mesh;
  reverseGuideGroup: THREE.Group;
  radarArcsGroup: THREE.Group;
  parkedVehicles: Array<{
    root: THREE.Group;
    fallback: THREE.Group;
    category: VehicleCategory;
  }>;
  dispose: () => void;
}

function createSignTexture(
  title: string,
  subtitle: string,
  accentColor: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b101a';
    ctx.fillRect(0, 0, 512, 128);
    // Subtle brushed background horizontal scanlines
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    for (let y = 0; y < 128; y += 4) {
      ctx.fillRect(0, y, 512, 1);
    }
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 62);
    ctx.fillStyle = accentColor;
    ctx.font = '600 24px monospace';
    ctx.fillText(subtitle, 256, 100);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = maxAnisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for sky texture');
  }

  const skyGradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  skyGradient.addColorStop(0, '#4b91d2');
  skyGradient.addColorStop(0.55, '#a8d5f3');
  skyGradient.addColorStop(1, '#f2e7d2');
  ctx.fillStyle = skyGradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let cloud = 0; cloud < 18; cloud += 1) {
    const x = ((cloud * 173 + 61) % canvas.width);
    const y = 110 + ((cloud * 47) % 150);
    const width = 24 + ((cloud * 19) % 32);
    const cloudGradient = ctx.createRadialGradient(x, y, 4, x, y, width);
    cloudGradient.addColorStop(0, 'rgba(255,255,255,0.28)');
    cloudGradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cloudGradient;
    ctx.fillRect(x - width, y - width * 0.5, width * 2, width);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function buildParkingGarageEnvironment(
  slotCode: string,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  selectedLevel: ParkingLevelConfig,
  isElectric: boolean,
  floorSlots: ParkingSlot[],
): GarageEnvironmentRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const parkedVehicles: GarageEnvironmentRig['parkedVehicles'] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const targetSlot = floorSlots.find((slot) => slot.slotCode === slotCode);
  const targetIsEv = Boolean(targetSlot?.evPower);

  const skyTexture = track(createSkyTexture(maxAnisotropy));
  const sky = new THREE.Mesh(
    track(new THREE.SphereGeometry(120, 32, 24)),
    track(
      new THREE.MeshBasicMaterial({
        map: skyTexture,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
        toneMapped: false,
      }),
    ),
  );
  sky.position.set(0, 0, 10);
  sky.renderOrder = -1000;
  root.add(sky);

  // Procedural Texture Sets
  const asphaltPbr = track(createAsphaltPBRTextures(maxAnisotropy));
  const concreteWallPbr = track(createConcreteTextures(maxAnisotropy, 8, 2));
  const concreteCeilingPbr = track(createConcreteTextures(maxAnisotropy, 12, 10));
  const concreteColPbr = track(createConcreteTextures(maxAnisotropy, 1, 4));
  const concreteDeckPbr = track(createConcreteTextures(maxAnisotropy, 5, 5));
  const hazardTex = track(createSafetyChevronTexture('#facc15', '#111827', maxAnisotropy, 3));
  const gateStripeTex = track(createSafetyChevronTexture('#ef4444', '#f8fafc', maxAnisotropy, 6));
  const metalPbr = track(createBrushedMetalTextures(maxAnisotropy));
  const luminaireTex = track(createLuminaireTexture(maxAnisotropy));
  const bayLineTex = track(createBayLineTexture(maxAnisotropy));
  const bayStencilTex = track(
    createBayFloorStencilTexture(slotCode, maxAnisotropy, targetIsEv),
  );
  const routeChevronTex = track(createRouteChevronTexture(maxAnisotropy));

  // 1. Epoxy-Sealed Asphalt Ground Floor (full PBR map + bump + roughness)
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltPbr.map,
      bumpMap: asphaltPbr.bumpMap,
      bumpScale: 0.025,
      roughnessMap: asphaltPbr.roughnessMap,
      roughness: 0.68,
      metalness: 0.14,
    }),
  );
  floorMat.color
    .setHex(0xe7ebf1)
    .lerp(new THREE.Color(selectedLevel.accent), 0.06);
  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(110, 120)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(-8, 0, 12);
  floor.receiveShadow = true;
  root.add(floor);

  // Landscaped approach outside the garage entrance
  const sidewalkMat = track(
    new THREE.MeshStandardMaterial({ color: 0x46505c, roughness: 0.88 }),
  );
  const curbMat = track(
    new THREE.MeshStandardMaterial({ color: 0x9aa5b1, roughness: 0.76 }),
  );
  const foliageMat = track(
    new THREE.MeshStandardMaterial({ color: 0x477b54, roughness: 0.92 }),
  );
  const foliageAccentMat = track(
    new THREE.MeshStandardMaterial({ color: 0x609461, roughness: 0.9 }),
  );
  const trunkMat = track(
    new THREE.MeshStandardMaterial({ color: 0x594638, roughness: 0.94 }),
  );
  const lampMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x263345,
      metalness: 0.72,
      roughness: 0.32,
    }),
  );
  const lampGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      emissive: new THREE.Color(0x93c5fd),
      emissiveIntensity: 2.4,
      roughness: 0.2,
    }),
  );

  const cloudMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf8fbff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    }),
  );
  const cloudGeo = track(new THREE.SphereGeometry(1, 12, 8));
  [
    { x: -11, y: 7.8, z: 20, scale: 1.2 },
    { x: 12, y: 8, z: 18, scale: 1.0 },
    { x: 1, y: 9.3, z: 22, scale: 0.8 },
  ].forEach(({ x, y, z, scale }) => {
    const cloud = new THREE.Group();
    [
      [-1.25, 0, 0, 1.35, 0.62, 0.8],
      [-0.35, 0.3, 0, 1.45, 0.9, 0.92],
      [0.8, 0.05, 0, 1.5, 0.68, 0.86],
      [1.55, -0.08, 0, 1.0, 0.5, 0.68],
    ].forEach(([px, py, pz, sx, sy, sz]) => {
      const puff = new THREE.Mesh(cloudGeo, cloudMat);
      puff.position.set(px * scale, py * scale, pz);
      puff.scale.set(sx * scale, sy * scale, sz * scale);
      cloud.add(puff);
    });
    cloud.position.set(x, y, z);
    root.add(cloud);
  });

  const sun = new THREE.Mesh(
    track(new THREE.SphereGeometry(2.2, 24, 16)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xffe5a3,
        toneMapped: false,
      }),
    ),
  );
  sun.position.set(9, 10, 22);
  root.add(sun);

  const sunHalo = new THREE.Mesh(
    track(new THREE.SphereGeometry(3.6, 24, 16)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xffd88a,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    ),
  );
  sunHalo.position.copy(sun.position);
  root.add(sunHalo);

  const sidewalkGeo = track(new THREE.BoxGeometry(2.6, 0.16, 36));
  const curbGeo = track(new THREE.BoxGeometry(0.24, 0.24, 36));
  const laneMarkGeo = track(new THREE.BoxGeometry(0.1, 0.018, 2.1));
  const laneMarkMat = track(
    new THREE.MeshBasicMaterial({ color: 0x9fb8d8, transparent: true, opacity: 0.7 }),
  );
  [-1, 1].forEach((side) => {
    const sidewalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    sidewalk.position.set(side * 6.15, 0.08, 45);
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(side * 4.75, 0.12, 45);
    root.add(sidewalk, curb);

    [35, 40, 45, 50, 55].forEach((z) => {
      const laneMark = new THREE.Mesh(laneMarkGeo, laneMarkMat);
      laneMark.position.set(side * 3.8, 0.015, z);
      root.add(laneMark);
    });
  });

  const treeTrunkGeo = track(new THREE.CylinderGeometry(0.16, 0.23, 2.2, 8));
  const treeCanopyGeo = track(new THREE.SphereGeometry(1, 10, 8));
  [-1, 1].forEach((side) => {
    [35, 45, 55].forEach((z, index) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(treeTrunkGeo, trunkMat);
      trunk.position.y = 1.1;
      const canopy = new THREE.Mesh(
        treeCanopyGeo,
        index % 2 === 0 ? foliageMat : foliageAccentMat,
      );
      canopy.position.set(0, 2.75, 0);
      canopy.scale.set(1.05, 1.3, 1.0);
      const canopySide = new THREE.Mesh(treeCanopyGeo, foliageMat);
      canopySide.position.set(side * 0.58, 2.45, 0.12);
      canopySide.scale.set(0.72, 0.9, 0.78);
      tree.add(trunk, canopy, canopySide);
      tree.position.set(side * 5.7, 0, z);
      trunk.castShadow = canopy.castShadow = canopySide.castShadow = !isSoftwareGl;
      root.add(tree);
    });
  });

  const lampPoleGeo = track(new THREE.CylinderGeometry(0.07, 0.11, 4.4, 8));
  const lampArmGeo = track(new THREE.BoxGeometry(1.2, 0.08, 0.08));
  const lampHeadGeo = track(new THREE.BoxGeometry(0.46, 0.14, 0.3));
  [-1, 1].forEach((side) => {
    [38, 51].forEach((z) => {
      const lamp = new THREE.Group();
      const pole = new THREE.Mesh(lampPoleGeo, lampMat);
      pole.position.y = 2.2;
      const arm = new THREE.Mesh(lampArmGeo, lampMat);
      arm.position.set(-side * 0.53, 4.28, 0);
      const head = new THREE.Mesh(lampHeadGeo, lampGlowMat);
      head.position.set(-side * 1.05, 4.2, 0);
      lamp.add(pole, arm, head);
      lamp.position.set(side * 4.9, 0, z);
      root.add(lamp);
    });
  });

  // 2. Concrete Ceiling Deck, Structural Beams & Interior Perimeter Walls
  const ceilingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteCeilingPbr.map,
      bumpMap: concreteCeilingPbr.bumpMap,
      bumpScale: 0.03,
      roughnessMap: concreteCeilingPbr.roughnessMap,
      roughness: 0.88,
      metalness: 0.06,
    }),
  );
  ceilingMat.color
    .setHex(selectedLevel.floorNumber < 0 ? 0xe2e8f0 : 0xf7f1e8)
    .lerp(new THREE.Color(selectedLevel.accent), 0.035);
  const ceiling = new THREE.Mesh(track(new THREE.PlaneGeometry(42, 40)), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(-8, 4.6, 7);
  root.add(ceiling);

  const concreteColMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteColPbr.map,
      bumpMap: concreteColPbr.bumpMap,
      bumpScale: 0.025,
      roughnessMap: concreteColPbr.roughnessMap,
      roughness: 0.86,
      metalness: 0.06,
    }),
  );

  const concreteWallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteWallPbr.map,
      bumpMap: concreteWallPbr.bumpMap,
      bumpScale: 0.028,
      roughnessMap: concreteWallPbr.roughnessMap,
      roughness: 0.88,
      metalness: 0.05,
    }),
  );

  // Open-front parking tower cutaway with all six decks visible from the garage.
  const tower = new THREE.Group();
  const towerLevels = [...PARKING_LEVELS].sort(
    (first, second) => first.floorNumber - second.floorNumber,
  );
  const towerFloorHeight = 3.6;
  const towerCenterX = -14;
  const towerFrontZ = -15.5;
  const towerBackZ = -30.5;
  const towerWidth = 46;
  const towerDepth = towerFrontZ - towerBackZ;
  const towerColumnGeo = track(new THREE.BoxGeometry(0.55, 3.65, 0.55));
  const towerDeckGeo = track(
    new THREE.BoxGeometry(towerWidth, 0.38, towerDepth),
  );
  const towerFasciaGeo = track(
    new THREE.BoxGeometry(towerWidth, 0.58, 0.45),
  );
  const towerRailMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7f8a98,
      metalness: 0.42,
      roughness: 0.52,
    }),
  );
  const towerBayLineGeo = track(new THREE.BoxGeometry(0.07, 0.025, 5.0));
  const towerBayLineMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.78,
    }),
  );
  const towerCarColors = [
    0x334155, 0x8b3a36, 0x1e3a5f, 0xa2a9b0, 0x31564a, 0x55515c,
  ];
  const towerCarCategories: VehicleCategory[] = [
    'sedan',
    'suv',
    'offroad',
    'hatchback',
    'luxury',
    'sports',
    'electric',
  ];

  towerLevels.forEach((level, levelIndex) => {
    const deckY = levelIndex * towerFloorHeight;
    const isSelectedLevel = level.id === selectedLevel.id;
    const deckMat = track(
      new THREE.MeshStandardMaterial({
        color: isSelectedLevel ? level.accent : 0xffffff,
        map: concreteDeckPbr.map,
        bumpMap: concreteDeckPbr.bumpMap,
        bumpScale: 0.018,
        roughnessMap: concreteDeckPbr.roughnessMap,
        roughness: 0.82,
        metalness: 0.04,
      }),
    );
    const deck = new THREE.Mesh(towerDeckGeo, deckMat);
    deck.position.set(towerCenterX, deckY, (towerFrontZ + towerBackZ) / 2);
    deck.receiveShadow = true;
    tower.add(deck);

    [-36.5, towerCenterX, 8.5].forEach((columnX) => {
      [towerFrontZ - 0.15, towerBackZ + 0.15].forEach((columnZ) => {
        const column = new THREE.Mesh(towerColumnGeo, concreteColMat);
        column.position.set(
          columnX,
          deckY + towerFloorHeight / 2,
          columnZ,
        );
        tower.add(column);
      });
    });

    const fasciaMat = track(
      new THREE.MeshStandardMaterial({
        color: isSelectedLevel ? level.accent : 0x64748b,
        emissive: isSelectedLevel ? level.accent : 0x000000,
        emissiveIntensity: isSelectedLevel ? 0.28 : 0,
        roughness: 0.54,
        metalness: 0.22,
      }),
    );
    const fascia = new THREE.Mesh(towerFasciaGeo, fasciaMat);
    fascia.position.set(towerCenterX, deckY + 0.47, towerFrontZ);
    tower.add(fascia);

    const rail = new THREE.Mesh(
      track(new THREE.BoxGeometry(towerWidth - 1.2, 0.12, 0.12)),
      towerRailMat,
    );
    rail.position.set(towerCenterX, deckY + 1.05, towerFrontZ + 0.45);
    tower.add(rail);

    const levelSign = new THREE.Mesh(
      track(new THREE.PlaneGeometry(3.2, 0.9)),
      track(
        new THREE.MeshBasicMaterial({
          map: track(
            createSignTexture(
              level.id,
              `${level.capacity} SPACES · ${isSelectedLevel ? 'SELECTED' : 'PARKX'}`,
              `#${level.accent.toString(16).padStart(6, '0')}`,
              maxAnisotropy,
            ),
          ),
        }),
      ),
    );
    levelSign.position.set(7.5, deckY + 1.65, towerFrontZ + 0.26);
    tower.add(levelSign);

    [-30, -24, -18, -12, -6, 0, 6].forEach((bayX) => {
      const bayLine = new THREE.Mesh(towerBayLineGeo, towerBayLineMat);
      bayLine.position.set(bayX, deckY + 0.21, -22.5);
      tower.add(bayLine);
    });

    [-27, -9].forEach((carX, carIndex) => {
      const categoryIndex = (levelIndex + carIndex * 2) % towerCarCategories.length;
      const category = towerCarCategories[categoryIndex];
      const car = buildNeighborSedan(
        towerCarColors[(levelIndex + carIndex) % towerCarColors.length],
        isSoftwareGl,
        maxAnisotropy,
        category,
        category === 'electric',
      );
      const carMount = new THREE.Group();
      carMount.position.set(carX, deckY + 0.2, -22.5);
      carMount.rotation.y = Math.PI;
      carMount.add(car.group);
      tower.add(carMount);
      parkedVehicles.push({
        root: carMount,
        fallback: car.group,
        category,
      });
      disposables.push({ dispose: car.dispose });
    });
  });

  const rampAngle = -Math.atan2(towerFloorHeight, towerDepth - 1.0);
  for (let levelIndex = 0; levelIndex < towerLevels.length - 1; levelIndex += 1) {
    const deckY = levelIndex * towerFloorHeight;
    const ramp = new THREE.Mesh(
      track(new THREE.BoxGeometry(5.2, 0.3, towerDepth - 1.0)),
      concreteWallMat,
    );
    ramp.position.set(
      12.2,
      deckY + towerFloorHeight / 2,
      (towerFrontZ + towerBackZ) / 2,
    );
    ramp.rotation.x = rampAngle;
    tower.add(ramp);

    [-2.7, 2.7].forEach((side) => {
      const railing = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.12, 0.72, towerDepth - 1.0)),
        towerRailMat,
      );
      railing.position.set(
        12.2 + side,
        deckY + towerFloorHeight / 2 + 0.42,
        (towerFrontZ + towerBackZ) / 2,
      );
      railing.rotation.x = rampAngle;
      tower.add(railing);
    });
  }

  const towerRoof = new THREE.Mesh(
    track(new THREE.BoxGeometry(towerWidth, 0.55, towerDepth)),
    concreteWallMat,
  );
  towerRoof.position.set(
    towerCenterX,
    towerLevels.length * towerFloorHeight - 0.1,
    (towerFrontZ + towerBackZ) / 2,
  );
  tower.add(towerRoof);
  root.add(tower);

  // Side wall continues the enclosed garage while the tower facade stays open.
  const westWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 4.6, 42)), concreteWallMat);
  westWall.position.set(-28, 2.3, 5);
  root.add(westWall);

  // Entrance Arch Portal at z = 27
  const pillarGeo = track(new THREE.BoxGeometry(0.85, 4.6, 0.85));
  const leftPortal = new THREE.Mesh(pillarGeo, concreteColMat);
  leftPortal.position.set(-4.6, 2.3, 27);
  const rightPortal = new THREE.Mesh(pillarGeo, concreteColMat);
  rightPortal.position.set(4.6, 2.3, 27);
  const headerBeam = new THREE.Mesh(
    track(new THREE.BoxGeometry(10.2, 0.9, 1.0)),
    concreteWallMat,
  );
  headerBeam.position.set(0, 4.2, 27);

  const facadeWingGeo = track(new THREE.BoxGeometry(8, 4.8, 0.9));
  const leftFacadeWing = new THREE.Mesh(facadeWingGeo, concreteWallMat);
  leftFacadeWing.position.set(-9, 2.4, 27);
  const rightFacadeWing = new THREE.Mesh(facadeWingGeo, concreteWallMat);
  rightFacadeWing.position.set(9, 2.4, 27);
  root.add(leftFacadeWing, rightFacadeWing);

  const portalSignTex = track(
    createSignTexture(
      'PARKX TOWER',
      `${selectedLevel.id} · ${selectedLevel.label.toUpperCase()}`,
      `#${selectedLevel.accent.toString(16).padStart(6, '0')}`,
      maxAnisotropy,
    ),
  );
  const portalSign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(5.6, 0.95)),
    track(new THREE.MeshBasicMaterial({ map: portalSignTex })),
  );
  portalSign.position.set(0, 4.2, 27.52);
  root.add(leftPortal, rightPortal, headerBeam, portalSign);

  // Reflective Hazard Curbs / Speed Bumps near entrance gate
  const hazardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hazardTex,
      roughness: 0.45,
      metalness: 0.15,
    }),
  );
  const speedBump = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.08, 0.48)), hazardMat);
  speedBump.position.set(0, 0.04, 29.2);
  root.add(speedBump);

  // Automated LPR Entry Barrier Gate & Brushed Steel Kiosk at z = 25.5
  const pedestalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b475c,
      map: metalPbr.map,
      roughnessMap: metalPbr.roughnessMap,
      roughness: 0.36,
      metalness: 0.72,
    }),
  );
  const gatePedestal = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 1.15, 0.45)), pedestalMat);
  gatePedestal.position.set(-3.7, 0.58, 25.5);
  const kioskScreenTex = track(
    createSignTexture('LPR ACTIVE', 'PLATE VERIFIED', '#A3E635', maxAnisotropy),
  );
  const kioskScreen = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.36, 0.24)),
    track(new THREE.MeshBasicMaterial({ map: kioskScreenTex })),
  );
  kioskScreen.position.set(-3.7, 0.95, 25.735);
  root.add(gatePedestal, kioskScreen);

  const gateArm = new THREE.Group();
  gateArm.position.set(-3.55, 1.0, 25.5);
  const armBar = new THREE.Mesh(
    track(new THREE.BoxGeometry(5.2, 0.09, 0.09)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: gateStripeTex,
        emissiveMap: gateStripeTex,
        emissive: new THREE.Color(0x93c5fd),
        emissiveIntensity: 0.28,
        roughness: 0.3,
      }),
    ),
  );
  armBar.position.set(2.55, 0, 0);
  gateArm.add(armBar);
  root.add(gateArm);

  // Structural Concrete Columns + Yellow/Black Safety Bumper Collars (InstancedMesh)
  const colPositions: Array<[number, number]> = [
    [-4.6, 19],
    [4.6, 19],
    [-4.6, 10],
    [4.6, 10],
    [-4.6, -9],
    [4.6, -9],
    [-11.2, 1.8],
    [-21.0, 1.8],
    [-11.2, -13.6],
    [-21.0, -13.6],
  ];
  const colMesh = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.7, 4.6, 0.7)),
    concreteColMat,
    colPositions.length,
  );
  const bumperMesh = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.76, 0.9, 0.76)),
    hazardMat,
    colPositions.length,
  );
  const dummy = new THREE.Object3D();
  colPositions.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, 2.3, cz);
    dummy.updateMatrix();
    colMesh.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(cx, 0.45, cz);
    dummy.updateMatrix();
    bumperMesh.setMatrixAt(idx, dummy.matrix);
  });
  colMesh.instanceMatrix.needsUpdate = true;
  colMesh.computeBoundingSphere();
  bumperMesh.instanceMatrix.needsUpdate = true;
  bumperMesh.computeBoundingSphere();
  root.add(colMesh, bumperMesh);

  const accentCss = `#${selectedLevel.accent.toString(16).padStart(6, '0')}`;
  const floorBadgeTex = track(
    createSignTexture(
      selectedLevel.id,
      `${selectedLevel.label.toUpperCase()} · ${selectedLevel.capacity} SPACES`,
      accentCss,
      maxAnisotropy,
    ),
  );
  const floorBadge = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.5, 0.62)),
    track(new THREE.MeshBasicMaterial({ map: floorBadgeTex })),
  );
  floorBadge.position.set(0, 3.78, 19.38);
  root.add(floorBadge);

  const cameraHousingGeo = track(new THREE.BoxGeometry(0.28, 0.16, 0.2));
  const cameraLensGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 12));
  const cameraMat = track(
    new THREE.MeshStandardMaterial({ color: 0x18202d, metalness: 0.6, roughness: 0.35 }),
  );
  const cameraLensMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      emissive: new THREE.Color(0x2563eb),
      emissiveIntensity: 1.2,
    }),
  );
  [-4.25, 4.25].forEach((x) => {
    const housing = new THREE.Mesh(cameraHousingGeo, cameraMat);
    housing.position.set(x, 4.16, 18.7);
    const lens = new THREE.Mesh(cameraLensGeo, cameraLensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(x, 4.13, 18.57);
    root.add(housing, lens);
  });

  const fireCabinetMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.2, roughness: 0.5 }),
  );
  const fireCabinet = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.42, 0.72, 0.16)),
    fireCabinetMat,
  );
  fireCabinet.position.set(-27.55, 1.05, 2.2);
  const fireSignTex = track(
    createSignTexture('FIRE', 'EXTINGUISHER', '#fca5a5', maxAnisotropy),
  );
  const fireSign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.72, 0.3)),
    track(new THREE.MeshBasicMaterial({ map: fireSignTex })),
  );
  fireSign.position.set(-27.28, 1.58, 2.2);
  fireSign.rotation.y = Math.PI / 2;
  root.add(fireCabinet, fireSign);

  // Overhead Linear LED Strip Luminaires with Louvered Grille Texture
  const ledStripMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: luminaireTex,
      emissiveMap: luminaireTex,
      emissive: new THREE.Color(0xdbeafe),
      emissiveIntensity: 2.2,
      roughness: 0.25,
    }),
  );
  const ledPositions: Array<[number, number, number]> = [
    [0, 4.45, 22],
    [0, 4.45, 13],
    [0, 4.45, 4],
    [-7, 4.45, -4],
    [-15, 4.45, -4],
    [-23, 4.45, -4],
  ];
  ledPositions.forEach(([lx, ly, lz], idx) => {
    const strip = new THREE.Mesh(
      track(new THREE.BoxGeometry(idx >= 3 ? 4.2 : 0.26, 0.08, idx >= 3 ? 0.26 : 4.2)),
      ledStripMat,
    );
    strip.position.set(lx, ly, lz);
    root.add(strip);
  });

  // 3. Textured Glowing Blue Chevron Navigation Route Ribbon
  const routeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.04, 46),
    new THREE.Vector3(0, 0.04, 24),
    new THREE.Vector3(0, 0.04, 4),
    new THREE.Vector3(-1.4, 0.04, -1.8),
    new THREE.Vector3(-6.0, 0.04, -4.0),
    new THREE.Vector3(-13.5, 0.04, -4.0),
    new THREE.Vector3(-16.0, 0.04, -7.2),
    new THREE.Vector3(-16.0, 0.04, -10.2),
  ]);
  const routeTube = new THREE.Mesh(
    track(new THREE.TubeGeometry(routeCurve, 72, 0.28, 8, false)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x60a5fa,
        map: routeChevronTex,
        emissiveMap: routeChevronTex,
        emissive: new THREE.Color(0x2f80ff),
        emissiveIntensity: 1.75,
        transparent: true,
        opacity: 0.82,
        roughness: 0.22,
      }),
    ),
  );
  routeTube.scale.set(1, 0.14, 1);
  routeTube.position.y = 0.024;
  root.add(routeTube);

  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0);
  arrowShape.lineTo(-0.38, 0.62);
  arrowShape.lineTo(-0.16, 0.62);
  arrowShape.lineTo(-0.16, 1.55);
  arrowShape.lineTo(0.16, 1.55);
  arrowShape.lineTo(0.16, 0.62);
  arrowShape.lineTo(0.38, 0.62);
  arrowShape.closePath();
  const arrowMat = track(
    new THREE.MeshBasicMaterial({
      color: selectedLevel.accent,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    }),
  );
  const arrowGeo = track(new THREE.ShapeGeometry(arrowShape));
  [15, 7].forEach((z) => {
    const arrow = new THREE.Mesh(arrowGeo, arrowMat);
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.set(0, 0.03, z);
    root.add(arrow);
  });

  // 4. Parking Bays along the Wing Lane (Thermoplastic textured dividers + Stencil Decal)
  const lineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bayLineTex,
      roughness: 0.65,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const layoutOffset = selectedLevel.floorNumber % 2 === 0 ? 0.22 : 0;
  const bayXCenters = [
    -9.4 - layoutOffset,
    -12.7 - layoutOffset,
    -16.0,
    -19.3 + layoutOffset,
    -22.6 + layoutOffset,
  ];
  const bayDividerGeo = track(new THREE.PlaneGeometry(0.12, 5.4));

  bayXCenters.forEach((bx) => {
    const leftDiv = new THREE.Mesh(bayDividerGeo, lineMat);
    leftDiv.rotation.x = -Math.PI / 2;
    leftDiv.position.set(bx - 1.65, 0.022, -10.3);
    const rightDiv = new THREE.Mesh(bayDividerGeo, lineMat);
    rightDiv.rotation.x = -Math.PI / 2;
    rightDiv.position.set(bx + 1.65, 0.022, -10.3);
    root.add(leftDiv, rightDiv);
  });

  const sceneBayPositions: Array<{
    x: number;
    z: number;
    rotation: number;
  }> = [
    { x: -9.4 - layoutOffset, z: -10.3, rotation: Math.PI },
    { x: -12.7 - layoutOffset, z: -10.3, rotation: Math.PI },
    { x: -19.3 + layoutOffset, z: -10.3, rotation: Math.PI },
    { x: -22.6 + layoutOffset, z: -10.3, rotation: Math.PI },
    { x: 6.8, z: 15.0, rotation: Math.PI / 2 },
    { x: 6.8, z: 9.0, rotation: Math.PI / 2 },
  ];
  const targetSlotId = targetSlot?.id;
  const occupiedBaySlots = floorSlots.filter(
    (slot) => slot.status === 'occupied' && slot.id !== targetSlotId,
  );
  const availableBaySlots = floorSlots.filter(
    (slot) => slot.status === 'available' && slot.id !== targetSlotId,
  );
  const visibleBaySlots: Array<ParkingSlot | undefined> = [
    occupiedBaySlots[0],
    availableBaySlots[0],
    occupiedBaySlots[1],
    availableBaySlots[1],
    occupiedBaySlots[2],
    availableBaySlots[2],
  ];

  sceneBayPositions.forEach((position, index) => {
    const slot = visibleBaySlots[index];
    if (!slot) return;

    const markingTexture = track(
      createBayFloorStencilTexture(
        slot.slotCode,
        maxAnisotropy,
        isElectric && Boolean(slot.evPower),
      ),
    );
    const markingMat = track(
      new THREE.MeshBasicMaterial({
        map: markingTexture,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    );
    const marking = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.35, 2.1)),
      markingMat,
    );
    marking.rotation.x = -Math.PI / 2;
    marking.position.set(position.x, 0.026, position.z);
    root.add(marking);

    if (isElectric && slot.evPower) {
      const charger = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.28, 1.0, 0.24)),
        pedestalMat,
      );
      charger.position.set(position.x + 1.28, 0.5, position.z - 1.7);
      const chargerScreenTexture = track(
        createSignTexture(
          slot.evPower,
          slot.status === 'occupied' ? 'CHARGING' : 'AVAILABLE',
          '#60A5FA',
          maxAnisotropy,
        ),
      );
      const chargerScreen = new THREE.Mesh(
        track(new THREE.PlaneGeometry(0.25, 0.18)),
        track(new THREE.MeshBasicMaterial({ map: chargerScreenTexture })),
      );
      chargerScreen.position.set(position.x + 1.28, 0.82, position.z - 1.565);
      root.add(charger, chargerScreen);
    }
  });

  // Assigned Target Bay Floor Stencil (x = -16.0, z = -10.3)
  const targetColor = targetIsEv ? 0xa3e635 : 0x60a5fa;
  const targetMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bayStencilTex,
      emissiveMap: bayStencilTex,
      emissive: new THREE.Color(targetColor),
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.9,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const targetBayHalo = new THREE.Mesh(
    track(new THREE.PlaneGeometry(3.0, 5.2)),
    targetMat,
  );
  targetBayHalo.rotation.x = -Math.PI / 2;
  targetBayHalo.position.set(-16.0, 0.025, -10.3);
  root.add(targetBayHalo);

  // Wheel Stopper Block & Illuminated Bay Rails around assigned bay
  const railGeoLong = track(new THREE.BoxGeometry(0.1, 0.04, 5.3));
  const railGeoShort = track(new THREE.BoxGeometry(3.1, 0.04, 0.1));
  const railMat = track(
    new THREE.MeshStandardMaterial({
      color: targetColor,
      emissive: new THREE.Color(targetColor),
      emissiveIntensity: 2.0,
      roughness: 0.3,
    }),
  );
  const rLeft = new THREE.Mesh(railGeoLong, railMat);
  rLeft.position.set(-17.55, 0.04, -10.3);
  const rRight = new THREE.Mesh(railGeoLong, railMat);
  rRight.position.set(-14.45, 0.04, -10.3);
  const rBack = new THREE.Mesh(railGeoShort, railMat);
  rBack.position.set(-16.0, 0.04, -12.95);

  const wheelStopper = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.11, 0.18)), hazardMat);
  wheelStopper.position.set(-16.0, 0.055, -12.55);
  root.add(rLeft, rRight, rBack, wheelStopper);

  // Target bay signage follows the selected vehicle type.
  const baySignTex = track(
    createSignTexture(
      `SLOT ${slotCode}`,
      targetIsEv
        ? `EV READY · ${targetSlot?.evPower ?? 'CHARGER'}`
        : isElectric
          ? 'EV-READY · STANDARD BAY'
          : 'STANDARD PARKING',
      targetIsEv ? '#A3E635' : '#60A5FA',
      maxAnisotropy,
    ),
  );
  const baySign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.6, 0.65)),
    track(new THREE.MeshBasicMaterial({ map: baySignTex })),
  );
  baySign.position.set(-16.0, 3.3, -12.8);

  root.add(baySign);
  if (isElectric && targetIsEv) {
    const evChargerBody = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.38, 1.45, 0.28)),
      pedestalMat,
    );
    evChargerBody.position.set(-16.0, 0.725, -13.25);
    const evScreen = new THREE.Mesh(
      track(new THREE.PlaneGeometry(0.28, 0.22)),
      track(
        new THREE.MeshBasicMaterial({
          map: track(
            createSignTexture(
              targetSlot?.evPower ?? 'EV',
              targetSlot?.status === 'occupied' ? 'CHARGING' : 'AVAILABLE',
              '#60A5FA',
              maxAnisotropy,
            ),
          ),
        }),
      ),
    );
    evScreen.position.set(-16.0, 1.15, -13.1);
    root.add(evChargerBody, evScreen);
  }

  // 5. Neighboring Parked Vehicles (textured metallic paint, glass, tires, alloy hubs)
  const neighborColors = [
    0x334155,
    0x1e293b,
    0x475569,
    0x1e3a5f,
    0x27303f,
    0x3b4252,
  ];
  const neighborCategories: VehicleCategory[] = [
    'hatchback',
    'sedan',
    'suv',
    'offroad',
    'luxury',
    'sports',
    'sedan',
  ];
  sceneBayPositions.forEach((position, index) => {
    const slot = visibleBaySlots[index];
    if (slot?.status !== 'occupied') return;

    const categoryIndex =
      (index + Math.abs(selectedLevel.floorNumber)) % neighborCategories.length;
    const neighborIsElectric = Boolean(slot.evPower);
    const car = buildNeighborSedan(
      neighborColors[index],
      isSoftwareGl,
      maxAnisotropy,
      neighborIsElectric ? 'electric' : neighborCategories[categoryIndex],
      neighborIsElectric,
    );
    const category = neighborIsElectric
      ? 'electric'
      : neighborCategories[categoryIndex];
    const carMount = new THREE.Group();
    carMount.position.set(position.x, 0, position.z);
    carMount.rotation.y = position.rotation;
    carMount.add(car.group);
    root.add(carMount);
    parkedVehicles.push({
      root: carMount,
      fallback: car.group,
      category,
    });
    disposables.push({ dispose: car.dispose });
  });

  // 6. Scene 5 Reverse Trajectory Guidelines (attached inside target bay entrance)
  const reverseGuideGroup = new THREE.Group();
  const guideMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );
  const gLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.02, 4.6)), guideMat);
  gLeft.position.set(-17.1, 0.05, -8.2);
  const gRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.02, 4.6)), guideMat);
  gRight.position.set(-14.9, 0.05, -8.2);
  const gStop = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.3, 0.02, 0.1)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xa3e635,
        transparent: true,
        opacity: 0.9,
      }),
    ),
  );
  gStop.position.set(-16.0, 0.05, -12.2);
  reverseGuideGroup.add(gLeft, gRight, gStop);
  reverseGuideGroup.visible = false;
  root.add(reverseGuideGroup);

  // 7. Ultrasonic Radar Arcs Group (follows car in Scene 5)
  const radarArcsGroup = new THREE.Group();
  const arcMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xa3e635,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  [1.0, 1.6, 2.2].forEach((radius) => {
    const ring = new THREE.Mesh(
      track(new THREE.RingGeometry(radius, radius + 0.07, 24, 1, -Math.PI * 0.28, Math.PI * 0.56)),
      arcMat,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.rotation.z = -Math.PI / 2;
    ring.position.set(0, 0.06, 1.7);
    radarArcsGroup.add(ring);
  });
  radarArcsGroup.visible = false;
  root.add(radarArcsGroup);

  return {
    root,
    gateArm,
    targetBayHalo,
    reverseGuideGroup,
    radarArcsGroup,
    parkedVehicles,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
