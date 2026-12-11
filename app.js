
"use strict";

/* OXIDE PREDICTIONS — FRONTEND */

const $ = id => document.getElementById(id);

let fixtures = [];
let selectedFixture = null;
let activeSport = "football";

const escapeHtml = value =>
  String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);

function toast(message) {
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

function setStatus(title, detail) {
  if ($("dataStatus")) $("dataStatus").textContent = title;
  if ($("dataDetail")) $("dataDetail").textContent = detail;
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }

  if (!response.ok) {
    throw new Error(data.error || data.message || `Request failed (${response.status}).`);
  }

  return data;
}

function formatDate(dateValue) {
  if (!dateValue) return "Date to be confirmed";

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "Date to be confirmed";

  return date.toLocaleString("en-UG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Kampala"
  });
}

async function checkApiHealth() {
  try {
    const data = await apiRequest("/api/health");

    if (data.ok) {
      setStatus("API CONNECTED", "OXIDE analysis service is responding.");
    } else {
      setStatus("API CHECK", "The service responded, but needs attention.");
    }
  } catch (error) {
    setStatus("API UNAVAILABLE", error.message);
  }
}

function renderFixtures() {
  const target = $("fixturesList");
  if (!target) return;

  if (!fixtures.length) {
    target.innerHTML =
      '<p class="muted">No fixtures are currently available. Try refreshing later.</p>';
    if ($("fixtureCount")) $("fixtureCount").textContent = "0 matches";
    return;
  }

  target.innerHTML = fixtures.map((match, index) => {
    const home = escapeHtml(match.homeTeam || "Home team");
    const away = escapeHtml(match.awayTeam || "Away team");
    const competition = escapeHtml(match.competition || "Football");
    const date = escapeHtml(formatDate(match.utcDate));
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
          <div class="fixture-team">${homeCrest}<strong>${home}</strong></div>
          <span class="fixture-versus">VS</span>
          <div class="fixture-team">${awayCrest}<strong>${away}</strong></div>
        </div>
        <button type="button" class="select-match-btn"
          data-fixture-index="${index}">
          SELECT &amp; ANALYSE THIS MATCH
        </button>
      </article>
    `;
  }).join("");

  if ($("fixtureCount")) {
    $("fixtureCount").textContent = `${fixtures.length} matches`;
  }
}

async function loadFixtures() {
  const target = $("fixturesList");
  if (target) {
    target.innerHTML = '<p class="muted">Loading football fixtures...</p>';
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
    toast("Could not load fixtures: " + error.message);
  }
}

function selectMatch(index) {
  const match = fixtures[index];
  if (!match) return;

  selectedFixture = match;

  if ($("homeTeam")) $("homeTeam").value = match.homeTeam || "";
  if ($("awayTeam")) $("awayTeam").value = match.awayTeam || "";

  toast("Match selected. You can now analyse it.");
  $("calculator")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function averageFromSummary(summary, field) {
  const value = Number(summary?.[field]);
  return Number.isFinite(value) ? value : null;
}

function probabilityText(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";

  const percentage = number <= 1 ? number * 100 : number;
  return `${percentage.toFixed(1)}%`;
}

function showAnalysis(data, homeName, awayName, formData = null) {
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

  if (formData) {
    const homeSummary = formData.home?.summary || {};
    const awaySummary = formData.away?.summary || {};

    const summaryRow = (name, summary) => `
      <div class="form-summary">
        <strong>${escapeHtml(name)}</strong>
        <span>Played: ${escapeHtml(summary.played ?? "—")}</span>
        <span>W: ${escapeHtml(summary.wins ?? "—")}</span>
        <span>D: ${escapeHtml(summary.draws ?? "—")}</span>
        <span>L: ${escapeHtml(summary.losses ?? "—")}</span>
        <span>Scored: ${escapeHtml(summary.goalsScored ?? "—")}</span>
        <span>Conceded: ${escapeHtml(summary.goalsConceded ?? "—")}</span>
      </div>
    `;

    formHtml = `
      <section class="team-form-results">
        <h3>Recent team form</h3>
        ${summaryRow(homeName, homeSummary)}
        ${summaryRow(awayName, awaySummary)}
        <p class="small muted">
          Form is based on the recent matches returned by the football data provider.
        </p>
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
            <strong>${probabilityText(value)}</strong>
          </div>
        `).join("")}
      </div>

      ${formHtml}

      <p class="small muted">
        ${escapeHtml(data.note || "Probabilities are model estimates, not guarantees.")}
      </p>
      <p class="small muted">
        Use this analysis as information, not as a promise of winnings.
        Check team news and current bookmaker odds independently.
      </p>
    </section>
  `;
}

async function analyseMatch() {
  const homeName = $("homeTeam")?.value.trim() || "";
  const awayName = $("awayTeam")?.value.trim() || "";

  if (!homeName || !awayName) {
    toast("Enter both team names or select a fixture.");
    return;
  }

  const button = $("analyseBtn");
  if (button) {
    button.disabled = true;
    button.textContent = "ANALYSING...";
  }

  const target = $("analysisResult");
  if (target) {
    target.innerHTML = '<p class="muted">OXIDE is preparing the match analysis...</p>';
  }

  try {
    let homeGoals;
    let awayGoals;
    let formData = null;

    if (
      selectedFixture &&
      selectedFixture.homeTeam === homeName &&
      selectedFixture.awayTeam === awayName
    ) {
      if (!selectedFixture.homeTeamId || !selectedFixture.awayTeamId) {
        throw new Error("Team IDs are missing for this fixture. Try entering the teams manually.");
      }

      formData = await apiRequest(
        `/api/team-form?homeTeamId=${encodeURIComponent(selectedFixture.homeTeamId)}&awayTeamId=${encodeURIComponent(selectedFixture.awayTeamId)}`
      );

      const homeScored = averageFromSummary(formData.home?.summary, "averageScored");
      const homeConceded = averageFromSummary(formData.home?.summary, "averageConceded");
      const awayScored = averageFromSummary(formData.away?.summary, "averageScored");
      const awayConceded = averageFromSummary(formData.away?.summary, "averageConceded");

      if ([homeScored, homeConceded, awayScored, awayConceded].some(value => value === null)) {
        throw new Error("Recent team form did not contain enough information to estimate goals.");
      }

      homeGoals = clamp(((homeScored + awayConceded) / 2) * 1.05, 0.1, 4);
      awayGoals = clamp(((awayScored + homeConceded) / 2) * 0.95, 0.1, 4);
    } else {
      homeGoals = Number($("homeGoals")?.value);
      awayGoals = Number($("awayGoals")?.value);

      if (!Number.isFinite(homeGoals) || !Number.isFinite(awayGoals) ||
          homeGoals <= 0 || awayGoals <= 0) {
        throw new Error("Enter valid goal estimates greater than zero.");
      }

      selectedFixture = null;
    }

    const data = await apiRequest("/api/analyze", {
      method: "POST",
      body: JSON.stringify({
        homeTeam: homeName,
        awayTeam: awayName,
        homeGoals,
        awayGoals
      })
    });

    showAnalysis(data, homeName, awayName, formData);
  } catch (error) {
    if (target) {
      target.innerHTML = `<p class="error-message">${escapeHtml(error.message)}</p>`;
    }
    toast(error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "ANALYSE MATCH";
    }
  }
}

async function importSlip() {
  const slipText = $("slipText")?.value.trim() || "";
  const bookingCode = $("bookingCode")?.value.trim() || "";
  const target = $("importResult");

  if (!slipText && !bookingCode) {
    toast("Paste your selections or enter a booking code.");
    return;
  }

  if (target) target.innerHTML = '<p class="muted">Reviewing your submitted slip...</p>';

  try {
    const data = await apiRequest("/api/import-slip", {
      method: "POST",
      body: JSON.stringify({ text: slipText, bookingCode })
    });

    const selections = Array.isArray(data.selections) ? data.selections : [];

    if (!target) return;

    target.innerHTML = `
      <h3>Slip review</h3>
      <p>${selections.length} selection(s) received.</p>
      ${selections.map((item, index) => `
        <div class="slip-selection">
          <strong>Selection ${index + 1}</strong>
          <p>${escapeHtml(item.originalText || "Selection details unavailable")}</p>
          ${item.needsReview ? '<span class="small muted">Needs manual review</span>' : ""}
        </div>
      `).join("")}
      <p class="small muted">
        Booking codes are not verified against the bookmaker. Check every selection
        against your original bet slip before making a decision.
      </p>
    `;
  } catch (error) {
    if (target) {
      target.innerHTML = `<p class="error-message">${escapeHtml(error.message)}</p>`;
    }
    toast(error.message);
  }
}

function selectSport(sport) {
  activeSport = sport;

  document.querySelectorAll(".sport-tile").forEach(tile => {
    const selected = tile.dataset.sport === sport;
    tile.classList.toggle("active", selected);
    tile.setAttribute("aria-pressed", selected ? "true" : "false");
  });

  const titles = {
    football: ["FOOTBALL INTELLIGENCE", "Football fixtures and match analysis"],
    basketball: ["BASKETBALL", "Basketball data provider is not connected yet."],
    cricket: ["CRICKET", "Cricket data provider is not connected yet."],
    tennis: ["TENNIS", "Tennis data provider is not connected yet."],
    rugby: ["RUGBY", "Rugby data provider is not connected yet."]
  };

  const content = titles[sport] || titles.football;

  if ($("sportEyebrow")) $("sportEyebrow").textContent = content[0];
  if ($("sportTitle")) $("sportTitle").textContent = content[1];

  if (sport === "football") {
    loadFixtures();
  } else {
    if ($("fixturesList")) {
      $("fixturesList").innerHTML =
        '<p class="muted">This sport will be available when its data provider is connected.</p>';
    }
    if ($("fixtureCount")) $("fixtureCount").textContent = "Not connected";
  }
}

function initialise() {
  if ($("year")) $("year").textContent = new Date().getFullYear();

  $("analyseBtn")?.addEventListener("click", analyseMatch);
  $("importBtn")?.addEventListener("click", importSlip);
  $("refreshBtn")?.addEventListener("click", loadFixtures);
  $("loadFixtures")?.addEventListener("click", loadFixtures);

  $("fixturesList")?.addEventListener("click", event => {
    const button = event.target.closest("[data-fixture-index]");
    if (!button) return;

    selectMatch(Number(button.dataset.fixtureIndex));
  });

  document.querySelectorAll(".sport-tile").forEach(tile => {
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
  document.addEventListener("DOMContentLoaded", initialise);
} else {
  initialise();
}
