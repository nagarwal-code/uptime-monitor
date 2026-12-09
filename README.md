# uptime-monitor

A full-stack tool for monitoring the uptime of websites: it checks each site on a schedule, records response times, tracks outages and sends Slack alerts when a site goes down or recovers.

## Status

All the core features work: adding websites, checks every minute, response times, uptime percentages, outage history, Slack alerts, and running everything with Docker Compose. Not built yet: deleting or editing a website, and removing old checks.

## Stack

React with Vite · Node.js with Express · PostgreSQL with Prisma · node-cron worker · Slack webhooks · Docker Compose

## Project layout

```
server/      API and background worker (shared Prisma schema)
frontend/    React app (dashboard, add form, monitoring and outage history)
```

## Run everything with Docker

Requirements: Docker only.

```bash
cp .env.example .env              # then edit the values (at least POSTGRES_PASSWORD and DATABASE_URL)
docker compose up -d              # first run builds the images, then starts everything
```

Open **http://localhost:8080**. Docker Compose starts, in order:

| Service | What it runs | Port |
|---|---|---|
| `db` | PostgreSQL; data is kept in the `db-data` volume | 5432 |
| `migrate` | Applies database migrations, then exits | — |
| `api` | The Express API (waits for the migrations) | 4000 |
| `worker` | The worker that checks websites (waits for the migrations) | — |
| `frontend` | The built React app, served by nginx, which forwards `/api` to the API | 8080 |

The containers read their settings from `.env`, including `SLACK_WEBHOOK_URL`. The API, worker and frontend restart automatically if they crash.

| Command | What it does |
|---|---|
| `docker compose ps` | Show the services and their status |
| `docker compose logs -f worker` | Follow the worker's log (checks, DOWN and RECOVERED lines) |
| `docker compose up -d --build` | Rebuild the images after changing the code, and restart |
| `docker compose down` | Stop and remove the containers; the data is kept |
| `docker compose down -v` | Also delete the database volume and all its data |

## Development setup

For working on the code, run the database in Docker and the rest on your machine, with automatic restarts on file changes. Start **only** the database: the full `docker compose up` also runs an API on port 4000 and a second worker, which would clash with the ones below.

Requirements: Node.js 22 or newer, and Docker.

```bash
cp .env.example .env              # then edit the values
docker compose up -d db           # start only PostgreSQL
cd server
npm install                       # also generates the Prisma client
npm run db:deploy                 # create the database tables
```

Useful commands in `server/`:

| Command | What it does |
|---|---|
| `npm run db:validate` | Check the Prisma schema |
| `npm run db:migrate` | Create and apply a new migration after changing the schema |
| `npm run db:deploy` | Apply existing migrations |
| `npm run dev` | Start the API and restart it when files change |
| `npm start` | Start the API |
| `npm test` | Run the automated tests |
| `npm run worker` | Start the worker (checks websites on a schedule) |
| `npm run worker:dev` | Start the worker and restart it when files change |

## Running tests

Tests use Node's built-in test runner (`node:test`) and a separate database, `uptime_monitor_test`, in the same Postgres container. They empty that database before every test, so they never touch your development data.

```bash
docker compose up -d db           # Postgres must be running
cd server
npm test                          # creates/migrates the test database, then runs all tests
```

`TEST_DATABASE_URL` in `.env` sets the test database. For safety, the tests refuse to run if it is missing, equal to `DATABASE_URL`, or its database name does not end in `_test`. The tests also ignore `SLACK_WEBHOOK_URL` and use a local fake Slack server instead, so they never post to a real channel.

## Worker

The worker is a separate process that keeps checking every active website:

```bash
cd server
npm run worker
```

Once a minute (and straight away when it starts) it visits each website, up to 10 at a time, and:

- saves a check: UP or DOWN, HTTP status code, response time, and the error if there was one;
- updates the website's status and last-check time;
- opens an outage when a website goes down, and closes it with the recovery time and duration when it comes back.

A website counts as **UP** when it answers with a final status of 2xx or 3xx (redirects are followed) within the time limit; anything else, including timeouts and unknown domains, counts as **DOWN**. If a run is still going when the next one is due, that turn is skipped. The worker logs each run, and a `DOWN:` or `RECOVERED:` line whenever a website changes state.

Settings in `.env`:

| Variable | Default | Meaning |
|---|---|---|
| `CHECK_INTERVAL_CRON` | `* * * * *` (every minute) | When to check, in cron format |
| `CHECK_TIMEOUT_MS` | `10000` | How long to wait for a website before counting it as DOWN |
| `SLACK_WEBHOOK_URL` | empty (alerts off) | Slack Incoming Webhook to send alerts to |

## Slack alerts

When a website goes down, and again when it recovers, the worker posts a message to a Slack channel:

> 🔴 **Shop is DOWN** · https://shop.example.com/ · HTTP 503 Service Unavailable · Since 2026-12-09 12:00 UTC
>
> 🟢 **Shop recovered** · https://shop.example.com/ · Down for **12m 30s** (2026-12-09 12:00 UTC to 2026-12-09 12:12 UTC)

There is one alert per change, not one per check: a site that stays down for an hour sends one DOWN alert and, when it comes back, one recovery alert.

To turn alerts on:

1. In Slack, create an app with **Incoming Webhooks** turned on, and add a webhook for the channel you want (see Slack's guide, "Sending messages using incoming webhooks").
2. Put the webhook URL in `.env`: `SLACK_WEBHOOK_URL=https://hooks.slack.com/services/...`
3. Restart the worker. It prints `Slack alerts: on` when it starts.

The webhook URL is a secret: anyone who has it can post to your channel. Keep it only in `.env`, which is never committed; the worker never prints it. If Slack can't be reached or rejects an alert, the worker logs the reason and keeps checking; that alert is not sent again, but the outage is still recorded and shown on the dashboard.

## Frontend

The frontend is a React app built with Vite (JavaScript and JSX only). It shows the monitored websites with their UP/DOWN status and 24-hour uptime, a form to add a website, and for each website its recent checks and outages (start, recovery and duration).

Start the API first (`cd server && npm run dev`, port 4000), and the worker (`npm run worker`) so there are results to show. Then:

```bash
cd frontend
npm install
npm run dev                       # open http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server with instant reload |
| `npm run build` | Build the production version into `frontend/dist/` |
| `npm run preview` | Serve the production build locally |

The page refreshes its data every 30 seconds, so new checks and status changes appear without reloading. The Vite dev server forwards `/api` requests to the API on port 4000, so the backend needs no CORS setup.

**Sample data:** to try the frontend without the backend, set `USE_MOCK_DATA = true` in `frontend/src/api.js`. It then uses sample data kept in the browser (`frontend/src/mockData.js`); websites you add are lost when the page reloads.
