import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CheckCircle2, MapPin, ShieldCheck } from 'lucide-react';
import {
  DemoScene,
  GearPosition,
  ParkingLevelConfig,
  ParkingSlot,
  ReservationRecord,
  VehicleCategory,
  VehicleMode,
} from '../data/parkingData';
import { buildHeroVehicle } from '../sim/carBuilder';
import { buildParkingGarageEnvironment } from '../sim/garageBuilder';
import { loadVehicleModel } from '../sim/gltfVehicles';
import {
  CameraPreset,
  evaluateVehicleKinematics,
  getSceneStartProgress,
  SCENE_RANGES,
} from '../sim/simulationPath';

export interface LiveTelemetrySnapshot {
  speedKmh: number;
  distanceMeters: number;
  gear: GearPosition;
  sceneIndex: number;
  clearances: {
    front: number;
    rear: number;
    left: number;
    right: number;
  };
}

interface CarSimulationStageProps {
  scene: DemoScene;
  sceneIndex: number;
  jumpSeq: number;
  activeReservation: ReservationRecord;
  isPlaying: boolean;
  demoModeActive: boolean;
  sensorsEnabled: boolean;
  playbackRate?: number;
  vehicleMode: VehicleMode;
  vehicleCategory: VehicleCategory;
  selectedLevel: ParkingLevelConfig;
  floorSlots: ParkingSlot[];
  cameraPreset?: CameraPreset;
  showStageOverlays?: boolean;
  onSceneIndexChange?: (nextIndex: number) => void;
  onPlaybackComplete?: () => void;
  onTelemetryTick?: (snapshot: LiveTelemetrySnapshot) => void;
  onShowQrPass?: () => void;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1.0, 40);
const _forward = new THREE.Vector3();
const _side = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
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

