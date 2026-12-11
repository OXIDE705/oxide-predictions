
const $ = id => document.getElementById(id);

const toast = message => {
  const el = $("toast");
  el.textContent = message;
  el.style.display = "block";
  clearTimeout(window.oxideToastTimer);
  window.oxideToastTimer = setTimeout(() => {
    el.style.display = "none";
  }, 3500);
};

$("year").textContent = new Date().getFullYear();

let activeSport = "football";
let selectedHomeTeamId = null;
let selectedAwayTeamId = null;

const sportConfig = {
  football: {
    eyebrow: "FOOTBALL SCHEDULE",
    title: "FOOTBALL FIXTURES",
    connected: true
  },
  basketball: {
    eyebrow: "BASKETBALL SCHEDULE",
    title: "NBA / BASKETBALL GAMES",
    connected: false
  },
  cricket: {
    eyebrow: "CRICKET SCHEDULE",
    title: "CRICKET MATCHES",
    connected: false
  },
  tennis: {
    eyebrow: "TENNIS SCHEDULE",
    title: "TENNIS MATCHES",
    connected: false
  },
  rugby: {
    eyebrow: "RUGBY SCHEDULE",
    title: "RUGBY FIXTURES",
    connected: false
  }
};

// CONNECTION STATUS
async function checkHealth() {
  try {
    const response = await fetch("/api/health");
    const data = await response.json();

    $("dataStatus").textContent =
      data.fixturesConfigured ? "CONNECTED" : "API READY";

    $("dataDetail").textContent =
      data.fixturesConfigured
        ? "Football data token detected"
        : "Add provider token to enable live fixtures";

  } catch {
    $("dataStatus").textContent = "OFFLINE";
    $("dataDetail").textContent =
      "Could not reach the application server";
  }
}

// LOAD FOOTBALL FIXTURES
async function loadFixtures() {
  if (activeSport !== "football") return;

  const list = $("fixturesList");
  list.innerHTML =
    '<div class="empty-state">Loading fixtures…</div>';

  try {
    const response = await fetch("/api/matches");
    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.detail || data.error || "Fixture request failed"
      );
    }

    const matches = data.matches || [];

    $("fixtureCount").textContent = matches.length;

    if (!matches.length) {
      list.innerHTML =
        '<div class="empty-state">No fixtures were returned for this date range.</div>';
      return;
    }

    list.innerHTML = matches.map(match => {
      const date = new Date(match.utcDate);

      const dateLabel = date.toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
      });

      const canAnalyse =
        match.homeTeamId && match.awayTeamId;

      return `
        <article class="fixture-card">
          <div>
            <div class="fixture-teams">
              ${escapeHtml(match.homeTeam)}
              <span style="color:#ffd500">vs</span>
              ${escapeHtml(match.awayTeam)}
            </div>

            <div class="fixture-meta">
              ${escapeHtml(match.competition)}
              · ${escapeHtml(match.status)}
            </div>

            ${
              canAnalyse
                ? `<button
                    class="outline-btn analyse-fixture"
                    style="margin-top:10px"
                    data-home="${Number(match.homeTeamId)}"
                    data-away="${Number(match.awayTeamId)}"
                    data-home-name="${escapeHtml(match.homeTeam)}"
                    data-away-name="${escapeHtml(match.awayTeam)}"
                  >ANALYSE THIS MATCH ↗</button>`
                : '<div class="fixture-meta">Team analysis unavailable for this fixture.</div>'
            }
          </div>

          <div class="fixture-time">${escapeHtml(dateLabel)}</div>
        </article>
      `;
    }).join("");

  } catch (error) {
    $("fixtureCount").textContent = "—";

    list.innerHTML = `
      <div class="empty-state">
        ${escapeHtml(error.message)}
      </div>
    `;
  }
}

// SELECT FIXTURE AND LOAD TEAM IDs
$("fixturesList").addEventListener("click", event => {
  const button = event.target.closest(".analyse-fixture");

  if (!button) return;

  selectedHomeTeamId = Number(button.dataset.home);
  selectedAwayTeamId = Number(button.dataset.away);

  $("homeTeam").value = button.dataset.homeName;
  $("awayTeam").value = button.dataset.awayName;

  $("analysisResult").innerHTML = `
    <div class="empty-state">
      Fixture selected. Run OXIDE analysis to retrieve team form.
    </div>
  `;

  $("calculator").scrollIntoView({
    behavior: "smooth"
  });
});

// CLEAR FIXTURE IDs IF USER CHANGES TEAM NAMES
$("homeTeam").addEventListener("input", () => {
  selectedHomeTeamId = null;
});

