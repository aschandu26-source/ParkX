import { useEffect, useState } from 'react';
import {
  Car,
  ChevronDown,
  LogIn,
  LogOut,
  Shield,
  ShieldCheck,
  Signal,
  UserPlus,
  Wifi,
} from 'lucide-react';
import { CustomerProfile } from '../data/parkingData';

interface TopRightStatusClusterProps {
  facilityStatus: string;
  currentUser: CustomerProfile | null;
  photoUrl?: string | null;
  isGoogleAuthenticated?: boolean;
  isAdmin: boolean;
  profileOpen: boolean;
  onToggleProfile: () => void;
  onOpenAuthModal: (mode: 'login' | 'register') => void;
  onGoogleSignIn: () => void;
  onOpenAdminSettings: () => void;
  onLogout: () => void;
}

export function TopRightStatusCluster({
  facilityStatus,
  currentUser,
  photoUrl,
  isGoogleAuthenticated = false,
  isAdmin,
  profileOpen,
  onToggleProfile,
  onOpenAuthModal,
  onGoogleSignIn,
  onOpenAdminSettings,
  onLogout,
}: TopRightStatusClusterProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [photoUrl]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const formattedTime = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const formattedDate = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const displayName = currentUser?.name ?? 'Alex Rivera';
  const shortName = currentUser
    ? currentUser.name.split(' ')[0]
    : 'Alex R.';
  const vehiclePlate = currentUser?.vehiclePlate ?? 'EV-842K';
  const vehicleModel = currentUser?.vehicleModel ?? 'Electric Sedan';
  const initials = displayName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const avatarSrc =
    photoUrl || '/src/assets/images/driver_avatar_1796100819062.jpg';

  return (
    <div className="pointer-events-auto relative">
      <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0B0E14]/92 px-3.5 py-2 text-xs text-white/85 shadow-xl">
        {/* Facility Status */}
        <span className="hidden md:inline text-[11px] font-medium text-[#A3E635] whitespace-nowrap shrink-0">
          {facilityStatus}
        </span>

        <span
          className="hidden md:inline h-3.5 w-px bg-white/12"
          aria-hidden="true"
        />

        {/* Connection Status */}
        <div
          className="flex items-center gap-1.5 text-white/75 whitespace-nowrap shrink-0"
          title="Vehicle telemetry and facility link connected"
        >
          <Signal className="h-3.5 w-3.5 text-[#60A5FA]" strokeWidth={1.75} />
          <Wifi className="h-3.5 w-3.5 text-white/70" strokeWidth={1.75} />
          <span className="font-medium text-white/80">5G</span>
        </div>

        <span className="h-3.5 w-px bg-white/12" aria-hidden="true" />

        {/* Date & Current Time */}
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <span className="hidden sm:inline text-white/60">{formattedDate}</span>
          <span className="hidden sm:inline text-white/35" aria-hidden="true">
            ·
          </span>
          <span className="font-mono-tabular font-semibold text-white">
            {formattedTime}
          </span>
        </div>

        <span className="h-3.5 w-px bg-white/12" aria-hidden="true" />

        {/* Driver Profile Trigger */}
        <button
          type="button"
          onClick={onToggleProfile}
          aria-expanded={profileOpen}
          className="flex items-center gap-2 rounded-lg py-0.5 pl-0.5 pr-1 text-left transition-colors duration-150 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF] whitespace-nowrap shrink-0"
        >
          <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-[#1B202C]">
            {!avatarFailed ? (
              <img
                src={avatarSrc}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-[10px] font-semibold text-white/85">
                {initials}
              </span>
            )}
          </div>
          <span className="text-xs font-medium text-white/90">{shortName}</span>
          <ChevronDown
            className={`h-3 w-3 text-white/55 transition-transform duration-150 ${
              profileOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {/* Driver & Account Popover */}
      {profileOpen && (
        <div
          role="dialog"
          aria-label="Driver Profile"
          className="absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-white/12 bg-[#0D1017]/95 p-4 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-[#1B202C]">
              {!avatarFailed ? (
                <img
                  src={avatarSrc}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-xs font-semibold text-white">
                  {initials}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {displayName}
              </p>
              <p className="truncate text-xs text-white/55">
                {currentUser
                  ? isGoogleAuthenticated
                    ? `${currentUser.email} · Google`
                    : currentUser.email
                  : 'Demo Driver · PARKX Pass'}
              </p>
            </div>
          </div>

          <div className="my-3 h-px w-full bg-white/10" />

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between text-white/70">
              <span className="flex items-center gap-1.5">
                <Car className="h-3.5 w-3.5 text-[#60A5FA]" strokeWidth={1.75} />
                {vehicleModel}
              </span>
              <span className="font-mono-tabular font-medium text-white">
                {vehiclePlate}
              </span>
            </div>
            <div className="flex items-center justify-between text-white/70">
              <span className="flex items-center gap-1.5">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[#A3E635]"
                  strokeWidth={1.75}
                />
                Gate Access
              </span>
              <span className="text-white">Automatic LPR</span>
            </div>
          </div>

          <div className="my-3 h-px w-full bg-white/10" />

          <div className="space-y-2">
            {currentUser ? (
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
                >
                  Continue with Google
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('login')}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-[#2F80FF] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#3B82F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('register')}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Register
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={onOpenAdminSettings}
              className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
            >
              <span className="flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-[#60A5FA]" />
                {isAdmin ? 'Admin Console (Active)' : 'Admin & Settings'}
              </span>
              <span className="text-[11px] text-white/45">Open</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
