# PARKX Testing Architecture

## Existing application

PARKX is a single-page React application; this repository does not contain a
second website or a Flask implementation of the UI.

- **Frontend:** React 19 and TypeScript, rendered from `src/main.tsx` and
  `src/App.tsx`. Vite is used as the development/build tool. The frontend has a
  3D garage and vehicle simulation, six parking levels, vehicle-mode controls,
  a booking panel, reservations/profile, payments, map/search, camera, and
  administrator/settings panels.
- **Primary backend:** Node.js 22+ with Express 4 and TypeScript in
  `server.ts`. In development it serves the SPA through Vite middleware; in
  production it serves `dist/`. `npm run dev` starts the combined app, normally
  on port 3000 (`PARKX_PORT` can override it).
- **Database:** SQLite through Node's built-in `node:sqlite` module in
  `server/db.ts`. `PARKX_DB_PATH` selects the database file. The primary schema
  has `app_settings`, `users`, `sessions`, `facilities`, `slots`,
  `reservations`, and `payments`. Foreign keys connect sessions to users,
  slots to facilities, reservations to facilities, and payments to
  reservations. Startup seeds facility and slot data.
- **Additional backend:** `backend/app.py` is a separate, limited Flask service
  using the same default `parkx.db` file. It is not the backend used by the
  React app. It implements health, facility/slot reads, pricing quotes, and
  reservation listing only. It does **not** implement registration, login,
  booking creation/cancellation, payments, or admin APIs. Flask tests use a
  temporary SQLite database and never open the repository's `parkx.db`.

## Primary Express API routes

Routes below are registered in `server.ts`; the SPA calls the same routes from
`src/App.tsx` and its components.

| Method | Route | Behavior / access |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/register` | Create customer account |
| POST | `/api/auth/login` | Customer login |
| POST | `/api/auth/logout` | Revoke bearer session |
| GET | `/api/auth/me` | Current customer/admin; requires customer session |
| PUT | `/api/profile` | Update customer profile; requires customer session |
| GET | `/api/auth/admin-status` | Admin setup state |
| POST | `/api/auth/claim-admin` | First-run admin passcode claim |
| POST | `/api/auth/admin-login` | Admin login |
| GET | `/api/facilities` | Facility and slot-status summary |
| GET | `/api/facilities/:id/slots` | Slots; optional `levelId` |
| POST | `/api/pricing/quote` | Simulated pricing quote |
| GET | `/api/reservations` | Reservation listing, filtered by session |
| POST | `/api/reservations` | Create reservation and simulated payment |
| POST | `/api/reservations/:id/cancel` | Cancel reservation and refund simulated payment |
| POST | `/api/reservations/:id/complete` | Mark reservation parked |
| GET | `/api/payments` | Payment listing, filtered by session |
| POST | `/api/grounding/maps` | Gemini Maps grounding; requires `GEMINI_API_KEY` |
| POST | `/api/grounding/search` | Gemini Search grounding; requires `GEMINI_API_KEY` |
| GET | `/api/admin/overview` | Admin summary; requires admin session |
| PATCH | `/api/admin/facilities/:id` | Admin facility rates/status |
| PATCH | `/api/admin/slots/:id` | Admin slot status |

Unknown API paths are not separately documented as application features.

## Flask routes actually implemented

`backend/app.py` exposes:

- `GET /api/health`
- `GET /api/facilities`
- `GET /api/facilities/<facility_id>/slots` (optional `levelId`)
- `POST /api/pricing/quote`
- `GET /api/reservations`

Reservation listing is read-only in this service. Tests do not invent Flask
booking, vehicle-selection, authentication, payment, or admin endpoints.

## Authentication and external services

The Express API supports local accounts using salted scrypt password hashes,
opaque bearer sessions, and a first-run or environment-provided admin passcode.
Firebase Authentication/Firestore is also used by the frontend for Google
sign-in, synced profiles, saved places, and reservation synchronization.
Gemini-backed map/search summaries are optional; interactive Google Maps also
requires the frontend Maps key. Payment records are explicitly simulated; no
real payment processor is implemented.

## Implemented business rules exercised by tests

- The garage defines levels `B1`, `B2`, `B3`, `G`, `L1`, and `L2` in
  `src/data/parkingData.ts`.
- Vehicle modes are EV and Normal. Normal vehicles cannot reserve EV charging
  spaces; the UI also filters incompatible slots.
- A reservation requires a facility, slot, date, and start time. Slot status,
  vehicle mode, and overlapping reservations are checked by the Express API.
- Reservation duration is clamped by the implementation to 0.5–24 hours. The
  booking UI offers 0.5-hour increments up to 12 hours.
- Pricing uses facility base rate, a 1.15 peak multiplier from 08:00 through
  19:00, an EV surcharge for charging slots, and a fixed $0.75 service fee.
- Booking creation marks a slot reserved and creates a simulated paid record.
  Cancellation marks the reservation Cancelled, refunds the simulated payment,
  and releases a reserved slot. Completion marks a reservation Parked.
- The Flask pricing helper also clamps durations to 0.5–24 hours. It has no
  booking mutation or authentication logic.

## Existing and added test architecture

- **Java/JUnit 5:** `tests/junit/src/test/java/com/parkx/ParkxSoftwareTestingTest.java`
  tests the Express API over HTTP using an isolated temporary database. The same
  class has Selenium/Chrome UI acceptance tests against that temporary app.
- **Python/pytest:** `testing/python_tests/` covers the actual Flask routes and
  pricing/password helpers with a fixture-created SQLite database. It does not
  touch `parkx.db`.
- **C#/NUnit:** `testing/csharp_tests/` is an API client for the primary Express
  API, with an isolated server/database for a default local run. `PARKX_API_URL`
  is supported for an explicitly supplied test endpoint.
- **Reports/orchestration:** `run-tests.ps1` runs suites sequentially, records
  not-run/blocked results as such, and writes reports below
  `testing/reports/`.
- **Separate QA dashboard:** `testing/dashboard/` is served independently by
  `npm run qa` on `127.0.0.1:4174`; it does not add routes to the PARKX app.
  The dashboard reads actual pytest XML, Maven Surefire XML, NUnit TRX, and
  `summary.json` output for its counts and per-test details. Its configurable
  target check sends only `GET /api/health`; triggering suites clears external
  target overrides and uses the existing isolated local test fixtures.
- Dashboard-triggered run history is stored in
  `testing/reports/history.json` and is not included in the repository.

### Testable and unavailable functionality

Tested behavior is limited to routes and controls that exist in source. The
Flask booking/auth/payment/admin features requested in the original proposal
are **NOT IMPLEMENTED** in Flask and are not represented by fabricated tests.
The project has local account and admin auth in Express, simulated rather than
real payments, and optional external Firebase/Gemini/Google Maps integrations.
External-service behavior is not claimed as passed by local automated tests.

## Required tools

- Node.js 22+ and npm, plus project dependencies (`npm install`)
- Python 3 and packages in `backend/requirements.txt`
- JDK 25+ (the Maven compiler target is Java 25) and Maven 3.9+
- .NET SDK 8+ for NUnit
- Google Chrome for Selenium; Selenium Manager supplies the driver

The all-suite PowerShell runner checks its prerequisites before execution and
marks unavailable or policy-blocked frameworks as blocked or failed rather than
counting them as passed.
