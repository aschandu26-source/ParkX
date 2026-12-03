import { CornerUpRight, Navigation } from 'lucide-react';
import { DemoScene, ReservationRecord } from '../data/parkingData';

interface TopLeftTelemetryPanelProps {
  scene: DemoScene;
  activeReservation: ReservationRecord;
  onOpenMap: () => void;
}

export function TopLeftTelemetryPanel({
  scene,
  activeReservation,
  onOpenMap,
}: TopLeftTelemetryPanelProps) {
  return (
    <section
      aria-label="Vehicle Navigation Summary"
      className="pointer-events-auto w-[272px] rounded-2xl border border-white/10 bg-[#0B0E14]/90 p-5 shadow-2xl"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold tracking-[0.2em] text-white/80">
          PARKX
        </span>
        <span
          className={`font-mono-tabular rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            scene.gear === 'P'
              ? 'border-[#A3E635]/45 bg-[#A3E635]/15 text-[#A3E635]'
              : scene.gear === 'R'
                ? 'border-amber-400/45 bg-amber-400/15 text-amber-300'
                : 'border-[#2F80FF]/45 bg-[#2F80FF]/15 text-[#60A5FA]'
          }`}
        >
          {scene.gear}
        </span>
      </div>

      {/* Speed */}
      <div className="mt-3 flex items-baseline gap-2.5">
        <span className="font-mono-tabular text-[52px] font-semibold leading-none tracking-tight text-white">
          {scene.speedKmh}
        </span>
        <span className="text-xs font-semibold tracking-wider text-white/65">
          KM/H
        </span>
      </div>

      <div className="my-3.5 h-px w-full bg-white/10" />

      {/* Distance Remaining */}
      <div>
        <div className="flex items-baseline gap-2">
          <span className="font-mono-tabular text-[30px] font-semibold leading-none tracking-tight text-white">
            {scene.distanceMeters}m
          </span>
        </div>
        <p className="mt-1 text-[11px] font-medium tracking-wider text-white/55">
          DISTANCE REMAINING
        </p>
      </div>

      {/* Facility & Level */}
      <button
        type="button"
        onClick={onOpenMap}
        className="mt-3.5 block w-full rounded-xl bg-white/[0.04] px-3 py-2.5 text-left transition-colors duration-150 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
      >
        <p className="truncate text-[13px] font-semibold tracking-wide text-white">
          {activeReservation.facilityName.toUpperCase()}
        </p>
        <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-white/65">
          <span>{activeReservation.levelLabel.toUpperCase()}</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#A3E635]">{activeReservation.slotCode}</span>
        </p>
      </button>

      {/* Active Navigation Cue */}
      <div className="mt-3 flex items-center gap-2 px-0.5 text-xs text-white/85">
        {scene.id === 6 ? (
          <Navigation className="h-3.5 w-3.5 shrink-0 text-[#A3E635]" />
        ) : (
          <CornerUpRight className="h-3.5 w-3.5 shrink-0 text-[#3B82F6]" />
        )}
        <span className="truncate">{scene.instruction}</span>
      </div>
    </section>
  );
}
