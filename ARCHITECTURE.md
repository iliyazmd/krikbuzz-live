# Architecture

## Overview

KrikBuzz Live is a single Node.js service. Express serves the REST API and the static frontend from `public/`, and the `ws` library pushes live updates over WebSocket. There is no build step and no external database.

## Components

- `server.js`: the whole backend (API, auth, WebSocket, persistence)
- `public/`: static frontend served by Express
- `data.json`: file-backed store for users, balls, predictions, and chat
- `test.js`: smoke tests run with `npm test`

## Data flow

1. The browser loads the frontend from Express.
2. REST calls handle signup/login, matches, scorecard, predictions, leaderboard, chat history, ask, and admin simulation.
3. A WebSocket connection receives live events (new balls, chat, score changes) without polling.
4. Every write updates the in-memory `db` object and is saved to `data.json`.

## Auth

- Passwords are hashed with `crypto.scryptSync` and per-password random salts.
- Login returns a signed token: a base64url payload plus an HMAC-SHA256 signature using `JWT_SECRET`.
- Protected routes verify the signature; admin routes additionally require the `admin` role.
- The demo fan is seeded if missing. An admin is seeded only when both `ADMIN_EMAIL` and `ADMIN_PASSWORD` are configured. Public signups always receive the fan role.

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT` | HTTP port | `3000` |
| `JWT_SECRET` | Token signing secret | Random per start (set this in production) |
| `ADMIN_EMAIL` | Seeded admin email | unset |
| `ADMIN_PASSWORD` | Seeded admin password | unset |

## Trade-offs

- A JSON file keeps setup zero-config, but it does not scale to multiple instances or heavy concurrent writes; a real database is the first upgrade.
- Render's free service has an ephemeral filesystem and can spin down when idle; this is a preview deployment and data can reset on restart.
- If `JWT_SECRET` is not set, tokens stop working on restart because a new random secret is generated.
- The single-file backend is easy to review, but routes, auth, and storage would be split into modules as the app grows.
## Diagram

    Browser --REST /api--> Express (server.js) --> data.json
    Browser <--WebSocket live events-- Express
    Express --> public/ (frontend)

## Data model

Stored in data.json:

- users: email, password hash, role (fan/admin)
- balls: ball-by-ball events per match
- predictions: fan predictions per match
- chat: chat messages per match
