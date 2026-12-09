// Uptime calculations, shared by the API (and later the worker and other endpoints).
//
// Uptime % = up checks ÷ all checks in a time window × 100, rounded to 2 decimals.
// A website with no checks in the window gets null: "not measured" is not the same as 0%.
import { prisma } from "../db.js";

export const UPTIME_WINDOW_HOURS = 24;

export function uptimePercent(upChecks, totalChecks) {
  if (totalChecks === 0) return null;
  return Math.round((upChecks / totalChecks) * 10000) / 100;
}

// Start of the window: e.g. 24 hours before `now`.
export function windowStart(hours = UPTIME_WINDOW_HOURS, now = new Date()) {
  return new Date(now.getTime() - hours * 60 * 60 * 1000);
}

// Uptime % for many websites with ONE database query (not one query per website).
// Returns a Map: websiteId → percent (or null when the website has no checks in the window).
export async function getUptimeForWebsites(websiteIds, since = windowStart()) {
  const result = new Map(websiteIds.map((id) => [id, null]));
  if (websiteIds.length === 0) return result;

  // Counts checks per (website, up/down), e.g. [{ websiteId: 1, isUp: true, _count: { _all: 287 } }, ...]
  const groups = await prisma.check.groupBy({
    by: ["websiteId", "isUp"],
    where: { websiteId: { in: websiteIds }, checkedAt: { gte: since } },
    _count: { _all: true },
  });

  const totals = new Map(); // websiteId → { up, total }
  for (const { websiteId, isUp, _count } of groups) {
    const entry = totals.get(websiteId) ?? { up: 0, total: 0 };
    entry.total += _count._all;
    if (isUp) entry.up += _count._all;
    totals.set(websiteId, entry);
  }

  for (const [websiteId, { up, total }] of totals) {
    result.set(websiteId, uptimePercent(up, total));
  }
  return result;
}
