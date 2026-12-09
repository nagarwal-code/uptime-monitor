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

Requirements: Node.js 22.18 or newer, and Docker.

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
