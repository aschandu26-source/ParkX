[CmdletBinding()]
param(
  [ValidateSet('All', 'Python', 'JUnit', 'NUnit', 'Selenium')]
  [string]$Suite = 'All'
)

$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
$reportsRoot = Join-Path $root 'testing\reports'
$allSuites = @('Python', 'JUnit', 'NUnit', 'Selenium')
$requestedSuites = if ($Suite -eq 'All') { $allSuites } else { @($Suite) }
$results = @{}
$runStarted = Get-Date

foreach ($name in $allSuites) {
  $results[$name] = [ordered]@{
    suite = $name
    status = 'Not executed'
    tests = 0
    passed = 0
    failed = 0
    skipped = 0
    durationSeconds = 0
    message = 'Not selected.'
    reportDirectory = Join-Path $reportsRoot $name.ToLowerInvariant()
  }
}

New-Item -ItemType Directory -Force -Path $reportsRoot | Out-Null
foreach ($name in $allSuites) {
  New-Item -ItemType Directory -Force -Path $results[$name].reportDirectory | Out-Null
  if ($requestedSuites -notcontains $name) {
    continue
  }
  $results[$name].message = 'Selected; prerequisites are being checked.'
}

function Set-Blocked {
  param([string]$Name, [string]$Reason)
  $results[$Name].status = 'Blocked'
  $results[$Name].message = $Reason
}

function Get-TestTargetError {
  if ($env:PARKX_API_URL -or $env:PARKX_BASE_URL) {
    if ($env:PARKX_ALLOW_TEST_TARGET_MUTATIONS -ne 'true') {
      return 'PARKX_API_URL/PARKX_BASE_URL can run booking-changing tests. Use an isolated local test database and set PARKX_ALLOW_TEST_TARGET_MUTATIONS=true.'
    }
    foreach ($value in @($env:PARKX_API_URL, $env:PARKX_BASE_URL)) {
      if (-not $value) {
        continue
      }
      $uri = $null
      if (-not [Uri]::TryCreate($value, [UriKind]::Absolute, [ref]$uri) -or
          $uri.Scheme -notin @('http', 'https') -or
          $uri.DnsSafeHost -notin @('localhost', '127.0.0.1', '::1')) {
        return "Mutating test targets must be loopback HTTP(S) URLs; refusing '$value'."
      }
    }
  }
  return $null
}

function Get-SurefireCounts {
  param([string]$Directory)
  $counts = @{ tests = 0; passed = 0; failed = 0; skipped = 0 }
  if (-not (Test-Path $Directory)) {
    return $counts
  }
  $files = @(Get-ChildItem $Directory -Filter 'TEST-*.xml' -File -ErrorAction SilentlyContinue)
  foreach ($file in $files) {
    [xml]$xml = Get-Content -LiteralPath $file.FullName -Raw
    foreach ($suiteNode in @($xml.SelectNodes('//testsuite'))) {
      $tests = [int]$suiteNode.GetAttribute('tests')
      $errors = [int]$suiteNode.GetAttribute('errors')
      $failures = [int]$suiteNode.GetAttribute('failures')
      $skipped = [int]$suiteNode.GetAttribute('skipped')
      $counts.tests += $tests
      $counts.failed += ($errors + $failures)
      $counts.skipped += $skipped
      $counts.passed += [Math]::Max(0, $tests - $errors - $failures - $skipped)
    }
  }
  return $counts
}

function Invoke-MavenSuite {
  param(
    [string]$Name,
    [string]$Tag
  )
  $directory = $results[$Name].reportDirectory
  $logPath = Join-Path $directory 'maven.log'
  $reportPath = Join-Path $root "target\surefire-reports\$($Name.ToLowerInvariant())"
  New-Item -ItemType Directory -Force -Path $directory | Out-Null
  $stopwatch = [Diagnostics.Stopwatch]::StartNew()
  & $script:mavenCommandPath -f (Join-Path $root 'pom.xml') `
    "-Dgroups=$Tag" `
    "-Dparkx.suite.name=$($Name.ToLowerInvariant())" `
    "-Dparkx.project.root=$root" `
    clean test 2>&1 | Tee-Object -FilePath $logPath
  $exitCode = $LASTEXITCODE
  $stopwatch.Stop()
  $counts = Get-SurefireCounts -Directory $reportPath
  if (Test-Path $reportPath) {
    Copy-Item -Path (Join-Path $reportPath 'TEST-*.xml') -Destination $directory -ErrorAction SilentlyContinue
  }
  $htmlReport = Join-Path $root "target\site\$($Name.ToLowerInvariant())\surefire-report.html"
  if (Test-Path $htmlReport) {
    Copy-Item -LiteralPath $htmlReport -Destination $directory -Force
  }
  $status = if ($exitCode -eq 0 -and $counts.tests -gt 0 -and $counts.failed -eq 0) { 'Passed' } else { 'Failed' }
  $message = if ($counts.tests -eq 0) { 'Maven produced no test cases for this tag.' } else { "Maven exit code: $exitCode." }
  $results[$Name].status = $status
  $results[$Name].tests = $counts.tests
  $results[$Name].passed = $counts.passed
  $results[$Name].failed = $counts.failed
  $results[$Name].skipped = $counts.skipped
  $results[$Name].durationSeconds = [Math]::Round($stopwatch.Elapsed.TotalSeconds, 2)
  $results[$Name].message = $message
}

