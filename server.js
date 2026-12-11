
const express = require("express");
const helmet = require("helmet");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_BASE = "https://api.football-data.org/v4";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(__dirname));

const formCache = new Map();
const CACHE_DURATION = 15 * 60 * 1000;

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "OXIDE Predictions API",
    fixturesConfigured: Boolean(process.env.FOOTBALL_DATA_TOKEN),
    teamFormEndpoint: true,
    analysisEngine: true
  });
});

// Shared football-data.org request helper
async function footballRequest(url) {
  const token = process.env.FOOTBALL_DATA_TOKEN;

  if (!token) {
    throw new Error("FOOTBALL_DATA_TOKEN is not configured.");
  }

  const response = await fetch(url, {
    headers: { "X-Auth-Token": token },
    signal: AbortSignal.timeout(15000)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      data.message || data.error || "Football data provider request failed."
    );
    error.status = response.status;
    throw error;
  }

  return data;
}

// LIVE FIXTURES
app.get("/api/matches", async (req, res) => {
  try {
    const today = new Date();
    const from = req.query.dateFrom || today.toISOString().slice(0, 10);

    const maxDate = new Date(`${from}T00:00:00Z`);
    maxDate.setUTCDate(maxDate.getUTCDate() + 10);

    const requestedTo = req.query.dateTo ||
      maxDate.toISOString().slice(0, 10);

    const requestedDate = new Date(`${requestedTo}T00:00:00Z`);
    const to = requestedDate > maxDate
      ? maxDate.toISOString().slice(0, 10)
      : requestedTo;

    const url = new URL(`${API_BASE}/matches`);
    url.searchParams.set("dateFrom", from);
    url.searchParams.set("dateTo", to);

    const data = await footballRequest(url);

    const matches = (data.matches || []).map(match => ({
      id: match.id,
      competition: match.competition?.name || "Competition",
      utcDate: match.utcDate,
      status: match.status,
      homeTeam: match.homeTeam?.name || "Home team",
      awayTeam: match.awayTeam?.name || "Away team",
      homeTeamId: match.homeTeam?.id || null,
      awayTeamId: match.awayTeam?.id || null,
      homeCrest: match.homeTeam?.crest || "",
      awayCrest: match.awayTeam?.crest || "",
      score: match.score?.fullTime || null
    }));

    res.set("Cache-Control", "public, max-age=300");
    res.json({ matches });

  } catch (error) {
    console.error("Fixture request failed:", error);

    res.status(error.status || 500).json({
      error: "Unable to load fixtures.",
      detail: error.message
    });
  }
});

// TEAM FORM: LAST 10 COMPLETED MATCHES
async function getTeamForm(teamId) {
  const cacheKey = String(teamId);
  const cached = formCache.get(cacheKey);

  if (cached && Date.now() - cached.time < CACHE_DURATION) {
    return cached.data;
  }

  const url = new URL(`${API_BASE}/teams/${teamId}/matches`);
  url.searchParams.set("status", "FINISHED");
  url.searchParams.set("limit", "10");

  const data = await footballRequest(url);

  const matches = (data.matches || [])
    .filter(match =>
      match.status === "FINISHED" &&
      match.score?.fullTime?.home !== null &&
      match.score?.fullTime?.away !== null &&
      match.score?.fullTime?.home !== undefined &&
      match.score?.fullTime?.away !== undefined
    )
    .sort((a, b) =>
      new Date(b.utcDate) - new Date(a.utcDate)
    )
    .slice(0, 10)
    .map(match => {
      const isHome = match.homeTeam?.id === Number(teamId);
      const scored = isHome
        ? match.score.fullTime.home
        : match.score.fullTime.away;
      const conceded = isHome
        ? match.score.fullTime.away
        : match.score.fullTime.home;

      return {
        date: match.utcDate,
        competition: match.competition?.name || "Competition",
        opponent: isHome
          ? match.awayTeam?.name
          : match.homeTeam?.name,
        venue: isHome ? "HOME" : "AWAY",
        scored,
        conceded,
        result: scored > conceded ? "W" :
          scored === conceded ? "D" : "L"
      };
    });

  const summary = {
    played: matches.length,
    wins: matches.filter(m => m.result === "W").length,
    draws: matches.filter(m => m.result === "D").length,
    losses: matches.filter(m => m.result === "L").length,
    goalsScored: matches.reduce((sum, m) => sum + m.scored, 0),
    goalsConceded: matches.reduce((sum, m) => sum + m.conceded, 0)
  };

  summary.averageScored = summary.played
    ? round(summary.goalsScored / summary.played)
    : null;

  summary.averageConceded = summary.played
    ? round(summary.goalsConceded / summary.played)
    : null;

  const result = { matches, summary };

  formCache.set(cacheKey, {
    time: Date.now(),
    data: result
  });

  return result;
}

