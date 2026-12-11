
"use strict";

/* OXIDE PREDICTIONS — CLEAN FRONTEND */

const $ = (id) => document.getElementById(id);

let fixtures = [];
let selectedFixture = null;
let activeSport = "football";

/* ---------- HELPERS ---------- */

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function showToast(message) {
  const element = $("toast");

  if (!element) {
    console.log(message);
    return;
  }

  element.textContent = message;
  element.style.display = "block";

  clearTimeout(window.oxideToastTimer);
  window.oxideToastTimer = setTimeout(() => {
    element.style.display = "none";
  }, 3500);
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function setStatus(title, detail) {
  setText("dataStatus", title);
  setText("dataDetail", detail);
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function formatDate(value) {
  if (!value) return "Date unavailable";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return date.toLocaleString("en-UG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Kampala"
  });
}

async function apiRequest(url, options = {}) {
  const headers = { ...(options.headers || {}) };

  if (options.body) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }

  if (!response.ok) {
    throw new Error(
      data.error || data.message || `Request failed (${response.status}).`
    );
  }

  return data;
}

/* ---------- API STATUS ---------- */

async function checkApiHealth() {
  try {
    const data = await apiRequest("/api/health");

    if (data.ok && data.fixturesConfigured) {
      setStatus(
        "FOOTBALL DATA CONNECTED",
        "OXIDE fixture and analysis services are responding."
      );
    } else if (data.ok) {
      setStatus(
        "API CONNECTED",
        "The API is responding, but football data may not be configured."
      );
    } else {
      setStatus("API CHECK", "The service responded. Check its configuration.");
    }
  } catch (error) {
    setStatus("API CONNECTION ISSUE", error.message);
  }
}

/* ---------- FOOTBALL FIXTURES ---------- */

async function loadFixtures() {
  const list = $("fixturesList");

  if (list) {
    list.innerHTML = '<p class="muted">Loading football fixtures...</p>';
  }

  try {
    const data = await apiRequest("/api/matches");
    fixtures = Array.isArray(data.matches) ? data.matches : [];

    renderFixtures();

    setStatus(
      "FIXTURES UPDATED",
      `${fixtures.length} football matches received from the data provider.`
    );
  } catch (error) {
    fixtures = [];
    renderFixtures();
    setStatus("FIXTURES UNAVAILABLE", error.message);
    showToast("Could not load fixtures: " + error.message);
  }
}

function renderFixtures() {
  const list = $("fixturesList");
  setText("fixtureCount", `${fixtures.length} fixtures`);

  if (!list) return;

  if (fixtures.length === 0) {
    list.innerHTML =
      '<p class="muted">No fixtures are currently available. Try refreshing later.</p>';
    return;
  }

  list.innerHTML = fixtures.map((match, index) => {
    const home = escapeHtml(match.homeTeam || "Home team");
    const away = escapeHtml(match.awayTeam || "Away team");
    const competition = escapeHtml(match.competition || "Football");
    const date = escapeHtml(formatDate(match.utcDate));
    const status = escapeHtml(match.status || "SCHEDULED");

    const homeCrest = match.homeCrest
      ? `<img class="team-crest" src="${escapeHtml(match.homeCrest)}" alt="" loading="lazy">`
      : "";

    const awayCrest = match.awayCrest
      ? `<img class="team-crest" src="${escapeHtml(match.awayCrest)}" alt="" loading="lazy">`
      : "";

    return `
      <article class="fixture-card">
        <div class="fixture-meta">
          <span>${competition}</span>
          <span>${date}</span>
        </div>

        <div class="fixture-teams">
          <div class="fixture-team">
            ${homeCrest}
            <strong>${home}</strong>
          </div>

          <span class="fixture-versus">VS</span>

          <div class="fixture-team">
            ${awayCrest}
            <strong>${away}</strong>
          </div>
        </div>

        <div class="fixture-meta">
          <span>${status}</span>
        </div>

        <button
          type="button"
          class="select-fixture-btn select-match-btn"
          data-fixture-index="${index}">
          SELECT &amp; ANALYSE THIS MATCH
        </button>
      </article>
    `;
  }).join("");
}