$("awayTeam").addEventListener("input", () => {
  selectedAwayTeamId = null;
});

// SLIP IMPORTER
$("importBtn").addEventListener("click", async () => {
  const text = $("slipText").value.trim();
  const code = $("bookingCode").value.trim();
  const result = $("importResult");

  if (!text) {
    result.textContent = code
      ? "A booking code has been entered, but this version does not yet have a verified BetPawa connection. Paste the selections from the slip to import them."
      : "Paste your slip selections first.";
    return;
  }

  result.textContent = "Importing supplied text…";

  try {
    const response = await fetch("/api/import-slip", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ text })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Import failed");
    }

    result.innerHTML =
      `<p>${escapeHtml(data.message)}</p>` +
      data.selections.map((item, index) => `
        <div class="selection">
          <strong>LEG ${index + 1}</strong><br>
          ${escapeHtml(item.originalText)}
          ${
            item.needsReview
              ? '<br><span>Needs review: use “Team A vs Team B” format.</span>'
              : ""
          }
        </div>
      `).join("");

  } catch (error) {
    result.textContent = error.message;
  }
});

$("codeInfo").addEventListener("click", () => {
  toast(
    "Booking-code verification is not connected yet. We will only enable it through a supported, verifiable source."
  );
});

// LOAD TEAM FORM
async function loadTeamForm(homeId, awayId) {
  const response = await fetch(
    `/api/team-form?homeTeamId=${encodeURIComponent(homeId)}&awayTeamId=${encodeURIComponent(awayId)}`
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.detail || data.error || "Recent team form is unavailable."
    );
  }

  return data;
}

// FORMATTING HELPERS
function formSummary(team, name) {
  const summary = team.summary;

  return `
    <div class="selection">
      <strong>${escapeHtml(name)}</strong>

      <p class="fixture-meta">
        Matches available: ${summary.played}
      </p>

      <p>
        W: ${summary.wins}
        &nbsp; D: ${summary.draws}
        &nbsp; L: ${summary.losses}
      </p>

      <p>
        Goals scored: ${summary.goalsScored}
        <br>
        Goals conceded: ${summary.goalsConceded}
      </p>

      <p>
        Average scored: ${summary.averageScored ?? "Unavailable"}
        <br>
        Average conceded: ${summary.averageConceded ?? "Unavailable"}
      </p>
    </div>
  `;
}

function recentResults(team) {
  if (!team.matches || !team.matches.length) {
    return "No completed matches available.";
  }

  return team.matches.slice(0, 5).map(match => `
    <div class="fixture-meta">
      <strong>${escapeHtml(match.result)}</strong>
      · ${escapeHtml(match.opponent || "Opponent")}
      (${match.scored}-${match.conceded})
      · ${escapeHtml(match.venue)}
    </div>
  `).join("");
}

function marketCard(label, value) {
  return `
    <div class="prob">
      <span>${label}</span>
      <strong>${value}%</strong>
    </div>
  `;
}

