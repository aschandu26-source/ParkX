import { FormEvent, useState } from 'react';
import { Car, Lock, Mail, Phone, User, X } from 'lucide-react';
import { CustomerProfile } from '../data/parkingData';
import { signInWithGooglePopup } from '../lib/firebase';
import { apiRequest } from '../utils/api';

interface AuthModalProps {
  initialMode: 'login' | 'register';
  onClose: () => void;
  onSuccess: (token: string, user: CustomerProfile) => void;
  onGoogleSuccess?: () => void;
}

export function AuthModal({
  initialMode,
  onClose,
  onSuccess,
  onGoogleSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleModel, setVehicleModel] = useState('Electric Sedan');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [evCapable, setEvCapable] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleBusy(true);
    try {
      await signInWithGooglePopup();
      onGoogleSuccess?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled.',
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: CustomerProfile }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: { email, password },
          },
        );
        onSuccess(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: CustomerProfile }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: {
              name,
              email,
              password,
              phone,
              vehicleModel,
              vehiclePlate: vehiclePlate || 'EV-101X',
              evCapable,
            },
          },
        );
        onSuccess(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PARKX Customer Account"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/12 bg-[#0D1119] p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#60A5FA]">
              PARKX ACCOUNT
            </p>
            <h2 className="mt-1 text-lg font-semibold text-white">
              {mode === 'login' ? 'Driver Sign In' : 'Create Driver Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80FF]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Google Sign-In via Firebase Auth */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleBusy || submitting}
          className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white px-4 py-2.5 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-white/90 disabled:opacity-50"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.23 1.18-3.25 0-6-2.19-6.98-5.14H1.02v3.14C3.05 21.2 7.21 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.02 14.03c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.17H1.02C.37 7.47 0 8.92 0 11.67s.37 4.2 1.02 5.5l4-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.8 1.02 6.83l4 3.14C6 6.94 8.75 4.75 12 4.75Z"
            />
          </svg>
          {googleBusy
            ? 'Connecting Google Account...'
            : 'Continue with Google (Cloud Sync)'}
        </button>

        <div className="my-4 flex items-center gap-3 text-[11px] text-white/40">
          <span className="h-px flex-1 bg-white/10" />
          <span>or PARKX local account</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
              mode === 'login'
                ? 'bg-[#2F80FF] text-white'
                : 'text-white/65 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
              mode === 'register'
                ? 'bg-[#2F80FF] text-white'
                : 'text-white/65 hover:text-white'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'register' && (
            <label className="block text-xs">
              <span className="mb-1 block text-white/65">Full Name</span>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-white/40" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/30 focus:border-[#2F80FF] focus:outline-none"
                />
              </div>
            </label>
          )}

          <label className="block text-xs">
            <span className="mb-1 block text-white/65">Email Address</span>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-white/40" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="driver@parkx.io"
                className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/30 focus:border-[#2F80FF] focus:outline-none"
              />
            </div>
          </label>

          <label className="block text-xs">
            <span className="mb-1 block text-white/65">Password</span>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-white/40" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/30 focus:border-[#2F80FF] focus:outline-none"
              />
            </div>
          </label>

          {mode === 'register' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs">
                  <span className="mb-1 block text-white/65">Phone</span>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-white/40" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555-0192"
                      className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/30 focus:border-[#2F80FF] focus:outline-none"
                    />
                  </div>
                </label>

                <label className="block text-xs">
                  <span className="mb-1 block text-white/65">License Plate</span>
                  <input
                    type="text"
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    placeholder="EV-842K"
                    className="font-mono-tabular w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs text-white placeholder:text-white/30 focus:border-[#2F80FF] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block text-xs">
                <span className="mb-1 block text-white/65">Vehicle Model</span>
                <div className="relative">
                  <Car className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-white/40" />
                  <input
                    type="text"
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    placeholder="Electric Sedan"
                    className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/30 focus:border-[#2F80FF] focus:outline-none"
                  />
                </div>
              </label>

              <label className="flex items-center gap-2 text-xs text-white/75">
                <input
                  type="checkbox"
                  checked={evCapable}
                  onChange={(e) => setEvCapable(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-white/10 accent-[#2F80FF]"
                />
                EV Charging Capable
              </label>
            </>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || googleBusy}
            className="mt-2 w-full rounded-xl bg-[#2F80FF] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {submitting
              ? 'Authenticating...'
              : mode === 'login'
                ? 'Sign In to PARKX'
                : 'Register & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
