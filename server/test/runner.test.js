// Tests for createRunner: no overlapping runs, errors don't stop the worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRunner } from "../src/worker/runner.js";

const quiet = { log: () => {}, logError: () => {} };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("runs the task", async () => {
  let runs = 0;
  const runner = createRunner(async () => runs++, quiet);
  assert.equal(await runner.run(), true);
  assert.equal(runs, 1);
});

test("skips a run while the previous one is still going", async () => {
  let runs = 0;
  const messages = [];
  const runner = createRunner(
    async () => {
      runs++;
      await sleep(50);
    },
    { ...quiet, log: (m) => messages.push(m) },
  );

  const first = runner.run();
  const second = await runner.run(); // fires while the first is busy

  assert.equal(second, false);
  assert.equal(await first, true);
  assert.equal(runs, 1);
  assert.deepEqual(messages, ["Previous run is still in progress; skipping this one."]);
});

test("runs again once the previous run has finished", async () => {
  let runs = 0;
  const runner = createRunner(async () => {
    runs++;
    await sleep(10);
  }, quiet);

  await runner.run();
  await runner.run();
  assert.equal(runs, 2);
});

test("a failing run is logged and doesn't stop later runs", async () => {
  const errors = [];
  let attempt = 0;
  const runner = createRunner(
    async () => {
      attempt++;
      if (attempt === 1) throw new Error("database unavailable");
    },
    { ...quiet, logError: (message, err) => errors.push(`${message} ${err.message}`) },
  );

  assert.equal(await runner.run(), true); // does not throw
  assert.equal(await runner.run(), true);
  assert.equal(attempt, 2);
  assert.deepEqual(errors, ["Monitoring run failed: database unavailable"]);
});

test("idle() waits for the run in progress", async () => {
  let finished = false;
  const runner = createRunner(async () => {
    await sleep(40);
    finished = true;
  }, quiet);

  runner.run();
  await runner.idle();
  assert.equal(finished, true);
  await runner.idle(); // nothing running: returns straight away
});
