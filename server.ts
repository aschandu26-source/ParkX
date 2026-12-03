import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  calculatePricingQuote,
  db,
  hashPassword,
  initDatabase,
  verifyPassword,
} from './server/db.ts';
import { PARKING_LEVELS } from './src/data/parkingData.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';

initDatabase();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthSession {
  token: string;
  userId: number | null;
  role: 'customer' | 'admin';
  expiresAt: number;
}

interface AuthenticatedRequest extends Request {
  auth?: AuthSession;
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

async function upsertFirebaseCustomer(params: {
  email: string;
  name?: string;
}): Promise<number> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(normalizedEmail) as { id: number } | undefined;

  if (existing) {
    return existing.id;
  }

  const displayName =
    params.name?.trim() || normalizedEmail.split('@')[0] || 'PARKX Driver';
  const passwordHash = hashPassword(crypto.randomBytes(24).toString('hex'));
  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, phone, vehicle_model, vehicle_plate, ev_capable, created_at)
       VALUES (?, ?, ?, '', 'Electric Sedan', 'EV-842K', 1, ?)`,
    )
    .run(displayName, normalizedEmail, passwordHash, new Date().toISOString());
  return Number(result.lastInsertRowid);
}

async function resolveSession(req: Request): Promise<AuthSession | null> {
  const token = getBearerToken(req);
  if (!token) return null;

  const row = db
    .prepare(
      'SELECT token, user_id, role, expires_at FROM sessions WHERE token = ?',
    )
    .get(token) as
    | { token: string; user_id: number | null; role: string; expires_at: number }
    | undefined;

  if (row) {
    if (Date.now() > row.expires_at) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }
    return {
      token: row.token,
      userId: row.user_id,
      role: row.role === 'admin' ? 'admin' : 'customer',
      expiresAt: row.expires_at,
    };
  }

  // Fallback: verify Firebase ID token (stateless, zero IAM required)
  if (token.includes('.')) {
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      if (decoded.email) {
        const userId = await upsertFirebaseCustomer({
          email: decoded.email,
          name: decoded.name,
        });
        return {
          token,
          userId,
          role: 'customer',
          expiresAt: (decoded.exp ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

function createSession(
  userId: number | null,
  role: 'customer' | 'admin',
): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  db.prepare(
    'INSERT INTO sessions (token, user_id, role, expires_at) VALUES (?, ?, ?, ?)',
  ).run(token, userId, role, expiresAt);
  return token;
}

async function requireCustomer(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const session = await resolveSession(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  req.auth = session;
  next();
}

async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const session = await resolveSession(req);
  if (!session || session.role !== 'admin') {
    res.status(403).json({ error: 'Administrator authorization required' });
    return;
  }
  req.auth = session;
  next();
}

function sanitizeUser(row: {
  id: number;
  name: string;
  email: string;
  phone: string;
  vehicle_model: string;
  vehicle_plate: string;
  ev_capable: number;
  created_at: string;
}) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    vehicleModel: row.vehicle_model,
    vehiclePlate: row.vehicle_plate,
    evCapable: Boolean(row.ev_capable),
    createdAt: row.created_at,
  };
}

function parseTimeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map((n) => Number(n));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function addMinutesToTime(timeStr: string, minutesToAdd: number): string {
  const total = (parseTimeToMinutes(timeStr) + Math.round(minutesToAdd)) % (24 * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'parkx-api', timestamp: new Date().toISOString() });
  });

  // --- Customer Auth & Profile ---
  app.post('/api/auth/register', (req, res) => {
    const {
      name,
      email,
      password,
      phone = '',
      vehicleModel = 'Electric Sedan',
      vehiclePlate = 'EV-101X',
      evCapable = true,
    } = req.body ?? {};

    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      name.trim().length < 2 ||
      !email.includes('@') ||
      password.length < 6
    ) {
      res.status(400).json({
        error: 'Valid name, email, and password (min 6 characters) are required.',
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(normalizedEmail);

    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const createdAt = new Date().toISOString();

    const result = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, phone, vehicle_model, vehicle_plate, ev_capable, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        name.trim(),
        normalizedEmail,
        passwordHash,
        String(phone).trim(),
        String(vehicleModel).trim() || 'Electric Sedan',
        String(vehiclePlate).trim().toUpperCase() || 'EV-101X',
        evCapable ? 1 : 0,
        createdAt,
      );

    const userId = Number(result.lastInsertRowid);
    const token = createSession(userId, 'customer');
    const userRow = db
      .prepare(
        'SELECT id, name, email, phone, vehicle_model, vehicle_plate, ev_capable, created_at FROM users WHERE id = ?',
      )
      .get(userId) as Parameters<typeof sanitizeUser>[0];

    res.status(201).json({ token, user: sanitizeUser(userRow) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const row = db
      .prepare(
        'SELECT id, name, email, password_hash, phone, vehicle_model, vehicle_plate, ev_capable, created_at FROM users WHERE email = ?',
      )
      .get(normalizedEmail) as
      | (Parameters<typeof sanitizeUser>[0] & { password_hash: string })
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = createSession(row.id, 'customer');
    res.json({ token, user: sanitizeUser(row) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getBearerToken(req);
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireCustomer, (req: AuthenticatedRequest, res) => {
    if (req.auth?.role === 'admin') {
      res.json({ role: 'admin', user: null });
      return;
    }
    const userRow = db
      .prepare(
        'SELECT id, name, email, phone, vehicle_model, vehicle_plate, ev_capable, created_at FROM users WHERE id = ?',
      )
      .get(req.auth?.userId ?? -1) as Parameters<typeof sanitizeUser>[0] | undefined;

    if (!userRow) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ role: 'customer', user: sanitizeUser(userRow) });
  });

  app.put('/api/profile', requireCustomer, (req: AuthenticatedRequest, res) => {
    if (!req.auth?.userId) {
      res.status(400).json({ error: 'Customer session required.' });
      return;
    }
    const { name, phone, vehicleModel, vehiclePlate, evCapable } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Valid name is required.' });
      return;
    }

    db.prepare(
      `UPDATE users
       SET name = ?, phone = ?, vehicle_model = ?, vehicle_plate = ?, ev_capable = ?
       WHERE id = ?`,
    ).run(
      name.trim(),
      String(phone ?? '').trim(),
      String(vehicleModel ?? 'Electric Sedan').trim(),
      String(vehiclePlate ?? 'EV-842K').trim().toUpperCase(),
      evCapable ? 1 : 0,
      req.auth.userId,
    );

    const updated = db
      .prepare(
        'SELECT id, name, email, phone, vehicle_model, vehicle_plate, ev_capable, created_at FROM users WHERE id = ?',
      )
      .get(req.auth.userId) as Parameters<typeof sanitizeUser>[0];

    res.json({ user: sanitizeUser(updated) });
  });

  // --- Admin Auth (Env Passcode or One-Time First-Run Claim) ---
  app.get('/api/auth/admin-status', (_req, res) => {
    const envConfigured = Boolean(
      process.env.PARKX_ADMIN_PASSCODE &&
        process.env.PARKX_ADMIN_PASSCODE.trim().length > 0,
    );
    const claimedRow = db
      .prepare("SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'")
      .get() as { value: string } | undefined;

    res.json({
      configured: envConfigured,
      claimed: Boolean(claimedRow),
    });
  });

  app.post('/api/auth/claim-admin', (req, res) => {
    const envPasscode = process.env.PARKX_ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.status(403).json({
        error: 'Admin passcode is already managed via server environment.',
      });
      return;
    }

    const existing = db
      .prepare("SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'")
      .get();
    if (existing) {
      res.status(409).json({ error: 'Admin passcode has already been claimed.' });
      return;
    }

    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.length < 6) {
      res.status(400).json({
        error: 'Choose an admin passcode of at least 6 characters.',
      });
      return;
    }

    const hashed = hashPassword(passcode);
    db.prepare(
      "INSERT INTO app_settings (key, value) VALUES ('admin_passcode_hash', ?)",
    ).run(hashed);

    const token = createSession(null, 'admin');
    res.status(201).json({ token, role: 'admin' });
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.length === 0) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }

    const envPasscode = process.env.PARKX_ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!valid) {
        res.status(401).json({ error: 'Invalid administrator passcode.' });
        return;
      }
      const token = createSession(null, 'admin');
      res.json({ token, role: 'admin' });
      return;
    }

    const claimedRow = db
      .prepare("SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'")
      .get() as { value: string } | undefined;

    if (!claimedRow) {
      res.status(409).json({
        error: 'Admin passcode has not been claimed yet.',
      });
      return;
    }

    if (!verifyPassword(passcode, claimedRow.value)) {
      res.status(401).json({ error: 'Invalid administrator passcode.' });
      return;
    }

    const token = createSession(null, 'admin');
    res.json({ token, role: 'admin' });
  });

  // --- Facilities, Levels & Slots ---
  app.get('/api/facilities', (_req, res) => {
    const facilities = db.prepare('SELECT * FROM facilities').all() as Array<{
      id: string;
      name: string;
      address: string;
      base_rate: number;
      ev_surcharge: number;
      status: string;
      total_levels: number;
    }>;

    const countsStmt = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
        SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS reserved,
        SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) AS occupied
      FROM slots
      WHERE facility_id = ?
    `);

    const enriched = facilities.map((f) => {
      const counts = countsStmt.get(f.id) as {
        total: number;
        available: number;
        reserved: number;
        occupied: number;
      };
      return {
        id: f.id,
        name: f.name,
        address: f.address,
        baseRate: f.base_rate,
        evSurcharge: f.ev_surcharge,
        status: f.status,
        totalLevels: f.total_levels,
        totalSlots: counts.total ?? 0,
        availableSlots: counts.available ?? 0,
        reservedSlots: counts.reserved ?? 0,
        occupiedSlots: counts.occupied ?? 0,
      };
    });

    res.json({ facilities: enriched });
  });

  app.get('/api/facilities/:id/slots', (req, res) => {
    const facilityId = req.params.id;
    const levelId =
      typeof req.query.levelId === 'string' ? req.query.levelId : undefined;

    if (levelId && !PARKING_LEVELS.some((level) => level.id === levelId)) {
      res.status(400).json({ error: `Invalid parking level: ${levelId}.` });
      return;
    }

    const rows = levelId
      ? (db
          .prepare(
            'SELECT * FROM slots WHERE facility_id = ? AND level_id = ? ORDER BY row_side, slot_index',
          )
          .all(facilityId, levelId) as Array<Record<string, unknown>>)
      : (db
          .prepare(
            'SELECT * FROM slots WHERE facility_id = ? ORDER BY level_id, row_side, slot_index',
          )
          .all(facilityId) as Array<Record<string, unknown>>);

    res.json({
      slots: rows.map((s) => ({
        id: s.id,
        facilityId: s.facility_id,
        levelId: s.level_id,
        levelLabel: s.level_label,
        slotCode: s.slot_code,
        row: s.row_side,
        slotIndex: s.slot_index,
        type: s.slot_type,
        evPower: s.ev_power || undefined,
        status: s.status,
        distanceMeters: s.distance_meters,
        maneuver: s.maneuver,
        maneuverDistance: s.maneuver_distance,
      })),
    });
  });

  // --- Dynamic Pricing Quote ---
  app.post('/api/pricing/quote', (req, res) => {
    const { facilityId, slotId, hours = 2, startTime = '20:00' } = req.body ?? {};
    const facility = db
      .prepare('SELECT base_rate, ev_surcharge FROM facilities WHERE id = ?')
      .get(String(facilityId ?? 'central-tower')) as
      | { base_rate: number; ev_surcharge: number }
      | undefined;

    if (!facility) {
      res.status(404).json({ error: 'Facility not found.' });
      return;
    }

    const slot = slotId
      ? (db
          .prepare('SELECT ev_power FROM slots WHERE id = ?')
          .get(String(slotId)) as { ev_power: string } | undefined)
      : undefined;

    const startHour = Number(String(startTime).split(':')[0]) || 12;
    const quote = calculatePricingQuote({
      baseRate: facility.base_rate,
      evSurcharge: facility.ev_surcharge,
      hours: Number(hours),
      isEvSlot: Boolean(slot?.ev_power),
      startHour,
    });

    res.json({ quote });
  });

  // --- Reservations & Simulated Payments ---
  app.get('/api/reservations', async (req, res) => {
    const session = await resolveSession(req);
    let rows: Array<Record<string, unknown>>;

    if (session?.role === 'admin') {
      rows = db
        .prepare('SELECT * FROM reservations ORDER BY created_at DESC')
        .all() as Array<Record<string, unknown>>;
    } else if (session?.userId) {
      rows = db
        .prepare(
          'SELECT * FROM reservations WHERE user_id = ? OR user_id IS NULL ORDER BY created_at DESC',
        )
        .all(session.userId) as Array<Record<string, unknown>>;
    } else {
      rows = db
        .prepare(
          'SELECT * FROM reservations WHERE user_id IS NULL ORDER BY created_at DESC',
        )
        .all() as Array<Record<string, unknown>>;
    }

    res.json({
      reservations: rows.map((r) => ({
        id: r.id,
        customerName: r.customer_name,
        vehiclePlate: r.vehicle_plate,
        facilityId: r.facility_id,
        facilityName: r.facility_name,
        levelId: r.level_id,
        levelLabel: r.level_label,
        slotId: r.slot_id,
        slotCode: r.slot_code,
        reservationDate: r.reservation_date,
        startTime: r.start_time,
        endTime: r.end_time,
        durationHours: r.duration_hours,
        totalAmount: r.total_amount,
        status: r.status,
        qrToken: r.qr_token,
        createdAt: r.created_at,
      })),
    });
  });

  app.post('/api/reservations', async (req, res) => {
    const session = await resolveSession(req);
    const {
      facilityId,
      slotId,
      reservationDate,
      startTime,
      durationHours = 2,
      customerName,
      vehiclePlate,
      vehicleMode,
      paymentMethod = 'PARKX Wallet · Visa •••• 4242',
    } = req.body ?? {};

    if (
      typeof facilityId !== 'string' ||
      typeof slotId !== 'string' ||
      typeof reservationDate !== 'string' ||
      typeof startTime !== 'string'
    ) {
      res.status(400).json({
        error: 'Facility, slot, date, and start time are required.',
      });
      return;
    }

    if (
      vehicleMode !== undefined &&
      vehicleMode !== 'EV' &&
      vehicleMode !== 'Normal'
    ) {
      res.status(400).json({ error: 'Vehicle mode must be EV or Normal.' });
      return;
    }

    const facility = db
      .prepare('SELECT * FROM facilities WHERE id = ?')
      .get(facilityId) as
      | { id: string; name: string; base_rate: number; ev_surcharge: number }
      | undefined;

    const slot = db
      .prepare('SELECT * FROM slots WHERE id = ? AND facility_id = ?')
      .get(slotId, facilityId) as
      | {
          id: string;
          level_id: string;
          level_label: string;
          slot_code: string;
          ev_power: string;
          status: string;
        }
      | undefined;

    if (!facility || !slot) {
      res.status(404).json({ error: 'Selected facility or parking slot not found.' });
      return;
    }

    if (vehicleMode === 'Normal' && slot.ev_power) {
      res.status(409).json({
        error: 'EV charging spaces are reserved for electric vehicles.',
      });
      return;
    }

    if (slot.status === 'occupied' || slot.status === 'maintenance') {
      res.status(409).json({
        error: `Slot ${slot.slot_code} is currently ${slot.status}.`,
      });
      return;
    }

    const hours = Math.max(0.5, Math.min(24, Number(durationHours) || 2));
    const endTime = addMinutesToTime(startTime, hours * 60);
    const newStartMin = parseTimeToMinutes(startTime);
    const newEndMin = newStartMin + Math.round(hours * 60);

    // Check overlapping reservations for same slot & date
    const existingForSlot = db
      .prepare(
        `SELECT start_time, end_time FROM reservations
         WHERE slot_id = ? AND reservation_date = ? AND status IN ('Confirmed', 'Parked')`,
      )
      .all(slot.id, reservationDate) as Array<{
      start_time: string;
      end_time: string;
    }>;

    const hasOverlap = existingForSlot.some((ex) => {
      const exStart = parseTimeToMinutes(ex.start_time);
      const exEnd = parseTimeToMinutes(ex.end_time);
      return newStartMin < exEnd && newEndMin > exStart;
    });

    if (hasOverlap) {
      res.status(409).json({
        error: `Slot ${slot.slot_code} already has an overlapping reservation on ${reservationDate}.`,
      });
      return;
    }

    let resolvedName = String(customerName ?? 'Alex Rivera').trim();
    let resolvedPlate = String(vehiclePlate ?? 'EV-842K').trim().toUpperCase();
    let userId: number | null = null;

    if (session?.userId) {
      const userRow = db
        .prepare('SELECT id, name, vehicle_plate FROM users WHERE id = ?')
        .get(session.userId) as
        | { id: number; name: string; vehicle_plate: string }
        | undefined;
      if (userRow) {
        userId = userRow.id;
        resolvedName = userRow.name;
        resolvedPlate = userRow.vehicle_plate;
      }
    }

    const startHour = Number(startTime.split(':')[0]) || 12;
    const quote = calculatePricingQuote({
      baseRate: facility.base_rate,
      evSurcharge: facility.ev_surcharge,
      hours,
      isEvSlot: Boolean(slot.ev_power),
      startHour,
    });

    const bookingId = `PKX-${crypto.randomInt(1000, 9999)}`;
    const paymentId = `PAY-${crypto.randomInt(1000, 9999)}`;
    const qrToken = `PARKX:${bookingId}:${facility.id}:${slot.slot_code}`;
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO reservations (
        id, user_id, customer_name, vehicle_plate, facility_id, facility_name,
        level_id, level_label, slot_id, slot_code, reservation_date,
        start_time, end_time, duration_hours, total_amount, status, qr_token, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      bookingId,
      userId,
      resolvedName,
      resolvedPlate,
      facility.id,
      facility.name,
      slot.level_id,
      slot.level_label,
      slot.id,
      slot.slot_code,
      reservationDate,
      startTime,
      endTime,
      hours,
      quote.total,
      'Confirmed',
      qrToken,
      nowIso,
    );

    db.prepare("UPDATE slots SET status = 'reserved' WHERE id = ?").run(slot.id);

    db.prepare(`
      INSERT INTO payments (id, reservation_id, user_id, customer_name, amount, method, status, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      paymentId,
      bookingId,
      userId,
      resolvedName,
      quote.total,
      String(paymentMethod),
      'Paid',
      nowIso,
    );

    res.status(201).json({
      reservation: {
        id: bookingId,
        customerName: resolvedName,
        vehiclePlate: resolvedPlate,
        facilityId: facility.id,
        facilityName: facility.name,
        levelId: slot.level_id,
        levelLabel: slot.level_label,
        slotId: slot.id,
        slotCode: slot.slot_code,
        reservationDate,
        startTime,
        endTime,
        durationHours: hours,
        totalAmount: quote.total,
        status: 'Confirmed',
        qrToken,
        createdAt: nowIso,
      },
      payment: {
        id: paymentId,
        reservationId: bookingId,
        customerName: resolvedName,
        amount: quote.total,
        method: String(paymentMethod),
        status: 'Paid',
        paidAt: nowIso,
      },
    });
  });

  app.post('/api/reservations/:id/cancel', async (req, res) => {
    const id = req.params.id;
    const session = await resolveSession(req);
    const row = db
      .prepare('SELECT id, user_id, slot_id, status FROM reservations WHERE id = ?')
      .get(id) as
      | { id: string; user_id: number | null; slot_id: string; status: string }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Reservation not found.' });
      return;
    }

    if (
      row.user_id !== null &&
      session?.role !== 'admin' &&
      session?.userId !== row.user_id
    ) {
      res.status(403).json({ error: 'Not authorized to cancel this reservation.' });
      return;
    }

    if (row.status === 'Cancelled') {
      res.status(400).json({ error: 'Reservation is already cancelled.' });
      return;
    }

    db.prepare("UPDATE reservations SET status = 'Cancelled' WHERE id = ?").run(id);
    db.prepare("UPDATE slots SET status = 'available' WHERE id = ? AND status = 'reserved'").run(
      row.slot_id,
    );
    db.prepare("UPDATE payments SET status = 'Refunded' WHERE reservation_id = ?").run(id);

    res.json({ ok: true, id, status: 'Cancelled' });
  });

  app.post('/api/reservations/:id/complete', async (req, res) => {
    const id = req.params.id;
    const session = await resolveSession(req);
    const row = db
      .prepare('SELECT id, user_id, slot_id FROM reservations WHERE id = ?')
      .get(id) as { id: string; user_id: number | null; slot_id: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Reservation not found.' });
      return;
    }

    if (
      row.user_id !== null &&
      session?.role !== 'admin' &&
      session?.userId !== row.user_id
    ) {
      res.status(403).json({ error: 'Not authorized to update this reservation.' });
      return;
    }

    db.prepare("UPDATE reservations SET status = 'Parked' WHERE id = ?").run(id);
    res.json({ ok: true, id, status: 'Parked' });
  });

  app.get('/api/payments', async (req, res) => {
    const session = await resolveSession(req);
    const rows =
      session?.role === 'admin'
        ? (db.prepare('SELECT * FROM payments ORDER BY paid_at DESC').all() as Array<
            Record<string, unknown>
          >)
        : session?.userId
          ? (db
              .prepare(
                'SELECT * FROM payments WHERE user_id = ? OR user_id IS NULL ORDER BY paid_at DESC',
              )
              .all(session.userId) as Array<Record<string, unknown>>)
          : (db
              .prepare(
                'SELECT * FROM payments WHERE user_id IS NULL ORDER BY paid_at DESC',
              )
              .all() as Array<Record<string, unknown>>);

    res.json({
      payments: rows.map((p) => ({
        id: p.id,
        reservationId: p.reservation_id,
        customerName: p.customer_name,
        amount: p.amount,
        method: p.method,
        status: p.status,
        paidAt: p.paid_at,
      })),
    });
  });

  // --- Server-Side Gemini Google Maps & Google Search Grounding ---
  app.post('/api/grounding/maps', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in Settings > Secrets. Add a valid Gemini API key to query live Google Maps parking data.',
      });
      return;
    }

    const { query, lat, lng } = req.body ?? {};
    const promptText =
      typeof query === 'string' && query.trim().length > 0
        ? query.trim().slice(0, 300)
        : 'Public parking garages and EV fast charging stations nearby';

    const hasCoords =
      typeof lat === 'number' &&
      Number.isFinite(lat) &&
      typeof lng === 'number' &&
      Number.isFinite(lng);

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are an in-vehicle PARKX automotive navigation concierge. Answer concisely for a driver looking for parking or EV charging: ${promptText}`,
        config: {
          tools: [{ googleMaps: {} }],
          ...(hasCoords
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: {
                      latitude: lat,
                      longitude: lng,
                    },
                  },
                },
              }
            : {}),
        },
      });

      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const places = chunks
        .filter((chunk) => chunk.maps?.uri || chunk.maps?.title)
        .map((chunk, index) => {
          const reviews =
            chunk.maps?.placeAnswerSources?.reviewSnippets
              ?.map((s) => ({
                uri: s.googleMapsUri ?? '',
                reviewId: s.reviewId ?? '',
                title: s.title ?? s.review ?? 'Google Maps Review',
              }))
              .filter((r) => r.uri || r.title) ?? [];

          return {
            id: chunk.maps?.placeId || `maps-place-${index}`,
            title: chunk.maps?.title || 'Parking Facility',
            uri: chunk.maps?.uri || '',
            placeId: chunk.maps?.placeId || '',
            reviews,
          };
        });

      res.json({
        query: promptText,
        answer: response.text ?? '',
        places,
      });
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to query Google Maps grounding.';
      console.error('Gemini Maps Grounding Error:', error);
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/grounding/search', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in Settings > Secrets. Add a valid Gemini API key to run Google Search parking briefings.',
      });
      return;
    }

    const { query } = req.body ?? {};
    const promptText =
      typeof query === 'string' && query.trim().length > 0
        ? query.trim().slice(0, 300)
        : 'Current downtown EV public charging incentives and overnight parking garage rates';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are an in-vehicle PARKX automotive parking and mobility briefing system. Summarize verified, practical facts concisely: ${promptText}`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const metadata = response.candidates?.[0]?.groundingMetadata;
      const chunks = metadata?.groundingChunks ?? [];
      const webSources = chunks
        .filter((chunk) => chunk.web?.uri)
        .map((chunk) => ({
          title: chunk.web?.title || chunk.web?.uri || 'Source',
          uri: chunk.web?.uri || '',
        }));

      res.json({
        query: promptText,
        answer: response.text ?? '',
        webSources,
        searchQueries: metadata?.webSearchQueries ?? [],
      });
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to query Google Search grounding.';
      console.error('Gemini Search Grounding Error:', error);
      res.status(502).json({ error: msg });
    }
  });

  // --- Administrator Management Routes ---
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const totalRevenueRow = db
      .prepare(
        "SELECT COALESCE(SUM(amount), 0) AS revenue FROM payments WHERE status = 'Paid'",
      )
      .get() as { revenue: number };

    const slotStats = db
      .prepare(`
        SELECT
          facility_id,
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
          SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS reserved,
          SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) AS occupied,
          SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) AS maintenance
        FROM slots
        GROUP BY facility_id
      `)
      .all() as Array<Record<string, unknown>>;

    const customers = db
      .prepare(
        'SELECT id, name, email, phone, vehicle_model, vehicle_plate, ev_capable, created_at FROM users ORDER BY created_at DESC',
      )
      .all() as Array<Parameters<typeof sanitizeUser>[0]>;

    const reservations = db
      .prepare('SELECT * FROM reservations ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;

    const payments = db
      .prepare('SELECT * FROM payments ORDER BY paid_at DESC')
      .all() as Array<Record<string, unknown>>;

    res.json({
      revenue: Number((totalRevenueRow.revenue ?? 0).toFixed(2)),
      occupancyByFacility: slotStats,
      customers: customers.map(sanitizeUser),
      reservations: reservations.map((r) => ({
        id: r.id,
        customerName: r.customer_name,
        vehiclePlate: r.vehicle_plate,
        facilityName: r.facility_name,
        levelLabel: r.level_label,
        slotCode: r.slot_code,
        reservationDate: r.reservation_date,
        startTime: r.start_time,
        endTime: r.end_time,
        totalAmount: r.total_amount,
        status: r.status,
      })),
      payments: payments.map((p) => ({
        id: p.id,
        reservationId: p.reservation_id,
        customerName: p.customer_name,
        amount: p.amount,
        method: p.method,
        status: p.status,
        paidAt: p.paid_at,
      })),
    });
  });

  app.patch('/api/admin/facilities/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    const { baseRate, evSurcharge, status } = req.body ?? {};
    const existing = db.prepare('SELECT id FROM facilities WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Facility not found.' });
      return;
    }

    if (typeof baseRate === 'number' && baseRate > 0) {
      db.prepare('UPDATE facilities SET base_rate = ? WHERE id = ?').run(baseRate, id);
    }
    if (typeof evSurcharge === 'number' && evSurcharge >= 0) {
      db.prepare('UPDATE facilities SET ev_surcharge = ? WHERE id = ?').run(
        evSurcharge,
        id,
      );
    }
    if (typeof status === 'string' && status.trim().length > 0) {
      db.prepare('UPDATE facilities SET status = ? WHERE id = ?').run(
        status.trim(),
        id,
      );
    }

    const updated = db.prepare('SELECT * FROM facilities WHERE id = ?').get(id);
    res.json({ facility: updated });
  });

  app.patch('/api/admin/slots/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    const { status } = req.body ?? {};
    const allowed = ['available', 'occupied', 'reserved', 'maintenance'];
    if (typeof status !== 'string' || !allowed.includes(status)) {
      res.status(400).json({ error: 'Invalid slot status.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM slots WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Slot not found.' });
      return;
    }
    db.prepare('UPDATE slots SET status = ? WHERE id = ?').run(status, id);
    res.json({ ok: true, id, status });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const PORT = process.env.PARKX_PORT
    ? Number(process.env.PARKX_PORT)
    : process.env.NODE_ENV === 'production'
      ? Number(process.env.PORT) || 3000
      : 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PARKX Infotainment Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
