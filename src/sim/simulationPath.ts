import { GearPosition } from '../data/parkingData';

export type CameraPreset =
  | 'drive'
  | 'rear'
  | 'front'
  | 'bay'
  | 'surround'
  | 'overview';

export const CAMERA_PRESETS: Array<{
  id: CameraPreset;
  label: string;
  homeLabel: string;
  caption: string;
}> = [
  {
    id: 'drive',
    label: 'Driver View',
    homeLabel: 'Driver',
    caption: 'Exterior approach and driver chase perspective',
  },
  {
    id: 'front',
    label: 'Front / Approach',
    homeLabel: 'Front',
    caption: 'Live 3D windshield dash perspective · Forward lane guidance',
  },
  {
    id: 'rear',
    label: 'Rear Camera',
    homeLabel: 'Rear',
    caption: 'Live 3D rear bumper perspective · Dynamic bay alignment & PDC arcs',
  },
  {
    id: 'bay',
    label: 'Bay Entry',
    homeLabel: 'Bay',
    caption: 'Live 3D overhead corner perspective · Turn-in clearance view',
  },
  {
    id: 'surround',
    label: '360° Top-Down',
    homeLabel: '360°',
    caption: 'Live 3D bird’s-eye ultrasonic surround view',
  },
  {
    id: 'overview',
    label: 'Garage Overview',
    homeLabel: 'Overview',
    caption: 'Elevated full-facility view · Floor layout, occupied bays & route',
  },
];

export interface VehicleKinematics {
  progress: number;
  sceneIndex: number;
  x: number;
  z: number;
  heading: number;
  steerAngle: number;
  wheelSpinDeltaFactor: number;
  speedKmh: number;
  distanceMeters: number;
  gear: GearPosition;
  gateAngle: number;
  brakeLights: boolean;
  reverseLights: boolean;
  clearances: {
    front: number;
    rear: number;
    left: number;
    right: number;
  };
}

export const SCENE_RANGES: Array<{ start: number; end: number }> = [
  { start: 0.0, end: 0.17 }, // Scene 1: Approaching facility
  { start: 0.17, end: 0.34 }, // Scene 2: Entering garage
  { start: 0.34, end: 0.56 }, // Scene 3: Navigating & turning left
  { start: 0.56, end: 0.74 }, // Scene 4: Approaching bay & setting up
  { start: 0.74, end: 0.94 }, // Scene 5: Reverse parking assist
  { start: 0.94, end: 1.0 }, // Scene 6: Parked
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return (
    u * u * u * p0 +
    3 * u * u * t * p1 +
    3 * u * t * t * p2 +
    t * t * t * p3
  );
}

export function getSceneStartProgress(sceneIndex: number): number {
  const clamped = Math.max(0, Math.min(SCENE_RANGES.length - 1, sceneIndex));
  return SCENE_RANGES[clamped].start + 0.005;
}

