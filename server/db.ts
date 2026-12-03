import crypto from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PARKING_LEVELS } from '../src/data/parkingData.ts';

const DB_PATH =
  process.env.PARKX_DB_PATH || path.resolve(process.cwd(), 'parkx.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      phone TEXT DEFAULT '',
      vehicle_model TEXT DEFAULT 'Electric Sedan',
      vehicle_plate TEXT DEFAULT 'EV-842K',
      ev_capable INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER,
      role TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS facilities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      base_rate REAL NOT NULL,
      ev_surcharge REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open · 24/7',
      total_levels INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS slots (
      id TEXT PRIMARY KEY,
      facility_id TEXT NOT NULL,
      level_id TEXT NOT NULL,
      level_label TEXT NOT NULL,
      slot_code TEXT NOT NULL,
      row_side TEXT NOT NULL,
      slot_index INTEGER NOT NULL,
      slot_type TEXT NOT NULL,
      ev_power TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'available',
      distance_meters INTEGER NOT NULL,
      maneuver TEXT NOT NULL,
      maneuver_distance TEXT NOT NULL,
      FOREIGN KEY (facility_id) REFERENCES facilities(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      vehicle_plate TEXT NOT NULL,
      facility_id TEXT NOT NULL,
      facility_name TEXT NOT NULL,
      level_id TEXT NOT NULL,
      level_label TEXT NOT NULL,
      slot_id TEXT NOT NULL,
      slot_code TEXT NOT NULL,
      reservation_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      duration_hours REAL NOT NULL,
      total_amount REAL NOT NULL,
      status TEXT NOT NULL,
      qr_token TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (facility_id) REFERENCES facilities(id)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      reservation_id TEXT NOT NULL,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      amount REAL NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL,
      paid_at TEXT NOT NULL,
      FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE
    );
  `);
  seedInitialData();
  seedCentralGarageLevels();
}

function seedCentralGarageLevels(): void {
  db.prepare('UPDATE facilities SET total_levels = ? WHERE id = ?').run(
    PARKING_LEVELS.length,
    'central-tower',
  );

  const countForLevel = db.prepare(
    'SELECT COUNT(*) AS count FROM slots WHERE facility_id = ? AND level_id = ?',
  );
  const insertSlot = db.prepare(`
    INSERT OR IGNORE INTO slots (
      id, facility_id, level_id, level_label, slot_code, row_side,
      slot_index, slot_type, ev_power, status, distance_meters, maneuver, maneuver_distance
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const level of PARKING_LEVELS) {
    db.prepare(
      'UPDATE slots SET level_label = ? WHERE facility_id = ? AND level_id = ?',
    ).run(level.label, 'central-tower', level.id);
    db.prepare(
      'UPDATE reservations SET level_label = ? WHERE facility_id = ? AND level_id = ?',
    ).run(level.label, 'central-tower', level.id);

    const existing = countForLevel.get('central-tower', level.id) as {
      count: number;
    };
    for (let index = existing.count + 1; index <= level.capacity; index += 1) {
      const code = `${level.slotPrefix}-${String(index).padStart(3, '0')}`;
      const evPower =
        index % 10 === 0 ? (index % 20 === 0 ? '22 kW AC' : '11 kW AC') : '';
      const status =
        index % 23 === 0
          ? 'reserved'
          : index % 4 === 0
            ? 'occupied'
            : 'available';
      insertSlot.run(
        `central-${code}`,
        'central-tower',
        level.id,
        level.label,
        code,
        index % 2 === 0 ? 'Right' : 'Left',
        Math.floor((index - 1) / 2),
        evPower ? 'EV Charging' : index % 19 === 0 ? 'Wide Access' : 'Standard Covered',
        evPower,
        status,
        Math.abs(level.floorNumber) * 120 + index * 2,
        index % 2 === 0 ? 'Keep right at the next aisle' : 'Follow the blue route arrows',
        `${Math.abs(level.floorNumber) * 35 + index}m`,
      );
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function calculatePricingQuote(params: {
  baseRate: number;
  evSurcharge: number;
  hours: number;
  isEvSlot: boolean;
  startHour: number;
}) {
  const hours = Math.max(0.5, Math.min(24, Number(params.hours) || 1));
  const isPeak = params.startHour >= 8 && params.startHour <= 19;
  const peakMultiplier = isPeak ? 1.15 : 1.0;
  const baseFee = Number((params.baseRate * hours * peakMultiplier).toFixed(2));
  const evFee = params.isEvSlot ? Number((params.evSurcharge * hours).toFixed(2)) : 0;
  const serviceFee = 0.75;
  const total = Number((baseFee + evFee + serviceFee).toFixed(2));
  return {
    hours,
    isPeak,
    peakMultiplier,
    baseFee,
    evFee,
    serviceFee,
    total,
  };
}

function seedInitialData(): void {
  const facilityCount = db
    .prepare('SELECT COUNT(*) AS count FROM facilities')
    .get() as { count: number };

  if (facilityCount.count === 0) {
    const insertFacility = db.prepare(`
      INSERT INTO facilities (id, name, address, base_rate, ev_surcharge, status, total_levels)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertFacility.run(
      'central-tower',
      'Central Parking Tower',
      '120 Civic Plaza, Downtown',
      4.5,
      1.5,
      'Open · 24/7',
      3,
    );
    insertFacility.run(
      'metro-west',
      'Metro West Garage',
      '480 Market Ave, Midtown',
      3.75,
      1.25,
      'Open · 24/7',
      2,
    );
    insertFacility.run(
      'harbor-tech',
      'Harbor Tech Deck',
      '85 Pier Blvd, Waterfront',
      5.25,
      1.75,
      'Open · 06:00–23:30',
      2,
    );
  }

  const slotCount = db
    .prepare('SELECT COUNT(*) AS count FROM slots')
    .get() as { count: number };

  if (slotCount.count === 0) {
    const insertSlot = db.prepare(`
      INSERT INTO slots (
        id, facility_id, level_id, level_label, slot_code, row_side,
        slot_index, slot_type, ev_power, status, distance_meters, maneuver, maneuver_distance
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const centralSlots: Array<[string, string, string, string, string, number, string, string, string, number, string, string]> = [
      // Level 1 Left (P1-01 to P1-08)
      ['central-P1-01', 'L1', 'Level 1', 'P1-01', 'Left', 0, 'Standard Covered', '', 'occupied', 110, 'Turn left ahead', '25m'],
      ['central-P1-02', 'L1', 'Level 1', 'P1-02', 'Left', 1, 'Standard Covered', '', 'available', 125, 'Turn left ahead', '30m'],
      ['central-P1-03', 'L1', 'Level 1', 'P1-03', 'Left', 2, 'Standard Covered', '', 'occupied', 140, 'Turn left ahead', '35m'],
      ['central-P1-04', 'L1', 'Level 1', 'P1-04', 'Left', 3, 'EV Charging', '11 kW AC', 'available', 155, 'Turn left ahead', '40m'],
      ['central-P1-05', 'L1', 'Level 1', 'P1-05', 'Left', 4, 'Standard Covered', '', 'occupied', 170, 'Continue straight', '55m'],
      ['central-P1-06', 'L1', 'Level 1', 'P1-06', 'Left', 5, 'Standard Covered', '', 'occupied', 185, 'Continue straight', '60m'],
      ['central-P1-07', 'L1', 'Level 1', 'P1-07', 'Left', 6, 'Wide Access', '', 'available', 190, 'Turn left in 20m', '20m'],
      ['central-P1-08', 'L1', 'Level 1', 'P1-08', 'Left', 7, 'EV Ready · Covered', '22 kW AC', 'reserved', 200, 'Turn left in 20m', '20m'],
      // Level 1 Right (P1-09 to P1-16)
      ['central-P1-09', 'L1', 'Level 1', 'P1-09', 'Right', 0, 'Standard Covered', '', 'occupied', 115, 'Turn right ahead', '25m'],
      ['central-P1-10', 'L1', 'Level 1', 'P1-10', 'Right', 1, 'Standard Covered', '', 'available', 130, 'Turn right ahead', '30m'],
      ['central-P1-11', 'L1', 'Level 1', 'P1-11', 'Right', 2, 'EV Charging', '22 kW AC', 'available', 150, 'Turn right ahead', '35m'],
      ['central-P1-12', 'L1', 'Level 1', 'P1-12', 'Right', 3, 'Standard Covered', '', 'occupied', 165, 'Turn right ahead', '40m'],
      ['central-P1-13', 'L1', 'Level 1', 'P1-13', 'Right', 4, 'Standard Covered', '', 'occupied', 180, 'Turn right ahead', '45m'],
      ['central-P1-14', 'L1', 'Level 1', 'P1-14', 'Right', 5, 'EV Ready · Covered', '22 kW AC', 'available', 195, 'Turn right in 20m', '20m'],
      ['central-P1-15', 'L1', 'Level 1', 'P1-15', 'Right', 6, 'Standard Covered', '', 'available', 210, 'Continue past Bay 14', '55m'],
      ['central-P1-16', 'L1', 'Level 1', 'P1-16', 'Right', 7, 'Wide Access', '', 'occupied', 225, 'Continue to end lane', '65m'],
      // Level 2
      ['central-P2-01', 'L2', 'Level 2', 'P2-01', 'Left', 1, 'EV Charging', '22 kW AC', 'available', 310, 'Proceed up East Ramp', '120m'],
      ['central-P2-02', 'L2', 'Level 2', 'P2-02', 'Left', 3, 'Standard Covered', '', 'available', 330, 'Proceed up East Ramp', '135m'],
      ['central-P2-03', 'L2', 'Level 2', 'P2-03', 'Right', 4, 'Standard Covered', '', 'available', 350, 'Proceed up East Ramp', '145m'],
      ['central-P2-04', 'L2', 'Level 2', 'P2-04', 'Right', 6, 'EV Ready · Covered', '11 kW AC', 'available', 375, 'Proceed up East Ramp', '160m'],
      // Level B1
      ['central-B1-01', 'B1', 'Level B1', 'B1-01', 'Left', 2, 'Valet Express', '', 'available', 260, 'Descend South Ramp', '90m'],
      ['central-B1-02', 'B1', 'Level B1', 'B1-02', 'Right', 5, 'EV Fast Charge', '50 kW DC', 'available', 295, 'Descend South Ramp', '110m'],
    ];

    for (const s of centralSlots) {
      insertSlot.run(s[0], 'central-tower', s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], s[10], s[11]);
    }

    const secondarySlots: Array<[string, string, string, string, string, string, number, string, string, string, number, string, string]> = [
      ['metro-M1-01', 'metro-west', 'L1', 'Level 1', 'M1-01', 'Left', 1, 'Standard Covered', '', 'available', 180, 'Turn left into Lane A', '45m'],
      ['metro-M1-02', 'metro-west', 'L1', 'Level 1', 'M1-02', 'Right', 4, 'EV Charging', '11 kW AC', 'available', 210, 'Turn right into Lane B', '50m'],
      ['metro-M2-01', 'metro-west', 'L2', 'Level 2', 'M2-01', 'Left', 2, 'Wide Access', '', 'available', 290, 'Proceed up West Spiral', '110m'],
      ['harbor-H1-01', 'harbor-tech', 'L1', 'Level 1', 'H1-01', 'Right', 3, 'EV Fast Charge', '50 kW DC', 'available', 160, 'Turn right at Pier Gate', '35m'],
      ['harbor-B1-01', 'harbor-tech', 'B1', 'Level B1', 'HB-01', 'Left', 5, 'Standard Covered', '', 'available', 240, 'Descend North Ramp', '80m'],
    ];

    for (const s of secondarySlots) {
      insertSlot.run(...s);
    }
  }

  const resCount = db
    .prepare('SELECT COUNT(*) AS count FROM reservations')
    .get() as { count: number };

  if (resCount.count === 0) {
    const today = new Date().toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO reservations (
        id, user_id, customer_name, vehicle_plate, facility_id, facility_name,
        level_id, level_label, slot_id, slot_code, reservation_date,
        start_time, end_time, duration_hours, total_amount, status, qr_token, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'PKX-4821',
      null,
      'Alex Rivera',
      'EV-842K',
      'central-tower',
      'Central Parking Tower',
      'L1',
      'Level 1',
      'central-P1-08',
      'P1-08',
      today,
      '20:00',
      '22:00',
      2.0,
      12.75,
      'Confirmed',
      'PARKX:PKX-4821:central-tower:P1-08',
      new Date().toISOString(),
    );

    db.prepare(`
      INSERT INTO payments (id, reservation_id, user_id, customer_name, amount, method, status, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'PAY-9041',
      'PKX-4821',
      null,
      'Alex Rivera',
      12.75,
      'PARKX Wallet · Visa •••• 4242',
      'Paid',
      new Date().toISOString(),
    );
  }
}
