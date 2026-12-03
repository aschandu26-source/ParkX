import { useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Gauge,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import { CAMERA_PRESETS, CameraPreset } from '../sim/simulationPath';
import {
  DEMO_SCENES,
  DemoScene,
  ParkingLevelConfig,
  ParkingLevelStats,
  ReservationRecord,
} from '../data/parkingData';

interface LowerRightNavCardProps {
  scene: DemoScene;
  reservation: ReservationRecord;
  selectedLevelId: string;
  levelStats: Array<ParkingLevelConfig & ParkingLevelStats>;
  onSelectLevel: (levelId: string) => void;
  cameraPreset: CameraPreset;
  onCameraPresetChange: (preset: CameraPreset) => void;
  demoModeActive: boolean;
  isPlaying: boolean;
  playbackRate: number;
  isFullscreen: boolean;
  onToggleDemoMode: () => void;
  onTogglePlay: () => void;
  onCyclePlaybackRate: () => void;
  onPrevScene: () => void;
  onNextScene: () => void;
  onSelectScene: (index: number) => void;
  onRestartDemo: () => void;
  onEndNavigation: () => void;
  onToggleFullscreen: () => void;
  onCollapseHud: () => void;
}

export function LowerRightNavCard({
  scene,
  reservation,
  selectedLevelId,
  levelStats,
  onSelectLevel,
  cameraPreset,
  onCameraPresetChange,
  demoModeActive,
  isPlaying,
  playbackRate,
  isFullscreen,
  onToggleDemoMode,
  onTogglePlay,
  onCyclePlaybackRate,
  onPrevScene,
  onNextScene,
  onSelectScene,
  onRestartDemo,
  onEndNavigation,
  onToggleFullscreen,
  onCollapseHud,
}: LowerRightNavCardProps) {
  const selectedLevel = levelStats.find((level) => level.id === selectedLevelId);
  const [cameraMenuOpen, setCameraMenuOpen] = useState(false);
  const selectedCamera = CAMERA_PRESETS.find(
    (preset) => preset.id === cameraPreset,
  );

  return (
    <aside
      aria-label="Destination & Demonstration Controls"
      className="pointer-events-auto relative w-[316px] rounded-2xl border border-white/10 bg-[#0B0E14]/90 p-4 shadow-2xl"
    >
      {/* Destination Summary */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium tracking-wider text-white/50">
            DESTINATION
          </p>
          <p className="mt-0.5 text-sm font-semibold text-white">
            Slot {reservation.slotCode} · {reservation.levelLabel}
          </p>
        </div>

        <div className="relative flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCameraMenuOpen((open) => !open)}
            aria-label={`Choose 3D camera view. Current view: ${selectedCamera?.homeLabel ?? 'Driver'}`}
            aria-expanded={cameraMenuOpen}
            title={`3D camera view: ${selectedCamera?.label ?? 'Driver View'}`}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#60A5FA]/30 bg-[#2F80FF]/10 px-2 text-[10px] font-semibold text-[#93C5FD] transition-colors hover:bg-[#2F80FF]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
          >
            <Camera className="h-3.5 w-3.5" />
            3D
          </button>
          <button
            type="button"
            onClick={onEndNavigation}
            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/80 transition-colors duration-150 hover:bg-rose-500/20 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] whitespace-nowrap"
          >
            <Square className="h-3 w-3" />
            End Navigation
          </button>

          {cameraMenuOpen && (
            <div
              aria-label="Home 3D camera views"
              className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-white/15 bg-[#0B0E14]/95 p-2.5 shadow-2xl backdrop-blur-xl"
            >
              <p className="mb-2 px-1 text-[9px] font-semibold tracking-wider text-white/50">
                SELECT 3D CAMERA VIEW
              </p>
              <div className="grid grid-cols-3 gap-1">
                {CAMERA_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onCameraPresetChange(preset.id);
                      setCameraMenuOpen(false);
                    }}
                    aria-pressed={cameraPreset === preset.id}
                    aria-label={`Set home camera to ${preset.homeLabel} view`}
                    title={preset.caption}
                    className={`rounded-md px-1 py-1.5 text-[9px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] ${
                      cameraPreset === preset.id
                        ? 'bg-[#2F80FF] text-white'
                        : 'bg-white/[0.06] text-white/60 hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    {preset.homeLabel}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-4 text-xs text-white/75">
        <span>
          Distance{' '}
          <strong className="font-mono-tabular text-white">
            {scene.distanceMeters}m
          </strong>
        </span>
        <span className="text-white/30" aria-hidden="true">
          ·
        </span>
        <span>
          ETA <strong className="text-[#60A5FA]">{scene.etaText}</strong>
        </span>
      </div>

      <div className="my-3 h-px w-full bg-white/10" />

      <section aria-label="Garage level occupancy">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-semibold tracking-wider text-white/55">
            {selectedLevel?.label ?? selectedLevelId}
          </p>
          <span className="font-mono-tabular text-[10px] text-[#A3E635]">
            {selectedLevel?.occupancyPercent ?? 0}
            % occupied
          </span>
        </div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#2F80FF] to-[#A3E635] transition-all"
            style={{
              width: `${selectedLevel?.occupancyPercent ?? 0}%`,
            }}
          />
        </div>
        <div className="mt-1.5 grid grid-cols-5 gap-1 text-center">
          {[
            { label: 'TOTAL', value: selectedLevel?.total ?? 0 },
            { label: 'OPEN', value: selectedLevel?.available ?? 0 },
            { label: 'IN USE', value: selectedLevel?.occupied ?? 0 },
            { label: 'RESERVED', value: selectedLevel?.reserved ?? 0 },
            { label: 'EV', value: selectedLevel?.evCharging ?? 0 },
          ].map((item) => (
            <div key={item.label}>
              <p className="font-mono-tabular text-[11px] font-semibold text-white">
                {item.value}
              </p>
              <p className="text-[8px] tracking-wide text-white/40">{item.label}</p>
            </div>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-6 gap-1">
          {levelStats.map((level) => (
            <button
              key={level.id}
              type="button"
              onClick={() => onSelectLevel(level.id)}
              aria-pressed={selectedLevelId === level.id}
              aria-label={`${level.label}: ${level.total} spaces, ${level.available} available, ${level.occupied} occupied, ${level.reserved} reserved, ${level.evCharging} EV charging`}
              title={`${level.label} · ${level.available} available · ${level.evCharging} EV chargers`}
              className={`rounded-md py-1 text-[9px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] ${
                selectedLevelId === level.id
                  ? 'bg-[#A3E635] text-[#080C05]'
                  : 'bg-white/[0.06] text-white/60 hover:bg-white/[0.12]'
              }`}
            >
              {level.id}
            </button>
          ))}
        </div>
      </section>

      <div className="my-3 h-px w-full bg-white/10" />

      {/* Demo Mode Header & 6-Scene Progress */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleDemoMode}
          aria-pressed={demoModeActive}
          aria-label={`Continuous demo playback ${demoModeActive ? 'on' : 'off'}. Toggle demo mode`}
          title={`Continuous demo playback ${demoModeActive ? 'on' : 'off'}`}
          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold tracking-wide transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] whitespace-nowrap shrink-0 ${
            demoModeActive
              ? 'bg-[#2F80FF] text-white'
              : 'border border-white/15 bg-white/[0.05] text-white/80 hover:bg-white/[0.12]'
          }`}
        >
          {demoModeActive ? 'DEMO MODE · ON' : 'DEMO MODE · OFF'}
        </button>

        <span className="font-mono-tabular text-[11px] text-white/60">
          {scene.code} / 6 · {scene.title}
        </span>
      </div>

      {/* 6-Scene Timeline Selector */}
      <div className="mt-2.5 grid grid-cols-6 gap-1.5">
        {DEMO_SCENES.map((s, idx) => {
          const isCurrent = s.id === scene.id;
          const isCompleted = s.id < scene.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectScene(idx)}
              title={`${s.code}: ${s.title}`}
              aria-label={`Jump to ${s.code}: ${s.title}`}
              className={`h-1.5 rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] ${
                isCurrent
                  ? 'bg-[#A3E635]'
                  : isCompleted
                    ? 'bg-[#2F80FF]'
                    : 'bg-white/15 hover:bg-white/30'
              }`}
            />
          );
        })}
      </div>

      {/* Simulation Transport Controls + Cinema HUD Collapse */}
      <div className="mt-3 flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={onPrevScene}
          disabled={scene.id === 1}
          aria-label="Previous scene"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/80 transition-colors hover:bg-white/10 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.1] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] whitespace-nowrap shrink-0"
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              <span>Resume</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onCyclePlaybackRate}
          aria-label={`Simulation speed ${playbackRate} times. Change speed`}
          title="Change simulation speed"
          className="flex h-8 items-center justify-center gap-1 rounded-lg border border-[#60A5FA]/30 bg-[#2F80FF]/10 px-2 text-[11px] font-semibold text-[#93C5FD] transition-colors hover:bg-[#2F80FF]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
        >
          <Gauge className="h-3.5 w-3.5" />
          {playbackRate}×
        </button>

        <button
          type="button"
          onClick={onNextScene}
          disabled={scene.id === DEMO_SCENES.length}
          aria-label="Next scene"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/80 transition-colors hover:bg-white/10 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onRestartDemo}
          aria-label="Restart demonstration"
          title="Restart demonstration"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/80 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onCollapseHud}
          aria-label="Hide HUD overlay (H)"
          title="Hide HUD overlay (H)"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/80 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
        >
          <EyeOff className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/80 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </aside>
  );
}
