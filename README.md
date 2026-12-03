# PARKX Smart Parking

PARKX is an existing React/TypeScript application with a Three.js garage
visualization and an Express/Node API backed by SQLite.

## Requirements

- Node.js 22 or newer and npm
- Python 3 and pip
- Java 25 or newer (LTS)
- .NET SDK 8 or newer for NUnit tests
- Apache Maven 3.9 or newer
- Google Chrome (Selenium uses ChromeDriver through Selenium Manager)

The Gemini API key is optional for local parking and booking features. AI-powered
parking lookups require `GEMINI_API_KEY` in the environment.

## Run PARKX

From the project root, install dependencies once and start the application:

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. The development server creates and seeds its SQLite
database automatically.

The central 3D garage uses the supplied GLB assets for both the selected car and
the parked fleet across all six levels. The fleet includes the uploaded EV,
hatchback, sedan, SUV, off-roader, luxury, and sports models; procedural cars
remain only as a visible fallback if an asset cannot load.

## Run all automated tests

Install the JavaScript and Python dependencies once:

```powershell
npm install
python -m pip install -r backend\requirements.txt
```

Run all frameworks from the project root:

```powershell
.\run-tests.ps1
```

The script runs pytest, JUnit 5, NUnit, and Selenium sequentially. The JUnit
and Selenium suites start the actual Express application against temporary
SQLite databases; NUnit does the same. Python tests use Flask's in-process test
client with a separate temporary database. Missing prerequisites are reported
as blocked, not passed.

Run an individual suite with
`.\run-tests.ps1 -Suite Python|JUnit|NUnit|Selenium|All`.
Maven can also run the JUnit/API and Selenium tags separately:

```powershell
mvn -Dgroups=api -Dparkx.suite.name=junit test
mvn -Dgroups=selenium -Dparkx.suite.name=selenium test
```

Selenium runs Chrome headlessly by default. To show the browser during a
presentation:

```powershell
mvn -Dgroups=selenium -Dparkx.selenium.headless=false test
```

## Run the separate QA dashboard

Start the dashboard in its own local web server; it does not add routes to or
change the PARKX application:

```powershell
npm run qa
```

Open `http://127.0.0.1:4174`. The dashboard reads real pytest, Surefire, and
NUnit reports, can execute an individual suite or all suites, and keeps a local
execution history. Its target connection check performs only `GET /api/health`.
Test suites continue to use their isolated local databases and do not send
booking or account mutations to the configured target.

## Test reports

- `testing/reports/index.html` — consolidated actual test results and suite states.
- `testing/reports/summary.json` — machine-readable counts and statuses.
- `testing/reports/history.json` — recent dashboard-triggered execution history.
- `testing/reports/python/` — pytest HTML/JUnit XML and coverage XML.
- `testing/reports/junit/` and `testing/reports/selenium/` — Surefire reports
  and Selenium failure screenshots.
- `testing/reports/nunit/` — NUnit TRX output.
- `target/parkx-test-server.log` — isolated application server log for startup
  or API failures.

See [TESTING_ARCHITECTURE.md](./TESTING_ARCHITECTURE.md),
[TEST_CASES.md](./TEST_CASES.md), and
[TEST_EXECUTION_GUIDE.md](./TEST_EXECUTION_GUIDE.md) for framework boundaries
and detailed execution instructions.

## 5–10 minute presentation

1. Run `npm run dev` in one terminal and open PARKX to show the live application.
2. In a second terminal, run `.\run-tests.ps1 -Suite Selenium` to show Chrome,
   or `.\run-tests.ps1 -Suite All` for the complete test summary.
3. Show the Chrome session navigating vehicle modes and garage levels, then
   registering, booking a slot, confirming the reservation, cancelling it, and
   signing out.
4. Open `http://127.0.0.1:4174` to present the separate QA dashboard, or open
   `testing\reports\index.html` for the runner's compact report.

The test suites create isolated local servers/databases. The separately started
development server is only for the live application walkthrough. The Python
Flask service is a separate, limited API and is not the backend used by the UI.
