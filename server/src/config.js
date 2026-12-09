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

export const config = {
  port: readPort(process.env.PORT, 4000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  databaseUrl: process.env.DATABASE_URL,
};