export function CarSimulationStage({
  scene,
  sceneIndex,
  jumpSeq,
  activeReservation,
  isPlaying,
  demoModeActive,
  sensorsEnabled,
  playbackRate = 1,
  vehicleMode,
  vehicleCategory,
  selectedLevel,
  floorSlots,
  cameraPreset = 'drive',
  showStageOverlays = true,
  onSceneIndexChange,
  onPlaybackComplete,
  onTelemetryTick,
  onShowQrPass,
}: CarSimulationStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [vehicleModelLoading, setVehicleModelLoading] = useState(false);
  const [vehicleModelError, setVehicleModelError] = useState<string | null>(null);

  const stateRef = useRef({
    isPlaying,
    demoModeActive,
    sensorsEnabled,
    playbackRate,
    cameraPreset,
    sceneIndex,
    slotCode: activeReservation.slotCode,
  });

  stateRef.current = {
    isPlaying,
    demoModeActive,
    sensorsEnabled,
    playbackRate,
    cameraPreset,
    sceneIndex,
    slotCode: activeReservation.slotCode,
  };

  const callbacksRef = useRef({
    onSceneIndexChange,
    onPlaybackComplete,
    onTelemetryTick,
  });
  callbacksRef.current = { onSceneIndexChange, onPlaybackComplete, onTelemetryTick };

  const progressRef = useRef<number>(getSceneStartProgress(sceneIndex));
  const lastReportedSceneRef = useRef<number>(sceneIndex);
  const playbackCompleteRef = useRef(false);
  const userOrbitingRef = useRef<boolean>(false);

  // Sync manual scene jumps or playback changes from user controls
  useEffect(() => {
    progressRef.current = getSceneStartProgress(sceneIndex);
    lastReportedSceneRef.current = sceneIndex;
    playbackCompleteRef.current = false;
    userOrbitingRef.current = false;
  }, [jumpSeq, sceneIndex]);

  useEffect(() => {
    if (isPlaying) {
      userOrbitingRef.current = false;
    }
  }, [isPlaying, cameraPreset]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const threeScene = new THREE.Scene();
    threeScene.background = new THREE.Color(0x9bcdf0);
    threeScene.fog = new THREE.FogExp2(0x9bcdf0, 0.004);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    threeScene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 140);
    camera.position.set(0, 3.6, 52);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 4.2;
    controls.maxDistance = 26;
    controls.enablePan = false;
    controls.enabled = false;
    controls.addEventListener('start', () => {
      userOrbitingRef.current = true;
    });

    // 3-Point Warm/Cool Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xc9e7ff, 0x62584d, 0.92);
    threeScene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff0cf, 2.0);
    keyLight.position.set(-18, 28, 34);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 75;
      keyLight.shadow.camera.left = -28;
      keyLight.shadow.camera.right = 28;
      keyLight.shadow.camera.top = 28;
      keyLight.shadow.camera.bottom = -28;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    threeScene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x3b82f6, 0.85);
    rimLight.position.set(-18, 12, -24);
    threeScene.add(rimLight);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const garage = buildParkingGarageEnvironment(
      stateRef.current.slotCode || 'P1-08',
      isSoftwareGl,
      maxAnisotropy,
      selectedLevel,
      vehicleMode === 'EV',
      floorSlots,
    );
    threeScene.add(garage.root);

    const heroCar = buildHeroVehicle(
      isSoftwareGl,
      maxAnisotropy,
      activeReservation.vehiclePlate || 'EV-842K',
      vehicleCategory,
      vehicleMode === 'EV',
    );
    const vehicleRoot = new THREE.Group();
    vehicleRoot.add(heroCar.root);
    threeScene.add(vehicleRoot);

    if (!isSoftwareGl) {
      renderer.compile(threeScene, camera);
    }

    let disposed = false;
    let loadedVehicleWheels: Array<{
      wheel: THREE.Object3D;
      baseRotationX: number;
    }> = [];
    const modelFailures = new Map<string, string>();
    const recordModelFailure = (category: VehicleCategory, error: unknown) => {
      modelFailures.set(
        category,
        error instanceof Error ? error.message : String(error),
      );
    };

    setVehicleModelLoading(true);
    setVehicleModelError(null);
    const modelTasks = [
      loadVehicleModel(vehicleCategory)
        .then(({ root, wheels }) => {
          if (disposed) return;
          vehicleRoot.add(root);
          heroCar.root.visible = false;
          loadedVehicleWheels = wheels.map((wheel) => ({
            wheel,
            baseRotationX: wheel.rotation.x,
          }));
        })
        .catch((error: unknown) => {
          recordModelFailure(vehicleCategory, error);
        }),
      ...garage.parkedVehicles.map(async (placement) => {
        try {
          const { root } = await loadVehicleModel(placement.category);
          if (disposed) return;
          placement.root.add(root);
          placement.fallback.visible = false;
        } catch (error: unknown) {
          recordModelFailure(placement.category, error);
        }
      }),
    ];
    void Promise.all(modelTasks).then(() => {
      if (disposed) return;
      if (modelFailures.size > 0) {
        const failures = Array.from(modelFailures, ([category, detail]) =>
          `${category}: ${detail}`,
        ).join('; ');
        setVehicleModelError(
          `Some 3D vehicle models could not load; procedural fallbacks are shown. ${failures}`,
        );
      }
      setVehicleModelLoading(false);
    });

    let wheelSpinAngle = 0;
    let steerVisual = 0;
    let lastTime = performance.now();
    let telemetryTimer = 0;
    let frameId = 0;
    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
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
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const {
        isPlaying: playing,
        demoModeActive: autoDemo,
        sensorsEnabled: sensorsOn,
        playbackRate: rate,
        cameraPreset: camMode,
      } = stateRef.current;

      // Enable OrbitControls when paused in Drive mode so user can inspect the 3D vehicle freely
      controls.enabled = !playing && camMode === 'drive';

      // Advance continuous car simulation
      if (playing) {
        if (autoDemo) {
          progressRef.current = Math.min(1, progressRef.current + dt * 0.023 * rate);
        } else {
          const range = SCENE_RANGES[stateRef.current.sceneIndex] ?? SCENE_RANGES[0];
          const nextP = progressRef.current + dt * 0.02 * rate;
          progressRef.current = Math.min(range.end - 0.001, nextP);
        }
      }

      const kin = evaluateVehicleKinematics(progressRef.current);
      if (
        playing &&
        !autoDemo &&
        !playbackCompleteRef.current &&
        progressRef.current >=
          (SCENE_RANGES[stateRef.current.sceneIndex]?.end ?? 1) - 0.001
      ) {
        playbackCompleteRef.current = true;
        callbacksRef.current.onPlaybackComplete?.();
      }

      if (autoDemo && kin.sceneIndex !== lastReportedSceneRef.current) {
        lastReportedSceneRef.current = kin.sceneIndex;
        callbacksRef.current.onSceneIndexChange?.(kin.sceneIndex);
      }

      // Position hero vehicle
      vehicleRoot.position.set(kin.x, 0, kin.z);
      vehicleRoot.rotation.y = kin.heading;

      // Smooth front wheel steering & rotation
      steerVisual = THREE.MathUtils.damp(steerVisual, kin.steerAngle, 7, dt);
      heroCar.frontLeftKnuckle.rotation.y = steerVisual;
      heroCar.frontRightKnuckle.rotation.y = steerVisual;

      if (playing && kin.wheelSpinDeltaFactor !== 0) {
        wheelSpinAngle -= dt * 6.5 * kin.wheelSpinDeltaFactor * rate;
        heroCar.wheels.forEach((w) => {
          w.rotation.x = wheelSpinAngle;
        });
        loadedVehicleWheels.forEach(({ wheel, baseRotationX }) => {
          wheel.rotation.x = baseRotationX + wheelSpinAngle;
        });
      }

      // Lighting & Gate animations
      heroCar.brakeLightMaterial.emissiveIntensity = kin.brakeLights ? 3.5 : 1.1;
      heroCar.reverseLightMaterial.emissiveIntensity = kin.reverseLights ? 3.8 : 0.0;
      const parkedDim = kin.gear === 'P' ? 0.35 : 1.0;
      heroCar.headlightMaterial.emissiveIntensity = 3.2 * parkedDim;
      heroCar.headlightBeamLeft.visible = kin.gear !== 'P';
      heroCar.headlightBeamRight.visible = kin.gear !== 'P';

      garage.gateArm.rotation.z = THREE.MathUtils.damp(
        garage.gateArm.rotation.z,
        kin.gateAngle,
        6,
        dt,
      );

      // Show reverse trajectory guides & ultrasonic arcs in Scene 5 (or rear camera mode)
      const showReverseAssists = kin.sceneIndex === 4 || camMode === 'rear';
      garage.reverseGuideGroup.visible = showReverseAssists;
      garage.radarArcsGroup.visible =
        sensorsOn && (kin.sceneIndex === 4 || camMode === 'rear' || camMode === 'surround');
      garage.radarArcsGroup.position.set(kin.x, 0, kin.z);
      garage.radarArcsGroup.rotation.y = kin.heading;

      // Forward & side unit vectors for hero car (-Z is car forward)
      _forward.set(-Math.sin(kin.heading), 0, -Math.cos(kin.heading));
      _side.set(Math.cos(kin.heading), 0, -Math.sin(kin.heading));

      if (controls.enabled && userOrbitingRef.current) {
        controls.target.set(kin.x, 0.85, kin.z);
        controls.update();
      } else {
        // Compute smooth camera preset targets
        if (camMode === 'overview') {
          _camTargetPos.set(-14, 30, 28);
          _camTargetLook.set(-14, 10, -23);
        } else if (camMode === 'surround') {
          _camTargetPos.set(kin.x, 12.5, kin.z + 0.01);
          _camTargetLook.set(kin.x, 0.2, kin.z);
        } else if (camMode === 'rear') {
          _camTargetPos
            .copy(vehicleRoot.position)
            .addScaledVector(_forward, -1.6)
            .addScaledVector(_side, 0.15);
          _camTargetPos.y = 1.65;
          _camTargetLook
            .copy(vehicleRoot.position)
            .addScaledVector(_forward, -6.5);
          _camTargetLook.y = 0.25;
        } else if (camMode === 'front') {
          _camTargetPos
            .copy(vehicleRoot.position)
            .addScaledVector(_forward, 1.85);
          _camTargetPos.y = 1.35;
          _camTargetLook
            .copy(vehicleRoot.position)
            .addScaledVector(_forward, 12.0);
          _camTargetLook.y = 0.85;
        } else if (camMode === 'bay') {
          _camTargetPos.set(-10.5, 4.2, 0.6);
          _camTargetLook.set(-16.2, 0.7, -8.5);
        } else if (kin.sceneIndex === 0) {
          _camTargetPos
            .copy(vehicleRoot.position)
            .addScaledVector(_forward, -8.5);
          _camTargetPos.y = 4.8;
          _camTargetLook
            .copy(vehicleRoot.position)
            .addScaledVector(_forward, 8.0);
          _camTargetLook.y = 4.5;
        } else {
          if (kin.sceneIndex === 4) {
            _camTargetPos.set(-20.2, 3.6, 0.5);
            _camTargetLook.set(-16.0, 0.6, -8.5);
          } else if (kin.sceneIndex === 5) {
            _camTargetPos.set(-11.4, 2.9, -4.6);
            _camTargetLook.set(-16.0, 0.75, -10.1);
          } else {
            _camTargetPos
              .copy(vehicleRoot.position)
              .addScaledVector(_forward, -6.8);
            _camTargetPos.y = 3.25;
            _camTargetLook
              .copy(vehicleRoot.position)
              .addScaledVector(_forward, 5.5);
            _camTargetLook.y = 0.9;
          }
        }

        const dampFactor = 4.2;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          _camTargetPos.x,
          dampFactor,
          dt,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          _camTargetPos.y,
          dampFactor,
          dt,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          _camTargetPos.z,
          dampFactor,
          dt,
        );

        _camCurrentLook.x = THREE.MathUtils.damp(
          _camCurrentLook.x,
          _camTargetLook.x,
          dampFactor + 1,
          dt,
        );
        _camCurrentLook.y = THREE.MathUtils.damp(
          _camCurrentLook.y,
          _camTargetLook.y,
          dampFactor + 1,
          dt,
        );
        _camCurrentLook.z = THREE.MathUtils.damp(
          _camCurrentLook.z,
          _camTargetLook.z,
          dampFactor + 1,
          dt,
        );
        camera.lookAt(_camCurrentLook);
        controls.target.copy(_camCurrentLook);
      }

      // Throttle React telemetry callback to ~6 Hz so HUD numbers stay responsive with zero overhead
      telemetryTimer += dt;
      if (telemetryTimer >= 0.16) {
        telemetryTimer = 0;
        callbacksRef.current.onTelemetryTick?.({
          speedKmh: playing ? Math.round(kin.speedKmh * rate) : 0,
          distanceMeters: kin.distanceMeters,
          gear: kin.gear,
          sceneIndex: kin.sceneIndex,
          clearances: kin.clearances,
        });
      }

      renderer.render(threeScene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      controls.dispose();
      heroCar.dispose();
      garage.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#07080B]">
      {/* Isolated WebGL Simulation Mount */}
      <div ref={mountRef} className="h-full w-full" />
      {vehicleModelLoading && (
        <div className="pointer-events-none absolute right-4 top-4 z-20 rounded-lg border border-white/10 bg-[#0B0E14]/85 px-3 py-2 text-xs text-white/75">
          Loading 3D vehicles…
        </div>
      )}
      {vehicleModelError && (
        <div
          role="alert"
          className="absolute right-4 top-4 z-20 max-w-sm rounded-lg border border-amber-400/25 bg-[#0B0E14]/90 px-3 py-2 text-xs text-amber-100"
        >
          {vehicleModelError}
        </div>
      )}

      {/* Subtle Vignette for HUD Readability (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/45 via-transparent to-black/35" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/45" />

      {showStageOverlays && (
        <>
          {!isPlaying && cameraPreset === 'drive' && (
            <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-xl border border-white/12 bg-[#0B0E14]/90 px-3.5 py-1.5 text-[11px] font-medium text-white/80">
              Simulation Paused · Drag 3D Viewport to Inspect Vehicle
            </div>
          )}

          {/* Scene 4: Destination Approaching Callout */}
          {scene.routeStyle === 'bay-approach' && (
            <div className="pointer-events-none absolute right-[26%] top-[24%] hidden items-center gap-2 rounded-xl border border-[#A3E635]/55 bg-[#0A0D12]/90 px-3.5 py-2 shadow-xl md:flex">
              <MapPin className="h-4 w-4 text-[#A3E635]" />
              <span className="font-mono-tabular text-xs font-semibold text-white">
                SLOT {activeReservation.slotCode}
              </span>
              <span className="text-[11px] font-medium text-[#A3E635]">
                Approaching
              </span>
            </div>
          )}

          {/* Scene 5: Simulated Rear Assist Telemetry Banner & PDC Bar */}
          {scene.routeStyle === 'reverse' && (
            <>
              <div className="pointer-events-none absolute left-1/2 top-5 -translate-x-1/2 rounded-xl border border-white/15 bg-[#0B0E14]/90 px-4 py-1.5 text-[11px] font-medium text-white/85">
                3D Auto-Park Simulation · Reversing into Slot{' '}
                <span className="font-mono-tabular text-[#A3E635]">
                  {activeReservation.slotCode}
                </span>
              </div>

              {sensorsEnabled && (
                <div className="pointer-events-none absolute bottom-28 left-1/2 -translate-x-1/2 rounded-xl border border-[#A3E635]/40 bg-[#0B0E14]/92 px-5 py-2.5">
                  <div className="flex items-center gap-6 text-xs text-white/85">
                    <span>
                      Rear{' '}
                      <strong className="font-mono-tabular text-[#A3E635]">
                        {scene.clearances.rear.toFixed(1)} m
                      </strong>
                    </span>
                    <span className="h-3 w-px bg-white/15" aria-hidden="true" />
                    <span>
                      Left{' '}
                      <strong className="font-mono-tabular text-white">
                        {scene.clearances.left.toFixed(1)} m
                      </strong>
                    </span>
                    <span className="h-3 w-px bg-white/15" aria-hidden="true" />
                    <span>
                      Right{' '}
                      <strong className="font-mono-tabular text-white">
                        {scene.clearances.right.toFixed(1)} m
                      </strong>
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Scene 6: Parking Completed Confirmation Card */}
          {scene.routeStyle === 'parked' && onShowQrPass && (
            <div className="pointer-events-auto absolute left-1/2 top-1/2 z-20 w-[336px] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#A3E635]/45 bg-[#0A0D13]/92 p-6 text-center shadow-2xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#A3E635]/18 text-[#A3E635]">
                <CheckCircle2 className="h-6 w-6" strokeWidth={2} />
              </div>
              <h2 className="mt-3 text-lg font-semibold tracking-tight text-white">
                PARKING COMPLETED
              </h2>
              <p className="mt-1 text-xs font-medium tracking-wide text-[#A3E635]">
                RESERVATION CONFIRMED
              </p>

              <div className="my-4 h-px w-full bg-white/10" />

              <div className="space-y-1.5 text-xs text-white/80">
                <p className="font-semibold text-white">
                  {activeReservation.facilityName.toUpperCase()}
                </p>
                <p>
                  {activeReservation.levelLabel.toUpperCase()} · SLOT{' '}
                  <span className="font-mono-tabular text-[#A3E635]">
                    {activeReservation.slotCode}
                  </span>
                </p>
                <p className="font-mono-tabular text-white/60">
                  Booking {activeReservation.id} · {activeReservation.startTime}–
                  {activeReservation.endTime}
                </p>
              </div>

              <button
                type="button"
                onClick={onShowQrPass}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#A3E635] px-4 py-2 text-xs font-semibold text-[#080C05] transition-colors duration-150 hover:bg-[#BEF264] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ShieldCheck className="h-4 w-4" />
                View QR Entry Pass
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