function selectMatch(index) {
  const match = fixtures[index];

  if (!match) {
    showToast("That fixture could not be selected.");
    return;
  }

  selectedFixture = match;

  if ($("homeTeam")) $("homeTeam").value = match.homeTeam || "";
  if ($("awayTeam")) $("awayTeam").value = match.awayTeam || "";

  showToast(`${match.homeTeam} vs ${match.awayTeam} selected.`);

  $("calculator")?.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

/* ---------- TEAM FORM ---------- */

async function loadTeamForm(match) {
  if (!match.homeTeamId || !match.awayTeamId) {
    throw new Error("Team IDs are missing for this fixture.");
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
    throw new Error("Recent team statistics are unavailable.");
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
    throw new Error("The team statistics are incomplete.");
  }

  return {
    homeGoals: clamp(
      ((homeScored + awayConceded) / 2) * 1.05,
      0.1,
      4
    ),
    awayGoals: clamp(
      ((awayScored + homeConceded) / 2) * 0.95,
      0.1,
      4
    )
  };
}

/* ---------- ANALYSIS DISPLAY ---------- */

function formatPercent(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  const percentage = number <= 1 ? number * 100 : number;
  return `${percentage.toFixed(1)}%`;
}

function renderTeamSummary(teamName, summary) {
  if (!summary) return "";

  return `
    <div class="team-summary">
      <h4>${escapeHtml(teamName)}</h4>
      <p>
        Played: ${escapeHtml(summary.played ?? "—")} |
        Wins: ${escapeHtml(summary.wins ?? "—")} |
        Draws: ${escapeHtml(summary.draws ?? "—")} |
        Losses: ${escapeHtml(summary.losses ?? "—")}
      </p>
      <p>
        Goals scored: ${escapeHtml(summary.goalsScored ?? "—")} |
        Goals conceded: ${escapeHtml(summary.goalsConceded ?? "—")}
      </p>
      <p>
        Average scored: ${escapeHtml(summary.averageScored ?? "—")} |
        Average conceded: ${escapeHtml(summary.averageConceded ?? "—")}
      </p>
    </div>
  `;
}

function renderRecentMatches(teamName, matches) {
  if (!Array.isArray(matches) || matches.length === 0) return "";

  return `
    <div class="recent-team-form">
      <h4>${escapeHtml(teamName)} — Recent matches</h4>
      <ul>
        ${matches.slice(0, 5).map((match) => `
          <li>
            <strong>${escapeHtml(match.result || "")}</strong>
            ${escapeHtml(match.opponent || "Opponent")}
            (${escapeHtml(match.scored ?? "—")}–${escapeHtml(match.conceded ?? "—")})
          </li>
        `).join("")}
      </ul>
    </div>
  `;
}

function renderAnalysis(data, form, homeName, awayName) {
  const target = $("analysisResult");
  if (!target) return;

  const probabilities = data.probabilities || {};
  const expected = data.expectedGoals || {};

  const markets = [
    ["Home win", probabilities.homeWin],
    ["Draw", probabilities.draw],
    ["Away win", probabilities.awayWin],
    ["Over 1.5 goals", probabilities.over15],
    ["Over 2.5 goals", probabilities.over25],
    ["Over 3.5 goals", probabilities.over35],
    ["Under 2.5 goals", probabilities.under25],
    ["Both teams to score — Yes", probabilities.bttsYes],
    ["Both teams to score — No", probabilities.bttsNo]
  ];

  let formHtml = "";

  if (form) {
    formHtml = `
      <section class="team-form-results">
        <h3>Recent team form</h3>
        ${renderTeamSummary(homeName, form.home?.summary)}
        ${renderTeamSummary(awayName, form.away?.summary)}
        ${renderRecentMatches(homeName, form.home?.matches)}
        ${renderRecentMatches(awayName, form.away?.matches)}
      </section>
    `;
  }

  target.innerHTML = `
    <section class="analysis-output">
      <h2>OXIDE Match Analysis</h2>
      <h3>${escapeHtml(homeName)} vs ${escapeHtml(awayName)}</h3>

      <div class="expected-goals">
        <div>
          <span>Expected goals — home</span>
          <strong>${Number(expected.home ?? 0).toFixed(2)}</strong>
        </div>
        <div>
          <span>Expected goals — away</span>
          <strong>${Number(expected.away ?? 0).toFixed(2)}</strong>
        </div>
        <div>
          <span>Total expected goals</span>
          <strong>${Number(expected.total ?? 0).toFixed(2)}</strong>
        </div>
      </div>

      <h3>Market probabilities</h3>

      <div class="market-probabilities">
        ${markets.map(([label, value]) => `
          <div class="market-probability">
            <span>${escapeHtml(label)}</span>
            <strong>${formatPercent(value)}</strong>
          </div>
        `).join("")}
      </div>

      ${formHtml}

      <p class="analysis-disclaimer">
        ${escapeHtml(data.note || "These are statistical estimates, not guaranteed outcomes.")}
      </p>

      <p class="analysis-disclaimer">
        Probabilities are model estimates. Check team news, line-ups and current
        bookmaker odds independently. Never stake money you cannot afford to lose.
      </p>
    </section>
  `;
}

/* ---------- RUN MATCH ANALYSIS ---------- */

async function analyseMatch() {
  const homeName = $("homeTeam")?.value.trim() || "";
  const awayName = $("awayTeam")?.value.trim() || "";

  if (!homeName || !awayName) {
    showToast("Enter or select both teams first.");
    return;
  }

  const button = $("analyseBtn");
  const target = $("analysisResult");

  if (button) {
    button.disabled = true;
    button.textContent = "ANALYSING...";
  }

  if (target) {
    target.innerHTML =
      '<p class="muted">OXIDE is preparing the match analysis...</p>';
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
        throw new Error("This fixture does not have the team IDs needed for form analysis.");
      }

      if (target) {
        target.innerHTML =
          '<p class="muted">Checking recent team form...</p>';
      }

      form = await loadTeamForm(selectedFixture);

      const estimates = calculateGoalEstimates(form);
      homeGoals = estimates.homeGoals;
      awayGoals = estimates.awayGoals;
    } else {
      homeGoals = Number($("homeGoals")?.value);
      awayGoals = Number($("awayGoals")?.value);

      if (
        !Number.isFinite(homeGoals) ||
        !Number.isFinite(awayGoals) ||
        homeGoals <= 0 ||
        awayGoals <= 0
      ) {
        throw new Error("Enter valid goal estimates greater than zero.");
      }

      selectedFixture = null;
    }

    const result = await apiRequest("/api/analyze", {
      method: "POST",
      body: JSON.stringify({
        homeTeam: homeName,
        awayTeam: awayName,
        homeGoals,
        awayGoals
      })
    });

    renderAnalysis(result, form, homeName, awayName);
    showToast("Match analysis completed.");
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
      button.textContent = "ANALYSE MATCH";
    }
  }
}

