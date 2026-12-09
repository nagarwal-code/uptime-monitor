// One monitoring run: check every active website and save what happened.
//
// For each website:
//   1. visit it (checker.js)
//   2. save a Check row
//   3. update the website's currentStatus and lastCheckedAt
//   4. outages: if it is DOWN and no outage is open, open one;
//               if it is UP and an outage is open, close it (recovery time + duration).
//
// Steps 2-4 for one website are saved together in a transaction (all or nothing).
// Whether an outage is open is read from the database, not remembered in memory,
// so restarting the worker in the middle of an outage neither loses it nor opens a second one.
import { prisma } from "../db.js";
import { checkUrl } from "./checker.js";

const DEFAULT_CONCURRENCY = 10;

// Saves one check result for a website and opens or closes its outage.
// Returns what changed: event is "went_down", "recovered" or null (no change).
export async function recordCheck(website, result, checkedAt = new Date()) {
  return prisma.$transaction(async (tx) => {
    await tx.check.create({
      data: {
        websiteId: website.id,
        isUp: result.isUp,
        statusCode: result.statusCode,
        responseTimeMs: result.responseTimeMs,
        error: result.error,
        checkedAt,
      },
    });

    await tx.website.update({
      where: { id: website.id },
      data: { currentStatus: result.isUp ? "UP" : "DOWN", lastCheckedAt: checkedAt },
    });

    const openOutage = await tx.outage.findFirst({
      where: { websiteId: website.id, endedAt: null },
      orderBy: { startedAt: "desc" },
    });

    // DOWN and nothing open yet: the site just went down.
    if (!result.isUp && !openOutage) {
      const outage = await tx.outage.create({ data: { websiteId: website.id, startedAt: checkedAt } });
      return { event: "went_down", outage };
    }

    // UP while an outage is open: the site just recovered.
    if (result.isUp && openOutage) {
      const durationSeconds = Math.round((checkedAt.getTime() - openOutage.startedAt.getTime()) / 1000);
      const outage = await tx.outage.update({
        where: { id: openOutage.id },
        data: { endedAt: checkedAt, durationSeconds },
      });
      return { event: "recovered", outage };
    }

    return { event: null, outage: openOutage }; // still up, or still down
  });
}

// Runs `task` for every item, with at most `limit` running at the same time.
async function forEachWithLimit(items, limit, task) {
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const item = items[next++];
      await task(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}

// Checks every active website once. One website failing (e.g. it was deleted while being
// checked) is logged and skipped; it never stops the others.
// `check` can be replaced in tests, so they don't need the network.
export async function runChecks({ timeoutMs, concurrency = DEFAULT_CONCURRENCY, check = checkUrl } = {}) {
  if (!timeoutMs) throw new Error("runChecks needs a timeoutMs");

  const websites = await prisma.website.findMany({ where: { isActive: true }, orderBy: { id: "asc" } });
  const summary = { checked: 0, up: 0, down: 0, failed: 0, events: [] };

  await forEachWithLimit(websites, concurrency, async (website) => {
    try {
      const checkedAt = new Date();
      const result = await check(website.url, { timeoutMs });
      const { event, outage } = await recordCheck(website, result, checkedAt);

      summary.checked++;
      if (result.isUp) summary.up++;
      else summary.down++;
      if (event) summary.events.push({ event, website, result, outage });
    } catch (err) {
      summary.failed++;
      console.error(`Could not record check for website ${website.id} (${website.url}):`, err.message);
    }
  });

  return summary;
}