// MATCH ANALYSIS
$("analyseBtn").addEventListener("click", async () => {
  const result = $("analysisResult");

  const homeTeam = $("homeTeam").value.trim();
  const awayTeam = $("awayTeam").value.trim();

  if (!homeTeam || !awayTeam) {
    result.textContent = "Enter both team names or select a fixture.";
    return;
  }

  result.innerHTML = `
    <div class="empty-state">
      Loading match information and calculating estimates…
    </div>
  `;

  try {
    let homeGoals;
    let awayGoals;
    let formHtml = "";
    let dataBasis = "Manual goal estimates";

    // SELECTED FIXTURE: USE AVAILABLE TEAM FORM
    if (selectedHomeTeamId && selectedAwayTeamId) {
      const form = await loadTeamForm(
        selectedHomeTeamId,
        selectedAwayTeamId
      );

      const home = form.home.summary;
      const away = form.away.summary;

      if (
        home.played < 1 ||
        away.played < 1 ||
        home.averageScored === null ||
        home.averageConceded === null ||
        away.averageScored === null ||
        away.averageConceded === null
      ) {
        throw new Error(
          "There is not enough completed-match data for both teams. Try another fixture or use manual goal estimates."
        );
      }

      // OXIDE FORM-BASED STARTING ESTIMATES.
      // These are simple averages, not independently validated xG.
      homeGoals =
        ((home.averageScored + away.averageConceded) / 2) * 1.05;

      awayGoals =
        ((away.averageScored + home.averageConceded) / 2) * 0.95;

      homeGoals = Math.max(0.1, Math.min(4, homeGoals));
      awayGoals = Math.max(0.1, Math.min(4, awayGoals));

      $("homeGoals").value = homeGoals.toFixed(2);
      $("awayGoals").value = awayGoals.toFixed(2);

      dataBasis =
        "Available last-10-match scoring and conceding averages";

      formHtml = `
        <h3>RECENT TEAM FORM</h3>

        ${formSummary(form.home, homeTeam)}
        ${recentResults(form.home)}

        ${formSummary(form.away, awayTeam)}
        ${recentResults(form.away)}

        <p class="fixture-meta">
          Source: ${escapeHtml(form.source)}.
          ${escapeHtml(form.note)}
        </p>
      `;

    } else {
      // MANUAL ANALYSIS
      homeGoals = Number($("homeGoals").value);
      awayGoals = Number($("awayGoals").value);

      if (
        !Number.isFinite(homeGoals) ||
        !Number.isFinite(awayGoals) ||
        homeGoals <= 0 ||
        awayGoals <= 0
      ) {
        throw new Error("Enter valid expected-goal estimates.");
      }
    }

    // REQUEST PROBABILITY CALCULATIONS
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        homeTeam,
        awayTeam,
        homeGoals,
        awayGoals
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Analysis failed");
    }

    const p = data.probabilities;

    result.innerHTML = `
      <h3>
        ${escapeHtml(data.homeTeam)}
        vs
        ${escapeHtml(data.awayTeam)}
      </h3>

      <p class="fixture-meta">
        DATA BASIS: ${escapeHtml(dataBasis)}
      </p>

      <div class="selection">
        <strong>EXPECTED GOALS</strong>
        <p>
          Home: ${data.expectedGoals.home}
          <br>
          Away: ${data.expectedGoals.away}
          <br>
          Total: ${data.expectedGoals.total}
        </p>
      </div>

      <h3>1X2 PROBABILITIES</h3>
      <div class="prob-grid">
        ${marketCard("HOME WIN", p.homeWin)}
        ${marketCard("DRAW", p.draw)}
        ${marketCard("AWAY WIN", p.awayWin)}
      </div>

      <h3>GOALS MARKETS</h3>
      <div class="prob-grid">
        ${marketCard("OVER 1.5", p.over15)}
        ${marketCard("OVER 2.5", p.over25)}
        ${marketCard("OVER 3.5", p.over35)}
        ${marketCard("UNDER 2.5", p.under25)}
      </div>

      <h3>BOTH TEAMS TO SCORE</h3>
      <div class="prob-grid">
        ${marketCard("BTTS YES", p.bttsYes)}
        ${marketCard("BTTS NO", p.bttsNo)}
      </div>

      ${formHtml}

      <div class="notice">
        <strong>IMPORTANT MODEL LIMITATION</strong>
        <p>
          ${escapeHtml(data.note)}
          These percentages are model estimates, not bookmaker odds,
          guaranteed outcomes or proof that a selection is low risk.
          The form-based goal estimates use a simple average-based
          heuristic and are not independently validated predictions.
        </p>
      </div>
    `;

  } catch (error) {
    result.innerHTML = `
      <div class="empty-state">
        ${escapeHtml(error.message)}
      </div>
    `;
  }
});

// REFRESH BUTTONS
$("loadFixtures").addEventListener("click", loadFixtures);

$("refreshBtn").addEventListener("click", async () => {
  await checkHealth();
  await loadFixtures();
  toast("OXIDE data check completed.");
});

// HTML SAFETY
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

// SPORT SELECTION
function selectSport(sport) {
  activeSport = sport;

  document.querySelectorAll(".sport-tile").forEach(tile => {
    const selected = tile.dataset.sport === sport;

    tile.classList.toggle("selected", selected);
    tile.setAttribute("aria-selected", String(selected));
  });

  const config = sportConfig[sport];

  $("sportEyebrow").textContent = config.eyebrow;
  $("sportTitle").textContent = config.title;

  if (config.connected) {
    loadFixtures();
  } else {
    $("fixtureCount").textContent = "—";

    $("fixturesList").innerHTML = `
      <div class="empty-state">
        ${config.title} will appear in this dedicated section once
        its sports data provider is connected. The ${sport.toUpperCase()}
        section is kept separate from football fixtures.
      </div>
    `;
  }
}

document.querySelectorAll(".sport-tile").forEach(tile => {
  tile.addEventListener("click", () => {
    selectSport(tile.dataset.sport);
  });
});

// INITIAL LOAD
checkHealth();
loadFixtures();
