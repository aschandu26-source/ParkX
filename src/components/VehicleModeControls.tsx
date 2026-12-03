import { Fuel, Zap } from 'lucide-react';
import { VehicleCategory, VehicleMode } from '../data/parkingData';

interface VehicleModeControlsProps {
  mode: VehicleMode;
  category: VehicleCategory;
  onModeChange: (mode: VehicleMode) => void;
  onCategoryChange: (category: VehicleCategory) => void;
  compact?: boolean;
}

const NORMAL_VEHICLES: Array<{ value: VehicleCategory; label: string }> = [
  { value: 'hatchback', label: 'Hatchback' },
  { value: 'sedan', label: 'Sedan' },
  { value: 'suv', label: 'SUV' },
  { value: 'offroad', label: 'Boxy off-roader' },
  { value: 'luxury', label: 'Luxury saloon' },
  { value: 'sports', label: 'Sports coupe' },
];

export function VehicleModeControls({
  mode,
  category,
  onModeChange,
  onCategoryChange,
  compact = false,
}: VehicleModeControlsProps) {
  return (
    <section
      aria-label="Vehicle type and model"
      className={`pointer-events-auto rounded-2xl border border-white/10 bg-[#0B0E14]/92 shadow-xl backdrop-blur-xl ${
        compact ? 'p-2.5' : 'w-[286px] p-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold tracking-[0.16em] text-white/50">
          VEHICLE PROFILE
        </p>
        <span className="flex items-center gap-1 text-[10px] font-medium text-white/60">
          {mode === 'EV' ? (
            <Zap className="h-3 w-3 text-[#60A5FA]" />
          ) : (
            <Fuel className="h-3 w-3 text-amber-300" />
          )}
          {mode === 'EV' ? '83 kWh · charge-ready' : 'Petrol / diesel'}
        </span>
      </div>
      <div className="mt-2 flex gap-1 rounded-xl border border-white/10 bg-black/20 p-1">
        {(['EV', 'Normal'] as const).map((vehicleMode) => (
          <button
            key={vehicleMode}
            type="button"
            aria-pressed={mode === vehicleMode}
            onClick={() => onModeChange(vehicleMode)}
            className={`flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${
              mode === vehicleMode
                ? vehicleMode === 'EV'
                  ? 'bg-[#2F80FF] text-white'
                  : 'bg-amber-300 text-[#17120a]'
                : 'text-white/60 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            {vehicleMode === 'EV' ? 'EV' : 'NORMAL'}
          </button>
        ))}
      </div>
      <label className="mt-2 block">
        <span className="sr-only">Vehicle model category</span>
        <select
          aria-label="Vehicle model category"
          value={mode === 'EV' ? 'electric' : category}
          disabled={mode === 'EV'}
          onChange={(event) => {
            const selected = NORMAL_VEHICLES.find(
              (vehicle) => vehicle.value === event.target.value,
            );
            if (selected) onCategoryChange(selected.value);
          }}
          className="w-full rounded-lg border border-white/10 bg-[#151b26] px-2.5 py-1.5 text-[11px] text-white disabled:cursor-not-allowed disabled:opacity-70"
        >
          {mode === 'EV' ? (
            <option value="electric">Electric crossover</option>
          ) : (
            NORMAL_VEHICLES.map((vehicle) => (
              <option key={vehicle.value} value={vehicle.value}>
                {vehicle.label}
              </option>
            ))
          )}
        </select>
      </label>
    </section>
  );
}