$targetError = Get-TestTargetError

if ($requestedSuites -contains 'Python') {
  $python = Get-Command python -ErrorAction SilentlyContinue
  if (-not $python) {
    Set-Blocked 'Python' 'Python 3 is missing. Install Python and add python.exe to PATH.'
  } else {
    $moduleCheck = & $python.Source -c "import flask, pytest, pytest_cov, pytest_html" 2>&1
    if ($LASTEXITCODE -ne 0) {
      Set-Blocked 'Python' "Python test dependencies are missing. Run: python -m pip install -r backend\requirements.txt. Details: $moduleCheck"
    } else {
      $directory = $results.Python.reportDirectory
      $junitPath = Join-Path $directory 'junit.xml'
      $htmlPath = Join-Path $directory 'pytest.html'
      $coveragePath = Join-Path $directory 'coverage.xml'
      $logPath = Join-Path $directory 'pytest.log'
      $stopwatch = [Diagnostics.Stopwatch]::StartNew()
      & $python.Source -m pytest (Join-Path $root 'testing\python_tests') `
        -c (Join-Path $root 'testing\python_tests\pytest.ini') `
        -q `
        "--junitxml=$junitPath" `
        "--html=$htmlPath" `
        '--self-contained-html' `
        '--cov=backend.app' `
        "--cov-report=xml:$coveragePath" `
        '--cov-report=term' 2>&1 | Tee-Object -FilePath $logPath
      $exitCode = $LASTEXITCODE
      $stopwatch.Stop()
      $tests = 0
      $failures = 0
      $errors = 0
      $skipped = 0
      if (Test-Path $junitPath) {
        [xml]$xml = Get-Content -LiteralPath $junitPath -Raw
        foreach ($suiteNode in @($xml.SelectNodes('//testsuite'))) {
          $tests += [int]$suiteNode.GetAttribute('tests')
          $failures += [int]$suiteNode.GetAttribute('failures')
          $errors += [int]$suiteNode.GetAttribute('errors')
          $skipped += [int]$suiteNode.GetAttribute('skipped')
        }
      }
      $results.Python.status = if ($exitCode -eq 0 -and $tests -gt 0 -and ($failures + $errors) -eq 0) { 'Passed' } else { 'Failed' }
      $results.Python.tests = $tests
      $results.Python.passed = [Math]::Max(0, $tests - $failures - $errors - $skipped)
      $results.Python.failed = $failures + $errors
      $results.Python.skipped = $skipped
      $results.Python.durationSeconds = [Math]::Round($stopwatch.Elapsed.TotalSeconds, 2)
      $results.Python.message = if ($tests -eq 0) { 'pytest produced no test cases.' } else { "pytest exit code: $exitCode." }
    }
  }
}

