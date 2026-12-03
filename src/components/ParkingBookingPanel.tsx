import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  Zap,
} from 'lucide-react';
import {
  CustomerProfile,
  FacilitySummary,
  getParkingLevelStats,
  ParkingSlot,
  PaymentRecord,
  ReservationRecord,
  VehicleCategory,
  VehicleMode,
} from '../data/parkingData';
import { apiRequest } from '../utils/api';
import { VehicleModeControls } from './VehicleModeControls';

interface PricingQuote {
  hours: number;
  isPeak: boolean;
  peakMultiplier: number;
  baseFee: number;
  evFee: number;
  serviceFee: number;
  total: number;
}

interface ParkingBookingPanelProps {
  facilities: FacilitySummary[];
  currentUser: CustomerProfile | null;
  customerToken: string | null;
  vehicleMode: VehicleMode;
  vehicleCategory: VehicleCategory;
  onVehicleModeChange: (mode: VehicleMode) => void;
  onVehicleCategoryChange: (category: VehicleCategory) => void;
  preselectedFacilityId?: string;
  preselectedSlotId?: string;
  onReservationCreated: (
    reservation: ReservationRecord,
    payment: PaymentRecord,
  ) => void;
  onStartNavigation: () => void;
}

const PAYMENT_METHODS = [
  'PARKX Wallet · Visa •••• 4242',
  'Apple Pay · Vehicle Pass',
  'Corporate EV Fleet Billing',
];
const NORMAL_PAYMENT_METHODS = [
  'PARKX Wallet · Visa •••• 4242',
  'Apple Pay · Vehicle Pass',
  'Corporate Fleet Billing',
];

