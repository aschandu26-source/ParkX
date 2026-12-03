# PARKX Automated Test Report

## Latest full execution

- **Command:** `.\run-tests.ps1 -Suite All`
- **Completed:** 2026-12-01
- **Result:** 45 tests — 45 passed, 0 failed, 0 skipped
- **Elapsed time:** 364.54 seconds
- **pytest:** 18 passed; backend coverage 89%
- **JUnit API integration:** 12 passed
- **NUnit API integration:** 11 passed
- **Selenium/Chrome end-to-end:** 4 passed
- **Application checks:** `npm run lint` and `npm run build` passed

All suites used isolated test databases and test data. Booking and account
tests did not modify production user data. The runner generated a machine-
readable summary and HTML report from the actual execution results.

## Coverage

The pytest suite exercises implemented Flask health, facility and slot reads,
reservation listing, pricing validation/boundaries, and password hashing.
Flask booking creation, authentication routes, payments, and admin mutations
are not implemented and are not represented as passing tests.

JUnit and NUnit exercise the actual Express API, including facility/level
inventory, vehicle compatibility, pricing, reservation validation and lifecycle,
accounts, authorization, simulated payment state, and locally served assets.
Selenium exercises the existing PARKX UI, vehicle mode selection, all six
parking levels, account/booking/cancellation flow, and camera/demo controls.
External Firebase, Gemini, and live Maps behavior is not claimed as tested.

## Defects and fixes during implementation

- A clean Maven build exposed a Java visibility error in the Selenium failure-
  screenshot watcher. The callback was corrected to the public visibility
  required by JUnit; the clean rebuild and all tests then passed.
- Flask testability and validation were tightened to support an isolated
  database path, deterministic SQLite connection cleanup, and explicit
  invalid facility/level/pricing responses. The tests verify these behaviors.

## Non-failing warnings

- Selenium 4.27 reported that it has no Chrome DevTools Protocol adapter for
  Chrome 158. WebDriver execution succeeded and all four browser tests passed.
- Vite reported existing configuration and large-bundle warnings; lint and the
  production build both completed successfully.

## Reports

- [Consolidated HTML summary](../../testing/reports/index.html)
- [Machine-readable summary](../../testing/reports/summary.json)
- pytest: `../../testing/reports/python/pytest.html`,
  `../../testing/reports/python/junit.xml`, and coverage files
- JUnit XML/HTML: `../../testing/reports/junit/`
- NUnit TRX: `../../testing/reports/nunit/nunit.trx`
- Selenium XML/HTML and failure screenshots:
  `../../testing/reports/selenium/`
