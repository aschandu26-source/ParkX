import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Lock,
  Play,
  Radar,
  ShieldCheck,
  SunMoon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CustomerProfile,
  FacilitySummary,
  ParkingSlot,
} from '../data/parkingData';
import { apiRequest } from '../utils/api';

interface AdminOverview {
  revenue: number;
  occupancyByFacility: Array<{
    facility_id: string;
    total: number;
    available: number;
    reserved: number;
    occupied: number;
    maintenance: number;
  }>;
  customers: CustomerProfile[];
  reservations: Array<{
    id: string;
    customerName: string;
    vehiclePlate: string;
    facilityName: string;
    levelLabel: string;
    slotCode: string;
    reservationDate: string;
    startTime: string;
    endTime: string;
    totalAmount: number;
    status: string;
  }>;
  payments: Array<{
    id: string;
    reservationId: string;
    customerName: string;
    amount: number;
    method: string;
    status: string;
    paidAt: string;
  }>;
}

interface SettingsAdminPanelProps {
  voiceMuted: boolean;
  sensorsEnabled: boolean;
  nightDimmed: boolean;
  facilities: FacilitySummary[];
  adminToken: string | null;
  onToggleVoice: () => void;
  onToggleSensors: () => void;
  onToggleNightDim: () => void;
  onLaunchDemoMode: () => void;
  onAdminAuthenticated: (token: string) => void;
  onAdminLogout: () => void;
  onDataChanged: () => void;
}

