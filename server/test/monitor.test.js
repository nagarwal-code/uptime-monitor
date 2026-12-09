// Tests for the monitoring run: saving checks, status changes and outages.
// A fake checker replaces the network, so every result is under the test's control.
import { describe, test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma, resetDatabase } from "./helpers/api.js";
import { recordCheck, runChecks } from "../src/worker/monitor.js";

beforeEach(resetDatabase);
after(() => prisma.$disconnect());

const UP = { isUp: true, statusCode: 200, responseTimeMs: 120, error: null };
const DOWN = { isUp: false, statusCode: 503, responseTimeMs: 80, error: "HTTP 503 Service Unavailable" };
const TIMEOUT = { isUp: false, statusCode: null, responseTimeMs: null, error: "No response within 10 seconds" };

let urlCounter = 0;
const createSite = (data = {}) =>
  prisma.website.create({ data: { name: "Site", url: `https://site${++urlCounter}.example.com/`, ...data } });
const at = (minutes) => new Date(Date.UTC(2026, 0, 1, 12, minutes)); // 12:00 + minutes
const outagesOf = (websiteId) => prisma.outage.findMany({ where: { websiteId }, orderBy: { id: "asc" } });

describe("recordCheck", () => {
  test("saves the check and updates the website's status and last check time", async () => {
    const site = await createSite();
    const { event } = await recordCheck(site, UP, at(0));

    const checks = await prisma.check.findMany({ where: { websiteId: site.id } });
    assert.equal(checks.length, 1);
    assert.equal(checks[0].isUp, true);
    assert.equal(checks[0].statusCode, 200);
    assert.equal(checks[0].responseTimeMs, 120);
    assert.equal(checks[0].checkedAt.getTime(), at(0).getTime());

    const updated = await prisma.website.findUnique({ where: { id: site.id } });
    assert.equal(updated.currentStatus, "UP");
    assert.equal(updated.lastCheckedAt.getTime(), at(0).getTime());
    assert.equal(event, null);
  });

  test("PENDING → UP: no outage", async () => {
    const site = await createSite();
    await recordCheck(site, UP, at(0));
    assert.equal((await outagesOf(site.id)).length, 0);
  });

  test("UP → DOWN: opens an outage starting at the failed check", async () => {
    const site = await createSite();
    await recordCheck(site, UP, at(0));
    const { event, outage } = await recordCheck(site, DOWN, at(1));

    assert.equal(event, "went_down");
    assert.equal(outage.startedAt.getTime(), at(1).getTime());
    assert.equal(outage.endedAt, null);
    assert.equal(outage.durationSeconds, null);
    const saved = await prisma.website.findUnique({ where: { id: site.id } });
    assert.equal(saved.currentStatus, "DOWN");
  });

  test("PENDING → DOWN (down on the very first check): opens an outage", async () => {
    const site = await createSite();
    const { event } = await recordCheck(site, TIMEOUT, at(0));

    assert.equal(event, "went_down");
    assert.equal((await outagesOf(site.id)).length, 1);
    const check = await prisma.check.findFirst({ where: { websiteId: site.id } });
    assert.equal(check.statusCode, null);
    assert.equal(check.error, "No response within 10 seconds");
  });

  test("DOWN → DOWN: keeps the same outage open, no second one", async () => {
    const site = await createSite();
    await recordCheck(site, DOWN, at(0));
    const second = await recordCheck(site, DOWN, at(1));
    const third = await recordCheck(site, TIMEOUT, at(2));

    assert.equal(second.event, null);
    assert.equal(third.event, null);
    const outages = await outagesOf(site.id);
    assert.equal(outages.length, 1);
    assert.equal(outages[0].endedAt, null);
  });

  test("DOWN → UP: closes the outage with recovery time and duration", async () => {
    const site = await createSite();
    await recordCheck(site, DOWN, at(0));
    await recordCheck(site, DOWN, at(1));
    const { event, outage } = await recordCheck(site, UP, at(12));

    assert.equal(event, "recovered");
    assert.equal(outage.startedAt.getTime(), at(0).getTime());
    assert.equal(outage.endedAt.getTime(), at(12).getTime());
    assert.equal(outage.durationSeconds, 12 * 60);
    const saved = await prisma.website.findUnique({ where: { id: site.id } });
    assert.equal(saved.currentStatus, "UP");
  });

  test("down again after recovering: opens a new, separate outage", async () => {
    const site = await createSite();
    await recordCheck(site, DOWN, at(0));
    await recordCheck(site, UP, at(5));
    const { event } = await recordCheck(site, DOWN, at(30));

    assert.equal(event, "went_down");
    const outages = await outagesOf(site.id);
    assert.equal(outages.length, 2);
    assert.equal(outages[0].durationSeconds, 300);
    assert.equal(outages[1].startedAt.getTime(), at(30).getTime());
    assert.equal(outages[1].endedAt, null);
  });

  test("works after a restart: an outage left open is closed on recovery, not duplicated", async () => {
    // As if the worker stopped during an outage: the open outage is only in the database.
    const site = await createSite({ currentStatus: "DOWN" });
    await prisma.outage.create({ data: { websiteId: site.id, startedAt: at(0) } });

    const stillDown = await recordCheck(site, DOWN, at(10));
    assert.equal(stillDown.event, null);
    const { event, outage } = await recordCheck(site, UP, at(20));

    assert.equal(event, "recovered");
    assert.equal(outage.durationSeconds, 20 * 60);
    assert.equal((await outagesOf(site.id)).length, 1);
  });
});