/* ---------- BETTING SLIP REVIEW ---------- */

async function importSlip() {
  const slipText = $("slipText")?.value.trim() || "";
  const bookingCode = $("bookingCode")?.value.trim() || "";
  const target = $("importResult");
  const button = $("importBtn");

  if (!slipText && !bookingCode) {
    showToast("Paste your selections or enter a booking code.");
    return;
  }

  if (button) button.disabled = true;

  if (target) {
    target.innerHTML =
      '<p class="muted">Reviewing your submitted slip...</p>';
  }

  try {
    const data = await apiRequest("/api/import-slip", {
      method: "POST",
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
              <p>${escapeHtml(selection.originalText || "Selection details unavailable")}</p>
              ${selection.needsReview
                ? '<p class="muted">This selection needs manual review.</p>'
                : ""}
            </div>
          `).join("")}

          <p class="analysis-disclaimer">
            Booking codes are not verified directly with the bookmaker.
            Check every selection against your original bet slip.
          </p>
        </div>
      `;
    }

    setText("codeInfo", "Booking codes are not verified directly.");
    showToast("Slip review completed.");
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
    eyebrow: "FOOTBALL INTELLIGENCE",
    title: "Football fixtures and analysis"
  },
  basketball: {
    eyebrow: "BASKETBALL",
    title: "Basketball data provider not connected yet"
  },
  cricket: {
    eyebrow: "CRICKET",
    title: "Cricket data provider not connected yet"
  },
  tennis: {
    eyebrow: "TENNIS",
    title: "Tennis data provider not connected yet"
  },
  rugby: {
    eyebrow: "RUGBY",
    title: "Rugby data provider not connected yet"
  }
};

function selectSport(sport) {
  activeSport = sportConfig[sport] ? sport : "football";

  document.querySelectorAll(".sport-tile").forEach((tile) => {
    const selected = tile.dataset.sport === activeSport;
    tile.classList.toggle("active", selected);
    tile.setAttribute("aria-pressed", selected ? "true" : "false");
  });

  const config = sportConfig[activeSport];

  setText("sportEyebrow", config.eyebrow);
  setText("sportTitle", config.title);

  if (activeSport === "football") {
    loadFixtures();
  } else {
    if ($("fixturesList")) {
      $("fixturesList").innerHTML = `
        <p class="muted">
          ${escapeHtml(config.title)}.
          Football is currently the only connected sports data source.
        </p>
      `;
    }

    setText("fixtureCount", "Not connected");
  }
}

/* ---------- START APPLICATION ---------- */

function initialiseApp() {
  setText("year", new Date().getFullYear());

  $("refreshBtn")?.addEventListener("click", () => {
    checkApiHealth();
    if (activeSport === "football") loadFixtures();
  });

  $("loadFixtures")?.addEventListener("click", loadFixtures);
  $("analyseBtn")?.addEventListener("click", analyseMatch);
  $("importBtn")?.addEventListener("click", importSlip);

  $("fixturesList")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-fixture-index]");
    if (!button) return;

    selectMatch(Number(button.dataset.fixtureIndex));
  });

  document.querySelectorAll(".sport-tile").forEach((tile) => {
    tile.addEventListener("click", () => {
      selectSport(tile.dataset.sport || "football");
    });
  });

  checkApiHealth();
  loadFixtures();

  window.setInterval(() => {
    if (activeSport === "football") loadFixtures();
  }, 15 * 60 * 1000);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initialiseApp);
} else {
  initialiseApp();
}
