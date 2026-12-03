# PARKX Test Cases

Expected behavior is derived from the implementation in `server.ts`,
`backend/app.py`, and the frontend components. Python's Flask service is
read-only for reservations; booking/auth/payment tests target the primary
Express service. Actual results reflect the latest full run: 45 tests passed
across pytest, JUnit, NUnit, and Selenium. Rows describe scenarios and are not
one-to-one with executed tests; parameterized cases and shared setup can expand
or combine scenarios.

| Test ID | Module | Test scenario | Preconditions | Test input | Execution steps | Expected result | Actual result | Status | Technique | Framework |
|---|---|---|---|---|---|---|---|---|---|---|
| FL-001 | Flask health | Health response shape | Isolated Flask test client | GET `/api/health` | Call endpoint and inspect JSON | 200, `ok=true`, service name and timestamp | 200 with expected health fields | Passed | Positive / API | pytest |
| FL-002 | Flask facilities | Slot totals by state | Isolated fixture database | GET `/api/facilities` | Read central facility summary | Counts match seeded available/occupied/reserved slots | Seeded status counts matched | Passed | Integration / database | pytest |
| FL-003 | Flask parking | Level slot filtering | Facility and L2 fixtures exist | `facilityId=central-tower`, `levelId=L2` | Request filtered slots | Only matching-level slots; status values preserved | Returned matching L2 slots and statuses | Passed | Equivalence partition | pytest |
| FL-004 | Flask validation | Unknown facility/level | Isolated fixture database | Unknown facility and level IDs | Request each slot route | 404 for unknown facility; 400 for unknown level | Returned 404 and 400 respectively | Passed | Negative | pytest |
| FL-005 | Flask reservations | Read existing reservations | Isolated fixture database | GET `/api/reservations` | Read seeded fixture reservation | Fixture record returned; no mutation endpoint assumed | Returned fixture reservation; no booking mutation performed | Passed | Integration / database | pytest |
| FL-006 | Pricing | Peak EV fee calculation | Central facility and EV slot fixtures | 2 hours at 14:00 | Request a quote and check breakdown | Peak multiplier and EV surcharge produce $14.10 total | Quote matched expected $14.10 breakdown | Passed | Positive / unit | pytest |
| FL-007 | Pricing | Duration boundaries | Pricing endpoint available | 0, -1, 24, 25 hours | Request quotes for each boundary | Implemented clamp is 0.5–24 hours | All four inputs clamped to implemented bounds | Passed | Boundary value | pytest |
| FL-008 | Pricing validation | Nonnumeric and infinite duration | Pricing endpoint available | Text, null, array, Infinity | Post each quote request | Clear 400 validation response; no server traceback | Invalid values returned 400 responses | Passed | Negative | pytest |
| FL-009 | Pricing validation | Bad JSON and invalid start time | Pricing endpoint available | Malformed JSON, `24:00` | Post each invalid request | Clear 400 response | Both invalid requests returned 400 | Passed | Negative / boundary | pytest |
| FL-010 | Authentication helper | Salted password hash | Isolated Python process | Same password twice | Hash twice and verify using scrypt parameters | Distinct salts and valid scrypt digest | Distinct salts and valid scrypt verification observed | Passed | Unit / security | pytest |
| API-001 | Facilities | Facility summary and rates | Isolated Express test server | GET `/api/facilities` | Inspect summary fields | Facility summaries include counts and rates | Facility counts and rates returned as expected | Passed | Integration / API | JUnit + NUnit |
| API-002 | Parking levels | Slot inventory by level | Isolated Express test server | B1, B2, B3, G, L1, L2 | Query inventory and compare configured capacities | Six defined levels have their configured slot counts | All six configured levels returned expected inventory | Passed | Boundary / regression | JUnit |
| API-003 | Parking validation | Invalid level identifier | Isolated Express test server | `levelId=UNKNOWN` | Request facility slots | 400 with invalid-level error | Invalid level rejected with 400 | Passed | Negative | JUnit + NUnit |
| API-004 | Vehicle compatibility | Standard vehicle on EV slot | Available EV slot | `vehicleMode=Normal` | Attempt reservation | 409; no reservation created | Incompatible reservation rejected with 409 | Passed | Negative / equivalence partition | JUnit + NUnit |
| API-005 | Pricing | Peak pricing for EV bay | Available EV slot | 2 hours, 14:00 | Post quote | 1.15 peak multiplier and $14.10 total | Quote matched expected multiplier and total | Passed | Positive / boundary | JUnit + NUnit |
| API-006 | Reservation validation | Required fields and mode | Isolated Express test server | Missing fields; unsupported mode | Submit each invalid booking | 400 validation response; no state change | Invalid reservation requests returned 400 | Passed | Negative | JUnit + NUnit |
| API-007 | Reservation lifecycle | Book, duplicate, cancel | Available standard slot | Fixed isolated test time | Book, retry overlapping slot, cancel | First booking succeeds; overlap is 409; cancellation releases slot | Booking succeeded, overlap returned 409, cancellation released slot | Passed | Integration / regression | JUnit + NUnit |
| API-008 | Reservation lifecycle | Repeat cancellation | Cancelled test reservation | Same reservation ID twice | Cancel twice | First succeeds; second returns 400 | Repeated cancellation rejected with 400 | Passed | Negative / state transition | JUnit + NUnit |
| API-009 | Accounts | Register, login, profile, logout | Isolated Express database | Unique `@parkx.test` account | Register, read/update profile, logout, login | Valid responses; revoked token no longer authenticates | Account lifecycle and revoked-token checks passed | Passed | Integration / security | JUnit |
| API-010 | Authorization | Customer access to admin API | Customer session | GET `/api/admin/overview` | Call as customer | 403; admin-only data not returned | Customer access rejected with 403 | Passed | Negative / security | JUnit + NUnit |
| API-011 | Reservations | Ownership and completion | Owner and non-owner sessions | New isolated reservation | Try as non-owner; complete/cancel as owner | 403 to non-owner; owner transitions to Parked/Cancelled | Non-owner rejected; owner state transitions succeeded | Passed | Authorization / state transition | JUnit |
| API-012 | Payments | Simulated ledger state | New isolated reservation | Booking/cancel lifecycle | Inspect returned payment and API state | Paid on booking; Refunded on cancellation; no real charge | Simulated ledger changed to Paid then Refunded | Passed | Integration / database | NUnit |
| UI-001 | Application launch | Render actual PARKX UI | Node dependencies and Chrome installed | Local test server URL | Open page and wait for title and controls | PARKX page loads without visible application alert | Homepage loaded successfully as Selenium test setup | Covered (setup) | End-to-end | Selenium |
| UI-002 | Vehicle selection | EV/Normal and model categories | Home page loaded | Each implemented mode/category | Switch controls and inspect selected state | EV locks model category; Normal exposes implemented categories | EV/Normal selection and category behavior matched expectations | Passed | Functional / equivalence partition | Selenium |
| UI-003 | Garage navigation | Select all six levels | Home page loaded | B3, B2, B1, G, L1, L2 | Select each level | Active level and occupancy display update | All six levels selected and displayed availability | Passed | Functional / regression | Selenium |
| UI-004 | Booking workflow | Register, reserve, cancel, logout | Isolated Express server and Chrome | Unique test account and free standard slot | Complete the UI workflow and cancel the created booking | Confirmation displays; cancellation updates state; test data is isolated | Registration, booking, cancellation, and logout completed against isolated data | Passed | End-to-end / integration | Selenium |
| UI-005 | Driving demo | Camera and scene controls | Home page loaded | Overview/Driver and Scene 1 | Change camera and run scene | Selected camera and guided scene state update | Camera controls and guided scene behavior passed | Passed | Functional | Selenium |

## Features deliberately not represented as passing tests

- Flask booking creation/cancellation, customer/admin authentication, payments,
  and admin controls: **NOT IMPLEMENTED** in `backend/app.py`.
- Real payment authorization/settlement: **NOT IMPLEMENTED**; the Express
  payment ledger is simulated.
- Firebase, Gemini, and live Google Maps responses: external integrations;
  results are not claimed as passed by local isolated test runs.
- Pricing duration beyond 12 hours through the current booking UI: not
  selectable in that UI, although API/helper clamping is tested at 24 hours.

For per-method actual outcomes, see the runner-specific JUnit XML/TRX files and
`testing/reports/summary.json`.
