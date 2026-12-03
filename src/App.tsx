import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Eye } from 'lucide-react';
import {
  CustomerProfile,
  DEMO_SCENES,
  DockTab,
  FacilitySummary,
  getParkingLevelStats,
  PARKING_LEVELS,
  ParkingSlot,
  PaymentRecord,
  ReservationRecord,
  VehicleCategory,
  VehicleMode,
} from './data/parkingData';
import {
  auth,
  ensureFirestoreUserProfile,
  removeSavedPlaceFromFirestore,
  SavedPlaceRecord,
  savePlaceToFirestore,
  signInWithGooglePopup,
  signOutFirebase,
  subscribeDriverFirestore,
  syncReservationToFirestore,
  updateFirestoreUserProfile,
  updateReservationStatusInFirestore,
} from './lib/firebase';
import { apiRequest } from './utils/api';
import { playAutomotiveTone } from './utils/automotiveAudio';
import {
  CarSimulationStage,
  LiveTelemetrySnapshot,
} from './components/CarSimulationStage';
import { TopLeftTelemetryPanel } from './components/TopLeftTelemetryPanel';
import { TopRightStatusCluster } from './components/TopRightStatusCluster';
import { LowerLeftBookingCard } from './components/LowerLeftBookingCard';
import { LowerRightNavCard } from './components/LowerRightNavCard';
import { InfotainmentDock } from './components/InfotainmentDock';
import { QrPassModal } from './components/QrPassModal';
import { AuthModal } from './components/AuthModal';
import { ParkingCameraView } from './components/ParkingCameraView';
import { GarageMapView } from './components/GarageMapView';
import { ParkingBookingPanel } from './components/ParkingBookingPanel';
import { ReservationsPanel } from './components/ReservationsPanel';
import { PaymentsPanel } from './components/PaymentsPanel';
import { SettingsAdminPanel } from './components/SettingsAdminPanel';
import { VehicleModeControls } from './components/VehicleModeControls';
import { CameraPreset } from './sim/simulationPath';

const FALLBACK_RESERVATION: ReservationRecord = {
  id: 'PKX-4821',
  customerName: 'Alex Rivera',
  vehiclePlate: 'EV-842K',
  facilityId: 'central-tower',
  facilityName: 'Central Parking Tower',
  levelId: 'L1',
  levelLabel: 'Level 1',
  slotId: 'central-P1-08',
  slotCode: 'P1-08',
  reservationDate: new Date().toISOString().slice(0, 10),
  startTime: '20:00',
  endTime: '22:00',
  durationHours: 2,
  totalAmount: 12.75,
  status: 'Confirmed',
  qrToken: 'PARKX:PKX-4821:central-tower:P1-08',
  createdAt: new Date().toISOString(),
};

