// Starts the real entry point (src/server.js) as `npm start` does, in a separate process.
// The other tests import app.js directly with the environment already prepared, so they
// would not notice if server.js failed to load its settings from .env on its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";

// Asks the operating system for a port that is free right now.
function findFreePort() {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

test("npm start: server.js starts and answers /health using settings from .env", async (t) => {
  const port = await findFreePort();

  // Remove the variables the test setup added, so server.js has to load .env itself.
  const env = { ...process.env, PORT: String(port) };
  delete env.DATABASE_URL;
  delete env.NODE_ENV;

  const child = spawn(process.execPath, ["src/server.js"], { env, stdio: ["ignore", "pipe", "pipe"] });
  t.after(() => child.kill("SIGTERM"));

  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));

  // Wait for the "listening" line, or fail with the server's output if it exits first.
  await new Promise((resolve, reject) => {
    child.stdout.on("data", () => output.includes("API listening") && resolve());
    child.on("exit", (code) => reject(new Error(`server.js exited with code ${code}:\n${output}`)));
  });

  const res = await fetch(`http://localhost:${port}/health`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, "ok");
});
