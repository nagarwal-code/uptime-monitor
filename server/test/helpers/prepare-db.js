// Runs before the tests (the "pretest" script): brings the test database up to date
// by applying the same migration files as development. If the database doesn't
// exist yet, Prisma creates it.
import "./test-env.js"; // must come first: switches DATABASE_URL to the test database
import { execFileSync } from "node:child_process";

console.log("Preparing test database...");

execFileSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit", // show Prisma's output
  env: process.env, // includes the test DATABASE_URL set by test-env.js
});