export default function App() {
  const [activeTab, setActiveTab] = useState<DockTab>('home');
  const [sceneIndex, setSceneIndex] = useState(0);
  const [jumpSeq, setJumpSeq] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.5);
  const [vehicleMode, setVehicleMode] = useState<VehicleMode>('EV');
  const [vehicleCategory, setVehicleCategory] =
    useState<VehicleCategory>('electric');
  const [selectedGarageLevelId, setSelectedGarageLevelId] = useState('L1');
  const [homeCameraPreset, setHomeCameraPreset] =
    useState<CameraPreset>('drive');
  const [demoModeActive, setDemoModeActive] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [liveTelemetry, setLiveTelemetry] =
    useState<LiveTelemetrySnapshot | null>(null);

  // Preferences
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [sensorsEnabled, setSensorsEnabled] = useState(true);
  const [nightDimmed, setNightDimmed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // In-memory auth tokens (never persisted in browser storage)
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<CustomerProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Firebase Auth & Firestore synced state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlaceRecord[]>([]);

  // Backend synchronized domain state
  const [facilities, setFacilities] = useState<FacilitySummary[]>([]);
  const [centralGarageSlots, setCentralGarageSlots] = useState<ParkingSlot[]>([]);
  const [domainDataError, setDomainDataError] = useState<string | null>(null);
  const [reservations, setReservations] = useState<ReservationRecord[]>([
    FALLBACK_RESERVATION,
  ]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [activeReservationId, setActiveReservationId] = useState('PKX-4821');

  // Booking & Modal helpers
  const [bookingPreselect, setBookingPreselect] = useState<{
    facilityId?: string;
    slotId?: string;
  }>({});
  const [qrModalReservation, setQrModalReservation] =
    useState<ReservationRecord | null>(null);
  const [authModalMode, setAuthModalMode] = useState<
    'login' | 'register' | null
  >(null);

  const completedSceneRef = useRef<string | null>(null);

  // Firebase Auth listener + Firestore real-time driver profile & saved places subscription
  useEffect(() => {
    let unsubFirestore: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubFirestore?.();
      unsubFirestore = null;

      if (!user) {
        setFirebaseUser(null);
        setSavedPlaces([]);
        return;
      }

      setFirebaseUser(user);
      try {
        const idToken = await user.getIdToken();
        setCustomerToken(idToken);

        const fsProfile = await ensureFirestoreUserProfile(user);
        const preferredMode: VehicleMode = fsProfile.evCapable ? 'EV' : 'Normal';
        setVehicleMode(preferredMode);
        setVehicleCategory(preferredMode === 'EV' ? 'electric' : 'sedan');
        setCurrentUser({
          id: 0,
          name: fsProfile.displayName,
          email: fsProfile.email,
          phone: fsProfile.phone ?? '',
          vehicleModel: fsProfile.vehicleModel,
          vehiclePlate: fsProfile.vehiclePlate,
          evCapable: fsProfile.evCapable,
          createdAt: new Date().toISOString(),
        });

        unsubFirestore = subscribeDriverFirestore(user.uid, {
          onProfile: (profile) => {
            if (!profile) return;
            setCurrentUser((prev) => ({
              id: prev?.id ?? 0,
              name: profile.displayName,
              email: profile.email,
              phone: profile.phone ?? '',
              vehicleModel: profile.vehicleModel,
              vehiclePlate: profile.vehiclePlate,
              evCapable: profile.evCapable,
              createdAt: prev?.createdAt ?? new Date().toISOString(),
            }));
          },
          onSavedPlaces: (places) => {
            setSavedPlaces(places);
          },
          onError: (err) => {
            console.error('Firestore subscription error:', err);
          },
        });
      } catch (err) {
        console.error('Firebase driver sync error:', err);
      }
    });

    return () => {
      unsubFirestore?.();
      unsubAuth();
    };
  }, []);

  const loadDomainData = useCallback(async () => {
    const token = adminToken || customerToken;
    try {
      const [facRes, resRes, payRes, slotsRes] = await Promise.all([
        apiRequest<{ facilities: FacilitySummary[] }>('/api/facilities'),
        apiRequest<{ reservations: ReservationRecord[] }>('/api/reservations', {
          token,
        }),
        apiRequest<{ payments: PaymentRecord[] }>('/api/payments', { token }),
        apiRequest<{ slots: ParkingSlot[] }>(
          '/api/facilities/central-tower/slots',
        ),
      ]);
      setFacilities(facRes.facilities);
      setCentralGarageSlots(slotsRes.slots);
      setDomainDataError(null);
      if (resRes.reservations.length > 0) {
        setReservations(resRes.reservations);
      }
      setPayments(payRes.payments);
    } catch (err) {
      setDomainDataError(
        err instanceof Error
          ? err.message
          : 'Unable to load current parking data.',
      );
    }
  }, [adminToken, customerToken]);

  useEffect(() => {
    loadDomainData();
  }, [loadDomainData]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => {
      setGmpQuotaExceeded(true);
    };
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () =>
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileOpen(false);
        setQrModalReservation(null);
        setAuthModalMode(null);
      }
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (!isInput && (e.key === 'h' || e.key === 'H')) {
        setHudCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentScene = useMemo(() => {
    const base = DEMO_SCENES[sceneIndex] ?? DEMO_SCENES[0];
    if (!liveTelemetry || liveTelemetry.sceneIndex !== sceneIndex) {
      return base;
    }
    return {
      ...base,
      speedKmh: liveTelemetry.speedKmh,
      distanceMeters: liveTelemetry.distanceMeters,
      gear: liveTelemetry.gear,
      clearances: liveTelemetry.clearances,
    };
  }, [sceneIndex, liveTelemetry]);

  const activeReservation = useMemo(() => {
    return (
      reservations.find((r) => r.id === activeReservationId) ??
      reservations.find((r) => r.status !== 'Cancelled') ??
      reservations[0] ??
      FALLBACK_RESERVATION
    );
  }, [reservations, activeReservationId]);

  const selectedGarageLevel = useMemo(
    () => PARKING_LEVELS.find((level) => level.id === selectedGarageLevelId) ?? PARKING_LEVELS[4],
    [selectedGarageLevelId],
  );

  const selectedGarageSlots = useMemo(
    () =>
      centralGarageSlots.filter(
        (slot) => slot.levelId === selectedGarageLevel.id,
      ),
    [centralGarageSlots, selectedGarageLevel.id],
  );

  const demoTargetSlot = useMemo(() => {
    const levelSlots = centralGarageSlots.filter(
      (slot) => slot.levelId === selectedGarageLevel.id,
    );
    const currentReservationSlot = levelSlots.find(
      (slot) => slot.id === activeReservation.slotId,
    );
    const canUseSlot = (slot: ParkingSlot) =>
      vehicleMode === 'EV' || !slot.evPower;

    if (currentReservationSlot && canUseSlot(currentReservationSlot)) {
      return currentReservationSlot;
    }

    return (
      (vehicleMode === 'EV'
        ? levelSlots.find((slot) => slot.status === 'available' && slot.evPower)
        : undefined) ??
      levelSlots.find(
        (slot) => slot.status === 'available' && canUseSlot(slot),
      ) ??
      levelSlots.find(canUseSlot)
    );
  }, [
    activeReservation.slotId,
    centralGarageSlots,
    selectedGarageLevel.id,
    vehicleMode,
  ]);

  const demoTargetReservation = useMemo(
    () => ({
      ...activeReservation,
      levelId: selectedGarageLevel.id,
      levelLabel: selectedGarageLevel.label,
      slotId: demoTargetSlot?.id ?? activeReservation.slotId,
      slotCode: demoTargetSlot?.slotCode ?? activeReservation.slotCode,
    }),
    [activeReservation, demoTargetSlot, selectedGarageLevel],
  );

  const garageLevelStats = useMemo(
    () =>
      PARKING_LEVELS.map((level) => ({
        ...level,
        ...getParkingLevelStats(centralGarageSlots, level.id),
      })),
    [centralGarageSlots],
  );

  const activeFacilityStatus = useMemo(() => {
    const fac = facilities.find((f) => f.id === activeReservation.facilityId);
    return fac?.status ?? 'Open · 24/7';
  }, [facilities, activeReservation.facilityId]);

  // Mark reservation Parked once when Scene 6 is reached without creating duplicate bookings
  useEffect(() => {
    if (
      currentScene.id === 6 &&
      activeReservation.status === 'Confirmed' &&
      completedSceneRef.current !== activeReservation.id
    ) {
      completedSceneRef.current = activeReservation.id;
      playAutomotiveTone('arrived', voiceMuted);
      apiRequest(`/api/reservations/${activeReservation.id}/complete`, {
        method: 'POST',
        token: customerToken,
      })
        .then(() => {
          setReservations((prev) =>
            prev.map((r) =>
              r.id === activeReservation.id ? { ...r, status: 'Parked' } : r,
            ),
          );
          if (firebaseUser) {
            void updateReservationStatusInFirestore(
              activeReservation.id,
              'Parked',
            ).catch(() => {});
          }
        })
        .catch(() => {});
    }
  }, [
    currentScene.id,
    activeReservation.id,
    activeReservation.status,
    customerToken,
    firebaseUser,
    voiceMuted,
  ]);

  const handleSelectScene = (idx: number) => {
    const bounded = Math.max(0, Math.min(DEMO_SCENES.length - 1, idx));
    setSceneIndex(bounded);
    setJumpSeq((s) => s + 1);
    setIsPlaying(true);
    const target = DEMO_SCENES[bounded];
    if (target?.gear === 'R') {
      playAutomotiveTone('gear', voiceMuted);
    } else if (target?.id === 6) {
      playAutomotiveTone('arrived', voiceMuted);
    } else {
      playAutomotiveTone('tap', voiceMuted);
    }
  };

  const handleVehicleModeChange = useCallback((mode: VehicleMode) => {
    setVehicleMode(mode);
    setVehicleCategory(mode === 'EV' ? 'electric' : 'sedan');
  }, []);

  const handleSelectGarageLevel = useCallback((levelId: string) => {
    setSelectedGarageLevelId(levelId);
  }, []);

  const handleAutoSceneAdvance = useCallback(
    (nextIndex: number) => {
      setSceneIndex(nextIndex);
      if (DEMO_SCENES[nextIndex]?.gear === 'R') {
        playAutomotiveTone('gear', voiceMuted);
      }
    },
    [voiceMuted],
  );

  const handleRestartDemo = () => {
    completedSceneRef.current = null;
    setSceneIndex(0);
    setJumpSeq((s) => s + 1);
    setDemoModeActive(true);
    setIsPlaying(true);
    setHudCollapsed(false);
    setActiveTab('home');
    playAutomotiveTone('tap', voiceMuted);
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleGoogleSignIn = async () => {
    setProfileOpen(false);
    try {
      await signInWithGooglePopup();
    } catch {
      // User closed popup
    }
  };

  const handleLogoutCustomer = async () => {
    if (firebaseUser) {
      await signOutFirebase().catch(() => {});
    } else if (customerToken) {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        token: customerToken,
      }).catch(() => {});
    }
    setCustomerToken(null);
    setCurrentUser(null);
    setFirebaseUser(null);
    setSavedPlaces([]);
    setProfileOpen(false);
  };

  const handleCancelReservation = async (id: string) => {
    await apiRequest(`/api/reservations/${id}/cancel`, {
      method: 'POST',
      token: adminToken || customerToken,
    });
    if (firebaseUser) {
      await updateReservationStatusInFirestore(id, 'Cancelled').catch(() => {});
    }
    await loadDomainData();
  };

  return (
    <div
      className={`relative flex h-screen w-screen flex-col overflow-hidden bg-[#07080B] text-white transition-[filter] duration-200 ${
        nightDimmed ? 'brightness-75' : 'brightness-100'
      }`}
    >
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {domainDataError && (
        <div
          role="alert"
          className="border-b border-rose-500/30 bg-rose-950/90 px-4 py-2 text-center text-xs text-rose-100"
        >
          Parking data is temporarily unavailable: {domainDataError}
        </div>
      )}

      {/* Main Widescreen Infotainment Display */}
      <main
        className="relative flex-1 overflow-hidden"
        onClick={() => {
          if (profileOpen) setProfileOpen(false);
        }}
      >
        {activeTab === 'home' && (
          <>
            <CarSimulationStage
              key={`${selectedGarageLevel.id}-${vehicleMode}-${vehicleCategory}-${demoTargetSlot?.id ?? activeReservation.slotId}-${selectedGarageSlots.map((slot) => slot.status[0]).join('')}`}
              scene={currentScene}
              sceneIndex={sceneIndex}
              jumpSeq={jumpSeq}
              activeReservation={demoTargetReservation}
              isPlaying={isPlaying}
              demoModeActive={demoModeActive}
              sensorsEnabled={sensorsEnabled}
              playbackRate={playbackRate}
              vehicleMode={vehicleMode}
              vehicleCategory={vehicleCategory}
              selectedLevel={selectedGarageLevel}
              floorSlots={selectedGarageSlots}
              cameraPreset={homeCameraPreset}
              showStageOverlays={!hudCollapsed}
              onSceneIndexChange={handleAutoSceneAdvance}
              onPlaybackComplete={() => setIsPlaying(false)}
              onTelemetryTick={setLiveTelemetry}
              onShowQrPass={() => setQrModalReservation(activeReservation)}
            />

            {hudCollapsed ? (
              <div className="pointer-events-none absolute bottom-5 right-5 z-20">
                <button
                  type="button"
                  onClick={() => setHudCollapsed(false)}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0B0E14]/90 px-3.5 py-2 text-xs font-medium text-white shadow-xl transition-colors hover:bg-[#141A26]"
                >
                  <Eye className="h-3.5 w-3.5 text-[#60A5FA]" />
                  Show HUD (H)
                </button>
              </div>
            ) : (
              /* Four-Corner Floating Translucent Dark HUD */
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 md:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <TopLeftTelemetryPanel
                      scene={currentScene}
                      activeReservation={demoTargetReservation}
                      onOpenMap={() => setActiveTab('map')}
                    />
                    <VehicleModeControls
                      mode={vehicleMode}
                      category={vehicleCategory}
                      onModeChange={handleVehicleModeChange}
                      onCategoryChange={setVehicleCategory}
                      compact
                    />
                  </div>

                  <div onClick={(e) => e.stopPropagation()}>
                    <TopRightStatusCluster
                      facilityStatus={activeFacilityStatus}
                      currentUser={currentUser}
                      photoUrl={firebaseUser?.photoURL}
                      isGoogleAuthenticated={Boolean(firebaseUser)}
                      isAdmin={Boolean(adminToken)}
                      profileOpen={profileOpen}
                      onToggleProfile={() => setProfileOpen((p) => !p)}
                      onOpenAuthModal={(mode) => {
                        setProfileOpen(false);
                        setAuthModalMode(mode);
                      }}
                      onGoogleSignIn={() => void handleGoogleSignIn()}
                      onOpenAdminSettings={() => {
                        setProfileOpen(false);
                        setActiveTab('settings');
                      }}
                      onLogout={() => void handleLogoutCustomer()}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-4">
                  <LowerLeftBookingCard
                    reservation={activeReservation}
                    onOpenQrPass={() => setQrModalReservation(activeReservation)}
                  />

                  <LowerRightNavCard
                    scene={currentScene}
                    reservation={activeReservation}
                    selectedLevelId={selectedGarageLevel.id}
                    levelStats={garageLevelStats}
                    onSelectLevel={(levelId) => setSelectedGarageLevelId(levelId)}
                    cameraPreset={homeCameraPreset}
                    onCameraPresetChange={setHomeCameraPreset}
                    demoModeActive={demoModeActive}
                    isPlaying={isPlaying}
                    playbackRate={playbackRate}
                    isFullscreen={isFullscreen}
                    onCyclePlaybackRate={() => {
                      setPlaybackRate((rate) => (rate >= 2 ? 1 : rate + 0.5));
                      playAutomotiveTone('tap', voiceMuted);
                    }}
                    onToggleDemoMode={() => {
                      setDemoModeActive((prev) => !prev);
                      setIsPlaying(true);
                      playAutomotiveTone('tap', voiceMuted);
                    }}
                    onTogglePlay={() => {
                      setIsPlaying((prev) => !prev);
                      playAutomotiveTone('tap', voiceMuted);
                    }}
                    onPrevScene={() => handleSelectScene(sceneIndex - 1)}
                    onNextScene={() => handleSelectScene(sceneIndex + 1)}
                    onSelectScene={handleSelectScene}
                    onRestartDemo={handleRestartDemo}
                    onEndNavigation={() => {
                      setDemoModeActive(false);
                      setIsPlaying(false);
                      setActiveTab('parking');
                    }}
                    onToggleFullscreen={handleToggleFullscreen}
                    onCollapseHud={() => setHudCollapsed(true)}
                  />
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'map' && (
          <GarageMapView
            facilities={facilities}
            activeReservation={activeReservation}
            vehicleMode={vehicleMode}
            vehicleCategory={vehicleCategory}
            onVehicleModeChange={handleVehicleModeChange}
            onVehicleCategoryChange={setVehicleCategory}
            initialLevelId={selectedGarageLevelId}
            onSelectLevel={handleSelectGarageLevel}
            firebaseUid={firebaseUser?.uid ?? null}
            savedPlaces={savedPlaces}
            onSavePlace={async (place) => {
              if (!firebaseUser) return;
              await savePlaceToFirestore(firebaseUser.uid, place);
            }}
            onRemoveSavedPlace={async (placeId) => {
              if (!firebaseUser) return;
              await removeSavedPlaceFromFirestore(firebaseUser.uid, placeId);
            }}
            onOpenGoogleAuth={() => setAuthModalMode('login')}
            onSelectSlotForBooking={(facilityId, slotId) => {
              setBookingPreselect({ facilityId, slotId });
              setActiveTab('parking');
            }}
            onReturnHome={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'parking' && (
          <ParkingBookingPanel
            facilities={facilities}
            currentUser={currentUser}
            customerToken={customerToken}
            vehicleMode={vehicleMode}
            vehicleCategory={vehicleCategory}
            onVehicleModeChange={handleVehicleModeChange}
            onVehicleCategoryChange={setVehicleCategory}
            preselectedFacilityId={bookingPreselect.facilityId}
            preselectedSlotId={bookingPreselect.slotId}
            onReservationCreated={(reservation, payment) => {
              completedSceneRef.current = null;
              setSelectedGarageLevelId(reservation.levelId);
              setReservations((prev) => [reservation, ...prev]);
              setPayments((prev) => [payment, ...prev]);
              setActiveReservationId(reservation.id);
              if (firebaseUser) {
                void syncReservationToFirestore(
                  firebaseUser.uid,
                  reservation,
                ).catch(() => {});
              }
              loadDomainData();
            }}
            onStartNavigation={() => {
              setSceneIndex(0);
              setJumpSeq((s) => s + 1);
              setDemoModeActive(true);
              setIsPlaying(true);
              setHudCollapsed(false);
              setActiveTab('home');
            }}
          />
        )}

        {activeTab === 'reservations' && (
          <ReservationsPanel
            reservations={reservations}
            activeReservationId={activeReservation.id}
            currentUser={currentUser}
            customerToken={customerToken}
            onSelectActiveReservation={(res) => {
              completedSceneRef.current = null;
              setActiveReservationId(res.id);
              setSelectedGarageLevelId(res.levelId);
              setSceneIndex(0);
              setJumpSeq((s) => s + 1);
              setDemoModeActive(true);
              setIsPlaying(true);
              setHudCollapsed(false);
              setActiveTab('home');
            }}
            onOpenQrPass={(res) => setQrModalReservation(res)}
            onCancelReservation={handleCancelReservation}
            onOpenAuthModal={(mode) => setAuthModalMode(mode)}
            onProfileUpdated={(user) => {
              setCurrentUser(user);
              if (firebaseUser) {
                void updateFirestoreUserProfile(firebaseUser.uid, {
                  displayName: user.name,
                  phone: user.phone,
                  vehicleModel: user.vehicleModel,
                  vehiclePlate: user.vehiclePlate,
                  evCapable: user.evCapable,
                }).catch(() => {});
              }
            }}
            onNewReservation={() => setActiveTab('parking')}
          />
        )}

        {activeTab === 'payments' && (
          <PaymentsPanel payments={payments} onRefresh={loadDomainData} />
        )}

        {activeTab === 'camera' && (
          <ParkingCameraView
            scene={currentScene}
            sceneIndex={sceneIndex}
            jumpSeq={jumpSeq}
            reservation={demoTargetReservation}
            sensorsEnabled={sensorsEnabled}
            playbackRate={playbackRate}
            vehicleMode={vehicleMode}
            vehicleCategory={vehicleCategory}
            selectedLevel={selectedGarageLevel}
            floorSlots={selectedGarageSlots}
            onSimulateReverse={() => {
              setSceneIndex(4);
              setJumpSeq((s) => s + 1);
              setIsPlaying(true);
              setActiveTab('home');
            }}
            onReturnHome={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsAdminPanel
            voiceMuted={voiceMuted}
            sensorsEnabled={sensorsEnabled}
            nightDimmed={nightDimmed}
            facilities={facilities}
            adminToken={adminToken}
            onToggleVoice={() => setVoiceMuted((v) => !v)}
            onToggleSensors={() => setSensorsEnabled((s) => !s)}
            onToggleNightDim={() => setNightDimmed((d) => !d)}
            onLaunchDemoMode={handleRestartDemo}
            onAdminAuthenticated={(token) => setAdminToken(token)}
            onAdminLogout={() => setAdminToken(null)}
            onDataChanged={loadDomainData}
          />
        )}
      </main>

      {/* Slim Bottom Automotive Touchscreen Dock */}
      {!hudCollapsed && (
        <InfotainmentDock
          activeTab={activeTab}
          gear={currentScene.gear}
          demoModeActive={demoModeActive}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            playAutomotiveTone('tap', voiceMuted);
          }}
        />
      )}

      {qrModalReservation && (
        <QrPassModal
          reservation={qrModalReservation}
          onClose={() => setQrModalReservation(null)}
        />
      )}

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onSuccess={(token, user) => {
            setCustomerToken(token);
            setCurrentUser(user);
            setAuthModalMode(null);
          }}
        />
      )}
    </div>
  );
}
