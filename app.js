const $ = id => document.getElementById(id);
const toast = message => {
  const el = $("toast"); el.textContent = message; el.style.display = "block";
  clearTimeout(window.oxideToastTimer);
  window.oxideToastTimer = setTimeout(() => el.style.display = "none", 3500);
};
$("year").textContent = new Date().getFullYear();

async function checkHealth() {
  try {
    const response = await fetch("/api/health");
    const data = await response.json();
    $("dataStatus").textContent = data.fixturesConfigured ? "CONNECTED" : "API READY";
    $("dataDetail").textContent = data.fixturesConfigured ? "Football data token detected" : "Add provider token to enable live fixtures";
  } catch {
    $("dataStatus").textContent = "OFFLINE";
    $("dataDetail").textContent = "Could not reach the application server";
  }
}

async function loadFixtures() {
  if (activeSport !== "football") return;
  const list = $("fixturesList");
  list.innerHTML = '<div class="empty-state">Loading fixtures…</div>';
  try {
    const response = await fetch("/api/matches");
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || data.error || "Fixture request failed");
    $("fixtureCount").textContent = data.matches.length;
    if (!data.matches.length) {
      list.innerHTML = '<div class="empty-state">No fixtures were returned for this date range.</div>';
      return;
    }
    list.innerHTML = data.matches.map(match => {
      const date = new Date(match.utcDate);
      const dateLabel = date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
      return `<article class="fixture-card"><div><div class="fixture-teams">${escapeHtml(match.homeTeam)} <span style="color:#ffd500">vs</span> ${escapeHtml(match.awayTeam)}</div><div class="fixture-meta">${escapeHtml(match.competition)} · ${escapeHtml(match.status)}</div></div><div class="fixture-time">${dateLabel}</div></article>`;
    }).join("");
  } catch (error) {
    $("fixtureCount").textContent = "—";
    list.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}. Configure FOOTBALL_DATA_TOKEN on the server to enable live fixtures.</div>`;
  }
}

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
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Import failed");
    result.innerHTML = `<p>${escapeHtml(data.message)}</p>` + data.selections.map((item, index) =>
      `<div class="selection"><strong>LEG ${index + 1}</strong><br>${escapeHtml(item.originalText)}${item.needsReview ? "<br><span>Needs review: use “Team A vs Team B” format.</span>" : ""}</div>`
    ).join("");
  } catch (error) { result.textContent = error.message; }
});

$("codeInfo").addEventListener("click", () => toast("Booking-code verification is not connected yet. We will only enable it through a supported, verifiable source."));
$("analyseBtn").addEventListener("click", async () => {
  const result = $("analysisResult");
  result.textContent = "Calculating model estimates…";
  try {
    const response = await fetch("/api/analyze", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        homeTeam: $("homeTeam").value.trim(),
        awayTeam: $("awayTeam").value.trim(),
        homeGoals: Number($("homeGoals").value),
        awayGoals: Number($("awayGoals").value)
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Analysis failed");
    result.innerHTML = `<p><strong>${escapeHtml(data.homeTeam)} vs ${escapeHtml(data.awayTeam)}</strong></p>
      <p class="fixture-meta">Expected goals: ${data.expectedGoals.home} – ${data.expectedGoals.away}</p>
      <div class="prob-grid">
        <div class="prob"><span>HOME WIN</span><strong>${data.probabilities.homeWin}%</strong></div>
        <div class="prob"><span>DRAW</span><strong>${data.probabilities.draw}%</strong></div>
        <div class="prob"><span>AWAY WIN</span><strong>${data.probabilities.awayWin}%</strong></div>
      </div><p class="fixture-meta">${escapeHtml(data.note)}</p>`;
  } catch (error) { result.textContent = error.message; }
});
$("loadFixtures").addEventListener("click", loadFixtures);
$("refreshBtn").addEventListener("click", async () => { await checkHealth(); await loadFixtures(); toast("OXIDE data check completed."); });
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}
checkHealth();


// Sport tiles keep each sport's schedule in a separate, clearly labelled panel.
// Football is connected to the current fixture API; other sports need their own data providers.
const sportConfig = {
  football: { eyebrow: "FOOTBALL SCHEDULE", title: "FOOTBALL FIXTURES", connected: true },
  basketball: { eyebrow: "BASKETBALL SCHEDULE", title: "NBA / BASKETBALL GAMES", connected: false },
  cricket: { eyebrow: "CRICKET SCHEDULE", title: "CRICKET MATCHES", connected: false },
  tennis: { eyebrow: "TENNIS SCHEDULE", title: "TENNIS MATCHES", connected: false },
  rugby: { eyebrow: "RUGBY SCHEDULE", title: "RUGBY FIXTURES", connected: false }
};
let activeSport = "football";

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
    $("fixturesList").innerHTML = `<div class="empty-state">${config.title} will appear in this dedicated section once its sports data provider is connected. The ${sport.toUpperCase()} section is kept separate from football fixtures.</div>`;
  }
}
document.querySelectorAll(".sport-tile").forEach(tile => {
  tile.addEventListener("click", () => selectSport(tile.dataset.sport));
});
