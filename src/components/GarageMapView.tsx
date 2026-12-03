import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Bookmark,
  Building2,
  CheckCircle2,
  Compass,
  ExternalLink,
  Globe,
  Layers,
  LocateFixed,
  MapPin,
  Navigation,
  Satellite,
  Search,
  Star,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  FacilitySummary,
  getParkingLevelStats,
  ParkingSlot,
  ReservationRecord,
  VehicleCategory,
  VehicleMode,
} from '../data/parkingData';
import { SavedPlaceRecord } from '../lib/firebase';
import { apiRequest } from '../utils/api';
import { VehicleModeControls } from './VehicleModeControls';

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as
  | string
  | undefined;

type MapTypeOption = 'satellite' | 'hybrid' | 'roadmap';

interface SatellitePlaceItem {
  id: string;
  title: string;
  address: string;
  location: { lat: number; lng: number };
  rating?: number | null;
  businessStatus?: string;
  uri: string;
}

interface MapsPlaceResult {
  id: string;
  title: string;
  uri: string;
  placeId: string;
  reviews: Array<{ uri: string; reviewId: string; title: string }>;
}

interface MapsGroundingResponse {
  query: string;
  answer: string;
  places: MapsPlaceResult[];
}

interface SearchGroundingResponse {
  query: string;
  answer: string;
  webSources: Array<{ title: string; uri: string }>;
  searchQueries: string[];
}

interface GarageMapViewProps {
  facilities: FacilitySummary[];
  activeReservation: ReservationRecord;
  vehicleMode: VehicleMode;
  vehicleCategory: VehicleCategory;
  onVehicleModeChange: (mode: VehicleMode) => void;
  onVehicleCategoryChange: (category: VehicleCategory) => void;
  initialLevelId: string;
  onSelectLevel: (levelId: string) => void;
  firebaseUid: string | null;
  savedPlaces: SavedPlaceRecord[];
  onSavePlace: (place: {
    id: string;
    title: string;
    address?: string;
    mapsUri: string;
    source: 'google_maps' | 'parkx_facility';
  }) => Promise<void>;
  onRemoveSavedPlace: (placeId: string) => Promise<void>;
  onOpenGoogleAuth: () => void;
  onSelectSlotForBooking: (facilityId: string, slotId: string) => void;
  onReturnHome: () => void;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

interface PlaceAdvancedMarkerProps {
  place: SatellitePlaceItem;
  selected: boolean;
  isSaved: boolean;
  onSelect: () => void;
  onClose: () => void;
  onSave: () => void;
}

function PlaceAdvancedMarker({
  place,
  selected,
  isSaved,
  onSelect,
  onClose,
  onSave,
}: PlaceAdvancedMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.location}
        title={place.title}
        onClick={onSelect}
      >
        <Pin
          background={selected ? '#60A5FA' : '#A3E635'}
          borderColor={selected ? '#1D4ED8' : '#365314'}
          glyphColor={selected ? '#09111E' : '#142304'}
          scale={selected ? 1.2 : 1.0}
        />
      </AdvancedMarker>

