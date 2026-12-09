// Shared helpers for API tests: start and stop the app, empty the database,
// and send requests.
import { app } from "../../src/app.js";
import { prisma } from "../../src/db.js";

let server;
let baseUrl;

// Starts the app on a free port chosen by the operating system (port 0).
export async function startServer() {
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://localhost:${server.address().port}`;
}

// Stops the app and closes the database connection, so the test process can exit.
export async function stopServer() {
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
}

// Empties every table and restarts ids at 1, so each test starts from a known state.
// test-env.js has already made sure this is the test database.
export async function resetDatabase() {
  await prisma.$executeRaw`TRUNCATE TABLE "Check", "Outage", "Website" RESTART IDENTITY CASCADE`;
}

// Sends a request to the running app. Returns the status code and the parsed JSON body
// (body is null when the response has none, e.g. 204).
export async function request(method, path, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = typeof body === "string" ? body : JSON.stringify(body);
  }

  const response = await fetch(baseUrl + path, options);
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

export { prisma };
