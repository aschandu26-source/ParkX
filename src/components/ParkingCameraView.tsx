import { useState } from 'react';
import { Camera, Compass, Radar, RotateCcw } from 'lucide-react';
import {
  DemoScene,
  ParkingLevelConfig,
  ParkingSlot,
  ReservationRecord,
  VehicleCategory,
  VehicleMode,
} from '../data/parkingData';
import { CAMERA_PRESETS, CameraPreset } from '../sim/simulationPath';
import { CarSimulationStage, LiveTelemetrySnapshot } from './CarSimulationStage';

interface ParkingCameraViewProps {
  scene: DemoScene;
  sceneIndex: number;
  jumpSeq: number;
  reservation: ReservationRecord;
  sensorsEnabled: boolean;
  playbackRate: number;
  vehicleMode: VehicleMode;
  vehicleCategory: VehicleCategory;
  selectedLevel: ParkingLevelConfig;
  floorSlots: ParkingSlot[];
  onSimulateReverse: () => void;
  onReturnHome: () => void;
}

function clearanceBarColor(meters: number): string {
  if (meters <= 0.6) return 'bg-amber-400';
  if (meters <= 1.2) return 'bg-[#A3E635]';
  return 'bg-[#2F80FF]';
}

export function ParkingCameraView({
  scene,
  sceneIndex,
  jumpSeq,
  reservation,
  sensorsEnabled,
  playbackRate,
  vehicleMode,
  vehicleCategory,
  selectedLevel,
  floorSlots,
  onSimulateReverse,
  onReturnHome,
}: ParkingCameraViewProps) {
  const [preset, setPreset] = useState<CameraPreset>('rear');
  const [liveSnap, setLiveSnap] = useState<LiveTelemetrySnapshot | null>(null);

  const activePreset =
    CAMERA_PRESETS.find((p) => p.id === preset) ?? CAMERA_PRESETS[0];

  const clearances = liveSnap?.clearances ?? scene.clearances;
  const speedKmh = liveSnap?.speedKmh ?? scene.speedKmh;
  const distanceMeters = liveSnap?.distanceMeters ?? scene.distanceMeters;
  const gear = liveSnap?.gear ?? scene.gear;

  return (
    <div className="flex h-full w-full flex-col gap-4 bg-[#07080B] p-5 md:p-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.16em] text-[#60A5FA]">
            <Camera className="h-3.5 w-3.5" />
            3D SIMULATED PARKING CAMERAS
          </div>
          <p className="mt-1 text-xs text-white/60">
            {activePreset.caption} · Assigned Bay{' '}
            <span className="font-mono-tabular text-[#A3E635]">
              {reservation.slotCode}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0D1119] p-1">
            {CAMERA_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] ${
                  preset === item.id
                    ? 'bg-[#2F80FF] text-white'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onSimulateReverse}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#A3E635]/40 bg-[#A3E635]/12 px-3 py-2 text-xs font-semibold text-[#D9F99D] transition-colors hover:bg-[#A3E635]/20 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Sync Scene 5 Reverse
          </button>

          <button
            type="button"
            onClick={onReturnHome}
            className="rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap shrink-0"
          >
            Back to Drive View
          </button>
        </div>
      </div>

      {/* Main Camera Grid */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
        {/* Live 3D Camera Viewport */}
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0B0E14]">
          <CarSimulationStage
            key={`${vehicleMode}-${vehicleCategory}-${selectedLevel.id}`}
            scene={scene}
            sceneIndex={sceneIndex}
            jumpSeq={jumpSeq}
            activeReservation={reservation}
            isPlaying={true}
            demoModeActive={false}
            sensorsEnabled={sensorsEnabled}
            playbackRate={playbackRate}
            vehicleMode={vehicleMode}
            vehicleCategory={vehicleCategory}
            selectedLevel={selectedLevel}
            floorSlots={floorSlots}
            cameraPreset={preset}
            showStageOverlays={false}
            onTelemetryTick={setLiveSnap}
          />

          {/* Simulated Camera Trajectory Reticle on Rear Feed */}
          {preset === 'rear' && (
            <svg
              viewBox="0 0 1280 720"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <path
                d="M 390 720 Q 445 550 500 445"
                fill="none"
                stroke="#3B82F6"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <path
                d="M 890 720 Q 835 550 780 445"
                fill="none"
                stroke="#3B82F6"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <line
                x1="490"
                y1="445"
                x2="790"
                y2="445"
                stroke="#A3E635"
                strokeWidth="3"
                strokeDasharray="10 8"
              />
            </svg>
          )}

          <div className="pointer-events-none absolute left-4 top-4 rounded-lg border border-white/12 bg-[#0B0E14]/90 px-3 py-1.5 text-[11px] font-medium text-white/85">
            Simulated 3D Vehicle Camera · {activePreset.label}
          </div>
        </div>

        {/* Right Ultrasonic & Guidance Telemetry */}
        <aside className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0D1119] p-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold tracking-wider text-white/75">
                <Radar className="h-4 w-4 text-[#A3E635]" />
                ULTRASONIC PDC
              </span>
              <span className="text-[11px] text-white/50">
                {sensorsEnabled ? 'Active' : 'Muted'}
              </span>
            </div>

            <div className="mt-5 space-y-4">
              {[
                { label: 'Front Clearance', value: clearances.front },
                { label: 'Rear Clearance', value: clearances.rear },
                { label: 'Left Side', value: clearances.left },
                { label: 'Right Side', value: clearances.right },
              ].map((item) => {
                const pct = Math.min(100, Math.max(10, (item.value / 4.5) * 100));
                return (
                  <div key={item.label}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/65">{item.label}</span>
                      <span className="font-mono-tabular font-semibold text-white">
                        {item.value.toFixed(1)} m
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${clearanceBarColor(
                          item.value,
                        )}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-white">
              <Compass className="h-3.5 w-3.5 text-[#60A5FA]" />
              Current Maneuver
            </div>
            <p className="mt-1.5 text-white/70">{scene.instruction}</p>
            <p className="mt-2 font-mono-tabular text-[11px] text-white/50">
              Gear {gear} · {speedKmh} km/h · {distanceMeters}m to bay
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