$needsJava = ($requestedSuites -contains 'JUnit') -or ($requestedSuites -contains 'Selenium')
if ($needsJava) {
  $jdkPath = $env:JAVA_HOME
  if (-not $jdkPath -or -not (Test-Path (Join-Path $jdkPath 'bin\java.exe'))) {
    $jdk = Get-ChildItem (Join-Path $env:USERPROFILE '.jdk') -Directory -Filter 'jdk-25*' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($jdk) {
      $jdkPath = $jdk.FullName
    }
  }
  $javaExe = if ($jdkPath) { Join-Path $jdkPath 'bin\java.exe' } else { $null }
  if (-not $javaExe -or -not (Test-Path $javaExe)) {
    $java = Get-Command java -ErrorAction SilentlyContinue
    if ($java) { $javaExe = $java.Source }
  }
  $javaVersion = ''
  if ($javaExe) {
    $javaVersion = (& $javaExe -version 2>&1 | Out-String)
  }
  $javaMajor = 0
  if ($javaVersion -match 'version "(\d+)') {
    $javaMajor = [int]$Matches[1]
  }
  if ($javaMajor -ge 25) {
    $env:JAVA_HOME = Split-Path (Split-Path $javaExe -Parent) -Parent
    $env:PATH = "$(Join-Path $env:JAVA_HOME 'bin');$env:PATH"
  }

  $maven = Get-Command mvn.cmd -ErrorAction SilentlyContinue
  if (-not $maven) {
    $maven = Get-Command mvn -ErrorAction SilentlyContinue
  }
  if (-not $maven) {
    $cachedMaven = Join-Path $env:LOCALAPPDATA 'Temp\parkx-toolchain\apache-maven-3.9.12\bin\mvn.cmd'
    if (Test-Path $cachedMaven) {
      $maven = Get-Item $cachedMaven
    }
  }
  $node = Get-Command node -ErrorAction SilentlyContinue
  $nodeMajor = 0
  if ($node) {
    $nodeVersion = (& $node.Source --version 2>&1 | Out-String)
    if ($nodeVersion -match '^v?(\d+)') { $nodeMajor = [int]$Matches[1] }
  }
  $tsx = Join-Path $root 'node_modules\tsx\dist\cli.mjs'
  $chromePaths = @(
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe')
  )
  $chrome = Get-Command chrome -ErrorAction SilentlyContinue
  $chromeInstalled = [bool]$chrome -or @($chromePaths | Where-Object { Test-Path $_ }).Count -gt 0

  foreach ($name in @('JUnit', 'Selenium')) {
    if ($requestedSuites -notcontains $name) { continue }
    if ($targetError) {
      Set-Blocked $name $targetError
    } elseif ($javaMajor -lt 25) {
      Set-Blocked $name "JDK 25+ is required; found: $javaVersion"
    } elseif (-not $maven) {
      Set-Blocked $name 'Maven 3.9+ is missing. Install Maven and add mvn.cmd to PATH.'
    } elseif (-not $node -or $nodeMajor -lt 22 -or -not (Test-Path $tsx)) {
      Set-Blocked $name 'Node.js 22+ and project dependencies are required. Run npm install from the repository root.'
    } elseif ($name -eq 'Selenium' -and -not $chromeInstalled) {
      Set-Blocked $name 'Google Chrome is required for Selenium. Install Chrome, then rerun this suite.'
    } else {
      $script:mavenCommandPath = if ($maven.Source) { $maven.Source } else { $maven.FullName }
      $tag = if ($name -eq 'JUnit') { 'api' } else { 'selenium' }
      Invoke-MavenSuite -Name $name -Tag $tag
    }
  }
}

