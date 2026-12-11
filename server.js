const express = require("express");
const helmet = require("helmet");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "OXIDE Predictions API",
    fixturesConfigured: Boolean(process.env.FOOTBALL_DATA_TOKEN)
  });
});

// football-data.org currently limits free-tier date windows; keep requests to 10 days.
app.get("/api/matches", async (req, res) => {
  const token = process.env.FOOTBALL_DATA_TOKEN;
  if (!token) {
    return res.status(503).json({
      error: "Live fixture data is not configured.",
      detail: "Add FOOTBALL_DATA_TOKEN to your environment variables."
    });
  }

  try {
    const today = new Date();
    const from = req.query.dateFrom || today.toISOString().slice(0, 10);
    const maxDate = new Date(today);
    maxDate.setDate(maxDate.getDate() + 10);
    const requestedTo = req.query.dateTo || maxDate.toISOString().slice(0, 10);
    const toDate = new Date(`${requestedTo}T00:00:00Z`);
    const fromDate = new Date(`${from}T00:00:00Z`);
    const maxFromDate = new Date(`${from}T00:00:00Z`);
    maxFromDate.setDate(maxFromDate.getDate() + 10);
    const to = toDate > maxFromDate
      ? maxFromDate.toISOString().slice(0, 10)
      : requestedTo;

    const url = new URL("https://api.football-data.org/v4/matches");
    url.searchParams.set("dateFrom", from);
    url.searchParams.set("dateTo", to);

    const response = await fetch(url, {
      headers: { "X-Auth-Token": token }
    });
    const payload = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: "The football data provider rejected the request.",
        detail: payload.message || payload.error || "Provider request failed."
      });
    }

    const matches = (payload.matches || []).map(match => ({
      id: match.id,
      competition: match.competition?.name || "Competition",
      utcDate: match.utcDate,
      status: match.status,
      homeTeam: match.homeTeam?.name || "Home team",
      awayTeam: match.awayTeam?.name || "Away team",
      homeCrest: match.homeTeam?.crest || "",
      awayCrest: match.awayTeam?.crest || "",
      score: match.score?.fullTime || null
    }));

    res.set("Cache-Control", "public, max-age=300");
    res.json({ matches });
  } catch (error) {
    console.error("Fixture request failed:", error);
    res.status(500).json({ error: "Unable to load fixtures right now." });
  }
});

// This endpoint analyses imported text only. It does not claim to resolve BetPawa codes.
app.post("/api/import-slip", (req, res) => {
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Paste the selections or slip text first." });
  if (text.length > 12000) return res.status(400).json({ error: "Slip text is too long." });

  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const selections = lines.map(line => {
    const parts = line.split(/\s+(?:vs?\.?|v)\s+/i);
    return {
      originalText: line,
      homeTeam: parts.length > 1 ? parts[0].trim() : null,
      awayTeam: parts.length > 1 ? parts.slice(1).join(" vs ").trim() : null,
      needsReview: parts.length < 2
    };
  });

  res.json({
    source: "user-pasted-text",
    verifiedWithBetPawa: false,
    message: "Selections extracted from the text you supplied. Confirm each match and market before analysis.",
    selections
  });
});

app.post("/api/analyze", (req, res) => {
  const { homeTeam, awayTeam, homeGoals = 1.35, awayGoals = 1.1 } = req.body || {};
  if (!homeTeam || !awayTeam) {
    return res.status(400).json({ error: "Enter both team names." });
  }

  const hg = clamp(Number(homeGoals), 0.1, 4);
  const ag = clamp(Number(awayGoals), 0.1, 4);
  const probabilities = poissonMatchProbabilities(hg, ag);

  res.json({
    homeTeam, awayTeam,
    expectedGoals: { home: round(hg), away: round(ag) },
    probabilities: {
      homeWin: round(probabilities.home * 100),
      draw: round(probabilities.draw * 100),
      awayWin: round(probabilities.away * 100)
    },
    note: "Illustrative model estimate based on the goal averages supplied. It is not a guarantee or bookmaker price."
  });
});

function poisson(lambda, k) {
  let factorial = 1;
  for (let i = 2; i <= k; i++) factorial *= i;
  return Math.exp(-lambda) * Math.pow(lambda, k) / factorial;
}
function poissonMatchProbabilities(home, away) {
  let h = 0, d = 0, a = 0;
  for (let i = 0; i <= 8; i++) {
    for (let j = 0; j <= 8; j++) {
      const p = poisson(home, i) * poisson(away, j);
      if (i > j) h += p;
      else if (i === j) d += p;
      else a += p;
    }
  }
  const total = h + d + a;
  return { home: h / total, draw: d / total, away: a / total };
}
function clamp(value, min, max) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}
function round(value) { return Math.round(value * 10) / 10; }

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => console.log(`OXIDE Predictions running on port ${PORT}`));
