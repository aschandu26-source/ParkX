const suiteNames = ['Python', 'JUnit', 'NUnit', 'Selenium'];
const suiteIds = { Python: 'python', JUnit: 'junit', NUnit: 'nunit', Selenium: 'selenium' };
const state = {
  data: null,
  target: localStorage.getItem('parkx-qa-target') || '',
  connection: null,
  pollTimer: null,
  activeFilter: 'all',
};

const $ = (selector) => document.querySelector(selector);
const targetInput = $('#target-url');

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = value;
}

function formatDuration(seconds) {
  if (!Number.isFinite(Number(seconds))) return '—';
  const value = Number(seconds);
  if (value < 1) return `${Math.round(value * 1000)} ms`;
  if (value < 60) return `${value.toFixed(2)} s`;
  const minutes = Math.floor(value / 60);
  return `${minutes}m ${Math.round(value % 60)}s`;
}

function formatDate(value, options = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...options,
  }).format(date);
}

function displayCount(value) {
  return Number.isFinite(Number(value)) ? Number(value).toLocaleString() : '—';
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || `Request failed with HTTP ${response.status}`);
  return value;
}

function updateConnectionView() {
  const connection = state.connection;
  const status = $('#connection-state');
  const dot = status.querySelector('.state-dot');
  const label = status.lastElementChild;
  dot.className = `state-dot ${connection?.pending ? 'state-pending' : connection?.ok ? 'state-online' : connection ? 'state-offline' : 'state-unknown'}`;
  label.textContent = connection?.pending
    ? 'Checking connection…'
    : connection
      ? connection.ok ? `Connected · ${connection.service || 'PARKX'}` : 'Connection unavailable'
      : 'Not checked';
  setText('#sidebar-connection-label', connection?.pending
    ? 'Checking…'
    : connection
      ? connection.ok ? 'Connected' : 'Unavailable'
      : 'Not checked');
  $('#sidebar-connection-dot').className = `tiny-status ${connection?.pending ? 'pending' : connection?.ok ? 'online' : connection ? 'offline' : ''}`;

  const target = state.target || 'Target URL not set';
  setText('#sidebar-target', target);
  const openLink = $('#open-target-link');
  if (state.target) {
    try {
      const url = new URL(state.target);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        openLink.href = url.href;
        openLink.classList.remove('is-disabled');
        return;
      }
    } catch { /* Invalid persisted URLs remain editable in the input. */ }
  }
  openLink.href = '#';
  openLink.classList.add('is-disabled');
}

