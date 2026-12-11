
"use strict";

/* =========================================
   OXIDE PREDICTIONS — MAIN APPLICATION
   ========================================= */

const $ = (id) => document.getElementById(id);

let fixtures = [];
let selectedFixture = null;
let selectedSport = "football";
let teamFormData = null;

const API = {
  health: "/api/health",
  matches: "/api/matches",
  teamForm: "/api/team-form",
  analyse: "/api/analyze",
  importSlip: "/api/import-slip"
};

/* ---------- GENERAL HELPERS ---------- */

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showToast(message) {
  const toast = $("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 3500);
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function formatDate(dateValue) {
  if (!dateValue) return "Date unavailable";

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleString("en-UG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  let data = {};

  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      data.error || data.message || `Request failed (${response.status})`
    );
  }

  return data;
}

/* ---------- API CONNECTION STATUS ---------- */

async function checkApiHealth() {
  try {
    const data = await apiRequest(API.health);

    setText("dataStatus", data.fixturesConfigured ? "CONNECTED" : "NOT CONNECTED");

    setText(
      "dataDetail",
      data.fixturesConfigured
        ? "Football data provider connected successfully."
        : "Football data API token has not been detected."
    );

    return true;
  } catch (error) {
    setText("dataStatus", "CONNECTION ERROR");
    setText("dataDetail", error.message);
    return false;
  }
}

/* ---------- FIXTURE DISPLAY ---------- */

function renderFixtures() {
  const target = $("fixturesList");
  if (!target) return;

  if (!fixtures.length) {
    target.innerHTML = `
      <div class="empty-state">
        No fixtures are currently available.
        Please refresh later.
      </div>
    `;
    setText("fixtureCount", "0");
    return;
  }

  setText("fixtureCount", String(fixtures.length));

  target.innerHTML = fixtures.map((match, index) => {
    const home = match.homeTeam || "Home team";
    const away = match.awayTeam || "Away team";

    const homeCrest = match.homeCrest
      ? `<img src="${escapeHtml(match.homeCrest)}"
          alt=""
          class="team-crest"
          onerror="this.style.display='none'">`
      : "";

    const awayCrest = match.awayCrest
      ? `<img src="${escapeHtml(match.awayCrest)}"
          alt=""
          class="team-crest"
          onerror="this.style.display='none'">`
      : "";

    const score = match.score &&
      match.score.fullTime &&
      match.score.fullTime.home !== null &&
      match.score.fullTime.away !== null
        ? `${match.score.fullTime.home} - ${match.score.fullTime.away}`
        : "";

    const status = match.status === "IN_PLAY"
      ? "LIVE"
      : match.status === "FINISHED"
        ? "FINISHED"
        : "UPCOMING";

    return `
      <article class="fixture-card" data-fixture-index="${index}">

        <div class="fixture-meta">
          <span>${escapeHtml(match.competition || "Football")}</span>
          <span>${escapeHtml(status)}</span>
        </div>

        <div class="fixture-teams">
          <div class="fixture-team">
            ${homeCrest}
            <strong>${escapeHtml(home)}</strong>
          </div>

          <div class="fixture-score">
            ${score || "VS"}
          </div>

          <div class="fixture-team">
            ${awayCrest}
            <strong>${escapeHtml(away)}</strong>
          </div>
        </div>

        <div class="fixture-time">
          ${escapeHtml(formatDate(match.utcDate))}
        </div>

        <button
          type="button"
          class="outline-btn oxide-select-match"
          data-fixture-index="${index}">
          SELECT & ANALYSE THIS MATCH
        </button>

      </article>
    `;
  }).join("");
}

/* ---------- LOAD FOOTBALL FIXTURES ---------- */

async function loadFixtures() {
  const target = $("fixturesList");

  if (target) {
    target.innerHTML = `
      <div class="empty-state">Loading football fixtures...</div>
    `;
  }

  try {
    const data = await apiRequest(API.matches);

    fixtures = Array.isArray(data.matches) ? data.matches : [];

    renderFixtures();

    setText("dataStatus", "CONNECTED");
    setText(
      "dataDetail",
      `${fixtures.length} football fixtures loaded successfully.`
    );

  } catch (error) {
    fixtures = [];
    renderFixtures();

    setText("dataStatus", "FIXTURE ERROR");
    setText("dataDetail", error.message);

    showToast(error.message);
  }
}

/* ---------- SELECT A MATCH ---------- */

function selectMatch(index) {
  const match = fixtures[index];

  if (!match) {
    showToast("That match could not be selected.");
    return;
  }

  selectedFixture = match;
  teamFormData = null;

  const homeInput = $("homeTeam");
  const awayInput = $("awayTeam");

  if (homeInput) homeInput.value = match.homeTeam || "";
  if (awayInput) awayInput.value = match.awayTeam || "";

  const homeGoals = $("homeGoals");
  const awayGoals = $("awayGoals");

  if (homeGoals) homeGoals.value = "";
  if (awayGoals) awayGoals.value = "";

  const result = $("analysisResult");

  if (result) {
    result.innerHTML = `
      <div class="notice">
        <strong>Match selected:</strong>
        ${escapeHtml(match.homeTeam)} vs ${escapeHtml(match.awayTeam)}
        <p>Press ANALYSE MATCH below to continue.</p>
      </div>
    `;
  }

  const calculator = $("calculator");

  if (calculator) {
    calculator.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  showToast("Match selected. You can now analyse it.");
}

/* ---------- TEAM FORM ---------- */

async function loadTeamForm(match) {
  if (!match || !match.homeTeamId || !match.awayTeamId) {
    throw new Error(
      "Team IDs are missing for this fixture. Team-form analysis is unavailable."
    );
  }

  const params = new URLSearchParams({
    homeTeamId: String(match.homeTeamId),
    awayTeamId: String(match.awayTeamId)
  });

  return await apiRequest(`${API.teamForm}?${params.toString()}`);
}

function averageGoals(summary, key) {
  const value = Number(summary && summary[key]);

  return Number.isFinite(value) ? value : 0;
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

/* ---------- ANALYSIS DISPLAY ---------- */

function probabilityCard(label, value) {
  return `
    <div class="prob">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}%</strong>
    </div>
  `;
}

function renderTeamSummary(name, summary) {
  if (!summary) return "";

  return `
    <div class="selection">
      <strong>${escapeHtml(name)}</strong>
      <p>
        Played: ${Number(summary.played || 0)}
        | Wins: ${Number(summary.wins || 0)}
        | Draws: ${Number(summary.draws || 0)}
        | Losses: ${Number(summary.losses || 0)}
      </p>
      <p>
        Goals scored: ${Number(summary.goalsScored || 0)}
        | Goals conceded: ${Number(summary.goalsConceded || 0)}
      </p>
      <p>
        Average scored: ${Number(summary.averageScored || 0).toFixed(2)}
        | Average conceded: ${Number(summary.averageConceded || 0).toFixed(2)}
      </p>
    </div>
  `;
}

function renderRecentMatches(name, matches) {
  if (!Array.isArray(matches) || !matches.length) {
    return `<p class="small muted">${escapeHtml(name)}: recent results unavailable.</p>`;
  }

  return `
    <div class="selection">
      <strong>${escapeHtml(name)} — Recent results</strong>
      ${matches.slice(0, 5).map((match) => `
        <p>
          <strong>${escapeHtml(match.result || "-")}</strong>
          ${escapeHtml(match.opponent || "Unknown opponent")}
          (${Number(match.scored || 0)}-${Number(match.conceded || 0)})
        </p>
      `).join("")}
    </div>
  `;
}

function renderAnalysis(data, match, formData) {
  const target = $("analysisResult");
  if (!target) return;

  const probabilities = data.probabilities || {};
  const goals = data.expectedGoals || {};

  const home = match.homeTeam || "Home";
  const away = match.awayTeam || "Away";

  target.innerHTML = `
    <div class="analysis-result">

      <h3>${escapeHtml(home)} vs ${escapeHtml(away)}</h3>

      <p class="small muted">
        OXIDE match probability analysis
      </p>

      <h4>Expected goals estimate</h4>

      <div class="prob-grid">
        <div class="prob">
          <span>${escapeHtml(home)}</span>
          <strong>${Number(goals.home || 0).toFixed(2)}</strong>
        </div>
        <div class="prob">
          <span>${escapeHtml(away)}</span>
          <strong>${Number(goals.away || 0).toFixed(2)}</strong>
        </div>
        <div class="prob">
          <span>Total goals</span>
          <strong>${Number(goals.total || 0).toFixed(2)}</strong>
        </div>
      </div>

      <h4>Match outcome probabilities</h4>

      <div class="prob-grid">
        ${probabilityCard("Home win", probabilities.homeWin)}
        ${probabilityCard("Draw", probabilities.draw)}
        ${probabilityCard("Away win", probabilities.awayWin)}
      </div>

      <h4>Goals market probabilities</h4>

      <div class="prob-grid">
        ${probabilityCard("Over 1.5", probabilities.over15)}
        ${probabilityCard("Over 2.5", probabilities.over25)}
        ${probabilityCard("Over 3.5", probabilities.over35)}
        ${probabilityCard("Under 2.5", probabilities.under25)}
        ${probabilityCard("BTTS Yes", probabilities.bttsYes)}
        ${probabilityCard("BTTS No", probabilities.bttsNo)}
      </div>

      ${formData ? `
        <h4>Team form — Last 10 matches available</h4>

        ${renderTeamSummary(home, formData.home.summary)}
        ${renderTeamSummary(away, formData.away.summary)}

        ${renderRecentMatches(home, formData.home.matches)}
        ${renderRecentMatches(away, formData.away.matches)}
      ` : ""}

      <div class="notice">
        <strong>Important:</strong>
        These percentages are model estimates, not guarantees.
        They are not verified betting odds or promises of returns.
        ${escapeHtml(data.note || "")}
      </div>

      <p class="small muted">
        Data basis: ${escapeHtml(data.dataBasis || "Model estimates")}
      </p>

    </div>
  `;
}

/* ---------- RUN MATCH ANALYSIS ---------- */

async function analyseMatch() {
  const homeInput = $("homeTeam");
  const awayInput = $("awayTeam");

  const homeTeam = homeInput ? homeInput.value.trim() : "";
  const awayTeam = awayInput ? awayInput.value.trim() : "";

  if (!homeTeam || !awayTeam) {
    showToast("Please select a fixture or enter both team names.");
    return;
  }

  const button = $("analyseBtn");

  if (button) {
    button.disabled = true;
    button.textContent = "ANALYSING...";
  }

  const target = $("analysisResult");

  if (target) {
    target.innerHTML = `
      <div class="empty-state">
        OXIDE is analysing the match. Please wait...
      </div>
    `;
  }

  try {
    let homeGoalsValue;
    let awayGoalsValue;

    if (
      selectedFixture &&
      selectedFixture.homeTeam === homeTeam &&
      selectedFixture.awayTeam === awayTeam
    ) {
      const formData = await loadTeamForm(selectedFixture);
      teamFormData = formData;

      const homeSummary = formData.home.summary || {};
      const awaySummary = formData.away.summary || {};

      const homeScored = averageGoals(homeSummary, "averageScored");
      const homeConceded = averageGoals(homeSummary, "averageConceded");
      const awayScored = averageGoals(awaySummary, "averageScored");
      const awayConceded = averageGoals(awaySummary, "averageConceded");

      homeGoalsValue = clamp(
        ((homeScored + awayConceded) / 2) * 1.05,
        0.1,
        4
      );

      awayGoalsValue = clamp(
        ((awayScored + homeConceded) / 2) * 0.95,
        0.1,
        4
      );

    } else {
      const homeGoalsInput = $("homeGoals");
      const awayGoalsInput = $("awayGoals");

      homeGoalsValue = Number(homeGoalsInput && homeGoalsInput.value);
      awayGoalsValue = Number(awayGoalsInput && awayGoalsInput.value);

      if (
        !Number.isFinite(homeGoalsValue) ||
        !Number.isFinite(awayGoalsValue) ||
        homeGoalsValue <= 0 ||
        awayGoalsValue <= 0
      ) {
        throw new Error(
          "For manual analysis, enter expected goals for both teams."
        );
      }

      teamFormData = null;

      selectedFixture = {
        homeTeam,
        awayTeam
      };
    }

    const result = await apiRequest(API.analyse, {
      method: "POST",
      body: JSON.stringify({
        homeTeam,
        awayTeam,
        homeGoals: homeGoalsValue,
        awayGoals: awayGoalsValue
      })
    });

    renderAnalysis(result, selectedFixture, teamFormData);

  } catch (error) {
    if (target) {
      target.innerHTML = `
        <div class="notice">
          <strong>Analysis could not be completed.</strong>
          <p>${escapeHtml(error.message)}</p>
        </div>
      `;
    }

    showToast(error.message);

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "ANALYSE MATCH";
    }
  }
}

/* ---------- BETTING SLIP IMPORT ---------- */

async function importSlip() {
  const slipInput = $("slipText");
  const codeInput = $("bookingCode");
  const resultTarget = $("importResult");

  const slipText = slipInput ? slipInput.value.trim() : "";
  const bookingCode = codeInput ? codeInput.value.trim() : "";

  if (!slipText && !bookingCode) {
    showToast("Paste your selections or enter a booking code.");
    return;
  }

  const button = $("importBtn");

  if (button) {
    button.disabled = true;
    button.textContent = "CHECKING...";
  }

  try {
    const data = await apiRequest(API.importSlip, {
      method: "POST",
      body: JSON.stringify({
        text: slipText,
        bookingCode
      })
    });

    if (resultTarget) {
      const selections = Array.isArray(data.selections)
        ? data.selections
        : [];

      resultTarget.innerHTML = `
        <div class="notice">
          <strong>Slip text processed</strong>
          <p>
            ${selections.length} selection(s) identified.
          </p>
          <p>
            Booking code verified:
            <strong>NO</strong>
          </p>
          <p>
            OXIDE can read pasted selections, but this does not verify
            the booking code with BetPawa.
          </p>
        </div>

        ${selections.map((selection, index) => `
          <div class="selection">
            <strong>Selection ${index + 1}</strong>
            <p>${escapeHtml(selection.originalText || "Selection")}</p>
            ${selection.needsReview
              ? `<p class="small muted">Please review this selection manually.</p>`
              : ""}
          </div>
        `).join("")}
      `;
    }

    showToast("Slip text processed. Please review the selections.");

  } catch (error) {
    if (resultTarget) {
      resultTarget.innerHTML = `
        <div class="notice">
          ${escapeHtml(error.message)}
        </div>
      `;
    }

    showToast(error.message);

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "IMPORT SELECTIONS";
    }
  }
}

/* ---------- SPORTS TILES ---------- */

function selectSport(sport) {
  selectedSport = sport;

  const titles = {
    football: {
      eyebrow: "FOOTBALL INTELLIGENCE",
      title: "Football fixtures and analysis"
    },
    basketball: {
      eyebrow: "BASKETBALL",
      title: "Basketball data coming soon"
    },
    cricket: {
      eyebrow: "CRICKET",
      title: "Cricket data coming soon"
    },
    tennis: {
      eyebrow: "TENNIS",
      title: "Tennis data coming soon"
    },
    rugby: {
      eyebrow: "RUGBY",
      title: "Rugby data coming soon"
    }
  };

  const selected = titles[sport] || titles.football;

  setText("sportEyebrow", selected.eyebrow);
  setText("sportTitle", selected.title);

  if (sport === "football") {
    loadFixtures();
  } else {
    const target = $("fixturesList");

    if (target) {
      target.innerHTML = `
        <div class="empty-state">
          ${escapeHtml(selected.title)}.
          This sport has not yet been connected to a data provider.
        </div>
      `;
    }

    setText("fixtureCount", "0");
  }
}

/* ---------- EVENT LISTENERS ---------- */

function initialiseApp() {
  setText("year", new Date().getFullYear());

  const fixturesTarget = $("fixturesList");

  if (fixturesTarget) {
    fixturesTarget.addEventListener("click", (event) => {
      const button = event.target.closest(".oxide-select-match");

      if (!button) return;

      const index = Number(button.dataset.fixtureIndex);

      if (Number.isInteger(index)) {
        selectMatch(index);
      }
    });
  }

  const analyseButton = $("analyseBtn");

  if (analyseButton) {
    analyseButton.addEventListener("click", analyseMatch);
  }

  const importButton = $("importBtn");

  if (importButton) {
    importButton.addEventListener("click", importSlip);
  }

  const refreshButton = $("refreshBtn");

  if (refreshButton) {
    refreshButton.addEventListener("click", async () => {
      await checkApiHealth();
      await loadFixtures();
      showToast("Fixtures refreshed.");
    });
  }

  const loadButton = $("loadFixtures");

  if (loadButton) {
    loadButton.addEventListener("click", loadFixtures);
  }

  document.querySelectorAll(".sport-tile").forEach((tile) => {
    tile.addEventListener("click", () => {
      selectSport(tile.dataset.sport || "football");
    });
  });

  checkApiHealth();
  loadFixtures();

  // Refresh football fixtures every 15 minutes.
  setInterval(() => {
    if (selectedSport === "football") {
      loadFixtures();
    }
  }, 15 * 60 * 1000);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initialiseApp);
} else {
  initialiseApp();
}