export function SettingsAdminPanel({
  voiceMuted,
  sensorsEnabled,
  nightDimmed,
  facilities,
  adminToken,
  onToggleVoice,
  onToggleSensors,
  onToggleNightDim,
  onLaunchDemoMode,
  onAdminAuthenticated,
  onAdminLogout,
  onDataChanged,
}: SettingsAdminPanelProps) {
  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    claimed: boolean;
  } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [adminTab, setAdminTab] = useState<
    'analytics' | 'slots' | 'reservations' | 'customers'
  >('analytics');
  const [selectedFacilityId, setSelectedFacilityId] = useState(
    facilities[0]?.id || 'central-tower',
  );
  const [facilitySlots, setFacilitySlots] = useState<ParkingSlot[]>([]);
  const [rateDrafts, setRateDrafts] = useState<
    Record<string, { baseRate: string; evSurcharge: string; status: string }>
  >({});

  useEffect(() => {
    apiRequest<{ configured: boolean; claimed: boolean }>(
      '/api/auth/admin-status',
    )
      .then(setAdminStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const drafts: Record<
      string,
      { baseRate: string; evSurcharge: string; status: string }
    > = {};
    facilities.forEach((f) => {
      drafts[f.id] = {
        baseRate: String(f.baseRate),
        evSurcharge: String(f.evSurcharge),
        status: f.status,
      };
    });
    setRateDrafts(drafts);
  }, [facilities]);

  const loadAdminOverview = useCallback(async () => {
    if (!adminToken) return;
    try {
      const data = await apiRequest<AdminOverview>('/api/admin/overview', {
        token: adminToken,
      });
      setOverview(data);
    } catch {
      // Token expired or invalid
    }
  }, [adminToken]);

  const loadSlots = useCallback(async () => {
    try {
      const res = await apiRequest<{ slots: ParkingSlot[] }>(
        `/api/facilities/${selectedFacilityId}/slots`,
      );
      setFacilitySlots(res.slots);
    } catch {
      // Ignore transient error
    }
  }, [selectedFacilityId]);

  useEffect(() => {
    loadAdminOverview();
  }, [loadAdminOverview]);

  useEffect(() => {
    if (adminToken) {
      loadSlots();
    }
  }, [adminToken, loadSlots]);

  const needsFirstRunClaim =
    adminStatus !== null && !adminStatus.configured && !adminStatus.claimed;

  const handleAdminAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint = needsFirstRunClaim
        ? '/api/auth/claim-admin'
        : '/api/auth/admin-login';
      const res = await apiRequest<{ token: string }>(endpoint, {
        method: 'POST',
        body: { passcode },
      });
      setPasscode('');
      onAdminAuthenticated(res.token);
      if (needsFirstRunClaim) {
        setAdminStatus({ configured: false, claimed: true });
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Admin authentication failed.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveFacility = async (facId: string) => {
    if (!adminToken) return;
    const draft = rateDrafts[facId];
    if (!draft) return;
    await apiRequest(`/api/admin/facilities/${facId}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        baseRate: Number(draft.baseRate),
        evSurcharge: Number(draft.evSurcharge),
        status: draft.status,
      },
    });
    onDataChanged();
    loadAdminOverview();
  };

  const handleUpdateSlotStatus = async (
    slotId: string,
    status: ParkingSlot['status'],
  ) => {
    if (!adminToken) return;
    await apiRequest(`/api/admin/slots/${slotId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status },
    });
    loadSlots();
    onDataChanged();
    loadAdminOverview();
  };

  return (
    <div className="flex h-full w-full flex-col gap-4 overflow-y-auto bg-[#07080B] p-5 md:p-6">
      {/* Infotainment Quick Settings */}
      <div className="rounded-2xl border border-white/10 bg-[#0D1119] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#60A5FA]">
              VEHICLE INFOTAINMENT PREFERENCES
            </p>
            <h1 className="mt-0.5 text-lg font-semibold text-white">
              Display, Sensors & Administrator Console
            </h1>
          </div>

          <button
            type="button"
            onClick={onLaunchDemoMode}
            className="inline-flex items-center gap-2 rounded-xl bg-[#A3E635] px-4 py-2 text-xs font-semibold text-[#080C05] transition-colors hover:bg-[#BEF264]"
          >
            <Play className="h-3.5 w-3.5" />
            Launch Guided 6-Scene Demo
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={onToggleVoice}
            className={`flex items-center justify-between rounded-xl border p-3.5 text-xs transition-colors ${
              !voiceMuted
                ? 'border-[#2F80FF]/45 bg-[#2F80FF]/12 text-white'
                : 'border-white/10 bg-white/[0.03] text-white/65'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {voiceMuted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#60A5FA]" />
              )}
              Guidance Chimes
            </span>
            <span className="font-mono-tabular">
              {voiceMuted ? 'Muted' : 'On'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleSensors}
            className={`flex items-center justify-between rounded-xl border p-3.5 text-xs transition-colors ${
              sensorsEnabled
                ? 'border-[#A3E635]/45 bg-[#A3E635]/12 text-white'
                : 'border-white/10 bg-white/[0.03] text-white/65'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              <Radar className="h-4 w-4 text-[#A3E635]" />
              Ultrasonic Park Sensors
            </span>
            <span className="font-mono-tabular">
              {sensorsEnabled ? 'Active' : 'Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleNightDim}
            className={`flex items-center justify-between rounded-xl border p-3.5 text-xs transition-colors ${
              nightDimmed
                ? 'border-[#2F80FF]/45 bg-[#2F80FF]/12 text-white'
                : 'border-white/10 bg-white/[0.03] text-white/65'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              <SunMoon className="h-4 w-4 text-[#60A5FA]" />
              Cabin Night Dimming
            </span>
            <span className="font-mono-tabular">
              {nightDimmed ? 'Dimmed' : 'Normal'}
            </span>
          </button>
        </div>
      </div>

      {/* Administrator Management Console */}
      <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-white/10 bg-[#0D1119] p-5">
        {!adminToken ? (
          <div className="mx-auto my-auto w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#60A5FA]">
              <Lock className="h-4 w-4" />
              ADMINISTRATOR ACCESS
            </div>
            <h2 className="mt-2 text-base font-semibold text-white">
              {needsFirstRunClaim
                ? 'First-Run Admin Setup'
                : 'Sign In to Facility Console'}
            </h2>
            <p className="mt-1 text-xs text-white/60">
              {needsFirstRunClaim
                ? 'Set a one-time operator passcode (minimum 6 characters) to unlock slot controls, rate configuration, and fleet analytics.'
                : 'Enter your PARKX operator passcode to manage facility capacity, rates, and reservations.'}
            </p>

            <form onSubmit={handleAdminAuth} className="mt-4 space-y-3">
              <input
                type="password"
                required
                minLength={6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={
                  needsFirstRunClaim
                    ? 'Create operator passcode (min 6 chars)'
                    : 'Enter operator passcode'
                }
                className="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2.5 text-xs text-white placeholder:text-white/35 focus:border-[#2F80FF] focus:outline-none"
              />

              {authError && (
                <p className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-xl bg-[#2F80FF] py-2.5 text-xs font-semibold text-white hover:bg-[#3B82F6] disabled:opacity-50"
              >
                {authBusy
                  ? 'Verifying...'
                  : needsFirstRunClaim
                    ? 'Claim Admin Console'
                    : 'Unlock Admin Console'}
              </button>
            </form>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#A3E635]" />
                <span className="text-sm font-semibold text-white">
                  Facility Operations Console
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
                  {(
                    [
                      ['analytics', 'Analytics & Rates'],
                      ['slots', 'Slot Control'],
                      ['reservations', 'Bookings'],
                      ['customers', 'Customers'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setAdminTab(id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        adminTab === id
                          ? 'bg-[#2F80FF] text-white'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onAdminLogout}
                  className="rounded-xl border border-white/12 px-3 py-1.5 text-xs text-white/75 hover:bg-white/10"
                >
                  Lock Console
                </button>
              </div>
            </div>

            {adminTab === 'analytics' && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center gap-2 text-xs text-white/60">
                    <BarChart3 className="h-4 w-4 text-[#A3E635]" />
                    Settled Revenue
                  </div>
                  <p className="font-mono-tabular mt-2 text-3xl font-semibold text-white">
                    ${(overview?.revenue ?? 0).toFixed(2)}
                  </p>
                  <p className="mt-1 text-[11px] text-white/50">
                    {overview?.reservations.length ?? 0} total bookings ·{' '}
                    {overview?.customers.length ?? 0} registered drivers
                  </p>
                </div>

                {facilities.map((fac) => {
                  const draft = rateDrafts[fac.id] ?? {
                    baseRate: String(fac.baseRate),
                    evSurcharge: String(fac.evSurcharge),
                    status: fac.status,
                  };
                  return (
                    <div
                      key={fac.id}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          {fac.name}
                        </span>
                        <span className="font-mono-tabular text-[#A3E635]">
                          {fac.availableSlots}/{fac.totalSlots} free
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <label>
                          <span className="text-[11px] text-white/50">
                            Base $/hr
                          </span>
                          <input
                            type="number"
                            step="0.25"
                            value={draft.baseRate}
                            onChange={(e) =>
                              setRateDrafts((prev) => ({
                                ...prev,
                                [fac.id]: { ...draft, baseRate: e.target.value },
                              }))
                            }
                            className="font-mono-tabular mt-1 w-full rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-white"
                          />
                        </label>
                        <label>
                          <span className="text-[11px] text-white/50">
                            EV $/hr
                          </span>
                          <input
                            type="number"
                            step="0.25"
                            value={draft.evSurcharge}
                            onChange={(e) =>
                              setRateDrafts((prev) => ({
                                ...prev,
                                [fac.id]: {
                                  ...draft,
                                  evSurcharge: e.target.value,
                                },
                              }))
                            }
                            className="font-mono-tabular mt-1 w-full rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-white"
                          />
                        </label>
                      </div>

                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="text"
                          value={draft.status}
                          onChange={(e) =>
                            setRateDrafts((prev) => ({
                              ...prev,
                              [fac.id]: { ...draft, status: e.target.value },
                            }))
                          }
                          className="flex-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveFacility(fac.id)}
                          className="rounded-lg bg-[#2F80FF] px-3 py-1.5 font-semibold text-white hover:bg-[#3B82F6]"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {adminTab === 'slots' && (
              <div className="space-y-3 overflow-y-auto">
                <div className="flex flex-wrap items-center gap-2">
                  {facilities.map((fac) => (
                    <button
                      key={fac.id}
                      type="button"
                      onClick={() => setSelectedFacilityId(fac.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                        selectedFacilityId === fac.id
                          ? 'bg-[#2F80FF] text-white'
                          : 'border border-white/10 text-white/65 hover:text-white'
                      }`}
                    >
                      {fac.name}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {facilitySlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
                    >
                      <div>
                        <p className="font-mono-tabular font-semibold text-white">
                          {slot.slotCode}
                        </p>
                        <p className="text-[11px] text-white/50">
                          {slot.levelLabel} · {slot.type}
                        </p>
                      </div>
                      <select
                        value={slot.status}
                        onChange={(e) =>
                          handleUpdateSlotStatus(
                            slot.id,
                            e.target.value as ParkingSlot['status'],
                          )
                        }
                        className="rounded-lg border border-white/12 bg-[#141925] px-2 py-1 text-[11px] text-white"
                      >
                        <option value="available">available</option>
                        <option value="reserved">reserved</option>
                        <option value="occupied">occupied</option>
                        <option value="maintenance">maintenance</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {adminTab === 'reservations' && (
              <div className="overflow-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] text-white/50">
                      <th className="pb-2 pr-3">ID</th>
                      <th className="pb-2 pr-3">DRIVER</th>
                      <th className="pb-2 pr-3">PLATE</th>
                      <th className="pb-2 pr-3">FACILITY / SLOT</th>
                      <th className="pb-2 pr-3">WINDOW</th>
                      <th className="pb-2 pr-3">AMOUNT</th>
                      <th className="pb-2">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {(overview?.reservations ?? []).map((r) => (
                      <tr key={r.id}>
                        <td className="font-mono-tabular py-2.5 pr-3 font-semibold text-white">
                          {r.id}
                        </td>
                        <td className="py-2.5 pr-3">{r.customerName}</td>
                        <td className="font-mono-tabular py-2.5 pr-3">
                          {r.vehiclePlate}
                        </td>
                        <td className="py-2.5 pr-3">
                          {r.facilityName} · {r.slotCode}
                        </td>
                        <td className="font-mono-tabular py-2.5 pr-3 text-white/65">
                          {r.reservationDate} {r.startTime}–{r.endTime}
                        </td>
                        <td className="font-mono-tabular py-2.5 pr-3">
                          ${Number(r.totalAmount).toFixed(2)}
                        </td>
                        <td className="py-2.5 font-medium text-[#A3E635]">
                          {r.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {adminTab === 'customers' && (
              <div className="overflow-auto">
                {overview?.customers.length === 0 ? (
                  <p className="py-8 text-center text-xs text-white/50">
                    No registered customer accounts yet.
                  </p>
                ) : (
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[11px] text-white/50">
                        <th className="pb-2 pr-3">NAME</th>
                        <th className="pb-2 pr-3">EMAIL</th>
                        <th className="pb-2 pr-3">VEHICLE</th>
                        <th className="pb-2 pr-3">PLATE</th>
                        <th className="pb-2">EV</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {(overview?.customers ?? []).map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 pr-3 font-medium text-white">
                            {c.name}
                          </td>
                          <td className="py-2.5 pr-3 text-white/70">
                            {c.email}
                          </td>
                          <td className="py-2.5 pr-3">{c.vehicleModel}</td>
                          <td className="font-mono-tabular py-2.5 pr-3 text-[#60A5FA]">
                            {c.vehiclePlate}
                          </td>
                          <td className="py-2.5">
                            {c.evCapable ? 'EV Ready' : 'Standard'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