export function ParkingBookingPanel({
  facilities,
  currentUser,
  customerToken,
  vehicleMode,
  vehicleCategory,
  onVehicleModeChange,
  onVehicleCategoryChange,
  preselectedFacilityId,
  preselectedSlotId,
  onReservationCreated,
  onStartNavigation,
}: ParkingBookingPanelProps) {
  const [facilityId, setFacilityId] = useState(
    preselectedFacilityId || facilities[0]?.id || 'central-tower',
  );
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [selectedLevel, setSelectedLevel] = useState('L1');
  const [slotId, setSlotId] = useState(preselectedSlotId || '');
  const [reservationDate, setReservationDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [startTime, setStartTime] = useState('20:00');
  const [durationHours, setDurationHours] = useState(2);
  const [customerName, setCustomerName] = useState(
    currentUser?.name || 'Alex Rivera',
  );
  const [vehiclePlate, setVehiclePlate] = useState(
    currentUser?.vehiclePlate || 'EV-842K',
  );
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [quote, setQuote] = useState<PricingQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] =
    useState<ReservationRecord | null>(null);

  useEffect(() => {
    if (preselectedFacilityId) setFacilityId(preselectedFacilityId);
  }, [preselectedFacilityId]);

  useEffect(() => {
    if (currentUser) {
      setCustomerName(currentUser.name);
      setVehiclePlate(currentUser.vehiclePlate);
    }
  }, [currentUser]);

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ slots: ParkingSlot[] }>(`/api/facilities/${facilityId}/slots`)
      .then((res) => {
        if (cancelled) return;
        setSlots(res.slots);
        const compatibleSlots = res.slots.filter(
          (slot) => vehicleMode === 'EV' || !slot.evPower,
        );
        const preferred =
          compatibleSlots.find((slot) => slot.id === preselectedSlotId) ??
          compatibleSlots.find((slot) => slot.status === 'available') ??
          compatibleSlots[0];
        if (preferred) {
          setSelectedLevel(preferred.levelId);
          setSlotId(preferred.id);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load parking spaces.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [facilityId, preselectedSlotId, vehicleMode]);

  useEffect(() => {
    let cancelled = false;
    if (!slotId) {
      setQuote(null);
      setQuoteError(null);
      return () => {
        cancelled = true;
      };
    }

    setQuote(null);
    setQuoteError(null);
    apiRequest<{ quote: PricingQuote }>('/api/pricing/quote', {
      method: 'POST',
      body: { facilityId, slotId, hours: durationHours, startTime },
    })
      .then((res) => {
        if (!cancelled) setQuote(res.quote);
      })
      .catch((err) => {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(
            err instanceof Error
              ? err.message
              : 'Unable to calculate parking price.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [facilityId, slotId, durationHours, startTime]);

  const levels = useMemo(() => {
    const map = new globalThis.Map<string, string>();
    slots.forEach((s) => map.set(s.levelId, s.levelLabel));
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [slots]);

  const visibleSlots = useMemo(
    () =>
      slots.filter(
        (slot) =>
          slot.levelId === selectedLevel &&
          (vehicleMode === 'EV' || !slot.evPower),
      ),
    [slots, selectedLevel, vehicleMode],
  );

  const selectedSlot = slots.find((s) => s.id === slotId) ?? null;
  const paymentMethods =
    vehicleMode === 'EV' ? PAYMENT_METHODS : NORMAL_PAYMENT_METHODS;
  const selectedLevelStats = getParkingLevelStats(slots, selectedLevel);
  const selectedLevelAvailable = slots.filter(
    (slot) =>
      slot.levelId === selectedLevel &&
      slot.status === 'available' &&
      (vehicleMode === 'EV' || !slot.evPower),
  ).length;

  useEffect(() => {
    const currentSlot = slots.find((slot) => slot.id === slotId);
    if (
      currentSlot?.levelId === selectedLevel &&
      (vehicleMode === 'EV' || !currentSlot.evPower)
    ) {
      return;
    }

    const nextSlot = slots.find(
      (slot) =>
        slot.levelId === selectedLevel &&
        slot.status === 'available' &&
        (vehicleMode === 'EV' || !slot.evPower),
    );
    setSlotId(nextSlot?.id ?? '');
  }, [selectedLevel, slotId, slots, vehicleMode]);

  useEffect(() => {
    if (!paymentMethods.includes(paymentMethod)) {
      setPaymentMethod(paymentMethods[0]);
    }
  }, [paymentMethod, paymentMethods]);

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!slotId) {
      setError('Select an available parking bay.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        reservation: ReservationRecord;
        payment: PaymentRecord;
      }>('/api/reservations', {
        method: 'POST',
        token: customerToken,
        body: {
          facilityId,
          slotId,
          vehicleMode,
          reservationDate,
          startTime,
          durationHours,
          customerName,
          vehiclePlate,
          paymentMethod,
        },
      });
      setConfirmedBooking(res.reservation);
      onReservationCreated(res.reservation, res.payment);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to create reservation.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col gap-4 overflow-y-auto bg-[#07080B] p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#60A5FA]">
            {vehicleMode === 'EV'
              ? 'PARKX EV CHARGING & SMART RESERVATION'
              : 'PARKX STANDARD PARKING RESERVATION'}
          </p>
          <h1 className="mt-0.5 text-lg font-semibold text-white">
            {vehicleMode === 'EV'
              ? 'Reserve EV-ready parking'
              : 'Reserve standard parking'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <VehicleModeControls
            mode={vehicleMode}
            category={vehicleCategory}
            onModeChange={onVehicleModeChange}
            onCategoryChange={onVehicleCategoryChange}
            compact
          />
          {confirmedBooking && (
            <button
              type="button"
              onClick={onStartNavigation}
              className="inline-flex items-center gap-2 rounded-xl bg-[#A3E635] px-4 py-2 text-xs font-semibold text-[#080C05] transition-colors hover:bg-[#BEF264]"
            >
              <CheckCircle2 className="h-4 w-4" />
              Navigate to {confirmedBooking.slotCode}
            </button>
          )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
        {/* Left: Facility & Slot Picker */}
        <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#0D1119] p-5">
          <div>
            <p className="text-xs font-semibold text-white/75">
              1. Select Parking Facility
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {facilities.map((fac) => {
                const isSelected = fac.id === facilityId;
                return (
                  <button
                    key={fac.id}
                    type="button"
                    onClick={() => setFacilityId(fac.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[#2F80FF] bg-[#2F80FF]/15'
                        : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                    }`}
                  >
                    <p className="truncate text-xs font-semibold text-white">
                      {fac.name}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-white/50">
                      {fac.address}
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="font-mono-tabular text-[#A3E635]">
                        {fac.availableSlots} free
                      </span>
                      <span className="font-mono-tabular text-white/70">
                        ${fac.baseRate.toFixed(2)}/hr
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-white/75">
              2. Select Level & {vehicleMode === 'EV' ? 'Compatible' : 'Standard'} Available Slot
            </p>
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
              {levels.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  aria-label={`Select parking level ${lvl.id}`}
                  aria-pressed={selectedLevel === lvl.id}
                  onClick={() => setSelectedLevel(lvl.id)}
                  className={`font-mono-tabular rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    selectedLevel === lvl.id
                      ? 'bg-[#2F80FF] text-white'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>

          <div
            aria-label={`${selectedLevel} parking availability`}
            className="grid grid-cols-5 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-center"
          >
            {[
              { label: 'TOTAL', value: selectedLevelStats.total },
              { label: 'AVAILABLE', value: selectedLevelAvailable },
              { label: 'OCCUPIED', value: selectedLevelStats.occupied },
              { label: 'RESERVED', value: selectedLevelStats.reserved },
              { label: 'EV CHARGERS', value: selectedLevelStats.evCharging },
            ].map((item) => (
              <div key={item.label}>
                <p className="font-mono-tabular text-sm font-semibold text-white">
                  {item.value}
                </p>
                <p className="text-[9px] tracking-wide text-white/45">
                  {item.label}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {visibleSlots.map((slot) => {
              const isSelected = slot.id === slotId;
              const disabled = slot.status !== 'available';
              return (
                <button
                  key={slot.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSlotId(slot.id)}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-colors ${
                    isSelected
                      ? 'border-[#A3E635] bg-[#A3E635]/15'
                      : disabled
                        ? 'cursor-not-allowed border-white/6 bg-white/[0.02] opacity-45'
                        : 'border-white/10 bg-white/[0.03] hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-xs font-semibold text-white">
                      {slot.slotCode}
                    </span>
                    {slot.evPower && (
                      <Zap className="h-3.5 w-3.5 text-[#60A5FA]" />
                    )}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-white/55">
                    {slot.evPower || slot.type}
                  </p>
                  <p
                    className={`mt-1.5 text-[10px] font-medium capitalize ${
                      isSelected
                        ? 'text-[#A3E635]'
                        : slot.status === 'available'
                          ? 'text-[#60A5FA]'
                          : 'text-white/40'
                    }`}
                  >
                    {isSelected ? 'Selected' : slot.status}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Time, Pricing & Simulated Checkout */}
        <form
          onSubmit={handleConfirm}
          className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0D1119] p-5"
        >
          <div className="space-y-3.5">
            <p className="text-xs font-semibold text-white/75">
              3. Schedule & Payment Checkout
            </p>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs">
                <span className="mb-1 flex items-center gap-1 text-white/55">
                  <Calendar className="h-3 w-3" /> Date
                </span>
                <input
                  type="date"
                  required
                  value={reservationDate}
                  onChange={(e) => setReservationDate(e.target.value)}
                  className="font-mono-tabular w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
                />
              </label>

              <label className="text-xs">
                <span className="mb-1 flex items-center gap-1 text-white/55">
                  <Clock className="h-3 w-3" /> Entry Time
                </span>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="font-mono-tabular w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
                />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
              <span className="text-white/65">Duration</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDurationHours((h) => Math.max(0.5, Number((h - 0.5).toFixed(1))))
                  }
                  className="h-7 w-7 rounded-lg bg-white/10 font-semibold text-white hover:bg-white/20"
                >
                  -
                </button>
                <span className="font-mono-tabular w-12 text-center font-semibold text-white">
                  {durationHours}h
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDurationHours((h) => Math.min(12, Number((h + 0.5).toFixed(1))))
                  }
                  className="h-7 w-7 rounded-lg bg-white/10 font-semibold text-white hover:bg-white/20"
                >
                  +
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs">
                <span className="mb-1 block text-white/55">Driver Name</span>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
                />
              </label>
              <label className="text-xs">
                <span className="mb-1 block text-white/55">Vehicle Plate</span>
                <input
                  type="text"
                  required
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                  className="font-mono-tabular w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
                />
              </label>
            </div>

            <label className="block text-xs">
              <span className="mb-1 flex items-center gap-1 text-white/55">
                <CreditCard className="h-3 w-3" /> Simulated Payment Method
              </span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded-xl border border-white/12 bg-[#141925] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
              >
                {paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            {/* Dynamic Price Quote Summary */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
              <div className="flex items-center justify-between text-white/70">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#A3E635]" />
                  Bay {selectedSlot?.slotCode || '—'}
                </span>
                <span>{quote?.isPeak ? 'Peak Rate (1.15x)' : 'Standard Rate'}</span>
              </div>
              <div className="mt-2 space-y-1 text-white/60">
                <div className="flex justify-between">
                  <span>Base Parking ({durationHours}h)</span>
                  <span className="font-mono-tabular text-white">
                    ${(quote?.baseFee ?? 0).toFixed(2)}
                  </span>
                </div>
                {(quote?.evFee ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span>EV Charging Stall</span>
                    <span className="font-mono-tabular text-white">
                      ${(quote?.evFee ?? 0).toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>PARKX Gate Fee</span>
                  <span className="font-mono-tabular text-white">
                    ${(quote?.serviceFee ?? 0.75).toFixed(2)}
                  </span>
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2.5 text-sm font-semibold text-white">
                <span>Total Due</span>
                <span className="font-mono-tabular text-[#A3E635]">
                  ${(quote?.total ?? 0).toFixed(2)}
                </span>
              </div>
            </div>

            {quoteError && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
              >
                Price quote unavailable: {quoteError}
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
              >
                {error}
              </p>
            )}

            {confirmedBooking && (
              <div className="rounded-xl border border-[#A3E635]/40 bg-[#A3E635]/12 px-3 py-2 text-xs text-[#D9F99D]">
                Confirmed {confirmedBooking.id} for Slot {confirmedBooking.slotCode}. Active navigation updated.
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={
              submitting ||
              !selectedSlot ||
              selectedSlot.status !== 'available' ||
              !quote
            }
            className="mt-4 w-full rounded-xl bg-[#2F80FF] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {submitting
              ? 'Processing Reservation...'
              : 'Confirm & Pay (Simulated)'}
          </button>
        </form>
      </div>
    </div>
  );
}