if ($requestedSuites -contains 'NUnit') {
  $dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
  $node = Get-Command node -ErrorAction SilentlyContinue
  $nodeMajor = 0
  if ($node) {
    $nodeVersion = (& $node.Source --version 2>&1 | Out-String)
    if ($nodeVersion -match '^v?(\d+)') { $nodeMajor = [int]$Matches[1] }
  }
  $tsx = Join-Path $root 'node_modules\tsx\dist\cli.mjs'
  if ($targetError) {
    Set-Blocked 'NUnit' $targetError
  } elseif (-not $dotnet) {
    Set-Blocked 'NUnit' '.NET SDK 8+ is missing. Install the .NET SDK, then verify with dotnet --list-sdks.'
  } elseif (-not $node -or $nodeMajor -lt 22 -or -not (Test-Path $tsx)) {
    Set-Blocked 'NUnit' 'Node.js 22+ and project dependencies are required. Run npm install from the repository root.'
  } else {
    $sdks = & $dotnet.Source --list-sdks 2>&1
    $sdkMajors = @($sdks | ForEach-Object { if ($_ -match '^(\d+)\.') { [int]$Matches[1] } })
    if (@($sdkMajors | Where-Object { $_ -ge 8 }).Count -eq 0) {
      Set-Blocked 'NUnit' ".NET SDK 8+ is required. Installed SDKs: $($sdks -join ', ')"
    } else {
      $directory = $results.NUnit.reportDirectory
      $trxPath = Join-Path $directory 'nunit.trx'
      $logPath = Join-Path $directory 'dotnet-test.log'
      $stopwatch = [Diagnostics.Stopwatch]::StartNew()
      & $dotnet.Source test (Join-Path $root 'testing\csharp_tests\ParkX.Tests.csproj') `
        --logger "trx;LogFileName=nunit.trx" `
        --results-directory $directory `
        --verbosity minimal 2>&1 | Tee-Object -FilePath $logPath
      $exitCode = $LASTEXITCODE
      $stopwatch.Stop()
      $tests = 0
      $passed = 0
      $failed = 0
      $skipped = 0
      if (Test-Path $trxPath) {
        [xml]$trx = Get-Content -LiteralPath $trxPath -Raw
        $counters = $trx.SelectSingleNode("//*[local-name()='ResultSummary']/*[local-name()='Counters']")
        if ($counters) {
          $tests = [int]$counters.GetAttribute('total')
          $passed = [int]$counters.GetAttribute('passed')
          $failed = [int]$counters.GetAttribute('failed')
          $skipped = [int]$counters.GetAttribute('notExecuted')
        }
      }
      $results.NUnit.status = if ($exitCode -eq 0 -and $tests -gt 0 -and $failed -eq 0) { 'Passed' } else { 'Failed' }
      $results.NUnit.tests = $tests
      $results.NUnit.passed = $passed
      $results.NUnit.failed = $failed
      $results.NUnit.skipped = $skipped
      $results.NUnit.durationSeconds = [Math]::Round($stopwatch.Elapsed.TotalSeconds, 2)
      $results.NUnit.message = if ($tests -eq 0) { 'dotnet test produced no test cases.' } else { "dotnet test exit code: $exitCode." }
    }
  }
}

$runFinished = Get-Date
$orderedResults = @($allSuites | ForEach-Object { [pscustomobject]$results[$_] })
$totals = [ordered]@{
  tests = ($orderedResults | Measure-Object -Property tests -Sum).Sum
  passed = ($orderedResults | Measure-Object -Property passed -Sum).Sum
  failed = ($orderedResults | Measure-Object -Property failed -Sum).Sum
  skipped = ($orderedResults | Measure-Object -Property skipped -Sum).Sum
  durationSeconds = [Math]::Round(($runFinished - $runStarted).TotalSeconds, 2)
}
$summary = [ordered]@{
  startedAt = $runStarted.ToString('o')
  completedAt = $runFinished.ToString('o')
  selectedSuite = $Suite
  totals = $totals
  suites = $orderedResults
}
$summaryPath = Join-Path $reportsRoot 'summary.json'
$summary | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $summaryPath -Encoding UTF8

$rows = foreach ($item in $orderedResults) {
  $safeName = [Net.WebUtility]::HtmlEncode([string]$item.suite)
  $safeStatus = [Net.WebUtility]::HtmlEncode([string]$item.status)
  $safeMessage = [Net.WebUtility]::HtmlEncode([string]$item.message)
  "<tr><td>$safeName</td><td>$safeStatus</td><td>$($item.tests)</td><td>$($item.passed)</td><td>$($item.failed)</td><td>$($item.skipped)</td><td>$($item.durationSeconds)</td><td>$safeMessage</td></tr>"
}
$html = @"
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PARKX Test Run Summary</title>
<style>
body{font:15px/1.5 Segoe UI,Arial,sans-serif;max-width:1200px;margin:2rem auto;padding:0 1rem;background:#0b1020;color:#e5e7eb}
h1{color:#93c5fd}table{width:100%;border-collapse:collapse;background:#111827}th,td{padding:.65rem;border:1px solid #374151;text-align:left}th{background:#1f2937}
.totals{display:flex;gap:1rem;flex-wrap:wrap}.totals span{padding:.75rem 1rem;border:1px solid #374151;border-radius:.5rem;background:#111827}
small{color:#9ca3af}
</style>
</head>
<body>
<h1>PARKX automated test results</h1>
<p>Selected suite: $([Net.WebUtility]::HtmlEncode($Suite)) · Completed: $($runFinished.ToString('yyyy-MM-dd HH:mm:ss zzz'))</p>
<div class="totals"><span>Tests: $($totals.tests)</span><span>Passed: $($totals.passed)</span><span>Failed: $($totals.failed)</span><span>Skipped: $($totals.skipped)</span><span>Duration: $($totals.durationSeconds)s</span></div>
<table><thead><tr><th>Suite</th><th>Status</th><th>Tests</th><th>Passed</th><th>Failed</th><th>Skipped</th><th>Seconds</th><th>Details</th></tr></thead><tbody>
$($rows -join "`n")
</tbody></table>
<p><small>Blocked and Not executed suites are not counted as passed. Source data: summary.json and individual runner reports in this folder.</small></p>
</body>
</html>
"@
$html | Set-Content -LiteralPath (Join-Path $reportsRoot 'index.html') -Encoding UTF8

Write-Output ''
Write-Output "PARKX test summary: $summaryPath"
$orderedResults | Format-Table suite, status, tests, passed, failed, skipped, durationSeconds -AutoSize
Write-Output "HTML report: $(Join-Path $reportsRoot 'index.html')"

$hasFailure = @($orderedResults | Where-Object { $_.status -in @('Failed', 'Blocked') }).Count -gt 0
if ($hasFailure) {
  exit 1
}
