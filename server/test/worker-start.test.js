// Starts the real worker (src/worker/index.js) as `npm run worker` does, in a separate process,
// against the test database, with a schedule of every second so the test stays quick.
// A local HTTP server plays the monitored website and can be switched between up and down.
import { describe, test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { prisma, resetDatabase } from "./helpers/api.js";
import { startFakeSlack } from "./helpers/fake-slack.js";

let site; // local "website"
let siteUp = true;
let siteUrl;

before(async () => {
  site = createServer((req, res) => res.writeHead(siteUp ? 200 : 503).end());
  await new Promise((resolve) => site.listen(0, resolve));
  siteUrl = `http://localhost:${site.address().port}/`;
});

after(async () => {
  site.closeAllConnections();
  site.close();
  await prisma.$disconnect();
});

beforeEach(async () => {
  siteUp = true;
  await resetDatabase();
});

// Starts the worker and collects its output. The environment already points at the test database.
function startWorker(extraEnv = {}) {
  const child = spawn(process.execPath, ["src/worker/index.js"], {
    env: { ...process.env, CHECK_INTERVAL_CRON: "* * * * * *", CHECK_TIMEOUT_MS: "2000", ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.output = "";
  child.stdout.on("data", (chunk) => (child.output += chunk));
  child.stderr.on("data", (chunk) => (child.output += chunk));
  child.exited = new Promise((resolve) => child.on("exit", (code) => resolve(code)));
  return child;
}

// Waits until `condition()` is true, checking every 100 ms, up to `timeoutMs`.
async function waitFor(condition, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

describe("worker process", () => {
  test("checks on start and then keeps checking on the schedule", async (t) => {
    const website = await prisma.website.create({ data: { name: "Local", url: siteUrl } });
    const worker = startWorker();
    t.after(() => worker.kill("SIGKILL"));

    await waitFor(async () => (await prisma.check.count()) >= 3, 6000, "3 checks");

    const updated = await prisma.website.findUnique({ where: { id: website.id } });
    assert.equal(updated.currentStatus, "UP");
    assert.match(worker.output, /Worker started: schedule "\* \* \* \* \* \*", timeout 2000 ms/);
    assert.match(worker.output, /Checked 1 website\(s\): 1 up, 0 down/);
  });

  test("opens an outage when the site goes down and closes it when it recovers", async (t) => {
    const website = await prisma.website.create({ data: { name: "Local", url: siteUrl } });
    const worker = startWorker();
    t.after(() => worker.kill("SIGKILL"));

    await waitFor(async () => (await prisma.check.count()) >= 1, 6000, "first check");
    siteUp = false;
    await waitFor(async () => (await prisma.outage.count({ where: { endedAt: null } })) === 1, 6000, "outage opened");
    assert.equal((await prisma.website.findUnique({ where: { id: website.id } })).currentStatus, "DOWN");
    assert.match(worker.output, /DOWN: Local \(http:\/\/localhost:\d+\/\): HTTP 503 Service Unavailable/);

    siteUp = true;
    await waitFor(async () => (await prisma.outage.count({ where: { endedAt: { not: null } } })) === 1, 6000, "outage closed");
    assert.equal(await prisma.outage.count(), 1, "still exactly one outage");
    assert.equal((await prisma.website.findUnique({ where: { id: website.id } })).currentStatus, "UP");
    assert.match(worker.output, /RECOVERED: Local \(http:\/\/localhost:\d+\/\) after \d+s/);
  });

  test("sends a Slack alert when the site goes down and another when it recovers", async (t) => {
    const slack = await startFakeSlack();
    t.after(() => slack.stop());
    await prisma.website.create({ data: { name: "Local", url: siteUrl } });
    const worker = startWorker({ SLACK_WEBHOOK_URL: slack.url });
    t.after(() => worker.kill("SIGKILL"));

    await waitFor(async () => (await prisma.check.count()) >= 1, 6000, "first check");
    assert.equal(slack.messages.length, 0, "no alert while the site is up");
    siteUp = false;
    await waitFor(() => slack.messages.length === 1, 6000, "down alert");
    siteUp = true;
    await waitFor(() => slack.messages.length === 2, 6000, "recovery alert");

    // A few more checks while up: still exactly one alert of each kind.
    const checks = await prisma.check.count();
    await waitFor(async () => (await prisma.check.count()) >= checks + 2, 6000, "two more checks");
    assert.equal(slack.messages.length, 2);
    assert.match(slack.messages[0].body.text, /^:red_circle: \*Local is DOWN\*\n.*\nHTTP 503 Service Unavailable\nSince /);
    assert.match(slack.messages[1].body.text, /^:large_green_circle: \*Local recovered\*\n.*\nDown for \*\d+s\*/);
    assert.match(worker.output, /Slack alerts: on/);
    assert.doesNotMatch(worker.output, /127\.0\.0\.1/, "the webhook URL is never logged");
  });

  test("says when Slack alerts are off", async (t) => {
    const worker = startWorker();
    t.after(() => worker.kill("SIGKILL"));
    await waitFor(() => /Slack alerts:/.test(worker.output), 6000, "start-up log");
    assert.match(worker.output, /Slack alerts: off \(SLACK_WEBHOOK_URL is empty\)/);
  });

  test("refuses to start with a webhook URL that isn't https", async () => {
    const worker = startWorker({ SLACK_WEBHOOK_URL: "http://hooks.slack.com/services/secret-part" });
    assert.equal(await worker.exited, 1);
    assert.match(worker.output, /SLACK_WEBHOOK_URL must start with https:\/\//);
    assert.doesNotMatch(worker.output, /secret-part/, "the URL is not repeated in the error");
  });

  test("shuts down cleanly on SIGTERM", async () => {
    await prisma.website.create({ data: { name: "Local", url: siteUrl } });
    const worker = startWorker();
    await waitFor(async () => (await prisma.check.count()) >= 1, 6000, "first check");

    worker.kill("SIGTERM");
    assert.equal(await worker.exited, 0);
    assert.match(worker.output, /SIGTERM received, finishing the current run and shutting down/);
  });

  test("refuses to start with an invalid schedule", async () => {
    const worker = startWorker({ CHECK_INTERVAL_CRON: "every minute" });
    assert.equal(await worker.exited, 1);
    assert.match(worker.output, /CHECK_INTERVAL_CRON is not a valid cron schedule: "every minute"/);
  });

  test("refuses to start with an invalid timeout", async () => {
    const worker = startWorker({ CHECK_TIMEOUT_MS: "fast" });
    assert.equal(await worker.exited, 1);
    assert.match(worker.output, /CHECK_TIMEOUT_MS must be a whole number of milliseconds/);
  });
});
