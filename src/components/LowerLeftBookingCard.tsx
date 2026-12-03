import { QrCode } from 'lucide-react';
import { ReservationRecord } from '../data/parkingData';

interface LowerLeftBookingCardProps {
  reservation: ReservationRecord;
  onOpenQrPass: () => void;
}

export function LowerLeftBookingCard({
  reservation,
  onOpenQrPass,
}: LowerLeftBookingCardProps) {
  return (
    <section
      aria-label="Active Parking Reservation"
      className="pointer-events-auto w-[272px] rounded-2xl border border-white/10 bg-[#0B0E14]/90 p-4 shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium tracking-wider text-white/50">
            BOOKING ID
          </p>
          <p className="font-mono-tabular text-sm font-semibold text-white">
            {reservation.id}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenQrPass}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors duration-150 hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] whitespace-nowrap shrink-0"
        >
          <QrCode className="h-3.5 w-3.5 text-[#A3E635]" />
          QR Pass
        </button>
      </div>

      <div className="my-3 h-px w-full bg-white/10" />

      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-white/55">Facility</span>
          <span className="truncate font-medium text-white">
            {reservation.facilityName}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-white/55">Time</span>
          <span className="font-mono-tabular text-white/90">
            {reservation.startTime} – {reservation.endTime}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-white/55">Assigned Slot</span>
          <span className="font-mono-tabular font-semibold text-[#A3E635]">
            {reservation.slotCode}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-white/55">Status</span>
          <span
            className={`font-medium ${
              reservation.status === 'Parked'
                ? 'text-[#A3E635]'
                : reservation.status === 'Cancelled'
                  ? 'text-rose-400'
                  : 'text-[#60A5FA]'
            }`}
          >
            {reservation.status}
          </span>
        </div>
      </div>
    </section>
  );
}