      {selected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onClose}>
          <div className="space-y-1.5 p-1 text-slate-900">
            <p className="text-xs font-bold leading-snug">{place.title}</p>
            {place.address && (
              <p className="text-[11px] text-slate-600">{place.address}</p>
            )}
            {typeof place.rating === 'number' && (
              <p className="flex items-center gap-1 text-[11px] font-medium text-amber-700">
                <span>★ {place.rating.toFixed(1)}</span>
                {place.businessStatus === 'OPERATIONAL' && (
                  <span className="text-emerald-700">· Open</span>
                )}
              </p>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              {place.uri ? (
                <a
                  href={place.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Open in Maps
                </a>
              ) : (
                <span />
              )}
              <button
                type="button"
                disabled={isSaved || !place.uri}
                onClick={onSave}
                className="rounded bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {isSaved ? 'Saved' : 'Save Hub'}
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface SatelliteMapCanvasProps {
  query: string;
  searchSeq: number;
  userCoords: { lat: number; lng: number; label: string };
  mapTypeId: MapTypeOption;
  selectedPlaceId: string | null;
  savedPlaces: SavedPlaceRecord[];
  onPlacesLoaded: (places: SatellitePlaceItem[]) => void;
  onSelectPlace: (placeId: string | null) => void;
  onSaveSatellitePlace: (place: SatellitePlaceItem) => void;
  onSearchError: (msg: string | null) => void;
  onLoadingChange: (loading: boolean) => void;
}

function SatelliteMapCanvas({
  query,
  searchSeq,
  userCoords,
  mapTypeId,
  selectedPlaceId,
  savedPlaces,
  onPlacesLoaded,
  onSelectPlace,
  onSaveSatellitePlace,
  onSearchError,
  onLoadingChange,
}: SatelliteMapCanvasProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const coreLib = useMapsLibrary('core');
  const [places, setPlaces] = useState<SatellitePlaceItem[]>([]);
  const lastCenteredSeqRef = useRef<number>(-1);

  const runLivePlacesSearch = useCallback(async () => {
    if (!placesLib || !query.trim()) return;
    onLoadingChange(true);
    onSearchError(null);
    try {
      type GooglePlaceResult = {
        id: string;
        displayName?: string | null;
        formattedAddress?: string | null;
        location?: { lat: () => number; lng: () => number } | null;
        rating?: number | null;
        googleMapsURI?: string | null;
        businessStatus?: string | null;
      };
      const result = (await placesLib.Place.searchByText({
        textQuery: query.trim(),
        fields: [
          'id',
          'displayName',
          'location',
          'formattedAddress',
          'rating',
          'googleMapsURI',
          'businessStatus',
        ],
        locationBias: { lat: userCoords.lat, lng: userCoords.lng },
        maxResultCount: 10,
        language: 'en-US',
        region: 'us',
      })) as { places: GooglePlaceResult[] };

      const mapped: SatellitePlaceItem[] = result.places
        .filter((p) => p.location != null)
        .map((p, idx) => ({
          id: p.id || `place-${idx}`,
          title: p.displayName || 'Parking / EV Station',
          address: p.formattedAddress || '',
          location: {
            lat: p.location!.lat(),
            lng: p.location!.lng(),
          },
          rating: p.rating,
          businessStatus: p.businessStatus ?? undefined,
          uri:
            p.googleMapsURI ||
            `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              p.displayName || 'Parking',
            )}&query_place_id=${encodeURIComponent(p.id)}`,
        }));

      setPlaces(mapped);
      onPlacesLoaded(mapped);

      if (map && coreLib && mapped.length > 0) {
        const bounds = new coreLib.LatLngBounds();
        bounds.extend({ lat: userCoords.lat, lng: userCoords.lng });
        mapped.forEach((item) => bounds.extend(item.location));
        map.fitBounds(bounds, 56);
      }
    } catch (err: unknown) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      onSearchError(
        err instanceof Error
          ? err.message
          : 'Unable to query nearby places on Google Maps.',
      );
    } finally {
      onLoadingChange(false);
    }
  }, [
    placesLib,
    coreLib,
    map,
    query,
    userCoords.lat,
    userCoords.lng,
    onPlacesLoaded,
    onSearchError,
    onLoadingChange,
  ]);

  useEffect(() => {
    if (!placesLib) return;
    if (lastCenteredSeqRef.current !== searchSeq) {
      lastCenteredSeqRef.current = searchSeq;
      void runLivePlacesSearch();
    }
  }, [placesLib, searchSeq, runLivePlacesSearch]);

  useEffect(() => {
    if (!map || !selectedPlaceId) return;
    const match = places.find((p) => p.id === selectedPlaceId);
    if (match) {
      map.panTo(match.location);
      const currentZoom = map.getZoom() ?? 15;
      if (currentZoom < 16) {
        map.setZoom(16);
      }
    }
  }, [map, selectedPlaceId, places]);

  return (
    <div className="relative h-[440px] min-h-[380px] w-full overflow-hidden rounded-xl border border-white/12 bg-[#07090F]">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        mapTypeId={mapTypeId}
        defaultCenter={{ lat: userCoords.lat, lng: userCoords.lng }}
        defaultZoom={15}
        gestureHandling="greedy"
        mapTypeControl={false}
        streetViewControl={true}
        fullscreenControl={true}
        zoomControl={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={() => onSelectPlace(null)}
        style={{ width: '100%', height: '100%' }}
      >
        {/* Vehicle / Driver Origin Pin */}
        <AdvancedMarker
          position={{ lat: userCoords.lat, lng: userCoords.lng }}
          title={userCoords.label}
        >
          <Pin
            background="#2F80FF"
            borderColor="#1E3A8A"
            glyphColor="#FFFFFF"
            scale={1.15}
          />
        </AdvancedMarker>

        {/* Live Parking & EV Hub Pins */}
        {places.map((place) => {
          const isSaved = savedPlaces.some((sp) => sp.id === place.id);
          return (
            <PlaceAdvancedMarker
              key={place.id}
              place={place}
              selected={selectedPlaceId === place.id}
              isSaved={isSaved}
              onSelect={() => onSelectPlace(place.id)}
              onClose={() => onSelectPlace(null)}
              onSave={() => onSaveSatellitePlace(place)}
            />
          );
        })}
      </GoogleMap>

      {/* Active Layer Badge */}
      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-lg border border-white/15 bg-[#07090F]/90 px-3 py-1.5 text-[11px] font-medium text-white shadow-lg">
        <Satellite className="h-3.5 w-3.5 text-[#A3E635]" />
        <span className="uppercase tracking-wider">
          {mapTypeId === 'satellite'
            ? 'Google Satellite'
            : mapTypeId === 'hybrid'
              ? 'Satellite + Labels'
              : 'Street Roadmap'}
        </span>
      </div>
    </div>
  );
}

export function GarageMapView({
  facilities,
  activeReservation,
  vehicleMode,
  vehicleCategory,
  onVehicleModeChange,
  onVehicleCategoryChange,
  initialLevelId,
  onSelectLevel,
  firebaseUid,
  savedPlaces,
  onSavePlace,
  onRemoveSavedPlace,
  onOpenGoogleAuth,
  onSelectSlotForBooking,
  onReturnHome,
}: GarageMapViewProps) {
  const [mapMode, setMapMode] = useState<'maps' | 'schematic' | 'search'>(
    'maps',
  );
  const [mapTypeId, setMapTypeId] = useState<MapTypeOption>('satellite');
  const [selectedFacilityId, setSelectedFacilityId] = useState(
    activeReservation.facilityId || 'central-tower',
  );
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [selectedLevelId, setSelectedLevelId] = useState(
    initialLevelId || activeReservation.levelId || 'L1',
  );
  const [inspectedSlot, setInspectedSlot] = useState<ParkingSlot | null>(null);
  const [loading, setLoading] = useState(false);

  // Google Maps Satellite & Places state
  const [mapsQuery, setMapsQuery] = useState(
    'Parking garages and EV fast charging stations',
  );
  const [searchSeq, setSearchSeq] = useState(0);
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
    label: string;
  }>({
    lat: 37.78193,
    lng: -122.40476,
    label: 'Downtown Civic District',
  });
  const [satellitePlaces, setSatellitePlaces] = useState<SatellitePlaceItem[]>(
    [],
  );
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [mapsResult, setMapsResult] = useState<MapsGroundingResponse | null>(
    null,
  );
  const [savingPlaceId, setSavingPlaceId] = useState<string | null>(null);

  // Google Search Grounding state
  const [searchQuery, setSearchQuery] = useState(
    'Current downtown EV public charging incentives and overnight parking garage rates',
  );
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] =
    useState<SearchGroundingResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiRequest<{ slots: ParkingSlot[] }>(
      `/api/facilities/${selectedFacilityId}/slots`,
    )
      .then((res) => {
        if (cancelled) return;
        setSlots(res.slots);
        const levelIds = Array.from(new Set(res.slots.map((s) => s.levelId)));
        if (levelIds.length > 0 && !levelIds.includes(selectedLevelId)) {
          setSelectedLevelId(levelIds[0]);
          onSelectLevel(levelIds[0]);
        }
        const match =
          res.slots.find((s) => s.id === activeReservation.slotId) ??
          res.slots[0] ??
          null;
        setInspectedSlot(match);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFacilityId, activeReservation.slotId, onSelectLevel]);

  const levels = useMemo(() => {
    const levelDict: Record<string, string> = {};
    slots.forEach((s) => {
      levelDict[s.levelId] = s.levelLabel;
    });
    return Object.entries(levelDict).map(([id, label]) => ({ id, label }));
  }, [slots]);

  const levelSlots = useMemo(
    () =>
      slots.filter(
        (slot) =>
          slot.levelId === selectedLevelId &&
          (vehicleMode === 'EV' || !slot.evPower),
      ),
    [slots, selectedLevelId, vehicleMode],
  );

  const leftSlots = levelSlots.filter((s) => s.row === 'Left');
  const rightSlots = levelSlots.filter((s) => s.row === 'Right');
  const selectedLevelStats = getParkingLevelStats(slots, selectedLevelId);
  const activeFacility =
    facilities.find((f) => f.id === selectedFacilityId) ?? facilities[0];

  const handleUseBrowserLocation = () => {
    if (!navigator.geolocation) {
      setMapsError('Geolocation is not supported in this browser.');
      return;
    }
    setMapsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
          label: `GPS ${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}`,
        });
        setSearchSeq((s) => s + 1);
      },
      () => {
        setMapsError(
          'Location permission unavailable; using Downtown Civic District coordinates.',
        );
      },
      { timeout: 6000 },
    );
  };

  const triggerMapsSearch = (customPrompt?: string) => {
    const q = (customPrompt ?? mapsQuery).trim();
    if (!q) return;
    setMapsQuery(q);
    setSelectedPlaceId(null);
    setSearchSeq((s) => s + 1);

    // Optionally enrich with Gemini Maps Grounding summary if server Gemini key is set
    apiRequest<MapsGroundingResponse>('/api/grounding/maps', {
      method: 'POST',
      body: {
        query: q,
        lat: userCoords.lat,
        lng: userCoords.lng,
      },
    })
      .then((res) => {
        setMapsResult(res);
      })
      .catch(() => {
        // Keep interactive Google Satellite Map active even if Gemini grounding key is absent
      });
  };

  const runSearchQuery = async (customPrompt?: string) => {
    const q = (customPrompt ?? searchQuery).trim();
    if (!q) return;
    setSearchQuery(q);
    setSearchLoading(true);
    setSearchError(null);
    try {
      const res = await apiRequest<SearchGroundingResponse>(
        '/api/grounding/search',
        {
          method: 'POST',
          body: { query: q },
        },
      );
      setSearchResult(res);
    } catch (err) {
      setSearchError(
        err instanceof Error
          ? err.message
          : 'Unable to retrieve Google Search parking briefing.',
      );
    } finally {
      setSearchLoading(false);
    }
  };

  const handleMapsSubmit = (e: FormEvent) => {
    e.preventDefault();
    triggerMapsSearch();
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearchQuery();
  };

  const handleSaveSatellitePlace = async (place: SatellitePlaceItem) => {
    if (!firebaseUid) {
      onOpenGoogleAuth();
      return;
    }
    if (!place.uri) return;
    setSavingPlaceId(place.id);
    try {
      await onSavePlace({
        id: place.id,
        title: place.title,
        address: place.address || userCoords.label,
        mapsUri: place.uri,
        source: 'google_maps',
      });
    } finally {
      setSavingPlaceId(null);
    }
  };

  return (
    <div className="flex h-full w-full flex-col gap-4 bg-[#07080B] p-5 md:p-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#60A5FA]">
            PARKX NAVIGATION & LIVE LOCATION INTELLIGENCE
          </p>
          <h1 className="mt-0.5 text-lg font-semibold text-white">
            {mapMode === 'maps'
              ? 'Satellite Parking & EV Hub Locator (Google Maps)'
              : mapMode === 'schematic'
                ? activeFacility?.name ?? 'Central Parking Tower'
                : 'City Parking & EV Brief (Google Search)'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Map Mode Switch */}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0D1119] p-1">
            <button
              type="button"
              onClick={() => setMapMode('maps')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mapMode === 'maps'
                  ? 'bg-[#2F80FF] text-white'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Satellite className="h-3.5 w-3.5" />
              Satellite Map
            </button>
            <button
              type="button"
              onClick={() => setMapMode('schematic')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mapMode === 'schematic'
                  ? 'bg-[#2F80FF] text-white'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Garage Schematic
            </button>
            <button
              type="button"
              onClick={() => setMapMode('search')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mapMode === 'search'
                  ? 'bg-[#2F80FF] text-white'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Live City Brief
            </button>
          </div>

          <VehicleModeControls
            mode={vehicleMode}
            category={vehicleCategory}
            onModeChange={onVehicleModeChange}
            onCategoryChange={onVehicleCategoryChange}
            compact
          />

          {mapMode === 'schematic' && (
            <>
              <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0D1119] p-1">
                {facilities.map((fac) => (
                  <button
                    key={fac.id}
                    type="button"
                    onClick={() => setSelectedFacilityId(fac.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedFacilityId === fac.id
                        ? 'bg-[#2F80FF] text-white'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {fac.name
                      .replace(' Parking Tower', '')
                      .replace(' Garage', '')
                      .replace(' Deck', '')}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0D1119] p-1">
                {levels.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => {
                      setSelectedLevelId(lvl.id);
                      onSelectLevel(lvl.id);
                    }}
                    aria-pressed={selectedLevelId === lvl.id}
                    className={`font-mono-tabular rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      selectedLevelId === lvl.id
                        ? 'bg-[#A3E635] text-[#080C05]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {lvl.id}
                  </button>
                ))}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={onReturnHome}
            className="rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap shrink-0"
          >
            Back to Drive View
          </button>
        </div>
      </div>

      {/* Mode 1: Interactive Google Maps Satellite View + Live Places + Firestore Saved Places */}
      {mapMode === 'maps' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-2xl border border-white/10 bg-[#0B0E14] p-4 md:p-5">
            {/* Search & Map Layer Controls */}
            <form
              onSubmit={handleMapsSubmit}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-white/40" />
                <input
                  type="text"
                  value={mapsQuery}
                  onChange={(e) => setMapsQuery(e.target.value)}
                  placeholder="Search parking garages or EV fast chargers..."
                  className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/35 focus:border-[#2F80FF] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleUseBrowserLocation}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-2 text-xs font-medium text-white/85 hover:bg-white/[0.12]"
              >
                <LocateFixed className="h-3.5 w-3.5 text-[#A3E635]" />
                {userCoords.label}
              </button>

              {/* Map Type Toggle: Satellite / Hybrid / Roadmap */}
              <div className="flex items-center gap-1 rounded-xl border border-white/12 bg-[#0D1119] p-1">
                {(
                  [
                    { id: 'satellite', label: 'Satellite' },
                    { id: 'hybrid', label: 'Hybrid' },
                    { id: 'roadmap', label: 'Roadmap' },
                  ] as const
                ).map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setMapTypeId(layer.id)}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      mapTypeId === layer.id
                        ? 'bg-[#A3E635] text-[#080C05]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Layers className="h-3 w-3" />
                    {layer.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={mapsLoading}
                className="rounded-xl bg-[#2F80FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3B82F6] disabled:opacity-50"
              >
                {mapsLoading ? 'Searching...' : 'Search Area'}
              </button>
            </form>

            {/* Quick Search Presets */}
            <div className="flex flex-wrap gap-2">
              {[
                '24/7 covered parking garages nearby',
                'DC fast EV charging stations nearby',
                'Public parking near downtown transit hub',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => triggerMapsSearch(preset)}
                  className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-white/75 hover:border-[#2F80FF]/50 hover:text-white"
                >
                  {preset}
                </button>
              ))}
            </div>

            {mapsError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-2.5 text-xs text-rose-200"
              >
                {mapsError}
              </div>
            )}

            {/* Interactive Google Map (Satellite / Hybrid / Roadmap) */}
            {GOOGLE_MAPS_API_KEY ? (
              <APIProvider
                apiKey={GOOGLE_MAPS_API_KEY}
                libraries={['places', 'marker', 'core']}
              >
                <SatelliteMapCanvas
                  query={mapsQuery}
                  searchSeq={searchSeq}
                  userCoords={userCoords}
                  mapTypeId={mapTypeId}
                  selectedPlaceId={selectedPlaceId}
                  savedPlaces={savedPlaces}
                  onPlacesLoaded={setSatellitePlaces}
                  onSelectPlace={setSelectedPlaceId}
                  onSaveSatellitePlace={(p) => void handleSaveSatellitePlace(p)}
                  onSearchError={setMapsError}
                  onLoadingChange={setMapsLoading}
                />
              </APIProvider>
            ) : (
              <div className="flex h-[380px] flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#07090F] p-6 text-center">
                <Compass className="h-8 w-8 text-[#60A5FA]" />
                <p className="mt-3 text-sm font-semibold text-white">
                  Google Maps API Key Required for Satellite View
                </p>
                <p className="mt-1 max-w-md text-xs text-white/55">
                  Configure VITE_GOOGLE_MAPS_API_KEY in AI Studio Secrets or enable Google Maps Platform in the Settings panel to activate Satellite imagery.
                </p>
              </div>
            )}

            {mapsResult?.answer && (
              <div className="rounded-xl border border-white/10 bg-[#0D1119] p-3.5 text-xs leading-relaxed text-white/85 whitespace-pre-wrap">
                {mapsResult.answer}
              </div>
            )}
          </div>

          {/* Right Sidebar: Discovered Satellite Hubs + Firestore Saved Destinations */}
          <aside className="flex min-h-0 flex-col gap-4 rounded-2xl border border-white/10 bg-[#0D1119] p-5">
            {/* Discovered Places List */}
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-white/85">
                  <MapPin className="h-4 w-4 text-[#A3E635]" />
                  Nearby Hubs on Satellite
                </span>
                <span className="font-mono-tabular text-[11px] text-white/50">
                  {satellitePlaces.length}
                </span>
              </div>

              <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-1">
                {satellitePlaces.length === 0 ? (
                  <p className="py-4 text-center text-xs text-white/45">
                    {mapsLoading
                      ? 'Scanning satellite area for parking & EV chargers...'
                      : 'Run a search to inspect nearby parking garages and EV stations.'}
                  </p>
                ) : (
                  satellitePlaces.map((place) => {
                    const alreadySaved = savedPlaces.some(
                      (sp) => sp.id === place.id,
                    );
                    const isSelected = selectedPlaceId === place.id;
                    return (
                      <div
                        key={place.id}
                        className={`rounded-xl border p-3 text-xs transition-colors ${
                          isSelected
                            ? 'border-[#60A5FA] bg-[#2F80FF]/12'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPlaceId(place.id)}
                          className="w-full text-left"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-white">
                              {place.title}
                            </span>
                            {typeof place.rating === 'number' && (
                              <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-amber-300">
                                <Star className="h-3 w-3 fill-amber-300" />
                                {place.rating.toFixed(1)}
                              </span>
                            )}
                          </div>
                          {place.address && (
                            <p className="mt-0.5 truncate text-[11px] text-white/50">
                              {place.address}
                            </p>
                          )}
                        </button>

                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                          {place.uri ? (
                            <a
                              href={place.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:underline"
                            >
                              Google Maps
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            disabled={
                              alreadySaved ||
                              savingPlaceId === place.id ||
                              !place.uri
                            }
                            onClick={() =>
                              void handleSaveSatellitePlace(place)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-white hover:bg-white/[0.12] disabled:opacity-50"
                          >
                            <Bookmark className="h-3 w-3 text-[#A3E635]" />
                            {alreadySaved
                              ? 'Saved'
                              : firebaseUid
                                ? 'Save'
                                : 'Google Save'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="h-px w-full bg-white/10" />

            {/* Saved Cloud Destinations (Firestore) */}
            <div className="flex max-h-[210px] min-h-0 flex-col">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
                  <Bookmark className="h-4 w-4 text-[#A3E635]" />
                  Saved Cloud Destinations
                </span>
                <span className="font-mono-tabular text-[11px] text-white/50">
                  {savedPlaces.length}
                </span>
              </div>

              {!firebaseUid ? (
                <div className="mt-2.5 space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/70">
                  <p className="text-[11px]">
                    Sign in with Google to sync saved satellite parking hubs to your PARKX cloud profile.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenGoogleAuth}
                    className="w-full rounded-xl bg-white py-1.5 text-xs font-semibold text-[#0B0E14] hover:bg-white/90"
                  >
                    Continue with Google
                  </button>
                </div>
              ) : savedPlaces.length === 0 ? (
                <p className="mt-3 text-center text-[11px] text-white/45">
                  No saved Google Maps hubs yet.
                </p>
              ) : (
                <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-1">
                  {savedPlaces.map((sp) => (
                    <div
                      key={sp.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-white">
                          {sp.title}
                        </p>
                        {sp.address && (
                          <p className="mt-0.5 truncate text-[11px] text-white/50">
                            {sp.address}
                          </p>
                        )}
                        <a
                          href={sp.mapsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#60A5FA] hover:underline"
                        >
                          Open Link
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onRemoveSavedPlace(sp.id)}
                        aria-label={`Remove ${sp.title}`}
                        className="rounded-lg p-1 text-white/45 hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Mode 2: Garage Floor Schematic */}
      {mapMode === 'schematic' && (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[1fr_310px]">
          <div className="relative flex flex-col justify-between overflow-auto rounded-2xl border border-white/10 bg-[#0B0E14] p-5">
            {loading ? (
              <div className="flex flex-1 items-center justify-center text-xs text-white/60">
                Loading facility bay telemetry...
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-5">
                <section
                  aria-label={`${selectedLevelId} parking occupancy`}
                  className="rounded-xl border border-white/10 bg-[#101722] p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold tracking-wider text-white/75">
                      {levels.find((level) => level.id === selectedLevelId)?.label ??
                        selectedLevelId}{' '}
                      · {vehicleMode === 'EV' ? 'EV-compatible view' : 'standard vehicle view'}
                    </p>
                    <span className="font-mono-tabular text-[10px] text-[#A3E635]">
                      {selectedLevelStats.occupancyPercent}% occupied
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {[
                      { label: 'TOTAL', value: selectedLevelStats.total },
                      {
                        label: vehicleMode === 'EV' ? 'AVAILABLE' : 'STANDARD OPEN',
                        value: levelSlots.filter((slot) => slot.status === 'available').length,
                      },
                      { label: 'OCCUPIED', value: selectedLevelStats.occupied },
                      { label: 'RESERVED', value: selectedLevelStats.reserved },
                      {
                        label: 'EV CHARGERS',
                        value: `${selectedLevelStats.availableEvCharging}/${selectedLevelStats.evCharging} free`,
                      },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="rounded-lg bg-white/[0.035] px-2.5 py-2"
                      >
                        <p className="font-mono-tabular text-sm font-semibold text-white">
                          {item.value}
                        </p>
                        <p className="text-[9px] tracking-wide text-white/45">
                          {item.label}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                <div>
                  <p className="mb-2 text-[11px] font-medium tracking-wider text-white/45">
                    NORTH / LEFT BAYS
                  </p>
                  <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-8">
                    {leftSlots.map((slot) => {
                      const isAssigned = slot.id === activeReservation.slotId;
                      const isSelected = inspectedSlot?.id === slot.id;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setInspectedSlot(slot)}
                          className={`flex flex-col items-start justify-between rounded-xl border p-2.5 text-left transition-colors ${
                            isAssigned
                              ? 'border-[#A3E635] bg-[#A3E635]/15'
                              : isSelected
                                ? 'border-[#2F80FF] bg-[#2F80FF]/18'
                                : slot.status === 'available'
                                  ? 'border-white/12 bg-white/[0.04] hover:border-white/30'
                                  : 'border-white/8 bg-white/[0.02] opacity-55'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="font-mono-tabular text-xs font-semibold text-white">
                              {slot.slotCode}
                            </span>
                            {slot.evPower && (
                              <Zap className="h-3 w-3 text-[#60A5FA]" />
                            )}
                          </div>
                          <span
                            className={`mt-2 text-[10px] font-medium capitalize ${
                              isAssigned || slot.status === 'available'
                                ? 'text-[#A3E635]'
                                : slot.status === 'reserved'
                                  ? 'text-[#60A5FA]'
                                  : 'text-white/45'
                            }`}
                          >
                            {isAssigned ? 'Assigned' : slot.status}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="relative flex h-16 items-center rounded-xl border border-white/10 bg-[#101520] px-4">
                  <div className="h-1 w-full rounded-full bg-gradient-to-r from-[#2F80FF] via-[#60A5FA] to-[#A3E635]" />
                  <span className="ml-3 shrink-0 text-[11px] font-medium text-white/75">
                    CENTRAL DRIVING LANE · {selectedLevelId}
                  </span>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-medium tracking-wider text-white/45">
                    SOUTH / RIGHT BAYS
                  </p>
                  <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-8">
                    {rightSlots.map((slot) => {
                      const isAssigned = slot.id === activeReservation.slotId;
                      const isSelected = inspectedSlot?.id === slot.id;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setInspectedSlot(slot)}
                          className={`flex flex-col items-start justify-between rounded-xl border p-2.5 text-left transition-colors ${
                            isAssigned
                              ? 'border-[#A3E635] bg-[#A3E635]/15'
                              : isSelected
                                ? 'border-[#2F80FF] bg-[#2F80FF]/18'
                                : slot.status === 'available'
                                  ? 'border-white/12 bg-white/[0.04] hover:border-white/30'
                                  : 'border-white/8 bg-white/[0.02] opacity-55'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="font-mono-tabular text-xs font-semibold text-white">
                              {slot.slotCode}
                            </span>
                            {slot.evPower && (
                              <Zap className="h-3 w-3 text-[#60A5FA]" />
                            )}
                          </div>
                          <span
                            className={`mt-2 text-[10px] font-medium capitalize ${
                              isAssigned || slot.status === 'available'
                                ? 'text-[#A3E635]'
                                : slot.status === 'reserved'
                                  ? 'text-[#60A5FA]'
                                  : 'text-white/45'
                            }`}
                          >
                            {isAssigned ? 'Assigned' : slot.status}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-5 border-t border-white/10 pt-3 text-[11px] text-white/60">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#A3E635]" />
                Assigned / Available
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#2F80FF]" />
                Reserved / Selected
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-white/25" />
                Occupied / Maintenance
              </span>
            </div>
          </div>

          <aside className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0D1119] p-5">
            {inspectedSlot ? (
              <>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-white/50">
                      SELECTED BAY
                    </span>
                    <span className="font-mono-tabular rounded-md border border-white/12 bg-white/[0.05] px-2 py-0.5 text-[11px] capitalize text-white/80">
                      {inspectedSlot.status}
                    </span>
                  </div>

                  <h2 className="font-mono-tabular mt-2 text-2xl font-semibold text-white">
                    {inspectedSlot.slotCode}
                  </h2>
                  <p className="mt-1 text-xs text-white/60">
                    {inspectedSlot.levelLabel} · {inspectedSlot.type}
                  </p>

                  <div className="my-4 h-px w-full bg-white/10" />

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-white/60">
                        <Building2 className="h-3.5 w-3.5 text-[#60A5FA]" />
                        Facility
                      </span>
                      <span className="font-medium text-white">
                        {activeFacility?.name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-white/60">
                        <Navigation className="h-3.5 w-3.5 text-[#60A5FA]" />
                        Guidance Cue
                      </span>
                      <span className="text-white">{inspectedSlot.maneuver}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-white/60">
                        <MapPin className="h-3.5 w-3.5 text-[#A3E635]" />
                        Distance
                      </span>
                      <span className="font-mono-tabular text-white">
                        {inspectedSlot.distanceMeters}m
                      </span>
                    </div>
                    {inspectedSlot.evPower && (
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-white/60">
                          <Zap className="h-3.5 w-3.5 text-[#A3E635]" />
                          EV Charger
                        </span>
                        <span className="font-mono-tabular text-[#A3E635]">
                          {inspectedSlot.evPower}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-5 space-y-2">
                  {inspectedSlot.id === activeReservation.slotId ? (
                    <div className="flex items-center justify-center gap-2 rounded-xl border border-[#A3E635]/40 bg-[#A3E635]/12 py-2.5 text-xs font-semibold text-[#A3E635]">
                      <CheckCircle2 className="h-4 w-4" />
                      Currently Assigned to Navigation
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={inspectedSlot.status !== 'available'}
                      onClick={() =>
                        onSelectSlotForBooking(
                          selectedFacilityId,
                          inspectedSlot.id,
                        )
                      }
                      className="w-full rounded-xl bg-[#2F80FF] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {inspectedSlot.status === 'available'
                        ? `Reserve Slot ${inspectedSlot.slotCode}`
                        : `Slot ${inspectedSlot.status}`}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-white/55">
                Select any parking bay to inspect telemetry and reserve.
              </p>
            )}
          </aside>
        </div>
      )}

      {/* Mode 3: Google Search Grounding */}
      {mapMode === 'search' && (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto rounded-2xl border border-white/10 bg-[#0B0E14] p-5">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="relative min-w-[260px] flex-1">
              <Globe className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-white/40" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ask about city parking rules, EV incentives, or overnight rates..."
                className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/35 focus:border-[#2F80FF] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searchLoading}
              className="rounded-xl bg-[#2F80FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3B82F6] disabled:opacity-50"
            >
              {searchLoading ? 'Searching Web...' : 'Run Google Search'}
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {[
              'San Francisco downtown public parking garage evening rates',
              'California EV public charging incentives and HOV parking perks',
              'Tips for backing an EV into tight indoor parking bays',
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => void runSearchQuery(preset)}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-white/75 hover:border-[#2F80FF]/50 hover:text-white"
              >
                {preset}
              </button>
            ))}
          </div>

          {searchError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
            >
              {searchError}
            </div>
          )}

          {searchResult ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#0D1119] p-4 text-xs leading-relaxed text-white/85 whitespace-pre-wrap">
                {searchResult.answer}
              </div>

              {searchResult.webSources.length > 0 && (
                <div>
                  <p className="mb-2 text-[11px] font-semibold tracking-wider text-[#60A5FA]">
                    VERIFIED WEB SOURCES ({searchResult.webSources.length})
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {searchResult.webSources.map((src, idx) => (
                      <a
                        key={`${src.uri}-${idx}`}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/85 transition-colors hover:border-[#2F80FF]/50 hover:bg-white/[0.06]"
                      >
                        <span className="truncate font-medium">{src.title}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 p-8 text-center">
              <Globe className="h-8 w-8 text-[#60A5FA]" />
              <p className="mt-3 text-sm font-semibold text-white">
                Live Web Briefing via Google Search Grounding
              </p>
              <p className="mt-1 max-w-md text-xs text-white/55">
                Get real-time city parking advisories, overnight garage tariffs, and EV charging guidance backed by live Google Search citations.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
