'use strict';

/* =========================================
   OXIDE PREDICTIONS — FRONTEND APPLICATION
   Works with the existing server.js API
========================================= */

const $ = (id) => document.getElementById(id);

let fixtures = [];
let selectedFixture = null;
let selectedSport = 'football';

/* ---------- GENERAL HELPERS ---------- */

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[character]);
}

function showToast(message) {
  const toast = $('toast');

  if (!toast) {
    console.log(message);
    return;
  }

  toast.textContent = message;
  toast.classList.add('show');

  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    toast.classList.remove('show');
  }, 3500);
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error || data.message || `Request failed (${response.status})`
    );
  }

  return data;
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function safeImageUrl(url) {
  if (typeof url !== 'string') return '';
  return /^https:\/\/[^"'<> ]+$/i.test(url) ? url : '';
}

function formatDate(dateValue) {
  if (!dateValue) return 'Date unavailable';

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return date.toLocaleString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatPercent(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return '—';

  const percentage = number <= 1 ? number * 100 : number;
  return `${Math.round(percentage)}%`;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

/* ---------- API STATUS ---------- */

async function checkApiHealth() {
  try {
    const data = await apiRequest('/api/health');

    setText('dataStatus', data.fixturesConfigured
      ? 'FOOTBALL DATA CONNECTED'
      : 'FOOTBALL DATA NOT CONFIGURED'
    );

    setText('dataDetail', data.fixturesConfigured
      ? 'Fixture service is available.'
      : 'The football data API token is not configured on the server.'
    );
  } catch (error) {
    setText('dataStatus', 'API CONNECTION ISSUE');
    setText('dataDetail', error.message);
  }
}

/* ---------- FIXTURES ---------- */

async function loadFixtures() {
  const list = $('fixturesList');

  if (list) {
    list.innerHTML = '<p class="muted">Loading football fixtures...</p>';
  }

  try {
    const data = await apiRequest('/api/matches');
    fixtures = Array.isArray(data.matches) ? data.matches : [];

    renderFixtures();
    showToast(`${fixtures.length} fixtures loaded.`);
  } catch (error) {
    fixtures = [];

    if (list) {
      list.innerHTML = `
        <p class="muted">
          Fixtures could not be loaded: ${escapeHtml(error.message)}
        </p>
      `;
    }

    setText('fixtureCount', '0 fixtures');
    showToast('Unable to load fixtures.');
  }
}

function renderFixtures() {
  const list = $('fixturesList');

  setText('fixtureCount', `${fixtures.length} fixtures`);

  if (!list) return;

  if (fixtures.length === 0) {
    list.innerHTML = `
      <p class="muted">
        No fixtures are currently available. Try refreshing later.
      </p>
    `;
    return;
  }

  list.innerHTML = fixtures.map((match, index) => {
    const home = escapeHtml(match.homeTeam || 'Home team');
    const away = escapeHtml(match.awayTeam || 'Away team');
    const competition = escapeHtml(match.competition || 'Football');
    const date = escapeHtml(formatDate(match.utcDate));
    const homeCrest = safeImageUrl(match.homeCrest);
    const awayCrest = safeImageUrl(match.awayCrest);
    const status = escapeHtml(match.status || 'SCHEDULED');

    return `
      <article class="fixture-card">
        <div class="fixture-meta">
          <span>${competition}</span>
          <span>${date}</span>
        </div>

        <div class="fixture-teams">
          <div class="fixture-team">
            ${homeCrest
              ? `<img src="${homeCrest}" alt="" class="team-crest">`
              : ''}
            <strong>${home}</strong>
          </div>

          <span class="fixture-versus">VS</span>

          <div class="fixture-team">
            ${awayCrest
              ? `<img src="${awayCrest}" alt="" class="team-crest">`
              : ''}
            <strong>${away}</strong>
          </div>
        </div>

        <div class="fixture-meta">
          <span>${status}</span>
        </div>

        <button
          type="button"
          class="select-fixture-btn"
          data-fixture-index="${index}">
          SELECT &amp; ANALYSE THIS MATCH
        </button>
      </article>
    `;
  }).join('');
}

function selectMatch(index) {
  const match = fixtures[index];

  if (!match) {
    showToast('That fixture could not be selected.');
    return;
  }

  selectedFixture = match;

  if ($('homeTeam')) $('homeTeam').value = match.homeTeam || '';
  if ($('awayTeam')) $('awayTeam').value = match.awayTeam || '';

  const calculator = $('calculator');

  if (calculator) {
    calculator.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  showToast(`${match.homeTeam} vs ${match.awayTeam} selected.`);
}

/* ---------- TEAM FORM ---------- */

async function loadTeamForm(match) {
  if (!match.homeTeamId || !match.awayTeamId) {
    throw new Error('Team IDs are missing for this fixture.');
  }

  const query = new URLSearchParams({
    homeTeamId: match.homeTeamId,
    awayTeamId: match.awayTeamId
  });

  return apiRequest(`/api/team-form?${query.toString()}`);
}

function calculateGoalEstimates(form) {
  const home = form.home?.summary;
  const away = form.away?.summary;

  if (!home || !away) {
    throw new Error('Recent team statistics are unavailable.');
  }

  const homeScored = Number(home.averageScored);
  const homeConceded = Number(home.averageConceded);
  const awayScored = Number(away.averageScored);
  const awayConceded = Number(away.averageConceded);

  const values = [
    homeScored,
    homeConceded,
    awayScored,
    awayConceded
  ];

  if (!values.every(Number.isFinite)) {
    throw new Error('The team statistics are incomplete.');
  }

  return {
    homeGoals: clamp(((homeScored + awayConceded) / 2) * 1.05, 0.1, 4),
    awayGoals: clamp(((awayScored + homeConceded) / 2) * 0.95, 0.1, 4)
  };
}

/* ---------- ANALYSIS DISPLAY ---------- */

function renderTeamSummary(teamName, summary) {
  if (!summary) return '';

  return `
    <div class="team-summary">
      <h4>${escapeHtml(teamName)}</h4>
      <p>
        Played: ${escapeHtml(summary.played ?? '—')} |
        Wins: ${escapeHtml(summary.wins ?? '—')} |
        Draws: ${escapeHtml(summary.draws ?? '—')} |
        Losses: ${escapeHtml(summary.losses ?? '—')}
      </p>
      <p>
        Goals scored: ${escapeHtml(summary.goalsScored ?? '—')} |
        Goals conceded: ${escapeHtml(summary.goalsConceded ?? '—')}
      </p>
      <p>
        Average scored: ${escapeHtml(summary.averageScored ?? '—')} |
        Average conceded: ${escapeHtml(summary.averageConceded ?? '—')}
      </p>
    </div>
  `;
}

function renderRecentMatches(teamName, matches) {
  if (!Array.isArray(matches) || matches.length === 0) return '';

  return `
    <div class="recent-team-form">
      <h4>${escapeHtml(teamName)} — Recent matches</h4>
      <ul>
        ${matches.slice(0, 5).map((match) => `
          <li>
            <strong>${escapeHtml(match.result || '')}</strong>
            ${escapeHtml(match.opponent || 'Opponent')}
            (${escapeHtml(match.scored ?? '—')}–${escapeHtml(match.conceded ?? '—')})
          </li>
        `).join('')}
      </ul>
    </div>
  `;
}

function renderAnalysis(data, form = null, homeName = '', awayName = '') {
  const target = $('analysisResult');

  if (!target) return;

  const probabilities = data.probabilities || {};
  const expected = data.expectedGoals || {};

  const markets = [
    ['Home win', probabilities.homeWin],
    ['Draw', probabilities.draw],
    ['Away win', probabilities.awayWin],
    ['Over 1.5 goals', probabilities.over15],
    ['Over 2.5 goals', probabilities.over25],
    ['Over 3.5 goals', probabilities.over35],
    ['Under 2.5 goals', probabilities.under25],
    ['Both teams to score — Yes', probabilities.bttsYes],
    ['Both teams to score — No', probabilities.bttsNo]
  ];

  let html = `
    <div class="analysis-output">
      <h3>${escapeHtml(homeName)} vs ${escapeHtml(awayName)}</h3>

      <div class="expected-goals">
        <p>Expected goals</p>
        <strong>
          ${escapeHtml(expected.home ?? '—')}
          –
          ${escapeHtml(expected.away ?? '—')}
        </strong>
        <p>Total: ${escapeHtml(expected.total ?? '—')}</p>
      </div>

      <h4>Model probabilities</h4>
      <div class="probability-list">
        ${markets.map(([label, value]) => `
          <div class="probability-row">
            <span>${escapeHtml(label)}</span>
            <strong>${formatPercent(value)}</strong>
          </div>
        `).join('')}
      </div>
  `;

  if (form) {
    html += `
      <h3>Recent team form</h3>
      ${renderTeamSummary(homeName, form.home?.summary)}
      ${renderTeamSummary(awayName, form.away?.summary)}
      ${renderRecentMatches(homeName, form.home?.matches)}
      ${renderRecentMatches(awayName, form.away?.matches)}
    `;
  }

  html += `
      <p class="analysis-disclaimer">
        ${escapeHtml(data.note || 'These are statistical estimates, not guaranteed outcomes.')}
      </p>
      <p class="analysis-disclaimer">
        Probabilities are model estimates. Check team news, line-ups and market odds
        before making any betting decision. Never stake money you cannot afford to lose.
      </p>
    </div>
  `;

  target.innerHTML = html;
}

/* ---------- RUN ANALYSIS ---------- */

async function analyseMatch() {
  const homeName = $('homeTeam')?.value.trim() || '';
  const awayName = $('awayTeam')?.value.trim() || '';

  if (!homeName || !awayName) {
    showToast('Enter or select both teams first.');
    return;
  }

  const button = $('analyseBtn');

  if (button) {
    button.disabled = true;
    button.textContent = 'ANALYSING...';
  }

  const target = $('analysisResult');

  if (target) {
    target.innerHTML = '<p class="muted">Preparing match analysis...</p>';
  }

  try {
    let homeGoals;
    let awayGoals;
    let form = null;

    const isSelectedFixture =
      selectedFixture &&
      selectedFixture.homeTeam === homeName &&
      selectedFixture.awayTeam === awayName;

    if (isSelectedFixture) {
      if (!selectedFixture.homeTeamId || !selectedFixture.awayTeamId) {
        throw new Error('This fixture has no team IDs for form analysis.');
      }

      if (target) {
        target.innerHTML = '<p class="muted">Checking recent team form...</p>';
      }

      form = await loadTeamForm(selectedFixture);

      const estimates = calculateGoalEstimates(form);
      homeGoals = estimates.homeGoals;
      awayGoals = estimates.awayGoals;
    } else {
      homeGoals = Number($('homeGoals')?.value);
      awayGoals = Number($('awayGoals')?.value);

      if (
        !Number.isFinite(homeGoals) ||
        !Number.isFinite(awayGoals) ||
        homeGoals <= 0 ||
        awayGoals <= 0
      ) {
        throw new Error('Enter valid goal estimates greater than zero.');
      }

      selectedFixture = null;
    }

    const result = await apiRequest('/api/analyze', {
      method: 'POST',
      body: JSON.stringify({
        homeTeam: homeName,
        awayTeam: awayName,
        homeGoals,
        awayGoals
      })
    });

    renderAnalysis(result, form, homeName, awayName);
    showToast('Match analysis completed.');
  } catch (error) {
    if (target) {
      target.innerHTML = `
        <p class="muted">
          Analysis could not be completed: ${escapeHtml(error.message)}
        </p>
      `;
    }

    showToast(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'ANALYSE MATCH';
    }
  }
}

/* ---------- BETTING SLIP REVIEW ---------- */

async function importSlip() {
  const slipText = $('slipText')?.value.trim() || '';
  const bookingCode = $('bookingCode')?.value.trim() || '';
  const target = $('importResult');

  if (!slipText && !bookingCode) {
    showToast('Paste your selections or enter a booking code.');
    return;
  }

  if (target) {
    target.innerHTML = '<p class="muted">Reviewing your selections...</p>';
  }

  const button = $('importBtn');
  if (button) button.disabled = true;

  try {
    const data = await apiRequest('/api/import-slip', {
      method: 'POST',
      body: JSON.stringify({
        text: slipText,
        bookingCode
      })
    });

    const selections = Array.isArray(data.selections)
      ? data.selections
      : [];

    if (target) {
      target.innerHTML = `
        <div class="slip-review">
          <h3>Slip review</h3>
          <p>${selections.length} selection(s) received.</p>
          ${selections.map((selection, index) => `
            <div class="slip-selection">
              <strong>Selection ${index + 1}</strong>
              <p>${escapeHtml(selection.originalText || 'Selection details unavailable')}</p>
              ${selection.needsReview
                ? '<p class="muted">This selection needs manual review.</p>'
                : ''}
            </div>
          `).join('')}
          <p class="analysis-disclaimer">
            ${escapeHtml(data.note || 'Selections are not verified against the bookmaker.')}
          </p>
          <p class="analysis-disclaimer">
            OXIDE has not verified this booking code with BetPawa.
          </p>
        </div>
      `;
    }

    setText('codeInfo', 'Booking codes are not verified directly.');
    showToast('Slip review completed.');
  } catch (error) {
    if (target) {
      target.innerHTML = `
        <p class="muted">
          Slip review failed: ${escapeHtml(error.message)}
        </p>
      `;
    }

    showToast(error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

/* ---------- SPORTS TILES ---------- */

const sportConfig = {
  football: {
    eyebrow: 'FOOTBALL INTELLIGENCE',
    title: 'Football fixtures and analysis'
  },
  basketball: {
    eyebrow: 'BASKETBALL',
    title: 'Basketball data provider not connected yet'
  },
  cricket: {
    eyebrow: 'CRICKET',
    title: 'Cricket data provider not connected yet'
  },
  tennis: {
    eyebrow: 'TENNIS',
    title: 'Tennis data provider not connected yet'
  },
  rugby: {
    eyebrow: 'RUGBY',
    title: 'Rugby data provider not connected yet'
  }
};

function selectSport(sport) {
  selectedSport = sportConfig[sport] ? sport : 'football';

  document.querySelectorAll('.sport-tile').forEach((tile) => {
    tile.classList.toggle(
      'active',
      tile.dataset.sport === selectedSport
    );
  });

  const config = sportConfig[selectedSport];

  setText('sportEyebrow', config.eyebrow);
  setText('sportTitle', config.title);

  const list = $('fixturesList');

  if (selectedSport === 'football') {
    loadFixtures();
  } else if (list) {
    list.innerHTML = `
      <p class="muted">
        ${escapeHtml(config.title)}.
        Football data is currently the only connected sports data source.
      </p>
    `;

    setText('fixtureCount', 'Not connected');
  }
}

/* ---------- EVENT LISTENERS ---------- */

function initialiseApp() {
  setText('year', new Date().getFullYear());

  if ($('refreshBtn')) {
    $('refreshBtn').addEventListener('click', () => {
      checkApiHealth();
      if (selectedSport === 'football') loadFixtures();
    });
  }

  if ($('loadFixtures')) {
    $('loadFixtures').addEventListener('click', loadFixtures);
  }

  if ($('analyseBtn')) {
    $('analyseBtn').addEventListener('click', analyseMatch);
  }

  if ($('importBtn')) {
    $('importBtn').addEventListener('click', importSlip);
  }

  if ($('fixturesList')) {
    $('fixturesList').addEventListener('click', (event) => {
      const button = event.target.closest('[data-fixture-index]');
      if (!button) return;

      selectMatch(Number(button.dataset.fixtureIndex));
    });
  }

  document.querySelectorAll('.sport-tile').forEach((tile) => {
    tile.addEventListener('click', () => {
      selectSport(tile.dataset.sport);
    });
  });

  checkApiHealth();
  loadFixtures();

  // Refresh football fixtures every 15 minutes.
  setInterval(() => {
    if (selectedSport === 'football') loadFixtures();
  }, 15 * 60 * 1000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialiseApp);
} else {
  initialiseApp();
}