describe("runChecks", () => {
  // A fake checker: looks up the result for each URL in `results`.
  const fakeCheck = (results) => async (url) => results[url] ?? UP;

  test("checks every active website, skips paused ones, and returns a summary", async () => {
    const a = await createSite();
    const b = await createSite();
    const paused = await createSite({ isActive: false });
    const checkedUrls = [];
    const check = async (url) => {
      checkedUrls.push(url);
      return url === b.url ? DOWN : UP;
    };

    const summary = await runChecks({ timeoutMs: 1000, check });

    assert.deepEqual(checkedUrls.sort(), [a.url, b.url].sort());
    assert.equal(await prisma.check.count({ where: { websiteId: paused.id } }), 0);
    assert.equal(summary.checked, 2);
    assert.equal(summary.up, 1);
    assert.equal(summary.down, 1);
    assert.equal(summary.failed, 0);
    assert.deepEqual(summary.events.map((e) => [e.event, e.website.id]), [["went_down", b.id]]);
  });

  test("passes the time limit to the checker", async () => {
    await createSite();
    let receivedTimeout;
    await runChecks({ timeoutMs: 4321, check: async (url, { timeoutMs }) => ((receivedTimeout = timeoutMs), UP) });
    assert.equal(receivedTimeout, 4321);
  });

  test("two runs: down, then recovered", async () => {
    const site = await createSite();
    const first = await runChecks({ timeoutMs: 1000, check: fakeCheck({ [site.url]: DOWN }) });
    const second = await runChecks({ timeoutMs: 1000, check: fakeCheck({ [site.url]: UP }) });

    assert.equal(first.events[0].event, "went_down");
    assert.equal(second.events[0].event, "recovered");
    const [outage] = await outagesOf(site.id);
    assert.ok(outage.endedAt, "outage was closed");
    assert.ok(outage.durationSeconds >= 0);
  });

  test("one website failing to save doesn't stop the others", async () => {
    const doomed = await createSite();
    const fine = await createSite();
    // The website is deleted while it is being checked, so saving its check fails.
    const check = async (url) => {
      if (url === doomed.url) await prisma.website.delete({ where: { id: doomed.id } });
      return UP;
    };

    const originalError = console.error;
    console.error = () => {}; // the expected error message would only clutter the test output
    let summary;
    try {
      summary = await runChecks({ timeoutMs: 1000, check });
    } finally {
      console.error = originalError;
    }

    assert.equal(summary.failed, 1);
    assert.equal(summary.checked, 1);
    assert.equal(await prisma.check.count({ where: { websiteId: fine.id } }), 1);
  });

  test("never runs more than `concurrency` checks at the same time", async () => {
    for (let i = 0; i < 12; i++) await createSite();
    let running = 0;
    let maxRunning = 0;
    const check = async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running--;
      return UP;
    };

    const summary = await runChecks({ timeoutMs: 1000, concurrency: 3, check });

    assert.equal(summary.checked, 12);
    assert.equal(maxRunning, 3);
  });

  test("no websites: nothing to do", async () => {
    const summary = await runChecks({ timeoutMs: 1000, check: fakeCheck({}) });
    assert.deepEqual(summary, { checked: 0, up: 0, down: 0, failed: 0, events: [] });
  });
});
