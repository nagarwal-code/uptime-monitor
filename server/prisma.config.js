import { existsSync } from "node:fs";
import { defineConfig, env } from "prisma/config";

// Load the project-level .env when running Prisma on your own machine.
// Inside Docker, the variables are passed in by Docker Compose instead.
// process.loadEnvFile is built into Node, so we don't need the dotenv package.
if (existsSync("../.env")) {
  process.loadEnvFile("../.env");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
