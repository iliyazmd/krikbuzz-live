# KrikBuzz Live

A live cricket score web app with real-time updates over WebSocket.
Fans can follow live matches ball by ball, and an admin can log in
to create and update matches.

## Features

- Live match scores with ball-by-ball updates
- Match center with scorecard and squads
- Upcoming matches and points table
- Admin login to manage matches and scores
- Real-time updates for all viewers using WebSocket
- Installable PWA (manifest + service worker)

## Tech Stack

- Node.js (>= 18) and Express
- ws for WebSocket real-time updates
- Plain HTML, CSS and JavaScript frontend in `public/`
- JSON file storage in `data.json`

## Getting Started

1. Install dependencies:

   npm install

2. Create a `.env` file in the project root (see `.env.example`):

   PORT=3000
   ADMIN_EMAIL=admin@example.com
   ADMIN_PASSWORD=use-a-unique-password-of-at-least-8-characters
   JWT_SECRET=use-a-long-random-secret

3. Start the server:

   npm start

4. Open http://localhost:3000 in your browser.

## Environment Variables

| Name | Description |
| --- | --- |
| PORT | Port the server listens on (default 3000) |
| ADMIN_EMAIL | Email for the seeded admin account |
| ADMIN_PASSWORD | Password for the seeded admin; leave unset to disable admin login |
| JWT_SECRET | Secret used to sign admin login tokens |
| GROQ_API_KEY | Optional key for AI commentary, moderation, and open-ended match questions |

## Project Structure

- `server.js` - Express server, API and WebSocket logic
- `public/` - Frontend (index.html, manifest, service worker)
- `data.json` - Match and user data storage
- `.env.example` - Example environment variables

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for how the system works.

The demo fan account is `demo@krikbuzz.live` with password `demo1234`. Admin access is created only when both `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set. New signups always receive the fan role.

## Deploy on Render

This repository includes a Render Blueprint in `render.yaml`. Create a Blueprint from the GitHub repository, enter `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD`, then deploy. Render generates `JWT_SECRET`.

The free Render plan is suitable for a preview, but it can spin down when idle and its filesystem is temporary. Match history, accounts, predictions, and chat can reset after a restart. Use a paid service with a persistent disk or move storage to a managed database for a continuously running match with durable data.

## Feature status

- Done: signup/login with signed tokens, role-based admin access
- Done: match list, ball-by-ball feed, scorecard
- Done: predictions and leaderboard
- Done: match chat (REST + WebSocket live updates)
- Done: ask endpoint for match questions
- Done: admin ball simulation
- Done: automated smoke tests (`npm test`)

## AI usage log

- Meta AI was used as a pair-programming assistant for debugging (port conflicts, PowerShell commands), removing a hardcoded secret, adding the demo-account seed, and drafting this README and ARCHITECTURE.md.
- All AI-suggested changes were reviewed and verified locally with `npm test` before being kept.
## Setup

1. Run npm install
2. Copy .env.example to .env and set JWT_SECRET
3. Run npm start
4. Open http://localhost:3000
5. Run npm test