async function checkConnection() {
  const url = targetInput.value.trim();
  if (!url) {
    state.connection = { ok: false, message: 'Enter the target application URL first.' };
    updateConnectionView();
    return;
  }
  state.target = url;
  localStorage.setItem('parkx-qa-target', url);
  state.connection = { pending: true };
  updateConnectionView();
  const button = $('#check-connection-button');
  button.disabled = true;
  button.textContent = 'Checking…';
  try {
    state.connection = await requestJson('/api/connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
  } catch (error) {
    state.connection = { ok: false, message: error.message, checkedAt: new Date().toISOString() };
  } finally {
    button.disabled = false;
    button.textContent = 'Check connection';
    updateConnectionView();
    showToast(state.connection.ok
      ? 'PARKX health check passed.'
      : state.connection.message || 'PARKX health check failed.',
      state.connection.ok ? 'success' : 'error');
  }
}

function renderConnection() {
  const status = $('#connection-state');
  const dot = status.querySelector('.state-dot');
  const label = status.lastElementChild;
  if (state.connection?.pending) {
    dot.className = 'state-dot state-pending';
    label.textContent = 'Checking connection…';
    setText('#sidebar-connection-label', 'Checking…');
    $('#sidebar-connection-dot').className = 'tiny-status pending';
  } else {
    updateConnectionView();
  }
}

function setRunStatus(status) {
  const element = $('#overall-status');
  const dot = document.createElement('span');
  dot.className = `state-dot ${status === 'Passed' ? 'state-online' : status === 'Failed' || status === 'Blocked' ? 'state-offline' : status === 'Running' ? 'state-pending' : 'state-unknown'}`;
  element.replaceChildren(dot, document.createTextNode(status || 'No run data'));
}

function renderMetrics(summary) {
  const totals = summary?.totals;
  if (!totals) {
    ['#metric-total', '#metric-passed', '#metric-failed', '#metric-skipped',
      '#legend-passed', '#legend-failed', '#legend-skipped', '#legend-total'].forEach((selector) => setText(selector, '—'));
    setText('#execution-percent', '—');
    $('#result-ring').style.setProperty('--pass-share', '0%');
    $('#result-ring').style.setProperty('--fail-share', '0%');
    setRunStatus('No run data');
    setText('#run-started', '—');
    setText('#run-duration', '—');
    setText('#run-suite', '—');
    return;
  }
  const { tests = 0, passed = 0, failed = 0, skipped = 0, durationSeconds = 0 } = totals;
  setText('#metric-total', displayCount(tests));
  setText('#metric-passed', displayCount(passed));
  setText('#metric-failed', displayCount(failed));
  setText('#metric-skipped', displayCount(skipped));
  setText('#legend-passed', displayCount(passed));
  setText('#legend-failed', displayCount(failed));
  setText('#legend-skipped', displayCount(skipped));
  setText('#legend-total', displayCount(tests));
  const executed = passed + failed + skipped;
  const percent = tests > 0 ? Math.round((executed / tests) * 100) : 0;
  setText('#execution-percent', `${percent}%`);
  const passShare = tests ? (passed / tests) * 100 : 0;
  const failShare = tests ? (failed / tests) * 100 : 0;
  $('#result-ring').style.setProperty('--pass-share', `${passShare}%`);
  $('#result-ring').style.setProperty('--fail-share', `${passShare + failShare}%`);
  setText('#run-started', formatDate(summary.startedAt));
  setText('#run-duration', formatDuration(durationSeconds));
  setText('#run-suite', summary.selectedSuite || '—');
  const failedSuite = (summary.suites || []).some((suite) => ['Failed', 'Blocked'].includes(suite.status));
  setRunStatus(failedSuite ? 'Failed' : summary.selectedSuite ? 'Passed' : 'No run data');
}

function renderSuiteCards(summary) {
  for (const suiteName of suiteNames) {
    const suite = summary?.suites?.find((item) => item.suite === suiteName);
    const key = suiteIds[suiteName];
    const status = suite?.status ?? 'Not run';
    const card = document.querySelector(`[data-suite="${suiteName}"]`);
    card.dataset.status = status.toLowerCase().replaceAll(' ', '-');
    setText(`#suite-state-${key}`, status);
    setText(`#suite-pass-${key}`, suite ? displayCount(suite.passed) : '—');
    setText(`#suite-fail-${key}`, suite ? displayCount(suite.failed) : '—');
    setText(`#suite-time-${key}`, suite?.status === 'Not executed' ? 'Not selected' : suite ? formatDuration(suite.durationSeconds) : 'No execution');
    const infra = $(`#infra-${key}`);
    infra.textContent = status;
    infra.className = `infra-status ${status.toLowerCase()}`;
  }
}

function caseStatusClass(status) {
  return status.toLowerCase();
}

function renderCases() {
  const cases = state.data?.cases || [];
  const search = $('#case-search').value.trim().toLowerCase();
  const filter = $('#status-filter').value;
  const filtered = cases.filter((item) => {
    const matchesStatus = filter === 'all' || item.status === filter;
    const matchesSearch = !search ||
      `${item.name} ${item.className} ${item.suite} ${item.failure}`.toLowerCase().includes(search);
    return matchesStatus && matchesSearch;
  });
  const body = $('#cases-body');
  body.replaceChildren();
  for (const item of filtered) {
    const row = document.createElement('tr');
    const nameCell = document.createElement('td');
    const name = document.createElement('strong');
    name.className = 'case-name';
    name.textContent = item.name;
    nameCell.append(name);
    if (item.className) {
      const className = document.createElement('small');
      className.className = 'case-class';
      className.textContent = item.className;
      nameCell.append(className);
    }

    const suiteCell = document.createElement('td');
    const suiteBadge = document.createElement('span');
    suiteBadge.className = `framework-badge framework-${suiteIds[item.suite] || 'default'}`;
    suiteBadge.textContent = item.suite;
    suiteCell.append(suiteBadge);

    const statusCell = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `result-badge result-${caseStatusClass(item.status)}`;
    badge.textContent = item.status;
    statusCell.append(badge);

    const durationCell = document.createElement('td');
    durationCell.className = 'mono-cell';
    durationCell.textContent = formatDuration(item.durationSeconds);

    const detailCell = document.createElement('td');
    if (item.failure) {
      const details = document.createElement('details');
      details.className = 'case-details';
      const summary = document.createElement('summary');
      summary.textContent = 'View details';
      const message = document.createElement('pre');
      message.textContent = item.failure;
      details.append(summary, message);
      detailCell.append(details);
    } else {
      detailCell.textContent = '—';
      detailCell.className = 'muted-cell';
    }
    row.append(nameCell, suiteCell, statusCell, durationCell, detailCell);
    body.append(row);
  }
  setText('#case-count', `${filtered.length} of ${cases.length} test cases`);
  $('#cases-empty').classList.toggle('hidden', filtered.length > 0);
}

function renderHistory(history = []) {
  const container = $('#history-list');
  container.replaceChildren();
  setText('#history-count', `${history.length} run${history.length === 1 ? '' : 's'}`);
  $('#history-empty').classList.toggle('hidden', history.length > 0);
  for (const run of history.slice(0, 6)) {
    const row = document.createElement('div');
    row.className = 'history-row';
    const icon = document.createElement('span');
    icon.className = `history-icon ${run.totals?.failed ? 'history-failed' : 'history-passed'}`;
    icon.textContent = run.totals?.failed ? '!' : '✓';
    const info = document.createElement('span');
    info.className = 'history-info';
    const title = document.createElement('strong');
    title.textContent = `${run.selectedSuite || 'Test'} execution`;
    const date = document.createElement('small');
    date.textContent = formatDate(run.completedAt);
    info.append(title, date);
    const result = document.createElement('span');
    result.className = `history-result ${run.totals?.failed ? 'danger-text' : 'success-text'}`;
    result.textContent = `${displayCount(run.totals?.passed)} / ${displayCount(run.totals?.tests)} passed`;
    row.append(icon, info, result);
    container.append(row);
  }
}

function renderRunner(runner) {
  const active = Boolean(runner?.active);
  $('#runner-banner').classList.toggle('hidden', !active);
  const errorPanel = $('#runner-error');
  errorPanel.textContent = runner?.error || '';
  errorPanel.classList.toggle('hidden', !runner?.error);
  $('#run-all-button').disabled = active;
  document.querySelectorAll('[data-run-suite]').forEach((button) => { button.disabled = active; });
  if (active) {
    setText('#runner-title', `Running ${runner.suite || 'test'} suite`);
    const output = (runner.output || []).filter(Boolean).slice(-3).join(' · ');
    setText('#runner-detail', output || 'The isolated test runner is starting…');
    setRunStatus('Running');
    if (!state.pollTimer) {
      state.pollTimer = window.setInterval(loadDashboard, 1500);
    }
  } else if (state.pollTimer) {
    window.clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

function renderDashboard(data) {
  state.data = data;
  renderMetrics(data.summary);
  renderSuiteCards(data.summary);
  renderCases();
  renderHistory(data.history || []);
  renderRunner(data.runner);
  setText('#last-updated', `Updated ${new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date())}`);
  if (data.summary) setText('#suites-subtitle', `Latest run · ${formatDate(data.summary.completedAt)}`);
}

async function loadDashboard() {
  try {
    const data = await requestJson('/api/dashboard');
    if (!state.target && data.defaultTarget) {
      state.target = data.defaultTarget;
      targetInput.value = state.target;
    }
    renderDashboard(data);
    return data;
  } catch (error) {
    showToast(`Could not load test reports: ${error.message}`, 'error');
    return null;
  }
}

async function runSuite(suite) {
  try {
    const result = await requestJson('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ suite }),
    });
    showToast(`${result.suite} test run started.`, 'info');
    await loadDashboard();
  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function exportReport() {
  try {
    const report = await requestJson('/api/report');
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const downloadLink = document.createElement('a');
    downloadLink.href = URL.createObjectURL(blob);
    downloadLink.download = `parkx-qa-report-${new Date().toISOString().slice(0, 10)}.json`;
    downloadLink.click();
    URL.revokeObjectURL(downloadLink.href);
    showToast('Actual test report exported.', 'success');
  } catch (error) {
    showToast(`Report export failed: ${error.message}`, 'error');
  }
}

function showToast(message, type = 'info') {
  let toast = $('#toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.dataset.type = type;
  toast.classList.add('is-visible');
  clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove('is-visible'), 4400);
}

function updateClock() {
  setText('#local-clock', new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date()));
}

function bindEvents() {
  $('#check-connection-button').addEventListener('click', checkConnection);
  targetInput.addEventListener('change', () => {
    state.target = targetInput.value.trim();
    localStorage.setItem('parkx-qa-target', state.target);
    state.connection = null;
    renderConnection();
    updateConnectionView();
  });
  $('#run-all-button').addEventListener('click', () => runSuite('All'));
  document.querySelectorAll('[data-run-suite]').forEach((button) => {
    button.addEventListener('click', () => runSuite(button.dataset.runSuite));
  });
  $('#refresh-button').addEventListener('click', loadDashboard);
  $('#runner-refresh').addEventListener('click', loadDashboard);
  $('#case-search').addEventListener('input', renderCases);
  $('#status-filter').addEventListener('change', renderCases);
  $('#export-report').addEventListener('click', exportReport);
  document.querySelectorAll('.primary-nav .nav-item').forEach((link) => {
    link.addEventListener('click', () => {
      document.querySelectorAll('.primary-nav .nav-item').forEach((item) => item.classList.remove('is-active'));
      link.classList.add('is-active');
    });
  });
}

targetInput.value = state.target;
bindEvents();
updateConnectionView();
updateClock();
window.setInterval(updateClock, 1000);
loadDashboard().then(() => {
  if (state.target) checkConnection();
});
