import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { ReservationRecord } from '../data/parkingData';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export interface FirestoreUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoUrl?: string;
  phone?: string;
  vehicleModel: string;
  vehiclePlate: string;
  evCapable: boolean;
  preferredFacilityId: string;
}

export interface SavedPlaceRecord {
  id: string;
  userId: string;
  title: string;
  address?: string;
  mapsUri: string;
  source: 'google_maps' | 'parkx_facility';
  createdAt?: unknown;
}

function sanitizeId(raw: string, maxLen = 128): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : `id-${Date.now()}`;
}

function sanitizePlate(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9\- ]/g, '')
    .trim()
    .slice(0, 16);
  return cleaned.length >= 2 ? cleaned : 'EV-842K';
}

export async function signInWithGooglePopup() {
  return signInWithPopup(auth, googleAuthProvider);
}

export async function signOutFirebase() {
  return signOut(auth);
}

export async function ensureFirestoreUserProfile(
  user: User,
  overrides?: Partial<FirestoreUserProfile>,
): Promise<FirestoreUserProfile> {
  const uid = sanitizeId(user.uid, 128);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    const displayName = (
      overrides?.displayName ||
      user.displayName ||
      user.email?.split('@')[0] ||
      'PARKX Driver'
    )
      .trim()
      .slice(0, 80);
    const email = (user.email || 'driver@parkx.io').trim().slice(0, 160);
    const vehicleModel = (overrides?.vehicleModel || 'Electric Sedan')
      .trim()
      .slice(0, 64);
    const vehiclePlate = sanitizePlate(overrides?.vehiclePlate || 'EV-842K');
    const preferredFacilityId = sanitizeId(
      overrides?.preferredFacilityId || 'central-tower',
      64,
    );

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName,
        email,
        vehicleModel,
        vehiclePlate,
        evCapable: overrides?.evCapable ?? true,
        preferredFacilityId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        payload.photoUrl = user.photoURL.slice(0, 512);
      }
      if (overrides?.phone) {
        payload.phone = overrides.phone.trim().slice(0, 32);
      }

      await setDoc(ref, payload);
      return {
        uid,
        displayName,
        email,
        photoUrl: user.photoURL ?? undefined,
        phone: overrides?.phone,
        vehicleModel,
        vehiclePlate,
        evCapable: overrides?.evCapable ?? true,
        preferredFacilityId,
      };
    }

    const existing = snap.data() as FirestoreUserProfile;
    return {
      uid: existing.uid,
      displayName: existing.displayName,
      email: existing.email,
      photoUrl: existing.photoUrl,
      phone: existing.phone,
      vehicleModel: existing.vehicleModel,
      vehiclePlate: existing.vehiclePlate,
      evCapable: existing.evCapable,
      preferredFacilityId: existing.preferredFacilityId,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateFirestoreUserProfile(
  uid: string,
  updates: Partial<{
    displayName: string;
    phone: string;
    vehicleModel: string;
    vehiclePlate: string;
    evCapable: boolean;
    preferredFacilityId: string;
  }>,
): Promise<void> {
  const safeUid = sanitizeId(uid, 128);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.displayName === 'string' && updates.displayName.trim()) {
    payload.displayName = updates.displayName.trim().slice(0, 80);
  }
  if (typeof updates.phone === 'string') {
    payload.phone = updates.phone.trim().slice(0, 32);
  }
  if (typeof updates.vehicleModel === 'string' && updates.vehicleModel.trim()) {
    payload.vehicleModel = updates.vehicleModel.trim().slice(0, 64);
  }
  if (typeof updates.vehiclePlate === 'string' && updates.vehiclePlate.trim()) {
    payload.vehiclePlate = sanitizePlate(updates.vehiclePlate);
  }
  if (typeof updates.evCapable === 'boolean') {
    payload.evCapable = updates.evCapable;
  }
  if (
    typeof updates.preferredFacilityId === 'string' &&
    updates.preferredFacilityId.trim()
  ) {
    payload.preferredFacilityId = sanitizeId(updates.preferredFacilityId, 64);
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function savePlaceToFirestore(
  uid: string,
  place: {
    id: string;
    title: string;
    address?: string;
    mapsUri: string;
    source: 'google_maps' | 'parkx_facility';
  },
): Promise<void> {
  const safeUid = sanitizeId(uid, 128);
  const safePlaceId = sanitizeId(place.id, 128);
  const path = `users/${safeUid}/savedPlaces/${safePlaceId}`;
  const ref = doc(db, 'users', safeUid, 'savedPlaces', safePlaceId);

  const payload: Record<string, unknown> = {
    id: safePlaceId,
    userId: safeUid,
    title: place.title.trim().slice(0, 120) || 'Parking Location',
    mapsUri: place.mapsUri.trim().slice(0, 512),
    source: place.source,
    createdAt: serverTimestamp(),
  };
  if (place.address && place.address.trim()) {
    payload.address = place.address.trim().slice(0, 240);
  }

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeSavedPlaceFromFirestore(
  uid: string,
  placeId: string,
): Promise<void> {
  const safeUid = sanitizeId(uid, 128);
  const safePlaceId = sanitizeId(placeId, 128);
  const path = `users/${safeUid}/savedPlaces/${safePlaceId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'savedPlaces', safePlaceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncReservationToFirestore(
  uid: string,
  reservation: ReservationRecord,
): Promise<void> {
  const safeUid = sanitizeId(uid, 128);
  const safeId = sanitizeId(reservation.id, 64);
  const path = `reservations/${safeId}`;
  const ref = doc(db, 'reservations', safeId);

  try {
    await setDoc(ref, {
      id: safeId,
      ownerUid: safeUid,
      customerName: reservation.customerName.trim().slice(0, 80) || 'PARKX Driver',
      vehiclePlate: sanitizePlate(reservation.vehiclePlate),
      facilityId: sanitizeId(reservation.facilityId, 64),
      facilityName: reservation.facilityName.trim().slice(0, 120),
      levelId: reservation.levelId.trim().slice(0, 16),
      levelLabel: reservation.levelLabel.trim().slice(0, 32),
      slotId: sanitizeId(reservation.slotId, 64),
      slotCode: reservation.slotCode.trim().slice(0, 24),
      reservationDate: reservation.reservationDate.slice(0, 10),
      startTime: reservation.startTime.slice(0, 5),
      endTime: reservation.endTime.slice(0, 5),
      durationHours: Math.max(0.5, Math.min(24, Number(reservation.durationHours) || 2)),
      totalAmount: Math.max(0, Math.min(10000, Number(reservation.totalAmount) || 0)),
      status: 'Confirmed',
      qrToken: reservation.qrToken.slice(0, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReservationStatusInFirestore(
  reservationId: string,
  status: 'Parked' | 'Cancelled',
): Promise<void> {
  const safeId = sanitizeId(reservationId, 64);
  const path = `reservations/${safeId}`;
  const ref = doc(db, 'reservations', safeId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const current = snap.data() as { status?: string };
    if (current.status !== 'Confirmed') return;

    await updateDoc(ref, {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeDriverFirestore(
  uid: string,
  handlers: {
    onProfile: (profile: FirestoreUserProfile | null) => void;
    onSavedPlaces: (places: SavedPlaceRecord[]) => void;
    onError?: (error: Error) => void;
  },
): () => void {
  const safeUid = sanitizeId(uid, 128);
  const profilePath = `users/${safeUid}`;
  const placesPath = `users/${safeUid}/savedPlaces`;

  const unsubProfile = onSnapshot(
    doc(db, 'users', safeUid),
    (snapshot) => {
      if (snapshot.exists()) {
        handlers.onProfile(snapshot.data() as FirestoreUserProfile);
      } else {
        handlers.onProfile(null);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, profilePath);
      } catch (wrapped) {
        handlers.onError?.(wrapped as Error);
      }
    },
  );

  const placesQuery = query(
    collection(db, 'users', safeUid, 'savedPlaces'),
    where('userId', '==', safeUid),
  );

  const unsubPlaces = onSnapshot(
    placesQuery,
    (snapshot) => {
      const items: SavedPlaceRecord[] = [];
      snapshot.forEach((docSnap) => {
        items.push(docSnap.data() as SavedPlaceRecord);
      });
      handlers.onSavedPlaces(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, placesPath);
      } catch (wrapped) {
        handlers.onError?.(wrapped as Error);
      }
    },
  );

  return () => {
    unsubProfile();
    unsubPlaces();
  };
}
