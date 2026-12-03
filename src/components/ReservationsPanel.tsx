import { FormEvent, useEffect, useState } from 'react';
import {
  CalendarCheck,
  Car,
  Navigation,
  QrCode,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { CustomerProfile, ReservationRecord } from '../data/parkingData';
import { apiRequest } from '../utils/api';

interface ReservationsPanelProps {
  reservations: ReservationRecord[];
  activeReservationId: string;
  currentUser: CustomerProfile | null;
  customerToken: string | null;
  onSelectActiveReservation: (reservation: ReservationRecord) => void;
  onOpenQrPass: (reservation: ReservationRecord) => void;
  onCancelReservation: (id: string) => Promise<void>;
  onOpenAuthModal: (mode: 'login' | 'register') => void;
  onProfileUpdated: (user: CustomerProfile) => void;
  onNewReservation: () => void;
}

export function ReservationsPanel({
  reservations,
  activeReservationId,
  currentUser,
  customerToken,
  onSelectActiveReservation,
  onOpenQrPass,
  onCancelReservation,
  onOpenAuthModal,
  onProfileUpdated,
  onNewReservation,
}: ReservationsPanelProps) {
  const [name, setName] = useState(currentUser?.name ?? '');
  const [phone, setPhone] = useState(currentUser?.phone ?? '');
  const [vehicleModel, setVehicleModel] = useState(
    currentUser?.vehicleModel ?? '',
  );
  const [vehiclePlate, setVehiclePlate] = useState(
    currentUser?.vehiclePlate ?? '',
  );
  const [evCapable, setEvCapable] = useState(currentUser?.evCapable ?? true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser) {
      setName(currentUser.name);
      setPhone(currentUser.phone);
      setVehicleModel(currentUser.vehicleModel);
      setVehiclePlate(currentUser.vehiclePlate);
      setEvCapable(currentUser.evCapable);
    }
  }, [currentUser]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setSavingProfile(true);
    setProfileMessage(null);
    try {
      const res = await apiRequest<{ user: CustomerProfile }>('/api/profile', {
        method: 'PUT',
        token: customerToken,
        body: { name, phone, vehicleModel, vehiclePlate, evCapable },
      });
      onProfileUpdated(res.user);
      setProfileMessage('Driver and vehicle details updated.');
    } catch (err) {
      setProfileMessage(
        err instanceof Error ? err.message : 'Unable to save profile.',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConfirmCancel = async (id: string) => {
    setCancellingId(id);
    try {
      await onCancelReservation(id);
      setConfirmCancelId(null);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="flex h-full w-full flex-col gap-4 overflow-y-auto bg-[#07080B] p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#60A5FA]">
            BOOKING HISTORY & DRIVER PROFILE
          </p>
          <h1 className="mt-0.5 text-lg font-semibold text-white">
            Reservations
          </h1>
        </div>

        <button
          type="button"
          onClick={onNewReservation}
          className="rounded-xl bg-[#2F80FF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6]"
        >
          New Reservation
        </button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        {/* Reservations List */}
        <div className="space-y-3 overflow-y-auto rounded-2xl border border-white/10 bg-[#0D1119] p-5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold text-white/80">
              <CalendarCheck className="h-4 w-4 text-[#A3E635]" />
              Active & Past Reservations ({reservations.length})
            </span>
          </div>

          {reservations.length === 0 ? (
            <p className="py-8 text-center text-xs text-white/50">
              No reservations recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {reservations.map((res) => {
                const isActive = res.id === activeReservationId;
                const isCancelled = res.status === 'Cancelled';
                return (
                  <div
                    key={res.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isActive
                        ? 'border-[#A3E635]/55 bg-[#A3E635]/[0.06]'
                        : 'border-white/10 bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular text-sm font-semibold text-white">
                            {res.id}
                          </span>
                          <span
                            className={`text-xs font-medium ${
                              res.status === 'Parked'
                                ? 'text-[#A3E635]'
                                : isCancelled
                                  ? 'text-rose-400'
                                  : 'text-[#60A5FA]'
                            }`}
                          >
                            · {res.status}
                          </span>
                          {isActive && (
                            <span className="text-[11px] font-medium text-[#A3E635]">
                              · Active Route
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-medium text-white/85">
                          {res.facilityName} · {res.levelLabel} · Slot{' '}
                          <span className="font-mono-tabular text-[#A3E635]">
                            {res.slotCode}
                          </span>
                        </p>
                        <p className="font-mono-tabular mt-1 text-[11px] text-white/55">
                          {res.reservationDate} · {res.startTime}–{res.endTime} ·{' '}
                          {res.vehiclePlate} · ${res.totalAmount.toFixed(2)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!isCancelled && (
                          <button
                            type="button"
                            onClick={() => onSelectActiveReservation(res)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/[0.12]"
                          >
                            <Navigation className="h-3 w-3 text-[#60A5FA]" />
                            Navigate
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenQrPass(res)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/[0.12]"
                        >
                          <QrCode className="h-3 w-3 text-[#A3E635]" />
                          QR Pass
                        </button>

                        {!isCancelled &&
                          (confirmCancelId === res.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={cancellingId === res.id}
                                onClick={() => handleConfirmCancel(res.id)}
                                className="rounded-lg bg-rose-500 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-400"
                              >
                                {cancellingId === res.id
                                  ? 'Cancelling...'
                                  : 'Confirm Cancel'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="rounded-lg border border-white/12 px-2 py-1.5 text-[11px] text-white/70 hover:text-white"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(res.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20"
                            >
                              <XCircle className="h-3 w-3" />
                              Cancel
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Driver & Vehicle Profile Card */}
        <aside className="rounded-2xl border border-white/10 bg-[#0D1119] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white/80">
            <UserCheck className="h-4 w-4 text-[#60A5FA]" />
            Driver & Vehicle Profile
          </div>

          {currentUser ? (
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
              <label className="block text-xs">
                <span className="mb-1 block text-white/55">Full Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
                />
              </label>

              <label className="block text-xs">
                <span className="mb-1 block text-white/55">Phone</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs">
                  <span className="mb-1 block text-white/55">Vehicle Model</span>
                  <input
                    type="text"
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
                  />
                </label>

                <label className="block text-xs">
                  <span className="mb-1 block text-white/55">Plate Number</span>
                  <input
                    type="text"
                    value={vehiclePlate}
                    onChange={(e) =>
                      setVehiclePlate(e.target.value.toUpperCase())
                    }
                    className="font-mono-tabular w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white focus:border-[#2F80FF] focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-white/75">
                <input
                  type="checkbox"
                  checked={evCapable}
                  onChange={(e) => setEvCapable(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#2F80FF]"
                />
                EV Charging Capable
              </label>

              {profileMessage && (
                <p className="rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-xs text-white/85">
                  {profileMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full rounded-xl bg-[#2F80FF] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save Vehicle Profile'}
              </button>
            </form>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-white/70">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Car className="h-4 w-4 text-[#A3E635]" />
                  Demo Driver Session (Alex Rivera · EV-842K)
                </div>
                <p className="mt-1.5 leading-relaxed text-white/55">
                  Sign in or register a PARKX account to persist custom vehicle plates, EV preferences, and personal reservation history.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('login')}
                  className="rounded-xl bg-[#2F80FF] py-2.5 text-xs font-semibold text-white hover:bg-[#3B82F6]"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('register')}
                  className="rounded-xl border border-white/12 bg-white/[0.06] py-2.5 text-xs font-semibold text-white hover:bg-white/[0.12]"
                >
                  Register
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
