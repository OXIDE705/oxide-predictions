# OXIDE Predictions

A standalone, responsive football-intelligence web application built with Node.js, Express and vanilla HTML/CSS/JavaScript.

## Current starter features

- Dark charcoal and electric-yellow OXIDE interface
- Responsive dashboard
- Football-data.org fixture integration (requires a token)
- Slip text import with explicit unverified-source messaging
- Poisson 1X2 probability calculator using user-supplied expected goals
- Health endpoint and basic input validation

## Important limitations

- Booking-code lookup is **not implemented**. Do not represent a code as verified unless an authorised and accessible BetPawa integration is established.
- Slip text import organises text supplied by the user; it does not confirm the selections against BetPawa.
- The initial calculator is a transparent demonstration model, not a calibrated betting model and not a guarantee of outcomes.
- Image OCR, accounts, subscriptions and mobile-money payments are not yet implemented.

## Run locally

1. Install Node.js 18 or later.
2. Extract this project.
3. In the project folder run `npm install`.
4. Copy `.env.example` to `.env`.
5. Add your football-data.org API token as `FOOTBALL_DATA_TOKEN` if you have one.
6. Run `npm start`.
7. Open `http://localhost:3000`.

## Deploy

This project can be deployed to Render as a Node web service:
- Build command: `npm install`
- Start command: `npm start`
- Add `FOOTBALL_DATA_TOKEN` under environment variables.

Never commit `.env` or expose API tokens in frontend code.

## Planned next stages

1. Improve fixture coverage and caching.
2. Add team form, head-to-head and goals statistics.
3. Build full slip parser and screenshot OCR with user confirmation.
4. Establish a legitimate BetPawa booking-code integration if one is available.
5. Add secure accounts, subscriptions and payment-provider integration.
6. Add admin controls, audit logs and production monitoring.