app.get("/api/team-form", async (req, res) => {
  const homeId = Number(req.query.homeTeamId);
  const awayId = Number(req.query.awayTeamId);

  if (
    !Number.isInteger(homeId) || homeId <= 0 ||
    !Number.isInteger(awayId) || awayId <= 0 ||
    homeId === awayId
  ) {
    return res.status(400).json({
      error: "Provide two different, valid team IDs."
    });
  }

  try {
    const [home, away] = await Promise.all([
      getTeamForm(homeId),
      getTeamForm(awayId)
    ]);

    res.set("Cache-Control", "public, max-age=300");

    res.json({
      home,
      away,
      source: "football-data.org",
      matchesPerTeam: 10,
      note: "Based on available completed matches. Some competitions may not be covered by your API plan."
    });

  } catch (error) {
    console.error("Team form request failed:", error);

    res.status(error.status || 500).json({
      error: "Recent team form is unavailable.",
      detail: error.message
    });
  }
});

// SLIP TEXT IMPORTER
app.post("/api/import-slip", (req, res) => {
  const text = String(req.body?.text || "").trim();

  if (!text) {
    return res.status(400).json({
      error: "Paste the selections or slip text first."
    });
  }

  if (text.length > 12000) {
    return res.status(400).json({
      error: "Slip text is too long."
    });
  }

  const lines = text.split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);

  const selections = lines.map(line => {
    const parts = line.split(/\s+(?:vs?\.?|v)\s+/i);

    return {
      originalText: line,
      homeTeam: parts.length > 1 ? parts[0].trim() : null,
      awayTeam: parts.length > 1
        ? parts.slice(1).join(" vs ").trim()
        : null,
      needsReview: parts.length < 2
    };
  });

  res.json({
    source: "user-pasted-text",
    verifiedWithBetPawa: false,
    message: "Selections extracted from your supplied text. Confirm each match and market before analysis.",
    selections
  });
});

// POISSON MATCH ANALYSIS
app.post("/api/analyze", (req, res) => {
  const {
    homeTeam,
    awayTeam,
    homeGoals = 1.35,
    awayGoals = 1.1
  } = req.body || {};

  if (!homeTeam || !awayTeam) {
    return res.status(400).json({
      error: "Enter both team names."
    });
  }

  const hg = clamp(Number(homeGoals), 0.1, 4);
  const ag = clamp(Number(awayGoals), 0.1, 4);

  const probabilities = calculateMarkets(hg, ag);

  res.json({
    homeTeam,
    awayTeam,

    expectedGoals: {
      home: round(hg),
      away: round(ag),
      total: round(hg + ag)
    },

    probabilities: {
      homeWin: round(probabilities.homeWin * 100),
      draw: round(probabilities.draw * 100),
      awayWin: round(probabilities.awayWin * 100),
      over15: round(probabilities.over15 * 100),
      over25: round(probabilities.over25 * 100),
      over35: round(probabilities.over35 * 100),
      under25: round(probabilities.under25 * 100),
      bttsYes: round(probabilities.bttsYes * 100),
      bttsNo: round(probabilities.bttsNo * 100)
    },

    dataBasis: "Manually supplied expected-goal estimates",

    note: "These are mathematical model estimates, not guaranteed outcomes or bookmaker odds. Confidence is not independently established by manually supplied goal estimates."
  });
});

// POISSON CALCULATIONS
function poisson(lambda, k) {
  let factorial = 1;

  for (let i = 2; i <= k; i++) {
    factorial *= i;
  }

  return Math.exp(-lambda) * Math.pow(lambda, k) / factorial;
}

function calculateMarkets(home, away) {
  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let over15 = 0;
  let over25 = 0;
  let over35 = 0;
  let bttsYes = 0;

  for (let h = 0; h <= 10; h++) {
    for (let a = 0; a <= 10; a++) {
      const probability = poisson(home, h) * poisson(away, a);
      const totalGoals = h + a;

      if (h > a) homeWin += probability;
      else if (h === a) draw += probability;
      else awayWin += probability;

      if (totalGoals >= 2) over15 += probability;
      if (totalGoals >= 3) over25 += probability;
      if (totalGoals >= 4) over35 += probability;
      if (h > 0 && a > 0) bttsYes += probability;
    }
  }

  return {
    homeWin,
    draw,
    awayWin,
    over15,
    over25,
    over35,
    under25: 1 - over25,
    bttsYes,
    bttsNo: 1 - bttsYes
  };
}

function clamp(value, min, max) {
  return Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : min;
}

function round(value) {
  return Math.round(value * 10) / 10;
}

// WEBSITE
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, () => {
  console.log(`OXIDE Predictions running on port ${PORT}`);
});
