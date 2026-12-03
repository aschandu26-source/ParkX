export type DockTab =
  | 'home'
  | 'map'
  | 'parking'
  | 'reservations'
  | 'payments'
  | 'camera'
  | 'settings';

export type GearPosition = 'P' | 'R' | 'N' | 'D';
export type VehicleMode = 'EV' | 'Normal';
export type VehicleCategory =
  | 'electric'
  | 'hatchback'
  | 'sedan'
  | 'suv'
  | 'offroad'
  | 'luxury'
  | 'sports';

export interface ParkingLevelConfig {
  id: string;
  label: string;
  capacity: number;
  slotPrefix: string;
  floorNumber: number;
  accent: number;
}

export const PARKING_LEVELS: ParkingLevelConfig[] = [
  { id: 'B1', label: 'Basement Level B1', capacity: 120, slotPrefix: 'B1', floorNumber: -1, accent: 0x60a5fa },
  { id: 'B2', label: 'Basement Level B2', capacity: 100, slotPrefix: 'B2', floorNumber: -2, accent: 0xa78bfa },
  { id: 'B3', label: 'Basement Level B3', capacity: 90, slotPrefix: 'B3', floorNumber: -3, accent: 0xfbbf24 },
  { id: 'G', label: 'Ground Level G', capacity: 80, slotPrefix: 'G', floorNumber: 0, accent: 0x34d399 },
  { id: 'L1', label: 'First Floor L1', capacity: 110, slotPrefix: 'P1', floorNumber: 1, accent: 0x2f80ff },
  { id: 'L2', label: 'Second Floor L2', capacity: 100, slotPrefix: 'P2', floorNumber: 2, accent: 0xf472b6 },
];

export interface DemoScene {
  id: number;
  code: string;
  title: string;
  subtitle: string;
  speedKmh: number;
  distanceMeters: number;
  etaText: string;
  gear: GearPosition;
  instruction: string;
  routeStyle: 'straight' | 'enter' | 'turn-left' | 'bay-approach' | 'reverse' | 'parked';
  clearances: {
    front: number;
    rear: number;
    left: number;
    right: number;
  };
}

export interface FacilitySummary {
  id: string;
  name: string;
  address: string;
  baseRate: number;
  evSurcharge: number;
  status: string;
  totalLevels: number;
  totalSlots: number;
  availableSlots: number;
  reservedSlots: number;
  occupiedSlots: number;
}

export interface ParkingSlot {
  id: string;
  facilityId: string;
  levelId: string;
  levelLabel: string;
  slotCode: string;
  row: 'Left' | 'Right';
  slotIndex: number;
  type: string;
  evPower?: string;
  status: 'available' | 'reserved' | 'occupied' | 'maintenance';
  distanceMeters: number;
  maneuver: string;
  maneuverDistance: string;
}

export interface ParkingLevelStats {
  levelId: string;
  total: number;
  available: number;
  occupied: number;
  reserved: number;
  evCharging: number;
  availableEvCharging: number;
  occupancyPercent: number;
}

export function getParkingLevelStats(
  slots: ParkingSlot[],
  levelId: string,
): ParkingLevelStats {
  const levelSlots = slots.filter((slot) => slot.levelId === levelId);
  const total = levelSlots.length;
  const available = levelSlots.filter((slot) => slot.status === 'available').length;
  const occupied = levelSlots.filter((slot) => slot.status === 'occupied').length;
  const reserved = levelSlots.filter((slot) => slot.status === 'reserved').length;
  const evChargingSlots = levelSlots.filter((slot) => Boolean(slot.evPower));
  return {
    levelId,
    total,
    available,
    occupied,
    reserved,
    evCharging: evChargingSlots.length,
    availableEvCharging: evChargingSlots.filter((slot) => slot.status === 'available').length,
    occupancyPercent: total === 0 ? 0 : Math.round(((occupied + reserved) / total) * 100),
  };
}

export interface ReservationRecord {
  id: string;
  customerName: string;
  vehiclePlate: string;
  facilityId: string;
  facilityName: string;
  levelId: string;
  levelLabel: string;
  slotId: string;
  slotCode: string;
  reservationDate: string;
  startTime: string;
  endTime: string;
  durationHours: number;
  totalAmount: number;
  status: 'Confirmed' | 'Parked' | 'Cancelled';
  qrToken: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  reservationId: string;
  customerName: string;
  amount: number;
  method: string;
  status: string;
  paidAt: string;
}

export interface CustomerProfile {
  id: number;
  name: string;
  email: string;
  phone: string;
  vehicleModel: string;
  vehiclePlate: string;
  evCapable: boolean;
  createdAt: string;
}

export const DEMO_SCENES: DemoScene[] = [
  {
    id: 1,
    code: 'SCENE 1',
    title: 'Approaching Facility',
    subtitle: '3D vehicle approach toward Central Parking Tower',
    speedKmh: 10,
    distanceMeters: 200,
    etaText: '3 minutes',
    gear: 'D',
    instruction: 'Proceed toward facility main gate',
    routeStyle: 'straight',
    clearances: { front: 4.2, rear: 3.8, left: 1.6, right: 1.6 },
  },
  {
    id: 2,
    code: 'SCENE 2',
    title: 'Entering Parking Garage',
    subtitle: 'WELCOME TO PARKX · LEVEL 1 ENTRY',
    speedKmh: 8,
    distanceMeters: 140,
    etaText: '2 minutes',
    gear: 'D',
    instruction: 'WELCOME TO PARKX · Enter Level 1',
    routeStyle: 'enter',
    clearances: { front: 3.1, rear: 2.9, left: 1.1, right: 1.1 },
  },
  {
    id: 3,
    code: 'SCENE 3',
    title: 'Navigating Through Garage',
    subtitle: 'Guided indoor lane progression',
    speedKmh: 9,
    distanceMeters: 60,
    etaText: '1 minute',
    gear: 'D',
    instruction: 'TURN LEFT IN 20m',
    routeStyle: 'turn-left',
    clearances: { front: 2.6, rear: 2.8, left: 0.9, right: 1.2 },
  },
  {
    id: 4,
    code: 'SCENE 4',
    title: 'Approaching Parking Space',
    subtitle: 'DESTINATION APPROACHING · ALIGNING FOR BAY',
    speedKmh: 5,
    distanceMeters: 5,
    etaText: '20 sec',
    gear: 'D',
    instruction: 'DESTINATION APPROACHING · 5m REMAINING',
    routeStyle: 'bay-approach',
    clearances: { front: 1.9, rear: 2.4, left: 0.7, right: 0.8 },
  },
  {
    id: 5,
    code: 'SCENE 5',
    title: 'Parking Assistance',
    subtitle: '3D reverse assist & ultrasonic alignment',
    speedKmh: 3,
    distanceMeters: 2,
    etaText: '10 sec',
    gear: 'R',
    instruction: 'Reverse smoothly into assigned bay',
    routeStyle: 'reverse',
    clearances: { front: 2.2, rear: 0.6, left: 0.5, right: 0.5 },
  },
  {
    id: 6,
    code: 'SCENE 6',
    title: 'Parking Completed',
    subtitle: 'RESERVATION CONFIRMED',
    speedKmh: 0,
    distanceMeters: 0,
    etaText: 'Arrived',
    gear: 'P',
    instruction: 'PARKING COMPLETED · RESERVATION CONFIRMED',
    routeStyle: 'parked',
    clearances: { front: 1.5, rear: 0.4, left: 0.5, right: 0.5 },
  },
];
