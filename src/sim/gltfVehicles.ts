import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VehicleCategory } from '../data/parkingData';

const MODEL_FILES: Record<VehicleCategory, string> = {
  electric: 'electric-fastback.glb',
  hatchback: 'sport-sedan.glb',
  sedan: 'executive-sedan.glb',
  suv: 'luxury-suv.glb',
  offroad: 'boxy-off-roader.glb',
  luxury: 'luxury-limousine.glb',
  sports: 'mid-engine-supercar.glb',
};

const loader = new GLTFLoader();
const modelCache = new Map<string, Promise<THREE.Group>>();
const WHEEL_NAMES = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];

export interface LoadedVehicleModel {
  root: THREE.Group;
  wheels: THREE.Object3D[];
}

export function loadVehicleModel(
  category: VehicleCategory,
): Promise<LoadedVehicleModel> {
  const file = MODEL_FILES[category];
  let sourcePromise = modelCache.get(file);

  if (!sourcePromise) {
    sourcePromise = loader
      .loadAsync(`/models/parkx/${file}`)
      .then(({ scene }) => {
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = true;
            object.receiveShadow = true;
          }
        });
        return scene;
      })
      .catch((error: unknown) => {
        modelCache.delete(file);
        throw error;
      });
    modelCache.set(file, sourcePromise);
  }

  return sourcePromise.then((source) => {
    const scene = source.clone(true);
    const forwardAlignment = new THREE.Group();
    forwardAlignment.rotation.y = Math.PI;
    forwardAlignment.add(scene);

    const modelRoot = new THREE.Group();
    modelRoot.add(forwardAlignment);
    modelRoot.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(modelRoot);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    if (size.z <= 0 || !Number.isFinite(size.z)) {
      throw new Error(`Invalid vehicle dimensions in ${file}`);
    }

    const scale = 4.8 / size.z;
    modelRoot.scale.setScalar(scale);
    modelRoot.position.set(
      -center.x * scale,
      -bounds.min.y * scale,
      -center.z * scale,
    );
    modelRoot.updateMatrixWorld(true);

    const wheels = WHEEL_NAMES.flatMap((name) => {
      const wheel = scene.getObjectByName(name);
      return wheel ? [wheel] : [];
    });

    return { root: modelRoot, wheels };
  });
}
