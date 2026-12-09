// Reads and checks the settings the server needs, in one place.
//
// On your own machine, values come from the project-level .env file.
// Inside Docker, Docker Compose passes them in and there is no .env file to load.
// process.loadEnvFile is built into Node, so we don't need the dotenv package.
import { existsSync } from "node:fs";

const envFile = new URL("../../.env", import.meta.url); // uptime-monitor/.env

if (existsSync(envFile)) {
  // Variables already set in the environment win over values in the file.
  process.loadEnvFile(envFile);
}

function readPort(value, fallback) {
  if (value === undefined || value === "") return fallback;

  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a whole number between 1 and 65535, got "${value}".`);
  }
  return port;
}

// How long the worker waits for a website before counting it as down.
function readTimeout(value, fallback) {
  if (value === undefined || value === "") return fallback;

  const ms = Number(value);
  if (!Number.isInteger(ms) || ms < 100 || ms > 120000) {
    throw new Error(`CHECK_TIMEOUT_MS must be a whole number of milliseconds from 100 to 120000, got "${value}".`);
  }
  return ms;
}

export const config = {
  port: readPort(process.env.PORT, 4000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  databaseUrl: process.env.DATABASE_URL,

  // Worker settings. The schedule is checked by the worker itself (it needs node-cron).
  checkIntervalCron: process.env.CHECK_INTERVAL_CRON || "* * * * *", // default: every minute
  checkTimeoutMs: readTimeout(process.env.CHECK_TIMEOUT_MS, 10000),
};
