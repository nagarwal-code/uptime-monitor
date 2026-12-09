// One shared Prisma client for the whole server (API and worker).
// Prisma 7 talks to Postgres through a "driver adapter"; here that's the pg adapter.
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
// Importing config here (not relying on server.js) guarantees .env is loaded
// before we read DATABASE_URL, whichever file imports db.js first.
import { config } from "./config.js";

if (!config.databaseUrl) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
}

const adapter = new PrismaPg({ connectionString: config.databaseUrl });

export const prisma = new PrismaClient({ adapter });