export function evaluateVehicleKinematics(progressInput: number): VehicleKinematics {
  const p = Math.max(0, Math.min(1, progressInput));

  // Scene 1: 0.00 -> 0.17 (z: 46 -> 31)
  if (p < 0.17) {
    const u = p / 0.17;
    const z = lerp(46, 31, u);
    const gateAngle = u > 0.65 ? smoothstep((u - 0.65) / 0.35) * 1.15 : 0;
    return {
      progress: p,
      sceneIndex: 0,
      x: 0,
      z,
      heading: 0,
      steerAngle: 0,
      wheelSpinDeltaFactor: 1,
      speedKmh: 10,
      distanceMeters: Math.round(lerp(200, 150, u)),
      gear: 'D',
      gateAngle,
      brakeLights: false,
      reverseLights: false,
      clearances: { front: 4.2, rear: 3.8, left: 1.6, right: 1.6 },
    };
  }

  // Scene 2: 0.17 -> 0.34 (z: 31 -> 5, passing through the gate and into the garage)
  if (p < 0.34) {
    const u = (p - 0.17) / 0.17;
    const z = lerp(31, 5, u);
    const gateAngle = u < 0.6 ? 1.15 : (1 - smoothstep((u - 0.6) / 0.4)) * 1.15;
    return {
      progress: p,
      sceneIndex: 1,
      x: 0,
      z,
      heading: 0,
      steerAngle: 0,
      wheelSpinDeltaFactor: 0.85,
      speedKmh: 13,
      distanceMeters: Math.round(lerp(140, 50, u)),
      gear: 'D',
      gateAngle,
      brakeLights: false,
      reverseLights: false,
      clearances: { front: 3.1, rear: 2.9, left: 1.1, right: 1.1 },
    };
  }

  // Scene 3: 0.34 -> 0.56 (z: 5 -> smooth left turn onto z = -4, x = -9.5)
  if (p < 0.56) {
    const u = (p - 0.34) / 0.22;
    let x = 0;
    let z = 0;
    let heading = 0;
    let steerAngle = 0;

    if (u < 0.35) {
      const k = u / 0.35;
      x = 0;
      z = lerp(5, 2.5, k);
      heading = 0;
      steerAngle = k > 0.7 ? (k - 0.7) * 0.6 : 0;
    } else if (u < 0.8) {
      const k = smoothstep((u - 0.35) / 0.45);
      x = cubicBezier(0, 0, -2.6, -6.4, k);
      z = cubicBezier(2.5, -2.5, -4, -4, k);
      heading = lerp(0, Math.PI / 2, k);
      steerAngle = Math.sin(k * Math.PI) * 0.42;
    } else {
      const k = (u - 0.8) / 0.2;
      x = lerp(-6.4, -9.8, k);
      z = -4;
      heading = Math.PI / 2;
      steerAngle = 0;
    }

    return {
      progress: p,
      sceneIndex: 2,
      x,
      z,
      heading,
      steerAngle,
      wheelSpinDeltaFactor: 0.9,
      speedKmh: 9,
      distanceMeters: Math.round(lerp(60, 14, u)),
      gear: 'D',
      gateAngle: 0,
      brakeLights: false,
      reverseLights: false,
      clearances: { front: 2.6, rear: 2.8, left: 0.9, right: 1.2 },
    };
  }

  // Scene 4: 0.56 -> 0.74 (pull past bay at x=-16.0, angling outward to x=-19.0, z=-2.0)
  if (p < 0.74) {
    const u = smoothstep((p - 0.56) / 0.18);
    const x = cubicBezier(-9.8, -13.5, -17.2, -19.0, u);
    const z = cubicBezier(-4.0, -4.0, -3.1, -2.1, u);
    const heading = lerp(Math.PI / 2, 2.08, u);
    const steerAngle = Math.sin(u * Math.PI) * -0.35;
    return {
      progress: p,
      sceneIndex: 3,
      x,
      z,
      heading,
      steerAngle,
      wheelSpinDeltaFactor: 0.55,
      speedKmh: 5,
      distanceMeters: Math.round(lerp(12, 3, u)),
      gear: 'D',
      gateAngle: 0,
      brakeLights: u > 0.8,
      reverseLights: false,
      clearances: { front: 1.9, rear: 2.4, left: 0.7, right: 0.8 },
    };
  }

  // Scene 5: 0.74 -> 0.94 (Reverse smoothly into bay at x=-16.0, z=-10.3, heading=Math.PI)
  if (p < 0.94) {
    const u = smoothstep((p - 0.74) / 0.2);
    const x = cubicBezier(-19.0, -17.3, -16.0, -16.0, u);
    const z = cubicBezier(-2.1, -4.6, -7.8, -10.3, u);
    const heading = lerp(2.08, Math.PI, u);
    const steerAngle = Math.sin(u * Math.PI) * 0.44;
    return {
      progress: p,
      sceneIndex: 4,
      x,
      z,
      heading,
      steerAngle,
      wheelSpinDeltaFactor: -0.38,
      speedKmh: 3,
      distanceMeters: Math.max(1, Math.round(lerp(3, 1, u))),
      gear: 'R',
      gateAngle: 0,
      brakeLights: u > 0.82,
      reverseLights: true,
      clearances: {
        front: Number(lerp(2.4, 1.5, u).toFixed(1)),
        rear: Number(lerp(2.1, 0.4, u).toFixed(1)),
        left: Number(lerp(0.8, 0.5, u).toFixed(1)),
        right: Number(lerp(0.8, 0.5, u).toFixed(1)),
      },
    };
  }

  // Scene 6: 0.94 -> 1.00 (Parked symmetrically in bay)
  return {
    progress: p,
    sceneIndex: 5,
    x: -16.0,
    z: -10.3,
    heading: Math.PI,
    steerAngle: 0,
    wheelSpinDeltaFactor: 0,
    speedKmh: 0,
    distanceMeters: 0,
    gear: 'P',
    gateAngle: 0,
    brakeLights: false,
    reverseLights: false,
    clearances: { front: 1.5, rear: 0.4, left: 0.5, right: 0.5 },
  };
}
