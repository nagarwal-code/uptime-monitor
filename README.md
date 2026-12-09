# uptime-monitor

A full-stack tool for monitoring the uptime of websites: it checks each site on a schedule, records response times, tracks outages and sends Slack alerts when a site goes down or recovers.

## Status

Work in progress. Done so far: project setup and the database schema.

## Stack

React with Vite · Node.js with Express · PostgreSQL with Prisma · node-cron worker · Slack webhooks · Docker Compose

## Project layout

```
server/      API and background worker (shared Prisma schema)
frontend/    React app (coming soon)
```

## Getting started

Requirements: Node.js 22 or newer, and Docker.

```bash
cp .env.example .env              # then edit the values
docker compose up -d db           # start PostgreSQL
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

## Running tests

Tests use Node's built-in test runner (`node:test`) and a separate database, `uptime_monitor_test`, in the same Postgres container. They empty that database before every test, so they never touch your development data.

```bash
docker compose up -d db           # Postgres must be running
cd server
npm test                          # creates/migrates the test database, then runs all tests
```

`TEST_DATABASE_URL` in `.env` sets the test database. For safety, the tests refuse to run if it is missing, equal to `DATABASE_URL`, or its database name does not end in `_test`.
