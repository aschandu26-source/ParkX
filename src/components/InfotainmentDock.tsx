import {
  CalendarCheck,
  Camera,
  CreditCard,
  Home,
  Map,
  ParkingSquare,
  Settings,
} from 'lucide-react';
import { DockTab, GearPosition } from '../data/parkingData';

interface InfotainmentDockProps {
  activeTab: DockTab;
  gear: GearPosition;
  demoModeActive: boolean;
  onSelectTab: (tab: DockTab) => void;
}

const DOCK_ITEMS: { id: DockTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'HOME', icon: Home },
  { id: 'map', label: 'MAP', icon: Map },
  { id: 'parking', label: 'PARKING', icon: ParkingSquare },
  { id: 'reservations', label: 'RESERVATIONS', icon: CalendarCheck },
  { id: 'payments', label: 'PAYMENTS', icon: CreditCard },
  { id: 'camera', label: 'CAMERA', icon: Camera },
  { id: 'settings', label: 'SETTINGS', icon: Settings },
];

export function InfotainmentDock({
  activeTab,
  gear,
  demoModeActive,
  onSelectTab,
}: InfotainmentDockProps) {
  return (
    <footer
      aria-label="PARKX Infotainment Dock"
      className="relative z-30 flex h-[62px] w-full shrink-0 items-center justify-between gap-4 border-t border-white/10 bg-[#080A0F]/95 px-4 md:px-6"
    >
      {/* Brand + Drive Gear */}
      <div className="hidden items-center gap-3 md:flex">
        <span className="text-[14px] font-bold tracking-[0.2em] text-white whitespace-nowrap shrink-0">
          PARKX
        </span>
        <span className="h-3.5 w-px bg-white/12" aria-hidden="true" />
        <span
          className={`font-mono-tabular rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            gear === 'P'
              ? 'border-[#A3E635]/45 bg-[#A3E635]/15 text-[#A3E635]'
              : gear === 'R'
                ? 'border-amber-400/45 bg-amber-400/15 text-amber-300'
                : 'border-[#2F80FF]/45 bg-[#2F80FF]/15 text-[#60A5FA]'
          }`}
        >
          {gear}
        </span>
      </div>

      {/* 7-Item Automotive Touchscreen Navigation Dock */}
      <nav
        aria-label="Primary Infotainment Navigation"
        className="flex flex-1 items-center justify-center gap-1 overflow-x-auto py-1"
      >
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-semibold tracking-wider transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] ${
                isActive
                  ? 'bg-[#2F80FF] text-white shadow-lg shadow-[#2F80FF]/25'
                  : 'text-white/65 hover:bg-white/[0.07] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right Mode Indicator */}
      <div className="hidden items-center gap-2 lg:flex whitespace-nowrap shrink-0">
        <span className="text-[11px] font-medium text-white/50">
          {demoModeActive ? 'Guided Demo Active' : 'Standby'}
        </span>
      </div>
    </footer>
  );
}
