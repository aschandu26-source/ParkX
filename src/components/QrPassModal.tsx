import { useMemo } from 'react';
import { CheckCircle2, QrCode, X } from 'lucide-react';
import { ReservationRecord } from '../data/parkingData';

interface QrPassModalProps {
  reservation: ReservationRecord;
  onClose: () => void;
}

const GRID_SIZE = 21;

function isFinderCell(r: number, c: number): boolean | null {
  const inTopLeft = r < 7 && c < 7;
  const inTopRight = r < 7 && c >= GRID_SIZE - 7;
  const inBottomLeft = r >= GRID_SIZE - 7 && c < 7;

  if (!inTopLeft && !inTopRight && !inBottomLeft) return null;

  const lr = r >= GRID_SIZE - 7 ? r - (GRID_SIZE - 7) : r;
  const lc = c >= GRID_SIZE - 7 ? c - (GRID_SIZE - 7) : c;

  if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
  if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
  return false;
}

function buildQrMatrix(seedText: string): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const matrix: boolean[][] = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const finder = isFinderCell(r, c);
      if (finder !== null) {
        row.push(finder);
        continue;
      }
      if ((r === 7 && (c < 8 || c >= GRID_SIZE - 8)) || (c === 7 && (r < 8 || r >= GRID_SIZE - 8))) {
        row.push(false);
        continue;
      }
      if (r === 6 || c === 6) {
        row.push((r + c) % 2 === 0);
        continue;
      }
      hash ^= (r * 31 + c * 17 + seedText.charCodeAt((r + c) % seedText.length));
      hash = Math.imul(hash, 16777619) >>> 0;
      row.push((hash & 3) !== 0);
    }
    matrix.push(row);
  }
  return matrix;
}

export function QrPassModal({ reservation, onClose }: QrPassModalProps) {
  const matrix = useMemo(
    () => buildQrMatrix(reservation.qrToken || reservation.id),
    [reservation.qrToken, reservation.id],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Digital QR Entry Pass"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-white/12 bg-[#0D1119] p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[#A3E635]" />
            <span className="text-xs font-semibold tracking-wider text-white/75">
              PARKX ENTRY PASS
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR pass"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex justify-center">
          <div className="rounded-2xl bg-white p-3.5 shadow-lg">
            <svg
              width={168}
              height={168}
              viewBox={`0 0 ${GRID_SIZE} ${GRID_SIZE}`}
              role="img"
              aria-label={`QR Code for ${reservation.id}`}
            >
              <rect width={GRID_SIZE} height={GRID_SIZE} fill="#FFFFFF" />
              {matrix.map((row, r) =>
                row.map((filled, c) =>
                  filled ? (
                    <rect
                      key={`${r}-${c}`}
                      x={c}
                      y={r}
                      width={1}
                      height={1}
                      fill="#090D16"
                    />
                  ) : null,
                ),
              )}
            </svg>
          </div>
        </div>

        <div className="mt-5 space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-white/55">Booking ID</span>
            <span className="font-mono-tabular font-semibold text-white">
              {reservation.id}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-white/55">Facility</span>
            <span className="font-medium text-white">
              {reservation.facilityName}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-white/55">Level & Slot</span>
            <span className="font-mono-tabular font-semibold text-[#A3E635]">
              {reservation.levelLabel} · {reservation.slotCode}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-white/55">Time Window</span>
            <span className="font-mono-tabular text-white">
              {reservation.reservationDate} · {reservation.startTime}–{reservation.endTime}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-white/55">Vehicle Plate</span>
            <span className="font-mono-tabular text-white">
              {reservation.vehiclePlate}
            </span>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between text-[11px] text-white/55">
          <span className="flex items-center gap-1.5 text-[#A3E635]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Gate scanner ready
          </span>
          <span className="font-mono-tabular truncate max-w-[170px]">
            {reservation.qrToken}
          </span>
        </div>
      </div>
    </div>
  );
}
