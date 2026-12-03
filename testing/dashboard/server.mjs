import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dashboardDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(dashboardDirectory, '..', '..');
const reportsDirectory = path.join(projectRoot, 'testing', 'reports');
const historyFile = path.join(reportsDirectory, 'history.json');
const defaultTarget = 'https://appreciation-private-clear-purpose.trycloudflare.com/';
const validSuites = new Set(['All', 'Python', 'JUnit', 'NUnit', 'Selenium']);
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

let runner = {
  active: false,
  suite: null,
  startedAt: null,
  completedAt: null,
  output: [],
  error: null,
  exitCode: null,
};

function decodeXml(value = '') {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseAttributes(source = '') {
  const attributes = {};
  const pattern = /([:\w.-]+)\s*=\s*(["'])(.*?)\2/g;
  for (const match of source.matchAll(pattern)) {
    attributes[match[1]] = decodeXml(match[3]);
  }
  return attributes;
}

function xmlNodes(source, tagName) {
  const pattern = new RegExp(
    `<${tagName}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/${tagName}\\s*>)`,
    'g',
  );
  return [...source.matchAll(pattern)].map((match) => ({
    attributes: parseAttributes(match[1]),
    content: match[2] ?? '',
  }));
}

function xmlText(source, tagName) {
  const match = source.match(
    new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}\\s*>`, 'i'),
  );
  if (!match) return '';
  return decodeXml(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '').trim());
}

function secondsFromTimeSpan(value = '') {
  const match = value.match(/^(?:(\d+)\.)?(\d{1,2}):(\d{2}):(\d{2}(?:\.\d+)?)$/);
  if (!match) return 0;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2]);
  const minutes = Number(match[3]);
  const seconds = Number(match[4]);
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

export function parseJunitCases(source, suite) {
  return xmlNodes(source, 'testcase').map(({ attributes, content }) => {
    const failure = xmlNodes(content, 'failure')[0] ?? xmlNodes(content, 'error')[0];
    const skipped = xmlNodes(content, 'skipped').length > 0;
    return {
      id: `${suite}:${attributes.classname ?? ''}:${attributes.name ?? ''}`,
      suite,
      className: attributes.classname ?? '',
      name: attributes.name ?? 'Unnamed test',
      status: failure ? 'Failed' : skipped ? 'Skipped' : 'Passed',
      durationSeconds: Number(attributes.time ?? 0),
      failure: failure
        ? [failure.attributes.message, xmlText(content, 'failure'), xmlText(content, 'error')]
            .filter(Boolean)
            .join('\n')
            .slice(0, 5000)
        : '',
    };
  });
}

export function parseNunitCases(source) {
  return xmlNodes(source, 'UnitTestResult').map(({ attributes, content }) => {
    const outcome = (attributes.outcome ?? '').toLowerCase();
    const status = outcome === 'passed'
      ? 'Passed'
      : outcome === 'notexecuted' || outcome === 'inconclusive'
        ? 'Skipped'
        : 'Failed';
    const message = xmlText(content, 'Message');
    const stack = xmlText(content, 'StackTrace');
    return {
      id: `NUnit:${attributes.testId ?? attributes.testName ?? ''}`,
      suite: 'NUnit',
      className: '',
      name: attributes.testName ?? 'Unnamed test',
      status,
      durationSeconds: secondsFromTimeSpan(attributes.duration),
      failure: status === 'Failed' ? [message, stack].filter(Boolean).join('\n') : '',
    };
  });
}

async function readJson(filePath, fallback = null) {
  try {
    const source = await readFile(filePath, 'utf8');
    return JSON.parse(source.replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function listJUnitCases(folder, suite) {
  let names;
  try {
    const { readdir } = await import('node:fs/promises');
    names = await readdir(folder);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const reportNames = names.filter((name) => /^TEST-.*\.xml$/i.test(name));
  const cases = [];
  for (const name of reportNames) {
    const source = await readFile(path.join(folder, name), 'utf8');
    cases.push(...parseJunitCases(source, suite));
  }
  return cases;
}

async function readReportData() {
  const summary = await readJson(path.join(reportsDirectory, 'summary.json'));
  if (!summary) {
    return {
      summary: null,
      cases: [],
      history: await readJson(historyFile, []),
    };
  }

  const suiteStatuses = new Map(
    (summary.suites ?? []).map((suite) => [suite.suite, suite.status]),
  );
  const cases = [];
  const readIfExecuted = async (suite, task) => {
    if (['Passed', 'Failed'].includes(suiteStatuses.get(suite))) {
      cases.push(...await task());
    }
  };

  await readIfExecuted('Python', async () => {
    const source = await readFile(path.join(reportsDirectory, 'python', 'junit.xml'), 'utf8');
    return parseJunitCases(source, 'Python');
  });
  await readIfExecuted('JUnit', () =>
    listJUnitCases(path.join(reportsDirectory, 'junit'), 'JUnit'));
  await readIfExecuted('Selenium', () =>
    listJUnitCases(path.join(reportsDirectory, 'selenium'), 'Selenium'));
  await readIfExecuted('NUnit', async () => {
    const source = await readFile(path.join(reportsDirectory, 'nunit', 'nunit.trx'), 'utf8');
    return parseNunitCases(source);
  });

  return {
    summary,
    cases,
    history: await readJson(historyFile, []),
  };
}

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

async function readRequestBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) {
      const error = new Error('Request body is too large.');
      error.statusCode = 413;
      throw error;
    }
  }
  return body ? JSON.parse(body) : {};
}

function safeTargetUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) {
    throw new Error('Enter a valid HTTP or HTTPS target URL.');
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Enter a valid HTTP or HTTPS target URL.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname ||
      parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Target must be an HTTP(S) URL without credentials, query, or fragment.');
  }
  return parsed;
}

async function checkConnection(targetValue) {
  const target = safeTargetUrl(targetValue);
  const healthUrl = new URL('api/health', target.href.endsWith('/') ? target : `${target.href}/`);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(healthUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      signal: controller.signal,
    });
    const body = await response.text();
    let payload = null;
    try {
      payload = JSON.parse(body);
    } catch {
      payload = null;
    }
    if (!response.ok) {
      return {
        ok: false,
        statusCode: response.status,
        checkedAt: new Date().toISOString(),
        message: `Health endpoint returned HTTP ${response.status}.`,
        service: payload?.service ?? null,
      };
    }
    if (payload?.ok !== true) {
      return {
        ok: false,
        statusCode: response.status,
        checkedAt: new Date().toISOString(),
        message: 'Health endpoint responded, but did not return the expected ok=true signal.',
        service: payload?.service ?? null,
      };
    }
    return {
      ok: true,
      statusCode: response.status,
      checkedAt: new Date().toISOString(),
      message: 'PARKX health endpoint is responding.',
      service: payload.service ?? 'PARKX',
    };
  } catch (error) {
    const causeCode = error.cause?.code;
    const message = error.name === 'AbortError'
      ? 'Connection timed out after 9 seconds.'
      : causeCode === 'ENOTFOUND'
        ? `DNS lookup failed for ${target.hostname}.`
        : causeCode === 'EAI_AGAIN'
          ? `DNS lookup temporarily failed for ${target.hostname}.`
          : `Connection failed: ${error.cause?.message ?? error.message}`;
    return { ok: false, statusCode: null, checkedAt: new Date().toISOString(), message };
  } finally {
    clearTimeout(timeout);
  }
}

async function appendHistory() {
  const { summary } = await readReportData();
  if (!summary) return;
  if (new Date(summary.completedAt).getTime() <= new Date(runner.startedAt).getTime()) return;
  const history = await readJson(historyFile, []);
  const record = {
    id: randomUUID(),
    selectedSuite: summary.selectedSuite,
    startedAt: summary.startedAt,
    completedAt: summary.completedAt,
    totals: summary.totals,
    suites: summary.suites,
  };
  const updated = [record, ...history.filter((item) => item.completedAt !== record.completedAt)]
    .slice(0, 30);
  await writeFile(historyFile, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
}

function appendOutput(chunk) {
  const lines = `${runner.output.join('\n')}${chunk.toString()}`.split(/\r?\n/);
  runner.output = lines.slice(-80);
}

function startTestRun(suite) {
  const env = { ...process.env };
  delete env.PARKX_API_URL;
  delete env.PARKX_BASE_URL;
  delete env.PARKX_ALLOW_TEST_TARGET_MUTATIONS;
  runner = {
    active: true,
    suite,
    startedAt: new Date().toISOString(),
    completedAt: null,
    output: [],
    error: null,
    exitCode: null,
  };

  const child = spawn(
    process.env.POWERSHELL_EXE || 'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      path.join(projectRoot, 'run-tests.ps1'),
      '-Suite',
      suite,
    ],
    {
      cwd: projectRoot,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  child.stdout.on('data', appendOutput);
  child.stderr.on('data', appendOutput);
  child.on('error', (error) => {
    runner.active = false;
    runner.completedAt = new Date().toISOString();
    runner.error = error.message;
  });
  child.on('close', async (code) => {
    runner.active = false;
    runner.exitCode = code;
    runner.completedAt = new Date().toISOString();
    try {
      await appendHistory();
    } catch (error) {
      runner.error = `Test run completed, but history could not be saved: ${error.message}`;
    }
  });
}

async function serveStatic(request, response, pathname) {
  const relativePath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  const filePath = path.resolve(dashboardDirectory, relativePath);
  if (!filePath.startsWith(`${dashboardDirectory}${path.sep}`) &&
      filePath !== path.join(dashboardDirectory, 'index.html')) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }
  try {
    const content = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(filePath)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    response.end(content);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500);
    response.end(error.code === 'ENOENT' ? 'Not found' : 'Unable to read file');
  }
}

export function createDashboardServer() {
  return http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; script-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    );

    const requestUrl = new URL(request.url, 'http://127.0.0.1');
    if (requestUrl.pathname === '/api/dashboard' && request.method === 'GET') {
      try {
        const data = await readReportData();
        sendJson(response, 200, {
          ...data,
          runner: {
            active: runner.active,
            suite: runner.suite,
            startedAt: runner.startedAt,
            completedAt: runner.completedAt,
            output: runner.output,
            error: runner.error,
            exitCode: runner.exitCode,
          },
          defaultTarget,
        });
      } catch (error) {
        sendJson(response, 500, { error: `Unable to read test reports: ${error.message}` });
      }
      return;
    }

    if (requestUrl.pathname === '/api/run' && request.method === 'POST') {
      try {
        if (runner.active) {
          sendJson(response, 409, { error: 'A test run is already in progress.' });
          return;
        }
        const body = await readRequestBody(request);
        const suite = body.suite;
        if (!validSuites.has(suite)) {
          sendJson(response, 400, { error: 'Select All, Python, JUnit, NUnit, or Selenium.' });
          return;
        }
        startTestRun(suite);
        sendJson(response, 202, { accepted: true, suite });
      } catch (error) {
        sendJson(response, error.statusCode ?? 400, { error: error.message });
      }
      return;
    }

    if (requestUrl.pathname === '/api/connection' && request.method === 'POST') {
      try {
        const body = await readRequestBody(request);
        const result = await checkConnection(body.url);
        sendJson(response, 200, result);
      } catch (error) {
        sendJson(response, error.statusCode ?? 400, {
          ok: false,
          checkedAt: new Date().toISOString(),
          message: error.message,
        });
      }
      return;
    }

    if (requestUrl.pathname === '/api/report' && request.method === 'GET') {
      try {
        const data = await readReportData();
        sendJson(response, 200, {
          generatedAt: new Date().toISOString(),
          summary: data.summary,
          cases: data.cases,
          history: data.history,
        });
      } catch (error) {
        sendJson(response, 500, { error: `Unable to export report: ${error.message}` });
      }
      return;
    }

    if (requestUrl.pathname.startsWith('/reports/')) {
      const relativePath = requestUrl.pathname.slice('/reports/'.length);
      if (!['index.html', 'summary.json'].includes(relativePath)) {
        response.writeHead(404);
        response.end('Not found');
        return;
      }
      try {
        const report = await readFile(path.join(reportsDirectory, relativePath));
        response.writeHead(200, {
          'Content-Type': mimeTypes[path.extname(relativePath)],
          'Cache-Control': 'no-store',
        });
        response.end(report);
      } catch (error) {
        response.writeHead(error.code === 'ENOENT' ? 404 : 500);
        response.end(error.code === 'ENOENT' ? 'Report not found' : 'Unable to read report');
      }
      return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD, POST' });
      response.end();
      return;
    }
    await serveStatic(request, response, requestUrl.pathname);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.QA_DASHBOARD_PORT ?? 4174);
  const server = createDashboardServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`PARKX QA Dashboard available at http://127.0.0.1:${port}`);
    console.log('The dashboard runs suites against isolated local test data.');
  });
}
