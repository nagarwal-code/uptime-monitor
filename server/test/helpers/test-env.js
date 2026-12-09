// Points the app at the test database. Must run before any app code is imported:
// the "test" script loads it with `node --import`, and prepare-db.js imports it first.
//
// All app code reads DATABASE_URL, so we replace it with TEST_DATABASE_URL here.
// The tests empty the database before every test, so the checks below make sure
// this can never be the development database.
import { existsSync } from "node:fs";

const envFile = new URL("../../../.env", import.meta.url); // uptime-monitor/.env
if (existsSync(envFile)) {
  process.loadEnvFile(envFile); // values already set in the environment win
}

// Tests must never post to a real Slack channel. Tests that check alerts start their own
// fake Slack server and pass its address explicitly.
process.env.SLACK_WEBHOOK_URL = "";

function fail(message) {
  throw new Error(`Test database check failed: ${message}`);
}

function describeDatabase(connectionString, name) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    fail(`${name} is not a valid connection string.`);
  }
  return { host: url.host, database: url.pathname.slice(1) };
}

const testUrl = process.env.TEST_DATABASE_URL;
const devUrl = process.env.DATABASE_URL;

// Check 1: there must be a test database setting. We never fall back to DATABASE_URL.
if (!testUrl) {
  fail("TEST_DATABASE_URL is not set. Add it to .env (see .env.example).");
}

const testDb = describeDatabase(testUrl, "TEST_DATABASE_URL");

// Check 2: it must not be the same database as development.
if (devUrl) {
  const devDb = describeDatabase(devUrl, "DATABASE_URL");
  if (devDb.host === testDb.host && devDb.database === testDb.database) {
    fail(`TEST_DATABASE_URL points at the development database "${devDb.database}".`);
  }
}

// Check 3: its name must clearly mark it as a test database.
if (!testDb.database.endsWith("_test")) {
  fail(`the test database name must end in "_test", got "${testDb.database}".`);
}

process.env.DATABASE_URL = testUrl;
process.env.NODE_ENV = "test";
