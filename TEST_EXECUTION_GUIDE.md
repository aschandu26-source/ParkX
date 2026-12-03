# PARKX Test Execution Guide

This guide runs tests against the existing PARKX code. Automated suites use
temporary SQLite databases. They do not use or overwrite the repository's
`parkx.db`.

## 1. Required software

Install and verify:

- Node.js 22+ and npm
- Python 3.10+ and pip
- JDK 25+ and Apache Maven 3.9+
- .NET SDK 8+ for NUnit
- Google Chrome for Selenium

PowerShell checks:

```powershell
node --version
npm --version
python --version
java -version
$env:JAVA_HOME
mvn --version
dotnet --list-sdks
```

The Maven project compiles test sources with `--release 25`. If `java -version`
shows an older JRE, install a JDK 25 distribution and set `JAVA_HOME` to its
installation folder before running Maven:

```powershell
$env:JAVA_HOME = 'C:\Path\To\jdk-25'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
java -version
```

On Windows, install Maven and .NET SDK using their official distribution or your
organization's approved package manager. Restart the terminal after changing
PATH so new commands are discovered.

## 2. Install project dependencies

From the repository root:

```powershell
npm install
python -m pip install -r backend\requirements.txt
```

The Maven POM resolves JUnit, Selenium, Jackson, and Maven plugins. The NUnit
project restores NUnit and the .NET test SDK on its first `dotnet test` run.
Selenium Manager resolves ChromeDriver; an installed Chrome browser is still
required.

## 3. Start the application manually

The actual React frontend and primary Express API run together:

```powershell
npm run dev
```

Open `http://localhost:3000`. To run the separate, limited Flask service (not
used by the React UI):

```powershell
python backend\app.py
```

Flask listens on port 5001 by default. `FLASK_PORT` changes its port and
`PARKX_DB_PATH` can point it at a database file. Do not point test runs at a
database containing user data.

## 4. Configure API and browser URLs safely

Normally, no URL variables are needed. JUnit/Selenium and NUnit start a local
PARKX test server with a newly-created temporary SQLite database. Python uses
Flask's in-process test client and its own temporary database.

`PARKX_API_URL` and `PARKX_BASE_URL` are available when intentionally targeting
a separate **isolated local test instance**. These suites create and cancel
reservations. The URL must be loopback (`localhost`, `127.0.0.1`, or `::1`) and
you must explicitly enable mutation with:

```powershell
$env:PARKX_API_URL = 'http://127.0.0.1:3000/'
$env:PARKX_BASE_URL = 'http://127.0.0.1:3000/'
$env:PARKX_ALLOW_TEST_TARGET_MUTATIONS = 'true'
```

Do not use a production URL, shared database, or the provided public browser
URL for mutating tests. Clear overrides to return to automatically isolated
test servers:

```powershell
Remove-Item Env:PARKX_API_URL -ErrorAction SilentlyContinue
Remove-Item Env:PARKX_BASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:PARKX_ALLOW_TEST_TARGET_MUTATIONS -ErrorAction SilentlyContinue
```

## 5. Run test suites

Run all selected suites in sequence:

```powershell
.\run-tests.ps1
```

Run one framework:

```powershell
.\run-tests.ps1 -Suite Python
.\run-tests.ps1 -Suite JUnit
.\run-tests.ps1 -Suite NUnit
.\run-tests.ps1 -Suite Selenium
.\run-tests.ps1 -Suite All
```

Direct runner commands are also available:

```powershell
python -m pytest testing\python_tests -c testing\python_tests\pytest.ini
mvn -Dgroups=api -Dparkx.suite.name=junit test
mvn -Dgroups=selenium -Dparkx.suite.name=selenium test
dotnet test testing\csharp_tests\ParkX.Tests.csproj
```

The PowerShell runner checks prerequisites, runs suites serially, records
missing frameworks as **Blocked** rather than successful, and returns a
non-zero exit code if a suite fails or is blocked. A suite that was not selected
is reported as **Not executed**.

## 6. Reports

After running the orchestrator, open:

```powershell
Invoke-Item testing\reports\index.html
```

Machine-readable results and detail:

- `testing/reports/summary.json` — actual counts and statuses for every suite
- `testing/reports/python/` — pytest JUnit XML, HTML, coverage XML, and log
- `testing/reports/junit/` and `testing/reports/selenium/` — Surefire XML,
  HTML report, and Maven log
- `testing/reports/nunit/` — TRX result and .NET test log
- `testing/reports/selenium/screenshots/` — screenshot only for a failed browser
  test
- `target/parkx-test-server.log` — Java/Selenium isolated-server log

Report counts come from the runner output. Blocked or unselected suites are
never added to the passed count.

## 7. Troubleshooting

- **Node, Python, Maven, Java, or .NET command missing:** install that tool,
  restart PowerShell, and re-run the version checks above.
- **`npm install` required:** run it from the repository root before Java or
  NUnit tests; these suites start `server.ts` through the local `tsx` package.
- **Java version mismatch:** confirm `JAVA_HOME` points to a JDK (not a JRE) 25
  or newer, and that `$env:JAVA_HOME\bin` is first on PATH.
- **Chrome startup fails:** install/update Google Chrome and rerun headless
  Selenium. The test log will include Selenium startup diagnostics.
- **API does not become ready:** inspect the Maven or NUnit log and
  `target/parkx-test-server.log`; verify Node dependencies and that the
  selected local port is available.
- **Python import failure:** install `backend\requirements.txt`, then rerun the
  Python suite.
- **NUnit suite blocked:** install .NET SDK 8 or newer and confirm `dotnet
  --list-sdks` lists it.
- **Google Maps/Gemini unavailable:** those external features require secrets
  and quotas. Their absence does not block the local core suites; no live
  external-service success is claimed.

## 8. Suggested faculty demonstration

1. Show `TESTING_ARCHITECTURE.md` and explain why the primary backend is
   Express while the repository's Flask service is a separate limited API.
2. Run `.\run-tests.ps1 -Suite Python` and show pytest HTML/JUnit/coverage
   outputs.
3. Run JUnit and Selenium suites to demonstrate HTTP integration and real
   browser booking/cancellation against an isolated database.
4. If the .NET SDK is installed, run the NUnit suite; otherwise show its
   **Blocked** report rather than claiming it passed.
5. Run `.\run-tests.ps1 -Suite All`, then open `testing\reports\index.html` and
   the machine-readable `summary.json`.
